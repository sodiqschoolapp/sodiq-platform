import { z } from 'zod';
import { workAmountSchema, workTotalAmountSchema } from './work-amount.js';
import { schoolDateSchema } from './academic-year.js';
import { absenceCategorySchema } from './attendance.js';
import { cellMarkerSchema, editLockSchema } from './journal-correction.js';
import { carriedInSchema } from './journal-entries.js';
import { journalCommentSchema, ratingExamSchema } from './journal-rating.js';
import { lessonStatusSchema } from './lesson-status.js';
import { journalSubjectSchema, journalUnitSchema } from './journal-units.js';
import { reminderSchema } from './journal-status.js';

/**
 * The journal grid, read only (task 6.2, pull request #210; `07`, Opening a
 * journal, Layout, Who can do what). One journal per class or group and
 * subject in a year (0081); its columns are the dated lessons of a quarter.
 * Every figure is calculated on the server with `packages/calc` and sent as it
 * is shown (decision 7): whole numbers, grades and markers, never a fraction; a
 * score or a total as typed, with at most two digits after the point (task 11.25b).
 */

export { journalSubjectSchema, journalUnitSchema };

/** Without a year: the year of today in the branch, or the latest one. */
export const journalListQuerySchema = z.strictObject({ yearId: z.uuid().optional() });

export type JournalListQuery = z.infer<typeof journalListQuerySchema>;

const journalYearSchema = z.object({
  id: z.uuid(),
  startDate: schoolDateSchema,
  endDate: schoolDateSchema,
  /** A closed year opens read only with a label (`12`, Context). */
  closed: z.boolean(),
});

export const journalListSchema = z.object({
  years: z.array(journalYearSchema),
  /** The year listed. */
  yearId: z.uuid().nullable(),
  journals: z.array(
    z.object({
      id: z.uuid(),
      unit: journalUnitSchema.extend({
        /**
         * The classes the unit's students are drawn from (owner, 28 November 2026: the Class
         * filter of the Journals page): the class itself, or the classes the group draws from,
         * each with its name as shown.
         */
        classes: z.array(z.object({ id: z.uuid(), name: z.string() })),
      }),
      subject: journalSubjectSchema,
      /**
       * The teachers of the journal in the year listed, by name (owner, 28 November 2026: the
       * Teacher filter of the Journals page): every person a dated lesson of the year that is
       * not cancelled counts for (`lesson-counted.ts`: the substitute while a substitution is in
       * force, otherwise the journal's owner on the lesson's date, the acting teacher under a
       * vacancy). A vacancy is never listed.
       */
      teachers: z.array(z.object({ id: z.uuid(), name: z.string() })),
    }),
  ),
  /**
   * The reader themself (owner, 3 December 2026: the "My journals" and "My class" buttons of
   * the Journals page): their own staff record, as the journals' teachers name it, or `null`,
   * and the classes of the branch they are Tutor or Class teacher of now, an acting one included
   * (`tutorClassesAt`). Facts about the reader only; the journals listed are the same.
   */
  own: z.object({ teacherId: z.uuid().nullable(), classIds: z.array(z.uuid()) }),
});

export type JournalList = z.infer<typeof journalListSchema>;

export const journalParamsSchema = z.object({ journalId: z.uuid() });

export type JournalParams = z.infer<typeof journalParamsSchema>;

/** Without a quarter: the quarter of today, or the nearest one of the year. */
export const journalGridQuerySchema = z.strictObject({ quarterId: z.uuid().optional() });

export type JournalGridQuery = z.infer<typeof journalGridQuerySchema>;

/** A weighted part of a result (`packages/calc`, `QuarterPart`). */
export const JOURNAL_PARTS = ['attendance', 'classwork', 'homework', 'ratingExam'] as const;

export type JournalPart = (typeof JOURNAL_PARTS)[number];

/**
 * A result as shown (`edge/00-definitions`, Result states): a number with its
 * grade and markers, or "No result" (nothing was entered: blank, not 0).
 */
const shownResultSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('number'),
    shown: z.int().min(0).max(100),
    grade: z.int().min(2).max(5),
    /** `07`, rule 8: a weighted part has no data while the quarter is open. */
    provisional: z.boolean(),
    /** `edge/calculation`: the "part left out" marker, with the parts. */
    leftOut: z.array(z.enum(JOURNAL_PARTS)),
    /**
     * Task 8.5 (`07`, Effect on totals): "based on 8 of 40 lessons" when fewer than
     * one third of the quarter's lessons remain; `null` otherwise. A quarter figure only.
     */
    basedOn: z.object({ expected: z.int().min(0), held: z.int().min(0) }).nullable(),
    /** Task 9.2a: a flagged result the Academic Vice Principal decided to keep. */
    kept: z.boolean().default(false),
  }),
  /** Task 8.5: every lesson of the student was exempt: no number and no grade. */
  z.object({ kind: z.literal('exempt') }),
  /** Task 9.2a: decided "Not assessed" on the closing checklist (`edge/calculation`). */
  z.object({ kind: z.literal('not_assessed') }),
  /** Task 11.29 (`07`, Exemptions): "not placed, no lessons": no number, decided at closing. */
  z.object({ kind: z.literal('not_placed') }),
  z.object({ kind: z.literal('no_result') }),
]);

export type ShownResult = z.infer<typeof shownResultSchema>;

/**
 * A student's figures for the quarter or a month. A part with no data is
 * `null`. `result` is `null` for an attendance-only subject, and for a reader
 * who sees attendance only.
 */
export const figuresSchema = z.object({
  attendance: z.int().min(0).max(100).nullable(),
  classwork: z.int().min(0).max(100).nullable(),
  homework: z.int().min(0).max(100).nullable(),
  ratingExam: z.int().min(0).max(100).nullable(),
  result: shownResultSchema.nullable(),
});

export type JournalFigures = z.infer<typeof figuresSchema>;

/** The bottom row: the class or group averages of each figure (`07`, Layout). */
const bottomSchema = z.object({
  attendance: z.int().min(0).max(100).nullable(),
  classwork: z.int().min(0).max(100).nullable(),
  homework: z.int().min(0).max(100).nullable(),
  ratingExam: z.int().min(0).max(100).nullable(),
  result: z.int().min(0).max(100).nullable(),
});

export type JournalBottom = z.infer<typeof bottomSchema>;

const journalWorkSchema = z.object({
  /** The stored work; `null` for a column of the plan with no row yet (task 8.1: written at its first write). */
  id: z.uuid().nullable(),
  /** The plan's work, `null` for a work added by hand ("unplanned"). */
  planWorkId: z.uuid().nullable(),
  /** The lesson whose plan item holds it: the classwork's lesson, the lesson where the homework was given. */
  sourceLessonId: z.uuid().nullable(),
  kind: z.enum(['classwork', 'homework']),
  /** Its place among the works of its kind in the lesson, from 1 ("CW 1", decision 11). */
  position: z.int().min(1),
  /** The plan's title; `null` for an unplanned work, which the screen numbers. */
  title: z.string().nullable(),
  /** Task 11.27: the code shown (`09`, Codes); `null` when none or the subject's codes are off. */
  code: z.string().nullable(),
  /** Added by hand at a lesson with no plan item (`edge/journal`: listed as "unplanned"). */
  unplanned: z.boolean(),
  /** `null` while the teacher has not set it: "Soni" with no number (review correction 2). */
  total: workTotalAmountSchema.nullable(),
  notHeld: z.boolean(),
  /** The work's version, `null` before its first write. */
  version: z.int().min(1).nullable(),
});

export type JournalWork = z.infer<typeof journalWorkSchema>;

export const journalLessonSchema = z.object({
  id: z.uuid(),
  date: schoolDateSchema,
  /** Clock minutes of the day in branch time. */
  start: z.int().min(0),
  end: z.int().min(1),
  /** The lesson slot of its day template whose start it has (Row 1: "date, weekday, slot"); `null` when none has. */
  slot: z.int().min(1).nullable(),
  /** `edge/00-definitions`, Held lesson: started, not cancelled, with a teacher recorded. */
  held: z.boolean(),
  /** Task 8.7 (`07`, Lesson status): the status of a held lesson, `null` otherwise. */
  status: lessonStatusSchema.nullable(),
  cancelled: z.object({ cause: z.string(), reason: z.string().nullable() }).nullable(),
  /** The month whose figures count it, `YYYY-MM`. */
  month: z.string().regex(/^\d{4}-\d{2}$/),
  works: z.array(journalWorkSchema),
  /** The reader may enter its attendance now: held, theirs to teach or own (task 6.3, decisions 3 and 15). */
  canEnter: z.boolean(),
  /** The reader may add works and type numbers now: `canEnter`, a graded subject and a journal teacher that day (task 8.1). */
  canEnterWorks: z.boolean(),
  /**
   * Task 11.56 (`07`, Not in this group): the reader may report a student of the lesson: held,
   * theirs to teach or own, also after the edit period.
   */
  canReport: z.boolean(),
  /**
   * The edit period of the lesson for the reader (task 8.4; `07`, Editing rules and locks):
   * its lock moment, the reader's window, an open unlock, a waiting request, and whether the
   * reader corrects (the Academic Vice Principal and the Super Admin).
   */
  lock: editLockSchema,
  /** The first lesson of the double this lesson is the second of, for "copy attendance" (task 8.3a); `null` otherwise. */
  copyFrom: z.uuid().nullable(),
  /** The lesson's row has a plan item; `false` shows "No plan" (`edge/journal`, "A lesson is held with no plan item"; task 8.1). */
  planItem: z.boolean(),
  /**
   * Task 8.8 (`09`, In the journal: "The header of each lesson shows the lesson number and the
   * topic"): the position among the quarter's lessons not cancelled (`edge/lesson-plans`, "Lesson
   * numbers after a cancellation"), `null` for a cancelled lesson; the topic of its plan item,
   * `null` with no item. The screen shortens the topic to fit.
   */
  number: z.int().min(1).nullable(),
  topic: z.string().nullable(),
  /** Task 11.27: the topic code shown (`09`, Codes); `null` when none or the subject's codes are off. */
  topicCode: z.string().nullable(),
  /**
   * Task 10.8: the works of the lesson's plan item added in the journal; renamed and removed in
   * the journal while the item has no topic (`planItem` false).
   */
  addedInJournal: z.array(z.uuid()),
  /** Task 8.8: "topic not delivered" is set on the lesson (`edge/lesson-plans`). */
  notDelivered: z.boolean(),
  /** The works of the lesson marked "not held": out of the columns, listed for the undo (`09`: "its column is removed from that lesson"). */
  notHeldWorks: z.array(journalWorkSchema),
  /** The homeworks given at this lesson, which are its homework columns (task 11.24). */
  given: z.array(
    z.object({
      /**
       * The stored work and the plan's work (the owner, 20 November 2026: the lesson editor
       * removes a homework given here by them); `null` before its first write, or by hand.
       */
      workId: z.uuid().nullable(),
      planWorkId: z.uuid().nullable(),
      title: z.string().nullable(),
      /** Task 11.27: the code shown (`09`, Codes); `null` when none or the subject's codes are off. */
      code: z.string().nullable(),
      /** Task 8.8: marked "not given"; it has no column. */
      notGiven: z.boolean(),
    }),
  ),
});

export type JournalLesson = z.infer<typeof journalLessonSchema>;

/** One cell of a student in a lesson, in the order of `lessons`. */
export const journalCellSchema = z.object({
  /** Outside the student's membership, or before the lesson starts (`07`, Editing rules). */
  closed: z.boolean(),
  /**
   * The student is expected in the lesson (`edge/00-definitions`, Expected student: a member of
   * the class or group on the lesson's date, not exempt for it), whatever the time: unlike
   * `closed`, a lesson that has not started yet leaves it true.
   */
  expected: z.boolean(),
  /**
   * Task 8.5: the student is exempt for the lesson: shown 4 (`temporary`) or 5
   * (`full`), closed, and `mark` is `null` (a mark the exemption hides is not shown).
   */
  exempt: z.enum(['temporary', 'full']).nullable(),
  mark: z.int().min(0).max(3).nullable(),
  /** The attendance cell's version, `null` while never saved (task 6.3: the version a typed mark is sent with). */
  version: z.int().min(1).nullable(),
  /** Who typed the attendance cell last (task 6.3, decision 16: "Every entry shows who typed it"). */
  typedBy: z.string().nullable(),
  /** Task 8.4: "entered after the edit period" with the approver, or "corrected". */
  marker: cellMarkerSchema,
  /**
   * Task 8.7 (From 8.6): an optional or reopened cell of a locked lesson that the reader
   * may type into now, until its end ("can be filled for 7 days").
   */
  open: z.boolean(),
  /** In the order of the lesson's `works`: the number typed and its percent shown. */
  works: z.array(
    z.object({
      score: workAmountSchema.nullable(),
      percent: z.int().min(0).max(100).nullable(),
      /** The cell's version, `null` while never saved (task 8.1: the version a number is sent with). */
      version: z.int().min(1).nullable(),
      /** A number on a student marked 0 or 3 (`edge/journal`: "marked 'score on an absent student'"). */
      onAbsent: z.boolean(),
      /** Task 8.4: as the attendance cell's `marker`. */
      marker: cellMarkerSchema,
      /** Task 8.7 (`07`, Lesson status): set "not graded", left out of the average. */
      notGraded: z.boolean(),
    }),
  ),
});

export type JournalCell = z.infer<typeof journalCellSchema>;

export const journalStudentSchema = z.object({
  id: z.uuid(),
  /**
   * Its number in the main list, from 1, in the list order (`07`, Layout); `null` for a student
   * folded as left or moved (the owner, 27 November 2026: the number is for the students active
   * in the journal). A student of the folded "Exempt" section keeps theirs.
   */
  number: z.int().min(1).nullable(),
  firstName: z.string(),
  lastName: z.string(),
  paternalName: z.string().nullable(),
  uid: z.string().nullable(),
  /**
   * The current photo, `null` when there is none (the owner, 28 October 2026: a photo column
   * in the journal). Only its id: the photo itself is read through the student's photo route,
   * with its own permission and scope.
   */
  photoId: z.uuid().nullable(),
  /** Left or moved before the reference date: the folded section (`07`, Layout). */
  folded: z.boolean(),
  /**
   * Task 8.5 (`07`, In the journal: "The teacher sees the kind and the dates"): the
   * exemptions of the student touching the quarter; `category` for the class Tutor and
   * the readers of exemptions only (`edge/exemptions`, row 10).
   */
  exemptions: z.array(
    z.object({
      kind: z.enum(['temporary', 'full']),
      startDate: schoolDateSchema,
      endDate: schoolDateSchema,
      slots: z.object({ start: z.string(), end: z.string() }).nullable(),
      category: z.enum(['illness', 'competition', 'family', 'school_event', 'other']).nullable(),
    }),
  ),
  cells: z.array(journalCellSchema),
  /** `null` for a reader who sees no figures (a substitute, a former owner). */
  quarter: figuresSchema.nullable(),
  /** By month (`YYYY-MM`) of `months`. */
  months: z.record(z.string(), figuresSchema).nullable(),
  /**
   * The comments on the student's cells and notes of the lessons shown and on
   * the quarter's rating entry, those the reader may read (task 8.2, decision
   * 10: attendance marks only for a reader who sees attendance).
   */
  comments: z.array(journalCommentSchema),
  /**
   * Task 8.6 (`07`, Transfers: "The new journal shows the carried-in averages with a
   * marker"): the other journals of the subject the student's quarter figures also come
   * from, with the days of each membership in the quarter; empty when none, and for a
   * reader who sees no figures.
   */
  carriedIn: z.array(carriedInSchema),
  /**
   * Task 8.6 (`edge/calculation`, "A student moved to a class that does not study the
   * subject"): the last day of the student's last membership of the subject, "left the
   * subject on <date>"; `null` otherwise, and when `atLeaving` is set (4.3 decision 12).
   */
  leftSubjectOn: schoolDateSchema.nullable(),
  /**
   * Task 8.6 (`edge/calculation`, a result at leaving, between branches): the last day of a
   * leaving or of a move to another branch inside the quarter, the figures being a "result
   * at leaving"; `null` otherwise.
   */
  atLeaving: schoolDateSchema.nullable(),
});

export type JournalStudent = z.infer<typeof journalStudentSchema>;

/**
 * What the reader sees (decisions 2 and 3 with review correction 1):
 * `whole`; `attendance` (the Vice Principal for Spiritual and Moral Education
 * and the Head Tutor: attendance columns and average); `lessons` (a
 * substitute or a former owner: the columns of their lessons, no figures).
 */
export const JOURNAL_SHAPES = ['whole', 'attendance', 'lessons'] as const;

export type JournalShape = (typeof JOURNAL_SHAPES)[number];

const journalWeightsSchema = z.object({
  attendance: z.int(),
  classwork: z.int(),
  homework: z.int(),
});

export const journalGridSchema = z.object({
  journal: z.object({
    id: z.uuid(),
    unit: journalUnitSchema,
    subject: journalSubjectSchema,
    year: journalYearSchema,
    /** `edge/calculation`: attendance-only subjects have no weights, score, result or grade. */
    attendanceOnly: z.boolean(),
    /**
     * Task 11.61 (`07`, Comments-only journals): the quarter shown holds the notes to the students
     * only: no attendance, no work, no rating exam, no figures (`attendanceOnly` is true too).
     */
    commentsOnly: z.boolean(),
    /**
     * The journal has the rating exam in the quarter shown (task 8.2: the quarter's switches; task
     * 9.4f: a journal of grades 0–4 only while its quarter's state of "Rating exams in grades
     * 0–4" is on).
     */
    ratingExam: z.boolean(),
    /** Task 11.27: the subject's codes switch (`09`, Codes); the code fields show only when on. */
    codesOn: z.boolean(),
  }),
  /**
   * The rating exam of the quarter shown (task 8.2): `null` when the subject has
   * none in the quarter, or for a reader who sees attendance or lessons only.
   */
  rating: ratingExamSchema.nullable(),
  /** The years of the branch, for the year selector (`07`, Opening a journal, Selectors). */
  years: z.array(journalYearSchema),
  /** The other journals of the reader in the year, for the class or group and subject selectors. */
  others: z.array(
    z.object({ id: z.uuid(), unit: journalUnitSchema, subject: journalSubjectSchema }),
  ),
  quarters: z.array(
    z.object({
      id: z.uuid(),
      number: z.int().min(1).max(4),
      startDate: schoolDateSchema.nullable(),
      endDate: schoolDateSchema.nullable(),
    }),
  ),
  quarter: z.object({
    id: z.uuid(),
    number: z.int().min(1).max(4),
    startDate: schoolDateSchema,
    endDate: schoolDateSchema,
    /**
     * Task 9.2b: the quarter is closed (`07`: "Journals of that quarter become read only and the
     * results are stored as final"); the server refuses every entry.
     */
    closed: z.boolean(),
  }),
  /** Today in branch time, from the injected clock. */
  today: schoolDateSchema,
  /** `edge/00-definitions`, Reference date: the quarter's last day, or today while it is open. */
  referenceDate: schoolDateSchema,
  /** The owner on the reference date (decision 14); `null`: "no teacher". */
  teacher: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  shape: z.enum(JOURNAL_SHAPES),
  /** The months that hold a lesson of the quarter, `YYYY-MM`, in order. */
  months: z.array(z.string().regex(/^\d{4}-\d{2}$/)),
  lessons: z.array(journalLessonSchema),
  /**
   * Task 8.7 (`07`, Reminders): the panel of the journal, over the year's held lessons up to
   * now that the reader sees (decision 12); empty for a reader of attendance only.
   */
  reminders: z.array(reminderSchema),
  students: z.array(journalStudentSchema),
  /** The last total the reader set in this journal, offered for the next work (`07`, The total; task 8.1, decision 9). */
  lastTotal: workTotalAmountSchema.nullable(),
  /** `null` when the reader may not see the averages (a Tutor of a mixed group, a lesson reader). */
  bottom: z
    .object({ quarter: bottomSchema, months: z.record(z.string(), bottomSchema) })
    .nullable(),
  /**
   * The reasons of absence of the students shown, in the quarter: the category
   * only (task 6.3, decision 7: "Teachers see the category only").
   */
  absences: z.array(
    z.object({
      studentId: z.uuid(),
      date: schoolDateSchema,
      category: absenceCategorySchema,
    }),
  ),
  legend: z.object({
    lateValue: z.int(),
    skippedValue: z.int(),
    quarterly: journalWeightsSchema.extend({ ratingExam: z.int().nullable() }).nullable(),
    /** `edge/calculation`: "The journal legend shows 'changed on [date]'" (decision 22). */
    weightsChangedOn: schoolDateSchema.nullable(),
    /**
     * Task 9.1 (`edge/academic-year`, start quarter): the quarter's figures count from the
     * branch's start date, "from <date>"; `null` outside the start quarter.
     */
    countsFrom: schoolDateSchema.nullable(),
  }),
});

export type JournalGrid = z.infer<typeof journalGridSchema>;
