import { z } from 'zod';

/**
 * Student cards (docs/spec/04-people.md, Student cards; task 11.64, pull request #482): one card
 * link per student, a random key of 22 letters and digits printed as a QR code. The card page
 * needs no sign-in and shows only what `04` names; every key that does not work gets one and the
 * same answer, "This card is not valid".
 */

/** `04`: "a random key of 22 letters and digits". */
export const CARD_KEY_LENGTH = 22;

/** The letters and digits of a key (decision 4): A–Z, a–z, 0–9. */
export const CARD_KEY_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** A key as the database stores it. */
export const CARD_KEY_PATTERN = /^[A-Za-z0-9]{22}$/;

/** The path of the card page in the web app; the link is the platform's address and this. */
export const cardPath = (key: string): string => `/card/${key}`;

/** The most students one request of the list names (a bulk action of ticked rows). */
export const CARD_STUDENTS_MAX = 500;

const studentIdsSchema = z
  .array(z.uuid())
  .min(1)
  .max(CARD_STUDENTS_MAX)
  .refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, {
    message: 'Each student is named once.',
  });

/** The ticked students of a bulk action: make links, the QR codes, the list. */
export const cardStudentsSchema = z.strictObject({ studentIds: studentIdsSchema });

export type CardStudents = z.infer<typeof cardStudentsSchema>;

/** What "Card links" did: made, kept (had one), not active (none made; decision 5). */
export const cardLinksMadeSchema = z.object({
  made: z.int().min(0),
  kept: z.int().min(0),
  notActive: z.int().min(0),
});

export type CardLinksMade = z.infer<typeof cardLinksMadeSchema>;

/** A live link as the profile shows it. */
export const cardLinkSchema = z.object({
  id: z.uuid(),
  /** The card page's address: the platform's address and `/card/<key>`. */
  url: z.string(),
  madeAt: z.iso.datetime({ offset: true }),
  /** The person who made it, surname first, as the audit log names actors. */
  madeBy: z.string().nullable(),
  /** `04`, Opened: "when it was last opened and how many times". */
  lastOpenedAt: z.iso.datetime({ offset: true }).nullable(),
  openedCount: z.int().min(0),
});

export type CardLink = z.infer<typeof cardLinkSchema>;

/** A student's live link, or none. */
export const studentCardLinkSchema = z.object({ link: cardLinkSchema.nullable() });

export type StudentCardLink = z.infer<typeof studentCardLinkSchema>;

/** Replace and Switch off name the link they act on (decision 11). */
export const cardLinkChangeSchema = z.strictObject({ linkId: z.uuid() });

export type CardLinkChange = z.infer<typeof cardLinkChangeSchema>;

/** One row of the QR codes' download: the browser draws its PNG file (decision 6). */
export const cardQrRowSchema = z.object({
  studentId: z.uuid(),
  /** The class of today, as "9 Oxford"; `null` with none. */
  className: z.string().nullable(),
  lastName: z.string(),
  firstName: z.string(),
  url: z.string(),
});

export type CardQrRow = z.infer<typeof cardQrRowSchema>;

/** The QR codes' rows of the ticked students with a link; those with none counted (`04`). */
export const cardQrCodesSchema = z.object({
  rows: z.array(cardQrRowSchema),
  leftOut: z.int().min(0),
});

export type CardQrCodes = z.infer<typeof cardQrCodesSchema>;

/** The key of the card page's path. Any text, of any length: a key of another shape is answered as a miss, never 400. */
export const cardKeyParamsSchema = z.object({ key: z.string() });

export type CardKeyParams = z.infer<typeof cardKeyParamsSchema>;

/** How an exemption of today ends on the card (`04`, The card page). */
export const cardExemptionEndSchema = z.discriminatedUnion('kind', [
  /** A temporary exemption: "until" and its last date. */
  z.object({ kind: z.literal('until'), date: z.iso.date() }),
  /** A full one: "until the end of the year". */
  z.object({ kind: z.literal('year_end') }),
  /** Chosen lesson slots: "today, lessons 3 and 4" (decision 8). */
  z.object({ kind: z.literal('lessons'), lessons: z.array(z.int().min(0)).min(1) }),
  /** Chosen slots with no lesson of the student in them: the clock times. */
  z.object({
    kind: z.literal('times'),
    start: z.string().regex(/^\d{2}:\d{2}$/),
    end: z.string().regex(/^\d{2}:\d{2}$/),
  }),
]);

export type CardExemptionEnd = z.infer<typeof cardExemptionEndSchema>;

/** An exemption of today: all subjects, or the subjects' names; no reason, no document. */
export const cardExemptionSchema = z.strictObject({
  allSubjects: z.boolean(),
  /** The subjects' names in the three languages; empty with `allSubjects`. */
  subjects: z.array(z.object({ uz: z.string(), ru: z.string(), en: z.string() })),
  end: cardExemptionEndSchema,
});

export type CardExemption = z.infer<typeof cardExemptionSchema>;

const clockTime = z.string().regex(/^\d{2}:\d{2}$/);

/**
 * A lesson of the student shown on the card (`04`, The card page: "the subject, the room, the
 * soat and its times"; task 11.65): no teacher, no id, no class or group, no cancel reason.
 */
export const cardLessonSchema = z.strictObject({
  subject: z.strictObject({ uz: z.string(), ru: z.string(), en: z.string() }),
  /** The room as the day stands, a room change included; `null`: "no room". */
  room: z.string().nullable(),
  /** The soat of the lesson's start (task 11.41), or `null` when no soat holds it (it shows its time). */
  soat: z.int().min(1).nullable(),
  /** The lesson's own times in the branch's time zone (decision 2). */
  start: clockTime,
  end: clockTime,
});

export type CardLesson = z.infer<typeof cardLessonSchema>;

/** Where the student should be at the moment of opening: a lesson, or free (exempt from the lesson under way). */
export const cardNowSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('lesson'), lesson: cardLessonSchema }),
  z.strictObject({ kind: z.literal('free'), exempt: z.boolean() }),
]);

export type CardNow = z.infer<typeof cardNowSchema>;

/** The next lesson of the day that is not cancelled, "exempt" when an exemption covers it. */
export const cardNextSchema = cardLessonSchema.extend({ exempt: z.boolean() });

export type CardNext = z.infer<typeof cardNextSchema>;

/**
 * The card page: exactly the fields `04` names, and the moment it was read. A strict schema, so
 * no other field can be sent.
 */
export const studentCardSchema = z.strictObject({
  firstName: z.string(),
  lastName: z.string(),
  /** `null` while the student has no UID (`04`, UID sets). */
  uid: z.string().nullable(),
  branch: z.string(),
  /** The class of today; `null` for an active student with no class today (decision 14). */
  grade: z.int().min(0).max(11).nullable(),
  className: z.string().nullable(),
  hasPhoto: z.boolean(),
  exemptions: z.array(cardExemptionSchema),
  /** Task 11.65: the lesson under way at the moment of reading, or free. */
  now: cardNowSchema,
  /** Task 11.65: the next lesson of the day, or `null`: "No more lessons today". */
  next: cardNextSchema.nullable(),
  readAt: z.iso.datetime({ offset: true }),
});

export type StudentCard = z.infer<typeof studentCardSchema>;

/** The texts of the Excel list of card links, in the language of the account (`04`, Downloads). */
export interface CardListTexts {
  readonly sheet: string;
  readonly fileName: string;
  readonly exportedAt: string;
  readonly leftOut: string;
  readonly columns: {
    readonly class: string;
    readonly firstName: string;
    readonly lastName: string;
    readonly uid: string;
    readonly link: string;
  };
}

export const CARD_LIST_TEXTS = Object.freeze({
  uz: {
    sheet: 'Karta havolalari',
    fileName: 'Karta havolalari',
    exportedAt: 'Yuklab olingan: {moment}',
    leftOut: 'Havolasi yo‘q o‘quvchilar kiritilmadi: {count}',
    columns: { class: 'Sinf', firstName: 'Ism', lastName: 'Familiya', uid: 'UID', link: 'Havola' },
  },
  ru: {
    sheet: 'Ссылки карт',
    fileName: 'Ссылки карт',
    exportedAt: 'Выгружено: {moment}',
    leftOut: 'Ученики без ссылки не включены: {count}',
    columns: { class: 'Класс', firstName: 'Имя', lastName: 'Фамилия', uid: 'UID', link: 'Ссылка' },
  },
  en: {
    sheet: 'Card links',
    fileName: 'Card links',
    exportedAt: 'Downloaded: {moment}',
    leftOut: 'Students with no link left out: {count}',
    columns: { class: 'Class', firstName: 'Name', lastName: 'Surname', uid: 'UID', link: 'Link' },
  },
} satisfies Record<'uz' | 'ru' | 'en', CardListTexts>);

/** The ASCII name of the list for a browser that ignores `filename*`. */
export const CARD_LIST_ASCII_NAME = 'card-links.xlsx';
