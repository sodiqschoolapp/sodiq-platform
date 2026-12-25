import { z } from 'zod';
import type { RequiredWhen } from './required-when.js';
import { schoolDateSchema } from './academic-year.js';
import { cellMarkerSchema, correctionSchema, editLockSchema } from './journal-correction.js';
import { workAmountSchema, workTotalAmountSchema } from './work-amount.js';

/**
 * The rating exam and comments of the journal (task 8.2, pull request #218).
 * `edge/calculation`, "The rating exam": "One column per rating journal and
 * quarter, with an exam date set by the teacher or the Academic Vice
 * Principal. ... Each student has a score, 'did
 * not sit' (counts 0, set by the teacher) or 'exempt' (set only by the
 * Academic Vice Principal). A late sitting or a retake replaces the score
 * with a required reason; history is kept." `07`, Entering data, Comments.
 */

/**
 * The total of an exam until it is changed (the owner's spec change of 25 December 2026: `07`,
 * Entering data, Rating exam: "Like a work, the exam has a total ... 100 until it is changed").
 * A total is from 1 to 1000 and a score from 0 up to the total, both with at most two digits after
 * the point, as a work's (`work_amount`, 0188; `journal_rating_exams.total`, 0227).
 */
export const RATING_TOTAL_DEFAULT = 100;

/** The bound of a reason (`journal_rating_entries_reason_check`, 0120). */
export const RATING_REASON_MAX_LENGTH = 500;

/** The bound of a comment (`journal_comments_body_check`, 0120). */
export const COMMENT_MAX_LENGTH = 1000;

export const journalRatingParamsSchema = z.object({ journalId: z.uuid(), quarterId: z.uuid() });

export type JournalRatingParams = z.infer<typeof journalRatingParamsSchema>;

export const journalRatingStudentParamsSchema = journalRatingParamsSchema.extend({
  studentId: z.uuid(),
});

export type JournalRatingStudentParams = z.infer<typeof journalRatingStudentParamsSchema>;

/** The version a change was made on; `null` before the first write. */
const versionSchema = z.int().min(1).nullable();

const reasonSchema = z.string().trim().min(1).max(RATING_REASON_MAX_LENGTH);

/** The hand-set date; `null` clears it. Refused while a linked exam gives the date (decision 5). */
export const ratingDateSchema = z.strictObject({
  date: schoolDateSchema.nullable(),
  version: versionSchema,
});

export type RatingDate = z.infer<typeof ratingDateSchema>;

/** "Not held" for the journal and quarter, by the Academic Vice Principal (decision 7). */
export const ratingNotHeldSchema = z.strictObject({
  notHeld: z.boolean(),
  version: versionSchema,
  /** Sent after a `rating_exam_entries`: entries exist. */
  confirm: z.boolean().default(false),
});

export type RatingNotHeld = z.input<typeof ratingNotHeldSchema>;

/**
 * The exam's total (the owner's spec change of 25 December 2026), set as the hand date is: the
 * journal's teacher until the exam's lock, the Academic Vice Principal at any time of an open
 * quarter. As a work's total: refused below a score (`total_below_numbers`), and with scores it
 * needs `confirm` (`rating_exam_total_confirm`, each percent before and after).
 */
export const ratingTotalSchema = z.strictObject({
  total: workTotalAmountSchema,
  version: versionSchema,
  /** Sent after a `rating_exam_total_confirm`: the change of a total with scores. */
  confirm: z.boolean().default(false),
});

export type RatingTotal = z.input<typeof ratingTotalSchema>;

export const RATING_ENTRY_KINDS = ['score', 'did_not_sit', 'exempt'] as const;

export type RatingEntryKind = (typeof RATING_ENTRY_KINDS)[number];

export const ratingEntryValueSchema = z.discriminatedUnion('kind', [
  // From 0 up to the exam's total (checked on the server): two digits after the point at most.
  z.strictObject({ kind: z.literal('score'), score: workAmountSchema }),
  z.strictObject({ kind: z.literal('did_not_sit') }),
  z.strictObject({ kind: z.literal('exempt') }),
]);

export type RatingEntryValue = z.infer<typeof ratingEntryValueSchema>;

/** One student's entry; `entry: null` clears it. A write over an entry needs `reason` (decision 9). */
export const ratingEntrySaveSchema = z.strictObject({
  studentId: z.uuid(),
  entry: ratingEntryValueSchema.nullable(),
  reason: reasonSchema.nullable(),
  version: versionSchema,
  /** Task 8.4: a correction of the Academic Vice Principal or the Super Admin; its reason is `reason` (review correction 2). */
  correction: z.boolean().default(false),
});

export type RatingEntrySave = z.input<typeof ratingEntrySaveSchema>;

/**
 * What a rating entry's save requires only in some states (task 11.18): its
 * reason under a correction, or over a stored entry (`rating_exam_reason`,
 * `rating.service.ts`; `known.stored`).
 */
export const ratingEntrySaveRequiredWhen: RequiredWhen = {
  reason: (values, known) => values.correction === true || known.stored === true,
};

export const ratingEntrySchema = z.object({
  studentId: z.uuid(),
  /** `null` once cleared. */
  entry: ratingEntryValueSchema.nullable(),
  version: z.int().min(1),
  changedBy: z.string().nullable(),
  changedAt: z.iso.datetime(),
  /** Task 8.4: "entered after the edit period" with the approver, or "corrected". */
  marker: cellMarkerSchema,
});

export type RatingEntry = z.infer<typeof ratingEntrySchema>;

/**
 * The rating exam of a journal in a quarter as the grid and the routes answer
 * it. `date` is the date in force: a standing linked exam's (`fromExam`),
 * else the hand-set one.
 */
export const ratingExamSchema = z.object({
  journalId: z.uuid(),
  quarterId: z.uuid(),
  date: schoolDateSchema.nullable(),
  fromExam: z.boolean(),
  notHeld: z.boolean(),
  /** The exam's total, 100 until changed (the owner's spec change of 25 December 2026). */
  total: workTotalAmountSchema,
  /** `null` before the first write. */
  version: versionSchema,
  /** The reader may set the hand date: the journal's teacher today or the Academic Vice Principal, and no linked exam. */
  canSetDate: z.boolean(),
  /** The reader may set the total: the journal's teacher until the lock, or the Academic Vice Principal. */
  canSetTotal: z.boolean(),
  /** The reader may mark it "not held": the Academic Vice Principal. */
  canSetNotHeld: z.boolean(),
  /** The reader may type scores and "did not sit": the journal's teacher today, from the date. */
  canEnter: z.boolean(),
  /** The reader may set "exempt": the Academic Vice Principal, from the date. */
  canExempt: z.boolean(),
  /** Task 8.4: the edit period of the exam, from its date in force. */
  lock: editLockSchema,
  entries: z.array(ratingEntrySchema),
  /**
   * Task 8.5 (`edge/calculation`, "A student is exempt on the exam day": "The cell shows
   * 'exempt on exam day, pending'"): the students exempt for the subject on the date in force
   * with no entry; passed to `packages/calc` as no entry. "A pending entry blocks closing" (9.2a).
   */
  pending: z.array(z.uuid()),
});

export type RatingExam = z.infer<typeof ratingExamSchema>;

/** One line of the history of a student's rating entry, or of the exam's date, "not held" and total. */
export const ratingHistorySchema = z.object({
  lines: z.array(
    z.object({
      version: z.int().min(1),
      /** `entry` for a student's line; `exam` for a date, "not held" or the total. */
      kind: z.enum(['entry', 'exam']),
      before: ratingEntryValueSchema.nullable(),
      after: ratingEntryValueSchema.nullable(),
      dateBefore: schoolDateSchema.nullable(),
      dateAfter: schoolDateSchema.nullable(),
      notHeldBefore: z.boolean().nullable(),
      notHeldAfter: z.boolean().nullable(),
      /** The exam's total on a line of the exam (0227); `null` on a student's line and before 0227. */
      totalBefore: workAmountSchema.nullable(),
      totalAfter: workAmountSchema.nullable(),
      reason: z.string().nullable(),
      changedBy: z.string().nullable(),
      changedAt: z.iso.datetime(),
      /** Task 10.10: the integration key the change was made through ("via <key name>"). */
      viaKey: z.object({ name: z.string() }).nullable(),
    }),
  ),
});

export type RatingHistory = z.infer<typeof ratingHistorySchema>;

/**
 * Who sees a journal comment (`07`, Entering data, Comments): "staff only", "visible to parents"
 * or "for the tutor" (owner, 10 December 2026, task 11.59: staff only, and open until the
 * Tutor or Class teacher of the student's class resolves it).
 */
export const COMMENT_VISIBILITIES = ['staff', 'parents', 'tutor'] as const;

export type CommentVisibility = (typeof COMMENT_VISIBILITIES)[number];

/** A note on a student (`04`, Notes on a student) keeps two choices: staff only, visible to parents. */
export const NOTE_VISIBILITIES = ['staff', 'parents'] as const;

export type NoteVisibility = (typeof NOTE_VISIBILITIES)[number];

/** "A note of what was done, required, at most 500 characters" (`07`); 0214 checks the same bound. */
export const TUTOR_COMMENT_NOTE_MAX = 500;

/**
 * The resolution of a comment for the tutor at its version now (task 11.59): who, when and the
 * note; `null` on such a comment while it is open, and on every other comment.
 */
export const commentResolutionSchema = z.object({
  note: z.string(),
  resolvedBy: z.string().nullable(),
  resolvedAt: z.iso.datetime(),
});

export type CommentResolution = z.infer<typeof commentResolutionSchema>;

/** What a comment is on (`07`: "any attendance mark or score, and a general note to a student for a lesson"). */
export const commentTargetSchema = z.discriminatedUnion('target', [
  z.strictObject({ target: z.literal('mark'), lessonId: z.uuid(), studentId: z.uuid() }),
  z.strictObject({ target: z.literal('note'), lessonId: z.uuid(), studentId: z.uuid() }),
  z.strictObject({
    target: z.literal('work'),
    lessonId: z.uuid(),
    workId: z.uuid(),
    studentId: z.uuid(),
  }),
  z.strictObject({
    target: z.literal('rating'),
    journalId: z.uuid(),
    quarterId: z.uuid(),
    studentId: z.uuid(),
  }),
]);

export type CommentTarget = z.infer<typeof commentTargetSchema>;

/** A comment written or cleared (`body: null`): never deleted (decision 10). */
export const commentSaveSchema = z.strictObject({
  on: commentTargetSchema,
  body: z.string().trim().min(1).max(COMMENT_MAX_LENGTH).nullable(),
  visibility: z.enum(COMMENT_VISIBILITIES),
  version: versionSchema,
  /** Task 8.4: a correction with its reason. */
  correction: correctionSchema.optional(),
});

export type CommentSave = z.infer<typeof commentSaveSchema>;

export const journalCommentSchema = z.object({
  id: z.uuid(),
  target: z.enum(['mark', 'work', 'note', 'rating']),
  studentId: z.uuid(),
  lessonId: z.uuid().nullable(),
  workId: z.uuid().nullable(),
  /** `null` once cleared. */
  body: z.string().nullable(),
  visibility: z.enum(COMMENT_VISIBILITIES),
  version: z.int().min(1),
  changedBy: z.string().nullable(),
  changedAt: z.iso.datetime(),
  /** Task 11.59: a comment for the tutor resolved at this version; `null` otherwise. */
  resolution: commentResolutionSchema.nullable(),
});

export type JournalComment = z.infer<typeof journalCommentSchema>;

/** `GET /api/journal/comments/history`: the target as query fields. */
export const commentHistoryQuerySchema = z.strictObject({
  target: z.enum(['mark', 'work', 'note', 'rating']),
  studentId: z.uuid(),
  lessonId: z.uuid().optional(),
  workId: z.uuid().optional(),
  journalId: z.uuid().optional(),
  quarterId: z.uuid().optional(),
});

export type CommentHistoryQuery = z.infer<typeof commentHistoryQuerySchema>;

export const commentHistorySchema = z.object({
  lines: z.array(
    z.object({
      version: z.int().min(1),
      bodyBefore: z.string().nullable(),
      bodyAfter: z.string().nullable(),
      visibilityBefore: z.enum(COMMENT_VISIBILITIES).nullable(),
      visibilityAfter: z.enum(COMMENT_VISIBILITIES).nullable(),
      changedBy: z.string().nullable(),
      /** `homework_move`: cleared by the homework move of 25 November 2026 (0186). */
      changedHow: z.enum(['entry', 'restored', 'forced_delete', 'homework_move']),
      changedAt: z.iso.datetime(),
      /** Task 10.10: the integration key the change was made through ("via <key name>"). */
      viaKey: z.object({ name: z.string() }).nullable(),
    }),
  ),
});

export type CommentHistory = z.infer<typeof commentHistorySchema>;
