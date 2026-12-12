import type {
  JournalGrid,
  JournalLesson,
  JournalStudent,
  JournalWork,
  LessonCard,
} from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';
import { OPEN_LOCK } from '@/testing/edit-lock';

const uid = (n: number): string => `0199e000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const JOURNAL = uid(1);
const PLANNED = uid(60);
const NO_PLAN = uid(61);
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

/** A column of the plan with no row yet (task 8.1: written at its first write). */
const TEST: JournalWork = {
  code: null,
  id: null,
  planWorkId: uid(70),
  sourceLessonId: PLANNED,
  kind: 'classwork',
  position: 1,
  title: 'Test',
  unplanned: false,
  total: null,
  notHeld: false,
  version: null,
};

/** A homework of the same plan item: a column of the lesson where it was given (task 11.24). */
const READ: JournalWork = {
  ...TEST,
  planWorkId: uid(71),
  kind: 'homework',
  title: 'Read',
};

const lesson = (id: string, date: string, more: Partial<JournalLesson> = {}): JournalLesson => ({
  id,
  date,
  start: 480,
  end: 525,
  slot: 1,
  held: true,
  status: null,
  cancelled: null,
  month: '2026-10',
  canEnter: true,
  canEnterWorks: true,
  canReport: false,
  planItem: true,
  number: null,
  topic: null,
  topicCode: null,
  notDelivered: false,
  addedInJournal: [],
  copyFrom: null,
  lock: OPEN_LOCK,
  works: [],
  notHeldWorks: [],
  given: [],
  ...more,
});

// All names are invented.
const student = (n: number, lastName: string): JournalStudent => ({
  id: uid(100 + n),
  number: n,
  firstName: 'Ali',
  lastName,
  paternalName: null,
  uid: `S-${String(n)}`,
  photoId: null,
  folded: false,
  exemptions: [],
  cells: [
    {
      closed: false,
      expected: true,
      open: false,
      exempt: null,
      mark: 1,
      version: 1,
      typedBy: null,
      marker: null,
      works: [
        {
          score: null,
          percent: null,
          version: null,
          onAbsent: false,
          marker: null,
          notGraded: false,
        },
      ],
    },
    {
      closed: false,
      expected: true,
      open: false,
      exempt: null,
      mark: null,
      version: null,
      typedBy: null,
      marker: null,
      works: [],
    },
  ],
  quarter: null,
  months: null,
  comments: [],
  carriedIn: [],
  leftSubjectOn: null,
  atLeaving: null,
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
  years: [{ id: uid(40), startDate: '2026-09-01', endDate: '2027-05-31', closed: false }],
  others: [{ id: JOURNAL, unit: UNIT, subject: SUBJECT }],
  quarters: [QUARTER],
  quarter: QUARTER,
  today: '2026-10-27',
  referenceDate: '2026-10-27',
  teacher: { id: uid(50), name: 'Karimova Aziza' },
  shape: 'whole',
  months: ['2026-10'],
  lessons: [
    lesson(PLANNED, '2026-10-19', {
      works: [TEST, READ],
      number: 7,
      topic: 'Fractions and their common denominators in practice',
      topicCode: null,
      given: [{ code: null, workId: null, planWorkId: uid(71), title: 'Read', notGiven: false }],
    }),
    lesson(NO_PLAN, '2026-10-26', { planItem: false, number: 8 }),
  ],
  students: [student(1, 'Zokirov'), student(2, 'Abdullayev')],
  reminders: [],
  lastTotal: 30,
  absences: [],
  bottom: null,
  legend: {
    lateValue: 50,
    skippedValue: 0,
    quarterly: null,
    weightsChangedOn: null,
    countsFrom: null,
  },
};

const CARD: LessonCard = {
  codesOn: false,
  lessonId: PLANNED,
  journalId: JOURNAL,
  number: 7,
  date: '2026-10-19',
  start: 480,
  end: 525,
  slot: 1,
  held: true,
  planItem: true,
  topic: 'Fractions and their common denominators in practice',
  topicCode: null,
  whole: true,
  classworks: [{ code: null, id: uid(70), title: 'Test', description: 'Ten sums' }],
  objectives: 'Add fractions',
  links: [],
  files: [],
  givenToday: [
    {
      code: null,
      planWorkId: uid(71),
      title: 'Read',
      description: 'Pages 10 to 12',
      notGiven: false,
    },
  ],
  delivery: { notDelivered: false, version: null },
  canMark: true,
  editedAfterLesson: false,
  movedFrom: null,
  addedInJournal: [],
  plan: { quarterId: uid(95), position: 7, edit: 'none', item: null },
};

function open(handlers: Record<string, (body: unknown) => Response> = {}) {
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(sessionOf({ assignments: [{ role: 'teacher', branchId: NORTH.id }] })),
    [`GET /api/journal/journals/${JOURNAL}`]: () => json(GRID),
    [`GET /api/journal/lessons/${PLANNED}/card`]: () => json(CARD),
    ...handlers,
  });
  renderApp(`/journal/${JOURNAL}`);
  return calls;
}

// docs/spec/09-lesson-plans.md, In the journal; docs/spec/edge-cases/lesson-plans.md,
// "A substitute supervises the class"; task 8.8.
describe('the lesson card', () => {
  it('heads each lesson with its number and topic, shortened, the whole topic in the tooltip', async () => {
    open();
    await screen.findAllByRole('button', { name: en.journal.card.open });
    const header = [...document.querySelectorAll('.ag-header-group-cell')].find((cell) =>
      (cell.textContent ?? '').includes('No. 7'),
    );
    expect(header?.textContent).toContain('No. 7 · Fractions and their common d…');
    expect(document.body.textContent).toContain('No. 8 · ');
  });

  // Design review of 17 November 2026 (J3): the line under the title wrote the date again ("19
  // October 2026 · slot 1" under "Lesson 7 · 19 October 2026"); it now gives the slot alone.
  it('writes the date once, in the title, and the slot of the day under it', async () => {
    open({});
    const cards = await screen.findAllByRole('button', { name: en.journal.card.open });
    fireEvent.click(cards[0] as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(dialog.querySelector('[data-card-slot]')?.textContent).toBe(
        en.journal.card.slotOfDay.replace('{{slot}}', '1'),
      );
    });
    const title = within(dialog).getAllByRole('heading')[0]?.textContent ?? '';
    const date = title.replace(/^Lesson 7 · /, '');
    expect(date).not.toBe(title);
    expect((dialog.textContent ?? '').split(date)).toHaveLength(2);
  });

  // The owner, 20 November 2026: no "not given" and no "topic not delivered": the teacher
  // deletes a homework or changes the topic in the editor.
  // Task 11.24 (`09`, In the journal): "The lesson card lists the homeworks of this lesson's plan
  // item, which are this lesson's homework columns": one homework line, no day it is checked.
  it('lists the homework of the lesson in one Homework section, with no check day, and no "not given" or "not delivered"', async () => {
    open();
    const cards = await screen.findAllByRole('button', { name: en.journal.card.open });
    fireEvent.click(cards[0] as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    const homework = within(dialog).getByRole('region', { name: en.journal.card.homeworks });
    expect(within(homework).getByDisplayValue('Read')).toBeDefined();
    expect(dialog.textContent).not.toContain('26 October 2026');
    expect(
      within(dialog)
        .getAllByRole('heading')
        .filter((one) => one.textContent === en.journal.card.homeworks),
    ).toHaveLength(1);
    // Task 10.7: each work carries its kind's tag, the full word on hover.
    const tags = [...dialog.querySelectorAll('[data-work-kind]')].map((one) => [
      one.getAttribute('data-work-kind'),
      one.textContent,
      one.getAttribute('title'),
    ]);
    expect(tags).toContainEqual(['classwork', 'C', 'Classwork']);
    expect(tags).toContainEqual(['homework', 'H', 'Homework']);
    expect(within(dialog).queryAllByRole('checkbox')).toEqual([]);
    expect(dialog.textContent).not.toContain(en.journal.card.markNotDelivered);
    expect(dialog.textContent).not.toContain(en.journal.card.notGiven);
  });

  // The owner, 20 November 2026: "Bu dars rejasini o'zgartirish" and the edit request of the card
  // are gone. The owner, 5 December 2026: a lesson's plan is its topic, classworks and homeworks
  // only, so the objectives and materials are no longer listed under the editor (Look first: this
  // test listed them before).
  it('lists no objectives or materials under the editor, with no way into the form of the plan or a request', async () => {
    open({
      [`GET /api/journal/lessons/${PLANNED}/card`]: () =>
        json({
          ...CARD,
          links: ['https://example.org/fractions'],
          files: [
            { id: uid(80), workId: null, name: 'Slides.pdf', type: 'application/pdf', bytes: 1200 },
          ],
          plan: { ...CARD.plan, edit: 'request' },
        }),
    });
    const cards = await screen.findAllByRole('button', { name: en.journal.card.open });
    fireEvent.click(cards[0] as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText(en.journal.card.topic);
    expect(dialog.querySelector('[data-editor-extras]')).toBeNull();
    expect(dialog.textContent).not.toContain('Add fractions');
    expect(dialog.textContent).not.toContain('Slides.pdf');
    expect(dialog.textContent).not.toContain('https://example.org/fractions');
    expect(dialog.textContent).not.toContain(en.journal.card.editPlan);
    expect(dialog.textContent).not.toContain(en.journal.card.askToEdit);
  });

  it('is read only for a reader who cannot enter the lesson, with no staff materials for a substitute', async () => {
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'teacher', branchId: NORTH.id }] })),
      [`GET /api/journal/journals/${JOURNAL}`]: () =>
        json({
          ...GRID,
          lessons: GRID.lessons.map((one) => ({ ...one, canEnter: false, canEnterWorks: false })),
        }),
      [`GET /api/journal/lessons/${PLANNED}/card`]: () => json({ ...CARD, whole: false }),
    });
    renderApp(`/journal/${JOURNAL}`);
    const cards = await screen.findAllByRole('button', { name: en.journal.card.open });
    fireEvent.click(cards[0] as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(dialog.querySelector('[data-lesson-mode-topic]')?.textContent).toBe(
        'Fractions and their common denominators in practice',
      );
    });
    expect(within(dialog).queryByLabelText(en.journal.card.topic)).toBeNull();
    expect(
      within(dialog).queryByRole('button', { name: en.journal.editor.addClasswork }),
    ).toBeNull();
    expect(dialog.textContent).not.toContain('Add fractions');
  });

  // Task 11.38 (requirement changed, `07`, Lesson mode): the topic stays at the top, and the works
  // are the classwork and homework tabs, each with its title, in place of a list at the top.
  it('puts the topic at the top of lesson mode and each work in its tab', async () => {
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'teacher', branchId: NORTH.id }] })),
      [`GET /api/journal/journals/${JOURNAL}`]: () => json(GRID),
    });
    renderApp(`/journal/${JOURNAL}?mode=lesson&date=2026-10-19`);
    const top = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-lesson-plan-top]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    // The reader enters the lesson: the topic is its field, filled with the plan's topic.
    expect(top.querySelector<HTMLInputElement>('input[data-lesson-mode-topic-field]')?.value).toBe(
      'Fractions and their common denominators in practice',
    );
    // Each work is the title of its tab.
    fireEvent.click(screen.getByRole('tab', { name: /^Classwork/ }));
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: en.journal.works.classworkTitle })
        .value,
    ).toBe('Test');
    fireEvent.click(screen.getByRole('tab', { name: /^Homework/ }));
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: en.journal.works.homeworkTitle }).value,
    ).toBe('Read');
  });
});
