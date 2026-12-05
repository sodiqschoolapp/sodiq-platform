import type {
  AttendanceToday,
  BranchSummary,
  EarlyWarningEntry,
  LessonsToday,
  Role,
  ViewLesson,
} from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf } from '@/testing/render-app';

const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const sessionAs = (role: Role, language: 'en' | 'ru' = 'en') => ({
  ...sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
  }),
  language,
});

const CLASS_A = uid(10);
const CLASS_B = uid(11);

const ATTENDANCE: AttendanceToday = {
  date: '2026-10-19',
  prepared: { updatedAt: '2026-10-20T05:00:00.000Z', updating: false },
  weekFrom: '2026-10-19',
  threshold: 65,
  total: { attended: 6, marked: 9, unmarked: 1, exempt: 1, percent: 67 },
  classes: [
    {
      class: { id: CLASS_B, name: '7 Oxford', grade: 7 },
      day: { attended: 3, marked: 4, unmarked: 0, exempt: 0, percent: 75 },
      week: { attended: 3, marked: 4, unmarked: 0, exempt: 0, percent: 75 },
      below: false,
      absentNow: null,
    },
    {
      class: { id: CLASS_A, name: '7 Cambridge', grade: 7 },
      day: { attended: 3, marked: 5, unmarked: 1, exempt: 1, percent: 60 },
      week: { attended: 7, marked: 10, unmarked: 1, exempt: 1, percent: 70 },
      below: true,
      absentNow: null,
    },
  ],
};

const entry: EarlyWarningEntry = {
  student: { id: uid(20), firstName: 'Anvar', lastName: 'Aliyev', paternalName: null },
  subject: {
    id: uid(21),
    names: { uz: 'Matematika', ru: 'Математика', en: 'Maths' },
    colour: 'red',
  },
  journal: { id: uid(22), unit: { kind: 'class', id: CLASS_A, name: '7 Cambridge' } },
  attendanceOnly: false,
  figures: {
    result: 40,
    currentWork: { now: 40, daysAgo: null, previousQuarter: null },
    attendance: 60,
    absenceRun: 0,
    gradedWorks: 5,
  },
  reasons: [{ kind: 'low_result', figure: 40, against: [], handledBefore: null }],
  canHandle: true,
};

const earlyWarning = (entries: EarlyWarningEntry[]) => ({
  quarter: null,
  quarters: [],
  thresholds: {
    lowResult: 50,
    resultDrop: 15,
    attendancePercent: 80,
    absencesInRow: 3,
    gradedWorks: 5,
  },
  daysAgoDate: null,
  prepared: { updatedAt: '2026-10-20T05:00:00.000Z', updating: false },
  entries,
});

// Task 9.4b: the first screens of `08`, Home pages by role. Every figure is the server's.
describe('the home pages of each role (08, Home pages by role)', () => {
  it("gives the Tutor a card per own class with the day, the week and who is absent now, and the class's early-warning list", async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/attendance-today': () =>
        json({
          ...ATTENDANCE,
          classes: [
            {
              ...ATTENDANCE.classes[1],
              absentNow: [
                {
                  student: {
                    id: uid(20),
                    firstName: 'Anvar',
                    lastName: 'Aliyev',
                    paternalName: null,
                  },
                  since: '2026-10-19T03:00:00.000Z',
                },
              ],
            },
          ],
        }),
      'GET /api/timetable/views/class': () =>
        json({
          kind: 'class',
          span: 'day',
          today: '2026-10-19',
          nowMinutes: 600,
          subject: { id: CLASS_A, name: '7 Cambridge' },
          classes: [{ id: CLASS_A, name: '7 Cambridge' }],
          days: [],
          lessons: [],
          exams: [],
          busy: [],
        }),
      'GET /api/results/early-warning': () => json(earlyWarning([entry])),
    });
    renderApp('/');
    const card = await screen.findByRole('region', {
      name: en.home.tutorClass.classTitle.replace('{{name}}', '7 Cambridge'),
    });
    expect(within(card).getByText('60% (3 of 5) · 1 unmarked · 1 exempt')).toBeDefined();
    expect(within(card).getByText('70% (7 of 10) · 1 unmarked · 1 exempt')).toBeDefined();
    const absent = card.querySelector('[data-absent-now]') as HTMLElement;
    expect(within(absent).getByText('Aliyev Anvar')).toBeDefined();
    const warning = await screen.findByRole('region', {
      name: en.home.earlyWarning.forClass.replace('{{name}}', '7 Cambridge'),
    });
    expect(within(warning).getByText('Aliyev Anvar')).toBeDefined();
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.route === 'GET /api/results/early-warning' && call.query === `?classId=${CLASS_A}`,
        ),
      ).toBe(true);
    });
    // The class's timetable today, here empty; the Tutor's own lessons stay below (task 5.9b).
    const today = card.querySelector('[data-class-today]') as HTMLElement;
    expect(await within(today).findByText(en.home.lessons.noToday)).toBeDefined();
    const own = (await screen.findAllByText(en.home.lessons.noToday)).filter(
      (line) => !card.contains(line),
    );
    expect(own).toHaveLength(1);
  });

  // Design review of 17 November 2026 (H1): three English groups at 08:00 read "08:00 – 08:45 ·
  // English" three times; each line now names its group, teacher and room.
  it("tells the Tutor's parallel group lessons apart by group, teacher and room", async () => {
    const lesson = (n: number, fields: Partial<ViewLesson>): ViewLesson => ({
      id: uid(300 + n),
      date: '2026-10-19',
      start: 480,
      end: 525,
      unit: { kind: 'class', id: CLASS_A, name: '7 Cambridge' },
      subject: {
        id: uid(200),
        names: { uz: 'Ingliz tili', ru: 'Английский', en: 'English' },
        colour: 'blue',
      },
      teacher: null,
      room: null,
      cancelCause: null,
      cancelReason: null,
      changed: false,
      state: 'upcoming',
      away: null,
      roomOut: null,
      substitution: null,
      classIds: [CLASS_A],
      lessonNumber: 1,
      replacedHere: false,
      journalId: null,
      status: null,
      ...fields,
    });
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/attendance-today': () =>
        json({ ...ATTENDANCE, classes: [ATTENDANCE.classes[1]] }),
      'GET /api/timetable/views/class': () =>
        json({
          kind: 'class',
          span: 'day',
          today: '2026-10-19',
          nowMinutes: 600,
          subject: { id: CLASS_A, name: '7 Cambridge' },
          classes: [{ id: CLASS_A, name: '7 Cambridge' }],
          days: [],
          lessons: [
            lesson(1, {
              unit: { kind: 'group', id: uid(31), name: '7 English A' },
              teacher: { id: uid(41), kind: 'person', name: 'Saidova Lola' },
              room: { id: uid(51), name: '101' },
            }),
            lesson(2, {
              unit: { kind: 'group', id: uid(32), name: '7 English B' },
              teacher: { id: uid(42), kind: 'person', name: 'Tursunov Bobur' },
              room: { id: uid(52), name: '102' },
            }),
            // A lesson of the whole class: its own name is not repeated.
            lesson(3, {
              start: 535,
              end: 580,
              subject: {
                id: uid(201),
                names: { uz: 'Matematika', ru: 'Математика', en: 'Maths' },
                colour: 'green',
              },
              teacher: { id: uid(43), kind: 'person', name: 'Karimov Anvar' },
              room: { id: uid(53), name: '104' },
              lessonNumber: 2,
            }),
          ],
          exams: [],
          busy: [],
        }),
      'GET /api/results/early-warning': () => json(earlyWarning([])),
    });
    renderApp('/');
    const card = await screen.findByRole('region', {
      name: en.home.tutorClass.classTitle.replace('{{name}}', '7 Cambridge'),
    });
    const range = (from: string, to: string): string =>
      en.home.attention.range.replace('{{from}}', from).replace('{{to}}', to);
    await waitFor(() => {
      expect(card.querySelectorAll('[data-class-today] li')).toHaveLength(3);
    });
    expect(
      [...card.querySelectorAll('[data-class-today] li')].map((line) => line.textContent),
    ).toEqual([
      `${range('08:00', '08:45')} · English · 7 English A · Saidova Lola · 101`,
      `${range('08:00', '08:45')} · English · 7 English B · Tursunov Bobur · 102`,
      `${range('08:55', '09:40')} · Maths · Karimov Anvar · 104`,
    ]);
  });

  it('gives the Head Tutor every class today with those below the threshold first and marked, in Russian', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('head_tutor', 'ru')),
      'GET /api/journal/attendance-today': () => json(ATTENDANCE),
    });
    renderApp('/', 'ru');
    const card = await screen.findByRole('region', { name: ru.home.attendance.allClasses });
    await waitFor(() => {
      expect(card.querySelectorAll('tbody tr')).toHaveLength(2);
    });
    const rows = [...card.querySelectorAll('tbody tr')];
    expect(rows.map((row) => row.getAttribute('data-class'))).toEqual([CLASS_A, CLASS_B]);
    expect(rows[0]?.querySelector('td')?.textContent).toBe(
      `7 Cambridge · ${ru.home.attendance.belowMark}`,
    );
    expect(rows[1]?.querySelector('td')?.textContent).toBe('7 Oxford');
    expect(within(card).getByText('1 класс ниже 65%')).toBeDefined();
  });

  it('shows a failed attendance with its retry', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('spiritual_vice_principal')),
      'GET /api/journal/attendance-today': () => refusal('internal_error', 500),
    });
    renderApp('/');
    const card = await screen.findByRole('region', { name: en.home.attendance.allClasses });
    expect(await within(card).findByRole('button', { name: en.problems.retry })).toBeDefined();
  });

  it('gives a Head Teacher the early-warning list of own journals and the requests waiting, and no My journals card', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('head_teacher')),
      'GET /api/plans/requests': () =>
        json({
          requests: [
            { canDecide: true, late: true },
            { canDecide: true, late: false },
            { canDecide: false, late: false },
          ].map((one, index) => planRequest(index, one)),
          events: [],
        }),
    });
    renderApp('/');
    const requests = await screen.findByRole('region', { name: en.home.requests.title });
    expect(await within(requests).findByText('2 plan requests')).toBeDefined();
    expect(within(requests).getByText('· 1 late', { exact: false })).toBeDefined();
    expect(within(requests).getByText('0 unlock requests')).toBeDefined();
    expect(await screen.findByText(en.home.earlyWarning.nobody)).toBeDefined();
    // The owner, 5 December 2026: the card My journals went from the home page.
    expect(screen.queryByRole('region', { name: 'My journals' })).toBeNull();
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.route === 'GET /api/results/early-warning' && call.query === '?for=own_journals',
        ),
      ).toBe(true);
    });
  });

  it('shows no requests card to a Teacher', async () => {
    fakeApi({ 'GET /api/auth/session': () => json(sessionAs('teacher')) });
    renderApp('/');
    expect(await screen.findByRole('region', { name: en.home.earlyWarning.title })).toBeDefined();
    expect(screen.queryByRole('region', { name: en.home.requests.title })).toBeNull();
    expect(screen.queryByRole('region', { name: 'My journals' })).toBeNull();
  });

  it("gives the Academic Vice Principal today's lessons by status, the conflicts and the quarter's checklist", async () => {
    const today: LessonsToday = {
      date: '2026-10-19',
      ahead: 2,
      prepared: { updatedAt: '2026-10-20T05:00:00.000Z', updating: false },
      held: 5,
      notStarted: 1,
      inProgress: 1,
      complete: 3,
      incomplete: [],
    };
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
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
      'GET /api/journal/lessons-today': () => json(today),
      'GET /api/timetable/conflicts-summary': () =>
        json({
          drafts: [
            {
              id: uid(30),
              number: 2,
              startsOn: '2026-11-02',
              blocked: 2,
              warnings: 1,
              outOfDate: false,
            },
          ],
          published: { id: uid(31), number: 1, startsOn: '2026-09-01', blocked: 0, warnings: 3 },
        }),
    });
    renderApp('/');
    const lessons = await screen.findByRole('region', { name: en.home.vice.lessonsToday });
    expect(await within(lessons).findByText('3 of 5 lessons complete')).toBeDefined();
    const conflicts = await screen.findByRole('region', { name: en.home.vice.conflicts });
    expect(await within(conflicts).findByText('2 errors')).toBeDefined();
    expect(within(conflicts).getByText('Version 1 in force: 3 warnings')).toBeDefined();
    expect(await screen.findByRole('region', { name: en.home.vice.quarter })).toBeDefined();
    expect(
      await screen.findByRole('region', { name: en.home.earlyWarning.forBranch }),
    ).toBeDefined();
  });

  // Task 10.1b: the checklist's items come from the prepared totals; the card says when, and
  // Refresh asks again while they are behind (nothing on a timer).
  it('shows on the quarter card when the checklist was prepared, and "updating" with Refresh', async () => {
    let answers = 0;
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/results/closing': () => {
        answers += 1;
        return json({
          quarters: [{ id: uid(50), number: 1, startDate: '2026-09-01', endDate: '2026-10-31' }],
          quarterId: uid(50),
          prepared:
            answers === 1
              ? { updatedAt: null, updating: true }
              : { updatedAt: '2026-10-20T05:00:00.000Z', updating: false },
          state: 'open',
          opensOn: '2026-10-17',
          lastDay: '2026-10-31',
          closable: false,
          lockNowNeeded: false,
          startQuarter: false,
          earlierOpen: false,
          closing: null,
          reopenings: [],
          reopening: null,
          changes: [],
          closedJournals: [],
          reopenedJournals: [],
          check: null,
          canApply: false,
          canEdit: true,
          schoolDays: { passed: 30, total: 40 },
          blocking: 1,
          warnings: 2,
          items: [],
        });
      },
    });
    renderApp('/');
    const card = await screen.findByRole('region', { name: en.home.vice.quarter });
    const state = () =>
      card.querySelector('[data-prepared-state]')?.getAttribute('data-prepared-state');
    await waitFor(() => {
      expect(state()).toBe('updating');
    });
    fireEvent.click(within(card).getByRole('button', { name: en.prepared.refresh }));
    await waitFor(() => {
      expect(state()).toBe('updated');
    });
    expect(answers).toBe(2);
    expect(within(card).queryByRole('button', { name: en.prepared.refresh })).toBeNull();
  });

  // The owner, 31 October 2026: the lessons "Lock now and close" locks are counted apart from
  // the blocking items, as on the checklist (edge/journal, Closing and reopening).
  it('counts on the quarter card the items "Lock now and close" ends apart', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/results/closing': () =>
        json({
          quarters: [{ id: uid(50), number: 1, startDate: '2026-09-01', endDate: '2026-10-31' }],
          quarterId: uid(50),
          prepared: { updatedAt: '2026-10-20T05:00:00.000Z', updating: false },
          state: 'open',
          opensOn: '2026-10-17',
          lastDay: '2026-10-31',
          closable: false,
          lockNowNeeded: true,
          startQuarter: false,
          earlierOpen: false,
          closing: null,
          reopenings: [],
          reopening: null,
          changes: [],
          closedJournals: [],
          reopenedJournals: [],
          check: null,
          canApply: false,
          canEdit: true,
          schoolDays: { passed: 30, total: 40 },
          blocking: 3,
          warnings: 0,
          items: [
            { kind: 'weights_missing', teacher: null, journal: null },
            { kind: 'edit_period', teacher: null, journal: null, lessons: 2, incomplete: 0 },
            { kind: 'edit_period', teacher: null, journal: null, lessons: 1, incomplete: 1 },
          ],
        }),
    });
    renderApp('/');
    const card = await screen.findByRole('region', { name: en.home.vice.quarter });
    expect(
      await within(card).findByText(
        'Closing checklist: 1 blocking, 2 locked when you close, 0 warnings',
      ),
    ).toBeDefined();
  });

  it('gives the Principal the branch summary with results by grade in one decimal, in Russian', async () => {
    const summary: BranchSummary = {
      date: '2026-10-19',
      students: 1840,
      staff: 196,
      prepared: { updatedAt: '2026-10-20T05:00:00.000Z', updating: false },
      attendanceToday: { attended: 6, marked: 9, unmarked: 1, exempt: 1, percent: 67 },
      quarter: { id: uid(40), number: 1, closed: false },
      grades: [{ grade: 7, value: 643, rated: 7, students: 9 }],
    };
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('principal', 'ru')),
      'GET /api/results/branch-summary': () => json(summary),
    });
    renderApp('/', 'ru');
    const attendance = await screen.findByRole('region', { name: ru.home.summary.attendance });
    expect(within(attendance).getByText('67%')).toBeDefined();
    const grades = await screen.findByRole('region', {
      name: ru.home.summary.resultsOf.replace('{{number}}', '1'),
    });
    const row = grades.querySelector('tbody tr') as HTMLElement;
    expect([...row.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual([
      '7 класс',
      '64,3',
      '7 из 9',
    ]);
    expect(within(grades).getByText(ru.home.summary.provisional)).toBeDefined();
  });
});

function planRequest(index: number, input: { canDecide: boolean; late: boolean }) {
  return {
    id: uid(50 + index),
    journalId: uid(60),
    quarterId: uid(61),
    quarter: 1,
    unit: { kind: 'class', id: CLASS_A, name: '7 Cambridge' },
    subject: {
      id: uid(21),
      names: { uz: 'Matematika', ru: 'Математика', en: 'Maths' },
      colour: 'red',
    },
    owner: 'Karimova Aziza',
    kind: 'text',
    status: 'sent',
    fromDate: null,
    lessons: [],
    reason: 'A day off moved the lessons',
    causes: [],
    sentAt: '2026-10-15T05:00:00.000Z',
    decidedBy: null,
    decidedAt: null,
    decisionReason: '',
    days: null,
    openUntil: null,
    open: false,
    finishedAt: null,
    waitingDays: input.late ? 3 : 0,
    late: input.late,
    canDecide: input.canDecide,
  };
}
