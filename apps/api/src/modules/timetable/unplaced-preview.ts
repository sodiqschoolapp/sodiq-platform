import { createHash } from 'node:crypto';
import { listName, type PublishImpactAnswer } from '@sodiq/shared';
import type { DatedPattern } from '@sodiq/timetable-rules';
import type { Transaction } from '../../database/transactions.js';
import { namesStudent, studentPlaces } from '../access/class-scope.js';
import type { Access } from '../access/permission.guard.js';
import { readBlockGroups, readUnplacedDays } from './load-blocks.js';
import type { StoredLoadRow } from './load-facts.js';

export type UnplacedAnswer = NonNullable<PublishImpactAnswer['unplaced']>;
type UnplacedSet = UnplacedAnswer['sets'][number];

/**
 * Task 11.58 (`06`, Impact preview: "It also lists, by group set, the
 * students of the version's blocks who are not placed in a group on a date
 * of the version, with the dates"; decisions 2, 3 and 7 of the plan): for
 * each group block of the draft, the students not placed in it
 * (`readUnplacedDays`) from the start to the draft's last date, each run of
 * days in no group narrowed to the lesson dates of the block in it, a run
 * with no lesson of the block left out. Blocks of one subject and the same
 * classes are one set, named as on the Groups page. Names are left `null`;
 * `withStudentNames` fills them for the reader. `null` with no student.
 */
export async function unplacedOf(
  transaction: Transaction,
  input: {
    readonly versionId: string;
    readonly branchId: string;
    readonly rows: readonly StoredLoadRow[];
    readonly dated: DatedPattern;
    readonly startsOn: string;
    readonly lastDate: string;
  },
): Promise<UnplacedAnswer | null> {
  const groups = await readBlockGroups(
    transaction,
    input.rows.map((row) => row.group_id),
  );
  const blocks = await readUnplacedDays(
    transaction,
    input.branchId,
    input.rows,
    groups,
    input.startsOn,
    input.lastDate,
  );
  const datesOfGroup = new Map<string, Set<string>>();
  for (const lesson of input.dated.lessons) {
    const groupId = lesson.placement.groupId;
    if (groupId === null) continue;
    const key = groupId.toLowerCase();
    datesOfGroup.set(key, (datesOfGroup.get(key) ?? new Set()).add(lesson.date));
  }
  const sets = new Map<string, UnplacedSet>();
  for (const block of blocks) {
    if (block.students.size === 0) continue;
    const dates = [
      ...new Set(block.groupIds.flatMap((id) => [...(datesOfGroup.get(id.toLowerCase()) ?? [])])),
    ].sort();
    const classIds = [...block.classIds].map((id) => id.toLowerCase()).sort();
    const setKey = `${block.subjectId.toLowerCase()}|${classIds.join(',')}`;
    const set = sets.get(setKey) ?? { subjectId: block.subjectId, classIds, students: [] };
    for (const [studentId, found] of block.students) {
      const ranges: { from: string; to: string }[] = [];
      for (const range of [...found.ranges].sort((a, b) => (a.from < b.from ? -1 : 1))) {
        const to = range.to ?? input.lastDate;
        const inside = dates.filter((date) => date >= range.from && date <= to);
        const first = inside[0];
        const last = inside[inside.length - 1];
        if (first !== undefined && last !== undefined) ranges.push({ from: first, to: last });
      }
      if (ranges.length === 0) continue;
      const known = set.students.find((one) => one.id === studentId);
      if (known === undefined) {
        set.students.push({ id: studentId, name: null, classId: found.classId, ranges });
      } else {
        known.ranges.push(...ranges);
      }
    }
    sets.set(setKey, set);
  }
  const listed = [...sets.values()]
    .filter((set) => set.students.length > 0)
    .map((set) => ({
      ...set,
      students: [...set.students]
        .map((one) => ({
          ...one,
          ranges: [...one.ranges].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)),
        }))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    }))
    .sort((a, b) => {
      const one = `${a.subjectId}|${a.classIds.join(',')}`;
      const other = `${b.subjectId}|${b.classIds.join(',')}`;
      return one < other ? -1 : one > other ? 1 : 0;
    });
  if (listed.length === 0) return null;
  return { key: unplacedKeyOf(input.versionId, input.startsOn, listed), sets: listed };
}

/**
 * The key of the students not placed shown (decision 4, as the transition
 * week's key): the draft, the start and every set's students and runs, by id
 * only, so it is the same for every reader.
 */
export function unplacedKeyOf(
  versionId: string,
  startsOn: string,
  sets: readonly UnplacedSet[],
): string {
  const ids = sets.map((set) => ({
    subjectId: set.subjectId,
    classIds: set.classIds,
    students: set.students.map((one) => ({ id: one.id, classId: one.classId, ranges: one.ranges })),
  }));
  return createHash('sha256')
    .update(JSON.stringify({ versionId, startsOn, unplaced: ids }))
    .digest('hex');
}

/**
 * The names of the students the reader may read (decision 6 with review
 * correction 4: the assignments that permit the route and read `students`
 * with a scope that fits); every other one stays `null`, counted, never
 * named. The places are read on `today`.
 */
export async function withStudentNames(
  transaction: Transaction,
  access: Access,
  today: string,
  unplaced: UnplacedAnswer | null,
): Promise<UnplacedAnswer | null> {
  if (unplaced === null) return null;
  const ids = [...new Set(unplaced.sets.flatMap((set) => set.students.map((one) => one.id)))];
  const places = await studentPlaces(transaction, today, null);
  const named = ids.filter((id) =>
    namesStudent(
      access,
      places.get(id) ?? places.get(id.toLowerCase()) ?? { classIds: [], groupIds: [] },
    ),
  );
  const people =
    named.length === 0
      ? []
      : await transaction
          .selectFrom('students')
          .select(['id', 'first_name', 'last_name'])
          .where('id', 'in', named)
          .execute();
  const nameOf = new Map(
    people.map((one) => [
      one.id.toLowerCase(),
      listName({ firstName: one.first_name, lastName: one.last_name }),
    ]),
  );
  return {
    ...unplaced,
    sets: unplaced.sets.map((set) => ({
      ...set,
      students: set.students.map((one) => ({
        ...one,
        name: nameOf.get(one.id.toLowerCase()) ?? null,
      })),
    })),
  };
}
