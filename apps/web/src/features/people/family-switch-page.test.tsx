import { type FamilySwitch, type Role } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf, SOUTH } from '@/testing/render-app';

const uid = (n: number): string => `0199f200-0000-7000-8000-${String(n).padStart(12, '0')}`;
const PATH = '/people/parents/family-switch';
const PREVIEW = 'GET /api/people/parent-accounts/family-switch';
const CONFIRM = 'POST /api/people/parent-accounts/family-switch';

// Task 11.34 (pull request #422). All names are invented.
const READY: FamilySwitch = {
  switched: null,
  splitFamilies: 0,
  accounts: [
    {
      accountId: uid(1),
      relativeName: 'Rustam Yusupov',
      login: 'r.yusupov',
      ownPassword: true,
      openChats: 1,
      openSignIns: 2,
    },
    {
      accountId: uid(2),
      relativeName: 'Sardor Saidov',
      login: 's.saidov',
      ownPassword: false,
      openChats: 0,
      openSignIns: 0,
    },
  ],
  noMainContact: [
    { firstName: 'Lola', lastName: 'Ergasheva', className: '5A', branchName: 'North' },
  ],
};

const DONE: FamilySwitch = {
  switched: { at: '2026-12-01T10:00:00.000Z', byLogin: 'a.admin' },
  splitFamilies: 0,
  accounts: [],
  noMainContact: [],
};

const sessionAs = (role: Role) =>
  sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
    branches: [NORTH, SOUTH],
  });

function open(answers: FamilySwitch[], confirm?: () => Response, role: Role = 'super_admin') {
  let read = 0;
  return fakeApi({
    'GET /api/auth/session': () => json(sessionAs(role)),
    [PREVIEW]: () => {
      const answer = answers[Math.min(read, answers.length - 1)];
      read += 1;
      return json(answer);
    },
    [CONFIRM]: confirm ?? (() => json(DONE)),
  });
}

describe('the switch to family accounts', () => {
  it('shows the preview and switches the accounts it showed, after asking', async () => {
    const calls = open([READY]);
    renderApp(PATH);
    await screen.findByRole('heading', { name: en.people.familySwitch.title });
    const first = await waitFor(() => {
      const row = document.querySelector<HTMLElement>(`[data-account="${uid(1)}"]`);
      if (row === null) throw new Error('No row yet.');
      return row;
    });
    expect(first.textContent).toContain('Rustam Yusupov');
    expect(first.textContent).toContain(en.people.familySwitch.signedIn);
    expect(first.textContent).toContain(en.people.familySwitch.chats_one.replace('{{count}}', '1'));
    const second = document.querySelector<HTMLElement>(`[data-account="${uid(2)}"]`);
    expect(second?.textContent).toContain(en.people.familySwitch.notSignedIn);
    expect(screen.getByText(/Ergasheva Lola/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: en.people.familySwitch.confirm }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.familySwitch.confirm }));
    await waitFor(() => {
      expect(calls.find((call) => call.route === CONFIRM)?.body).toEqual({
        seen: [uid(1), uid(2)],
      });
    });
    await waitFor(() => {
      expect(document.querySelector('[data-switched]')).not.toBeNull();
    });
  });

  it('keeps the switch off while brothers and sisters still have different responsible relatives', async () => {
    const calls = open([{ ...READY, splitFamilies: 2 }]);
    renderApp(PATH);
    const button = await screen.findByRole('button', { name: en.people.familySwitch.confirm });
    await waitFor(() => {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    });
    expect(document.querySelector('[data-split="2"]')?.textContent).toContain(
      en.people.familySwitch.split_other.replace('{{count}}', '2'),
    );
    expect(screen.getByRole('link', { name: en.people.families.link })).toBeTruthy();
    expect(calls.some((call) => call.route === CONFIRM)).toBe(false);
  });

  it('reads the preview again when the accounts changed since it was shown', async () => {
    const calls = open([READY], () => refusal('family_switch_changed', 409));
    renderApp(PATH);
    fireEvent.click(await screen.findByRole('button', { name: en.people.familySwitch.confirm }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.familySwitch.confirm }));
    await screen.findByText(en.people.familySwitch.changed);
    await waitFor(() => {
      expect(calls.filter((call) => call.route === PREVIEW).length).toBeGreaterThan(1);
    });
  });

  it('says when and by whom the school switched', async () => {
    open([DONE]);
    renderApp(PATH);
    const done = await waitFor(() => {
      const panel = document.querySelector<HTMLElement>('[data-switched]');
      if (panel === null) throw new Error('Not shown yet.');
      return panel;
    });
    expect(done.textContent).toContain('a.admin');
    expect(screen.queryByRole('button', { name: en.people.familySwitch.confirm })).toBeNull();
  });

  for (const [role, shown] of [
    ['super_admin', true],
    ['academic_vice_principal', false],
  ] as const) {
    it(`${shown ? 'shows' : 'hides'} the link on the Parents list to the ${role}`, async () => {
      fakeApi({
        'GET /api/auth/session': () => json(sessionAs(role)),
        'GET /api/people/relatives': () =>
          // The server answers whether the switch is made to the Super Admin only (task 11.39).
          json({
            relatives: [],
            searchesPhone: true,
            canEdit: true,
            familyAccountsSwitched: role === 'super_admin' ? false : null,
          }),
        'GET /api/people/parent-accounts/logins-to-remake': () =>
          json({ accounts: [], cannotMake: 0 }),
      });
      renderApp('/people/parents');
      await screen.findByRole('heading', { name: en.people.relatives.title });
      // The list has answered (its empty state) before the link is judged.
      await screen.findByText(en.people.relatives.emptyTitle);
      expect(screen.queryByRole('link', { name: en.people.familySwitch.link }) !== null).toBe(
        shown,
      );
    });
  }
});
