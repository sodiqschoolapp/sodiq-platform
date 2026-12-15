import { describe, expect, it } from 'vitest';
import { studentCardSchema } from './student-cards.js';

// Task 11.65: the card answers where the student should be now (docs/spec/04-people.md, Student
// cards: the subject, the room, the soat and its times; no teacher, no other field).
const LESSON = {
  subject: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
  room: '204',
  soat: 3,
  start: '10:00',
  end: '10:45',
};

const CARD = {
  firstName: 'Malika',
  lastName: 'Rahimova',
  uid: null,
  branch: 'Chilonzor',
  grade: 9,
  className: '9 Oxford',
  hasPhoto: false,
  exemptions: [],
  now: { kind: 'lesson', lesson: LESSON },
  next: { ...LESSON, start: '10:55', end: '11:40', soat: null, room: null, exempt: true },
  readAt: '2026-10-15T05:00:00.000Z',
};

describe('the student card answer', () => {
  it('takes a lesson now, free now (exempt or not), a next lesson or none', () => {
    expect(studentCardSchema.parse(CARD)).toEqual(CARD);
    for (const now of [
      { kind: 'free', exempt: true },
      { kind: 'free', exempt: false },
    ]) {
      expect(studentCardSchema.safeParse({ ...CARD, now, next: null }).success).toBe(true);
    }
  });

  it('refuses a teacher or any other field in now and next', () => {
    const teacher = 'Dilnoza Karimova';
    expect(
      studentCardSchema.safeParse({
        ...CARD,
        now: { kind: 'lesson', lesson: { ...LESSON, teacher } },
      }).success,
    ).toBe(false);
    expect(
      studentCardSchema.safeParse({ ...CARD, now: { kind: 'free', exempt: false, teacher } })
        .success,
    ).toBe(false);
    expect(studentCardSchema.safeParse({ ...CARD, next: { ...CARD.next, teacher } }).success).toBe(
      false,
    );
    expect(
      studentCardSchema.safeParse({
        ...CARD,
        now: { kind: 'lesson', lesson: { ...LESSON, subject: { ...LESSON.subject, id: 'x' } } },
      }).success,
    ).toBe(false);
  });

  it('refuses a card without now or next', () => {
    const without = (key: string) =>
      Object.fromEntries(Object.entries(CARD).filter(([name]) => name !== key));
    const noNow = without('now');
    const noNext = without('next');
    expect(studentCardSchema.safeParse(noNow).success).toBe(false);
    expect(studentCardSchema.safeParse(noNext).success).toBe(false);
  });
});
