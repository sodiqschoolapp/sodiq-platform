import type { BlockGroup, BlockRow } from '@sodiq/timetable-rules';
import { blocksOfRows } from '@sodiq/timetable-rules';
import type { Transaction } from '../../database/transactions.js';
import { sql } from 'kysely';
import { notFound } from '../setup/setup-refusals.js';
import { openTo, sexesOf } from '../classes/class-groups.js';
import type { StoredLoadRow } from './load-facts.js';

/** A stored row as the blocks read it. */
export const blockRowOf = (row: StoredLoadRow): BlockRow => ({
  id: row.id,
  classId: row.class_id,
  groupId: row.group_id,
  subjectId: row.subject_id,
  teacherId: row.teacher_id,
  lessonsPerWeek: row.lessons_per_week,
  mixedBlock: row.mixed_block,
});

/**
 * The groups named, with their subject, classes and the grades of those
 * classes, as `loadBlocks` reads them: groups of one subject are linked by a
 * shared class (task 5.15; the grades are no longer a link). Only the groups
 * the transaction sees: the rows of a version name the groups of its branch.
 */
export async function readBlockGroups(
  transaction: Transaction,
  ids: readonly (string | null)[],
): Promise<Map<string, BlockGroup>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))].sort();
  if (wanted.length === 0) {
    return new Map();
  }
  const [groups, classes] = await Promise.all([
    transaction
      .selectFrom('groups')
      .select(['id', 'subject_id', 'sex'])
      .where('id', 'in', wanted)
      .execute(),
    transaction
      .selectFrom('group_classes')
      .innerJoin('classes', 'classes.id', 'group_classes.class_id')
      .select(['group_classes.group_id', 'group_classes.class_id', 'classes.grade'])
      .where('group_classes.group_id', 'in', wanted)
      .orderBy('group_classes.class_id')
      .execute(),
  ]);
  return new Map(
    groups.map((group) => {
      const own = classes.filter((one) => one.group_id === group.id);
      return [
        group.id,
        {
          id: group.id,
          subjectId: group.subject_id,
          sex: group.sex === 'male' || group.sex === 'female' ? group.sex : null,
          classIds: own.map((one) => one.class_id),
          grades: [...new Set(own.map((one) => one.grade))].sort((a, b) => a - b),
        },
      ];
    }),
  );
}

/** A run of days, both included; `to` `null`: with no end. */
export interface DayRange {
  readonly from: string;
  readonly to: string | null;
}

/** The students not placed in one block of the version, each with the class and the days. */
export interface UnplacedBlock {
  /** The rows of the block, its groups, subject and classes. */
  readonly rowIds: readonly string[];
  readonly groupIds: readonly string[];
  readonly subjectId: string;
  readonly classIds: readonly string[];
  readonly students: ReadonlyMap<string, { readonly classId: string; readonly ranges: DayRange[] }>;
}

/**
 * Decision 4 of 3.4b (`load_group_gaps`), with the days of task 11.58: for
 * each group block of the version, the students of its classes who from
 * `from` on (up to `to`, both included; `null`: no end) hold a day with no
 * group row of the subject (`class_row_gaps` less the days of a full
 * exemption covering the subject, as `group_placement_gaps` of 0049 and 0193
 * reads them), or who are in a group of the subject that has no row in the
 * version ("A student of its classes who is in none of them … is not placed",
 * edge/timetable, Structure). A gap counts only for a student to whom a group
 * of the block drawing from their class is open (0171, the owner's spec
 * change of 17 November 2026: "a subject whose groups in a class are all for
 * one sex binds only the students of that sex"). A class the transaction
 * cannot see, or of another branch than `branchId`, is refused as
 * `groupPlacementGaps` refuses it.
 */
export async function readUnplacedDays(
  transaction: Transaction,
  branchId: string,
  rows: readonly StoredLoadRow[],
  groups: ReadonlyMap<string, BlockGroup>,
  from: string,
  to: string | null,
): Promise<UnplacedBlock[]> {
  const blockRows = rows.map(blockRowOf);
  // Task 10.1b: every row's block worked out at once.
  const blocks = blocksOfRows(blockRows, groups);
  const seen = new Set<string>();
  const answer: UnplacedBlock[] = [];
  for (const row of blockRows) {
    if (row.groupId === null || seen.has(row.id)) continue;
    const block = blocks.get(row.id) ?? [];
    for (const part of block) seen.add(part.id);
    seen.add(row.id);
    const classIds = [
      ...new Set(
        block.flatMap((part) =>
          part.groupId === null ? [] : (groups.get(part.groupId)?.classIds ?? []),
        ),
      ),
    ].sort();
    const blockGroups = block.map((part) => part.groupId).filter((id): id is string => id !== null);
    const students = new Map<string, { classId: string; ranges: DayRange[] }>();
    const add = (studentId: string, classId: string, range: DayRange) => {
      const found = students.get(studentId);
      if (found === undefined) {
        students.set(studentId, { classId, ranges: [range] });
      } else {
        found.ranges.push(range);
      }
    };
    if (classIds.length > 0) {
      const gaps = await placementGapRanges(
        transaction,
        branchId,
        classIds,
        row.subjectId,
        from,
        to,
      );
      const sexes = await sexesOf(
        transaction,
        gaps.map((gap) => gap.studentId),
      );
      const blockGroupsOf = (classId: string) =>
        block
          .map((part) => (part.groupId === null ? undefined : groups.get(part.groupId)))
          .filter(
            (group): group is BlockGroup =>
              group !== undefined &&
              group.classIds.some((one) => one.toLowerCase() === classId.toLowerCase()),
          );
      for (const gap of gaps) {
        const sex = sexes.get(gap.studentId.toLowerCase()) ?? null;
        if (blockGroupsOf(gap.classId).some((group) => openTo(group, sex))) {
          add(gap.studentId, gap.classId, { from: gap.from, to: gap.to });
        }
      }
      const upper = to === null ? 'infinity' : to;
      const elsewhere = await sql<{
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
        where gm.subject_id = ${row.subjectId}::uuid
          and gc.class_id = any (${sql.val(classIds)}::uuid[])
          and gm.group_id <> all (${sql.val(blockGroups)}::uuid[])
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
      for (const one of elsewhere.rows) {
        add(one.student_id, one.class_id, { from: one.first_day, to: one.last_day });
      }
    }
    answer.push({
      rowIds: block.map((part) => part.id),
      groupIds: blockGroups,
      subjectId: row.subjectId,
      classIds,
      students,
    });
  }
  return answer;
}

/**
 * Decision 4 (`load_group_gaps`): for each group row of the version, the
 * number of students not placed in its block from `from` on
 * (`readUnplacedDays`). The same count for every row of a block; nothing for
 * a class row.
 */
export async function readUnplaced(
  transaction: Transaction,
  branchId: string,
  rows: readonly StoredLoadRow[],
  groups: ReadonlyMap<string, BlockGroup>,
  from: string,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const block of await readUnplacedDays(transaction, branchId, rows, groups, from, null)) {
    for (const id of block.rowIds) {
      counts.set(id, block.students.size);
    }
  }
  return counts;
}

/**
 * The days of the students of the classes with no group row of the subject
 * from `from` to `to` (both included; `null`: no end), less the days of a
 * full exemption covering the subject, as runs of days (0049
 * `class_row_gaps`, 0193 `student_full_exemption_days`; the same days
 * `group_placement_gaps` reads). A class the transaction cannot see, or of
 * another branch than `branchId`, is refused first (`groupPlacementGaps`).
 */
async function placementGapRanges(
  transaction: Transaction,
  branchId: string,
  classIds: readonly string[],
  subjectId: string,
  from: string,
  to: string | null,
): Promise<{ studentId: string; classId: string; from: string; to: string | null }[]> {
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
