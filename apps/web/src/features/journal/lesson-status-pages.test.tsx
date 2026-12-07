import type { Discipline, OrphanLessons } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from '@/i18n/locales/en';
import { listFilter } from '@/testing/list-filters';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

const uid = (n: number): string => `0199e700-0000-7000-8000-${String(n).padStart(12, '0')}`;

const SUBJECT = {
  id: uid(10),
  names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
  colour: 'blue' as const,
};
const UNIT = { kind: 'class' as const, id: uid(20), name: '7 Oxford' };

// All names are invented. Task 8.7, pull request #225: the counts per teacher (07, Lesson
// status; 08, Journal discipline) and the orphan lessons (edge/journal, Locks).
const COUNTS: Discipline = {
  from: '2026-10-12',
  to: '2026-10-27',
  yearId: uid(35),
  prepared: { updatedAt: '2026-10-20T05:00:00.000Z', updating: false },
  departments: [{ id: uid(30), names: { uz: 'STEAM', ru: 'STEAM', en: 'STEAM' } }],
  teachers: [
    {
      teacher: { id: uid(40), name: 'Karimova Aziza' },
      departmentId: uid(30),
      filled: { complete: 1, held: 3, percent: 33, band: 'low' },
      days: [],
      today: null,
      held: 3,
      notStarted: 0,
      inProgress: 1,
      complete: 1,
      lockedIncomplete: 1,
      noAttendance: 1,
      noTopic: 2,
      worksMissing: 1,
      unplanned: 0,
      lateEntries: 4,
    },
  ],
  totals: {
    filled: { complete: 1, held: 3, percent: 33, band: 'low' },
    inProgress: 1,
    notStarted: 0,
    lockedIncomplete: 1,
    teachers: { high: 0, middle: 0, low: 1 },
  },
  today: null,
  schoolDays: [],
};

const ORPHANS: OrphanLessons = {
  lessons: [
    {
      lesson: {
        id: uid(50),
        journalId: uid(51),
        date: '2026-10-12',
        start: 480,
        unit: UNIT,
        subject: SUBJECT,
        status: 'locked_incomplete',
      },
      teacher: { id: uid(41), name: 'Rahimov Bobur' },
      assignment: null,
    },
  ],
  teachers: [{ id: uid(42), name: 'Yusupova Dilnoza' }],
};

const vice = () =>
  json(sessionOf({ assignments: [{ role: 'academic_vice_principal', branchId: NORTH.id }] }));

describe('the counts per teacher', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows each teacher’s counts for the range and the department of the address', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': vice,
      'GET /api/journal/discipline': () => json(COUNTS),
    });
    renderApp('/journal/discipline?from=2026-10-12&to=2026-10-27&department=' + uid(30));
    await screen.findByRole('heading', { name: en.journal.discipline.title });
    await waitFor(() => {
      const rows = [...document.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('td')].map((cell) => cell.textContent ?? ''),
      );
      // Task 11.57 (08, Journal discipline: The table): the rank, the teacher with the department,
      // the share, complete out of held, what is missing (counts above zero) and late entries.
      expect(rows).toEqual([
        [
          '1',
          'Karimova AzizaSTEAM',
          '33%',
          '1 / 3',
          `${en.journal.discipline.missingAttendance} 1${en.journal.discipline.missingTopic} 2${en.journal.discipline.missingScores} 1`,
          '4',
        ],
      ]);
    });
    const query = calls.find((call) => call.route === 'GET /api/journal/discipline')?.query ?? '';
    expect(new URLSearchParams(query).get('from')).toBe('2026-10-12');
    expect(new URLSearchParams(query).get('departmentId')).toBe(uid(30));
    // Owner, 4 December 2026: the department sits behind the list's Filters button, counted on it.
    expect(screen.queryByRole('combobox', { name: en.journal.discipline.department })).toBeNull();
    screen.getByRole('button', { name: en.list.filtersInUse.replace('{{n}}', '1') });
    expect(listFilter(en.journal.discipline.department).value).toBe(uid(30));
  });

  // Owner, 28 November 2026: "the teacher names should be clickable; when I click on one I
  // should see the journals of that teacher".
  it("links each teacher's name to the Journals page filtered by the teacher, of the range's year", async () => {
    const calls = fakeApi({
      'GET /api/auth/session': vice,
      'GET /api/journal/discipline': () => json(COUNTS),
      'GET /api/journal/journals': () =>
        json({
          own: { teacherId: null, classIds: [] },
          years: [{ id: uid(35), startDate: '2026-09-01', endDate: '2027-05-31', closed: false }],
          yearId: uid(35),
          journals: [
            {
              id: uid(1),
              unit: { ...UNIT, classes: [{ id: UNIT.id, name: UNIT.name }] },
              subject: SUBJECT,
              teachers: [{ id: uid(40), name: 'Karimova Aziza' }],
            },
            {
              id: uid(2),
              unit: { kind: 'class', id: uid(21), name: '7 Cambridge', classes: [] },
              subject: SUBJECT,
              teachers: [{ id: uid(41), name: 'Usmonov Jamshid' }],
            },
          ],
        }),
    });
    const { router } = renderApp('/journal/discipline?from=2026-10-12&to=2026-10-27');
    const link = await waitFor(() => {
      const found = document.querySelector<HTMLAnchorElement>('tbody tr td a');
      if (found === null) throw new Error('The link.');
      return found;
    });
    expect(link.textContent).toBe('Karimova Aziza');
    expect(link.className).toContain('text-link');
    const search = { year: uid(35), f: { teacher: uid(40) } };
    expect(link.getAttribute('href')).toBe(router.buildLocation({ to: '/journal', search }).href);
    fireEvent.click(link);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/journal');
    });
    expect(router.state.location.search).toEqual(search);
    await waitFor(() => {
      expect(
        [...document.querySelectorAll('tbody tr')].map(
          (row) => row.querySelector('td')?.textContent,
        ),
      ).toEqual(['7 Oxford']);
    });
    expect(
      calls.some(
        (call) => call.route === 'GET /api/journal/journals' && call.query === `?yearId=${uid(35)}`,
      ),
    ).toBe(true);
  });

  // Task 11.57 (08, Journal discipline): the rows of a teacher with a share, a day and today.
  const row = (
    id: number,
    name: string,
    filled: Discipline['teachers'][number]['filled'],
    more: Partial<Discipline['teachers'][number]> = {},
  ): Discipline['teachers'][number] => ({
    teacher: { id: uid(id), name },
    departmentId: null,
    filled,
    days: [],
    today: null,
    held: filled.held,
    notStarted: 0,
    inProgress: 0,
    complete: filled.complete,
    lockedIncomplete: filled.held - filled.complete,
    noAttendance: 0,
    noTopic: 0,
    worksMissing: 0,
    unplanned: 0,
    lateEntries: 0,
    ...more,
  });
  const SHARES: Discipline = {
    ...COUNTS,
    departments: [],
    teachers: [
      row(41, 'Rahimov Bobur', { complete: 10, held: 10, percent: 100, band: 'high' }),
      row(42, 'Yusupova Dilnoza', { complete: 4, held: 5, percent: 80, band: 'middle' }),
      row(43, 'Nazarova Sevara', { complete: 0, held: 0, percent: null, band: null }),
      row(44, 'Olimov Sardor', { complete: 1, held: 4, percent: 25, band: 'low' }),
      row(45, 'Aliyev Temur', { complete: 4, held: 5, percent: 80, band: 'middle' }),
    ],
    totals: {
      filled: { complete: 19, held: 24, percent: 79, band: 'middle' },
      inProgress: 2,
      notStarted: 1,
      lockedIncomplete: 2,
      teachers: { high: 1, middle: 2, low: 1 },
    },
    today: { date: '2026-10-27', complete: 3, held: 7 },
  };

  it('lists the teachers by share, the lowest first, with ranks and bands, under the figures of the server', async () => {
    fakeApi({
      'GET /api/auth/session': vice,
      'GET /api/journal/discipline': () => json(SHARES),
    });
    renderApp('/journal/discipline?from=2026-10-12&to=2026-10-27');
    await waitFor(() => {
      expect(
        [...document.querySelectorAll('tbody tr')].map((one) => [
          one.querySelector('[data-rank]')?.textContent,
          one.querySelector('td a')?.textContent,
          one.querySelector('[data-filled]')?.getAttribute('data-filled') ?? null,
        ]),
      ).toEqual([
        ['1', 'Olimov Sardor', 'low'],
        // The same percent shares a rank; then the name.
        ['2', 'Aliyev Temur', 'middle'],
        ['2', 'Yusupova Dilnoza', 'middle'],
        ['4', 'Rahimov Bobur', 'high'],
        // No lesson held before today: no share and no rank, last.
        ['', 'Nazarova Sevara', null],
      ]);
    });
    // Above the table: the figures as the server sent them, never summed in the browser.
    const card = (name: string) => document.querySelector(`[data-card="${name}"]`)?.textContent;
    expect(card('filled')).toContain('79%');
    expect(card('filled')).toContain('19 of 24 lessons complete');
    expect(card('low')).toContain('1');
    expect(card('low')).toContain('70% to 89%: 2 · 90% and over: 1');
    expect([...document.querySelectorAll('[data-open]')].map((one) => one.textContent)).toEqual([
      `${en.journal.discipline.inProgress}2`,
      `${en.journal.discipline.notStarted}1`,
      `${en.journal.discipline.lockedIncomplete}2`,
    ]);
    // Today's lessons are shown apart.
    expect(card('today')).toContain('3 / 7');
    // The order can be turned round by the share.
    fireEvent.click(screen.getByRole('button', { name: new RegExp(en.journal.discipline.filled) }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(en.journal.discipline.filled) }));
    await waitFor(() => {
      expect([...document.querySelectorAll('tbody tr td a')].map((one) => one.textContent)[0]).toBe(
        'Rahimov Bobur',
      );
    });
  });

  it('opens the lessons behind a missing count, and shows every count with All columns', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': vice,
      'GET /api/journal/discipline': () => json(COUNTS),
      'GET /api/journal/discipline/items': () =>
        json({ teacher: COUNTS.teachers[0]?.teacher, column: 'noTopic', items: [] }),
    });
    const { router } = renderApp('/journal/discipline?from=2026-10-12&to=2026-10-27');
    fireEvent.click(
      await screen.findByRole('button', {
        name: en.journal.discipline.showItems.replace('{{column}}', en.journal.discipline.noTopic),
      }),
    );
    await screen.findByRole('heading', {
      name: `Karimova Aziza: ${en.journal.discipline.noTopic}`,
    });
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === 'GET /api/journal/discipline/items')?.query,
      ).toContain('column=noTopic');
    });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: en.app.close }));
    fireEvent.click(screen.getByRole('checkbox', { name: en.journal.discipline.allColumns }));
    await waitFor(() => {
      expect(router.state.location.search).toMatchObject({ all: '1' });
    });
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr td').length).toBe(6 + 9);
    });
  });

  it('reads the 7 days before today by default', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 28, 10, 0));
    const calls = fakeApi({
      'GET /api/auth/session': vice,
      'GET /api/journal/discipline': () => json(COUNTS),
    });
    renderApp('/journal/discipline');
    await waitFor(() => {
      expect(calls.find((call) => call.route === 'GET /api/journal/discipline')?.query).toBe(
        '?from=2026-10-21&to=2026-10-27',
      );
    });
    expect(
      screen
        .getByRole('button', { name: en.journal.discipline.last7 })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('shows a week of squares per teacher and opens the lessons of a day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Wednesday 21 October 2026.
    vi.setSystemTime(new Date(2026, 9, 21, 10, 0));
    const WEEK: Discipline = {
      ...COUNTS,
      from: '2026-10-19',
      to: '2026-10-21',
      departments: [],
      teachers: [
        row(
          41,
          'Rahimov Bobur',
          { complete: 3, held: 4, percent: 75, band: 'middle' },
          {
            days: [
              { date: '2026-10-19', complete: 2, held: 2 },
              { date: '2026-10-20', complete: 1, held: 2 },
            ],
            today: { complete: 0, held: 1 },
          },
        ),
        row(
          42,
          'Yusupova Dilnoza',
          { complete: 0, held: 1, percent: 0, band: 'low' },
          { days: [{ date: '2026-10-20', complete: 0, held: 1 }] },
        ),
      ],
      today: { date: '2026-10-21', complete: 0, held: 1 },
      schoolDays: ['2026-10-19', '2026-10-20', '2026-10-21'],
    };
    const calls = fakeApi({
      'GET /api/auth/session': vice,
      'GET /api/journal/discipline': () => json(WEEK),
      'GET /api/journal/discipline/items': () =>
        json({ teacher: { id: uid(41), name: 'Rahimov Bobur' }, column: 'held', items: [] }),
    });
    const { router } = renderApp('/journal/discipline');
    fireEvent.click(await screen.findByRole('radio', { name: en.journal.discipline.viewDays }));
    await waitFor(() => {
      expect(router.state.location.search).toMatchObject({ view: 'days' });
    });
    // The week of yesterday, up to today.
    await waitFor(() => {
      expect(
        calls.filter((call) => call.route === 'GET /api/journal/discipline').at(-1)?.query,
      ).toBe('?from=2026-10-19&to=2026-10-21');
    });
    await waitFor(() => {
      expect(
        [...document.querySelectorAll('[data-days] tbody tr')].map((one) =>
          [...one.querySelectorAll('td')]
            .slice(0, 3)
            .map((cell) => cell.querySelector('[data-square]')?.getAttribute('data-square') ?? ''),
        ),
      ).toEqual([
        // Ordered by share: the lowest first.
        ['', 'none', ''],
        ['all', 'some', 'today'],
      ]);
    });
    expect(
      screen.getByRole('button', { name: en.journal.discipline.nextWeek }).hasAttribute('disabled'),
    ).toBe(true);
    // Today's square opens today's lessons, which are read apart.
    const todaySquare = document.querySelector<HTMLButtonElement>('[data-square="today"]');
    if (todaySquare === null) throw new Error('The square of today.');
    expect(todaySquare.textContent).toBe('0 / 1');
    fireEvent.click(todaySquare);
    await waitFor(() => {
      const query = new URLSearchParams(
        calls.find((call) => call.route === 'GET /api/journal/discipline/items')?.query ?? '',
      );
      expect([query.get('from'), query.get('to'), query.get('column'), query.get('today')]).toEqual(
        ['2026-10-21', '2026-10-21', 'held', 'true'],
      );
    });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: en.app.close }));
    fireEvent.click(screen.getByRole('button', { name: en.journal.discipline.previousWeek }));
    await waitFor(() => {
      expect(
        calls.filter((call) => call.route === 'GET /api/journal/discipline').at(-1)?.query,
      ).toBe('?from=2026-10-12&to=2026-10-18');
    });
  });

  it('tells a refused range in words', async () => {
    fakeApi({
      'GET /api/auth/session': vice,
      'GET /api/journal/discipline': () =>
        json(
          {
            error: {
              code: 'discipline_range',
              message: 'ENGLISH TEXT FOR THE DEVELOPER',
              requestId: 'test-request',
            },
          },
          409,
        ),
    });
    renderApp('/journal/discipline?from=2026-09-01&to=2026-12-31');
    expect(await screen.findByText(en.errors.discipline_range)).not.toBeNull();
  });
});

describe('the orphan lessons', () => {
  it('lists the lessons and assigns a teacher with days and a reason', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': vice,
      'GET /api/journal/orphans': () => json(ORPHANS),
      [`POST /api/journal/orphans/${uid(50)}/assign`]: () =>
        json({
          id: uid(60),
          teacher: { id: uid(42), name: 'Yusupova Dilnoza' },
          reason: 'Completes the lesson',
          days: 2,
          openUntil: '2026-10-29T19:00:00.000Z',
          assignedAt: '2026-10-27T07:00:00.000Z',
        }),
    });
    renderApp(`/journal/orphans?open=${uid(50)}`);
    const panel = await screen.findByRole('form', {
      name: /Assign a teacher to/,
    });
    fireEvent.change(within(panel).getByLabelText(en.journal.orphans.days), {
      target: { value: '2' },
    });
    fireEvent.change(within(panel).getByLabelText(en.journal.orphans.reason), {
      target: { value: 'Completes the lesson' },
    });
    fireEvent.submit(panel);
    await waitFor(() => {
      expect(
        calls
          .filter((call) => call.route === `POST /api/journal/orphans/${uid(50)}/assign`)
          .map((call) => call.body),
      ).toEqual([{ staffId: uid(42), days: 2, reason: 'Completes the lesson' }]);
    });
    await waitFor(() => {
      const rows = [...document.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('td')].map((cell) => cell.textContent ?? ''),
      );
      expect(rows[0]?.slice(1, 3)).toEqual([
        'Rahimov Bobur',
        en.journal.lessonStatus.locked_incomplete,
      ]);
    });
  });

  it('says when no lesson is orphan', async () => {
    fakeApi({
      'GET /api/auth/session': vice,
      'GET /api/journal/orphans': () => json({ lessons: [], teachers: [] }),
    });
    renderApp('/journal/orphans');
    expect(await screen.findByText(en.journal.orphans.empty)).not.toBeNull();
  });
});
