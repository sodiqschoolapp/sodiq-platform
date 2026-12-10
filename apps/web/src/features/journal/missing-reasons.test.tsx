import type { ClassAttendance, Role, StudentAbsences } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import {
  fakeApi,
  json,
  NORTH,
  refusal,
  renderApp,
  sessionOf,
  type ApiCall,
} from '@/testing/render-app';
import { setWindowWidth } from '@/testing/window-width';

const uid = (n: number): string => `0199f000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const sessionAs = (role: Role) => sessionOf({ assignments: [{ role, branchId: NORTH.id }] });

const OXFORD = uid(1);
const CAMBRIDGE = uid(2);
const Q1 = uid(3);

/** A day of a student with a 0 (or a reason only, with no lesson). */
const dayOf = (
  n: number,
  date: string,
  input: { reason?: boolean; lessons?: boolean; classId?: string } = {},
): StudentAbsences['days'][number] => ({
  student: {
    id: uid(100 + n),
    uid: String(n).padStart(7, '0'),
    firstName: 'Olim',
    lastName: `Talaba${String(n)}`,
    paternalName: null,
  },
  class:
    input.classId === CAMBRIDGE
      ? { id: CAMBRIDGE, name: '7 Cambridge', grade: 7 }
      : { id: OXFORD, name: '6 Oxford', grade: 6 },
  date,
  lessons:
    input.lessons === false
      ? []
      : [
          {
            id: uid(500 + n),
            start: 480,
            subject: { uz: 'Matematika', ru: 'Математика', en: 'Maths' },
            mark: 0,
          },
        ],
  presentEarlier: false,
  reason:
    input.reason === true
      ? {
          studentId: uid(100 + n),
          date,
          category: 'illness',
          note: '',
          file: null,
          changedBy: { accountId: uid(90), login: 'tutor', name: 'Ismoilova Ozoda' },
          changedAt: `${date}T05:00:00.000Z`,
        }
      : null,
  canEdit: true,
});

/**
 * Tuesday 27 October, the first quarter: seven earlier days with no reason (one in another class),
 * one with a reason, one with a reason and no lesson, and one today with no reason.
 */
const ANSWER: StudentAbsences = {
  classId: null,
  from: '2026-09-01',
  to: '2026-10-27',
  today: '2026-10-27',
  quarterId: Q1,
  quarters: [{ id: Q1, number: 1, start: '2026-09-01', end: '2026-10-31' }],
  classes: [
    { id: OXFORD, name: '6 Oxford' },
    { id: CAMBRIDGE, name: '7 Cambridge' },
  ],
  days: [
    dayOf(1, '2026-10-27'),
    dayOf(2, '2026-10-26'),
    dayOf(3, '2026-10-23', { classId: CAMBRIDGE }),
    dayOf(4, '2026-10-22'),
    dayOf(5, '2026-10-21', { reason: true }),
    dayOf(6, '2026-10-20'),
    dayOf(7, '2026-10-19', { reason: true, lessons: false }),
    dayOf(8, '2026-10-15'),
    dayOf(9, '2026-10-14'),
    dayOf(10, '2026-10-13'),
  ],
};

/** The class's day of Talaba10 (13 October), as Class attendance answers it. */
const DAY: ClassAttendance = {
  date: '2026-10-13',
  today: '2026-10-27',
  classes: [{ id: OXFORD, name: '6 Oxford' }],
  classId: OXFORD,
  className: '6 Oxford',
  grade: 6,
  tutor: null,
  readerIsTutor: true,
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
          id: uid(510),
          subject: { uz: 'Matematika', ru: 'Математика', en: 'Maths' },
          colour: 'blue',
          group: null,
          teacher: null,
          state: 'held',
        },
      ],
      figure: { attended: 0, marked: 1, unmarked: 0, exempt: 0, percent: 0 },
      notEntered: [],
    },
  ],
  students: [
    {
      id: uid(110),
      number: 1,
      firstName: 'Olim',
      lastName: 'Talaba10',
      paternalName: null,
      cells: [{ kind: 'mark', lessonId: uid(510), mark: 0, counted: true }],
      day: { attended: 0, marked: 1, unmarked: 0, exempt: 0, percent: 0 },
      covers: [0],
      exemption: null,
      reason: null,
    },
  ],
};

/** Today's list has no class to show (its own tests are the home page's). */
const NO_CLASS: ClassAttendance = {
  ...DAY,
  classes: [],
  classId: null,
  className: null,
  grade: null,
  columns: [],
  students: [],
  dayFigure: null,
  editsReasons: false,
};

function open(answer: StudentAbsences | 'refused' = ANSWER): ApiCall[] {
  const calls: ApiCall[] = fakeApi({
    'GET /api/auth/session': () => json(sessionAs('tutor')),
    'GET /api/journal/student-absences': () =>
      answer === 'refused' ? refusal('internal_error', 500) : json(answer),
    // Today's list asks for its own classes; the card asks for a class and a date.
    'GET /api/journal/class-attendance': () =>
      json((calls.at(-1)?.query ?? '').includes('date=') ? DAY : NO_CLASS),
    'GET /api/journal/exemptions-today': () =>
      json({ date: '2026-10-27', exemptToday: [], backToday: [] }),
    // Task 11.59: no open comment for the tutor.
    'GET /api/journal/tutor-comments': () => json({ comments: [] }),
  });
  renderApp('/');
  return calls;
}

const section = () =>
  waitFor(() => {
    const found = document.querySelector('[data-missing-reasons]');
    expect(found).not.toBeNull();
    return found as HTMLElement;
  });

// Task 11.52 (`08`, Home pages by role, the Tutor row; the owner, 6 December 2026).
describe('the absences without a reason on the Tutor’s home', () => {
  it('lists the earlier days of the quarter with no reason, oldest first, five of them', async () => {
    const calls = open();
    const found = await section();
    expect(
      within(found).getByRole('heading', { name: en.home.missingReasons.title }),
    ).toBeDefined();
    // Seven earlier days with no reason: today's and the ones with a reason are left out.
    expect(found.textContent).toContain(
      en.home.missingReasons.caption_other
        .replace('{{count}}', '7')
        .replace('{{number}}', '1')
        .replace('{{date}}', '31 October'),
    );
    const rows = [...found.querySelectorAll('[data-missing-day]')];
    expect(rows.map((row) => row.getAttribute('data-missing-day'))).toEqual([
      '2026-10-13',
      '2026-10-14',
      '2026-10-15',
      '2026-10-20',
      '2026-10-22',
    ]);
    // Several own classes: each row names its class.
    expect(rows[0]?.textContent).toContain('6 Oxford');
    expect(rows[0]?.textContent).toContain('14 days ago');
    expect(calls.find((call) => call.route === 'GET /api/journal/student-absences')?.query).toBe(
      '?quarter=current',
    );
    // The button to the Sabablar tab, on the days with no reason, with the two more counted.
    const all = found.querySelector('[data-missing-all]') as HTMLAnchorElement;
    expect(all.textContent).toBe(en.home.missingReasons.allMore_other.replace('{{count}}', '2'));
    const href = decodeURIComponent(all.getAttribute('href') ?? '');
    expect(href).toContain('/journal/class-attendance');
    expect(href).toContain('tab=reasons');
    expect(href).toContain('"category":"none"');
  });

  // The owner, 7 December 2026, the design "Mobile fixes", frame "Absences C".
  it('keeps the table at phone width, with the short names and the short weekday', async () => {
    setWindowWidth(375);
    const surnames = [
      'Abdullayev',
      'Boboyev',
      'Choriyev',
      'Davronov',
      'Ergashev',
      'Fayzullayev',
      'Gʻulomov',
      'Hasanov',
      'Ismoilov',
      'Jurayev',
    ];
    open({
      ...ANSWER,
      days: ANSWER.days.map((day, index) => ({
        ...day,
        student: { ...day.student, lastName: surnames[index % surnames.length] ?? 'Gulomov' },
      })),
    });
    const found = await section();
    // The column heads stay, as on a wide window.
    expect(found.textContent).toContain(en.home.missingReasons.lessons);
    const first = found.querySelector('[data-missing-day="2026-10-13"]') as HTMLElement;
    expect(first.dataset.phone).toBe('true');
    const name = first.querySelector('[data-missing-name]') as HTMLElement;
    // The short name on screen; the whole name its title and what a screen reader reads.
    expect(name.querySelector('[data-short-name]')?.textContent).toBe('J. Olim');
    expect(name.querySelector('[data-short-name]')?.getAttribute('aria-hidden')).toBe('true');
    expect(name.querySelector('.sr-only')?.textContent).toBe('Jurayev Olim');
    expect(name.title).toBe('Jurayev Olim');
    expect(first.textContent).toContain('Tue, 13 October');
    // The button keeps its size and shows the short word; its name holds that word.
    const write = within(first).getByRole('button', {
      name: en.home.missingReasons.write,
    });
    expect(write.textContent).toBe(en.journal.classAttendance.reasons.action);
    expect(write.className).toContain('max-sm:h-11 max-sm:text-sm');
    expect(write.className).not.toMatch(/h-auto|min-h-|text-\[0\.6875rem\]/);
    // The mark's short word, the whole one its title.
    const marks = first.querySelector('[data-day-marks]') as HTMLElement;
    expect(marks.textContent).toBe(en.journal.classAttendance.short.mark0);
    expect(marks.title).toBe(en.journal.lessonMode.marks.absent);
  });

  it('names a student absent on two days by one short name at phone width', async () => {
    setWindowWidth(375);
    const jurayev = { ...dayOf(10, '2026-10-13').student, lastName: 'Jurayev' };
    open({
      ...ANSWER,
      days: ANSWER.days.map((day, index) => ({
        ...day,
        student: index >= 8 ? jurayev : { ...day.student, lastName: `Sobirov${String(index)}` },
      })),
    });
    const found = await section();
    const names = ['2026-10-13', '2026-10-14'].map(
      (date) => found.querySelector(`[data-missing-day="${date}"] [data-short-name]`)?.textContent,
    );
    expect(names).toEqual(['J. Olim', 'J. Olim']);
  });

  it('shows the whole names on a wide window', async () => {
    open();
    const found = await section();
    const first = found.querySelector('[data-missing-day="2026-10-13"]') as HTMLElement;
    expect(first.dataset.phone).toBeUndefined();
    expect(first.querySelector('[data-missing-name]')?.textContent).toBe('Talaba10 Olim');
    expect(first.textContent).toContain('Tuesday, 13 October');
    expect(
      within(first).getByRole('button', { name: en.home.missingReasons.write }).textContent,
    ).toBe(en.home.missingReasons.write);
  });

  it('opens the card of the day from Write the reason', async () => {
    const calls = open();
    const found = await section();
    const first = found.querySelector('[data-missing-day="2026-10-13"]') as HTMLElement;
    fireEvent.click(within(first).getByRole('button', { name: en.home.missingReasons.write }));
    const card = await screen.findByRole('dialog');
    expect(within(card).getByText('Talaba10 Olim')).toBeDefined();
    expect(
      calls.filter((call) => call.route === 'GET /api/journal/class-attendance').at(-1)?.query,
    ).toBe(`?classId=${OXFORD}&date=2026-10-13`);
  });

  it('is not there when every earlier day has its reason', async () => {
    const calls = open({
      ...ANSWER,
      days: ANSWER.days.filter((day) => day.reason !== null || day.date === '2026-10-27'),
    });
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'GET /api/journal/student-absences')).toBe(true);
    });
    await screen.findByRole('heading', { name: en.home.absentToday.title }).catch(() => null);
    expect(document.querySelector('[data-missing-reasons]')).toBeNull();
  });

  it('says "See them all" with nothing more to count, and no class with one class', async () => {
    open({
      ...ANSWER,
      classes: [{ id: OXFORD, name: '6 Oxford' }],
      days: ANSWER.days.slice(0, 2),
    });
    const found = await section();
    expect(found.querySelector('[data-missing-all]')?.textContent).toBe(en.home.missingReasons.all);
    expect(found.querySelector('[data-missing-day]')?.textContent).not.toContain('6 Oxford');
  });

  it('says so when the list cannot be read, with a retry', async () => {
    open('refused');
    expect(await screen.findByRole('button', { name: en.problems.retry })).toBeDefined();
  });
});
