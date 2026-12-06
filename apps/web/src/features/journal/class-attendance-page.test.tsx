import type { ClassAttendance, Role } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const sessionAs = (role: Role) =>
  sessionOf({ assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }] });

const CLASS = uid(1);
const MATHS = uid(10);
const [E1, E2, E3] = [uid(11), uid(12), uid(13)];
const LATER = uid(14);
const [ANVAR, BOTIR, DILNOZA] = [uid(20), uid(21), uid(22)];

const figure = (attended: number, marked: number, unmarked = 0, exempt = 0) => ({
  attended,
  marked,
  unmarked,
  exempt,
  percent: marked === 0 ? null : Math.round((attended * 100) / marked),
});

const subject = (en: string) => ({ uz: en, ru: en, en });

const lesson = (id: string, name: string, group: string | null, state = 'held' as const) => ({
  id,
  subject: subject(name),
  group,
  teacher: group === null ? 'Karimov A.' : null,
  state,
});

/** Monday 26 October: maths held, three English groups held and in progress, a lesson later. */
const ANSWER: ClassAttendance = {
  date: '2026-10-26',
  today: '2026-10-26',
  classes: [{ id: CLASS, name: '7 Oxford' }],
  classId: CLASS,
  className: '7 Oxford',
  editsReasons: true,
  columns: [
    {
      soat: 1,
      start: 480,
      end: 525,
      state: 'held',
      now: false,
      lessons: [lesson(MATHS, 'Maths', null)],
      figure: figure(1, 2, 1),
      notEntered: [],
    },
    {
      soat: 3,
      start: 590,
      end: 635,
      state: 'held',
      now: true,
      lessons: [
        lesson(E1, 'English', 'English 1'),
        lesson(E2, 'English', 'English 2'),
        lesson(E3, 'English', 'English 3'),
      ],
      figure: figure(2, 3),
      notEntered: [],
    },
    {
      soat: null,
      start: 660,
      end: 705,
      state: 'not_started',
      now: false,
      lessons: [{ ...lesson(LATER, 'History', null), state: 'not_started' }],
      figure: null,
      notEntered: [],
    },
  ],
  students: [
    {
      id: ANVAR,
      number: 1,
      firstName: 'Anvar',
      lastName: 'Abdullayev',
      paternalName: null,
      cells: [
        { kind: 'mark', lessonId: MATHS, mark: 0, counted: true },
        { kind: 'mark', lessonId: E1, mark: 3, counted: true },
        { kind: 'not_started', lessonId: LATER },
      ],
      day: figure(0, 2),
      covers: [0, 1],
      reason: null,
    },
    {
      id: BOTIR,
      number: 2,
      firstName: 'Botir',
      lastName: 'Boboyev',
      paternalName: null,
      cells: [
        { kind: 'mark', lessonId: MATHS, mark: 1, counted: true },
        { kind: 'mark', lessonId: E2, mark: 2, counted: true },
        { kind: 'not_started', lessonId: LATER },
      ],
      day: figure(2, 2),
      covers: [],
      reason: null,
    },
    {
      id: DILNOZA,
      number: 3,
      firstName: 'Dilnoza',
      lastName: 'Davronova',
      paternalName: null,
      cells: [
        { kind: 'not_entered', lessonId: MATHS, counted: true },
        { kind: 'mark', lessonId: E3, mark: 0, counted: true },
        { kind: 'exempt', lessonId: LATER, exemption: 'temporary' },
      ],
      day: figure(0, 1, 1),
      covers: [1],
      reason: {
        studentId: DILNOZA,
        date: '2026-10-26',
        category: 'illness',
        note: 'Fever',
        file: null,
        changedBy: { accountId: uid(30), login: 'tutor.one', name: 'Ismoilova Ozoda' },
        changedAt: '2026-10-26T05:00:00.000Z',
      },
    },
  ],
};

const rowOf = (id: string) => document.querySelector(`tr[data-student="${id}"]`) as HTMLElement;

// Task 11.50: the Class attendance page (the proposed `07` text, Class attendance).
describe('the Class attendance page', () => {
  it('draws the students in rows and the lessons by period, three groups in one column with each student’s group', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/class-attendance': () => json(ANSWER),
    });
    renderApp('/journal/class-attendance');
    await screen.findByRole('heading', { name: en.journal.classAttendance.title });
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr')).toHaveLength(3);
    });
    const heads = [...document.querySelectorAll('thead th[data-column-soat]')].map((one) =>
      one.getAttribute('data-column-soat'),
    );
    expect(heads).toEqual(['1', '3', '3']);
    const english = document.querySelectorAll('thead th[data-column-soat]')[1] as HTMLElement;
    expect(within(english).getByText('3 groups')).toBeDefined();
    expect(within(english).getByText('Period 3 · now')).toBeDefined();
    // Each student's own group in the column of the three groups.
    const anvarCells = rowOf(ANVAR).querySelectorAll('td[data-cell]');
    expect(within(anvarCells[1] as HTMLElement).getByText('English 1')).toBeDefined();
    expect(
      within(rowOf(BOTIR).querySelectorAll('td[data-cell]')[1] as HTMLElement).getByText(
        'English 2',
      ),
    ).toBeDefined();
    // The marks as the journal draws them: 0 and 3 are buttons, 1 and 2 are not; not entered "–";
    // exempt 4; a lesson not yet started nothing.
    expect(within(anvarCells[0] as HTMLElement).getByRole('button').textContent).toBe('0');
    const botirCells = rowOf(BOTIR).querySelectorAll('td[data-cell]');
    expect(within(botirCells[0] as HTMLElement).queryByRole('button')).toBeNull();
    expect((botirCells[0] as HTMLElement).textContent).toBe('1');
    expect((botirCells[2] as HTMLElement).textContent).toBe('');
    const dilnozaCells = rowOf(DILNOZA).querySelectorAll('td[data-cell]');
    expect((dilnozaCells[0] as HTMLElement).textContent).toBe('–');
    expect((dilnozaCells[2] as HTMLElement).textContent).toBe('4');
    // The day and the reason of each row.
    expect(rowOf(ANVAR).querySelector('[data-day]')?.textContent).toBe('0/2');
    expect(rowOf(ANVAR).querySelector('[data-reason]')?.textContent).toBe(
      en.journal.classAttendance.noReason,
    );
    expect(rowOf(DILNOZA).querySelector('[data-reason]')?.textContent).toBe(
      en.journal.absences.categories.illness,
    );
    // The footer: attended of marked per held column; a column not started says so.
    const footer = [...document.querySelectorAll('td[data-footer]')].map((one) => one.textContent);
    expect(footer).toEqual(['1/2 came', '2/3 came', en.journal.classAttendance.notStarted]);
    expect(document.querySelector('[data-legend]')).not.toBeNull();
  });

  it('opens the card of a 0 with the covers line and the reason form, saves through the reason route, and closes by Escape', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/class-attendance': () => json(ANSWER),
      [`PUT /api/journal/student-absences/${ANVAR}/2026-10-26`]: () =>
        json({
          studentId: ANVAR,
          date: '2026-10-26',
          category: 'family',
          note: 'Wedding',
          file: null,
          changedBy: { accountId: uid(30), login: 'tutor.one', name: 'Ismoilova Ozoda' },
          changedAt: '2026-10-26T06:00:00.000Z',
        }),
    });
    renderApp('/journal/class-attendance');
    await waitFor(() => {
      expect(rowOf(ANVAR)).not.toBeNull();
    });
    const zero = within(rowOf(ANVAR)).getAllByRole('button')[0] as HTMLElement;
    fireEvent.click(zero);
    const card = await screen.findByRole('dialog');
    expect(within(card).getByText('Abdullayev Anvar')).toBeDefined();
    expect(card.querySelector('[data-day-covers]')?.textContent).toBe(
      'The reason covers periods 1, 3',
    );
    // The form of the reason, for a writer.
    fireEvent.change(within(card).getByRole('combobox'), {
      target: { value: 'family' },
    });
    fireEvent.change(within(card).getByRole('textbox'), {
      target: { value: 'Wedding' },
    });
    fireEvent.click(within(card).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `PUT /api/journal/student-absences/${ANVAR}/2026-10-26`)
          ?.body,
      ).toEqual({ category: 'family', note: 'Wedding' });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // Escape closes it, and the focus goes back to the cell.
    fireEvent.click(zero);
    await screen.findByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(document.activeElement).toBe(zero);
  });

  it('asks before Escape takes away a typed reason, and keeps the card when the person stays', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/class-attendance': () => json(ANSWER),
    });
    renderApp('/journal/class-attendance');
    await waitFor(() => {
      expect(rowOf(ANVAR)).not.toBeNull();
    });
    fireEvent.click(within(rowOf(ANVAR)).getAllByRole('button')[0] as HTMLElement);
    const card = await screen.findByRole('dialog');
    fireEvent.change(within(card).getByRole('textbox'), { target: { value: 'Typed, not saved' } });
    fireEvent.keyDown(document, { key: 'Escape' });
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(within(question).getByRole('button', { name: en.unsent.stay }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(screen.getByRole('dialog')).toBe(card);
    expect(within(card).getByRole<HTMLTextAreaElement>('textbox').value).toBe('Typed, not saved');
    // A click outside asks too; leaving takes the card away.
    fireEvent.pointerDown(document.body);
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: en.unsent.leave }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('marks a 0 or 3 already covered by a reason with the document icon', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/class-attendance': () => json(ANSWER),
    });
    renderApp('/journal/class-attendance');
    await waitFor(() => {
      expect(rowOf(DILNOZA)).not.toBeNull();
    });
    expect(rowOf(DILNOZA).querySelector('[data-opens-day]')?.getAttribute('data-has-reason')).toBe(
      'true',
    );
    expect(rowOf(DILNOZA).querySelector('[data-opens-day] svg')).not.toBeNull();
    expect(rowOf(ANVAR).querySelector('[data-opens-day]')?.hasAttribute('data-has-reason')).toBe(
      false,
    );
  });

  it('shows the reason read only to the Head Tutor, and closes on a click outside', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('head_tutor')),
      'GET /api/journal/class-attendance': () => json({ ...ANSWER, editsReasons: false }),
    });
    renderApp('/journal/class-attendance');
    await waitFor(() => {
      expect(rowOf(DILNOZA)).not.toBeNull();
    });
    fireEvent.click(within(rowOf(DILNOZA)).getByRole('button'));
    const card = await screen.findByRole('dialog');
    expect(card.querySelector('[data-day-reason="read"]')).not.toBeNull();
    expect(within(card).getByText('Fever')).toBeDefined();
    expect(within(card).queryByRole('combobox')).toBeNull();
    fireEvent.pointerDown(document.body);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('says so when the reader has no class to open', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/class-attendance': () =>
        json({ ...ANSWER, classes: [], classId: null, className: null, columns: [], students: [] }),
    });
    renderApp('/journal/class-attendance');
    expect(await screen.findByText(en.journal.classAttendance.noClasses)).toBeDefined();
  });
});
