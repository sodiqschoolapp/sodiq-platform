import type { TimetableView, ViewDay, ViewLesson } from '@sodiq/shared';
import { describe, expect, it } from 'vitest';
import { breakOf, gradeAndName, itemsOf, viewRows } from './view-rows';

// Task 11.42: the rows every layout of the views draws (moved from the week grid of task 11.41).
// All names are invented.
const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const lesson = (n: number, fields: Partial<ViewLesson> = {}): ViewLesson => ({
  id: uid(300 + n),
  date: '2026-10-12',
  start: 540,
  end: 580,
  unit: { kind: 'class', id: uid(101), name: '7 Oxford' },
  subject: {
    id: uid(200),
    names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
    colour: 'blue',
  },
  teacher: { id: uid(600), kind: 'person', name: 'Karimova Aziza' },
  room: { id: uid(400), name: 'Room 12' },
  cancelCause: null,
  cancelReason: null,
  changed: false,
  state: 'upcoming',
  away: null,
  roomOut: null,
  substitution: null,
  classIds: [uid(101)],
  lessonNumber: 1,
  replacedHere: false,
  journalId: null,
  status: null,
  ...fields,
});

const SOATS = [0, 1, 2].map((index) => ({
  lessonNumber: index + 1,
  start: 540 + index * 50,
  end: 580 + index * 50,
}));

const day = (date: string, fields: Partial<ViewDay> = {}): ViewDay => ({
  date,
  outsideYear: false,
  dayOff: null,
  version: { number: 1, startsOn: '2026-10-05' },
  fromPattern: false,
  axis: 'slots',
  slots: SOATS,
  soats: true,
  breaks: [],
  ...fields,
});

const view = (fields: Partial<TimetableView>): TimetableView => ({
  kind: 'teacher',
  span: 'day',
  today: '2026-10-12',
  nowMinutes: 0,
  subject: null,
  classes: [],
  days: [day('2026-10-12')],
  lessons: [],
  exams: [],
  busy: [],
  ...fields,
});

describe('the rows of a view', () => {
  it('has one row per soat and a row of its time for a lesson in no soat', () => {
    const read = view({
      lessons: [lesson(1), lesson(2, { start: 480, end: 520, lessonNumber: null })],
    });
    const { clock, rows } = viewRows(read);
    expect(clock).toBe(false);
    expect(rows.map((row) => row.key)).toEqual(['time-480-520', 'soat-1', 'soat-2', 'soat-3']);
    const [first] = itemsOf(read, '2026-10-12');
    const theDay = read.days[0];
    if (first === undefined || theDay === undefined) throw new Error('The day has items.');
    expect(rows.filter((row) => row.holds(first, theDay)).map((row) => row.key)).toEqual([
      'time-480-520',
    ]);
  });

  it('keeps lesson numbers where the branch has no bells, and a row of its time for an exam no slot holds', () => {
    const read = view({
      days: [day('2026-10-12', { soats: false, slots: SOATS.slice(0, 2) })],
      lessons: [lesson(1)],
      exams: [
        {
          id: uid(700),
          date: '2026-10-12',
          title: 'Quarter exam',
          subject: null,
          start: 700,
          end: 745,
          rooms: [],
        },
      ],
    });
    expect(viewRows(read).rows.map((row) => row.key)).toEqual(['1', '2', 'time-700-745']);
  });

  it('is on the clock axis when a day is', () => {
    const read = view({
      days: [day('2026-10-12', { axis: 'clock', slots: [], soats: false })],
      lessons: [lesson(1, { lessonNumber: null })],
    });
    const { clock, rows } = viewRows(read);
    expect(clock).toBe(true);
    expect(rows.map((row) => row.key)).toEqual(['540-580']);
  });

  it('names the lunch of a soat on a class’s day', () => {
    const read = view({ days: [day('2026-10-12', { breaks: [{ name: 'Tushlik', soats: [2] }] })] });
    const theDay = read.days[0];
    if (theDay === undefined) throw new Error('One day.');
    expect(viewRows(read).rows.map((row) => breakOf(theDay, row))).toEqual([null, 'Tushlik', null]);
  });

  it('parts a class’s grade from its name, and leaves a group whole', () => {
    expect(gradeAndName({ kind: 'class', id: uid(1), name: '10 Oxford' })).toEqual({
      grade: '10',
      name: 'Oxford',
    });
    expect(gradeAndName({ kind: 'group', id: uid(2), name: '7 English A' })).toEqual({
      grade: null,
      name: '7 English A',
    });
  });
});
