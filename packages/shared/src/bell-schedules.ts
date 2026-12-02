import { z } from 'zod';
import { schoolDateSchema } from './academic-year.js';
import { minutesOf, timeOfDaySchema } from './day-templates.js';
import { weekdaySchema } from './setup.js';

/**
 * The bell schedule of a branch (task 11.41; docs/spec/03-school-setup.md, Bell schedule: "The
 * soats (periods) of the branch's school day, numbered from 1, each with a start and an end time,
 * as staff count them: '5-soat', '6-soat'. Entered by the branch's Academic Vice Principal and
 * applying from a date, kept as versions like a day template."). The soat of a lesson is worked
 * out on read (`packages/timetable-rules`, bells.ts); nothing stored is numbered by it.
 */

/** At most this many soats, as a day template holds at most 20 slots (`bell_schedule_soats`, 0205). */
export const BELL_SOATS_MAX = 20;

/** A soat as typed: its start and end, `HH:MM` in branch time; its number is its place. */
export const bellSoatInputSchema = z.strictObject({
  start: timeOfDaySchema,
  end: timeOfDaySchema,
});

export type BellSoatInput = z.infer<typeof bellSoatInputSchema>;

/**
 * A new version from a date, tomorrow at the earliest (decision 7). The soats run in time order
 * and never overlap; gaps between them (the breaks of the bells) are allowed (decision 6).
 */
export const bellScheduleSaveSchema = z
  .strictObject({
    from: schoolDateSchema,
    soats: z.array(bellSoatInputSchema).min(1).max(BELL_SOATS_MAX),
  })
  .superRefine((body, context) => {
    body.soats.forEach((soat, index) => {
      const start = minutesOf(soat.start);
      const end = minutesOf(soat.end);
      if (end <= start) {
        context.addIssue({
          code: 'custom',
          path: ['soats', index, 'end'],
          message: 'A soat ends after it starts.',
        });
      }
      const before = index === 0 ? undefined : body.soats[index - 1];
      if (before !== undefined && start < minutesOf(before.end)) {
        context.addIssue({
          code: 'custom',
          path: ['soats', index, 'start'],
          message: 'A soat starts at or after the end of the one before.',
        });
      }
    });
  });

export type BellScheduleSave = z.infer<typeof bellScheduleSaveSchema>;

/** The date the problems of the page are listed from (today by default). */
export const bellScheduleQuerySchema = z.strictObject({
  date: schoolDateSchema.optional(),
  /** `no`: the versions only, without the lists (the screens that number slots by soat). */
  lists: z.enum(['yes', 'no']).optional(),
});

export type BellScheduleQuery = z.infer<typeof bellScheduleQuerySchema>;

/** A soat of a version, minutes after midnight in branch time, half-open. */
export const bellSoatSchema = z.object({
  number: z.int().min(1),
  start: z.int().min(0),
  end: z.int().min(1),
});

export type BellSoat = z.infer<typeof bellSoatSchema>;

export const bellScheduleVersionSchema = z.object({
  id: z.uuid(),
  validFrom: schoolDateSchema,
  validUntil: schoolDateSchema.nullable(),
  /** A planned version replaced before it took effect (an empty range, kept as history). */
  withdrawn: z.boolean(),
  soats: z.array(bellSoatSchema),
});

export type BellScheduleVersion = z.infer<typeof bellScheduleVersionSchema>;

/** What the page lists so that it is fixed (`03`: "the bell schedule's page lists both cases"). */
export const BELL_PROBLEM_KINDS = ['outside', 'shared'] as const;

export type BellProblemKind = (typeof BELL_PROBLEM_KINDS)[number];

/**
 * A day template whose lesson slots fall in no soat (`outside`) or start two in one soat
 * (`shared`) under the bells in force on the date: where it applies (the weekdays and grades of
 * the template table, or the dates of a special day of the calendar).
 */
export const bellTemplateProblemSchema = z.object({
  kind: z.enum(BELL_PROBLEM_KINDS),
  template: z.object({ id: z.uuid(), name: z.string() }),
  /** The weekdays and grades of the table on the date; empty for a special day. */
  weekdays: z.array(weekdaySchema),
  grades: z.array(z.int()),
  /** The first and last date of a special day of the calendar; `null` for the table. */
  dates: z.object({ from: schoolDateSchema, to: schoolDateSchema }).nullable(),
  /** The soat that holds two lessons (`shared`); `null` for `outside`. */
  soat: z.int().min(1).nullable(),
  /** The starts of the lessons concerned, minutes after midnight. */
  starts: z.array(z.int().min(0)),
});

export type BellTemplateProblem = z.infer<typeof bellTemplateProblemSchema>;

/** A dated lesson of a class or group whose own start falls in no soat or shares one. */
export const bellLessonProblemSchema = z.object({
  kind: z.enum(BELL_PROBLEM_KINDS),
  date: schoolDateSchema,
  unit: z.string(),
  soat: z.int().min(1).nullable(),
  starts: z.array(z.int().min(0)),
});

export type BellLessonProblem = z.infer<typeof bellLessonProblemSchema>;

/** The most dated-lesson problems listed; the rest are counted (decision 13). */
export const BELL_LESSON_PROBLEMS_SHOWN = 200;

export const bellScheduleAnswerSchema = z.object({
  /** Today in branch time: a new version starts tomorrow at the earliest. */
  today: schoolDateSchema,
  /** The date the problems are listed from. */
  date: schoolDateSchema,
  /** The version in force on `date`; `null` when the branch has none (today's numbering). */
  inForce: bellScheduleVersionSchema.nullable(),
  /** Every version, oldest first, withdrawn ones included. */
  versions: z.array(bellScheduleVersionSchema),
  /** Empty when no version is in force on `date`. */
  templates: z.array(bellTemplateProblemSchema),
  lessons: z.array(bellLessonProblemSchema),
  /** How many dated-lesson problems there are in all. */
  lessonCount: z.int().min(0),
});

export type BellScheduleAnswer = z.infer<typeof bellScheduleAnswerSchema>;

/** One soat a line, its start and end: "09:00–09:40" (a hyphen or a dash between them). */
const SOAT_LINE = /^\s*((?:[01]\d|2[0-3]):[0-5]\d)\s*[-–—]\s*((?:[01]\d|2[0-3]):[0-5]\d)\s*$/;

/** The soats typed on the page, one a line; `null` when a line is not a start and an end. */
export function bellSoatsOf(text: string): BellSoatInput[] | null {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const soats: BellSoatInput[] = [];
  for (const line of lines) {
    const found = SOAT_LINE.exec(line);
    if (found?.[1] === undefined || found[2] === undefined) return null;
    soats.push({ start: found[1], end: found[2] });
  }
  return soats;
}

/**
 * The form of the page: the date and the soats as typed, one a line. It holds what the save
 * holds (`bellScheduleSaveSchema`), with every problem of the soats on the field of the soats.
 */
export const bellScheduleRecordSchema = z
  .strictObject({
    from: schoolDateSchema,
    soats: z.string().trim().min(1),
  })
  .superRefine((record, context) => {
    const soats = bellSoatsOf(record.soats);
    if (soats === null || !bellScheduleSaveSchema.safeParse({ from: record.from, soats }).success) {
      context.addIssue({
        code: 'custom',
        path: ['soats'],
        message: 'One soat a line, each after the one before: 09:00–09:40.',
      });
    }
  });

export type BellScheduleRecord = z.infer<typeof bellScheduleRecordSchema>;
