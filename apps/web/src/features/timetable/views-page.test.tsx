import type {
  JournalGrid,
  JournalLesson,
  LessonCard,
  TimetableView,
  ViewChoices,
  ViewDay,
  ViewLesson,
} from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf } from '@/testing/render-app';
import { OPEN_LOCK } from '@/testing/edit-lock';
import { setWindowWidth } from '@/testing/window-width';
import { SOAT_MIN } from './view-layouts';

const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

// All names are invented. Task 5.9a, pull request #197: the read-only
// timetable views (06, Views and outputs; edge/timetable, Structure: "Teacher
// and room views use a clock axis when more than one template is in force").
const CHOICES: ViewChoices = {
  today: '2026-10-12',
  branch: true,
  classes: [{ id: uid(101), name: '7 Oxford' }],
  teachers: [{ id: uid(600), kind: 'person', name: 'Karimova Aziza' }],
  rooms: [],
  own: uid(600),
};

const lesson = (n: number, fields: Partial<ViewLesson> = {}): ViewLesson => ({
  id: uid(300 + n),
  date: '2026-10-12',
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
  ...fields,
});

const day = (date: string, fields: Partial<ViewDay> = {}): ViewDay => ({
  date,
  outsideYear: false,
  dayOff: null,
  version: { number: 1, startsOn: '2026-10-05' },
  fromPattern: false,
  axis: 'slots',
  slots: [
    { lessonNumber: 1, start: 480, end: 525 },
    { lessonNumber: 2, start: 535, end: 580 },
  ],
  soats: false,
  breaks: [],
  ...fields,
});

const viewOf = (fields: Partial<TimetableView>): TimetableView => ({
  kind: 'teacher',
  span: 'day',
  today: '2026-10-12',
  nowMinutes: 0,
  subject: { id: uid(600), name: 'Karimova Aziza' },
  classes: [],
  days: [day('2026-10-12')],
  lessons: [],
  exams: [],
  busy: [],
  ...fields,
});

/** The rows of D2's grid: the row's head, then each day's cell, as text. */
const gridRows = (): string[][] =>
  [...document.querySelectorAll('[data-view-grid] [role="row"]')].map((row) =>
    [...row.querySelectorAll('[role="rowheader"], [role="cell"]')].map(
      (cell) => cell.textContent ?? '',
    ),
  );

/** The rows of the school's day (D3): the class, then each soat's cell. */
const schoolRows = (): string[][] =>
  [...document.querySelectorAll('[data-school-day] [role="row"]')].map((row) =>
    [...row.querySelectorAll('[role="rowheader"], [role="cell"]')].map(
      (cell) => cell.textContent ?? '',
    ),
  );

const CARD: LessonCard = {
  codesOn: false,
  lessonId: uid(301),
  journalId: uid(900),
  number: 7,
  date: '2026-10-12',
  start: 480,
  end: 525,
  slot: 1,
  held: false,
  planItem: true,
  topic: 'Fractions',
  topicCode: null,
  whole: true,
  classworks: [],
  objectives: null,
  links: [],
  files: [],
  givenToday: [],
  delivery: { notDelivered: false, version: null },
  canMark: false,
  editedAfterLesson: false,
  movedFrom: null,
  addedInJournal: [],
  plan: { quarterId: uid(95), position: 7, edit: 'none', item: null },
};

const QUARTER = {
  id: uid(95),
  number: 1,
  startDate: '2026-09-01',
  endDate: '2026-10-31',
  closed: false,
};

const journalLesson = (id: string): JournalLesson => ({
  id,
  date: '2026-10-12',
  start: 480,
  end: 525,
  slot: 1,
  held: false,
  status: null,
  cancelled: null,
  month: '2026-10',
  canEnter: false,
  canEnterWorks: false,
  canReport: false,
  planItem: true,
  number: 7,
  topic: 'Fractions',
  topicCode: null,
  notDelivered: false,
  addedInJournal: [],
  copyFrom: null,
  lock: OPEN_LOCK,
  works: [],
  notHeldWorks: [],
  given: [],
});

/** The journal page's read of the lesson's quarter, holding the lessons given (approval correction 2). */
const gridOf = (lessonIds: string[]): JournalGrid => {
  const subject = {
    id: uid(200),
    names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
    colour: 'blue' as const,
  };
  const unit = { kind: 'class' as const, id: uid(101), name: '7 Oxford' };
  const year = { id: uid(40), startDate: '2026-09-01', endDate: '2027-05-31', closed: false };
  return {
    journal: {
      codesOn: false,
      id: uid(900),
      unit,
      subject,
      year,
      attendanceOnly: false,
      commentsOnly: false,
      ratingExam: false,
    },
    rating: null,
    years: [year],
    others: [{ id: uid(900), unit, subject }],
    quarters: [QUARTER],
    quarter: QUARTER,
    today: '2026-10-12',
    referenceDate: '2026-10-12',
    teacher: { id: uid(600), name: 'Karimova Aziza' },
    shape: 'lessons',
    months: ['2026-10'],
    lessons: lessonIds.map(journalLesson),
    students: [],
    reminders: [],
    lastTotal: null,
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
};

async function openPage(
  view: TimetableView,
  options: {
    choices?: ViewChoices;
    address?: string;
    role?: 'tutor' | 'teacher';
    handlers?: Record<string, () => Response | Promise<Response>>;
  } = {},
) {
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(
        sessionOf({
          assignments: [{ role: options.role ?? 'tutor', branchId: NORTH.id }],
          branches: [NORTH],
          language: 'en',
        }),
      ),
    'GET /api/timetable/views/choices': () => json(options.choices ?? CHOICES),
    'GET /api/timetable/views/branch': () => json(view),
    'GET /api/timetable/views/class': () => json(view),
    'GET /api/timetable/views/teacher': () => json(view),
    'GET /api/timetable/views/room': () => json(view),
    ...options.handlers,
  });
  renderApp(options.address ?? '/timetable/views?kind=teacher', 'en');
  await screen.findByRole('heading', { name: en.timetable.views.title });
  return calls;
}

const click = (selector: string) => {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`Nothing at ${selector}.`);
  fireEvent.click(found);
};

const details = () => document.querySelector('[data-details]');

/** A line of the details (task 11.45): its label and its value. */
const detailLine = (name: string): string[] =>
  [...(details()?.querySelectorAll(`[data-detail="${name}"] > *`) ?? [])].map(
    (one) => one.textContent ?? '',
  );

describe('the timetable views on a computer (D2, D3, D4)', () => {
  it('offers only the views the server allows', async () => {
    await openPage(viewOf({}));
    const group = await screen.findByRole('radiogroup', { name: en.timetable.views.kind });
    const labels = [...group.querySelectorAll('label')].map((one) => one.textContent);
    expect(labels).toEqual([
      en.timetable.views.kind_branch,
      en.timetable.views.kind_class,
      en.timetable.views.kind_teacher,
    ]);
  });

  // Task 11.48 (06: "Tutors and Class teachers see the timetable of their own class, not the
  // whole school"): the server offers a Tutor no school; an address naming it opens the own
  // teacher view, and the school is never asked for.
  it('offers a Tutor no School, and opens the own view for an address that names the school', async () => {
    const calls = await openPage(viewOf({}), {
      role: 'tutor',
      choices: { ...CHOICES, branch: false },
      address: '/timetable/views?kind=branch',
    });
    const group = await screen.findByRole('radiogroup', { name: en.timetable.views.kind });
    const labels = [...group.querySelectorAll('label')].map((one) => one.textContent);
    expect(labels).toEqual([en.timetable.views.kind_class, en.timetable.views.kind_teacher]);
    await waitFor(() => {
      expect(calls.some((one) => one.route === 'GET /api/timetable/views/teacher')).toBe(true);
    });
    expect(calls.some((one) => one.route === 'GET /api/timetable/views/branch')).toBe(false);
  });

  it('draws a day with its marks in words, an exam at a time no slot holds and a free soat dashed', async () => {
    await openPage(
      viewOf({
        lessons: [
          lesson(1, { changed: true }),
          lesson(2, {
            start: 535,
            end: 580,
            lessonNumber: 2,
            cancelCause: 'reason',
            cancelReason: 'School trip',
            state: 'cancelled',
          }),
        ],
        days: [
          day('2026-10-12', {
            slots: [
              { lessonNumber: 1, start: 480, end: 525 },
              { lessonNumber: 2, start: 535, end: 580 },
              { lessonNumber: 3, start: 640, end: 685 },
            ],
          }),
        ],
        exams: [
          {
            id: uid(700),
            date: '2026-10-12',
            title: 'Quarter exam',
            subject: null,
            start: 590,
            end: 635,
            rooms: [
              {
                room: { id: uid(400), name: 'Room 12' },
                classIds: [uid(101)],
                units: ['7 Oxford'],
                invigilators: ['Karimova Aziza'],
              },
            ],
          },
        ],
      }),
    );
    await waitFor(() => {
      expect(gridRows()).toHaveLength(4);
    });
    const rows = gridRows();
    expect(rows.map((one) => one[0])).toEqual([
      'Period 108:00–08:45',
      'Period 208:55–09:40',
      '09:50–10:35',
      'Period 310:40–11:25',
    ]);
    expect(rows[0]?.[1]).toBe(`7 OxfordMathematics · Room 12${en.timetable.day.changed}`);
    expect(rows[1]?.[1]).toContain('Cancelled: School trip');
    expect(rows[2]?.[1]).toContain('Exam · Quarter exam');
    // `06`, On a computer: "a free soat dashed".
    const free = document.querySelectorAll('[data-view-grid] [data-free="true"]');
    expect(free).toHaveLength(1);
    expect(free[0]?.className).toContain('border-dashed');
  });

  it('holds the place of "Open the journal" while its reads are on their way, and shows no note before a click', async () => {
    let answerCard: () => void = () => undefined;
    await openPage(viewOf({ lessons: [lesson(1, { journalId: uid(900) })] }), {
      role: 'teacher',
      handlers: {
        [`GET /api/journal/lessons/${uid(301)}/card`]: () =>
          new Promise<Response>((resolve) => {
            answerCard = () => {
              resolve(json(CARD));
            };
          }),
        [`GET /api/journal/journals/${uid(900)}`]: () => json(gridOf([uid(301)])),
      },
    });
    await waitFor(() => {
      expect(
        document.querySelector(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`),
      ).not.toBeNull();
    });
    // Owner, 3 December 2026: no "click a lesson to see it here" note, no empty panel title;
    // 4 December 2026: no panel at all until a lesson is clicked.
    expect(document.querySelector('[data-side-panel]')).toBeNull();
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    const held = await waitFor(() => {
      const found = document.querySelector('[data-open-journal-pending]');
      expect(found).not.toBeNull();
      return found;
    });
    expect(held?.getAttribute('aria-hidden')).toBe('true');
    expect(held?.tagName).toBe('SPAN');
    expect(screen.queryByRole('link', { name: en.timetable.views.openJournal })).toBeNull();
    answerCard();
    await screen.findByRole('link', { name: en.timetable.views.openJournal });
    expect(document.querySelector('[data-open-journal-pending]')).toBeNull();
  });

  it('starts the journal reads when the pointer rests on a lesson, before the click', async () => {
    const calls = await openPage(viewOf({ lessons: [lesson(1, { journalId: uid(900) })] }), {
      role: 'teacher',
      handlers: {
        [`GET /api/journal/lessons/${uid(301)}/card`]: () => json(CARD),
        [`GET /api/journal/journals/${uid(900)}`]: () => json(gridOf([uid(301)])),
      },
    });
    await waitFor(() => {
      expect(
        document.querySelector(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`),
      ).not.toBeNull();
    });
    const cell = document.querySelector<HTMLElement>(
      `[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`,
    );
    if (cell === null) throw new Error('No cell.');
    // Crossing a cell asks nothing; resting on it asks the card, then the journal of its quarter.
    fireEvent.pointerEnter(cell);
    fireEvent.pointerLeave(cell);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(calls.filter((one) => one.route.endsWith('/card'))).toHaveLength(0);
    fireEvent.pointerEnter(cell);
    await waitFor(() => {
      expect(
        calls.filter((one) => one.route === `GET /api/journal/journals/${uid(900)}`),
      ).toHaveLength(1);
    });
    expect(calls.filter((one) => one.route.endsWith('/card'))).toHaveLength(1);
    // The click finds both answers there: the link with the details, no held place.
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    await screen.findByRole('link', { name: en.timetable.views.openJournal });
    expect(document.querySelector('[data-open-journal-pending]')).toBeNull();
  });

  it('shows the clicked lesson in the side panel with its topic and "Open the journal" (decision 2)', async () => {
    const calls = await openPage(
      viewOf({
        lessons: [
          lesson(1, { journalId: uid(900) }),
          lesson(2, { start: 535, end: 580, lessonNumber: 2 }),
        ],
      }),
      {
        role: 'teacher',
        handlers: {
          [`GET /api/journal/lessons/${uid(301)}/card`]: () => json(CARD),
          [`GET /api/journal/journals/${uid(900)}`]: () => json(gridOf([uid(301)])),
        },
      },
    );
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    expect(details()).toBeNull();
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    const link = await screen.findByRole('link', { name: en.timetable.views.openJournal });
    expect(link.getAttribute('href')).toBe(`/journal/${uid(900)}?date=2026-10-12`);
    expect(document.querySelector('[data-topic]')?.textContent).toBe('Fractions');
    expect(document.querySelector('[data-detail="topic"] p')?.textContent).toBe('Topic');
    // Owner, 4 December 2026: no day, soat and time or room in the panel, which the clicked cell
    // shows already.
    for (const name of ['day', 'time', 'room']) {
      expect(details()?.querySelector(`[data-detail="${name}"]`)).toBeNull();
    }
    expect(details()?.textContent).not.toContain('08:00');
    expect(details()?.textContent).not.toContain('Room 12');
    // The head on the subject's light colour, with its square; the teacher's own view leaves
    // the teacher out.
    const head = details()?.querySelector('[data-details-head]');
    expect(head?.getAttribute('data-subject-colour')).toBe('blue');
    expect(head?.className).toContain('bg-subject-blue/15');
    expect(head?.querySelector('.bg-subject-blue')).not.toBeNull();
    expect(head?.querySelector('p')?.textContent).toBe('Mathematics');
    expect(head?.querySelector('[data-details-unit]')?.textContent).toBe('7 Oxford');
    // A lesson with no journal asks no card and offers no link.
    click(`[data-view-grid] [data-cell="lesson-535-${uid(302)}"]`);
    await waitFor(() => {
      expect(document.querySelector(`[data-cell="lesson-535-${uid(302)}"]`)?.className).toContain(
        'outline-ring',
      );
    });
    expect(screen.queryByRole('link', { name: en.timetable.views.openJournal })).toBeNull();
    expect(calls.filter((one) => one.route.endsWith('/card'))).toHaveLength(1);
    // The journal's read is asked for the lesson's quarter, as the card names it.
    expect(
      calls
        .filter((one) => one.route === `GET /api/journal/journals/${uid(900)}`)
        .map((one) => one.query),
    ).toEqual([`?quarterId=${uid(95)}`]);
  });

  it('shows neither the topic nor "Open the journal" where the card is refused', async () => {
    const calls = await openPage(viewOf({ lessons: [lesson(1, { journalId: uid(900) })] }), {
      handlers: {
        [`GET /api/journal/lessons/${uid(301)}/card`]: () => refusal('journal_scope', 403),
      },
    });
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    await waitFor(() => {
      expect(details()?.textContent).toContain('Mathematics');
    });
    // The refusal came and nothing was drawn for it: no topic, no button, no failure line.
    await waitFor(() => {
      expect(calls.filter((one) => one.route.endsWith('/card'))).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('link', { name: en.timetable.views.openJournal })).toBeNull();
    expect(document.querySelector('[data-topic]')).toBeNull();
    expect(document.querySelector('[data-card-failed]')).toBeNull();
    expect(calls.filter((one) => one.route.startsWith('GET /api/journal/journals/'))).toEqual([]);
  });

  it('says so in one line when the card fails for another reason than a refusal', async () => {
    await openPage(viewOf({ lessons: [lesson(1, { journalId: uid(900) })] }), {
      handlers: {
        [`GET /api/journal/lessons/${uid(301)}/card`]: () => refusal('pdf_unavailable', 503),
      },
    });
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    await waitFor(() => {
      expect(document.querySelector('[data-card-failed]')?.textContent).toBe(
        en.errors.pdf_unavailable,
      );
    });
    expect(screen.queryByRole('link', { name: en.timetable.views.openJournal })).toBeNull();
  });

  it('shows "+1 more" for a soat with two lessons and lists both on a click (decision 7)', async () => {
    await openPage(
      viewOf({
        lessons: [
          lesson(1),
          lesson(2, {
            unit: { kind: 'group', id: uid(150), name: '7 English A' },
            room: { id: uid(401), name: 'Room 14' },
          }),
        ],
      }),
    );
    await waitFor(() => {
      expect(gridRows()[0]?.[1]).toContain('+1 more');
    });
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    await waitFor(() => {
      expect(document.querySelectorAll('[data-side-panel] [data-details]')).toHaveLength(2);
    });
    const shown = [...document.querySelectorAll('[data-side-panel] [data-details]')].map(
      (one) => one.textContent ?? '',
    );
    expect(shown[0]).toContain('Mathematics7 Oxford');
    expect(shown[1]).toContain('Mathematics7 English A');
  });

  it('keeps a busy block of another branch in words, greyed (decision 8)', async () => {
    await openPage(
      viewOf({
        days: [day('2026-10-12', { axis: 'clock', slots: [] })],
        lessons: [lesson(1)],
        busy: [{ date: '2026-10-12', start: 700, end: 745, branch: { id: uid(9), name: 'South' } }],
      }),
    );
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    expect(gridRows()[1]).toEqual(['11:40–12:25', 'Busy in South']);
    const busy = document.querySelector('[data-view-grid] [data-cell^="busy-"]');
    expect(busy?.className).toContain('text-muted-foreground');
    click('[data-view-grid] [data-cell^="busy-"]');
    await waitFor(() => {
      expect(details()?.textContent).toContain('Busy in South');
    });
  });

  it('offers "Open the journal" only where the journal’s own read holds the lesson (approval correction 2)', async () => {
    // The card answers the lesson's teacher; the journal page reads the quarter without this lesson
    // (a person who is not a Teacher there): the topic shows, the button does not.
    const calls = await openPage(viewOf({ lessons: [lesson(1, { journalId: uid(900) })] }), {
      handlers: {
        [`GET /api/journal/lessons/${uid(301)}/card`]: () => json(CARD),
        [`GET /api/journal/journals/${uid(900)}`]: () => json(gridOf([uid(399)])),
      },
    });
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    await waitFor(() => {
      expect(document.querySelector('[data-topic]')?.textContent).toBe('Fractions');
      expect(document.querySelector('[data-detail="topic"] p')?.textContent).toBe('Topic');
    });
    await waitFor(() => {
      expect(
        calls.filter((one) => one.route === `GET /api/journal/journals/${uid(900)}`),
      ).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('link', { name: en.timetable.views.openJournal })).toBeNull();
  });

  // Owner, 4 December 2026: no list of today's lessons beside the grid, which shows them; the
  // grid takes the whole width until a lesson is clicked, and its panel closes with a button.
  it('docks the clicked lesson beside the whole-width grid, with no list of today’s lessons', async () => {
    const calls = await openPage(
      viewOf({
        nowMinutes: 500,
        lessons: [lesson(1), lesson(2, { start: 535, end: 580, lessonNumber: 2 })],
      }),
    );
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    expect(
      document.querySelector(`[data-cell="lesson-480-${uid(301)}"]`)?.getAttribute('data-now'),
    ).toBe('true');
    expect(document.querySelector('[data-side-panel]')).toBeNull();
    expect(screen.queryByText(en.timetable.views.todayLessons)).toBeNull();
    // Today's view is the one shown: nothing else is asked for.
    expect(calls.filter((one) => one.route === 'GET /api/timetable/views/teacher')).toHaveLength(1);

    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    const panel = await screen.findByRole('complementary', {
      name: en.timetable.views.chosenLesson,
    });
    expect(panel.querySelector('[data-details]')).not.toBeNull();
    // A window too short for them (owner, 4 December 2026): the soat rows and the panel each
    // scroll in their own area, nothing cut off.
    expect(document.querySelector('[data-grid-scroll]')?.className).toContain('overflow-y-auto');
    expect(document.querySelector('[data-grid-scroll] [data-view-grid]')).not.toBeNull();
    expect(panel.className).toContain('overflow-y-auto');
    expect(panel.className).not.toContain('overflow-hidden');

    fireEvent.click(within(panel).getByRole('button', { name: en.app.close }));
    expect(document.querySelector('[data-side-panel]')).toBeNull();
    // Closed by the person: the focus goes back to the lesson the panel came from.
    expect(document.activeElement).toBe(
      document.querySelector(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`),
    );
  });

  it('shows the status of a held lesson in words (task 8.7, 07: "on the timetable")', async () => {
    await openPage(
      viewOf({ lessons: [lesson(1, { state: 'held', status: 'locked_incomplete' })] }),
    );
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    await waitFor(() => {
      expect(details()?.querySelector('[data-status]')?.textContent).toBe(
        en.journal.lessonStatus.locked_incomplete,
      );
    });
  });

  it('marks a lesson kept for its data with its cause in words', async () => {
    await openPage(
      viewOf({ lessons: [lesson(1, { cancelCause: 'kept_data', state: 'cancelled' })] }),
    );
    await waitFor(() => {
      expect(gridRows()[0]?.[1]).toContain(en.timetable.day.cause_kept_data);
    });
  });

  it('marks a lesson a substitute took on the replaced teacher’s view', async () => {
    await openPage(
      viewOf({
        lessons: [
          lesson(1, {
            teacher: { id: uid(601), kind: 'person', name: 'Saidova Dilnoza' },
            substitution: {
              id: uid(800),
              replaced: { id: uid(600), kind: 'person', name: 'Karimova Aziza' },
            },
            replacedHere: true,
          }),
        ],
      }),
    );
    await waitFor(() => {
      expect(gridRows()[0]?.[1]).toContain('Replaced by Saidova Dilnoza');
    });
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    await waitFor(() => {
      // The teacher's own view leaves their name out of the head (task 11.45); the change is said.
      expect(details()?.textContent).toContain('Replaced by Saidova Dilnoza');
    });
  });

  it('shows the subject, the teacher and the room in a class’s cells (06, On a computer)', async () => {
    await openPage(viewOf({ kind: 'class', lessons: [lesson(1)] }), {
      address: '/timetable/views?kind=class',
    });
    await waitFor(() => {
      expect(gridRows()[0]?.[1]).toBe('MathematicsKarimova Aziza · Room 12');
    });
  });

  it('names every version of a week with its "valid from"', async () => {
    await openPage(
      viewOf({
        span: 'week',
        kind: 'class',
        days: [
          day('2026-10-12'),
          day('2026-10-14', { version: { number: 2, startsOn: '2026-10-14' } }),
        ],
      }),
      { address: '/timetable/views?kind=class&span=week' },
    );
    const line = await waitFor(() => {
      const found = document.querySelector('[data-version-line]');
      expect(found).not.toBeNull();
      return found;
    });
    expect(line?.textContent).toBe(
      'Version 1, valid from 5 October 2026 · Version 2, valid from 14 October 2026',
    );
  });

  it('draws a week by clock time when one of its days is on the clock axis (review correction 2)', async () => {
    await openPage(
      viewOf({
        span: 'week',
        days: [day('2026-10-12', { axis: 'clock', slots: [] }), day('2026-10-13')],
        lessons: [
          lesson(1),
          lesson(2, { date: '2026-10-12', start: 480, end: 520, lessonNumber: 1 }),
          lesson(3, { date: '2026-10-13' }),
        ],
      }),
      { address: '/timetable/views?kind=teacher&span=week' },
    );
    await waitFor(() => {
      expect(document.querySelector('[data-axis]')?.getAttribute('data-axis')).toBe('clock');
    });
    // Two rows of times, never one row of "Period 1" for both templates.
    expect(gridRows().map((one) => one[0])).toEqual(['08:00–08:40', '08:00–08:45']);
  });

  it('draws a week by lesson numbers when every day has one template', async () => {
    await openPage(
      viewOf({
        span: 'week',
        days: [day('2026-10-12'), day('2026-10-13')],
        lessons: [lesson(1), lesson(3, { date: '2026-10-13' })],
      }),
      { address: '/timetable/views?kind=teacher&span=week' },
    );
    await waitFor(() => {
      expect(document.querySelector('[data-axis]')?.getAttribute('data-axis')).toBe('slots');
    });
    expect(gridRows().map((one) => one[0])).toEqual(['Period 108:00–08:45', 'Period 208:55–09:40']);
  });

  // Task 11.41 (`06`, Views and outputs): the soats of the bell schedule are the rows, a lunch
  // shows its name in its soat, greyed, and a lesson in no soat gets a row by its time.
  const SOATS = [0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({
    lessonNumber: index + 1,
    start: 540 + index * 50,
    end: 580 + index * 50,
  }));
  const soatDay = (date: string, fields: Partial<ViewDay> = {}) =>
    day(date, { slots: SOATS, soats: true, breaks: [{ name: 'Tushlik', soats: [6] }], ...fields });

  it('draws a week by the soats of the bell schedule, with lunch and a lesson in no soat', async () => {
    await openPage(
      viewOf({
        span: 'week',
        days: [
          soatDay('2026-10-12'),
          soatDay('2026-10-16', { breaks: [{ name: 'Juma tushligi', soats: [5, 6] }] }),
        ],
        lessons: [
          lesson(1, { date: '2026-10-12', start: 840, end: 880, lessonNumber: 7 }),
          lesson(2, { date: '2026-10-16', start: 840, end: 880, lessonNumber: 7 }),
          lesson(3, { date: '2026-10-12', start: 480, end: 520, lessonNumber: null }),
        ],
      }),
      { address: '/timetable/views?kind=teacher&span=week' },
    );
    await waitFor(() => {
      expect(document.querySelector('[data-axis]')?.getAttribute('data-axis')).toBe('slots');
    });
    const rows = gridRows();
    const clock = (minutes: number) =>
      `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    expect(rows.map((one) => one[0])).toEqual([
      '08:00–08:40',
      ...SOATS.map(
        (soat) => `Period ${String(soat.lessonNumber)}${clock(soat.start)}–${clock(soat.end)}`,
      ),
    ]);
    // Row 7 (after the time row): the 14:00 lesson on Monday and on Friday.
    expect(rows[7]?.[1]).toContain('Mathematics');
    expect(rows[7]?.[2]).toContain('Mathematics');
    expect(rows[6]?.[1]).toBe('Tushlik');
    expect(rows[5]?.[2]).toBe('Juma tushligi');
    expect(rows[5]?.[1]).toBe('');
  });

  it('draws a week by clock time when its days have other soats (a new bell schedule mid-week)', async () => {
    await openPage(
      viewOf({
        span: 'week',
        days: [soatDay('2026-10-12'), soatDay('2026-10-13', { slots: SOATS.slice(0, 7) })],
        lessons: [lesson(1, { date: '2026-10-12', start: 840, end: 880, lessonNumber: 7 })],
      }),
      { address: '/timetable/views?kind=teacher&span=week' },
    );
    await waitFor(() => {
      expect(document.querySelector('[data-axis]')?.getAttribute('data-axis')).toBe('clock');
    });
  });

  it('lists the school’s day by class and soat, with the soat now marked (D3)', async () => {
    await openPage(
      viewOf({
        kind: 'branch',
        subject: null,
        nowMinutes: 490,
        classes: [
          { id: uid(101), name: '7 Oxford' },
          { id: uid(102), name: '7 Cambridge' },
        ],
        lessons: [lesson(1)],
      }),
      { address: '/timetable/views?kind=branch' },
    );
    await waitFor(() => {
      expect(schoolRows()).toHaveLength(2);
    });
    expect(schoolRows()[0]?.[0]).toBe('7 Oxford');
    expect(schoolRows()[0]?.[1]).toBe('Mathematics · Karimova Aziza · Room 12');
    expect(schoolRows()[1]?.[1]).toBe('');
    expect(
      document.querySelector('[data-school-day] [role="columnheader"][data-now="true"]')
        ?.textContent,
    ).toBe('Period 108:00–08:45');
    // The clicked lesson below the grid (decision 4).
    click(`[data-school-day] [data-cell="${uid(101)}-lesson-480-${uid(301)}"]`);
    await waitFor(() => {
      expect(document.querySelector('[data-picked-strip] [data-details]')?.textContent).toContain(
        'Mathematics · 7 Oxford',
      );
    });
  });

  it('draws the school’s week as strips of short names, their full names on hover, with no legend (D4)', async () => {
    const physics = {
      id: uid(201),
      names: { uz: 'Fizika', ru: 'Физика', en: 'Physics' },
      colour: 'violet' as const,
    };
    await openPage(
      viewOf({
        kind: 'branch',
        span: 'week',
        subject: null,
        classes: [{ id: uid(101), name: '7 Oxford' }],
        days: [day('2026-10-12'), day('2026-10-13')],
        lessons: [
          lesson(1),
          lesson(2, {
            date: '2026-10-13',
            start: 535,
            end: 580,
            lessonNumber: 2,
            subject: physics,
          }),
        ],
      }),
      { address: '/timetable/views?kind=branch&span=week' },
    );
    const cell = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(
        `[data-school-week] [data-cell="${uid(101)}-lesson-480-${uid(301)}"]`,
      );
      expect(found).not.toBeNull();
      return found;
    });
    expect(cell?.textContent).toBe('Mat');
    expect(cell?.getAttribute('title')).toBe('Period 1 · Mathematics');
    expect(cell?.className).toContain('bg-subject-blue/15');
    // No legend under the week (owner, 4 December 2026: "no need for these").
    expect(document.querySelector('[data-legend]')).toBeNull();
    // Each day is a strip of the two soats: Monday's second is free.
    expect(document.querySelectorAll('[data-school-week] [data-free="true"]')).toHaveLength(2);
    // The soat numbers over each day's strip, each with its start and end below it (owner,
    // 3 December 2026), one per column, the whole time on hover.
    const soats = [...document.querySelectorAll('[data-school-week] [data-soat-numbers]')].map(
      (one) =>
        [...one.querySelectorAll('[data-soat]')].map((soat) =>
          [
            soat.querySelector('[data-soat-number]')?.textContent,
            soat.querySelector('[data-soat-start]')?.textContent,
            soat.querySelector('[data-soat-end]')?.textContent,
          ].join(' '),
        ),
    );
    expect(soats).toEqual([
      ['1 8:00 8:45', '2 8:55 9:40'],
      ['1 8:00 8:45', '2 8:55 9:40'],
    ]);
    expect(
      document
        .querySelector('[data-school-week] [data-soat-numbers] [data-soat]')
        ?.getAttribute('title'),
    ).toBe('08:00–08:45');
    // The week slides sideways when it does not fit (owner, 3 December 2026): each soat at least
    // `SOAT_MIN` wide, in the header strips and the cells alike, in an area that scrolls both ways.
    const week = document.querySelector<HTMLElement>('[data-school-week]');
    expect(week?.className).toContain('overflow-auto');
    expect(week?.style.gridTemplateColumns).toBe(
      `6rem repeat(2, minmax(calc(2 * ${SOAT_MIN} + 1px), 1fr))`,
    );
    const strips = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-school-week] [data-soat-numbers], [data-school-week] [role="cell"]',
      ),
    ].map((one) => one.style.gridTemplateColumns);
    expect(strips).toEqual(Array(4).fill(`repeat(2, minmax(${SOAT_MIN}, 1fr))`));
    click(`[data-school-week] [data-cell="${uid(101)}-lesson-535-${uid(302)}"]`);
    await waitFor(() => {
      expect(document.querySelector('[data-picked-strip] [data-details]')?.textContent).toContain(
        'Physics · 7 Oxford',
      );
    });
  });

  // Task 11.45; owner, 4 December 2026: "no need for the name" of the teacher either.
  it('shows neither a selector nor the name where the reader has one choice', async () => {
    await openPage(viewOf({}), {
      role: 'teacher',
      choices: { ...CHOICES, branch: false, classes: [], rooms: [] },
    });
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    expect(document.querySelector('[data-view-controls]')?.textContent).not.toContain(
      'Karimova Aziza',
    );
    expect(document.querySelector('[data-view-subject]')).toBeNull();
    expect(screen.queryByRole('combobox', { name: en.timetable.views.kind_teacher })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: en.timetable.views.kind })).toBeNull();
  });

  it('offers the selector where the reader has two choices', async () => {
    await openPage(viewOf({}), {
      choices: {
        ...CHOICES,
        teachers: [
          { id: uid(600), kind: 'person', name: 'Karimova Aziza' },
          { id: uid(601), kind: 'person', name: 'Saidova Dilnoza' },
        ],
      },
    });
    const select = await screen.findByRole('combobox', { name: en.timetable.views.kind_teacher });
    expect([...select.querySelectorAll('option')].map((one) => one.textContent)).toEqual([
      'Karimova Aziza',
      'Saidova Dilnoza',
    ]);
    expect(document.querySelector('[data-view-subject]')).toBeNull();
  });

  it('says so when the role has nothing to view', async () => {
    await openPage(viewOf({}), {
      role: 'teacher',
      choices: { ...CHOICES, branch: false, classes: [], teachers: [], own: null },
    });
    expect(await screen.findByText(en.timetable.views.nothing)).toBeDefined();
  });
});

describe('the timetable views on a phone (A and C)', () => {
  const SOATS = [0, 1, 2].map((index) => ({
    lessonNumber: index + 1,
    start: 540 + index * 50,
    end: 580 + index * 50,
  }));

  it('lists a day with a row per lesson, a free soat as a thin row and the lesson now marked (A)', async () => {
    setWindowWidth(375);
    const calls = await openPage(
      viewOf({
        nowMinutes: 545,
        days: [day('2026-10-12', { slots: SOATS, soats: true })],
        lessons: [
          lesson(1, { start: 540, end: 580, changed: true }),
          lesson(3, { start: 640, end: 680, lessonNumber: 3 }),
        ],
      }),
    );
    const rows = await waitFor(() => {
      const found = [...document.querySelectorAll('[data-phone-day] > li')];
      expect(found).toHaveLength(3);
      return found;
    });
    expect(rows[0]?.textContent).toBe(
      `1 09:00–09:407 Oxford · MathematicsNow · ${en.timetable.day.changed}Room 12`,
    );
    expect(rows[0]?.querySelector('[data-now="true"]')).not.toBeNull();
    expect(rows[1]?.getAttribute('data-free')).toBe('true');
    expect(rows[1]?.textContent).toBe(`2 09:50–10:30${en.timetable.views.free}`);
    // The strip of the week's days: a tap asks that date.
    expect(document.querySelectorAll('[data-strip-day]')).toHaveLength(6);
    click('[data-strip-day="2026-10-14"]');
    await waitFor(() => {
      expect(
        calls
          .filter((one) => one.route === 'GET /api/timetable/views/teacher')
          .map((one) => one.query),
      ).toContainEqual(expect.stringMatching(/^(?=.*date=2026-10-14)(?=.*span=day)/u));
    });
  });

  it('opens a tapped lesson of the day in a dialog with its details (task 11.45)', async () => {
    setWindowWidth(375);
    await openPage(
      viewOf({
        days: [day('2026-10-12', { slots: SOATS, soats: true })],
        lessons: [lesson(1, { start: 540, end: 580, journalId: uid(900), status: 'in_progress' })],
      }),
      {
        role: 'teacher',
        handlers: {
          [`GET /api/journal/lessons/${uid(301)}/card`]: () => json(CARD),
          [`GET /api/journal/journals/${uid(900)}`]: () => json(gridOf([uid(301)])),
        },
      },
    );
    await waitFor(() => {
      expect(document.querySelector(`[data-lesson-row="lesson-540-${uid(301)}"]`)).not.toBeNull();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    click(`[data-lesson-row="lesson-540-${uid(301)}"]`);
    const dialog = await screen.findByRole('dialog', { name: en.timetable.views.chosenLesson });
    expect(dialog.querySelector('[data-details]')).not.toBeNull();
    expect(detailLine('day')[1]).toBe('Monday, 12 October');
    expect(detailLine('time')[1]).toBe('Period 1 · 09:00–09:40');
    expect(detailLine('room')[1]).toBe('Room 12');
    expect(detailLine('status')[1]).toBe(en.journal.lessonStatus.in_progress);
    await waitFor(() => {
      expect(detailLine('topic')[1]).toBe('Fractions');
    });
    expect(await screen.findByRole('link', { name: en.timetable.views.openJournal })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: en.app.close }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('draws a week with grade, name and room per cell and the tapped lesson below (C)', async () => {
    setWindowWidth(375);
    await openPage(
      viewOf({
        span: 'week',
        days: [
          day('2026-10-12', { slots: SOATS, soats: true }),
          day('2026-10-13', { slots: SOATS, soats: true }),
        ],
        lessons: [
          lesson(1, { start: 540, end: 580 }),
          lesson(2, { date: '2026-10-13', start: 590, end: 630, lessonNumber: 2 }),
        ],
      }),
      { address: '/timetable/views?kind=teacher&span=week' },
    );
    const cell = await waitFor(() => {
      const found = document.querySelector(
        `[data-phone-week] [data-cell="lesson-540-${uid(301)}"]`,
      );
      expect(found).not.toBeNull();
      return found;
    });
    expect(cell?.textContent).toBe('7 OxfordRoom 12');
    expect(cell?.querySelector('.truncate')).not.toBeNull();
    // Today's column lightly highlighted.
    expect(
      document.querySelector('[data-phone-week] [role="columnheader"][data-today="true"]')
        ?.textContent,
    ).toBe('Mon');
    expect(details()).toBeNull();
    click(`[data-phone-week] [data-cell="lesson-540-${uid(301)}"]`);
    await waitFor(() => {
      expect(details()?.textContent).toContain('Mathematics · 7 Oxford');
    });
  });

  it('shows the subject and the room in a class’s week cells (decision 6)', async () => {
    setWindowWidth(375);
    await openPage(
      viewOf({
        kind: 'class',
        span: 'week',
        days: [day('2026-10-12', { slots: SOATS, soats: true })],
        lessons: [lesson(1, { start: 540, end: 580 })],
      }),
      { address: '/timetable/views?kind=class&span=week' },
    );
    await waitFor(() => {
      expect(
        document.querySelector(`[data-phone-week] [data-cell="lesson-540-${uid(301)}"]`)
          ?.textContent,
      ).toBe('MatRoom 12');
    });
  });

  it('chooses the view in a select', async () => {
    setWindowWidth(375);
    await openPage(viewOf({}));
    expect(await screen.findByRole('combobox', { name: en.timetable.views.kind })).toBeDefined();
    expect(screen.queryByRole('radiogroup', { name: en.timetable.views.kind })).toBeNull();
  });
});

// Task 5.9c-1, pull request #199: Print, PDF and Excel of the view shown
// (06, Views and outputs). The server makes and logs every file.
describe('the timetable files', () => {
  const pdfAnswer = () =>
    new Response(new Blob(['%PDF-1.7'], { type: 'application/pdf' }), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="class-2026-10-12.pdf"; filename*=UTF-8''sinf-7-Oxford-2026-10-12.pdf`,
      },
    });

  const openWith = async (answer: () => Response) => {
    const calls = fakeApi({
      'GET /api/auth/session': () =>
        json(
          sessionOf({
            assignments: [{ role: 'tutor', branchId: NORTH.id }],
            branches: [NORTH],
            language: 'en',
          }),
        ),
      'GET /api/timetable/views/choices': () => json(CHOICES),
      'GET /api/timetable/views/class': () => json(viewOf({ kind: 'class' })),
      'POST /api/timetable/views/export': () => answer(),
    });
    renderApp(`/timetable/views?kind=class&id=${uid(101)}&date=2026-10-12&span=week`, 'en');
    await screen.findByRole('button', { name: en.timetable.views.menu });
    return calls;
  };

  /** Opens the page's "⋯" menu and chooses an item of it. */
  const choose = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name: en.timetable.views.menu }));
    fireEvent.click(await screen.findByRole('menuitem', { name }));
  };

  const sent = (calls: { route: string; body: unknown }[]) =>
    calls.filter((one) => one.route === 'POST /api/timetable/views/export').map((one) => one.body);

  it('sends the view shown for the PDF and for Excel, with the id its kind takes', async () => {
    const saved: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:file');
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    try {
      const calls = await openWith(pdfAnswer);
      await choose(en.timetable.views.pdf);
      await waitFor(() => {
        expect(saved).toEqual(['sinf-7-Oxford-2026-10-12.pdf']);
      });
      await choose(en.timetable.views.excel);
      await waitFor(() => {
        expect(sent(calls)).toHaveLength(2);
      });
      expect(sent(calls)).toEqual([
        { kind: 'class', classId: uid(101), date: '2026-10-12', span: 'week', format: 'pdf' },
        { kind: 'class', classId: uid(101), date: '2026-10-12', span: 'week', format: 'xlsx' },
      ]);
    } finally {
      click.mockRestore();
      created.mockRestore();
      revoked.mockRestore();
    }
  });

  it('opens the tab for Print in the click and gives it the PDF once it comes', async () => {
    const tab = { location: { href: '' }, close: () => undefined };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:printout');
    try {
      const calls = await openWith(pdfAnswer);
      await choose(en.timetable.views.print);
      // Opened at once, before the server answered.
      expect(open.mock.calls).toEqual([['', '_blank']]);
      await waitFor(() => {
        expect(tab.location.href).toBe('blob:printout');
      });
      expect(sent(calls)).toEqual([
        { kind: 'class', classId: uid(101), date: '2026-10-12', span: 'week', format: 'pdf' },
      ]);
    } finally {
      open.mockRestore();
      created.mockRestore();
    }
  });

  it('closes the tab and says so when the server cannot make the PDF', async () => {
    let closed = 0;
    const tab = {
      location: { href: '' },
      close: () => {
        closed += 1;
      },
    };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    try {
      await openWith(() => refusal('pdf_unavailable', 503));
      await choose(en.timetable.views.print);
      expect(await screen.findByText(en.errors.pdf_unavailable)).toBeTruthy();
      expect(closed).toBe(1);
      expect(tab.location.href).toBe('');
    } finally {
      open.mockRestore();
    }
  });
});

// Task 11.47: the Tutor of the lesson's class or classes, and their phone, in the lesson's
// details, for the teachers of the class (the server decides; a refusal shows nothing).
describe('the Tutor line in the lesson details', () => {
  const CONTACTS = `GET /api/classes/tutor-contacts`;
  const contact = (fields: Record<string, unknown> = {}) => ({
    classId: uid(101),
    grade: 7,
    name: 'Oxford',
    role: 'tutor',
    acting: false,
    person: { firstName: 'Aziza', lastName: 'Karimova', phone: '+998901234567' },
    ...fields,
  });

  const openLesson = async (answer: () => Response, role: 'teacher' | 'tutor' = 'teacher') => {
    const calls = await openPage(viewOf({ lessons: [lesson(1)] }), {
      role,
      handlers: { [CONTACTS]: answer },
    });
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    return calls;
  };

  const lines = () =>
    [...document.querySelectorAll('[data-details] [data-tutor-contact]')].map(
      (one) => one.textContent,
    );

  it('names the Tutor with the phone as a tel: link, asked by the lesson', async () => {
    const calls = await openLesson(() => json({ classes: [contact()] }));
    await waitFor(() => {
      expect(lines()).toEqual(['Tutor: Aziza Karimova · +998 90 123 45 67']);
    });
    const phone = document.querySelector('[data-details] [data-tutor-phone]');
    expect(phone?.getAttribute('href')).toBe('tel:+998901234567');
    expect(calls.filter((one) => one.route === CONTACTS).map((one) => one.query)).toEqual([
      `?lessonId=${uid(301)}`,
    ]);
  });

  it('writes a Class teacher, an acting one, no Tutor, no phone, and a group’s classes by name', async () => {
    await openLesson(() =>
      json({
        classes: [
          contact({ classId: uid(102), grade: 3, name: 'Kembrij', role: 'class_teacher' }),
          contact({ acting: true }),
          contact({ classId: uid(103), name: 'Cambridge', person: null }),
          contact({
            classId: uid(105),
            grade: 2,
            name: 'Yale',
            role: 'class_teacher',
            acting: true,
          }),
          contact({
            classId: uid(106),
            grade: 1,
            name: 'Stanford',
            role: 'class_teacher',
            person: null,
          }),
          contact({
            classId: uid(104),
            name: 'Harvard',
            person: { firstName: 'Malika', lastName: 'Tursunova', phone: null },
          }),
        ],
      }),
    );
    await waitFor(() => {
      expect(lines()).toEqual([
        '3 Kembrij — Class teacher: Aziza Karimova · +998 90 123 45 67',
        '7 Oxford — Acting Tutor: Aziza Karimova · +998 90 123 45 67',
        '7 Cambridge — No Tutor',
        '2 Yale — Acting Class teacher: Aziza Karimova · +998 90 123 45 67',
        '1 Stanford — No Class teacher',
        '7 Harvard — Tutor: Malika Tursunova · phone not on record',
      ]);
    });
  });

  it('shows nothing where the server refuses the class', async () => {
    const calls = await openLesson(() => refusal('tutor_contacts_scope', 403));
    await waitFor(() => {
      expect(calls.filter((one) => one.route === CONTACTS)).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.querySelector('[data-details] [data-tutor-contacts]')).toBeNull();
  });

  it('says a failure in one line with a retry that asks again', async () => {
    let first = true;
    const calls = await openLesson(() => {
      if (first) {
        first = false;
        return refusal('internal_error', 500);
      }
      return json({ classes: [contact()] });
    });
    const failed = await waitFor(() => {
      const found = document.querySelector('[data-details] [data-tutor-contacts="failed"]');
      expect(found).not.toBeNull();
      return found;
    });
    const retry = failed?.querySelector('button');
    if (retry === null || retry === undefined) throw new Error('No retry.');
    fireEvent.click(retry);
    await waitFor(() => {
      expect(lines()).toEqual(['Tutor: Aziza Karimova · +998 90 123 45 67']);
    });
    expect(calls.filter((one) => one.route === CONTACTS)).toHaveLength(2);
  });

  it('asks nothing for a role without the area (the Head Tutor chosen)', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () =>
        json(
          sessionOf({
            assignments: [{ role: 'head_tutor', branchId: NORTH.id }],
            branches: [NORTH],
            language: 'en',
          }),
        ),
      'GET /api/timetable/views/choices': () => json(CHOICES),
      'GET /api/timetable/views/branch': () => json(viewOf({ lessons: [lesson(1)] })),
      'GET /api/timetable/views/class': () => json(viewOf({ lessons: [lesson(1)] })),
      'GET /api/timetable/views/teacher': () => json(viewOf({ lessons: [lesson(1)] })),
      [CONTACTS]: () => json({ classes: [contact()] }),
    });
    renderApp(`/timetable/views?kind=class&id=${uid(101)}`, 'en');
    await screen.findByRole('heading', { name: en.timetable.views.title });
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    await waitFor(() => {
      expect(details()?.textContent).toContain('Mathematics');
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls.filter((one) => one.route === CONTACTS)).toHaveLength(0);
  });

  it('leaves the line out of the strip under the week of a phone, which must fit one screen (decision 9)', async () => {
    setWindowWidth(375);
    const calls = await openPage(
      viewOf({
        span: 'week',
        days: [
          day('2026-10-12', {
            slots: [{ lessonNumber: 1, start: 540, end: 580 }],
            soats: true,
          }),
        ],
        lessons: [lesson(1, { start: 540, end: 580 })],
      }),
      {
        role: 'teacher',
        address: '/timetable/views?kind=teacher&span=week',
        handlers: { [CONTACTS]: () => json({ classes: [contact()] }) },
      },
    );
    const selector = `[data-phone-week] [data-cell="lesson-540-${uid(301)}"]`;
    await waitFor(() => {
      expect(document.querySelector(selector)).not.toBeNull();
    });
    click(selector);
    await waitFor(() => {
      expect(details()?.textContent).toContain('Mathematics · 7 Oxford');
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls.filter((one) => one.route === CONTACTS)).toHaveLength(0);
  });

  it('asks under the Class teacher role chosen too, and writes Russian', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () =>
        json(
          sessionOf({
            assignments: [{ role: 'class_teacher', branchId: NORTH.id }],
            branches: [NORTH],
            language: 'ru',
          }),
        ),
      'GET /api/timetable/views/choices': () => json(CHOICES),
      'GET /api/timetable/views/branch': () => json(viewOf({ lessons: [lesson(1)] })),
      'GET /api/timetable/views/class': () => json(viewOf({ lessons: [lesson(1)] })),
      'GET /api/timetable/views/teacher': () => json(viewOf({ lessons: [lesson(1)] })),
      [CONTACTS]: () =>
        json({
          classes: [contact({ person: { firstName: 'Aziza', lastName: 'Karimova', phone: null } })],
        }),
    });
    renderApp(`/timetable/views?kind=class&id=${uid(101)}`, 'ru');
    await waitFor(() => {
      expect(gridRows()).toHaveLength(2);
    });
    click(`[data-view-grid] [data-cell="lesson-480-${uid(301)}"]`);
    await waitFor(() => {
      expect(lines()).toEqual(['Тьютор: Aziza Karimova · телефон не указан']);
    });
    expect(calls.filter((one) => one.route === CONTACTS)).toHaveLength(1);
  });
});
