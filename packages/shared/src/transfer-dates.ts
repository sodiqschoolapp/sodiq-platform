import { z } from 'zod';
import { schoolDateSchema } from './academic-year.js';

/**
 * Transfer dates (docs/spec/03-school-setup.md, Transfer dates; task 11.62, pull request #477):
 * per branch and academic year, the only effective dates of a class move by the Head Tutor. The
 * Academic Vice Principal and the Super Admin add and remove them; each is a school day of the
 * year's calendar, today or later; a date on which a Head Tutor move is scheduled is not removed.
 */

/** One transfer date of the branch, as the list answers it. */
export const transferDateSchema = z.object({
  id: z.uuid(),
  academicYearId: z.uuid(),
  date: schoolDateSchema,
  /** The Head Tutor moves scheduled on the date (not cancelled nor undone, after today). */
  scheduledMoves: z.int().min(0),
  addedBy: z.object({ name: z.string() }).nullable(),
  addedAt: z.iso.datetime({ offset: true }),
});

export type TransferDate = z.infer<typeof transferDateSchema>;

export const transferDateListSchema = z.object({
  /** The academic year listed: the one asked for, else the current year of the branch. */
  academicYearId: z.uuid().nullable(),
  /** Today in the branch's time zone: a date before it is not added. */
  today: schoolDateSchema,
  dates: z.array(transferDateSchema),
  /** Add and remove: `transfer_dates` `edit`. */
  canEdit: z.boolean(),
});

export type TransferDateList = z.infer<typeof transferDateListSchema>;

/** The list of a year; without a year, the current year of the branch. */
export const transferDateQuerySchema = z.strictObject({ academicYearId: z.uuid().optional() });

export type TransferDateQuery = z.infer<typeof transferDateQuerySchema>;

export const transferDateCreateSchema = z.strictObject({
  academicYearId: z.uuid(),
  date: schoolDateSchema,
});

export type TransferDateCreate = z.infer<typeof transferDateCreateSchema>;

export const transferDateRemoveSchema = z.strictObject({});

export type TransferDateRemove = z.infer<typeof transferDateRemoveSchema>;

export const transferDateParamsSchema = z.object({ id: z.uuid() });

export type TransferDateParams = z.infer<typeof transferDateParamsSchema>;

/**
 * Who may move a student to another class, and under which rule (task 11.62, plan decision 3):
 * `any`, the Super Admin or the Academic Vice Principal of the branch, on any date and without a
 * limit; `head_tutor`, the Head Tutor on the branch's transfer dates, today or later, the same
 * grade, at most twice per student in a year; `null`, nobody.
 */
export const CLASS_MOVE_RULES = ['any', 'head_tutor'] as const;

export const classMoveRuleSchema = z.enum(CLASS_MOVE_RULES);

export type ClassMoveRule = z.infer<typeof classMoveRuleSchema>;

/** The Head Tutor moves of a student in an academic year at most (`04`, Movements). */
export const HEAD_TUTOR_MOVES_PER_YEAR = 2;
