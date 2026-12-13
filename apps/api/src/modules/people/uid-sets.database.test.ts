import { studentNameKey } from '@sodiq/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { moveStudentBranch } from '../../testing/members-kit.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const INSUFFICIENT_PRIVILEGE = '42501';
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

const HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g';
/** Monday 12 October 2026, 09:00 in Tashkent. */
const MOMENT = '2026-10-12T09:00:00+05:00';

interface GivenRow {
  given_student: string;
  given_state: string;
  given_uid: string | null;
  given_grade: number | null;
  given_left: number | null;
  given_tell: boolean;
}

/**
 * Task 11.10, pull request #479 (`04`, UID sets; `edge/developer-rules`, Identifiers: "a unique
 * constraint across the school guarantees it is never used twice"): the table of the sets, the
 * empty UID, `student_uid_give`, `student_uid_waiting` and `uid_sets_left` (db/migrations/0222
 * and 0223), and the merge of a record without a UID. Each state of a student is reached by a
 * fixture where only that condition decides. All names are invented.
 */
describe('the UID sets in the database', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let classes: ClassesKit;
  let north: string;
  let south: string;
  let account: string;
  /** Classes of grade 3 of each branch (grade 3: no other file of this database gives it). */
  let northThird: string;
  let southThird: string;
  let northFifth: string;
  let count = 0;

  const inBranches = <T>(branches: string[], work: (transaction: Transaction) => Promise<T>) =>
    transactions.run(branches, work);

  const give = (branches: string[], ids: string[]) =>
    inBranches(branches, async (transaction) => {
      const found = await sql<GivenRow>`
        select * from student_uid_give(${ids}::uuid[])
      `.execute(transaction);
      return found.rows;
    });

  const waiting = (branches: string[], id: string) =>
    inBranches(branches, async (transaction) => {
      const found = await sql<{ waiting: string | null }>`
        select student_uid_waiting(${id}::uuid) as waiting
      `.execute(transaction);
      return found.rows[0]?.waiting ?? null;
    });

  const setOf = (grade: number) =>
    database.migrator
      .selectFrom('uid_sets')
      .selectAll()
      .where('grade', '=', grade)
      .executeTakeFirstOrThrow();

  /**
   * A student without a UID written by the migrator, the shape the application writes: a status
   * row, the contract row (none, a date alone, or a number and a date), and the class rows given.
   */
  async function student(input: {
    branch: string;
    grade?: number;
    contract?: 'none' | 'dated' | 'full';
    classes?: { classId: string; branch: string; from: string; until: string }[];
    leftOn?: string;
  }): Promise<string> {
    count += 1;
    const last = `Usmonova${'a'.repeat(count % 7)}${String.fromCharCode(97 + (count % 26))}`;
    return database.migrator.transaction().execute(async (transaction) => {
      // The moment of the guards that compare with today (a withdraw of a planned row).
      await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
      const found = await sql<{ id: string }>`select uuidv7() as id`.execute(transaction);
      const id = found.rows[0]?.id ?? '';
      await transaction
        .insertInto('students')
        .values({
          id,
          branch_id: input.branch,
          uid: null,
          first_name: 'Mohira',
          last_name: last,
          name_key: studentNameKey(last, 'Mohira'),
          sex: 'female',
          birth_date: '2017-03-02',
          grade: input.grade ?? 3,
          starts_on: '2026-09-02',
          created_by: account,
        })
        .execute();
      const contract = input.contract ?? 'full';
      await transaction
        .insertInto('student_contracts')
        .values({
          student_id: id,
          branch_id: input.branch,
          number: contract === 'full' ? `DB-${String(count)}` : null,
          signed_on: contract === 'none' ? null : '2026-08-20',
        })
        .execute();
      await transaction
        .insertInto('student_statuses')
        .values({
          student_id: id,
          branch_id: input.branch,
          status: 'active',
          valid_from: '2026-09-02',
          cause: 'start',
        })
        .execute();
      for (const row of input.classes ?? []) {
        // Written open, then ended as the application ends one (an ended row is never inserted).
        const written = await transaction
          .insertInto('class_memberships')
          .values({
            branch_id: row.branch,
            student_id: id,
            class_id: row.classId,
            valid_from: row.from,
            valid_until: '2027-06-01',
            own_until: '2027-06-01',
            cause: 'placement',
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        if (row.until === row.from) {
          await transaction
            .updateTable('class_memberships')
            .set({ valid_until: row.from, ended_by: 'withdrawn' })
            .where('id', '=', written.id)
            .execute();
        }
      }
      // A leaving, as the application writes one: the status cut, the inactive row, the class
      // rows cut on the day and named by it.
      if (input.leftOn !== undefined) {
        await transaction
          .updateTable('student_statuses')
          .set({ valid_until: input.leftOn })
          .where('student_id', '=', id)
          .execute();
        const status = await transaction
          .insertInto('student_statuses')
          .values({
            student_id: id,
            branch_id: input.branch,
            status: 'inactive',
            valid_from: input.leftOn,
            cause: 'leaving',
            reason: 'Moved away',
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await transaction
          .updateTable('class_memberships')
          .set({ valid_until: input.leftOn, ended_by: 'leaving', leaving_id: status.id })
          .where('student_id', '=', id)
          .execute();
      }
      return id;
    });
  }

  const inClass = (classId: string, branch = north, from = '2026-09-02') => [
    { classId, branch, from, until: '2027-06-01' },
  ];

  /** A UID held by a student of the branch, as a correction or a UID from before writes it. */
  async function holdUid(branch: string, uid: string): Promise<string> {
    const id = await student({ branch, contract: 'none' });
    await database.migrator.transaction().execute(async (transaction) => {
      await transaction
        .insertInto('student_uids')
        .values({ uid, student_id: id, branch_id: branch, held_from: new Date(MOMENT) })
        .execute();
      await transaction.updateTable('students').set({ uid }).where('id', '=', id).execute();
    });
    return id;
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    transactions = new Transactions(database.app, new FixedClock(MOMENT));
    classes = new ClassesKit(database.migrator);
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
    account = (
      await database.migrator
        .insertInto('accounts')
        .values({
          login: 'd.usmonova',
          password_hash: HASH,
          must_change_password: false,
          created_at: new Date(MOMENT),
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    const northYear = await classes.year(north);
    const southYear = await classes.year(south);
    northThird = await classes.schoolClass(north, northYear, { grade: 3, maxSize: 60 });
    southThird = await classes.schoolClass(south, southYear, { grade: 3, maxSize: 60 });
    northFifth = await classes.schoolClass(north, northYear, { grade: 5, maxSize: 60 });
  });

  afterAll(async () => {
    await database.destroy();
  });

  describe('the table', () => {
    it('holds the twelve sets of `04` with the last number given before the platform', async () => {
      const sets = await database.migrator
        .selectFrom('uid_sets')
        .select(['grade', 'prefix', 'separator', 'last_number', 'low_told_at'])
        .orderBy('grade')
        .execute();
      expect(
        sets.map((set) => [set.grade, `${set.prefix}${set.separator}`, set.last_number]),
      ).toEqual([
        [0, '26-', 70],
        [1, '2601', 131],
        [2, '2602', 133],
        [3, '2603', 103],
        [4, '2604', 73],
        [5, '2605', 144],
        [6, '2606', 96],
        [7, '2607', 148],
        [8, '2507', 165],
        [9, '2407', 194],
        [10, '2307', 230],
        [11, '2308', 201],
      ]);
      expect(sets.every((set) => set.low_told_at === null)).toBe(true);
    });

    it('is read, never written, by the application', async () => {
      for (const write of [
        sql`update uid_sets set last_number = 500 where grade = 1`,
        sql`insert into uid_sets (grade, prefix, separator, last_number) values (12, '2612', '', 0)`,
        sql`delete from uid_sets where grade = 1`,
      ]) {
        await expect(
          inBranches([north], (transaction) => write.execute(transaction)),
        ).rejects.toMatchObject({
          code: INSUFFICIENT_PRIVILEGE,
        });
      }
      expect((await setOf(1)).last_number).toBe(131);
      await expect(
        inBranches([north], (transaction) =>
          sql`select * from student_uid_state(${north}::uuid)`.execute(transaction),
        ),
      ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    });

    it('keeps a number between 0 and 999', async () => {
      await expect(
        database.migrator
          .updateTable('uid_sets')
          .set({ last_number: 1000 })
          .where('grade', '=', 1)
          .execute(),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });
  });

  describe('the empty UID', () => {
    it('stores two students without a UID, and a UID stays unique by key', async () => {
      await student({ branch: north, contract: 'none' });
      await student({ branch: north, contract: 'none' });
      await holdUid(north, 'EMPTY-1');
      await expect(holdUid(south, 'empty-1')).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    });
  });

  describe('student_uid_give', () => {
    it('answers each state from the one condition that decides it', async () => {
      const held = await holdUid(north, 'STATE-1');
      const noContract = await student({
        branch: north,
        contract: 'none',
        classes: inClass(northThird),
      });
      const dated = await student({
        branch: north,
        contract: 'dated',
        classes: inClass(northThird),
      });
      const noClass = await student({ branch: north });
      const withdrawn = await student({
        branch: north,
        classes: [{ classId: northThird, branch: north, from: '2026-11-02', until: '2026-11-02' }],
      });
      const left = await student({
        branch: north,
        classes: inClass(northThird),
        leftOn: '2026-10-05',
      });
      const leaving = await student({
        branch: north,
        classes: inClass(northThird),
        leftOn: '2026-11-30',
      });
      const ready = await student({ branch: north, classes: inClass(northThird) });
      const before = await setOf(3);
      const rows = await give(
        [north],
        [held, noContract, dated, noClass, withdrawn, left, leaving, ready],
      );
      expect(rows.map((row) => row.given_state)).toEqual([
        'has_uid',
        'contract',
        'contract',
        'class',
        'class',
        'not_active',
        'given',
        'given',
      ]);
      expect(rows.slice(6).map((row) => row.given_uid)).toEqual([
        `2603${String(before.last_number + 1).padStart(3, '0')}`,
        `2603${String(before.last_number + 2).padStart(3, '0')}`,
      ]);
      expect((await setOf(3)).last_number).toBe(before.last_number + 2);
      const written = await database.migrator
        .selectFrom('students')
        .select(['id', 'uid'])
        .where('id', 'in', [leaving, ready])
        .orderBy('id')
        .execute();
      expect(written.map((row) => row.uid).sort()).toEqual(
        rows
          .slice(6)
          .map((row) => row.given_uid)
          .sort(),
      );
      const reserved = await database.migrator
        .selectFrom('student_uids')
        .select(['uid', 'branch_id', 'held_from'])
        .where('student_id', '=', ready)
        .execute();
      expect(reserved).toEqual([
        { uid: rows[7]?.given_uid, branch_id: north, held_from: new Date(MOMENT) },
      ]);
      // A full set: nothing written.
      await database.migrator
        .updateTable('uid_sets')
        .set({ last_number: 999 })
        .where('grade', '=', 5)
        .execute();
      const full = await student({ branch: north, grade: 5, classes: inClass(northFifth) });
      expect((await give([north], [full])).map((row) => row.given_state)).toEqual(['set_full']);
      expect(await waiting([north], full)).toBe('set_full');
      expect((await setOf(5)).last_number).toBe(999);
      await database.migrator
        .updateTable('uid_sets')
        .set({ last_number: 144 })
        .where('grade', '=', 5)
        .execute();
      // What each record waits for.
      expect(
        await Promise.all([held, noContract, noClass, left].map((id) => waiting([north], id))),
      ).toEqual([null, 'contract', 'class', 'not_active']);
    });

    it('refuses a student of another branch or an unknown one, telling nothing, and writes nothing', async () => {
      const southern = await student({ branch: south, classes: inClass(southThird, south) });
      const before = await setOf(3);
      for (const id of [southern, '0199a000-0000-7000-8000-000000000999']) {
        await expect(give([north], [id])).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
        // The same answer as for a student who has a UID: neither existence nor state is told.
        expect(await waiting([north], id)).toBeNull();
      }
      expect((await setOf(3)).last_number).toBe(before.last_number);
      expect(
        (
          await database.migrator
            .selectFrom('students')
            .select('uid')
            .where('id', '=', southern)
            .executeTakeFirstOrThrow()
        ).uid,
      ).toBeNull();
    });

    it('takes the grade of the first class in another branch, with only the own branch in the filter', async () => {
      // A student of the south in 3rd grade, moved to the north (task 3.3): the class row stays
      // with the south, which the north's filter hides.
      const moved = await student({ branch: south, classes: inClass(southThird, south) });
      await moveStudentBranch(database.migrator, moved, south, north, MOMENT);
      const third = await setOf(3);
      const [row] = await give([north], [moved]);
      expect(row).toMatchObject({
        given_state: 'given',
        given_grade: 3,
        given_uid: `2603${String(third.last_number + 1).padStart(3, '0')}`,
      });
    });

    it('skips a number held by key, corrected-away ones included, and counts only free numbers as left', async () => {
      const before = await setOf(3);
      const next = (n: number) => `2603${String(before.last_number + n).padStart(3, '0')}`;
      // The next number held in another case with spaces removed, in another branch.
      await holdUid(south, ` ${next(1)}`.trim());
      // The one after, held by a student and corrected away: still reserved for good.
      const corrected = await holdUid(north, next(2));
      await database.migrator.transaction().execute(async (transaction) => {
        await transaction
          .insertInto('student_uids')
          .values({
            uid: 'CORR-3',
            student_id: corrected,
            branch_id: north,
            held_from: new Date(MOMENT),
          })
          .execute();
        await transaction
          .updateTable('students')
          .set({ uid: 'CORR-3' })
          .where('id', '=', corrected)
          .execute();
      });
      // A number far above the count, typed by a correction.
      await holdUid(north, '2603990');
      const left = await inBranches([north], async (transaction) => {
        const found = await sql<{ grade: number; numbers_left: number }>`
          select grade, numbers_left from uid_sets_left() where grade = 3
        `.execute(transaction);
        return found.rows[0]?.numbers_left;
      });
      expect(left).toBe(999 - before.last_number - 3);
      const ready = await student({ branch: north, classes: inClass(northThird) });
      const [row] = await give([north], [ready]);
      expect(row?.given_uid).toBe(next(3));
      expect(row?.given_left).toBe(999 - before.last_number - 4);
    });
  });

  describe('at the same moment', () => {
    /**
     * Review correction 2 and the plan's same-moment line: two imports of two branches give UIDs
     * of two sets in opposite contract-date orders. Each takes the students, then the sets by
     * grade, before any write: the second waits for the first and both commit, never a deadlock.
     */
    it('gives two branches their UIDs of two sets named in opposite orders, the second waiting', async () => {
      const southFifth = await classes.schoolClass(
        south,
        await database.migrator
          .selectFrom('academic_years')
          .select('id')
          .where('branch_id', '=', south)
          .executeTakeFirstOrThrow()
          .then((row) => row.id),
        { grade: 5, maxSize: 60 },
      );
      const northFive = await student({ branch: north, grade: 5, classes: inClass(northFifth) });
      const northThree = await student({ branch: north, classes: inClass(northThird) });
      const southThree = await student({ branch: south, classes: inClass(southThird, south) });
      const southFive = await student({
        branch: south,
        grade: 5,
        classes: inClass(southFifth, south),
      });
      const third = await setOf(3);
      const fifth = await setOf(5);
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let ready: (pid: number) => void = () => undefined;
      const isReady = new Promise<number>((resolve) => {
        ready = resolve;
      });
      // The north names grade 5 first; held open after its give.
      const first = inBranches([north], async (transaction) => {
        const found = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(
          transaction,
        );
        await sql`select * from student_uid_give(${[northFive, northThree]}::uuid[])`.execute(
          transaction,
        );
        ready(found.rows[0]?.pid ?? 0);
        await released;
      });
      const pid = await isReady;
      // The south names grade 3 first.
      const second = give([south], [southThree, southFive]);
      await expect
        .poll(
          async () => {
            const found = await sql<{ n: number }>`
              select count(*)::int as n from pg_stat_activity a
              where a.datname = current_database() and ${pid}::int = any (pg_blocking_pids(a.pid))
            `.execute(database.migrator);
            return found.rows[0]?.n ?? 0;
          },
          { timeout: 20_000, interval: 50 },
        )
        .toBe(1);
      release();
      await first;
      const rows = await second;
      expect(rows.map((row) => row.given_state)).toEqual(['given', 'given']);
      const uidOf = async (id: string) =>
        (
          await database.migrator
            .selectFrom('students')
            .select('uid')
            .where('id', '=', id)
            .executeTakeFirstOrThrow()
        ).uid;
      expect(await Promise.all([northFive, northThree, southThree, southFive].map(uidOf))).toEqual([
        `2605${String(fifth.last_number + 1).padStart(3, '0')}`,
        `2603${String(third.last_number + 1).padStart(3, '0')}`,
        `2603${String(third.last_number + 2).padStart(3, '0')}`,
        `2605${String(fifth.last_number + 2).padStart(3, '0')}`,
      ]);
    });
  });

  describe('the merge of a record without a UID (0222)', () => {
    it('stores a merge whose merged record had no UID, and still checks one that had', async () => {
      const kept = await holdUid(north, 'MERGE-KEPT');
      const empty = await student({ branch: north, contract: 'none' });
      const write = (merged: string, mergedUid: string | null, mergedUids: string[]) =>
        database.migrator
          .insertInto('student_merges')
          .values({
            branch_id: north,
            kept_id: kept,
            merged_id: merged,
            merged_branch_id: north,
            kept_uid: 'MERGE-KEPT',
            merged_uid: mergedUid,
            merged_uids: mergedUids,
            merged_record: JSON.stringify({ id: merged }),
            left_rows: '{}',
            reason: 'Created twice by mistake',
            merged_by: account,
            merged_at: new Date(MOMENT),
          })
          .execute();
      // A UID named for a record that has none, or none listed for a UID: refused.
      await expect(write(empty, null, ['X'])).rejects.toMatchObject({ code: CHECK_VIOLATION });
      const other = await holdUid(north, 'MERGE-OTHER');
      await expect(write(other, 'MERGE-OTHER', [])).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      // The guard of 0054 compares the empty UID with the record's.
      await expect(
        database.migrator.transaction().execute(async (transaction) => {
          await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
          await transaction
            .insertInto('student_merges')
            .values({
              branch_id: north,
              kept_id: kept,
              merged_id: empty,
              merged_branch_id: north,
              kept_uid: 'MERGE-KEPT',
              merged_uid: null,
              merged_uids: [],
              merged_record: JSON.stringify({ id: empty }),
              left_rows: '{}',
              reason: 'Created twice by mistake',
              merged_by: account,
              merged_at: new Date(MOMENT),
            })
            .execute();
        }),
      ).resolves.toBeUndefined();
    });
  });
});
