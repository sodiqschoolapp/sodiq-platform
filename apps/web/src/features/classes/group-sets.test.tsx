import type {
  AcademicYear,
  GroupMembers,
  GroupSetBoard,
  GroupSetRow,
  SchoolGroup,
  Subject,
} from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

// docs/spec/05-classes-groups-subjects.md, Group sets; task 11.29, pull request #415 (spec review
// of the code, must-fix 8: the set list unfolds and filters, the set's page places, moves, takes
// out and withdraws). All names are invented.
const uid = (n: number): string => `0199b000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const YEAR: AcademicYear = {
  id: uid(1),
  name: '2026–2027',
  startDate: '2026-09-01',
  endDate: '2027-05-31',
  status: 'current',
  quarters: [],
};

const ENGLISH = { id: uid(201), names: { uz: 'Ingliz tili', ru: 'Английский', en: 'English' } };
const MATHS = { id: uid(202), names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' } };
const YALE = { id: uid(101), grade: 7, name: 'Yale' };
const OXFORD = { id: uid(102), grade: 7, name: 'Oxford' };
const HARVARD = { id: uid(103), grade: 7, name: 'Harvard' };

const group = (
  n: number,
  name: string,
  subject: typeof ENGLISH,
  classes: readonly (typeof YALE)[],
): SchoolGroup => ({
  id: uid(300 + n),
  academicYearId: YEAR.id,
  yearName: YEAR.name,
  yearStatus: 'current',
  subject: { ...subject, languageRule: false },
  name,
  language: 'uz',
  maxSize: 20,
  sex: null,
  grades: [7],
  classes: classes.map((one) => ({ ...one, language: 'uz', archived: false })),
  kind: classes.length > 1 ? 'across' : 'split',
  students: 1,
  teacher: null,
  archived: false,
  version: 0,
});

const E1 = group(1, '7-E-1', ENGLISH, [YALE, OXFORD]);
const E2 = group(2, '7-E-2', ENGLISH, [OXFORD]);
const M1 = group(3, '7-M-1', MATHS, [HARVARD]);

const ENGLISH_SET: GroupSetRow = {
  key: E1.id,
  subject: E1.subject,
  classes: [OXFORD, YALE],
  groups: [E1, E2],
  placed: 2,
  notPlaced: 1,
  exemptNoGroup: 1,
};
const MATHS_SET: GroupSetRow = {
  key: M1.id,
  subject: M1.subject,
  classes: [HARVARD],
  groups: [M1],
  placed: 1,
  notPlaced: 0,
  exemptNoGroup: 0,
};

const placement = (one: SchoolGroup, members: number): GroupSetBoard['groups'][number] => ({
  id: one.id,
  name: one.name,
  language: one.language,
  classes: one.classes.map(({ id, grade, name }) => ({ id, grade, name })),
  maxSize: one.maxSize,
  sex: null,
  members,
  free: one.maxSize - members,
  teacher: null,
  archived: false,
});

const BOARD: GroupSetBoard = {
  key: E1.id,
  subject: E1.subject,
  classes: [OXFORD, YALE],
  groups: [placement(E1, 1), placement(E2, 1)],
  notPlaced: [
    {
      id: uid(11),
      uid: '2607011',
      firstName: 'Madina',
      lastName: 'Qodirova',
      class: OXFORD,
      from: '2026-09-02',
    },
  ],
  exemptNoGroup: [
    {
      id: uid(12),
      uid: '2607012',
      firstName: 'Sevara',
      lastName: 'Toshpulatova',
      class: YALE,
      exemption: { kind: 'full', from: '2026-10-01', until: '2027-05-31' },
    },
  ],
  othersCount: 0,
  on: '2026-10-12',
  today: '2026-10-12',
};

const membersOf = (members: GroupMembers['members']): GroupMembers => ({
  members,
  othersCount: 0,
  freeToday: 19,
  freeLeast: 19,
  today: '2026-10-12',
});

const IN_FORCE: GroupMembers['members'][number] = {
  id: uid(21),
  studentId: uid(13),
  uid: '2607013',
  firstName: 'Jasur',
  lastName: 'Karimov',
  class: YALE,
  from: '2026-09-02',
  until: '2027-06-01',
  state: 'current',
  review: false,
  moveId: null,
};
const PLANNED: GroupMembers['members'][number] = {
  ...IN_FORCE,
  id: uid(22),
  studentId: uid(14),
  uid: '2607014',
  firstName: 'Nodir',
  lastName: 'Aliyev',
  from: '2026-10-20',
  state: 'planned',
};

const SUBJECT: Subject = {
  codesOn: false,
  departmentSince: null,
  departmentMove: null,
  id: ENGLISH.id,
  names: ENGLISH.names,
  departmentId: uid(9),
  grades: [7],
  colour: 'blue',
  journalType: 'graded',
  ratingExam: false,
  groupSubject: true,
  languageRule: false,
  demanding: false,
  archivedAt: null,
  quarterWeightsMissing: 0,
  quarterCount: 4,
};

function open(extra: Record<string, (body: unknown) => Response> = {}) {
  return fakeApi({
    'GET /api/auth/session': () =>
      json(sessionOf({ assignments: [{ role: 'academic_vice_principal', branchId: NORTH.id }] })),
    'GET /api/groups': () => json({ groups: [E1, E2, M1] }),
    'GET /api/groups/sets': () => json({ sets: [ENGLISH_SET, MATHS_SET], today: '2026-10-12' }),
    [`GET /api/groups/${E1.id}/set`]: () => json(BOARD),
    [`GET /api/groups/${E1.id}/members`]: () => json(membersOf([IN_FORCE])),
    [`GET /api/groups/${E2.id}/members`]: () => json(membersOf([PLANNED])),
    'GET /api/classes': () => json({ classes: [] }),
    'GET /api/setup/academic-years': () => json({ years: [YEAR] }),
    'GET /api/setup/subjects': () =>
      json({ subjects: [SUBJECT], mayMoveDepartment: false, maySwitchCodes: false }),
    ...extra,
  });
}

const rows = () => [...document.querySelectorAll('tbody tr')];

describe('the Groups page by set', () => {
  it('lists one row per set with its counts, opens a row from its subject and links to the set', async () => {
    open();
    renderApp('/groups');
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    const english = rows().find((row) => row.textContent?.includes('7 Oxford, 7 Yale'));
    expect(english).toBeDefined();
    if (english === undefined) return;
    const cells = [...english.querySelectorAll('td')].map((cell) => cell.textContent);
    // Subject, classes, groups, placed, not placed, exempt in no group.
    expect(cells.slice(-5)).toEqual(['7 Oxford, 7 Yale', '2', '2', '1', '1']);
    fireEvent.click(within(english as HTMLElement).getByRole('button', { name: 'English' }));
    const panel = await screen.findByRole('complementary');
    expect(within(panel).getByRole('link', { name: '7-E-1' })).toBeDefined();
    expect(within(panel).getByRole('link', { name: '7-E-2' })).toBeDefined();
    expect(
      within(panel)
        .getByRole('link', { name: new RegExp(en.groups.set.open) })
        .getAttribute('href'),
    ).toBe(`/groups/sets/${E1.id}`);
  });

  it('filters the sets with students not placed', async () => {
    open();
    renderApp(`/groups?f=${encodeURIComponent(JSON.stringify({ notPlaced: 'yes' }))}`);
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
    expect(rows()[0]?.textContent).toContain('English');
  });
});

describe("the set's page", () => {
  it('shows the groups, the students not placed and the exempt ones apart', async () => {
    open();
    renderApp(`/groups/sets/${E1.id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'English · 7 Oxford, 7 Yale' }),
    ).toBeDefined();
    const groups = screen.getByRole('region', { name: en.groups.set.groups });
    expect(within(groups).getByRole('heading', { name: '7-E-1' })).toBeDefined();
    expect(within(groups).getByRole('heading', { name: '7-E-2' })).toBeDefined();
    await waitFor(() => {
      expect(rows().map((row) => row.textContent)).toEqual([
        expect.stringContaining('Qodirova Madina'),
      ]);
    });
    expect(screen.getByText('Toshpulatova Sevara')).toBeDefined();
  });

  it('places automatically after a confirmation naming the students', async () => {
    const calls = open({
      [`POST /api/groups/${E1.id}/set/automatic`]: () =>
        json({ placed: [{ studentId: uid(11), groupId: E2.id }] }, 201),
    });
    renderApp(`/groups/sets/${E1.id}`);
    fireEvent.click(await screen.findByRole('button', { name: en.groups.placement.automatic }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Qodirova Madina')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: en.groups.placement.automatic }));
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `POST /api/groups/${E1.id}/set/automatic`)?.body,
      ).toEqual({ from: '2026-10-12' });
    });
  });

  it('takes a member out from tomorrow by default, and withdraws a planned placement', async () => {
    const calls = open({
      [`POST /api/groups/${E1.id}/members/${IN_FORCE.id}/take-out`]: () =>
        json({ result: 'taken_out', from: '2026-10-13' }),
      [`POST /api/groups/${E2.id}/members/${PLANNED.id}/withdraw`]: () => json(membersOf([])),
    });
    renderApp(`/groups/sets/${E1.id}`);
    const groups = await screen.findByRole('region', { name: en.groups.set.groups });
    const first = (await within(groups).findByText('Karimov Jasur')).closest('li');
    if (first === null) throw new Error('No member row.');
    fireEvent.click(within(first).getByRole('button', { name: en.groups.set.takeOut }));
    const date = within(first).getByLabelText<HTMLInputElement>(en.groups.set.from);
    expect(date.value).toBe('2026-10-13');
    const buttons = within(first).getAllByRole('button', { name: en.groups.set.takeOut });
    fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
    expect(await screen.findByText(en.groups.set.done.takenOut)).toBeDefined();
    expect(
      calls.find(
        (call) => call.route === `POST /api/groups/${E1.id}/members/${IN_FORCE.id}/take-out`,
      )?.body,
    ).toEqual({});
    const second = (await within(groups).findByText(/Aliyev Nodir/)).closest('li');
    if (second === null) throw new Error('No planned row.');
    fireEvent.click(within(second).getByRole('button', { name: en.groups.withdraw }));
    await waitFor(() => {
      expect(
        calls.some(
          (call) => call.route === `POST /api/groups/${E2.id}/members/${PLANNED.id}/withdraw`,
        ),
      ).toBe(true);
    });
  });

  it('moves a member to the other group of the set from the date chosen', async () => {
    const calls = open({
      'POST /api/groups/transfers': () => json({}),
    });
    renderApp(`/groups/sets/${E1.id}`);
    const groups = await screen.findByRole('region', { name: en.groups.set.groups });
    const first = (await within(groups).findByText('Karimov Jasur')).closest('li');
    if (first === null) throw new Error('No member row.');
    fireEvent.click(within(first).getByRole('button', { name: en.groups.set.move }));
    expect(within(first).getByLabelText<HTMLSelectElement>(en.groups.set.toGroup).value).toBe(
      E2.id,
    );
    fireEvent.change(within(first).getByLabelText(en.groups.set.from), {
      target: { value: '2026-10-19' },
    });
    const buttons = within(first).getAllByRole('button', { name: en.groups.set.move });
    fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
    await waitFor(() => {
      expect(calls.find((call) => call.route === 'POST /api/groups/transfers')?.body).toEqual({
        studentId: IN_FORCE.studentId,
        memberId: IN_FORCE.id,
        toGroupId: E2.id,
        from: '2026-10-19',
      });
    });
  });
});
