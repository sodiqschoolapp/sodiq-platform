import { z } from 'zod';
import { correctionSchema } from './journal-correction.js';
import { cellWorkKindSchema } from './reset-entries.js';
import { PLAN_TOPIC_MAX_LENGTH, planCodeSchema } from './plans.js';
import {
  WORK_TOTAL_MAX,
  WORK_TOTAL_MIN,
  workAmountSchema,
  workTotalAmountSchema,
} from './work-amount.js';

/**
 * Classwork and homework in the journal (task 8.1, pull request #217; `07`,
 * Entering data, The total; `edge/journal`, Entering). A column is named by
 * its stored work, or, before its first write, by its plan work and the
 * lesson whose item holds it.
 */

export { WORK_TOTAL_MAX, WORK_TOTAL_MIN };

/** `edge/journal`: "at most 10 classworks and at most 10 homeworks given" (`journal_works_limit`, 0119). */
export const LESSON_WORKS_MAX = 10;

/** At most the cells of one lesson's students and works per call (6.3 decision 5, `ATTENDANCE_SAVES_MAX`). */
export const SCORES_SAVES_MAX = 600;

export const workColumnSchema = z.union([
  z.strictObject({ workId: z.uuid() }),
  z.strictObject({ planWorkId: z.uuid(), sourceLessonId: z.uuid() }),
]);

export type WorkColumn = z.infer<typeof workColumnSchema>;

export const journalWorkParamsSchema = z.object({ lessonId: z.uuid(), workId: z.uuid() });

export type JournalWorkParams = z.infer<typeof journalWorkParamsSchema>;

/** At most 100 characters (the owner, 2 December 2026, task 11.43; was 60): `journal_works_title_check`, 0208. */
export const WORK_TITLE_MAX = 100;

/** The characters of a title as PostgreSQL's `char_length` counts them (code points). */
export const workTitleLength = (title: string): number => [...title].length;

/**
 * Task 10.6: the title of a work added by hand, typed by the teacher: trimmed,
 * 1 to 100 characters (task 11.43; `07`, Entering data; `edge/journal`, "A lesson is held
 * with no plan item"). The database trims spaces, tabs and line breaks
 * (`journal_works_title_check`); the schema trims every white space first.
 */
export const workTitleSchema = z
  .string()
  .trim()
  .min(1)
  .refine((title) => workTitleLength(title) <= WORK_TITLE_MAX, {
    message: `At most ${String(WORK_TITLE_MAX)} characters`,
  });

/** A work added by hand at a lesson with no plan item: a classwork or a "homework given", named. */
export const workAddSchema = z.strictObject({
  kind: cellWorkKindSchema,
  title: workTitleSchema,
  /**
   * Task 11.27 (`edge/journal`: "in a subject with codes on, a code of at most 20 characters may
   * be added"); refused `plan_codes_off` while the subject's codes are off.
   */
  code: planCodeSchema.optional(),
  correction: correctionSchema.optional(),
});

export type WorkAdd = z.infer<typeof workAddSchema>;

/** The version a change was made on; `null` for a column with no row yet. */
const workVersionSchema = z.int().min(1).nullable();

export const workTotalSchema = z.strictObject({
  column: workColumnSchema,
  total: workTotalAmountSchema,
  version: workVersionSchema,
  /** Sent after a `total_confirm`: the change of a total with numbers. */
  confirm: z.boolean().default(false),
  /** Task 8.4: a correction with its reason. */
  correction: correctionSchema.optional(),
});

export type WorkTotal = z.input<typeof workTotalSchema>;

export const workNotHeldSchema = z.strictObject({
  column: workColumnSchema,
  notHeld: z.boolean(),
  version: workVersionSchema,
  /** Sent after a `not_held_confirm`. */
  confirm: z.boolean().default(false),
  /** Task 8.4: a correction with its reason. */
  correction: correctionSchema.optional(),
});

export type WorkNotHeld = z.input<typeof workNotHeldSchema>;

/** Task 10.6: the new title of a work added by hand, on the version it was typed on. */
export const workRenameSchema = z.strictObject({
  title: workTitleSchema,
  version: z.int().min(1),
});

export type WorkRename = z.infer<typeof workRenameSchema>;

/** Task 10.8: a work added in the journal, written into the lesson's plan item. */
export const journalPlanWorkParamsSchema = z.object({ lessonId: z.uuid(), planWorkId: z.uuid() });

export type JournalPlanWorkParams = z.infer<typeof journalPlanWorkParamsSchema>;

/**
 * Task 10.8: the rename of a work added in the journal, while its item has no topic. A plan work
 * has no version: the title the page read is sent, and a title changed since is refused
 * `work_stale` (`edge/lesson-plans`: "A save made on an older state of the same field is
 * refused").
 */
export const planWorkRenameSchema = z.strictObject({
  title: workTitleSchema,
  baseTitle: z.string(),
  /** Task 11.27: the code, on the code read (`baseCode`); left out, or equal to its base, not touched. */
  code: planCodeSchema.optional(),
  baseCode: z.string().nullable().optional(),
});

export type PlanWorkRename = z.infer<typeof planWorkRenameSchema>;

/**
 * The owner, 20 November 2026: the topic of a lesson written in the journal, into its plan item
 * (created for it when there is none), on the topic read (`baseTopic`); empty clears it.
 */
export const lessonTopicSchema = z.strictObject({
  topic: z.string().max(PLAN_TOPIC_MAX_LENGTH),
  baseTopic: z.string(),
  /** Task 11.27: the topic code, on the code read; left out, or equal to its base, not touched. */
  topicCode: planCodeSchema.optional(),
  baseTopicCode: z.string().nullable().optional(),
  correction: correctionSchema.optional(),
});

export type LessonTopic = z.infer<typeof lessonTopicSchema>;

export const lessonTopicSavedSchema = z.object({
  itemId: z.uuid(),
  topic: z.string(),
  /** Task 11.27: the topic code shown (`null` when none or off). */
  topicCode: z.string().nullable(),
});

export type LessonTopicSaved = z.infer<typeof lessonTopicSavedSchema>;

/** Task 10.8: a work added in the journal, as the plan holds it. */
export const workAddedSchema = z.object({
  planWorkId: z.uuid(),
  itemId: z.uuid(),
  kind: cellWorkKindSchema,
  title: z.string(),
  /** Task 11.27: the code shown (`null` when none or off). */
  code: z.string().nullable(),
});

export type WorkAdded = z.infer<typeof workAddedSchema>;

/** A work as stored after a change. */
export const workSavedSchema = z.object({
  id: z.uuid(),
  kind: cellWorkKindSchema,
  total: workTotalAmountSchema.nullable(),
  notHeld: z.boolean(),
  /** Task 10.6: the title typed for a work added by hand; `null` for a planned work or one added before. */
  title: z.string().nullable(),
  version: z.int().min(1),
});

export type WorkSaved = z.infer<typeof workSavedSchema>;

/** The numbers typed for works of one lesson; `score: null` clears the cell. */
export const scoresSaveSchema = z
  .strictObject({
    saves: z
      .array(
        z.strictObject({
          studentId: z.uuid(),
          column: workColumnSchema,
          /**
           * Task 11.25b, decision 5: any number from 0 to 1000 passes here; one with more than two
           * digits after the point is refused by the database (`work_amount`) as
           * `409 score_decimals` and recorded as sent (`edge/journal`, "My grade disappeared").
           */
          score: z.number().min(0).max(WORK_TOTAL_MAX).nullable(),
          /**
           * The owner, 20 November 2026: a "-" typed in the cell, "not graded" (`07`, Lesson
           * status). Only with `score: null`; a number or a clear ends it.
           */
          notGraded: z.literal(true).optional(),
          /** The version the number was typed on; `null` for a cell never saved. */
          version: z.int().min(1).nullable(),
        }),
      )
      .min(1)
      .max(SCORES_SAVES_MAX),
    /** Task 8.4: a correction with its reason. */
    correction: correctionSchema.optional(),
  })
  .superRefine((value, context) => {
    const seen = new Set<string>();
    value.saves.forEach((save, index) => {
      if (save.notGraded === true && save.score !== null) {
        context.addIssue({
          code: 'custom',
          path: ['saves', index, 'notGraded'],
          message: 'A cell is a number or "not graded", never both.',
        });
      }
      const column =
        'workId' in save.column
          ? save.column.workId
          : `${save.column.planWorkId}/${save.column.sourceLessonId}`;
      const key = `${save.studentId}/${column}`.toLowerCase();
      if (seen.has(key)) {
        context.addIssue({
          code: 'custom',
          path: ['saves', index, 'studentId'],
          message: 'A call saves each cell once.',
        });
      }
      seen.add(key);
    });
  });

export type ScoresSave = z.infer<typeof scoresSaveSchema>;

export const scoresSavedSchema = z.object({
  cells: z.array(
    z.object({
      studentId: z.uuid(),
      workId: z.uuid(),
      score: workAmountSchema.nullable(),
      /** The percent shown (`packages/calc`), `null` when the cell is empty. */
      percent: z.int().min(0).max(100).nullable(),
      /** The cell holds "not graded" (a "-"). */
      notGraded: z.boolean(),
      version: z.int().min(1),
    }),
  ),
  /** The works the save wrote first (a column with no row before). */
  works: z.array(workSavedSchema),
});

export type ScoresSaved = z.infer<typeof scoresSavedSchema>;

/**
 * Task 11.43 (the owner, 2 December 2026): a student marked absent (0) or skipped (3) in a lesson
 * gets no classwork number and no "not graded" there (`journal_cell_classwork_absent`, 0208); a
 * homework stays open. The one rule the screens draw the classwork box by, from the mark shown.
 */
export const classworkClosedFor = (mark: number | null | undefined): boolean =>
  mark === 0 || mark === 3;
