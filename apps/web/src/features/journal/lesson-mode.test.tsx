import type {
  EditLock,
  JournalGrid,
  JournalLesson,
  JournalStudent,
  JournalWork,
} from '@sodiq/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf } from '@/testing/render-app';
import { OPEN_LOCK } from '@/testing/edit-lock';
import { setWindowWidth } from '@/testing/window-width';
import { kindCount, tabCount } from './lesson-mode';
import { topicDraftKey } from './lesson-mode-topic';

/**
 * Lesson mode on a phone (task 11.38; `07`, Entering data, Lesson mode, the owner's spec change
 * of 2 December 2026; `edge/journal`, "1 then 2", "All present" and "not graded"). All names are
 * invented.
 */

const uid = (n: number): string => `0199e000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const JOURNAL = uid(1);
const LESSON = uid(60);
const OLD = uid(61);
const WORK = uid(70);
const PLAN_WORK = uid(71);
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

const classwork = (total: number | null): JournalWork => ({
  code: null,
  id: WORK,
  planWorkId: PLAN_WORK,
  sourceLessonId: LESSON,
  kind: 'classwork',
  position: 1,
  title: 'Dictation',
  unplanned: false,
  total,
  notHeld: false,
  version: 1,
});

const workCell = (score: number | null, notGraded = false) => ({
  score,
  percent: score === null ? null : score * 10,
  version: score === null && !notGraded ? null : 1,
  onAbsent: false,
  marker: null,
  notGraded,
});

interface Seat {
  mark: number | null;
  exempt?: 'temporary' | 'full';
  score?: number | null;
  notGraded?: boolean;
  /** Task 11.43: a classwork number stored beside a 0 or 3 before 2 December 2026. */
  onAbsent?: boolean;
  /** Outside the student's membership at the lesson (left, moved, or joined later), not exempt. */
  closed?: boolean;
  /** The lesson has not started: the cell is closed and the student still expected. */
  ahead?: boolean;
}

const cellOf = (seat: Seat, works: number) => ({
  closed: seat.exempt !== undefined || seat.closed === true || seat.ahead === true,
  // `edge/00-definitions`, Expected student: a member at the lesson, not exempt for it.
  expected: seat.exempt === undefined && seat.closed !== true,
  open: false,
  exempt: seat.exempt ?? null,
  mark: seat.exempt === undefined ? seat.mark : null,
  version: seat.mark === null ? null : 1,
  typedBy: null,
  marker: null,
  works: Array.from({ length: works }, () => ({
    ...workCell(seat.score ?? null, seat.notGraded),
    onAbsent: seat.onAbsent ?? false,
  })),
});

const student = (n: number, lastName: string, firstName: string, seat: Seat, works: number) =>
  ({
    id: uid(100 + n),
    number: n,
    firstName,
    lastName,
    paternalName: null,
    uid: `S-${String(n)}`,
    photoId: null,
    folded: false,
    exemptions: [],
    // In the order of the lessons: 20 October, then 27 October.
    cells: [cellOf({ mark: 1 }, works), cellOf(seat, works)],
    quarter: null,
    months: null,
    comments: [],
    carriedIn: [],
    leftSubjectOn: null,
    atLeaving: null,
  }) as unknown as JournalStudent;

const lesson = (
  id: string,
  date: string,
  enters: boolean,
  works: JournalWork[],
  lock: EditLock = OPEN_LOCK,
): JournalLesson => ({
  id,
  date,
  start: 480,
  end: 525,
  slot: 1,
  held: true,
  status: null,
  cancelled: null,
  month: '2026-10',
  canEnter: enters,
  works,
  canEnterWorks: enters,
  canReport: enters,
  planItem: true,
  number: null,
  topic: 'Fractions',
  topicCode: null,
  notDelivered: false,
  addedInJournal: [],
  copyFrom: null,
  lock,
  notHeldWorks: [],
  given: [],
});

const LOCKED: EditLock = { ...OPEN_LOCK, window: 'locked', canRequest: true };

interface Options {
  works?: JournalWork[];
  attendanceOnly?: boolean;
  /** The lesson of 27 October is the reader's to enter. */
  enters?: boolean;
  lock?: EditLock;
  seats?: Seat[];
  lastTotal?: number | null;
  role?: 'teacher' | 'academic_vice_principal';
  /** Task 11.43: the plan works of the lesson of 27 October added in the journal. */
  addedInJournal?: string[];
  /** Task 11.44: the number of each student in the main list (`null`: folded as left or moved). */
  numbers?: (number | null)[];
  /** Task 11.44: the students (from 1) with a photo. */
  photos?: number[];
  /** Task 11.44: the stored topic of the lesson of 27 October. */
  topic?: string;
  /** Task 11.44: the subject's codes are on. */
  codesOn?: boolean;
  /** Task 11.44: someone else saves this topic just before the first topic save, refused as changed. */
  staleTopic?: string;
  /** The lesson of 27 October starts after now: not held, every cell of it closed. */
  ahead?: boolean;
  /** Task 11.56: the reader may report from the lesson of 27 October (by default as `enters`). */
  reports?: boolean;
  /** Task 11.56: the journal is a group's. */
  group?: boolean;
}

const NAMES: [string, string][] = [
  ['Zokirov', 'Ali'],
  ['Yusupov', 'Bobur'],
  ['Qodirova', 'Dilnoza'],
  ['Rahimov', 'Sardor'],
  ['Saidova', 'Malika'],
];

/** Present, absent, late, not marked, exempt: the rows `edge/journal` and `07` speak of. */
const SEATS: Seat[] = [
  { mark: 1 },
  { mark: 0 },
  { mark: 2 },
  { mark: null },
  { mark: null, exempt: 'temporary' },
];

const gridOf = (options: Options = {}): JournalGrid => {
  const works = options.works ?? [classwork(10)];
  const seats = (options.seats ?? SEATS).map((seat) =>
    options.ahead === true ? { ...seat, ahead: true } : seat,
  );
  return {
    journal: {
      codesOn: options.codesOn ?? false,
      id: JOURNAL,
      unit:
        options.group === true
          ? { kind: 'group' as const, id: uid(21), name: '7 English A' }
          : UNIT,
      subject: SUBJECT,
      year: { id: uid(40), startDate: '2026-09-01', endDate: '2027-05-31', closed: false },
      attendanceOnly: options.attendanceOnly ?? false,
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
      lesson(OLD, '2026-10-20', false, works.length === 0 ? [] : [classwork(10)], LOCKED),
      {
        ...lesson(LESSON, '2026-10-27', options.enters ?? true, works, options.lock),
        addedInJournal: options.addedInJournal ?? [],
        topic: options.topic ?? 'Fractions',
        held: options.ahead !== true,
        canReport: options.reports ?? options.enters ?? true,
      },
    ],
    students: seats.map((seat, at) => {
      const [last, first] = NAMES[at] ?? ['Nomaʼlum', 'Ism'];
      const one = student(at + 1, last, first, seat, works.length);
      const number = options.numbers === undefined ? at + 1 : (options.numbers[at] ?? null);
      return {
        ...one,
        number,
        folded: number === null,
        photoId: (options.photos ?? []).includes(at + 1) ? uid(900 + at) : null,
      };
    }),
    absences: [],
    reminders: [],
    lastTotal: options.lastTotal ?? null,
    bottom: null,
    legend: {
      lateValue: 50,
      skippedValue: 0,
      quarterly: null,
      weightsChangedOn: null,
      countsFrom: null,
    },
  } as unknown as JournalGrid;
};

const R = `/api/journal/lessons/${LESSON}`;

function open(options: Options = {}, extra: Parameters<typeof fakeApi>[0] = {}) {
  setWindowWidth(375);
  // The journal as the server holds it: a mark saved is read back.
  const grid = gridOf(options);
  let staled = false;
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(sessionOf({ assignments: [{ role: options.role ?? 'teacher', branchId: NORTH.id }] })),
    [`GET /api/journal/journals/${JOURNAL}`]: () => json(grid),
    // Task 11.56: no student of the journal is reported.
    [`GET /api/journal/journals/${JOURNAL}/roster-reports`]: () => json({ studentIds: [] }),
    [`POST ${R}/attendance`]: (body) => {
      const saves = (body as { saves: { studentId: string; mark: number | null }[] }).saves;
      for (const one of saves) {
        const cell = grid.students.find((row) => row.id === one.studentId)?.cells[1];
        if (cell !== undefined) Object.assign(cell, { mark: one.mark, version: 2 });
      }
      return json({
        cells: saves.map((one) => ({ studentId: one.studentId, mark: one.mark, version: 2 })),
        cleared: [],
        presentEarlier: [],
      });
    },
    [`POST ${R}/all-present`]: () => json({ filled: [], skipped: [] }),
    [`POST ${R}/scores`]: (body) => {
      const saves = (body as { saves: { studentId: string; score: number | null }[] }).saves;
      for (const one of saves) {
        const typed = grid.students.find((row) => row.id === one.studentId)?.cells[1]?.works[0];
        if (typed !== undefined) Object.assign(typed, { score: one.score, version: 2 });
      }
      return json({
        cells: saves.map((one) => ({
          studentId: one.studentId,
          workId: WORK,
          score: one.score,
          percent: one.score === null ? null : one.score * 10,
          notGraded: false,
          version: 2,
        })),
        works: [],
      });
    },
    [`POST ${R}/works`]: (body) =>
      json({
        planWorkId: uid(72),
        itemId: uid(73),
        kind: (body as { kind: string }).kind,
        title: (body as { title: string }).title,
        code: null,
      }),
    // The topic saved is read back (task 11.44: the read after a save keeps the field).
    [`PUT ${R}/topic`]: (body) => {
      if (options.staleTopic !== undefined && !staled) {
        staled = true;
        Object.assign(grid.lessons[1] ?? {}, { topic: options.staleTopic });
        return refusal('plan_item_stale', 409);
      }
      const topic = (body as { topic: string }).topic;
      Object.assign(grid.lessons[1] ?? {}, { topic });
      return json({ itemId: uid(73), topic, topicCode: null });
    },
    [`PUT ${R}/works/total`]: (body) =>
      json({
        id: WORK,
        kind: 'classwork',
        total: (body as { total: number }).total,
        notHeld: false,
        title: null,
        version: 2,
      }),
    [`PUT ${R}/works/not-held`]: () =>
      json({ id: WORK, kind: 'classwork', total: 10, notHeld: true, title: null, version: 2 }),
    // As the server fills (`lesson-status.query.ts`): the empty cells of students present or late.
    [`POST ${R}/not-graded`]: () => {
      const filled = grid.students.flatMap((row) => {
        const cell = row.cells[1];
        const typed = cell?.works[0];
        if (cell === undefined || typed === undefined || cell.exempt !== null) return [];
        if (!(cell.mark === 1 || cell.mark === 2) || typed.score !== null || typed.notGraded) {
          return [];
        }
        Object.assign(typed, { notGraded: true, version: 2 });
        return [{ studentId: row.id, workId: WORK, version: 2 }];
      });
      return json({ filled, skipped: [] });
    },
    ...extra,
  });
  renderApp(`/journal/${JOURNAL}?date=2026-10-27`);
  return calls;
}

const posts = (calls: ReturnType<typeof fakeApi>, route: string) =>
  calls.filter((call) => call.route === route);

const section = () =>
  waitFor(() => {
    const found = document.querySelector<HTMLElement>(`[data-lesson-mode="${LESSON}"]`);
    expect(found).not.toBeNull();
    return found as HTMLElement;
  });

const rowOf = (n: number) => {
  const found = document.querySelector<HTMLElement>(`[data-student="${uid(100 + n)}"]`);
  expect(found).not.toBeNull();
  return found as HTMLElement;
};

/** A word's button, whose name may end with its save sign ("Late Not saved"). */
const markName = (word: string) => new RegExp(`^${word}`);

const tab = (name: RegExp) => screen.getByRole('tab', { name });

const countOf = (kind: string) =>
  document.querySelector(`[data-lesson-mode-tab="${kind}"] [data-lesson-mode-count]`)?.textContent;

const boxOf = (n: number) => {
  const [last, first] = NAMES[n - 1] ?? ['', ''];
  return screen.getByRole('textbox', {
    name: en.journal.lessonMode.score
      .replace('{{work}}', 'Classwork: Dictation')
      .replace('{{name}}', `${last} ${first}`),
  });
};

describe('the page on a phone', () => {
  it('shows the lesson first, then the files, the selectors and the edit period, with no "Edit lesson"', async () => {
    open();
    const lessonPart = await section();
    const files = document.querySelector('[data-journal-files]');
    const choose = document.querySelector('[data-journal-choose]');
    const period = document.querySelector('#edit-period')?.closest('section');
    for (const later of [files, choose, period]) {
      expect(later).not.toBeNull();
      expect(
        lessonPart.compareDocumentPosition(later as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(
      (files as Node).compareDocumentPosition(choose as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: en.journal.editor.open })).toBeNull();
  });
});

// Task 11.43 (the owner, 2 December 2026): no classwork for a student marked absent or skipped,
// homework open to every student; Delete for a work made in the journal, "not held" for a planned one.
describe('the journal rules of 2 December 2026', () => {
  const homework: JournalWork = {
    ...classwork(10),
    id: uid(71),
    planWorkId: uid(72),
    kind: 'homework',
    title: 'Exercise',
  };

  it("puts the mark's word in place of the classwork box of an absent student, and opens the homework box to them with no warning", async () => {
    open({ works: [classwork(10), homework] });
    await section();
    fireEvent.click(tab(/^Classwork/));
    expect(rowOf(2).querySelector('[data-classwork-closed]')?.textContent).toBe(
      en.journal.lessonMode.marks.absent,
    );
    expect(rowOf(2).querySelector('input')).toBeNull();
    expect(rowOf(1).querySelector('input')).not.toBeNull();
    fireEvent.click(tab(/^Homework/));
    expect(rowOf(2).querySelector('[data-classwork-closed]')).toBeNull();
    expect(rowOf(2).querySelector('input')).not.toBeNull();
    expect(rowOf(2).querySelector('[data-on-absent]')).toBeNull();
    // Every student to mark waits for the homework: four, the exempt one left out.
    expect(countOf('homework')).toBe('0/4');
  });

  const menuItems = async () => {
    fireEvent.click(document.querySelector('[data-lesson-mode-more]') as HTMLElement);
    await screen.findByRole('menu');
    return {
      remove: document.querySelector('[data-lesson-mode-delete]'),
      notHeld: document.querySelector('[data-lesson-mode-not-held]'),
    };
  };

  // Review correction 2: a classwork number stored beside a 0 before 2 December stays shown in its
  // box, so that it can be cleared.
  it('keeps a classwork number stored on an absent student in its box, and sends its clearing', async () => {
    const calls = open({
      seats: [{ mark: 1 }, { mark: 0, score: 6, onAbsent: true }],
    });
    await section();
    fireEvent.click(tab(/^Classwork/));
    expect(rowOf(2).querySelector('[data-classwork-closed]')).toBeNull();
    expect((boxOf(2) as HTMLInputElement).value).toBe('6');
    fireEvent.change(boxOf(2), { target: { value: '' } });
    fireEvent.blur(boxOf(2));
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/scores`)).toHaveLength(1);
    });
    expect(
      (posts(calls, `POST ${R}/scores`)[0]?.body as { saves: { score: number | null }[] }).saves[0]
        ?.score,
    ).toBeNull();
  });

  it('offers "not held" and no Delete for a work of the plan', async () => {
    open({ works: [classwork(10)] });
    await section();
    fireEvent.click(tab(/^Classwork/));
    const items = await menuItems();
    expect(items.notHeld).not.toBeNull();
    expect(items.remove).toBeNull();
  });

  it('offers Delete and no "not held" for a work added in the journal with a total, while nobody has a number in it', async () => {
    open({
      works: [classwork(10)],
      addedInJournal: [PLAN_WORK],
      seats: [{ mark: 1 }, { mark: 1 }],
    });
    await section();
    fireEvent.click(tab(/^Classwork/));
    const items = await menuItems();
    expect(items.remove).not.toBeNull();
    expect(items.notHeld).toBeNull();
  });

  it('offers neither for a work added in the journal once a student has a number in it', async () => {
    open({
      works: [classwork(10)],
      addedInJournal: [PLAN_WORK],
      seats: [{ mark: 1, score: 5 }, { mark: 1 }],
    });
    await section();
    fireEvent.click(tab(/^Classwork/));
    const items = await menuItems();
    expect(items.remove).toBeNull();
    expect(items.notHeld).toBeNull();
  });
});

describe('the three tabs', () => {
  it('are always shown, with counters of the students to mark, exempt students not counted', async () => {
    open({ works: [] });
    await section();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    // Three of the four expected students are marked; the exempt one is not counted.
    expect(countOf('attendance')).toBe('3/4');
    // A classwork waits for the present and the late students (review correction 1); a homework
    // for every student to mark, absent and not marked ones too (task 11.43; Look first 0, the
    // test of the old rule changed).
    expect(countOf('classwork')).toBe('0/2');
    expect(countOf('homework')).toBe('0/4');
  });

  it('count a work out of the students it waits for, as the server does', () => {
    const grid = gridOf({
      seats: [
        { mark: 1, score: 5 },
        { mark: 0 },
        { mark: 2, notGraded: true },
        { mark: null },
        { mark: 0, score: 3 },
      ],
    });
    // Present with a number, late "not graded", and an absent student with a number: 3 of 3;
    // the absent student with an empty box and the unmarked one are not waited for.
    expect(tabCount(grid.students, 1, 0)).toEqual({ done: 3, of: 3 });
    // Task 11.43: a homework waits for every student to mark, whatever the mark.
    expect(tabCount(grid.students, 1, 0, 'homework')).toEqual({ done: 3, of: 5 });
    expect(tabCount(grid.students, 1, null)).toEqual({ done: 4, of: 5 });
  });

  it('grow as marks are tapped', async () => {
    open({ seats: [{ mark: null }, { mark: null }] });
    await section();
    expect(countOf('attendance')).toBe('0/2');
    fireEvent.click(
      within(rowOf(1)).getByRole('button', { name: markName(en.journal.lessonMode.marks.present) }),
    );
    await waitFor(() => {
      expect(countOf('attendance')).toBe('1/2');
    });
  });

  it('show the attendance tab only, and no topic, in an attendance-only journal', async () => {
    open({ attendanceOnly: true, works: [] });
    await section();
    expect(screen.getAllByRole('tab')).toHaveLength(1);
    expect(document.querySelector('[data-lesson-plan-top]')).toBeNull();
    expect(screen.queryByRole('button', { name: en.journal.card.askToEdit })).toBeNull();
  });
});

describe('attendance in words', () => {
  it('saves 1, 0, 2 and 3 from Present, Absent, Late and Skipped', async () => {
    const calls = open({ seats: [{ mark: null }] });
    await section();
    const words = en.journal.lessonMode.marks;
    for (const [word, mark] of [
      [words.present, 1],
      [words.absent, 0],
      [words.late, 2],
      [words.skipped, 3],
    ] as const) {
      const before = posts(calls, `POST ${R}/attendance`).length;
      const button = within(rowOf(1)).getByRole('button', { name: markName(word) });
      await waitFor(() => {
        expect((button as HTMLButtonElement).disabled).toBe(false);
      });
      fireEvent.click(button);
      await waitFor(() => {
        expect(posts(calls, `POST ${R}/attendance`)).toHaveLength(before + 1);
      });
      expect(posts(calls, `POST ${R}/attendance`)[before]?.body).toMatchObject({
        saves: [{ studentId: uid(101), mark }],
      });
    }
  });

  it('tints the chosen word and sends "All present"', async () => {
    const calls = open();
    await section();
    const late = within(rowOf(3)).getByRole('button', {
      name: markName(en.journal.lessonMode.marks.late),
    });
    expect(late.getAttribute('aria-pressed')).toBe('true');
    expect(late.className).toContain('bg-warning-bg');
    expect(
      within(rowOf(2)).getByRole('button', { name: markName(en.journal.lessonMode.marks.absent) })
        .className,
    ).toContain('bg-destructive-bg');
    expect(
      within(rowOf(1)).getByRole('button', { name: markName(en.journal.lessonMode.marks.present) })
        .className,
    ).toContain('bg-success-bg');
    fireEvent.click(screen.getByRole('button', { name: en.journal.entry.allPresent }));
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/all-present`)).toHaveLength(1);
    });
  });

  it('shows the kind of an exemption and no buttons', async () => {
    open();
    await section();
    const row = rowOf(5);
    expect(within(row).queryAllByRole('button')).toHaveLength(0);
    expect(row.textContent).toContain(en.journal.lessonMode.exempt.temporary);
  });

  // Owner, 4 December 2026: on a phone every student who left showed "Closed" under their name;
  // `07`, Exemptions: "the teacher works only with the students who are expected in the lesson".
  it('leaves out a student with a closed cell, in every tab, and keeps one whose closed cell holds an entry', async () => {
    open({
      seats: [
        { mark: 1 },
        { mark: null, closed: true },
        { mark: 1, closed: true },
        { mark: null, closed: true },
        { mark: null, exempt: 'temporary' },
      ],
      numbers: [1, null, null, 2, 3],
    });
    const part = await section();
    const rows = () =>
      [...part.querySelectorAll<HTMLElement>('[data-student]')].map((one) => one.dataset.student);
    // The members, then the exempt, then those folded as left or moved, as the page orders them.
    expect(rows()).toEqual([uid(101), uid(105), uid(103)]);
    // "Closed" stays only on the kept row whose closed cell holds a mark.
    expect(rowOf(1).textContent).not.toContain(en.journal.grid.closed);
    expect(rowOf(5).textContent).not.toContain(en.journal.grid.closed);
    expect(countOf('attendance')).toBe('1/1');
    fireEvent.click(tab(/^Classwork/));
    expect(rows()).toEqual([uid(101), uid(105), uid(103)]);
  });

  // A lesson opened before it starts (before 08:00): the server closes every cell until the start
  // (`closed`), yet the students expected in it keep their rows, read only, and a student who left
  // still has none. Before, lesson mode read `closed` alone and showed no one, "Attendance 0/0".
  it('lists the expected students of a lesson that has not started, read only, without one who left', async () => {
    open({
      ahead: true,
      seats: [
        { mark: null },
        { mark: null },
        { mark: null, closed: true },
        { mark: null, exempt: 'temporary' },
      ],
      numbers: [1, 2, null, 3],
    });
    const part = await section();
    const rows = () =>
      [...part.querySelectorAll<HTMLElement>('[data-student]')].map((one) => one.dataset.student);
    expect(rows()).toEqual([uid(101), uid(102), uid(104)]);
    for (const n of [1, 2]) {
      const row = rowOf(n);
      expect(
        within(row).queryByRole('button', { name: markName(en.journal.lessonMode.marks.present) }),
      ).toBeNull();
      expect(
        within(row).getByLabelText(en.journal.grid.attendance, { exact: true }).textContent,
      ).toBe('—');
    }
    expect(rowOf(4).textContent).toContain(en.journal.lessonMode.exempt.temporary);
    // The two expected students not exempt are the ones to mark once the lesson starts.
    expect(countOf('attendance')).toBe('0/2');
    fireEvent.click(tab(/^Classwork/));
    expect(rows()).toEqual([uid(101), uid(102), uid(104)]);
  });

  // Review of pull request #450, finding 1: a student whose cell is read as closed after their
  // entry failed (the leaving recorded while the phone was without a connection) keeps the row,
  // so the entry stays counted in the status line and its retry.
  it('keeps the row of a student whose cell closes while their mark is not saved', async () => {
    let answer = 0;
    let reads = 0;
    const grid = gridOf({ seats: [{ mark: null }, { mark: null }] });
    const closed = gridOf({ seats: [{ mark: null, closed: true }, { mark: 1 }] });
    open(
      { seats: [{ mark: null }, { mark: null }] },
      {
        [`GET /api/journal/journals/${JOURNAL}`]: () => {
          reads += 1;
          return json(reads === 1 ? grid : closed);
        },
        [`POST ${R}/attendance`]: (body) => {
          answer += 1;
          if (answer === 1) return Response.error();
          const saves = (body as { saves: { studentId: string; mark: number | null }[] }).saves;
          return json({
            cells: saves.map((one) => ({ studentId: one.studentId, mark: one.mark, version: 2 })),
            cleared: [],
            presentEarlier: [],
          });
        },
      },
    );
    await section();
    fireEvent.click(
      within(rowOf(1)).getByRole('button', { name: markName(en.journal.lessonMode.marks.late) }),
    );
    await waitFor(() => {
      expect(document.querySelector('[data-lesson-mode-status="failed"]')).not.toBeNull();
    });
    // Another student's save brings the read in which the first student's cell is closed.
    fireEvent.click(
      within(rowOf(2)).getByRole('button', {
        name: markName(en.journal.lessonMode.marks.present),
      }),
    );
    await waitFor(() => {
      expect(reads).toBeGreaterThan(1);
    });
    await waitFor(() => {
      expect(rowOf(1).textContent).toContain(en.journal.grid.closed);
    });
    expect(document.querySelector('[data-lesson-mode-status="failed"]')?.textContent).toContain(
      en.journal.lessonMode.status.notSaved_one.replace('{{count}}', '1'),
    );
  });

  it('keeps the row of a student whose cell closes while their number is not saved', async () => {
    let answer = 0;
    let reads = 0;
    const grid = gridOf({ seats: [{ mark: 1 }, { mark: 1 }] });
    const closed = gridOf({
      seats: [
        { mark: null, closed: true },
        { mark: 1, score: 7 },
      ],
    });
    open(
      { seats: [{ mark: 1 }, { mark: 1 }] },
      {
        [`GET /api/journal/journals/${JOURNAL}`]: () => {
          reads += 1;
          return json(reads === 1 ? grid : closed);
        },
        [`POST ${R}/scores`]: (body) => {
          answer += 1;
          if (answer === 1) return Response.error();
          const saves = (body as { saves: { studentId: string; score: number | null }[] }).saves;
          return json({
            cells: saves.map((one) => ({
              studentId: one.studentId,
              workId: WORK,
              score: one.score,
              percent: 70,
              notGraded: false,
              version: 2,
            })),
            works: [],
          });
        },
      },
    );
    await section();
    fireEvent.click(tab(/^Classwork/));
    fireEvent.change(boxOf(1), { target: { value: '8' } });
    fireEvent.blur(boxOf(1));
    await waitFor(() => {
      expect(boxOf(1).getAttribute('data-save-state')).toBe('failed');
    });
    fireEvent.change(boxOf(2), { target: { value: '7' } });
    fireEvent.blur(boxOf(2));
    await waitFor(() => {
      expect(reads).toBeGreaterThan(1);
    });
    await waitFor(() => {
      expect(rowOf(1).textContent).toContain(en.journal.grid.closed);
    });
    expect(document.querySelector('[data-lesson-mode-status="failed"]')?.textContent).toContain(
      en.journal.lessonMode.status.notSaved_one.replace('{{count}}', '1'),
    );
  });

  it('sends a mark that was not saved again on a tap, instead of clearing it', async () => {
    let answer = 0;
    const calls = open(
      { seats: [{ mark: null }] },
      {
        [`POST ${R}/attendance`]: (body) => {
          answer += 1;
          if (answer === 1) return Response.error();
          const saves = (body as { saves: { studentId: string; mark: number | null }[] }).saves;
          return json({
            cells: saves.map((one) => ({ studentId: one.studentId, mark: one.mark, version: 2 })),
            cleared: [],
            presentEarlier: [],
          });
        },
      },
    );
    await section();
    fireEvent.click(
      within(rowOf(1)).getByRole('button', { name: markName(en.journal.lessonMode.marks.late) }),
    );
    await waitFor(() => {
      expect(document.querySelector('[data-lesson-mode-status="failed"]')).not.toBeNull();
    });
    const late = within(rowOf(1)).getByRole('button', {
      name: markName(en.journal.lessonMode.marks.late),
    });
    await waitFor(() => {
      expect((late as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(late);
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/attendance`)).toHaveLength(2);
    });
    // The same mark again, never a clear.
    expect(posts(calls, `POST ${R}/attendance`)[1]?.body).toMatchObject({
      saves: [{ studentId: uid(101), mark: 2 }],
    });
  });
});

describe('a work made by typing its title', () => {
  it('adds a classwork from the title typed, and nothing from an untouched tab', async () => {
    const calls = open({ works: [] });
    await section();
    fireEvent.click(tab(/^Homework/));
    fireEvent.click(tab(/^Classwork/));
    expect(posts(calls, `POST ${R}/works`)).toHaveLength(0);
    const title = screen.getByRole('textbox', { name: en.journal.works.classworkTitle });
    fireEvent.change(title, { target: { value: 'Dictation' } });
    fireEvent.blur(title);
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/works`)).toHaveLength(1);
    });
    expect(posts(calls, `POST ${R}/works`)[0]?.body).toEqual({
      kind: 'classwork',
      title: 'Dictation',
    });
  });

  it('adds a second work from "+" and its title', async () => {
    const calls = open();
    await section();
    fireEvent.click(tab(/^Classwork/));
    fireEvent.click(screen.getByRole('button', { name: en.journal.lessonMode.add.classwork }));
    // Task 11.44: one Classwork tab; its two works are chosen inside it.
    expect(screen.getAllByRole('tab', { name: /^Classwork/ })).toHaveLength(1);
    const choices = within(
      screen.getByRole('group', { name: en.journal.lessonMode.works.label }),
    ).getAllByRole('button');
    expect(choices).toHaveLength(2);
    expect(choices[1]?.getAttribute('aria-pressed')).toBe('true');
    expect(choices[1]?.textContent).toContain(en.journal.lessonMode.works.new.classwork);
    const title = screen.getByRole('textbox', { name: en.journal.works.classworkTitle });
    expect((title as HTMLInputElement).value).toBe('');
    title.focus();
    fireEvent.change(title, { target: { value: 'Quiz' } });
    fireEvent.keyDown(title, { key: 'Enter' });
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/works`)[0]?.body).toEqual({
        kind: 'classwork',
        title: 'Quiz',
      });
    });
  });
});

// The owner, 5 December 2026: "CW and HW names are not auto saved until user clicks outside the
// active writing input box": a title is saved a moment after the last key.
describe('a title saved while typing', () => {
  it('renames a work a moment after the last key, on the title read, with no click outside', async () => {
    const calls = open(
      {},
      {
        [`PUT ${R}/plan-works/${PLAN_WORK}/title`]: (body) =>
          json({
            planWorkId: PLAN_WORK,
            itemId: uid(73),
            kind: 'classwork',
            title: (body as { title: string }).title,
            code: null,
          }),
      },
    );
    await section();
    fireEvent.click(tab(/^Classwork/));
    const title = screen.getByRole('textbox', { name: en.journal.works.classworkTitle });
    fireEvent.change(title, { target: { value: 'Dictation 2' } });
    expect(posts(calls, `PUT ${R}/plan-works/${PLAN_WORK}/title`)).toHaveLength(0);
    await waitFor(
      () => {
        expect(posts(calls, `PUT ${R}/plan-works/${PLAN_WORK}/title`)[0]?.body).toEqual({
          title: 'Dictation 2',
          baseTitle: 'Dictation',
        });
      },
      { timeout: 3000 },
    );
    // The field is kept across its own save and the read after it (not drawn again).
    await waitFor(() => {
      expect(posts(calls, `GET /api/journal/journals/${JOURNAL}`).length).toBeGreaterThan(1);
    });
    expect(screen.getByRole('textbox', { name: en.journal.works.classworkTitle })).toBe(title);
  });

  it('keeps what is typed while the work is added, and saves it on the new work', async () => {
    const grid = gridOf({ works: [] });
    const target = grid.lessons[1] as JournalLesson;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = open(
      { works: [] },
      {
        [`GET /api/journal/journals/${JOURNAL}`]: () => json(grid),
        [`POST ${R}/works`]: async (body) => {
          await held;
          const typed = body as { kind: 'classwork'; title: string };
          // The work as the server holds it: a plan work with no row yet.
          (target.works as JournalWork[]).push({
            ...classwork(null),
            id: null,
            planWorkId: uid(72),
            title: typed.title,
            version: null,
          });
          for (const row of grid.students) {
            (row.cells[1]?.works as unknown[] | undefined)?.push(workCell(null));
          }
          return json({
            planWorkId: uid(72),
            itemId: uid(73),
            kind: typed.kind,
            title: typed.title,
            code: null,
          });
        },
        [`PUT ${R}/plan-works/${uid(72)}/title`]: (body) =>
          json({
            planWorkId: uid(72),
            itemId: uid(73),
            kind: 'classwork',
            title: (body as { title: string }).title,
            code: null,
          }),
      },
    );
    await section();
    fireEvent.click(tab(/^Classwork/));
    const title = screen.getByRole('textbox', { name: en.journal.works.classworkTitle });
    fireEvent.change(title, { target: { value: 'Dict' } });
    fireEvent.blur(title);
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/works`)).toHaveLength(1);
    });
    // Typed while the work is being added.
    fireEvent.change(title, { target: { value: 'Dictation' } });
    release();
    await waitFor(
      () => {
        expect(posts(calls, `PUT ${R}/plan-works/${uid(72)}/title`)[0]?.body).toEqual({
          title: 'Dictation',
          baseTitle: 'Dict',
        });
      },
      { timeout: 3000 },
    );
    expect(posts(calls, `POST ${R}/works`)).toHaveLength(1);
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: en.journal.works.classworkTitle })
        .value,
    ).toBe('Dictation');
  });
});

describe('the numbers of a work', () => {
  // The owner, 5 December 2026: "Jami ball ... has always placeholder value. Remove that": the
  // teacher types the total; the journal's last total is not offered.
  it('keeps the boxes off until the total is set, and offers no total: the one typed is sent', async () => {
    const calls = open({ works: [classwork(null)], lastTotal: 25 });
    await section();
    fireEvent.click(tab(/^Classwork/));
    expect((boxOf(1) as HTMLInputElement).disabled).toBe(true);
    expect(document.querySelector('[data-lesson-mode-out-of]')?.textContent).toBe('');
    const total = screen.getByRole('textbox', { name: en.journal.lessonMode.total });
    expect(total.getAttribute('placeholder')).toBeNull();
    fireEvent.focus(total);
    fireEvent.keyDown(total, { key: 'Enter' });
    fireEvent.blur(total);
    expect(posts(calls, `PUT ${R}/works/total`)).toHaveLength(0);
    fireEvent.change(total, { target: { value: '25' } });
    fireEvent.blur(total);
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/works/total`)[0]?.body).toMatchObject({
        column: { workId: WORK },
        total: 25,
      });
    });
  });

  it('shows "/ total" and saves "7,5" as 7.5', async () => {
    const calls = open();
    await section();
    fireEvent.click(tab(/^Classwork/));
    expect(within(rowOf(1)).getByText('/ 10')).toBeTruthy();
    const box = boxOf(1);
    expect(box.getAttribute('inputmode')).toBe('decimal');
    fireEvent.change(box, { target: { value: '7,5' } });
    fireEvent.blur(box);
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/scores`)[0]?.body).toMatchObject({
        saves: [{ studentId: uid(101), column: { workId: WORK }, score: 7.5 }],
      });
    });
    // No extra buttons on the rows (`07`, The keyboard): the number has its box only; the row's
    // comment button, at the end of the name's line, is the one other (owner, 4 December 2026),
    // with the ⋮ of "Not in this group" beside it (task 11.56, requirement changed: owner,
    // 7 December 2026).
    expect(
      within(rowOf(1))
        .queryAllByRole('button')
        .filter(
          (one) =>
            !one.hasAttribute('data-lesson-mode-comment') && !one.hasAttribute('data-roster-menu'),
        ),
    ).toHaveLength(0);
  });

  it('keeps a number over the total in its box, marked, with its reason in the status line', async () => {
    const calls = open();
    await section();
    fireEvent.click(tab(/^Classwork/));
    const box = boxOf(1);
    fireEvent.change(box, { target: { value: '12' } });
    fireEvent.blur(box);
    await waitFor(() => {
      expect(box.getAttribute('aria-invalid')).toBe('true');
    });
    expect((box as HTMLInputElement).value).toBe('12');
    expect(document.querySelector('[data-lesson-mode-status]')?.textContent).toBe(
      en.journal.works.amount.replace('{{total}}', '10'),
    );
    expect(posts(calls, `POST ${R}/scores`)).toHaveLength(0);
  });

  it('shows saving, saved and not saved in the box and the status line, and a tap tries again', async () => {
    let answer = 0;
    const calls = open(
      {},
      {
        [`POST ${R}/scores`]: (body) => {
          answer += 1;
          if (answer === 1) return Response.error();
          const saves = (body as { saves: { studentId: string; score: number | null }[] }).saves;
          return json({
            cells: saves.map((one) => ({
              studentId: one.studentId,
              workId: WORK,
              score: one.score,
              percent: 80,
              notGraded: false,
              version: 2,
            })),
            works: [],
          });
        },
      },
    );
    await section();
    fireEvent.click(tab(/^Classwork/));
    const box = boxOf(1);
    fireEvent.change(box, { target: { value: '8' } });
    fireEvent.blur(box);
    // On its way: the soft border of the box and "Saving…" in the line.
    expect(boxOf(1).getAttribute('data-save-state')).toBe('saving');
    expect(boxOf(1).className).toContain('border-dashed');
    expect(document.querySelector('[data-lesson-mode-status="saving"]')?.textContent).toBe(
      en.journal.lessonMode.status.saving,
    );
    await waitFor(() => {
      expect(document.querySelector('[data-lesson-mode-status="failed"]')?.textContent).toContain(
        en.journal.lessonMode.status.notSaved_one.replace('{{count}}', '1'),
      );
    });
    expect(boxOf(1).getAttribute('data-save-state')).toBe('failed');
    fireEvent.click(boxOf(1));
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/scores`)).toHaveLength(2);
    });
    await waitFor(() => {
      expect(document.querySelector('[data-lesson-mode-status="saved"]')?.textContent).toBe(
        en.journal.lessonMode.status.allSaved,
      );
    });
  });

  // Review correction 1: the counter and "Mark the rest not graded" wait for the same students,
  // the present and the late ones; an absent student and one with no mark yet are left.
  it('marks the rest not graded with one call, filling the late student and leaving the unmarked one, and the counter is full', async () => {
    const calls = open({
      seats: [{ mark: 1, score: 5 }, { mark: 0 }, { mark: 2 }, { mark: null }],
    });
    await section();
    fireEvent.click(tab(/^Classwork/));
    expect(countOf('classwork')).toBe('1/2');
    fireEvent.click(screen.getByRole('button', { name: en.journal.lessonMode.rest.action }));
    // One action: the button waits while it is on its way, so a second tap sends nothing.
    fireEvent.click(screen.getByRole('button', { name: en.journal.lessonMode.rest.action }));
    await waitFor(() => {
      expect(document.querySelector('[data-lesson-mode-status]')?.textContent).toBe(
        en.journal.lessonMode.rest.filled_one.replace('{{count}}', '1'),
      );
    });
    expect(posts(calls, `POST ${R}/not-graded`)).toHaveLength(1);
    expect(posts(calls, `POST ${R}/not-graded`)[0]?.body).toEqual({ workIds: [WORK] });
    await waitFor(() => {
      expect(countOf('classwork')).toBe('2/2');
    });
    expect((boxOf(3) as HTMLInputElement).value).toBe('-');
    expect((boxOf(4) as HTMLInputElement).value).toBe('');
    // Task 11.43: the absent student has no classwork box, the mark's word in its place.
    expect(rowOf(2).querySelector('[data-classwork-closed]')?.textContent).toBe(
      en.journal.lessonMode.marks.absent,
    );
  });

  it('reports the cells it left as they were', async () => {
    open(
      {},
      {
        [`POST ${R}/not-graded`]: () =>
          json({
            filled: [{ studentId: uid(103), workId: WORK, version: 2 }],
            skipped: [{ studentId: uid(101), workId: WORK }],
          }),
      },
    );
    await section();
    fireEvent.click(tab(/^Classwork/));
    fireEvent.click(screen.getByRole('button', { name: en.journal.lessonMode.rest.action }));
    await waitFor(() => {
      expect(document.querySelector('[data-lesson-mode-status]')?.textContent).toBe(
        en.journal.lessonMode.rest.skipped_one.replace('{{count}}', '1'),
      );
    });
  });

  it('grows the counter of a work as a number is saved', async () => {
    open();
    await section();
    fireEvent.click(tab(/^Classwork/));
    expect(countOf('classwork')).toBe('0/2');
    fireEvent.change(boxOf(1), { target: { value: '6' } });
    fireEvent.blur(boxOf(1));
    await waitFor(() => {
      expect(countOf('classwork')).toBe('1/2');
    });
  });

  it('names a refused "Mark the rest not graded" in the tab', async () => {
    open({}, { [`POST ${R}/not-graded`]: () => refusal('work_total_missing', 409) });
    await section();
    fireEvent.click(tab(/^Classwork/));
    fireEvent.click(screen.getByRole('button', { name: en.journal.lessonMode.rest.action }));
    await waitFor(() => {
      expect(document.querySelector('[data-lesson-mode-status="message"]')).not.toBeNull();
    });
  });

  it('sends the correction with "Mark the rest not graded" while the Academic Vice Principal corrects', async () => {
    const calls = open(
      {
        enters: false,
        lock: { ...OPEN_LOCK, window: 'locked', canCorrect: true },
        role: 'academic_vice_principal',
      },
      {},
    );
    await section();
    // The edit period lists a plain locked lesson behind its button.
    fireEvent.click(screen.getByRole('button', { name: /^Show \d+ locked lesson/ }));
    const correct = await screen.findAllByRole('button', { name: en.journal.locks.correct });
    fireEvent.click(correct[correct.length - 1] as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'A mark typed in the wrong row' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.locks.startCorrecting }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    fireEvent.click(tab(/^Classwork/));
    fireEvent.click(await screen.findByRole('button', { name: en.journal.lessonMode.rest.action }));
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/not-graded`)[0]?.body).toEqual({
        workIds: [WORK],
        correction: { reason: 'A mark typed in the wrong row' },
      });
    });
  });

  it('marks a work not held from its tab, after the confirmation names the count', async () => {
    const calls = open(
      { seats: [{ mark: 1, score: 5 }, { mark: 1 }] },
      {
        [`PUT ${R}/works/not-held`]: (body) =>
          (body as { confirm: boolean }).confirm
            ? json({
                id: WORK,
                kind: 'classwork',
                total: 10,
                notHeld: true,
                title: null,
                version: 2,
              })
            : refusal('not_held_confirm', 409),
      },
    );
    await section();
    fireEvent.click(tab(/^Classwork/));
    fireEvent.click(
      screen.getByRole('button', {
        name: en.journal.lessonMode.more.replace('{{name}}', 'Dictation'),
      }),
    );
    fireEvent.click(await screen.findByRole('menuitem', { name: en.journal.lessonMode.notHeld }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain(
      en.journal.lessonMode.notHeldNumbers_one.replace('{{count}}', '1'),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.lessonMode.notHeld }));
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/works/not-held`)).toHaveLength(2);
    });
    expect(posts(calls, `PUT ${R}/works/not-held`)[1]?.body).toMatchObject({
      column: { workId: WORK },
      notHeld: true,
      confirm: true,
    });
  });
});

describe('the topic', () => {
  it('is a field that saves when it is left', async () => {
    const calls = open();
    await section();
    const field = screen.getByRole('textbox', { name: en.journal.card.topic });
    fireEvent.change(field, { target: { value: 'Fractions and decimals' } });
    fireEvent.blur(field);
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/topic`)[0]?.body).toEqual({
        topic: 'Fractions and decimals',
        baseTopic: 'Fractions',
      });
    });
  });

  it('is read only where the reader may not enter, with "Ask to edit this lesson" for an unlock', async () => {
    const calls = open(
      { enters: false, lock: LOCKED },
      { [`POST ${R}/unlocks`]: () => json({}, 201) },
    );
    await section();
    expect(screen.queryByRole('textbox', { name: en.journal.card.topic })).toBeNull();
    expect(document.querySelector('[data-lesson-mode-topic]')?.textContent).toBe('Fractions');
    fireEvent.click(screen.getByRole('button', { name: en.journal.card.askToEdit }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'A mark was missed' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.locks.send }));
    await waitFor(() => {
      expect(posts(calls, `POST ${R}/unlocks`)).toHaveLength(1);
    });
  });

  it('shows no ask where the reader may not ask for an unlock, and the values as text', async () => {
    open({ enters: false, seats: [{ mark: 1, score: 6 }] });
    await section();
    expect(screen.queryByRole('button', { name: en.journal.card.askToEdit })).toBeNull();
    fireEvent.click(tab(/^Classwork/));
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(rowOf(1).textContent).toContain('6');
  });
});

/** Task 11.44: a classwork of its own, the `n`th of the lesson. */
const classworkNo = (n: number, total: number | null = 10): JournalWork => ({
  ...classwork(total),
  id: uid(700 + n),
  planWorkId: uid(750 + n),
  title: `Work ${String(n)}`,
  position: n,
});

const PIXEL = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
);

describe('task 11.44: numbers and photos', () => {
  it("starts each row with the student's number of the main list and photo, on every tab; a tap opens the photo", async () => {
    const calls = open(
      { numbers: [1, 2, 3, null, 4], photos: [1] },
      {
        [`GET /api/people/students/${uid(101)}/photo`]: () =>
          new Response(new Blob([PIXEL], { type: 'image/png' }), {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          }),
      },
    );
    await section();
    const numberOf = (n: number) =>
      rowOf(n).querySelector('[data-student-number]')?.textContent ?? null;
    expect([1, 2, 3, 4, 5].map(numberOf)).toEqual(['1', '2', '3', '', '4']);
    // The exempt student (5) keeps a number; the one folded as left or moved (4) has none.
    expect(rowOf(4).querySelector('[data-student-photo]')).not.toBeNull();
    // A student without a photo: the initials and nothing to open.
    expect(rowOf(2).querySelector('[data-student-photo]')?.tagName).toBe('SPAN');
    fireEvent.click(tab(/^Classwork/));
    expect(numberOf(1)).toBe('1');
    expect(numberOf(4)).toBe('');
    const button = within(rowOf(1)).getByRole('button', {
      name: en.journal.grid.photoOpen.replace('{{name}}', 'Zokirov Ali'),
    });
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(dialog.querySelector('[data-student-photo-large]')?.getAttribute('src')).toMatch(
        /^data:image\/png;base64,/,
      );
    });
    expect(calls.filter((call) => call.route.endsWith('/photo')).map((call) => call.route)).toEqual(
      [`GET /api/people/students/${uid(101)}/photo`],
    );
  });
});

describe('task 11.44: the three tabs and the works of a kind', () => {
  it('are three tabs, each with its name and its counter under it, whatever the works', async () => {
    open({ works: [classworkNo(1), classworkNo(2), classworkNo(3)] });
    await section();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((one) => one.getAttribute('data-lesson-mode-tab'))).toEqual([
      'attendance',
      'classwork',
      'homework',
    ]);
    for (const one of tabs) {
      const parts = [...one.children].map((child) =>
        child.hasAttribute('data-lesson-mode-count') ? 'count' : 'name',
      );
      expect(parts).toEqual(['name', 'count']);
    }
    expect(document.querySelector('[data-lesson-mode-tabs]')?.className).not.toContain(
      'overflow-x',
    );
  });

  it('chooses two to four works side by side inside the tab, each with its own counter, and keeps the choice', async () => {
    open({
      works: [classworkNo(1), classworkNo(2)],
      seats: [{ mark: 1, score: 5 }, { mark: 1 }],
    });
    await section();
    fireEvent.click(tab(/^Classwork/));
    const group = screen.getByRole('group', { name: en.journal.lessonMode.works.label });
    const choices = within(group).getAllByRole('button');
    expect(choices.map((one) => one.textContent)).toEqual(['Work 1' + '1/2', 'Work 2' + '1/2']);
    fireEvent.click(choices[1] as HTMLElement);
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: en.journal.works.classworkTitle })
        .value,
    ).toBe('Work 2');
    fireEvent.click(tab(/^Attendance/));
    fireEvent.click(tab(/^Classwork/));
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: en.journal.works.classworkTitle })
        .value,
    ).toBe('Work 2');
  });

  it('chooses five works or more from a list', async () => {
    open({ works: [1, 2, 3, 4, 5].map((n) => classworkNo(n)) });
    await section();
    fireEvent.click(tab(/^Classwork/));
    expect(screen.queryByRole('group', { name: en.journal.lessonMode.works.label })).toBeNull();
    const select = screen.getByRole('combobox', { name: en.journal.lessonMode.works.choose });
    expect(within(select).getAllByRole('option')).toHaveLength(5);
    fireEvent.change(select, {
      target: { value: (select as HTMLSelectElement).options[4]?.value },
    });
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: en.journal.works.classworkTitle })
        .value,
    ).toBe('Work 5');
  });

  it('counts a kind with several works by students: done once every work waiting for them has an entry', () => {
    const at = (score: number | null, notGraded = false) => ({
      ...workCell(score, notGraded),
      onAbsent: false,
    });
    const withWorks = (mark: number | null, works: ReturnType<typeof at>[]) => {
      const one = student(1, 'Zokirov', 'Ali', { mark }, works.length);
      const cell = one.cells[1];
      if (cell !== undefined) Object.assign(cell, { works });
      return one;
    };
    const students = [
      withWorks(1, [at(5), at(6)]), // done in both
      withWorks(1, [at(5), at(null)]), // waits for the second
      withWorks(0, [at(null), at(null)]), // absent: no classwork waits for them
      withWorks(2, [at(null, true), at(7)]), // "-" and a number
    ];
    expect(kindCount(students, 1, [0, 1], 'classwork')).toEqual({ done: 2, of: 3 });
    // One work: exactly the work's own counter.
    expect(kindCount(students, 1, [1], 'classwork')).toEqual(tabCount(students, 1, 1));
    expect(kindCount(students, 1, [], 'classwork')).toEqual(tabCount(students, 1, -1));
    // A homework waits for every student, the absent one too (task 11.43).
    expect(kindCount(students, 1, [0, 1], 'homework')).toEqual({ done: 2, of: 4 });
  });
});

describe('task 11.44: the topic saved while typing', () => {
  // Found by its mark: its name ends with its save sign ("Topic Saved").
  const field = () => {
    const found = document.querySelector<HTMLElement>('[data-lesson-mode-topic-field]');
    expect(found).not.toBeNull();
    return found as HTMLElement;
  };
  const stateOf = () =>
    document
      .querySelector('[data-lesson-mode-topic-state]')
      ?.getAttribute('data-lesson-mode-topic-state');
  const KEY = topicDraftKey('m.ergasheva', LESSON);

  it('saves a moment after the last key, once, and keeps the field and its focus through the read after it', async () => {
    window.sessionStorage.clear();
    const calls = open();
    await section();
    field().focus();
    fireEvent.change(field(), { target: { value: 'Fractions a' } });
    // Nothing is sent before the pause: 500 ms after a key, and 500 ms after the next key (the
    // pause starts again with each key, so 1,000 ms after the first one nothing is sent yet).
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(0);
    fireEvent.change(field(), { target: { value: 'Fractions and' } });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(0);
    // The draft is kept in the tab at once.
    expect(JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null')).toEqual({
      topic: 'Fractions and',
      code: '',
      baseTopic: 'Fractions',
      baseCode: '',
    });
    await waitFor(
      () => {
        expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(1);
      },
      { timeout: 2000 },
    );
    expect(posts(calls, `PUT ${R}/topic`)[0]?.body).toEqual({
      topic: 'Fractions and',
      baseTopic: 'Fractions',
    });
    await waitFor(() => {
      expect(stateOf()).toBe('saved');
    });
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
    expect(document.activeElement).toBe(field());
    expect((field() as HTMLInputElement).value).toBe('Fractions and');
    // One save, whatever time passes after it.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(1);
  });

  it('saves at once on Enter, with no second save after the pause', async () => {
    window.sessionStorage.clear();
    const calls = open();
    await section();
    fireEvent.change(field(), { target: { value: 'Decimals' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(1);
  });

  it('sends the keys typed during a save in one more save, on the text just saved as its base', async () => {
    window.sessionStorage.clear();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    const calls = open(
      {},
      {
        [`PUT ${R}/topic`]: async (body) => {
          if (first) {
            first = false;
            await held;
          }
          return json({
            itemId: uid(73),
            topic: (body as { topic: string }).topic,
            topicCode: null,
          });
        },
      },
    );
    await section();
    fireEvent.change(field(), { target: { value: 'Ratios' } });
    fireEvent.blur(field());
    await waitFor(() => {
      expect(stateOf()).toBe('saving');
    });
    fireEvent.change(field(), { target: { value: 'Ratios and rates' } });
    fireEvent.blur(field());
    release();
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(2);
    });
    expect(posts(calls, `PUT ${R}/topic`).map((call) => call.body)).toEqual([
      { topic: 'Ratios', baseTopic: 'Fractions' },
      { topic: 'Ratios and rates', baseTopic: 'Ratios' },
    ]);
  });

  it('shows "Not saved" and keeps the text and the draft when the save gets no answer; a tap tries again', async () => {
    window.sessionStorage.clear();
    let fail = true;
    const calls = open(
      {},
      {
        [`PUT ${R}/topic`]: (body) =>
          fail
            ? Response.error()
            : json({ itemId: uid(73), topic: (body as { topic: string }).topic, topicCode: null }),
      },
    );
    await section();
    fireEvent.change(field(), { target: { value: 'Percent' } });
    fireEvent.blur(field());
    await waitFor(() => {
      expect(stateOf()).toBe('failed');
    });
    expect((field() as HTMLInputElement).value).toBe('Percent');
    expect(window.sessionStorage.getItem(KEY)).not.toBeNull();
    // The banner of the top bar says a save failed (the warning before leaving follows it). It is
    // drawn a render after the field: the field's state reaches the unsent store in an effect
    // (CI of pull request #452 read it before that render).
    expect(await screen.findByRole('button', { name: en.unsent.failed })).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: en.journal.lessonMode.topicState.retry }));
    await waitFor(() => {
      expect(stateOf()).toBe('saved');
    });
    expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(2);
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });

  it('asks when someone else changed the topic: "Save mine" sends on the saved topic, and a retry asks again', async () => {
    window.sessionStorage.clear();
    const calls = open({ staleTopic: 'Theirs' });
    await section();
    fireEvent.change(field(), { target: { value: 'Mine' } });
    fireEvent.blur(field());
    let dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('[data-topic-typed]')?.textContent).toBe('Mine');
    // The topic someone else saved is read before the question (code review finding 5).
    expect(dialog.querySelector('[data-topic-saved]')?.textContent).toBe('Theirs');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // The retry of a refusal "changed" asks again instead of sending on the old base.
    fireEvent.click(screen.getByRole('button', { name: en.journal.lessonMode.topicState.retry }));
    dialog = await screen.findByRole('dialog');
    expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(1);
    fireEvent.click(
      within(dialog).getByRole('button', { name: en.journal.lessonMode.topicChanged.saveMine }),
    );
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(2);
    });
    expect(posts(calls, `PUT ${R}/topic`)[1]?.body).toEqual({
      topic: 'Mine',
      baseTopic: 'Theirs',
    });
  });

  it('"Keep the saved one" takes the saved topic and drops the draft', async () => {
    window.sessionStorage.clear();
    open({ staleTopic: 'Theirs' });
    await section();
    fireEvent.change(field(), { target: { value: 'Mine' } });
    fireEvent.blur(field());
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(dialog).getByRole('button', { name: en.journal.lessonMode.topicChanged.keepSaved }),
    );
    expect((field() as HTMLInputElement).value).toBe('Theirs');
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });

  it('puts a draft back after a reload and sends it on the base it was typed on', async () => {
    window.sessionStorage.clear();
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({ topic: 'Typed before', code: '', baseTopic: 'Fractions', baseCode: '' }),
    );
    const calls = open();
    await section();
    expect((field() as HTMLInputElement).value).toBe('Typed before');
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/topic`)[0]?.body).toEqual({
        topic: 'Typed before',
        baseTopic: 'Fractions',
      });
    });
  });

  it('asks about a draft put back after a reload when someone else changed the topic since', async () => {
    window.sessionStorage.clear();
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({ topic: 'Typed before', code: '', baseTopic: 'Fractions', baseCode: '' }),
    );
    open({ staleTopic: 'Theirs' });
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('[data-topic-saved]')?.textContent).toBe('Theirs');
    expect(dialog.querySelector('[data-topic-typed]')?.textContent).toBe('Typed before');
    expect(stateOf()).toBe('failed');
    expect((field() as HTMLInputElement).value).toBe('Typed before');
  });

  it('names the topic in the unsent banner while it is typed and not saved', async () => {
    window.sessionStorage.clear();
    open();
    await section();
    fireEvent.change(field(), { target: { value: 'Typed' } });
    expect(await screen.findByRole('button', { name: en.unsent.typed })).toBeTruthy();
  });

  it('takes in a topic read later into a field with nothing unsent, and saves on it as its base', async () => {
    window.sessionStorage.clear();
    const grid = { topic: 'Fractions' };
    let reads = 0;
    const calls = open(
      {},
      {
        [`GET /api/journal/journals/${JOURNAL}`]: () => {
          reads += 1;
          const read = gridOf({});
          // From the second read on, someone else's topic is stored.
          if (reads > 1) grid.topic = 'Theirs';
          Object.assign(read.lessons[1] ?? {}, { topic: grid.topic });
          return json(read);
        },
      },
    );
    await section();
    // A mark saved reads the journal again.
    fireEvent.click(within(rowOf(1)).getByRole('button', { name: markName('Present') }));
    await waitFor(() => {
      expect((field() as HTMLInputElement).value).toBe('Theirs');
    });
    fireEvent.change(field(), { target: { value: 'Theirs, and more' } });
    fireEvent.blur(field());
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/topic`)[0]?.body).toEqual({
        topic: 'Theirs, and more',
        baseTopic: 'Theirs',
      });
    });
  });

  it('says a refusal of the server under the field, keeps the text, and does not send it again on a tap', async () => {
    window.sessionStorage.clear();
    const calls = open({}, { [`PUT ${R}/topic`]: () => refusal('plan_closed', 409) });
    await section();
    fireEvent.change(field(), { target: { value: 'Refused' } });
    fireEvent.blur(field());
    await waitFor(() => {
      expect(document.querySelector('[data-lesson-mode-topic-refusal]')?.textContent).toBe(
        en.errors.plan_closed,
      );
    });
    expect((field() as HTMLInputElement).value).toBe('Refused');
    expect(
      screen.queryByRole('button', { name: en.journal.lessonMode.topicState.retry }),
    ).toBeNull();
    fireEvent.click(field());
    // Leaving the field and Enter send nothing either while the refused text is shown.
    fireEvent.blur(field());
    fireEvent.keyDown(field(), { key: 'Enter' });
    fireEvent.blur(field());
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(1);
    // A change is sent again.
    fireEvent.change(field(), { target: { value: 'Refused, changed' } });
    fireEvent.blur(field());
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(2);
    });
  });

  it('does not send a refused topic code again, a space typed after it included', async () => {
    window.sessionStorage.clear();
    const calls = open(
      { codesOn: true },
      { [`PUT ${R}/topic`]: () => refusal('plan_closed', 409) },
    );
    await section();
    const code = screen.getByRole('textbox', { name: en.plans.codes.topicCode });
    fireEvent.change(code, { target: { value: 'A1 ' } });
    fireEvent.blur(code);
    await waitFor(() => {
      expect(document.querySelector('[data-lesson-mode-topic-refusal]')).not.toBeNull();
    });
    expect(posts(calls, `PUT ${R}/topic`)[0]?.body).toMatchObject({ topicCode: 'A1' });
    fireEvent.blur(code);
    fireEvent.keyDown(code, { key: 'Enter' });
    fireEvent.blur(field());
    fireEvent.keyDown(field(), { key: 'Enter' });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(1);
  });

  it("never puts back another account's draft", async () => {
    window.sessionStorage.clear();
    window.sessionStorage.setItem(
      topicDraftKey('another.login', LESSON),
      JSON.stringify({ topic: 'Not mine', code: '', baseTopic: 'Fractions', baseCode: '' }),
    );
    const calls = open();
    await section();
    expect((field() as HTMLInputElement).value).toBe('Fractions');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(posts(calls, `PUT ${R}/topic`)).toHaveLength(0);
  });

  it('keeps a draft of a lesson locked since under its read-only topic until Discard', async () => {
    window.sessionStorage.clear();
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({ topic: 'Typed before', code: '', baseTopic: 'Fractions', baseCode: '' }),
    );
    open({ enters: false, lock: LOCKED });
    await section();
    const line = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-lesson-mode-topic-draft]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(line.textContent).toContain('Typed before');
    expect(window.sessionStorage.getItem(KEY)).not.toBeNull();
    fireEvent.click(within(line).getByRole('button', { name: en.journal.lessonMode.discard }));
    expect(document.querySelector('[data-lesson-mode-topic-draft]')).toBeNull();
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });

  it('sends the save when the field leaves the screen during the pause', async () => {
    window.sessionStorage.clear();
    const calls = open();
    await section();
    fireEvent.change(field(), { target: { value: 'Left quickly' } });
    fireEvent.click(screen.getByRole('button', { name: en.journal.lessonMode.previousLesson }));
    // The unsent banner of the top bar was there while the topic was typed.
    await waitFor(() => {
      expect(posts(calls, `PUT ${R}/topic`)[0]?.body).toEqual({
        topic: 'Left quickly',
        baseTopic: 'Fractions',
      });
    });
  });

  it('switches no other action off while the topic is on its way', async () => {
    window.sessionStorage.clear();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    open(
      {},
      {
        [`PUT ${R}/topic`]: async (body) => {
          await held;
          return json({
            itemId: uid(73),
            topic: (body as { topic: string }).topic,
            topicCode: null,
          });
        },
      },
    );
    await section();
    fireEvent.change(field(), { target: { value: 'Slow' } });
    fireEvent.blur(field());
    await waitFor(() => {
      expect(stateOf()).toBe('saving');
    });
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: en.journal.entry.allPresent }).disabled,
    ).toBe(false);
    fireEvent.click(tab(/^Classwork/));
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: en.journal.lessonMode.rest.action })
        .disabled,
    ).toBe(false);
    release();
  });
});

describe('comments on a phone (owner, 4 December 2026)', () => {
  const commentButton = (n: number) => {
    const [last, first] = NAMES[n - 1] ?? ['', ''];
    return within(rowOf(n)).queryByRole('button', {
      name: en.journal.lessonMode.comment.replace('{{name}}', `${last} ${first}`),
    });
  };
  const saved = (body: unknown) => {
    const save = body as { on: Record<string, string>; body: string; visibility: string };
    return json({
      id: uid(90),
      ...save.on,
      lessonId: save.on.lessonId ?? null,
      workId: save.on.workId ?? null,
      body: save.body,
      visibility: save.visibility,
      version: 1,
      changedBy: 'Karimova Aziza',
      changedAt: '2026-10-27T09:00:00.000Z',
    });
  };

  it("offers a comment on each row of the attendance tab but the exempt student's", async () => {
    open();
    await section();
    for (const n of [1, 2, 3, 4]) expect(commentButton(n)).not.toBeNull();
    expect(commentButton(5)).toBeNull();
    expect(
      document.querySelectorAll('[data-lesson-mode-comment="written"]'),
      'no comment written yet',
    ).toHaveLength(0);
  });

  it("opens the mark's comment with the lesson's note, and sends the mark's comment", async () => {
    const calls = open({}, { 'PUT /api/journal/comments': saved });
    await section();
    fireEvent.click(commentButton(1) as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('region', { name: en.journal.comments.targets.mark }),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole('region', { name: en.journal.comments.targets.note }),
    ).toBeTruthy();
    const mark = within(dialog).getByRole('region', { name: en.journal.comments.targets.mark });
    fireEvent.change(within(mark).getByRole('textbox'), { target: { value: 'Worked well.' } });
    // The owner, 5 December 2026: saved a moment after the last key, with no Save button.
    expect(within(mark).queryByRole('button', { name: en.journal.comments.save })).toBeNull();
    await waitFor(
      () => {
        expect(posts(calls, 'PUT /api/journal/comments')).toHaveLength(1);
      },
      { timeout: 3000 },
    );
    expect(posts(calls, 'PUT /api/journal/comments')[0]?.body).toMatchObject({
      on: { target: 'mark', lessonId: LESSON, studentId: uid(101) },
      body: 'Worked well.',
    });
  });

  it("opens a number's comment from the classwork tab, and sends it on the work", async () => {
    const calls = open({}, { 'PUT /api/journal/comments': saved });
    await section();
    fireEvent.click(tab(/^Classwork/u));
    await waitFor(() => {
      expect(commentButton(1)).not.toBeNull();
    });
    expect(commentButton(5), 'none for the exempt student').toBeNull();
    fireEvent.click(commentButton(1) as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    const work = within(dialog).getByRole('region', { name: en.journal.comments.targets.work });
    fireEvent.change(within(work).getByRole('textbox'), { target: { value: 'Neat work.' } });
    fireEvent.blur(within(work).getByRole('textbox'));
    await waitFor(() => {
      expect(posts(calls, 'PUT /api/journal/comments')).toHaveLength(1);
    });
    expect(posts(calls, 'PUT /api/journal/comments')[0]?.body).toMatchObject({
      on: { target: 'work', lessonId: LESSON, workId: WORK, studentId: uid(101) },
      body: 'Neat work.',
    });
  });

  it('offers no comment to write on a lesson the reader may not enter, only one written, to read', async () => {
    const grid = gridOf({ enters: false });
    const second = grid.students[1];
    if (second !== undefined) {
      Object.assign(second, {
        comments: [
          {
            id: uid(91),
            target: 'mark',
            studentId: second.id,
            lessonId: LESSON,
            workId: null,
            body: 'Came late from the doctor.',
            visibility: 'staff',
            version: 1,
            changedBy: 'Karimova Aziza',
            changedAt: '2026-10-27T09:00:00.000Z',
            resolution: null,
          },
        ],
      });
    }
    open({ enters: false }, { [`GET /api/journal/journals/${JOURNAL}`]: () => json(grid) });
    await section();
    await waitFor(() => {
      expect(commentButton(2)?.getAttribute('data-lesson-mode-comment')).toBe('written');
    });
    for (const n of [1, 3, 4, 5]) expect(commentButton(n)).toBeNull();
  });

  it.each([
    ['an enterable lesson', true],
    ['a lesson the reader may not enter', false],
  ])(
    "counts the lesson's note alone as a comment written, on %s (review of #447, finding 1)",
    async (_name, enters) => {
      const grid = gridOf({ enters });
      const second = grid.students[1];
      if (second !== undefined) {
        Object.assign(second, {
          comments: [
            {
              id: uid(92),
              target: 'note',
              studentId: second.id,
              lessonId: LESSON,
              workId: null,
              body: 'Brought a letter from home.',
              visibility: 'staff',
              version: 1,
              changedBy: 'Karimova Aziza',
              changedAt: '2026-10-27T09:00:00.000Z',
              resolution: null,
            },
          ],
        });
      }
      open({ enters }, { [`GET /api/journal/journals/${JOURNAL}`]: () => json(grid) });
      await section();
      await waitFor(() => {
        expect(commentButton(2)?.getAttribute('data-lesson-mode-comment')).toBe('written');
      });
      fireEvent.click(commentButton(2) as HTMLElement);
      const dialog = await screen.findByRole('dialog');
      const note = within(dialog).getByRole('region', { name: en.journal.comments.targets.note });
      expect(within(note).getByRole('textbox')).toHaveProperty(
        'value',
        'Brought a letter from home.',
      );
    },
  );

  // Task 11.61 (`07`, Comments-only journals): "Lesson mode shows the student list with the
  // comment button only", and the button opens the lesson's note alone.
  it('shows a comments-only lesson as the students with the comment button only', async () => {
    const grid = gridOf({ enters: true });
    Object.assign(grid.journal, { attendanceOnly: true, commentsOnly: true });
    for (const lesson of grid.lessons) Object.assign(lesson, { works: [], canEnterWorks: false });
    open({ enters: true }, { [`GET /api/journal/journals/${JOURNAL}`]: () => json(grid) });
    const found = await section();
    expect(found.querySelector('[data-lesson-mode-list="notes"]')).not.toBeNull();
    expect(found.querySelector('[data-lesson-mode-list="attendance"]')).toBeNull();
    expect(within(found).queryByRole('button', { name: en.journal.entry.allPresent })).toBeNull();
    expect(
      within(rowOf(1)).queryByRole('button', { name: en.journal.lessonMode.marks.present }),
    ).toBeNull();
    fireEvent.click(commentButton(1) as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('region', { name: en.journal.comments.targets.note }),
    ).toBeDefined();
    expect(
      within(dialog).queryByRole('region', { name: en.journal.comments.targets.mark }),
    ).toBeNull();
  });

  // Task 11.59 (`07`, Entering data, Comments): the third choice, and who resolved it, when and
  // with what note, shown to the writer.
  it('offers "for the tutor" and shows the comment open, then resolved with its note', async () => {
    const grid = gridOf();
    const second = grid.students[1];
    const tutorNote = (
      resolution: { note: string; resolvedBy: string; resolvedAt: string } | null,
    ) => ({
      id: uid(93),
      target: 'note',
      studentId: second?.id ?? '',
      lessonId: LESSON,
      workId: null,
      body: 'Slept through the lesson.',
      visibility: 'tutor',
      version: 2,
      changedBy: 'Karimova Aziza',
      changedAt: '2026-10-27T09:00:00.000Z',
      resolution,
    });
    if (second !== undefined) Object.assign(second, { comments: [tutorNote(null)] });
    open({}, { [`GET /api/journal/journals/${JOURNAL}`]: () => json(grid) });
    await section();
    fireEvent.click(commentButton(2) as HTMLElement);
    let dialog = await screen.findByRole('dialog');
    let note = within(dialog).getByRole('region', { name: en.journal.comments.targets.note });
    const choice = within(note).getByRole('combobox', { name: en.journal.comments.visibility });
    expect([...(choice as HTMLSelectElement).options].map((one) => one.textContent)).toEqual([
      en.journal.comments.visibilities.staff,
      en.journal.comments.visibilities.parents,
      en.journal.comments.visibilities.tutor,
    ]);
    expect(choice).toHaveProperty('value', 'tutor');
    expect(note.querySelector('[data-tutor-state]')?.textContent).toBe(
      en.journal.comments.tutorOpen,
    );
    cleanup();
    if (second !== undefined) {
      Object.assign(second, {
        comments: [
          tutorNote({
            note: 'Spoke to his parents.',
            resolvedBy: 'Yusupova Malika',
            resolvedAt: '2026-10-28T06:00:00.000Z',
          }),
        ],
      });
    }
    open({}, { [`GET /api/journal/journals/${JOURNAL}`]: () => json(grid) });
    await section();
    fireEvent.click(commentButton(2) as HTMLElement);
    dialog = await screen.findByRole('dialog');
    note = within(dialog).getByRole('region', { name: en.journal.comments.targets.note });
    const state = note.querySelector('[data-tutor-state="resolved"]');
    expect(state?.textContent).toContain('Yusupova Malika');
    expect(state?.textContent).toContain('Spoke to his parents.');
  });

  it('shows a row with a written comment apart from the others', async () => {
    const grid = gridOf();
    const second = grid.students[1];
    if (second !== undefined) {
      Object.assign(second, {
        comments: [
          {
            id: uid(91),
            target: 'mark',
            studentId: second.id,
            lessonId: LESSON,
            workId: null,
            body: 'Came late from the doctor.',
            visibility: 'staff',
            version: 1,
            changedBy: 'Karimova Aziza',
            changedAt: '2026-10-27T09:00:00.000Z',
            resolution: null,
          },
        ],
      });
    }
    open({}, { [`GET /api/journal/journals/${JOURNAL}`]: () => json(grid) });
    await section();
    await waitFor(() => {
      expect(commentButton(2)?.getAttribute('data-lesson-mode-comment')).toBe('written');
    });
    expect(commentButton(1)?.getAttribute('data-lesson-mode-comment')).toBe('none');
  });
});

// Task 11.56 (`07`, Entering data: Not in this group): the ⋮ beside the comment button.
describe('"Not in this class" in lesson mode', () => {
  const ROSTER = `GET /api/journal/journals/${JOURNAL}/roster-reports`;
  const SEND = 'POST /api/journal/roster-reports';

  it('sends the report from the lesson shown, keeps the typed message while closed, and marks the row "Reported"', async () => {
    let reported: string[] = [];
    const calls = open(
      {},
      {
        [ROSTER]: () => json({ studentIds: reported }),
        [SEND]: (body) => {
          reported = [uid(102)];
          return json({
            id: uid(900),
            student: { id: uid(102), name: 'Yusupov Bobur', uid: 'S-2' },
            unit: UNIT,
            subject: { id: SUBJECT.id, names: SUBJECT.names },
            journalId: JOURNAL,
            lesson: { id: LESSON, date: '2026-10-27', start: 480 },
            sentBy: { staffId: uid(901), name: 'Karimova Aziza' },
            sentAt: '2026-10-27T06:00:00.000Z',
            message: (body as { message: string | null }).message,
            handledAt: null,
            handledBy: null,
          });
        },
      },
    );
    await section();
    const menu = () => rowOf(2).querySelector<HTMLElement>(`[data-roster-menu="${uid(102)}"]`);
    await waitFor(() => {
      expect(menu()).not.toBeNull();
    });
    // The exempt row has none (`07`: no buttons on it).
    expect(rowOf(5).querySelector('[data-roster-menu]')).toBeNull();

    const ask = async () => {
      fireEvent.click(menu() as HTMLElement);
      fireEvent.click(
        await screen.findByRole('menuitem', { name: en.journal.rosterReports.notIn.class }),
      );
      return screen.findByRole('dialog', { name: en.journal.rosterReports.notIn.class });
    };
    let dialog = await ask();
    const field = () =>
      within(dialog).getByRole('textbox', { name: en.journal.rosterReports.message });
    fireEvent.change(field(), { target: { value: 'Studies in 7 Cambridge since November' } });
    fireEvent.click(within(dialog).getByRole('button', { name: en.confirm.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    dialog = await ask();
    expect((field() as HTMLTextAreaElement).value).toBe('Studies in 7 Cambridge since November');
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.rosterReports.send }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(posts(calls, SEND).map((call) => call.body)).toEqual([
      { lessonId: LESSON, studentId: uid(102), message: 'Studies in 7 Cambridge since November' },
    ]);
    await waitFor(() => {
      expect(rowOf(2).querySelector('[data-roster-reported]')?.textContent).toBe(
        en.journal.rosterReports.reported,
      );
    });
  });

  it('names the refusal of a report sent already and offers no second send', async () => {
    open({}, { [SEND]: () => refusal('roster_report_open', 409) });
    await section();
    await waitFor(() => {
      expect(rowOf(1).querySelector('[data-roster-menu]')).not.toBeNull();
    });
    fireEvent.click(rowOf(1).querySelector('[data-roster-menu]') as HTMLElement);
    fireEvent.click(
      await screen.findByRole('menuitem', { name: en.journal.rosterReports.notIn.class }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: en.journal.rosterReports.notIn.class,
    });
    const send = within(dialog).getByRole('button', { name: en.journal.rosterReports.send });
    fireEvent.click(send);
    expect(await within(dialog).findByText(en.errors.roster_report_open)).toBeTruthy();
    expect(send.hasAttribute('disabled')).toBe(true);
  });

  it('offers the report from a lesson the reader may no longer enter (after the edit period)', async () => {
    const calls = open(
      { enters: false, reports: true },
      { [ROSTER]: () => json({ studentIds: [] }) },
    );
    await section();
    await waitFor(() => {
      expect(rowOf(1).querySelector('[data-roster-menu]')).not.toBeNull();
    });
    expect(calls.some((call) => call.route === ROSTER)).toBe(true);
    fireEvent.click(rowOf(1).querySelector('[data-roster-menu]') as HTMLElement);
    expect(
      await screen.findByRole('menuitem', { name: en.journal.rosterReports.notIn.class }),
    ).toBeTruthy();
  });

  it('says "Not in this group" in a group journal', async () => {
    open({ group: true }, { [ROSTER]: () => json({ studentIds: [] }) });
    await section();
    await waitFor(() => {
      expect(rowOf(1).querySelector('[data-roster-menu]')).not.toBeNull();
    });
    fireEvent.click(rowOf(1).querySelector('[data-roster-menu]') as HTMLElement);
    fireEvent.click(
      await screen.findByRole('menuitem', { name: en.journal.rosterReports.notIn.group }),
    );
    expect(
      await screen.findByRole('dialog', { name: en.journal.rosterReports.notIn.group }),
    ).toBeTruthy();
  });

  it('shows no ⋮ where the reader may not enter the lesson', async () => {
    const calls = open({ enters: false });
    await section();
    expect(document.querySelector('[data-roster-menu]')).toBeNull();
    expect(calls.some((call) => call.route === ROSTER)).toBe(false);
  });
});
