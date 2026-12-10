import { z } from 'zod';
import { leftEmpty, type RequiredWhen } from './required-when.js';
import { planImpactSchema } from './plans.js';
import { academicYearStatusSchema, schoolDateSchema } from './academic-year.js';
import { tableCellSchema } from './day-templates.js';
import { instructionLanguageSchema } from './settings.js';
import { roomTypeSchema, weekdaySchema } from './setup.js';
import { subjectColourSchema } from './subjects.js';

/**
 * Draft timetable versions and their teaching load (docs/spec/05-classes-groups-subjects.md,
 * Teaching load; 06-timetable.md, Model, Building a timetable;
 * edge-cases/timetable.md, Versions and drafts; task 3.4a, pull request #99).
 * The database keeps the same bounds (db/migrations/0055), and a test compares
 * them.
 */

/** Decision 12: lessons per week of one row, 1 to 40. */
export const LOAD_LESSONS_MAX = 40;

/** The states of a version (06, Model); 3.4a writes drafts only. */
export const TIMETABLE_VERSION_STATUSES = ['draft', 'published', 'archived'] as const;

export const timetableVersionStatusSchema = z.enum(TIMETABLE_VERSION_STATUSES);

export type TimetableVersionStatus = z.infer<typeof timetableVersionStatusSchema>;

/**
 * The problems of a load row, in the order the rule engine reports them
 * (`LOAD_PROBLEM_ORDER` of packages/timetable-rules; a test of the API
 * compares the two). Each is also an error code with its text.
 */
export const LOAD_PROBLEMS = [
  'load_unit_year',
  'load_unit_archived',
  'load_group_subject',
  'load_subject_archived',
  'load_subject_grade',
  'load_group_no_shared_slot',
  'load_split_and_whole',
  'load_mixed_not_split',
  'load_no_tutor',
  'load_tutor_row_teacher',
  'load_teacher_branch',
  'load_teacher_status',
  'load_teacher_subject',
  'load_teacher_grade',
  'load_teacher_language',
  'load_block_mixed',
  'load_block_lessons',
  'load_block_teacher',
  'load_one_sex_not_mixed',
  'load_room_closed',
  'load_group_gaps',
] as const;

export const loadProblemSchema = z.enum(LOAD_PROBLEMS);

export type LoadProblem = z.infer<typeof loadProblemSchema>;

/**
 * Why a copy of a version did not keep a block of its weekly pattern (task
 * 5.8a, decision 7): a load problem of a row the copy left, or one of its own
 * (`edge/timetable`, Versions and drafts; `edge/academic-year`: "Entries
 * whose teacher, room, subject or class is no longer active go to the 'to
 * place' list with the reason").
 */
export const COPY_LEFT_REASONS = [
  'copy_part_left',
  'copy_room_inactive',
  'copy_slot_missing',
  'copy_pair_left',
  'copy_clash',
] as const;

export const leftBlockReasonSchema = z.enum([...LOAD_PROBLEMS, ...COPY_LEFT_REASONS]);

export type LeftBlockReason = z.infer<typeof leftBlockReasonSchema>;

/** A block of the source's pattern that a copy did not keep (`timetable_versions.left_blocks`, 0104). */
export const leftBlockSchema = z.object({
  sourceBlockId: z.uuid(),
  weekday: z.int().min(1).max(7),
  slotPosition: z.int().min(1),
  /**
   * The weekly start of the block in the source, minutes in branch time: its soat is shown (task
   * 11.41); absent on a copy written before.
   */
  start: z.int().min(0).optional(),
  reason: leftBlockReasonSchema,
  lessons: z.array(
    z.object({
      sourceRowId: z.uuid(),
      /** Whether the copy kept the lesson's row (the row is in the draft's load). */
      copied: z.boolean(),
      classId: z.uuid().nullable(),
      groupId: z.uuid().nullable(),
      subjectId: z.uuid(),
      teacherId: z.uuid(),
      roomId: z.uuid().nullable(),
      reason: leftBlockReasonSchema,
    }),
  ),
});

export type LeftBlock = z.infer<typeof leftBlockSchema>;

/** "The edit lock is released after 5 minutes without activity" (edge/timetable, Generator and editing; task 5.4c-1). */
export const DRAFT_EDIT_LOCK_MINUTES = 5;

/**
 * "Changed lessons carry a 'changed' mark on every timetable view for a week"
 * (`06`, How surprises are prevented, Everyone is told; task 5.5c-3a). The
 * mark is the stored moment of the change (`lesson_changes`, 0084).
 */
export const CHANGED_MARK_DAYS = 7;

const DAY_MS = 86_400_000;

/**
 * Whether a lesson changed at `changedAt` is marked at `now` (the injected
 * clock's moment): from the change for seven days of 24 hours, half-open, so
 * the mark is gone at exactly seven days. Compared on each read, never cleared
 * by a job (CLAUDE.md, state from stored moments).
 */
export function isMarkedChanged(changedAt: Date | null, now: Date): boolean {
  if (changedAt === null) return false;
  const at = changedAt.getTime();
  return now.getTime() >= at && now.getTime() < at + CHANGED_MARK_DAYS * DAY_MS;
}

/**
 * The states of a stored lesson (task 5.6a-4, pull request #163, decision 11):
 * edge/00-definitions, Held lesson: "A lesson whose start time has passed,
 * which is not cancelled, and which has a teacher recorded (not 'needs a
 * teacher' or 'unresolved')"; edge/timetable, After publishing, "The lesson
 * time passes and nobody was assigned": it stays "unresolved" and "never
 * counts as held". A vacancy is "needs a teacher" before the start and
 * "unresolved" after it (edge/timetable, "A class needs English from
 * September").
 */
export const LESSON_STATES = [
  'upcoming',
  'needs_teacher',
  'held',
  'unresolved',
  'cancelled',
] as const;

export const lessonStateSchema = z.enum(LESSON_STATES);

export type LessonState = z.infer<typeof lessonStateSchema>;

/**
 * Why the person recorded on a lesson cannot teach at its start (task
 * 5.7a-2a, decision 6), in the order of precedence when several hold: the
 * most lasting first.
 */
export const AWAY_CAUSES = ['left', 'inactive', 'locked', 'absence'] as const;

export const awayCauseSchema = z.enum(AWAY_CAUSES);

export type AwayCause = z.infer<typeof awayCauseSchema>;

/**
 * The state of a lesson at `now` (the injected clock's moment); it has
 * started at its exact start moment. Every reader of "held" uses this one.
 */
export function lessonStateOf(
  lesson: {
    readonly startsAt: Date;
    readonly cancelled: boolean;
    /** The kind of the teacher recorded; `null` for nobody. */
    readonly teacher: 'person' | 'vacancy' | null;
    /**
     * The person recorded cannot teach at the lesson's start (absent,
     * inactive, left or locked; tasks 5.7a-1 and 5.7a-2a) and was not
     * recorded as having taught it after all: the lesson keeps its teacher
     * and is "needs a teacher", then "unresolved".
     */
    readonly away: boolean;
  },
  now: Date,
): LessonState {
  if (lesson.cancelled) return 'cancelled';
  const started = lesson.startsAt.getTime() <= now.getTime();
  if (lesson.teacher === 'person' && !lesson.away) return started ? 'held' : 'upcoming';
  return started ? 'unresolved' : 'needs_teacher';
}

/**
 * Why the room of a lesson or an exam cannot be used at its start (task
 * 5.7a-2b, decisions 1 and 7), in the order of precedence when several hold:
 * the room's status `closed`, its status `under_repair`, a room closure.
 */
export const ROOM_OUT_CAUSES = ['closed', 'under_repair', 'closure'] as const;

export const roomOutCauseSchema = z.enum(ROOM_OUT_CAUSES);

export type RoomOutCause = z.infer<typeof roomOutCauseSchema>;

/**
 * Whether a lesson "needs a room" at `now` (task 5.7a-2b, decision 2): not
 * cancelled, not started, and its room out at its start. It is a flag beside
 * `lessonStateOf`, never a state: a lesson in a closed room with a teacher
 * recorded is still held once it starts (edge/00-definitions, Held lesson).
 * Every reader of "needs a room" uses this one.
 */
export function needsRoomOf(
  lesson: {
    readonly startsAt: Date;
    readonly cancelled: boolean;
    /** The room recorded is out at the lesson's start; `null` when it is not, or there is none. */
    readonly roomOut: RoomOutCause | null;
  },
  now: Date,
): boolean {
  return !lesson.cancelled && lesson.roomOut !== null && lesson.startsAt.getTime() > now.getTime();
}

/** A version as the list shows it. */
export const timetableVersionSchema = z.object({
  id: z.uuid(),
  academicYearId: z.uuid(),
  yearName: z.string(),
  yearStatus: academicYearStatusSchema,
  number: z.int().min(1),
  status: timetableVersionStatusSchema,
  startsOn: schoolDateSchema,
  /** The version a copy started from ("Each draft remembers the version it started from"). */
  fromVersion: z.object({ id: z.uuid(), number: z.int().min(1) }).nullable(),
  rows: z.int().min(0),
  leftRows: z.int().min(0),
  /** Task 5.8a: the blocks of the pattern the copy did not keep, until dismissed with the left rows. */
  leftBlocks: z.int().min(0),
  /**
   * A publish marked the draft out of date (task 5.5a-1, decision 4): another
   * version of the branch and year was published after it was started, and
   * it cannot be published until it is brought up to date (5.5a-3).
   */
  outOfDate: z.boolean(),
  /**
   * Who edits the draft now (task 5.4c-1): the account that holds its edit
   * lock and was active in the last 5 minutes, with its name, and whether it
   * is the reader's; `null` when the lock is free (`edge/timetable`,
   * Generator and editing).
   */
  editLock: z
    .object({
      holder: z.object({ id: z.uuid(), name: z.string() }),
      seenAt: z.iso.datetime({ offset: true }),
      mine: z.boolean(),
    })
    .nullable(),
});

export type TimetableVersion = z.infer<typeof timetableVersionSchema>;

/** The versions of the branch, newest year first, and today in the branch's time zone. */
export const timetableVersionListSchema = z.object({
  versions: z.array(timetableVersionSchema),
  today: schoolDateSchema,
});

export type TimetableVersionList = z.infer<typeof timetableVersionListSchema>;

/**
 * A new draft (decisions 5 and 10): the year, the intended start date, and
 * optionally a version of the same branch and year to copy.
 */
export const timetableVersionCreateSchema = z.object({
  academicYearId: z.uuid(),
  startsOn: schoolDateSchema,
  copyFrom: z.uuid().nullable().default(null),
});

export type TimetableVersionCreate = z.infer<typeof timetableVersionCreateSchema>;

/** The edit of a draft: its start date, or the dismissal of the rows a copy left (decision 10). */
export const timetableVersionEditSchema = z
  .object({
    startsOn: schoolDateSchema.optional(),
    dismissLeftRows: z.literal(true).optional(),
  })
  .refine((edit) => edit.startsOn !== undefined || edit.dismissLeftRows !== undefined, {
    message: 'A start date or the dismissal of the left rows.',
  });

export type TimetableVersionEdit = z.infer<typeof timetableVersionEditSchema>;

export const timetableVersionParamsSchema = z.object({ id: z.uuid() });

export type TimetableVersionParams = z.infer<typeof timetableVersionParamsSchema>;

export const loadRowParamsSchema = z.object({ id: z.uuid(), rowId: z.uuid() });

export type LoadRowParams = z.infer<typeof loadRowParamsSchema>;

/** The longest reason of a row marked "deliberately short" (0073). */
export const SHORT_REASON_MAX = 500;

/** The fields of a row that an edit may change (decision 7). */
const loadRowFieldsSchema = z.object({
  /**
   * One teacher or one vacancy (06, Model). `null` on a Tutor row (a Tutor
   * subject on a class row), whose teacher the server writes: the class's
   * Tutor (task 3.6c-2, decision 1); a teacher sent there is refused
   * (`load_tutor_row_teacher`); a new row that is not a Tutor row needs one
   * (`load_teacher_needed`). On an edit, `null` keeps the teacher.
   */
  teacherId: z.uuid().nullable(),
  lessonsPerWeek: z.int().min(1).max(LOAD_LESSONS_MAX),
  /** Decision 13: a room, a room type, or neither. */
  roomId: z.uuid().nullable(),
  roomType: roomTypeSchema.nullable(),
  doubleLessons: z.boolean(),
  /**
   * "Deliberately short" with its reason (06, Rules, last row; task 5.5a-1,
   * decision 8): no reason, not short. Absent on an edit keeps it; absent on
   * a new row is none.
   */
  shortReason: z.string().trim().min(1).max(SHORT_REASON_MAX).nullable().optional(),
});

const oneRoomChoice = (row: { roomId: string | null; roomType: string | null }) =>
  row.roomId === null || row.roomType === null;

const ROOM_CHOICE = { message: 'A room or a room type, not both.', path: ['roomType'] };

/** What is typed for a new row: a class or a group, its subject, and the fields. */
export const loadRowRecordSchema = loadRowFieldsSchema
  .extend({
    classId: z.uuid().nullable(),
    groupId: z.uuid().nullable(),
    subjectId: z.uuid(),
    /** Task 3.4b, decision 12: a half of a split that is part of a mixed block. */
    mixedBlock: z.boolean().default(false),
  })
  .refine((row) => (row.classId === null) !== (row.groupId === null), {
    message: 'A class or a group.',
    path: ['classId'],
  })
  .refine(oneRoomChoice, ROOM_CHOICE);

export type LoadRowRecord = z.infer<typeof loadRowRecordSchema>;

/**
 * What `loadRowRecordSchema` requires only in some states (task 11.18): a class
 * or a group, one of the two. The teacher of a new row that is not a Tutor
 * row is the server's rule (`load_teacher_needed`, `timetable.service.ts`):
 * `loadRowTeacherNeeded`.
 */
export const loadRowRecordRequiredWhen: RequiredWhen = {
  classId: (values) => leftEmpty(values.groupId),
  groupId: (values) => leftEmpty(values.classId),
};

/** `load_teacher_needed`: a new row needs its teacher unless it is a Tutor row, whose teacher the server writes. */
export const loadRowTeacherNeeded = (newRow: boolean, tutorRow: boolean): boolean =>
  newRow && !tutorRow;

/**
 * The edit of a row: the unit and the subject are fixed. A change of lessons
 * per week (or of `mixedBlock`, kept when absent) is written to every part of
 * the block (of the split for the mark; task 3.4b, decision 3).
 */
export const loadRowEditSchema = loadRowFieldsSchema
  .extend({ mixedBlock: z.boolean().optional() })
  .refine(oneRoomChoice, ROOM_CHOICE);

export type LoadRowEdit = z.infer<typeof loadRowEditSchema>;

/** The class or group of a row. */
export const loadUnitSchema = z.object({
  kind: z.enum(['class', 'group']),
  id: z.uuid(),
  /** The class's name ("Oxford", shown with its grade) or the group's ("7-M-1"). */
  name: z.string(),
  grades: z.array(z.int()),
  language: instructionLanguageSchema,
  archived: z.boolean(),
});

export type LoadUnit = z.infer<typeof loadUnitSchema>;

/** A teacher or a vacancy; the name is empty when the record is no longer of the branch. */
export const loadTeacherSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['person', 'vacancy']),
  name: z.string().nullable(),
});

export type LoadTeacher = z.infer<typeof loadTeacherSchema>;

/** A row of a version with the problems it has today (decision 3). */
export const loadRowSchema = z.object({
  id: z.uuid(),
  unit: loadUnitSchema,
  subject: z.object({
    id: z.uuid(),
    names: z.object({ uz: z.string(), ru: z.string(), en: z.string() }),
  }),
  teacher: loadTeacherSchema,
  lessonsPerWeek: z.int().min(1).max(LOAD_LESSONS_MAX),
  room: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  roomType: roomTypeSchema.nullable(),
  doubleLessons: z.boolean(),
  mixedBlock: z.boolean(),
  /** "Deliberately short" with its reason (task 5.5a-1); `null` when not marked. */
  shortReason: z.string().nullable(),
  /** Task 3.4b: the rows of the block of a group row, this one included, by group name; empty for a class row. */
  block: z.array(z.object({ id: z.uuid(), name: z.string() })),
  /** Task 3.4b, decision 4: the students not placed in one of the block's groups; 0 for a class row. */
  unplaced: z.int().min(0),
  problems: z.array(loadProblemSchema),
});

export type LoadRow = z.infer<typeof loadRowSchema>;

/**
 * The load of a version: its rows with their problems today, and the rows a
 * copy left with the problems that kept them out (decision 10; `id` is the
 * row of the version copied).
 */
export const loadSchema = z.object({
  version: timetableVersionSchema,
  rows: z.array(loadRowSchema),
  leftRows: z.array(loadRowSchema),
});

export type Load = z.infer<typeof loadSchema>;

/** The history of a year's versions (task 5.8a): asked for one academic year of the branch. */
export const timetableHistoryQuerySchema = z.strictObject({ academicYearId: z.uuid() });

export type TimetableHistoryQuery = z.infer<typeof timetableHistoryQuerySchema>;

/**
 * `06`, Protection: "Version history shows every version in the order of
 * their start dates, names the version in force on the first day of each
 * quarter" (task 5.8a, decisions 2 and 3): every version of the year by start
 * date, then number; each quarter with dates, with the published version in
 * force on its first day, or none.
 */
export const timetableHistorySchema = z.object({
  versions: z.array(timetableVersionSchema),
  quarters: z.array(
    z.object({
      number: z.int().min(1).max(4),
      startsOn: schoolDateSchema,
      version: z.object({ id: z.uuid(), number: z.int().min(1) }).nullable(),
    }),
  ),
  today: schoolDateSchema,
});

export type TimetableHistory = z.infer<typeof timetableHistorySchema>;

/** The version a comparison reads against `:id` (task 5.8a). */
export const versionCompareQuerySchema = z.strictObject({ with: z.uuid() });

export type VersionCompareQuery = z.infer<typeof versionCompareQuerySchema>;

const differenceUnit = {
  classId: z.uuid().nullable(),
  groupId: z.uuid().nullable(),
  subjectId: z.uuid(),
};

const differencePlace = {
  ...differenceUnit,
  weekday: z.int().min(1).max(7),
  slotPosition: z.int().min(1),
  /** The weekly start of the place, minutes in branch time; its soat is shown (task 11.41). */
  start: z.int().min(0).nullable(),
};

const differenceTime = z.object({ start: z.int().min(0), end: z.int().min(1) });

/** The fields of a load row a comparison lists apart from its teacher and room. */
export const ROW_DIFFERENCE_FIELDS = [
  'lessonsPerWeek',
  'roomType',
  'doubleLessons',
  'mixedBlock',
  'shortReason',
  'tutorRow',
] as const;

/** One difference of a version against another (`versionDifferences` of packages/timetable-rules). */
export const versionDifferenceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.enum(['row_added', 'row_removed']),
    ...differenceUnit,
    teacherId: z.uuid(),
    lessonsPerWeek: z.int().min(0),
  }),
  z.object({
    kind: z.literal('teacher'),
    ...differenceUnit,
    before: z.uuid(),
    after: z.uuid(),
    tutorRow: z.boolean(),
  }),
  z.object({
    kind: z.literal('row_room'),
    ...differenceUnit,
    before: z.uuid().nullable(),
    after: z.uuid().nullable(),
  }),
  z.object({
    kind: z.literal('row_field'),
    ...differenceUnit,
    field: z.enum(ROW_DIFFERENCE_FIELDS),
    before: z.union([z.string(), z.number(), z.boolean()]).nullable(),
    after: z.union([z.string(), z.number(), z.boolean()]).nullable(),
  }),
  z.object({
    kind: z.enum(['placement_added', 'placement_removed']),
    ...differencePlace,
    roomId: z.uuid().nullable(),
  }),
  z.object({
    kind: z.literal('entry_room'),
    ...differencePlace,
    before: z.uuid().nullable(),
    after: z.uuid().nullable(),
  }),
  z.object({
    kind: z.literal('placement_time'),
    ...differencePlace,
    before: differenceTime,
    after: differenceTime,
  }),
  z.object({
    kind: z.literal('placement_double'),
    ...differencePlace,
    before: z.boolean(),
    after: z.boolean(),
  }),
]);

export type VersionDifferenceAnswer = z.infer<typeof versionDifferenceSchema>;

/**
 * `06`, Protection: "compares two versions" (task 5.8a, decision 4): the
 * differences of `after` against `before`, with the rows of both versions
 * (their class or group, subject and teacher named) and the rooms named.
 */
export const versionComparisonSchema = z.object({
  before: timetableVersionSchema,
  after: timetableVersionSchema,
  rows: z.array(loadRowSchema),
  rooms: z.array(z.object({ id: z.uuid(), name: z.string() })),
  differences: z.array(versionDifferenceSchema),
});

export type VersionComparison = z.infer<typeof versionComparisonSchema>;

/** The unit and subject whose possible teachers are asked for. */
export const loadTeachersQuerySchema = z
  .object({
    classId: z.uuid().optional(),
    groupId: z.uuid().optional(),
    subjectId: z.uuid(),
  })
  .refine((query) => (query.classId === undefined) !== (query.groupId === undefined), {
    message: 'A class or a group.',
    path: ['classId'],
  });

export type LoadTeachersQuery = z.infer<typeof loadTeachersQuerySchema>;

/**
 * The teachers and vacancies a row may take (decision 2): the class's Tutor
 * first, marked. On a Tutor row (`tutorRow`) the class's Tutor of the version
 * alone, also as `defaultTeacherId`, which nobody changes (task 3.6c-2,
 * decision 1); otherwise `defaultTeacherId` is empty.
 */
export const loadTeachersSchema = z.object({
  /** A Tutor subject on a class row: the server writes the class's Tutor. */
  tutorRow: z.boolean(),
  teachers: z.array(loadTeacherSchema.extend({ tutor: z.boolean() })),
  defaultTeacherId: z.uuid().nullable(),
  /**
   * The teachers and vacancies whose profile has the subject but who cannot
   * take the row, with the first reason (task 3.5b, H30 of issue #105): not
   * active, not every grade, not the class's language, or teaching another
   * part of the block (`blockGroup`, that part's group).
   */
  excluded: z.array(
    loadTeacherSchema.extend({
      reason: z.enum(['status', 'grade', 'language', 'block']),
      blockGroup: z.string().nullable(),
    }),
  ),
  /** A Tutor subject on a class row whose class has no Tutor in force (H30). */
  noTutor: z.boolean(),
});

export type LoadTeachers = z.infer<typeof loadTeachersSchema>;

/**
 * The weekly totals of a version (06, Building a timetable, steps 2 and 3;
 * Teachers who work in several branches, Weekly load; task 3.4b, decisions 5
 * to 8): each class's lessons against the lesson slots of its week, each
 * teacher's lessons here against the free slots here (`null`: no hours
 * entry in force), the lessons of the version running in each other branch
 * (marked `draft` when it is a draft) and the contract load (`null`: not
 * set). Shown, never refusing.
 */
export const loadTotalsSchema = z.object({
  classes: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      grade: z.int(),
      lessons: z.int().min(0),
      lessonSlots: z.int().min(0),
    }),
  ),
  teachers: z.array(
    loadTeacherSchema.extend({
      lessons: z.int().min(0),
      freeSlots: z.int().min(0).nullable(),
      elsewhere: z.array(
        z.object({
          branchId: z.uuid(),
          branchName: z.string(),
          lessons: z.int().min(0),
          draft: z.boolean(),
        }),
      ),
      contract: z.int().min(1).nullable(),
    }),
  ),
});

export type LoadTotals = z.infer<typeof loadTotalsSchema>;

/** A slot of a template in the table of step 1: its position (breaks included), kind and clock minutes (task 5.3b-2). */
export const cellSlotSchema = z.object({
  position: z.int().min(1),
  kind: z.enum(['lesson', 'break']),
  start: z.int(),
  end: z.int(),
});

/** A cell of the table of step 1, named by its weekday and grade. */
export const readinessCellKeySchema = z.object({ weekday: weekdaySchema, grade: z.int() });

/** A teacher or vacancy of step 3, with the figures of the totals and the daily maximum. */
const readinessTeacherSchema = loadTotalsSchema.shape.teachers.element.extend({
  /** The most lessons per day of the record (`null`: not set); shown, never refusing. */
  dailyLessons: z.int().min(1).nullable(),
  /** No hours entry in force in the branch. */
  noHours: z.boolean(),
  /** More lessons in the draft than free slots in the branch. */
  over: z.boolean(),
});

/**
 * The preferences of the generator (06, Auto-generation), in the order of its
 * table: the same codes as `PREFERENCES` of packages/timetable-rules (a test
 * of the API compares the two). Task 5.3b-1, decision 3: a weight is a whole
 * number from 0 (not used) to 10, starting at 5; the database keeps the same
 * bounds (db/migrations/0069).
 */
export const PREFERENCE_CODES = [
  'class_no_gaps',
  'teacher_few_gaps',
  'subject_spread',
  'demanding_early',
  'class_even_days',
  'main_room',
  'part_time_few_days',
  'teacher_preferred_times',
] as const;

export const preferenceCodeSchema = z.enum(PREFERENCE_CODES);

export type PreferenceCode = z.infer<typeof preferenceCodeSchema>;

export const PREFERENCE_WEIGHT_MAX = 10;

const weightSchema = z.int().min(0).max(PREFERENCE_WEIGHT_MAX);

/** A weight for each of the eight preferences, every one required. */
export const preferenceWeightsSchema = z.strictObject({
  class_no_gaps: weightSchema,
  teacher_few_gaps: weightSchema,
  subject_spread: weightSchema,
  demanding_early: weightSchema,
  class_even_days: weightSchema,
  main_room: weightSchema,
  part_time_few_days: weightSchema,
  teacher_preferred_times: weightSchema,
});

export type PreferenceWeights = z.infer<typeof preferenceWeightsSchema>;

/**
 * The body of the weights save and of the confirm of step 5: the eight
 * weights, for the confirm the ones the person sees (decision 9).
 */
export const preferenceWeightsBodySchema = z.strictObject({ weights: preferenceWeightsSchema });

export type PreferenceWeightsBody = z.infer<typeof preferenceWeightsBodySchema>;

/**
 * The confirm of step 5 (task 5.3b-2, decision 7): the weights and the ids of
 * the pins the person sees, refused when either is not what is stored.
 */
export const rulesConfirmBodySchema = z.strictObject({
  weights: preferenceWeightsSchema,
  pins: z.array(z.uuid()).max(2000),
});

export type RulesConfirmBody = z.infer<typeof rulesConfirmBodySchema>;

/** The last slot position of a day template, as pattern_blocks.slot_position (db/migrations/0058). */
export const PIN_SLOT_POSITION_MAX = 20;

/**
 * A pinned lesson (task 5.3b-2, decision 2): a load row of the draft, a
 * weekday and the position of a slot of the day template, breaks included.
 */
export const pinRecordSchema = z.strictObject({
  loadRowId: z.uuid(),
  weekday: weekdaySchema,
  slotPosition: z.int().min(1).max(PIN_SLOT_POSITION_MAX),
});

export type PinRecord = z.infer<typeof pinRecordSchema>;

export const pinParamsSchema = z.object({ id: z.uuid(), pinId: z.uuid() });

/**
 * The problems of a pin that give the rule engine nothing to check (`PIN_PROBLEMS`
 * of packages/timetable-rules; a test of the API compares the two).
 */
export const PIN_PROBLEM_CODES = ['pin_no_slot', 'pin_over_load', 'pin_mixed_block'] as const;

export const pinProblemSchema = z.enum(PIN_PROBLEM_CODES);

/** A pin as the builder shows it, with its row and the clock time of its slot today (`null` when the slot is missing). */
export const pinSchema = z.object({
  id: z.uuid(),
  loadRowId: z.uuid(),
  unit: loadUnitSchema,
  subject: loadRowSchema.shape.subject,
  teacher: loadTeacherSchema,
  weekday: weekdaySchema,
  slotPosition: z.int().min(1).max(PIN_SLOT_POSITION_MAX),
  time: z.object({ start: z.int(), end: z.int() }).nullable(),
});

export type PinAnswer = z.infer<typeof pinSchema>;

/**
 * A blocked result of the pins checked on their own: the rule (a code of
 * `RULE_ORDER` of packages/timetable-rules, its text `timetable.rule.<code>`),
 * the weekday and the pins that put its lessons there.
 */
export const pinConflictSchema = z.object({
  rule: z.string().regex(/^[a-z_]+$/),
  weekday: weekdaySchema,
  pinIds: z.array(z.uuid()),
  /** A lesson of the teacher in another branch's published timetable is part of it (5.4b-1). */
  elsewhere: z.boolean(),
});

/**
 * The readiness of steps 1 to 5 of the draft builder (06, Building a
 * timetable; tasks 5.3a, pull request #127, and 5.3b-1), read on each request
 * from the draft and the data in force (decision 3): ready for generation
 * when every step is ready.
 */
export const draftReadinessSchema = z.object({
  ready: z.boolean(),
  /** Step 1: the start date and the table of templates per weekday and grade. */
  templates: z.object({
    ready: z.boolean(),
    startsOn: schoolDateSchema,
    /** Decision 5: the start date is before today. */
    startPast: z.boolean(),
    /**
     * Each read on the weekday's first date on or after the later of the start
     * date and today (decision 2); task 5.3b-2: with the slots of the template,
     * breaks included, which a pin names by position.
     */
    cells: z.array(
      tableCellSchema.extend({
        date: schoolDateSchema,
        template: tableCellSchema.shape.template
          .unwrap()
          .extend({ slots: z.array(cellSlotSchema) })
          .nullable(),
      }),
    ),
    confirmed: z.boolean(),
    changed: z.array(readinessCellKeySchema),
    missing: z.array(readinessCellKeySchema),
  }),
  /** Step 2: the teaching load. */
  load: z.object({
    ready: z.boolean(),
    rows: z.int().min(0),
    /** The rows with a problem of step 2 (every problem but the room problems). */
    problemRows: z.array(loadRowSchema),
    /** Task 11.58: the rows with students not placed, a warning that never holds the step. */
    warningRows: z.array(loadRowSchema),
    leftRows: z.int().min(0),
    classesOver: loadTotalsSchema.shape.classes,
    /** Task 5.3b-2: a Tutor of two classes whose pinned lessons fall at the same time (edge/timetable, Structure). */
    tutorPinClashes: z.array(pinConflictSchema),
  }),
  /** Step 3: every teacher and vacancy of the draft, those that hold the step back first. */
  teachers: z.object({
    ready: z.boolean(),
    teachers: z.array(readinessTeacherSchema),
  }),
  /** Step 4: the rows whose room need nothing meets, and the classes with no main classroom. */
  rooms: z.object({
    ready: z.boolean(),
    rows: z.array(loadRowSchema.extend({ reason: z.enum(['load_room_closed', 'room_type_none']) })),
    classesWithoutRoom: z.array(z.object({ id: z.uuid(), name: z.string(), grade: z.int() })),
  }),
  /** Step 5: the weights and the pins stored now, and whether they are the ones confirmed (tasks 5.3b-1, 5.3b-2). */
  rules: z.object({
    ready: z.boolean(),
    confirmed: z.boolean(),
    weights: preferenceWeightsSchema,
    /** The preferences whose weight differs from the confirmed one. */
    changed: z.array(preferenceCodeSchema),
    pins: z.array(pinSchema),
    /** A pin was added or removed since the confirmation. */
    pinsChanged: z.boolean(),
    /** The blocked results of the pins checked on their own. */
    conflicts: z.array(pinConflictSchema),
    problems: z.array(z.object({ pinId: z.uuid(), problem: pinProblemSchema })),
  }),
  /**
   * Step 7 (task 5.4b-2a, decision 7): the results of the draft's pattern now;
   * ready with no blocked one ("The conflict panel shows no errors"). Only the
   * readiness route reads it; it is not part of `ready`, the gate of generation.
   */
  grid: z
    .object({ ready: z.boolean(), blocked: z.int().min(0), warnings: z.int().min(0) })
    .optional(),
});

export type DraftReadiness = z.infer<typeof draftReadinessSchema>;

/**
 * The grid of step 7 (06, Editing in the grid; task 5.4a, pull request #130):
 * the lessons of a draft's weekly pattern placed, moved, swapped and removed
 * by hand, each write checked by the rule engine on the server as the grid
 * checks it while dragging (14, Timetable, One rule engine).
 */

/** The rule engine's input of the pattern as data (`PatternFactsData` of packages/timetable-rules, decision 2). */
const engineDaySchema = z.union([
  z.object({
    lessons: z.literal(true),
    day: z.object({
      start: z.int(),
      end: z.int(),
      slots: z.array(
        z.object({
          position: z.int().min(1),
          kind: z.enum(['lesson', 'break']),
          start: z.int(),
          end: z.int(),
          lessonOrder: z.int().min(1).nullable(),
        }),
      ),
    }),
    noRegularLessons: z.boolean(),
  }),
  z.object({
    lessons: z.literal(false),
    reason: z.enum(['day_off', 'not_working_day', 'no_template']),
  }),
]);

const datedRangeSchema = z.object({
  validFrom: schoolDateSchema,
  validUntil: schoolDateSchema.nullable(),
});

/** A lesson of another branch or draft as the engine reads it (busy elsewhere, 5.4b). */
const enginePlacementSchema = z.object({
  id: z.string(),
  kind: z.enum(['lesson', 'exam']),
  branchId: z.uuid(),
  day: z.string(),
  start: z.int(),
  end: z.int(),
  blockId: z.string().nullable(),
  doublePairId: z.string().nullable(),
  classId: z.uuid().nullable(),
  groupId: z.uuid().nullable(),
  classIds: z.array(z.uuid()),
  studentIds: z.array(z.uuid()),
  exemptStudentIds: z.array(z.uuid()),
  subjectId: z.uuid().nullable(),
  loadRowId: z.uuid().nullable(),
  teacherIds: z.array(z.uuid()),
  substitute: z.boolean(),
  roomId: z.uuid().nullable(),
  examRooms: z.array(z.object({ roomId: z.uuid(), students: z.int().min(0) })),
  fixed: z.boolean(),
});

export const patternFactsDataSchema = z.object({
  branchId: z.uuid(),
  startDate: schoolDateSchema,
  versionEnd: schoolDateSchema,
  teachers: z.array(
    z.object({
      id: z.uuid(),
      vacancy: z.boolean(),
      out: z.boolean(),
      branchIds: z.array(z.uuid()),
      subjects: z.array(z.object({ subjectId: z.uuid(), grades: z.array(z.int()) })),
      languages: z.array(z.string()),
      availability: z.array(
        datedRangeSchema.extend({
          branchId: z.uuid(),
          ranges: z.array(
            z.object({ weekday: z.int().min(1).max(7), start: z.int(), end: z.int() }),
          ),
        }),
      ),
      weeklyLessons: z.int().nullable(),
      dailyLessons: z.int().nullable(),
    }),
  ),
  subjects: z.array(
    z.object({
      id: z.uuid(),
      active: z.boolean(),
      languageRule: z.boolean(),
      tutorSubject: z.boolean(),
    }),
  ),
  /** Every room of the branch, with its type; an entry's room is a room of its branch (0058; task 5.4b-2a, decision 12). */
  rooms: z.array(
    z.object({
      id: z.uuid(),
      type: roomTypeSchema,
      status: z.enum(['in_use', 'under_repair', 'closed']),
      shared: z.boolean(),
      lessonsAtOnce: z.int().min(1),
      capacity: z.int().min(0),
    }),
  ),
  units: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(['class', 'group']),
      grades: z.array(z.int()),
      language: z.string(),
      tutorOnStart: z.uuid().nullable(),
      classIds: z.array(z.uuid()),
      /** Ids of the members on the reading date; no names (decision 2). */
      studentIds: z.array(z.uuid()),
      mainRoomId: z.uuid().nullable(),
      /** The sex a group is for; `null` for a class and a group for both (task 5.18). */
      sex: z.enum(['male', 'female']).nullable().optional(),
    }),
  ),
  classStudents: z.array(z.object({ classId: z.uuid(), studentIds: z.array(z.uuid()) })),
  /**
   * Task 11.58: by subject, the students not placed in a group of it on the day
   * `classStudents` are read, so the grid never splits a block apart for them.
   */
  notPlaced: z.array(z.object({ subjectId: z.uuid(), studentIds: z.array(z.uuid()) })).optional(),
  days: z.array(z.object({ grade: z.int(), weekday: z.int().min(1).max(7), day: engineDaySchema })),
  year: z.object({
    firstDate: schoolDateSchema,
    lastDate: schoolDateSchema,
    quarters: z.array(z.object({ firstDate: schoolDateSchema, lastDate: schoolDateSchema })),
  }),
  travel: z.array(z.object({ branchA: z.uuid(), branchB: z.uuid(), minutes: z.int().min(0) })),
  classDailyLessons: z.int().nullable(),
  rows: z.array(
    z.object({
      id: z.uuid(),
      classId: z.uuid().nullable(),
      groupId: z.uuid().nullable(),
      subjectId: z.uuid(),
      teacherId: z.uuid(),
      roomId: z.uuid().nullable(),
      roomType: roomTypeSchema.nullable(),
      lessonsPerWeek: z.int().min(1),
      mixedBlock: z.boolean(),
      /** "Whether double lessons are allowed" (05, Teaching load; task 5.4c-3a). */
      doubleLessons: z.boolean(),
      /** Marked "deliberately short" with a reason (task 5.5a-1, decision 8). */
      deliberatelyShort: z.boolean(),
      block: z.array(z.uuid()),
    }),
  ),
  /** A teacher's lessons in other branches' published patterns: weekday, times, branch only (5.4b-1, decision 2). */
  busyElsewhere: z.array(
    z.object({
      id: z.uuid(),
      teacherId: z.uuid(),
      branchId: z.uuid(),
      weekday: z.int().min(1).max(7),
      start: z.int(),
      end: z.int(),
      tutorLesson: z.boolean(),
    }),
  ),
  otherDrafts: z.array(enginePlacementSchema),
  /** The names of the other branches met. */
  branches: z.array(z.object({ id: z.uuid(), name: z.string() })),
});

export type PatternFactsDataAnswer = z.infer<typeof patternFactsDataSchema>;

/**
 * A result of the rule engine (`RuleResult`): the rule (`RULE_ORDER`, its text
 * `timetable.rule.<code>`), its severity, its weekday (`null` when it names the
 * week: `teacher_week_load`, `load_mismatch`), the lessons involved and the
 * numbers that explain it.
 */
export const ruleResultSchema = z.object({
  rule: z.string().regex(/^[a-z_]+$/),
  severity: z.enum(['blocked', 'warning']),
  weekday: weekdaySchema.nullable(),
  lessonIds: z.array(z.string()),
  detail: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
  /** A result of a date (task 5.5a-2a): its school date; `weekday` is the date's. */
  date: schoolDateSchema.optional(),
});

export type RuleResultAnswer = z.infer<typeof ruleResultSchema>;

/**
 * A placed block: a weekday, the position of its slot (breaks counted), its
 * minutes, one lesson per load row; task 5.4c-3a: the pair of a double lesson.
 */
export const gridBlockSchema = z.object({
  id: z.uuid(),
  weekday: weekdaySchema,
  slotPosition: z.int().min(1).max(PIN_SLOT_POSITION_MAX),
  start: z.int(),
  end: z.int(),
  lessons: z.array(z.object({ id: z.uuid(), loadRowId: z.uuid(), roomId: z.uuid().nullable() })),
  doublePairId: z.uuid().nullable(),
});

export type GridBlock = z.infer<typeof gridBlockSchema>;

/** A load row as a tile shows it. */
export const gridRowSchema = z.object({
  id: z.uuid(),
  unit: loadUnitSchema,
  subject: loadRowSchema.shape.subject.extend({ colour: subjectColourSchema }),
  teacher: loadTeacherSchema,
  lessonsPerWeek: z.int().min(1).max(LOAD_LESSONS_MAX),
  mixedBlock: z.boolean(),
});

export type GridRow = z.infer<typeof gridRowSchema>;

/** The kinds of lock (06, Auto-generation: "A lesson, a class, a teacher or a day can be locked"). */
export const TIMETABLE_LOCK_KINDS = ['block', 'class', 'teacher', 'day'] as const;

/** A lock of a draft (task 5.4c-1): a lesson by its block, a class, a teacher or vacancy, or a weekday. */
export const timetableLockRecordSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('block'), blockId: z.uuid() }),
  z.strictObject({ kind: z.literal('class'), classId: z.uuid() }),
  z.strictObject({ kind: z.literal('teacher'), teacherId: z.uuid() }),
  z.strictObject({ kind: z.literal('day'), weekday: weekdaySchema }),
]);

export type TimetableLockRecord = z.infer<typeof timetableLockRecordSchema>;

export const timetableLockSchema = z.discriminatedUnion('kind', [
  z.object({ id: z.uuid(), kind: z.literal('block'), blockId: z.uuid() }),
  z.object({ id: z.uuid(), kind: z.literal('class'), classId: z.uuid() }),
  z.object({ id: z.uuid(), kind: z.literal('teacher'), teacherId: z.uuid() }),
  z.object({ id: z.uuid(), kind: z.literal('day'), weekday: weekdaySchema }),
]);

export type TimetableLock = z.infer<typeof timetableLockSchema>;

export const timetableLockParamsSchema = z.object({ id: z.uuid(), lockId: z.uuid() });

export type TimetableLockParams = z.infer<typeof timetableLockParamsSchema>;

export const gridSchema = z.object({
  version: timetableVersionSchema,
  /** A draft is edited; a published or archived version is read only (decision 16). */
  editable: z.boolean(),
  /** Every class the rows occupy, a class a group draws from included (review correction 2). */
  classes: z.array(z.object({ id: z.uuid(), name: z.string(), grade: z.int() })),
  rows: z.array(gridRowSchema),
  rooms: z.array(z.object({ id: z.uuid(), name: z.string() })),
  blocks: z.array(gridBlockSchema),
  facts: patternFactsDataSchema,
  /** The pins of step 5 (task 5.4b-2b): "Suggest a place" never moves a block that holds one as a blocker. */
  pins: z.array(
    z.object({
      loadRowId: z.uuid(),
      weekday: weekdaySchema,
      slotPosition: z.int().min(1).max(PIN_SLOT_POSITION_MAX),
    }),
  ),
  /** The locks of the draft (task 5.4c-1): "Suggest a place" leaves what they hold where it is. */
  locks: z.array(timetableLockSchema),
  /** Every result of the draft's pattern now (the conflict panel of 5.4b lists them). */
  results: z.array(ruleResultSchema),
  /**
   * Task 5.8a: the blocks the copy did not keep, with the rows of the version
   * copied they name (`id` is that version's row, as the load's left rows).
   */
  left: z.object({
    blocks: z.array(leftBlockSchema),
    rows: z.array(loadRowSchema),
  }),
});

export type GridAnswer = z.infer<typeof gridSchema>;

const slotPositionSchema = z.int().min(1).max(PIN_SLOT_POSITION_MAX);

/** "A swap of two or three lessons" (06, Editing in the grid): the blocks one suggestion changes. */
export const REARRANGE_BLOCKS_MAX = 3;
/** The rooms of one change: one per lesson of its block. */
const REARRANGE_ROOMS_MAX = 20;

/**
 * The room of each lesson of a block, by load row; `null` is no room (task
 * 5.4c-2: an undo gives back a lesson that had none; the picker never sends it).
 */
const blockRoomsSchema = z
  .array(z.strictObject({ loadRowId: z.uuid(), roomId: z.uuid().nullable() }))
  .max(REARRANGE_ROOMS_MAX)
  .refine((rooms) => new Set(rooms.map((one) => one.loadRowId)).size === rooms.length, {
    message: 'One room per load row.',
  });

/**
 * A lesson placed by clicking an empty slot: a load row (with its whole block),
 * a weekday and a slot position; task 5.4b-2a: the room of the chosen row's
 * lesson from the room picker (the other lessons of its block take their new
 * lesson's room); task 5.4c-2: or the room of every lesson by load row, for
 * the undo of a removal; task 5.4c-3a: `double` places a double lesson, the
 * slot taking its first half and the next lesson slot its second (the rooms
 * apply to both halves); task 5.4c-3b: `partnerRowId` pairs a half of a mixed
 * split with a half of another subject's mixed split of the same class in one
 * block (without it, a mixed half takes its whole split).
 */
export const placeRecordSchema = z
  .strictObject({
    loadRowId: z.uuid(),
    partnerRowId: z.uuid().optional(),
    weekday: weekdaySchema,
    slotPosition: slotPositionSchema,
    roomId: z.uuid().optional(),
    rooms: blockRoomsSchema.optional(),
    double: z.boolean().optional(),
  })
  .refine((place) => place.roomId === undefined || place.rooms === undefined, {
    message: 'A room or the rooms of the block.',
    path: ['rooms'],
  });

export type PlaceRecord = z.infer<typeof placeRecordSchema>;

/** A block moved to a weekday and a slot position. */
export const moveRecordSchema = z.strictObject({
  weekday: weekdaySchema,
  slotPosition: slotPositionSchema,
});

export type MoveRecord = z.infer<typeof moveRecordSchema>;

/** Two blocks that exchange their slots. */
export const swapRecordSchema = z
  .strictObject({ blockIds: z.tuple([z.uuid(), z.uuid()]) })
  .refine((swap) => swap.blockIds[0] !== swap.blockIds[1], {
    message: 'Two different blocks.',
    path: ['blockIds'],
  });

export type SwapRecord = z.infer<typeof swapRecordSchema>;

/** The room of one lesson of a block, from the room picker (task 5.4b-2a). */
export const lessonRoomRecordSchema = z.strictObject({
  lessonId: z.uuid(),
  /** Task 5.4c-2: `null` gives back "no room" on an undo; the picker never sends it. */
  roomId: z.uuid().nullable(),
});

export type LessonRoomRecord = z.infer<typeof lessonRoomRecordSchema>;

/**
 * A suggestion of "Suggest a place" applied (task 5.4b-2b): one to three
 * changes, each a stored block moved (`blockId`) or a new block of a load row
 * placed (`loadRowId`, at most one), at a weekday and slot, with the rooms its
 * lessons take (by load row) where they change; task 5.4c-3b: a new block of a
 * pairing names its partner row (`partnerRowId`, with `loadRowId` only).
 */
export const rearrangeChangeSchema = z
  .strictObject({
    blockId: z.uuid().optional(),
    loadRowId: z.uuid().optional(),
    partnerRowId: z.uuid().optional(),
    weekday: weekdaySchema,
    slotPosition: slotPositionSchema,
    rooms: blockRoomsSchema.optional(),
  })
  .refine((change) => (change.blockId === undefined) !== (change.loadRowId === undefined), {
    message: 'A block or a load row.',
    path: ['blockId'],
  })
  .refine((change) => change.partnerRowId === undefined || change.loadRowId !== undefined, {
    message: 'A partner of a new block only.',
    path: ['partnerRowId'],
  });

export const rearrangeRecordSchema = z
  .strictObject({
    changes: z.array(rearrangeChangeSchema).max(REARRANGE_BLOCKS_MAX),
    /**
     * Task 5.4c-2: a block removed in the same transaction, for the undo of a
     * suggestion that created it (From 5.4b-2b line: "the rearrange route,
     * widened").
     */
    remove: z.array(z.uuid()).max(1).optional(),
  })
  .refine(
    (record) => {
      const total = record.changes.length + (record.remove ?? []).length;
      return total >= 1 && total <= REARRANGE_BLOCKS_MAX;
    },
    { message: 'One to three blocks.', path: ['changes'] },
  )
  .refine(
    (record) => {
      const blocks = [
        ...record.changes.flatMap((one) => (one.blockId === undefined ? [] : [one.blockId])),
        ...(record.remove ?? []),
      ];
      return new Set(blocks).size === blocks.length;
    },
    { message: 'Each block once.', path: ['changes'] },
  )
  .refine((record) => record.changes.filter((one) => one.loadRowId !== undefined).length <= 1, {
    message: 'At most one new block.',
    path: ['changes'],
  });

export type RearrangeRecord = z.infer<typeof rearrangeRecordSchema>;

export const patternBlockParamsSchema = z.object({ id: z.uuid(), blockId: z.uuid() });

/**
 * Why a publish is refused (task 5.5a-1, pull request #139): the start date
 * (`06`, How surprises are prevented, Start date), a later published version
 * (decision 3, until 5.5a-3), the mark "out of date" (decision 4), a step of
 * the builder not ready (decision 5), a problem of a load row, a blocked
 * result of the pattern, a difference from the load (`06`, Rules, last row),
 * and the year and subject settings (`edge/academic-year`: "Publishing is
 * blocked unless the year has four dated quarters and every subject in the
 * load has its journal type and, if it is graded, its quarterly distribution
 * for each quarter the version touches"; no daily distribution since task 11.17).
 * Task 5.5a-2a: `date_blocked`, a blocked result that only a date of the
 * version shows (`edge/timetable`, "The pattern is valid but one date is
 * not": "A blocked conflict on any date stops the save and is listed by date").
 */
export const PUBLISH_REFUSALS = [
  'version_start_too_early',
  'version_start_outside_year',
  'version_later_published',
  'draft_out_of_date',
  'draft_not_ready',
  'load_problem',
  'pattern_blocked',
  'date_blocked',
  'load_mismatch',
  'year_quarters',
  'subject_quarter_weights',
  // Task 5.5a-2b-1, decision 11: a transition week that differs from the load, not acknowledged.
  'transition_unacknowledged',
  // Task 11.58: students not placed listed by the preview, not acknowledged.
  'unplaced_unacknowledged',
  // Task 5.5a-3a: "carry the change into them" sent when it is not offered;
  // "run until" or "carry" on the start of a published version (decision 5);
  // later versions other than those shown (spec review of the plan, should-fix 2).
  'chain_carry_not_offered',
  'chain_start_taken',
  'chain_changed',
  // Task 5.6a-5a: a stored one-day change that "needs a decision" with no
  // choice sent; a choice for a key that is not such an item now; a sorting
  // other than the one shown (`dayChangesKey`).
  'day_change_undecided',
  'day_decision_unknown',
  'day_changes_changed',
  // Task 5.6a-5b-1 (decision 2): a choice of the other kind of item (`drop`
  // for a bulk cancel's block, `keep` for a one-day change).
  'day_choice_not_offered',
  // Task 5.7a-3a (decision 8): a row names a vacancy closed on a date of the run.
  'load_vacancy_closed',
] as const;

export const publishRefusalCodeSchema = z.enum(PUBLISH_REFUSALS);

export type PublishRefusalCode = z.infer<typeof publishRefusalCodeSchema>;

/** The builder steps a publish requires besides the pattern's own check (decision 5). */
export const PUBLISH_STEPS = ['templates', 'load', 'teachers', 'rooms'] as const;

/** One reason a publish is refused, with what names it. */
export const publishRefusalSchema = z.object({
  code: publishRefusalCodeSchema,
  /** `draft_not_ready`: the step. */
  step: z.enum(PUBLISH_STEPS).optional(),
  /** `load_problem` and `load_mismatch`: the row; `load_problem` also names its problem. */
  loadRowId: z.uuid().optional(),
  problem: loadProblemSchema.optional(),
  /** `subject_quarter_weights`: the subject and its quarter, 1 to 4. */
  subjectId: z.uuid().optional(),
  quarter: z.int().min(1).max(4).optional(),
  /** `pattern_blocked`, `date_blocked` and `load_mismatch`: the result of the rule engine. */
  result: ruleResultSchema.optional(),
  /** `version_later_published`: the number of the published version. */
  versionNumber: z.int().min(1).optional(),
  /** `day_change_undecided` and `day_decision_unknown`: the item's key (task 5.6a-5a). */
  key: z.uuid().optional(),
  /** Task 5.6a-5b-1: a bulk cancel's block, by its pattern block and that block's date. */
  blockId: z.uuid().optional(),
  blockDate: schoolDateSchema.optional(),
});

/**
 * The answer to a publish before a later published version (task 5.5a-3a;
 * `edge/timetable`, Versions and drafts: "'run until that version starts',
 * 'replace the versions that follow', or ... 'carry the change into them'").
 */
export const PUBLISH_CHAINS = ['run_until', 'replace', 'carry'] as const;

export const publishChainSchema = z.enum(PUBLISH_CHAINS);

export type PublishChain = z.infer<typeof publishChainSchema>;

export type PublishRefusal = z.infer<typeof publishRefusalSchema>;

/** A lesson of a date created as cancelled at publish (task 5.5a-2a): its pattern entries. */
export const cancelledLessonSchema = z.object({
  date: schoolDateSchema,
  reason: z.enum(['not_in_template', 'day_off']),
  entryIds: z.array(z.uuid()),
});

export type CancelledLesson = z.infer<typeof cancelledLessonSchema>;

/**
 * Why a dated lesson is "needs a teacher" at publish (task 5.5a-2a): a Tutor
 * row with no Tutor on the date, or whose Tutor of the date clashes
 * (decision 11); a worked weekday the teacher is not available on
 * (decision 9); a teacher inactive or left from a date after the start
 * (decision 10).
 */
export const NEEDS_TEACHER_REASONS = [
  'no_tutor',
  'tutor_clash',
  'not_available_real_day',
  'teacher_out',
] as const;

export const needsTeacherSchema = z.object({
  date: schoolDateSchema,
  entryId: z.uuid(),
  reason: z.enum(NEEDS_TEACHER_REASONS),
});

export type NeedsTeacherAnswer = z.infer<typeof needsTeacherSchema>;

/** The key of a transition week that differs from the load: SHA-256, lower hex (decision 11). */
export const transitionKeySchema = z.string().regex(/^[0-9a-f]{64}$/);

/** The kinds of change of the impact preview (task 5.5a-2b-1, decision 3). */
export const IMPACT_KINDS = ['created', 'moved', 'removed', 'changed'] as const;

/** Where lessons are, without their dates: the weekday of the pattern, the times, teacher and room. */
export const impactSlotSchema = z.object({
  weekday: weekdaySchema,
  start: z.int().min(0).max(1440),
  end: z.int().min(0).max(1440),
  /** Empty for a Tutor lesson with no Tutor on its dates. */
  teacherIds: z.array(z.uuid()),
  roomId: z.uuid().nullable(),
});

/** Lessons of one class or group and subject changed the same way on `count` dates (decision 5). */
export const impactChangeSchema = z.object({
  kind: z.enum(IMPACT_KINDS),
  unitId: z.uuid(),
  subjectId: z.uuid(),
  classIds: z.array(z.uuid()),
  before: impactSlotSchema.nullable(),
  after: impactSlotSchema.nullable(),
  count: z.int().min(1),
  firstDate: schoolDateSchema,
  lastDate: schoolDateSchema,
});

export type ImpactChangeAnswer = z.infer<typeof impactChangeSchema>;

/** A class or group and subject in the transition week (decision 10, review correction 1). */
export const transitionRowSchema = z.object({
  unitId: z.uuid(),
  subjectId: z.uuid(),
  before: z.int().min(0),
  after: z.int().min(0),
  lessonsPerWeek: z.int().min(0),
  differs: z.boolean(),
});

export type TransitionRowAnswer = z.infer<typeof transitionRowSchema>;

/** The kinds of stored one-day change a publish applies again (task 5.6a-5a). */
export const DAY_CHANGE_KINDS = ['cancel', 'room', 'move'] as const;

/**
 * How a "needs a decision" item is settled (task 5.6a-5a, decision 2): a
 * one-day change with `drop` or `cancel`; a block of a bulk cancel with
 * `cancel` (the whole block) or `keep` (exempt the chosen classes; task
 * 5.6a-5b-1, decision 2).
 */
export const DAY_CHANGE_CHOICES = ['drop', 'cancel', 'keep'] as const;

export const dayChangeChoiceSchema = z.enum(DAY_CHANGE_CHOICES);

export type DayChangeChoice = z.infer<typeof dayChangeChoiceSchema>;

/** Where a lesson of a one-day change is: its date, minutes of the day and room. */
export const dayChangePlaceSchema = z.object({
  date: schoolDateSchema,
  start: z.int().min(0).max(1440),
  end: z.int().min(0).max(1440),
  roomId: z.uuid().nullable(),
});

/**
 * A stored one-day change as the impact preview sorts it (task 5.6a-5a): its
 * key (decision 9), kind, class or group and subject, where the lesson was
 * and where the change puts it, its reason, the carried version whose run it
 * lies in (`null` for the published one's), and, for "needs a decision",
 * the blocked results of the rule engine at its new place (none when the new
 * version's block differs).
 */
export const dayChangeItemSchema = z.object({
  key: z.uuid(),
  kind: z.enum(DAY_CHANGE_KINDS),
  unitId: z.uuid(),
  subjectId: z.uuid(),
  from: dayChangePlaceSchema,
  to: dayChangePlaceSchema,
  reason: z.string(),
  carriedVersionId: z.uuid().nullable(),
  blocked: z.array(ruleResultSchema),
});

export type DayChangeItemAnswer = z.infer<typeof dayChangeItemSchema>;

/**
 * A block of the new version in a bulk cancel's spans shared with classes
 * not chosen (task 5.6a-5b-1): its pattern block and that block's date (the
 * earlier block of a double), the other half's pattern block, its minutes,
 * its lessons, the classes chosen and not, and the choice carried from the
 * stored block (`null`: it needs a decision).
 */
export const bulkBlockSchema = z.object({
  blockId: z.uuid(),
  blockDate: schoolDateSchema,
  pairBlockId: z.uuid().nullable(),
  start: z.int().min(0).max(1440),
  end: z.int().min(0).max(1440),
  lessons: z.array(z.object({ unitId: z.uuid(), subjectId: z.uuid() })),
  chosenClassIds: z.array(z.uuid()),
  otherClassIds: z.array(z.uuid()),
  choice: z.enum(['keep', 'cancel']).nullable(),
});

export type BulkBlockAnswer = z.infer<typeof bulkBlockSchema>;

/**
 * A stored bulk cancel as a publish applies it again (task 5.6a-5b-1): its
 * id, kept or needs a decision (never dropped, decision 3), its date, reason
 * and chosen classes, the carried version whose run it lies in, how many of
 * the new version's lessons lie under it (cancelled, or left as they are on
 * a lesson the write keeps, decision 4; a block that needs a decision not
 * counted), and its shared blocks.
 */
export const bulkItemSchema = z.object({
  key: z.uuid(),
  category: z.enum(['kept', 'decide']),
  date: schoolDateSchema,
  reason: z.string(),
  classIds: z.array(z.uuid()),
  carriedVersionId: z.uuid().nullable(),
  cancelled: z.int().min(0),
  blocks: z.array(bulkBlockSchema),
});

export type BulkItemAnswer = z.infer<typeof bulkItemSchema>;

/** A lesson of the new version that an exam kept after a publish names: its class or group, subject and minutes. */
export const examLessonSchema = z.object({
  unitId: z.uuid(),
  subjectId: z.uuid(),
  start: z.int().min(0).max(1440),
  end: z.int().min(0).max(1440),
});

export type ExamLessonAnswer = z.infer<typeof examLessonSchema>;

/**
 * A block of the new version newly shared under an exam kept after a publish
 * (task 5.6c-3a, decision 3; `edge/timetable`, Exams, "10 Brown sits the
 * exam, but its lesson in slot 3 is a block shared with classes that do not
 * sit"): its pattern block (the earlier half of a double) and date, the other
 * half's pattern block, its minutes, its lessons, the sitting classes in it
 * and the others, and the choice carried from the stored block of the same
 * lessons (`null`: it needs a decision). One choice for the block, for every
 * sitting class in it.
 */
export const examBlockSchema = z.object({
  blockId: z.uuid(),
  blockDate: schoolDateSchema,
  pairBlockId: z.uuid().nullable(),
  start: z.int().min(0).max(1440),
  end: z.int().min(0).max(1440),
  lessons: z.array(examLessonSchema),
  sittingClassIds: z.array(z.uuid()),
  otherClassIds: z.array(z.uuid()),
  choice: z.enum(['keep', 'cancel']).nullable(),
  /**
   * Whether `keep` is offered: kept for the other classes, none of its
   * lessons meets the exam's invigilators, rooms or classes (spec review of
   * the code, must-fix 4).
   */
  keepOffered: z.boolean(),
});

export type ExamBlockAnswer = z.infer<typeof examBlockSchema>;

/**
 * A standing exam on a date a publish or a withdraw writes (task 5.6c-3a;
 * `edge/timetable`, Exams: "An exam is stored on its own like a one-day
 * change and kept after a later publish: the new version's lessons of its
 * classes in its slots are cancelled with the reason 'exam' as at creation,
 * and a lesson of an invigilator or in an exam room at that time is a 'needs
 * a decision' item in the preview"): kept, or needs a decision (never
 * dropped, decision 9); the lessons it cancels "exam"; its shared blocks;
 * the blocked results at its time (`blocked`, settled by `cancel` with a
 * reason, which cancels `clashes`); a sitting group whose own lesson the new
 * version moves (`groupMisses`) and a date left without a timetable
 * (`noTimetable`), settled only by `drop`; the lessons a `drop` cannot give
 * back by the rule for a restored lesson (`dropBlocked`: a `drop` then needs
 * a reason, plan review correction 1).
 */
export const examItemSchema = z.object({
  key: z.uuid(),
  category: z.enum(['kept', 'decide']),
  date: schoolDateSchema,
  title: z.string(),
  start: z.int().min(0).max(1440),
  end: z.int().min(0).max(1440),
  carriedVersionId: z.uuid().nullable(),
  cancelled: z.array(examLessonSchema),
  blocks: z.array(examBlockSchema),
  blocked: z.array(ruleResultSchema),
  clashes: z.array(examLessonSchema),
  groupMisses: z.boolean(),
  noTimetable: z.boolean(),
  dropBlocked: z.array(examLessonSchema),
});

export type ExamItemAnswer = z.infer<typeof examItemSchema>;

/**
 * Task 5.7b-3: why a stored substitution is dropped by a write of dated
 * lessons: its lesson is gone or moved (`gone`), cancelled by the write or by
 * another item (`cancelled`), given another teacher than the one replaced,
 * or the substitute, by the new version (`teacher`).
 */
export const SUBSTITUTION_DROP_CAUSES = ['gone', 'cancelled', 'teacher'] as const;

/** A lesson of a substitution item: its date and minutes of the day. */
export const substitutionLessonSchema = z.object({
  date: schoolDateSchema,
  start: z.int().min(0).max(1440),
  end: z.int().min(0).max(1440),
});

/**
 * Task 5.7b-3 (`edge/timetable`, Versions and drafts, "A substitution and a
 * one-day move are already recorded for a date after the new version
 * starts"): a substitution in force on a lesson of the dates written, sorted.
 * `key` is its smallest `substitution_lessons` id; one item per lesson, or
 * per double whose halves carry rows of one record (decision 4). A "needs a
 * decision" item offers `cancel` (with a reason) and, when the version's
 * teacher passes the time rules there, `drop` (`dropOffered`; decisions 6
 * and 7). `dependsOn`: the keys of other "needs a decision" items whose
 * `cancel` cancels its lesson and drops it (decision 11).
 */
export const substitutionItemSchema = z.object({
  key: z.uuid(),
  category: z.enum(['kept', 'decide', 'dropped']),
  unitId: z.uuid(),
  subjectId: z.uuid(),
  lessons: z.array(substitutionLessonSchema),
  replacedId: z.uuid().nullable(),
  substituteId: z.uuid(),
  reason: z.string(),
  absenceId: z.uuid().nullable(),
  carriedVersionId: z.uuid().nullable(),
  blocked: z.array(ruleResultSchema),
  /** The substitute is away at the lesson's start (absent, inactive, left, locked). */
  away: z.boolean(),
  dropOffered: z.boolean(),
  dropCause: z.enum(SUBSTITUTION_DROP_CAUSES).nullable(),
  dependsOn: z.array(z.string()),
});

export type SubstitutionItemAnswer = z.infer<typeof substitutionItemSchema>;

/**
 * The stored one-day changes of the dates written, sorted into kept, needs a
 * decision and dropped (task 5.6a-5a; `edge/timetable`, Versions and drafts,
 * "A substitution and a one-day move are already recorded for a date after
 * the new version starts"); `key` goes back with the publish, or with the
 * withdraw (task 5.6a-5b-2).
 */
export const dayChangesAnswerSchema = z.object({
  key: transitionKeySchema,
  kept: z.array(dayChangeItemSchema),
  decide: z.array(dayChangeItemSchema),
  dropped: z.array(dayChangeItemSchema),
  /** Task 5.6a-5b-1: the bulk cancels of the dates, once each. */
  bulk: z.array(bulkItemSchema),
  /** Task 5.6c-3a: the standing exams of the dates, once each. */
  exams: z.array(examItemSchema),
  /** Task 5.7b-3: the substitutions in force on the dates, once each. */
  substitutions: z.array(substitutionItemSchema),
  /**
   * Task 5.7a-1 (decision 7): the live absences of the teachers of the run's
   * new lessons that meet its dates, always kept, each with the number of
   * those lessons it puts under "needs a teacher". Not part of `key`: no
   * choice depends on them.
   */
  absences: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      startsOn: schoolDateSchema,
      endsOn: schoolDateSchema.nullable(),
      lessons: z.int().min(0),
    }),
  ),
  /**
   * Task 5.7a-2b (decision 9): the live closures of the rooms of the run's
   * new lessons that meet its dates, always kept, each with the number of
   * those lessons it puts under "needs a room". Not part of `key`.
   */
  closures: z.array(
    z.object({
      id: z.uuid(),
      room: z.string(),
      startsOn: schoolDateSchema,
      endsOn: schoolDateSchema,
      lessons: z.int().min(0),
    }),
  ),
});

export type DayChangesAnswer = z.infer<typeof dayChangesAnswerSchema>;

/** The names of what a preview names (task 5.5a-2b-1, decision 12): records of the branch only. */
export const previewNamesSchema = z.object({
  units: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(['class', 'group']),
      name: z.string(),
      grades: z.array(z.int()),
    }),
  ),
  subjects: z.array(
    z.object({
      id: z.uuid(),
      names: z.object({ uz: z.string(), ru: z.string(), en: z.string() }),
    }),
  ),
  teachers: z.array(z.object({ id: z.uuid(), name: z.string() })),
  rooms: z.array(z.object({ id: z.uuid(), name: z.string() })),
});

export type PreviewNamesAnswer = z.infer<typeof previewNamesSchema>;

/**
 * A stored lesson with data on a preview (task 6.1b-1, decisions 3 and 5):
 * kept by the change, cancelled `kept_data`, or in the way of it. Its place
 * in minutes of its day; `cancelCause` is its cancel before the change.
 */
export const heldDataLessonSchema = z.object({
  lessonId: z.uuid(),
  date: schoolDateSchema,
  start: z.int().min(0).max(1440),
  end: z.int().min(0).max(1440),
  unitId: z.uuid(),
  subjectId: z.uuid(),
  /** Empty for a lesson with no teacher. */
  teacherIds: z.array(z.uuid()),
  roomId: z.uuid().nullable(),
  /** A cause of `LESSON_CANCEL_CAUSES` (`day-changes.ts`), `null` for a lesson held. */
  cancelCause: z
    .string()
    .regex(/^[a-z_]+$/)
    .nullable(),
});

export type HeldDataLesson = z.infer<typeof heldDataLessonSchema>;

/**
 * The impact preview of a publish (task 5.5a-2b-1; `06`, How surprises are
 * prevented, Impact preview): the lessons created, moved, removed and changed
 * against the version in force before the start, the teachers, classes and
 * rooms affected, who will be notified, the lessons per week under each
 * vacancy, and the transition week. It names records of the branch only.
 */
export const publishImpactSchema = z.object({
  /** The published version the draft replaces from its start; `null` for a first publish. */
  beforeVersion: z.object({ id: z.uuid(), number: z.int().min(1) }).nullable(),
  counts: z.object({
    created: z.int().min(0),
    moved: z.int().min(0),
    removed: z.int().min(0),
    changed: z.int().min(0),
    unchanged: z.int().min(0),
  }),
  changes: z.array(impactChangeSchema),
  /** Decisions 6 and 7: a vacancy is never notified, a person only with an account. */
  teachers: z.array(z.object({ id: z.uuid(), vacancy: z.boolean(), notified: z.boolean() })),
  classIds: z.array(z.uuid()),
  roomIds: z.array(z.uuid()),
  /** Decision 8: every vacancy of the draft's pattern. */
  vacancies: z.array(z.object({ id: z.uuid(), lessonsPerWeek: z.int().min(0) })),
  /** Decision 10: `null` when no date of the start's week before it has lessons. */
  transition: z
    .object({
      weekStart: schoolDateSchema,
      weekEnd: schoolDateSchema,
      rows: z.array(transitionRowSchema),
      /** Decision 11: the key a publish sends back; `null` when no row differs. */
      key: transitionKeySchema.nullable(),
    })
    .nullable(),
  /**
   * Task 11.58 (`06`, Impact preview): by group set, the students of the
   * version's blocks not placed in a group on a date of the version, each
   * with the runs of lesson dates of the block they miss; `null` with none.
   * A name is `null` for a student outside the reader's scope (counted,
   * never named). The key is built from ids only and is the same for every
   * reader; a publish sends it back (`unplacedKey`).
   */
  unplaced: z
    .object({
      key: transitionKeySchema,
      sets: z.array(
        z.object({
          subjectId: z.uuid(),
          classIds: z.array(z.uuid()),
          students: z.array(
            z.object({
              id: z.uuid(),
              name: z.string().nullable(),
              classId: z.uuid(),
              ranges: z.array(z.object({ from: schoolDateSchema, to: schoolDateSchema })),
            }),
          ),
        }),
      ),
    })
    .nullable(),
  /**
   * Task 5.5a-3a (decision 7, spec review must-fix 1): under "carry", each
   * carried version's lessons over its own run, before and after the change;
   * their teachers, classes and rooms are counted above.
   */
  carried: z.array(
    z.object({
      versionId: z.uuid(),
      number: z.int().min(1),
      counts: z.object({
        created: z.int().min(0),
        moved: z.int().min(0),
        removed: z.int().min(0),
        changed: z.int().min(0),
        unchanged: z.int().min(0),
      }),
      changes: z.array(impactChangeSchema),
    }),
  ),
  /**
   * Task 5.6a-5a: the stored one-day changes of the dates written, sorted
   * into kept, needs a decision and dropped (`edge/timetable`, Versions and
   * drafts, "A substitution and a one-day move are already recorded for a
   * date after the new version starts"); `key` goes back with the publish.
   */
  dayChanges: dayChangesAnswerSchema,
  /**
   * Task 6.1b-1 (decisions 2 and 5; `06`, What a change does to existing
   * data: "Lessons that already hold data are kept and listed"): the stored
   * lessons with data the publish keeps, cancelled `kept_data`, its carried
   * versions' too.
   */
  keptWithData: z.array(heldDataLessonSchema),
  /**
   * Task 6.1b-1 (decision 3, review correction 2; Impact preview: "any lesson
   * holding data that blocks a removal"): the lessons with data that would have
   * to move to another block; the publish refuses them, `lessons_hold_data`.
   */
  heldData: z.array(heldDataLessonSchema),
  /** The names of what the preview names (decision 12). */
  names: previewNamesSchema,
});

export type PublishImpactAnswer = z.infer<typeof publishImpactSchema>;

/** One change carried into later versions (task 5.5a-3a, decision 4): a row's teacher or room, an entry's room. */
export const carryChangeSchema = z.object({
  kind: z.enum(['teacher', 'row_room', 'entry_room']),
  classId: z.uuid().nullable(),
  groupId: z.uuid().nullable(),
  subjectId: z.uuid(),
  /** `entry_room`: the entry's weekday and slot position. */
  weekday: weekdaySchema.optional(),
  slotPosition: z.int().min(1).max(20).optional(),
  /** `entry_room`: the entry's weekly start, minutes; its soat is shown (task 11.41). */
  start: z.int().min(0).nullable().optional(),
  before: z.uuid().nullable(),
  after: z.uuid().nullable(),
});

export type CarryChangeAnswer = z.infer<typeof carryChangeSchema>;

/**
 * The later published versions of a publish and what each answer does to
 * them (task 5.5a-3a). `key` goes back with the publish (`laterKey`).
 */
export const publishChainAnswerSchema = z.object({
  key: transitionKeySchema,
  later: z.array(z.object({ id: z.uuid(), number: z.int().min(1), startsOn: schoolDateSchema })),
  carryOffered: z.boolean(),
  /** Why carry is not offered: no source, nothing changed, or another change. */
  carryReason: z.enum(['no_source', 'nothing_changed', 'other_changes']).nullable(),
  changes: z.array(carryChangeSchema),
  /** With `chain=carry`: each later version, carried or left as it is (decision 8). */
  carried: z.array(
    z.object({
      versionId: z.uuid(),
      number: z.int().min(1),
      startsOn: schoolDateSchema,
      /** The number of changes the version takes; 0: nothing to carry. */
      applied: z.int().min(0),
      left: z.boolean(),
      refusals: z.array(publishRefusalSchema),
    }),
  ),
});

export type PublishChainAnswer = z.infer<typeof publishChainAnswerSchema>;

/** The start date a publish is checked on. */
export const publishCheckQuerySchema = z.object({
  startsOn: schoolDateSchema,
  /** Task 5.5a-3a: the answer the check and the preview follow. */
  chain: publishChainSchema.optional(),
});

export type PublishCheckQuery = z.infer<typeof publishCheckQuerySchema>;

/** The one key of a decision: its item, and for a bulk cancel's block that block (task 5.6a-5b-1). */
export const dayDecisionKeyOf = (one: {
  readonly key: string;
  readonly blockId?: string | undefined;
  readonly blockDate?: string | undefined;
}): string => `${one.key}|${one.blockId ?? ''}|${one.blockDate ?? ''}`;

/**
 * A choice for each "needs a decision" item of a sorting (task 5.6a-5a),
 * sent with a publish or a withdraw (task 5.6a-5b-2). Task 5.6a-5b-1: a bulk
 * cancel's block is named by `blockId` and `blockDate` besides its key; one
 * choice per key and block.
 */
export const dayDecisionsSchema = z
  .array(
    z
      .strictObject({
        key: z.uuid(),
        blockId: z.uuid().optional(),
        blockDate: schoolDateSchema.optional(),
        choice: dayChangeChoiceSchema,
        /**
         * Task 5.6c-3a (decision 2, plan review correction 1): the typed
         * reason of an exam's `cancel` (its clashing lessons) or of a `drop`
         * that leaves lessons cancelled; the server refuses it on any other
         * item (`day_choice_not_offered`).
         */
        reason: z.string().trim().min(1).max(500).optional(),
      })
      .refine((one) => (one.blockId === undefined) === (one.blockDate === undefined), {
        message: 'block_incomplete',
      })
      .refine((one) => one.reason === undefined || one.blockId === undefined, {
        message: 'reason_on_block',
      }),
  )
  .max(2000)
  .refine((list) => new Set(list.map(dayDecisionKeyOf)).size === list.length, {
    message: 'keys_not_unique',
  });

export type DayDecisions = z.infer<typeof dayDecisionsSchema>;

/** A publish (decision 7): the start date, the draft's or a changed one. */
export const publishBodySchema = z.strictObject({
  startsOn: schoolDateSchema,
  /**
   * Task 5.5a-2b-1, decision 11: the key of the transition week shown
   * (`PublishImpact.transition.key`), when it differs from the load.
   */
  transitionKey: transitionKeySchema.optional(),
  /**
   * Task 11.58: the key of the students not placed shown
   * (`PublishImpact.unplaced.key`), when the preview lists any.
   */
  unplacedKey: transitionKeySchema.optional(),
  /** Task 5.5a-3a: the answer to the later published versions, with the key of those shown. */
  chain: publishChainSchema.optional(),
  laterKey: transitionKeySchema.optional(),
  /** Task 5.6a-5a: the key of the one-day changes shown, and a choice for each "needs a decision" item. */
  dayChangesKey: transitionKeySchema.optional(),
  dayDecisions: dayDecisionsSchema.optional(),
});

export type PublishBody = z.infer<typeof publishBodySchema>;

/**
 * A withdraw (task 5.6a-5b-2): the key of the sorting of the stored one-day
 * changes the withdraw check showed (`WithdrawCheck.dayChanges.key`), and a
 * choice for each "needs a decision" item, as a publish sends them. `{}`, or
 * no body as before this task, is a withdraw over dates with nothing stored
 * (decision 9). Task 5.6b-2a: the archive and the restore of a calendar
 * entry take the same body (plan, decision 8).
 */
export const dayDecisionsBodySchema = z
  .strictObject({
    dayChangesKey: transitionKeySchema.optional(),
    dayDecisions: dayDecisionsSchema.optional(),
  })
  .default({});

export type DayDecisionsBody = z.infer<typeof dayDecisionsBodySchema>;

export const withdrawBodySchema = dayDecisionsBodySchema;

export type WithdrawBody = DayDecisionsBody;

/**
 * What a withdraw would do with the stored one-day changes and bulk cancels
 * of the withdrawn dates (task 5.6a-5b-2): the version that runs again over
 * them and until when (`null`: none, the lessons are removed), the sorting
 * as a publish's preview shows it, and the names it names.
 */
export const withdrawCheckSchema = z.object({
  runsAgain: z.object({ id: z.uuid(), number: z.int().min(1) }).nullable(),
  runsAgainUntil: schoolDateSchema.nullable(),
  dayChanges: dayChangesAnswerSchema,
  names: previewNamesSchema,
});

export type WithdrawCheck = z.infer<typeof withdrawCheckSchema>;

/**
 * A date shortened for a class (task 5.5a-2b-2, edge/time-dates-calendar, "A
 * shortened day"): the lesson slots of the day, the class's lessons on the
 * weekday the date follows (their slot positions and pattern entries), the
 * positions kept (the stored choice, or by their order in the day) and the
 * stored positions that hold no lesson of the class (decision 11).
 */
export const shortenedDaySchema = z.object({
  date: schoolDateSchema,
  classId: z.uuid(),
  lessonSlots: z.int().min(0),
  lessons: z.array(
    z.object({
      slotPosition: z.int().min(1).max(PIN_SLOT_POSITION_MAX),
      /** The weekly start of the lesson, minutes in branch time: its soat is shown (task 11.41). */
      start: z.int().min(0),
      entryIds: z.array(z.uuid()),
    }),
  ),
  kept: z.array(z.int().min(1).max(PIN_SLOT_POSITION_MAX)),
  chosen: z.boolean(),
  missingPositions: z.array(z.int().min(1).max(PIN_SLOT_POSITION_MAX)),
});

export type ShortenedDay = z.infer<typeof shortenedDaySchema>;

/**
 * The choice of the lessons a class keeps on a shortened day of a draft (task
 * 5.5a-2b-2, decision 2): the slot positions of the lessons kept, breaks
 * included, in the template of the weekday the date follows. An empty list
 * removes the choice (decision 6).
 */
export const dayKeepBodySchema = z.strictObject({
  classId: z.uuid(),
  date: schoolDateSchema,
  slotPositions: z
    .array(z.int().min(1).max(PIN_SLOT_POSITION_MAX))
    .max(PIN_SLOT_POSITION_MAX)
    .refine((list) => new Set(list).size === list.length, { message: 'Each slot once.' }),
});

export type DayKeepBody = z.infer<typeof dayKeepBodySchema>;

/** A choice as stored, the positions in their order in the day. */
export const dayKeepSchema = z.object({
  classId: z.uuid(),
  date: schoolDateSchema,
  slotPositions: z.array(z.int().min(1).max(PIN_SLOT_POSITION_MAX)),
});

export type DayKeep = z.infer<typeof dayKeepSchema>;

/**
 * What a publish on a date would do, written nowhere (decision 13): the dates
 * offered (decision 15), every refusal and the warnings of the pattern.
 */
export const publishCheckSchema = z.object({
  startsOn: schoolDateSchema,
  earliest: schoolDateSchema,
  defaultStart: schoolDateSchema,
  quarterStarts: z.array(schoolDateSchema),
  refusals: z.array(publishRefusalSchema),
  warnings: z.array(ruleResultSchema),
  /**
   * Task 5.5a-2a, decision 7: the lessons the day's template cannot hold, a
   * group of two grades on a date off for one of them; created as cancelled,
   * never refusing (`edge/timetable`, "The pattern is valid but one date is
   * not", first exception). An exam week's cancelled lessons are not listed.
   */
  cancelledLessons: z.array(cancelledLessonSchema),
  /** Decisions 9 to 11: lessons that will be "needs a teacher", listed, not refused. */
  needsTeacher: z.array(needsTeacherSchema),
  /** Task 5.5a-2b-1: `null` while the start date itself is refused (nothing else is read then). */
  impact: publishImpactSchema.nullable(),
  /** Task 5.5a-2b-2: the dates shortened for a class, with the lessons kept. */
  shortenedDays: z.array(shortenedDaySchema),
  /** Task 5.5a-2b-2, decisions 3 and 11: stored choices that decide nothing on their date. */
  unusedKeeps: z.array(z.object({ date: schoolDateSchema, classId: z.uuid() })),
  /** Task 5.5a-3a: `null` when no published version of the year starts on or after the start. */
  chain: publishChainAnswerSchema.nullable(),
  /** Task 7.1b: per plan, the items that no longer fit and the rows left empty. */
  plans: z.array(planImpactSchema),
  canPublish: z.boolean(),
});

export type PublishCheck = z.infer<typeof publishCheckSchema>;

/**
 * The changes that mark a draft out of date (task 5.5a-3b-1, decision 2), by
 * their audit action; the same list as the check of 0077.
 * docs/spec/edge-cases/timetable.md, Versions and drafts: "Any publish, or any
 * change to templates, calendar, availability or rooms, marks the other drafts
 * out of date."
 */
export const OUT_OF_DATE_ACTIONS = {
  'timetable_version.publish': 'publish',
  // Task 5.5c-2a (decision 6): a withdraw changes the live timetable too.
  'timetable_version.withdraw': 'withdraw',
  // Task 5.7a-3a (decision 15): a fill carried into a version that starts on its date.
  'vacancy.fill': 'fill',
  'calendar_entry.create': 'calendar',
  'calendar_entry.edit': 'calendar',
  'calendar_entry.archive': 'calendar',
  'calendar_entry.restore': 'calendar',
  'slot_type.length_change': 'templates',
  'day_template.version_create': 'templates',
  'day_template_assignment.set': 'templates',
  'day_template_assignment.end': 'templates',
  'staff.availability_set': 'availability',
  'staff.availability_end': 'availability',
  'room.edit': 'rooms',
} as const;

export type OutOfDateAction = keyof typeof OUT_OF_DATE_ACTIONS;

export const outOfDateActionSchema = z.enum(
  Object.keys(OUT_OF_DATE_ACTIONS) as [OutOfDateAction, ...OutOfDateAction[]],
);

export const OUT_OF_DATE_KINDS = [
  'publish',
  'withdraw',
  'fill',
  'calendar',
  'templates',
  'availability',
  'rooms',
] as const;

export const outOfDateKindSchema = z.enum(OUT_OF_DATE_KINDS);

export type OutOfDateKind = z.infer<typeof outOfDateKindSchema>;

/** One cause of the mark, oldest first, with the record it names. */
export const outOfDateCauseSchema = z.object({
  id: z.uuid(),
  kind: outOfDateKindSchema,
  action: outOfDateActionSchema,
  causedAt: z.iso.datetime({ offset: true }),
  /**
   * The record changed: its name (a calendar entry, template, slot type, staff
   * member or room), the dates of a calendar entry, the number of a published
   * version. `null` when it cannot be read any more, or for a publish that
   * marked the draft before the causes were kept (decision 6).
   */
  record: z
    .object({
      id: z.uuid(),
      name: z.string().nullable(),
      firstDate: schoolDateSchema.nullable(),
      lastDate: schoolDateSchema.nullable(),
      versionNumber: z.int().min(1).nullable(),
    })
    .nullable(),
});

export type OutOfDateCause = z.infer<typeof outOfDateCauseSchema>;

/** A side of a difference of a draft brought up to date after a publish (task 5.5a-3b-2). */
export const UP_TO_DATE_SIDES = ['draft', 'published'] as const;

export const upToDateSideSchema = z.enum(UP_TO_DATE_SIDES);

export type UpToDateSide = z.infer<typeof upToDateSideSchema>;

/** What one side (the version the draft started from, the draft, the published version) holds of a load row. */
export const upToDateValuesSchema = z.object({
  /** `null` for a Tutor row: its teacher follows the Tutor (decision 6). */
  teacherId: z.uuid().nullable(),
  teacherName: z.string().nullable(),
  roomId: z.uuid().nullable(),
  roomName: z.string().nullable(),
  lessonsPerWeek: z.int().min(0),
  roomType: z.string().nullable(),
  doubleLessons: z.boolean(),
  mixedBlock: z.boolean(),
  shortReason: z.string().nullable(),
  /** The lessons of the row in the weekly pattern, by weekday and slot position. */
  placements: z.array(
    z.object({
      weekday: weekdaySchema,
      slotPosition: z.int().min(1),
      roomId: z.uuid().nullable(),
      roomName: z.string().nullable(),
      /** The other rows of its block: their keys and names. */
      with: z.array(
        z.object({
          key: z.string(),
          unitName: z.string(),
          subjectNames: z.object({ uz: z.string(), ru: z.string(), en: z.string() }),
        }),
      ),
      /** The slot of the other half of a double; `null` for a single lesson. */
      pairedWith: z.object({ weekday: weekdaySchema, slotPosition: z.int().min(1) }).nullable(),
    }),
  ),
  pins: z.array(z.object({ weekday: weekdaySchema, slotPosition: z.int().min(1) })),
});

export type UpToDateValues = z.infer<typeof upToDateValuesSchema>;

/**
 * One difference between the draft and the published version it is compared
 * with, picked whole (task 5.5a-3b-2, decisions 5 and 7): its rows, who
 * changed it against the version the draft started from, the default pick.
 */
export const upToDateItemSchema = z.object({
  key: z.string(),
  rows: z.array(
    z.object({
      key: z.string(),
      classId: z.uuid().nullable(),
      groupId: z.uuid().nullable(),
      /** The class's or group's name. */
      unitName: z.string(),
      subjectId: z.uuid(),
      subjectNames: z.object({ uz: z.string(), ru: z.string(), en: z.string() }),
      tutorRow: z.boolean(),
      base: upToDateValuesSchema.nullable(),
      draft: upToDateValuesSchema.nullable(),
      published: upToDateValuesSchema.nullable(),
    }),
  ),
  changedBy: z.enum(['draft', 'published', 'both']),
  defaultPick: upToDateSideSchema.nullable(),
});

export type UpToDateItem = z.infer<typeof upToDateItemSchema>;

/**
 * The causes of a draft's mark and the key that bringing it up to date sends
 * back. Task 5.5a-3b-2: with a publish cause, the published version compared
 * (decision 3), the version the draft started from, and the differences.
 */
export const outOfDateAnswerSchema = z.object({
  causes: z.array(outOfDateCauseSchema),
  key: transitionKeySchema,
  other: z.object({ id: z.uuid(), number: z.int().min(1), startsOn: schoolDateSchema }).nullable(),
  base: z.object({ id: z.uuid(), number: z.int().min(1) }).nullable(),
  items: z.array(upToDateItemSchema),
});

export type OutOfDateAnswer = z.infer<typeof outOfDateAnswerSchema>;

/** Bringing a draft up to date: the key of what was shown, and a pick for every difference (task 5.5a-3b-2). */
export const upToDateBodySchema = z.strictObject({
  key: transitionKeySchema,
  picks: z
    .array(z.strictObject({ item: z.string().min(1).max(2000), side: upToDateSideSchema }))
    .max(2000)
    .default([]),
});

export type UpToDateBody = z.infer<typeof upToDateBodySchema>;
