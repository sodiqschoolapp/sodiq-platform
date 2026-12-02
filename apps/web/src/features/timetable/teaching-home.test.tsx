import type { HomeBusy, HomeExam, HomeLesson, Role, TeachingHome } from '@sodiq/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf, SOUTH } from '@/testing/render-app';
import { setWindowWidth } from '@/testing/window-width';

const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

// All names are invented. Task 5.9b, pull request #198: the home page of a
// person who teaches (06, Teachers who work in several branches: "Today's
// lessons from all branches appear together in time order, each labelled with
// its branch"; Views and outputs: "Teacher home page: today's lessons as a
// list ... and the week as a table").
const TODAY = '2026-10-19';

const lesson = (n: number, fields: Partial<HomeLesson> = {}): HomeLesson => ({
  id: uid(300 + n),
  date: TODAY,
  start: 480,
  end: 525,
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
  branch: NORTH,
  startsAt: '2026-10-19T03:00:00.000Z',
  endsAt: '2026-10-19T03:45:00.000Z',
  today: true,
  ...fields,
});

const exam: HomeExam = {
  id: uid(700),
  date: TODAY,
  title: 'Quarter exam',
  subject: null,
  start: 660,
  end: 705,
  rooms: [
    { room: { id: uid(401), name: 'Hall' }, classIds: [], units: ['8 Yale'], invigilators: [] },
  ],
  branch: NORTH,
  startsAt: '2026-10-19T06:00:00.000Z',
  endsAt: '2026-10-19T06:45:00.000Z',
  today: true,
};

const busy: HomeBusy = {
  date: TODAY,
  start: 600,
  end: 645,
  branch: { id: uid(9), name: 'East' },
  startsAt: '2026-10-19T05:00:00.000Z',
  endsAt: '2026-10-19T05:45:00.000Z',
  today: true,
};

const homeOf = (fields: Partial<TeachingHome> = {}): TeachingHome => ({
  today: TODAY,
  // 07:00 in Tashkent, before every lesson of the tests (task 10.7).
  now: '2026-10-19T02:00:00.000Z',
  week: { from: TODAY, to: '2026-10-25' },
  branches: [NORTH],
  days: [{ date: TODAY, dayOff: null, version: null, fromPattern: false, branch: NORTH }],
  lessons: [],
  exams: [],
  busy: [],
  ...fields,
});

const rowsOf = (section: string): string[][] =>
  [...document.querySelectorAll(`[${section}] tbody tr`)].map((one) =>
    [...one.querySelectorAll('td')].map((cell) => cell.textContent ?? ''),
  );

function openHome(answer: () => Response | Promise<Response>, role: Role = 'teacher') {
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(
        sessionOf({
          assignments: [
            { role, branchId: NORTH.id },
            { role, branchId: SOUTH.id },
          ],
          branches: [NORTH, SOUTH],
          language: 'en',
        }),
      ),
    'GET /api/timetable/home': answer,
  });
  const shell = renderApp('/', 'en');
  return Object.assign(calls, { shell });
}

describe('the teaching home page', () => {
  it('lists today’s lessons of both branches in time order, each with its branch', async () => {
    // The server's lists are each in order; the page merges them by start moment.
    openHome(() =>
      json(
        homeOf({
          branches: [NORTH, SOUTH],
          lessons: [
            lesson(1, {
              branch: SOUTH,
              start: 360,
              end: 405,
              lessonNumber: 2,
              startsAt: '2026-10-19T01:00:00.000Z',
              endsAt: '2026-10-19T01:45:00.000Z',
              changed: true,
            }),
            lesson(2),
            lesson(3, {
              date: '2026-10-20',
              today: false,
              startsAt: '2026-10-20T03:00:00.000Z',
              endsAt: '2026-10-20T03:45:00.000Z',
            }),
          ],
          exams: [exam],
          busy: [busy],
        }),
      ),
    );
    await screen.findByRole('heading', { name: /^Today, / });
    await waitFor(() => {
      expect(rowsOf('data-home-today')).toEqual([
        [
          '2',
          '06:00–06:45',
          '7 Oxford',
          'Mathematics',
          'Room 12',
          'South',
          en.timetable.day.changed,
          '',
        ],
        [
          '1',
          '08:00–08:45',
          '7 Oxford',
          'Mathematics',
          'Room 12',
          'North',
          en.timetable.day.asPlanned,
          '',
        ],
        ['', '10:00–10:45', 'Busy in East', 'East', '', ''],
        ['', '11:00–11:45', '8 Yale', 'Quarter exam', 'Hall', 'North', en.timetable.day.exam, ''],
      ]);
    });
    expect(document.querySelector('[data-home-today] thead')?.textContent).toContain(
      en.home.lessons.branch,
    );
    // The week: days as columns, Tuesday's lesson in its column.
    const week = document.querySelector('[data-home-week] table');
    expect(week?.querySelectorAll('thead th')).toHaveLength(3);
    expect(rowsOf('data-home-week').find((row) => row[0] === '08:00–08:45')).toEqual([
      '08:00–08:45',
      'Mathematics · 7 Oxford · Room 12 · North',
      'Mathematics · 7 Oxford · Room 12 · North',
    ]);
  });

  it('names no branch when every item is of one branch', async () => {
    openHome(() => json(homeOf({ lessons: [lesson(1)] })));
    await waitFor(() => {
      expect(rowsOf('data-home-today')).toEqual([
        ['1', '08:00–08:45', '7 Oxford', 'Mathematics', 'Room 12', en.timetable.day.asPlanned, ''],
      ]);
    });
    expect(document.querySelector('[data-home-today] thead')?.textContent).not.toContain(
      en.home.lessons.branch,
    );
  });

  it("opens the journal of today's lesson at its date, in the lesson's own branch (task 6.2, From 5.9b)", async () => {
    const calls = openHome(() =>
      json(
        homeOf({
          branches: [NORTH, SOUTH],
          lessons: [
            lesson(1, { journalId: uid(900) }),
            lesson(2, {
              branch: SOUTH,
              start: 600,
              end: 645,
              startsAt: '2026-10-19T05:00:00.000Z',
              endsAt: '2026-10-19T05:45:00.000Z',
              journalId: uid(901),
            }),
          ],
        }),
      ),
    );
    const buttons = await screen.findAllByRole('button', { name: en.journal.open });
    expect(buttons).toHaveLength(2);
    // The lesson of the other branch: the tab switches to it first, so the journal is read there.
    fireEvent.click(buttons[1] as HTMLElement);
    await waitFor(() => {
      expect(calls.shell.router.state.location.pathname).toBe(`/journal/${uid(901)}`);
    });
    expect(calls.shell.router.state.location.search).toEqual({ date: TODAY, view: 'full' });
    expect(calls.shell.view.snapshot().branchId).toBe(SOUTH.id);
    await waitFor(() => {
      const read = calls.filter((call) => call.route === `GET /api/journal/journals/${uid(901)}`);
      expect(read.length).toBeGreaterThan(0);
    });
  });

  it('marks a cancelled lesson and one replaced away', async () => {
    openHome(() =>
      json(
        homeOf({
          lessons: [
            lesson(1, { cancelCause: 'reason', cancelReason: 'School trip', state: 'cancelled' }),
            lesson(2, {
              start: 535,
              end: 580,
              startsAt: '2026-10-19T03:55:00.000Z',
              replacedHere: true,
              teacher: { id: uid(601), kind: 'person', name: 'Nurova Lola' },
              substitution: {
                id: uid(800),
                replaced: { id: uid(600), kind: 'person', name: 'Karimova Aziza' },
              },
            }),
          ],
        }),
      ),
    );
    await waitFor(() => {
      expect(rowsOf('data-home-today').map((row) => row[row.length - 2])).toEqual([
        'Cancelled: School trip',
        'Replaced by Nurova Lola',
      ]);
    });
  });

  it('shows the loading outline while the week is asked for', async () => {
    let release: () => void = () => undefined;
    openHome(
      () =>
        new Promise<Response>((resolve) => {
          release = () => {
            resolve(json(homeOf({ lessons: [lesson(1)] })));
          };
        }),
    );
    await waitFor(() => {
      expect(document.querySelector('[role="status"][aria-busy="true"]')).not.toBeNull();
    });
    expect(document.querySelector('[data-home-today]')).toBeNull();
    release();
    await waitFor(() => {
      expect(rowsOf('data-home-today')).toHaveLength(1);
    });
    expect(document.querySelector('[role="status"][aria-busy="true"]')).toBeNull();
  });

  it('marks a lesson the person substitutes, and draws a busy block in the quiet text colour', async () => {
    openHome(() =>
      json(
        homeOf({
          lessons: [
            lesson(1, {
              substitution: {
                id: uid(800),
                replaced: { id: uid(601), kind: 'person', name: 'Nurova Lola' },
              },
            }),
          ],
          busy: [busy],
        }),
      ),
    );
    await waitFor(() => {
      expect(rowsOf('data-home-today')[0]?.at(-2)).toBe('substitute for Nurova Lola');
    });
    const block = document.querySelector('[data-home-week] [data-busy]');
    expect(block?.className).toBe('text-muted-foreground');
  });

  it('says so when there is nothing today or this week, with a day off named', async () => {
    openHome(() =>
      json(
        homeOf({
          days: [
            {
              date: TODAY,
              dayOff: 'Teachers’ Day',
              version: null,
              fromPattern: false,
              branch: NORTH,
            },
          ],
        }),
      ),
    );
    expect(await screen.findByText(en.home.lessons.noToday)).toBeDefined();
    expect(screen.getByText(en.home.lessons.noWeek)).toBeDefined();
    expect(document.querySelector('[data-day-off]')?.textContent).toBe(
      '19 October, North: day off, Teachers’ Day',
    );
  });

  it('shows a failure with a retry, and the Tutor gets the same part', async () => {
    let failing = true;
    const calls = openHome(
      () => (failing ? refusal('internal_error', 500) : json(homeOf({ lessons: [lesson(1)] }))),
      'tutor',
    );
    const retry = await screen.findByRole('button', { name: en.problems.retry });
    failing = false;
    retry.click();
    await waitFor(() => {
      expect(rowsOf('data-home-today')).toHaveLength(1);
    });
    expect(calls.filter((call) => call.route === 'GET /api/timetable/home').length).toBeGreaterThan(
      1,
    );
  });

  it('is not asked for on the Academic Vice Principal’s home', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'academic_vice_principal', branchId: NORTH.id }] })),
      'GET /api/people/students/no-class': () => json({ count: 0 }),
      'GET /api/people/relatives/no-valid-phone': () => json({ count: 0 }),
      'GET /api/timetable/attention': () =>
        json({
          needsTeacher: [],
          unresolved: [],
          needsInvigilator: [],
          needsRoom: [],
          examsNeedRoom: [],
        }),
    });
    renderApp('/');
    expect(await screen.findByText(en.home.vice.nothingWaiting)).toBeDefined();
    expect(calls.some((call) => call.route === 'GET /api/timetable/home')).toBe(false);
  });

  it('sums up today’s held lessons by their status and lists the reminders (task 8.7, 07: "3 of 5 lessons complete")', async () => {
    fakeApi({
      'GET /api/auth/session': () =>
        json(
          sessionOf({
            assignments: [{ role: 'teacher', branchId: NORTH.id }],
            branches: [NORTH],
            language: 'en',
          }),
        ),
      'GET /api/timetable/home': () =>
        json(
          homeOf({
            lessons: [
              lesson(1, { state: 'held', status: 'complete' }),
              lesson(2, {
                state: 'held',
                status: 'in_progress',
                start: 535,
                end: 580,
                startsAt: '2026-10-19T03:55:00.000Z',
                endsAt: '2026-10-19T04:40:00.000Z',
              }),
              lesson(3, {
                start: 900,
                end: 945,
                startsAt: '2026-10-19T10:00:00.000Z',
                endsAt: '2026-10-19T10:45:00.000Z',
              }),
            ],
          }),
        ),
      'GET /api/journal/reminders': () =>
        json({
          today: TODAY,
          reminders: [
            {
              kind: 'no_attendance',
              lesson: {
                id: uid(302),
                journalId: uid(900),
                date: TODAY,
                start: 535,
                unit: { kind: 'class', id: uid(101), name: '7 Oxford' },
                subject: {
                  id: uid(200),
                  names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
                  colour: 'blue',
                },
                status: 'in_progress',
              },
              count: 2,
              locksAt: null,
            },
          ],
        }),
    });
    renderApp('/', 'en');
    const summary = await screen.findByText('1 of 2 lessons complete');
    expect(summary.closest('[data-home-today]')).not.toBeNull();
    await waitFor(() => {
      const statuses = [...document.querySelectorAll('[data-home-today] [data-status]')].map(
        (one) => one.textContent,
      );
      expect(statuses).toEqual(['Complete', 'In progress']);
    });
    const item = await waitFor(() => {
      const found = document.querySelector('[data-reminders] [data-reminder="no_attendance"]');
      expect(found).not.toBeNull();
      return found;
    });
    expect(item?.textContent).toContain('2 students without attendance');
    expect(item?.querySelector('a')?.getAttribute('href')).toContain(uid(900));
  });

  describe('the lesson happening now (12, Home page; task 10.7)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    // 08:00, 09:00 and two at 10:00 in Tashkent (UTC+5); the exam at 11:00.
    const DAY = [
      lesson(1, { journalId: uid(900) }),
      lesson(2, {
        start: 540,
        end: 585,
        startsAt: '2026-10-19T04:00:00.000Z',
        endsAt: '2026-10-19T04:45:00.000Z',
        journalId: uid(901),
        lessonNumber: 2,
      }),
      lesson(3, {
        start: 600,
        end: 645,
        startsAt: '2026-10-19T05:00:00.000Z',
        endsAt: '2026-10-19T05:45:00.000Z',
        journalId: uid(902),
        cancelCause: 'reason',
        cancelReason: 'Trip',
        lessonNumber: 3,
      }),
      lesson(4, {
        unit: { kind: 'class', id: uid(102), name: '8 Yale' },
        start: 600,
        end: 645,
        startsAt: '2026-10-19T05:00:00.000Z',
        endsAt: '2026-10-19T05:45:00.000Z',
        journalId: uid(903),
        replacedHere: true,
        lessonNumber: 3,
      }),
    ];
    const EXAM: HomeExam = {
      ...exam,
      startsAt: '2026-10-19T05:00:00.000Z',
      endsAt: '2026-10-19T05:45:00.000Z',
    };
    const marked = () =>
      [...document.querySelectorAll('[data-home-today] tr[data-now]')].map((row) =>
        row.getAttribute('data-lesson'),
      );
    const pulsing = () =>
      [...document.querySelectorAll('[data-home-today] tr')]
        .filter((row) => row.querySelector('button[class*="animate-"]') !== null)
        .map((row) => row.getAttribute('data-lesson'));

    it("highlights only the row of the lesson happening now by the server's time, and only its button pulses, motion-safe only", async () => {
      // The browser's own clock is weeks away from 19 October: the server's moment decides.
      openHome(() =>
        json(homeOf({ now: '2026-10-19T04:10:00.000Z', lessons: DAY, exams: [EXAM] })),
      );
      await waitFor(() => {
        expect(marked()).toEqual([uid(302)]);
      });
      const row = document.querySelector(`[data-lesson="${uid(302)}"]`);
      expect(row?.getAttribute('aria-current')).toBe('time');
      expect(row?.className).toContain('bg-today');
      expect(row?.className).toContain('font-semibold');
      // No badge or extra text: the same cells and words as the row before it.
      const before = document.querySelector(`[data-lesson="${uid(301)}"]`);
      expect(row?.querySelectorAll('td').length).toBe(before?.querySelectorAll('td').length);
      expect(row?.querySelector('td:nth-child(6)')?.textContent).toBe(
        before?.querySelector('td:nth-child(6)')?.textContent,
      );
      expect(pulsing()).toEqual([uid(302)]);
      const button = row?.querySelector('button');
      // Under prefers-reduced-motion nothing runs: the animation is the motion-safe variant only.
      const classes = (button?.className ?? '').split(/\s+/);
      expect(classes).toContain('motion-safe:animate-now-pulse');
      expect(classes.filter((one) => one.startsWith('animate-'))).toEqual([]);
      expect(
        [...document.querySelectorAll('[class]')].flatMap((one) =>
          [...one.classList].filter((name) => name.startsWith('animate-')),
        ),
      ).toEqual([]);
    });

    it("follows the server's time, not a browser clock an hour off", async () => {
      // The browser thinks it is 08:10 in Tashkent (the first lesson); the server says 09:10.
      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
      vi.setSystemTime(new Date('2026-10-19T03:10:00.000Z'));
      openHome(() =>
        json(homeOf({ now: '2026-10-19T04:10:00.000Z', lessons: DAY, exams: [EXAM] })),
      );
      await waitFor(() => {
        expect(marked()).toEqual([uid(302)]);
      });
      expect(pulsing()).toEqual([uid(302)]);
    });

    it('marks no row between lessons', async () => {
      openHome(() =>
        json(homeOf({ now: '2026-10-19T03:50:00.000Z', lessons: DAY, exams: [EXAM] })),
      );
      await screen.findAllByRole('button', { name: en.journal.open });
      expect(marked()).toEqual([]);
      expect(pulsing()).toEqual([]);
    });

    it('marks neither a cancelled lesson, nor one a substitute took, nor an exam at that time', async () => {
      openHome(() =>
        json(homeOf({ now: '2026-10-19T05:10:00.000Z', lessons: DAY, exams: [EXAM] })),
      );
      await screen.findAllByRole('button', { name: en.journal.open });
      expect(document.querySelector(`[data-exam="${EXAM.id}"]`)).not.toBeNull();
      expect(marked()).toEqual([]);
      expect(pulsing()).toEqual([]);
      expect(document.querySelector('[aria-current="time"]')).toBeNull();
    });

    it('moves the mark to the next lesson when its start passes, without asking the server again', async () => {
      vi.useFakeTimers({
        toFake: ['Date', 'setInterval', 'clearInterval'],
        shouldAdvanceTime: true,
      });
      const calls = openHome(() =>
        json(homeOf({ now: '2026-10-19T03:59:45.000Z', lessons: DAY, exams: [EXAM] })),
      );
      await screen.findAllByRole('button', { name: en.journal.open });
      expect(marked()).toEqual([]);
      const asked = calls.filter((call) => call.route === 'GET /api/timetable/home').length;
      vi.advanceTimersByTime(30_000);
      await waitFor(() => {
        expect(marked()).toEqual([uid(302)]);
      });
      expect(calls.filter((call) => call.route === 'GET /api/timetable/home')).toHaveLength(asked);
    });
  });
});

// Owner, 20 November 2026: on a phone the table of today scrolled sideways to its journal button,
// "an exact copy of the laptop version". A card a lesson, and the week as a list by day.
describe('the teaching home page on a phone', () => {
  const PHONE_DAY = [
    lesson(1, { journalId: uid(900), lessonNumber: 1 }),
    lesson(2, {
      start: 540,
      end: 585,
      startsAt: '2026-10-19T04:00:00.000Z',
      endsAt: '2026-10-19T04:45:00.000Z',
      journalId: uid(901),
      lessonNumber: 2,
      unit: { kind: 'class', id: uid(102), name: '8 Yale' },
    }),
    lesson(3, {
      date: '2026-10-20',
      today: false,
      startsAt: '2026-10-20T03:00:00.000Z',
      endsAt: '2026-10-20T03:45:00.000Z',
    }),
  ];

  it('lists today as cards with a full-width journal button, the lesson happening now marked', async () => {
    setWindowWidth(390);
    const calls = openHome(() =>
      json(homeOf({ now: '2026-10-19T04:10:00.000Z', lessons: PHONE_DAY, busy: [busy] })),
    );
    const list = await waitFor(() => {
      const found = document.querySelector('[data-home-today-list]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(document.querySelector('[data-home-today] table')).toBeNull();
    const cards = [...list.querySelectorAll<HTMLElement>('[data-lesson]')];
    expect(cards.map((one) => one.getAttribute('data-lesson'))).toEqual([uid(301), uid(302)]);
    expect(cards[0]?.textContent).toContain('period 1 · 08:00–08:45');
    expect(cards[0]?.textContent).toContain('7 Oxford · Mathematics');
    expect(cards[0]?.textContent).toContain(`${en.timetable.day.room} Room 12`);
    // Nothing changed: 'As planned', as on the row of a computer.
    expect(cards[0]?.textContent).toContain(en.timetable.day.asPlanned);
    expect(list.querySelector('[data-busy]')?.textContent).toContain('Busy in East');
    // The lesson happening now: the today fill, named the current time, its button pulsing.
    expect(cards[1]?.getAttribute('aria-current')).toBe('time');
    expect(cards[1]?.className).toContain('bg-today');
    expect(cards[0]?.getAttribute('aria-current')).toBeNull();
    const nowButton = cards[1]?.querySelector('button');
    expect(nowButton?.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['w-full', 'motion-safe:animate-now-pulse']),
    );
    expect(cards[0]?.querySelector('button')?.className).not.toContain('animate-now-pulse');
    fireEvent.click(cards[0]?.querySelector('button') as HTMLButtonElement);
    await waitFor(() => {
      expect(calls.some((call) => call.route === `GET /api/journal/journals/${uid(900)}`)).toBe(
        true,
      );
    });
  });

  it('lists the week by day, without a table', async () => {
    setWindowWidth(390);
    openHome(() => json(homeOf({ lessons: PHONE_DAY })));
    const week = await waitFor(() => {
      const found = document.querySelector('[data-home-week-list]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(document.querySelector('[data-home-week] table')).toBeNull();
    expect([...week.querySelectorAll('h3')].map((one) => one.textContent)).toEqual([
      'Monday, 19 October',
      'Tuesday, 20 October',
    ]);
    expect(week.querySelectorAll('li')[0]?.textContent).toBe(
      '08:00–08:45Mathematics · 7 Oxford · Room 12',
    );
  });
});
