import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  bellProblems,
  chooseSoat,
  numberDay,
  sameBells,
  slotsOfSoat,
  soatAt,
  soatOfLesson,
  type Bells,
} from './bells.js';
import { dayTimes, type DaySlotInput } from './day.js';

/** "08:30" as minutes after midnight. */
const at = (hours: number, minutes: number): number => hours * 60 + minutes;

// docs/spec/03-school-setup.md, Bell schedule; build plan 11.41, Done when:
// Aeroport's bells, 8 soats from 09:00 to 15:30.
const AEROPORT: Bells = [0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({
  number: index + 1,
  start: at(9, 0) + index * 50,
  end: at(9, 0) + index * 50 + 40,
}));

const lesson40: DaySlotInput = { kind: 'lesson', lengthMinutes: 40 };
const break10: DaySlotInput = { kind: 'break', lengthMinutes: 10 };
const lunch40: DaySlotInput = { kind: 'break', lengthMinutes: 40 };
const fridayLunch90: DaySlotInput = { kind: 'break', lengthMinutes: 90 };

/** Monday to Thursday: five lessons, lunch at 13:10, then the 14:00 lesson and one more. */
const MONDAY = dayTimes(at(9, 0), [
  lesson40,
  break10,
  lesson40,
  break10,
  lesson40,
  break10,
  lesson40,
  break10,
  lesson40,
  break10,
  lunch40,
  break10,
  lesson40,
  break10,
  lesson40,
]);

/** Friday: four lessons, a 90-minute "Juma tushligi" over soats 5 and 6, then the 14:00 lesson. */
const FRIDAY = dayTimes(at(9, 0), [
  lesson40,
  break10,
  lesson40,
  break10,
  lesson40,
  break10,
  lesson40,
  break10,
  fridayLunch90,
  break10,
  lesson40,
  break10,
  lesson40,
]);

describe('soatAt', () => {
  it('finds the soat whose half-open time holds the minute', () => {
    expect(soatAt(AEROPORT, at(9, 0))).toBe(1);
    expect(soatAt(AEROPORT, at(9, 39))).toBe(1);
    expect(soatAt(AEROPORT, at(9, 40))).toBeNull();
    expect(soatAt(AEROPORT, at(14, 0))).toBe(7);
    expect(soatAt(AEROPORT, at(15, 29))).toBe(8);
    expect(soatAt(AEROPORT, at(15, 30))).toBeNull();
    expect(soatAt(AEROPORT, at(8, 0))).toBeNull();
  });
});

describe('numberDay', () => {
  it('gives the 14:00 lesson the 7th soat on Monday and on Friday, whatever its lesson order', () => {
    // `03`: "a lunch that takes one or two soats moves no number".
    const monday = numberDay(MONDAY, AEROPORT);
    const friday = numberDay(FRIDAY, AEROPORT);
    const mondayAt14 = monday.find((slot) => slot.start === at(14, 0));
    const fridayAt14 = friday.find((slot) => slot.start === at(14, 0));
    expect(mondayAt14).toMatchObject({ kind: 'lesson', soat: 7, lessonOrder: 6 });
    expect(fridayAt14).toMatchObject({ kind: 'lesson', soat: 7, lessonOrder: 5 });
  });

  it('shows a lunch in the soats it covers', () => {
    // `03`: "A slot of break kind that covers a soat (lunch) shows its name in that soat."
    const mondayLunch = numberDay(MONDAY, AEROPORT).find((slot) => slot.start === at(13, 10));
    const fridayLunch = numberDay(FRIDAY, AEROPORT).find((slot) => slot.start === at(12, 20));
    expect(mondayLunch).toMatchObject({ kind: 'break', soat: null, soatsCovered: [6] });
    expect(fridayLunch).toMatchObject({ kind: 'break', soat: null, soatsCovered: [5, 6] });
    // A short break covers no soat.
    expect(numberDay(MONDAY, AEROPORT).find((slot) => slot.start === at(9, 40))).toMatchObject({
      soatsCovered: [],
    });
  });

  it('keeps the old numbering in a branch with no bell schedule', () => {
    // `03`: "A branch with no bell schedule numbers its lessons by their place among the
    // day's lesson slots, as before."
    const numbered = numberDay(MONDAY, null);
    expect(numbered.filter((slot) => slot.kind === 'lesson').map((slot) => slot.soat)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(
      numbered.filter((slot) => slot.kind === 'break').every((slot) => slot.soat === null),
    ).toBe(true);
  });

  it('with no bells, the soat of every lesson slot is its lesson order (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 600 }),
        fc.array(
          fc.record({
            kind: fc.constantFrom('lesson' as const, 'break' as const),
            lengthMinutes: fc.integer({ min: 5, max: 90 }),
          }),
          { minLength: 1, maxLength: 20 },
        ),
        (start, slots) => {
          for (const slot of numberDay(dayTimes(start, slots), null)) {
            expect(slot.soat).toBe(slot.lessonOrder);
          }
        },
      ),
    );
  });
});

describe('soatOfLesson', () => {
  it('numbers a dated lesson by its own start, not by its template slot', () => {
    // A lesson moved for one day to 14:00 is in the 7th soat.
    expect(soatOfLesson(AEROPORT, at(14, 0), MONDAY)).toBe(7);
    // With no bells, the lesson keeps its place among the day's lesson slots.
    expect(soatOfLesson(null, at(14, 0), MONDAY)).toBe(6);
    expect(soatOfLesson(null, at(14, 5), MONDAY)).toBeNull();
    expect(soatOfLesson(null, at(14, 0), null)).toBeNull();
  });
});

describe('slotsOfSoat', () => {
  it('names the lesson slot of a soat, none for a lunch, two when they drift', () => {
    expect(slotsOfSoat(MONDAY, AEROPORT, 7).map((slot) => slot.start)).toEqual([at(14, 0)]);
    expect(slotsOfSoat(MONDAY, AEROPORT, 6)).toEqual([]);
    expect(slotsOfSoat(FRIDAY, AEROPORT, 5)).toEqual([]);
    expect(slotsOfSoat(MONDAY, null, 6).map((slot) => slot.start)).toEqual([at(14, 0)]);
    // 35-minute lessons with no break drift: 09:00 and 09:35 both start in soat 1.
    const drifting = dayTimes(at(9, 0), [
      { kind: 'lesson', lengthMinutes: 35 },
      { kind: 'lesson', lengthMinutes: 35 },
    ]);
    expect(slotsOfSoat(drifting, AEROPORT, 1).map((slot) => slot.start)).toEqual([
      at(9, 0),
      at(9, 35),
    ]);
  });
});

describe('bellProblems', () => {
  it('lists the lesson slots in no soat and the soats that hold two lessons', () => {
    expect(bellProblems(MONDAY, AEROPORT)).toEqual({ outside: [], shared: [] });
    const early = dayTimes(at(8, 0), [lesson40, { kind: 'break', lengthMinutes: 20 }, lesson40]);
    expect(bellProblems(early, AEROPORT)).toEqual({
      outside: [{ start: at(8, 0), end: at(8, 40) }],
      shared: [],
    });
    const drifting = dayTimes(at(9, 0), [
      { kind: 'lesson', lengthMinutes: 35 },
      { kind: 'lesson', lengthMinutes: 35 },
    ]);
    expect(bellProblems(drifting, AEROPORT)).toEqual({
      outside: [],
      shared: [{ soat: 1, starts: [at(9, 0), at(9, 35)] }],
    });
  });
});

describe('sameBells', () => {
  it('compares numbers and times', () => {
    expect(sameBells(AEROPORT, [...AEROPORT])).toBe(true);
    expect(sameBells(AEROPORT, AEROPORT.slice(0, 7))).toBe(false);
    expect(sameBells(null, null)).toBe(true);
    expect(sameBells(AEROPORT, null)).toBe(false);
  });
});

describe('chooseSoat', () => {
  const drifting = dayTimes(at(9, 0), [
    { kind: 'lesson', lengthMinutes: 35 },
    { kind: 'lesson', lengthMinutes: 35 },
    { kind: 'break', lengthMinutes: 10 },
    { kind: 'lesson', lengthMinutes: 35 },
  ]);

  it('names the one lesson slot of a soat', () => {
    expect(chooseSoat(MONDAY, AEROPORT, 7, undefined)).toMatchObject({
      slot: { start: at(14, 0), lessonOrder: 6 },
    });
    expect(chooseSoat(FRIDAY, AEROPORT, 7, undefined)).toMatchObject({
      slot: { start: at(14, 0), lessonOrder: 5 },
    });
  });

  it('names nothing for a lunch soat or one past the day', () => {
    expect(chooseSoat(MONDAY, AEROPORT, 6, undefined)).toEqual({ problem: 'no_such_lesson_slot' });
    expect(chooseSoat(MONDAY, AEROPORT, 9, undefined)).toEqual({ problem: 'no_such_lesson_slot' });
    expect(chooseSoat(MONDAY, AEROPORT, undefined, undefined)).toEqual({
      problem: 'no_such_lesson_slot',
    });
  });

  it('asks which lesson is meant when a soat holds two, and takes the start', () => {
    expect(chooseSoat(drifting, AEROPORT, 1, undefined)).toEqual({
      problem: 'soat_two_lessons',
      starts: [at(9, 0), at(9, 35)],
    });
    expect(chooseSoat(drifting, AEROPORT, 1, at(9, 35))).toMatchObject({
      slot: { start: at(9, 35), lessonOrder: 2 },
    });
  });

  it('refuses a start that is no lesson slot or disagrees with the soat', () => {
    expect(chooseSoat(MONDAY, AEROPORT, 7, at(13, 10))).toEqual({ problem: 'no_such_lesson_slot' });
    expect(chooseSoat(MONDAY, AEROPORT, 6, at(14, 0))).toEqual({ problem: 'no_such_lesson_slot' });
    // A lesson in no soat is named by its start alone.
    const early = dayTimes(at(8, 0), [lesson40]);
    expect(chooseSoat(early, AEROPORT, undefined, at(8, 0))).toMatchObject({
      slot: { start: at(8, 0), soat: null },
    });
  });

  it('with no bells, the soat is the lesson order', () => {
    expect(chooseSoat(MONDAY, null, 6, undefined)).toMatchObject({ slot: { start: at(14, 0) } });
  });
});
