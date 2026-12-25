import { z } from 'zod';
import { workAmountSchema, workTotalAmountSchema } from './work-amount.js';
import { schoolDateSchema } from './academic-year.js';
import { JOURNAL_PARTS } from './journal.js';
import { planFileSchema } from './plans.js';
import { RESULT_FLAGS } from './results.js';
import { subjectColourSchema } from './subjects.js';

/**
 * The parent portal (task 11.2, pull request #294; `10`, What parents see): the pages of the
 * own children of a Parent account, phone first and read only. Every answer here is a narrow
 * shape written for families, never the staff view: no id of a staff member, a room, a
 * journal or a version, no lesson status, no typed reason and no other student.
 */

const names = z.object({ uz: z.string(), ru: z.string(), en: z.string() });

/** A subject with its colour, used the same way as on every timetable (`12`, Look and feel). */
const subject = z.strictObject({ id: z.uuid(), names, colour: subjectColourSchema });

/** A child in the switcher: an open link, portal access on, the student active (`portal_children`). */
export const portalChildSchema = z.object({
  id: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  /** The class on today's date ("7 Oxford"); `null` when the child has none today. */
  className: z.string().nullable(),
});

export type PortalChild = z.infer<typeof portalChildSchema>;

export const portalChildrenSchema = z.object({ children: z.array(portalChildSchema) });

export type PortalChildren = z.infer<typeof portalChildrenSchema>;

export const portalChildParamsSchema = z.strictObject({ studentId: z.uuid() });

export type PortalChildParams = z.infer<typeof portalChildParamsSchema>;

export const portalFileParamsSchema = z.strictObject({ studentId: z.uuid(), fileId: z.uuid() });

export type PortalFileParams = z.infer<typeof portalFileParamsSchema>;

/** The week of a date, Monday to Sunday (`12`: the week starts on Monday); today when left out. */
export const portalWeekQuerySchema = z.strictObject({ date: schoolDateSchema.optional() });

export type PortalWeekQuery = z.infer<typeof portalWeekQuerySchema>;

/**
 * How a lesson stands for a family (decision 7): `cancelled` names no typed reason, only
 * whether an exam replaced it.
 */
export const PORTAL_LESSON_STATES = ['planned', 'held', 'cancelled'] as const;

export const portalLessonSchema = z.strictObject({
  date: schoolDateSchema,
  /** Clock minutes of the day in branch time, half-open. */
  start: z.int().min(0),
  end: z.int().min(1),
  lessonNumber: z.int().min(1).nullable(),
  subject,
  /** The teacher of the lesson on its date (a substitute when one is recorded); `null` for "to be named". */
  teacher: z.string().nullable(),
  /** `null` for "room to be named". */
  room: z.string().nullable(),
  state: z.enum(PORTAL_LESSON_STATES),
  /** Cancelled because an exam replaced it. */
  exam: z.boolean(),
  /** The "changed" mark of the last week (`06`, How surprises are prevented). */
  changed: z.boolean(),
});

export type PortalLesson = z.infer<typeof portalLessonSchema>;

/** An exam the child sits, with the child's room only and no invigilator. */
export const portalExamSchema = z.strictObject({
  date: schoolDateSchema,
  start: z.int().min(0),
  end: z.int().min(1),
  title: z.string(),
  subject: subject.nullable(),
  room: z.string().nullable(),
});

export type PortalExam = z.infer<typeof portalExamSchema>;

export const portalDaySchema = z.strictObject({
  date: schoolDateSchema,
  /** Outside every academic year (a summer week). */
  outsideYear: z.boolean(),
  /** The name of the day off, or `null`. */
  dayOff: z.string().nullable(),
});

export type PortalDay = z.infer<typeof portalDaySchema>;

export const portalWeekSchema = z.strictObject({
  /** Today in the child's branch. */
  today: schoolDateSchema,
  /** Monday of the week shown. */
  monday: schoolDateSchema,
  days: z.array(portalDaySchema),
  lessons: z.array(portalLessonSchema),
  exams: z.array(portalExamSchema),
});

export type PortalWeek = z.infer<typeof portalWeekSchema>;

/** A homework given at a held lesson of the week (decision 8). */
/**
 * Parents see names, never codes (owner, 29 November 2026; `09`, Codes): the homework, the
 * scores and the topics of the portal carry the name alone, whatever the subject's codes switch.
 */
export const portalHomeworkSchema = z.strictObject({
  /** The date of the lesson it was given at. */
  givenOn: schoolDateSchema,
  subject,
  /** The topic of the lesson it was given at (`09`: parents see the topic and the homework). */
  topic: z.string().nullable(),
  /** `null` for a work added by hand before task 10.6: shown "HW n" with `number`. */
  title: z.string().nullable(),
  /** Its place among the homeworks given at that lesson, from 1. */
  number: z.int().min(1),
  /** The text of the task, from the plan; `null` for none. */
  description: z.string().nullable(),
  /** The files of the plan item of the lesson (decision 2, Look first). */
  files: z.array(planFileSchema),
});

export type PortalHomework = z.infer<typeof portalHomeworkSchema>;

export const portalHomeworkWeekSchema = z.strictObject({
  today: schoolDateSchema,
  monday: schoolDateSchema,
  homework: z.array(portalHomeworkSchema),
});

export type PortalHomeworkWeek = z.infer<typeof portalHomeworkWeekSchema>;

/**
 * The Grades page (task 11.3, pull request #296; `10`, What parents see: "Each score with the
 * work's name and the lesson date; the averages and quarter results of each subject as the
 * staff pages show them, the current quarter marked 'provisional' until it is closed; the
 * comments marked 'visible to parents'"). Every figure is the staff results page's, from
 * `packages/calc`; nothing is calculated in the portal.
 */
export const portalGradesQuerySchema = z.strictObject({ quarter: z.uuid().optional() });

export type PortalGradesQuery = z.infer<typeof portalGradesQuerySchema>;

/** A quarter of the child's year; `closed`: its figures are the stored final results. */
export const portalQuarterSchema = z.strictObject({
  id: z.uuid(),
  number: z.int().min(1).max(4),
  startDate: schoolDateSchema,
  endDate: schoolDateSchema,
  closed: z.boolean(),
  /** Ended before the branch's start date: "not in the system". */
  notInSystem: z.boolean(),
  /** The start quarter closed "not official": left out of the year result. */
  notOfficial: z.boolean(),
});

export type PortalQuarter = z.infer<typeof portalQuarterSchema>;

/** The outcome of a quarter as the staff page shows it (review decision 4: every flag). */
export const portalOutcomeSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('number'),
    shown: z.int().min(0).max(100),
    grade: z.int().min(2).max(5),
    /** `07`, rule 8: a weighted part has no data while the quarter is open. */
    provisional: z.boolean(),
    leftOut: z.array(z.enum(JOURNAL_PARTS)),
    flags: z.array(z.enum(RESULT_FLAGS)),
  }),
  z.strictObject({ kind: z.literal('exempt') }),
  z.strictObject({ kind: z.literal('not_assessed') }),
  z.strictObject({ kind: z.literal('no_result') }),
  /**
   * Task 11.29: "not placed, no lessons" (`07`, Exemptions). Without `undecided`: the staff page
   * draws nothing from it, and families read what the staff page shows.
   */
  z.strictObject({ kind: z.literal('not_placed') }),
]);

export type PortalOutcome = z.infer<typeof portalOutcomeSchema>;

/** The figures of one subject in the quarter shown, as the staff Results tab answers them. */
export const portalFiguresSchema = z.strictObject({
  attendance: z.int().min(0).max(100).nullable(),
  classwork: z.int().min(0).max(100).nullable(),
  homework: z.int().min(0).max(100).nullable(),
  ratingExam: z.int().min(0).max(100).nullable(),
  /** The quarter has the rating exam part at all. */
  ratingShown: z.boolean(),
  outcome: portalOutcomeSchema,
  /** "based on n of N lessons". */
  basedOn: z.strictObject({ expected: z.int().min(0), held: z.int().min(0) }),
  countsFrom: schoolDateSchema.nullable(),
  leftSubjectOn: schoolDateSchema.nullable(),
  atLeaving: schoolDateSchema.nullable(),
  /** Task 11.29: "not placed from … to …" (`07`, Exemptions), as the staff page labels it. */
  notPlaced: z.array(z.strictObject({ from: schoolDateSchema, until: schoolDateSchema })),
});

export type PortalFigures = z.infer<typeof portalFiguresSchema>;

/** The year result, answered only when the staff page shows it (decision 6). */
export const portalYearSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('number'),
    shown: z.int().min(0).max(100),
    grade: z.int().min(2).max(5),
    basedOn: z.int().min(1).max(4),
  }),
  z.strictObject({ kind: z.literal('no_result') }),
  /**
   * Task 11.29: no year number while a quarter "not placed, no lessons" is undecided. Without
   * the quarters: the staff page names none of them.
   */
  z.strictObject({ kind: z.literal('decision_missing') }),
]);

export type PortalYear = z.infer<typeof portalYearSchema>;

export const PORTAL_WORK_KINDS = ['classwork', 'homework'] as const;

/** A score of the child: the number typed, the total and the percent (`07`, The total). */
export const portalScoreSchema = z.strictObject({
  /** The date of the lesson it was entered at (a homework: the lesson it was checked at). */
  date: schoolDateSchema,
  kind: z.enum(PORTAL_WORK_KINDS),
  /** The work's title; `null` for a work without one, shown "Classwork n" or "Homework n". */
  title: z.string().nullable(),
  position: z.int().min(1),
  score: workAmountSchema,
  total: workTotalAmountSchema,
  percent: z.int().min(0).max(100),
  /** The comment "visible to parents" on this score, or `null` (decision 8). */
  comment: z.string().nullable(),
  /**
   * When the score was last saved (the cell's `changed_at`): the Today page lists the newest
   * saved first, so a score entered late for an older lesson is still among them (review of pull
   * request #356). `null` when the cell is not readable in the child's present branch.
   */
  savedAt: z.iso.datetime({ offset: true }).nullable(),
  /**
   * A past score from before go-live (task 11.26; `10`, Past marks from before go-live): never
   * shown as such ("no separate label"); the Today page leaves it out of the latest scores.
   */
  past: z.boolean(),
});

export type PortalScore = z.infer<typeof portalScoreSchema>;

/** The rating exam entry counted in the quarter. */
export const portalRatingEntrySchema = z.discriminatedUnion('kind', [
  // A score out of the exam's total (the owner's spec change of 25 December 2026).
  z.strictObject({
    kind: z.literal('score'),
    score: workAmountSchema,
    total: workTotalAmountSchema,
  }),
  z.strictObject({ kind: z.literal('did_not_sit') }),
  z.strictObject({ kind: z.literal('exempt') }),
  z.strictObject({ kind: z.literal('not_held') }),
]);

export const portalSubjectGradesSchema = z.strictObject({
  subject,
  /**
   * The figures are final: the quarter is closed and the subject's journal has no unfinished
   * reopening (approved decision 5); otherwise provisional.
   */
  final: z.boolean(),
  /** An attendance-only subject: its attendance average, no result (review correction 1). */
  attendanceOnly: z.boolean(),
  /** `null` for an attendance-only subject. */
  figures: portalFiguresSchema.nullable(),
  /** The attendance average of an attendance-only subject; `null` otherwise. */
  attendance: z.int().min(0).max(100).nullable(),
  year: portalYearSchema.nullable(),
  scores: z.array(portalScoreSchema),
  rating: portalRatingEntrySchema.nullable(),
  /** The comments "visible to parents" on the child's rating exam entry. */
  ratingComments: z.array(z.string()),
  /**
   * Task 11.63 (`07`, Comments-only journals): a subject that is comments only in the quarter
   * shown: no figure, score, rating or year; only its `lessonNotes`.
   */
  commentsOnly: z.boolean(),
  /**
   * Task 11.63 (`10`, Grades): the general notes to the child for a lesson of a comments-only
   * subject marked "visible to parents", with the lesson date, newest first; empty for every
   * other subject. Never a staff-only note or a note for the tutor.
   */
  lessonNotes: z.array(z.strictObject({ date: schoolDateSchema, body: z.string() })),
});

export type PortalSubjectGrades = z.infer<typeof portalSubjectGradesSchema>;

export const portalGradesSchema = z.strictObject({
  quarters: z.array(portalQuarterSchema),
  /** The quarter shown; `null` when the child's branch has no year to show. */
  quarterId: z.uuid().nullable(),
  subjects: z.array(portalSubjectGradesSchema),
  /**
   * Task 11.53 (`10`, Grades; `04`, Notes on a student): the notes on the child marked "visible
   * to parents", not archived, written in the quarter shown (by the day in the branch's time
   * zone), newest first; never a staff-only note.
   */
  notes: z.array(z.strictObject({ date: schoolDateSchema, body: z.string() })),
});

export type PortalGrades = z.infer<typeof portalGradesSchema>;

/**
 * The Attendance page (task 11.3; `10`: "The child's marks by day and lesson. An exempt lesson
 * shows as exempt, never as an absence"). Marks 4 and 5 are both `exempt`, without kind,
 * reason or dates (decision 7).
 */
export const PORTAL_MARKS = ['present', 'late', 'absent', 'skipped', 'exempt', 'unmarked'] as const;

export type PortalMark = (typeof PORTAL_MARKS)[number];

export const portalAttendanceLessonSchema = z.strictObject({
  date: schoolDateSchema,
  /**
   * Clock minutes of the day in branch time, half-open; `null` for a past mark from before
   * go-live, which has no time (task 11.26; `10`: "no teacher, slot or time").
   */
  start: z.int().min(0).nullable(),
  end: z.int().min(1).nullable(),
  /** The number of that subject's lesson on that day, for a past mark; `null` otherwise. */
  lessonNumber: z.int().min(1).nullable(),
  /**
   * The soat of a platform lesson as its journal gives it (task 11.46; `03`, Bell schedule): the
   * branch's bell schedule, else the slot's place in the day template; `null` for a past mark
   * and where the day has none.
   */
  soat: z.int().min(1).nullable(),
  subject,
  mark: z.enum(PORTAL_MARKS),
  /** The comment "visible to parents" on the mark, or `null`. */
  comment: z.string().nullable(),
  /** The general note "visible to parents" to the child for the lesson, or `null`. */
  note: z.string().nullable(),
});

export type PortalAttendanceLesson = z.infer<typeof portalAttendanceLessonSchema>;

/**
 * The counts of the summary line of the Attendance page (task 11.46; `10`, the digest's
 * "Attended 18 of 20 lessons"): the week's platform lessons that have started, counted by
 * `dailyAttendance` of `packages/calc` as the digest counts its period. Exempt lessons are never
 * counted, and past marks from before go-live never (`10`, Past marks).
 */
export const portalAttendanceSummarySchema = z.strictObject({
  /** Marked, exempt left out. */
  marked: z.int().min(0),
  /** Present or late. */
  attended: z.int().min(0),
  /** Late. */
  late: z.int().min(0),
  /** Held with no mark yet. */
  unmarked: z.int().min(0),
});

export type PortalAttendanceSummary = z.infer<typeof portalAttendanceSummarySchema>;

export const portalAttendanceWeekSchema = z.strictObject({
  today: schoolDateSchema,
  monday: schoolDateSchema,
  lessons: z.array(portalAttendanceLessonSchema),
  summary: portalAttendanceSummarySchema,
});

export type PortalAttendanceWeek = z.infer<typeof portalAttendanceWeekSchema>;

/**
 * The Rating page (task 11.6; `08`, Rating, "Own position": "The student's own place and the
 * class average, without other students' names"). The child's row of the staff list "a class,
 * all subjects" and that class's figure of the staff list of classes, from `packages/calc`.
 * No other student's id, name, figure or place, and no count of the students ranked (review
 * correction 1 of the plan).
 */
export const portalRatingQuerySchema = z.strictObject({ quarter: z.uuid().optional() });

export type PortalRatingQuery = z.infer<typeof portalRatingQuerySchema>;

/** A started quarter of the child's year. */
export const portalRatingQuarterSchema = z.strictObject({
  id: z.uuid(),
  number: z.int().min(1).max(4),
  startDate: schoolDateSchema,
  endDate: schoolDateSchema,
  closed: z.boolean(),
});

/** A figure in tenths (843 is 84.3), as the staff rating lists; `null` without a number. */
const portalTenthsSchema = z.int().min(0).max(1000).nullable();

export const portalRatingClassSchema = z.strictObject({
  /** The class shown with its grade ("7 Oxford"). */
  name: z.string(),
  /** The child's place; `null` when the child has no figure with a number. */
  place: z.int().min(1).nullable(),
  /** The child's figure: the mean of its quarter results across subjects. */
  value: portalTenthsSchema,
  /** The subjects with a number. */
  subjects: z.int().min(0),
  /** `07`: "the student is marked as having fewer subjects". */
  fewerSubjects: z.boolean(),
  /** The class average: the mean of its students' figures. */
  average: portalTenthsSchema,
});

export type PortalRatingClass = z.infer<typeof portalRatingClassSchema>;

export const portalRatingSchema = z.strictObject({
  quarters: z.array(portalRatingQuarterSchema),
  /** The quarter shown; `null` when the child's branch has no started quarter to show. */
  quarterId: z.uuid().nullable(),
  /** `08`: "During a quarter the rating is marked provisional". */
  provisional: z.boolean(),
  /** Task 9.2b: the start quarter closed "not official". */
  notOfficial: z.boolean(),
  /** `null` when the child is in no class of the year on the reference date. */
  class: portalRatingClassSchema.nullable(),
});

export type PortalRating = z.infer<typeof portalRatingSchema>;
