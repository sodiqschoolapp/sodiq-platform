import { sql } from 'kysely';
import type { Transaction } from '../../database/transactions.js';

/** The clock minutes of a lesson in branch time, half-open (as `dated-check.ts` reads them). */
export interface LessonTime {
  readonly id: string;
  readonly start_minutes: number;
  readonly end_minutes: number;
  /** The lesson's start, for "held" (task 11.46: compared with the moment of the transaction). */
  readonly starts_at: Date;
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
        - (l.starts_at at time zone ${timeZone})::date::timestamp) / 60)::int as end_minutes,
      l.starts_at
    from lessons l
    where l.id = any(${[...ids]}::uuid[])
  `.execute(transaction);
  return found.rows;
}

/**
 * The lowest grade of each journal's class, or of the classes its group draws from, as the journal
 * page gives `slotNumbers` (task 11.46: the soat of a lesson on the parent's Attendance page).
 */
export async function journalLowestGrades(
  transaction: Transaction,
  journalIds: readonly string[],
): Promise<Map<string, number>> {
  const found = new Map<string, number>();
  if (journalIds.length === 0) return found;
  const rows = await sql<{ id: string; grade: number | null }>`
    select j.id, coalesce(c.grade, (
      select min(gc_class.grade)
      from group_classes gc
      join classes gc_class on gc_class.id = gc.class_id
      where gc.group_id = j.group_id
    )) as grade
    from journals j
    left join classes c on c.id = j.class_id
    where j.id = any(${[...journalIds]}::uuid[])
  `.execute(transaction);
  for (const row of rows.rows) {
    if (row.grade !== null) found.set(row.id, row.grade);
  }
  return found;
}
