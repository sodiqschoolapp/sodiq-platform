import { sql, type RawBuilder } from 'kysely';
import type { Transaction } from '../../database/transactions.js';

/**
 * Task 11.61 (`07`, Comments-only journals; `edge/journal`): the lessons of a comments-only
 * quarter have no status and count in no attendance figure, and the entries kept on them are
 * neither shown nor counted. Every SQL reader that selects lessons for a count, a status or an
 * attendance figure leaves them out with this condition, which asks the one function of 0218
 * (`lesson_comments_only`, the subject's switch log read for the lesson's quarter in its
 * branch). `alias` names the lessons table of the query (`lessons`, `l`).
 */
export function notCommentsOnly(alias = 'lessons'): RawBuilder<boolean> {
  return sql<boolean>`not lesson_comments_only(${sql.ref(`${alias}.subject_id`)}, ${sql.ref(
    `${alias}.branch_id`,
  )}, ${sql.ref(`${alias}.lesson_date`)})`;
}

/** Task 11.61: those of the lessons named that are in a comments-only quarter (none for most). */
export async function commentsOnlyLessons(
  transaction: Transaction,
  lessonIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (lessonIds.length === 0) return new Set();
  const { rows } = await sql<{ id: string }>`
    select l.id from lessons l
    where l.id = any(${[...lessonIds]}::uuid[])
      and lesson_comments_only(l.subject_id, l.branch_id, l.lesson_date)
  `.execute(transaction);
  return new Set(rows.map((row) => row.id));
}

/**
 * Task 11.61: whether a journal comment (alias `alias`) is shown: a note always; a comment on a
 * mark, a work or a score of a comments-only lesson, or on a rating entry of a comments-only
 * quarter, stands beside a kept entry that is hidden, so it is hidden with it.
 */
export function commentShown(alias = 'm'): RawBuilder<boolean> {
  const ref = (column: string) => sql.ref(`${alias}.${column}`);
  return sql<boolean>`(
    ${ref('target')} = 'note'
    or (${ref('lesson_id')} is not null and not lesson_id_comments_only(${ref('lesson_id')}))
    or (${ref('rating_exam_id')} is not null and not exists (
      select 1 from journal_rating_exams cx join journals cj on cj.id = cx.journal_id
      where cx.id = ${ref('rating_exam_id')} and quarter_comments_only(cj.subject_id, cx.quarter_id)
    ))
  )`;
}
