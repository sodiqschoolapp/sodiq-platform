import { z } from 'zod';
import { schoolDateSchema } from './academic-year.js';
import { accountNamedSchema } from './reset-entries.js';

/**
 * Reports that a student is not in a group or class (task 11.56; `07`, Entering data: Not in this
 * group; `05`, Roster reports; owner, 7 December 2026).
 */

/** "An optional message of at most 500 characters" (`07`); 0213 checks the same bound. */
export const ROSTER_REPORT_MESSAGE_MAX = 500;

/** What a teacher sends from a lesson: the student and an optional message. */
export const rosterReportSendSchema = z.strictObject({
  lessonId: z.uuid(),
  studentId: z.uuid(),
  /** Left out, empty or only spaces: no message. */
  message: z
    .string()
    .trim()
    .max(ROSTER_REPORT_MESSAGE_MAX)
    .nullish()
    .transform((value) => (value == null || value === '' ? null : value)),
});

export type RosterReportSend = z.input<typeof rosterReportSendSchema>;

export const ROSTER_REPORT_STATES = ['open', 'handled'] as const;

export type RosterReportState = (typeof ROSTER_REPORT_STATES)[number];

/** The list: every report, or the open or the handled ones. */
export const rosterReportsQuerySchema = z.strictObject({
  state: z.enum(ROSTER_REPORT_STATES).optional(),
});

export type RosterReportsQuery = z.infer<typeof rosterReportsQuerySchema>;

export const rosterReportParamsSchema = z.strictObject({ id: z.uuid() });

export type RosterReportParams = z.infer<typeof rosterReportParamsSchema>;

export const rosterReportJournalParamsSchema = z.strictObject({ journalId: z.uuid() });

export type RosterReportJournalParams = z.infer<typeof rosterReportJournalParamsSchema>;

/** "Mark handled" (`true`) or "Mark new" (`false`). */
export const rosterReportHandledSchema = z.strictObject({ handled: z.boolean() });

export type RosterReportHandled = z.infer<typeof rosterReportHandledSchema>;

const names = z.strictObject({ uz: z.string(), ru: z.string(), en: z.string() });

/** One report, as the list and the side panel show it (`05`, Roster reports: The list). */
export const rosterReportSchema = z.strictObject({
  id: z.uuid(),
  /** `name` and `uid` are empty when the student is now in another branch. */
  student: z.strictObject({
    id: z.uuid(),
    name: z.string().nullable(),
    uid: z.string().nullable(),
  }),
  /** The class or group of the journal; a group's set opens on the Groups page. */
  unit: z.strictObject({
    kind: z.enum(['class', 'group']),
    id: z.uuid(),
    name: z.string(),
  }),
  subject: z.strictObject({ id: z.uuid(), names }),
  journalId: z.uuid(),
  /** `id` is empty once a forced delete removed the lesson; its date and start stay. */
  lesson: z.strictObject({
    id: z.uuid().nullable(),
    date: schoolDateSchema,
    start: z.int().min(0),
  }),
  sentBy: z.strictObject({ staffId: z.uuid(), name: z.string() }),
  sentAt: z.iso.datetime(),
  message: z.string().nullable(),
  handledAt: z.iso.datetime().nullable(),
  handledBy: accountNamedSchema.nullable(),
});

export type RosterReport = z.infer<typeof rosterReportSchema>;

export const rosterReportsSchema = z.strictObject({
  reports: z.array(rosterReportSchema),
});

export type RosterReports = z.infer<typeof rosterReportsSchema>;

/** The students of a journal with an open report: the rows marked "Reported" (`07`). */
export const rosterReportsOpenSchema = z.strictObject({
  studentIds: z.array(z.uuid()),
});

export type RosterReportsOpen = z.infer<typeof rosterReportsOpenSchema>;
