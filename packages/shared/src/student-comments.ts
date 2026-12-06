import { z } from 'zod';
import { COMMENT_VISIBILITIES } from './journal-rating.js';
import { accountNamedSchema } from './reset-entries.js';
import { schoolDateSchema } from './academic-year.js';

/**
 * The comments on a student and the notes not tied to a lesson (task 11.53; `04`, Comments tab
 * and the Student comments page, Notes on a student; owner, 6 December 2026).
 */

/** "A text of at most 1000 characters" (`04`, Notes on a student); 0211 checks the same bound. */
export const STUDENT_NOTE_MAX_LENGTH = 1000;

const visibility = z.enum(COMMENT_VISIBILITIES);

/** What is typed for a note: its text and who sees it. */
export const studentNoteRecordSchema = z.strictObject({
  body: z.string().trim().min(1).max(STUDENT_NOTE_MAX_LENGTH),
  visibility,
});

export type StudentNoteRecord = z.infer<typeof studentNoteRecordSchema>;

/** An edit names the version it read; a stale one is refused (`student_note_changed`). */
export const studentNoteEditSchema = studentNoteRecordSchema.extend({
  version: z.int().min(1),
});

export type StudentNoteEdit = z.infer<typeof studentNoteEditSchema>;

/** An archive or a restore names the version it read. */
export const studentNoteVersionSchema = z.strictObject({ version: z.int().min(1) });

export type StudentNoteVersion = z.infer<typeof studentNoteVersionSchema>;

export const studentCommentsParamsSchema = z.strictObject({ id: z.uuid() });

export type StudentCommentsParams = z.infer<typeof studentCommentsParamsSchema>;

export const studentNoteParamsSchema = z.strictObject({ id: z.uuid(), noteId: z.uuid() });

export type StudentNoteParams = z.infer<typeof studentNoteParamsSchema>;

/** A note as the list shows it, with what this reader may do with it. */
export const studentNoteSchema = z.strictObject({
  id: z.uuid(),
  body: z.string(),
  visibility,
  version: z.int().min(1),
  writtenBy: accountNamedSchema,
  writtenAt: z.iso.datetime(),
  /** Changed after it was written: the list shows "edited". */
  edited: z.boolean(),
  changedAt: z.iso.datetime(),
  /** `null` while active; an archived note is answered only to those who may restore it. */
  archivedAt: z.iso.datetime().nullable(),
  /** The author only. */
  canEdit: z.boolean(),
  /** The author, the Academic Vice Principal and the Super Admin. */
  canArchive: z.boolean(),
});

export type StudentNote = z.infer<typeof studentNoteSchema>;

const names = z.strictObject({ uz: z.string(), ru: z.string(), en: z.string() });

/** A comment of a journal with a body, as the Comments tab lists it. */
export const studentJournalCommentSchema = z.strictObject({
  id: z.uuid(),
  target: z.enum(['mark', 'work', 'note', 'rating']),
  body: z.string(),
  visibility,
  /** The date of its lesson, or of its rating exam (`null`: an exam with no date). */
  date: schoolDateSchema.nullable(),
  subject: names,
  /** The class (7 Oxford) or the group of the journal. */
  taughtTo: z.string(),
  /** For a comment on a number: the work. */
  work: z
    .strictObject({
      kind: z.enum(['classwork', 'homework']),
      position: z.int().min(1),
      title: z.string().nullable(),
    })
    .nullable(),
  /** For a comment on the rating exam: its quarter. */
  quarter: z.int().min(1).max(4).nullable(),
  changedBy: accountNamedSchema.nullable(),
  changedAt: z.iso.datetime(),
});

export type StudentJournalComment = z.infer<typeof studentJournalCommentSchema>;

/** `GET /api/students/:id/comments`: the Comments tab. */
export const studentCommentsSchema = z.strictObject({
  studentId: z.uuid(),
  /** The reader writes notes on this student. */
  canWrite: z.boolean(),
  /** Newest first. */
  notes: z.array(studentNoteSchema),
  /** Newest first. */
  journal: z.array(studentJournalCommentSchema),
});

export type StudentComments = z.infer<typeof studentCommentsSchema>;

/** `GET /api/student-comments`: a class of the reader's (the first when none is named). */
export const studentCommentsClassQuerySchema = z.strictObject({ classId: z.uuid().optional() });

export type StudentCommentsClassQuery = z.infer<typeof studentCommentsClassQuerySchema>;

export const studentCommentsClassSchema = z.strictObject({
  /** The classes the reader may choose. */
  classes: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
  classId: z.uuid().nullable(),
  /** The students of the class today, by name, with their counts. */
  students: z.array(
    z.strictObject({
      id: z.uuid(),
      uid: z.string(),
      firstName: z.string(),
      lastName: z.string(),
      journalComments: z.int().min(0),
      notes: z.int().min(0),
      /** The moment of the latest comment or note, `null` with none. */
      latestAt: z.iso.datetime().nullable(),
    }),
  ),
  canWrite: z.boolean(),
});

export type StudentCommentsClass = z.infer<typeof studentCommentsClassSchema>;
