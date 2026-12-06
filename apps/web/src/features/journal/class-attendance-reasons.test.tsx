import type { ClassAttendance, StudentAbsences } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { listFilter } from '@/testing/list-filters';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

const uid = (n: number): string => `0199e000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const OXFORD = uid(20);
const CAMBRIDGE = uid(21);
const Q1 = uid(40);
const Q2 = uid(41);

/** The quarter fields of an answer (task 11.52). */
const QUARTERS = {
  today: '2026-10-27',
  quarterId: Q1,
  quarters: [
    { id: Q1, number: 1, start: '2026-09-01', end: '2026-10-31' },
    { id: Q2, number: 2, start: '2026-11-09', end: '2026-12-28' },
  ],
};

// All names are invented.
const ANSWER: StudentAbsences = {
  classId: OXFORD,
  from: '2026-09-01',
  to: '2026-10-27',
  ...QUARTERS,
  classes: [
    { id: OXFORD, name: '7 Oxford' },
    { id: CAMBRIDGE, name: '7 Cambridge' },
  ],
  days: [
    {
      student: {
        id: uid(101),
        uid: '0000101',
        firstName: 'Ali',
        lastName: 'Zokirov',
        paternalName: null,
      },
      class: { id: OXFORD, name: '7 Oxford', grade: 7 },
      date: '2026-10-27',
      lessons: [
        {
          id: uid(60),
          start: 480,
          subject: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
          mark: 0,
        },
        {
          id: uid(61),
          start: 535,
          subject: { uz: 'Fizika', ru: 'Физика', en: 'Physics' },
          mark: 3,
        },
      ],
      presentEarlier: true,
      reason: null,
      canEdit: true,
    },
    {
      student: {
        id: uid(102),
        uid: '0000102',
        firstName: 'Lola',
        lastName: 'Bakirova',
        paternalName: null,
      },
      class: { id: OXFORD, name: '7 Oxford', grade: 7 },
      date: '2026-10-26',
      lessons: [],
      presentEarlier: false,
      reason: {
        studentId: uid(102),
        date: '2026-10-26',
        category: 'family',
        note: 'Wedding',
        file: null,
        changedBy: { accountId: uid(90), login: 'nodira.k', name: 'Karimova Nodira' },
        changedAt: '2026-10-26T05:00:00.000Z',
      },
      canEdit: true,
    },
  ],
};

/** The Sabablar tab of Class attendance (task 11.52). */
const PAGE = '/journal/class-attendance?tab=reasons';
const MISSING = `&f=${encodeURIComponent(JSON.stringify({ category: 'none' }))}`;

function open(
  role: 'tutor' | 'head_tutor' | 'teacher' = 'tutor',
  language: 'en' | 'ru' = 'en',
  answer: StudentAbsences = ANSWER,
  path = PAGE,
) {
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(sessionOf({ language, assignments: [{ role, branchId: NORTH.id }] })),
    'GET /api/journal/student-absences': () => json(answer),
    [`PUT /api/journal/student-absences/${uid(101)}/2026-10-27`]: (body) =>
      json({
        studentId: uid(101),
        date: '2026-10-27',
        ...(body as object),
        changedBy: { accountId: uid(91), login: 'tutor', name: 'Tutor Name' },
        changedAt: '2026-10-27T06:00:00.000Z',
      }),
    'GET /api/journal/journals': () =>
      json({ own: { teacherId: null, classIds: [] }, years: [], yearId: null, journals: [] }),
  });
  renderApp(path, language);
  return calls;
}

const rows = () => [...document.querySelectorAll('tbody tr')];

const PARIS = uid(22);
const LONDON = uid(23);

/** A day of `classId` for the All classes answer (task 11.49). */
const dayIn = (
  n: number,
  schoolClass: { id: string; name: string; grade: number },
  last: string,
): StudentAbsences['days'][number] => ({
  student: {
    id: uid(n),
    uid: String(n).padStart(7, '0'),
    firstName: 'Olim',
    lastName: last,
    paternalName: null,
  },
  class: schoolClass,
  date: '2026-10-27',
  lessons: [
    {
      id: uid(n + 1000),
      start: 480,
      subject: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
      mark: 0,
    },
  ],
  presentEarlier: false,
  reason: null,
  canEdit: true,
});

/** All classes: no class named, the days of three classes (task 11.49). */
const ALL: StudentAbsences = {
  classId: null,
  from: '2026-09-01',
  to: '2026-10-27',
  ...QUARTERS,
  classes: [
    { id: PARIS, name: '5 Paris' },
    { id: OXFORD, name: '7 Oxford' },
    { id: LONDON, name: '10 London' },
  ],
  days: [
    dayIn(201, { id: LONDON, name: '10 London', grade: 10 }, 'Aliyev'),
    dayIn(202, { id: OXFORD, name: '7 Oxford', grade: 7 }, 'Bekov'),
    dayIn(203, { id: PARIS, name: '5 Paris', grade: 5 }, 'Davronov'),
  ],
};

/** Zokirov's day in 7 Oxford, as the Class attendance route answers it. */
const DAY: ClassAttendance = {
  date: '2026-10-27',
  today: '2026-10-27',
  classes: [{ id: OXFORD, name: '7 Oxford' }],
  classId: OXFORD,
  className: '7 Oxford',
  grade: 7,
  tutor: null,
  readerIsTutor: true,
  dayFigure: { attended: 0, marked: 1, unmarked: 0, exempt: 0, percent: 0 },
  editsReasons: true,
  columns: [
    {
      soat: 1,
      start: 480,
      end: 525,
      state: 'held',
      now: false,
      lessons: [
        {
          id: uid(60),
          subject: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
          colour: 'blue',
          group: null,
          teacher: null,
          state: 'held',
        },
      ],
      figure: { attended: 0, marked: 1, unmarked: 0, exempt: 0, percent: 0 },
      notEntered: [],
    },
  ],
  students: [
    {
      id: uid(101),
      number: 1,
      firstName: 'Ali',
      lastName: 'Zokirov',
      paternalName: null,
      cells: [{ kind: 'mark', lessonId: uid(60), mark: 0, counted: true }],
      day: { attended: 0, marked: 1, unmarked: 0, exempt: 0, percent: 0 },
      covers: [0],
      exemption: null,
      reason: null,
    },
  ],
};

const absencesCalls = (calls: ReturnType<typeof open>) =>
  calls.filter((call) => call.route === 'GET /api/journal/student-absences');

// docs/spec/edge-cases/journal.md, "A Tutor records why a student was absent"; task 6.3; task
// 11.52: the Sabablar tab of Class attendance (`07`, Class attendance, Sabablar).
describe('the Sabablar tab', () => {
  it('lists the days with the lessons missed, the sign of a day at school earlier and the reason', async () => {
    open();
    await screen.findByRole('heading', { name: en.journal.classAttendance.title });
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    // Task 11.52: oldest first, the day with its "days ago", the marks as words on their tints.
    const [first, second] = rows();
    expect(first?.textContent).toContain('Bakirova');
    expect(first?.textContent).toContain(en.journal.classAttendance.reasons.yesterday);
    expect(first?.textContent).toContain(en.journal.absences.categories.family);
    expect(first?.textContent).toContain('Wedding');
    expect(second?.textContent).toContain('Zokirov');
    expect(second?.textContent).toContain(en.journal.classAttendance.reasons.today);
    // The mark's word, not its code alone (owner, 4 December 2026).
    expect(second?.textContent).toContain(
      `${en.journal.lessonMode.marks.absent}, ${en.journal.lessonMode.marks.skipped}`,
    );
    expect(second?.textContent).toContain(
      en.journal.classAttendance.reasons.lessonsEarlier.replace(
        '{{lessons}}',
        '08:00 Mathematics, 08:55 Physics',
      ),
    );
    expect(second?.querySelector('[data-reason="none"]')?.textContent).toBe(
      en.journal.classAttendance.notEntered,
    );
  });

  it('sets the reason of a day from the side panel', async () => {
    const calls = open();
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: /Zokirov/ }));
    fireEvent.click(await screen.findByRole('button', { name: en.journal.absences.setReason }));
    const form = await screen.findByRole('form', { name: en.journal.absences.setReason });
    fireEvent.change(within(form).getByRole('combobox', { name: en.journal.absences.category }), {
      target: { value: 'illness' },
    });
    fireEvent.change(within(form).getByRole('textbox', { name: en.journal.absences.note }), {
      target: { value: 'Fever' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(
        calls.find((call) => call.route.startsWith('PUT /api/journal/student-absences/'))?.body,
      ).toEqual({ category: 'illness', note: 'Fever' });
    });
  });

  it('asks for a reason before saving none', async () => {
    const calls = open();
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: /Zokirov/ }));
    fireEvent.click(await screen.findByRole('button', { name: en.journal.absences.setReason }));
    const form = await screen.findByRole('form', { name: en.journal.absences.setReason });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await within(form).findByText(en.journal.absences.noCategory, { selector: '[id]' });
    expect(calls.some((call) => call.route.startsWith('PUT '))).toBe(false);
  });

  it('reads the class chosen from the address and offers the classes, in Russian', async () => {
    const calls = open('head_tutor', 'ru', {
      ...ANSWER,
      days: ANSWER.days.map((day) => ({ ...day, canEdit: false })),
    });
    await screen.findByRole('heading', { name: ru.journal.classAttendance.title });
    fireEvent.change(await waitFor(() => listFilter(ru.journal.absences.classes)), {
      target: { value: CAMBRIDGE },
    });
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.route === 'GET /api/journal/student-absences' &&
            call.query === `?classId=${CAMBRIDGE}&quarter=current`,
        ),
      ).toBe(true);
    });
  });

  it('gives no way to change a day the reader may not edit', async () => {
    open('head_tutor', 'en', {
      ...ANSWER,
      days: ANSWER.days.map((day) => ({ ...day, canEdit: false })),
    });
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: /Zokirov/ }));
    await screen.findByText(en.journal.absences.lessons, { selector: 'dt' });
    expect(screen.queryByRole('button', { name: en.journal.absences.setReason })).toBeNull();
  });

  // Task 11.52 (owner, 6 December 2026: "remove old page"): no longer a page of Journals.
  it('is no longer linked from the Journals page', async () => {
    open('tutor', 'en', ANSWER, '/journal');
    await screen.findByRole('heading', { name: en.journal.page.title });
    expect(screen.queryByRole('link', { name: en.journal.absences.title })).toBeNull();
  });

  it('opens the old address as the tab, on the days with no reason yet', async () => {
    const calls = open(
      'tutor',
      'en',
      ANSWER,
      '/journal/student-absences?from=2026-10-01&to=2026-10-02',
    );
    await screen.findByRole('heading', { name: en.journal.classAttendance.title });
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
    expect(
      screen
        .getByRole('tab', { name: en.journal.classAttendance.tabs.reasons })
        .getAttribute('aria-selected'),
    ).toBe('true');
    expect(absencesCalls(calls)[0]?.query).toBe('?quarter=current');
  });

  it('opens on the days with no reason from the tab, and shows all by the switch', async () => {
    open('tutor', 'en', ANSWER, `${PAGE}${MISSING}`);
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
    expect(rows()[0]?.textContent).toContain('Zokirov');
    const missing = screen.getByRole('radio', {
      name: en.journal.classAttendance.reasons.missing_one.replace('{{count}}', '1'),
    });
    expect(missing).toHaveProperty('checked', true);
    fireEvent.click(
      screen.getByRole('radio', {
        name: en.journal.classAttendance.reasons.all_other.replace('{{count}}', '2'),
      }),
    );
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    expect(window.location.search).not.toContain('category');
  });

  it('reads another quarter when it is chosen', async () => {
    const calls = open();
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    fireEvent.change(
      screen.getByRole('combobox', { name: en.journal.classAttendance.reasons.quarter }),
      {
        target: { value: Q2 },
      },
    );
    await waitFor(() => {
      expect(absencesCalls(calls).some((call) => call.query === `?quarter=${Q2}`)).toBe(true);
    });
  });

  it('opens the card of the day from Write the reason, from the class’s day', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ language: 'en', assignments: [{ role: 'tutor', branchId: NORTH.id }] })),
      'GET /api/journal/student-absences': () => json(ANSWER),
      'GET /api/journal/class-attendance': () => json(DAY),
    });
    renderApp(PAGE, 'en');
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    const write = within(rows()[1] as HTMLElement).getByRole('button', {
      name: en.journal.classAttendance.reasons.write,
    });
    fireEvent.click(write);
    const card = await screen.findByRole('dialog');
    expect(within(card).getByText('Zokirov Ali')).toBeDefined();
    expect(calls.find((call) => call.route === 'GET /api/journal/class-attendance')?.query).toBe(
      `?classId=${OXFORD}&date=2026-10-27`,
    );
    // The row's side panel did not open: the button is the card's.
    expect(window.location.search).not.toContain('open=');
    // A row with a reason, or one the reader may not change, opens the card to read.
    expect(
      within(rows()[0] as HTMLElement).getByRole('button', {
        name: en.journal.classAttendance.reasons.open,
      }),
    ).toBeDefined();
  });

  // Task 11.49 (owner, 4 December 2026): "I should be able to see the absences by all classes".
  describe('All classes', () => {
    it('opens on All classes, sends no class, and shows the class of each row', async () => {
      const calls = open('head_tutor', 'en', ALL);
      await waitFor(() => {
        expect(rows()).toHaveLength(3);
      });
      expect(absencesCalls(calls)[0]?.query ?? '').toBe('?quarter=current');
      const field = listFilter(en.journal.absences.classes);
      expect(field.value).toBe('');
      expect(
        within(field)
          .getAllByRole('option')
          .map((one) => one.textContent),
      ).toEqual([en.journal.absences.allClasses, '5 Paris', '7 Oxford', '10 London']);
      // The class of each row under the student's name (the design, frame A).
      expect(rows().map((row) => row.textContent)).toEqual([
        expect.stringContaining('10 London'),
        expect.stringContaining('7 Oxford'),
        expect.stringContaining('5 Paris'),
      ]);
    });

    it('filters the list by class', async () => {
      open(
        'head_tutor',
        'en',
        ALL,
        `${PAGE}&f=${encodeURIComponent(JSON.stringify({ class: OXFORD }))}`,
      );
      await waitFor(() => {
        expect(rows()).toHaveLength(1);
      });
      expect(rows()[0]?.textContent).toContain('Bekov');
    });

    it('sends the class chosen', async () => {
      const calls = open('head_tutor', 'en', ALL);
      await waitFor(() => {
        expect(rows()).toHaveLength(3);
      });
      fireEvent.change(listFilter(en.journal.absences.classes), {
        target: { value: LONDON },
      });
      await waitFor(() => {
        expect(
          absencesCalls(calls).some((call) => call.query === `?classId=${LONDON}&quarter=current`),
        ).toBe(true);
      });
    });

    it('goes back to All classes: the class leaves the address and no classId is sent', async () => {
      const calls = open(
        'head_tutor',
        'en',
        { ...ALL, classId: LONDON },
        `${PAGE}&class=${LONDON}`,
      );
      await waitFor(() => {
        expect(absencesCalls(calls)[0]?.query).toBe(`?classId=${LONDON}&quarter=current`);
      });
      fireEvent.change(listFilter(en.journal.absences.classes), {
        target: { value: '' },
      });
      await waitFor(() => {
        expect(absencesCalls(calls).some((call) => call.query === '?quarter=current')).toBe(true);
      });
      expect(window.location.search).not.toContain('class=');
    });

    it('shows no Class column for one class chosen, and still offers All classes', async () => {
      open(
        'head_tutor',
        'en',
        {
          ...ALL,
          classId: LONDON,
          days: [dayIn(201, { id: LONDON, name: '10 London', grade: 10 }, 'Aliyev')],
        },
        `${PAGE}&class=${LONDON}`,
      );
      await waitFor(() => {
        expect(rows()).toHaveLength(1);
      });
      expect(rows()[0]?.textContent).not.toContain('10 London');
      const field = listFilter(en.journal.absences.classes);
      expect(within(field).getAllByRole('option')[0]?.textContent).toBe(
        en.journal.absences.allClasses,
      );
    });

    it('lists the rows of both classes of a Tutor of two', async () => {
      open('tutor', 'en', {
        ...ALL,
        classes: [
          { id: PARIS, name: '5 Paris' },
          { id: OXFORD, name: '7 Oxford' },
        ],
        days: ALL.days.slice(1),
      });
      await waitFor(() => {
        expect(rows()).toHaveLength(2);
      });
      expect(rows()[0]?.textContent).toContain('7 Oxford');
      expect(rows()[1]?.textContent).toContain('5 Paris');
      const field = listFilter(en.journal.absences.classes);
      expect(
        within(field)
          .getAllByRole('option')
          .map((one) => one.textContent),
      ).toEqual([en.journal.absences.allClasses, '5 Paris', '7 Oxford']);
    });

    it('gives a Tutor of one class that class, with no All classes', async () => {
      open('tutor', 'en', { ...ANSWER, classes: [{ id: OXFORD, name: '7 Oxford' }] });
      await waitFor(() => {
        expect(rows()).toHaveLength(2);
      });
      const field = listFilter(en.journal.absences.classes);
      expect(
        within(field)
          .getAllByRole('option')
          .map((one) => one.textContent),
      ).toEqual(['7 Oxford']);
    });

    it('opens a row of All classes by its student cell', async () => {
      open('head_tutor', 'en', ALL);
      await waitFor(() => {
        expect(rows()).toHaveLength(3);
      });
      fireEvent.click(screen.getByRole('button', { name: /Bekov/ }));
      await screen.findByText(en.journal.absences.lessons, { selector: 'dt' });
    });

    // Owner, 4 December 2026: pages in place of "Show more".
    it('draws a long list a page at a time', async () => {
      const many = Array.from({ length: 130 }, (_, n) =>
        dayIn(
          300 + n,
          { id: OXFORD, name: '7 Oxford', grade: 7 },
          `Olimov${String(n).padStart(3, '0')}`,
        ),
      );
      open('head_tutor', 'en', { ...ALL, days: many });
      await waitFor(() => {
        expect(rows()).toHaveLength(100);
      });
      const pages = screen.getByRole('navigation', { name: en.list.pages });
      fireEvent.click(
        within(pages).getByRole('button', { name: en.list.page.replace('{{n}}', '2') }),
      );
      await waitFor(() => {
        expect(rows()).toHaveLength(30);
      });
    });
  });
});
