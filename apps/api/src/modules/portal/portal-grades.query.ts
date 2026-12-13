import { sql } from 'kysely';
import type { Transaction } from '../../database/transactions.js';
import { exemptionMarksOf } from '../journal/exemption-read.js';

/** The clock minutes of a lesson in branch time, half-open (as `dated-check.ts` reads them). */
export interface LessonTime {
  readonly id: string;
  readonly start_minutes: number;
  readonly end_minutes: number;
}

/** The start and end of the lessons given, in minutes of the day in the branch's time zone (task 11.3). */
export async function lessonTimes(
  transaction: Transaction,
  ids: readonly string[],
  timeZone: string,
): Promise<LessonTime[]> {
  if (ids.length === 0) return [];
  const found = await sql<LessonTime>`
    select l.id,
      (extract(epoch from (l.starts_at at time zone ${timeZone})
        - (l.starts_at at time zone ${timeZone})::date::timestamp) / 60)::int as start_minutes,
      (extract(epoch from (l.ends_at at time zone ${timeZone})
        - (l.starts_at at time zone ${timeZone})::date::timestamp) / 60)::int as end_minutes
    from lessons l
    where l.id = any(${[...ids]}::uuid[])
  `.execute(transaction);
  return found.rows;
}

/**
 * Task 11.63 (`10`, Grades; `07`, Comments-only journals): the general notes to the student for a
 * lesson marked "visible to parents", on the lessons of the subjects given (comments only in the
 * quarter) dated in the quarter, in the branch of the transaction, by subject, newest first (the
 * lesson date, its start, the moment saved). Filtered in SQL: a staff-only note, a note for the
 * tutor, a cleared one and a comment on a mark, a work or a rating entry never leave the database.
 * As the digest reads them (`digest-read.ts`): a note on a cancelled lesson, or on a lesson where
 * the student is exempt (worked out on read by `exemptionMarksOf`), is left out; comments-only
 * lessons have no lesson status (`07`), so no other state of the lesson counts.
 */
export async function lessonNotes(
  transaction: Transaction,
  studentId: string,
  subjectIds: readonly string[],
  quarter: { readonly startDate: string; readonly endDate: string },
): Promise<Map<string, { date: string; body: string }[]>> {
  const answer = new Map<string, { date: string; body: string }[]>();
  if (subjectIds.length === 0) return answer;
  const rows = await transaction
    .selectFrom('journal_comments as m')
    .innerJoin('lessons as l', 'l.id', 'm.lesson_id')
    .select(['l.id as lesson_id', 'l.subject_id', 'l.lesson_date', 'm.body'])
    .where('m.student_id', '=', studentId)
    .where('m.target', '=', 'note')
    .where('m.visibility', '=', 'parents')
    .where('m.body', 'is not', null)
    .where('l.subject_id', 'in', [...subjectIds])
    .where('l.lesson_date', '>=', quarter.startDate)
    .where('l.lesson_date', '<=', quarter.endDate)
    .where('l.cancel_cause', 'is', null)
    .orderBy('l.lesson_date', 'desc')
    .orderBy('l.starts_at', 'desc')
    .orderBy('m.changed_at', 'desc')
    .orderBy('m.id', 'desc')
    .execute();
  const exempt = await exemptionMarksOf(
    transaction,
    [...new Set(rows.map((row) => row.lesson_id))],
    [studentId],
  );
  for (const row of rows) {
    if (row.body === null || exempt.get(row.lesson_id)?.has(studentId) === true) continue;
    answer.set(row.subject_id, [
      ...(answer.get(row.subject_id) ?? []),
      { date: row.lesson_date, body: row.body },
    ]);
  }
  return answer;
}
