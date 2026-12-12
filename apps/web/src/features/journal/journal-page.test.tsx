import type { JournalGrid, JournalList, JournalStudent } from '@sodiq/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { lessonNearest } from './journal-page';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf } from '@/testing/render-app';
import { showEveryJournalColumn } from '@/testing/journal-columns';
import { OPEN_LOCK } from '@/testing/edit-lock';
import { setWindowWidth } from '@/testing/window-width';

const uid = (n: number): string => `0199e000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const JOURNAL = uid(1);
const OTHER = uid(2);
const SUBJECT = {
  id: uid(10),
  names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
  colour: 'blue' as const,
};
const UNIT = { kind: 'class' as const, id: uid(20), name: '7 Oxford' };
const QUARTER = {
  id: uid(30),
  number: 1,
  startDate: '2026-09-01',
  endDate: '2026-10-31',
  closed: false,
};

const cell = (
  mark: number | null,
  works: { score: number | null; percent: number | null }[] = [],
  score: number | null = null,
  closed = false,
  version: number | null = mark === null ? null : 1,
) => ({
  closed,
  expected: !closed,
  open: false,
  exempt: null,
  mark,
  version,
  typedBy: mark === null ? null : 'Karimova Aziza',
  marker: null,
  works: works.map((one) => ({
    ...one,
    version: one.score === null ? null : 1,
    onAbsent: false,
    notGraded: false,
    marker: null,
  })),
  score,
});

const figures = (shown: number, grade: number) => ({
  attendance: 75,
  classwork: 60,
  homework: 50,
  ratingExam: null,
  result: {
    kind: 'number' as const,
    shown,
    grade,
    provisional: false,
    leftOut: [],
    basedOn: null,
    kept: false,
  },
});

// All names are invented.
const student = (
  n: number,
  lastName: string,
  rest: Partial<JournalStudent> = {},
): JournalStudent => ({
  id: uid(100 + n),
  number: n,
  firstName: 'Ali',
  lastName,
  paternalName: null,
  uid: `S-${String(n)}`,
  photoId: null,
  folded: false,
  exemptions: [],
  cells: [cell(1, [{ score: 12, percent: 40 }], 60), cell(2, [], null), cell(1)],
  quarter: figures(59, 3),
  months: { '2026-10': figures(59, 3) },
  comments: [],
  carriedIn: [],
  leftSubjectOn: null,
  atLeaving: null,
  ...rest,
});

const GRID: JournalGrid = {
  journal: {
    codesOn: false,
    id: JOURNAL,
    unit: UNIT,
    subject: SUBJECT,
    year: { id: uid(40), startDate: '2026-09-01', endDate: '2027-05-31', closed: false },
    attendanceOnly: false,
    commentsOnly: false,
    ratingExam: false,
  },
  rating: null,
  years: [
    { id: uid(40), startDate: '2026-09-01', endDate: '2027-05-31', closed: false },
    { id: uid(41), startDate: '2025-09-01', endDate: '2026-05-31', closed: true },
  ],
  others: [
    { id: JOURNAL, unit: UNIT, subject: SUBJECT },
    { id: OTHER, unit: { kind: 'class', id: uid(21), name: '7 Cambridge' }, subject: SUBJECT },
  ],
  quarters: [QUARTER, { id: uid(31), number: 2, startDate: '2026-11-09', endDate: '2026-12-27' }],
  quarter: QUARTER,
  today: '2026-10-27',
  referenceDate: '2026-10-27',
  teacher: { id: uid(50), name: 'Karimova Aziza' },
  shape: 'whole',
  months: ['2026-10'],
  lessons: [
    {
      id: uid(60),
      date: '2026-10-12',
      start: 480,
      end: 525,
      slot: 1,
      held: true,
      status: null,
      cancelled: null,
      month: '2026-10',
      canEnter: false,
      works: [
        {
          code: null,
          id: uid(70),
          planWorkId: uid(71),
          sourceLessonId: uid(60),
          kind: 'classwork',
          position: 1,
          title: 'Test',
          unplanned: false,
          total: 30,
          notHeld: false,
          version: 2,
        },
      ],
      canEnterWorks: false,
      canReport: false,
      planItem: true,
      number: null,
      topic: null,
      topicCode: null,
      notDelivered: false,
      addedInJournal: [],
      copyFrom: null,
      lock: OPEN_LOCK,
      notHeldWorks: [],
      given: [],
    },
    {
      topicCode: null,
      id: uid(61),
      date: '2026-10-19',
      start: 480,
      end: 525,
      slot: 1,
      held: true,
      status: null,
      cancelled: null,
      month: '2026-10',
      canEnter: false,
      works: [],
      canEnterWorks: false,
      canReport: false,
      planItem: true,
      number: null,
      topic: null,
      notDelivered: false,
      addedInJournal: [],
      copyFrom: null,
      lock: OPEN_LOCK,
      notHeldWorks: [],
      given: [],
    },
    {
      topicCode: null,
      id: uid(62),
      date: '2026-10-26',
      start: 480,
      end: 525,
      slot: 1,
      held: false,
      status: null,
      cancelled: { cause: 'reason', reason: 'School trip' },
      month: '2026-10',
      canEnter: false,
      works: [],
      canEnterWorks: false,
      canReport: false,
      planItem: true,
      number: null,
      topic: null,
      notDelivered: false,
      addedInJournal: [],
      copyFrom: null,
      lock: OPEN_LOCK,
      notHeldWorks: [],
      given: [],
    },
  ],
  students: [
    student(1, 'Zokirov'),
    student(2, 'Oʻktamov', {
      cells: [cell(null), cell(null), cell(null)],
      quarter: {
        attendance: null,
        classwork: null,
        homework: null,
        ratingExam: null,
        result: { kind: 'no_result' },
      },
    }),
    student(3, 'Abdullayev', {
      folded: true,
      // The owner, 27 November 2026: a student folded as left or moved has no number.
      number: null,
      exemptions: [],
      cells: [cell(0), cell(null), cell(null, [], null, true)],
    }),
  ],
  absences: [],
  reminders: [],
  lastTotal: null,
  bottom: {
    quarter: { attendance: 75, classwork: 60, homework: 50, ratingExam: null, result: 59 },
    months: {
      '2026-10': { attendance: 75, classwork: 60, homework: 50, ratingExam: null, result: 59 },
    },
  },
  legend: {
    lateValue: 50,
    skippedValue: 0,
    quarterly: { attendance: 20, classwork: 40, homework: 40, ratingExam: null },
    weightsChangedOn: '2026-10-21',
    countsFrom: null,
  },
};

const LIST: JournalList = {
  own: { teacherId: null, classIds: [] },
  years: [
    { id: uid(40), startDate: '2026-09-01', endDate: '2027-05-31', closed: false },
    { id: uid(41), startDate: '2025-09-01', endDate: '2026-05-31', closed: true },
  ],
  yearId: uid(40),
  journals: [
    {
      id: JOURNAL,
      unit: { ...UNIT, classes: [{ id: UNIT.id, name: UNIT.name }] },
      subject: SUBJECT,
      teachers: [{ id: uid(50), name: 'Karimova Aziza' }],
    },
    {
      id: uid(3),
      unit: {
        kind: 'group',
        id: uid(22),
        name: '7-E-1',
        classes: [
          { id: uid(21), name: '7 Cambridge' },
          { id: UNIT.id, name: UNIT.name },
        ],
      },
      subject: SUBJECT,
      teachers: [{ id: uid(51), name: 'Usmonov Jamshid' }],
    },
  ],
};

const GRID_ROUTE = `GET /api/journal/journals/${JOURNAL}`;

/** Task 11.47: the Tutor of the journal's class, for the line under its title. */
const CONTACTS = 'GET /api/classes/tutor-contacts';
const TUTOR_LINE = {
  classes: [
    {
      classId: uid(81),
      grade: 7,
      name: 'Oxford',
      role: 'tutor',
      acting: false,
      person: { firstName: 'Aziza', lastName: 'Karimova', phone: '+998901234567' },
    },
  ],
};

function open(
  grid: JournalGrid | null | 'pending',
  path = `/journal/${JOURNAL}`,
  role = 'principal' as const,
  language: 'en' | 'uz' | 'ru' = 'en',
) {
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(sessionOf({ language, assignments: [{ role, branchId: NORTH.id }] })),
    [GRID_ROUTE]: () =>
      grid === 'pending'
        ? new Promise<Response>(() => undefined)
        : grid === null
          ? refusal('journal_scope', 403)
          : json(grid),
    'GET /api/journal/journals': () => json(LIST),
    [CONTACTS]: () => json(TUTOR_LINE),
  });
  renderApp(path, language);
  return calls;
}

/** The cells of a grid row of a student, by its row id. */
const rowCells = (id: string) =>
  [...document.querySelectorAll(`[row-id="${id}"] [col-id]`)].map((one) => [
    one.getAttribute('col-id'),
    one.textContent,
  ]);

const cellOf = (id: string, colId: string) =>
  document.querySelector(`[row-id="${id}"] [col-id="${colId}"]`);

// docs/spec/07-journal.md, Opening a journal and Layout; task 6.2.
describe('a journal', () => {
  // Task 10.7: these tests read the UID and the figures, hidden by default since then.
  beforeEach(showEveryJournalColumn);

  // Spec change of 18 November 2026: the title is the class and the subject, the page's name is in
  // the breadcrumbs.
  it('titles the journal by its class and subject and shows the header in order', async () => {
    open(GRID);
    await screen.findByRole('heading', { name: '7 Oxford · Mathematics', level: 1 });
    expect(
      screen
        .getByRole('navigation', { name: en.layout.breadcrumbs })
        .querySelector('li[aria-current="page"]')?.textContent,
    ).toBe(en.journal.sheet);
    // The page above is a link, never a second "current page" (TanStack marks a parent route active).
    expect(
      screen.getByRole('link', { name: en.journal.page.title }).getAttribute('aria-current'),
    ).toBeNull();
    const header = await waitFor(() => {
      const found = document.querySelector('[data-journal-header]');
      expect(found).not.toBeNull();
      return found;
    });
    expect(header?.querySelector('p')?.textContent).toBe('Quarter 1 · September – October');
    expect(header?.textContent).toContain('Teacher: Karimova Aziza');
  });

  // Task 9.2b: 07, "Journals of that quarter become read only".
  it('labels a closed quarter read only', async () => {
    open({ ...GRID, quarter: { ...GRID.quarter, closed: true } });
    const label = await waitFor(() => {
      const found = document.querySelector('[data-quarter-closed]');
      if (found === null) throw new Error('The label.');
      return found;
    });
    expect(label.textContent).toBe(en.journal.page.quarterClosed);
  });

  it('draws the figures and cells as the server answers them, the cancelled lesson struck', async () => {
    open(GRID);
    await waitFor(() => {
      expect(cellOf(uid(101), 'result')).not.toBeNull();
    });
    expect(cellOf(uid(101), 'name')?.textContent).toBe('Zokirov Ali');
    expect(cellOf(uid(101), 'attendance')?.textContent).toBe('75');
    expect(cellOf(uid(101), 'result')?.textContent).toBe('59');
    expect(cellOf(uid(101), 'grade')?.textContent).toBe('3');
    // The number with its percent; no lesson score column (task 11.17).
    expect(cellOf(uid(101), `${uid(60)}:${uid(70)}`)?.textContent).toBe('1240%');
    expect(cellOf(uid(101), `${uid(60)}:avg`)).toBeNull();
    expect(document.querySelector('[col-id$=":avg"]')).toBeNull();
    // The cancelled lesson's mark is struck through.
    expect(cellOf(uid(101), `${uid(62)}:a`)?.querySelector('.line-through')?.textContent).toBe('1');
    // "No result": blank, not 0.
    expect(cellOf(uid(102), 'result')?.textContent).toBe(en.journal.grid.noResult);
    expect(cellOf(uid(102), 'grade')?.textContent).toBe('');
    // The bottom row.
    expect(cellOf('bottom', 'name')?.textContent).toBe(en.journal.grid.classAverage);
    expect(cellOf('bottom', 'result')?.textContent).toBe('59');
  });

  it('folds the students who left, with a sign, not a colour, on closed cells', async () => {
    open(GRID);
    const fold = await screen.findByRole('button', { name: 'Left or moved: 1 student' });
    expect(document.querySelector(`[row-id="${uid(103)}"]`)).toBeNull();
    fireEvent.click(fold);
    await waitFor(() => {
      expect(
        cellOf(uid(103), `${uid(62)}:a`)
          ?.querySelector('[aria-label]')
          ?.getAttribute('aria-label'),
      ).toBe(en.journal.grid.closed);
    });
    // The owner, 27 November 2026: the list is numbered 1..n, the folded student not at all.
    expect(cellOf(uid(101), 'number')?.textContent).toBe('1');
    expect(cellOf(uid(102), 'number')?.textContent).toBe('2');
    expect(cellOf(uid(103), 'number')?.textContent).toBe('');
  });

  // Design review of 17 November 2026 (J6): every cell of a lesson still to come showed the
  // closed sign; it now waits empty. The sign stays on a held lesson (the test above).
  it('leaves the cells of a lesson after today empty, without the closed sign', async () => {
    // The server's today before the lesson of 26 October: the same closed cell, still to come.
    open({ ...GRID, today: '2026-10-25' });
    fireEvent.click(await screen.findByRole('button', { name: 'Left or moved: 1 student' }));
    await waitFor(() => {
      expect(cellOf(uid(103), `${uid(62)}:a`)).not.toBeNull();
    });
    const ahead = cellOf(uid(103), `${uid(62)}:a`);
    expect(ahead?.querySelector('[aria-label]')).toBeNull();
    expect(ahead?.textContent).toBe('');
  });

  // Task 8.5 (07, In the journal; Effect on totals).
  it('shows exempt cells as 4 or 5, "Exempt" with no grade, and folds a student exempt for every lesson', async () => {
    const exemptCell = (kind: 'temporary' | 'full') => ({
      ...cell(null, [], null, true),
      // `edge/00-definitions`: an exempt student is not expected in the lesson.
      expected: false,
      exempt: kind,
    });
    open({
      ...GRID,
      students: [
        student(1, 'Zokirov', {
          cells: [exemptCell('temporary'), cell(2, [], null), cell(1)],
          exemptions: [
            {
              kind: 'temporary',
              startDate: '2026-10-12',
              endDate: '2026-10-12',
              slots: null,
              category: null,
            },
          ],
          quarter: {
            ...figures(59, 3),
            result: {
              kind: 'number',
              shown: 59,
              grade: 3,
              provisional: false,
              leftOut: [],
              basedOn: { expected: 2, held: 7 },
              kept: false,
            },
          },
        }),
        student(2, 'Oʻktamov', {
          cells: [exemptCell('temporary'), exemptCell('full'), exemptCell('full')],
          quarter: {
            attendance: null,
            classwork: null,
            homework: null,
            ratingExam: null,
            result: { kind: 'exempt' },
          },
        }),
      ],
    });
    await waitFor(() => {
      expect(cellOf(uid(101), `${uid(60)}:a`)?.querySelector('[data-exempt]')?.textContent).toBe(
        '4',
      );
    });
    expect(cellOf(uid(101), 'result')?.textContent).toContain('based on 2 of 7 lessons');
    // The kind and the dates beside the name (`07`, In the journal: "with the dates").
    expect(cellOf(uid(101), 'name')?.querySelector('[data-exemption]')?.textContent).toBe(
      `${en.journal.exemptions.kinds.temporary} · 12 October`,
    );
    const fold = await screen.findByRole('button', { name: 'Exempt: 1 student' });
    expect(document.querySelector(`[row-id="${uid(102)}"]`)).toBeNull();
    fireEvent.click(fold);
    await waitFor(() => {
      expect(cellOf(uid(102), 'result')?.textContent).toBe(en.journal.grid.exemptResult);
    });
    expect(cellOf(uid(102), `${uid(61)}:a`)?.querySelector('[data-exempt]')?.textContent).toBe('5');
  });

  // Task 8.6 (07, Transfers; edge/calculation; edge/students-classes-groups, a week late).
  it('marks carried-in figures, labels the folded results at leaving and "left the subject", and shows an optional cell', async () => {
    open({
      ...GRID,
      students: [
        student(1, 'Zokirov', {
          carriedIn: [
            { journalId: uid(3), unitName: '7 Cambridge', from: '2026-09-01', until: '2026-10-18' },
          ],
          cells: [
            {
              ...cell(null),
              marker: { kind: 'optional', until: '2026-11-02T19:00:00.000Z' },
            },
            cell(2, [], null),
            cell(1),
          ],
        }),
        student(2, 'Abdullayev', { folded: true, number: null, atLeaving: '2026-10-20' }),
        student(3, 'Bakirova', { folded: true, number: null, leftSubjectOn: '2026-10-09' }),
      ],
    });
    const carried = await waitFor(() => {
      const found = cellOf(uid(101), 'result')?.querySelector('[data-carried-in]');
      expect(found).toBeTruthy();
      return found;
    });
    expect(carried?.textContent).toBe(en.journal.grid.carriedIn);
    expect(carried?.getAttribute('title')).toBe(
      'Also counted from: 7 Cambridge (1 September – 18 October)',
    );
    const optional = cellOf(uid(101), `${uid(60)}:a`)?.querySelector('[data-marker="optional"]');
    expect(optional?.getAttribute('aria-label')).toBe('Optional until 2 Nov 2026, 18:59');
    fireEvent.click(await screen.findByRole('button', { name: 'Left or moved: 2 students' }));
    await waitFor(() => {
      expect(cellOf(uid(102), 'name')?.querySelector('[data-at-leaving]')?.textContent).toBe(
        'Result at leaving (20 October)',
      );
    });
    expect(cellOf(uid(103), 'name')?.querySelector('[data-left-subject]')?.textContent).toBe(
      'Left the subject on 9 October',
    );
    // A student whose figures come from this journal alone has no marker.
    expect(cellOf(uid(102), 'result')?.querySelector('[data-carried-in]')).toBeNull();
  });

  it('finds a student by any apostrophe', async () => {
    open(GRID, `/journal/${JOURNAL}?q=O'ktamov`);
    await waitFor(() => {
      expect(cellOf(uid(102), 'name')).not.toBeNull();
    });
    expect(cellOf(uid(101), 'name')).toBeNull();
  });

  it('finds a student typed in Cyrillic', async () => {
    open(GRID, `/journal/${JOURNAL}?q=${encodeURIComponent('Зокиров')}`);
    await waitFor(() => {
      expect(cellOf(uid(101), 'name')).not.toBeNull();
    });
    expect(cellOf(uid(102), 'name')).toBeNull();
  });

  it('labels the month result without the rating exam in a rating subject', async () => {
    open(
      { ...GRID, journal: { ...GRID.journal, ratingExam: true } },
      `/journal/${JOURNAL}?month=2026-10`,
    );
    await waitFor(() => {
      expect(
        document.querySelector('[col-id="result"] [aria-label], [col-id="result"]'),
      ).not.toBeNull();
    });
    const headers = [...document.querySelectorAll('.ag-header-cell')].map((one) =>
      (one.textContent ?? '').trim(),
    );
    expect(headers).toContain(en.journal.grid.monthResult);
    expect(headers).not.toContain(en.journal.grid.ratingExam);
  });

  // Task 11.61 (`07`, Comments-only journals): one column per lesson holding the note, no
  // marks, no legend of weights.
  it('draws a comments-only journal as the notes of each lesson, with its legend line', async () => {
    const grid = structuredClone(GRID);
    Object.assign(grid.journal, { attendanceOnly: true, commentsOnly: true });
    for (const lesson of grid.lessons) Object.assign(lesson, { works: [] });
    const [first] = grid.students;
    const [lesson] = grid.lessons;
    if (first === undefined || lesson === undefined) throw new Error('The grid has a row.');
    for (const student of grid.students) {
      Object.assign(student, {
        cells: student.cells.map((cell) => ({ ...cell, mark: null, works: [] })),
      });
    }
    Object.assign(first, {
      comments: [
        {
          id: uid(95),
          target: 'note',
          studentId: first.id,
          lessonId: lesson.id,
          workId: null,
          body: 'Read the poem aloud',
          visibility: 'parents',
          version: 1,
          changedBy: 'Karimova Aziza',
          changedAt: '2026-10-27T09:00:00.000Z',
          resolution: null,
        },
      ],
    });
    open(grid);
    await waitFor(() => {
      expect(cellOf(first.id, `${lesson.id}:a`)?.textContent).toBe('Read the poem aloud');
    });
    const legend = document.querySelector('[data-journal-legend]');
    expect(legend?.textContent).toContain(en.journal.legend.commentsOnly);
    expect(legend?.querySelector('[data-quarter-weights]')).toBeNull();
  });

  it('shows the legend with the weights and "changed on"', async () => {
    open(GRID);
    const legend = await waitFor(() => {
      const found = document.querySelector('[data-journal-legend]');
      expect(found).not.toBeNull();
      return found;
    });
    expect(legend?.querySelector('[data-quarter-weights]')?.textContent).toBe(
      'Quarter result: attendance 20 · classwork 40 · homework 40 (changed on 21 October 2026)',
    );
  });

  // The owner's spec change of 10 November 2026 (`05`, Grades 0 and 1): a journal of grade 1 of a
  // rating subject has no rating exam; its legend names the subject's distribution without it.
  it.each([
    [
      'a grade 1 journal',
      false,
      'Quarter result: attendance 20 · classwork 30 · homework 30; no rating exam in grades 0 and 1, the other weights scaled up (changed on 21 October 2026)',
    ],
    [
      'a grade 2 journal',
      true,
      'Quarter result: attendance 20 · classwork 30 · homework 30 · rating exam 20 (changed on 21 October 2026)',
    ],
  ] as const)(
    'names the rating exam in the legend of %s of a rating subject as it counts',
    async (_which, ratingExam, text) => {
      open({
        ...GRID,
        journal: { ...GRID.journal, ratingExam },
        legend: {
          ...GRID.legend,
          quarterly: { attendance: 20, classwork: 30, homework: 30, ratingExam: 20 },
        },
      });
      await waitFor(() => {
        expect(
          document.querySelector('[data-journal-legend] [data-quarter-weights]')?.textContent,
        ).toBe(text);
      });
    },
  );

  // Task 11.47: under the title, the Tutor of now in the grid (asked by the journal), the Tutor at
  // the lesson shown in lesson mode (asked by the lesson; approval correction 1).
  it('shows the Tutor and their phone under the title, by the journal in the grid and by the lesson in lesson mode', async () => {
    const calls = open(GRID);
    const line = await waitFor(() => {
      const found = document.querySelector('[data-journal-header] [data-tutor-contact]');
      expect(found).not.toBeNull();
      return found;
    });
    expect(line?.textContent).toBe('Tutor: Aziza Karimova · +998 90 123 45 67');
    expect(line?.querySelector('a')?.getAttribute('href')).toBe('tel:+998901234567');
    expect(calls.filter((one) => one.route === CONTACTS).map((one) => one.query)).toEqual([
      `?journalId=${JOURNAL}`,
    ]);
    cleanup();
    const inLesson = open(GRID, `/journal/${JOURNAL}?mode=lesson&date=2026-10-19`);
    await waitFor(() => {
      expect(document.querySelector('[data-journal-header] [data-tutor-contact]')).not.toBeNull();
    });
    // Asked by the lesson shown from the first read, never first by the journal.
    expect(inLesson.filter((one) => one.route === CONTACTS).map((one) => one.query)).toEqual([
      `?lessonId=${uid(61)}`,
    ]);
  });

  it('shows lesson mode for the lesson of the date asked', async () => {
    open(GRID, `/journal/${JOURNAL}?mode=lesson&date=2026-10-19`);
    const section = await waitFor(() => {
      const found = document.querySelector(`[data-lesson-mode="${uid(61)}"]`);
      expect(found).not.toBeNull();
      return found;
    });
    // Task 11.38 (requirement changed): the mark in words. The name is one text, surname then
    // name, that wraps only where the row is too narrow (owner, 2 December 2026).
    // Task 11.44 (requirement changed): the row starts with the student's number and photo (the
    // initials without one).
    expect(section?.querySelector(`[data-student="${uid(101)}"]`)?.textContent).toBe(
      `1AZZokirov Ali${en.journal.lessonMode.marks.late}`,
    );
    expect(
      section?.querySelector(`[data-student="${uid(101)}"] [data-student-name]`)?.textContent,
    ).toBe('Zokirov Ali');
  });

  // Spec change of 18 November 2026: the short labels follow the language (`07`, Layout).
  // Each short label shows its full word on hover (review of #351). Task 11.17: no lesson score.
  it.each([
    ['en', 'CTestof 30', 'Att', 'Attendance'],
    ['ru', 'КTestиз 30', 'Пос', 'Посещаемость'],
    ['uz', 'STestSoni 30', 'Dav', 'Davomat'],
  ] as const)(
    'heads the columns in %s: the work and its total, attendance, and no lesson score',
    async (language, work, attendance, attendanceWord) => {
      open(GRID, `/journal/${JOURNAL}`, 'principal', language);
      await waitFor(() => {
        expect(
          document.querySelector(`.ag-header-cell[col-id="${uid(60)}:${uid(70)}"]`),
        ).not.toBeNull();
      });
      expect(
        document
          .querySelector(`.ag-header-cell[col-id="${uid(60)}:${uid(70)}"]`)
          ?.textContent?.trim(),
      ).toBe(work);
      const header = (col: string) =>
        document
          .querySelector(
            `.ag-header-cell[col-id="${uid(60)}:${col}"] .ag-header-cell-text, .ag-header-cell[col-id="${uid(60)}:${col}"]`,
          )
          ?.textContent?.trim() ?? '';
      expect(header('a').startsWith(attendance)).toBe(true);
      expect(document.querySelector(`.ag-header-cell[col-id="${uid(60)}:avg"]`)).toBeNull();
      // The short label itself carries its full word as the hover text.
      const hover = (col: string, short: string) =>
        [...document.querySelectorAll(`.ag-header-cell[col-id="${uid(60)}:${col}"] span[title]`)]
          .find((one) => one.textContent === short)
          ?.getAttribute('title');
      expect(hover('a', attendance)).toBe(attendanceWord);
    },
  );

  it('filters the students who left, and those with an empty cell', async () => {
    open(GRID, `/journal/${JOURNAL}?filter=left`);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Left or moved: 1 student' })).toBeDefined();
    });
    expect(cellOf(uid(101), 'name')).toBeNull();
    expect(cellOf(uid(102), 'name')).toBeNull();
  });

  it('keeps only the students with an empty cell in a held lesson', async () => {
    open(GRID, `/journal/${JOURNAL}?filter=empty`);
    // Oʻktamov has no mark on the held lessons; Zokirov has every mark and number.
    await waitFor(() => {
      expect(cellOf(uid(102), 'name')).not.toBeNull();
    });
    expect(cellOf(uid(101), 'name')).toBeNull();
  });

  it('says so when the quarter has no lessons yet', async () => {
    open({ ...GRID, lessons: [], students: [], bottom: null });
    await screen.findByText(en.journal.page.noLessons);
  });

  it('opens the grid over the whole window and closes it with Esc or its button (owner, 27 October 2026)', async () => {
    open(GRID);
    fireEvent.click(await screen.findByRole('button', { name: en.journal.page.fullScreen }));
    await waitFor(() => {
      expect(
        document.querySelector('[data-journal-full-screen] [data-journal-grid]'),
      ).not.toBeNull();
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(document.querySelector('[data-journal-full-screen]')).toBeNull();
    });
    expect(document.querySelector('[data-journal-grid]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: en.journal.page.fullScreen }));
    fireEvent.click(await screen.findByRole('button', { name: en.journal.page.exitFullScreen }));
    await waitFor(() => {
      expect(document.querySelector('[data-journal-full-screen]')).toBeNull();
    });
  });

  it('draws the full screen button right above the grid, in its panel (owner, 13 November 2026)', async () => {
    open(GRID);
    const button = await screen.findByRole('button', { name: en.journal.page.fullScreen });
    const panel = button.closest('[data-journal-grid-panel]');
    expect(panel).not.toBeNull();
    expect(panel?.querySelector('[data-journal-grid]')).not.toBeNull();
    // Not among the selectors of the journal's header panel.
    expect(document.querySelector('[data-journal-header]')?.parentElement?.contains(button)).toBe(
      false,
    );
  });

  it('opens over the whole window from the address and drops it from the address on Esc (owner, 13 November 2026)', async () => {
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'principal', branchId: NORTH.id }] })),
      [GRID_ROUTE]: () => json(GRID),
      'GET /api/journal/journals': () => json(LIST),
    });
    const shell = renderApp(`/journal/${JOURNAL}?view=full`, 'en');
    await waitFor(() => {
      expect(
        document.querySelector('[data-journal-full-screen] [data-journal-grid]'),
      ).not.toBeNull();
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(document.querySelector('[data-journal-full-screen]')).toBeNull();
    });
    await waitFor(() => {
      expect(shell.router.state.location.search).toEqual({});
    });
  });

  it('opens lesson mode, not full screen, when the address asks for both', async () => {
    open(GRID, `/journal/${JOURNAL}?view=full&mode=lesson`);
    await screen.findByRole('radio', { name: en.journal.page.lessonMode, checked: true });
    expect(document.querySelector('[data-journal-full-screen]')).toBeNull();
  });

  it('hides the columns the person unticks and keeps them hidden on the next visit (owner, 27 October 2026)', async () => {
    const header = (colId: string) => document.querySelector(`.ag-header-cell[col-id="${colId}"]`);
    try {
      open(GRID);
      await waitFor(() => {
        expect(header('grade')).not.toBeNull();
      });
      expect(header('uid')).not.toBeNull();
      fireEvent.click(screen.getByRole('button', { name: en.list.columns }));
      const grade = await screen.findByRole('menuitemcheckbox', {
        name: en.journal.page.columnNames.grade,
      });
      expect(grade.getAttribute('aria-checked')).toBe('true');
      fireEvent.click(grade);
      fireEvent.click(
        screen.getByRole('menuitemcheckbox', { name: en.journal.page.columnNames.uid }),
      );
      await waitFor(() => {
        expect(header('grade')).toBeNull();
      });
      expect(header('uid')).toBeNull();
      expect(header('result')).not.toBeNull();
      expect(window.localStorage.getItem('sodiq.list.journal.hidden')).toBe('["grade","uid"]');

      // Another visit reads the choice back.
      cleanup();
      open(GRID);
      await waitFor(() => {
        expect(header('result')).not.toBeNull();
      });
      expect(header('grade')).toBeNull();
      expect(header('uid')).toBeNull();
    } finally {
      window.localStorage.removeItem('sodiq.list.journal.hidden');
    }
  });

  it('shows only the photo of the hideable columns in a browser with no choice, and keeps a changed choice (task 10.7)', async () => {
    // Build plan 10.7 (2): "UID, attendance, classwork and homework averages, rating exam,
    // result, grade hidden; name, number and lessons always shown". A rating subject with no
    // month chosen draws the rating exam column too.
    window.localStorage.removeItem('sodiq.list.journal.hidden');
    const header = (colId: string) => document.querySelector(`.ag-header-cell[col-id="${colId}"]`);
    const RATED = { ...GRID, journal: { ...GRID.journal, ratingExam: true } };
    open(RATED);
    await waitFor(() => {
      expect(header('photo')).not.toBeNull();
    });
    expect(header('name')).not.toBeNull();
    expect(header(`${uid(60)}:a`)).not.toBeNull();
    for (const hidden of [
      'uid',
      'attendance',
      'classwork',
      'homework',
      'ratingExam',
      'result',
      'grade',
    ]) {
      expect(header(hidden), hidden).toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: en.list.columns }));
    for (const [name, checked] of [
      [en.journal.page.columnNames.photo, 'true'],
      // Each hidden column is offered unticked, so it is drawn and hidden, not missing.
      [en.journal.page.columnNames.uid, 'false'],
      [en.journal.page.columnNames.attendance, 'false'],
      [en.journal.page.columnNames.classwork, 'false'],
      [en.journal.page.columnNames.homework, 'false'],
      [en.journal.page.columnNames.ratingExam, 'false'],
      [en.journal.page.columnNames.result, 'false'],
      [en.journal.page.columnNames.grade, 'false'],
    ] as const) {
      expect(
        (await screen.findByRole('menuitemcheckbox', { name })).getAttribute('aria-checked'),
      ).toBe(checked);
    }
    fireEvent.click(
      screen.getByRole('menuitemcheckbox', { name: en.journal.page.columnNames.uid }),
    );
    await waitFor(() => {
      expect(header('uid')).not.toBeNull();
    });

    // A reload keeps the changed choice: the UID shown, the rest still hidden.
    cleanup();
    open(RATED);
    await waitFor(() => {
      expect(header('uid')).not.toBeNull();
    });
    expect(header('grade')).toBeNull();
    expect(header('ratingExam')).toBeNull();
  });

  it.each([
    ['en', 'C', 'H', 'Classwork', 'Homework'],
    ['uz', 'S', 'U', 'Sinf ishi', 'Uyga vazifa'],
    ['ru', 'К', 'Д', 'Классная работа', 'Домашнее задание'],
  ] as const)(
    'tags a classwork and a homework with the letter of their kind in %s (07, Layout; task 10.7)',
    async (language, classLetter, homeLetter, classWord, homeWord) => {
      const lesson = GRID.lessons[0];
      const classwork = lesson?.works[0];
      if (lesson === undefined || classwork === undefined) throw new Error('the fixture changed');
      const homework = {
        ...classwork,
        id: uid(72),
        planWorkId: uid(73),
        kind: 'homework' as const,
        title: 'Reading',
      };
      open(
        {
          ...GRID,
          lessons: [{ ...lesson, works: [classwork, homework] }, ...GRID.lessons.slice(1)],
        },
        `/journal/${JOURNAL}`,
        'principal',
        language,
      );
      const headerOf = (workId: string) =>
        document.querySelector(`.ag-header-cell[col-id="${uid(60)}:${workId}"]`);
      await waitFor(() => {
        expect(headerOf(uid(72))).not.toBeNull();
      });
      for (const [workId, letter, word, title] of [
        [uid(70), classLetter, classWord, 'Test'],
        [uid(72), homeLetter, homeWord, 'Reading'],
      ] as const) {
        const tag = headerOf(workId)?.querySelector('[data-work-kind]');
        expect(tag?.textContent).toBe(letter);
        // The full word on hover; the column's accessible name says it in full with the title.
        expect(tag?.getAttribute('title')).toBe(word);
        expect(tag?.getAttribute('aria-hidden')).toBe('true');
        expect(headerOf(workId)?.querySelector('[aria-label]')?.getAttribute('aria-label')).toBe(
          `${word}: ${title}`,
        );
      }
    },
  );

  it('brings the grid into view once when the journal opens (owner, 27 October 2026)', async () => {
    const scrolled: Element[] = [];
    const scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: scrollIntoView,
      configurable: true,
    });
    try {
      open(GRID);
      await waitFor(() => {
        expect(document.querySelector('[data-journal-grid]')).not.toBeNull();
      });
      await waitFor(() => {
        expect(scrolled.some((one) => one.querySelector('[data-journal-grid]') !== null)).toBe(
          true,
        );
      });
      const panelScrolls = () =>
        scrolled.filter((one) => one.querySelector('[data-journal-grid]') !== null).length;
      expect(panelScrolls()).toBe(1);
      // Full screen and back is the same journal: the page is not moved again.
      fireEvent.click(screen.getByRole('button', { name: en.journal.page.fullScreen }));
      fireEvent.click(await screen.findByRole('button', { name: en.journal.page.exitFullScreen }));
      expect(panelScrolls()).toBe(1);
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('shows each student’s photo, larger when pressed, and the initials without one (owner, 28 October 2026)', async () => {
    const PIXEL = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==',
      ),
      (char) => char.charCodeAt(0),
    );
    const [first, second] = GRID.students;
    if (first === undefined || second === undefined) throw new Error('two students');
    const calls = fakeApi({
      'GET /api/auth/session': () =>
        json(
          sessionOf({ language: 'en', assignments: [{ role: 'principal', branchId: NORTH.id }] }),
        ),
      [GRID_ROUTE]: () =>
        json({
          ...GRID,
          students: GRID.students.map((one) =>
            one.id === first.id ? { ...one, photoId: uid(950) } : one,
          ),
        }),
      'GET /api/journal/journals': () => json(LIST),
      [`GET /api/people/students/${first.id}/photo`]: () =>
        new Response(new Blob([PIXEL], { type: 'image/png' }), {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        }),
    });
    renderApp(`/journal/${JOURNAL}`, 'en');
    const photoOf = (id: string) =>
      document.querySelector(`[row-id="${id}"] [col-id="photo"] [data-student-photo]`);
    await waitFor(() => {
      expect(photoOf(first.id)?.querySelector('img')?.getAttribute('src')).toMatch(
        /^data:image\/png;base64,/,
      );
    });
    // No photo: the initials, nothing to open, and no call for it.
    expect(photoOf(second.id)?.querySelector('img')).toBeNull();
    expect(photoOf(second.id)?.textContent).toBe(
      `${second.firstName.slice(0, 1)}${second.lastName.slice(0, 1)}`.toUpperCase(),
    );
    expect(calls.filter((call) => call.route.endsWith('/photo')).map((call) => call.route)).toEqual(
      [`GET /api/people/students/${first.id}/photo`],
    );
    // Pressed: the same photo, larger, in a dialog named by the student.
    fireEvent.click(
      screen.getByRole('button', {
        name: en.journal.grid.photoOpen.replace('{{name}}', `${first.lastName} ${first.firstName}`),
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: `${first.lastName} ${first.firstName}`,
    });
    await waitFor(() => {
      expect(dialog.querySelector('[data-student-photo-large]')?.getAttribute('src')).toMatch(
        /^data:image\/png;base64,/,
      );
    });
    // Shown by default, and in the column chooser like the other columns.
    fireEvent.click(screen.getByRole('button', { name: en.journal.entry.close }));
    fireEvent.click(screen.getByRole('button', { name: en.list.columns }));
    const photoChoice = await screen.findByRole('menuitemcheckbox', {
      name: en.journal.page.columnNames.photo,
    });
    expect(photoChoice.getAttribute('aria-checked')).toBe('true');
  });

  it('shows the outline while the journal loads', async () => {
    open('pending');
    await screen.findByRole('heading', { name: en.journal.sheet });
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(document.querySelector('[data-journal-grid]')).toBeNull();
  });

  it('names a cancelled lesson\'s reason in its header (07, Layout: "grey with the reason")', async () => {
    open(GRID);
    await waitFor(() => {
      const headers = [...document.querySelectorAll('.ag-header-group-cell')].map((one) =>
        (one.textContent ?? '').trim(),
      );
      expect(headers.some((one) => one.endsWith('Cancelled: School trip'))).toBe(true);
    });
    expect(cellOf(uid(101), `${uid(62)}:a`)?.className).toContain('bg-muted');
  });

  it('offers the years and opens the Journals page of another one', async () => {
    open(GRID);
    const year = await screen.findByRole('combobox', { name: en.journal.page.year });
    fireEvent.change(year, { target: { value: uid(41) } });
    await screen.findByRole('heading', { name: en.journal.page.title });
  });

  it('shows the refusal of a journal outside the role', async () => {
    open(null);
    await screen.findByText(en.errors.journal_scope);
  });

  it('shows the attendance columns only to an attendance reader', async () => {
    open({
      ...GRID,
      shape: 'attendance',
      lessons: GRID.lessons.map((one) => ({ ...one, works: [] })),
      students: GRID.students.map((one) => ({
        ...one,
        cells: one.cells.map((c) => ({ ...c, works: [], score: null })),
        quarter: {
          attendance: 75,
          classwork: null,
          homework: null,
          ratingExam: null,
          result: null,
        },
      })),
    });
    await waitFor(() => {
      expect(cellOf(uid(101), 'attendance')?.textContent).toBe('75');
    });
    expect(cellOf(uid(101), 'result')).toBeNull();
    expect(cellOf(uid(101), `${uid(60)}:${uid(70)}`)).toBeNull();
    expect(rowCells(uid(101)).length).toBeGreaterThan(0);
  });
});

describe('the Journals page', () => {
  // Owner, 4 December 2026: classes and groups in one list, no tabs ("It is confusing the teachers").
  it('lists the journals of classes and groups together, with no tabs', async () => {
    open(GRID, '/journal');
    await screen.findByRole('heading', { name: en.journal.page.title });
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
    });
    const units = [...document.querySelectorAll('tbody tr')].map(
      (row) => row.querySelector('td')?.textContent,
    );
    expect(units).toEqual(['7 Oxford', '7-E-1']);
    expect(screen.queryByRole('radiogroup', { name: en.journal.page.show })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Groups' })).toBeNull();
    expect(
      screen.getByRole('columnheader', { name: new RegExp(en.journal.page.unit) }),
    ).toBeTruthy();
  });

  // Owner, 4 December 2026: "Filters should be hidden by default".
  it('keeps the filters folded behind the Filters button until it is pressed', async () => {
    open(GRID, '/journal');
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
    });
    expect(screen.queryByRole('combobox', { name: en.journal.page.subject })).toBeNull();
    const button = screen.getByRole('button', { name: en.list.filters });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(screen.getByRole('combobox', { name: en.journal.page.subject })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: en.journal.page.teacherFilter })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: en.journal.page.class })).toBeTruthy();
  });

  // Owner, 4 December 2026: a teacher is not offered the unlock requests for now.
  it('offers the unlock requests to an Academic Vice Principal, not to a teacher', async () => {
    const related = () =>
      within(screen.getByRole('navigation', { name: en.layout.relatedPages }))
        .getAllByRole('link')
        .map((link) => link.textContent);
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'academic_vice_principal', branchId: NORTH.id }] })),
      'GET /api/journal/journals': () => json(LIST),
    });
    renderApp('/journal', 'en');
    await waitFor(() => {
      expect(related()).toContain(en.journal.unlocks.title);
    });
    cleanup();
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'teacher', branchId: NORTH.id }] })),
      'GET /api/journal/journals': () => json(LIST),
    });
    renderApp('/journal', 'en');
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
    });
    expect(screen.queryByRole('link', { name: en.journal.unlocks.title })).toBeNull();
  });
});

// 07, Opening a journal: "Opened any other way, it scrolls to the lesson closest to today".
describe('the lesson closest to a date', () => {
  const at = (date: string) =>
    ({ ...GRID.lessons[0], id: date, date }) as JournalGrid['lessons'][number];
  const lessons = [at('2026-10-12'), at('2026-10-19'), at('2026-10-26')];

  it('takes the nearest by days, before or after', () => {
    expect(lessonNearest(lessons, '2026-10-20')?.date).toBe('2026-10-19');
    expect(lessonNearest(lessons, '2026-10-24')?.date).toBe('2026-10-26');
    expect(lessonNearest(lessons, '2026-11-30')?.date).toBe('2026-10-26');
    expect(lessonNearest(lessons, '2026-09-01')?.date).toBe('2026-10-12');
  });

  it('takes the later one on a tie, and the date itself when it has a lesson', () => {
    expect(lessonNearest(lessons, '2026-10-19')?.date).toBe('2026-10-19');
    expect(lessonNearest([at('2026-10-12'), at('2026-10-14')], '2026-10-13')?.date).toBe(
      '2026-10-14',
    );
    expect(lessonNearest([], '2026-10-13')).toBeNull();
  });
});

describe('the Journals page filters', () => {
  it('lists the journals of another year', async () => {
    const calls = open(GRID, '/journal');
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
    });
    fireEvent.change(screen.getByRole('combobox', { name: en.journal.page.year }), {
      target: { value: uid(41) },
    });
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.route === 'GET /api/journal/journals' && call.query === `?yearId=${uid(41)}`,
        ),
      ).toBe(true);
    });
  });
});

// Owner, 28 November 2026: the Journals page filtered by a teacher or a class, and a teacher's
// name leading to their journals. All names are invented.
describe('the Journals page by teacher and class', () => {
  type ListRow = JournalList['journals'][number];
  const KARIMOVA = { id: uid(50), name: 'Karimova Aziza' };
  const USMONOV = { id: uid(51), name: 'Usmonov Jamshid' };
  const NAZAROVA = { id: uid(52), name: 'Nazarova Dildora' };
  const OXFORD = { id: uid(20), name: '7 Oxford' };
  const CAMBRIDGE = { id: uid(21), name: '7 Cambridge' };
  const LOTUS = { id: uid(23), name: '8 Lotus' };
  const PHYSICS = {
    id: uid(11),
    names: { uz: 'Fizika', ru: 'Физика', en: 'Physics' },
    colour: 'green' as const,
  };
  const classRow = (
    id: string,
    unit: { id: string; name: string },
    subject: ListRow['subject'],
    teachers: ListRow['teachers'],
  ): ListRow => ({ id, unit: { kind: 'class', ...unit, classes: [unit] }, subject, teachers });
  const groupRow = (
    id: string,
    unit: { id: string; name: string },
    classes: { id: string; name: string }[],
    teachers: ListRow['teachers'],
  ): ListRow => ({ id, unit: { kind: 'group', ...unit, classes }, subject: SUBJECT, teachers });
  const BY_TEACHER: JournalList = {
    ...LIST,
    journals: [
      classRow(uid(201), OXFORD, SUBJECT, [KARIMOVA]),
      classRow(uid(202), CAMBRIDGE, SUBJECT, [USMONOV]),
      classRow(uid(203), CAMBRIDGE, PHYSICS, [KARIMOVA, USMONOV]),
      groupRow(uid(204), { id: uid(304), name: '7-E-1' }, [CAMBRIDGE, OXFORD], [USMONOV]),
      groupRow(uid(205), { id: uid(305), name: '7-E-2' }, [OXFORD], [KARIMOVA]),
      groupRow(uid(206), { id: uid(306), name: '8-E-1' }, [LOTUS], [NAZAROVA]),
    ],
  };

  const openList = (path: string, list: JournalList = BY_TEACHER) => {
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'principal', branchId: NORTH.id }] })),
      [GRID_ROUTE]: () => json(GRID),
      'GET /api/journal/journals': () => json(list),
    });
    return renderApp(path, 'en');
  };

  /** The journals drawn, as "unit · subject · teachers". */
  const drawn = () =>
    [...document.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')]
        .map((cell) => cell.textContent ?? '')
        .filter((text) => text !== '')
        .join(' · '),
    );
  const filter = (name: string) =>
    within(screen.getByRole('main')).getByRole<HTMLSelectElement>('combobox', { name });
  const optionsOf = (name: string) => [...filter(name).options].map((one) => one.text);
  const address = (f: Record<string, string>) => encodeURIComponent(JSON.stringify(f));
  /** The filters are folded behind their button (owner, 4 December 2026): open them. */
  const openFilters = () => {
    const button = within(screen.getByRole('main')).getByRole('button', {
      name: new RegExp(`^${en.list.filters}`),
    });
    if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button);
  };
  /** Every journal of `BY_TEACHER`, classes and groups in one list. */
  const ALL = [
    '7 Oxford · Mathematics · Karimova Aziza',
    '7 Cambridge · Mathematics · Usmonov Jamshid',
    '7 Cambridge · Physics · Karimova Aziza, Usmonov Jamshid',
    '7-E-1 · Mathematics · Usmonov Jamshid',
    '7-E-2 · Mathematics · Karimova Aziza',
    '8-E-1 · Mathematics · Nazarova Dildora',
  ];

  it('names the teachers of each journal and filters by a teacher of a class or a group', async () => {
    const { router } = openList('/journal');
    await waitFor(() => {
      expect(drawn()).toEqual(ALL);
    });
    openFilters();
    // Every teacher of the year, those of the groups included.
    expect(optionsOf(en.journal.page.teacherFilter)).toEqual([
      en.list.all,
      'Karimova Aziza',
      'Nazarova Dildora',
      'Usmonov Jamshid',
    ]);
    fireEvent.change(filter(en.journal.page.teacherFilter), { target: { value: KARIMOVA.id } });
    await waitFor(() => {
      expect(drawn()).toEqual([
        '7 Oxford · Mathematics · Karimova Aziza',
        '7 Cambridge · Physics · Karimova Aziza, Usmonov Jamshid',
        '7-E-2 · Mathematics · Karimova Aziza',
      ]);
    });
    expect(router.state.location.search).toEqual({ f: { teacher: KARIMOVA.id } });
  });

  it('reads the teacher from the address, and an old address with a tab opens the one list', async () => {
    openList(`/journal?f=${address({ teacher: NAZAROVA.id })}`);
    await waitFor(() => {
      expect(drawn()).toEqual(['8-E-1 · Mathematics · Nazarova Dildora']);
    });
    // The filter in use is counted on the folded button.
    expect(
      screen.getByRole('button', { name: en.list.filtersInUse.replace('{{n}}', '1') }),
    ).toBeTruthy();
    openFilters();
    expect(filter(en.journal.page.teacherFilter).value).toBe(NAZAROVA.id);
    cleanup();
    openList('/journal?tab=group');
    await waitFor(() => {
      expect(drawn()).toEqual(ALL);
    });
  });

  it('shows My journals and My class in one tap for a teacher who is a Tutor (owner, 3 December 2026)', async () => {
    const { router } = openList('/journal', {
      ...BY_TEACHER,
      own: { teacherId: USMONOV.id, classIds: [OXFORD.id] },
    });
    const show = await screen.findByRole('radiogroup', { name: en.journal.page.show });
    const choice = (name: string) => within(show).getByRole<HTMLInputElement>('radio', { name });
    expect(
      within(show)
        .getAllByRole('radio')
        .map((one) => one.closest('label')?.textContent),
    ).toEqual([en.journal.page.allJournals, en.journal.page.myJournals, en.journal.page.myClass]);
    expect(choice(en.journal.page.allJournals).checked).toBe(true);
    fireEvent.click(choice(en.journal.page.myJournals));
    await waitFor(() => {
      expect(drawn()).toEqual([
        '7 Cambridge · Mathematics · Usmonov Jamshid',
        '7 Cambridge · Physics · Karimova Aziza, Usmonov Jamshid',
        '7-E-1 · Mathematics · Usmonov Jamshid',
      ]);
    });
    expect(router.state.location.search).toEqual({ f: { teacher: USMONOV.id } });
    // My class takes the teacher away: every journal of the class, whoever teaches it, the
    // groups that draw from it included.
    fireEvent.click(choice(en.journal.page.myClass));
    await waitFor(() => {
      expect(drawn()).toEqual([
        '7 Oxford · Mathematics · Karimova Aziza',
        '7-E-1 · Mathematics · Usmonov Jamshid',
        '7-E-2 · Mathematics · Karimova Aziza',
      ]);
    });
    expect(router.state.location.search).toEqual({ f: { class: OXFORD.id } });
    openFilters();
    expect(filter(en.journal.page.class).value).toBe(OXFORD.id);
    fireEvent.click(choice(en.journal.page.allJournals));
    await waitFor(() => {
      expect(drawn()).toHaveLength(6);
    });
    expect(router.state.location.search).toEqual({});
  });

  it('offers no My journals or My class to a reader with neither', async () => {
    openList('/journal');
    await waitFor(() => {
      expect(drawn()).toHaveLength(6);
    });
    expect(screen.queryByRole('radiogroup', { name: en.journal.page.show })).toBeNull();
  });

  // Owner, 4 December 2026: "Barcha jurnallar should appear only when there are journals of
  // other teachers"; a teacher who sees only their own journals needs no choice.
  it('offers no All journals or My journals to a teacher whose list holds only their own', async () => {
    openList('/journal', {
      ...BY_TEACHER,
      own: { teacherId: KARIMOVA.id, classIds: [] },
      journals: BY_TEACHER.journals.filter((row) =>
        row.teachers.some((one) => one.id === KARIMOVA.id),
      ),
    });
    await waitFor(() => {
      expect(drawn()).toHaveLength(3);
    });
    expect(screen.queryByRole('radiogroup', { name: en.journal.page.show })).toBeNull();
  });

  it('filters by a class: its journals and those of the groups that draw from it', async () => {
    const { router } = openList('/journal');
    await waitFor(() => {
      expect(drawn()).toHaveLength(6);
    });
    openFilters();
    // The classes of the classes' journals and those the groups draw from.
    expect(optionsOf(en.journal.page.class)).toEqual([
      en.list.all,
      '7 Cambridge',
      '7 Oxford',
      '8 Lotus',
    ]);
    fireEvent.change(filter(en.journal.page.class), { target: { value: CAMBRIDGE.id } });
    await waitFor(() => {
      expect(drawn()).toEqual([
        '7 Cambridge · Mathematics · Usmonov Jamshid',
        '7 Cambridge · Physics · Karimova Aziza, Usmonov Jamshid',
        '7-E-1 · Mathematics · Usmonov Jamshid',
      ]);
    });
    expect(router.state.location.search).toMatchObject({ f: { class: CAMBRIDGE.id } });
  });

  it("links the teacher's name in a journal's header to their journals of the journal's year", async () => {
    const { router } = openList(`/journal/${JOURNAL}`, LIST);
    const link = await waitFor(() => {
      const found = document.querySelector<HTMLAnchorElement>('[data-journal-teacher] a');
      if (found === null) throw new Error('The link.');
      return found;
    });
    expect(link.textContent).toBe('Karimova Aziza');
    expect(link.className).toContain('text-link');
    const search = { year: GRID.journal.year.id, f: { teacher: KARIMOVA.id } };
    expect(link.getAttribute('href')).toBe(router.buildLocation({ to: '/journal', search }).href);
    fireEvent.click(link);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/journal');
    });
    expect(router.state.location.search).toEqual(search);
    // The journals of the teacher only: the group 7-E-1 is another teacher's.
    await waitFor(() => {
      expect(drawn()).toEqual(['7 Oxford · Mathematics · Karimova Aziza']);
    });
    openFilters();
    expect(filter(en.journal.page.teacherFilter).value).toBe(KARIMOVA.id);
  });
});

// Task 8.9, pull request #227 (07: "Export to Excel and PDF, and print, for a month or a
// quarter"): the journal's files for the period shown.
describe('the export of a journal', () => {
  const sent = (calls: { route: string; body: unknown }[]) =>
    calls
      .filter((one) => one.route === `POST /api/journal/journals/${JOURNAL}/export`)
      .map((one) => one.body);

  const xlsx = () =>
    new Response(new Blob(['xlsx']), {
      headers: { 'Content-Disposition': 'attachment; filename="journal-1.xlsx"' },
    });

  it('sends the quarter, and the month on screen, for Excel and the PDF', async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:file');
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    try {
      const calls = fakeApi({
        'GET /api/auth/session': () =>
          json(
            sessionOf({
              language: 'en',
              assignments: [{ role: 'principal', branchId: NORTH.id }],
            }),
          ),
        [GRID_ROUTE]: () => json(GRID),
        'GET /api/journal/journals': () => json(LIST),
        [`POST /api/journal/journals/${JOURNAL}/export`]: xlsx,
      });
      renderApp(`/journal/${JOURNAL}?month=2026-10`, 'en');
      (await screen.findByRole('button', { name: en.timetable.views.excel })).click();
      await waitFor(() => {
        expect(sent(calls)).toHaveLength(1);
      });
      expect(sent(calls)).toEqual([{ quarterId: QUARTER.id, format: 'xlsx', month: '2026-10' }]);
    } finally {
      click.mockRestore();
      created.mockRestore();
      revoked.mockRestore();
    }
  });

  it('offers no export to a reader of some lessons only', async () => {
    open({ ...GRID, shape: 'lessons' });
    await waitFor(() => {
      expect(document.querySelector('[data-journal-header="true"]')).not.toBeNull();
    });
    expect(screen.queryByRole('button', { name: en.timetable.views.excel })).toBeNull();
  });
});

// Owner, 20 November 2026: today's lesson could not be told from the others, and the header of a
// lesson with attendance only showed "Complet…" and "No. 2 · R…".
describe("today's lesson and the short header of an attendance-only lesson", () => {
  const groupOf = (words: string) =>
    [...document.querySelectorAll<HTMLElement>('.ag-header-group-cell')].find((one) =>
      (one.textContent ?? '').includes(words),
    );
  const withStatus = (today: string): JournalGrid => ({
    ...GRID,
    today,
    lessons: GRID.lessons.map((one) =>
      one.id === uid(61)
        ? { ...one, status: 'complete' as const, number: 2, topic: 'Rivers' }
        : one,
    ),
  });

  it('heads an attendance-only lesson with "Mon, 19.10" over "period 1", the status as an icon', async () => {
    open(withStatus('2026-10-27'));
    const header = await waitFor(() => {
      const found = groupOf('19 October');
      expect(found).toBeDefined();
      return found as HTMLElement;
    });
    const compact = header.querySelector('[data-lesson-header="compact"]');
    expect(compact).not.toBeNull();
    const shown = [...(compact?.querySelectorAll(':scope > [aria-hidden="true"]') ?? [])].map(
      (one) => one.textContent,
    );
    expect(shown).toEqual(['Mon, 19.10', 'period 1']);
    expect(compact?.querySelector('[data-status-icon="complete"]')).not.toBeNull();
    // The whole text for a screen reader and in the tooltip: date, status, number and topic.
    expect(compact?.querySelector('.sr-only')?.textContent).toBe(
      `19 October, Monday · period 1 · ${en.journal.lessonStatus.complete} · No. 2 · Rivers`,
    );
    expect(compact?.getAttribute('title')).toContain(en.journal.lessonStatus.complete);
    // A lesson with works keeps the long header.
    expect(groupOf('12 October, Monday')?.querySelector('[data-lesson-header]')).toBeNull();
    expect(compact?.getAttribute('aria-current')).toBeNull();
  });

  it("marks today's lesson: Today on the orange header and its cells in the today fill", async () => {
    open(withStatus('2026-10-19'));
    const header = await waitFor(() => {
      const found = document.querySelector('.ag-header-group-cell [aria-current="date"]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(header.querySelector('[aria-hidden="true"]')?.textContent).toBe(en.journal.grid.today);
    expect(header.closest('.ag-header-group-cell')?.className).toContain('bg-primary');
    expect(cellOf(uid(101), `${uid(61)}:a`)?.className).toContain('bg-today');
    expect(document.querySelector(`.ag-header-cell[col-id="${uid(61)}:a"]`)?.className).toContain(
      'bg-today',
    );
    // Another day's lesson keeps its look.
    expect(cellOf(uid(101), `${uid(60)}:a`)?.className).not.toContain('bg-today');
    expect(document.querySelectorAll('[aria-current="date"]')).toHaveLength(1);
  });
});

// Owner, 20 November 2026: on a phone the selectors filled the screen above the lesson.
describe('the journal on a phone', () => {
  it('folds the selectors under one line and shows lesson mode, without its switch', async () => {
    setWindowWidth(390);
    open(GRID, `/journal/${JOURNAL}?date=2026-10-19`);
    await waitFor(() => {
      expect(document.querySelector(`[data-lesson-mode="${uid(61)}"]`)).not.toBeNull();
    });
    const folded = document.querySelector<HTMLDetailsElement>('[data-journal-choose]');
    expect(folded?.open).toBe(false);
    expect(folded?.querySelector('summary')?.textContent).toBe(en.journal.lessonMode.choose);
    // The selectors are inside it; the grid and the mode switch are not drawn.
    expect(folded?.querySelector('select')).not.toBeNull();
    expect(screen.queryByRole('radio', { name: en.journal.page.lessonMode })).toBeNull();
    expect(document.querySelector('[data-journal-grid]')).toBeNull();
  });

  it('leaves the selectors open while a search is in use', async () => {
    setWindowWidth(390);
    open(GRID, `/journal/${JOURNAL}?date=2026-10-19&q=Zok`);
    await waitFor(() => {
      expect(document.querySelector<HTMLDetailsElement>('[data-journal-choose]')?.open).toBe(true);
    });
  });

  it('keeps the selectors as they are on a wider screen', async () => {
    open(GRID);
    await screen.findByRole('radio', { name: en.journal.page.lessonMode });
    expect(document.querySelector('[data-journal-choose]')).toBeNull();
  });
});

// Task 11.56 (`07`, Entering data: Not in this group): the ⋮ of the grid's name column.
describe('"Not in this class" from the grid', () => {
  beforeEach(() => {
    showEveryJournalColumn();
    setWindowWidth(1440);
  });

  const ROSTER = `GET /api/journal/journals/${JOURNAL}/roster-reports`;
  const SEND = 'POST /api/journal/roster-reports';
  // The reader enters the lesson of 20 October: they may report from it.
  const REPORTING: JournalGrid = {
    ...GRID,
    lessons: GRID.lessons.map((one) => (one.id === uid(61) ? { ...one, canReport: true } : one)),
  };

  function openReporting(grid: JournalGrid, reported: () => string[] | null) {
    const calls = fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'teacher', branchId: NORTH.id }] })),
      [GRID_ROUTE]: () => json(grid),
      'GET /api/journal/journals': () => json(LIST),
      [CONTACTS]: () => json(TUTOR_LINE),
      [ROSTER]: () => {
        const ids = reported();
        return ids === null ? refusal('internal_error', 500) : json({ studentIds: ids });
      },
      [SEND]: (body) =>
        json({
          id: uid(900),
          student: { id: uid(101), name: 'Zokirov Ali', uid: 'S-1' },
          unit: UNIT,
          subject: { id: SUBJECT.id, names: SUBJECT.names },
          journalId: JOURNAL,
          lesson: { id: uid(61), date: '2026-10-20', start: 480 },
          sentBy: { staffId: uid(50), name: 'Karimova Aziza' },
          sentAt: '2026-10-27T06:00:00.000Z',
          message: (body as { message: string | null }).message,
          handledAt: null,
          handledBy: null,
        }),
    });
    renderApp(`/journal/${JOURNAL}`, 'en');
    return calls;
  }

  const menuOf = (studentId: string) =>
    document.querySelector<HTMLElement>(
      `[row-id="${studentId}"] [col-id="name"] [data-roster-menu="${studentId}"]`,
    );

  it('sends the report with its message from the lesson the reader enters, then marks the row "Reported"', async () => {
    let reported = [uid(102)];
    const calls = openReporting(REPORTING, () => reported);
    await waitFor(() => {
      expect(menuOf(uid(101))).not.toBeNull();
    });
    // A student folded as left or moved has no ⋮; one reported shows "Reported" and no item to send.
    expect(menuOf(uid(103))).toBeNull();
    await waitFor(() => {
      expect(
        document.querySelector(`[row-id="${uid(102)}"] [data-roster-reported]`)?.textContent,
      ).toBe(en.journal.rosterReports.reported);
    });
    fireEvent.click(menuOf(uid(102)) as HTMLElement);
    const done = await screen.findByRole('menuitem', { name: en.journal.rosterReports.reported });
    expect(done.getAttribute('aria-disabled')).toBe('true');
    fireEvent.keyDown(done, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('menuitem')).toBeNull();
    });

    fireEvent.click(menuOf(uid(101)) as HTMLElement);
    fireEvent.click(
      await screen.findByRole('menuitem', { name: en.journal.rosterReports.notIn.class }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: en.journal.rosterReports.notIn.class,
    });
    expect(within(dialog).getByText('Zokirov Ali')).toBeTruthy();
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: en.journal.rosterReports.message }),
      {
        target: { value: 'Moved to 7 Cambridge' },
      },
    );
    reported = [uid(101), uid(102)];
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.rosterReports.send }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(calls.filter((call) => call.route === SEND).map((call) => call.body)).toEqual([
      { lessonId: uid(61), studentId: uid(101), message: 'Moved to 7 Cambridge' },
    ]);
    await waitFor(() => {
      expect(
        document.querySelector(`[row-id="${uid(101)}"] [data-roster-reported]`),
      ).not.toBeNull();
    });
  });

  it('sends from the latest lesson the reader may report from where the student was a member, and shows no ⋮ where there is none', async () => {
    const closed = cell(null, [], null, true);
    const grid: JournalGrid = {
      ...GRID,
      lessons: GRID.lessons.map((one) =>
        one.id === uid(60) || one.id === uid(61) ? { ...one, canReport: true } : one,
      ),
      students: GRID.students.map((one) =>
        one.id === uid(101)
          ? // Not a member on either lesson the reader may report from.
            { ...one, cells: [closed, closed, cell(null)] }
          : one.id === uid(102)
            ? // Not a member on the 19th: the report goes from the 12th.
              { ...one, cells: [cell(null), closed, cell(null)] }
            : one,
      ),
    };
    const calls = openReporting(grid, () => [uid(101)]);
    await waitFor(() => {
      expect(menuOf(uid(102))).not.toBeNull();
    });
    expect(menuOf(uid(101))).toBeNull();
    // The marks are drawn before the menu is opened (the row is drawn again with them).
    await waitFor(() => {
      expect(
        document.querySelector(`[row-id="${uid(101)}"] [data-roster-reported]`),
      ).not.toBeNull();
    });
    fireEvent.click(menuOf(uid(102)) as HTMLElement);
    fireEvent.click(
      await screen.findByRole('menuitem', { name: en.journal.rosterReports.notIn.class }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: en.journal.rosterReports.notIn.class,
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.rosterReports.send }));
    await waitFor(() => {
      expect(calls.filter((call) => call.route === SEND).map((call) => call.body)).toEqual([
        { lessonId: uid(60), studentId: uid(102), message: null },
      ]);
    });
  });

  it('shows no ⋮ where the reader may report from no lesson, and reads no reports', async () => {
    const calls = openReporting(GRID, () => []);
    await waitFor(() => {
      expect(document.querySelector(`[row-id="${uid(101)}"] [col-id="name"]`)).not.toBeNull();
    });
    expect(document.querySelector('[data-roster-menu]')).toBeNull();
    expect(calls.some((call) => call.route === ROSTER)).toBe(false);
  });

  it('says that the "Reported" marks could not be read, with a retry', async () => {
    let fail = true;
    openReporting(REPORTING, () => (fail ? null : [uid(101)]));
    const notice = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-roster-failed]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    fail = false;
    fireEvent.click(within(notice).getByRole('button', { name: en.problems.retry }));
    await waitFor(() => {
      expect(
        document.querySelector(`[row-id="${uid(101)}"] [data-roster-reported]`),
      ).not.toBeNull();
    });
    expect(document.querySelector('[data-roster-failed]')).toBeNull();
  });
});
