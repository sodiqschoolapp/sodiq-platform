import type { BlockGroup, BlockRow } from '@sodiq/timetable-rules';
import { blocksOfRows } from '@sodiq/timetable-rules';
import type { Transaction } from '../../database/transactions.js';
import { openTo, sexesOf } from '../classes/class-groups.js';
import type { StoredLoadRow } from './load-facts.js';
import { elsewhereRanges, placementGapRanges } from './placement-gaps.query.js';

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
      const elsewhere = await elsewhereRanges(transaction, {
        subjectId: row.subjectId,
        classIds,
        blockGroups,
        from,
        to,
      });
      for (const one of elsewhere) {
        add(one.studentId, one.classId, { from: one.from, to: one.to });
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
