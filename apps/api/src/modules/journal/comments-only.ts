import { sql, type RawBuilder } from 'kysely';
import type { Transaction } from '../../database/transactions.js';

/**
 * The comments-only spans as rows, from one value computed once per statement (an uncorrelated
 * subquery, an InitPlan): the switch log is read once, never again for each lesson of the read.
 */
export const SPANS = sql`jsonb_to_recordset((
  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from comments_only_spans s
)) as co(branch_id uuid, subject_id uuid, quarter_id uuid, start_date date, end_date date)`;

/**
 * Task 11.61 (`07`, Comments-only journals; `edge/journal`): the lessons of a comments-only
 * quarter have no status and count in no attendance figure, and the entries kept on them are
 * neither shown nor counted. Every SQL reader that selects lessons for a count, a status or an
 * attendance figure leaves them out with this condition: an anti-join on `SPANS`, the
 * quarters in which a subject is comments only (`comments_only_spans`, 0220), read from the
 * switch log once per statement, so no function runs per lesson (`.claude/rules/database.md`,
 * per-row functions; code round 1 of pull request #476). `alias` names the lessons table of the
 * query (`lessons`, `l`).
 */
export function notCommentsOnly(alias = 'lessons'): RawBuilder<boolean> {
  const ref = (column: string) => sql.ref(`${alias}.${column}`);
  return sql<boolean>`not exists (
    select 1 from ${SPANS}
    where co.branch_id = ${ref('branch_id')}
      and co.subject_id = ${ref('subject_id')}
      and ${ref('lesson_date')} between co.start_date and co.end_date
  )`;
}

/** Task 11.61: those of the lessons named that are in a comments-only quarter (none for most). */
export async function commentsOnlyLessons(
  transaction: Transaction,
  lessonIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (lessonIds.length === 0) return new Set();
  const { rows } = await sql<{ id: string }>`
    select l.id from lessons l
    join ${SPANS} on co.branch_id = l.branch_id
      and co.subject_id = l.subject_id
      and l.lesson_date between co.start_date and co.end_date
    where l.id = any(${[...lessonIds]}::uuid[])
  `.execute(transaction);
  return new Set(rows.map((row) => row.id));
}

/**
 * Task 11.61: whether a journal comment (alias `alias`) is shown: a note always; a comment on a
 * mark, a work or a score of a comments-only lesson, or on a rating entry of a comments-only
 * quarter, stands beside a kept entry that is hidden, so it is hidden with it. Anti-joins on
 * `comments_only_spans`, as `notCommentsOnly`.
 */
export function commentShown(alias = 'm'): RawBuilder<boolean> {
  const ref = (column: string) => sql.ref(`${alias}.${column}`);
  return sql<boolean>`(
    ${ref('target')} = 'note'
    or (${ref('lesson_id')} is not null and not exists (
      select 1 from lessons cl
      join ${SPANS} on co.branch_id = cl.branch_id
        and co.subject_id = cl.subject_id
        and cl.lesson_date between co.start_date and co.end_date
      where cl.id = ${ref('lesson_id')}
    ))
    or (${ref('rating_exam_id')} is not null and not exists (
      select 1 from journal_rating_exams cx
      join journals cj on cj.id = cx.journal_id
      join ${SPANS} on co.quarter_id = cx.quarter_id
        and co.subject_id = cj.subject_id
      where cx.id = ${ref('rating_exam_id')}
    ))
  )`;
}
