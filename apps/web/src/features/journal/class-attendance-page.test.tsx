import type { ClassAttendance, Role } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, renderApp, sessionOf, type ApiCall } from '@/testing/render-app';
import { setWindowWidth } from '@/testing/window-width';
import { nameColumnWidth, shortGroup } from './class-attendance-card';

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
  colour: 'blue' as const,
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
  grade: 7,
  tutor: { firstName: 'Ozoda', lastName: 'Ismoilova', kind: 'tutor' },
  readerIsTutor: true,
  // Deliberately not the sum of the rows: the page shows the server's figure, never its own sum.
  dayFigure: figure(5, 7),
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
      exemption: null,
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
      exemption: null,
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
      exemption: null,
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
    expect(english.querySelector('.font-bold')?.textContent).toBe('Period 3 · now');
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
    expect(rowOf(ANVAR).querySelector('[data-day]')?.firstElementChild?.textContent).toBe('0/2');
    expect(rowOf(ANVAR).querySelector('[data-reason]')?.textContent).toBe(
      en.journal.classAttendance.noReason,
    );
    expect(rowOf(DILNOZA).querySelector('[data-reason]')?.textContent).toBe(
      en.journal.absences.categories.illness,
    );
    // The footer: attended of marked per held column; a column not started says so.
    const footer = [...document.querySelectorAll('td[data-footer]')].map((one) => one.textContent);
    // Task 11.51: the lesson now says "Now"; a lesson not started is left empty (frame A).
    expect(footer).toEqual(['1/2 came', en.journal.classAttendance.foot.now, '']);
    // The class's day under Kun is the server's `dailyAttendance` figure (`07`, Figures).
    expect(document.querySelector('[data-day-total]')?.textContent).toBe('5/7');
    expect(document.querySelector('[data-legend]')).not.toBeNull();
  });

  // The owner, 7 December 2026, the design "Mobile fixes", frame "Class attendance D".
  it('draws the same table smaller at phone width: short names, the soat numbers alone, the figures without words', async () => {
    setWindowWidth(375);
    const withMissing: ClassAttendance = {
      ...ANSWER,
      columns: ANSWER.columns.map((column, index) =>
        index === 0 ? { ...column, notEntered: [DILNOZA] } : column,
      ),
    };
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/class-attendance': () => json(withMissing),
    });
    renderApp('/journal/class-attendance');
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr')).toHaveLength(3);
    });
    const table = document.querySelector('[data-class-attendance-grid] table') as HTMLElement;
    expect(table.dataset.phone).toBe('true');
    // The short name, the whole one its title and the name read out.
    const anvar = rowOf(ANVAR).querySelector('th[data-student-name]') as HTMLElement;
    expect(anvar.dataset.studentName).toBe('short');
    expect(anvar.title).toBe('Abdullayev Anvar');
    expect(anvar.querySelector('[data-short-name]')?.textContent).toBe('A. Anvar');
    expect(anvar.querySelector('[data-short-name]')?.getAttribute('aria-hidden')).toBe('true');
    expect(anvar.querySelector('.sr-only')?.textContent).toBe('Abdullayev Anvar');
    // A short name that does not fit wraps, never cut.
    expect(anvar.className).not.toContain('truncate');
    // Each soat's head is its number; its name, time, subject and caption are its name read out.
    const heads = [...document.querySelectorAll('thead th[data-column-soat]')];
    expect(heads.map((one) => one.textContent)).toEqual(['1', '3', '3']);
    expect(heads[0]?.getAttribute('aria-label')).toBe('Period 1, 08:00–08:45, Maths, Karimov A.');
    expect(heads[1]?.getAttribute('aria-label')).toBe('Period 3, 09:50–10:35, English, 3 groups');
    expect(document.querySelector('thead [data-column-subjects]')).toBeNull();
    // No group caption in the cells; the mark's button still names the group's lesson.
    expect(document.querySelector('[data-cell-group]')).toBeNull();
    const english = rowOf(ANVAR).querySelectorAll('td[data-cell]')[1] as HTMLElement;
    expect(within(english).getByRole('button').getAttribute('aria-label')).toContain(
      'Period 3, English 1',
    );
    // The footer: the figure without "came", "–" for not entered with its word read out.
    const first = document.querySelector('td[data-footer]') as HTMLElement;
    expect(first.querySelector('.tabular-nums')?.textContent).toBe('1/2');
    expect(first.querySelector('[data-not-entered]')?.textContent).toBe(
      `–${en.journal.classAttendance.notEntered}`,
    );
    expect(document.querySelector('[data-day-total]')?.textContent).toBe('5/7');
  });

  it('keeps the whole names and the soat heads on a wide window', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/class-attendance': () => json(ANSWER),
    });
    renderApp('/journal/class-attendance');
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr')).toHaveLength(3);
    });
    const anvar = rowOf(ANVAR).querySelector('th[data-student-name]') as HTMLElement;
    expect(anvar.dataset.studentName).toBe('full');
    expect(within(anvar).getByText('Abdullayev Anvar')).toBeDefined();
    expect(document.querySelectorAll('thead [data-column-subjects]')).toHaveLength(3);
  });

  // Task 11.59 (`edge/journal`; owner, 10 December 2026): "other", and a text whatever the category.
  it('offers the category Other and refuses to save a reason with no text', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/journal/class-attendance': () => json(ANSWER),
      [`PUT /api/journal/student-absences/${ANVAR}/2026-10-26`]: () =>
        json({
          studentId: ANVAR,
          date: '2026-10-26',
          category: 'other',
          note: 'A chess tournament',
          file: null,
          changedBy: { accountId: uid(30), login: 'tutor.one', name: 'Ismoilova Ozoda' },
          changedAt: '2026-10-26T06:00:00.000Z',
        }),
    });
    renderApp('/journal/class-attendance');
    await waitFor(() => {
      expect(rowOf(ANVAR)).not.toBeNull();
    });
    fireEvent.click(within(rowOf(ANVAR)).getAllByRole('button')[0] as HTMLElement);
    const card = await screen.findByRole('dialog');
    const category = within(card).getByRole('combobox') as HTMLSelectElement;
    expect([...category.options].map((one) => one.textContent)).toContain(
      en.journal.absences.categories.other,
    );
    fireEvent.change(category, { target: { value: 'other' } });
    const note = within(card).getByRole('textbox');
    // The red asterisk once a category is chosen.
    await waitFor(() => {
      expect(note.getAttribute('aria-required')).toBe('true');
    });
    fireEvent.click(within(card).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(note.getAttribute('aria-invalid')).toBe('true');
    });
    expect(card.textContent).toContain(en.journal.absences.noteNeeded);
    expect(calls.some((call) => call.route.startsWith('PUT /api/journal/student-absences/'))).toBe(
      false,
    );
    fireEvent.change(note, { target: { value: 'A chess tournament' } });
    fireEvent.click(within(card).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `PUT /api/journal/student-absences/${ANVAR}/2026-10-26`)
          ?.body,
      ).toEqual({ category: 'other', note: 'A chess tournament' });
    });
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
      'The reason covers lessons 1 and 3',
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

  // Task 11.51: the page as the frames draw it.
  describe('as the design draws it (task 11.51)', () => {
    const open = async (answer: ClassAttendance, role: Role = 'tutor') => {
      fakeApi({
        'GET /api/auth/session': () => json(sessionAs(role)),
        'GET /api/journal/class-attendance': () => json(answer),
      });
      renderApp('/journal/class-attendance');
      await waitFor(() => {
        expect(rowOf(ANVAR)).not.toBeNull();
      });
    };
    const fact = (text: string) => screen.findByText(text);

    it('names the Tutor to a reader who is not the Tutor, and not to the Tutor', async () => {
      await open({ ...ANSWER, readerIsTutor: false }, 'head_tutor');
      expect(await fact('7 Oxford · 3 students · Tutor: Ismoilova Ozoda')).toBeDefined();
    });

    it('says nothing of the Tutor to the Tutor', async () => {
      await open(ANSWER);
      expect(await fact('7 Oxford · 3 students')).toBeDefined();
      expect(screen.queryByText(/Tutor:/)).toBeNull();
    });

    it('names a Class teacher for grades 0–4, says "Acting" while one acts, and says when there is none', async () => {
      await open(
        {
          ...ANSWER,
          grade: 3,
          readerIsTutor: false,
          tutor: { firstName: 'Gulnora', lastName: 'Sinfiy', kind: 'acting' },
        },
        'head_tutor',
      );
      expect(
        await fact('7 Oxford · 3 students · Acting Class teacher: Sinfiy Gulnora'),
      ).toBeDefined();
    });

    it('names a Class teacher of grades 0–4 and an acting Tutor of grades 5–11 by their own words', async () => {
      await open(
        {
          ...ANSWER,
          grade: 2,
          readerIsTutor: false,
          tutor: { firstName: 'Gulnora', lastName: 'Sinfiy', kind: 'tutor' },
        },
        'head_tutor',
      );
      expect(await fact('7 Oxford · 3 students · Class teacher: Sinfiy Gulnora')).toBeDefined();
    });

    it('names an acting Tutor of grades 5–11 as acting', async () => {
      await open(
        {
          ...ANSWER,
          readerIsTutor: false,
          tutor: { firstName: 'Dilfuza', lastName: 'Vaqtincha', kind: 'acting' },
        },
        'principal',
      );
      expect(await fact('7 Oxford · 3 students · Acting Tutor: Vaqtincha Dilfuza')).toBeDefined();
    });

    it('says "exempt that day" rather than "today" on a date other than today', async () => {
      const [anvar, botir, dilnoza] = ANSWER.students;
      if (anvar === undefined || botir === undefined || dilnoza === undefined) {
        throw new Error('scene');
      }
      await open({
        ...ANSWER,
        date: '2026-10-23',
        students: [{ ...anvar, exemption: 'exempt' }, botir, dilnoza],
      });
      expect(rowOf(ANVAR).querySelector('th [data-student-exemption]')?.textContent).toBe(
        en.journal.classAttendance.exemptOnDay,
      );
    });

    it('says "no Tutor" when the class has none on the date', async () => {
      await open({ ...ANSWER, readerIsTutor: false, tutor: null }, 'head_tutor');
      expect(await fact('7 Oxford · 3 students · no Tutor')).toBeDefined();
    });

    it('writes "Exempt today" and "Back from exemption" under the name', async () => {
      const [anvar, botir, dilnoza] = ANSWER.students;
      if (anvar === undefined || botir === undefined || dilnoza === undefined)
        throw new Error('scene');
      await open({
        ...ANSWER,
        students: [{ ...anvar, exemption: 'exempt' }, { ...botir, exemption: 'back' }, dilnoza],
      });
      const caption = (id: string) =>
        rowOf(id).querySelector('th [data-student-exemption]')?.textContent ?? null;
      expect(caption(ANVAR)).toBe(en.journal.classAttendance.exemptToday);
      expect(caption(BOTIR)).toBe(en.journal.classAttendance.backToday);
      expect(caption(DILNOZA)).toBeNull();
    });

    it('puts the reason under the day figure, in the danger colour on a day with a 0 or 3, with no Reason column', async () => {
      await open(ANSWER);
      const heads = [...document.querySelectorAll('thead th')].map((one) => one.textContent);
      expect(heads).not.toContain(en.journal.classAttendance.reason);
      const day = rowOf(ANVAR).querySelector('[data-day]') as HTMLElement;
      expect(day.firstElementChild?.textContent).toBe('0/2');
      expect(day.firstElementChild?.className).toContain('text-destructive');
      expect(day.querySelector('[data-reason="none"]')?.textContent).toBe(
        en.journal.classAttendance.noReason,
      );
      const botir = rowOf(BOTIR).querySelector('[data-day]') as HTMLElement;
      expect(botir.firstElementChild?.className).not.toContain('text-destructive');
      expect(botir.querySelector('[data-reason]')).toBeNull();
    });

    // Task 11.52 (owner, 6 December 2026): no line telling to click a 0 or 3.
    it('draws the legend under the panel, not inside it, ending with the day figure', async () => {
      await open(ANSWER);
      const legend = document.querySelector('[data-legend]') as HTMLElement;
      expect(legend.closest('.rounded-xl')).toBeNull();
      expect(legend.lastElementChild?.textContent).toBe(en.journal.classAttendance.legend.day);
    });

    it('opens a card 380 wide with a border, and keeps the navy outline on its button while it is open', async () => {
      await open(ANSWER);
      const zero = within(rowOf(ANVAR)).getAllByRole('button')[0] as HTMLElement;
      expect(zero.className).not.toContain('outline-foreground');
      fireEvent.click(zero);
      const card = await screen.findByRole('dialog');
      expect(card.className).toContain('w-[380px]');
      expect(card.className).toContain('border-border');
      expect(zero.className).toContain('outline-foreground');
      expect(card.querySelector('[data-day-covers] svg')).not.toBeNull();
      expect(card.querySelector('[data-day-covers]')?.className).toContain('bg-info-bg');
      // The day as words on their tints (the frames' short words).
      const words = [...card.querySelectorAll('[data-day-word]')].map((one) => one.textContent);
      expect(words).toEqual([
        en.journal.classAttendance.short.mark0,
        en.journal.classAttendance.short.mark3,
      ]);
      fireEvent.keyDown(document, { key: 'Escape' });
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(zero.className).not.toContain('outline-foreground');
    });

    it('draws each soat with its subject colour, the caption of its groups and "now"', async () => {
      await open(ANSWER);
      const head = document.querySelector('thead th[data-column-now]') as HTMLElement;
      expect(head.className).toContain('bg-today');
      expect(within(head).getByText(en.journal.classAttendance.nowMark)).toBeDefined();
      expect(head.querySelector('[class*="bg-subject-blue"]')).not.toBeNull();
    });
  });

  // Task 11.52: the owner's notes of 6 December 2026 on the test site.
  describe("the owner's notes of 6 December (task 11.52)", () => {
    const PE = uid(15);
    const TECH = uid(16);
    /** Soat 2 holds two subjects in parallel: physical education for girls, technology for boys. */
    const MIXED: ClassAttendance = {
      ...ANSWER,
      columns: [
        ...ANSWER.columns.slice(0, 1),
        {
          soat: 2,
          start: 565,
          end: 610,
          state: 'held',
          now: false,
          lessons: [
            {
              ...lesson(PE, 'Physical education', '7 Oxford Physical education girls'),
              colour: 'green',
            },
            { ...lesson(TECH, 'Technology', '7 Oxford Technology boys'), colour: 'lime' },
          ],
          figure: figure(1, 2),
          notEntered: [],
        },
      ],
      students: ANSWER.students.map((student, index) => ({
        ...student,
        cells: [
          student.cells[0] ?? { kind: 'none' as const },
          index === 0
            ? { kind: 'mark' as const, lessonId: TECH, mark: 0 as const, counted: true }
            : { kind: 'mark' as const, lessonId: PE, mark: 1 as const, counted: true },
        ],
        covers: index === 0 ? [0, 1] : [],
      })),
    };
    const open = async (answer: ClassAttendance) => {
      fakeApi({
        'GET /api/auth/session': () => json(sessionAs('tutor')),
        'GET /api/journal/class-attendance': () => json(answer),
      });
      renderApp('/journal/class-attendance');
      await waitFor(() => {
        expect(rowOf(ANVAR)).not.toBeNull();
      });
    };

    it('draws each subject of a soat with its own colour square, and no caption of a second subject', async () => {
      await open(MIXED);
      const head = document.querySelectorAll('thead th[data-column-soat]')[1] as HTMLElement;
      const subjects = head.querySelector('[data-column-subjects]') as HTMLElement;
      expect([...subjects.children].map((one) => one.textContent)).toEqual([
        'Physical education',
        'Technology',
      ]);
      expect(subjects.querySelector('[class*="bg-subject-green"]')).not.toBeNull();
      expect(subjects.querySelector('[class*="bg-subject-lime"]')).not.toBeNull();
      // The second subject is not repeated as the caption under them.
      expect(within(head).getAllByText('Technology')).toHaveLength(1);
    });

    it('shows a group on one line without the class name, its full name on hover and in the cell name', async () => {
      await open(MIXED);
      const cell = rowOf(ANVAR).querySelectorAll('td[data-cell]')[1] as HTMLElement;
      const group = cell.querySelector('[data-cell-group]') as HTMLElement;
      expect(group.textContent).toBe('Technology boys');
      expect(group.title).toBe('7 Oxford Technology boys');
      expect(group.className).toContain('truncate');
      expect(within(cell).getByRole('button').getAttribute('aria-label')).toContain(
        '7 Oxford Technology boys',
      );
    });

    it('keeps a group name that does not start with the class name whole', () => {
      expect(shortGroup('6 English C', '6 Oxford')).toBe('6 English C');
      expect(shortGroup('6 Oxford Technology boys', '6 Oxford')).toBe('Technology boys');
      expect(shortGroup('6 Oxford', '6 Oxford')).toBe('6 Oxford');
      expect(shortGroup('Choir', null)).toBe('Choir');
    });

    it('makes the name column as wide as the longest name, between 140 and 220', async () => {
      expect(nameColumnWidth(['Ali Bek'])).toBe(140);
      expect(nameColumnWidth(['Abdullayev Anvar'])).toBe(16 * 8 + 24);
      expect(nameColumnWidth(['Abdurahmonova-Saidaliyeva Mohinur Ulugʻbekovna'])).toBe(220);
      await open(ANSWER);
      const name = document.querySelectorAll('colgroup col')[1] as HTMLElement;
      expect(name.style.width).toBe(
        `${nameColumnWidth(['Abdullayev Anvar', 'Boboyev Botir', 'Davronova Dilnoza'])}px`,
      );
      const cell = rowOf(ANVAR).querySelector('th') as HTMLElement;
      expect(cell.className).toContain('truncate');
      expect(cell.title).toBe('Abdullayev Anvar');
    });
  });

  // Task 11.52 (`07`, Class attendance, Week; the owner, 6 December 2026: "marks only").
  describe('the week', () => {
    const TUESDAY = uid(17);
    /** Monday 26 to Tuesday 27 October: Monday's day of ANSWER, and Tuesday's one maths lesson. */
    const WEEK: ClassAttendance = {
      ...ANSWER,
      columns: [],
      students: [],
      dayFigure: null,
      week: {
        from: '2026-10-26',
        to: '2026-11-01',
        days: [
          { date: '2026-10-26', columns: ANSWER.columns, dayFigure: figure(5, 7) },
          {
            date: '2026-10-27',
            columns: [
              {
                soat: 1,
                start: 480,
                end: 525,
                state: 'not_started',
                now: false,
                lessons: [{ ...lesson(TUESDAY, 'Maths', null), state: 'not_started' }],
                figure: null,
                notEntered: [],
              },
            ],
            dayFigure: figure(0, 0),
          },
        ],
        students: ANSWER.students.map((student) => ({
          id: student.id,
          number: student.number,
          firstName: student.firstName,
          lastName: student.lastName,
          paternalName: student.paternalName,
          days: [student.cells, [{ kind: 'not_started', lessonId: TUESDAY }]],
          week: student.day,
        })),
        // Deliberately not the sum of the rows: the page shows the server's figure.
        weekFigure: figure(9, 11),
      },
    };
    let calls: ApiCall[] = [];
    const openWeek = async (role: Role = 'tutor') => {
      calls = fakeApi({
        'GET /api/auth/session': () => json(sessionAs(role)),
        // The day for a request without span, the week for one with it.
        'GET /api/journal/class-attendance': () =>
          json((calls.at(-1)?.query ?? '').includes('span=week') ? WEEK : ANSWER),
      });
      renderApp('/journal/class-attendance?view=week');
      await waitFor(() => {
        expect(document.querySelector('[data-class-attendance-week]')).not.toBeNull();
      });
    };

    it('asks for the week, and draws the school days with one square per lesson and the server’s figures', async () => {
      await openWeek();
      expect(
        calls.find((one) => one.route === 'GET /api/journal/class-attendance')?.query,
      ).toContain('span=week');
      const days = [...document.querySelectorAll('thead th[data-week-day]')];
      expect(days.map((one) => one.getAttribute('data-week-day'))).toEqual([
        '2026-10-26',
        '2026-10-27',
      ]);
      expect(days[0]?.getAttribute('data-today')).toBe('true');
      expect(within(days[1] as HTMLElement).getByText('1 lesson')).toBeDefined();
      // Monday: Anvar's 0 and 3 are buttons, the lesson not yet started an empty square.
      const monday = rowOf(ANVAR).querySelector('[data-week-cells="2026-10-26"]') as HTMLElement;
      expect(
        within(monday)
          .getAllByRole('button')
          .map((one) => one.textContent),
      ).toEqual(['0', '3']);
      expect(monday.querySelector('[data-square="not_started"]')?.textContent).toBe('');
      // The week of each student and of the class, and each day's foot, from the server.
      expect(rowOf(ANVAR).querySelector('[data-week]')?.textContent).toBe('0/2');
      expect(document.querySelector('[data-week-total]')?.textContent).toBe('9/11');
      expect(document.querySelector('[data-week-footer="2026-10-26"]')?.textContent).toBe('5/7');
      // The header counts the week's students; the legend ends with the week's line.
      expect(await screen.findByText('7 Oxford · 3 students')).toBeDefined();
      const legend = document.querySelector('[data-legend]') as HTMLElement;
      expect(legend.lastElementChild?.textContent).toBe(en.journal.classAttendance.week.legend);
      // The switch shows the week chosen; "This week" is off while the week holds today.
      expect(
        screen.getByRole('radio', { name: en.journal.classAttendance.week.week }),
      ).toHaveProperty('checked', true);
      expect(
        screen.getByRole('button', { name: en.journal.classAttendance.week.thisWeek }),
      ).toHaveProperty('disabled', true);
    });

    // Review should-fix 6: the week's empty states.
    it.each<[string, Partial<NonNullable<ClassAttendance['week']>>, string]>([
      ['no school day', { days: [] }, en.journal.classAttendance.week.noDays],
      ['no student', { students: [] }, en.journal.classAttendance.noStudents],
    ])('says so for a week with %s', async (_what, change, text) => {
      const empty: ClassAttendance = {
        ...WEEK,
        week: { ...(WEEK.week as NonNullable<ClassAttendance['week']>), ...change },
      };
      fakeApi({
        'GET /api/auth/session': () => json(sessionAs('tutor')),
        'GET /api/journal/class-attendance': () => json(empty),
      });
      renderApp('/journal/class-attendance?view=week');
      expect(await screen.findByText(text)).toBeDefined();
      expect(document.querySelector('[data-class-attendance-week]')).toBeNull();
      expect(document.querySelector('[data-legend]')).toBeNull();
    });

    it('opens the card of a 0 from the day’s own answer', async () => {
      await openWeek();
      const monday = rowOf(ANVAR).querySelector('[data-week-cells="2026-10-26"]') as HTMLElement;
      fireEvent.click(within(monday).getAllByRole('button')[0] as HTMLElement);
      const card = await screen.findByRole('dialog');
      expect(within(card).getByText('Abdullayev Anvar')).toBeDefined();
      expect(card.querySelector('[data-day-covers]')?.textContent).toBe(
        'The reason covers lessons 1 and 3',
      );
      const day = calls.filter((one) => one.route === 'GET /api/journal/class-attendance').at(-1);
      expect(day?.query).toContain('date=2026-10-26');
      expect(day?.query).not.toContain('span');
      fireEvent.keyDown(document, { key: 'Escape' });
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    });

    it('opens a day from its name, moves a week at a time, and goes back to the day by the switch', async () => {
      await openWeek();
      const tuesday = document.querySelector(
        'thead th[data-week-day="2026-10-27"] a',
      ) as HTMLElement;
      expect(tuesday.getAttribute('href')).toContain('date=2026-10-27');
      expect(tuesday.getAttribute('href')).not.toContain('view=week');
      fireEvent.click(screen.getByRole('button', { name: en.journal.classAttendance.week.next }));
      await waitFor(() => {
        expect(calls.some((one) => (one.query ?? '').includes('date=2026-11-02'))).toBe(true);
      });
      expect(calls.at(-1)?.query).toContain('span=week');
      fireEvent.click(screen.getByRole('radio', { name: en.journal.classAttendance.week.day }));
      await waitFor(() => {
        expect(document.querySelector('[data-class-attendance-grid]')).not.toBeNull();
      });
      expect(document.querySelector('[data-class-attendance-week]')).toBeNull();
    });
  });
});
