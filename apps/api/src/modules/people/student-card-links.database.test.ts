import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { CellsKit } from '../../testing/cells-kit.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';
import { newCardKey } from './student-cards.js';

const NOW = '2026-10-15T10:00:00+05:00';

async function refusal(work: Promise<unknown>): Promise<{ code?: string; constraint?: string }> {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; constraint?: string };
  }
  throw new Error('The database did not refuse it.');
}

// The card links in the database (db/migrations/0224 to 0226; task 11.64, pull request #482):
// `04`, Student cards ("One link per student"); the branch filter; the reader of the public
// page. Writes are made as `sodiq_app` through the branch filter. All names are invented.
describe('student card links in the database', () => {
  let database: TestDatabase;
  let cells: CellsKit;
  let north: string;
  let south: string;
  let account: string;

  const inBranch = <T>(branch: string, work: (transaction: Transaction) => Promise<T>) =>
    new Transactions(database.app, new FixedClock(NOW)).run([branch], work);

  async function pupil(branch = north): Promise<string> {
    return cells.lessons.members.student(branch, { startsOn: '2026-09-01' });
  }

  const link = (transaction: Transaction, student: string, branch = north, key = newCardKey()) =>
    transaction
      .insertInto('student_card_links')
      .values({
        branch_id: branch,
        student_id: student,
        card_key: key,
        made_at: new Date(NOW),
        made_by: account,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

  const find = (key: string) =>
    new Transactions(database.app, new FixedClock(NOW)).run([], async (transaction) =>
      (
        await sql<Record<string, unknown>>`select * from student_card_find(${key})`.execute(
          transaction,
        )
      ).rows.filter((row) => row.link_id !== null),
    );

  beforeAll(async () => {
    database = await createTestDatabase();
    cells = await CellsKit.create(database.migrator);
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
    account = await cells.lessons.load.classes.account();
  });

  afterAll(async () => {
    await database.destroy();
  });

  it('takes a key of 22 letters and digits only, and each key once in the school', async () => {
    const student = await pupil();
    for (const key of ['short', `${newCardKey().slice(0, 21)}!`, `${newCardKey()}a`]) {
      expect(
        await refusal(inBranch(north, (transaction) => link(transaction, student, north, key))),
      ).toMatchObject({ constraint: 'student_card_links_key_check' });
    }
    const key = newCardKey();
    await inBranch(north, (transaction) => link(transaction, student, north, key));
    const other = await pupil(south);
    expect(
      await refusal(inBranch(south, (transaction) => link(transaction, other, south, key))),
    ).toMatchObject({ constraint: 'student_card_links_key_idx' });
  });

  it('holds one live link per student, and another once the first has ended', async () => {
    const student = await pupil();
    const first = await inBranch(north, (transaction) => link(transaction, student));
    expect(
      await refusal(inBranch(north, (transaction) => link(transaction, student))),
    ).toMatchObject({
      constraint: 'student_card_links_live_idx',
    });
    await inBranch(north, (transaction) =>
      transaction
        .updateTable('student_card_links')
        .set({ ended_at: new Date(NOW), ended_by: account, end_cause: 'switched_off' })
        .where('id', '=', first.id)
        .execute(),
    );
    await inBranch(north, (transaction) => link(transaction, student));
  });

  it('keeps an ended link ended, and its key, student and maker unchanged', async () => {
    const student = await pupil();
    const row = await inBranch(north, (transaction) => link(transaction, student));
    await inBranch(north, (transaction) =>
      transaction
        .updateTable('student_card_links')
        .set({ ended_at: new Date(NOW), ended_by: account, end_cause: 'switched_off' })
        .where('id', '=', row.id)
        .execute(),
    );
    expect(
      await refusal(
        inBranch(north, (transaction) =>
          transaction
            .updateTable('student_card_links')
            .set({ ended_at: null, ended_by: null, end_cause: null })
            .where('id', '=', row.id)
            .execute(),
        ),
      ),
    ).toMatchObject({ constraint: 'student_card_links_ended_kept' });
    expect(
      await refusal(
        inBranch(north, (transaction) =>
          sql`update student_card_links set card_key = ${newCardKey()} where id = ${row.id}::uuid`.execute(
            transaction,
          ),
        ),
      ),
    ).toMatchObject({ code: '42501' });
  });

  it('names the new link of a replaced one, checked at the commit', async () => {
    const student = await pupil();
    const row = await inBranch(north, (transaction) => link(transaction, student));
    expect(
      await refusal(
        inBranch(north, (transaction) =>
          transaction
            .updateTable('student_card_links')
            .set({ ended_at: new Date(NOW), ended_by: account, end_cause: 'replaced' })
            .where('id', '=', row.id)
            .execute(),
        ),
      ),
    ).toMatchObject({ constraint: 'student_card_links_end_check' });
    expect(
      await refusal(
        inBranch(north, (transaction) =>
          transaction
            .updateTable('student_card_links')
            .set({
              ended_at: new Date(NOW),
              ended_by: account,
              end_cause: 'replaced',
              replaced_by: '019a0000-0000-7000-8000-0000000000ee',
            })
            .where('id', '=', row.id)
            .execute(),
        ),
      ),
    ).toMatchObject({ constraint: 'student_card_links_replaced_by_fkey' });
  });

  it('keeps each branch to its own links', async () => {
    const student = await pupil();
    const row = await inBranch(north, (transaction) => link(transaction, student));
    const seen = await inBranch(south, (transaction) =>
      transaction.selectFrom('student_card_links').select('id').where('id', '=', row.id).execute(),
    );
    expect(seen).toEqual([]);
    expect(
      await refusal(inBranch(south, (transaction) => link(transaction, student, north))),
    ).toMatchObject({ code: '42501' });
    const changed = await inBranch(south, (transaction) =>
      transaction
        .updateTable('student_card_links')
        .set({ opened_count: 5 })
        .where('id', '=', row.id)
        .executeTakeFirst(),
    );
    expect(changed.numUpdatedRows).toBe(0n);
  });

  it('finds a live key with its branch only, and nothing for an ended or unknown one', async () => {
    const student = await pupil(south);
    const key = newCardKey();
    const row = await inBranch(south, (transaction) => link(transaction, student, south, key));
    expect(await find(key)).toEqual([{ link_id: row.id, branch_id: south }]);
    expect(await find(newCardKey())).toEqual([]);
    await inBranch(south, (transaction) =>
      transaction
        .updateTable('student_card_links')
        .set({ ended_at: new Date(NOW), ended_by: account, end_cause: 'switched_off' })
        .where('id', '=', row.id)
        .execute(),
    );
    expect(await find(key)).toEqual([]);
  });

  // The branch move's cascade and a merge are tested through their routes (branch-moves.test.ts,
  // student-merges.test.ts).
});
