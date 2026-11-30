import { schoolDateOf, type ErrorDetail, type ExemptionGroupAnswers } from '@sodiq/shared';
import { sql } from 'kysely';
import { transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import type { Audit } from '../audit/audit.service.js';
import { coverClassRows, groupAnswersOf, type GroupAnswer } from '../classes/class-groups.js';
import { zoneOf } from '../classes/classes.service.js';

/**
 * A full exemption as it stood before a change (task 11.29): its student and the days and
 * subjects it covered.
 */
export interface FullExemptionBefore {
  readonly studentId: string;
  readonly allSubjects: boolean;
  readonly subjectIds: readonly string[];
  readonly startDate: string;
  readonly endDate: string;
}

/** The full exemptions among the ids, read before the change (temporary ones free no one). */
export async function fullExemptionsBefore(
  transaction: Transaction,
  ids: readonly string[],
): Promise<FullExemptionBefore[]> {
  if (ids.length === 0) return [];
  const rows = await sql<{
    student_id: string;
    all_subjects: boolean;
    start_date: string;
    end_date: string;
    subject_ids: string[] | null;
  }>`
    select e.student_id, e.all_subjects, e.start_date::text as start_date,
      e.end_date::text as end_date,
      array_remove(array_agg(s.subject_id), null) as subject_ids
    from exemptions e
    left join exemption_subjects s on s.exemption_id = e.id
    where e.id = any(${sql.val([...ids])}::uuid[]) and e.kind = 'full' and e.voided_at is null
    group by e.id
  `.execute(transaction);
  return rows.rows.map((row) => ({
    studentId: row.student_id,
    allSubjects: row.all_subjects,
    subjectIds: row.subject_ids ?? [],
    startDate: row.start_date,
    endDate: row.end_date,
  }));
}

/**
 * Task 11.29 (`07`, Exemptions: "When such an exemption ends early, is cancelled or is voided
 * while the student is in no group of the subject, the same step asks, for each subject it freed,
 * from the first day the exemption no longer covers: a group chosen, the smallest suitable one,
 * or "Not placed yet""). After the change is written, in its transaction: the days the exemption
 * covered that it no longer covers, from today on (decision 20), in a class that binds the student
 * for a subject it covered, with no group row of the subject and no other full exemption of it.
 * Without `answers` such a day is refused `exemption_needs_group_answer`, the subjects named; with
 * them, those days are covered as a class path covers them (`coverClassRows`), for the freed
 * subjects only. The caller has locked the students first (`lockStudents`).
 */
export async function followGroupsOfExemptions(
  transaction: Transaction,
  audit: Audit,
  access: Access,
  branchId: string,
  before: readonly FullExemptionBefore[],
  answers: ExemptionGroupAnswers | undefined,
  requestId: string | undefined,
): Promise<void> {
  if (before.length === 0) return;
  const today = schoolDateOf(
    await transactionMoment(transaction),
    await zoneOf(transaction, branchId),
  );
  const gaps: {
    studentId: string;
    membershipId: string;
    classId: string;
    subjectId: string;
    from: string;
    until: string;
    ownUntil: string;
    leavingId: string | null;
  }[] = [];
  for (const one of before) {
    const found = await sql<{
      membership_id: string;
      class_id: string;
      subject_id: string;
      first_day: string;
      valid_until: string;
      own_until: string;
      leaving_id: string | null;
    }>`
      with freed as (
        select m.id as membership_id, m.class_id, m.valid_until, m.own_until, m.leaving_id,
          subject.subject_id,
          (
            coalesce(class_row_gaps(m.id, subject.subject_id, ${today}::date), '{}'::datemultirange)
            * datemultirange(daterange(${one.startDate}::date, ${one.endDate}::date + 1))
            - student_full_exemption_days(m.student_id, subject.subject_id)
          ) as days
        from class_memberships m
        cross join lateral (select class_group_subjects(m.class_id) as subject_id) subject
        where m.student_id = ${one.studentId}::uuid
          and m.valid_from < m.valid_until and m.valid_until > ${today}::date
          and (${one.allSubjects} or subject.subject_id = any(${sql.val([...one.subjectIds])}::uuid[]))
      )
      select membership_id, class_id, subject_id, lower(days)::text as first_day,
        valid_until::text as valid_until, own_until::text as own_until, leaving_id
      from freed where not isempty(days)
      order by subject_id, first_day
    `.execute(transaction);
    for (const row of found.rows) {
      gaps.push({
        studentId: one.studentId,
        membershipId: row.membership_id,
        classId: row.class_id,
        subjectId: row.subject_id,
        from: row.first_day,
        until: row.valid_until,
        ownUntil: row.own_until,
        leavingId: row.leaving_id,
      });
    }
  }
  if (gaps.length === 0) return;
  if (answers === undefined) {
    const details: ErrorDetail[] = [
      ...new Map(gaps.map((gap) => [`${gap.studentId}|${gap.subjectId}`, gap])).values(),
    ].map((gap) => ({
      path: 'groupAnswers',
      code: 'exemption_needs_group_answer',
      message: 'The exemption freed a subject of a student in no group: answer it.',
      recordId: gap.studentId,
      subjectId: gap.subjectId,
      day: gap.from,
    }));
    throw new ApiException('exemption_needs_group_answer', 409, undefined, details);
  }
  const students = [...new Set(gaps.map((gap) => gap.studentId))];
  const given =
    (await groupAnswersOf(transaction, answers, students)) ??
    new Map<string, Map<string, GroupAnswer>>();
  const freed = new Set(
    gaps.map((gap) => `${gap.studentId.toLowerCase()}|${gap.subjectId.toLowerCase()}`),
  );
  // Only the freed subjects are covered: every other subject of the class is left as it is.
  const all = await sql<{ class_id: string; subject_id: string }>`
    select distinct c.class_id, class_group_subjects(c.class_id) as subject_id
    from (select unnest(${sql.val([...new Set(gaps.map((gap) => gap.classId))])}::uuid[]) as class_id) c
  `.execute(transaction);
  const answersByStudent = new Map<string, Map<string, GroupAnswer>>();
  for (const studentId of students) {
    const key = studentId.toLowerCase();
    const own = new Map(given.get(key) ?? []);
    for (const row of all.rows) {
      const subject = row.subject_id.toLowerCase();
      if (!freed.has(`${key}|${subject}`)) own.set(subject, 'not_placed');
    }
    answersByStudent.set(key, own);
  }
  const byRow = new Map<string, (typeof gaps)[number]>();
  for (const gap of gaps) {
    const seen = byRow.get(gap.membershipId);
    if (seen === undefined || gap.from < seen.from) byRow.set(gap.membershipId, gap);
  }
  await coverClassRows(
    transaction,
    audit,
    access,
    {
      classRows: [...byRow.values()].map((gap, index) => ({
        index,
        row: {
          studentId: gap.studentId,
          classId: gap.classId,
          from: gap.from,
          until: gap.until,
          ownUntil: gap.ownUntil,
          leavingId: gap.leavingId,
        },
      })),
      giveBack: null,
      groups: null,
      pathOf: () => 'groupAnswers',
      answers: answersByStudent,
    },
    requestId ?? '',
  );
}
