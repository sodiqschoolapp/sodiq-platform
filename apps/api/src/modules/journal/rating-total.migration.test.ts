import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../database/database.js';
import { migrate } from '../../database/migrate.js';
import { createDatabase } from '../../database/database.js';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { CellsKit } from '../../testing/cells-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

/**
 * Migration 0227, the rating exam's total (the owner's spec change of 25 December 2026). It changes
 * the type of `journal_rating_entries.score` and of the history's scores from `smallint` to
 * `work_amount`, which PL/pgSQL triggers read (`.claude/rules/database.md`, found by the migration
 * test of task 11.25b): the running version's pooled connection, which wrote before the migration,
 * must still write after it, and every exam written before it keeps its scores and results with the
 * total 100.
 */
const MIGRATIONS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../../db/migrations',
);
const TOTAL = '0227_rating_exam_total.sql';
const BEFORE = '2026-10-20T12:00:00+05:00';
const AFTER = '2026-10-20T13:00:00+05:00';

/** Writes as the migrator at a moment, as the code before 0227 wrote its rows. */
const at = <T>(
  migrator: Database,
  moment: string,
  work: (transaction: Transaction) => Promise<T>,
): Promise<T> =>
  migrator.transaction().execute(async (transaction) => {
    await sql`select set_config('app.now', ${new Date(moment).toISOString()}, true)`.execute(
      transaction,
    );
    return work(transaction);
  });

describe('migration 0227 gives every rating exam the total 100 and decimal scores', () => {
  let database: TestDatabase;
  let directory: string;
  let single: Database;
  let branch: string;
  let teacher: string;
  let exam: string;
  let entry: string;
  let pidBefore: number;

  /** A save of the entry's score through the application's one pooled connection. */
  const save = (moment: string, score: number, reason: string) =>
    new Transactions(single, new FixedClock(moment)).run([branch], async (transaction) => {
      await transaction
        .insertInto('audit_log')
        .values({ occurred_at: new Date(moment), branch_id: branch, action: 'test.save' })
        .execute();
      await transaction
        .updateTable('journal_rating_entries')
        .set({ kind: 'score', score, reason, changed_by: teacher, changed_how: 'entry' })
        .where('id', '=', entry)
        .execute();
      const pid = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction);
      return pid.rows[0]?.pid ?? -1;
    });

  beforeAll(async () => {
    database = await createTestDatabase({ empty: true });
    directory = await mkdtemp(path.join(tmpdir(), 'sodiq-rating-total-'));
    for (const name of (await readdir(MIGRATIONS)).filter((one) => one.endsWith('.sql'))) {
      if (name < TOTAL) await copyFile(path.join(MIGRATIONS, name), path.join(directory, name));
    }
    await migrate({ connectionString: database.migrationUrl, directory });
    const migrator = database.migrator;

    const kit = await CellsKit.create(migrator);
    branch = await insertBranch(migrator, 'North');
    const { year, quarters } = await kit.lessons.year(branch);
    const classId = await kit.lessons.load.classes.schoolClass(branch, year, { grade: 7 });
    const [student] = await kit.lessons.pupils(branch, classId, 1);
    teacher = await kit.lessons.load.classes.account();
    const subject = await kit.lessons.load.classes.subject({
      grades: [7],
      journalType: 'graded',
    });
    await migrator
      .updateTable('subjects')
      .set({ rating_exam: true })
      .where('id', '=', subject)
      .execute();
    const journal = await migrator
      .insertInto('journals')
      .values({
        branch_id: branch,
        academic_year_id: year,
        class_id: classId,
        subject_id: subject,
        runs: sql`'{[2026-09-01,)}'::datemultirange`,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const quarter = quarters[0] ?? '';
    const written = await at(migrator, BEFORE, async (transaction) => {
      const row = await transaction
        .insertInto('journal_rating_exams')
        .values({
          branch_id: branch,
          journal_id: journal.id,
          quarter_id: quarter,
          exam_date: '2026-10-12',
          version: 1,
          changed_by: teacher,
          changed_at: new Date(BEFORE),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const stored = await transaction
        .insertInto('journal_rating_entries')
        .values({
          branch_id: branch,
          rating_exam_id: row.id,
          student_id: student ?? '',
          kind: 'score',
          score: 49,
          version: 1,
          changed_by: teacher,
          changed_how: 'entry',
          changed_at: new Date(BEFORE),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return { exam: row.id, entry: stored.id };
    });
    exam = written.exam;
    entry = written.entry;

    // The running version's pooled connection writes before the migration.
    single = createDatabase(database.appUrl, { max: 1 });
    pidBefore = await save(BEFORE, 50, 'A retake.');

    await copyFile(path.join(MIGRATIONS, TOTAL), path.join(directory, TOTAL));
    await migrate({ connectionString: database.migrationUrl, directory });
  }, 300_000);

  afterAll(async () => {
    await single.destroy();
    await database.destroy();
    await rm(directory, { recursive: true, force: true });
  });

  it('gives the exam written before it the total 100 and keeps its score and history as they were', async () => {
    const row = await database.migrator
      .selectFrom('journal_rating_exams')
      .select(['total', 'version'])
      .where('id', '=', exam)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ total: 100, version: 1 });
    const stored = await database.migrator
      .selectFrom('journal_rating_entries')
      .select(['score', 'version'])
      .where('id', '=', entry)
      .executeTakeFirstOrThrow();
    expect(stored).toEqual({ score: 50, version: 2 });
    const lines = await database.migrator
      .selectFrom('journal_rating_history')
      .select(['score_before', 'score_after'])
      .where('entry_id', '=', entry)
      .orderBy('version')
      .execute();
    expect(lines).toEqual([
      { score_before: null, score_after: 49 },
      { score_before: 49, score_after: 50 },
    ]);
  });

  it('keeps a score of 7.5 written after it on the connection that wrote before it, with its history line', async () => {
    expect(await save(AFTER, 7.5, 'Marked again.')).toBe(pidBefore);
    const stored = await database.migrator
      .selectFrom('journal_rating_entries')
      .select(['score', sql<string>`score::text`.as('text')])
      .where('id', '=', entry)
      .executeTakeFirstOrThrow();
    expect(stored).toEqual({ score: 7.5, text: '7.5' });
    const line = await database.migrator
      .selectFrom('journal_rating_history')
      .select(['score_before', 'score_after'])
      .where('entry_id', '=', entry)
      .where('changed_at', '=', new Date(AFTER))
      .executeTakeFirstOrThrow();
    expect(line).toEqual({ score_before: 50, score_after: 7.5 });
  });

  it('refuses on that connection a score above the total and three digits after the point', async () => {
    await expect(save(AFTER, 100.5, 'Too high.')).rejects.toMatchObject({
      constraint: 'journal_rating_above_total',
    });
    await expect(save(AFTER, 7.555, 'Too exact.')).rejects.toMatchObject({
      constraint: 'work_amount_check',
    });
  });
});
