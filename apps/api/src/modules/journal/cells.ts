import type { ErrorCode, ErrorDetail } from '@sodiq/shared';
import { sql } from 'kysely';
import { holdSubjectSwitches } from '../setup/subject-switches.js';
import { ApiException } from '../../http/api-exception.js';
import type { Transaction } from '../../database/transactions.js';
import type { Audit } from '../audit/audit.service.js';
import { namedAccounts } from './cell-lines.query.js';

const CHECK_VIOLATION = '23514';
/** SQLSTATE of a constraint named in `set constraints` that does not exist. */
const UNDEFINED_OBJECT = '42704';

/** The refusals of `journal_cells_write` (0108), as error codes. */
export const CELL_REFUSALS: Readonly<Record<string, ErrorCode>> = {
  journal_cell_not_member: 'cell_closed',
  journal_cell_cancelled: 'lesson_cancelled_cell',
  // Task 8.1 (0119): the rules of a number.
  journal_cell_no_total: 'work_total_missing',
  journal_cell_above_total: 'score_above_total',
  // Task 11.25b, decision 5: a number with more than two digits after the point, refused by the
  // domain of the score (0188) and answered inside the route's recording of refusals.
  work_amount_check: 'score_decimals',
  journal_cell_not_held: 'work_not_held',
  // Task 8.4 (0122): the guard of the edit period, which the routes decide first.
  journal_locked: 'journal_locked',
  // Task 11.61 (0218): an entry on a lesson whose journal is comments only.
  journal_comments_only: 'journal_comments_only',
  journal_correction_role: 'journal_correction_role',
  // Task 11.24 (0186): a cell's lesson changes only by the cascade of the one-time move; no route
  // writes it (the application has no right to). Mapped so that no path can answer 500.
  journal_cell_lesson_fixed: 'work_not_in_lesson',
  // Task 11.43 (0208): no classwork number or "not graded" for a student marked 0 or 3.
  journal_cell_classwork_absent: 'classwork_on_absent',
};

/**
 * Task 11.43: runs the check of `journal_cell_classwork_absent` (0208) now, on every cell written
 * so far in the transaction, and defers it again for the writes after it. The trigger is deferred
 * so that one save may change a mark and clear its classwork in any order; a writer runs it at the
 * end of its writes so that a refusal comes inside its route, mapped, never as a 500 at the commit.
 * A writer that skips a refused cell runs it inside the cell's savepoint, before the release.
 * Throws the database's error as it came.
 */
export async function checkClassworkAbsent(transaction: Transaction): Promise<void> {
  // Under a savepoint of its own, so that a refusal leaves the transaction usable for the details
  // of the refusal (the events fired in it are pending again after the rollback to it).
  await sql`savepoint classwork_absent_check`.execute(transaction);
  try {
    await sql`set constraints journal_cells_classwork_absent, journal_cells_classwork_absent_insert immediate`.execute(
      transaction,
    );
  } catch (error) {
    await sql`rollback to savepoint classwork_absent_check`.execute(transaction);
    // A database migrated before 0210 has no such guard (the test of the switch to decimal scores
    // runs today's code before its later migrations): nothing to check there.
    if ((error as { code?: unknown }).code === UNDEFINED_OBJECT) return;
    await sql`set constraints journal_cells_classwork_absent, journal_cells_classwork_absent_insert deferred`.execute(
      transaction,
    );
    throw error;
  }
  await sql`set constraints journal_cells_classwork_absent, journal_cells_classwork_absent_insert deferred`.execute(
    transaction,
  );
  await sql`release savepoint classwork_absent_check`.execute(transaction);
}

/** Whether an error is the refusal of `journal_cell_classwork_absent` (0208). */
export function isClassworkAbsent(error: unknown): boolean {
  const failure = error as { code?: unknown; constraint?: unknown };
  return failure.code === CHECK_VIOLATION && failure.constraint === 'journal_cell_classwork_absent';
}

/**
 * The students of `cells` marked 0 or 3 in a lesson where they hold a classwork number or "not
 * graded", as the details of a `classwork_on_absent` refusal.
 */
export async function classworkAbsentDetails(
  transaction: Transaction,
  cells: readonly { lessonId: string; studentId: string }[],
): Promise<ErrorDetail[]> {
  const lessonIds = [...new Set(cells.map((cell) => cell.lessonId))];
  const studentIds = [...new Set(cells.map((cell) => cell.studentId))];
  if (lessonIds.length === 0) return [];
  const rows = await transaction
    .selectFrom('journal_cells as mark')
    .innerJoin('journal_cells as work', (join) =>
      join
        .onRef('work.lesson_id', '=', 'mark.lesson_id')
        .onRef('work.student_id', '=', 'mark.student_id'),
    )
    .innerJoin('journal_works', 'journal_works.id', 'work.work_id')
    .select(['mark.lesson_id', 'mark.student_id'])
    .distinct()
    .where('mark.work_id', 'is', null)
    .where('mark.mark', 'in', [0, 3])
    .where('journal_works.kind', '=', 'classwork')
    .where((where) =>
      where.or([where('work.score', 'is not', null), where('work.not_graded', '=', true)]),
    )
    .where('mark.lesson_id', 'in', lessonIds)
    .where('mark.student_id', 'in', studentIds)
    .orderBy('mark.lesson_id')
    .orderBy('mark.student_id')
    .execute();
  const asked = new Set(cells.map((cell) => `${cell.lessonId}/${cell.studentId}`));
  return rows
    .filter((row) => asked.has(`${row.lesson_id}/${row.student_id}`))
    .map((row) => ({
      path: 'saves',
      code: 'classwork_on_absent',
      message: 'A student marked absent or skipped gets no classwork number in this lesson.',
      recordId: row.student_id,
    }));
}

/** One cell to save: the attendance cell (`workId` null) or a work's cell. */
export interface CellSave {
  lessonId: string;
  studentId: string;
  workId: string | null;
  /** The mark (attendance) or the number (a work); `null` clears the cell. */
  value: number | null;
  /** The version the value was typed on; `null` for a cell that was empty and never saved. */
  version: number | null;
  /** A work's cell with no number set "not graded" (a typed "-", the owner, 20 November 2026). */
  notGraded?: boolean;
}

/** Who saves, for the cells and the audit entry of the call. */
export interface CellActor {
  accountId: string;
  assignmentId?: string;
  requestId?: string;
  /** Task 8.4: how the write was made, in the audit entry (`writeDetails` of `edit-window.ts`). */
  details?: Readonly<Record<string, string>>;
}

export interface SavedCell {
  id: string;
  lessonId: string;
  studentId: string;
  workId: string | null;
  value: number | null;
  /** The cell holds "not graded". */
  notGraded: boolean;
  version: number;
  changedAt: Date;
}

/** The order of the writes: by lesson, student and work, the attendance cell first. */
function compareSaves(one: CellSave, other: CellSave): number {
  return (
    one.lessonId.localeCompare(other.lessonId) ||
    one.studentId.localeCompare(other.studentId) ||
    (one.workId ?? '').localeCompare(other.workId ?? '')
  );
}

const keyOf = (save: CellSave) => `${save.lessonId}/${save.studentId}/${save.workId ?? ''}`;

/** The value of a stored row: the mark of the attendance cell, the number of a work's cell. */
const valueOf = (row: { work_id: string | null; mark: number | null; score: number | null }) =>
  row.work_id === null ? row.mark : row.score;

/**
 * Saves journal cells (task 6.1a; edge/journal, Saving and working together:
 * "Each cell has a version. A save based on an old version is refused, the
 * stored value is kept, and both values are shown for the user to choose.
 * Nothing is overwritten silently"). The database raises the version and
 * writes the history line of every change (0108); this writes one audit entry
 * per branch of the call. A refused call throws, so its transaction saves
 * nothing of it.
 *
 * The routes that call it (6.3, 8.1, 8.3a) decide who may write which cell,
 * the lesson's start and the edit period, and check every id against the
 * branch of the request first. Their input schemas stay within the database's
 * checks (a mark 0 to 3, a whole number 0 or more); a value outside them is a
 * fault of the caller and throws here.
 */
export async function saveCells(
  transaction: Transaction,
  audit: Audit,
  actor: CellActor,
  saves: readonly CellSave[],
): Promise<SavedCell[]> {
  if (saves.length === 0) return [];
  const keys = new Set(saves.map(keyOf));
  if (keys.size !== saves.length) {
    throw new Error('A call saves each cell once.');
  }
  for (const save of saves) {
    const { value } = save;
    if (
      value !== null &&
      (!Number.isFinite(value) ||
        value < 0 ||
        (save.workId === null && (!Number.isInteger(value) || value > 3)))
    ) {
      // A work's number goes to the database as sent: its domain refuses more than two
      // digits after the point (`score_decimals`, task 11.25b).
      throw new Error('A mark is a whole number from 0 to 3 and a number is 0 or more.');
    }
    if (save.notGraded === true && (save.workId === null || value !== null)) {
      throw new Error('"Not graded" is the cell of a work with no number.');
    }
  }
  // The lessons first, FOR SHARE in the order of the id (review must-fix 2 of
  // the plan): the cell trigger reads them, so a cancel, a date move or a
  // delete waits for the save or the save for it.
  const lessonIds = [...new Set(saves.map((save) => save.lessonId))].sort();
  // Task 11.61 (decision 10): the subjects FOR SHARE first, in the order of the id, as every
  // writer of a score holds its subject (`holdSubjectSwitches`): a change to comments only holds
  // the subject FOR UPDATE before it counts and deletes, so a mark never slips between.
  const subjectIds = (
    await transaction
      .selectFrom('lessons')
      .select('subject_id')
      .distinct()
      .where('id', 'in', lessonIds)
      .execute()
  )
    .map((lesson) => lesson.subject_id)
    .sort();
  for (const subjectId of subjectIds) {
    await holdSubjectSwitches(transaction, subjectId);
  }
  const lessons = await transaction
    .selectFrom('lessons')
    .select(['id', 'branch_id'])
    .where('id', 'in', lessonIds)
    .orderBy('id')
    .forShare()
    .execute();
  const branchOf = new Map(lessons.map((lesson) => [lesson.id, lesson.branch_id]));
  if (branchOf.size !== lessonIds.length) {
    // A lesson removed meanwhile, or one this branch does not hold.
    throw new ApiException('cell_closed', 409);
  }
  const ordered = [...saves].sort(compareSaves);
  const saved: SavedCell[] = [];
  const stale: CellSave[] = [];
  try {
    for (const save of ordered) {
      const branchId = branchOf.get(save.lessonId) ?? '';
      const values = {
        mark: save.workId === null ? save.value : null,
        score: save.workId === null ? null : save.value,
        // Task 8.7: a number, or a person's clear, ends "not graded"; a typed "-" sets it.
        not_graded: save.notGraded === true,
        changed_by: actor.accountId,
        changed_how: 'entry',
      };
      const returning = [
        'id',
        'lesson_id',
        'student_id',
        'work_id',
        'mark',
        'score',
        'not_graded',
        'version',
        'changed_at',
      ] as const;
      let row;
      if (save.version === null) {
        // A first save with no value writes nothing (a "-" is a value).
        if (save.value === null && save.notGraded !== true) continue;
        row = await transaction
          .insertInto('journal_cells')
          .values({
            ...values,
            branch_id: branchId,
            lesson_id: save.lessonId,
            student_id: save.studentId,
            work_id: save.workId,
            // Overwritten by journal_cells_write.
            version: 1,
            changed_at: new Date(0),
          })
          .onConflict((conflict) =>
            conflict.columns(['branch_id', 'lesson_id', 'student_id', 'work_id']).doNothing(),
          )
          .returning(returning)
          .executeTakeFirst();
      } else {
        row = await transaction
          .updateTable('journal_cells')
          .set(values)
          .where('branch_id', '=', branchId)
          .where('lesson_id', '=', save.lessonId)
          .where('student_id', '=', save.studentId)
          .where('work_id', save.workId === null ? 'is' : '=', save.workId)
          .where('version', '=', save.version)
          .returning(returning)
          .executeTakeFirst();
      }
      if (row === undefined) {
        stale.push(save);
        continue;
      }
      saved.push({
        id: row.id,
        lessonId: row.lesson_id,
        studentId: row.student_id,
        workId: row.work_id,
        value: valueOf(row),
        notGraded: row.not_graded,
        version: row.version,
        changedAt: new Date(row.changed_at),
      });
    }
  } catch (error) {
    const failure = error as { code?: unknown; constraint?: unknown };
    if (
      failure.code === CHECK_VIOLATION &&
      typeof failure.constraint === 'string' &&
      Object.hasOwn(CELL_REFUSALS, failure.constraint)
    ) {
      throw new ApiException(CELL_REFUSALS[failure.constraint] ?? 'cell_closed', 409);
    }
    throw error;
  }
  if (stale.length === 0) {
    try {
      await checkClassworkAbsent(transaction);
    } catch (error) {
      if (!isClassworkAbsent(error)) throw error;
      throw new ApiException(
        'classwork_on_absent',
        409,
        undefined,
        await classworkAbsentDetails(transaction, ordered),
      );
    }
  }
  if (stale.length > 0) {
    throw new ApiException(
      'cell_stale',
      409,
      undefined,
      await staleDetails(transaction, saves, stale),
    );
  }
  const byBranch = new Map<string, SavedCell[]>();
  for (const cell of saved) {
    const branchId = branchOf.get(cell.lessonId) ?? '';
    byBranch.set(branchId, [...(byBranch.get(branchId) ?? []), cell]);
  }
  for (const [branchId, cells] of byBranch) {
    await audit.record(transaction, {
      branchId,
      actorId: actor.accountId,
      ...(actor.assignmentId === undefined ? {} : { assignmentId: actor.assignmentId }),
      action: 'journal.cells_save',
      newValue: { cells: cells.map((cell) => ({ id: cell.id, version: cell.version })) },
      details: { count: cells.length, ...actor.details },
      ...(actor.requestId === undefined ? {} : { requestId: actor.requestId }),
    });
  }
  return saved;
}

/** One detail per stale save, at its place in the call, with the stored cell when there is one. */
async function staleDetails(
  transaction: Transaction,
  saves: readonly CellSave[],
  stale: readonly CellSave[],
): Promise<ErrorDetail[]> {
  const stored = await transaction
    .selectFrom('journal_cells')
    .select([
      'id',
      'lesson_id',
      'student_id',
      'work_id',
      'mark',
      'score',
      'version',
      'changed_by',
      'changed_at',
    ])
    .where(
      'lesson_id',
      'in',
      stale.map((save) => save.lessonId),
    )
    .where(
      'student_id',
      'in',
      stale.map((save) => save.studentId),
    )
    .execute();
  const byKey = new Map(
    stored.map((row) => [`${row.lesson_id}/${row.student_id}/${row.work_id ?? ''}`, row]),
  );
  const named = await namedAccounts(
    transaction,
    stored.map((row) => row.changed_by),
  );
  const staleKeys = new Set(stale.map(keyOf));
  const details: ErrorDetail[] = [];
  saves.forEach((save, index) => {
    if (!staleKeys.has(keyOf(save))) return;
    const row = byKey.get(keyOf(save));
    details.push({
      path: `saves.${index}`,
      code: 'cell_stale',
      message: 'The cell was changed since it was read.',
      ...(row === undefined
        ? {}
        : {
            recordId: row.id,
            storedCell: {
              value: valueOf(row),
              version: row.version,
              changedBy: row.changed_by,
              changedByLogin: named.get(row.changed_by)?.login ?? null,
              changedByName: named.get(row.changed_by)?.name ?? null,
              changedAt: new Date(row.changed_at).toISOString(),
            },
          }),
    });
  });
  return details;
}

/**
 * How many journal cells with a value the student has that the branch sees
 * (task 6.1a, decision 13): one is enough to refuse the delete; empty cells go
 * with the student (0109), and a cell only another branch sees is refused by
 * the key all the same. Task 6.3: a reason of absence counts too, also a
 * cleared one, whose key refuses the delete as well (0113).
 */
export async function studentCellCount(
  transaction: Transaction,
  studentId: string,
): Promise<number> {
  const found = await transaction
    .selectFrom('journal_cells')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('student_id', '=', studentId)
    .where((eb) => eb.or([eb('mark', 'is not', null), eb('score', 'is not', null)]))
    .executeTakeFirstOrThrow();
  const reasons = await transaction
    .selectFrom('student_absence_reasons')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('student_id', '=', studentId)
    .executeTakeFirstOrThrow();
  return Number(found.count) + Number(reasons.count);
}
