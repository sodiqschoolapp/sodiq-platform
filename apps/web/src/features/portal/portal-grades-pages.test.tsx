import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { PortalAttendanceWeek, PortalChildren, PortalGrades } from '@sodiq/shared';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { schoolDateText } from '@/lib/dates';
import { fakeApi, json, renderApp, sessionOf } from '@/testing/render-app';
import { captureTelegramLaunch, forgetTelegramLaunch, TELEGRAM_SCRIPT } from './telegram';

// Task 11.3, pull request #296: the Grades and Attendance pages of the parent portal (`10`, What
// parents see). All names are invented.
const PARENT = (language: 'en' | 'ru' = 'en') =>
  sessionOf({
    login: 'd.karimova',
    kind: 'parent',
    fullName: 'Dilfuza Karimova',
    assignments: [],
    branches: [],
    language,
  });

const ANVAR = '0190a000-0000-7000-8000-00000000000a';
const Q1 = '0190a000-0000-7000-8000-0000000000d1';
const Q2 = '0190a000-0000-7000-8000-0000000000d2';

const CHILDREN: PortalChildren = {
  children: [{ id: ANVAR, firstName: 'Anvar', lastName: 'Karimov', className: '7 Oxford' }],
};

const maths = {
  id: '0190a000-0000-7000-8000-0000000000c1',
  names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
  colour: 'blue' as const,
};
const assembly = {
  id: '0190a000-0000-7000-8000-0000000000c2',
  names: { uz: 'Maʼnaviyat soati', ru: 'Час духовности', en: 'Spiritual hour' },
  colour: 'green' as const,
};

const quarter = (id: string, number: number, closed: boolean) => ({
  id,
  number,
  startDate: number === 1 ? '2026-09-02' : '2026-11-09',
  endDate: number === 1 ? '2026-10-31' : '2026-12-28',
  closed,
  notInSystem: false,
  notOfficial: false,
});

const GRADES = (closed: boolean): PortalGrades => ({
  quarters: [quarter(Q1, 1, closed), quarter(Q2, 2, false)],
  quarterId: Q1,
  notes: [],
  subjects: [
    {
      subject: maths,
      final: closed,
      attendanceOnly: false,
      figures: {
        attendance: 75,
        classwork: 60,
        homework: null,
        ratingExam: 77,
        ratingShown: true,
        outcome: {
          kind: 'number',
          shown: 71,
          grade: 4,
          provisional: !closed,
          leftOut: closed ? [] : ['homework'],
          flags: [],
        },
        basedOn: { expected: 2, held: 3 },
        countsFrom: null,
        leftSubjectOn: null,
        atLeaving: null,
        notPlaced: [],
      },
      attendance: null,
      year: null,
      scores: [
        {
          date: '2026-10-12',
          kind: 'classwork',
          title: 'Fractions test',
          position: 1,
          score: 12,
          total: 30,
          percent: 40,
          comment: 'Good start',
          savedAt: '2026-10-12T13:00:00.000Z',
          past: false,
        },
        {
          date: '2026-10-19',
          kind: 'homework',
          title: null,
          position: 2,
          score: 4,
          total: 5,
          percent: 80,
          comment: null,
          savedAt: null,
          past: false,
        },
      ],
      rating: { kind: 'score', score: 77, total: 100 },
      ratingComments: ['Exam on Friday'],
      commentsOnly: false,
      lessonNotes: [],
    },
    {
      subject: assembly,
      final: closed,
      attendanceOnly: true,
      figures: null,
      attendance: 50,
      year: null,
      scores: [],
      rating: null,
      ratingComments: [],
      commentsOnly: false,
      lessonNotes: [],
    },
  ],
});

const WEEK: PortalAttendanceWeek = {
  today: '2026-10-27',
  monday: '2026-10-26',
  lessons: [
    {
      date: '2026-10-26',
      start: 480,
      end: 525,
      lessonNumber: null,
      soat: null,
      subject: maths,
      mark: 'exempt',
      comment: null,
      note: null,
    },
    {
      date: '2026-10-26',
      start: 590,
      end: 635,
      lessonNumber: null,
      soat: 3,
      subject: assembly,
      mark: 'late',
      comment: 'Came after the bell',
      note: 'Bring the atlas',
    },
  ],
  // The exempt lesson is never counted; the late one is attended.
  summary: { marked: 1, attended: 1, late: 1, unmarked: 0 },
};

function portal(language: 'en' | 'ru' = 'en', closed = false, grades = GRADES(closed)) {
  return fakeApi({
    'GET /api/auth/session': () => json(PARENT(language)),
    'GET /api/portal/children': () => json(CHILDREN),
    [`GET /api/portal/children/${ANVAR}/grades`]: () => json(grades),
    [`GET /api/portal/children/${ANVAR}/attendance`]: () => json(WEEK),
  });
}

/** The row of a subject, opened: its figures and scores below it. */
async function openRow(id: string): Promise<HTMLElement> {
  const row = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(`[data-subject-row="${id}"]`);
    if (found === null) throw new Error('no row yet');
    return found;
  });
  const button = within(row).getByRole('button');
  expect(button.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('true');
  return row;
}

describe('the portal grades', () => {
  it('shows the result and grade in the row, "provisional" on an open quarter, and the figures, scores and comments when opened', async () => {
    portal();
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.provisional);
    const closedRow = document.querySelector(`[data-subject-row="${maths.id}"]`);
    // The result out of 100 and the grade in words, never two bare numbers (owner, 19 November).
    expect(closedRow?.querySelector('[data-result]')?.textContent).toBe('71/100Grade 4');
    expect(closedRow?.querySelector('[data-grade]')?.textContent).toBe('Grade 4');
    // Provisional is said once, above the list, not on every row.
    expect(closedRow?.querySelector('[data-row-note]')).toBeNull();
    // The scores are in the row only once it is opened.
    expect(screen.queryByText('Classwork · Fractions test')).toBeNull();
    const card = await openRow(maths.id);
    // The staff page's labels (review decision 4).
    expect(within(card).getByText(new RegExp(en.results.labels.provisional))).toBeDefined();
    expect(card.querySelector('[data-figure="attendance"]')?.textContent).toBe(
      `${en.results.columns.attendance}75`,
    );
    expect(within(card).getByText('Classwork · Fractions test')).toBeDefined();
    expect(within(card).getByText('12/30')).toBeDefined();
    expect(within(card).getByText('40%')).toBeDefined();
    expect(within(card).getByText('Good start')).toBeDefined();
    expect(within(card).getByText('Homework 2')).toBeDefined();
    expect(within(card).getByText('Rating exam: 77 / 100')).toBeDefined();
    expect(within(card).getByText('Exam on Friday')).toBeDefined();
    const only = await openRow(assembly.id);
    expect(within(only).getByText(en.portal.grades.attendanceOnlyShort)).toBeDefined();
    expect(only.querySelector('[data-figure="attendance"]')?.textContent).toBe(
      `${en.results.columns.attendance}50`,
    );
    expect(within(only).queryByText(en.portal.grades.scores)).toBeNull();
  });

  it('says "final" for a closed quarter and not "provisional"', async () => {
    portal('en', true);
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.final);
    expect(screen.queryByText(en.portal.grades.provisional)).toBeNull();
  });

  it('marks a subject under a reopening of a closed quarter provisional', async () => {
    const closed = GRADES(true);
    portal('en', true, {
      ...closed,
      subjects: closed.subjects.map((one) =>
        one.subject.id === maths.id ? { ...one, final: false } : one,
      ),
    });
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    const card = await openRow(maths.id);
    expect(within(card).getByText(en.portal.grades.reopenedShort)).toBeDefined();
    expect(within(card).getByText(en.portal.grades.reopened)).toBeDefined();
    const other = await openRow(assembly.id);
    expect(within(other).queryByText(en.portal.grades.reopenedShort)).toBeNull();
    expect(within(other).queryByText(en.portal.grades.reopened)).toBeNull();
  });

  it('speaks the parent’s language', async () => {
    portal('ru');
    renderApp(`/portal/${ANVAR}/grades?view=quarter`, 'ru');
    await screen.findByText(ru.portal.grades.provisional);
    const row = document.querySelector(`[data-subject-row="${maths.id}"]`);
    expect(row?.querySelector('[data-grade]')?.textContent).toBe('Оценка 4');
    expect(screen.getByRole('link', { name: ru.portal.attendance.title })).toBeDefined();
  });

  // Task 11.53 (`10`, Grades; `04`, Notes on a student): the notes the school marked "visible to
  // parents", written in the quarter shown, with their date, in the server's order, in both views.
  it('lists the notes on the child with their dates, in either view, and nothing when there is none', async () => {
    portal('en', false, {
      ...GRADES(false),
      notes: [
        { date: '2026-10-20', body: 'Anvar helped organise the science fair.' },
        { date: '2026-09-15', body: 'Please bring the signed trip form.' },
      ],
    });
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    const section = await screen.findByRole('region', { name: en.portal.grades.notes });
    const lines = [...section.querySelectorAll('li')].map((one) => one.textContent);
    expect(lines).toEqual([
      `${schoolDateText('2026-10-20', 'en')}Anvar helped organise the science fair.`,
      `${schoolDateText('2026-09-15', 'en')}Please bring the signed trip form.`,
    ]);
    fireEvent.click(screen.getByRole('radio', { name: en.portal.grades.views.daily }));
    await screen.findByRole('region', { name: 'Monday, 19 October' });
    expect(screen.getByRole('region', { name: en.portal.grades.notes })).toBeDefined();
    cleanup();
    portal();
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.provisional);
    expect(document.querySelector('[data-portal-notes]')).toBeNull();
  });
});

describe('the daily view of the grades', () => {
  it('opens first and lists every score by its lesson date, the newest day first, with the comment', async () => {
    const calls = portal();
    const { router } = renderApp(`/portal/${ANVAR}/grades`);
    await screen.findByRole('region', { name: 'Monday, 19 October' });
    expect(
      [...document.querySelectorAll('[data-scores-day]')].map((one) =>
        one.getAttribute('data-scores-day'),
      ),
    ).toEqual(['2026-10-19', '2026-10-12']);
    const twelfth = screen.getByRole('region', { name: 'Monday, 12 October' });
    const row = within(twelfth).getByText('Classwork · Fractions test').closest('[data-score-row]');
    expect(row?.textContent).toContain('Mathematics');
    expect(row?.querySelector('[data-score]')?.textContent).toBe('12/3040%');
    expect(row?.textContent).toContain('Good start');
    // "Homework 2", a work without a title, on the 19th.
    const nineteenth = screen.getByRole('region', { name: 'Monday, 19 October' });
    expect(within(nineteenth).getByText('Homework 2')).toBeDefined();
    // An attendance-only subject has no score to list; no subject rows in this view.
    expect(document.querySelector('[data-subject-row]')).toBeNull();
    // One read for both views: the quarter view draws from the same answer.
    fireEvent.click(screen.getByRole('radio', { name: en.portal.grades.views.quarter }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ view: 'quarter' });
    });
    expect(document.querySelector(`[data-subject-row="${maths.id}"]`)).not.toBeNull();
    expect(
      calls.filter((call) => call.route === `GET /api/portal/children/${ANVAR}/grades`),
    ).toHaveLength(1);
    // Back to the daily view: the address without `view`.
    fireEvent.click(screen.getByRole('radio', { name: en.portal.grades.views.daily }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });

  it('keeps the view when another quarter is chosen', async () => {
    const calls = portal();
    const { router } = renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.provisional);
    fireEvent.click(
      screen.getByRole('radio', { name: en.results.quarterNumber.replace('{{number}}', '2') }),
    );
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ view: 'quarter', quarter: Q2 });
    });
    await waitFor(() => {
      expect(calls.map((call) => call.query)).toContain(`?quarter=${Q2}`);
    });
  });

  it('says so when the quarter has no score yet', async () => {
    const open = GRADES(false);
    portal('en', false, {
      ...open,
      subjects: open.subjects.map((one) => ({ ...one, scores: [] })),
    });
    renderApp(`/portal/${ANVAR}/grades`);
    await screen.findByText(en.portal.grades.noScores);
  });
});

describe('the row of a subject', () => {
  // Task 11.29 (`07`, Exemptions): a quarter "not placed, no lessons" and the year waiting for
  // its decision, in the staff page's own words (Sentry SODIQ-PRODUCTION-6).
  it('says "Not placed, no lessons" for a child in no group, and why the year has no number while it waits', async () => {
    const open = GRADES(false);
    portal('en', false, {
      ...open,
      subjects: open.subjects.map((one) =>
        one.figures === null
          ? one
          : {
              ...one,
              figures: { ...one.figures, outcome: { kind: 'not_placed' } },
              year: { kind: 'decision_missing' },
            },
      ),
    });
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.provisional);
    const row = document.querySelector(`[data-subject-row="${maths.id}"]`);
    expect(row?.querySelector('[data-result]')?.textContent).toBe(en.results.notPlacedNoLessons);
    const card = await openRow(maths.id);
    // The staff page's words: "no result" would read as final.
    expect(card.querySelector('[data-year]')?.textContent).toBe(en.results.yearDecisionMissing);
  });

  it('says when the child was not placed, with the dates, as the staff page labels it', async () => {
    const open = GRADES(false);
    portal('en', false, {
      ...open,
      subjects: open.subjects.map((one) =>
        one.figures === null
          ? one
          : {
              ...one,
              figures: {
                ...one.figures,
                outcome: {
                  kind: 'number',
                  shown: 71,
                  grade: 4,
                  provisional: true,
                  leftOut: [],
                  flags: ['not_placed'],
                },
                notPlaced: [{ from: '2026-09-14', until: '2026-10-02' }],
              },
            },
      ),
    });
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.provisional);
    const card = await openRow(maths.id);
    const labels = card.textContent ?? '';
    expect(labels).toContain(en.results.flags.not_placed);
    expect(labels).toContain('not placed from 14 September 2026 to 2 October 2026');
  });

  it('says when a result comes from attendance alone, and says nothing for a final result', async () => {
    const open = GRADES(false);
    portal('en', false, {
      ...open,
      subjects: open.subjects.map((one) =>
        one.figures === null
          ? one
          : {
              ...one,
              figures: {
                ...one.figures,
                classwork: null,
                outcome: {
                  kind: 'number',
                  shown: 0,
                  grade: 2,
                  provisional: true,
                  leftOut: ['classwork', 'homework'],
                  flags: ['attendance_only'],
                },
              },
            },
      ),
    });
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.provisional);
    const row = document.querySelector(`[data-subject-row="${maths.id}"]`);
    expect(row?.querySelector('[data-result]')?.textContent).toBe('0/100Grade 2');
    expect(row?.querySelector('[data-row-note]')?.textContent).toBe(
      en.portal.grades.rowAttendanceOnly,
    );
    cleanup();
    // A closed quarter's result: no second line.
    portal('en', true);
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.final);
    const final = document.querySelector(`[data-subject-row="${maths.id}"]`);
    expect(final?.querySelector('[data-result]')?.textContent).toBe('71/100Grade 4');
    expect(final?.querySelector('[data-row-note]')).toBeNull();
  });
});

// Task 11.26 (`10`, Past marks from before go-live): past marks in the same lists and the same
// form, with no label; a subject with past scores only shows no result.
describe('the past marks in the portal', () => {
  const PAST: PortalGrades = {
    quarters: [quarter(Q1, 1, false)],
    quarterId: Q1,
    notes: [],
    subjects: [
      {
        subject: maths,
        final: false,
        attendanceOnly: false,
        figures: null,
        attendance: null,
        year: null,
        scores: [
          {
            date: '2026-09-07',
            kind: 'classwork',
            title: 'Dictation',
            position: 1,
            score: 7.5,
            total: 10,
            percent: 75,
            comment: null,
            savedAt: null,
            past: true,
          },
        ],
        rating: null,
        ratingComments: [],
        commentsOnly: false,
        lessonNotes: [],
      },
    ],
  };

  it('lists a past score as any score, and its subject without a result or "attendance only"', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(PARENT()),
      'GET /api/portal/children': () => json(CHILDREN),
      [`GET /api/portal/children/${ANVAR}/grades`]: () => json(PAST),
    });
    renderApp(`/portal/${ANVAR}/grades`);
    const day = await screen.findByRole('region', { name: 'Monday, 7 September' });
    const row = within(day).getByText('Classwork · Dictation').closest('[data-score-row]');
    expect(row?.querySelector('[data-score]')?.textContent).toBe('7.5/1075%');
    fireEvent.click(screen.getByRole('radio', { name: en.portal.grades.views.quarter }));
    const subjectRow = await openRow(maths.id);
    expect(subjectRow.textContent).not.toContain(en.portal.grades.attendanceOnlyShort);
    expect(subjectRow.querySelector('[data-figure]')).toBeNull();
  });

  it('shows a past attendance mark by its lesson number, with no time', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(PARENT()),
      'GET /api/portal/children': () => json(CHILDREN),
      [`GET /api/portal/children/${ANVAR}/attendance`]: () =>
        json({
          today: '2026-10-27',
          monday: '2026-09-07',
          lessons: [1, 2].map((lessonNumber) => ({
            date: '2026-09-07',
            start: null,
            end: null,
            lessonNumber,
            soat: null,
            subject: maths,
            mark: lessonNumber === 1 ? 'present' : 'exempt',
            comment: null,
            note: null,
          })),
          // Past marks from before go-live are never counted (`10`, Past marks).
          summary: { marked: 0, attended: 0, late: 0, unmarked: 0 },
        }),
    });
    renderApp(`/portal/${ANVAR}/attendance?date=2026-09-07`);
    const monday = await screen.findByRole('region', { name: /Monday/ });
    expect(within(monday).getByText('Lesson 1')).toBeDefined();
    expect(within(monday).getByText('Lesson 2')).toBeDefined();
    expect(within(monday).getByText(en.portal.attendance.marks.exempt)).toBeDefined();
    // No summary line: nothing is counted from past marks.
    expect(document.querySelector('[data-attendance-summary]')).toBeNull();
  });
});

describe('the portal attendance', () => {
  it('shows each lesson’s mark by day, an exempt lesson as exempt and never as absent', async () => {
    portal();
    renderApp(`/portal/${ANVAR}/attendance`);
    const monday = await screen.findByRole('region', { name: /Monday/ });
    expect(within(monday).getByText(en.portal.attendance.marks.exempt)).toBeDefined();
    expect(within(monday).queryByText(en.portal.attendance.marks.absent)).toBeNull();
    expect(within(monday).getByText(en.portal.attendance.marks.late)).toBeDefined();
    expect(within(monday).getByText('Came after the bell')).toBeDefined();
    expect(within(monday).getByText('Note: Bring the atlas')).toBeDefined();
    expect(within(monday).getByText('08:00–08:45')).toBeDefined();
    // Task 11.46: the soat beside the time of a lesson that has one.
    expect(within(monday).getByText('Period 3 · 09:50–10:35')).toBeDefined();
  });

  it('writes the summary line as the digest does (task 11.46)', async () => {
    portal();
    renderApp(`/portal/${ANVAR}/attendance`);
    const count = await screen.findByRole('region', { name: 'This week: 2 lessons' });
    expect(count.querySelector('[data-attendance-summary]')?.textContent).toBe(
      'Attended the lesson, but was late.',
    );
    expect(count.querySelector('[data-not-marked]')).toBeNull();
  });

  it('says "Not marked yet" as a muted line, never as a tile (task 11.46)', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(PARENT()),
      'GET /api/portal/children': () => json(CHILDREN),
      [`GET /api/portal/children/${ANVAR}/attendance`]: () =>
        json({
          ...WEEK,
          lessons: [
            ...WEEK.lessons,
            { ...WEEK.lessons[1], start: 700, end: 745, soat: 5, mark: 'unmarked' },
            { ...WEEK.lessons[1], start: 760, end: 805, soat: 6, mark: 'unmarked' },
          ],
          summary: { marked: 18, attended: 18 - 2, late: 0, unmarked: 2 },
        }),
    });
    renderApp(`/portal/${ANVAR}/attendance`);
    const count = await screen.findByRole('region', { name: 'This week: 4 lessons' });
    expect(count.querySelector('[data-count="unmarked"]')).toBeNull();
    const line = count.querySelector('[data-not-marked]');
    expect(line?.textContent).toBe('Not marked yet: 2 lessons');
    expect(line?.className).toContain('text-muted-foreground');
    expect(count.querySelector('[data-attendance-summary]')?.textContent).toBe(
      'Attended 16 of 18 lessons.',
    );
  });

  it('counts the week’s marks, the exempt lesson as exempt and none as absent', async () => {
    portal();
    renderApp(`/portal/${ANVAR}/attendance`);
    const count = await screen.findByRole('region', { name: 'This week: 2 lessons' });
    const tile = (mark: string) => count.querySelector(`[data-count="${mark}"] dd`)?.textContent;
    expect(tile('present')).toBe('0');
    expect(tile('late')).toBe('1');
    expect(tile('absent')).toBe('0');
    expect(tile('exempt')).toBe('1');
    // A mark the week has none of, other than the three always named, is left out.
    expect(tile('skipped')).toBeUndefined();
  });

  it('says so for a week with no lesson', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(PARENT()),
      'GET /api/portal/children': () => json(CHILDREN),
      [`GET /api/portal/children/${ANVAR}/attendance`]: () => json({ ...WEEK, lessons: [] }),
    });
    renderApp(`/portal/${ANVAR}/attendance`);
    await screen.findByText(en.portal.attendance.empty);
  });

  it('speaks the parent’s language', async () => {
    portal('ru');
    renderApp(`/portal/${ANVAR}/attendance`, 'ru');
    const monday = await screen.findByRole('region', { name: /Понедельник/ });
    expect(within(monday).getByText(ru.portal.attendance.marks.exempt)).toBeDefined();
    expect(within(monday).getByText('3-й урок · 09:50–10:35')).toBeDefined();
    expect(document.querySelector('[data-attendance-summary]')?.textContent).toBe(
      'Урок посещён, с опозданием.',
    );
  });
});

// Telegram's script on every portal page inside the mini app, never in a browser (Sentry
// SODIQ-PRODUCTION-WEB-W: a reload inside the mini app opened a page without it). In this order:
// the script is loaded once for the whole tab.
describe('Telegram’s script on a portal page', () => {
  const scripts = () => document.head.querySelectorAll(`script[src="${TELEGRAM_SCRIPT}"]`).length;

  it('is not loaded in a browser', async () => {
    portal();
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.provisional);
    expect(scripts()).toBe(0);
  });

  it('is loaded once on a page opened inside the mini app, not only on the start page', async () => {
    captureTelegramLaunch('#tgWebAppData=query_id%3DAAE&tgWebAppVersion=8.0');
    try {
      portal();
      renderApp(`/portal/${ANVAR}/grades?view=quarter`);
      await screen.findByText(en.portal.grades.provisional);
      expect(scripts()).toBe(1);
      cleanup();
      portal();
      renderApp(`/portal/${ANVAR}/attendance`);
      await waitFor(() => {
        expect(document.querySelector('[data-attendance-summary]')).not.toBeNull();
      });
      expect(scripts()).toBe(1);
    } finally {
      forgetTelegramLaunch();
    }
  });
});

// Task 11.63 (`10`, Grades; `07`, Comments-only journals): a comments-only subject lists the
// teacher's notes visible to parents with their lesson dates, newest first as answered, and
// nothing else: no result, figure, score or "provisional".
describe('a comments-only subject in the portal', () => {
  const rhetoric = {
    id: '0190a000-0000-7000-8000-0000000000c3',
    names: { uz: 'Notiqlik', ru: 'Риторика', en: 'Rhetoric' },
    colour: 'violet' as const,
  };
  const notesOnly = (lessonNotes: { date: string; body: string }[]) => ({
    subject: rhetoric,
    final: false,
    attendanceOnly: false,
    figures: null,
    attendance: null,
    year: null,
    scores: [],
    rating: null,
    ratingComments: [],
    commentsOnly: true,
    lessonNotes,
  });
  const NOTES: PortalGrades = {
    quarters: [quarter(Q2, 2, false)],
    quarterId: Q2,
    notes: [],
    subjects: [
      notesOnly([
        { date: '2026-11-30', body: 'Asked a good question' },
        { date: '2026-11-09', body: 'Read chapter two aloud' },
      ]),
    ],
  };

  const answer = (grades: PortalGrades) => {
    fakeApi({
      'GET /api/auth/session': () => json(PARENT()),
      'GET /api/portal/children': () => json(CHILDREN),
      [`GET /api/portal/children/${ANVAR}/grades`]: () => json(grades),
    });
  };

  it('says "Comments only" in the row, with no result, and lists the notes with their dates when opened', async () => {
    answer(NOTES);
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.provisional);
    const row = document.querySelector(`[data-subject-row="${rhetoric.id}"]`);
    expect(row?.querySelector('[data-comments-only]')?.textContent).toBe(
      en.portal.grades.commentsOnlyShort,
    );
    expect(row?.querySelector('[data-result]')).toBeNull();
    expect(row?.querySelector('[data-subject-state]')).toBeNull();
    expect(row?.querySelector('[data-row-note]')).toBeNull();
    const card = await openRow(rhetoric.id);
    const notes = [...card.querySelectorAll('[data-lesson-note]')].map((one) => one.textContent);
    expect(notes).toEqual([
      `${schoolDateText('2026-11-30', 'en', false)}Asked a good question`,
      `${schoolDateText('2026-11-09', 'en', false)}Read chapter two aloud`,
    ]);
    expect(card.querySelector('[data-figure]')).toBeNull();
    expect(within(card).queryByText(en.portal.grades.scores)).toBeNull();
    expect(within(card).queryByText(en.portal.grades.noScores)).toBeNull();
  });

  it('says there is no note when the quarter has none', async () => {
    answer({ ...NOTES, subjects: [notesOnly([])] });
    renderApp(`/portal/${ANVAR}/grades?view=quarter`);
    await screen.findByText(en.portal.grades.provisional);
    const card = await openRow(rhetoric.id);
    expect(within(card).getByText(en.portal.grades.noLessonNotes)).toBeDefined();
    expect(card.querySelector('[data-lesson-note]')).toBeNull();
  });

  it('lists no note in the daily view, which lists scores', async () => {
    answer(NOTES);
    renderApp(`/portal/${ANVAR}/grades`);
    await screen.findByText(en.portal.grades.noScores);
    expect(screen.queryByText('Asked a good question')).toBeNull();
    expect(document.querySelector('[data-score-row]')).toBeNull();
  });
});
