import {
  PERMISSIONS,
  schoolDateOf,
  STAFF_STATUS_CURRENT,
  type Action,
  type StaffAccountState,
  type StaffListAccount,
  type StaffListFilters,
  type StaffListItem,
} from '@sodiq/shared';
import { sql } from 'kysely';
import type { Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { decide } from '../access/permission-check.js';
import type { Access } from '../access/permission.guard.js';

/** The assignment that gives the account an action of an area in the branch of the request. */
const holderOf = (access: Access, area: string, action: Action): string | undefined =>
  decide({ area, action, branch: 'request' }, access.assignments, access.branchId, PERMISSIONS)?.id;

/**
 * Task 11.40 (decision 4 of #434, Look first): the account of a row of the Staff list, its
 * filter and the Last slip column are for a holder of `account_access` `view` in the branch of
 * the request, decided from every current assignment, never from the role the guard named.
 */
export const readsStaffAccounts = (access: Access): boolean =>
  holderOf(access, 'account_access', 'view') !== undefined;

/** The Account filter and the Last slip are refused to any other reader (403), never dropped. */
export function refuseStaffAccounts(access: Access): void {
  if (!readsStaffAccounts(access)) {
    throw new ApiException('account_access_only', 403);
  }
}

/**
 * The account of each person of a branch (task 11.40; `04`, Teacher and staff record: "no
 * account, waiting for a first sign-in, password chosen, locked" and "the date of the last
 * slip"), read in one place for the list and its file:
 *
 * - `none`: the record holds no account;
 * - `locked`: the account is locked, whatever its password (a locked account cannot sign in);
 * - `waiting`: a password the platform generated (first, reset, re-hire) is not replaced yet,
 *   also once it ran out (decision 3 of #434, Look first);
 * - `chosen`: the person chose a password.
 *
 * `lastSlipAt` comes from `staff_last_slips` (db/migrations/0207): the newest first password,
 * reset or re-hire password of the account, in any branch's log (decisions 1 and 2, Look first).
 */
export async function staffAccounts(
  transaction: Transaction,
  branchId: string,
  staffIds: readonly string[],
): Promise<Map<string, StaffListAccount>> {
  const accounts = new Map<string, StaffListAccount>();
  if (staffIds.length === 0) {
    return accounts;
  }
  const rows = await transaction
    .selectFrom('staff')
    .leftJoin('accounts', 'accounts.id', 'staff.account_id')
    .select(['staff.id', 'staff.account_id', 'accounts.locked_at', 'accounts.must_change_password'])
    .where('staff.id', 'in', [...staffIds])
    .execute();
  const slips = await sql<{ staff_id: string; last_slip_at: Date }>`
    select staff_id, last_slip_at from staff_last_slips(${branchId}::uuid)
  `.execute(transaction);
  const slipOf = new Map(slips.rows.map((row) => [row.staff_id, new Date(row.last_slip_at)]));
  // A day shown from a stored moment is the branch's (`.claude/rules/database.md`, task 9.4g).
  const { time_zone: timeZone } = await transaction
    .selectFrom('branches')
    .select('time_zone')
    .where('id', '=', branchId)
    .executeTakeFirstOrThrow();
  for (const row of rows) {
    const state: StaffAccountState =
      row.account_id === null
        ? 'none'
        : row.locked_at !== null
          ? 'locked'
          : row.must_change_password === true
            ? 'waiting'
            : 'chosen';
    const slip = row.account_id === null ? undefined : slipOf.get(row.id);
    accounts.set(row.id, {
      state,
      lastSlipAt: slip?.toISOString() ?? null,
      lastSlipOn: slip === undefined ? null : schoolDateOf(slip, timeZone),
    });
  }
  return accounts;
}

/**
 * Whether a row of the Staff list meets the filters, with the meaning of the list's page
 * (`staff-page.tsx`): the file applies them again on the server (decision 6 of #434). A row
 * without its account read (a reader without `account_access`) never meets an `account` filter,
 * which `refuseStaffAccounts` refuses before.
 */
export function meetsStaffFilters(row: StaffListItem, filters: StaffListFilters): boolean {
  const { status, category, division, department, subject, grade, language, account } = filters;
  if (status !== undefined) {
    const held = status === STAFF_STATUS_CURRENT ? row.status !== 'left' : row.status === status;
    if (!held) {
      return false;
    }
  }
  if (category !== undefined && !row.categories.includes(category)) {
    return false;
  }
  if (division !== undefined && !row.divisions.some((one) => one.divisionId === division)) {
    return false;
  }
  if (department !== undefined && !row.divisions.some((one) => one.departmentId === department)) {
    return false;
  }
  if (subject !== undefined && !row.subjects.some((one) => one.subjectId === subject)) {
    return false;
  }
  if (grade !== undefined && !row.subjects.some((one) => one.grades.includes(Number(grade)))) {
    return false;
  }
  if (language !== undefined && !row.languages.includes(language)) {
    return false;
  }
  if (account !== undefined && row.account?.state !== account) {
    return false;
  }
  return true;
}
