import { sql } from 'kysely';
import type { Transaction } from '../../database/transactions.js';

/**
 * The named queries of the student cards (task 11.64; CLAUDE.md: raw SQL belongs in migrations
 * and in named query files).
 */

/** Every link of a student, whole, as a merge row keeps them (`left_rows`). */
export async function cardLinkRowsOf(
  transaction: Transaction,
  studentId: string,
): Promise<Record<string, unknown>[]> {
  const rows = await sql<{ row: Record<string, unknown> }>`
    select to_jsonb(l) as row from student_card_links l
    where l.student_id = ${studentId}::uuid
    order by l.id
  `.execute(transaction);
  return rows.rows.map((one) => one.row);
}

/** The links of a student for an audit entry: ids, ends and moments, never the key. */
export function cardLinksForAudit(transaction: Transaction, studentId: string) {
  return transaction
    .selectFrom('student_card_links')
    .select(['id', 'made_at', 'made_by', 'ended_at', 'end_cause', 'replaced_by'])
    .where('student_id', '=', studentId)
    .orderBy('id')
    .execute();
}

/** The student's lessons of the day that are held, by their class or group rows of that day. */
export async function heldLessonsOfStudentOn(
  transaction: Transaction,
  input: { branchId: string; studentId: string; date: string },
): Promise<{ starts_at: Date; ends_at: Date }[]> {
  const found = await sql<{ starts_at: Date; ends_at: Date }>`
    select l.starts_at, l.ends_at
    from lessons l
    where l.branch_id = ${input.branchId}::uuid
      and l.lesson_date = ${input.date}::date
      and l.cancel_cause is null
      and (
        l.class_id in (
          select m.class_id from class_memberships m
          where m.student_id = ${input.studentId}::uuid
            and m.valid_from <= ${input.date}::date and ${input.date}::date < m.valid_until
        )
        or l.group_id in (
          select m.group_id from group_memberships m
          where m.student_id = ${input.studentId}::uuid
            and m.valid_from <= ${input.date}::date and ${input.date}::date < m.valid_until
        )
      )
  `.execute(transaction);
  return found.rows;
}

/** The link and branch of a live key (`student_card_find`, 0224), or nothing. */
export async function liveCardOf(
  transaction: Transaction,
  key: string,
): Promise<{ linkId: string; branchId: string } | null> {
  const found = await sql<{ link_id: string | null; branch_id: string | null }>`
    select link_id, branch_id from student_card_find(${key})
  `.execute(transaction);
  const row = found.rows[0];
  return row?.link_id == null || row.branch_id == null
    ? null
    : { linkId: row.link_id, branchId: row.branch_id };
}
