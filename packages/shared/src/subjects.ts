import { z } from 'zod';
import { academicYearStatusSchema, schoolDateSchema } from './academic-year.js';
import { FIRST_GRADE, LAST_GRADE } from './day-templates.js';
import { namesSchema } from './setup.js';

/**
 * Subjects and their grading weights (docs/spec/05-classes-groups-subjects.md,
 * Subject and "Grading weights on a subject"; task 2.1). One list for the
 * whole school; the weights per branch (owner's answer 3, docs/decisions.md,
 * "Decided ahead for tasks 2.1 to 2.6"). The database keeps the same bounds
 * (db/migrations/0020), and a test compares them.
 */

/** The bound of a name in each language, as for divisions (decision 11). */
export const SUBJECT_NAME_MAX_LENGTH = 100;

/** Answer 7: one of 12 fixed colours that pass the contrast test in both themes. */
export const SUBJECT_COLOURS = [
  'red',
  'orange',
  'amber',
  'lime',
  'green',
  'teal',
  'cyan',
  'blue',
  'indigo',
  'violet',
  'pink',
  'brown',
] as const;

export const subjectColourSchema = z.enum(SUBJECT_COLOURS);

export type SubjectColour = z.infer<typeof subjectColourSchema>;

/**
 * `05`: "journal type (graded, attendance only or comments only)"; chosen when the subject is
 * created (answer 5). Comments only since task 11.61 (owner, 12 December 2026).
 */
export const JOURNAL_TYPES = ['graded', 'attendance_only', 'comments_only'] as const;

export const journalTypeSchema = z.enum(JOURNAL_TYPES);

export type JournalType = z.infer<typeof journalTypeSchema>;

/** Answer 8: "any of 1 to 11, ticked", from grade 0 since task 9.4d. */
export const SUBJECT_GRADES = Array.from(
  { length: LAST_GRADE - FIRST_GRADE + 1 },
  (_, index) => FIRST_GRADE + index,
);

/**
 * The weight of one part of a distribution: a whole number from 1 to 100
 * (decision 8: a part of 0 could leave the scaling of `07` rules 3 and 8 with
 * nothing to scale; a subject without a rating exam turns the switch off).
 */
export const WEIGHT_MIN = 1;
export const WEIGHT_MAX = 100;

/** `05`: "Each distribution must total 100." */
export const WEIGHTS_TOTAL = 100;

/**
 * The reason of a change of weights or of the late and skipped values (task 9.1;
 * `edge/calculation`, week 7: "asks for a reason").
 */
export const CHANGE_REASON_MAX_LENGTH = 500;

export const changeReasonSchema = z.string().trim().min(1).max(CHANGE_REASON_MAX_LENGTH);

const weightSchema = z.int().min(WEIGHT_MIN).max(WEIGHT_MAX);

const TOTAL_MESSAGE = 'The parts total 100.';

/**
 * The quarterly distribution of one quarter (`05`): attendance, classwork,
 * homework and, for a subject with a rating exam, the rating exam
 * (`ratingExam` is `null` for one without: "no rating part"), totalling 100.
 */
export const quarterWeightsSchema = z
  .object({
    attendance: weightSchema,
    classwork: weightSchema,
    homework: weightSchema,
    ratingExam: weightSchema.nullable(),
    /** Task 9.1: required for a change of a stored distribution in an open quarter (decision 5). */
    reason: changeReasonSchema.optional(),
  })
  .refine(
    (weights) =>
      weights.attendance + weights.classwork + weights.homework + (weights.ratingExam ?? 0) ===
      WEIGHTS_TOTAL,
    { path: ['total'], message: TOTAL_MESSAGE },
  );

export type QuarterWeights = z.infer<typeof quarterWeightsSchema>;

/**
 * The grades of a subject: at least one, each once, from 0 to 11, in
 * ascending order. The form sends them in that order; a body in another order
 * is refused, so two bodies that mean the same cannot differ (as the working
 * weekdays of a branch).
 */
export const subjectGradesSchema = z
  .array(z.int().min(FIRST_GRADE).max(LAST_GRADE))
  .min(1)
  .refine(
    (grades) => grades.every((grade, index) => index === 0 || grade > (grades[index - 1] ?? 0)),
    {
      message: 'Each grade once, in ascending order.',
    },
  );

const subjectNamesSchema = namesSchema.extend({
  uz: z.string().trim().min(1).max(SUBJECT_NAME_MAX_LENGTH),
  ru: z.string().trim().min(1).max(SUBJECT_NAME_MAX_LENGTH),
  en: z.string().trim().min(1).max(SUBJECT_NAME_MAX_LENGTH),
});

/** The fields of a subject that are the same in every branch. */
const subjectFieldsSchema = z.object({
  names: subjectNamesSchema,
  /** An active department of the Academic division (decision 6). */
  departmentId: z.uuid(),
  grades: subjectGradesSchema,
  colour: subjectColourSchema,
  journalType: journalTypeSchema,
  ratingExam: z.boolean(),
  groupSubject: z.boolean(),
  /** `05`: "language rule switch (on by default)". */
  languageRule: z.boolean(),
  /** `edge/timetable`: "a subject's 'demanding' switch". */
  demanding: z.boolean(),
});

/**
 * What is typed for a subject: its school-wide fields. An attendance-only
 * subject has no rating exam (`edge/calculation`: "no weights, no result").
 * There is no daily distribution (task 11.17; `07`, Calculation rules, rule 3).
 */
const subjectRecordFieldsSchema = subjectFieldsSchema.extend({
  /**
   * The start date of a department move of the subject (`edge/people-roles-accounts`,
   * row 15; task 3.4c, decision 2): sent with a move only, today or later in
   * the branch's time zone and no later than the end of its latest year.
   */
  departmentStartsOn: schoolDateSchema.nullable().optional(),
  /**
   * The quarter a change of the journal type or the rating exam switch takes
   * effect from, in the year of today in each branch and in every later year
   * (task 8.2, decision 16; `edge/calculation`: "These switches are stored per
   * quarter"). Sent with a change of the switches only.
   */
  switchesFrom: z.int().min(1).max(4).nullable().optional(),
});

/** `edge/calculation`, `edge/journal`: only a graded subject has a rating exam. */
const ratingNeedsGraded = (
  subject: { readonly journalType: JournalType; readonly ratingExam: boolean },
  context: z.core.$RefinementCtx,
): void => {
  if (subject.journalType !== 'graded' && subject.ratingExam) {
    context.addIssue({
      code: 'custom',
      path: ['ratingExam'],
      message: 'Only a graded subject has a rating exam.',
    });
  }
};

export const subjectRecordSchema = subjectRecordFieldsSchema.superRefine(ratingNeedsGraded);

export type SubjectRecord = z.infer<typeof subjectRecordSchema>;

/** Task 11.61: the longest reason of a Delete of entries (a forced delete, `forced_deletes`). */
export const ENTRIES_DELETE_REASON_MAX_LENGTH = 500;

/** The reason of a Delete of entries (task 11.61): 1 to 500 characters, trimmed. */
export const entriesDeleteReasonSchema = z
  .string()
  .trim()
  .min(1)
  .max(ENTRIES_DELETE_REASON_MAX_LENGTH);

/**
 * Task 11.61 (`edge/journal`, Comments-only journals): the choice made for the entries of the
 * quarters a change to comments only reaches. `seen` is the number of entries shown to the
 * person; a different number now answers the counts again (decision 7). Delete is the Super
 * Admin's only and needs a reason; Keep takes none.
 */
export const subjectEntriesChoiceSchema = z.discriminatedUnion('choice', [
  z.strictObject({ choice: z.literal('keep'), seen: z.int().min(0) }),
  z.strictObject({
    choice: z.literal('delete'),
    seen: z.int().min(0),
    reason: entriesDeleteReasonSchema,
  }),
]);

export type SubjectEntriesChoice = z.infer<typeof subjectEntriesChoiceSchema>;

/** The edit of a subject: its record and, for a change to comments only, the entries' choice. */
export const subjectEditSchema = subjectRecordFieldsSchema
  .extend({ entries: subjectEntriesChoiceSchema.optional() })
  .superRefine(ratingNeedsGraded);

export type SubjectEdit = z.infer<typeof subjectEditSchema>;

/** The kinds of entries counted (decision 6). */
export const SUBJECT_ENTRY_KINDS = ['attendance', 'classwork', 'homework', 'rating'] as const;

/** The details of 409 `subject_comments_only_entries`: the entries per quarter and kind. */
export const subjectEntriesCountSchema = z.object({
  quarter: z.int().min(1).max(4),
  kind: z.enum(SUBJECT_ENTRY_KINDS),
  entries: z.int().min(1),
});

export type SubjectEntriesCount = z.infer<typeof subjectEntriesCountSchema>;

/** A subject as the routes answer it, with the weights of the branch of the request. */
export const subjectSchema = subjectFieldsSchema.extend({
  id: z.uuid(),
  /**
   * The department in force today in the branch time of the request (task
   * 3.6b-3, decision 6): until a planned move's start date, the one before it.
   */
  departmentId: z.uuid(),
  /** The date the department in force has held since (task 3.4c, decision 8); `null` if never moved. */
  departmentSince: schoolDateSchema.nullable(),
  /**
   * A move planned after today (task 3.6b-3): the department the rules
   * already read, and the date the record shows it from; `null` without one.
   */
  departmentMove: z.object({ departmentId: z.uuid(), startsOn: schoolDateSchema }).nullable(),
  archivedAt: z.iso.datetime().nullable(),
  /**
   * How many quarters of the branch's planned and current years have no
   * quarterly distribution that fits the rating switch (decision 3); 0 for
   * an attendance-only subject. `null` when there is nothing to count: an
   * attendance-only subject, or a branch without a planned or current year.
   */
  quarterWeightsMissing: z.int().min(0).nullable(),
  /**
   * The quarters `quarterWeightsMissing` counts against, for "4 of 4 not set"
   * (finding 20; task 2.7b-1, decision 8); `null` exactly when it is.
   */
  quarterCount: z.int().min(0).nullable(),
  /**
   * Task 11.27: the codes switch (`05`, Subject: "codes switch (off by default; set by the
   * Super Admin only)"; `09`, Codes). Written only by `PUT /api/setup/subjects/:id/codes`.
   */
  codesOn: z.boolean(),
});

export type Subject = z.infer<typeof subjectSchema>;

/** Task 11.27: the body of the codes switch (`09`, Codes: "a switch on the subject"). */
export const subjectCodesSchema = z.strictObject({ codesOn: z.boolean() });

export type SubjectCodes = z.infer<typeof subjectCodesSchema>;

export const subjectListSchema = z.object({
  subjects: z.array(subjectSchema),
  /**
   * Whether the account may move a subject to another department: it holds a
   * current Super Admin assignment (decision 17). The server decides it from
   * every current assignment, so the screen follows this, not the role shown.
   */
  mayMoveDepartment: z.boolean(),
  /**
   * Task 11.27: whether the account may switch a subject's codes (`subject_codes` `edit`, the
   * Super Admin's), decided by the server; the screen shows the switch read only otherwise.
   */
  maySwitchCodes: z.boolean(),
});

export type SubjectList = z.infer<typeof subjectListSchema>;

/** `GET /api/setup/subjects/:id/quarter-weights?yearId=`. */
export const subjectQuarterWeightsQuerySchema = z.object({ yearId: z.uuid() });

export type SubjectQuarterWeightsQuery = z.infer<typeof subjectQuarterWeightsQuerySchema>;

/** `PUT /api/setup/subjects/:id/quarter-weights/:quarterId`. */
export const subjectQuarterParamsSchema = z.object({ id: z.uuid(), quarterId: z.uuid() });

export type SubjectQuarterParams = z.infer<typeof subjectQuarterParamsSchema>;

/** `POST /api/setup/subjects/:id/quarter-weights/copy`: the year whose quarter 1 is copied. */
export const copyQuarterWeightsRecordSchema = z.object({
  yearId: z.uuid(),
  /** Task 9.1: required when the copy changes a stored distribution (decision 5). */
  reason: changeReasonSchema.optional(),
});

export type CopyQuarterWeightsRecord = z.infer<typeof copyQuarterWeightsRecordSchema>;

/** One quarter of a year with the subject's distribution there. */
export const subjectQuarterSchema = z.object({
  quarterId: z.uuid(),
  number: z.int().min(1).max(4),
  startDate: schoolDateSchema.nullable(),
  endDate: schoolDateSchema.nullable(),
  /** The stored distribution, or `null` when none is stored. */
  weights: z
    .object({
      attendance: z.int(),
      classwork: z.int(),
      homework: z.int(),
      ratingExam: z.int().nullable(),
    })
    .nullable(),
  /** Whether the stored distribution fits the subject's rating switch in the quarter (decision 3; task 8.2). */
  fits: z.boolean(),
  /** The subject is graded in this quarter (task 8.2: the switches are stored per quarter). */
  graded: z.boolean(),
  /** The subject has the rating exam in this quarter: the shape of its distribution (task 8.2). */
  ratingExam: z.boolean(),
});

export type SubjectQuarter = z.infer<typeof subjectQuarterSchema>;

/** The four quarters of one year of the branch for one subject. */
export const subjectQuarterWeightsSchema = z.object({
  yearId: z.uuid(),
  yearStatus: academicYearStatusSchema,
  quarters: z.array(subjectQuarterSchema),
});

export type SubjectQuarterWeights = z.infer<typeof subjectQuarterWeightsSchema>;
