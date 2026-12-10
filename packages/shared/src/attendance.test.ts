import { describe, expect, it } from 'vitest';
import {
  ABSENCE_CATEGORIES,
  ABSENCE_REASON_NOTE_MAX,
  ATTENDANCE_SAVES_MAX,
  absenceReasonRecordSchema,
  attendanceSaveSchema,
  studentAbsenceDaySchema,
  studentAbsencesQuerySchema,
} from './attendance.js';

const STUDENT = '0190f3a0-0000-7000-8000-000000000001';
const OTHER = '0190f3a0-0000-7000-8000-000000000002';

describe('attendance schemas (task 6.3)', () => {
  it('takes the marks 0 to 3 a person types, and a clear', () => {
    for (const mark of [0, 1, 2, 3, null]) {
      expect(
        attendanceSaveSchema.safeParse({ saves: [{ studentId: STUDENT, mark, version: null }] })
          .success,
        String(mark),
      ).toBe(true);
    }
  });

  it('refuses the exemption marks 4 and 5, decimals and other values (07, Entering data)', () => {
    for (const mark of [4, 5, -1, 1.5, '1']) {
      expect(
        attendanceSaveSchema.safeParse({ saves: [{ studentId: STUDENT, mark, version: null }] })
          .success,
        String(mark),
      ).toBe(false);
    }
  });

  it('saves each student once, 1 to 60 per call, with a version from 1', () => {
    expect(attendanceSaveSchema.safeParse({ saves: [] }).success).toBe(false);
    const twice = attendanceSaveSchema.safeParse({
      saves: [
        { studentId: STUDENT, mark: 1, version: null },
        { studentId: STUDENT.toUpperCase(), mark: 0, version: 1 },
      ],
    });
    expect(twice.success).toBe(false);
    expect(twice.error?.issues[0]?.path).toEqual(['saves', 1, 'studentId']);
    expect(
      attendanceSaveSchema.safeParse({ saves: [{ studentId: STUDENT, mark: 1, version: 0 }] })
        .success,
    ).toBe(false);
    const many = Array.from({ length: ATTENDANCE_SAVES_MAX + 1 }, (_, index) => ({
      studentId: `0190f3a0-0000-7000-8000-${String(index).padStart(12, '0')}`,
      mark: 1,
      version: null,
    }));
    expect(attendanceSaveSchema.safeParse({ saves: many }).success).toBe(false);
    expect(attendanceSaveSchema.safeParse({ saves: many.slice(1) }).success).toBe(true);
    expect(
      attendanceSaveSchema.safeParse({
        saves: [{ studentId: OTHER, mark: 1, version: null }],
        extra: true,
      }).success,
    ).toBe(false);
  });

  it('names the six categories of edge/journal (other: task 11.59)', () => {
    expect(ABSENCE_CATEGORIES).toEqual([
      'illness',
      'family',
      'school_permitted',
      'unexcused',
      'unknown',
      'other',
    ]);
  });

  it('bounds the note and keeps it empty on a cleared reason (decision 8)', () => {
    // Task 11.59 (owner, 10 December 2026): a note whatever the category.
    for (const category of ABSENCE_CATEGORIES) {
      for (const note of ['', '  ']) {
        expect(absenceReasonRecordSchema.safeParse({ category, note }).success).toBe(false);
      }
      expect(absenceReasonRecordSchema.safeParse({ category, note: 'Ill' }).success).toBe(true);
    }
    expect(
      absenceReasonRecordSchema.safeParse({
        category: 'family',
        note: 'x'.repeat(ABSENCE_REASON_NOTE_MAX),
      }).success,
    ).toBe(true);
    expect(
      absenceReasonRecordSchema.safeParse({
        category: 'family',
        note: 'x'.repeat(ABSENCE_REASON_NOTE_MAX + 1),
      }).success,
    ).toBe(false);
    expect(absenceReasonRecordSchema.safeParse({ category: null, note: '' }).success).toBe(true);
    expect(absenceReasonRecordSchema.safeParse({ category: null, note: 'x' }).success).toBe(false);
    expect(absenceReasonRecordSchema.safeParse({ category: 'other', note: '' }).success).toBe(
      false,
    );
  });

  it('reads at most 31 days, both dates or none (decision 13)', () => {
    expect(studentAbsencesQuerySchema.safeParse({}).success).toBe(true);
    expect(
      studentAbsencesQuerySchema.safeParse({ from: '2026-10-01', to: '2026-10-31' }).success,
    ).toBe(true);
    expect(
      studentAbsencesQuerySchema.safeParse({ from: '2026-10-01', to: '2026-11-01' }).success,
    ).toBe(false);
    expect(
      studentAbsencesQuerySchema.safeParse({ from: '2026-10-02', to: '2026-10-01' }).success,
    ).toBe(false);
    expect(studentAbsencesQuerySchema.safeParse({ from: '2026-10-02' }).success).toBe(false);
  });

  // Task 11.52: a quarter in place of the dates, never with them.
  it('reads a quarter, current or by id, and never with dates', () => {
    expect(studentAbsencesQuerySchema.safeParse({ quarter: 'current' }).success).toBe(true);
    expect(studentAbsencesQuerySchema.safeParse({ quarter: OTHER }).success).toBe(true);
    expect(studentAbsencesQuerySchema.safeParse({ quarter: 'last' }).success).toBe(false);
    expect(
      studentAbsencesQuerySchema.safeParse({
        quarter: 'current',
        from: '2026-10-01',
        to: '2026-10-02',
      }).success,
    ).toBe(false);
  });
});

// Task 11.49: each day carries the class of that date, with the grade that sorts it.
describe('a day of the Student absences page', () => {
  const day = {
    student: {
      id: STUDENT,
      uid: '0000001',
      firstName: 'Olim',
      lastName: 'Aliyev',
      paternalName: null,
    },
    class: { id: OTHER, name: '10 London', grade: 10 },
    date: '2026-10-12',
    lessons: [],
    presentEarlier: false,
    reason: null,
    canEdit: true,
  };

  it('takes the class of the day', () => {
    expect(studentAbsenceDaySchema.parse(day).class).toEqual({
      id: OTHER,
      name: '10 London',
      grade: 10,
    });
  });

  it('refuses a day without its class, or a class without a whole grade', () => {
    const without: Partial<typeof day> = { ...day };
    delete without.class;
    expect(studentAbsenceDaySchema.safeParse(without).success).toBe(false);
    for (const grade of [-1, 7.5]) {
      expect(
        studentAbsenceDaySchema.safeParse({ ...day, class: { ...day.class, grade } }).success,
      ).toBe(false);
    }
  });

  it('takes no classId for All classes, and refuses a misspelled one', () => {
    expect(studentAbsencesQuerySchema.safeParse({}).success).toBe(true);
    expect(studentAbsencesQuerySchema.safeParse({ classid: OTHER }).success).toBe(false);
  });
});
