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
