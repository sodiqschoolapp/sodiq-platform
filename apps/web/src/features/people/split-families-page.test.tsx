import { type Role, type SplitFamilies, type SplitFamily } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf, SOUTH } from '@/testing/render-app';

const uid = (n: number): string => `0199f100-0000-7000-8000-${String(n).padStart(12, '0')}`;
const PATH = '/people/parents/families';
const LIST = 'GET /api/people/families';
const CONFIRM = 'POST /api/people/families/confirm';

// Task 11.33 (pull request #421). All names are invented.
const MOTHER = uid(11);
const FATHER = uid(12);
const UNCLE = uid(13);

const KARIMOVS: SplitFamily = {
  students: [
    {
      id: uid(1),
      firstName: 'Aziza',
      lastName: 'Karimova',
      grade: 5,
      className: '5A',
      branchName: 'North',
      mainRelativeId: MOTHER,
    },
    {
      id: uid(2),
      firstName: 'Bobur',
      lastName: 'Karimov',
      grade: 7,
      className: '7B',
      branchName: 'North',
      mainRelativeId: FATHER,
    },
  ],
  elsewhere: [],
  relatives: [
    { id: MOTHER, fullName: 'Malika Karimova', responsibleFor: 1, ownPassword: true, common: true },
    { id: FATHER, fullName: 'Jasur Karimov', responsibleFor: 1, ownPassword: false, common: true },
  ],
  proposedRelativeId: MOTHER,
  acrossBranches: false,
  canConfirm: true,
};

const ACROSS: SplitFamily = {
  students: [
    {
      id: uid(3),
      firstName: 'Dilshod',
      lastName: 'Olimov',
      grade: 6,
      className: '6A',
      branchName: 'North',
      mainRelativeId: UNCLE,
    },
  ],
  elsewhere: [{ branchName: 'South', count: 1 }],
  relatives: [
    { id: UNCLE, fullName: 'Sardor Olimov', responsibleFor: 1, ownPassword: false, common: true },
  ],
  proposedRelativeId: UNCLE,
  acrossBranches: true,
  canConfirm: false,
};

const APART: SplitFamily = {
  ...KARIMOVS,
  students: KARIMOVS.students.map((child, index) => ({ ...child, id: uid(20 + index) })),
  relatives: KARIMOVS.relatives.map((relative) => ({ ...relative, common: false })),
  proposedRelativeId: null,
  canConfirm: false,
};

const sessionAs = (role: Role) =>
  sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
    branches: [NORTH, SOUTH],
  });

function open(role: Role, answers: SplitFamilies[], confirm?: (body: unknown) => Response) {
  let read = 0;
  return fakeApi({
    'GET /api/auth/session': () => json(sessionAs(role)),
    [LIST]: () => {
      const answer = answers[Math.min(read, answers.length - 1)];
      read += 1;
      return json(answer);
    },
    [CONFIRM]:
      confirm ?? (() => json({ families: [], apart: [], allAtOnce: role === 'super_admin' })),
  });
}

const familyPanel = (id: string): HTMLElement => {
  const panel = [...document.querySelectorAll<HTMLElement>('[data-family]')].find((one) =>
    (one.dataset.family ?? '').split(',').includes(id),
  );
  if (panel === undefined) throw new Error(`No family of ${id}.`);
  return panel;
};

describe('brothers and sisters with different responsible relatives', () => {
  it('chooses the proposed relative and confirms every family at once for the Super Admin', async () => {
    const calls = open('super_admin', [
      { families: [KARIMOVS], apart: [APART], allAtOnce: true },
      { families: [], apart: [APART], allAtOnce: true },
    ]);
    renderApp(PATH);
    await screen.findByRole('heading', { name: en.people.families.title });
    await waitFor(() => {
      expect(document.querySelectorAll('[data-family]')).toHaveLength(2);
    });
    const panel = familyPanel(uid(1));
    const mother = within(panel).getByRole('radio', { name: /Malika Karimova/ });
    expect((mother as HTMLInputElement).checked).toBe(true);
    expect(mother.closest('label')?.textContent).toContain(en.people.families.proposed);
    // No button per family: one Confirm all.
    expect(within(panel).queryByRole('button', { name: en.people.families.confirm })).toBeNull();
    // The family apart offers no choice.
    expect(within(familyPanel(uid(20))).queryByRole('radio')).toBeNull();

    fireEvent.click(within(panel).getByRole('radio', { name: /Jasur Karimov/ }));
    fireEvent.click(screen.getByRole('button', { name: en.people.families.confirmAll }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.families.confirmAll }));
    await waitFor(() => {
      expect(calls.filter((call) => call.route === CONFIRM)).toHaveLength(1);
    });
    expect(calls.find((call) => call.route === CONFIRM)?.body).toEqual({
      families: [{ studentIds: [uid(1), uid(2)], relativeId: FATHER }],
    });
  });

  it('confirms one family at a time for the Academic Vice Principal, and none across branches', async () => {
    const calls = open('academic_vice_principal', [
      { families: [KARIMOVS, ACROSS], apart: [], allAtOnce: false },
    ]);
    renderApp(PATH);
    await waitFor(() => {
      expect(document.querySelectorAll('[data-family]')).toHaveLength(2);
    });
    expect(screen.queryByRole('button', { name: en.people.families.confirmAll })).toBeNull();
    const across = familyPanel(uid(3));
    expect(within(across).queryByRole('button', { name: en.people.families.confirm })).toBeNull();
    expect(across.textContent).toContain(en.people.families.forSuperAdmin);
    expect(across.querySelector('[data-elsewhere]')?.textContent).toBe(
      en.people.families.elsewhere_one.replace('{{count}}', '1').replace('{{branch}}', 'South'),
    );
    fireEvent.click(
      within(familyPanel(uid(1))).getByRole('button', { name: en.people.families.confirm }),
    );
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.families.confirm }));
    await waitFor(() => {
      expect(calls.find((call) => call.route === CONFIRM)?.body).toEqual({
        families: [{ studentIds: [uid(1), uid(2)], relativeId: MOTHER }],
      });
    });
  });

  it('reads the list again when a family changed since it was shown', async () => {
    const calls = open('super_admin', [{ families: [KARIMOVS], apart: [], allAtOnce: true }], () =>
      refusal('families_changed', 409),
    );
    renderApp(PATH);
    fireEvent.click(await screen.findByRole('button', { name: en.people.families.confirmAll }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.families.confirmAll }));
    await screen.findByText(en.errors.families_changed);
    await waitFor(() => {
      expect(calls.filter((call) => call.route === LIST).length).toBeGreaterThan(1);
    });
  });

  it('says in one line that every family has one responsible relative', async () => {
    open('super_admin', [{ families: [], apart: [], allAtOnce: true }]);
    renderApp(PATH);
    await screen.findByText(en.people.families.emptyTitle);
  });

  for (const [role, shown] of [
    ['super_admin', true],
    ['academic_vice_principal', true],
    ['principal', false],
  ] as const) {
    it(`${shown ? 'shows' : 'hides'} the link on the Parents list to the ${role}`, async () => {
      fakeApi({
        'GET /api/auth/session': () => json(sessionAs(role)),
        'GET /api/people/relatives': () =>
          json({ relatives: [], searchesPhone: true, canEdit: true, familyAccountsSwitched: null }),
        'GET /api/people/parent-accounts/logins-to-remake': () =>
          json({ accounts: [], cannotMake: 0 }),
      });
      renderApp('/people/parents');
      await screen.findByRole('heading', { name: en.people.relatives.title });
      expect(screen.queryByRole('link', { name: en.people.families.link }) !== null).toBe(shown);
    });
  }
});
