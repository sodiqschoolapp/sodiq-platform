import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { MembersKit } from '../../testing/members-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

/** Wednesday 14 October 2026, 10:00 in Tashkent. */
const NOW = '2026-10-14T10:00:00+05:00';
const TODAY = '2026-10-14';
const FRIDAY = '2026-10-16';
const MONDAY = '2026-10-19';
const TUESDAY = '2026-10-20';

/** The error a promise was refused with, or a failure when it was not refused. */
async function refusal(work: Promise<unknown>): Promise<{ code?: string; constraint?: string }> {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; constraint?: string };
  }
  throw new Error('The database did not refuse it.');
}

// The rules of transfer dates and Head Tutor moves that the database keeps (db/migrations/0221;
// task 11.62, pull request #477, corrections 1 and 2 of the plan review): `03`, Transfer dates
// ("each is ... today or later. A date on which a Head Tutor move is scheduled cannot be
// removed"); `04`, Movements, Class transfers by the Head Tutor ("one of the branch's transfer
// dates that is today or later ... at most twice in an academic year ... a cancelled or undone
// one does not [count], and the moves of the Academic Vice Principal and the Super Admin neither
// count nor are limited"). All names are invented.
describe('transfer dates and Head Tutor moves in the database', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let classes: ClassesKit;
  let members: MembersKit;
  let north: string;
  let south: string;
  let northYear: string;
  let southYear: string;
  let nextYear: string;
  let account: string;
  let other: string;
  let headTutor: string;

  const inBranch = <T>(branch: string, work: (transaction: Transaction) => Promise<T>) =>
    transactions.run([branch], work);

  async function assignment(
    accountId: string,
    role: string,
    branchId: string | null,
    validUntil: Date | null = null,
  ): Promise<string> {
    const row = await database.migrator
      .insertInto('assignments')
      .values({
        account_id: accountId,
        role,
        branch_id: branchId,
        valid_from: new Date('2026-09-01T09:00:00+05:00'),
        valid_until: validUntil,
        ended_by: validUntil === null ? null : accountId,
        created_at: new Date('2026-09-01T09:00:00+05:00'),
      } as never)
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  const addDate = (date: string, branch = north, year = northYear, db?: Transaction) => {
    const write = (transaction: Transaction) =>
      transaction
        .insertInto('transfer_dates')
        .values({
          branch_id: branch,
          academic_year_id: year,
          on_date: date,
          added_by: account,
          added_at: new Date(NOW),
        })
        .returning('id')
        .executeTakeFirstOrThrow()
        .then((row) => row.id);
    return db === undefined ? inBranch(branch, write) : write(db);
  };

  /** A student of grade 7 in a new class of the North branch, and a second class. */
  async function pupil(year = northYear) {
    const oxford = await classes.schoolClass(north, year);
    const yale = await classes.schoolClass(north, year);
    const student = await members.student(north, { startsOn: '2026-09-01' });
    return { oxford, yale, student };
  }

  /** A class move as the application writes it, by the Head Tutor or under no limit. */
  const insertMove = (
    transaction: Transaction,
    row: {
      student: string;
      from: string;
      fromClassId: string;
      toClassId: string;
      assignmentId?: string | null;
      madeBy?: string | null;
      kind?: 'class' | 'group';
    },
  ) =>
    transaction
      .insertInto('student_moves')
      .values({
        branch_id: north,
        student_id: row.student,
        kind: row.kind ?? 'class',
        from_class_id: row.fromClassId,
        to_class_id: row.toClassId,
        effective_on: row.from,
        made_at: new Date(NOW),
        made_by: row.madeBy === undefined ? account : row.madeBy,
        head_tutor_assignment_id: row.assignmentId === undefined ? headTutor : row.assignmentId,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
      .then((written) => written.id);

  const move = (row: Parameters<typeof insertMove>[1]) =>
    inBranch(north, (transaction) => insertMove(transaction, row));

  beforeAll(async () => {
    database = await createTestDatabase();
    transactions = new Transactions(database.app, new FixedClock(NOW));
    classes = new ClassesKit(database.migrator);
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
    northYear = await classes.year(north);
    southYear = await classes.year(south);
    nextYear = await classes.year(north, 'planned', '2027-09-01', '2028-05-31');
    account = await classes.account();
    other = await classes.account();
    headTutor = await assignment(account, 'head_tutor', north);
    members = new MembersKit(database.migrator, account);
    for (const date of [TODAY, FRIDAY, MONDAY, TUESDAY]) {
      await addDate(date);
    }
  });

  afterAll(async () => {
    await database.destroy();
  });

  describe('transfer dates', () => {
    it('keeps a date to its branch, and its year to the same branch', async () => {
      const id = await addDate('2026-10-21', south, southYear);
      expect(
        await inBranch(north, (transaction) =>
          transaction.selectFrom('transfer_dates').select('id').where('id', '=', id).execute(),
        ),
      ).toEqual([]);
      expect(await refusal(addDate('2026-10-22', north, southYear))).toMatchObject({
        constraint: 'transfer_dates_year_fkey',
      });
    });

    it('keeps one date per branch among those not removed', async () => {
      expect(await refusal(addDate(FRIDAY))).toMatchObject({
        constraint: 'transfer_dates_branch_date_key',
      });
    });

    it('refuses a past date and one outside its year, and takes today', async () => {
      expect(await refusal(addDate('2026-10-13'))).toMatchObject({
        constraint: 'transfer_dates_past',
      });
      expect(await refusal(addDate('2027-06-02'))).toMatchObject({
        constraint: 'transfer_dates_outside_year',
      });
      // Today was taken in `beforeAll`; a second one is the same date.
      expect(await refusal(addDate(TODAY))).toMatchObject({
        constraint: 'transfer_dates_branch_date_key',
      });
    });

    it('refuses an insert already removed, a change of any other column and a second removal', async () => {
      expect(
        await refusal(
          inBranch(north, (transaction) =>
            transaction
              .insertInto('transfer_dates')
              .values({
                branch_id: north,
                academic_year_id: northYear,
                on_date: '2026-10-23',
                added_by: account,
                added_at: new Date(NOW),
                removed_by: account,
                removed_at: new Date(NOW),
              } as never)
              .execute(),
          ),
        ),
      ).toMatchObject({ code: '42501' });
      const id = await addDate('2026-10-23');
      expect(
        await refusal(
          inBranch(north, (transaction) =>
            transaction
              .updateTable('transfer_dates')
              .set({ on_date: '2026-10-24' } as never)
              .where('id', '=', id)
              .execute(),
          ),
        ),
      ).toMatchObject({ code: '42501' });
      // As the migrator, the guard itself refuses.
      expect(
        await refusal(
          database.migrator
            .updateTable('transfer_dates')
            .set({ on_date: '2026-10-24' })
            .where('id', '=', id)
            .execute(),
        ),
      ).toMatchObject({ constraint: 'transfer_dates_state' });
      expect(
        await refusal(
          database.migrator
            .insertInto('transfer_dates')
            .values({
              branch_id: north,
              academic_year_id: northYear,
              on_date: '2026-10-26',
              added_by: account,
              added_at: new Date(NOW),
              removed_by: account,
              removed_at: new Date(NOW),
            })
            .execute(),
        ),
      ).toMatchObject({ constraint: 'transfer_dates_state' });
      const remove = () =>
        inBranch(north, (transaction) =>
          transaction
            .updateTable('transfer_dates')
            .set({ removed_by: account, removed_at: new Date(NOW) })
            .where('id', '=', id)
            .execute(),
        );
      await remove();
      expect(await refusal(remove())).toMatchObject({ constraint: 'transfer_dates_state' });
      expect(
        await refusal(
          inBranch(north, (transaction) =>
            transaction.deleteFrom('transfer_dates').where('id', '=', id).execute(),
          ),
        ),
      ).toMatchObject({ code: '42501' });
      // A removed date can be added again.
      expect(await addDate('2026-10-23')).toEqual(expect.any(String));
    });

    it('refuses the removal of a date with a scheduled Head Tutor move, takes it once the move is cancelled, and is not held by a move that has begun', async () => {
      const id = await addDate('2026-10-27');
      const { oxford, yale, student } = await pupil();
      const moveId = await move({
        student,
        from: '2026-10-27',
        fromClassId: oxford,
        toClassId: yale,
      });
      const remove = (dateId: string) =>
        inBranch(north, (transaction) =>
          transaction
            .updateTable('transfer_dates')
            .set({ removed_by: account, removed_at: new Date(NOW) })
            .where('id', '=', dateId)
            .execute(),
        );
      expect(await refusal(remove(id))).toMatchObject({ constraint: 'transfer_dates_has_moves' });
      await inBranch(north, (transaction) =>
        transaction
          .updateTable('student_moves')
          .set({ cancelled_at: new Date(NOW) })
          .where('id', '=', moveId)
          .execute(),
      );
      await remove(id);
      // A move of today has begun: it does not hold the date (correction 2).
      const today = await database.migrator
        .selectFrom('transfer_dates')
        .select('id')
        .where('branch_id', '=', north)
        .where('on_date', '=', TODAY)
        .where('removed_at', 'is', null)
        .executeTakeFirst();
      const todayId = today?.id ?? (await addDate(TODAY));
      const begun = await pupil();
      await move({
        student: begun.student,
        from: TODAY,
        fromClassId: begun.oxford,
        toClassId: begun.yale,
      });
      await remove(todayId);
    });
  });

  describe('the Head Tutor guard', () => {
    it('runs after the insert guard of 0050 (the order of the names)', async () => {
      const found = await sql<{ tgname: string }>`
        select tgname from pg_trigger
        where tgrelid = 'student_moves'::regclass and not tgisinternal
          and tgtype & 4 = 4
        order by tgname
      `.execute(database.migrator);
      const names = found.rows.map((row) => row.tgname);
      expect(names.indexOf('student_moves_insert_guard')).toBeGreaterThanOrEqual(0);
      expect(names.indexOf('student_moves_limit_head_tutor')).toBeGreaterThan(
        names.indexOf('student_moves_insert_guard'),
      );
    });

    it('takes a Head Tutor move on a transfer date, today or later, and refuses each broken rule', async () => {
      const { oxford, yale, student } = await pupil();
      const base = { student, fromClassId: oxford, toClassId: yale };
      expect(
        await refusal(
          move({ ...base, from: FRIDAY, kind: 'group' } as Parameters<typeof insertMove>[1]),
        ),
      ).toMatchObject({ constraint: 'student_moves_head_tutor_check' });
      expect(await refusal(move({ ...base, from: FRIDAY, madeBy: null }))).toMatchObject({
        constraint: 'student_moves_head_tutor_check',
      });
      expect(await refusal(move({ ...base, from: FRIDAY, madeBy: other }))).toMatchObject({
        constraint: 'student_moves_head_tutor_assignment',
      });
      const tutor = await assignment(account, 'tutor', north);
      expect(await refusal(move({ ...base, from: FRIDAY, assignmentId: tutor }))).toMatchObject({
        constraint: 'student_moves_head_tutor_assignment',
      });
      const southHeadTutor = await assignment(account, 'head_tutor', south);
      expect(
        await refusal(move({ ...base, from: FRIDAY, assignmentId: southHeadTutor })),
      ).toMatchObject({ constraint: 'student_moves_head_tutor_assignment' });
      const ended = await assignment(
        other,
        'head_tutor',
        north,
        new Date('2026-10-13T09:00:00+05:00'),
      );
      expect(
        await refusal(move({ ...base, from: FRIDAY, assignmentId: ended, madeBy: other })),
      ).toMatchObject({ constraint: 'student_moves_head_tutor_assignment' });
      expect(await refusal(move({ ...base, from: '2026-10-13' }))).toMatchObject({
        constraint: 'student_moves_head_tutor_past',
      });
      expect(await refusal(move({ ...base, from: '2026-10-28' }))).toMatchObject({
        constraint: 'student_moves_head_tutor_date',
      });
      await addDate('2026-10-29', south, southYear);
      expect(await refusal(move({ ...base, from: '2026-10-29' }))).toMatchObject({
        constraint: 'student_moves_head_tutor_date',
      });
      // A date of another year of the branch does not open a move into this year's class.
      await addDate('2027-09-06', north, nextYear);
      expect(await refusal(move({ ...base, from: '2027-09-06' }))).toMatchObject({
        constraint: 'student_moves_head_tutor_date',
      });
      expect(await move({ ...base, from: FRIDAY })).toEqual(expect.any(String));
    });

    it('refuses a removed date', async () => {
      const id = await addDate('2026-10-30');
      await inBranch(north, (transaction) =>
        transaction
          .updateTable('transfer_dates')
          .set({ removed_by: account, removed_at: new Date(NOW) })
          .where('id', '=', id)
          .execute(),
      );
      const { oxford, yale, student } = await pupil();
      expect(
        await refusal(move({ student, from: '2026-10-30', fromClassId: oxford, toClassId: yale })),
      ).toMatchObject({ constraint: 'student_moves_head_tutor_date' });
    });

    it('refuses a third live Head Tutor move of the year, counting no cancelled, undone, other-year or unlimited move', async () => {
      const { oxford, yale, student } = await pupil();
      const base = { student, fromClassId: oxford, toClassId: yale };
      const cancelled = await move({ ...base, from: FRIDAY });
      await inBranch(north, (transaction) =>
        transaction
          .updateTable('student_moves')
          .set({ cancelled_at: new Date(NOW) })
          .where('id', '=', cancelled)
          .execute(),
      );
      // Today's date was removed by an earlier test; it is open again for this one.
      if (
        (await database.migrator
          .selectFrom('transfer_dates')
          .select('id')
          .where('branch_id', '=', north)
          .where('on_date', '=', TODAY)
          .where('removed_at', 'is', null)
          .executeTakeFirst()) === undefined
      ) {
        await addDate(TODAY);
      }
      const undone = await move({ ...base, from: TODAY });
      await inBranch(north, (transaction) =>
        transaction
          .updateTable('student_moves')
          .set({ undone_at: new Date(NOW), reason: 'By mistake.' })
          .where('id', '=', undone)
          .execute(),
      );
      // The Academic Vice Principal's moves neither count nor are limited, on any date.
      await move({ ...base, from: '2026-10-05', assignmentId: null });
      await move({ ...base, from: '2026-10-28', assignmentId: null });
      // A Head Tutor move of another year does not count either.
      const later = await classes.schoolClass(north, nextYear);
      await addDate('2027-09-07', north, nextYear);
      await move({ ...base, toClassId: later, from: '2027-09-07' });
      await move({ ...base, from: MONDAY });
      await move({ ...base, from: TUESDAY });
      expect(await refusal(move({ ...base, from: FRIDAY }))).toMatchObject({
        constraint: 'student_moves_head_tutor_limit',
      });
    });

    it('gives the second of two Head Tutor moves at the same moment the limit, not a deadlock', async () => {
      const { oxford, yale, student } = await pupil();
      const base = { student, fromClassId: oxford, toClassId: yale };
      await move({ ...base, from: FRIDAY });
      // Each side locks the student first, as the application does (`lockStudent`).
      const lockStudent = (transaction: Transaction) =>
        transaction
          .selectFrom('students')
          .select('id')
          .where('id', '=', student)
          .forUpdate()
          .execute();
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let pid = 0;
      let ready: () => void = () => undefined;
      const isReady = new Promise<void>((resolve) => {
        ready = resolve;
      });
      const first = inBranch(north, async (transaction) => {
        await lockStudent(transaction);
        await insertMove(transaction, { ...base, from: MONDAY });
        pid =
          (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)).rows[0]
            ?.pid ?? 0;
        ready();
        await released;
      });
      await isReady;
      const second = refusal(
        inBranch(north, async (transaction) => {
          await lockStudent(transaction);
          await insertMove(transaction, { ...base, from: TUESDAY });
        }),
      );
      await expect
        .poll(
          async () =>
            (
              await sql<{ waiting: number }>`
                select count(*)::int as waiting from pg_stat_activity
                where datname = current_database() and ${pid}::int = any(pg_blocking_pids(pid))
              `.execute(database.migrator)
            ).rows[0]?.waiting ?? 0,
          { timeout: 20_000, interval: 50 },
        )
        .toBeGreaterThan(0);
      release();
      await first;
      expect(await second).toMatchObject({ constraint: 'student_moves_head_tutor_limit' });
    });

    it('makes a removal and a Head Tutor move on the same date meet on the date, in both orders', async () => {
      const blockedBy = async (pid: number) =>
        (
          await sql<{ waiting: number }>`
            select count(*)::int as waiting from pg_stat_activity
            where datname = current_database() and ${pid}::int = any(pg_blocking_pids(pid))
          `.execute(database.migrator)
        ).rows[0]?.waiting ?? 0;
      const held = async (work: (transaction: Transaction) => Promise<void>) => {
        let release: () => void = () => undefined;
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        let pid = 0;
        let ready: () => void = () => undefined;
        const isReady = new Promise<void>((resolve) => {
          ready = resolve;
        });
        const done = inBranch(north, async (transaction) => {
          await work(transaction);
          pid =
            (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction))
              .rows[0]?.pid ?? 0;
          ready();
          await released;
        });
        await isReady;
        return { release, done, pid: () => pid };
      };
      const removeIn = (transaction: Transaction, id: string) =>
        transaction
          .updateTable('transfer_dates')
          .set({ removed_by: account, removed_at: new Date(NOW) })
          .where('id', '=', id)
          .execute();
      // The move first: the removal waits, then sees the move and is refused.
      const one = await addDate('2026-11-02');
      const a = await pupil();
      const moving = await held(async (transaction) => {
        await insertMove(transaction, {
          student: a.student,
          from: '2026-11-02',
          fromClassId: a.oxford,
          toClassId: a.yale,
        });
      });
      const removal = refusal(inBranch(north, (transaction) => removeIn(transaction, one)));
      await expect
        .poll(() => blockedBy(moving.pid()), { timeout: 20_000, interval: 50 })
        .toBeGreaterThan(0);
      moving.release();
      await moving.done;
      expect(await removal).toMatchObject({ constraint: 'transfer_dates_has_moves' });
      // The removal first: the move waits, then finds no open date and is refused.
      const two = await addDate('2026-11-03');
      const b = await pupil();
      const removing = await held((transaction) =>
        removeIn(transaction, two).then(() => undefined),
      );
      const moved = refusal(
        move({ student: b.student, from: '2026-11-03', fromClassId: b.oxford, toClassId: b.yale }),
      );
      await expect
        .poll(() => blockedBy(removing.pid()), { timeout: 20_000, interval: 50 })
        .toBeGreaterThan(0);
      removing.release();
      await removing.done;
      expect(await moved).toMatchObject({ constraint: 'student_moves_head_tutor_date' });
    });
  });
});
