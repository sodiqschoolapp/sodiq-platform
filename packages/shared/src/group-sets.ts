import { z } from 'zod';
import { schoolDateSchema } from './academic-year.js';
import { classGradeSchema } from './classes.js';
import { groupSchema, placementGroupSchema } from './groups.js';
import { journalEntriesChoiceSchema } from './journal-entries.js';

/**
 * Group sets (docs/spec/05-classes-groups-subjects.md, Group sets; task 11.29, pull request
 * #415): "The groups of one subject in one academic year that share a class, directly or
 * through another group, form a group set. … A set is worked out from the groups' classes and is
 * never typed: when a group gains or loses a class, its set changes with it." The link is the
 * one of the timetable's blocks (`groupsLinked` of packages/timetable-rules, task 5.15): one
 * subject and a shared class. A set is addressed by any of its groups (decision 9).
 */

/** A group as a set reads it. */
export interface SetGroup {
  readonly id: string;
  readonly subjectId: string;
  readonly academicYearId: string;
  readonly classIds: readonly string[];
}

/**
 * The sets of the groups given: each a list of group ids, in the order the groups came, and the
 * sets in the order of their first group. Every group is in exactly one set; two groups share a
 * set exactly when a chain of groups of their subject and year, each sharing a class with the
 * next, joins them.
 */
export function groupSetsOf(groups: readonly SetGroup[]): string[][] {
  const parent = groups.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root] ?? root;
    let at = index;
    while (parent[at] !== root) {
      const next = parent[at] ?? root;
      parent[at] = root;
      at = next;
    }
    return root;
  };
  const byClass = new Map<string, number>();
  groups.forEach((group, index) => {
    for (const classId of group.classIds) {
      const key = `${group.subjectId}|${group.academicYearId}|${classId.toLowerCase()}`;
      const seen = byClass.get(key);
      if (seen === undefined) {
        byClass.set(key, index);
      } else {
        const a = find(seen);
        const b = find(index);
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      }
    }
  });
  const sets = new Map<number, string[]>();
  groups.forEach((group, index) => {
    const root = find(index);
    const list = sets.get(root) ?? [];
    list.push(group.id);
    sets.set(root, list);
  });
  return [...sets.entries()].sort(([a], [b]) => a - b).map(([, ids]) => ids);
}

/** The Groups page by set (`05`, Group sets): its filters. */
export const groupSetListQuerySchema = z.strictObject({
  subjectId: z.uuid().optional(),
  grade: z.coerce.number().pipe(classGradeSchema).optional(),
  /** The teacher of a group's load row (a person). */
  teacherId: z.uuid().optional(),
  /** "with students not placed". */
  notPlaced: z.enum(['true', 'false']).optional(),
  /** "Archived groups appear under a switch, as before." */
  archived: z.enum(['true', 'false']).optional(),
  academicYearId: z.uuid().optional(),
});

export type GroupSetListQuery = z.infer<typeof groupSetListQuerySchema>;

const setClassSchema = z.object({ id: z.uuid(), grade: classGradeSchema, name: z.string() });

/**
 * One set of the Groups page: the subject, the classes in name order, its groups, and the
 * students of its classes placed, not placed and exempt in no group today. `key` is the id of its
 * first group, the address of the set's page.
 */
export const groupSetRowSchema = z.object({
  key: z.uuid(),
  subject: groupSchema.shape.subject,
  classes: z.array(setClassSchema),
  groups: z.array(groupSchema),
  placed: z.int().min(0),
  notPlaced: z.int().min(0),
  exemptNoGroup: z.int().min(0),
});

export type GroupSetRow = z.infer<typeof groupSetRowSchema>;

export const groupSetListSchema = z.object({
  sets: z.array(groupSetRowSchema),
  today: schoolDateSchema,
});

export type GroupSetList = z.infer<typeof groupSetListSchema>;

export const groupSetQuerySchema = z.strictObject({ on: schoolDateSchema.optional() });

export type GroupSetQuery = z.infer<typeof groupSetQuerySchema>;

const setStudentSchema = z.object({
  id: z.uuid(),
  uid: z.string().nullable(),
  firstName: z.string(),
  lastName: z.string(),
  class: setClassSchema,
});

/**
 * The set's page on a date (`05`, Group sets): the groups side by side with their teacher,
 * members, free seats and sex rule; the students of the set's classes not placed on the date;
 * the exempt students in no group, with the exemption's kind and dates, never its reason. A
 * Tutor reads the students of own classes, and counts of the others (decision 17).
 */
export const groupSetBoardSchema = z.object({
  key: z.uuid(),
  subject: groupSchema.shape.subject,
  classes: z.array(setClassSchema),
  groups: z.array(
    placementGroupSchema.extend({
      teacher: groupSchema.shape.teacher,
      archived: z.boolean(),
    }),
  ),
  notPlaced: z.array(setStudentSchema.extend({ from: schoolDateSchema })),
  exemptNoGroup: z.array(
    setStudentSchema.extend({
      exemption: z.object({
        kind: z.literal('full'),
        from: schoolDateSchema,
        until: schoolDateSchema,
      }),
    }),
  ),
  /** The students not named to a Tutor (of classes not the Tutor's own). */
  othersCount: z.int().min(0),
  on: schoolDateSchema,
  today: schoolDateSchema,
});

export type GroupSetBoard = z.infer<typeof groupSetBoardSchema>;

/** "Place automatically" on a set's page, from a date; exempt students are skipped. */
export const groupSetAutomaticSchema = z.strictObject({ from: schoolDateSchema });

export type GroupSetAutomatic = z.infer<typeof groupSetAutomaticSchema>;

/**
 * "Take out of the group" (`05`, Group sets): from a date (tomorrow by default). With nothing
 * entered since the placement began, the placement is removed as if it never was.
 */
export const groupTakeOutSchema = z.strictObject({
  from: schoolDateSchema.optional(),
  /** A past date: the entries of the group's journals on or after it, voided with a reason. */
  journalEntries: journalEntriesChoiceSchema.optional(),
});

export type GroupTakeOut = z.infer<typeof groupTakeOutSchema>;

export const groupTakeOutResultSchema = z.object({
  /** `removed`: as if it never was; `taken_out`: ended from `from`. */
  result: z.enum(['removed', 'taken_out']),
  from: schoolDateSchema,
});

export type GroupTakeOutResult = z.infer<typeof groupTakeOutResultSchema>;

/**
 * A move of a member's row to another group of the set (task 11.30; `05`, Group sets: "Move a
 * member to another group of the set"): the row is named by the path; the same checks as a
 * group transfer (`groupTransferSchema`).
 */
export const groupMemberMoveSchema = z.strictObject({
  toGroupId: z.uuid(),
  from: schoolDateSchema,
  journalEntries: journalEntriesChoiceSchema.optional(),
});

export type GroupMemberMove = z.infer<typeof groupMemberMoveSchema>;

export const groupMoveParamsSchema = z.object({ moveId: z.uuid() });

export type GroupMoveParams = z.infer<typeof groupMoveParamsSchema>;

/**
 * What a group move, its change, cancel or undo did, by ids only (task 11.30, decision 2): the
 * routes open to integration keys never answer the student's record (`02`, Integration keys).
 * `moveId` is the new move of a move or a change, the move taken back of a cancel or an undo.
 */
export const groupMoveResultSchema = z.object({
  moveId: z.uuid(),
  studentId: z.uuid(),
  fromGroupId: z.uuid(),
  toGroupId: z.uuid(),
  from: schoolDateSchema,
  state: z.enum(['moved', 'cancelled', 'undone']),
});

export type GroupMoveResult = z.infer<typeof groupMoveResultSchema>;
