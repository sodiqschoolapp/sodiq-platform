import { givenUid } from '../../testing/uids.js';
import { ROSTER_REPORT_MESSAGE_MAX } from '@sodiq/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { CellsKit } from '../../testing/cells-kit.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const INSUFFICIENT_PRIVILEGE = '42501';
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

class RolledBack extends Error {}

const MOMENT = '2026-12-07T10:00:00+05:00';

// Task 11.56 (db/migrations/0213): the reports that a student is not in a group or class (`07`,
// Entering data: Not in this group; `05`, Roster reports). The trigger writes the moments from
// `app.now`; one report is open per student and journal; a report is never deleted, and what was
// sent never changes. All names are invented.
describe('roster reports in the database', () => {
  let database: TestDatabase;
  let clock: FixedClock;
  let transactions: Transactions;
  let cells: CellsKit;
  let north: string;
  let south: string;
  let sender: string;
  let senderStaff: string;
  let reader: string;
  const years = new Map<string, string>();

  interface Place {
    branch: string;
    journal: string;
    lesson: string;
    student: string;
  }

  /** A class of the branch with a lesson, its journal and a student of the class. */
  async function place(branch: string): Promise<Place> {
    const classes = cells.lessons.load.classes;
    const year = years.get(branch) ?? (await classes.year(branch));
    years.set(branch, year);
    const classId = await classes.schoolClass(branch, year, { grade: 7 });
    const lesson = await cells.lesson(branch, year, classId, '2026-10-12');
    const journal = (
      await database.migrator
        .insertInto('journals')
        .values({
          branch_id: branch,
          academic_year_id: year,
          class_id: classId,
          group_id: null,
          subject_id: cells.subject,
          runs: '{[2026-09-01,)}',
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    const student = await cells.lessons.members.student(branch, {
      startsOn: '2026-09-01',
      grade: 7,
    });
    return { branch, journal, lesson, student };
  }

  /** A report written as the application writes it, at the clock's moment. */
  const send = (at: Place, message: string | null = 'Moved in October', branches = [at.branch]) =>
    transactions.run(branches, (transaction) =>
      transaction
        .insertInto('roster_reports')
        .values({
          branch_id: at.branch,
          student_id: at.student,
          journal_id: at.journal,
          lesson_id: at.lesson,
          // Replaced by the trigger from the lesson.
          lesson_date: '2020-01-01',
          lesson_starts_at: new Date('2020-01-01T00:00:00Z'),
          sent_by: sender,
          sent_by_staff: senderStaff,
          message,
          // Replaced by the trigger.
          sent_at: new Date('2020-01-01T00:00:00Z'),
        })
        .returning(['id', 'sent_at', 'handled_at', 'handled_by'])
        .executeTakeFirstOrThrow(),
    );

  const mark = (branch: string, id: string, handled: boolean, at = MOMENT) => {
    clock.set(at);
    return transactions.run([branch], (transaction) =>
      transaction
        .updateTable('roster_reports')
        .set(
          handled
            ? { handled_at: new Date('2020-01-01T00:00:00Z'), handled_by: reader }
            : { handled_at: null, handled_by: null },
        )
        .where('id', '=', id)
        .execute(),
    );
  };

  const reportOf = (id: string) =>
    database.migrator
      .selectFrom('roster_reports')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow();

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = new FixedClock(MOMENT);
    transactions = new Transactions(database.app, clock);
    cells = await CellsKit.create(database.migrator);
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
    const person = await cells.lessons.load.classes.person(north, ['uz']);
    sender = person.accountId;
    senderStaff = person.staffId;
    reader = await cells.lessons.load.classes.account();
  }, 120_000);

  afterAll(async () => {
    await database.destroy();
  });

  it('writes the moment sent from the clock and an open report, never the values sent', async () => {
    clock.set(MOMENT);
    const report = await send(await place(north));
    expect(report).toEqual({
      id: report.id,
      sent_at: new Date(MOMENT),
      handled_at: null,
      handled_by: null,
    });
  });

  it('copies the date and start of the lesson, refuses a lesson the branch cannot see, and empties the lesson when it is deleted', async () => {
    clock.set(MOMENT);
    const at = await place(north);
    const report = await send(at);
    const lesson = await database.migrator
      .selectFrom('lessons')
      .select(['lesson_date', 'starts_at'])
      .where('id', '=', at.lesson)
      .executeTakeFirstOrThrow();
    expect(await reportOf(report.id)).toMatchObject({
      lesson_id: at.lesson,
      lesson_date: lesson.lesson_date,
      lesson_starts_at: lesson.starts_at,
    });
    // Another branch's lesson is hidden by the row filter: no date to copy.
    const away = await place(south);
    await expect(send({ ...at, lesson: away.lesson })).rejects.toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'roster_reports_lesson',
    });
    // A forced delete of the lesson (06, Protection) empties the reference and keeps the rest:
    // tested through its route in forced-deletes.test.ts.
    const reference = await sql<{ confdeltype: string }>`
      select confdeltype from pg_constraint
      where conname = 'roster_reports_lesson_id_fkey' and conrelid = 'roster_reports'::regclass
    `.execute(database.migrator);
    expect(reference.rows).toEqual([{ confdeltype: 'n' }]);
  });

  it('stamps "handled" from the clock, keeps the stored moment on a write of the same state, and clears the person on "Mark new"', async () => {
    clock.set(MOMENT);
    const report = await send(await place(north));
    await mark(north, report.id, true, '2026-12-07T11:00:00+05:00');
    expect(await reportOf(report.id)).toMatchObject({
      handled_at: new Date('2026-12-07T11:00:00+05:00'),
      handled_by: reader,
    });
    // Handled again later: the first moment and person stay.
    const later = await cells.lessons.load.classes.account();
    clock.set('2026-12-07T12:00:00+05:00');
    await transactions.run([north], (transaction) =>
      transaction
        .updateTable('roster_reports')
        .set({ handled_at: new Date(), handled_by: later })
        .where('id', '=', report.id)
        .execute(),
    );
    expect(await reportOf(report.id)).toMatchObject({
      handled_at: new Date('2026-12-07T11:00:00+05:00'),
      handled_by: reader,
    });
    await mark(north, report.id, false, '2026-12-07T13:00:00+05:00');
    expect(await reportOf(report.id)).toMatchObject({ handled_at: null, handled_by: null });
  });

  it('keeps one open report per student and journal, and lets a new one be sent once it is handled', async () => {
    clock.set(MOMENT);
    const at = await place(north);
    const first = await send(at);
    await expect(send(at, null)).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
      constraint: 'roster_reports_open_key',
    });
    await mark(north, first.id, true);
    const second = await send(at, null);
    // Reopening the first beside the second is refused by the same key.
    await expect(mark(north, first.id, false)).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
      constraint: 'roster_reports_open_key',
    });
    expect((await reportOf(second.id)).handled_at).toBeNull();
  });

  it(`refuses an empty message and one over ${String(ROSTER_REPORT_MESSAGE_MAX)} characters, and "handled" without its person`, async () => {
    clock.set(MOMENT);
    const at = await place(north);
    const long = await send(at, 'x'.repeat(ROSTER_REPORT_MESSAGE_MAX));
    await mark(north, long.id, true);
    for (const message of ['   ', 'x'.repeat(ROSTER_REPORT_MESSAGE_MAX + 1)]) {
      await expect(send(at, message)).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'roster_reports_message_check',
      });
    }
    const report = await send(at, null);
    await expect(
      transactions.run([north], (transaction) =>
        transaction
          .updateTable('roster_reports')
          .set({ handled_at: new Date(MOMENT) })
          .where('id', '=', report.id)
          .execute(),
      ),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION, constraint: 'roster_reports_handled_check' });
  });

  it('refuses a report and a mark without the moment of the clock', async () => {
    clock.set(MOMENT);
    const at = await place(north);
    const withoutMoment = (work: (transaction: Transaction) => Promise<unknown>) =>
      database.app.transaction().execute(async (transaction) => {
        await sql`select set_config('app.branch_ids', ${`{${north}}`}, true)`.execute(transaction);
        await work(transaction);
      });
    await expect(
      withoutMoment((transaction) =>
        transaction
          .insertInto('roster_reports')
          .values({
            branch_id: north,
            student_id: at.student,
            journal_id: at.journal,
            lesson_id: at.lesson,
            // Replaced by the trigger from the lesson.
            lesson_date: '2020-01-01',
            lesson_starts_at: new Date('2020-01-01T00:00:00Z'),
            sent_by: sender,
            sent_by_staff: senderStaff,
            message: null,
            sent_at: new Date(MOMENT),
          })
          .execute(),
      ),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION, constraint: 'roster_reports_moment' });
    const report = await send(at);
    await expect(
      withoutMoment((transaction) =>
        transaction
          .updateTable('roster_reports')
          .set({ handled_at: new Date(MOMENT), handled_by: reader })
          .where('id', '=', report.id)
          .execute(),
      ),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION, constraint: 'roster_reports_moment' });
    expect((await reportOf(report.id)).handled_at).toBeNull();
  });

  it('never deletes a report, never changes what was sent, and moves it to another student only in a merge', async () => {
    clock.set(MOMENT);
    const at = await place(north);
    const report = await send(at);
    await expect(
      transactions.run([north], (transaction) =>
        transaction.deleteFrom('roster_reports').where('id', '=', report.id).execute(),
      ),
    ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    for (const column of [
      'message',
      'sent_at',
      'sent_by',
      'lesson_id',
      'lesson_date',
      'lesson_starts_at',
      'journal_id',
    ]) {
      await expect(
        transactions.run([north], (transaction) =>
          sql`update roster_reports set ${sql.ref(column)} = ${sql.ref(column)} where id = ${report.id}::uuid`.execute(
            transaction,
          ),
        ),
        column,
      ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    }
    const other = await cells.lessons.members.student(north, { startsOn: '2026-09-01', grade: 7 });
    await expect(
      transactions.run([north], (transaction) =>
        transaction
          .updateTable('roster_reports')
          .set({ student_id: other })
          .where('id', '=', report.id)
          .execute(),
      ),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION, constraint: 'roster_reports_merge' });
    // In a merge: the student alone moves; a merge that also marks it handled is refused.
    const uidOf = async (id: string) =>
      (
        await database.migrator
          .selectFrom('students')
          .select('uid')
          .where('id', '=', id)
          .executeTakeFirstOrThrow()
      ).uid;
    const merging = async (set: { student_id: string; handled_at?: Date; handled_by?: string }) =>
      database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
        await transaction
          .insertInto('student_merges')
          .values({
            branch_id: north,
            kept_id: other,
            merged_id: at.student,
            merged_branch_id: north,
            kept_uid: givenUid(await uidOf(other)),
            merged_uid: givenUid(await uidOf(at.student)),
            merged_uids: [givenUid(await uidOf(at.student))],
            merged_record: JSON.stringify({ id: at.student }),
            left_rows: '{}',
            reason: 'Created twice by mistake',
            merged_by: sender,
            merged_at: new Date(MOMENT),
          })
          .execute();
        await transaction
          .updateTable('roster_reports')
          .set(set)
          .where('id', '=', report.id)
          .execute();
        throw new RolledBack();
      });
    await expect(
      merging({ student_id: other, handled_at: new Date(MOMENT), handled_by: reader }),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION, constraint: 'roster_reports_merge' });
    // A merge is written, but the report goes to a third student, not the record that stays.
    const third = await cells.lessons.members.student(north, { startsOn: '2026-09-01', grade: 7 });
    await expect(merging({ student_id: third })).rejects.toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'roster_reports_merge',
    });
    await expect(merging({ student_id: other })).rejects.toBeInstanceOf(RolledBack);
    // A student with a report is never deleted: the reference takes no action.
    const reference = await sql<{ confdeltype: string }>`
      select confdeltype from pg_constraint
      where conname = 'roster_reports_student_fkey' and conrelid = 'roster_reports'::regclass
    `.execute(database.migrator);
    expect(reference.rows).toEqual([{ confdeltype: 'a' }]);
  });

  it('keeps every request to the reports of its branch', async () => {
    clock.set(MOMENT);
    const away = await place(south);
    const report = await send(away);
    const seen = await transactions.run([north], (transaction) =>
      transaction.selectFrom('roster_reports').select('id').where('id', '=', report.id).execute(),
    );
    expect(seen).toEqual([]);
    // A south report from a north request: the trigger finds no lesson the request may see.
    await expect(send(away, null, [north])).rejects.toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'roster_reports_lesson',
    });
    // With a lesson the request sees, the row filter refuses the south row itself.
    const home = await place(north);
    await expect(send({ ...away, lesson: home.lesson }, null, [north])).rejects.toMatchObject({
      code: INSUFFICIENT_PRIVILEGE,
    });
  });
});
