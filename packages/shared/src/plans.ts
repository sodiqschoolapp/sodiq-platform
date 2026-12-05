import { z } from 'zod';
import { schoolGradeSchema, schoolGradeTextSchema } from './grades.js';
import { schoolDateSchema } from './academic-year.js';
import { INSTRUCTION_LANGUAGES } from './settings.js';
import { subjectColourSchema } from './subjects.js';
import { leftEmpty, type RequiredWhen } from './required-when.js';

/**
 * Lesson plans and their items (task 7.1a, pull request #212; `09`, What a
 * plan contains; `edge/lesson-plans`). A plan is kept per journal and
 * quarter; its rows are the dated lessons of the quarter that are not
 * cancelled, numbered by position (edge: "The number is the position among
 * lessons that are not cancelled"); an item stands at a position of the
 * plan's queue and fills that row. The bounds are the checks of 0114.
 */

/** Task 7.3: a master of one branch, or of all branches (decision 1). */
export const PLAN_MASTER_SCOPES = ['branch', 'all'] as const;

export type PlanMasterScope = (typeof PLAN_MASTER_SCOPES)[number];

/** Decision 7: the spec bounds only the work's title. */
export const PLAN_TOPIC_MAX_LENGTH = 300;
export const PLAN_OBJECTIVES_MAX_LENGTH = 2000;
/** At most 100 characters (the owner, 2 December 2026, task 11.43; `edge/lesson-plans` said 60), used as the column title. */
export const PLAN_WORK_TITLE_MAX_LENGTH = 100;
export const PLAN_WORK_DESCRIPTION_MAX_LENGTH = 1000;
/** Build plan 7.1a: "any number of classworks and homeworks (at most 10 of each)". */
export const PLAN_WORKS_MAX = 10;
export const PLAN_LINKS_MAX = 10;
export const PLAN_LINK_MAX_LENGTH = 500;
/** `edge/lesson-plans`: "Limits: 20 MB per file, 10 files per item, a fixed list of file types". */
export const PLAN_FILES_MAX = 10;
/** 20 MB read as decimal, as the photos' 5 MB (decision 3). */
export const PLAN_FILE_MAX_BYTES = 20_000_000;
export const PLAN_FILE_NAME_MAX_LENGTH = 200;

/** The fixed list of file types (decision 3), with the extension each is saved under. */
export const PLAN_FILE_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'audio/mpeg',
  'video/mp4',
] as const;

export const planFileTypeSchema = z.enum(PLAN_FILE_TYPES);

export type PlanFileType = z.infer<typeof planFileTypeSchema>;

export const PLAN_FILE_EXTENSIONS: Readonly<Record<PlanFileType, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'audio/mpeg': 'mp3',
  'video/mp4': 'mp4',
};

/** Not blank, at most `max` characters, as the checks `length(btrim(x)) >= 1 and length(x) <= max`. */
const filledText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => value.trim().length > 0, { message: 'Fill in this field.' });

/** A web address as `lesson_plan_links_valid` takes it: `http://` or `https://`, no blank. */
export const planLinkSchema = z
  .string()
  .max(PLAN_LINK_MAX_LENGTH)
  .regex(/^https?:\/\/[^\s]+$/);

/** Task 11.27 (`09`, Codes): "A code is free text of at most 20 characters". */
export const PLAN_CODE_MAX_LENGTH = 20;

/**
 * Task 11.27: a code as typed (`09`, Codes: "spaces at either end are dropped"; decision 4: no
 * code is `null`). Trimmed, then at most 20 characters as PostgreSQL's `char_length` counts them
 * (code points; the checks of 0191); empty after trimming is `null`.
 */
export const planCodeSchema = z
  .string()
  .trim()
  .refine((code) => [...code].length <= PLAN_CODE_MAX_LENGTH, {
    message: 'At most 20 characters',
  })
  .transform((code) => (code === '' ? null : code))
  .nullable();

/**
 * Task 11.27 (decision 5): a code with the name beside it, in one text, for exports, prints and
 * the assistant: "code · name"; the name alone without a code (`09`, Codes: "Where the code is
 * empty, the name is shown alone").
 */
export const codedName = (code: string | null | undefined, name: string): string =>
  code === null || code === undefined || code === '' ? name : `${code} · ${name}`;

/** A classwork or homework as typed: `id` names a work the item already has (its identity is kept). */
export const planWorkInputSchema = z.strictObject({
  id: z.uuid().optional(),
  title: filledText(PLAN_WORK_TITLE_MAX_LENGTH),
  /**
   * Task 11.27: the work's code (`09`, Codes). Left out, or equal to its base, it is not
   * touched; a code sent while the subject's codes are off is refused `plan_codes_off`.
   */
  code: planCodeSchema.optional(),
  description: z.string().max(PLAN_WORK_DESCRIPTION_MAX_LENGTH),
});

export type PlanWorkInput = z.infer<typeof planWorkInputSchema>;

/** What the owner types into a row (`09`, What a plan contains). */
export const planItemValuesSchema = z.strictObject({
  topic: filledText(PLAN_TOPIC_MAX_LENGTH),
  /** Task 11.27: the topic code (`09`, Codes); left out or equal to its base, it is not touched. */
  topicCode: planCodeSchema.optional(),
  objectives: z.string().max(PLAN_OBJECTIVES_MAX_LENGTH),
  links: z.array(planLinkSchema).max(PLAN_LINKS_MAX),
  classworks: z.array(planWorkInputSchema).max(PLAN_WORKS_MAX),
  homeworks: z.array(planWorkInputSchema).max(PLAN_WORKS_MAX),
});

export type PlanItemValues = z.infer<typeof planItemValuesSchema>;

/** A work as the item holds it. */
export const planWorkSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  /** Task 11.27: the code shown; `null` when there is none or the subject's codes are off. */
  code: z.string().nullable(),
  description: z.string(),
});

/** Task 11.27: a work of the base; a client that never read a code leaves it out. */
const planBaseWorkSchema = planWorkSchema
  .extend({ code: z.string().nullable().optional() })
  .strict();

export type PlanWork = z.infer<typeof planWorkSchema>;

/**
 * The values a save was based on (decision 9, correction 3): every field of
 * the item as the page read it. A field whose sent value equals its base is
 * not touched by the save.
 */
export const planItemBaseSchema = z.strictObject({
  topic: z.string(),
  /** Task 11.27: the topic code as read (`null` when none was shown). */
  topicCode: z.string().nullable().optional(),
  objectives: z.string(),
  links: z.array(z.string()),
  classworks: z.array(planBaseWorkSchema),
  homeworks: z.array(planBaseWorkSchema),
});

export type PlanItemBase = z.infer<typeof planItemBaseSchema>;

/** The works of a new item have no id yet: a field the path has no use for is refused. */
const planNewWorkSchema = planWorkInputSchema.omit({ id: true });

/** What the owner types into an empty row. */
export const planNewItemValuesSchema = planItemValuesSchema.extend({
  classworks: z.array(planNewWorkSchema).max(PLAN_WORKS_MAX),
  homeworks: z.array(planNewWorkSchema).max(PLAN_WORKS_MAX),
});

export type PlanNewItemValues = z.infer<typeof planNewItemValuesSchema>;

/** A new item at an empty row. */
export const planItemCreateSchema = z.strictObject({
  quarterId: z.uuid(),
  position: z.int().min(1),
  /**
   * Task 7.1b: the lesson of the row as the client read it; refused
   * `plan_row_moved` when another lesson stands at the position now
   * (`edge/lesson-plans`: "A plan is open in two tabs while a cancellation shifts it").
   */
  lessonId: z.uuid(),
  values: planNewItemValuesSchema,
});

export type PlanItemCreate = z.infer<typeof planItemCreateSchema>;

/** A save of an item, addressed to the item (edge: "A save is addressed to the item, not to the row"). */
export const planItemSaveSchema = z.strictObject({
  base: planItemBaseSchema,
  values: planItemValuesSchema,
});

export type PlanItemSave = z.infer<typeof planItemSaveSchema>;

export const planFileSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: planFileTypeSchema,
  bytes: z.int().min(1),
});

export type PlanFile = z.infer<typeof planFileSchema>;

/**
 * Task 10.8: a file of an item as staff read it: the work it belongs to, or `null` for the
 * item's "Materials" (`09`: "files for staff only"; never shown to students or parents).
 */
export const planItemFileSchema = planFileSchema.extend({ workId: z.uuid().nullable() });

export type PlanItemFile = z.infer<typeof planItemFileSchema>;

export const planItemSchema = z.object({
  id: z.uuid(),
  position: z.int().min(1),
  topic: z.string(),
  /** Task 11.27: the topic code shown; `null` when there is none or the subject's codes are off. */
  topicCode: z.string().nullable(),
  objectives: z.string(),
  links: z.array(z.string()),
  classworks: z.array(planWorkSchema),
  homeworks: z.array(planWorkSchema),
  files: z.array(planItemFileSchema),
  /**
   * Task 10.8: the works of the item added in the journal at a lesson with no plan item
   * (`09`, In the journal: "marked in the plan's history as added in the journal").
   */
  addedInJournal: z.array(z.uuid()),
  /**
   * Task 7.1b: the date of the started lesson this item was moved back from
   * (`edge/lesson-plans`: "with a \"moved from [date]\" mark"), else `null`.
   */
  movedFrom: schoolDateSchema.nullable(),
  /**
   * Task 7.1c, decision 16: the plan the item was copied from (a copy or a
   * separation), whose history holds its earlier changes; `null` for an item
   * written here.
   */
  copiedFrom: z.object({ journalId: z.uuid(), quarterId: z.uuid() }).nullable(),
  /**
   * Task 7.2: the item of a lesson already held was changed through a request
   * (`09`: "it carries an \"edited after the lesson\" mark").
   */
  editedAfterLesson: z.boolean(),
  /**
   * Task 8.8: the date of the lesson whose "topic not delivered" put this copy into "not
   * covered" (`edge/lesson-plans`, "A substitute supervises the class"), else `null`.
   */
  notDeliveredFrom: schoolDateSchema.nullable(),
});

export type PlanItem = z.infer<typeof planItemSchema>;

/** A row of the plan: a dated lesson not cancelled, with the item it holds. */
export const planRowSchema = z.object({
  /** The position among the quarter's lessons not cancelled, from 1. */
  number: z.int().min(1),
  lessonId: z.uuid(),
  date: schoolDateSchema,
  /** Clock minutes of the day in branch time. */
  start: z.int().min(0),
  end: z.int().min(1),
  slot: z.int().min(1).nullable(),
  /** `edge/00-definitions`, Held lesson, as the journal reads it. */
  held: z.boolean(),
  /** Task 8.8: "topic not delivered" set on the row's lesson in the journal. */
  notDelivered: z.boolean(),
  /** Task 8.8: the homeworks of the row's item marked "not given" at its lesson. */
  notGiven: z.array(z.uuid()),
  /** Task 7.2: the lesson's start has passed (the fixed part; a held row takes only Text). */
  started: z.boolean(),
  /** Task 7.2: what the reader may write on this row now (the window or an open period). */
  open: z.enum(['none', 'text', 'all']),
  item: planItemSchema.nullable(),
});

export type PlanRow = z.infer<typeof planRowSchema>;

/**
 * Task 8.8 (decision 11; `edge/lesson-plans`: "Each subject can have a minimum number of
 * classworks and homeworks per quarter ... Falling below it is a warning at the end of the
 * window"): the works a plan holds against its subject's minimum, once the window has ended.
 */
export const planMinimumMarkSchema = z.object({
  classworks: z.int().min(0),
  homeworks: z.int().min(0),
  minimumClassworks: z.int().min(0),
  minimumHomeworks: z.int().min(0),
});

export type PlanMinimumMark = z.infer<typeof planMinimumMarkSchema>;

export const planUnitSchema = z.object({
  kind: z.enum(['class', 'group']),
  id: z.uuid(),
  name: z.string(),
});

export const planSubjectSchema = z.object({
  id: z.uuid(),
  names: z.object({ uz: z.string(), ru: z.string(), en: z.string() }),
  colour: subjectColourSchema,
});

export const planQuarterSchema = z.object({
  id: z.uuid(),
  number: z.int().min(1).max(4),
  startDate: schoolDateSchema,
  endDate: schoolDateSchema,
});

/**
 * Why the system prepared an edit request (task 7.1b, decision 4; `09`,
 * "Requests prepared by the system": items not covered, empty rows after
 * lessons were added, a new teacher taking over; `edge/lesson-plans`: an
 * item moved back from a lesson cancelled after its date).
 */
export const PLAN_REQUEST_CAUSES = [
  'not_covered',
  'rows_added',
  'moved_back',
  'owner_changed',
  /** Task 7.2: a journal made after its quarter's window ended (`edge`: "a subject is added mid-quarter"). */
  'journal_added',
  /** Task 7.2: the plan was incomplete when the window ended (`edge`: "a request is prepared for every incomplete plan"). */
  'window_end',
] as const;

export const planRequestCauseSchema = z.enum(PLAN_REQUEST_CAUSES);

export type PlanRequestCause = z.infer<typeof planRequestCauseSchema>;

/** Task 7.2: where the window of a quarter stands for an owner. */
export const PLAN_WINDOW_STATES = ['not_opened', 'before', 'open', 'ended'] as const;

export type PlanWindowState = (typeof PLAN_WINDOW_STATES)[number];

/**
 * Task 7.2: `edge/lesson-plans`: "Such plans show \"window not opened\", not
 * \"overdue\""; `edge/timetable`: "the plan window lists it as \"vacancy\", not
 * as overdue against anyone".
 */
export const PLAN_FLAGS = ['overdue', 'window_not_opened', 'vacancy'] as const;

export type PlanFlag = (typeof PLAN_FLAGS)[number];

export const planParamsSchema = z.object({ journalId: z.uuid() });

export type PlanParams = z.infer<typeof planParamsSchema>;

/** Without a quarter: the quarter of today, or the nearest one of the year. */
export const planQuerySchema = z.strictObject({ quarterId: z.uuid().optional() });

export type PlanQuery = z.infer<typeof planQuerySchema>;

/**
 * Task 9.2d (`edge/lesson-plans`, "Items are still 'not covered' at the end of the quarter":
 * "Each item gets one outcome: merged into a lesson, carried, or dropped with a reason; only the
 * approver can drop"). An outcome is kept per journal and quarter and never changed.
 */
export const PLAN_OUTCOME_KINDS = ['merged', 'carried', 'dropped'] as const;

export const planOutcomeKindSchema = z.enum(PLAN_OUTCOME_KINDS);

export type PlanOutcomeKind = z.infer<typeof planOutcomeKindSchema>;

export const PLAN_DROP_REASON_MAX_LENGTH = 500;

/** Task 9.2d: an item of the "carried in" tray: no row yet, so no position. */
export const planTrayItemSchema = planItemSchema.omit({ position: true });

export type PlanTrayItem = z.infer<typeof planTrayItemSchema>;

export const planOutcomeSchema = z.object({
  id: z.uuid(),
  itemId: z.uuid(),
  topic: z.string(),
  /** Task 11.27: the topic code shown (`null` when none or off). */
  topicCode: z.string().nullable(),
  kind: planOutcomeKindSchema,
  /** The date of the row merged into (`edge`: "History and requests refer to dates"). */
  targetDate: schoolDateSchema.nullable(),
  reason: z.string(),
  /** Carried by the close (`edge`: "Items unresolved at closing are carried automatically"). */
  automatic: z.boolean(),
  decidedBy: z.string().nullable(),
  decidedAt: z.iso.datetime({ offset: true }),
});

export type PlanOutcome = z.infer<typeof planOutcomeSchema>;

export const planSchema = z.object({
  journalId: z.uuid(),
  unit: planUnitSchema,
  subject: planSubjectSchema,
  /** Task 11.27: the subject's codes switch (`09`, Codes); the code fields show only when on. */
  codesOn: z.boolean(),
  quarters: z.array(planQuarterSchema),
  quarterId: z.uuid(),
  /** The owner's name on the quarter's reference date; `null` under a vacancy with no acting teacher. */
  owner: z.string().nullable(),
  /** Task 7.2: the staff record of that owner, for an extension of the window. */
  ownerStaffId: z.uuid().nullable(),
  /** The reader owns the plan and the year is open. */
  canEdit: z.boolean(),
  closed: z.boolean(),
  rows: z.array(planRowSchema),
  /** Task 7.1b: the items past the last row, attached to no lesson ("not covered"). */
  notCovered: z.array(planItemSchema),
  /**
   * Task 9.2d: the items carried in from the quarter before, waiting for a row (`edge`:
   * "Carried items wait in a 'carried in' tray on the next quarter's plan"); they count as
   * not covered of this quarter.
   */
  carriedIn: z.array(planTrayItemSchema),
  /** Task 9.2d: the outcomes of this journal's not-covered items in the quarter, oldest first. */
  outcomes: z.array(planOutcomeSchema),
  /** Task 9.2d: the reader is the approver of the owner's requests and may drop. */
  canDrop: z.boolean(),
  /** Task 9.2d: the last quarter of the year, or the next one is closed: no carry. */
  carryClosed: z.boolean(),
  /**
   * Task 7.1b: the edit request the system prepared; task 7.2: `id` is
   * `null` for the request worked out at the window's end and not stored yet.
   */
  request: z
    .object({
      id: z.uuid().nullable(),
      fromDate: schoolDateSchema.nullable(),
      /** The started rows with no topic, for Text (review correction 2). */
      lessons: z.array(z.object({ lessonId: z.uuid(), date: schoolDateSchema })),
      causes: z.array(
        z.object({
          kind: planRequestCauseSchema,
          onDate: schoolDateSchema,
          items: z.int().min(0),
        }),
      ),
    })
    .nullable(),
  /** Task 7.2: the window of the quarter for the plan's owner. */
  window: z.object({
    state: z.enum(PLAN_WINDOW_STATES),
    startDate: schoolDateSchema.nullable(),
    /** The last day in force for the owner (an extension included). */
    endDate: schoolDateSchema.nullable(),
    /**
     * The branch switched its plan windows off (the owner, 20 November 2026): the plan is open
     * at any time (`state` "open", no dates), and no request is asked or prepared.
     */
    off: z.boolean(),
  }),
  /** Task 7.2: overdue, window not opened, or vacancy; `null` otherwise. */
  flag: z.enum(PLAN_FLAGS).nullable(),
  /** Task 8.8: below the subject's minimum works once the window has ended. */
  belowMinimum: planMinimumMarkSchema.nullable(),
  /** Task 7.2: the requests of this plan and journal not prepared, newest first. */
  requests: z.array(z.lazy(() => planRequestSchema)),
  /**
   * Task 7.1c: the other classes or groups of a shared plan and where each
   * stands (`09`: "The plan screen shows where each class is"): its next
   * lesson not yet held, with the item there, and its items not covered.
   */
  sharedWith: z.array(
    z.object({
      journalId: z.uuid(),
      unit: planUnitSchema,
      next: z
        .object({
          number: z.int().min(1),
          date: schoolDateSchema,
          topic: z.string().nullable(),
          /** Task 11.27: the topic code shown (`null` when none or off). */
          topicCode: z.string().nullable(),
        })
        .nullable(),
      notCovered: z.int().min(0),
    }),
  ),
  /**
   * Task 7.3: the master the plan was copied from (`09`, "Master updated"):
   * `updated` when the comparison has a row that can be taken.
   */
  master: z
    .object({
      id: z.uuid(),
      name: z.string(),
      scope: z.enum(PLAN_MASTER_SCOPES),
      updated: z.boolean(),
    })
    .nullable(),
  /** Task 7.1c: the reader's own journals that may join this plan (same subject, kind, grades and language). */
  shareCandidates: z.array(z.object({ journalId: z.uuid(), unit: planUnitSchema })),
});

export type Plan = z.infer<typeof planSchema>;

/** Task 7.1c: one more journal joins the plan of the path's journal. */
export const planShareSchema = z.strictObject({
  quarterId: z.uuid(),
  journalId: z.uuid(),
});

export type PlanShare = z.infer<typeof planShareSchema>;

/** Task 7.1c: the path's journal leaves its shared plan with a copy of the items. */
export const planSeparateSchema = z.strictObject({ quarterId: z.uuid() });

export type PlanSeparate = z.infer<typeof planSeparateSchema>;

/**
 * Task 7.1c: the items of another plan copied into an empty plan (`09`: "A
 * plan can be copied from another class, from another teacher of the same
 * subject and grade, or from last year"); `remaining` copies only the items
 * of lessons not yet held (`edge/lesson-plans`: "Only its remaining items are
 * attached").
 */
export const PLAN_COPY_PARTS = ['all', 'remaining'] as const;

export const planCopySchema = z.union([
  z.strictObject({
    quarterId: z.uuid(),
    source: z.strictObject({ journalId: z.uuid(), quarterId: z.uuid() }),
    part: z.enum(PLAN_COPY_PARTS),
  }),
  /**
   * Task 7.3: a copy of a master (`09`: "A teacher creates a plan as a copy
   * of the master. Its items fill the rows of the class in order"); a master
   * has no held part, so `part` is refused here.
   */
  z.strictObject({
    quarterId: z.uuid(),
    source: z.strictObject({ masterId: z.uuid() }),
  }),
]);

export type PlanCopy = z.infer<typeof planCopySchema>;

/** The state of a plan in a quarter (`09`: "A plan is complete when every lesson of the quarter has a topic"). */
export const PLAN_STATES = ['not_started', 'incomplete', 'complete', 'no_lessons'] as const;

export type PlanState = (typeof PLAN_STATES)[number];

export const planListQuerySchema = z.strictObject({ yearId: z.uuid().optional() });

export type PlanListQuery = z.infer<typeof planListQuerySchema>;

export const planListSchema = z.object({
  years: z.array(
    z.object({
      id: z.uuid(),
      startDate: schoolDateSchema,
      endDate: schoolDateSchema,
      closed: z.boolean(),
    }),
  ),
  yearId: z.uuid().nullable(),
  quarters: z.array(planQuarterSchema),
  plans: z.array(
    z.object({
      journalId: z.uuid(),
      unit: planUnitSchema,
      subject: planSubjectSchema,
      /**
       * In the order of `quarters`. `null`: the reader may not read the plan of that quarter (a
       * teacher reads own plans only, the owner, 5 December 2026: a quarter whose journal another
       * teacher owns on every day of it).
       */
      quarters: z.array(
        z
          .object({
            quarterId: z.uuid(),
            state: z.enum(PLAN_STATES),
            rows: z.int().min(0),
            /** Rows without a topic. */
            empty: z.int().min(0),
            /** Task 7.2. */
            flag: z.enum(PLAN_FLAGS).nullable(),
            /** Task 7.3: the plan's master has changes the plan can take (`09`: "master updated"). */
            masterUpdated: z.boolean(),
            /** Task 8.8: below the subject's minimum works once the window has ended. */
            belowMinimum: planMinimumMarkSchema.nullable(),
          })
          .nullable(),
      ),
    }),
  ),
});

export type PlanList = z.infer<typeof planListSchema>;

export const planItemParamsSchema = z.object({ itemId: z.uuid() });

export type PlanItemParams = z.infer<typeof planItemParamsSchema>;

export const planFileParamsSchema = z.object({ fileId: z.uuid() });

export type PlanFileParams = z.infer<typeof planFileParamsSchema>;

/** The file's name travels in the query: the body is the file itself. */
export const planFileUploadQuerySchema = z.strictObject({
  name: filledText(PLAN_FILE_NAME_MAX_LENGTH),
  /** Task 10.8: the classwork or homework the file belongs to; none for the item's materials. */
  workId: z.uuid().optional(),
});

export type PlanFileUploadQuery = z.infer<typeof planFileUploadQuerySchema>;

/** Task 7.1b: the item of one lesson (a reader of the plan, or the substitute of that lesson). */
export const planLessonParamsSchema = z.object({ lessonId: z.uuid() });

export type PlanLessonParams = z.infer<typeof planLessonParamsSchema>;

export const planLessonItemSchema = z.object({
  lessonId: z.uuid(),
  journalId: z.uuid(),
  date: schoolDateSchema,
  /** The row number of the lesson; `null` for a cancelled lesson. */
  number: z.int().min(1).nullable(),
  subject: planSubjectSchema,
  unit: planUnitSchema,
  /** Task 11.27: the subject's codes switch (`09`, Codes). */
  codesOn: z.boolean(),
  item: planItemSchema.nullable(),
});

export type PlanLessonItem = z.infer<typeof planLessonItemSchema>;

/**
 * Task 7.1b: what a timetable change does to one plan, shown by the impact
 * previews (`edge/lesson-plans`: "The impact preview shows, per plan, items
 * that no longer fit and rows left empty").
 */
export const planImpactSchema = z.object({
  journalId: z.uuid(),
  unit: z.string(),
  subject: planSubjectSchema,
  quarter: z.int().min(1).max(4),
  /** The items moved to another lesson. */
  moved: z.int().min(0),
  /** The topics of the items that no longer fit ("not covered"); task 11.27: "code · topic" with a code shown. */
  notFitting: z.array(z.string()),
  /** The rows not started that hold no item after the change. */
  emptyRows: z.int().min(0),
});

export type PlanImpact = z.infer<typeof planImpactSchema>;

// ---------------------------------------------------------------------------
// Task 7.2: the plan window and edit requests (pull request #215).

/** The windows of a year (`09`, The plan window). */
export const planWindowsQuerySchema = z.strictObject({ yearId: z.uuid().optional() });

export type PlanWindowsQuery = z.infer<typeof planWindowsQuerySchema>;

export const planWindowsSchema = z.object({
  yearId: z.uuid().nullable(),
  /** The reader may open, change and extend (the Academic Vice Principal, the Super Admin). */
  canEdit: z.boolean(),
  /** The branch switched its plan windows off (Settings): the windows below are kept, not used. */
  off: z.boolean(),
  quarters: z.array(
    z.object({
      quarter: planQuarterSchema,
      /**
       * Task 5.19 (`09`, The plan window): every school day of the quarter from the start of
       * the branch's first published version of the year lies in a published version, and the
       * quarter has a school day from that start on.
       */
      published: z.boolean(),
      /**
       * Task 5.19 (`edge/lesson-plans`): the first school day the timetable covers, when it is
       * later than the quarter's first school day (the first version starts inside the
       * quarter); `null` otherwise.
       */
      coveredFrom: schoolDateSchema.nullable(),
      window: z
        .object({
          startDate: schoolDateSchema,
          endDate: schoolDateSchema,
          state: z.enum(PLAN_WINDOW_STATES),
          extensions: z.array(
            z.object({ staffId: z.uuid(), name: z.string(), endDate: schoolDateSchema }),
          ),
        })
        .nullable(),
    }),
  ),
});

export type PlanWindows = z.infer<typeof planWindowsSchema>;

export const planWindowParamsSchema = z.object({ quarterId: z.uuid() });

export type PlanWindowParams = z.infer<typeof planWindowParamsSchema>;

/**
 * Open a window or move its dates (`edge`: "If it ends after the quarter's
 * first lesson, the system shows how many lessons will be held without a
 * plan and asks for confirmation").
 */
export const planWindowSaveSchema = z.strictObject({
  startDate: schoolDateSchema,
  endDate: schoolDateSchema,
  confirm: z.boolean().optional(),
});

export type PlanWindowSave = z.infer<typeof planWindowSaveSchema>;

/** `09`: "The Academic Vice Principal can extend the window for one teacher". */
export const planWindowExtendSchema = z.strictObject({
  staffId: z.uuid(),
  endDate: schoolDateSchema,
});

export type PlanWindowExtend = z.infer<typeof planWindowExtendSchema>;

export const PLAN_REQUEST_KINDS = ['text', 'replan', 'extension'] as const;

export const PLAN_REQUEST_STATUSES = ['prepared', 'sent', 'approved', 'refused', 'void'] as const;

export const PLAN_REQUEST_REASON_MAX_LENGTH = 1000;

/** `edge`: "The days are school days, from 1 to 10." */
export const PLAN_REQUEST_DAYS_MIN = 1;
export const PLAN_REQUEST_DAYS_MAX = 10;

const reasonSchema = z.string().max(PLAN_REQUEST_REASON_MAX_LENGTH);

const requiredReasonSchema = reasonSchema.refine((value) => value.trim().length > 0, {
  message: 'A reason is required.',
});

export const planRequestSchema = z.object({
  id: z.uuid(),
  journalId: z.uuid(),
  quarterId: z.uuid(),
  quarter: z.int().min(1).max(4),
  unit: planUnitSchema,
  subject: planSubjectSchema,
  /** The plan's owner now; `null` under a vacancy with nobody acting. */
  owner: z.string().nullable(),
  kind: z.enum(PLAN_REQUEST_KINDS),
  status: z.enum(PLAN_REQUEST_STATUSES),
  fromDate: schoolDateSchema.nullable(),
  lessons: z.array(
    z.object({
      lessonId: z.uuid(),
      date: schoolDateSchema,
      approved: z.boolean(),
      untickReason: z.string(),
    }),
  ),
  reason: z.string(),
  causes: z.array(
    z.object({
      kind: planRequestCauseSchema,
      onDate: schoolDateSchema,
      items: z.int().min(0),
      eventId: z.uuid(),
    }),
  ),
  sentAt: z.iso.datetime({ offset: true }).nullable(),
  decidedBy: z.string().nullable(),
  decidedAt: z.iso.datetime({ offset: true }).nullable(),
  decisionReason: z.string(),
  days: z.int().min(1).max(10).nullable(),
  openUntil: z.iso.datetime({ offset: true }).nullable(),
  /** The period is open now. */
  open: z.boolean(),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
  /** School days a sent request has waited (`edge`: "one unanswered for 2 school days is highlighted"). */
  waitingDays: z.int().min(0),
  late: z.boolean(),
  /** The reader may decide it now. */
  canDecide: z.boolean(),
});

export type PlanRequest = z.infer<typeof planRequestSchema>;

export const PLAN_REQUEST_VIEWS = ['mine', 'deciding'] as const;

export const planRequestsQuerySchema = z.strictObject({
  view: z.enum(PLAN_REQUEST_VIEWS),
  yearId: z.uuid().optional(),
});

export type PlanRequestsQuery = z.infer<typeof planRequestsQuerySchema>;

export const planRequestsSchema = z.object({
  requests: z.array(planRequestSchema),
  /** The events of the waiting requests the reader may decide (`09`, Approving together). */
  events: z.array(
    z.object({
      eventId: z.uuid(),
      at: z.iso.datetime({ offset: true }),
      requests: z.int().min(1),
      subjects: z.array(planSubjectSchema),
    }),
  ),
});

export type PlanRequests = z.infer<typeof planRequestsSchema>;

/** `09`: "The teacher sends an edit request: which lessons, and the reason." */
export const planRequestCreateSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('text'),
    quarterId: z.uuid(),
    lessonIds: z.array(z.uuid()).min(1).max(200),
    reason: requiredReasonSchema,
  }),
  z.strictObject({
    kind: z.literal('replan'),
    quarterId: z.uuid(),
    fromLessonId: z.uuid(),
    reason: requiredReasonSchema,
  }),
]);

export type PlanRequestCreate = z.infer<typeof planRequestCreateSchema>;

export const planRequestParamsSchema = z.object({ requestId: z.uuid() });

export type PlanRequestParams = z.infer<typeof planRequestParamsSchema>;

/** A prepared request sent as it is ("The teacher only sends it"), with an optional note. */
export const planRequestSendSchema = z.strictObject({ reason: reasonSchema.optional() });

export type PlanRequestSend = z.infer<typeof planRequestSendSchema>;

/**
 * `edge`: "The days are school days, from 1 to 10. The approver can untick
 * lessons, giving a reason. A refusal changes nothing and the teacher may ask
 * again." Unticking a Re-plan is a later first lesson (review decision 10).
 */
export const planRequestDecisionSchema = z.discriminatedUnion('decision', [
  z.strictObject({
    decision: z.literal('approve'),
    days: z.int().min(PLAN_REQUEST_DAYS_MIN).max(PLAN_REQUEST_DAYS_MAX),
    untick: z
      .array(z.strictObject({ lessonId: z.uuid(), reason: requiredReasonSchema }))
      .max(200)
      .optional(),
    later: z.strictObject({ fromLessonId: z.uuid(), reason: requiredReasonSchema }).optional(),
  }),
  z.strictObject({ decision: z.literal('refuse'), reason: requiredReasonSchema }),
]);

export type PlanRequestDecision = z.infer<typeof planRequestDecisionSchema>;

/**
 * What a decision requires only in some states (task 11.18): one reason, given
 * for a refusal, for the lessons unticked and for a later first lesson; a form
 * types it once as `reason`.
 */
export const planRequestDecisionRequiredWhen: RequiredWhen = {
  reason: (values) =>
    values.decision === 'refuse' ||
    (Array.isArray(values.untick) && values.untick.length > 0) ||
    !leftEmpty(values.later),
};

/** The request worked out at the window's end, stored by the owner's send. */
export const planPreparedSendSchema = z.strictObject({
  quarterId: z.uuid(),
  reason: reasonSchema.optional(),
});

export type PlanPreparedSend = z.infer<typeof planPreparedSendSchema>;

/** The same request stored and decided by an approver ("can approve it without waiting"). */
export const planPreparedDecisionSchema = z.strictObject({
  quarterId: z.uuid(),
  decision: planRequestDecisionSchema,
});

export type PlanPreparedDecision = z.infer<typeof planPreparedDecisionSchema>;

/** `09`, Approving together: "approve all requests caused by one event ... and set the number of days once". */
export const planEventDecisionSchema = z.strictObject({
  eventId: z.uuid(),
  subjectId: z.uuid().optional(),
  days: z.int().min(PLAN_REQUEST_DAYS_MIN).max(PLAN_REQUEST_DAYS_MAX),
});

export type PlanEventDecision = z.infer<typeof planEventDecisionSchema>;

export const planEventDecidedSchema = z.object({
  approved: z.array(z.uuid()),
  /** The waiting requests of the event the reader may not decide: their own, or of a closed quarter. */
  skipped: z.array(z.uuid()),
  /**
   * The waiting requests of the event the reader does not oversee (another
   * subject), counted and not named: `02`, a Head Teacher's scope is "own
   * subjects in own branch" (review of the code of task 7.2, round 1).
   */
  others: z.int().min(0),
});

export type PlanEventDecided = z.infer<typeof planEventDecidedSchema>;

/**
 * The queue edit (review decision 6; `edge`: "Re-plan ... allows insert,
 * delete, merge and reorder"): the order of the items from the first row not
 * started, `null` for an empty row; an item left out is cleared. `base` is
 * the order as the page read it.
 */
export const planQueueSchema = z.strictObject({
  quarterId: z.uuid(),
  base: z.array(z.uuid().nullable()).max(400),
  order: z.array(z.uuid().nullable()).max(400),
});

export type PlanQueue = z.infer<typeof planQueueSchema>;

/** Task 9.2d: the path of an outcome: a not-covered or tray item of the journal. */
export const planOutcomeParamsSchema = z.object({ journalId: z.uuid(), itemId: z.uuid() });

export type PlanOutcomeParams = z.infer<typeof planOutcomeParamsSchema>;

/**
 * Task 9.2d: merged into the row `position` of the quarter (the lesson named, as an item create
 * names it): an empty row takes the item, a row with an item takes its content.
 */
export const planMergeSchema = z.strictObject({
  quarterId: z.uuid(),
  position: z.int().min(1),
  lessonId: z.uuid(),
  /**
   * The row's item as it was read, `null` for an empty row (`edge/lesson-plans`: "A save made on an
   * older state of the same field is refused and both values are shown").
   */
  base: z
    .strictObject({ topic: z.string(), objectives: z.string(), links: z.array(z.string()) })
    .nullable(),
});

export type PlanMerge = z.infer<typeof planMergeSchema>;

/** Task 9.2d: carried into the next quarter's "carried in" tray. */
export const planCarrySchema = z.strictObject({ quarterId: z.uuid() });

export type PlanCarry = z.infer<typeof planCarrySchema>;

/** Task 9.2d: dropped with a reason, by the approver only. */
export const planDropSchema = z.strictObject({
  quarterId: z.uuid(),
  reason: filledText(PLAN_DROP_REASON_MAX_LENGTH),
});

export type PlanDrop = z.infer<typeof planDropSchema>;

/** Task 9.2d: a tray item put at row `position`; the later items of the journal move one step. */
export const planPlaceSchema = z.strictObject({
  quarterId: z.uuid(),
  position: z.int().min(1),
  lessonId: z.uuid(),
});

export type PlanPlace = z.infer<typeof planPlaceSchema>;

/**
 * Master plans (task 7.3, pull request #216; `09`, Master plans: "the same
 * list of topics, classwork and homework, in order, but with no dates").
 * A master is of a branch, or of all branches (`all`, the Senior Head
 * Teacher's: `02`, "Can keep a master plan for all branches"; decision 1).
 * It belongs to an academic year by its start year and to a quarter by its
 * number (decision 4). Every write carries the master's `revision` and is
 * refused `plan_master_stale` when it moved (decision 9).
 */
export const PLAN_MASTER_NAME_MAX_LENGTH = 60;

const gradeText = schoolGradeTextSchema;

const quarterText = z.string().regex(/^[1-4]$/);

/** The masters of the branch's year: by year (the current one when left out), subject, grade and quarter, or those that fit one plan. */
export const planMastersQuerySchema = z.strictObject({
  yearId: z.uuid().optional(),
  subjectId: z.uuid().optional(),
  grade: gradeText.optional(),
  quarter: quarterText.optional(),
  /** The masters a plan may be copied from (subject, a grade of its unit, its language, year and quarter). */
  journalId: z.uuid().optional(),
  quarterId: z.uuid().optional(),
});

export type PlanMastersQuery = z.infer<typeof planMastersQuerySchema>;

const planMasterSubjectSchema = z.object({
  id: z.uuid(),
  names: z.object({ uz: z.string(), ru: z.string(), en: z.string() }),
  colour: subjectColourSchema,
});

export const planMasterSummarySchema = z.object({
  id: z.uuid(),
  scope: z.enum(PLAN_MASTER_SCOPES),
  subject: planMasterSubjectSchema,
  grade: schoolGradeSchema,
  language: z.enum(INSTRUCTION_LANGUAGES),
  startYear: z.int(),
  quarter: z.int().min(1).max(4),
  name: z.string(),
  items: z.int().min(0),
  archived: z.boolean(),
  /** The reader keeps this master now (decision 3). */
  canEdit: z.boolean(),
});

export type PlanMasterSummary = z.infer<typeof planMasterSummarySchema>;

export const planMastersSchema = z.object({
  years: z.array(
    z.object({ id: z.uuid(), startDate: schoolDateSchema, endDate: schoolDateSchema }),
  ),
  yearId: z.uuid().nullable(),
  masters: z.array(planMasterSummarySchema),
  /** The subjects whose masters the reader may create, with their grades and the scopes (decision 3). */
  keeps: z.array(
    z.object({
      subject: planMasterSubjectSchema,
      grades: z.array(schoolGradeSchema),
      scopes: z.array(z.enum(PLAN_MASTER_SCOPES)),
    }),
  ),
});

export type PlanMasters = z.infer<typeof planMastersSchema>;

export const planMasterParamsSchema = z.object({ masterId: z.uuid() });

export type PlanMasterParams = z.infer<typeof planMasterParamsSchema>;

export const planMasterItemParamsSchema = z.object({ masterId: z.uuid(), itemId: z.uuid() });

export type PlanMasterItemParams = z.infer<typeof planMasterItemParamsSchema>;

export const planMasterCreateSchema = z.strictObject({
  yearId: z.uuid(),
  quarter: z.int().min(1).max(4),
  subjectId: z.uuid(),
  grade: schoolGradeSchema,
  language: z.enum(INSTRUCTION_LANGUAGES),
  name: filledText(PLAN_MASTER_NAME_MAX_LENGTH),
  scope: z.enum(PLAN_MASTER_SCOPES),
});

export type PlanMasterCreate = z.infer<typeof planMasterCreateSchema>;

/** The master's revision as the page read it (decision 9). */
export const planMasterRevisionSchema = z.strictObject({ revision: z.int().min(0) });

export type PlanMasterRevision = z.infer<typeof planMasterRevisionSchema>;

export const planMasterRenameSchema = z.strictObject({
  revision: z.int().min(0),
  name: filledText(PLAN_MASTER_NAME_MAX_LENGTH),
});

export type PlanMasterRename = z.infer<typeof planMasterRenameSchema>;

export const planMasterItemCreateSchema = z.strictObject({
  revision: z.int().min(0),
  /** The place in the master's order, from 1; the items from there move one step. */
  position: z.int().min(1),
  values: planNewItemValuesSchema,
});

export type PlanMasterItemCreate = z.infer<typeof planMasterItemCreateSchema>;

/**
 * The works of a master item are replaced as a whole. Task 11.27 (plan review 1): a work may name
 * the stored work it was read as (`id`), so that its code is kept while the subject's codes are
 * off and the code is not sent.
 */
export const planMasterItemSaveSchema = z.strictObject({
  revision: z.int().min(0),
  values: planItemValuesSchema,
});

export type PlanMasterItemSave = z.infer<typeof planMasterItemSaveSchema>;

/** The whole order of the master's items. */
export const planMasterOrderSchema = z.strictObject({
  revision: z.int().min(0),
  order: z.array(z.uuid()).max(400),
});

export type PlanMasterOrder = z.infer<typeof planMasterOrderSchema>;

export const planMasterItemSchema = z.object({
  id: z.uuid(),
  position: z.int().min(1),
  topic: z.string(),
  /** Task 11.27: the topic code shown; `null` when none or the subject's codes are off. */
  topicCode: z.string().nullable(),
  objectives: z.string(),
  links: z.array(z.string()),
  classworks: z.array(planWorkSchema),
  homeworks: z.array(planWorkSchema),
});

export type PlanMasterItem = z.infer<typeof planMasterItemSchema>;

export const planMasterSchema = planMasterSummarySchema.extend({
  revision: z.int().min(0),
  /** Task 11.27: the subject's codes switch (`09`, Codes). */
  codesOn: z.boolean(),
  masterItems: z.array(planMasterItemSchema),
});

export type PlanMaster = z.infer<typeof planMasterSchema>;

/** The content of an item as the comparison shows it. */
export const planMasterContentSchema = z.object({
  topic: z.string(),
  /** Task 11.27: the codes shown (`09`, Codes: "part of 'master updated'"); `null` when none or off. */
  topicCode: z.string().nullable(),
  objectives: z.string(),
  links: z.array(z.string()),
  classworks: z.array(
    z.object({ title: z.string(), code: z.string().nullable(), description: z.string() }),
  ),
  homeworks: z.array(
    z.object({ title: z.string(), code: z.string().nullable(), description: z.string() }),
  ),
});

export type PlanMasterContent = z.infer<typeof planMasterContentSchema>;

export const PLAN_MASTER_CHANGES = ['changed', 'added', 'removed'] as const;

export type PlanMasterChange = (typeof PLAN_MASTER_CHANGES)[number];

/**
 * The "master updated" comparison (decision 5; `edge`: "Items are matched by
 * identity, not by position"): one row per master item changed, added or
 * removed since the revision the plan copied, taken or kept; a row whose plan
 * item is on a started row is shown and not taken.
 */
export const planMasterCompareSchema = z.object({
  master: z.object({
    id: z.uuid(),
    name: z.string(),
    scope: z.enum(PLAN_MASTER_SCOPES),
    revision: z.int().min(0),
    archived: z.boolean(),
  }),
  rows: z.array(
    z.object({
      change: z.enum(PLAN_MASTER_CHANGES),
      masterItemId: z.uuid(),
      master: planMasterContentSchema.nullable(),
      plan: planMasterContentSchema.extend({ itemId: z.uuid() }).nullable(),
      /** The plan's item is on a lesson already held: not taken. */
      held: z.boolean(),
    }),
  ),
});

export type PlanMasterCompare = z.infer<typeof planMasterCompareSchema>;

export const planMasterCompareQuerySchema = z.strictObject({ quarterId: z.uuid() });

export type PlanMasterCompareQuery = z.infer<typeof planMasterCompareQuerySchema>;

/** Take the master's changes, or keep the plan as it is (decision 6). */
export const planMasterTakeSchema = z.strictObject({
  quarterId: z.uuid(),
  revision: z.int().min(0),
});

export type PlanMasterTake = z.infer<typeof planMasterTakeSchema>;

/** The parallel classes (`09`, Master plans, "Parallel classes"; decision 13). */
export const planParallelQuerySchema = z.strictObject({
  subjectId: z.uuid(),
  grade: gradeText,
  quarterId: z.uuid(),
});

export type PlanParallelQuery = z.infer<typeof planParallelQuerySchema>;

const planParallelRowSchema = z.object({
  number: z.int().min(1),
  date: schoolDateSchema,
  topic: z.string().nullable(),
  /** Task 11.27: the topic code shown (`null` when none or off). */
  topicCode: z.string().nullable(),
});

export const planParallelSchema = z.object({
  units: z.array(
    z.object({
      journalId: z.uuid(),
      unit: planUnitSchema,
      grades: z.array(schoolGradeSchema),
      rows: z.int().min(0),
      /** The last row whose lesson has started, with its item. */
      reached: planParallelRowSchema.nullable(),
      /** The first row not started, with its item. */
      next: planParallelRowSchema.nullable(),
    }),
  ),
});

export type PlanParallel = z.infer<typeof planParallelSchema>;
