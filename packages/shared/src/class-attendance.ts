import { z } from 'zod';
import { schoolDateSchema } from './academic-year.js';
import { absenceReasonSchema } from './attendance.js';
import { classTutorKindSchema } from './classes.js';
import { attendanceFigureSchema } from './home.js';
import { subjectColourSchema } from './subjects.js';

/**
 * The Class attendance page (task 11.50; the proposed `07` text, Class attendance: "A class and a
 * date are chosen (today by default ...). Rows are the class's students on that date, columns
 * the class's lessons of the day in soat order; lessons of one soat in parallel ... share one
 * column, and each cell shows the student's own lesson with its group").
 *
 * Without a class: the first class of the reader's choice; without a date: today in branch time.
 * `own: 'true'` (the Tutor's home, plan decision 8): the classes of the reader's Tutor and Class
 * teacher rows in force only. A `strictObject`: a misspelled field is refused, never dropped
 * (`.claude/rules/api.md`).
 */
export const classAttendanceQuerySchema = z.strictObject({
  classId: z.uuid().optional(),
  date: schoolDateSchema.optional(),
  own: z.enum(['true', 'false']).optional(),
  /**
   * Task 11.52 (`07`, Class attendance, Week): `week` answers the week of `date` in `week`; a day
   * otherwise.
   */
  span: z.enum(['day', 'week']).optional(),
});

export type ClassAttendanceQuery = z.infer<typeof classAttendanceQuerySchema>;

/**
 * The state of a lesson (plan decision 5): `not_started` (the start is after the
 * clock), `held` (`edge/00-definitions`, Held lesson), `not_held` (started, no teacher recorded:
 * "needs a teacher" or "unresolved"). A column is held when one of its lessons is, else not held
 * once one has started (spec review of the code, 3).
 */
export const CLASS_ATTENDANCE_LESSON_STATES = ['not_started', 'held', 'not_held'] as const;

export const classAttendanceLessonStateSchema = z.enum(CLASS_ATTENDANCE_LESSON_STATES);

export type ClassAttendanceLessonState = z.infer<typeof classAttendanceLessonStateSchema>;

const subjectNameSchema = z.object({ uz: z.string(), ru: z.string(), en: z.string() });

export const classAttendanceLessonSchema = z.object({
  id: z.uuid(),
  subject: subjectNameSchema,
  /** The subject's colour, for the square of the head row (task 11.51). */
  colour: subjectColourSchema,
  /** The group of a group lesson; `null` for a class lesson. */
  group: z.string().nullable(),
  /** The teacher recorded, "Surname N."; `null` for nobody or a vacancy. */
  teacher: z.string().nullable(),
  state: classAttendanceLessonStateSchema,
});

export type ClassAttendanceLesson = z.infer<typeof classAttendanceLessonSchema>;

/** One column: the lessons of one soat (or, with no soat, of one start), in parallel. */
export const classAttendanceColumnSchema = z.object({
  /** The soat of the bell schedule; `null` where the lesson has none (plan decision 4). */
  soat: z.int().min(1).nullable(),
  /** Minutes from midnight in branch time, of the earliest lesson of the column. */
  start: z.int().min(0),
  end: z.int().min(0),
  state: classAttendanceLessonStateSchema,
  /** In progress at the clock's moment (the "now" tint). */
  now: z.boolean(),
  lessons: z.array(classAttendanceLessonSchema).min(1),
  /**
   * The footer: attended of marked over the column's held, expected, non-exempt cells
   * (`dailyAttendance`, review correction 2); `null` for a column that is not held.
   */
  figure: attendanceFigureSchema.nullable(),
  /**
   * The held lessons of the column with an expected student and no attendance mark at all ("Not
   * entered"), each lesson apart: parallel groups have their own teachers (spec review of the code, 3).
   */
  notEntered: z.array(z.uuid()),
});

export type ClassAttendanceColumn = z.infer<typeof classAttendanceColumnSchema>;

/**
 * A student's cell in a column: `none` (in no lesson of it), `not_started`, `exempt` (4 for
 * `temporary`, 5 for `full`, over a stored mark too), `mark` (0–3 as stored), `not_entered`
 * (a started lesson with no mark). `counted`: a held lesson where the student is expected; only a
 * counted 0 or 3 opens the card and enters the "covers" line (plan, spec review 2).
 */
export const classAttendanceCellSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }),
  z.object({ kind: z.literal('not_started'), lessonId: z.uuid() }),
  z.object({
    kind: z.literal('exempt'),
    lessonId: z.uuid(),
    exemption: z.enum(['temporary', 'full']),
  }),
  z.object({
    kind: z.literal('mark'),
    lessonId: z.uuid(),
    mark: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    counted: z.boolean(),
  }),
  z.object({ kind: z.literal('not_entered'), lessonId: z.uuid(), counted: z.boolean() }),
]);

export type ClassAttendanceCell = z.infer<typeof classAttendanceCellSchema>;

export const classAttendanceStudentSchema = z.object({
  id: z.uuid(),
  /** The number in the class's list of the date, from 1. */
  number: z.int().min(1),
  firstName: z.string(),
  lastName: z.string(),
  paternalName: z.string().nullable(),
  /** One cell per column, in the columns' order. */
  cells: z.array(classAttendanceCellSchema),
  /** The day: attended of the lessons marked (`dailyAttendance`), held lessons only. */
  day: attendanceFigureSchema,
  /**
   * The columns (their places in `columns`, from 0) of the day's counted 0 and 3 cells; the screen
   * names each by its soat, or by its start where it has none (spec review of the code, 6).
   */
  covers: z.array(z.int().min(0)),
  /**
   * Task 11.51 (`07`, Class attendance, Cells: "A student exempt that day, or back from exemption
   * that day, is marked so beside the name"): `exempt` when an exemption not voided covers the
   * date, `back` when none does and one ended the day before (as `ExemptionsService.today`).
   */
  exemption: z.enum(['exempt', 'back']).nullable(),
  /** The day's reason (`edge/journal`: one record per student and date); `null`: none. */
  reason: absenceReasonSchema.nullable(),
});

export type ClassAttendanceStudent = z.infer<typeof classAttendanceStudentSchema>;

/** One school day of the week (task 11.52): its lessons by soat and the class's day figure. */
export const classAttendanceWeekDaySchema = z.object({
  date: schoolDateSchema,
  columns: z.array(classAttendanceColumnSchema),
  /** The class's day, `dailyAttendance` over every student's held, expected cells of the day. */
  dayFigure: attendanceFigureSchema.nullable(),
});

export type ClassAttendanceWeekDay = z.infer<typeof classAttendanceWeekDaySchema>;

/** A student of the week: a member of the class on one of its school days at least. */
export const classAttendanceWeekStudentSchema = z.object({
  id: z.uuid(),
  /** The number in the class's list of the week, from 1. */
  number: z.int().min(1),
  firstName: z.string(),
  lastName: z.string(),
  paternalName: z.string().nullable(),
  /** Per day of `days`, one cell per column of that day; `none` on a day the student is not in the class. */
  days: z.array(z.array(classAttendanceCellSchema)),
  /** The week: attended of the lessons marked (`dailyAttendance`), held lessons only. */
  week: attendanceFigureSchema,
});

export type ClassAttendanceWeekStudent = z.infer<typeof classAttendanceWeekStudentSchema>;

/**
 * The week of a date (task 11.52; `07`, Class attendance, Week): Monday to Sunday, the days the
 * branch works (`branches.working_weekdays`) and any other day of it with a lesson of the class (a
 * working Saturday), in date order.
 */
export const classAttendanceWeekSchema = z.object({
  /** The Monday of the week. */
  from: schoolDateSchema,
  /** Its Sunday. */
  to: schoolDateSchema,
  days: z.array(classAttendanceWeekDaySchema),
  students: z.array(classAttendanceWeekStudentSchema),
  /** The class's week under Hafta in the foot; `null` with no students. */
  weekFigure: attendanceFigureSchema.nullable(),
});

export type ClassAttendanceWeek = z.infer<typeof classAttendanceWeekSchema>;

export const classAttendanceSchema = z.object({
  date: schoolDateSchema,
  /** Today in branch time, by the injected clock. */
  today: schoolDateSchema,
  /** The classes the reader may choose. */
  classes: z.array(z.object({ id: z.uuid(), name: z.string() })),
  /** The class read; `null` when `classes` is empty. */
  classId: z.uuid().nullable(),
  /** Its name, as the choice shows it. */
  className: z.string().nullable(),
  /** Its grade (the header names a Class teacher for grades 0–4, a Tutor for 5–11); `null` with no class. */
  grade: z.int().min(0).max(11).nullable(),
  /**
   * Task 11.51: the class's Tutor row in force (`tutorRowAt`: the acting one first) at the clock's
   * moment for today, else at the last moment of the date; `null` when none.
   */
  tutor: z
    .object({ firstName: z.string(), lastName: z.string(), kind: classTutorKindSchema })
    .nullable(),
  /** The reader holds a Tutor row of the class (either kind) in force at that same moment. */
  readerIsTutor: z.boolean(),
  columns: z.array(classAttendanceColumnSchema),
  students: z.array(classAttendanceStudentSchema),
  /**
   * Task 11.51: the class's day under Kun in the foot (frame A, "62/71"), `dailyAttendance` over every
   * student's held, expected cells of the day; `null` with no students.
   */
  dayFigure: attendanceFigureSchema.nullable(),
  /** The reader may write the reasons of this class on this date (not in a closed quarter). */
  editsReasons: z.boolean(),
  /**
   * Task 11.52: the week of `date`, answered for `span: 'week'` only; the day's `columns` and
   * `students` are then empty.
   */
  week: classAttendanceWeekSchema.optional(),
});

export type ClassAttendance = z.infer<typeof classAttendanceSchema>;
