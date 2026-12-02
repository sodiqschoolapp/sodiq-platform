import type { Bells } from '@sodiq/timetable-rules';
import type { Transaction } from '../../database/transactions.js';
import { isWithdrawn } from './dated-rows.js';

/**
 * The bell schedules a request reads (docs/spec/03-school-setup.md, Bell
 * schedule; task 11.41): every version of every branch the transaction sees
 * (the branch filter keeps it to the request's branches), withdrawn ones
 * included (the rules skip them). A branch has a handful of versions, so the
 * whole list is read once per request.
 */
export interface BellVersion {
  readonly id: string;
  readonly branchId: string;
  readonly validFrom: string;
  readonly validUntil: string | null;
  /** In number order. */
  readonly bells: Bells;
}

export type BellsStore = readonly BellVersion[];

export async function loadBells(transaction: Transaction): Promise<BellsStore> {
  const [versions, soats] = await Promise.all([
    transaction
      .selectFrom('bell_schedule_versions')
      .select(['id', 'branch_id', 'valid_from', 'valid_until'])
      .orderBy('valid_from')
      .orderBy('id')
      .execute(),
    transaction
      .selectFrom('bell_schedule_soats')
      .select(['version_id', 'number', 'start_minutes', 'end_minutes'])
      .orderBy('version_id')
      .orderBy('number')
      .execute(),
  ]);
  return versions.map((version) => ({
    id: version.id,
    branchId: version.branch_id,
    validFrom: version.valid_from,
    validUntil: version.valid_until,
    bells: soats
      .filter((soat) => soat.version_id === version.id)
      .map((soat) => ({
        number: soat.number,
        start: soat.start_minutes,
        end: soat.end_minutes,
      })),
  }));
}

/** The version of a branch in force on a date, withdrawn ones never. */
export function bellVersionOn(
  store: BellsStore,
  branchId: string,
  date: string,
): BellVersion | undefined {
  return store.find(
    (version) =>
      version.branchId === branchId &&
      !isWithdrawn(version) &&
      version.validFrom <= date &&
      (version.validUntil === null || date < version.validUntil),
  );
}

/** The soats of a branch on a date; `null` where the branch has no bell schedule (today's numbering). */
export function bellsOn(store: BellsStore, branchId: string, date: string): Bells | null {
  return bellVersionOn(store, branchId, date)?.bells ?? null;
}
