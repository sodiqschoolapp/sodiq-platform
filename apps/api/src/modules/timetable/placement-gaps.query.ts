import { sql } from 'kysely';
import type { Transaction } from '../../database/transactions.js';
import { notFound } from '../setup/setup-refusals.js';

/** A student's run of days in a class, both ends included; `to` `null`: with no end. */
export interface StudentRange {
  readonly studentId: string;
  readonly classId: string;
  readonly from: string;
  readonly to: string | null;
}

/**
 * The days of the students of the classes with no group row of the subject
 * from `from` to `to` (both included; `null`: no end), less the days of a
 * full exemption covering the subject, as runs of days (0049
 * `class_row_gaps`, 0193 `student_full_exemption_days`; the same days
 * `group_placement_gaps` reads). A class the transaction cannot see, or of
 * another branch than `branchId`, is refused first (`groupPlacementGaps`).
 */
export async function placementGapRanges(
  transaction: Transaction,
  branchId: string,
  classIds: readonly string[],
  subjectId: string,
  from: string,
  to: string | null,
): Promise<StudentRange[]> {
  const ids = [...new Set(classIds.map((id) => id.toLowerCase()))];
  const seen = await transaction
    .selectFrom('classes')
    .select('id')
    .where('id', 'in', ids)
    .where('branch_id', '=', branchId)
    .execute();
  if (seen.length !== ids.length) {
    throw notFound();
  }
  const upper = to === null ? 'infinity' : to;
  const found = await sql<{
    student_id: string;
    class_id: string;
    first_day: string;
    last_day: string | null;
  }>`
    select m.student_id, m.class_id, lower(r)::text as first_day,
      case when upper_inf(r) or upper(r) = 'infinity'::date then null
        else (upper(r) - 1)::text end as last_day
    from class_memberships m
    cross join lateral unnest(
      (coalesce(class_row_gaps(m.id, ${subjectId}::uuid, ${from}::date), '{}'::datemultirange)
        - student_full_exemption_days(m.student_id, ${subjectId}::uuid))
      * datemultirange(daterange(${from}::date, ${upper}::date + 1))
    ) r
    where m.class_id = any (${sql.val(ids)}::uuid[])
      and m.valid_from < m.valid_until
      and m.valid_until > ${from}::date
    order by m.student_id, m.valid_from, lower(r)
  `.execute(transaction);
  return found.rows.map((row) => ({
    studentId: row.student_id,
    classId: row.class_id,
    from: row.first_day,
    to: row.last_day,
  }));
}

/**
 * Task 11.58 (with 3.4b, decision 4): the students of the classes in a group
 * of the subject that is not one of the block's (a group with no row in the
 * version), with the days they are in it and in the class together, from
 * `from` to `to` (both included; `null`: no end). Read through the branch
 * filter; the caller has checked the classes against the branch
 * (`placementGapRanges`).
 */
export async function elsewhereRanges(
  transaction: Transaction,
  input: {
    readonly subjectId: string;
    readonly classIds: readonly string[];
    readonly blockGroups: readonly string[];
    readonly from: string;
    readonly to: string | null;
  },
): Promise<StudentRange[]> {
  const { from } = input;
  const upper = input.to === null ? 'infinity' : input.to;
  const found = await sql<{
    student_id: string;
    class_id: string;
    first_day: string;
    last_day: string | null;
  }>`
    select distinct gm.student_id, gc.class_id,
      greatest(gm.valid_from, cm.valid_from, ${from}::date)::text as first_day,
      case when least(gm.valid_until, cm.valid_until, ${upper}::date + 1) = 'infinity'::date
        then null
        else (least(gm.valid_until, cm.valid_until, ${upper}::date + 1) - 1)::text
      end as last_day
    from group_memberships gm
    join group_classes gc on gc.group_id = gm.group_id
    join class_memberships cm on cm.student_id = gm.student_id and cm.class_id = gc.class_id
    where gm.subject_id = ${input.subjectId}::uuid
      and gc.class_id = any (${sql.val(input.classIds)}::uuid[])
      and gm.group_id <> all (${sql.val(input.blockGroups)}::uuid[])
      and gm.valid_from < gm.valid_until
      and cm.valid_from < cm.valid_until
      and cm.valid_from < gm.valid_until
      and gm.valid_from < cm.valid_until
      and gm.valid_until > ${from}::date
      and cm.valid_until > ${from}::date
      and gm.valid_from <= ${upper}::date
      and cm.valid_from <= ${upper}::date
    order by gm.student_id, first_day
  `.execute(transaction);
  return found.rows.map((row) => ({
    studentId: row.student_id,
    classId: row.class_id,
    from: row.first_day,
    to: row.last_day,
  }));
}
