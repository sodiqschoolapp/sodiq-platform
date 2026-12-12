import { commentShown } from './comments-only.js';
import type {
  CommentResolution,
  CommentVisibility,
  JournalComment,
  JournalShape,
} from '@sodiq/shared';
import type { Transaction } from '../../database/transactions.js';
import { namedAccounts } from './cell-lines.query.js';

/**
 * The reads of the journal's comments (task 8.2, pull request #218) that the
 * grid and the comment routes share.
 */

export const COMMENT_COLUMNS = [
  'id',
  'target',
  'student_id',
  'lesson_id',
  'work_id',
  'body',
  'visibility',
  'version',
  'changed_by',
  'changed_at',
] as const;

export interface CommentRow {
  readonly id: string;
  readonly target: string;
  readonly student_id: string;
  readonly lesson_id: string | null;
  readonly work_id: string | null;
  readonly body: string | null;
  readonly visibility: string;
  readonly version: number;
  readonly changed_by: string;
  readonly changed_at: Date;
}

const targetOf = (value: string): JournalComment['target'] =>
  value === 'work' || value === 'note' || value === 'rating' ? value : 'mark';

export const visibilityOf = (value: string | null): CommentVisibility | null =>
  value === null ? null : value === 'parents' || value === 'tutor' ? value : 'staff';

/**
 * The resolutions of the comments for the tutor at their versions now (task 11.59; `07`, Entering
 * data, Comments: "A change of the text or of the choice ends the resolution"): a resolution of
 * an earlier version, a cleared comment or one no longer for the tutor answers none.
 */
export async function resolutionsOf(
  transaction: Transaction,
  rows: readonly {
    readonly id: string;
    readonly version: number;
    readonly visibility: string;
    readonly body: string | null;
  }[],
): Promise<Map<string, CommentResolution>> {
  const open = rows.filter((row) => row.visibility === 'tutor' && row.body !== null);
  if (open.length === 0) return new Map();
  const found = await transaction
    .selectFrom('journal_comment_resolutions')
    .select(['comment_id', 'comment_version', 'note', 'resolved_by', 'resolved_at'])
    .where(
      'comment_id',
      'in',
      open.map((row) => row.id),
    )
    .execute();
  const versionOf = new Map(open.map((row) => [row.id, row.version]));
  const current = found.filter((one) => versionOf.get(one.comment_id) === one.comment_version);
  const names = await namedAccounts(
    transaction,
    current.map((one) => one.resolved_by),
  );
  return new Map(
    current.map((one) => {
      const named = names.get(one.resolved_by);
      return [
        one.comment_id,
        {
          note: one.note,
          resolvedBy: named?.name ?? named?.login ?? null,
          resolvedAt: one.resolved_at.toISOString(),
        },
      ];
    }),
  );
}

/** The comments as the grid and the routes answer them, with the names of their authors. */
export async function commentsAnswer(
  transaction: Transaction,
  rows: readonly CommentRow[],
): Promise<JournalComment[]> {
  const names = await namedAccounts(
    transaction,
    rows.map((row) => row.changed_by),
  );
  const resolutions = await resolutionsOf(transaction, rows);
  return rows.map((row) => {
    const named = names.get(row.changed_by);
    return {
      id: row.id,
      target: targetOf(row.target),
      studentId: row.student_id,
      lessonId: row.lesson_id,
      workId: row.work_id,
      body: row.body,
      visibility: visibilityOf(row.visibility) ?? 'staff',
      version: row.version,
      changedBy: named?.name ?? named?.login ?? null,
      changedAt: row.changed_at.toISOString(),
      resolution: resolutions.get(row.id) ?? null,
    };
  });
}

/**
 * The comments of the students and lessons shown, and of the quarter's rating
 * exam row, that a reader of `shape` may read (decision 10): the comments of
 * attendance marks only for a reader who sees attendance. A cleared comment is
 * answered too, with `body: null` and its version, so that the next save on its
 * target names the stored version (code review round 2).
 */
export async function gridComments(
  transaction: Transaction,
  input: {
    readonly studentIds: readonly string[];
    readonly lessonIds: readonly string[];
    readonly ratingExamId: string | null;
    readonly shape: JournalShape;
  },
): Promise<JournalComment[]> {
  if (input.studentIds.length === 0) return [];
  const rows = await transaction
    .selectFrom('journal_comments')
    .select(COMMENT_COLUMNS)
    .where('student_id', 'in', input.studentIds)
    .where((where) => {
      const lessons =
        input.lessonIds.length === 0 ? where.val(false) : where('lesson_id', 'in', input.lessonIds);
      const rating =
        input.ratingExamId === null || input.shape !== 'whole'
          ? where.val(false)
          : where('rating_exam_id', '=', input.ratingExamId);
      return where.or([lessons, rating]);
    })
    // Task 11.61: a comment beside a kept, hidden entry of a comments-only journal is hidden.
    .where(commentShown('journal_comments'))
    .orderBy('student_id')
    .orderBy('id')
    .execute();
  return commentsAnswer(
    transaction,
    rows.filter((row) => input.shape !== 'attendance' || row.target === 'mark'),
  );
}
