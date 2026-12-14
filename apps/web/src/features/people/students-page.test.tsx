import {
  EXPORT_TEXTS,
  STUDENT_EXPORT_COLUMNS,
  STUDENT_LIST_EXPORT_COLUMNS,
  type Role,
  type StudentDetail,
  type SchoolClass,
  type StudentListItem,
} from '@sodiq/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { en } from '@/i18n/locales/en';
import { schoolDateText } from '@/lib/dates';
import { ru } from '@/i18n/locales/ru';
import { uz } from '@/i18n/locales/uz';
import { countButton, countsDrawn, countText } from '@/testing/list-counts';
import { savedRecordPanel } from '@/testing/new-record';
import { listFilter } from '@/testing/list-filters';
import {
  fakeApi,
  json,
  NORTH,
  refusal,
  renderApp,
  sessionOf,
  SOUTH,
  type Handler,
} from '@/testing/render-app';
import {
  actionsInHeader,
  moreActionNames,
  panelAction,
  panelActionNames,
  panelActions,
  savedInPanel,
  edit,
  allActionNames,
} from '@/testing/panel';

const uid = (n: number): string => `0199f000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const PATH = '/people/students';
/**
 * The list with "All" chosen in its status filter: it opens on the current
 * students (owner, 28 November 2026), and these tests read Lola, who left, too.
 */
const EVERY_STATUS = `${PATH}?f=${encodeURIComponent(JSON.stringify({ status: '*' }))}`;

// All names are invented. Task 2.4a, pull request #67.
const OTKIR: StudentListItem = {
  id: uid(1),
  uid: '2607001',
  mergedUids: [],
  firstName: 'Oʻtkir',
  lastName: 'Rahimov',
  paternalName: 'Anvarovich',
  sex: 'male',
  grade: 7,
  startsOn: '2026-09-02',
  photoId: null,
  schoolAccommodation: false,
  consentMissing: null,
  status: 'active',
  planned: null,
  // Task 3.1b: in 7 Oxford with its Tutor.
  class: {
    id: uid(50),
    grade: 7,
    name: 'Oxford',
    language: 'uz',
    from: '2026-09-02',
    until: '2027-06-01',
  },
  plannedClass: null,
  tutor: { firstName: 'Dilnoza', lastName: 'Tursunova' },
  actingTutor: null,
  groups: [],
  version: 2,
  opens: true,
};

const ZARINA: StudentListItem = {
  id: uid(2),
  uid: '2507014',
  mergedUids: [],
  firstName: 'Zarina',
  lastName: 'Saidova',
  paternalName: null,
  sex: 'female',
  grade: 8,
  startsOn: '2026-11-02',
  photoId: null,
  schoolAccommodation: false,
  consentMissing: null,
  status: null,
  planned: null,
  class: null,
  // Task 3.1b: joins 8 Princeton on the start date.
  plannedClass: {
    id: uid(51),
    grade: 8,
    name: 'Princeton',
    language: 'ru',
    from: '2026-11-02',
    until: '2027-06-01',
  },
  tutor: null,
  actingTutor: null,
  groups: [],
  version: 1,
  opens: true,
};

// Task 2.4b-1: an inactive student, who left on 30 September.
const LOLA: StudentListItem = {
  id: uid(3),
  uid: '2607030',
  mergedUids: [],
  firstName: 'Lola',
  lastName: 'Karimova',
  paternalName: null,
  sex: 'female',
  grade: 7,
  startsOn: '2026-09-02',
  photoId: null,
  schoolAccommodation: false,
  consentMissing: null,
  status: 'inactive',
  planned: null,
  class: null,
  plannedClass: null,
  tutor: null,
  actingTutor: null,
  groups: [],
  version: 2,
  opens: true,
};

const detailOf = (row: StudentListItem, fields: Partial<StudentDetail> = {}): StudentDetail => ({
  ...row,
  uidWaiting: null,
  contact: { phone: '+998901234567', email: null },
  identity: {
    birthDate: '2014-03-02',
    documentType: 'birth_certificate',
    documentNumber: 'I-TN1234567',
    jshshir: '31403141234567',
    address: 'Navoiy koʻchasi 5',
    region: 'tashkent_city',
  },
  identityHidden: false,
  mainRoom: null,
  financial: {
    contracts: [{ id: uid(31), number: 'SQ-2026/017', signedOn: '2026-08-20' }],
    scholarship: { type: 'merit', coverage: 'partial', amount: 1500000 },
    previousSchool: '12-maktab',
    consentSignedOn: null,
  },
  diagnosticScore: 74,
  readsDiagnostic: true,
  statuses: [{ status: 'active', from: '2026-09-02', until: null, cause: 'start', reason: null }],
  canEdit: true,
  canArchive: false,
  canRestoreGraduated: false,
  deletable: false,
  scheduledMoves: [],
  lastClassMove: null,
  canMoveClass: false,
  groupMoveSubjects: [],
  canMoveInPast: false,
  classMoveRule: null,
  headTutorMovesLeft: null,
  transferDates: [],
  readsHistory: false,
  branchMove: null,
  lastBranchMove: null,
  canMoveBranch: false,
  canMerge: false,
  today: '2026-10-10',
  ...fields,
});

const sessionAs = (role: Role, language: 'en' | 'ru' = 'en') => ({
  ...sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
    branches: [NORTH, SOUTH],
  }),
  language,
});

/** The cells of each row, without the checkbox column of the bulk actions (task 2.4b-1). */
const rowsDrawn = (): string[][] =>
  [...document.querySelectorAll('tbody tr')].map((row) =>
    [...row.querySelectorAll('td')]
      .filter((cell) => cell.querySelector('input[type="checkbox"]') === null)
      .map((cell) => cell.textContent ?? ''),
  );

/** The relatives of Oʻtkir (task 2.5a): his mother, the main contact. */
const MOTHER = {
  relatives: [
    {
      relativeId: uid(40),
      fullName: 'Dilfuza Rahimova',
      phone: '+998901112233',
      extraPhones: [],
      relationship: 'mother',
      mainContact: true,
      portalAccess: null,
      receivesNotices: null,
      identity: null,
    },
  ],
  canEdit: false,
};

/** The classes of the branch (task 3.1b): 7 Oxford, 8 Princeton, an archived 7 Yale. */
const schoolClass = (n: number, fields: Partial<SchoolClass>): SchoolClass => ({
  id: uid(n),
  academicYearId: uid(60),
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
  ...fields,
});
const CLASSES: SchoolClass[] = [
  schoolClass(50, {}),
  schoolClass(51, { grade: 8, name: 'Princeton', language: 'ru' }),
  schoolClass(52, { name: 'Yale', archived: true }),
];

/** The year of the classes (task 3.1b). */
const YEARS = {
  years: [
    {
      id: uid(60),
      name: '2026–2027',
      startDate: '2026-09-01',
      endDate: '2027-05-31',
      status: 'current',
      quarters: [],
    },
  ],
};

/**
 * What a return or a restore form reads (task 3.3b): the classes, the year
 * and the Students tab of a class chosen, with its fewest free seats.
 */
const CLASS_CHOICE: Record<string, (body: unknown) => Response> = {
  'GET /api/classes': () => json({ classes: CLASSES }),
  'GET /api/setup/academic-years': () => json(YEARS),
  ...Object.fromEntries(
    CLASSES.map((one) => [
      `GET /api/classes/${one.id}/members`,
      () => json({ members: [], freeToday: 3, freeLeast: 2, today: '2026-10-10' }),
    ]),
  ),
};

/** Task 11.64: the live card link of Oʻtkir. */
const CARD_LINK = {
  id: uid(90),
  url: 'https://app-test.example/card/Ab3dEf6hIj9kLm2nOp5qRs',
  madeAt: '2026-10-05T09:00:00.000Z',
  madeBy: 'Tursunova Dilnoza',
  lastOpenedAt: '2026-10-09T07:30:00.000Z',
  openedCount: 3,
};

function openList(
  role: Role,
  extra: Record<string, Handler> = {},
  language: 'en' | 'ru' = 'en',
  detail: Partial<StudentDetail> = {},
) {
  return fakeApi({
    'GET /api/classes': () => json({ classes: CLASSES }),
    'GET /api/setup/academic-years': () =>
      json({
        years: [
          {
            id: uid(60),
            name: '2026–2027',
            startDate: '2026-09-01',
            endDate: '2027-05-31',
            status: 'current',
            quarters: [],
          },
        ],
      }),
    'GET /api/auth/session': () => json(sessionAs(role, language)),
    'GET /api/people/students': () =>
      json({
        students: [OTKIR, ZARINA],
        canArchive: role === 'academic_vice_principal' || role === 'super_admin',
        exportGroups: [],
        readsFinancial: false,
        today: '2026-10-10',
      }),
    [`GET /api/people/students/${OTKIR.id}`]: () => json(detailOf(OTKIR, detail)),
    // Task 2.5a: the Relatives tab of the Contact readers.
    [`GET /api/people/students/${OTKIR.id}/relatives`]: () => json(MOTHER),
    // Task 11.64: the card link of the profile, for the Super Admin and the Academic Vice Principal.
    [`GET /api/people/students/${OTKIR.id}/card-link`]: () => json({ link: CARD_LINK }),
    ...extra,
  });
}

// docs/spec/04-people.md, Student record: "Student list columns, in this
// order: checkbox, number, photo, UID, name and surname, class ..., groups,
// tutor, status"; the photo comes with 2.4b.
describe('the student list', () => {
  it('lists the students with the columns of the spec and no phone', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    await screen.findByRole('heading', { name: en.people.students.title });
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    expect(rowsDrawn()).toEqual([
      [
        // The photo column (task 2.4b-2): the initials while there is no photo.
        'OR',
        '2607001',
        'Rahimov Oʻtkir',
        '7 Oxford',
        '—',
        'Tursunova Dilnoza',
        en.people.students.statuses.active,
      ],
      [
        'ZS',
        '2507014',
        'Saidova Zarina',
        en.people.students.classFrom
          .replace('{{class}}', '8 Princeton')
          .replace('{{date}}', schoolDateText('2026-11-02', 'en')),
        '—',
        '—',
        en.people.students.notStarted,
      ],
    ]);
    expect(document.body.textContent).not.toContain('+998');
  });

  // Owner, 28 November 2026: "Every list should show active". The list opens on the students
  // of the school, one who starts later among them; those who left and the graduates are one
  // click away, each with its number.
  it('opens on the current students, with those who left and the graduates one click away', async () => {
    const graduate: StudentListItem = {
      ...LOLA,
      id: uid(4),
      uid: '2507040',
      firstName: 'Jasur',
      lastName: 'Nazarov',
      status: 'graduated',
    };
    openList('academic_vice_principal', {
      'GET /api/people/students': () =>
        json({
          students: [OTKIR, ZARINA, LOLA, graduate],
          canArchive: true,
          exportGroups: [],
          readsFinancial: false,
          today: '2026-10-10',
        }),
    });
    const { router } = renderApp(PATH);
    await screen.findByRole('heading', { name: en.people.students.title });
    const names = () => rowsDrawn().map((row) => row[2]);
    await waitFor(() => {
      expect(names()).toEqual(['Rahimov Oʻtkir', 'Saidova Zarina']);
    });
    const status = listFilter(en.people.students.status);
    expect(status.value).toBe('current');
    expect(countsDrawn()).toBe(
      `${countText('current', 2)}·${countText('inactive', 1)}·${countText('graduated', 1)}`,
    );

    fireEvent.click(countButton('inactive', 1));
    await waitFor(() => {
      expect(names()).toEqual(['Karimova Lola']);
    });
    expect(router.state.location.search).toEqual({ f: { status: 'inactive' } });
    fireEvent.click(countButton('graduated', 1));
    await waitFor(() => {
      expect(names()).toEqual(['Nazarov Jasur']);
    });
    // Active alone leaves out the student who starts later.
    fireEvent.change(status, { target: { value: 'active' } });
    await waitFor(() => {
      expect(names()).toEqual(['Rahimov Oʻtkir']);
    });
    fireEvent.click(countButton('current', 2));
    await waitFor(() => {
      expect(names()).toEqual(['Rahimov Oʻtkir', 'Saidova Zarina']);
    });
    expect(router.state.location.search).toEqual({});
  });

  it.each(['Ўткир', "o'tkir", 'OTKIR', '2607001'])(
    'finds a student by a look-alike spelling or the UID: %s (answer 18)',
    async (typed) => {
      openList('academic_vice_principal');
      renderApp(`${PATH}?q=${encodeURIComponent(typed)}`);
      await waitFor(() => {
        expect(rowsDrawn()).toHaveLength(1);
      });
      expect(rowsDrawn()[0]?.[2]).toBe('Rahimov Oʻtkir');
    },
  );

  it('filters by grade', async () => {
    openList('principal');
    renderApp(`${PATH}?f=${encodeURIComponent(JSON.stringify({ grade: '8' }))}`);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(1);
    });
    expect(rowsDrawn()[0]?.[2]).toBe('Saidova Zarina');
  });

  // Task 9.4d: grade 0 is a filter value of its own, never read as "all grades".
  it('filters by grade 0', async () => {
    const zero: StudentListItem = {
      ...ZARINA,
      id: uid(3),
      uid: '2600001',
      firstName: 'Laylo',
      lastName: 'Karimova',
      grade: 0,
      plannedClass: null,
    };
    openList('principal', {
      'GET /api/people/students': () =>
        json({
          students: [OTKIR, ZARINA, zero],
          canArchive: false,
          exportGroups: [],
          readsFinancial: false,
          today: '2026-10-10',
        }),
    });
    renderApp(`${PATH}?f=${encodeURIComponent(JSON.stringify({ grade: '0' }))}`);
    await screen.findByRole('heading', { name: en.people.students.title });
    await waitFor(() => {
      expect(document.querySelector('option[value="0"]')?.textContent).toBe('Grade 0');
    });
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(1);
    });
    expect(rowsDrawn()[0]?.[2]).toBe('Karimova Laylo');
  });

  it('is in Russian', async () => {
    openList('principal', {}, 'ru');
    renderApp(PATH, 'ru');
    await screen.findByRole('heading', { name: ru.people.students.title });
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    expect(rowsDrawn()[0]?.[3]).toBe('7 Oxford');
    expect(rowsDrawn()[0]?.[6]).toBe(ru.people.students.statuses.active);
  });

  it('offers the add button to the Academic Vice Principal and not to the Principal', async () => {
    openList('principal');
    renderApp(PATH);
    await screen.findByRole('heading', { name: en.people.students.title });
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    expect(screen.queryByRole('button', { name: en.people.students.add })).toBeNull();
  });
});

describe('the profile of a student', () => {
  it('shows the Principal the identity behind a logged show, and the contract tab', async () => {
    const calls = openList(
      'principal',
      {
        [`POST /api/people/students/${OTKIR.id}/identity`]: () =>
          json({
            birthDate: '2014-03-02',
            documentType: 'birth_certificate',
            documentNumber: 'I-TN1234567',
            jshshir: '31403141234567',
            address: 'Navoiy koʻchasi 5',
            region: 'tashkent_city',
          }),
      },
      'en',
      { identity: null, identityHidden: true, canEdit: false },
    );
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('button', { name: en.people.students.showIdentity });
    expect(within(panel).getAllByText(en.people.students.hidden)).toHaveLength(2);
    expect(within(panel).queryByRole('form')).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: en.people.students.showIdentity }));
    expect(await within(panel).findByText('31403141234567')).toBeDefined();
    expect(calls.filter((call) => call.route.endsWith('/identity'))).toHaveLength(1);

    fireEvent.click(within(panel).getByRole('radio', { name: en.people.students.tabs.contract }));
    expect(await within(panel).findByText(/SQ-2026\/017/)).toBeDefined();
    expect(within(panel).getByText(en.people.students.noConsent)).toBeDefined();
  });

  // Issue #39, hand test of 13 October 2026, finding 5: each tab holds only
  // its own content; the status belongs to Overview. The record's actions are
  // the panel's, at the bottom under every tab (task 2.7c-2b-2b, decision 7).
  it('switches the whole panel with its tabs', async () => {
    openList('academic_vice_principal', {}, 'en', { canEdit: true });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const titles = () => [...panel.querySelectorAll('h3')].map((title) => title.textContent);
    const tabs = await within(panel).findByRole('radiogroup');

    fireEvent.click(within(tabs).getByRole('radio', { name: en.people.students.tabs.overview }));
    await waitFor(() => {
      expect(titles()).toContain(en.people.students.statusTitle);
    });
    // The panel reads first: no form until its button is pressed.
    expect(titles()).not.toContain(en.people.students.recordTitle);
    expect(titles()).not.toContain(en.people.students.uidTitle);
    expect(within(panel).queryByRole('form')).toBeNull();
    const actions = [en.form.edit, en.people.students.uidTitle];
    expect(panelActionNames(panel)).toEqual(actions);
    expect(actionsInHeader(panel)).toBe(true);

    fireEvent.click(within(tabs).getByRole('radio', { name: en.people.students.tabs.contract }));
    expect(await within(panel).findByText(/SQ-2026\/017/)).toBeDefined();
    expect(titles()).not.toContain(en.people.students.statusTitle);
    expect(within(panel).queryByRole('form')).toBeNull();
    expect(panelActionNames(panel)).toEqual(actions);

    fireEvent.click(within(tabs).getByRole('radio', { name: en.people.students.tabs.relatives }));
    expect(await within(panel).findByText('Dilfuza Rahimova')).toBeDefined();
    expect(titles()).not.toContain(en.people.students.statusTitle);
    expect(panelActionNames(panel)).toEqual(actions);
    expect(actionsInHeader(panel)).toBe(true);
  });

  it('opens the record form behind Edit in the place of the tabs, and closes it with "Saved."', async () => {
    const calls = openList(
      'academic_vice_principal',
      {
        [`PUT /api/people/students/${OTKIR.id}`]: () => json(detailOf(OTKIR, { canEdit: true })),
      },
      'en',
      { canEdit: true },
    );
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('radiogroup');
    const form = await edit(panel, 'Oʻtkir Rahimov');
    expect(within(panel).queryByRole('radiogroup')).toBeNull();
    expect(panelActions(panel)).toBeNull();
    await waitFor(() => {
      expect(document.activeElement?.closest('form')).toBe(form);
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.cancel }));
    await waitFor(() => {
      expect(within(panel).queryByRole('form')).toBeNull();
    });
    expect(calls.some((call) => call.route.startsWith('PUT'))).toBe(false);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(panel).getByRole('button', { name: en.form.edit }),
      );
    });

    const again = await edit(panel, 'Oʻtkir Rahimov');
    fireEvent.click(within(again).getByRole('button', { name: en.form.save }));
    await savedInPanel(panel);
    expect(calls.filter((call) => call.route.startsWith('PUT'))).toHaveLength(1);
    expect(within(panel).getByRole('radiogroup')).toBeDefined();
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(panel).getByRole('button', { name: en.form.edit }),
      );
    });
  });

  it("shows the father's name in the read view with the label of its form", async () => {
    openList('principal', {}, 'en', { paternalName: 'Sherzod oʻgʻli', canEdit: false });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const term = await within(panel).findByText(en.people.students.paternalName, {
      selector: 'dt',
    });
    expect(term.nextElementSibling?.textContent).toBe('Sherzod oʻgʻli');
    // The Principal edits nothing: no Edit and no opener.
    expect(panelActions(panel)).toBeNull();
  });

  // Task 11.60: `04` (Personal, Filters); edge/people-roles-accounts L49 (Basic).
  describe('school accommodation', () => {
    const staying = { ...ZARINA, schoolAccommodation: true };
    const listWith = (role: Role) =>
      openList(role, {
        'GET /api/people/students': () =>
          json({
            students: [OTKIR, staying],
            canArchive: false,
            exportGroups: [],
            readsFinancial: false,
            today: '2026-10-10',
          }),
      });

    it('filters the list by yes and by no, for a reader of the Basic group', async () => {
      listWith('head_teacher');
      renderApp(`${PATH}?f=${encodeURIComponent(JSON.stringify({ accommodation: 'yes' }))}`);
      await waitFor(() => {
        expect(rowsDrawn().map((row) => row[2])).toEqual(['Saidova Zarina']);
      });
      cleanup();
      listWith('head_teacher');
      renderApp(`${PATH}?f=${encodeURIComponent(JSON.stringify({ accommodation: 'no' }))}`);
      await waitFor(() => {
        expect(rowsDrawn().map((row) => row[2])).toEqual(['Rahimov Oʻtkir']);
      });
    });

    it('shows "No" and "Yes" in the Overview', async () => {
      openList('principal', {}, 'en', { canEdit: false });
      renderApp(PATH);
      fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
      let panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
      let term = await within(panel).findByText(en.people.students.schoolAccommodation, {
        selector: 'dt',
      });
      expect(term.nextElementSibling?.textContent).toBe(en.people.students.no);
      cleanup();
      openList('principal', {}, 'en', { canEdit: false, schoolAccommodation: true });
      renderApp(PATH);
      fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
      panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
      term = await within(panel).findByText(en.people.students.schoolAccommodation, {
        selector: 'dt',
      });
      expect(term.nextElementSibling?.textContent).toBe(en.people.students.yes);
    });

    it('offers an unticked box with no asterisk on a new student, and sends no, then yes when ticked', async () => {
      for (const tick of [false, true]) {
        cleanup();
        const calls = openList('academic_vice_principal', {
          'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
          'POST /api/people/students': () => json(detailOf({ ...OTKIR, id: uid(9) }), 201),
          [`GET /api/people/students/${uid(9)}`]: () => json(detailOf({ ...OTKIR, id: uid(9) })),
        });
        renderApp(PATH);
        fireEvent.click(await screen.findByRole('button', { name: en.people.students.add }));
        const form = within(
          await screen.findByRole('complementary', { name: en.people.students.newTitle }),
        ).getByRole('form', { name: en.people.students.newTitle });
        const box = within(form).getByRole('checkbox', {
          name: en.people.students.staysInAccommodation,
        });
        expect((box as HTMLInputElement).checked).toBe(false);
        expect(box.getAttribute('aria-required')).not.toBe('true');
        const type = (label: string, value: string) => {
          fireEvent.change(within(form).getByLabelText(label), { target: { value } });
        };
        type(en.people.students.lastName, 'Rahimov');
        type(en.people.students.firstName, 'Sardor');
        type(en.people.students.sex, 'male');
        type(en.people.students.grade, '7');
        type(en.people.students.startsOn, '2026-11-02');
        if (tick) {
          fireEvent.click(box);
        }
        fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
        await waitFor(() => {
          expect(
            calls.find((call) => call.route === 'POST /api/people/students')?.body,
          ).toMatchObject({ schoolAccommodation: tick });
        });
      }
    });

    it('shows the stored value on Edit and sends it as changed', async () => {
      const calls = openList(
        'academic_vice_principal',
        {
          [`PUT /api/people/students/${OTKIR.id}`]: () => json(detailOf(OTKIR, { canEdit: true })),
        },
        'en',
        { canEdit: true, schoolAccommodation: true },
      );
      renderApp(PATH);
      fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
      const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
      const form = await edit(panel, 'Oʻtkir Rahimov');
      const box = within(form).getByRole('checkbox', {
        name: en.people.students.staysInAccommodation,
      });
      expect((box as HTMLInputElement).checked).toBe(true);
      expect(box.getAttribute('aria-required')).not.toBe('true');
      fireEvent.click(box);
      fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
      await waitFor(() => {
        expect(calls.find((call) => call.route.startsWith('PUT'))?.body).toMatchObject({
          schoolAccommodation: false,
        });
      });
    });
  });

  it('asks before a tab takes typed changes of a relative away, and closes the form when the person leaves', async () => {
    openList(
      'academic_vice_principal',
      {
        [`GET /api/people/students/${OTKIR.id}/relatives`]: () =>
          json({ ...MOTHER, canEdit: true }),
      },
      'en',
      { canEdit: true },
    );
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const tabs = await within(panel).findByRole('radiogroup');
    fireEvent.click(within(tabs).getByRole('radio', { name: en.people.students.tabs.relatives }));
    fireEvent.click(await within(panel).findByRole('button', { name: en.people.relatives.add }));
    fireEvent.click(
      await within(panel).findByRole('button', { name: en.people.relatives.createNew }),
    );
    const form = await within(panel).findByRole('form', {
      name: en.people.relatives.formLabel.replace('{{name}}', 'Oʻtkir Rahimov'),
    });
    fireEvent.change(within(form).getByLabelText(en.people.relatives.fullNameField), {
      target: { value: 'Nodir Rahimov' },
    });

    fireEvent.click(within(tabs).getByRole('radio', { name: en.people.students.tabs.overview }));
    let dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.unsent.stay }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(
      within(panel).getByLabelText<HTMLInputElement>(en.people.relatives.fullNameField).value,
    ).toBe('Nodir Rahimov');

    fireEvent.click(within(tabs).getByRole('radio', { name: en.people.students.tabs.overview }));
    dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.unsent.leave }));
    expect(
      await within(panel).findByRole('heading', { name: en.people.students.statusTitle }),
    ).toBeDefined();
    expect(within(panel).queryByRole('form')).toBeNull();
    expect(panelActionNames(panel)).toContain(en.form.edit);

    // Back on the Relatives tab the add form is closed, not kept open.
    fireEvent.click(within(tabs).getByRole('radio', { name: en.people.students.tabs.relatives }));
    expect(
      await within(panel).findByRole('button', { name: en.people.relatives.add }),
    ).toBeDefined();
    expect(within(panel).queryByRole('form')).toBeNull();
  });

  // Task 3.6a (L59): the Head Tutor reads every group now; the Spiritual VP
  // reads Basic and Contact only.
  it('draws only the groups the Spiritual VP reads: no contract tab, no documents, no score', async () => {
    openList('spiritual_vice_principal', {}, 'en', {
      identity: null,
      financial: null,
      diagnosticScore: null,
      readsDiagnostic: false,
      canEdit: false,
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    expect(await within(panel).findByText('+998 90 123 45 67')).toBeDefined();
    // The Overview and the Relatives tab (task 2.5a), no contract tab.
    const tabs = await within(panel).findByRole('radiogroup');
    expect(
      within(tabs)
        .getAllByRole('radio')
        .map((one) => one.closest('label')?.textContent),
    ).toEqual([en.people.students.tabs.overview, en.people.students.tabs.relatives]);
    expect(within(panel).queryByText(en.people.students.birthDate)).toBeNull();
    expect(
      within(panel).queryByRole('button', { name: en.people.students.showIdentity }),
    ).toBeNull();
    expect(within(panel).queryByText(en.people.students.diagnosticScore)).toBeNull();
  });

  // Task 3.6a (L50): the score has readers of its own, in the Overview.
  it('shows the diagnostic score in the Overview to its reader, and not in the contract tab', async () => {
    openList('head_teacher', {}, 'en', {
      contact: null,
      identity: null,
      financial: null,
      diagnosticScore: 74,
      readsDiagnostic: true,
      canEdit: false,
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const label = await within(panel).findByText(en.people.students.diagnosticScore);
    expect(label.nextElementSibling?.textContent).toBe('74');
  });

  // Task 3.6a (L48): a Teacher lists the students taught; none before a
  // timetable is published.
  it('says to a Teacher with no student taught why the list is empty, as the server says, with no Add', async () => {
    openList('teacher', {
      'GET /api/people/students': () =>
        json({
          students: [],
          canArchive: false,
          exportGroups: [],
          listScope: 'taught',
          readsFinancial: false,
          today: '2026-10-10',
        }),
    });
    renderApp(PATH);
    expect(await screen.findByText(en.people.students.emptyTaughtTitle)).toBeDefined();
    expect(screen.getByText(en.people.students.emptyTaught)).toBeDefined();
    expect(screen.queryByRole('button', { name: en.people.students.add })).toBeNull();
    expect(screen.queryByText(en.people.students.emptyTitle)).toBeNull();
  });

  // Task 11.48 (02 Tutor: "the student list of own class or classes"): a Tutor of an empty
  // class is told so, as the server says, never the Teacher's or the Add text.
  it('says to a Tutor with no student in own class why the list is empty, with no Add', async () => {
    openList('tutor', {
      'GET /api/people/students': () =>
        json({
          students: [],
          canArchive: false,
          exportGroups: ['basic', 'contact', 'diagnostic'],
          listScope: 'own_classes',
          readsFinancial: false,
          today: '2026-10-10',
        }),
    });
    renderApp(PATH);
    expect(await screen.findByText(en.people.students.emptyOwnClassesTitle)).toBeDefined();
    expect(screen.getByText(en.people.students.emptyOwnClasses)).toBeDefined();
    expect(screen.queryByRole('button', { name: en.people.students.add })).toBeNull();
    expect(screen.queryByText(en.people.students.emptyTaughtTitle)).toBeNull();
    expect(screen.queryByText(en.people.students.emptyTitle)).toBeNull();
  });
});

describe('adding a student', () => {
  async function fillAndSave(
    classId?: string,
    phones: { relative?: string; own?: string } = {},
    grade = '7',
  ) {
    fireEvent.click(await screen.findByRole('button', { name: en.people.students.add }));
    // In the side panel beside the list (task 2.7c-2a), not above it.
    const form = within(
      await screen.findByRole('complementary', { name: en.people.students.newTitle }),
    ).getByRole('form', { name: en.people.students.newTitle });
    const type = (label: string, value: string) => {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    };
    type(en.people.students.lastName, 'Rahimov');
    type(en.people.students.firstName, "O'tkir");
    type(en.people.students.sex, 'male');
    type(en.people.students.birthDate, '2014-03-02');
    type(en.people.students.grade, grade);
    type(en.people.students.startsOn, '2026-09-02');
    type(en.people.students.contractNumber, 'SQ-2026/099');
    type(en.people.students.contractSignedOn, '2026-08-20');
    // Task 2.5a: the relative, typed phone first.
    type(en.people.relatives.phone, phones.relative ?? '+998 90 111 22 33');
    type(en.people.relatives.fullNameField, 'Dilfuza Rahimova');
    type(en.people.relatives.relationship, 'mother');
    if (phones.own !== undefined) {
      type(en.people.students.phone, phones.own);
    }
    if (classId !== undefined) {
      type(en.people.students.class, classId);
    }
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    return form;
  }

  // Task 11.18 (`12`, No lost work): "A field that must be filled is marked
  // with a red asterisk ... A field without the mark may be left empty." The
  // marks of the new student form are the fields `studentCreateSchema` needs,
  // and the class follows the branch's today (`student_needs_class`).
  it('marks the fields a new student needs, and the class once the start is on or before the branch’s today', async () => {
    openList('academic_vice_principal', {
      'GET /api/setup/current-period': () =>
        json({
          today: '2026-09-02',
          year: null,
          state: 'before_first',
          quarter: null,
          next: null,
          demoNow: null,
          timeZone: 'Asia/Tashkent',
        }),
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByRole('button', { name: en.people.students.add }));
    const form = within(
      await screen.findByRole('complementary', { name: en.people.students.newTitle }),
    ).getByRole('form', { name: en.people.students.newTitle });
    const marked = () =>
      [...form.querySelectorAll('[aria-required="true"]')].map(
        (control) => control.getAttribute('name') ?? '',
      );
    const type = (label: string, value: string) => {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    };
    type(en.people.students.grade, '7');
    type(en.people.students.startsOn, '2026-09-03');
    await waitFor(() => {
      // The scholarship always holds a choice ("None"); the schema needs one (decision 4).
      expect(marked()).toEqual([
        'lastName',
        'firstName',
        'sex',
        'grade',
        'startsOn',
        'scholarshipType',
      ]);
    });
    // Every mark is the red asterisk beside its label, never the browser's own `required`.
    expect(form.querySelectorAll('[data-required-mark]')).toHaveLength(6);
    expect(form.querySelector('[required]')).toBeNull();
    // Today or earlier: the class is needed.
    type(en.people.students.startsOn, '2026-09-02');
    await waitFor(() => {
      expect(marked()).toContain('classId');
    });
    // A document type chosen needs its number; a scholarship needs its coverage.
    type(en.people.students.documentType, 'passport');
    type(en.people.students.scholarshipType, 'merit');
    await waitFor(() => {
      expect(marked()).toEqual(expect.arrayContaining(['documentNumber', 'scholarshipCoverage']));
    });
    expect(marked()).not.toContain('documentType');
  });

  // Task 9.4d: a student of grade 0 (05, Class: "Grade (0–11)").
  it('offers grade 0 to 11 and sends grade 0', async () => {
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/students': () => json(detailOf({ ...OTKIR, id: uid(9), grade: 0 }), 201),
      [`GET /api/people/students/${uid(9)}`]: () =>
        json(detailOf({ ...OTKIR, id: uid(9), grade: 0 })),
    });
    renderApp(PATH);
    const form = await fillAndSave(undefined, {}, '0');
    const grade = within(form).getByLabelText<HTMLSelectElement>(en.people.students.grade);
    expect([...grade.options].map((one) => one.value)).toEqual([
      '',
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(String),
    ]);
    await waitFor(() => {
      expect(calls.find((call) => call.route === 'POST /api/people/students')?.body).toMatchObject({
        grade: 0,
      });
    });
  });

  // 04 (owner, 7 November 2026): date of birth, scholarship and relatives are optional.
  it('sends a student with no date of birth, scholarship None and no relative', async () => {
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/students': () => json(detailOf({ ...OTKIR, id: uid(9) }), 201),
      [`GET /api/people/students/${uid(9)}`]: () => json(detailOf({ ...OTKIR, id: uid(9) })),
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByRole('button', { name: en.people.students.add }));
    const form = within(
      await screen.findByRole('complementary', { name: en.people.students.newTitle }),
    ).getByRole('form', { name: en.people.students.newTitle });
    const type = (label: string, value: string) => {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    };
    type(en.people.students.lastName, 'Rahimov');
    type(en.people.students.firstName, 'Sardor');
    type(en.people.students.sex, 'male');
    type(en.people.students.grade, '7');
    type(en.people.students.startsOn, '2026-09-02');
    type(en.people.students.contractNumber, 'SQ-2026/111');
    type(en.people.students.contractSignedOn, '2026-08-20');
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(calls.find((call) => call.route === 'POST /api/people/students')?.body).toMatchObject({
        birthDate: null,
        scholarship: { type: 'none', coverage: null, amount: null },
        relatives: [],
      });
    });
    expect(
      calls.find((call) => call.route === 'POST /api/people/students/check')?.body,
    ).toMatchObject({ birthDate: null });
  });

  // Task 11.10 (`04`, UID sets): "It is typed by hand only to correct one": the new student form
  // has no UID field and sends none; the system gives it.
  it('has no UID field and sends no UID, asking nothing about a set', async () => {
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/students': () =>
        json(detailOf({ ...OTKIR, id: uid(9), uid: '2607149' }), 201),
      [`GET /api/people/students/${uid(9)}`]: () =>
        json(detailOf({ ...OTKIR, id: uid(9), uid: '2607149' })),
    });
    renderApp(PATH);
    const form = await fillAndSave();
    expect(within(form).queryByLabelText(en.people.students.uid)).toBeNull();
    await waitFor(() => {
      expect(calls.filter((call) => call.route === 'POST /api/people/students')).toHaveLength(1);
    });
    const sent = calls.find((call) => call.route === 'POST /api/people/students')?.body;
    expect(sent).not.toHaveProperty('uid');
    expect(sent).not.toHaveProperty('confirmUidSet');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  // Task 3.5b, H25 of issue #105: a number pasted after the prefilled "+998 ".
  it('takes a whole number pasted after the prefilled +998 in the relative and the own phone', async () => {
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/relatives/phone-match': () =>
        json({ staff: null, staffElsewhere: false, holder: null }),
      'POST /api/people/students': () => json(detailOf({ ...OTKIR, id: uid(9) }), 201),
      [`GET /api/people/students/${uid(9)}`]: () => json(detailOf({ ...OTKIR, id: uid(9) })),
    });
    renderApp(PATH);
    await fillAndSave(undefined, { relative: '+998 +998901234501', own: '+998 (90) 765-43-21' });
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'POST /api/people/students')).toBe(true);
    });
    const body = calls.find((call) => call.route === 'POST /api/people/students')?.body;
    expect(body).toMatchObject({
      phone: '+998907654321',
      relatives: [{ kind: 'new', relative: { phone: '+998901234501' } }],
    });
  });

  it('says the phone format on a number too short, and sends nothing', async () => {
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
    });
    renderApp(PATH);
    const form = await fillAndSave(undefined, { relative: '+998 90 123 45' });
    const phone = within(form).getByLabelText(en.people.relatives.phone);
    expect(phone.getAttribute('aria-invalid')).toBe('true');
    expect(
      document.getElementById(phone.getAttribute('aria-describedby')?.split(' ').at(-1) ?? '')
        ?.textContent,
    ).toBe(en.form.phoneFormatAny);
    expect(calls.some((call) => call.route === 'POST /api/people/students')).toBe(false);
  });

  // Task 3.5b, H26 of issue #105: Save pressed before the lookup answered.
  it('waits for a lookup that has not answered and links the person it finds', async () => {
    let answer: (response: Response) => void = () => undefined;
    const late = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/relatives/phone-match': () => late,
      'POST /api/people/students': () => json(detailOf({ ...OTKIR, id: uid(9) }), 201),
      [`GET /api/people/students/${uid(9)}`]: () => json(detailOf({ ...OTKIR, id: uid(9) })),
    });
    renderApp(PATH);
    await fillAndSave();
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'POST /api/people/relatives/phone-match')).toBe(
        true,
      );
    });
    expect(calls.some((call) => call.route === 'POST /api/people/students')).toBe(false);
    answer(
      json({
        staff: null,
        staffElsewhere: false,
        holder: { id: uid(70), fullName: 'Rahimova Dilfuza', students: 1 },
      }),
    );
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'POST /api/people/students')).toBe(true);
    });
    const creates = calls.filter((call) => call.route === 'POST /api/people/students');
    expect(creates).toHaveLength(1);
    expect(creates[0]?.body).toMatchObject({
      relatives: [{ kind: 'existing', relativeId: uid(70), phone: '+998901112233' }],
    });
  });

  it('sends a new relative once when the lookup fails', async () => {
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/relatives/phone-match': () => refusal('internal_error', 500),
      'POST /api/people/students': () => json(detailOf({ ...OTKIR, id: uid(9) }), 201),
      [`GET /api/people/students/${uid(9)}`]: () => json(detailOf({ ...OTKIR, id: uid(9) })),
    });
    renderApp(PATH);
    await fillAndSave();
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'POST /api/people/students')).toBe(true);
    });
    const creates = calls.filter((call) => call.route === 'POST /api/people/students');
    expect(creates).toHaveLength(1);
    expect(creates[0]?.body).toMatchObject({ relatives: [{ kind: 'new' }] });
  });

  // Task 3.1b, decision 2: the class of a new student, of the grade chosen.
  it('offers a new student the classes of the grade and sends the one chosen', async () => {
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/students': () => json(detailOf({ ...OTKIR, id: uid(9) }), 201),
      [`GET /api/people/students/${uid(9)}`]: () => json(detailOf({ ...OTKIR, id: uid(9) })),
    });
    renderApp(PATH);
    const form = await fillAndSave(uid(50));
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'POST /api/people/students')).toBe(true);
    });
    expect(calls.find((call) => call.route === 'POST /api/people/students')?.body).toMatchObject({
      grade: 7,
      startsOn: '2026-09-02',
      classId: uid(50),
    });
    expect(form).toBeDefined();
  });

  it('offers the classes of the grade in the year of the start date and drops a choice no longer offered', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    fireEvent.click(await screen.findByRole('button', { name: en.people.students.add }));
    const form = within(
      await screen.findByRole('complementary', { name: en.people.students.newTitle }),
    ).getByRole('form', { name: en.people.students.newTitle });
    const type = (label: string, value: string) => {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    };
    type(en.people.students.grade, '7');
    type(en.people.students.startsOn, '2026-09-02');
    const classField = await within(form).findByLabelText<HTMLSelectElement>(
      en.people.students.class,
    );
    // Not 8 Princeton (another grade), not the archived Yale.
    expect([...classField.querySelectorAll('option')].map((one) => one.textContent)).toEqual([
      en.people.students.noClassYet,
      '7 Oxford · 2026–2027',
    ]);
    type(en.people.students.class, uid(50));
    expect(classField.value).toBe(uid(50));
    type(en.people.students.grade, '8');
    await waitFor(() => {
      expect(classField.value).toBe('');
    });
    // A start date in no year offers no class.
    type(en.people.students.grade, '7');
    type(en.people.students.startsOn, '2027-08-01');
    await waitFor(() => {
      expect(classField.querySelectorAll('option')).toHaveLength(1);
    });
  });

  // Task 3.5b, H24 of issue #105: a full class is marked in the choice.
  it('marks a class full from the start date, or from a later day, and keeps it selectable', async () => {
    const twin = schoolClass(53, { name: 'Harvard' });
    openList('academic_vice_principal', {
      'GET /api/classes': () => json({ classes: [...CLASSES, twin] }),
      'GET /api/classes/seats': () =>
        json({
          classes: [
            { classId: uid(50), maxSize: 25, fullFrom: '2026-09-02' },
            { classId: twin.id, maxSize: 25, fullFrom: '2026-10-21' },
          ],
        }),
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByRole('button', { name: en.people.students.add }));
    const form = within(
      await screen.findByRole('complementary', { name: en.people.students.newTitle }),
    ).getByRole('form', { name: en.people.students.newTitle });
    const type = (label: string, value: string) => {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    };
    type(en.people.students.grade, '7');
    type(en.people.students.startsOn, '2026-09-02');
    const classField = await within(form).findByLabelText<HTMLSelectElement>(
      en.people.students.class,
    );
    const later = en.classes.seatsFullFrom
      .replace('{{class}}', '7 Harvard')
      .replace('{{date}}', schoolDateText('2026-10-21', 'en'));
    await waitFor(() => {
      expect([...classField.querySelectorAll('option')].map((one) => one.textContent)).toEqual([
        en.people.students.noClassYet,
        `${en.classes.seatsFull.replace('{{class}}', '7 Oxford')} · 2026–2027`,
        `${later} · 2026–2027`,
      ]);
    });
    type(en.people.students.class, uid(50));
    expect(classField.value).toBe(uid(50));
    expect(
      within(form).getByText(en.classes.seatsFull.replace('{{class}}', '7 Oxford')),
    ).toBeDefined();
  });

  it('names the full class and its first day without a seat in the refusal', async () => {
    openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/relatives/phone-match': () =>
        json({ staff: null, staffElsewhere: false, holder: null }),
      'POST /api/people/students': () =>
        Response.json(
          {
            error: {
              code: 'class_full',
              message: 'x',
              requestId: 'r',
              details: [
                {
                  path: 'students',
                  code: 'class_full',
                  message: 'x',
                  freeSeats: 0,
                  classId: uid(50),
                  fullFrom: '2026-10-21',
                  students: 1,
                },
              ],
            },
          },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    const form = await fillAndSave(uid(50));
    expect((await within(form).findByRole('alert')).textContent).toBe(
      en.classes.fullFrom
        .replace('{{class}}', '7 Oxford')
        .replace('{{date}}', schoolDateText('2026-10-21', 'en')),
    );
  });

  const fullRefusal = (classId: string, students: number) => () =>
    Response.json(
      {
        error: {
          code: 'class_full',
          message: 'x',
          requestId: 'r',
          details: [
            {
              path: 'students',
              code: 'class_full',
              message: 'x',
              freeSeats: 0,
              classId,
              fullFrom: '2026-10-21',
              students,
            },
          ],
        },
      },
      { status: 409 },
    );

  it('says the full class without its name when the list does not hold it, and reads the list again', async () => {
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/relatives/phone-match': () =>
        json({ staff: null, staffElsewhere: false, holder: null }),
      'POST /api/people/students': fullRefusal(uid(99), 1),
    });
    renderApp(PATH);
    const form = await fillAndSave(uid(50));
    expect((await within(form).findByRole('alert')).textContent).toBe(
      en.classes.fullFromUnnamed.replace('{{date}}', schoolDateText('2026-10-21', 'en')),
    );
    await waitFor(() => {
      expect(calls.filter((call) => call.route === 'GET /api/classes').length).toBeGreaterThan(1);
    });
  });

  it('says how many students a full class lacks seats for', async () => {
    openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/relatives/phone-match': () =>
        json({ staff: null, staffElsewhere: false, holder: null }),
      'POST /api/people/students': fullRefusal(uid(50), 3),
    });
    renderApp(PATH);
    const form = await fillAndSave(uid(50));
    expect((await within(form).findByRole('alert')).textContent).toBe(
      en.classes.fullFromSeveral
        .replace('{{class}}', '7 Oxford')
        .replace('{{students}}', '3')
        .replace('{{date}}', schoolDateText('2026-10-21', 'en')),
    );
  });

  // Owner's answer to finding 27 (task 2.7b-1, decision 3): a list of names
  // inside a message is a list, surname first.
  it('names the students of the same name and date of birth surname first', async () => {
    openList('academic_vice_principal', {
      'POST /api/people/students/check': () =>
        json({
          sameNameAndBirth: [
            {
              id: uid(41),
              uid: '2607041',
              firstName: 'Oʻtkir',
              lastName: 'Rahimov',
              status: 'active',
            },
          ],
          elsewhere: false,
        }),
    });
    renderApp(PATH);
    await fillAndSave();

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Rahimov Oʻtkir (2607041)')).toBeDefined();
  });

  /** A list that holds the new student once it is saved, as the server's does. */
  function openSaving(
    readsFinancial: boolean,
    consentMissing: boolean,
    status: StudentListItem['status'] = 'active',
  ) {
    const NEW: StudentListItem = { ...OTKIR, id: uid(9), uid: '2606001', consentMissing, status };
    let saved: StudentListItem[] = [];
    const list = (query: string) =>
      json({
        // As the server reads the consent list: the active students without consent.
        students: [ZARINA, ...saved].filter(
          (row) =>
            !query.includes('consent=missing') ||
            (row.status === 'active' && row.consentMissing === true),
        ),
        canArchive: true,
        exportGroups: [],
        readsFinancial,
        today: '2026-10-10',
      });
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/people/students': () => list(calls.at(-1)?.query ?? ''),
      [`GET /api/people/students/${NEW.id}`]: () => json(detailOf(NEW)),
      [`GET /api/people/students/${NEW.id}/relatives`]: () => json(MOTHER),
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/students': () => {
        saved = [NEW];
        return json(detailOf(NEW), 201);
      },
    });
    return calls;
  }

  // Pull request #81, decision 4: the saved student is shown in the panel.
  it('shows the saved student in the side panel', async () => {
    openSaving(false, false);
    renderApp(PATH);
    await fillAndSave();
    const panel = await savedRecordPanel(en.people.students.newTitle);
    expect(panel.getAttribute('aria-label')).toBe('Oʻtkir Rahimov');
  });

  // Pull request #81, correction 1: the consent filter is turned off only when
  // it would hide the saved student.
  it('turns the consent filter off for a saved student with consent, and keeps it for one without', async () => {
    const filtered = `${PATH}?f=${encodeURIComponent(JSON.stringify({ consent: 'missing' }))}`;
    openSaving(true, false);
    const { router } = renderApp(filtered);
    await fillAndSave();
    expect((await savedRecordPanel(en.people.students.newTitle)).getAttribute('aria-label')).toBe(
      'Oʻtkir Rahimov',
    );
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ open: uid(9) });
    });
    cleanup();

    openSaving(true, true);
    const second = renderApp(filtered);
    await fillAndSave();
    await savedRecordPanel(en.people.students.newTitle);
    await waitFor(() => {
      expect(second.router.state.location.search).toEqual({
        f: { consent: 'missing' },
        open: uid(9),
      });
    });
    cleanup();

    // Without consent but not active yet (a start date after today): not in
    // the consent list either, so the filter goes.
    openSaving(true, true, null);
    const third = renderApp(filtered);
    await fillAndSave();
    await savedRecordPanel(en.people.students.newTitle);
    await waitFor(() => {
      expect(third.router.state.location.search).toEqual({ open: uid(9) });
    });
  });

  it('warns about a student of the same name elsewhere, and saves when told to', async () => {
    let posts = 0;
    const calls = openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: true }),
      'POST /api/people/students': () => {
        posts += 1;
        return json(detailOf({ ...OTKIR, id: uid(9), uid: '2606001' }), 201);
      },
    });
    renderApp(PATH);
    await fillAndSave();

    const first = await screen.findByRole('alertdialog');
    expect(within(first).getByText(en.people.students.duplicateElsewhere)).toBeDefined();
    expect(posts).toBe(0);
    fireEvent.click(within(first).getByRole('button', { name: en.people.students.saveAnyway }));
    await waitFor(() => {
      expect(posts).toBe(1);
    });
    // No second question: the UID set warning is gone (task 9.4c).
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const sent = calls.filter((call) => call.route === 'POST /api/people/students');
    expect(sent[0]?.body).toMatchObject({
      firstName: 'Oʻtkir',
      grade: 7,
      phone: null,
      scholarship: { type: 'none', coverage: null, amount: null },
      contract: { number: 'SQ-2026/099', signedOn: '2026-08-20' },
    });
    expect(sent[0]?.body).not.toHaveProperty('confirmUidSet');
  });

  // Task 3.2c, decision 3: the create with a class whose group subject has
  // no group with a free seat is refused on the class field, the subject named.
  it('refuses a new student on the class field when a group subject has no seat, naming the subject', async () => {
    const maths = uid(201);
    openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'GET /api/setup/subjects': () =>
        json({
          subjects: [
            {
              id: maths,
              names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
              departmentId: uid(9),
              departmentSince: null,
              departmentMove: null,
              grades: [7, 8],
              colour: 'blue',
              journalType: 'graded',
              ratingExam: false,
              groupSubject: true,
              languageRule: true,
              demanding: false,
              archivedAt: null,
              daily: { attendance: 10, classwork: 50, homework: 40 },
              quarterWeightsMissing: 0,
              quarterCount: 4,
              codesOn: false,
            },
          ],
          mayMoveDepartment: false,
          maySwitchCodes: false,
        }),
      'POST /api/people/students': () =>
        Response.json(
          {
            error: {
              code: 'class_group_no_seat',
              message: 'x',
              requestId: 'r',
              details: [
                { path: 'classId', code: 'class_group_no_seat', message: 'x', subjectId: maths },
              ],
            },
          },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    const form = await fillAndSave(uid(50));
    expect(
      await within(form).findByText(en.classes.groupNoSeat.replace('{{subjects}}', 'Mathematics')),
    ).toBeDefined();
    expect(form.textContent).toContain(en.errors.class_group_no_seat);
  });

  // Task 11.10: the create takes no UID; the same refusal names the holder of a JSHSHIR.
  it('names the student of this branch who holds the JSHSHIR, and says only "another branch" otherwise', async () => {
    let elsewhere = false;
    openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/students': () =>
        Response.json(
          {
            error: {
              code: 'student_value_taken',
              message: 'x',
              requestId: 'r',
              details: [
                elsewhere
                  ? { path: 'jshshir', code: 'held_elsewhere', message: 'x' }
                  : { path: 'jshshir', code: 'already_exists', message: 'x', recordId: OTKIR.id },
              ],
            },
          },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    const form = await fillAndSave();
    expect(
      await within(form).findByText(
        en.people.students.takenHere.replace('{{student}}', 'Rahimov Oʻtkir (2607001)'),
      ),
    ).toBeDefined();
    elsewhere = true;
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    expect(await within(form).findByText(en.people.students.takenElsewhere)).toBeDefined();
  });
});

describe('editing a student', () => {
  it('says "another student of this branch" for a holder the list does not hold, and reads the list again', async () => {
    const calls = openList('academic_vice_principal', {
      [`PUT /api/people/students/${OTKIR.id}`]: () =>
        Response.json(
          {
            error: {
              code: 'student_value_taken',
              message: 'x',
              requestId: 'r',
              details: [
                { path: 'jshshir', code: 'already_exists', message: 'x', recordId: uid(5) },
              ],
            },
          },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const form = await edit(panel, 'Oʻtkir Rahimov');
    const lists = () => calls.filter((call) => call.route === 'GET /api/people/students').length;
    const before = lists();
    fireEvent.change(within(form).getByLabelText(en.people.students.jshshir), {
      target: { value: '31403141234568' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    expect(await within(form).findByText(en.people.students.takenHereUnknown)).toBeDefined();
    await waitFor(() => {
      expect(lists()).toBeGreaterThan(before);
    });
  });
});

// The owner, 24 November 2026 (`04`, Contract; 0182): the contract is
// optional, and its number may be left empty.
describe('an optional contract', () => {
  it('shows "No contract" and a contract without a number on the Contract tab', async () => {
    openList('academic_vice_principal', {}, 'en', {
      financial: {
        contracts: [
          { id: uid(32), number: null, signedOn: null },
          { id: uid(31), number: null, signedOn: '2026-08-20' },
        ],
        scholarship: { type: 'none', coverage: null, amount: null },
        previousSchool: null,
        consentSignedOn: null,
      },
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const tabs = await within(panel).findByRole('radiogroup');
    fireEvent.click(within(tabs).getByRole('radio', { name: en.people.students.tabs.contract }));
    expect(await within(panel).findByText(en.people.students.noContract)).toBeDefined();
    expect(
      within(panel).getByText(
        en.people.students.contractUnnumbered.replace(
          '{{date}}',
          schoolDateText('2026-08-20', 'en'),
        ),
      ),
    ).toBeDefined();
  });

  it('sends no contract when both of its fields are emptied, and a date alone without a number', async () => {
    const sent: unknown[] = [];
    openList('academic_vice_principal', {
      [`PUT /api/people/students/${OTKIR.id}`]: (body) => {
        sent.push((body as { contract: unknown }).contract);
        return json(detailOf(OTKIR, { canEdit: true }));
      },
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    let form = await edit(panel, 'Oʻtkir Rahimov');
    fireEvent.change(within(form).getByLabelText(en.people.students.contractNumber), {
      target: { value: '' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(sent).toEqual([{ number: null, signedOn: '2026-08-20' }]);
    });
    form = await edit(panel, 'Oʻtkir Rahimov');
    fireEvent.change(within(form).getByLabelText(en.people.students.contractNumber), {
      target: { value: '' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.contractSignedOn), {
      target: { value: '' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(sent).toEqual([{ number: null, signedOn: '2026-08-20' }, null]);
    });
  });
});

// Task 2.4b-1, pull request #68: docs/spec/04-people.md, Movements;
// docs/spec/edge-cases/students-classes-groups.md.
describe('leaving, return and delete', () => {
  const LEFT_DETAIL = (fields: Partial<StudentDetail> = {}) =>
    detailOf(OTKIR, {
      status: 'active',
      planned: { status: 'inactive', from: '2026-10-21' },
      version: 2,
      statuses: [
        { status: 'active', from: '2026-09-02', until: '2026-10-21', cause: 'start', reason: null },
        {
          status: 'inactive',
          from: '2026-10-21',
          until: null,
          cause: 'leaving',
          reason: 'Moved to another city',
        },
      ],
      canArchive: true,
      ...fields,
    });

  it('records a leaving after a confirmation naming the student, with the version read', async () => {
    let left = false;
    const calls = openList('academic_vice_principal', {
      [`GET /api/people/students/${OTKIR.id}`]: () =>
        json(left ? LEFT_DETAIL() : detailOf(OTKIR, { canArchive: true, deletable: true })),
      [`POST /api/people/students/${OTKIR.id}/leaving`]: () => {
        left = true;
        return json(LEFT_DETAIL());
      },
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    // Leave school and Delete are the danger actions (decision 5): last, in the "More" menu since
    // the actions moved to the panel's header (owner, 17 November 2026).
    await waitFor(() => {
      expect(panelActionNames(panel)).toEqual([en.form.edit, en.people.students.uidTitle]);
    });
    expect(await moreActionNames(panel)).toEqual([
      en.people.students.leaveTitle,
      en.people.students.deleteAction,
    ]);
    const leave = await panelAction(panel, en.people.students.leaveTitle);
    expect(leave.getAttribute('data-variant')).toBe('destructive');
    const form = await edit(panel, en.people.students.leaveTitle, en.people.students.leaveTitle);
    // The status and its history above the form.
    expect(
      within(panel).getByRole('heading', { name: en.people.students.statusTitle }),
    ).toBeDefined();
    fireEvent.change(within(form).getByLabelText(en.people.students.lastDay), {
      target: { value: '2026-10-20' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Moved to another city' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    const dialog = await screen.findByRole('alertdialog', {
      name: en.people.students.leaveConfirmTitle,
    });
    expect(within(dialog).getByText('Oʻtkir Rahimov')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.students.leaveAction }));
    await waitFor(() => {
      expect(calls.some((call) => call.route.endsWith('/leaving'))).toBe(true);
    });
    expect(calls.find((call) => call.route.endsWith('/leaving'))?.body).toEqual({
      lastDay: '2026-10-20',
      reason: 'Moved to another city',
      version: OTKIR.version,
    });
    expect(
      await within(panel).findByRole('button', { name: en.people.students.cancelLeaving }),
    ).toBeDefined();
    expect(within(panel).getByText(/Moved to another city/)).toBeDefined();
    // "Leave school" is gone: "Saved." and the focus on the status heading.
    await savedInPanel(panel);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(panel).getByRole('heading', { name: en.people.students.statusTitle }),
      );
    });
  });

  it('keeps a typed leaving when its confirmation is cancelled', async () => {
    const calls = openList('academic_vice_principal', {}, 'en', { canArchive: true });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(panel, en.people.students.leaveTitle, en.people.students.leaveTitle);
    fireEvent.change(within(form).getByLabelText(en.people.students.lastDay), {
      target: { value: '2026-10-20' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Moved' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    const dialog = await screen.findByRole('alertdialog', {
      name: en.people.students.leaveConfirmTitle,
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.confirm.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(form.isConnected).toBe(true);
    expect(within(form).getByLabelText<HTMLInputElement>(en.people.students.reason).value).toBe(
      'Moved',
    );
    expect(calls.some((call) => call.route.endsWith('/leaving'))).toBe(false);
  });

  it('records a leaving from the Relatives tab and comes back to Overview with the focus on the status', async () => {
    let left = false;
    openList('academic_vice_principal', {
      [`GET /api/people/students/${OTKIR.id}`]: () =>
        json(left ? LEFT_DETAIL() : detailOf(OTKIR, { canArchive: true })),
      [`POST /api/people/students/${OTKIR.id}/leaving`]: () => {
        left = true;
        return json(LEFT_DETAIL());
      },
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const tabs = await within(panel).findByRole('radiogroup');
    fireEvent.click(within(tabs).getByRole('radio', { name: en.people.students.tabs.relatives }));
    await within(panel).findByText('Dilfuza Rahimova');
    const form = await edit(panel, en.people.students.leaveTitle, en.people.students.leaveTitle);
    fireEvent.change(within(form).getByLabelText(en.people.students.lastDay), {
      target: { value: '2026-10-20' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Moved' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: en.people.students.leaveAction,
      }),
    );
    await savedInPanel(panel);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(panel).getByRole('heading', { name: en.people.students.statusTitle }),
      );
    });
    expect(
      within(within(panel).getByRole('radiogroup')).getByRole<HTMLInputElement>('radio', {
        name: en.people.students.tabs.overview,
      }).checked,
    ).toBe(true);
  });

  it('shows no change to a reader without the archive right, and the cause without a reason', async () => {
    openList('head_tutor', {}, 'en', {
      ...LEFT_DETAIL({ canArchive: false }),
      identity: null,
      financial: null,
      canEdit: false,
      statuses: [
        { status: 'active', from: '2026-09-02', until: '2026-10-21', cause: 'start', reason: null },
        { status: 'inactive', from: '2026-10-21', until: null, cause: 'leaving', reason: null },
      ],
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    // Issue #105, H3: the leaving is ahead (today 10 October), so it reads in the future.
    expect(
      await within(panel).findByText(
        en.people.students.plannedCauses.leaving.replace(
          '{{lastDay}}',
          schoolDateText('2026-10-20', 'en'),
        ),
      ),
    ).toBeDefined();
    expect(within(panel).queryByRole('form')).toBeNull();
    expect(
      within(panel).queryByRole('button', { name: en.people.students.cancelLeaving }),
    ).toBeNull();
    // Nor in the "More" menu, where the actions after the first two secondary ones are.
    expect(await allActionNames(panel)).not.toContain(en.people.students.cancelLeaving);
  });

  it('marks a scheduled leaving in the list, in Russian too', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal', 'ru')),
      'GET /api/people/students': () =>
        json({
          students: [{ ...OTKIR, planned: { status: 'inactive', from: '2026-10-21' }, version: 2 }],
          canArchive: true,
          exportGroups: [],
          readsFinancial: false,
          today: '2026-10-10',
        }),
    });
    renderApp(PATH, 'ru');
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(1);
    });
    expect(rowsDrawn()[0]?.[6]).toContain(ru.people.students.statuses.active);
    expect(rowsDrawn()[0]?.[6]).toContain(ru.people.students.inactiveFrom.split(' ')[0] ?? '');
  });

  it('brings an inactive student back with a new contract and a class', async () => {
    const calls = fakeApi({
      ...CLASS_CHOICE,
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/people/students': () =>
        json({
          students: [LOLA],
          canArchive: true,
          exportGroups: [],
          readsFinancial: false,
          today: '2026-10-10',
        }),
      [`GET /api/people/students/${LOLA.id}`]: () =>
        json(
          detailOf(LOLA, {
            canArchive: true,
            statuses: [
              {
                status: 'active',
                from: '2026-09-02',
                until: '2026-10-01',
                cause: 'start',
                reason: null,
              },
              {
                status: 'inactive',
                from: '2026-10-01',
                until: null,
                cause: 'leaving',
                reason: 'Moved',
              },
            ],
          }),
        ),
      [`POST /api/people/students/${LOLA.id}/return`]: () =>
        json(detailOf({ ...LOLA, status: 'active', version: 3 }, { canArchive: true })),
    });
    // Every status: the list opens on the current students (owner, 28 November 2026).
    renderApp(EVERY_STATUS);
    fireEvent.click(await screen.findByText('Karimova Lola', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Lola Karimova' });
    // Inactive after a leaving: Undo and Return, no Leave. Two secondary actions stand in the
    // header, the next in "More" (owner, 17 November 2026).
    await waitFor(() => {
      expect(panelActionNames(panel)).toEqual([
        en.form.edit,
        en.people.students.uidTitle,
        en.people.students.undoTitle,
      ]);
    });
    expect(await moreActionNames(panel)).toEqual([en.people.students.returnTitle]);
    const form = await edit(panel, en.people.students.returnTitle, en.people.students.returnTitle);
    const type = (label: string, value: string) => {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    };
    // Task 9.4d: the grade of a return is 0 to 11, starting at the student's own; it has no
    // empty choice, so no empty grade can be sent as 0.
    expect(
      [...within(form).getByLabelText<HTMLSelectElement>(en.people.students.grade).options].map(
        (one) => one.value,
      ),
    ).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(String));
    type(en.people.students.returnFrom, '2026-10-05');
    type(en.people.students.grade, '8');
    // Task 3.3b: the class of grade 8 in the year of the date.
    await within(form).findByRole('option', { name: '8 Princeton' });
    type(en.people.students.class, uid(51));
    type(en.people.students.contractNumber, 'SQ-2026/120');
    type(en.people.students.contractSignedOn, '2026-10-05');
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    // A return cannot be undone: it asks first, naming the student and the class.
    const dialog = await screen.findByRole('alertdialog', {
      name: en.people.students.returnConfirmTitle,
    });
    expect(calls.some((call) => call.route.endsWith('/return'))).toBe(false);
    expect(within(dialog).getByText('Lola Karimova')).toBeDefined();
    expect(within(dialog).getByText('8 Princeton')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.students.returnTitle }));
    await waitFor(() => {
      expect(calls.some((call) => call.route.endsWith('/return'))).toBe(true);
    });
    expect(calls.find((call) => call.route.endsWith('/return'))?.body).toEqual({
      from: '2026-10-05',
      grade: 8,
      classId: uid(51),
      contract: { number: 'SQ-2026/120', signedOn: '2026-10-05' },
      reason: null,
      version: 2,
    });
    await savedInPanel(panel);
  });

  it('reads the student again when someone else changed it (edge: "student changed, reload")', async () => {
    let reads = 0;
    openList('academic_vice_principal', {
      [`GET /api/people/students/${OTKIR.id}`]: () => {
        reads += 1;
        return json(detailOf(OTKIR, { canArchive: true }));
      },
      [`POST /api/people/students/${OTKIR.id}/leaving`]: () =>
        Response.json(
          { error: { code: 'student_changed', message: 'x', requestId: 'r' } },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(panel, en.people.students.leaveTitle, en.people.students.leaveTitle);
    fireEvent.change(within(form).getByLabelText(en.people.students.lastDay), {
      target: { value: '2026-10-20' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Moved' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: en.people.students.leaveAction,
      }),
    );
    await waitFor(() => {
      expect(reads).toBeGreaterThan(1);
    });
    // Still active: the form stays open with the refusal under it.
    expect(await within(form).findByText(en.errors.student_changed)).toBeDefined();
  });

  it('closes a leaving form whose action is gone after the re-read, and keeps the refusal under the actions', async () => {
    let reads = 0;
    openList('academic_vice_principal', {
      // Someone else recorded a leaving in between.
      [`GET /api/people/students/${OTKIR.id}`]: () => {
        reads += 1;
        return json(reads === 1 ? detailOf(OTKIR, { canArchive: true }) : LEFT_DETAIL());
      },
      [`POST /api/people/students/${OTKIR.id}/leaving`]: () =>
        Response.json(
          { error: { code: 'student_changed', message: 'x', requestId: 'r' } },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(panel, en.people.students.leaveTitle, en.people.students.leaveTitle);
    fireEvent.change(within(form).getByLabelText(en.people.students.lastDay), {
      target: { value: '2026-10-20' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Moved' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: en.people.students.leaveAction,
      }),
    );
    await waitFor(() => {
      expect(within(panel).queryByRole('form')).toBeNull();
    });
    const actions = panelActions(panel);
    expect(actions).not.toBeNull();
    expect(within(actions ?? panel).getByText(en.errors.student_changed)).toBeDefined();
    expect(await allActionNames(panel)).toContain(en.people.students.cancelLeaving);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(panel).getByRole('heading', { name: en.people.students.statusTitle }),
      );
    });
  });

  it('closes a delete refused because the student changed and now holds data, with the refusal under the actions', async () => {
    let reads = 0;
    openList('academic_vice_principal', {
      [`GET /api/people/students/${OTKIR.id}`]: () => {
        reads += 1;
        return json(
          reads === 1
            ? detailOf(OTKIR, { canArchive: true, deletable: true })
            : LEFT_DETAIL({ deletable: false }),
        );
      },
      [`POST /api/people/students/${OTKIR.id}/delete`]: () =>
        Response.json(
          { error: { code: 'student_changed', message: 'x', requestId: 'r' } },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(panel, en.people.students.deleteTitle, en.people.students.deleteAction);
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Created twice' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(
      within(
        await screen.findByRole('alertdialog', { name: en.people.students.deleteConfirmTitle }),
      ).getByRole('button', { name: en.people.students.deleteAction }),
    );
    await waitFor(() => {
      expect(within(panel).queryByRole('form')).toBeNull();
    });
    expect(within(panelActions(panel) ?? panel).getByText(en.errors.student_changed)).toBeDefined();
    expect(await allActionNames(panel)).not.toContain(en.people.students.deleteAction);
  });

  it('records a leaving for ticked rows and names the refused ones', async () => {
    const calls = openList('academic_vice_principal', {
      [`POST /api/people/students/${OTKIR.id}/leaving`]: () => json(LEFT_DETAIL()),
      [`POST /api/people/students/${ZARINA.id}/leaving`]: () =>
        Response.json(
          { error: { code: 'leaving_before_start', message: 'x', requestId: 'r' } },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    for (const box of screen.getAllByRole('checkbox').slice(1)) {
      fireEvent.click(box);
    }
    fireEvent.click(await screen.findByRole('button', { name: en.people.students.bulkLeave }));
    const title = en.people.students.bulkLeaveTitle_other.replace('{{n}}', '2');
    // In the side panel beside the list (task 2.7c-2a), not above it.
    const form = within(await screen.findByRole('complementary', { name: title })).getByRole(
      'form',
      { name: title },
    );
    fireEvent.change(within(form).getByLabelText(en.people.students.lastDay), {
      target: { value: '2026-10-20' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Moved' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Saidova Zarina')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.students.leaveAction }));
    expect(
      await screen.findByText(
        en.people.students.bulkRefused.replace('{{names}}', 'Saidova Zarina'),
        { exact: false },
      ),
    ).toBeDefined();
    expect(calls.filter((call) => call.route.endsWith('/leaving'))).toHaveLength(2);
    // Done, the panel closes, the ticked rows stay listed and the search box has the focus.
    expect(screen.queryByRole('complementary')).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: en.list.search }));
    });
  });

  it('asks before "Leave school" takes the place of a record with typed changes', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    fireEvent.click(screen.getByText('Rahimov Oʻtkir', { selector: 'button' }));
    const record = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(record).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(record, 'Oʻtkir Rahimov');
    fireEvent.change(within(form).getByLabelText(en.people.students.lastName), {
      target: { value: 'Rahimova' },
    });
    for (const box of screen.getAllByRole('checkbox').slice(1, 3)) {
      fireEvent.click(box);
    }
    const title = en.people.students.bulkLeaveTitle_other.replace('{{n}}', '2');

    fireEvent.click(screen.getByRole('button', { name: en.people.students.bulkLeave }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: en.unsent.stay }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(screen.getByRole('complementary', { name: 'Oʻtkir Rahimov' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: en.people.students.bulkLeave }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: en.unsent.leave }),
    );
    expect(await screen.findByRole('complementary', { name: title })).toBeDefined();
    expect(screen.queryByRole('complementary', { name: 'Oʻtkir Rahimov' })).toBeNull();
  });

  it('offers "Restore this student" for an inactive holder of the document, and opens them', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/people/students': () =>
        json({
          students: [OTKIR, LOLA],
          canArchive: true,
          exportGroups: [],
          readsFinancial: false,
          today: '2026-10-10',
        }),
      [`GET /api/people/students/${LOLA.id}`]: () => json(detailOf(LOLA, { canArchive: true })),
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/students': () =>
        Response.json(
          {
            error: {
              code: 'student_value_taken',
              message: 'x',
              requestId: 'r',
              details: [
                { path: 'jshshir', code: 'already_exists', message: 'x', recordId: LOLA.id },
              ],
            },
          },
          { status: 409 },
        ),
    });
    // Every status: the list opens on the current students (owner, 28 November 2026).
    renderApp(EVERY_STATUS);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    fireEvent.click(await screen.findByRole('button', { name: en.people.students.add }));
    // In the side panel beside the list (task 2.7c-2a), not above it.
    const form = within(
      await screen.findByRole('complementary', { name: en.people.students.newTitle }),
    ).getByRole('form', { name: en.people.students.newTitle });
    const type = (label: string, value: string) => {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    };
    type(en.people.students.lastName, 'Karimova');
    type(en.people.students.firstName, 'Lola');
    type(en.people.students.sex, 'female');
    type(en.people.students.birthDate, '2014-03-02');
    type(en.people.students.grade, '7');
    type(en.people.students.startsOn, '2026-09-02');
    type(en.people.students.jshshir, '31403141234567');
    type(en.people.students.contractNumber, 'SQ-2026/130');
    type(en.people.students.contractSignedOn, '2026-08-20');
    type(en.people.relatives.phone, '+998 90 111 22 33');
    type(en.people.relatives.fullNameField, 'Dilfuza Rahimova');
    type(en.people.relatives.relationship, 'mother');
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(await screen.findByRole('button', { name: en.people.students.restoreThis }));
    // The refused new student is not saved: leaving it asks first.
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: en.unsent.leave }),
    );
    // The holder takes the place of the new form in the one side panel, with the focus.
    const holder = await screen.findByRole('complementary', { name: 'Lola Karimova' });
    expect(screen.queryByRole('complementary', { name: en.people.students.newTitle })).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement).toBe(
      within(holder).getByRole('heading', { name: 'Lola Karimova' }),
    );
  });

  it('offers no "Restore this student" for an active holder of the document', async () => {
    openList('academic_vice_principal', {
      'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
      'POST /api/people/students': () =>
        Response.json(
          {
            error: {
              code: 'student_value_taken',
              message: 'x',
              requestId: 'r',
              details: [
                { path: 'jshshir', code: 'already_exists', message: 'x', recordId: OTKIR.id },
              ],
            },
          },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    fireEvent.click(await screen.findByRole('button', { name: en.people.students.add }));
    const form = await screen.findByRole('form', { name: en.people.students.newTitle });
    const type = (label: string, value: string) => {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    };
    type(en.people.students.lastName, 'Rahimov');
    type(en.people.students.firstName, 'Aziz');
    type(en.people.students.sex, 'male');
    type(en.people.students.birthDate, '2014-03-02');
    type(en.people.students.grade, '7');
    type(en.people.students.startsOn, '2026-09-02');
    type(en.people.students.jshshir, '31403141234567');
    type(en.people.students.contractNumber, 'SQ-2026/132');
    type(en.people.students.contractSignedOn, '2026-08-20');
    type(en.people.relatives.phone, '+998 90 111 22 33');
    type(en.people.relatives.fullNameField, 'Dilfuza Rahimova');
    type(en.people.relatives.relationship, 'mother');
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    expect(
      await within(form).findByText(
        en.people.students.takenHere.replace('{{student}}', 'Rahimov Oʻtkir (2607001)'),
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: en.people.students.restoreThis })).toBeNull();
  });

  it('deletes a student created twice after a confirmation, and says so in the panel', async () => {
    const calls = openList(
      'academic_vice_principal',
      {
        [`POST /api/people/students/${OTKIR.id}/delete`]: () => new Response(null, { status: 204 }),
      },
      'en',
      { canArchive: true, deletable: true },
    );
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(panel, en.people.students.deleteTitle, en.people.students.deleteAction);
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Created twice' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    const dialog = await screen.findByRole('alertdialog', {
      name: en.people.students.deleteConfirmTitle,
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.students.deleteAction }));
    const line = await within(panel).findByText(en.people.students.deleted);
    // The panel's buttons are gone: the line has the focus.
    await waitFor(() => {
      expect(document.activeElement).toBe(line);
    });
    expect(calls.find((call) => call.route.endsWith('/delete'))?.body).toEqual({
      reason: 'Created twice',
      version: OTKIR.version,
    });
  });
});

// Code review of pull request #68, finding 3: every action of the Status
// section at the web level, the graduated offer by reader, and a Russian case.
describe('the Status section', () => {
  const GRADUATED: StudentListItem = {
    ...LOLA,
    id: uid(4),
    uid: '2607040',
    firstName: 'Nodira',
    lastName: 'Ergasheva',
    status: 'graduated',
  };
  const graduatedDetail = (fields: Partial<StudentDetail> = {}) =>
    detailOf(GRADUATED, {
      statuses: [
        { status: 'active', from: '2025-09-02', until: '2026-06-01', cause: 'start', reason: null },
        { status: 'graduated', from: '2026-06-01', until: null, cause: 'graduation', reason: null },
      ],
      ...fields,
    });

  function openOne(
    role: Role,
    row: StudentListItem,
    detail: StudentDetail,
    extra: Record<string, (body: unknown) => Response> = {},
    language: 'en' | 'ru' = 'en',
  ) {
    return fakeApi({
      'GET /api/auth/session': () => json(sessionAs(role, language)),
      'GET /api/people/students': () =>
        json({
          students: [row],
          canArchive: detail.canArchive,
          exportGroups: [],
          readsFinancial: false,
          today: '2026-10-10',
        }),
      [`GET /api/people/students/${row.id}`]: () => json(detail),
      ...extra,
    });
  }

  it('restores a graduated student for the Super Admin after a confirmation naming the student', async () => {
    const calls = openOne(
      'super_admin',
      GRADUATED,
      graduatedDetail({ canRestoreGraduated: true }),
      {
        ...CLASS_CHOICE,
        [`POST /api/people/students/${GRADUATED.id}/restore`]: () =>
          json(detailOf({ ...GRADUATED, status: 'active', version: 3 })),
      },
    );
    renderApp(`${PATH}?open=${GRADUATED.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Nodira Ergasheva' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(
      panel,
      en.people.students.restoreTitle,
      en.people.students.restoreTitle,
    );
    expect(
      within(form).getByLabelText<HTMLInputElement>(en.people.students.restoreFrom).value,
    ).toBe('2026-06-01');
    // Task 3.3b: in the summer no class is in a year; a day of the year offers every grade.
    fireEvent.change(within(form).getByLabelText(en.people.students.restoreFrom), {
      target: { value: '2026-10-01' },
    });
    await within(form).findByRole('option', { name: '7 Oxford' });
    fireEvent.change(within(form).getByLabelText(en.people.students.class), {
      target: { value: uid(51) },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Graduated by mistake' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    const dialog = await screen.findByRole('alertdialog', {
      name: en.people.students.restoreConfirmTitle,
    });
    expect(within(dialog).getByText('Nodira Ergasheva')).toBeDefined();
    expect(calls.some((call) => call.route.endsWith('/restore'))).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.students.restoreTitle }));
    await waitFor(() => {
      expect(calls.some((call) => call.route.endsWith('/restore'))).toBe(true);
    });
    expect(calls.find((call) => call.route.endsWith('/restore'))?.body).toEqual({
      from: '2026-10-01',
      classId: uid(51),
      reason: 'Graduated by mistake',
      version: 2,
    });
  });

  it('draws no restore without canRestoreGraduated in the answer', async () => {
    openOne('academic_vice_principal', GRADUATED, graduatedDetail({ canArchive: true }));
    renderApp(`${PATH}?open=${GRADUATED.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Nodira Ergasheva' });
    expect(
      await within(panel).findByRole('heading', { name: en.people.students.statusTitle }),
    ).toBeDefined();
    expect(within(panel).queryByRole('form', { name: en.people.students.restoreTitle })).toBeNull();
  });

  it('sends "Undo leaving" with its reason and the version read', async () => {
    const left = detailOf(LOLA, {
      canArchive: true,
      statuses: [
        { status: 'active', from: '2026-09-02', until: '2026-10-01', cause: 'start', reason: null },
        { status: 'inactive', from: '2026-10-01', until: null, cause: 'leaving', reason: 'Moved' },
      ],
    });
    const calls = openOne('academic_vice_principal', LOLA, left, {
      [`POST /api/people/students/${LOLA.id}/leaving/undo`]: () =>
        json(detailOf({ ...LOLA, status: 'active', version: 3 }, { canArchive: true })),
    });
    renderApp(`${PATH}?open=${LOLA.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Lola Karimova' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(panel, en.people.students.undoTitle, en.people.students.undoTitle);
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Entered for the wrong student' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(calls.some((call) => call.route.endsWith('/leaving/undo'))).toBe(true);
    });
    expect(calls.find((call) => call.route.endsWith('/leaving/undo'))?.body).toEqual({
      reason: 'Entered for the wrong student',
      version: 2,
    });
  });

  it('cancels a scheduled leaving through its confirmation', async () => {
    const scheduled = detailOf(OTKIR, {
      canArchive: true,
      planned: { status: 'inactive', from: '2026-10-21' },
      version: 2,
      statuses: [
        { status: 'active', from: '2026-09-02', until: '2026-10-21', cause: 'start', reason: null },
        { status: 'inactive', from: '2026-10-21', until: null, cause: 'leaving', reason: 'Moved' },
      ],
    });
    const calls = openOne('academic_vice_principal', OTKIR, scheduled, {
      [`POST /api/people/students/${OTKIR.id}/leaving/cancel`]: () =>
        json(detailOf(OTKIR, { canArchive: true, version: 3 })),
    });
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    fireEvent.click(
      await within(panel).findByRole('button', { name: en.people.students.cancelLeaving }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: en.people.students.cancelConfirmTitle,
    });
    expect(calls.some((call) => call.route.endsWith('/leaving/cancel'))).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.students.cancelLeaving }));
    await waitFor(() => {
      expect(calls.some((call) => call.route.endsWith('/leaving/cancel'))).toBe(true);
    });
    expect(calls.find((call) => call.route.endsWith('/leaving/cancel'))?.body).toEqual({
      version: 2,
    });
    // Done with no form open: "Saved." at the bottom, the focus on the status heading.
    await savedInPanel(panel);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(panel).getByRole('heading', { name: en.people.students.statusTitle }),
      );
    });
  });

  // Task 3.6b-2, owner's answer L170: a return scheduled for the first day of
  // next year is cancelled through its confirmation, and the return form offers
  // that day when the branch has a planned year.
  it('cancels a scheduled return through its confirmation, without Return and Undo beside it', async () => {
    const scheduled = detailOf(OTKIR, {
      status: 'inactive',
      canArchive: true,
      planned: { status: 'active', from: '2027-09-01' },
      version: 4,
      statuses: [
        { status: 'active', from: '2026-09-02', until: '2026-10-01', cause: 'start', reason: null },
        {
          status: 'inactive',
          from: '2026-10-01',
          until: '2027-09-01',
          cause: 'leaving',
          reason: 'Moved',
        },
        { status: 'active', from: '2027-09-01', until: null, cause: 'return', reason: null },
      ],
    });
    const calls = openOne('academic_vice_principal', OTKIR, scheduled, {
      [`POST /api/people/students/${OTKIR.id}/return/cancel`]: () =>
        json(detailOf(OTKIR, { status: 'inactive', canArchive: true, version: 5 })),
    });
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const cancelReturn = await within(panel).findByRole('button', {
      name: en.people.students.cancelReturn,
    });
    // Neither in the header nor in the "More" menu while a return is scheduled.
    expect(await allActionNames(panel)).not.toContain(en.people.students.returnTitle);
    fireEvent.click(cancelReturn);
    expect(
      within(panel).queryByRole('button', { name: en.people.students.returnTitle }),
    ).toBeNull();
    const dialog = await screen.findByRole('alertdialog', {
      name: en.people.students.cancelReturnConfirmTitle,
    });
    expect(calls.some((call) => call.route.endsWith('/return/cancel'))).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.students.cancelReturn }));
    await waitFor(() => {
      expect(calls.some((call) => call.route.endsWith('/return/cancel'))).toBe(true);
    });
    expect(calls.find((call) => call.route.endsWith('/return/cancel'))?.body).toEqual({
      version: 4,
    });
  });

  it('offers the first day of next year in the return form when the branch has a planned year', async () => {
    const left = detailOf(OTKIR, {
      status: 'inactive',
      canArchive: true,
      version: 2,
      statuses: [
        { status: 'active', from: '2026-09-02', until: '2026-10-01', cause: 'start', reason: null },
        { status: 'inactive', from: '2026-10-01', until: null, cause: 'leaving', reason: 'Moved' },
      ],
    });
    openOne('academic_vice_principal', OTKIR, left, {
      ...CLASS_CHOICE,
      'GET /api/setup/academic-years': () =>
        json({
          years: [
            ...YEARS.years,
            {
              id: uid(61),
              name: '2027–2028',
              startDate: '2027-09-01',
              endDate: '2028-05-31',
              status: 'planned',
              quarters: [],
            },
          ],
        }),
    });
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(panel, en.people.students.returnTitle, en.people.students.returnTitle);
    const pick = await within(form).findByRole('button', {
      name: en.people.students.nextYearStart.replace(
        '{{date}}',
        schoolDateText('2027-09-01', 'en'),
      ),
    });
    fireEvent.click(pick);
    expect(within(form).getByLabelText<HTMLInputElement>(en.people.students.returnFrom).value).toBe(
      '2027-09-01',
    );
  });

  // Issue #39, hand test of 13 October 2026, finding 18 (task 2.7b-2, decision
  // 7): "Saved." stays after a UID correction; since task 2.7c-2b-2b the form
  // closes and says so in the bottom row, and opens again with an empty reason.
  it('says "Saved." after a UID correction, shows the new UID, and opens again with an empty reason', async () => {
    let detail = detailOf(OTKIR, { canEdit: true });
    const calls = openOne('academic_vice_principal', OTKIR, detail, {
      [`GET /api/people/students/${OTKIR.id}`]: () => json(detail),
      [`PUT /api/people/students/${OTKIR.id}/uid`]: (body) => {
        detail = { ...detail, uid: (body as { uid: string }).uid, version: detail.version + 1 };
        return json(detail);
      },
    });
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const label = en.people.students.uidLabel.replace('{{name}}', 'Oʻtkir Rahimov');
    const form = await edit(panel, label, en.people.students.uidTitle);
    fireEvent.change(within(form).getByLabelText(en.people.students.uid), {
      target: { value: '2606077' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Typed wrong' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));

    await savedInPanel(panel);
    expect(calls.find((call) => call.route.endsWith('/uid'))?.body).toEqual({
      uid: '2606077',
      reason: 'Typed wrong',
    });
    const term = await within(panel).findByText(en.people.students.uid, { selector: 'dt' });
    await waitFor(() => {
      expect(term.nextElementSibling?.textContent).toBe('2606077');
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(panel).getByRole('button', { name: en.people.students.uidTitle }),
      );
    });
    const again = await edit(panel, label, en.people.students.uidTitle);
    expect(within(again).getByLabelText<HTMLInputElement>(en.people.students.uid).value).toBe(
      '2606077',
    );
    expect(within(again).getByLabelText<HTMLInputElement>(en.people.students.reason).value).toBe(
      '',
    );
  });

  // Task 11.10: the create takes no UID, so the refusal of a UID of a deleted student comes
  // from the correction.
  it('says on a correction that a UID of a deleted student is never given again', async () => {
    const detail = detailOf(OTKIR, { canEdit: true });
    openOne('academic_vice_principal', OTKIR, detail, {
      [`GET /api/people/students/${OTKIR.id}`]: () => json(detail),
      [`PUT /api/people/students/${OTKIR.id}/uid`]: () =>
        Response.json(
          {
            error: {
              code: 'student_value_taken',
              message: 'x',
              requestId: 'r',
              details: [{ path: 'uid', code: 'uid_released', message: 'x' }],
            },
          },
          { status: 409 },
        ),
    });
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const label = en.people.students.uidLabel.replace('{{name}}', 'Oʻtkir Rahimov');
    const form = await edit(panel, label, en.people.students.uidTitle);
    fireEvent.change(within(form).getByLabelText(en.people.students.uid), {
      target: { value: '2606078' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Typed wrong' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    expect(await within(form).findByText(en.people.students.uidReleased)).toBeDefined();
  });

  // Task 11.10 (`04`: "until then the student has no UID, and lists show —"; "says so on the
  // record"): "—" with what the record waits for; no correction until the set is full.
  it.each([
    ['contract', false],
    ['class', false],
    ['not_active', false],
    ['set_full', true],
  ] as const)(
    'shows a student with no UID as "—" waiting for %s, the correction offered: %s',
    async (waiting, offered) => {
      const none = { ...OTKIR, uid: null };
      const detail = detailOf(none, { canEdit: true, uidWaiting: waiting });
      openOne('academic_vice_principal', none, detail, {
        [`GET /api/people/students/${OTKIR.id}`]: () => json(detail),
      });
      renderApp(`${PATH}?open=${OTKIR.id}`);
      const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
      await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
      const term = await within(panel).findByText(en.people.students.uid, { selector: 'dt' });
      expect(term.nextElementSibling?.textContent).toBe(
        `— · ${en.people.students.uidWaiting[waiting]}`,
      );
      expect(panelActionNames(panel).includes(en.people.students.uidTitle)).toBe(offered);
      // The list shows "—" in the UID column.
      const cells = [...document.querySelectorAll('tbody tr td')].map((cell) => cell.textContent);
      expect(cells).toContain('—');
    },
  );

  it('corrects a UID to letters at once, without its spaces and with no question about a set (task 9.4c)', async () => {
    let detail = detailOf(OTKIR, { canEdit: true });
    const calls = openOne('academic_vice_principal', OTKIR, detail, {
      [`GET /api/people/students/${OTKIR.id}`]: () => json(detail),
      [`PUT /api/people/students/${OTKIR.id}/uid`]: (body) => {
        detail = { ...detail, uid: (body as { uid: string }).uid, version: detail.version + 1 };
        return json(detail);
      },
    });
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(
      panel,
      en.people.students.uidLabel.replace('{{name}}', 'Oʻtkir Rahimov'),
      en.people.students.uidTitle,
    );
    fireEvent.change(within(form).getByLabelText(en.people.students.uid), {
      target: { value: 'SI 2509077' },
    });
    fireEvent.change(within(form).getByLabelText(en.people.students.reason), {
      target: { value: 'Typed wrong' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await savedInPanel(panel);
    expect(calls.filter((call) => call.route.endsWith('/uid')).map((call) => call.body)).toEqual([
      { uid: 'SI2509077', reason: 'Typed wrong' },
    ]);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  // Issue #39, hand test of 13 October 2026, findings 26 and 29 (task 2.7b-2).
  it('names the two buttons of the dialog apart, keeps the leaving, and draws no "Leave school" form while one is scheduled', async () => {
    const scheduled = detailOf(OTKIR, {
      canArchive: true,
      planned: { status: 'inactive', from: '2026-10-21' },
      version: 2,
      statuses: [
        { status: 'active', from: '2026-09-02', until: '2026-10-21', cause: 'start', reason: null },
        { status: 'inactive', from: '2026-10-21', until: null, cause: 'leaving', reason: 'Moved' },
      ],
    });
    const calls = openOne('academic_vice_principal', OTKIR, scheduled);
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const cancel = await within(panel).findByRole('button', {
      name: en.people.students.cancelLeaving,
    });
    expect(within(panel).queryByRole('form', { name: en.people.students.leaveTitle })).toBeNull();

    fireEvent.click(cancel);
    const dialog = await screen.findByRole('alertdialog', {
      name: en.people.students.cancelConfirmTitle,
    });
    expect(
      within(dialog).getByRole('button', { name: en.people.students.cancelLeaving }),
    ).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.students.keepLeaving }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(calls.some((call) => call.route.endsWith('/leaving/cancel'))).toBe(false);
    // Nothing was saved, so nothing says so (spec review of the build).
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(panelActions(panel)?.textContent).not.toContain(en.form.saved);
  });

  it.each([
    ['super_admin', true],
    ['academic_vice_principal', false],
  ] as const)(
    'offers "Restore this student" for a graduated holder to a %s: %s',
    async (role, offered) => {
      fakeApi({
        'GET /api/auth/session': () => json(sessionAs(role)),
        'GET /api/people/students': () =>
          json({
            students: [OTKIR, GRADUATED],
            canArchive: true,
            exportGroups: [],
            readsFinancial: false,
            today: '2026-10-10',
          }),
        'POST /api/people/students/check': () => json({ sameNameAndBirth: [], elsewhere: false }),
        'POST /api/people/students': () =>
          Response.json(
            {
              error: {
                code: 'student_value_taken',
                message: 'x',
                requestId: 'r',
                details: [
                  {
                    path: 'documentNumber',
                    code: 'already_exists',
                    message: 'x',
                    recordId: GRADUATED.id,
                  },
                ],
              },
            },
            { status: 409 },
          ),
      });
      // Every status: the list opens on the current students (owner, 28 November 2026).
      renderApp(EVERY_STATUS);
      await waitFor(() => {
        expect(rowsDrawn()).toHaveLength(2);
      });
      fireEvent.click(await screen.findByRole('button', { name: en.people.students.add }));
      const form = await screen.findByRole('form', { name: en.people.students.newTitle });
      const type = (label: string, value: string) => {
        fireEvent.change(within(form).getByLabelText(label), { target: { value } });
      };

      type(en.people.students.lastName, 'Ergasheva');
      type(en.people.students.firstName, 'Nodira');
      type(en.people.students.sex, 'female');
      type(en.people.students.birthDate, '2008-04-04');
      type(en.people.students.grade, '11');
      type(en.people.students.startsOn, '2026-09-02');
      type(en.people.students.documentType, 'passport');
      type(en.people.students.documentNumber, 'AB1234567');
      type(en.people.students.contractNumber, 'SQ-2026/140');
      type(en.people.students.contractSignedOn, '2026-08-20');
      type(en.people.relatives.phone, '+998 90 111 22 33');
      type(en.people.relatives.fullNameField, 'Dilfuza Rahimova');
      type(en.people.relatives.relationship, 'mother');
      fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
      expect(
        await within(form).findByText(
          en.people.students.takenHere.replace('{{student}}', 'Ergasheva Nodira (2607040)'),
        ),
      ).toBeDefined();
      expect(screen.queryByRole('button', { name: en.people.students.restoreThis }) !== null).toBe(
        offered,
      );
    },
  );

  it('is in Russian', async () => {
    openOne(
      'academic_vice_principal',
      LOLA,
      detailOf(LOLA, {
        canArchive: true,
        statuses: [
          {
            status: 'active',
            from: '2026-09-02',
            until: '2026-10-01',
            cause: 'start',
            reason: null,
          },
          {
            status: 'inactive',
            from: '2026-10-01',
            until: null,
            cause: 'leaving',
            reason: 'Переезд',
          },
        ],
      }),
      {},
      'ru',
    );
    renderApp(`${PATH}?open=${LOLA.id}`, 'ru');
    const panel = await screen.findByRole('complementary', { name: 'Lola Karimova' });
    expect(
      await within(panel).findByRole('heading', { name: ru.people.students.statusTitle }),
    ).toBeDefined();
    expect(
      within(panel).getByText(
        ru.people.students.causeReason
          .replace('{{cause}}', ru.people.students.causes.leaving)
          .replace('{{reason}}', 'Переезд'),
      ),
    ).toBeDefined();
    expect(await panelAction(panel, ru.people.students.returnTitle)).toBeDefined();
    expect(
      await edit(panel, ru.people.students.returnTitle, ru.people.students.returnTitle),
    ).toBeDefined();
  });
});

// Task 2.4b-2, pull request #70: the export by groups of readers, the consent
// list (answer 23) and the photo column.
describe('the export of the student list', () => {
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  function openExport(
    exportGroups: string[],
    written: (columns: string[]) => string[] = (columns) => columns,
  ) {
    class FileUrl extends URL {
      static override createObjectURL = (): string => 'blob:file';
      static override revokeObjectURL = (): void => undefined;
    }
    vi.stubGlobal('URL', FileUrl);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    return fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/people/students': () =>
        json({
          students: [OTKIR, ZARINA],
          canArchive: false,
          exportGroups,
          readsFinancial: exportGroups.includes('financial'),
          today: '2026-10-10',
        }),
      'POST /api/people/students/export': (body) =>
        new Response(new Blob(['PK']), {
          status: 200,
          headers: {
            'Content-Type': XLSX,
            'X-Export-Columns': written((body as { columns: string[] }).columns).join(','),
          },
        }),
    });
  }

  const sentColumns = (calls: ReturnType<typeof fakeApi>) =>
    (
      calls.filter((call) => call.route === 'POST /api/people/students/export').at(-1)?.body as
        { columns: string[] } | undefined
    )?.columns;

  const exported = async (calls: ReturnType<typeof fakeApi>, count: number) => {
    fireEvent.click(screen.getByRole('button', { name: en.list.export }));
    await waitFor(() => {
      expect(
        calls.filter((call) => call.route === 'POST /api/people/students/export'),
      ).toHaveLength(count);
    });
  };

  it('sends the columns of the list, never the photo; the headings are the file’s', async () => {
    const calls = openExport(['basic', 'contact', 'identity', 'financial']);
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    const exportedHeadings = [...document.querySelectorAll('thead th')]
      .filter((cell) => cell.querySelector('input') === null)
      .map((cell) => cell.textContent ?? '')
      .filter(
        (text) =>
          // Task 3.1b: the Tutor joined the file; task 3.2b the groups (decision 2 of #92).
          text !== en.people.staff.photo.column,
      );
    expect(exportedHeadings).toEqual(
      STUDENT_LIST_EXPORT_COLUMNS.map((key) => EXPORT_TEXTS.en.students.columns[key]),
    );
    await exported(calls, 1);
    expect(sentColumns(calls)).toEqual([...STUDENT_LIST_EXPORT_COLUMNS]);
    vi.restoreAllMocks();
  });

  it('adds the columns of a group chosen under "Also export", in the order of the file', async () => {
    const calls = openExport(['basic', 'contact', 'identity', 'financial']);
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: en.list.exportAlso }));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitemcheckbox')
        .map((item) => item.textContent),
    ).toEqual([
      en.people.students.exportGroups.basic,
      en.people.students.exportGroups.contact,
      en.people.students.exportGroups.identity,
      en.people.students.exportGroups.financial,
    ]);
    fireEvent.click(
      within(menu).getByRole('menuitemcheckbox', { name: en.people.students.exportGroups.contact }),
    );
    fireEvent.click(
      within(menu).getByRole('menuitemcheckbox', {
        name: en.people.students.exportGroups.identity,
      }),
    );
    fireEvent.keyDown(menu, { key: 'Escape' });
    await exported(calls, 1);
    expect(sentColumns(calls)).toEqual([
      ...STUDENT_LIST_EXPORT_COLUMNS,
      'phone',
      'email',
      // Task 2.5b-2: the relatives come with the Contact group.
      'mainContactName',
      'mainContactRelationship',
      'mainContactPhone',
      'mainContactExtraPhones',
      'otherRelatives',
      'birthDate',
      'documentType',
      'documentNumber',
      'jshshir',
      'address',
      'region',
    ]);
    // Every column of the file is in one of the groups or the list (the shared order).
    expect(STUDENT_EXPORT_COLUMNS).toEqual(expect.arrayContaining(sentColumns(calls) ?? []));
    vi.restoreAllMocks();
  });

  // Task 11.60: the school accommodation is a Basic column of the file (edge/people-roles-accounts L49).
  it('adds the school accommodation with the Basic group under "Also export"', async () => {
    const calls = openExport(['basic']);
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: en.list.exportAlso }));
    const menu = await screen.findByRole('menu');
    fireEvent.click(
      within(menu).getByRole('menuitemcheckbox', { name: en.people.students.exportGroups.basic }),
    );
    fireEvent.keyDown(menu, { key: 'Escape' });
    await exported(calls, 1);
    expect(sentColumns(calls)).toEqual([
      ...STUDENT_LIST_EXPORT_COLUMNS,
      'paternalName',
      'sex',
      'grade',
      'startsOn',
      'schoolAccommodation',
    ]);
    vi.restoreAllMocks();
  });

  it('offers the Principal only the groups the server names, and names a column left out in words', async () => {
    const calls = openExport(['basic', 'financial'], (columns) =>
      columns.filter((column) => column !== 'consentSignedOn'),
    );
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: en.list.exportAlso }));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitemcheckbox')
        .map((item) => item.textContent),
    ).toEqual([en.people.students.exportGroups.basic, en.people.students.exportGroups.financial]);
    fireEvent.click(
      within(menu).getByRole('menuitemcheckbox', {
        name: en.people.students.exportGroups.financial,
      }),
    );
    fireEvent.keyDown(menu, { key: 'Escape' });
    await exported(calls, 1);
    const status = await screen.findByText(
      en.list.exportColumnsLeftOut.replace('{{columns}}', en.people.students.consentSignedOn),
    );
    expect(status.textContent).not.toContain('consentSignedOn');
    vi.restoreAllMocks();
  });

  // Task 3.6a: the Tutor's file holds Contact and the score (L136, L50).
  it('offers a Tutor the groups the server names, the diagnostic score in words', async () => {
    openExport(['basic', 'contact', 'diagnostic']);
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: en.list.exportAlso }));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitemcheckbox')
        .map((item) => item.textContent),
    ).toEqual([
      en.people.students.exportGroups.basic,
      en.people.students.exportGroups.contact,
      en.people.students.exportGroups.diagnostic,
    ]);
    vi.restoreAllMocks();
  });

  it('draws no Export button for a reader the server gives no group', async () => {
    openList('spiritual_vice_principal');
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    expect(screen.queryByRole('button', { name: en.list.export })).toBeNull();
    expect(screen.queryByRole('button', { name: en.list.exportAlso })).toBeNull();
  });
});

describe('the consent list', () => {
  const WITHOUT: StudentListItem = { ...OTKIR, consentMissing: true };
  const SIGNED: StudentListItem = { ...ZARINA, consentMissing: false, status: 'active' };

  function openConsent(
    readsFinancial: boolean,
    students: StudentListItem[],
    language: 'en' | 'ru',
  ) {
    return fakeApi({
      'GET /api/auth/session': () => json(sessionAs('principal', language)),
      'GET /api/people/students': () =>
        json({
          students,
          canArchive: false,
          exportGroups: readsFinancial ? ['basic', 'financial'] : [],
          readsFinancial,
          today: '2026-10-10',
        }),
    });
  }

  it('asks the server for the active students without consent, for a Financial reader', async () => {
    const calls = openConsent(true, [WITHOUT, SIGNED], 'en');
    renderApp(`${PATH}?f=${encodeURIComponent(JSON.stringify({ consent: 'missing' }))}`);
    await waitFor(() => {
      expect(calls.some((call) => call.query === '?consent=missing')).toBe(true);
    });
    await waitFor(() => {
      expect(rowsDrawn().map((row) => row[2])).toEqual(['Rahimov Oʻtkir']);
    });
    expect(listFilter(en.people.students.consent)).toBeTruthy();
  });

  it('offers the filter in Russian, also on an empty list', async () => {
    openConsent(true, [], 'ru');
    renderApp(PATH, 'ru');
    const filter = await waitFor(() => listFilter(ru.people.students.consent));
    expect(
      within(filter).getByRole('option', { name: ru.people.students.activeNoConsent }),
    ).toBeTruthy();
  });

  it('offers no consent filter, and asks for no consent list, without the Financial group', async () => {
    const calls = openConsent(false, [OTKIR, ZARINA], 'en');
    renderApp(`${PATH}?f=${encodeURIComponent(JSON.stringify({ consent: 'missing' }))}`);
    await screen.findByRole('heading', { name: en.people.students.title });
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'GET /api/people/students')).toBe(true);
    });
    expect(screen.queryByLabelText(en.people.students.consent, { selector: 'select' })).toBeNull();
    expect(calls.some((call) => (call.query ?? '').includes('consent'))).toBe(false);
  });
});

describe('student photos', () => {
  const PHOTO_ID = uid(61);
  const PIXEL = Uint8Array.from(
    atob(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==',
    ),
    (char) => char.charCodeAt(0),
  );

  const photoCell = (name: string) =>
    [...document.querySelectorAll('tbody tr')]
      .find((row) => row.textContent.includes(name))
      ?.querySelectorAll('td')[1];

  it('shows the photo in the list, and the initials where there is none', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/people/students': () =>
        json({
          students: [{ ...OTKIR, photoId: PHOTO_ID }, ZARINA],
          canArchive: true,
          exportGroups: [],
          readsFinancial: false,
          today: '2026-10-10',
        }),
      [`GET /api/people/students/${OTKIR.id}/photo`]: () =>
        new Response(new Blob([PIXEL], { type: 'image/png' }), {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        }),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(photoCell('Rahimov Oʻtkir')?.querySelector('img')?.getAttribute('src')).toMatch(
        /^data:image\/png;base64,/,
      );
    });
    expect(photoCell('Saidova Zarina')?.querySelector('img')).toBeNull();
    expect(photoCell('Saidova Zarina')?.textContent).toBe('ZS');
    expect(calls.filter((call) => call.route.endsWith('/photo')).map((call) => call.route)).toEqual(
      [`GET /api/people/students/${OTKIR.id}/photo`],
    );
  });

  it('offers to add a photo in the panel to an editor', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    expect(within(panel).getByRole('button', { name: en.people.staff.photo.add })).toBeTruthy();
  });

  it('gives a reader who may not edit no photo buttons', async () => {
    openList('principal', {}, 'en', { canEdit: false });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('region', { name: en.people.staff.photo.title });
    expect(within(panel).queryByRole('button', { name: en.people.staff.photo.add })).toBeNull();
  });
});

// Task 2.6a, pull request #75: "History" opens the Audit log about the
// student, for the readers of the log only.
describe('the History link of a student', () => {
  it('opens the log about the student for the Academic Vice Principal', async () => {
    openList('academic_vice_principal');
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const link = await within(panel).findByRole('link', { name: en.audit.history });
    expect(link.getAttribute('href')).toBe(`/audit?person=student%3A${OTKIR.id}`);
  });

  it('is not shown to a role that does not read the log', async () => {
    openList('spiritual_vice_principal');
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('region', { name: en.people.staff.photo.title });
    expect(within(panel).queryByRole('link', { name: en.audit.history })).toBeNull();
  });
});

// Task 2.6b, pull request #76: "Personal data report" on the panel, for the
// Super Admin only (decision 3).
describe('the personal data report link of a student', () => {
  it('opens the report of the student for the Super Admin', async () => {
    openList('super_admin');
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const link = await within(panel).findByRole('link', { name: en.people.report.link });
    expect(link.getAttribute('href')).toBe(`/people/report/student/${OTKIR.id}`);
  });

  it.each(['principal', 'academic_vice_principal'] as const)('is not shown to %s', async (role) => {
    openList(role);
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('link', { name: en.audit.history });
    expect(within(panel).queryByRole('link', { name: en.people.report.link })).toBeNull();
  });
});

// Task 3.1b, pull request #89: the class of a student in the list, its
// filters, "Put into a class" of ticked rows (decisions 5 and 9), the class
// of a new student (decision 2) and the Academic block of the record.
describe('the classes of the students', () => {
  it('filters by a class the rows name, by "No class" and by language', async () => {
    openList('principal');
    const shown = async (filters: Record<string, string>) => {
      cleanup();
      renderApp(`${PATH}?f=${encodeURIComponent(JSON.stringify(filters))}`);
      await screen.findByRole('heading', { name: en.people.students.title });
      await new Promise((resolve) => setTimeout(resolve, 50));
      return rowsDrawn().map((row) => row[2]);
    };
    await waitFor(async () => {
      expect(await shown({ class: uid(51) })).toEqual(['Saidova Zarina']);
    });
    expect(await shown({ language: 'uz' })).toEqual(['Rahimov Oʻtkir']);
    renderApp(PATH);
    const select = await screen.findByLabelText(en.people.students.class, { selector: 'select' });
    expect([...select.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
      en.list.all,
      '7 Oxford',
      '8 Princeton',
      en.people.students.noClass,
    ]);
  });

  it('puts the ticked students into a class of their grade from a date', async () => {
    const calls = openList('academic_vice_principal', {
      [`POST /api/classes/${uid(50)}/members`]: () =>
        json(
          {
            members: [],
            freeToday: 23,
            freeLeast: 23,
            today: '2026-10-10',
            // Task 3.2c: the student was placed into two groups automatically.
            groupsPlaced: [
              { studentId: OTKIR.id, groupId: uid(70), subjectId: uid(71) },
              { studentId: OTKIR.id, groupId: uid(72), subjectId: uid(73) },
            ],
          },
          201,
        ),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    const [first] = screen.getAllByRole('checkbox').slice(1);
    fireEvent.click(first as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: en.classes.putIntoClass }));
    const title = en.classes.placeTitle_one.replace('{{n}}', '1');
    const form = await within(await screen.findByRole('complementary', { name: title })).findByRole(
      'form',
      { name: title },
    );
    const choice = within(form).getByLabelText<HTMLSelectElement>(en.classes.name);
    // Classes of the grade ticked, active: not 8 Princeton, not the archived Yale.
    expect([...choice.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
      en.classes.chooseClass,
      '7 Oxford · 2026–2027',
    ]);
    fireEvent.change(choice, { target: { value: uid(50) } });
    // Decision 6: the latest of today, the year's start and the students' start dates.
    expect(within(form).getByLabelText<HTMLInputElement>(en.classes.from).value).toBe('2026-10-10');
    fireEvent.change(within(form).getByLabelText(en.classes.from), {
      target: { value: '2026-10-12' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    expect(await screen.findByText(en.classes.placed_one.replace('{{n}}', '1'))).toBeDefined();
    // One student, counted once however many groups (task 3.2c, decision 10).
    const notice = await screen.findByText(
      (_, element) =>
        element?.getAttribute('role') === 'status' &&
        (element.textContent ?? '').startsWith(en.classes.groupsPlaced_one.replace('{{n}}', '1')),
    );
    expect(
      within(notice).getByRole('link', { name: en.classes.reviewGroups }).getAttribute('href'),
    ).toBe('/groups');
    expect(
      calls.find((call) => call.route === `POST /api/classes/${uid(50)}/members`)?.body,
    ).toEqual({ students: [{ id: OTKIR.id, version: OTKIR.version }], from: '2026-10-12' });
  });

  it('asks for students of one grade', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    for (const box of screen.getAllByRole('checkbox').slice(1)) {
      fireEvent.click(box);
    }
    fireEvent.click(await screen.findByRole('button', { name: en.classes.putIntoClass }));
    const title = en.classes.placeTitle_other.replace('{{n}}', '2');
    const panel = await screen.findByRole('complementary', { name: title });
    expect(await within(panel).findByText(en.classes.oneGradeOnly)).toBeDefined();
  });

  it('shows the Academic block: the class, its Tutor and its main classroom, in Russian too', async () => {
    for (const language of ['en', 'ru'] as const) {
      cleanup();
      openList('principal', {}, language, { mainRoom: '204' });
      renderApp(PATH, language);
      fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
      const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
      const texts = language === 'en' ? en : ru;
      const block = (
        await within(panel).findByRole('heading', { name: texts.people.students.academic })
      ).closest('section');
      expect(block).not.toBeNull();
      const terms = [...(block?.querySelectorAll('dl > div') ?? [])].map((row) => [
        row.querySelector('dt')?.textContent,
        row.querySelector('dd')?.textContent,
      ]);
      expect(terms).toEqual([
        [texts.people.students.class, '7 Oxford'],
        // Task 3.2b: the groups of the student, none here.
        [texts.people.students.groups, '—'],
        [texts.people.students.tutor, 'Tursunova Dilnoza'],
        [texts.people.students.mainRoom, '204'],
      ]);
    }
  });
});

// Task 3.1c, pull request #90: the Tutor reads the whole list and opens the
// rows the server marks (`opens`, decision 8); the export of a Tutor names
// the rows the server left out (decision 5).
describe('the student list of a Tutor', () => {
  it('opens only the rows the server marks, in the table', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/people/students': () =>
        json({
          students: [OTKIR, { ...ZARINA, opens: false }],
          canArchive: false,
          exportGroups: ['basic'],
          readsFinancial: false,
          today: '2026-10-10',
        }),
      [`GET /api/people/students/${OTKIR.id}`]: () => json(detailOf(OTKIR)),
      [`GET /api/people/students/${OTKIR.id}/relatives`]: () => json(MOTHER),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    expect(document.querySelector(`[data-open-row="${ZARINA.id}"]`)).toBeNull();
    const open = document.querySelector<HTMLButtonElement>(`[data-open-row="${OTKIR.id}"]`);
    expect(open).not.toBeNull();
    open?.click();
    expect(await screen.findByRole('complementary')).toBeDefined();
  });

  it('says how many rows the server left out of the file', async () => {
    class FileUrl extends URL {
      static override createObjectURL = (): string => 'blob:file';
      static override revokeObjectURL = (): void => undefined;
    }
    vi.stubGlobal('URL', FileUrl);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('tutor')),
      'GET /api/people/students': () =>
        json({
          students: [OTKIR, { ...ZARINA, opens: false }],
          canArchive: false,
          exportGroups: ['basic'],
          readsFinancial: false,
          today: '2026-10-10',
        }),
      'POST /api/people/students/export': (body) =>
        new Response(new Blob(['PK']), {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'X-Export-Columns': (body as { columns: string[] }).columns.join(','),
            'X-Export-Rows-Left-Out': '1',
          },
        }),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: en.list.export }));
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'POST /api/people/students/export')).toBe(true);
    });
    expect(
      await screen.findByText('1 row is not in the file, because it is outside your classes.'),
    ).toBeDefined();
    vi.restoreAllMocks();
  });
});

// Task 3.3b, pull request #96: the class of a return and of a graduate
// restore (04, Movements: "is placed in a class from the return date"; edge:
// "restores the student to active with a class and a reason").
describe('the class of a return and of a restore', () => {
  const OXFORD_LEFT = {
    id: uid(50),
    grade: 7,
    name: 'Oxford',
    language: 'uz' as const,
    from: '2026-09-02',
    until: '2026-10-01',
  };
  const inactive = (fields: Partial<StudentDetail> = {}) =>
    detailOf(LOLA, {
      canArchive: true,
      statuses: [
        { status: 'active', from: '2026-09-02', until: '2026-10-01', cause: 'start', reason: null },
        { status: 'inactive', from: '2026-10-01', until: null, cause: 'leaving', reason: 'Moved' },
      ],
      classLeft: OXFORD_LEFT,
      ...fields,
    });
  const CLASSES_OF_TWO = [
    ...CLASSES,
    // A second class of grade 7, in Russian.
    schoolClass(53, { name: 'Harvard', language: 'ru' }),
  ];

  function openReturn(
    extra: Record<string, (body: unknown) => Response> = {},
    detail: StudentDetail = inactive(),
    language: 'en' | 'ru' = 'en',
  ) {
    return fakeApi({
      ...CLASS_CHOICE,
      'GET /api/classes': () => json({ classes: CLASSES_OF_TWO }),
      [`GET /api/classes/${uid(53)}/members`]: () =>
        json({ members: [], freeToday: 1, freeLeast: 0, today: '2026-10-10' }),
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal', language)),
      'GET /api/people/students': () =>
        json({
          students: [LOLA],
          canArchive: true,
          exportGroups: [],
          readsFinancial: false,
          today: '2026-10-10',
        }),
      [`GET /api/people/students/${LOLA.id}`]: () => json(detail),
      ...extra,
    });
  }

  async function returnForm(language: 'en' | 'ru' = 'en') {
    const texts = language === 'en' ? en : ru;
    renderApp(`${PATH}?open=${LOLA.id}`, language);
    const panel = await screen.findByRole('complementary', { name: 'Lola Karimova' });
    await within(panel).findByRole('heading', { name: texts.people.students.statusTitle });
    const form = await edit(
      panel,
      texts.people.students.returnTitle,
      texts.people.students.returnTitle,
    );
    const field = (label: string) => within(form).getByLabelText<HTMLSelectElement>(label);
    const type = (label: string, value: string) => {
      fireEvent.change(field(label), { target: { value } });
    };
    return { panel, form, field, type };
  }

  /** The options of a select, by their text, without the "choose" line. */
  const optionsOf = (select: HTMLSelectElement) =>
    [...select.options].filter((one) => one.value !== '').map((one) => one.textContent);

  it('offers only the active classes of the chosen grade, the class left first, and clears a class that no longer fits', async () => {
    openReturn();
    const { form, field, type } = await returnForm();
    type(en.people.students.returnFrom, '2026-10-05');
    await waitFor(() => {
      expect(field(en.people.students.class).value).toBe(uid(50));
    });
    // 7 Oxford and 7 Harvard; not the archived 7 Yale, not 8 Princeton.
    expect(optionsOf(field(en.people.students.class))).toEqual(['7 Harvard', '7 Oxford']);
    expect(await within(form).findByText(en.classes.freeLeast.replace('{{n}}', '2'))).toBeDefined();
    type(en.people.students.class, uid(53));
    type(en.people.students.grade, '8');
    await waitFor(() => {
      expect(field(en.people.students.class).value).toBe('');
    });
    expect(optionsOf(field(en.people.students.class))).toEqual(['8 Princeton']);
  });

  it('switches the field off with its line when no class is in a year on the date', async () => {
    openReturn();
    const { form, field, type } = await returnForm();
    type(en.people.students.returnFrom, '2026-08-20');
    await waitFor(() => {
      expect(field(en.people.students.class).disabled).toBe(true);
    });
    expect(within(form).getByText(en.people.students.returnNoClass)).toBeDefined();
  });

  it('asks to confirm another language than the class left, naming both, then sends the confirmation', async () => {
    const bodies: unknown[] = [];
    openReturn({
      [`POST /api/people/students/${LOLA.id}/return`]: (body) => {
        bodies.push(body);
        return bodies.length === 1
          ? json(
              {
                error: {
                  code: 'return_language_differs',
                  message: 'Differs.',
                  requestId: 'r',
                  details: [{ path: 'classId', code: 'return_language_differs', message: 'x' }],
                },
              },
              409,
            )
          : json(detailOf({ ...LOLA, status: 'active', version: 4 }, { canArchive: true }));
      },
    });
    const { form, type } = await returnForm();
    type(en.people.students.returnFrom, '2026-10-05');
    await within(form).findByRole('option', { name: '7 Harvard' });
    type(en.people.students.class, uid(53));
    type(en.people.students.contractNumber, 'SQ-2026/130');
    type(en.people.students.contractSignedOn, '2026-10-05');
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(
      within(
        await screen.findByRole('alertdialog', { name: en.people.students.returnConfirmTitle }),
      ).getByRole('button', { name: en.people.students.returnTitle }),
    );
    const asked = await screen.findByRole('alertdialog', {
      name: en.people.students.returnLanguageTitle,
    });
    expect(within(asked).getByText('7 Oxford')).toBeDefined();
    expect(within(asked).getByText('7 Harvard')).toBeDefined();
    fireEvent.click(within(asked).getByRole('button', { name: en.people.students.returnTitle }));
    await waitFor(() => {
      expect(bodies).toHaveLength(2);
    });
    expect(bodies[0]).not.toHaveProperty('confirmLanguage');
    expect(bodies[1]).toMatchObject({ classId: uid(53), confirmLanguage: true });
  });

  it('sends nothing more and keeps the form when the language question is declined', async () => {
    const bodies: unknown[] = [];
    openReturn({
      [`POST /api/people/students/${LOLA.id}/return`]: (body) => {
        bodies.push(body);
        return json(
          {
            error: {
              code: 'return_language_differs',
              message: 'Differs.',
              requestId: 'r',
              details: [{ path: 'classId', code: 'return_language_differs', message: 'x' }],
            },
          },
          409,
        );
      },
    });
    const { form, type } = await returnForm();
    type(en.people.students.returnFrom, '2026-10-05');
    await within(form).findByRole('option', { name: '7 Harvard' });
    type(en.people.students.class, uid(53));
    type(en.people.students.contractNumber, 'SQ-2026/133');
    type(en.people.students.contractSignedOn, '2026-10-05');
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(
      within(
        await screen.findByRole('alertdialog', { name: en.people.students.returnConfirmTitle }),
      ).getByRole('button', { name: en.people.students.returnTitle }),
    );
    const asked = await screen.findByRole('alertdialog', {
      name: en.people.students.returnLanguageTitle,
    });
    fireEvent.click(within(asked).getByRole('button', { name: en.confirm.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(bodies).toHaveLength(1);
    expect(within(form).getByRole('button', { name: en.form.save })).toBeDefined();
    expect(form.isConnected).toBe(true);
  });

  it('shows a full class on the class field', async () => {
    openReturn({
      [`POST /api/people/students/${LOLA.id}/return`]: () =>
        json(
          {
            error: {
              code: 'class_full',
              message: 'Full.',
              requestId: 'r',
              details: [{ path: 'classId', code: 'class_full', message: 'x', freeSeats: 0 }],
            },
          },
          409,
        ),
    });
    const { form, field, type } = await returnForm();
    type(en.people.students.returnFrom, '2026-10-05');
    await waitFor(() => {
      expect(field(en.people.students.class).value).toBe(uid(50));
    });
    type(en.people.students.contractNumber, 'SQ-2026/131');
    type(en.people.students.contractSignedOn, '2026-10-05');
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(
      within(
        await screen.findByRole('alertdialog', { name: en.people.students.returnConfirmTitle }),
      ).getByRole('button', { name: en.people.students.returnTitle }),
    );
    await waitFor(() => {
      expect(field(en.people.students.class).getAttribute('aria-invalid')).toBe('true');
    });
    const described = field(en.people.students.class).getAttribute('aria-describedby') ?? '';
    expect(
      described
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' '),
    ).toContain(en.errors.class_full);
  });

  it('says how many groups the return placed for review', async () => {
    openReturn({
      [`POST /api/people/students/${LOLA.id}/return`]: () =>
        json({
          ...detailOf({ ...LOLA, status: 'active', version: 4 }, { canArchive: true }),
          groupsPlaced: [{ studentId: LOLA.id, groupId: uid(70), subjectId: uid(71) }],
        }),
    });
    const { panel, form, field, type } = await returnForm();
    type(en.people.students.returnFrom, '2026-10-05');
    await waitFor(() => {
      expect(field(en.people.students.class).value).toBe(uid(50));
    });
    type(en.people.students.contractNumber, 'SQ-2026/132');
    type(en.people.students.contractSignedOn, '2026-10-05');
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(
      within(
        await screen.findByRole('alertdialog', { name: en.people.students.returnConfirmTitle }),
      ).getByRole('button', { name: en.people.students.returnTitle }),
    );
    const notice = await within(panel).findByRole('status', {
      name: (_name, element) => element.textContent?.includes(en.classes.reviewGroups) === true,
    });
    expect(notice.textContent).toContain(en.classes.groupsPlaced_one.replace('{{n}}', '1'));
  });

  it('offers every grade to the restore, with the line that the student takes its grade', async () => {
    fakeApi({
      ...CLASS_CHOICE,
      'GET /api/auth/session': () => json(sessionAs('super_admin')),
      'GET /api/people/students': () =>
        json({
          students: [LOLA],
          canArchive: true,
          exportGroups: [],
          readsFinancial: false,
          today: '2026-10-10',
        }),
      [`GET /api/people/students/${LOLA.id}`]: () =>
        json(
          detailOf(
            { ...LOLA, status: 'graduated' },
            {
              canRestoreGraduated: true,
              statuses: [
                {
                  status: 'active',
                  from: '2026-09-02',
                  until: '2026-10-01',
                  cause: 'start',
                  reason: null,
                },
                {
                  status: 'graduated',
                  from: '2026-10-01',
                  until: null,
                  cause: 'graduation',
                  reason: null,
                },
              ],
            },
          ),
        ),
    });
    renderApp(`${PATH}?open=${LOLA.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Lola Karimova' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    const form = await edit(
      panel,
      en.people.students.restoreTitle,
      en.people.students.restoreTitle,
    );
    const select = within(form).getByLabelText<HTMLSelectElement>(en.people.students.class);
    await waitFor(() => {
      expect(optionsOf(select)).toEqual(['7 Oxford', '8 Princeton']);
    });
    expect(within(form).getByText(en.people.students.restoreClassNote)).toBeDefined();
  });

  it('says in Russian that no class is in a year on the date', async () => {
    openReturn({}, inactive(), 'ru');
    const { form, field, type } = await returnForm('ru');
    type(ru.people.students.returnFrom, '2026-08-20');
    await waitFor(() => {
      expect(field(ru.people.students.class).disabled).toBe(true);
    });
    expect(within(form).getByText(ru.people.students.returnNoClass)).toBeDefined();
  });
});

// Issue #105, H3: a scheduled leaving reads in the future until its first
// inactive day (`04`, Movements: "taken out of classes and groups from that
// date"); the line names the last day, the day before the stored `from`.
describe('a scheduled leaving', () => {
  const statuses = [
    { status: 'active', from: '2026-09-02', until: '2026-10-21', cause: 'start', reason: null },
    {
      status: 'inactive',
      from: '2026-10-21',
      until: null,
      cause: 'leaving',
      reason: 'Oila boshqa shaharga koʻchdi',
    },
  ] as const;
  const history = {
    lines: [
      { kind: 'status', status: 'inactive', cause: 'leaving', from: '2026-10-21', until: null },
    ],
  };

  it.each([
    ['en', '2026-10-20', true],
    ['en', '2026-10-21', false],
    ['ru', '2026-10-20', true],
    ['uz', '2026-10-10', true],
  ] as const)(
    'reads in %s on %s as ahead: %s, on the record and on the History tab',
    async (language, today, ahead) => {
      const texts = { en, ru, uz }[language];
      fakeApi({
        'GET /api/auth/session': () => json({ ...sessionAs('academic_vice_principal'), language }),
        'GET /api/people/students': () =>
          json({
            students: [OTKIR],
            canArchive: false,
            exportGroups: [],
            readsFinancial: false,
            today,
          }),
        [`GET /api/people/students/${OTKIR.id}`]: () =>
          json(detailOf(OTKIR, { statuses: [...statuses], readsHistory: true, today })),
        [`GET /api/people/students/${OTKIR.id}/history`]: () => json({ ...history, today }),
      });
      renderApp(`${PATH}?open=${OTKIR.id}`, language);
      const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
      const cause = ahead
        ? texts.people.students.plannedCauses.leaving.replace(
            '{{lastDay}}',
            schoolDateText('2026-10-20', language),
          )
        : texts.people.students.causes.leaving;
      expect(
        await within(panel).findByText(`${cause}: Oila boshqa shaharga koʻchdi`),
      ).toBeDefined();
      fireEvent.click(
        within(panel).getByRole('radio', { name: texts.people.students.tabs.history }),
      );
      const lines = await within(panel).findByRole('region', {
        name: texts.people.students.moves.historyLabel,
      });
      await waitFor(() => {
        expect(lines.querySelector('li')?.textContent).toContain(
          `${texts.people.students.statuses.inactive} · ${cause}`,
        );
      });
    },
  );
});

// Issue #105, H13: an active student whose start date is ahead reads
// "From <date>" until that day, in the list and on the record; the status
// filter still counts the student as active.
describe('a student who starts later', () => {
  const LATER: StudentListItem = { ...OTKIR, startsOn: '2026-10-19' };

  it.each([
    ['2026-10-18', true],
    ['2026-10-19', false],
  ] as const)('reads on %s as starting later: %s', async (today, later) => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/people/students': () =>
        json({
          students: [LATER],
          canArchive: false,
          exportGroups: [],
          readsFinancial: false,
          today,
        }),
      [`GET /api/people/students/${LATER.id}`]: () => json(detailOf(LATER, { today })),
    });
    renderApp(`${PATH}?f.status=active`);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(1);
    });
    const shown = later
      ? en.people.students.startsFrom.replace('{{date}}', schoolDateText('2026-10-19', 'en'))
      : en.people.students.statuses.active;
    expect(rowsDrawn()[0]?.at(-1)).toBe(shown);
    fireEvent.click(screen.getByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const status = (await within(panel).findByText(en.people.students.status, { selector: 'dt' }))
      .nextElementSibling;
    expect(status?.textContent).toBe(shown);
  });

  it('keeps "Starts later" for a student with no status row', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    expect(
      rowsDrawn()
        .find((row) => row.some((cell) => cell.includes('Saidova')))
        ?.at(-1),
    ).toBe(en.people.students.notStarted);
  });
});

// Issue #105, H18: the Class filter offers every active class of the branch
// and year, an empty one too; the rows' classes while the list fails.
describe('the Class filter', () => {
  const options = async () => {
    const select = await screen.findByLabelText(en.people.students.class, { selector: 'select' });
    return [...select.querySelectorAll('option')].map((option) => option.textContent);
  };

  it('offers an empty class, never an archived one or one of a closed year', async () => {
    openList('principal', {
      'GET /api/classes': () =>
        json({
          classes: [
            ...CLASSES,
            schoolClass(53, { name: 'Harvard', students: 0 }),
            schoolClass(54, { name: 'Cambridge', yearStatus: 'closed' }),
          ],
        }),
    });
    renderApp(`${PATH}?f=${encodeURIComponent(JSON.stringify({ class: uid(53) }))}`);
    await waitFor(async () => {
      expect(await options()).toEqual([
        en.list.all,
        '7 Harvard',
        '7 Oxford',
        '8 Princeton',
        en.people.students.noClass,
      ]);
    });
    expect(
      screen.getByLabelText<HTMLSelectElement>(en.people.students.class, { selector: 'select' })
        .value,
    ).toBe(uid(53));
    expect(await screen.findByText(en.list.noMatch)).toBeDefined();
    expect(rowsDrawn()).toEqual([]);
  });

  it('keeps the classes of the rows when the class list fails, says so and reads it again', async () => {
    let failing = true;
    const calls = openList('principal', {
      'GET /api/classes': () =>
        failing
          ? refusal('internal_error', 500)
          : json({ classes: [...CLASSES, schoolClass(53, { name: 'Harvard', students: 0 })] }),
    });
    renderApp(PATH);
    const line = await screen.findByText(en.people.students.classesNotRead);
    expect(await options()).toEqual([
      en.list.all,
      '7 Oxford',
      '8 Princeton',
      en.people.students.noClass,
    ]);
    failing = false;
    const before = calls.filter((call) => call.route === 'GET /api/classes').length;
    fireEvent.click(within(line).getByRole('button', { name: en.problems.retry }));
    await waitFor(async () => {
      expect(await options()).toContain('7 Harvard');
    });
    expect(calls.filter((call) => call.route === 'GET /api/classes').length).toBeGreaterThan(
      before,
    );
    expect(screen.queryByText(en.people.students.classesNotRead)).toBeNull();
  });
});

// Task 9.1: the Results and Attendance tabs of the profile (`04`, Profile tabs; `08`, Student
// results: "Clicking a figure opens the lessons behind it"). The tabs follow the server.
describe('the Results and Attendance tabs', () => {
  const YEAR_ID = uid(60);
  const Q1 = uid(61);
  const SUBJECT = {
    id: uid(62),
    names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
    colour: 'blue' as const,
  };
  const UNIT = { kind: 'class' as const, id: uid(63), name: '7 Oxford' };
  const YEAR = { id: YEAR_ID, startDate: '2026-09-01', endDate: '2027-05-31', status: 'current' };
  const QUARTERS = [
    {
      id: Q1,
      number: 1,
      startDate: '2026-09-01',
      endDate: '2026-10-31',
      notInSystem: false,
      notOfficial: false,
      closed: false,
    },
  ];
  const routes = (
    tabs: { results: boolean; attendance: boolean },
    quarters: typeof QUARTERS = QUARTERS,
  ): Record<string, Handler> => ({
    [`GET /api/results/students/${OTKIR.id}/tabs`]: () => json(tabs),
    [`GET /api/results/students/${OTKIR.id}`]: () =>
      json({
        year: YEAR,
        years: [YEAR],
        quarters,
        subjects: [
          {
            subject: SUBJECT,
            quarters: [
              {
                quarterId: Q1,
                unit: UNIT,
                attendance: 50,
                classwork: 90,
                homework: null,
                ratingExam: null,
                ratingShown: false,
                outcome: {
                  kind: 'number',
                  shown: 77,
                  grade: 4,
                  provisional: true,
                  leftOut: ['homework'],
                  flags: [],
                },
                basedOn: { expected: 3, held: 3 },
                countsFrom: '2026-10-05',
                leftSubjectOn: null,
                atLeaving: null,
                notPlaced: [],
              },
            ],
            year: null,
          },
        ],
      }),
    [`GET /api/results/students/${OTKIR.id}/attendance`]: () =>
      json({
        year: YEAR,
        years: [YEAR],
        quarters: QUARTERS,
        subjects: [
          {
            subject: SUBJECT,
            quarters: [
              {
                quarterId: Q1,
                unit: UNIT,
                attendanceOnly: false,
                average: 50,
                counts: { present: 1, absent: 1, late: 0, skipped: 0, exempt: 0, unmarked: 1 },
              },
            ],
          },
        ],
      }),
    [`GET /api/results/students/${OTKIR.id}/lessons`]: () =>
      json({
        subject: SUBJECT,
        quarter: { id: Q1, number: 1 },
        reading: 'whole',
        lessons: [
          {
            lessonId: uid(64),
            date: '2026-10-12',
            unit: { journalId: uid(65), name: '7 Oxford' },
            mark: 1,
            attendanceValue: 100,
            classworks: [
              {
                workId: uid(66),
                title: 'Fractions',
                code: null,
                position: 1,
                score: 9,
                total: 10,
                percent: 90,
              },
            ],
            homeworks: [],
          },
        ],
        ratingExam: null,
      }),
  });

  const openTab = async (name: string) => {
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const tabs = await within(panel).findByRole('radiogroup');
    fireEvent.click(await within(tabs).findByRole('radio', { name }));
    return panel;
  };

  it('shows the figures the server gives, and opens the lessons behind a result', async () => {
    const calls = openList('principal', routes({ results: true, attendance: true }));
    const panel = await openTab(en.people.students.tabs.results);
    const row = await waitFor(() => {
      const found = panel.querySelector(`tr[data-subject="${SUBJECT.id}"]`);
      if (found === null) throw new Error('No row yet.');
      return found as HTMLElement;
    });
    const cell = (part: string) => row.querySelector(`[data-part="${part}"]`)?.textContent;
    expect(cell('attendance')).toBe('50');
    expect(cell('classwork')).toBe('90');
    expect(cell('homework')).toBe(en.results.none);
    expect(cell('result')).toBe('77');
    expect(cell('grade')).toBe('4');
    expect(row.textContent).toContain(en.results.labels.provisional);
    expect(panel.querySelector('[data-not-official]')).toBeNull();
    expect(row.textContent).toContain(
      en.results.labels.countsFrom.replace('{{date}}', schoolDateText('2026-10-05', 'en')),
    );

    fireEvent.click(
      within(row).getByRole('button', {
        name: en.results.openLessons
          .replace('{{part}}', en.results.parts.result)
          .replace('{{subject}}', 'Mathematics'),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    const lesson = await waitFor(() => {
      const found = dialog.querySelector(`tr[data-lesson="${uid(64)}"]`);
      if (found === null) throw new Error('No lesson yet.');
      return found as HTMLElement;
    });
    expect(lesson.querySelector('[data-part="classwork"]')?.textContent).toBe(
      'Fractions: 9 of 10, 90%',
    );
    expect(lesson.querySelector('[data-part="attendance"]')?.textContent).toBe('1 (counts 100)');
    const asked = calls.find(
      (call) => call.route === `GET /api/results/students/${OTKIR.id}/lessons`,
    );
    expect(asked?.query).toBe(`?subjectId=${SUBJECT.id}&quarterId=${Q1}`);
    // Design review of 17 November 2026 (D3): the dialog has a visible Close.
    fireEvent.click(within(dialog).getByRole('button', { name: en.app.close }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  // Task 9.2b (spec review of the code, must-fix 3; `edge/academic-year`, "Closing the start
  // quarter": "A 'not official' quarter is left out of the year result").
  it('says a start quarter closed not official is left out of the year result', async () => {
    openList(
      'principal',
      routes({ results: true, attendance: true }, [
        { ...QUARTERS[0], notOfficial: true, closed: true },
      ] as typeof QUARTERS),
    );
    const panel = await openTab(en.people.students.tabs.results);
    const line = await waitFor(() => {
      const found = panel.querySelector('[data-not-official="true"]');
      if (found === null) throw new Error('No line yet.');
      return found;
    });
    expect(line.textContent).toBe(en.results.notOfficial);
  });

  it('shows the attendance with the counts of the marks', async () => {
    openList('principal', routes({ results: true, attendance: true }));
    const panel = await openTab(en.people.students.tabs.attendance);
    const row = await waitFor(() => {
      const found = panel.querySelector(`tr[data-subject="${SUBJECT.id}"]`);
      if (found === null) throw new Error('No row yet.');
      return found as HTMLElement;
    });
    expect(row.querySelector('[data-part="attendance"]')?.textContent).toBe('50');
    expect(row.querySelector('[data-count="absent"]')?.textContent).toBe('1');
    expect(row.querySelector('[data-count="unmarked"]')?.textContent).toBe('1');
  });

  it('offers only the tabs the server answers', async () => {
    openList('head_tutor', routes({ results: false, attendance: true }));
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const tabs = await within(panel).findByRole('radiogroup');
    expect(
      await within(tabs).findByRole('radio', { name: en.people.students.tabs.attendance }),
    ).toBeDefined();
    expect(within(tabs).queryByRole('radio', { name: en.people.students.tabs.results })).toBeNull();
  });

  it('says when the tabs could not be read, with a retry', async () => {
    const calls = openList('principal', {
      [`GET /api/results/students/${OTKIR.id}/tabs`]: () =>
        Response.json(
          { error: { code: 'internal_error', message: 'x', requestId: 'r' } },
          { status: 500 },
        ),
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Rahimov Oʻtkir', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const retry = await within(panel).findByRole('button', { name: en.problems.retry });
    const before = calls.filter((call) => call.route.endsWith('/tabs')).length;
    fireEvent.click(retry);
    await waitFor(() => {
      expect(calls.filter((call) => call.route.endsWith('/tabs')).length).toBeGreaterThan(before);
    });
  });
});

// Task 11.64: docs/spec/04-people.md, Student cards (Making links, Downloads; "The profile's
// Overview shows the student's link and QR code"; Replace link, Switch off).
describe('student cards', () => {
  const tickBoth = async () => {
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    for (const box of screen.getAllByRole('checkbox').slice(1)) {
      fireEvent.click(box);
    }
  };

  it('makes links for the ticked students and downloads the list from the side panel', async () => {
    const calls = openList('academic_vice_principal', {
      'POST /api/people/student-cards': () => json({ made: 1, kept: 1, notActive: 0 }, 201),
      'POST /api/people/student-cards/list': () =>
        new Response(new Blob(['x']), {
          status: 200,
          headers: {
            'Content-Disposition': 'attachment; filename="card-links.xlsx"',
            'X-Export-Rows-Left-Out': '1',
          },
        }),
      'POST /api/people/student-cards/qr-codes': () => json({ rows: [], leftOut: 2 }),
    });
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:list');
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    renderApp(PATH);
    await tickBoth();
    fireEvent.click(await screen.findByRole('button', { name: en.studentCards.bulk }));
    const panel = await screen.findByRole('complementary', { name: en.studentCards.panelTitle });
    fireEvent.click(within(panel).getByRole('button', { name: en.studentCards.make }));
    expect(
      await within(panel).findByText(
        en.studentCards.made
          .replace('{{made}}', '1')
          .replace('{{kept}}', '1')
          .replace('{{notActive}}', '0'),
      ),
    ).toBeDefined();
    expect(calls.find((call) => call.route === 'POST /api/people/student-cards')?.body).toEqual({
      studentIds: [OTKIR.id, ZARINA.id],
    });
    fireEvent.click(within(panel).getByRole('button', { name: en.studentCards.list }));
    expect(
      await within(panel).findByText(en.studentCards.leftOut.replace('{{n}}', '1')),
    ).toBeDefined();
    fireEvent.click(within(panel).getByRole('button', { name: en.studentCards.qr }));
    expect(
      await within(panel).findByText(
        `${en.studentCards.downloaded.replace('{{n}}', '0')} ${en.studentCards.leftOut.replace('{{n}}', '2')}`,
      ),
    ).toBeDefined();
    expect(calls.find((call) => call.route.endsWith('/qr-codes'))?.body).toEqual({
      studentIds: [OTKIR.id, ZARINA.id],
    });
    created.mockRestore();
    revoked.mockRestore();
  });

  it('offers no Card links and reads no link for a role outside the area', async () => {
    const calls = openList('principal');
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    await within(panel).findByRole('heading', { name: en.people.students.statusTitle });
    expect(
      within(panel).queryByRole('heading', { name: en.studentCards.profile.title }),
    ).toBeNull();
    expect(calls.some((call) => call.route.endsWith('/card-link'))).toBe(false);
    expect(screen.queryByRole('button', { name: en.studentCards.bulk })).toBeNull();
  });

  it('shows the link, its QR code and its openings in the Overview, and replaces it after asking', async () => {
    const calls = openList('academic_vice_principal', {
      [`POST /api/people/students/${OTKIR.id}/card-link/replace`]: () =>
        json(
          {
            ...CARD_LINK,
            id: uid(91),
            url: 'https://app-test.example/card/Zz3dEf6hIj9kLm2nOp5qRs',
            openedCount: 0,
            lastOpenedAt: null,
          },
          201,
        ),
    });
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const part = (
      await within(panel).findByRole('heading', { name: en.studentCards.profile.title })
    ).closest('section');
    if (part === null) throw new Error('No card link part.');
    expect(await within(part).findByRole('link', { name: CARD_LINK.url })).toBeDefined();
    expect(within(part).getByRole('img', { name: en.studentCards.profile.qr })).toBeDefined();
    expect(part.querySelector('[data-cards="opened"]')?.textContent).toContain('3');
    fireEvent.click(within(part).getByRole('button', { name: en.studentCards.profile.replace }));
    const dialog = await screen.findByRole('alertdialog', {
      name: en.studentCards.profile.replaceTitle,
    });
    // It names whose card stops working.
    expect(within(dialog).getByText('Oʻtkir Rahimov')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: en.studentCards.profile.replace }));
    expect(await within(part).findByText(en.studentCards.profile.replaced)).toBeDefined();
    expect(calls.find((call) => call.route.endsWith('/card-link/replace'))?.body).toEqual({
      linkId: CARD_LINK.id,
    });
  });

  it('sends nothing when the switch-off is declined', async () => {
    const calls = openList('academic_vice_principal');
    renderApp(`${PATH}?open=${OTKIR.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Oʻtkir Rahimov' });
    const heading = await within(panel).findByRole('heading', {
      name: en.studentCards.profile.title,
    });
    const part = heading.closest('section');
    if (part === null) throw new Error('No card link part.');
    fireEvent.click(
      await within(part).findByRole('button', { name: en.studentCards.profile.switchOff }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: en.studentCards.profile.switchOffTitle,
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.form.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(calls.some((call) => call.route.endsWith('/switch-off'))).toBe(false);
  });
});
