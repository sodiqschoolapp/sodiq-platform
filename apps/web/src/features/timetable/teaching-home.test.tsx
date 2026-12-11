import type {
  HomeBusy,
  HomeExam,
  HomeLesson,
  HomeUnfinished,
  HomeUnlock,
  Role,
  TeachingHome,
} from '@sodiq/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf, SOUTH } from '@/testing/render-app';
import { setWindowWidth } from '@/testing/window-width';

const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

// All names are invented. Task 5.9b, pull request #198, and task 11.45 (design D of the owner's
// canvas "Teacher home options", Round 2, and its note "D: when each part shows"): the home page
// of a person who teaches. `06`, Teachers who work in several branches: "Today's lessons from all
// branches appear together in time order, each labelled with its branch".
const TODAY = '2026-10-19';
const TOMORROW = '2026-10-20';

const SUBJECT = {
  id: uid(200),
  names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
  colour: 'blue' as const,
};

const lesson = (n: number, fields: Partial<HomeLesson> = {}): HomeLesson => ({
  id: uid(300 + n),
  date: TODAY,
  start: 480,
  end: 525,
  unit: { kind: 'class', id: uid(101), name: '7 Oxford' },
  subject: SUBJECT,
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
  missing: null,
  locksAt: null,
  aboutToLock: false,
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

type UnfinishedLesson = Extract<HomeUnfinished, { kind: 'lesson' }>;

const unfinished = (n: number, fields: Partial<UnfinishedLesson> = {}): UnfinishedLesson => ({
  kind: 'lesson',
  lessonId: uid(500 + n),
  journalId: uid(900),
  branch: NORTH,
  date: '2026-10-15',
  start: 480,
  unit: { kind: 'class', id: uid(101), name: '7 Oxford' },
  subject: SUBJECT,
  status: 'in_progress',
  locked: false,
  missing: { unmarked: 3, worksMissing: 0, noTopic: false },
  locksAt: '2026-10-23T19:00:00.000Z',
  aboutToLock: false,
  unlock: null,
  canAsk: false,
  ...fields,
});

const unlockOf = (n: number, fields: Partial<HomeUnlock> = {}): HomeUnlock => ({
  id: uid(800 + n),
  target: 'lesson',
  lessonId: uid(500 + n),
  journalId: uid(900),
  quarterId: null,
  branch: NORTH,
  date: '2026-10-05',
  unit: { kind: 'class', id: uid(101), name: '7 Oxford' },
  subject: SUBJECT,
  status: 'sent',
  openUntil: null,
  requestedAt: '2026-10-18T05:00:00.000Z',
  ...fields,
});

const homeOf = (fields: Partial<TeachingHome> = {}): TeachingHome => ({
  today: TODAY,
  tomorrow: TOMORROW,
  // 07:00 in Tashkent, before every lesson of the tests (task 10.7).
  now: '2026-10-19T02:00:00.000Z',
  branches: [NORTH],
  timeZones: { [NORTH.id]: 'Asia/Tashkent', [SOUTH.id]: 'Asia/Tashkent' },
  days: [{ date: TODAY, dayOff: null, version: null, fromPattern: false, branch: NORTH }],
  lessons: [],
  exams: [],
  busy: [],
  quarter: { number: 1, endDate: '2026-10-30', schoolDaysLeft: 10 },
  unfinished: [],
  unlocks: [],
  ...fields,
});

/** The rows of today's list, each as its text. */
const todayRows = (): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>('[data-home-today-list] > li > *')].filter(
    (one) => one.tagName !== 'LI',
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
    // Task 11.50: the Tutor's home list of who was absent or skipped today, here with no class.
    'GET /api/journal/class-attendance': () =>
      json({
        date: '2026-10-19',
        today: '2026-10-19',
        classes: [],
        classId: null,
        className: null,
        columns: [],
        students: [],
        editsReasons: false,
      }),
    // Task 11.59: the Tutor's open comments for the tutor, here none.
    'GET /api/journal/tutor-comments': () => json({ comments: [] }),
    // Task 11.52: the Tutor's absences without a reason, here none.
    'GET /api/journal/student-absences': () =>
      json({
        classId: null,
        from: '2026-09-01',
        to: '2026-10-19',
        today: '2026-10-19',
        quarterId: null,
        quarters: [],
        classes: [],
        days: [],
      }),
  });
  const shell = renderApp('/', 'en');
  return Object.assign(calls, { shell });
}

/** Waits for today's part to be drawn from the answer. */
const drawn = () =>
  waitFor(() => {
    const found = document.querySelector('[data-home-today]');
    expect(found).not.toBeNull();
    return found as HTMLElement;
  });

describe('the teaching home page (design D)', () => {
  it('lists today’s lessons of both branches in time order, each labelled with its branch, each a link to its journal', async () => {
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
              journalId: uid(901),
            }),
            lesson(2, { journalId: uid(900) }),
            lesson(3, {
              date: TOMORROW,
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
    await drawn();
    await waitFor(() => {
      expect(todayRows()).toHaveLength(4);
    });
    const rows = todayRows();
    expect(
      rows.map((one) => one.getAttribute('data-lesson') ?? one.dataset.exam ?? 'busy'),
    ).toEqual([uid(301), uid(302), 'busy', exam.id]);
    expect(rows[0]?.textContent).toContain('2 06:00');
    expect(rows[0]?.textContent).toContain('7 Oxford · Mathematics · Room 12 · South');
    // A change in words, as a second line inside the row.
    expect(rows[0]?.querySelector('[data-change]')?.textContent).toBe(en.timetable.day.changed);
    expect(rows[1]?.textContent).toContain('7 Oxford · Mathematics · Room 12 · North');
    // Each lesson with a journal is one link to it, at its date, with the grid over the window.
    expect(rows[0]?.tagName).toBe('A');
    expect(rows[0]?.getAttribute('href')).toBe(`/journal/${uid(901)}?date=${TODAY}&view=full`);
    expect(rows[1]?.getAttribute('href')).toBe(`/journal/${uid(900)}?date=${TODAY}&view=full`);
    expect(rows[2]?.textContent).toBe('10:00Busy at East until 10:45');
    expect(rows[2]?.className).toContain('text-muted-foreground');
    expect(rows[3]?.textContent).toContain(`${en.timetable.day.exam} · Quarter exam`);
    // Tomorrow's lesson is not today's.
    expect(document.querySelector(`[data-home-today] [data-lesson="${uid(303)}"]`)).toBeNull();
  });

  it('names no branch when every item is of one branch, and draws no button in the lists and no link inside a link', async () => {
    openHome(() =>
      json(
        homeOf({
          lessons: [lesson(1, { journalId: uid(900) })],
          unfinished: [
            unfinished(1),
            unfinished(2, { locked: true, status: 'locked_incomplete', canAsk: true }),
          ],
          unlocks: [unlockOf(3)],
        }),
      ),
    );
    await drawn();
    await waitFor(() => {
      expect(document.querySelector('[data-home-unfinished]')).not.toBeNull();
    });
    expect(todayRows()[0]?.textContent).not.toContain('North');
    for (const part of ['today', 'unfinished', 'requests']) {
      expect(document.querySelectorAll(`[data-home-${part}] button`)).toHaveLength(0);
    }
    expect(document.querySelectorAll('a a')).toHaveLength(0);
    // One page title.
    expect(document.querySelectorAll('h1')).toHaveLength(1);
  });

  it("opens the journal of a lesson of another branch in that branch, switching the tab's branch first (task 6.2, From 5.9b)", async () => {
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
    await drawn();
    const link = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`a[data-lesson="${uid(302)}"]`);
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    fireEvent.click(link);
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

  it('marks a cancelled lesson and one replaced away in words, with no state', async () => {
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
    await drawn();
    await waitFor(() => {
      expect(
        todayRows().map((row) => row.querySelector('[data-change]')?.textContent ?? ''),
      ).toEqual(['Cancelled: School trip', 'Replaced by Nurova Lola']);
    });
  });

  it('writes a substitution as a line inside its row', async () => {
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
        }),
      ),
    );
    await drawn();
    await waitFor(() => {
      expect(todayRows()[0]?.querySelector('[data-change]')?.textContent).toBe(
        'substitute for Nurova Lola',
      );
    });
  });

  it('shows the loading outline while the day is asked for', async () => {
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
      expect(todayRows()).toHaveLength(1);
    });
    expect(document.querySelector('[role="status"][aria-busy="true"]')).toBeNull();
  });

  it('says "No lessons today" with the day off named, and shows no other part', async () => {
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
    expect(document.querySelector('[data-day-off]')?.textContent).toBe('Day off: Teachers’ Day');
    for (const part of ['unfinished', 'tomorrow', 'requests']) {
      expect(document.querySelector(`[data-home-${part}]`)).toBeNull();
    }
  });

  it('titles the page with the date, the quarter’s end with the school days left under it, and "Holidays" outside a quarter (design D)', async () => {
    let quarter: TeachingHome['quarter'] = {
      number: 2,
      endDate: '2026-12-26',
      schoolDaysLeft: 17,
    };
    const calls = openHome(() => json(homeOf({ quarter })));
    const under = await waitFor(() => {
      const found = document.querySelector('[data-page-under]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(under.textContent).toBe('Quarter 2 ends on 26 December · 17 school days left');
    // The date shown as the title; the heading stays the page's name for a screen reader.
    expect(document.querySelector('[data-page-shown]')?.textContent).toBe('Monday, 19 October');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(en.home.title);
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    // "My timetable for the week" and the announcements, quiet links at the right (design D).
    const week = screen.getByRole('link', { name: en.home.teachingDay.myWeek });
    expect(week.getAttribute('href')).toBe('/timetable/views');
    expect(week.closest('[data-home-links]')?.textContent).toContain(en.announcements.title);
    quarter = null;
    await calls.shell.queryClient.invalidateQueries();
    await waitFor(() => {
      expect(document.querySelector('[data-page-under]')?.textContent).toBe(
        en.home.teachingDay.holidays,
      );
    });
  });

  it('leaves "My timetable" out at phone width, where the tab bar’s Timetable opens the same page', async () => {
    setWindowWidth(390);
    openHome(() => json(homeOf({ quarter: null })));
    await waitFor(() => {
      expect(document.querySelector('[data-page-under]')).not.toBeNull();
    });
    expect(screen.queryByRole('link', { name: en.home.teachingDay.myWeek })).toBeNull();
    // The announcements stay among the header's links.
    expect(document.querySelector('[data-home-links]')?.textContent).toBe(en.announcements.title);
  });

  it('shows a failure with a retry, and the Tutor gets the same part with the students back from exemption', async () => {
    let failing = true;
    const calls = openHome(
      () => (failing ? refusal('internal_error', 500) : json(homeOf({ lessons: [lesson(1)] }))),
      'tutor',
    );
    const retry = await screen.findByRole('button', { name: en.problems.retry });
    failing = false;
    retry.click();
    await waitFor(() => {
      expect(todayRows()).toHaveLength(1);
    });
    expect(calls.filter((call) => call.route === 'GET /api/timetable/home').length).toBeGreaterThan(
      1,
    );
    // `07`, Exemptions, Problem cases: the Tutor sees "back from exemption" (task 11.50 keeps it).
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'GET /api/journal/exemptions-today')).toBe(true);
    });
  });

  it('asks for no exempt students on a teacher’s home (design D)', async () => {
    const calls = openHome(() => json(homeOf({ lessons: [lesson(1)] })));
    await drawn();
    await waitFor(() => {
      expect(todayRows()).toHaveLength(1);
    });
    expect(calls.some((call) => call.route === 'GET /api/journal/exemptions-today')).toBe(false);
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

  it('sums up today’s held lessons by their status and writes what each lacks (07: "3 of 5 lessons complete")', async () => {
    openHome(() =>
      json(
        homeOf({
          now: '2026-10-19T06:00:00.000Z',
          lessons: [
            lesson(1, { state: 'held', status: 'complete', journalId: uid(900) }),
            lesson(2, {
              state: 'held',
              status: 'in_progress',
              start: 535,
              end: 580,
              startsAt: '2026-10-19T03:55:00.000Z',
              endsAt: '2026-10-19T04:40:00.000Z',
              journalId: uid(900),
              missing: { unmarked: 2, worksMissing: 4, noTopic: true },
            }),
            lesson(3, {
              start: 900,
              end: 945,
              startsAt: '2026-10-19T10:00:00.000Z',
              endsAt: '2026-10-19T10:45:00.000Z',
              journalId: uid(900),
            }),
          ],
        }),
      ),
    );
    const summary = await screen.findByText('1 of 2 lessons complete');
    expect(summary.closest('[data-home-today]')).not.toBeNull();
    await waitFor(() => {
      expect(
        [...document.querySelectorAll('[data-home-today] [data-status] > span:first-child')].map(
          (one) => one.textContent,
        ),
      ).toEqual(['Complete', 'Attendance of 2 students, 4 numbers, Topic']);
    });
    // On a phone (design D): a short word at the right, what is missing under the lesson.
    expect(
      [...document.querySelectorAll('[data-home-today] [data-state-short]')].map(
        (one) => one.textContent,
      ),
    ).toEqual(['Complete', en.journal.lessonStatus.in_progress, en.home.teachingDay.later]);
    expect(document.querySelector('[data-home-today] [data-missing]')?.textContent).toBe(
      'Attendance of 2 students, 4 numbers, Topic',
    );
    // A lesson not started yet: "Later", no status.
    expect(document.querySelector(`[data-lesson="${uid(303)}"]`)?.textContent).toContain(
      en.home.teachingDay.later,
    );
  });

  describe('Unfinished lessons, Tomorrow and Your edit requests, each only in its condition', () => {
    it('shows none of the three parts when nothing waits, tomorrow is empty and no request is open', async () => {
      openHome(() => json(homeOf({ lessons: [lesson(1)] })));
      await drawn();
      await waitFor(() => {
        expect(todayRows()).toHaveLength(1);
      });
      expect(document.querySelector('[data-home-unfinished]')).toBeNull();
      expect(document.querySelector('[data-home-tomorrow]')).toBeNull();
      expect(document.querySelector('[data-home-requests]')).toBeNull();
    });

    it('lists the unfinished lessons in the order of the answer, each a link, with what is missing and when it locks', async () => {
      openHome(() =>
        json(
          homeOf({
            unfinished: [
              unfinished(1, {
                aboutToLock: true,
                locksAt: '2026-10-20T19:00:00.000Z',
                missing: { unmarked: 0, worksMissing: 4, noTopic: false },
              }),
              unfinished(2, {
                date: '2026-10-16',
                locksAt: '2026-10-24T19:00:00.000Z',
                missing: { unmarked: 0, worksMissing: 0, noTopic: true },
                status: 'complete',
              }),
              {
                kind: 'rating',
                journalId: uid(901),
                branch: NORTH,
                unit: { kind: 'class', id: uid(101), name: '7 Oxford' },
                subject: SUBJECT,
                quarterId: uid(950),
                quarterEnd: '2026-10-30',
                count: 5,
              },
            ],
          }),
        ),
      );
      const part = await waitFor(() => {
        const found = document.querySelector('[data-home-unfinished]');
        expect(found).not.toBeNull();
        return found as HTMLElement;
      });
      const rows = [...part.querySelectorAll<HTMLElement>('[data-unfinished]')];
      expect(rows.map((one) => one.dataset.unfinished)).toEqual([uid(501), uid(502), 'rating']);
      expect(rows.every((one) => one.tagName === 'A')).toBe(true);
      expect(rows[0]?.getAttribute('href')).toBe(`/journal/${uid(900)}?date=2026-10-15&view=full`);
      expect(rows[0]?.textContent).toContain('15 October · 7 Oxford · Mathematics');
      expect(rows[0]?.textContent).toContain('4 numbers');
      // The red lock time follows the server's "about to lock", never the browser's clock.
      // Short, as design D: "Tomorrow 23:59", a weekday and date; the whole moment on hover.
      const soon = rows[0]?.querySelector('[data-about-to-lock]');
      expect(soon?.textContent).toBe('Tomorrow 23:59');
      expect(soon?.getAttribute('title')).toBe('20 Oct 2026, 23:59');
      expect(rows[1]?.querySelector('[data-about-to-lock]')).toBeNull();
      expect(rows[1]?.textContent).toContain('Topic');
      expect(rows[1]?.textContent).toContain('Sat 24 October');
      expect(part.querySelector('[data-home-unfinished-note]')?.textContent).toBe(
        '3 lessons · soonest to lock first',
      );
      // The rating exam's scores open the journal at its quarter.
      expect(rows[2]?.getAttribute('href')).toBe(
        `/journal/${uid(901)}?quarter=${uid(950)}&view=full`,
      );
      expect(rows[2]?.textContent).toContain('Rating exam scores of 5 students');
      expect(document.querySelector('[data-locked-note]')).toBeNull();
      expect(document.querySelector('[data-ask-to-edit]')).toBeNull();
    });

    it('folds on a phone the lessons that neither lock soon nor are locked into one row, which opens them (design D)', async () => {
      openHome(() =>
        json(
          homeOf({
            unfinished: [
              unfinished(1, { aboutToLock: true, locksAt: '2026-10-20T19:00:00.000Z' }),
              unfinished(2),
              unfinished(3),
              unfinished(4),
              unfinished(5, {
                locked: true,
                status: 'locked_incomplete',
                locksAt: null,
                canAsk: true,
              }),
            ],
          }),
        ),
      );
      const more = await screen.findByRole('button', { name: /^\+ 3 more · lock after / });
      expect(more.textContent).toContain('23 October');
      // Phone only: on a computer the table lists every lesson.
      expect(more.closest('li')?.className).toContain('sm:hidden');
      const rows = [...document.querySelectorAll<HTMLElement>('[data-home-unfinished] li')];
      const hidden = rows.filter((one) => one.className.includes('max-sm:hidden'));
      expect(
        hidden.map((one) =>
          one.querySelector('[data-unfinished]')?.getAttribute('data-unfinished'),
        ),
      ).toEqual([uid(502), uid(503), uid(504)]);
      // The locked lesson says why in a line of its own on a phone.
      expect(
        document.querySelector(`[data-unfinished="${uid(505)}"] [data-locked-row-note]`)
          ?.textContent,
      ).toBe(en.home.teachingDay.lockedRowNote);
      fireEvent.click(more);
      await waitFor(() => {
        expect(document.querySelector('[data-unfinished-more]')).toBeNull();
      });
      expect(
        [...document.querySelectorAll('[data-home-unfinished] li')].some((one) =>
          one.className.includes('max-sm:hidden'),
        ),
      ).toBe(false);
    });

    it('gives a locked lesson "Ask to edit" only where the server says the request is taken, and the note only then', async () => {
      openHome(() =>
        json(
          homeOf({
            unfinished: [
              unfinished(1, { locked: true, status: 'locked_incomplete', canAsk: true }),
              unfinished(2, { locked: true, status: 'locked_incomplete', canAsk: false }),
              unfinished(3, {
                locked: true,
                status: 'locked_incomplete',
                unlock: { status: 'sent', openUntil: null },
              }),
              unfinished(4, {
                locked: true,
                status: 'locked_incomplete',
                unlock: { status: 'approved', openUntil: '2026-10-21T19:00:00.000Z' },
              }),
            ],
          }),
        ),
      );
      const part = await waitFor(() => {
        const found = document.querySelector('[data-home-unfinished]');
        expect(found).not.toBeNull();
        return found as HTMLElement;
      });
      const rows = [...part.querySelectorAll<HTMLElement>('[data-unfinished]')];
      // A locked row is not one link: its lesson and "Ask to edit" are two links.
      expect(rows.map((one) => one.tagName)).toEqual(['DIV', 'DIV', 'DIV', 'DIV']);
      expect(rows[0]?.querySelector('a')?.getAttribute('href')).toBe(
        `/journal/${uid(900)}?date=2026-10-15&view=full`,
      );
      const ask = part.querySelectorAll('[data-ask-to-edit]');
      expect(ask).toHaveLength(1);
      expect(ask[0]?.textContent).toBe(en.home.teachingDay.askToEdit);
      expect(ask[0]?.getAttribute('href')).toBe(
        `/journal/${uid(900)}?date=2026-10-15&unlock=${uid(501)}&view=full`,
      );
      expect(rows[1]?.querySelector('[data-ask-to-edit]')).toBeNull();
      expect(rows[2]?.textContent).toContain(en.home.teachingDay.requestSent);
      expect(rows[3]?.textContent).toContain('You can edit until');
      expect(document.querySelector('[data-locked-note]')?.textContent).toBe(
        en.home.teachingDay.lockedNote,
      );
    });

    it('lists tomorrow’s lessons alone, with no status and no links, leaving out a cancelled one', async () => {
      openHome(() =>
        json(
          homeOf({
            lessons: [
              lesson(1, {
                date: TOMORROW,
                today: false,
                startsAt: '2026-10-20T03:00:00.000Z',
                endsAt: '2026-10-20T03:45:00.000Z',
                journalId: uid(900),
              }),
              lesson(2, {
                date: TOMORROW,
                today: false,
                start: 540,
                startsAt: '2026-10-20T04:00:00.000Z',
                endsAt: '2026-10-20T04:45:00.000Z',
                cancelCause: 'reason',
                cancelReason: 'Trip',
              }),
            ],
          }),
        ),
      );
      const part = await waitFor(() => {
        const found = document.querySelector('[data-home-tomorrow]');
        expect(found).not.toBeNull();
        return found as HTMLElement;
      });
      expect(part.querySelector('h2')?.textContent).toBe('Tomorrow, Tuesday');
      const rows = [...part.querySelectorAll('[data-lesson]')];
      expect(rows.map((one) => one.getAttribute('data-lesson'))).toEqual([uid(301)]);
      expect(rows[0]?.textContent).toBe('1 08:007 Oxford · Mathematics · Room 12');
      // The lessons link nowhere; on a phone one line opens the timetable at tomorrow (design D).
      const links = [...part.querySelectorAll('a')];
      expect(links.map((one) => one.getAttribute('data-home-tomorrow-line'))).toEqual(['true']);
      expect(links[0]?.getAttribute('href')).toBe(`/timetable/views?date=${TOMORROW}`);
      expect(links[0]?.textContent).toBe('Tomorrow · 1 lesson · 08:00–08:45');
      // Today has none: "No lessons today".
      expect(screen.getByText(en.home.lessons.noToday)).toBeDefined();
    });

    it('lists a waiting and an approved request; a rating request opens the journal at its quarter', async () => {
      openHome(() =>
        json(
          homeOf({
            unlocks: [
              unlockOf(1, {
                status: 'approved',
                openUntil: '2026-10-21T19:00:00.000Z',
              }),
              unlockOf(2),
              unlockOf(3, {
                target: 'rating',
                lessonId: null,
                journalId: uid(901),
                quarterId: uid(950),
                date: null,
              }),
            ],
          }),
        ),
      );
      const part = await waitFor(() => {
        const found = document.querySelector('[data-home-requests]');
        expect(found).not.toBeNull();
        return found as HTMLElement;
      });
      const rows = [...part.querySelectorAll<HTMLElement>('[data-request]')];
      expect(rows.map((one) => one.dataset.request)).toEqual([uid(801), uid(802), uid(803)]);
      expect(rows[0]?.textContent).toContain('Approved · you can edit until 21 Oct 2026, 23:59');
      expect(rows[0]?.getAttribute('href')).toBe(`/journal/${uid(900)}?date=2026-10-05&view=full`);
      expect(rows[1]?.textContent).toContain('Waiting for an answer · sent 18 Oct 2026, 10:00');
      expect(rows[2]?.textContent).toContain(en.home.teachingDay.ratingExam);
      expect(rows[2]?.getAttribute('href')).toBe(
        `/journal/${uid(901)}?quarter=${uid(950)}&view=full`,
      );
    });

    it('opens an unfinished lesson of another branch in that branch', async () => {
      const calls = openHome(() =>
        json(
          homeOf({
            lessons: [lesson(1)],
            unfinished: [unfinished(1, { branch: SOUTH, journalId: uid(901) })],
          }),
        ),
      );
      const row = await waitFor(() => {
        const found = document.querySelector<HTMLElement>(`a[data-unfinished="${uid(501)}"]`);
        expect(found).not.toBeNull();
        return found as HTMLElement;
      });
      // Named with its branch: the page holds two branches.
      expect(row.textContent).toContain('South');
      fireEvent.click(row);
      await waitFor(() => {
        expect(calls.shell.router.state.location.pathname).toBe(`/journal/${uid(901)}`);
      });
      expect(calls.shell.view.snapshot().branchId).toBe(SOUTH.id);
    });
  });

  describe('the lesson happening now (12, Home page; task 10.7)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    // 08:00, 09:00 and two at 10:00 in Tashkent (UTC+5); the exam at 10:00.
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
      [...document.querySelectorAll('[data-home-today] [data-now]')].map((row) =>
        row.getAttribute('data-lesson'),
      );
    const pulsing = () =>
      [...document.querySelectorAll('[data-home-today] [data-lesson]')]
        .filter((row) => row.querySelector('[data-pulse]') !== null)
        .map((row) => row.getAttribute('data-lesson'));

    it('tints only the row of the lesson happening now by the server\'s time, its "Open journal" always shown and pulsing, motion-safe only', async () => {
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
      expect(row?.textContent).toContain('Now · until 09:45');
      expect(pulsing()).toEqual([uid(302)]);
      // "Open journal" of the lesson now is always shown; on another row only on hover or focus.
      const cue = row?.querySelector('[data-pulse]');
      expect(cue?.textContent).toBe(en.home.teachingDay.openJournal);
      expect(cue?.className.split(/\s+/)).not.toContain('opacity-0');
      const other = document.querySelector(`[data-lesson="${uid(301)}"] [data-open-cue] span`);
      expect(other?.className.split(/\s+/)).toEqual(
        expect.arrayContaining(['opacity-0', 'group-hover:opacity-100']),
      );
      // Under prefers-reduced-motion nothing runs: the animation is the motion-safe variant only.
      const classes = (cue?.className ?? '').split(/\s+/);
      expect(classes).toContain('motion-safe:animate-now-pulse');
      expect(
        [...document.querySelectorAll('[class]')].flatMap((one) =>
          [...one.classList].filter((name) => name.startsWith('animate-')),
        ),
      ).toEqual([]);
    });

    it("follows the server's time, not a browser clock an hour off", async () => {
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
      await drawn();
      await waitFor(() => {
        expect(todayRows()).toHaveLength(5);
      });
      expect(marked()).toEqual([]);
      expect(pulsing()).toEqual([]);
    });

    it('marks neither a cancelled lesson, nor one a substitute took, nor an exam at that time', async () => {
      openHome(() =>
        json(homeOf({ now: '2026-10-19T05:10:00.000Z', lessons: DAY, exams: [EXAM] })),
      );
      await drawn();
      await waitFor(() => {
        expect(document.querySelector(`[data-exam="${EXAM.id}"]`)).not.toBeNull();
      });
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
      await drawn();
      await waitFor(() => {
        expect(todayRows()).toHaveLength(5);
      });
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

// Owner, 20 November 2026: on a phone the table scrolled sideways to its journal button. Design D:
// the same parts, each row a tap target.
describe('the teaching home page on a phone', () => {
  it('lists today as rows that each open the journal, the lesson happening now tinted, no table', async () => {
    setWindowWidth(390);
    const calls = openHome(() =>
      json(
        homeOf({
          now: '2026-10-19T04:10:00.000Z',
          lessons: [
            lesson(1, { journalId: uid(900) }),
            lesson(2, {
              start: 540,
              end: 585,
              startsAt: '2026-10-19T04:00:00.000Z',
              endsAt: '2026-10-19T04:45:00.000Z',
              journalId: uid(901),
              lessonNumber: 2,
              unit: { kind: 'class', id: uid(102), name: '8 Yale' },
            }),
          ],
          busy: [busy],
        }),
      ),
    );
    await drawn();
    await waitFor(() => {
      expect(todayRows()).toHaveLength(3);
    });
    expect(document.querySelector('[data-home-today] table')).toBeNull();
    const rows = todayRows();
    expect(rows[0]?.tagName).toBe('A');
    expect(rows[0]?.className).toContain('min-h-11');
    expect(rows[1]?.getAttribute('aria-current')).toBe('time');
    expect(rows[1]?.className).toContain('bg-today');
    fireEvent.click(rows[0] as HTMLElement);
    await waitFor(() => {
      expect(calls.some((call) => call.route === `GET /api/journal/journals/${uid(900)}`)).toBe(
        true,
      );
    });
  });
});
