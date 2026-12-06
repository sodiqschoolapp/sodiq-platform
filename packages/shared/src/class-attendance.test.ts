import { describe, expect, it } from 'vitest';
import { classAttendanceQuerySchema, classAttendanceSchema } from './class-attendance.js';

const CLASS = '0199a000-0000-7000-8000-000000000001';
const LESSON = '0199a000-0000-7000-8000-000000000002';
const STUDENT = '0199a000-0000-7000-8000-000000000003';

// Task 11.50: the query and the answer of the Class attendance route.
describe('the Class attendance schemas', () => {
  it('reads a class, a date and own, and refuses any other field (a strict query)', () => {
    expect(
      classAttendanceQuerySchema.parse({ classId: CLASS, date: '2026-10-26', own: 'true' }),
    ).toEqual({ classId: CLASS, date: '2026-10-26', own: 'true' });
    expect(classAttendanceQuerySchema.parse({})).toEqual({});
    expect(classAttendanceQuerySchema.safeParse({ class: CLASS }).success).toBe(false);
    expect(classAttendanceQuerySchema.safeParse({ date: '26.10.2026' }).success).toBe(false);
    expect(classAttendanceQuerySchema.safeParse({ own: 'yes' }).success).toBe(false);
  });

  // Task 11.52: the week of a date.
  it('reads span day or week, and refuses another', () => {
    expect(classAttendanceQuerySchema.parse({ span: 'week' })).toEqual({ span: 'week' });
    expect(classAttendanceQuerySchema.parse({ span: 'day' })).toEqual({ span: 'day' });
    expect(classAttendanceQuerySchema.safeParse({ span: 'month' }).success).toBe(false);
  });

  it('takes a column with its lessons and per-lesson "not entered", and a student’s cells', () => {
    const figure = { attended: 0, marked: 1, unmarked: 0, exempt: 0, percent: 0 };
    const answer = {
      date: '2026-10-26',
      today: '2026-10-26',
      classes: [{ id: CLASS, name: '7 Oxford' }],
      classId: CLASS,
      className: '7 Oxford',
      grade: 7,
      tutor: { firstName: 'Ozoda', lastName: 'Ismoilova', kind: 'acting' },
      readerIsTutor: false,
      dayFigure: { attended: 0, marked: 1, unmarked: 0, exempt: 0, percent: 0 },
      editsReasons: true,
      columns: [
        {
          soat: 1,
          start: 480,
          end: 525,
          state: 'held',
          now: false,
          lessons: [
            {
              id: LESSON,
              subject: { uz: 'Matematika', ru: 'Математика', en: 'Maths' },
              colour: 'red',
              group: null,
              teacher: 'Karimov A.',
              state: 'held',
            },
          ],
          figure,
          notEntered: [],
        },
      ],
      students: [
        {
          id: STUDENT,
          number: 1,
          firstName: 'Anvar',
          lastName: 'Abdullayev',
          paternalName: null,
          cells: [{ kind: 'mark', lessonId: LESSON, mark: 0, counted: true }],
          day: figure,
          covers: [0],
          exemption: 'back',
          reason: null,
        },
      ],
    };
    expect(classAttendanceSchema.parse(answer)).toEqual(answer);
    // A mark 4 or 5 is never stored: an exempt cell names its kind.
    const [student] = answer.students;
    const exempt = {
      ...answer,
      students: [
        { ...student, cells: [{ kind: 'mark', lessonId: LESSON, mark: 4, counted: true }] },
      ],
    };
    expect(classAttendanceSchema.safeParse(exempt).success).toBe(false);
    // A column holds at least one lesson.
    const [column] = answer.columns;
    const empty = { ...answer, columns: [{ ...column, lessons: [] }] };
    expect(classAttendanceSchema.safeParse(empty).success).toBe(false);
    // Task 11.51: the exemption beside the name is one of two words, the Tutor of one kind.
    const unknown = { ...answer, students: [{ ...student, exemption: 'ended' }] };
    expect(classAttendanceSchema.safeParse(unknown).success).toBe(false);
    const kind = { ...answer, tutor: { firstName: 'A', lastName: 'B', kind: 'deputy' } };
    expect(classAttendanceSchema.safeParse(kind).success).toBe(false);
  });
});
