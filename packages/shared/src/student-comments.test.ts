import { describe, expect, it } from 'vitest';
import {
  STUDENT_NOTE_MAX_LENGTH,
  studentCommentsClassQuerySchema,
  studentNoteEditSchema,
  studentNoteRecordSchema,
} from './student-comments.js';

// Task 11.53 (`04`, Notes on a student: "a text of at most 1000 characters, 'staff only' or
// 'visible to parents'"). The database checks the same bound (0211; student-notes.database.test.ts).
describe('the note on a student', () => {
  it('keeps the bound of the spec', () => {
    expect(STUDENT_NOTE_MAX_LENGTH).toBe(1000);
  });

  it('trims the text, and refuses an empty one and one over the bound', () => {
    expect(
      studentNoteRecordSchema.parse({ body: '  Met the mother \n', visibility: 'staff' }),
    ).toEqual({ body: 'Met the mother', visibility: 'staff' });
    for (const body of ['', ' \n\t ', 'x'.repeat(STUDENT_NOTE_MAX_LENGTH + 1)]) {
      expect(studentNoteRecordSchema.safeParse({ body, visibility: 'staff' }).success).toBe(false);
    }
    // Spaces around the longest text are not counted, as the database's check does not.
    expect(
      studentNoteRecordSchema.safeParse({
        body: ` ${'x'.repeat(STUDENT_NOTE_MAX_LENGTH)} `,
        visibility: 'parents',
      }).success,
    ).toBe(true);
  });

  it('refuses another visibility and a field it does not take', () => {
    expect(studentNoteRecordSchema.safeParse({ body: 'A', visibility: 'everyone' }).success).toBe(
      false,
    );
    expect(
      studentNoteRecordSchema.safeParse({ body: 'A', visibility: 'staff', version: 1 }).success,
    ).toBe(false);
    expect(studentNoteEditSchema.safeParse({ body: 'A', visibility: 'staff' }).success).toBe(false);
    expect(
      studentNoteEditSchema.safeParse({ body: 'A', visibility: 'staff', version: 1, extra: 1 })
        .success,
    ).toBe(false);
    expect(studentCommentsClassQuerySchema.safeParse({ class: 'x' }).success).toBe(false);
  });
});
