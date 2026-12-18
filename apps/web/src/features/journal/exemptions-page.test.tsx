import type { Exemption, ExemptionPreview, Subject } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { countButton, countsDrawn, countText } from '@/testing/list-counts';
import { listFilter } from '@/testing/list-filters';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';
import { exemptionsSearch } from './exemptions-page';

const uid = (n: number): string => `0199e000-0000-7000-8000-${String(n).padStart(12, '0')}`;

// All names are invented.
const EXEMPTION: Exemption = {
  id: uid(1),
  batchId: uid(2),
  student: {
    id: uid(10),
    uid: '2600007',
    firstName: 'Malika',
    lastName: 'Rahimova',
    paternalName: null,
    className: '7 Oxford',
  },
  kind: 'temporary',
  subjects: null,
  startDate: '2026-10-12',
  endDate: '2026-10-20',
  slots: null,
  category: 'illness',
  document: null,
  grantedBy: { accountId: uid(90), login: 'dilnoza.s', name: 'Saidova Dilnoza' },
  grantedAt: '2026-10-21T05:00:00.000Z',
  state: 'ended',
  endCause: null,
  voided: null,
  movedFrom: false,
  version: 1,
};

const PREVIEW: ExemptionPreview = {
  yearEnd: '2027-05-31',
  closedPart: null,
  students: [
    {
      studentId: uid(10),
      auto: [
        {
          lessonId: uid(20),
          date: '2026-10-12',
          start: '08:00',
          subject: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
          mark: 0,
          numbers: 0,
          locked: true,
        },
      ],
      choose: [
        {
          lessonId: uid(21),
          date: '2026-10-19',
          start: '08:00',
          subject: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
          mark: 1,
          numbers: 0,
          locked: true,
        },
      ],
      reopen: [],
      overlap: null,
    },
  ],
};

const CLASS = {
  id: uid(30),
  academicYearId: uid(31),
  yearName: '2026–2027',
  yearStatus: 'current',
  grade: 7,
  name: 'Oxford',
  language: 'uz',
  mainRoom: null,
  maxSize: 25,
  students: 1,
  tutor: null,
  acting: null,
  archived: false,
  version: 0,
};

const CLASS_TWO = { ...CLASS, id: uid(32), name: 'Kent' };

const subject = (n: number, fields: Partial<Subject> = {}): Subject => ({
  codesOn: false,
  departmentSince: null,
  departmentMove: null,
  id: uid(200 + n),
  names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
  departmentId: uid(9),
  grades: [7, 8],
  colour: 'blue',
  journalType: 'graded',
  ratingExam: false,
  groupSubject: false,
  languageRule: true,
  demanding: false,
  archivedAt: null,
  quarterWeightsMissing: 0,
  quarterCount: 4,
  ...fields,
});

const MATHS = subject(1);
/** Archived: the subjects list answers it, marked (`GET /api/setup/subjects`). */
const ARCHIVED = subject(2, {
  names: { uz: 'Ornitologiya', ru: 'Орнитология', en: 'Ornithology' },
  archivedAt: '2026-10-01T06:00:00.000Z',
});
const SUBJECTS = {
  'GET /api/setup/subjects': () =>
    json({ subjects: [MATHS, ARCHIVED], mayMoveDepartment: false, maySwitchCodes: false }),
};

/**
 * The list with "All" chosen in its state filter: it opens on the exemptions in
 * force or coming (owner, 28 November 2026), and these tests read an ended one.
 */
const EVERY_STATE = `/journal/exemptions?f=${encodeURIComponent(JSON.stringify({ state: '*' }))}`;

function open(
  role: 'academic_vice_principal' | 'principal',
  more: Parameters<typeof fakeApi>[0] = {},
  path = EVERY_STATE,
) {
  const calls = fakeApi({
    'GET /api/auth/session': () => json(sessionOf({ assignments: [{ role, branchId: NORTH.id }] })),
    'GET /api/exemptions': () => json({ today: '2026-10-21', items: [EXEMPTION], more: 0 }),
    [`GET /api/exemptions/${EXEMPTION.id}/reason`]: () =>
      json({ id: EXEMPTION.id, category: 'illness', detail: 'A certificate from the clinic' }),
    'GET /api/classes': () => json({ classes: [CLASS, CLASS_TWO] }),
    [`GET /api/classes/${CLASS_TWO.id}/members`]: () =>
      json({
        members: [
          {
            id: uid(41),
            studentId: uid(11),
            uid: '2600008',
            firstName: 'Bobur',
            lastName: 'Karimov',
            from: '2026-09-01',
            until: '2027-06-01',
            state: 'current',
          },
        ],
        freeToday: 24,
        freeLeast: 24,
        today: '2026-10-21',
      }),
    [`GET /api/classes/${CLASS.id}/members`]: () =>
      json({
        members: [
          {
            id: uid(40),
            studentId: uid(10),
            uid: '2600007',
            firstName: 'Malika',
            lastName: 'Rahimova',
            from: '2026-09-01',
            until: '2027-06-01',
            state: 'current',
          },
        ],
        freeToday: 24,
        freeLeast: 24,
        today: '2026-10-21',
      }),
    'POST /api/exemptions/preview': () => json(PREVIEW),
    'POST /api/exemptions': () => json({ batchId: uid(2), exemptions: [EXEMPTION] }),
    ...more,
  });
  renderApp(path, 'en');
  return calls;
}

const posts = (calls: ReturnType<typeof fakeApi>, route: string) =>
  calls.filter((call) => call.route === route);

// docs/spec/07-journal.md, Exemptions and Problem cases; docs/spec/edge-cases/exemptions.md
// (task 8.5).
describe('the Exemptions page', () => {
  // `07`, Problem cases: "lists all of them with filters (class, kind, subject, in force, ending
  // this week)" (spec review of the code, should-fix 9). Today is Wednesday 21 October.
  it('filters by class, subject and ending this week', async () => {
    const PE = {
      id: uid(50),
      name: { uz: 'Jismoniy tarbiya', ru: 'Физкультура', en: 'Physical education' },
    };
    const MATHS = { id: uid(51), name: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' } };
    const items: Exemption[] = [
      EXEMPTION,
      {
        ...EXEMPTION,
        id: uid(3),
        student: { ...EXEMPTION.student, id: uid(11), lastName: 'Karimov', className: '7 Kent' },
        subjects: [PE],
        startDate: '2026-10-19',
        endDate: '2026-10-23',
        state: 'in_force',
      },
      {
        ...EXEMPTION,
        id: uid(4),
        student: { ...EXEMPTION.student, id: uid(12), lastName: 'Saidov' },
        subjects: [MATHS],
        startDate: '2026-10-26',
        endDate: '2026-10-30',
        state: 'coming',
      },
    ];
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'principal', branchId: NORTH.id }] })),
      'GET /api/exemptions': () => json({ today: '2026-10-21', items, more: 0 }),
    });
    renderApp(EVERY_STATE, 'en');
    const names = () =>
      [...document.querySelectorAll('tbody tr')].map(
        (row) => /(Rahimova|Karimov|Saidov)/.exec(row.textContent ?? '')?.[1],
      );
    await waitFor(() => {
      expect(names()).toHaveLength(3);
    });
    const choose = (label: string, value: string) => {
      fireEvent.change(listFilter(label), { target: { value } });
    };
    choose(en.journal.exemptions.class, '7 Kent');
    await waitFor(() => {
      expect(names()).toEqual(['Karimov']);
    });
    choose(en.journal.exemptions.class, '');
    choose(en.journal.exemptions.scope, MATHS.id);
    await waitFor(() => {
      expect(names().sort()).toEqual(['Rahimova', 'Saidov']);
    });
    choose(en.journal.exemptions.scope, '');
    choose(en.journal.exemptions.state, 'ending_this_week');
    await waitFor(() => {
      expect(names()).toEqual(['Karimov']);
    });
  });

  // Owner, 28 November 2026: "Every list should show active". The list opens on the
  // exemptions in force or coming; the ended and voided ones are one click away.
  it('opens on the exemptions in force or coming, with the ended and voided ones a click away', async () => {
    const student = (n: number, lastName: string) => ({
      ...EXEMPTION.student,
      id: uid(20 + n),
      lastName,
    });
    const items: Exemption[] = [
      EXEMPTION,
      { ...EXEMPTION, id: uid(5), student: student(1, 'Karimov'), state: 'in_force' },
      { ...EXEMPTION, id: uid(6), student: student(2, 'Saidov'), state: 'coming' },
      { ...EXEMPTION, id: uid(7), student: student(3, 'Nazarov'), state: 'voided' },
    ];
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'principal', branchId: NORTH.id }] })),
      'GET /api/exemptions': () => json({ today: '2026-10-21', items, more: 0 }),
    });
    const { router } = renderApp('/journal/exemptions', 'en');
    const names = () =>
      [...document.querySelectorAll('tbody tr')].map(
        (row) => /(Rahimova|Karimov|Saidov|Nazarov)/.exec(row.textContent ?? '')?.[1],
      );
    await waitFor(() => {
      expect(names()).toEqual(['Karimov', 'Saidov']);
    });
    expect(countsDrawn()).toBe(
      `${countText('inForceOrComing', 2)}·${countText('ended', 1)}·${countText('voided', 1)}`,
    );
    fireEvent.click(countButton('ended', 1));
    await waitFor(() => {
      expect(names()).toEqual(['Rahimova']);
    });
    expect(router.state.location.search).toEqual({ view: 'list', f: { state: 'ended' } });
    fireEvent.click(countButton('voided', 1));
    await waitFor(() => {
      expect(names()).toEqual(['Nazarov']);
    });
  });

  it('lists the exemptions and opens the reason on a click only', async () => {
    const calls = open('principal');
    expect(await screen.findByRole('heading', { name: en.journal.exemptions.title })).toBeDefined();
    expect(screen.queryByRole('button', { name: en.journal.exemptions.new })).toBeNull();
    const row = await waitFor(() => {
      const found = [...document.querySelectorAll('tbody tr')].find((one) =>
        one.textContent?.includes('Rahimova'),
      );
      expect(found).toBeDefined();
      return found as HTMLElement;
    });
    expect(posts(calls, `GET /api/exemptions/${EXEMPTION.id}/reason`)).toHaveLength(0);
    fireEvent.click(within(row).getAllByRole('button')[0] as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: en.journal.exemptions.showReason }));
    expect(await screen.findByText('A certificate from the clinic')).toBeDefined();
    expect(posts(calls, `GET /api/exemptions/${EXEMPTION.id}/reason`)).toHaveLength(1);
  });

  it('enters an exemption after the preview, with a choice for the lesson with a present mark', async () => {
    const calls = open('academic_vice_principal');
    fireEvent.click(await screen.findByRole('button', { name: en.journal.exemptions.new }));
    const dialog = await screen.findByRole('form', { name: en.journal.exemptions.new });
    fireEvent.change(
      await within(dialog).findByRole('combobox', { name: en.journal.exemptions.class }),
      { target: { value: CLASS.id } },
    );
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'Rahimova Malika' }));
    fireEvent.change(within(dialog).getByLabelText(en.journal.exemptions.startDate), {
      target: { value: '2026-10-12' },
    });
    fireEvent.change(within(dialog).getByLabelText(en.journal.exemptions.endDate), {
      target: { value: '2026-10-20' },
    });
    fireEvent.change(within(dialog).getByLabelText(en.journal.exemptions.detail), {
      target: { value: 'A certificate from the clinic' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.exemptions.check }));
    await waitFor(() => {
      expect(posts(calls, 'POST /api/exemptions/preview')).toHaveLength(1);
    });
    const save = await within(dialog).findByRole('button', { name: en.journal.exemptions.save });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(
      within(dialog).getByRole('radio', { name: en.journal.exemptions.choice.exempt }),
    );
    expect((save as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(posts(calls, 'POST /api/exemptions')).toHaveLength(1);
    });
    expect(posts(calls, 'POST /api/exemptions')[0]?.body).toMatchObject({
      studentIds: [uid(10)],
      kind: 'temporary',
      subjectIds: null,
      startDate: '2026-10-12',
      endDate: '2026-10-20',
      slots: null,
      category: 'illness',
      choices: [{ studentId: uid(10), lessonId: uid(21), choice: 'exempt' }],
    });
    expect(await screen.findByText(en.journal.exemptions.created)).toBeDefined();
  });

  // Review of the code of 8.5, finding 4: a student ticked under one class is not sent once the
  // class changes.
  it('clears the students ticked when the class changes', async () => {
    const calls = open('academic_vice_principal');
    fireEvent.click(await screen.findByRole('button', { name: en.journal.exemptions.new }));
    const dialog = await screen.findByRole('form', { name: en.journal.exemptions.new });
    const classField = await within(dialog).findByRole('combobox', {
      name: en.journal.exemptions.class,
    });
    fireEvent.change(classField, { target: { value: CLASS.id } });
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'Rahimova Malika' }));
    fireEvent.change(classField, { target: { value: CLASS_TWO.id } });
    const other = await within(dialog).findByRole('checkbox', { name: 'Karimov Bobur' });
    expect((other as HTMLInputElement).checked).toBe(false);
    fireEvent.change(within(dialog).getByLabelText(en.journal.exemptions.startDate), {
      target: { value: '2026-10-12' },
    });
    fireEvent.change(within(dialog).getByLabelText(en.journal.exemptions.endDate), {
      target: { value: '2026-10-20' },
    });
    fireEvent.change(within(dialog).getByLabelText(en.journal.exemptions.detail), {
      target: { value: 'A certificate from the clinic' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.exemptions.check }));
    expect(await within(dialog).findByText(en.form.chooseOne)).toBeDefined();
    expect(posts(calls, 'POST /api/exemptions/preview')).toHaveLength(0);
    fireEvent.click(other);
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.exemptions.check }));
    await waitFor(() => {
      expect(posts(calls, 'POST /api/exemptions/preview')).toHaveLength(1);
    });
    expect(posts(calls, 'POST /api/exemptions/preview')[0]?.body).toMatchObject({
      studentIds: [uid(11)],
    });
  });

  // Bug found on production, 17 December 2026: an archived subject was offered, and Check answered
  // "not found". `05`, Subject: "Inactive subjects do not appear in pickers".
  it('offers only active subjects', async () => {
    open('academic_vice_principal', SUBJECTS);
    fireEvent.click(await screen.findByRole('button', { name: en.journal.exemptions.new }));
    const dialog = await screen.findByRole('form', { name: en.journal.exemptions.new });
    fireEvent.change(within(dialog).getByRole('combobox', { name: en.journal.exemptions.scope }), {
      target: { value: 'chosen' },
    });
    const field = await within(dialog).findByRole('group', {
      name: en.journal.exemptions.subjects,
    });
    const offered = within(field)
      .getAllByRole('checkbox')
      .map((one) => (one as HTMLInputElement).value);
    expect(offered).toEqual([MATHS.id]);
  });

  // `.claude/rules/web.md`: a field follows its options, so a tick it does not show is not sent
  // (a set's page hands the subject of the set, which may be archived).
  // A typed address writes the flag plain (`create=true`, read as the boolean); the app's links
  // write it quoted (`create=%22true%22`, read as the string). Both open the form.
  it('reads the flag of the form from the address in either form', () => {
    expect(exemptionsSearch({ create: true }).create).toBe('true');
    expect(exemptionsSearch({ create: 'true' }).create).toBe('true');
    expect(exemptionsSearch({ create: false }).create).toBeUndefined();
    expect(exemptionsSearch({ create: 'yes' }).create).toBeUndefined();
  });

  it('opens the form fresh at the address the app writes', async () => {
    open(
      'academic_vice_principal',
      SUBJECTS,
      `/journal/exemptions?create=%22true%22&students=${uid(10)}&subject=${MATHS.id}`,
    );
    const dialog = await screen.findByRole('form', { name: en.journal.exemptions.new });
    const field = await within(dialog).findByRole('group', {
      name: en.journal.exemptions.subjects,
    });
    expect(
      within(field).getByRole<HTMLInputElement>('checkbox', { name: 'Mathematics' }).checked,
    ).toBe(true);
  });

  // A regression check of the refusal by role: the Principal reads exemptions only.
  it('does not open the form from the address for a role that may not create', async () => {
    open('principal', SUBJECTS, `${EVERY_STATE}&create=true&subject=${MATHS.id}`);
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr').length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('form', { name: en.journal.exemptions.new })).toBeNull();
  });

  it('does not send an archived subject handed by the address', async () => {
    // Opened fresh at an address typed as text: the router reads `create=true` as the boolean.
    const calls = open(
      'academic_vice_principal',
      SUBJECTS,
      `/journal/exemptions?create=true&students=${uid(10)}&subject=${ARCHIVED.id}`,
    );
    const dialog = await screen.findByRole('form', { name: en.journal.exemptions.new });
    const field = await within(dialog).findByRole('group', {
      name: en.journal.exemptions.subjects,
    });
    fireEvent.change(within(dialog).getByLabelText(en.journal.exemptions.startDate), {
      target: { value: '2026-10-12' },
    });
    fireEvent.change(within(dialog).getByLabelText(en.journal.exemptions.detail), {
      target: { value: 'A certificate from the clinic' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.exemptions.check }));
    expect(await within(field).findByText(en.form.chooseOne)).toBeDefined();
    expect(posts(calls, 'POST /api/exemptions/preview')).toHaveLength(0);
    fireEvent.click(within(field).getByRole('checkbox', { name: 'Mathematics' }));
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.exemptions.check }));
    await waitFor(() => {
      expect(posts(calls, 'POST /api/exemptions/preview')).toHaveLength(1);
    });
    expect(posts(calls, 'POST /api/exemptions/preview')[0]?.body).toMatchObject({
      studentIds: [uid(10)],
      kind: 'full',
      subjectIds: [MATHS.id],
    });
  });

  // Review of the code of 8.5, finding 8: the end date and the void reason are checked with the
  // schemas of the routes before anything is sent.
  it('checks the end date and the void reason before the preview', async () => {
    const calls = open('academic_vice_principal');
    const row = await waitFor(() => {
      const found = [...document.querySelectorAll('tbody tr')].find((one) =>
        one.textContent?.includes('Rahimova'),
      );
      expect(found).toBeDefined();
      return found as HTMLElement;
    });
    fireEvent.click(within(row).getAllByRole('button')[0] as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: en.journal.exemptions.void }));
    const voiding = await screen.findByRole('form', { name: en.journal.exemptions.void });
    fireEvent.click(within(voiding).getByRole('button', { name: en.journal.exemptions.check }));
    await waitFor(() => {
      expect(
        within(voiding)
          .getByLabelText(en.journal.exemptions.voidReason)
          .getAttribute('aria-invalid'),
      ).toBe('true');
    });
    expect(posts(calls, `POST /api/exemptions/${EXEMPTION.id}/void/preview`)).toHaveLength(0);
    fireEvent.click(within(voiding).getByRole('button', { name: en.journal.exemptions.back }));
    await waitFor(() => {
      expect(screen.queryByRole('form', { name: en.journal.exemptions.void })).toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: en.journal.exemptions.end }));
    const ending = await screen.findByRole('form', { name: en.journal.exemptions.end });
    fireEvent.change(within(ending).getByLabelText(en.journal.exemptions.endDate), {
      target: { value: '' },
    });
    fireEvent.click(within(ending).getByRole('button', { name: en.journal.exemptions.check }));
    await waitFor(() => {
      expect(
        within(ending).getByLabelText(en.journal.exemptions.endDate).getAttribute('aria-invalid'),
      ).toBe('true');
    });
    expect(posts(calls, `POST /api/exemptions/${EXEMPTION.id}/end/preview`)).toHaveLength(0);
  });

  // Review of the code of 8.5, finding 8: a drop decides the offer for good, so it asks first.
  it('asks before it drops a move offer', async () => {
    const offer = {
      id: uid(60),
      student: EXEMPTION.student,
      fromBranch: 'South',
      movedOn: '2026-10-19',
      kind: 'temporary',
      subjects: null,
      startDate: '2026-10-19',
      endDate: '2026-10-30',
      slots: null,
      category: 'illness',
      hasDocument: false,
      decision: null,
      decidedAt: null,
      exemptionId: null,
    };
    const calls = open(
      'academic_vice_principal',
      {
        'GET /api/exemptions/move-offers': () => json({ items: [offer] }),
        [`POST /api/exemptions/move-offers/${offer.id}/drop`]: () =>
          json({ ...offer, decision: 'drop', decidedAt: '2026-10-21T05:00:00.000Z' }),
      },
      '/journal/exemptions?view=offers',
    );
    const row = await waitFor(() => {
      const found = [...document.querySelectorAll('tbody tr')].find((one) =>
        one.textContent?.includes('Rahimova'),
      );
      expect(found).toBeDefined();
      return found as HTMLElement;
    });
    fireEvent.click(within(row).getAllByRole('button')[0] as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: en.journal.exemptions.drop }));
    let dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/Rahimova Malika/)).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: en.confirm.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(posts(calls, `POST /api/exemptions/move-offers/${offer.id}/drop`)).toHaveLength(0);
    // The declined drop answers nothing; the button is back once its mutation is over.
    const again = screen.getByRole('button', { name: en.journal.exemptions.drop });
    await waitFor(() => {
      expect((again as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(again);
    dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.journal.exemptions.drop }));
    await waitFor(() => {
      expect(posts(calls, `POST /api/exemptions/move-offers/${offer.id}/drop`)).toHaveLength(1);
    });
  });
});
