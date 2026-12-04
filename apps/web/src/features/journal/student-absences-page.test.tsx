import type { StudentAbsences } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

const uid = (n: number): string => `0199e000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const OXFORD = uid(20);
const CAMBRIDGE = uid(21);

// All names are invented.
const ANSWER: StudentAbsences = {
  classId: OXFORD,
  from: '2026-10-26',
  to: '2026-10-27',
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

function open(
  role: 'tutor' | 'head_tutor' | 'teacher' = 'tutor',
  language: 'en' | 'ru' = 'en',
  answer: StudentAbsences = ANSWER,
  path = '/journal/student-absences',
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
  from: '2026-10-26',
  to: '2026-10-27',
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

const absencesCalls = (calls: ReturnType<typeof open>) =>
  calls.filter((call) => call.route === 'GET /api/journal/student-absences');

// docs/spec/edge-cases/journal.md, "A Tutor records why a student was absent"; task 6.3.
describe('Student absences', () => {
  it('lists the days with the lessons missed, the sign of a day at school earlier and the reason', async () => {
    open();
    await screen.findByRole('heading', { name: en.journal.absences.title });
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    const [first, second] = rows();
    expect(first?.textContent).toContain('Zokirov');
    // The mark's word, not its code (owner, 4 December 2026).
    expect(first?.textContent).toContain(
      `08:00 Mathematics (${en.journal.lessonMode.marks.absent})`,
    );
    expect(first?.textContent).toContain(`08:55 Physics (${en.journal.lessonMode.marks.skipped})`);
    expect(first?.textContent).not.toContain('(0)');
    expect(first?.textContent).toContain(en.journal.absences.atSchoolEarlier);
    expect(first?.textContent).toContain(en.journal.absences.none);
    expect(second?.textContent).toContain(en.journal.absences.categories.family);
    expect(second?.textContent).toContain('Wedding');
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
    await screen.findByRole('heading', { name: ru.journal.absences.title });
    fireEvent.change(await screen.findByRole('combobox', { name: ru.journal.absences.classes }), {
      target: { value: CAMBRIDGE },
    });
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.route === 'GET /api/journal/student-absences' &&
            call.query === `?classId=${CAMBRIDGE}`,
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
    await screen.findByText(en.journal.absences.atSchoolEarlier, { selector: 'dt' });
    expect(screen.queryByRole('button', { name: en.journal.absences.setReason })).toBeNull();
  });

  it('is linked from the Journals page for the roles that read the reasons', async () => {
    open('tutor', 'en', ANSWER, '/journal');
    await screen.findByRole('link', { name: en.journal.absences.title });
  });

  it('is not linked from the Journals page for a Teacher', async () => {
    open('teacher', 'en', ANSWER, '/journal');
    await screen.findByRole('heading', { name: en.journal.page.title });
    expect(screen.queryByRole('link', { name: en.journal.absences.title })).toBeNull();
  });

  // Task 11.49 (owner, 4 December 2026): "I should be able to see the absences by all classes".
  describe('All classes', () => {
    it('opens on All classes, sends no class, and shows the class of each row', async () => {
      const calls = open('head_tutor', 'en', ALL);
      await waitFor(() => {
        expect(rows()).toHaveLength(3);
      });
      expect(absencesCalls(calls)[0]?.query ?? '').toBe('');
      const field = screen.getByRole('combobox', { name: en.journal.absences.classes });
      expect((field as HTMLSelectElement).value).toBe('');
      expect(
        within(field)
          .getAllByRole('option')
          .map((one) => one.textContent),
      ).toEqual([en.journal.absences.allClasses, '5 Paris', '7 Oxford', '10 London']);
      expect(
        screen.getByRole('columnheader', { name: new RegExp(en.journal.absences.class) }),
      ).toBeDefined();
      expect(rows().map((row) => row.textContent)).toEqual([
        expect.stringContaining('10 London'),
        expect.stringContaining('7 Oxford'),
        expect.stringContaining('5 Paris'),
      ]);
    });

    it('sorts the Class column by grade: 5 before 10', async () => {
      open('head_tutor', 'en', ALL, '/journal/student-absences?sort=class');
      await waitFor(() => {
        expect(rows().map((row) => row.textContent)).toEqual([
          expect.stringContaining('5 Paris'),
          expect.stringContaining('7 Oxford'),
          expect.stringContaining('10 London'),
        ]);
      });
    });

    it('filters the list by class', async () => {
      open(
        'head_tutor',
        'en',
        ALL,
        `/journal/student-absences?f=${encodeURIComponent(JSON.stringify({ class: OXFORD }))}`,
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
      fireEvent.change(screen.getByRole('combobox', { name: en.journal.absences.classes }), {
        target: { value: LONDON },
      });
      await waitFor(() => {
        expect(absencesCalls(calls).some((call) => call.query === `?classId=${LONDON}`)).toBe(true);
      });
    });

    it('goes back to All classes: the class leaves the address and no classId is sent', async () => {
      const calls = open(
        'head_tutor',
        'en',
        { ...ALL, classId: LONDON },
        `/journal/student-absences?class=${LONDON}`,
      );
      await waitFor(() => {
        expect(absencesCalls(calls)[0]?.query).toBe(`?classId=${LONDON}`);
      });
      fireEvent.change(screen.getByRole('combobox', { name: en.journal.absences.classes }), {
        target: { value: '' },
      });
      await waitFor(() => {
        expect(absencesCalls(calls).some((call) => (call.query ?? '') === '')).toBe(true);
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
        `/journal/student-absences?class=${LONDON}`,
      );
      await waitFor(() => {
        expect(rows()).toHaveLength(1);
      });
      expect(
        screen.queryByRole('columnheader', { name: new RegExp(`^${en.journal.absences.class}`) }),
      ).toBeNull();
      const field = screen.getByRole('combobox', { name: en.journal.absences.classes });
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
      const field = screen.getByRole('combobox', { name: en.journal.absences.classes });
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
      const field = screen.getByRole('combobox', { name: en.journal.absences.classes });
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
