import type { SubjectEntriesCount } from '@sodiq/shared';
import { SUBJECT_ENTRY_KINDS } from '@sodiq/shared';
import { sql } from 'kysely';
import { transactionMoment, type Transaction } from '../../database/transactions.js';

/**
 * Task 11.61 (`edge/journal`, Comments-only journals): the entries of the quarters a change to
 * comments only reaches, in every branch, per quarter and kind; and their Delete, the Super
 * Admin's forced delete with a reason. Both read `subject_comments_only_rows` (0218), so the
 * counts shown and the rows removed are the same rows (plan item 6).
 */

type EntryKind = (typeof SUBJECT_ENTRY_KINDS)[number];

const kindOf = (kind: string): EntryKind =>
  SUBJECT_ENTRY_KINDS.find((one) => one === kind) ?? 'attendance';

/** The counts per quarter and kind, in every branch (`subject_comments_only_entries`, counts only). */
export async function commentsOnlyCounts(
  transaction: Transaction,
  subjectId: string,
  switchesFrom: number,
): Promise<SubjectEntriesCount[]> {
  const moment = await transactionMoment(transaction);
  const { rows } = await sql<{ quarter_number: number; kind: string; entries: number }>`
    select quarter_number, kind, entries
    from subject_comments_only_entries(
      ${subjectId}::uuid, ${switchesFrom}::smallint, ${moment.toISOString()}::timestamptz
    )
  `.execute(transaction);
  return rows.map((row) => ({
    quarter: row.quarter_number,
    kind: kindOf(row.kind),
    entries: row.entries,
  }));
}

/** The total of a list of counts. */
export const totalOf = (counts: readonly SubjectEntriesCount[]): number =>
  counts.reduce((sum, one) => sum + one.entries, 0);

interface EntryRow {
  readonly branch_id: string;
  readonly quarter_number: number;
  readonly kind: string;
  readonly source: string;
  readonly row_id: string;
  readonly lesson_id: string | null;
  readonly rating_exam_id: string | null;
}

/** What one branch lost in a Delete, for its audit entry: counts and stores, no value. */
export interface BranchDeleted {
  readonly branchId: string;
  readonly counts: SubjectEntriesCount[];
  readonly stores: number;
}

/** The rows a Delete would remove, read once with every branch in the transaction. */
export async function commentsOnlyRows(
  transaction: Transaction,
  subjectId: string,
  switchesFrom: number,
): Promise<readonly EntryRow[]> {
  const moment = await transactionMoment(transaction);
  const { rows } = await sql<EntryRow>`
    select branch_id, quarter_number, kind, source, row_id, lesson_id, rating_exam_id
    from subject_comments_only_rows(
      ${subjectId}::uuid, ${switchesFrom}::smallint, ${moment.toISOString()}::timestamptz
    )
    order by branch_id, lesson_id, rating_exam_id, source, row_id
  `.execute(transaction);
  return rows;
}

/** The counts of a list of rows, per quarter and kind. */
export function countsOf(rows: readonly EntryRow[]): SubjectEntriesCount[] {
  const counts = new Map<string, SubjectEntriesCount>();
  for (const row of rows) {
    const key = `${row.quarter_number}|${row.kind}`;
    const one = counts.get(key);
    counts.set(key, {
      quarter: row.quarter_number,
      kind: kindOf(row.kind),
      entries: (one?.entries ?? 0) + 1,
    });
  }
  return [...counts.values()].sort(
    (a, b) =>
      a.quarter - b.quarter ||
      SUBJECT_ENTRY_KINDS.indexOf(a.kind) - SUBJECT_ENTRY_KINDS.indexOf(b.kind),
  );
}

const ids = (rows: readonly EntryRow[], source: string): string[] =>
  rows.filter((row) => row.source === source).map((row) => row.row_id);

/**
 * Removes the rows read by `commentsOnlyRows` (the caller compared their number with what the
 * person saw), each lesson's and each rating exam's into a store of its own
 * (`forced_deletes`, `journal_entries`), with the comments on them (correction 3; a note
 * stays). A work with a total or "not held" goes with all its cells; a score alone leaves its
 * work. A rating exam's "not held" is set back to held. The subject row is held `for update`
 * by the caller, and every writer of an entry holds it `for share`, so nothing is written
 * between the read and the delete.
 */
export async function deleteCommentsOnlyRows(
  transaction: Transaction,
  rows: readonly EntryRow[],
  accountId: string,
  reason: string,
): Promise<BranchDeleted[]> {
  const stores = new Map<string, number>();
  const lessons = [
    ...new Set(rows.flatMap((row) => (row.lesson_id === null ? [] : [row.lesson_id]))),
  ];
  for (const lessonId of lessons) {
    const own = rows.filter((row) => row.lesson_id === lessonId);
    const branchId = own[0]?.branch_id;
    if (branchId === undefined) continue;
    const works = ids(own, 'work');
    const cells = ids(own, 'cell');
    // Every cell of a removed work, and each cell with a mark or a score.
    const store = await sql<{ id: string }>`
      with removed_cells as (
        select c.* from journal_cells c
        where c.lesson_id = ${lessonId}::uuid
          and (c.id = any(${cells}::uuid[]) or c.work_id = any(${works}::uuid[]))
      ), removed_works as (
        select w.* from journal_works w where w.id = any(${works}::uuid[])
      ), removed_comments as (
        select m.* from journal_comments m
        where m.lesson_id = ${lessonId}::uuid
          and (
            (m.target = 'mark' and exists (
              select 1 from removed_cells c
              where c.work_id is null and c.student_id = m.student_id
            ))
            or (m.target = 'work' and (
              m.work_id = any(${works}::uuid[])
              or exists (
                select 1 from removed_cells c
                where c.work_id = m.work_id and c.student_id = m.student_id
              )
            ))
          )
      )
      insert into forced_deletes (branch_id, record_type, record_id, rows, reason, deleted_by)
      values (
        ${branchId}::uuid, 'journal_entries', ${lessonId}::uuid,
        jsonb_build_object(
          'cells', coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from removed_cells c), '[]'),
          'works', coalesce((select jsonb_agg(to_jsonb(w) order by w.id) from removed_works w), '[]'),
          'comments',
            coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from removed_comments m), '[]')
        ),
        ${reason}, ${accountId}::uuid
      )
      returning id
    `.execute(transaction);
    if (store.rows.length !== 1) throw new Error('One store per lesson.');
    await sql`
      delete from journal_comments m
      using forced_deletes f
      cross join lateral jsonb_array_elements(f.rows -> 'comments') e
      where f.id = ${store.rows[0]?.id ?? ''}::uuid and m.id = (e ->> 'id')::uuid
    `.execute(transaction);
    await sql`
      delete from journal_cells c
      using forced_deletes f
      cross join lateral jsonb_array_elements(f.rows -> 'cells') e
      where f.id = ${store.rows[0]?.id ?? ''}::uuid and c.id = (e ->> 'id')::uuid
    `.execute(transaction);
    await sql`
      delete from journal_works w where w.id = any(${works}::uuid[])
    `.execute(transaction);
    stores.set(branchId, (stores.get(branchId) ?? 0) + 1);
  }
  const exams = [
    ...new Set(rows.flatMap((row) => (row.rating_exam_id === null ? [] : [row.rating_exam_id]))),
  ];
  for (const examId of exams) {
    const own = rows.filter((row) => row.rating_exam_id === examId);
    const branchId = own[0]?.branch_id;
    if (branchId === undefined) continue;
    const entries = ids(own, 'rating_entry');
    const notHeld = own.some((row) => row.source === 'rating_exam');
    const store = await sql<{ id: string }>`
      with removed_entries as (
        select e.* from journal_rating_entries e where e.id = any(${entries}::uuid[])
      ), removed_comments as (
        select m.* from journal_comments m
        where m.target = 'rating' and m.rating_exam_id = ${examId}::uuid
          and exists (select 1 from removed_entries e where e.student_id = m.student_id)
      )
      insert into forced_deletes (branch_id, record_type, record_id, rows, reason, deleted_by)
      values (
        ${branchId}::uuid, 'journal_entries', ${examId}::uuid,
        jsonb_build_object(
          'rating_entries',
            coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from removed_entries e), '[]'),
          'comments',
            coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from removed_comments m), '[]'),
          'not_held', ${notHeld}::boolean
        ),
        ${reason}, ${accountId}::uuid
      )
      returning id
    `.execute(transaction);
    const storeId = store.rows[0]?.id ?? '';
    await sql`
      delete from journal_comments m
      using forced_deletes f
      cross join lateral jsonb_array_elements(f.rows -> 'comments') e
      where f.id = ${storeId}::uuid and m.id = (e ->> 'id')::uuid
    `.execute(transaction);
    await sql`
      delete from journal_rating_entries r where r.id = any(${entries}::uuid[])
    `.execute(transaction);
    if (notHeld) {
      await transaction
        .updateTable('journal_rating_exams')
        .set({ not_held: false, changed_by: accountId })
        .where('id', '=', examId)
        .execute();
    }
    stores.set(branchId, (stores.get(branchId) ?? 0) + 1);
  }
  const branches = [...new Set(rows.map((row) => row.branch_id))].sort();
  return branches.map((branchId) => ({
    branchId,
    counts: countsOf(rows.filter((row) => row.branch_id === branchId)),
    stores: stores.get(branchId) ?? 0,
  }));
}
