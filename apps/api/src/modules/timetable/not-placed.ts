import type { PatternFactsData } from '@sodiq/timetable-rules';
import type { Transaction } from '../../database/transactions.js';
import { openTo } from '../classes/class-groups.js';

/** A group of the version as the reader of students not placed needs it. */
interface SubjectGroup {
  readonly id: string;
  readonly classIds: readonly string[];
  readonly sex: 'male' | 'female' | null;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * Task 11.58 (edge/timetable, Structure, the owner's spec change of 10
 * December 2026: "A student of its classes who is in none of them and has no
 * full exemption covering the subject is not placed ... a warning, never a
 * reason to block generating or publishing"): the reader of `Facts.notPlaced`
 * for the rows of a version. On a day, the students of the classes of the
 * version's groups of a subject who are in none of those groups, to whom one
 * of them drawing from their class is open (0171: a subject whose groups in a
 * class are all for one sex binds only the students of that sex), as
 * `readUnplaced` counts them for `load_group_gaps`. A student exempt in no
 * group has no lesson either and is in it too. `classOn` and `groupOn` give
 * the members of a class and of a group on the day the caller reads them.
 */
export async function notPlacedReader(
  transaction: Transaction,
  data: Pick<PatternFactsData, 'units' | 'rows'>,
  classOn: (classId: string, day: string) => readonly string[],
  groupOn: (groupId: string, day: string) => readonly string[],
): Promise<(subjectId: string, day: string) => ReadonlySet<string>> {
  const units = new Map(data.units.map((unit) => [unit.id, unit]));
  const bySubject = new Map<string, SubjectGroup[]>();
  for (const row of data.rows) {
    if (row.groupId === null) continue;
    const unit = units.get(row.groupId);
    if (unit === undefined) continue;
    const list = bySubject.get(row.subjectId) ?? [];
    if (!list.some((one) => one.id === unit.id)) {
      list.push({ id: unit.id, classIds: unit.classIds, sex: unit.sex ?? null });
    }
    bySubject.set(row.subjectId, list);
  }
  const classIds = [...new Set([...bySubject.values()].flat().flatMap((one) => one.classIds))];
  const sexes =
    classIds.length === 0
      ? []
      : await transaction
          .selectFrom('class_memberships')
          .innerJoin('students', 'students.id', 'class_memberships.student_id')
          .select(['students.id', 'students.sex'])
          .distinct()
          .where('class_memberships.class_id', 'in', classIds)
          .execute();
  const sexOf = new Map<string, 'male' | 'female' | null>(
    sexes.map((row) => [
      row.id.toLowerCase(),
      row.sex === 'male' || row.sex === 'female' ? row.sex : null,
    ]),
  );
  const known = new Map<string, ReadonlySet<string>>();
  return (subjectId, day) => {
    const groups = bySubject.get(subjectId);
    if (groups === undefined) return NONE;
    const key = `${subjectId}|${day}`;
    const found = known.get(key);
    if (found !== undefined) return found;
    const placed = new Set(groups.flatMap((group) => groupOn(group.id, day)));
    const missing = new Set<string>();
    for (const classId of new Set(groups.flatMap((group) => group.classIds))) {
      const open = groups.filter((group) => group.classIds.includes(classId));
      for (const studentId of classOn(classId, day)) {
        if (placed.has(studentId)) continue;
        const sex = sexOf.get(studentId.toLowerCase()) ?? null;
        if (open.some((group) => openTo(group, sex))) missing.add(studentId);
      }
    }
    known.set(key, missing);
    return missing;
  };
}
