import type {
  EditLock,
  JournalGrid,
  JournalLesson,
  JournalStudent,
  RatingEntry,
  RatingExam,
} from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, beforeEach } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';
import { showEveryJournalColumn } from '@/testing/journal-columns';
import { OPEN_LOCK } from '@/testing/edit-lock';

const uid = (n: number): string => `0199e000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const JOURNAL = uid(1);
const LESSON = uid(60);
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

const lesson: JournalLesson = {
  topicCode: null,
  id: LESSON,
  date: '2026-10-26',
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
  notDelivered: false,
  addedInJournal: [],
  copyFrom: null,
  lock: OPEN_LOCK,
  works: [],
  notHeldWorks: [],
  given: [],
};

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

const EXAM: RatingExam = {
  journalId: JOURNAL,
  quarterId: QUARTER.id,
  date: '2026-10-26',
  fromExam: false,
  notHeld: false,
  // The owner's spec change of 25 December 2026: scores are out of the exam's total.
  total: 50,
  version: 2,
  canSetDate: true,
  canSetTotal: true,
  canSetNotHeld: false,
  canEnter: true,
  canExempt: false,
  lock: OPEN_LOCK,
  pending: [],
  entries: [
    {
      studentId: uid(101),
      entry: { kind: 'score', score: 40 },
      version: 1,
      changedBy: 'Karimova Aziza',
      changedAt: '2026-10-26T05:00:00.000Z',
      marker: null,
    },
  ],
};

const GRID: JournalGrid = {
  journal: {
    codesOn: false,
    id: JOURNAL,
    unit: UNIT,
    subject: SUBJECT,
    year: { id: uid(40), startDate: '2026-09-01', endDate: '2027-05-31', closed: false },
    attendanceOnly: false,
    commentsOnly: false,
    ratingExam: true,
  },
  rating: EXAM,
  years: [{ id: uid(40), startDate: '2026-09-01', endDate: '2027-05-31', closed: false }],
  others: [{ id: JOURNAL, unit: UNIT, subject: SUBJECT }],
  quarters: [QUARTER],
  quarter: QUARTER,
  today: '2026-10-27',
  referenceDate: '2026-10-27',
  teacher: { id: uid(50), name: 'Karimova Aziza' },
  shape: 'whole',
  months: ['2026-10'],
  lessons: [lesson],
  students: [student(1, 'Zokirov'), student(2, 'Abdullayev')],
  reminders: [],
  lastTotal: null,
  absences: [],
  bottom: null,
  legend: {
    lateValue: 50,
    skippedValue: 0,
    quarterly: { attendance: 20, classwork: 20, homework: 20, ratingExam: 40 },
    weightsChangedOn: null,
    countsFrom: null,
  },
};

const ENTRIES = `POST /api/journal/journals/${JOURNAL}/rating/${QUARTER.id}/entries`;
const TOTAL = `PUT /api/journal/journals/${JOURNAL}/rating/${QUARTER.id}/total`;
const DATE = `PUT /api/journal/journals/${JOURNAL}/rating/${QUARTER.id}/date`;

let totalSends = 0;

function open(
  language: 'en' | 'ru' = 'en',
  grid: JournalGrid = GRID,
  role: 'teacher' | 'academic_vice_principal' = 'teacher',
) {
  totalSends = 0;
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(sessionOf({ language, assignments: [{ role, branchId: NORTH.id }] })),
    [`GET /api/journal/journals/${JOURNAL}`]: () => json(grid),
    [ENTRIES]: () => json(EXAM),
    [DATE]: () => json({ ...EXAM, date: '2026-10-28', version: 3 }),
    // The first send is asked about; the second, confirmed, is taken.
    [TOTAL]: (body) =>
      (body as { total: number }).total < 40
        ? json(
            {
              error: {
                code: 'total_below_numbers',
                message: 'ENGLISH TEXT FOR THE DEVELOPER',
                requestId: 'test-request',
                details: [
                  {
                    path: 'students.0',
                    code: 'total',
                    message: '',
                    recordId: uid(101),
                    workScore: { score: 40, percentBefore: 80, percentAfter: null },
                  },
                ],
              },
            },
            409,
          )
        : (totalSends += 1) > 1
          ? json({ ...EXAM, total: 80, version: 3 })
          : json(
              {
                error: {
                  code: 'rating_exam_total_confirm',
                  message: 'ENGLISH TEXT FOR THE DEVELOPER',
                  requestId: 'test-request',
                  details: [
                    {
                      path: 'students.0',
                      code: 'total',
                      message: '',
                      recordId: uid(101),
                      workScore: { score: 40, percentBefore: 80, percentAfter: 50 },
                    },
                  ],
                },
              },
              409,
            ),
    [`GET /api/journal/journals/${JOURNAL}/rating/${QUARTER.id}/students/${uid(101)}/history`]:
      () => json({ lines: [] }),
    'GET /api/journal/comments/history': () => json({ lines: [] }),
    'PUT /api/journal/comments': () =>
      json({
        id: uid(90),
        target: 'mark',
        studentId: uid(101),
        lessonId: LESSON,
        workId: null,
        body: 'Came late',
        visibility: 'staff',
        version: 1,
        changedBy: 'Karimova Aziza',
        changedAt: '2026-10-27T05:00:00.000Z',
      }),
  });
  renderApp(`/journal/${JOURNAL}`, language);
  return calls;
}

const cellOf = (id: string, colId: string) =>
  waitFor(() => {
    const found = document.querySelector<HTMLElement>(`[row-id="${id}"] [col-id="${colId}"]`);
    expect(found).not.toBeNull();
    return found as HTMLElement;
  });

const sent = (calls: ReturnType<typeof fakeApi>, route: string) =>
  calls.filter((call) => call.route === route).map((call) => call.body);

// docs/spec/edge-cases/calculation.md, "The rating exam"; docs/spec/07-journal.md, Entering
// data, Comments and Keyboard; task 8.2.
describe('the rating exam and comments in the grid', () => {
  // Task 10.7: these tests read the UID and the figures, hidden by default since then.
  beforeEach(showEveryJournalColumn);

  it('shows the exam date and total under the column and the stored entries', async () => {
    open();
    const cell = await cellOf(uid(101), 'ratingExam');
    expect(cell.textContent).toBe('40');
    const header = document.querySelector('[col-id="ratingExam"][role="columnheader"]');
    expect(header?.textContent).toContain('26 Oct');
    expect(header?.textContent).toContain('of 50');
  });

  // The owner, 26 December 2026: one Save for the date and the total, and no "Not held" button.
  it('saves the total and then the date with one Save, on the version the total gave, and offers no "Not held"', async () => {
    const calls = open();
    fireEvent.click(await screen.findByRole('button', { name: en.journal.rating.examTitle }));
    const dialog = await screen.findByRole('dialog', { name: en.journal.rating.examTitle });
    expect(within(dialog).queryByRole('button', { name: en.journal.rating.notHeld })).toBeNull();
    const save = within(dialog).getByRole('button', { name: en.journal.rating.save });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.date), {
      target: { value: '2026-10-28' },
    });
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.total), {
      target: { value: '80' },
    });
    fireEvent.click(save);
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(
      within(question).getByRole('button', { name: en.journal.works.confirmTotalAction }),
    );
    await waitFor(() => {
      expect(sent(calls, DATE)).toEqual([{ date: '2026-10-28', version: 3 }]);
    });
    expect(sent(calls, TOTAL)).toEqual([
      { total: 80, version: 2 },
      { total: 80, version: 2, confirm: true },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: en.journal.rating.examTitle })).toBeNull();
    });
  });

  // Review of #491: a "no" to the total's question saves nothing, the date included.
  it("saves neither the total nor the date when the total's question is declined", async () => {
    const calls = open();
    fireEvent.click(await screen.findByRole('button', { name: en.journal.rating.examTitle }));
    const dialog = await screen.findByRole('dialog', { name: en.journal.rating.examTitle });
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.date), {
      target: { value: '2026-10-28' },
    });
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.total), {
      target: { value: '80' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.rating.save }));
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(within(question).getByRole('button', { name: en.confirm.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(sent(calls, TOTAL)).toEqual([{ total: 80, version: 2 }]);
    expect(sent(calls, DATE)).toEqual([]);
    expect(screen.getByRole('dialog', { name: en.journal.rating.examTitle })).toBeTruthy();
  });

  it('holds Save back while the total is emptied, also when the date changed', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: en.journal.rating.examTitle }));
    const dialog = await screen.findByRole('dialog', { name: en.journal.rating.examTitle });
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.date), {
      target: { value: '2026-10-28' },
    });
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.total), {
      target: { value: '' },
    });
    const save = within(dialog).getByRole('button', { name: en.journal.rating.save });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.total), {
      target: { value: '50' },
    });
    expect((save as HTMLButtonElement).disabled).toBe(false);
  });

  it('names the students whose scores are above a total refused as too low', async () => {
    const calls = open();
    fireEvent.click(await screen.findByRole('button', { name: en.journal.rating.examTitle }));
    const dialog = await screen.findByRole('dialog', { name: en.journal.rating.examTitle });
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.total), {
      target: { value: '30' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.rating.save }));
    await waitFor(() => {
      expect(dialog.querySelector('[data-below-total]')?.textContent).toBe(
        en.journal.works.aboveTotal.replace('{{names}}', 'Zokirov Ali'),
      );
    });
    expect(sent(calls, TOTAL)).toEqual([{ total: 30, version: 2 }]);
  });

  // The owner's spec change of 25 December 2026: the exam's total, set as a work's is, over scores
  // after a question that lists each percent before and after.
  it('sets the total in the exam dialog, asking first over scores', async () => {
    const calls = open();
    fireEvent.click(await screen.findByRole('button', { name: en.journal.rating.examTitle }));
    const dialog = await screen.findByRole('dialog', { name: en.journal.rating.examTitle });
    const field = within(dialog).getByLabelText<HTMLInputElement>(en.journal.rating.total);
    expect(field.value).toBe('50');
    const save = within(dialog).getByRole('button', { name: en.journal.rating.save });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: '80.555' } });
    expect(dialog.textContent).toContain(en.journal.refusals.decimals);
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: '80' } });
    fireEvent.click(save);
    const question = await screen.findByRole('alertdialog');
    expect(question.textContent).toContain('Zokirov Ali: 40, 80% → 50%');
    fireEvent.click(
      within(question).getByRole('button', { name: en.journal.works.confirmTotalAction }),
    );
    await waitFor(() => {
      expect(sent(calls, TOTAL)).toEqual([
        { total: 80, version: 2 },
        { total: 80, version: 2, confirm: true },
      ]);
    });
  });

  it("opens a student's entry at the key E and asks the reason over an entry (decision 9)", async () => {
    const calls = open();
    const cell = await cellOf(uid(101), 'ratingExam');
    fireEvent.click(cell);
    fireEvent.keyDown(cell, { key: 'e', code: 'KeyE' });
    const dialog = await screen.findByRole('dialog', { name: 'Rating exam: Zokirov Ali' });
    // The letter starts no edit of the score (decision 11).
    expect(document.querySelector('[data-refused-number]')).toBeNull();
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.score), {
      target: { value: '45' },
    });
    const save = within(dialog).getByRole('button', { name: en.journal.rating.saveScore });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.reason), {
      target: { value: 'Retake' },
    });
    fireEvent.click(save);
    await waitFor(() => {
      expect(sent(calls, ENTRIES)).toEqual([
        {
          studentId: uid(101),
          entry: { kind: 'score', score: 45 },
          reason: 'Retake',
          version: 1,
        },
      ]);
    });
  });

  // The owner's spec change of 25 December 2026 (until then this test refused 7.5: `edge/journal`
  // said "A rating exam score takes whole numbers only"): a score is typed as a work's number, up
  // to the exam's total.
  it('refuses 50.5 above the total of 50 in the rating cell, naming the total, and sends 7,5 as 7.5', async () => {
    const calls = open();
    const cell = await cellOf(uid(102), 'ratingExam');
    const typeIn = async (value: string) => {
      fireEvent.click(cell);
      fireEvent.keyDown(cell, { key: 'Enter', code: 'Enter' });
      const input = await waitFor(() => {
        const found = cell.querySelector<HTMLInputElement>('input');
        expect(found).not.toBeNull();
        return found as HTMLInputElement;
      });
      // The grid's editor reads its value from the input event.
      fireEvent.input(input, { target: { value } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    };
    await typeIn('50.5');
    await waitFor(() => {
      expect(document.querySelector('[data-refused-number]')?.textContent).toBe(
        en.journal.works.amount.replace('{{total}}', '50'),
      );
    });
    expect(sent(calls, ENTRIES)).toEqual([]);
    await typeIn('7,5');
    await waitFor(() => {
      expect(sent(calls, ENTRIES)).toEqual([
        { studentId: uid(102), entry: { kind: 'score', score: 7.5 }, reason: null, version: null },
      ]);
    });
  });

  it('sends "did not sit" for a student with no entry, with no reason', async () => {
    const calls = open();
    const cell = await cellOf(uid(102), 'ratingExam');
    fireEvent.click(cell);
    fireEvent.keyDown(cell, { key: 'e', code: 'KeyE' });
    const dialog = await screen.findByRole('dialog', { name: 'Rating exam: Abdullayev Ali' });
    expect(within(dialog).queryByLabelText(en.journal.rating.reason)).toBeNull();
    fireEvent.click(
      within(dialog).getByRole('button', { name: en.journal.rating.kinds.did_not_sit }),
    );
    await waitFor(() => {
      expect(sent(calls, ENTRIES)).toEqual([
        { studentId: uid(102), entry: { kind: 'did_not_sit' }, reason: null, version: null },
      ]);
    });
  });

  it('opens the comment of an attendance mark at the key C, also typed in Cyrillic (decision 11)', async () => {
    const calls = open('ru');
    const cell = await cellOf(uid(101), `${LESSON}:a`);
    fireEvent.click(cell);
    fireEvent.keyDown(cell, { key: 'с', code: 'KeyC' });
    const dialog = await screen.findByRole('dialog', { name: 'Комментарии: Zokirov Ali' });
    const mark = within(dialog).getByRole('region', { name: ru.journal.comments.targets.mark });
    within(dialog).getByRole('region', { name: ru.journal.comments.targets.note });
    fireEvent.change(within(mark).getByLabelText(ru.journal.comments.body), {
      target: { value: 'Came late' },
    });
    // The owner, 5 December 2026: no Save button; leaving the field (or a pause) saves it.
    expect(within(mark).queryByRole('button', { name: ru.journal.comments.save })).toBeNull();
    fireEvent.blur(within(mark).getByLabelText(ru.journal.comments.body));
    await waitFor(() => {
      expect(sent(calls, 'PUT /api/journal/comments')).toEqual([
        {
          on: { target: 'mark', lessonId: LESSON, studentId: uid(101) },
          body: 'Came late',
          // The owner, 20 November 2026: a new comment is visible to parents by default.
          visibility: 'parents',
          version: null,
        },
      ]);
    });
  });

  it('marks a cell with a comment', async () => {
    open('en', {
      ...GRID,
      students: [
        {
          ...student(1, 'Zokirov'),
          comments: [
            {
              id: uid(90),
              target: 'rating',
              studentId: uid(101),
              lessonId: null,
              workId: null,
              body: 'Strong exam',
              visibility: 'parents',
              version: 1,
              changedBy: null,
              changedAt: '2026-10-27T05:00:00.000Z',
              resolution: null,
            },
          ],
        },
        student(2, 'Abdullayev'),
      ],
    });
    const marked = await cellOf(uid(101), 'ratingExam');
    expect(marked.className).toContain('after:border-t-info');
    const plain = await cellOf(uid(102), 'ratingExam');
    expect(plain.className).not.toContain('after:border-t-info');
  });

  it('saves on a cleared comment with its stored version, and does not mark the cell (code review round 2)', async () => {
    const calls = open('en', {
      ...GRID,
      students: [
        {
          ...student(1, 'Zokirov'),
          comments: [
            {
              id: uid(91),
              target: 'mark',
              studentId: uid(101),
              lessonId: LESSON,
              workId: null,
              body: null,
              visibility: 'staff',
              version: 2,
              changedBy: null,
              changedAt: '2026-10-27T05:00:00.000Z',
              resolution: null,
            },
          ],
        },
        student(2, 'Abdullayev'),
      ],
    });
    const cell = await cellOf(uid(101), `${LESSON}:a`);
    expect(cell.className).not.toContain('after:border-t-info');
    fireEvent.click(cell);
    fireEvent.keyDown(cell, { key: 'c', code: 'KeyC' });
    const dialog = await screen.findByRole('dialog');
    const mark = within(dialog).getByRole('region', { name: en.journal.comments.targets.mark });
    expect(within(mark).queryByRole('button', { name: en.journal.comments.clear })).toBeNull();
    fireEvent.change(within(mark).getByLabelText(en.journal.comments.body), {
      target: { value: 'Came late again' },
    });
    fireEvent.blur(within(mark).getByLabelText(en.journal.comments.body));
    await waitFor(() => {
      expect(sent(calls, 'PUT /api/journal/comments')).toEqual([
        {
          on: { target: 'mark', lessonId: LESSON, studentId: uid(101) },
          body: 'Came late again',
          visibility: 'staff',
          version: 2,
        },
      ]);
    });
  });

  // Task 8.4, code review 1, finding 2: the correction mode covers the rating column and the
  // comments (edge/journal, Locks, unlocks and corrections; edge/calculation, The rating exam).
  const CORRECTABLE: EditLock = {
    ...OPEN_LOCK,
    locksAt: '2026-10-26T19:00:00.000Z',
    window: 'locked',
    canCorrect: true,
  };

  const startCorrecting = async (reason: string) => {
    const panel = await screen.findByRole('region', { name: en.journal.locks.title });
    // A plain locked lesson is folded until shown (owner, 27 October 2026); the rating's row is not.
    const show = within(panel).queryByRole('button', {
      name: en.journal.locks.showLocked_one.replace('{{count}}', '1'),
    });
    if (show !== null) fireEvent.click(show);
    fireEvent.click(within(panel).getByRole('button', { name: en.journal.locks.correct }));
    const dialog = await screen.findByRole('form', { name: /^Correct:/ });
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: en.journal.locks.correctReason }),
      { target: { value: reason } },
    );
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.locks.startCorrecting }));
    await within(panel).findByRole('button', { name: en.journal.locks.stopCorrecting });
  };

  it('lets the Academic Vice Principal correct the rating exam: "exempt" replaced by a score, sent with the reason asked once', async () => {
    const calls = open(
      'en',
      {
        ...GRID,
        rating: {
          ...EXAM,
          canEnter: false,
          canExempt: true,
          canSetDate: false,
          lock: CORRECTABLE,
          entries: [{ ...(EXAM.entries[0] as RatingEntry), entry: { kind: 'exempt' } }],
        },
      },
      'academic_vice_principal',
    );
    await startCorrecting('Sat the exam after all');
    const cell = await cellOf(uid(101), 'ratingExam');
    fireEvent.click(cell);
    fireEvent.keyDown(cell, { key: 'e', code: 'KeyE' });
    const dialog = await screen.findByRole('dialog', { name: 'Rating exam: Zokirov Ali' });
    // The reason of the correction is the entry's reason: no second field.
    expect(within(dialog).queryByLabelText(en.journal.rating.reason)).toBeNull();
    fireEvent.change(within(dialog).getByLabelText(en.journal.rating.score), {
      target: { value: '48' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.rating.saveScore }));
    await waitFor(() => {
      expect(sent(calls, ENTRIES)).toEqual([
        {
          studentId: uid(101),
          entry: { kind: 'score', score: 48 },
          reason: 'Sat the exam after all',
          version: 1,
          correction: true,
        },
      ]);
    });
  });

  it('sends the correction with a comment saved on the lesson being corrected', async () => {
    const calls = open(
      'en',
      {
        ...GRID,
        rating: { ...EXAM, canEnter: false },
        lessons: [{ ...lesson, canEnter: false, canEnterWorks: false, lock: CORRECTABLE }],
      },
      'academic_vice_principal',
    );
    await startCorrecting('The register shows a late arrival');
    const cell = await cellOf(uid(101), `${LESSON}:a`);
    fireEvent.click(cell);
    fireEvent.keyDown(cell, { key: 'c', code: 'KeyC' });
    const dialog = await screen.findByRole('dialog', { name: 'Comments: Zokirov Ali' });
    const mark = within(dialog).getByRole('region', { name: en.journal.comments.targets.mark });
    fireEvent.change(within(mark).getByLabelText(en.journal.comments.body), {
      target: { value: 'Came late' },
    });
    fireEvent.blur(within(mark).getByLabelText(en.journal.comments.body));
    await waitFor(() => {
      expect(sent(calls, 'PUT /api/journal/comments')).toEqual([
        {
          on: { target: 'mark', lessonId: LESSON, studentId: uid(101) },
          body: 'Came late',
          visibility: 'parents',
          version: null,
          correction: { reason: 'The register shows a late arrival' },
        },
      ]);
    });
  });
});
