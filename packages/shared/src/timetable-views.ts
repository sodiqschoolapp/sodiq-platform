import { z } from 'zod';
import { lessonStatusSchema } from './lesson-status.js';
import { schoolDateSchema, type SchoolDate } from './academic-year.js';
import { dayLessonSchema, daySlotSchema } from './day-changes.js';
import { subjectColourSchema } from './subjects.js';
import { journalSubjectSchema, journalUnitSchema } from './journal-units.js';

/**
 * The timetable views (task 5.9a, pull request #197; `06`, Views and outputs:
 * "Views by class, by teacher, by room and the whole school; by day and by
 * week"). Read only, built from the dated lessons with every one-day change
 * applied (decision 5): "The platform always shows the timetable in force on
 * the date being viewed" (`06`, How surprises are prevented, One source).
 */

export const VIEW_KINDS = ['branch', 'class', 'teacher', 'room'] as const;

export type ViewKind = (typeof VIEW_KINDS)[number];

export const VIEW_SPANS = ['day', 'week'] as const;

export type ViewSpan = (typeof VIEW_SPANS)[number];

const span = z.enum(VIEW_SPANS);

/** Without a date: today in the branch, which the answer names (`today`). */
export const viewChoicesQuerySchema = z.object({ date: schoolDateSchema.optional() });

export type ViewChoicesQuery = z.infer<typeof viewChoicesQuerySchema>;

export const branchViewQuerySchema = z.object({ date: schoolDateSchema, span });

export type BranchViewQuery = z.infer<typeof branchViewQuerySchema>;

export const classViewQuerySchema = z.object({ date: schoolDateSchema, span, classId: z.uuid() });

export type ClassViewQuery = z.infer<typeof classViewQuerySchema>;

/** A teacher view names a staff record of a person or a vacancy (both are `staff` rows). */
export const teacherViewQuerySchema = z.object({ date: schoolDateSchema, span, staffId: z.uuid() });

export type TeacherViewQuery = z.infer<typeof teacherViewQuerySchema>;

export const roomViewQuerySchema = z.object({ date: schoolDateSchema, span, roomId: z.uuid() });

export type RoomViewQuery = z.infer<typeof roomViewQuerySchema>;

const named = z.object({ id: z.uuid(), name: z.string() });

/** What the caller may open on a date (decision 3, the scope table of the plan). */
export const viewChoicesSchema = z.object({
  today: schoolDateSchema,
  branch: z.boolean(),
  classes: z.array(named),
  teachers: z.array(named.extend({ kind: z.enum(['person', 'vacancy']) })),
  rooms: z.array(named),
  /** The caller's own staff record in the branch, or `null`. */
  own: z.uuid().nullable(),
});

export type ViewChoices = z.infer<typeof viewChoicesSchema>;

/** A day of the view's span. */
export const viewDaySchema = z.object({
  date: schoolDateSchema,
  /** Outside every academic year of the branch: nothing else is listed (spec review should-fix 5). */
  outsideYear: z.boolean(),
  /** The name of the day off, or `null`. */
  dayOff: z.string().nullable(),
  /** The published version in force on the date (decision 10), or `null`. */
  version: z.object({ number: z.int().min(1), startsOn: schoolDateSchema }).nullable(),
  /**
   * The version in force was published before 0079 and has no dated lessons:
   * the day is read from its pattern, one-day changes not included (decision 13).
   */
  fromPattern: z.boolean(),
  /** Lesson numbers, or clock time when the day's lessons come from templates with different times (decision 9). */
  axis: z.enum(['slots', 'clock']),
  /** The lesson slots of the day on the `slots` axis (the class's, or the one template's); none on `clock`. */
  slots: z.array(daySlotSchema),
  /**
   * The slots are the soats of the branch's bell schedule in force on the date (task 11.41;
   * `06`, Views and outputs: "The week of a teacher, a class or a room has the soats of the
   * bell schedule as its rows"), whatever templates are in force.
   */
  soats: z.boolean(),
  /**
   * On a class's view with a bell schedule: the break slots of the class's day that cover a
   * soat (lunch), shown by name, greyed, in those soats (`03`, Bell schedule).
   */
  breaks: z.array(z.object({ name: z.string(), soats: z.array(z.int().min(1)) })),
});

export type ViewDay = z.infer<typeof viewDaySchema>;

/** A lesson as the views show it: the day page's lesson without its action flags. */
export const viewLessonSchema = dayLessonSchema
  .omit({
    canCancel: true,
    canRestore: true,
    canCorrect: true,
    canSubstitute: true,
    quarterClosed: true,
  })
  .extend({
    /**
     * The subject with its colour (task 11.42, decision 1): the tiles of the views are drawn on
     * the subject's light colour (`06`, On a computer; `docs/design-system.md`, Subject colours).
     */
    subject: dayLessonSchema.shape.subject.extend({ colour: subjectColourSchema }),
    /** The class, or the classes the group draws from: the rows of the school view. */
    classIds: z.array(z.uuid()),
    /**
     * Its soat: the soat of the branch's bell schedule that holds its start (task 11.41), or,
     * where the branch has none, its number among the lesson slots of its class's day; `null`
     * when no soat or slot holds it (it shows its time).
     */
    lessonNumber: z.int().min(1).nullable(),
    /**
     * On a teacher view: the lesson was this teacher's and a substitute took it
     * (decision 7), shown "Replaced by <name>".
     */
    replacedHere: z.boolean(),
    /** Task 6.2: the journal of its class or group and subject in its year, opened from the lesson; `null` when none is open. */
    journalId: z.uuid().nullable(),
    /** Task 8.7 (`07`, Lesson status: "on the timetable"): the status of a held lesson, `null` otherwise. */
    status: lessonStatusSchema.nullable(),
  });

export type ViewLesson = z.infer<typeof viewLessonSchema>;

/** A standing exam of the view, marked "exam" (`06`, Exam). */
export const viewExamSchema = z.object({
  id: z.uuid(),
  date: schoolDateSchema,
  title: z.string(),
  subject: z
    .object({
      id: z.uuid(),
      names: z.object({ uz: z.string(), ru: z.string(), en: z.string() }),
      /** Task 11.42 (decision 1): the subject's colour. */
      colour: subjectColourSchema,
    })
    .nullable(),
  start: z.int().min(0),
  end: z.int().min(1),
  /** The rooms of the exam the view shows, each with the classes it holds and its invigilators. */
  rooms: z.array(
    z.object({
      room: named,
      classIds: z.array(z.uuid()),
      units: z.array(z.string()),
      invigilators: z.array(z.string()),
    }),
  ),
});

export type ViewExam = z.infer<typeof viewExamSchema>;

/** A lesson or exam of the teacher in another branch: a grey block (decision 8). */
export const viewBusySchema = z.object({
  date: schoolDateSchema,
  start: z.int().min(0),
  end: z.int().min(1),
  branch: named,
});

export type ViewBusy = z.infer<typeof viewBusySchema>;

export const timetableViewSchema = z.object({
  kind: z.enum(VIEW_KINDS),
  span,
  today: schoolDateSchema,
  /**
   * Task 11.42 (decision 10, approval correction 1): the clock minutes in branch time of the same
   * moment that gives `today`, from which the page marks the lesson and the soat now.
   */
  nowMinutes: z.int().min(0).max(1439),
  /** The class, teacher or room shown; `null` for the school view. */
  subject: named.nullable(),
  /** The classes of the school view in order (the class itself on a class view). */
  classes: z.array(named),
  days: z.array(viewDaySchema),
  lessons: z.array(viewLessonSchema),
  exams: z.array(viewExamSchema),
  busy: z.array(viewBusySchema),
});

export type TimetableView = z.infer<typeof timetableViewSchema>;

const DAY_MS = 86_400_000;

function dateOfUtc(at: number): SchoolDate {
  return new Date(at).toISOString().slice(0, 10);
}

/** The dates of a view's span: the date, or Monday to Sunday of its week (decision 6). */
export function viewDates(date: SchoolDate, viewSpan: ViewSpan): SchoolDate[] {
  if (viewSpan === 'day') return [date];
  const at = Date.parse(`${date}T00:00:00Z`);
  // getUTCDay: 0 is Sunday; the week starts on Monday.
  const monday = at - ((new Date(at).getUTCDay() + 6) % 7) * DAY_MS;
  return Array.from({ length: 7 }, (_, index) => dateOfUtc(monday + index * DAY_MS));
}

/** The times of a template's lesson slots on a day. */
export type SlotTimes = readonly { readonly start: number; readonly end: number }[];

/**
 * The axis of a teacher or room view's day (decision 9; `edge/timetable`,
 * Structure: "Teacher and room views use a clock axis when more than one
 * template is in force"): clock when the day's lessons and exams come from
 * templates whose lesson slots differ in time, or when the day holds a busy
 * block of another branch, which has clock times only; else lesson numbers.
 */
export function viewAxisOf(templates: readonly SlotTimes[], busy: boolean): 'slots' | 'clock' {
  if (busy) return 'clock';
  const distinct = new Set(
    templates.map((slots) => slots.map((slot) => `${slot.start}-${slot.end}`).join(',')),
  );
  return distinct.size > 1 ? 'clock' : 'slots';
}

/**
 * The home page of a person who teaches (task 5.9b, pull request #198; `06`,
 * Teachers who work in several branches: "Today's lessons from all branches
 * appear together in time order, each labelled with its branch. Teaching
 * needs no branch switching"; Views and outputs: "Teacher home page: today's
 * lessons as a list ... and the week as a table"). Own lessons only: the
 * query is strict, so a field naming a person is refused, never dropped
 * (spec review should-fix 4).
 */
export const teachingHomeQuerySchema = z.strictObject({});

export type TeachingHomeQuery = z.infer<typeof teachingHomeQuerySchema>;

/**
 * Where and when an item of the home page is: its branch, its moments (the
 * sort is by real start moment across branches, correction 2) and whether it
 * is on today in its own branch (decision 3).
 */
const homeAt = {
  branch: named,
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  today: z.boolean(),
};

/**
 * What a held lesson still lacks (task 11.45, design D): the facts of the one status reader
 * (`lessonStatuses`): students without attendance and numbers missing over the works it waits
 * for. `null` when nothing is missing. A missing topic is not told on the home page (25 December
 * 2026); the journal's reminders and the reports still tell it.
 */
export const homeMissingSchema = z.object({
  unmarked: z.int().min(0),
  worksMissing: z.int().min(0),
});

export type HomeMissing = z.infer<typeof homeMissingSchema>;

/** The lock facts of a held lesson that counts for the reader (task 11.45). */
const homeLockFacts = {
  missing: homeMissingSchema.nullable(),
  /** The lesson's lock moment (`edge/00-definitions`, Lock moment); `null` without one. */
  locksAt: z.iso.datetime().nullable(),
  /** The reminders' rule (`07`, Reminders: "lessons about to lock"), decided on the server. */
  aboutToLock: z.boolean(),
};

export const homeLessonSchema = viewLessonSchema.extend(homeAt).extend(homeLockFacts);

export type HomeLesson = z.infer<typeof homeLessonSchema>;

export const homeExamSchema = viewExamSchema.extend(homeAt);

export type HomeExam = z.infer<typeof homeExamSchema>;

/**
 * A lesson or exam in a branch where the account holds no role that reads it
 * (decision 2): its time in that branch and the branch name only.
 */
export const homeBusySchema = viewBusySchema.extend(homeAt);

export type HomeBusy = z.infer<typeof homeBusySchema>;

/** Today or tomorrow of one branch read in full. */
export const homeDaySchema = viewDaySchema
  .pick({ date: true, dayOff: true, version: true, fromPattern: true })
  .extend({ branch: named });

export type HomeDay = z.infer<typeof homeDaySchema>;

/** An unlock request of the reader's own on a lesson (task 11.45). */
export const homeLessonUnlockSchema = z.object({
  status: z.enum(['sent', 'approved']),
  openUntil: z.iso.datetime().nullable(),
});

/**
 * A row of Unfinished lessons (task 11.45, design D): a held lesson that counts for the reader
 * and is not complete, or the rating exam of a journal the reader owns whose
 * scores are missing in the last two weeks of its quarter (`07`, Reminders).
 */
export const homeUnfinishedSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('lesson'),
    lessonId: z.uuid(),
    journalId: z.uuid().nullable(),
    branch: named,
    date: schoolDateSchema,
    start: z.int().min(0),
    unit: journalUnitSchema.nullable(),
    subject: journalSubjectSchema,
    status: lessonStatusSchema,
    /** The lock moment has passed. */
    locked: z.boolean(),
    ...homeLockFacts,
    /** The reader's newest request on it that waits or is open; `null` otherwise. */
    unlock: homeLessonUnlockSchema.nullable(),
    /** The request route would take a request of the reader on it now. */
    canAsk: z.boolean(),
  }),
  z.object({
    kind: z.literal('rating'),
    journalId: z.uuid(),
    branch: named,
    unit: journalUnitSchema,
    subject: journalSubjectSchema,
    quarterId: z.uuid(),
    /** The last day of the quarter. */
    quarterEnd: schoolDateSchema,
    /** Students without a score. */
    count: z.int().min(1),
  }),
]);

export type HomeUnfinished = z.infer<typeof homeUnfinishedSchema>;

/** A request of the reader's own that waits or whose approved edit is still open (task 11.45). */
export const homeUnlockSchema = z.object({
  id: z.uuid(),
  target: z.enum(['lesson', 'rating']),
  lessonId: z.uuid().nullable(),
  journalId: z.uuid().nullable(),
  quarterId: z.uuid().nullable(),
  branch: named,
  /** The lesson's date, or the rating exam's date in force. */
  date: schoolDateSchema.nullable(),
  unit: journalUnitSchema,
  subject: journalSubjectSchema,
  status: z.enum(['sent', 'approved']),
  openUntil: z.iso.datetime().nullable(),
  requestedAt: z.iso.datetime(),
});

export type HomeUnlock = z.infer<typeof homeUnlockSchema>;

/** The quarter of today in the branch of the request (task 11.45). */
export const homeQuarterSchema = z.object({
  number: z.int().min(1),
  endDate: schoolDateSchema,
  /** School days from today (counted when it is one) to the quarter's last day. */
  schoolDaysLeft: z.int().min(0),
});

export const teachingHomeSchema = z.object({
  /** Today in the branch of the request. */
  today: schoolDateSchema,
  /** The day after `today`. */
  tomorrow: schoolDateSchema,
  /**
   * Task 10.7: the moment of the request by the server's clock (the demo clock where it is on),
   * from which the page marks the lesson happening now.
   */
  now: z.iso.datetime(),
  /** The branches read in full, by name. */
  branches: z.array(named),
  /**
   * Task 11.45: the time zone of each branch read in full, by id, in which the page writes a
   * lesson's lock moment and an edit's end (`edge/00-definitions`, Branch time).
   */
  timeZones: z.record(z.uuid(), z.string()),
  /** Today and tomorrow of each branch read in full. */
  days: z.array(homeDaySchema),
  /** Every item of today and tomorrow in order of its start moment (`today` tells them apart). */
  lessons: z.array(homeLessonSchema),
  exams: z.array(homeExamSchema),
  busy: z.array(homeBusySchema),
  /** `null` outside every quarter. */
  quarter: homeQuarterSchema.nullable(),
  /** Not locked first by lock moment, then locked, most recently locked first. */
  unfinished: z.array(homeUnfinishedSchema),
  unlocks: z.array(homeUnlockSchema),
});

export type TeachingHome = z.infer<typeof teachingHomeSchema>;
