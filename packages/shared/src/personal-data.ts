import { z } from 'zod';
import { languageSchema } from './language.js';
import { workAmountSchema, workTotalAmountSchema } from './work-amount.js';
import { announcementDeliveryStatusSchema } from './announcements.js';
import { studentMergeFieldSchema } from './student-merges.js';
import { schoolDateSchema } from './academic-year.js';
import { auditEntrySchema } from './audit.js';
import { NOTE_VISIBILITIES } from './journal-rating.js';
import { relationshipSchema } from './relatives.js';
import {
  accountNamedSchema,
  cellChangeSchema,
  cellLessonSchema,
  cellLineSchema,
  cellWorkKindSchema,
  workLineSchema,
  ratingLineSchema,
  commentLineSchema,
} from './reset-entries.js';
import { roleSchema } from './roles.js';
import { instructionLanguageSchema } from './settings.js';
import {
  contractTypeSchema,
  educationLevelSchema,
  sexSchema,
  staffIdSchema,
  staffStatusSchema,
} from './staff.js';
import {
  documentTypeSchema,
  regionSchema,
  scholarshipSchema,
  statusCauseSchema,
  studentGradeSchema,
  studentStatusSchema,
} from './students.js';

/**
 * The personal data report per person (task 2.6b, pull request #76;
 * edge-cases/people-roles-accounts, Personal data and the audit log: "The
 * Super Admin can produce a personal data report per person"). Every schema
 * is strict, so an answer that carries a key not named here (a password hash,
 * a second-step secret, a token) fails to parse (decision 6).
 */

/** The kinds of person a report is produced for. */
export const PERSONAL_DATA_KINDS = ['student', 'staff', 'relative'] as const;

export const personalDataKindSchema = z.enum(PERSONAL_DATA_KINDS);

export type PersonalDataKind = z.infer<typeof personalDataKindSchema>;

/** The most audit entries one report holds, newest first (decision 11). */
export const PERSONAL_DATA_ENTRY_LIMIT = 2000;

/** A school-wide record's three names, as stored. */
const namesSchema = z.strictObject({ uz: z.string(), ru: z.string(), en: z.string() });

/** The Parent or Student account of the portal: created, and switched off until Release 2. */
const portalAccountSchema = z.strictObject({
  createdAt: z.iso.datetime(),
  switchedOn: z.boolean(),
});

/**
 * The Parent account in the relative's own report (task 11.1, correction 3 of the plan review of
 * #292): the login, whether a password was chosen, the last sign-in and every slip printed,
 * with its branch; never a password or its hash.
 */
/** Task 11.4: why a Telegram link ended (0160). */
export const telegramLinkEndSchema = z.enum([
  'sign_out',
  'password_change',
  'password_reset',
  'unlinked',
  'moved',
  'blocked',
]);

export type TelegramLinkEnd = z.infer<typeof telegramLinkEndSchema>;

const parentAccountReportSchema = z.strictObject({
  createdAt: z.iso.datetime(),
  switchedOn: z.boolean(),
  login: z.string().nullable(),
  signedIn: z.boolean(),
  lastSignInAt: z.iso.datetime().nullable(),
  slips: z.array(
    z.strictObject({
      kind: z.enum(['first', 'reset']),
      branch: z.string(),
      printedAt: z.iso.datetime(),
      validUntil: z.iso.datetime(),
    }),
  ),
  /** Task 11.4: each Telegram link of the account, open or ended; never the Telegram id. */
  telegramLinks: z.array(
    z.strictObject({
      linkedAt: z.iso.datetime(),
      endedAt: z.iso.datetime().nullable(),
      endReason: telegramLinkEndSchema.nullable(),
      /** Task 11.35: Telegram's first name of the chat and its language, as kept. */
      firstName: z.string().nullable(),
      language: languageSchema.nullable(),
      /** Task 11.36: the phone the chat shared with the bot, `null` without it. */
      phone: z.string().nullable(),
    }),
  ),
  /** Task 11.5 (plan decision 15): each parents' digest of the account, never its text. */
  digests: z.array(
    z.strictObject({
      digestDate: z.iso.date(),
      status: z.enum(['due', 'nothing', 'delivered', 'blocked', 'failed', 'no_chat']),
      sentAt: z.iso.datetime().nullable(),
    }),
  ),
  /**
   * Task 11.7 (plan decision 13): each message of an announcement to the account, its
   * announcement's title, status and moment; never the Telegram id.
   */
  announcementDeliveries: z.array(
    z.strictObject({
      /** `null` for an announcement of a branch the report does not read. */
      title: z.string().nullable(),
      status: announcementDeliveryStatusSchema,
      sentAt: z.iso.datetime().nullable(),
    }),
  ),
});

/** What every report holds besides the person. */
const reportBase = {
  /** From the injected clock. */
  producedAt: z.iso.datetime(),
  /** The name of the Super Admin who produced it. */
  producedBy: z.string().nullable(),
  /** The branch of the request, and its time zone, in which moments are shown (decision 11 of #75). */
  branch: z.strictObject({ id: z.uuid(), name: z.string(), timeZone: z.string() }),
  /** Every audit entry about the person, newest first, at most `PERSONAL_DATA_ENTRY_LIMIT`. */
  entries: z.array(auditEntrySchema),
  /** The entries beyond the limit: how many, and the moment of the oldest (decision 11). */
  entriesLeftOut: z.strictObject({ count: z.int().min(1), oldestAt: z.iso.datetime() }).nullable(),
};

const studentLinkSchema = z.strictObject({
  relationship: relationshipSchema,
  mainContact: z.boolean(),
  portalAccess: z.boolean(),
  receivesNotices: z.boolean(),
  linkedAt: z.iso.datetime(),
  unlinkedAt: z.iso.datetime().nullable(),
});

export const studentReportSchema = z.strictObject({
  kind: z.literal('student'),
  ...reportBase,
  student: z.strictObject({
    id: z.uuid(),
    uid: z.string().nullable(),
    /** Every UID the student held, the current one included. */
    uids: z.array(
      z.strictObject({
        uid: z.string(),
        heldFrom: z.iso.datetime(),
        releasedAt: z.iso.datetime().nullable(),
      }),
    ),
    firstName: z.string(),
    lastName: z.string(),
    paternalName: z.string().nullable(),
    sex: sexSchema,
    grade: studentGradeSchema,
    startsOn: schoolDateSchema,
    photoId: z.uuid().nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    birthDate: schoolDateSchema.nullable(),
    documentType: documentTypeSchema.nullable(),
    documentNumber: z.string().nullable(),
    jshshir: z.string().nullable(),
    address: z.string().nullable(),
    region: regionSchema.nullable(),
    previousSchool: z.string().nullable(),
    diagnosticScore: z.int().nullable(),
    /** Task 11.60. */
    schoolAccommodation: z.boolean(),
    consentSignedOn: schoolDateSchema.nullable(),
    scholarship: scholarshipSchema,
    /** The contracts held; a row of "no contract" is not data and is not listed (0182). */
    contracts: z.array(
      z.strictObject({ number: z.string().nullable(), signedOn: schoolDateSchema }),
    ),
    /**
     * The records merged into this one (task 3.3d, pull request #98): each
     * merged record's UIDs, the moment and reason of the merge, and the
     * personal values it held, archived on the merge (decision 1).
     */
    merged: z.array(
      z.strictObject({
        uids: z.array(z.string()),
        mergedAt: z.iso.datetime(),
        reason: z.string(),
        values: z.array(z.strictObject({ field: studentMergeFieldSchema, value: z.string() })),
      }),
    ),
    statuses: z.array(
      z.strictObject({
        status: studentStatusSchema,
        from: schoolDateSchema,
        until: schoolDateSchema.nullable(),
        cause: statusCauseSchema,
        reason: z.string().nullable(),
      }),
    ),
    account: portalAccountSchema.nullable(),
  }),
  /**
   * The student's marks and attendance (task 6.1c, decision 10): every cell
   * with a value in every branch, by lesson start, and the history lines of
   * the student's cells, newest first, at most `PERSONAL_DATA_ENTRY_LIMIT`.
   */
  journal: z.strictObject({
    cells: z.array(
      z.strictObject({
        id: z.uuid(),
        branch: z.string(),
        lesson: cellLessonSchema,
        attendance: z.boolean(),
        workKind: cellWorkKindSchema.nullable(),
        /** The work's total, when set. */
        total: workTotalAmountSchema.nullable(),
        /** A mark or a work's number (up to two decimals, task 11.25b). */
        value: workAmountSchema,
        version: z.int(),
        changedAt: z.iso.datetime(),
        changedHow: cellChangeSchema,
        changedBy: accountNamedSchema,
      }),
    ),
    /** `changedBy` is `null` for a line the platform wrote (the homework move of 0186). */
    history: z.array(
      cellLineSchema.extend({ branch: z.string(), changedBy: accountNamedSchema.nullable() }),
    ),
    /**
     * Task 8.1 (From 6.1c; decision 13): the total and "not held" lines of the
     * works in which the student has a cell, newest first, every one.
     */
    workHistory: z.array(workLineSchema.extend({ branch: z.string() })),
    /** Task 8.2 (From 6.1c; decision 12): the lines of the student's rating entries, newest first, every one. */
    ratingHistory: z.array(ratingLineSchema.extend({ branch: z.string() })),
    /** Task 8.2 (From 6.1c): the lines of the comments on the student, newest first, every one. */
    commentHistory: z.array(commentLineSchema.extend({ branch: z.string() })),
    /** The lines beyond the limit: how many, and the moment of the oldest. */
    historyLeftOut: z
      .strictObject({ count: z.int().min(1), oldestAt: z.iso.datetime() })
      .nullable(),
  }),
  /**
   * Task 11.26 (`edge/people-roles-accounts`: "a personal data report per person, past marks
   * from before go-live included"; plan decision 21): every past mark of the student in every
   * branch, withdrawn ones included and marked, by date.
   */
  pastMarks: z.strictObject({
    attendance: z.array(
      z.strictObject({
        branch: z.string(),
        fileName: z.string(),
        date: schoolDateSchema,
        subject: z.strictObject({ uz: z.string(), ru: z.string(), en: z.string() }),
        lessonNumber: z.int().min(1),
        mark: z.int().min(0).max(5),
        withdrawnAt: z.iso.datetime({ offset: true }).nullable(),
      }),
    ),
    works: z.array(
      z.strictObject({
        branch: z.string(),
        fileName: z.string(),
        date: schoolDateSchema,
        subject: z.strictObject({ uz: z.string(), ru: z.string(), en: z.string() }),
        lessonNumber: z.int().min(1),
        kind: z.enum(['classwork', 'homework']),
        title: z.string(),
        total: workTotalAmountSchema,
        score: workAmountSchema,
        withdrawnAt: z.iso.datetime({ offset: true }).nullable(),
      }),
    ),
  }),
  /**
   * Task 11.53 (`04`, Notes on a student; `edge/people-roles-accounts`: "a copy of everything held
   * about their child"): every note on the student in every branch, archived ones included and
   * marked, newest first.
   */
  notes: z.array(
    z.strictObject({
      id: z.uuid(),
      branch: z.string(),
      body: z.string(),
      visibility: z.enum(NOTE_VISIBILITIES),
      writtenBy: accountNamedSchema,
      writtenAt: z.iso.datetime(),
      /** The last change of its text or visibility; `null` for none. */
      editedAt: z.iso.datetime().nullable(),
      archivedAt: z.iso.datetime().nullable(),
    }),
  ),
  /**
   * Task 11.56 (`05`, Roster reports; `edge/people-roles-accounts`: "a copy of everything held
   * about their child"): every report that the student is not in a group or class, in every
   * branch, handled ones marked, newest first.
   */
  rosterReports: z.array(
    z.strictObject({
      id: z.uuid(),
      branch: z.string(),
      subject: z.strictObject({ uz: z.string(), ru: z.string(), en: z.string() }),
      /** The class or group of the journal. */
      unit: z.string(),
      lessonDate: schoolDateSchema,
      /** The sender's name as the journal names a teacher. */
      sentBy: z.string(),
      sentAt: z.iso.datetime(),
      message: z.string().nullable(),
      handledAt: z.iso.datetime().nullable(),
    }),
  ),
  /** Every relative ever linked to the student, with every link (decision 2). */
  relatives: z.array(
    z.strictObject({
      id: z.uuid(),
      fullName: z.string(),
      phone: z.string().nullable(),
      extraPhones: z.array(z.string()),
      workplace: z.string().nullable(),
      email: z.string().nullable(),
      phoneInvalidSince: z.iso.datetime().nullable(),
      archivedAt: z.iso.datetime().nullable(),
      merged: z.boolean(),
      account: portalAccountSchema.nullable(),
      links: z.array(studentLinkSchema),
    }),
  ),
});

export type StudentReport = z.infer<typeof studentReportSchema>;

export const staffReportSchema = z.strictObject({
  kind: z.literal('staff'),
  ...reportBase,
  staff: z.strictObject({
    id: z.uuid(),
    staffId: staffIdSchema,
    firstName: z.string(),
    lastName: z.string(),
    fatherName: z.string().nullable(),
    sex: sexSchema.nullable(),
    birthDate: schoolDateSchema.nullable(),
    jshshir: z.string().nullable(),
    educationLevel: educationLevelSchema.nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    admissionDate: schoolDateSchema.nullable(),
    contractType: contractTypeSchema.nullable(),
    contractDate: schoolDateSchema.nullable(),
    weeklyLessons: z.int().nullable(),
    dailyLessons: z.int().nullable(),
    photoId: z.uuid().nullable(),
    branches: z.array(z.strictObject({ name: z.string(), main: z.boolean() })),
    divisions: z.array(
      z.strictObject({
        division: namesSchema,
        department: namesSchema.nullable(),
        main: z.boolean(),
      }),
    ),
    subjects: z.array(z.strictObject({ subject: namesSchema, grades: z.array(z.int()) })),
    languages: z.array(instructionLanguageSchema),
    statuses: z.array(
      z.strictObject({
        status: staffStatusSchema,
        from: schoolDateSchema,
        until: schoolDateSchema.nullable(),
      }),
    ),
    /** Availability of every branch, each entry with its dates and time ranges. */
    availability: z.array(
      z.strictObject({
        branch: z.string(),
        from: schoolDateSchema,
        /** `null` while open-ended. */
        until: schoolDateSchema.nullable(),
        ranges: z.array(
          z.strictObject({
            /** 1 Monday … 7 Sunday. */
            weekday: z.int().min(1).max(7),
            startMinutes: z.int().min(0),
            endMinutes: z.int().min(0),
          }),
        ),
      }),
    ),
    /** The person's absences (task 5.7a-1), withdrawn ones marked; `until` `null` while open-ended. */
    absences: z.array(
      z.strictObject({
        from: schoolDateSchema,
        until: schoolDateSchema.nullable(),
        reason: z.string(),
        withdrawn: z.boolean(),
      }),
    ),
  }),
  /** The relative record marked as the same person (task 2.5b-2). */
  sameAsRelative: z.strictObject({ id: z.uuid(), fullName: z.string() }).nullable(),
  account: z
    .strictObject({
      login: z.string(),
      createdAt: z.iso.datetime(),
      /** The latest sign-in that opened a session; `null` when there was none. */
      lastSignInAt: z.iso.datetime().nullable(),
      /** No sign-in since the start of the current employment period (task 2.3c-1). */
      neverUsed: z.boolean(),
      language: z.string(),
      lockedAt: z.iso.datetime().nullable(),
      lockReason: z.string().nullable(),
      mustChangePassword: z.boolean(),
      passwordChangedAt: z.iso.datetime().nullable(),
      passwordResetAt: z.iso.datetime().nullable(),
      secondStepOn: z.boolean(),
      /** Every role given, ended ones too, oldest first. */
      roles: z.array(
        z.strictObject({
          role: roleSchema,
          /** `null` for a role with no branch (Super Admin, Senior Head Teacher). */
          branch: z.string().nullable(),
          from: z.iso.datetime(),
          until: z.iso.datetime().nullable(),
          /** The subjects of a Head Teacher's appointment, each with its own dates. */
          subjects: z.array(
            z.strictObject({
              subject: namesSchema,
              from: z.iso.datetime(),
              until: z.iso.datetime().nullable(),
            }),
          ),
        }),
      ),
    })
    .nullable(),
});

export type StaffReport = z.infer<typeof staffReportSchema>;

export const relativeReportSchema = z.strictObject({
  kind: z.literal('relative'),
  ...reportBase,
  relative: z.strictObject({
    id: z.uuid(),
    fullName: z.string(),
    phone: z.string().nullable(),
    extraPhones: z.array(z.string()),
    workplace: z.string().nullable(),
    email: z.string().nullable(),
    phoneInvalidSince: z.iso.datetime().nullable(),
    archivedAt: z.iso.datetime().nullable(),
    account: parentAccountReportSchema.nullable(),
  }),
  /** The staff record marked as the same person (task 2.5b-2). */
  samePerson: z
    .strictObject({ id: z.uuid(), name: z.string(), staffId: staffIdSchema.nullable() })
    .nullable(),
  /** Every link to a student in every branch, live and ended (decision 1). */
  links: z.array(
    studentLinkSchema.extend({
      student: z.strictObject({
        id: z.uuid(),
        uid: z.string().nullable(),
        firstName: z.string(),
        lastName: z.string(),
        branch: z.string(),
      }),
    }),
  ),
});

export type RelativeReport = z.infer<typeof relativeReportSchema>;

export const personalDataReportSchema = z.discriminatedUnion('kind', [
  studentReportSchema,
  staffReportSchema,
  relativeReportSchema,
]);

export type PersonalDataReport = z.infer<typeof personalDataReportSchema>;

export const personalDataParamsSchema = z.object({ id: z.uuid() });

export type PersonalDataParams = z.infer<typeof personalDataParamsSchema>;
