import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SystemClock } from '../../clock/system-clock.js';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const INSUFFICIENT_PRIVILEGE = '42501';
const CHECK_VIOLATION = '23514';
const EXCLUSION_VIOLATION = '23P01';

/** The SQLSTATE and the constraint of a refusal; what a promise that was not refused gives. */
async function refusal(work: Promise<unknown>): Promise<{ code: unknown; constraint: unknown }> {
  try {
    await work;
  } catch (error) {
    const failure = error as { code?: unknown; constraint?: unknown };
    return { code: failure.code, constraint: failure.constraint };
  }
  return { code: 'none', constraint: 'none' };
}

const ACCEPTED = { code: 'none', constraint: 'none' };

// What the database keeps of the bell schedule (db/migrations/0205; task 11.41), also when the
// application has a fault: the branch filter; one version of a branch on a date; a version only
// shrinks; its soats only in its own transaction, 1 to 20, numbered without a gap, in time order
// and never overlapping; nothing deleted, no soat changed.
describe('the bell schedule in the database', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let branchCount = 0;

  const inBranch = <T>(branch: string, work: (transaction: Transaction) => Promise<T>) =>
    transactions.run([branch], work);
  const newBranch = () => {
    branchCount += 1;
    return insertBranch(database.migrator, `Bell branch ${String(branchCount)}`);
  };

  async function versionWith(
    transaction: Transaction,
    branch: string,
    from: string,
    soats: readonly (readonly [number, number])[],
    until: string | null = null,
  ): Promise<string> {
    const version = await transaction
      .insertInto('bell_schedule_versions')
      .values({ branch_id: branch, valid_from: from, valid_until: until })
      .returning('id')
      .executeTakeFirstOrThrow();
    if (soats.length > 0) {
      await transaction
        .insertInto('bell_schedule_soats')
        .values(
          soats.map(([start, end], index) => ({
            version_id: version.id,
            branch_id: branch,
            number: index + 1,
            start_minutes: start,
            end_minutes: end,
          })),
        )
        .execute();
    }
    return version.id;
  }

  const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7].map(
    (index) => [540 + index * 50, 580 + index * 50] as const,
  );

  const addVersion = (branch: string, from: string, soats = EIGHT, until: string | null = null) =>
    inBranch(branch, (transaction) => versionWith(transaction, branch, from, soats, until));

  beforeAll(async () => {
    database = await createTestDatabase();
    transactions = new Transactions(database.app, new SystemClock());
  });

  afterAll(async () => {
    await database.destroy();
  });

  it('keeps each branch’s versions and soats behind the branch filter', async () => {
    const north = await newBranch();
    const south = await newBranch();
    await addVersion(north, '2026-10-12');
    const seen = await inBranch(south, async (transaction) => ({
      versions: await transaction.selectFrom('bell_schedule_versions').select('id').execute(),
      soats: await transaction.selectFrom('bell_schedule_soats').select('number').execute(),
    }));
    expect(seen).toEqual({ versions: [], soats: [] });
    expect(
      await refusal(
        inBranch(south, (transaction) => versionWith(transaction, north, '2026-11-02', EIGHT)),
      ),
    ).toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
  });

  it('allows one version of a branch on a date', async () => {
    const branch = await newBranch();
    await addVersion(branch, '2026-10-12', EIGHT, '2026-11-02');
    expect(await refusal(addVersion(branch, '2026-10-20'))).toEqual({
      code: EXCLUSION_VIOLATION,
      constraint: 'bell_schedule_versions_no_overlap',
    });
    expect(await refusal(addVersion(branch, '2026-11-02'))).toEqual(ACCEPTED);
    // Another branch on the same dates.
    expect(await refusal(addVersion(await newBranch(), '2026-10-12'))).toEqual(ACCEPTED);
  });

  it('lets a version only shrink, and changes nothing else of it', async () => {
    const branch = await newBranch();
    const id = await addVersion(branch, '2026-10-12');
    const update = (values: { valid_until?: string | null; valid_from?: string }) =>
      inBranch(branch, (transaction) =>
        transaction
          .updateTable('bell_schedule_versions')
          .set(values)
          .where('id', '=', id)
          .execute(),
      );
    expect(await refusal(update({ valid_until: '2026-11-02' }))).toEqual(ACCEPTED);
    expect(await refusal(update({ valid_until: '2026-11-09' }))).toEqual({
      code: CHECK_VIOLATION,
      constraint: 'dated_rows_only_shrink',
    });
    expect(await refusal(update({ valid_until: null }))).toEqual({
      code: CHECK_VIOLATION,
      constraint: 'dated_rows_only_shrink',
    });
    expect(await refusal(update({ valid_until: '2026-10-12' }))).toEqual(ACCEPTED);
    expect(await refusal(update({ valid_from: '2026-10-13' }))).toMatchObject({
      code: INSUFFICIENT_PRIVILEGE,
    });
    expect(
      await refusal(
        inBranch(branch, (transaction) =>
          transaction.deleteFrom('bell_schedule_versions').where('id', '=', id).execute(),
        ),
      ),
    ).toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
  });

  it('writes the soats of a version in its own transaction only, and never changes them', async () => {
    const branch = await newBranch();
    const id = await addVersion(branch, '2026-10-12');
    expect(
      await refusal(
        inBranch(branch, (transaction) =>
          transaction
            .insertInto('bell_schedule_soats')
            .values({
              version_id: id,
              branch_id: branch,
              number: 9,
              start_minutes: 940,
              end_minutes: 980,
            })
            .execute(),
        ),
      ),
    ).toEqual({ code: CHECK_VIOLATION, constraint: 'bell_schedule_soats_same_transaction' });
    expect(
      await refusal(
        inBranch(branch, (transaction) =>
          transaction
            .updateTable('bell_schedule_soats')
            .set({ start_minutes: 545 })
            .where('version_id', '=', id)
            .execute(),
        ),
      ),
    ).toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
  });

  it('refuses a version with no soat, more than 20, a gap in the numbers, soats out of order or overlapping', async () => {
    const branch = await newBranch();
    const count = { code: CHECK_VIOLATION, constraint: 'bell_schedule_version_soats_count' };
    const order = { code: CHECK_VIOLATION, constraint: 'bell_schedule_version_soats_order' };
    expect(await refusal(addVersion(branch, '2027-01-04', []))).toEqual(count);
    const many = Array.from(
      { length: 21 },
      (_, index) => [420 + index * 30, 440 + index * 30] as const,
    );
    expect(await refusal(addVersion(branch, '2027-01-04', many))).toMatchObject({
      code: CHECK_VIOLATION,
    });
    expect(
      await refusal(
        inBranch(branch, async (transaction) => {
          const version = await versionWith(transaction, branch, '2027-01-04', []);
          await transaction
            .insertInto('bell_schedule_soats')
            .values([
              {
                version_id: version,
                branch_id: branch,
                number: 1,
                start_minutes: 540,
                end_minutes: 580,
              },
              {
                version_id: version,
                branch_id: branch,
                number: 3,
                start_minutes: 640,
                end_minutes: 680,
              },
            ])
            .execute();
        }),
      ),
    ).toEqual(count);
    expect(
      await refusal(
        addVersion(branch, '2027-01-04', [
          [540, 580],
          [570, 610],
        ]),
      ),
    ).toEqual(order);
    expect(
      await refusal(
        addVersion(branch, '2027-01-04', [
          [600, 640],
          [540, 580],
        ]),
      ),
    ).toEqual(order);
    expect(
      await refusal(
        addVersion(branch, '2027-01-04', [
          [540, 580],
          [580, 620],
        ]),
      ),
    ).toEqual(ACCEPTED);
  });
});
