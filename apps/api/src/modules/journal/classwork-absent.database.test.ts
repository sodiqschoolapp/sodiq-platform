import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { CellsKit } from '../../testing/cells-kit.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { migrateHoldingBack } from '../../testing/held-back-migration.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const CHECK_VIOLATION = '23514';
const MOMENT = '2026-11-20T18:00:00+05:00';
const MIGRATION = '0208_journal_rules.sql';

/** The error a promise was refused with, or a failure when it was not refused. */
async function refusal(work: Promise<unknown>): Promise<{ code?: string; constraint?: string }> {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; constraint?: string };
  }
  throw new Error('The database did not refuse it.');
}

const REFUSED = { code: CHECK_VIOLATION, constraint: 'journal_cell_classwork_absent' };

type Kind = 'classwork' | 'homework';

// Task 11.43 (0208, pull request #436): a student marked absent (0) or skipped (3) holds no
// classwork number and no "not graded" in that lesson (the owner, 2 December 2026); a homework
// is never checked. The trigger is checked at the commit, takes an advisory lock of (lesson,
// student) first, and reads the rows as they are then; a pair stored before the migration is
// left alone until one of its two cells is written again with a value. Every refused branch is
// reached on an insert and on an update, written as the application in a transaction with the
// moment. The database is migrated without 0208 first, so a pair stored before it is a real one,
// and the migration is shown to change no row. Names are invented.
describe('no classwork entry on an absent or skipped student, in the database', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let clock: FixedClock;
  let cells: CellsKit;
  let branch: string;
  let teacher: string;
  let pupils: string[];
  let lessons: string[];
  let year: string;
  let classId: string;
  let next = 0;
  /** The pair stored before 0208: its lesson, student, classwork and homework. */
  let old: { lesson: string; student: string; classwork: string; homework: string };
  let before: unknown[];
  let after: unknown[];

  /** A fresh student of the class, and a fresh lesson where the student has no cell yet. */
  const fresh = () => {
    const student = pupils[next] ?? '';
    const lesson = lessons[next] ?? '';
    next += 1;
    return { student, lesson };
  };

  const asApp = <T>(work: (transaction: Transaction) => Promise<T>): Promise<T> =>
    transactions.run([branch], async (transaction) => {
      await transaction
        .insertInto('audit_log')
        .values({ occurred_at: new Date(MOMENT), branch_id: branch, action: 'test.classwork' })
        .execute();
      return work(transaction);
    });

  /** A work with a total at a lesson, as the migrator writes one (the kit's way). */
  const work = async (lesson: string, kind: Kind, database_ = database.migrator) => {
    const taken = await database_
      .selectFrom('journal_works')
      .select('id')
      .where('source_lesson_id', '=', lesson)
      .execute();
    const row = await database_
      .insertInto('journal_works')
      .values({
        branch_id: branch,
        lesson_id: lesson,
        source_lesson_id: lesson,
        position: taken.length + 1,
        kind,
        title: `${kind} ${String(taken.length + 1)}`,
        total: 10,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  };

  const insertCell = (
    transaction: Transaction,
    input: {
      lesson: string;
      student: string;
      workId: string | null;
      mark?: number | null;
      score?: number | null;
      notGraded?: boolean;
    },
  ) =>
    transaction
      .insertInto('journal_cells')
      .values({
        branch_id: branch,
        lesson_id: input.lesson,
        student_id: input.student,
        work_id: input.workId,
        mark: input.mark ?? null,
        score: input.score ?? null,
        not_graded: input.notGraded ?? false,
        version: 1,
        changed_by: teacher,
        changed_how: 'entry',
        changed_at: new Date(MOMENT),
      })
      .returning('id')
      .executeTakeFirstOrThrow();

  const updateCell = (
    transaction: Transaction,
    id: string,
    values: { mark?: number | null; score?: number | null; not_graded?: boolean },
  ) =>
    transaction
      .updateTable('journal_cells')
      .set({ ...values, changed_by: teacher, changed_how: 'entry' })
      .where('id', '=', id)
      .execute();

  /** A cell saved in a transaction of its own; answers its id. */
  const saved = (input: Parameters<typeof insertCell>[1]) =>
    asApp(async (transaction) => (await insertCell(transaction, input)).id);

  beforeAll(async () => {
    database = await createTestDatabase({ empty: true });
    const held = await migrateHoldingBack(database.migrationUrl, MIGRATION, {
      follows: ['0209_journal_work_delete.sql', '0210_classwork_guard_on_change.sql'],
    });
    clock = new FixedClock(MOMENT);
    transactions = new Transactions(database.app, clock);
    cells = await CellsKit.create(database.migrator);
    branch = await insertBranch(database.migrator, 'North');
    ({ year } = await cells.lessons.year(branch));
    classId = await cells.lessons.load.classes.schoolClass(branch, year, { grade: 7 });
    pupils = await cells.lessons.pupils(branch, classId, 24);
    teacher = await cells.lessons.load.classes.account();
    lessons = [];
    // Five days: the kit's twelve times never meet on one day.
    const days = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'];
    for (let index = 0; index < 24; index += 1) {
      lessons.push(await cells.lesson(branch, year, classId, days[index % days.length] ?? ''));
    }
    // A pair stored before 0208: a classwork number and a homework number on a student marked 0.
    const pair = fresh();
    const classwork = await work(pair.lesson, 'classwork');
    const homework = await work(pair.lesson, 'homework');
    await asApp(async (transaction) => {
      await insertCell(transaction, { ...pair, workId: null, mark: 0 });
      await insertCell(transaction, { ...pair, workId: classwork, score: 7 });
      await insertCell(transaction, { ...pair, workId: homework, score: 6 });
    });
    old = { ...pair, classwork, homework };
    const snapshot = async () => [
      ...(await sql`select * from journal_cells order by id`.execute(database.migrator)).rows,
      ...(await sql`select * from journal_works order by id`.execute(database.migrator)).rows,
      ...(await sql`select * from lesson_plan_works order by id`.execute(database.migrator)).rows,
      ...(await sql`select * from past_works order by id`.execute(database.migrator)).rows,
    ];
    before = await snapshot();
    await held.applyHeldBack();
    after = await snapshot();
  }, 180_000);

  afterAll(async () => {
    await database.destroy();
  });

  it('changes no stored row (stop-list item 3)', () => {
    expect(before.length).toBeGreaterThan(0);
    expect(after).toEqual(before);
  });

  describe('a classwork number', () => {
    it('is refused when inserted on a student marked 0', async () => {
      const { lesson, student } = fresh();
      const classwork = await work(lesson, 'classwork');
      await saved({ lesson, student, workId: null, mark: 0 });
      const error = await refusal(
        asApp((transaction) =>
          insertCell(transaction, { lesson, student, workId: classwork, score: 5 }),
        ),
      );
      expect(error).toMatchObject(REFUSED);
    });

    it('is refused when updated onto a student marked 3', async () => {
      const { lesson, student } = fresh();
      const classwork = await work(lesson, 'classwork');
      await saved({ lesson, student, workId: null, mark: 3 });
      // An empty classwork cell (a number cleared): the trigger lets it through.
      const cell = await saved({ lesson, student, workId: classwork });
      const error = await refusal(
        asApp((transaction) => updateCell(transaction, cell, { score: 4 })),
      );
      expect(error).toMatchObject(REFUSED);
    });
  });

  describe('a classwork "not graded"', () => {
    it('is refused when inserted on a student marked 0', async () => {
      const { lesson, student } = fresh();
      const classwork = await work(lesson, 'classwork');
      await saved({ lesson, student, workId: null, mark: 0 });
      const error = await refusal(
        asApp((transaction) =>
          insertCell(transaction, { lesson, student, workId: classwork, notGraded: true }),
        ),
      );
      expect(error).toMatchObject(REFUSED);
    });

    it('is refused when updated onto a student marked 3', async () => {
      const { lesson, student } = fresh();
      const classwork = await work(lesson, 'classwork');
      await saved({ lesson, student, workId: null, mark: 3 });
      const cell = await saved({ lesson, student, workId: classwork });
      const error = await refusal(
        asApp((transaction) => updateCell(transaction, cell, { not_graded: true })),
      );
      expect(error).toMatchObject(REFUSED);
    });
  });

  describe('a mark of 0 or 3', () => {
    it('is refused when inserted for a student with a classwork number', async () => {
      const { lesson, student } = fresh();
      const classwork = await work(lesson, 'classwork');
      await saved({ lesson, student, workId: classwork, score: 8 });
      const error = await refusal(
        asApp((transaction) => insertCell(transaction, { lesson, student, workId: null, mark: 0 })),
      );
      expect(error).toMatchObject(REFUSED);
    });

    it('is refused when inserted for a student with a classwork "not graded"', async () => {
      const { lesson, student } = fresh();
      const classwork = await work(lesson, 'classwork');
      await saved({ lesson, student, workId: classwork, notGraded: true });
      const error = await refusal(
        asApp((transaction) => insertCell(transaction, { lesson, student, workId: null, mark: 3 })),
      );
      expect(error).toMatchObject(REFUSED);
    });

    it('is refused when a mark is updated to it for a student with a classwork number', async () => {
      const { lesson, student } = fresh();
      const classwork = await work(lesson, 'classwork');
      const mark = await saved({ lesson, student, workId: null, mark: 1 });
      await saved({ lesson, student, workId: classwork, score: 8 });
      const error = await refusal(
        asApp((transaction) => updateCell(transaction, mark, { mark: 3 })),
      );
      expect(error).toMatchObject(REFUSED);
    });

    it('is refused when a mark is updated to it for a student with a classwork "not graded"', async () => {
      const { lesson, student } = fresh();
      const classwork = await work(lesson, 'classwork');
      const mark = await saved({ lesson, student, workId: null, mark: 2 });
      await saved({ lesson, student, workId: classwork, notGraded: true });
      const error = await refusal(
        asApp((transaction) => updateCell(transaction, mark, { mark: 0 })),
      );
      expect(error).toMatchObject(REFUSED);
    });
  });

  it('never checks a homework: a number and "not graded" on students marked 0 and 3', async () => {
    const one = fresh();
    const homework = await work(one.lesson, 'homework');
    await saved({ ...one, workId: null, mark: 0 });
    await saved({ ...one, workId: homework, score: 9 });
    const two = fresh();
    const other = await work(two.lesson, 'homework');
    await saved({ ...two, workId: other, notGraded: true });
    await saved({ ...two, workId: null, mark: 3 });
    const stored = await database.migrator
      .selectFrom('journal_cells')
      .select(['work_id', 'score', 'not_graded'])
      .where('work_id', 'in', [homework, other])
      .orderBy('work_id')
      .execute();
    expect(stored).toHaveLength(2);
  });

  it('takes a mark and its cleared classwork in one save, the mark first', async () => {
    const { lesson, student } = fresh();
    const classwork = await work(lesson, 'classwork');
    const mark = await saved({ lesson, student, workId: null, mark: 1 });
    const cell = await saved({ lesson, student, workId: classwork, score: 8 });
    await asApp(async (transaction) => {
      await updateCell(transaction, mark, { mark: 0 });
      await updateCell(transaction, cell, { score: null });
    });
    const row = await database.migrator
      .selectFrom('journal_cells')
      .select(['mark'])
      .where('id', '=', mark)
      .executeTakeFirstOrThrow();
    expect(row.mark).toBe(0);
  });

  it('takes a mark and its cleared classwork in one save, the classwork first', async () => {
    const { lesson, student } = fresh();
    const classwork = await work(lesson, 'classwork');
    const mark = await saved({ lesson, student, workId: null, mark: 2 });
    const cell = await saved({ lesson, student, workId: classwork, notGraded: true });
    await asApp(async (transaction) => {
      await updateCell(transaction, cell, { not_graded: false });
      await updateCell(transaction, mark, { mark: 3 });
    });
    const row = await database.migrator
      .selectFrom('journal_cells')
      .select(['mark'])
      .where('id', '=', mark)
      .executeTakeFirstOrThrow();
    expect(row.mark).toBe(3);
  });

  describe('a pair stored before 0208', () => {
    it('is left alone by a write of its homework', async () => {
      const cell = await database.migrator
        .selectFrom('journal_cells')
        .select('id')
        .where('work_id', '=', old.homework)
        .executeTakeFirstOrThrow();
      await asApp((transaction) => updateCell(transaction, cell.id, { score: 10 }));
    });

    it('is refused when its classwork cell is written again with a value', async () => {
      const cell = await database.migrator
        .selectFrom('journal_cells')
        .select('id')
        .where('work_id', '=', old.classwork)
        .executeTakeFirstOrThrow();
      const error = await refusal(
        asApp((transaction) => updateCell(transaction, cell.id, { score: 6 })),
      );
      expect(error).toMatchObject(REFUSED);
    });

    it('is refused when its mark is written again as 3, and taken once the classwork is cleared', async () => {
      const mark = await database.migrator
        .selectFrom('journal_cells')
        .select('id')
        .where('lesson_id', '=', old.lesson)
        .where('student_id', '=', old.student)
        .where('work_id', 'is', null)
        .executeTakeFirstOrThrow();
      const error = await refusal(
        asApp((transaction) => updateCell(transaction, mark.id, { mark: 3 })),
      );
      expect(error).toMatchObject(REFUSED);
      const cell = await database.migrator
        .selectFrom('journal_cells')
        .select('id')
        .where('work_id', '=', old.classwork)
        .executeTakeFirstOrThrow();
      // A cleared number always passes; then the mark is taken.
      await asApp((transaction) => updateCell(transaction, cell.id, { score: null }));
      await asApp((transaction) => updateCell(transaction, mark.id, { mark: 3 }));
    });
  });

  describe('two saves at the same moment', () => {
    /** Whether the backend of `pid` waits on the held backend `heldPid`. */
    const blockedBy = async (heldPid: number) => {
      const found = await sql<{ n: number }>`
        select count(*)::int as n from pg_stat_activity a
        where a.datname = current_database() and ${heldPid}::int = any(pg_blocking_pids(a.pid))
      `.execute(database.migrator);
      return (found.rows[0]?.n ?? 0) > 0;
    };

    /**
     * The held side writes its cell and runs its check at once (`set constraints … immediate`),
     * taking the advisory lock; the other side writes its cell, reaches its own check at its
     * commit and waits there on the held pid; the held side commits, and the waiting side reads
     * the committed cell and is refused.
     */
    const race = async (held: 'number' | 'mark') => {
      const { lesson, student } = fresh();
      const classwork = await work(lesson, 'classwork');
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let heldPid = 0;
      let ready: () => void = () => undefined;
      const isReady = new Promise<void>((resolve) => {
        ready = resolve;
      });
      const heldSide = asApp(async (transaction) => {
        const pid = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction);
        heldPid = pid.rows[0]?.pid ?? 0;
        if (held === 'number') {
          await insertCell(transaction, { lesson, student, workId: classwork, score: 5 });
        } else {
          await insertCell(transaction, { lesson, student, workId: null, mark: 0 });
        }
        await sql`set constraints journal_cells_classwork_absent, journal_cells_classwork_absent_insert immediate`.execute(
          transaction,
        );
        ready();
        await released;
      });
      await isReady;
      const other = new Promise<unknown>((resolve) => {
        asApp((transaction) =>
          held === 'number'
            ? insertCell(transaction, { lesson, student, workId: null, mark: 0 })
            : insertCell(transaction, { lesson, student, workId: classwork, score: 5 }),
        ).then(
          () => {
            resolve(undefined);
          },
          (error: unknown) => {
            resolve(error);
          },
        );
      });
      let waited = false;
      for (let tries = 0; tries < 400 && !waited; tries += 1) {
        waited = await blockedBy(heldPid);
        if (!waited) await new Promise((resolve) => setTimeout(resolve, 25));
      }
      release();
      await heldSide;
      return { waited, error: await other };
    };

    it('refuses a mark of 0 saved while a classwork number of the student commits', async () => {
      const { waited, error } = await race('number');
      expect(waited).toBe(true);
      expect(error).toMatchObject(REFUSED);
    });

    it('refuses a classwork number saved while a mark of 0 of the student commits', async () => {
      const { waited, error } = await race('mark');
      expect(waited).toBe(true);
      expect(error).toMatchObject(REFUSED);
    });
  });
});
