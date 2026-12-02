import { type ParentLoginRemake, type ParentLoginsPreview, type Role } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf, SOUTH } from '@/testing/render-app';

const uid = (n: number): string => `0199f000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const PATH = '/people/parents';
const ROUTE = 'GET /api/people/parent-accounts/logins-to-remake';
const CONFIRM = 'POST /api/people/parent-accounts/logins-to-remake';

// Task 11.31 (pull request #419): "Logins to make again: N" on the Parents list, for the Super
// Admin. All names and logins are invented.
const BOTIR: ParentLoginRemake = {
  accountId: uid(1),
  relativeId: uid(11),
  fullName: 'Valiyev Botir Ali oʻgʻli',
  oldLogin: 'b.ogli',
  newLogin: 'b.valiyev',
  ownPassword: true,
  chatLinked: true,
};
const KAMOLA: ParentLoginRemake = {
  accountId: uid(2),
  relativeId: uid(12),
  fullName: 'Karimova Kamola Ali qizi',
  oldLogin: 'k.qizi',
  newLogin: 'k.karimova',
  ownPassword: false,
  chatLinked: false,
};

const sessionAs = (role: Role) =>
  sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
    branches: [NORTH, SOUTH],
  });

function openList(
  role: Role,
  previews: ParentLoginsPreview[],
  confirm: (body: unknown) => Response = () => json({ accounts: previews[0]?.accounts ?? [] }),
) {
  let read = 0;
  return fakeApi({
    'GET /api/auth/session': () => json(sessionAs(role)),
    'GET /api/people/relatives': () =>
      json({ relatives: [], searchesPhone: true, canEdit: true, familyAccountsSwitched: null }),
    [ROUTE]: () => {
      const answer = previews[Math.min(read, previews.length - 1)];
      read += 1;
      return json(answer);
    },
    [CONFIRM]: confirm,
  });
}

const cellsOf = (dialog: HTMLElement): string[][] =>
  [...dialog.querySelectorAll('tbody tr')].map((row) =>
    [...row.querySelectorAll('td')].map((cell) => cell.textContent ?? ''),
  );

describe('the Parent logins made again', () => {
  it('shows the preview and renames on Confirm, keeping the browser-only accounts on screen', async () => {
    const preview = { accounts: [BOTIR, KAMOLA], cannotMake: 1 };
    const calls = openList('super_admin', [preview, preview, { accounts: [], cannotMake: 1 }]);
    renderApp(PATH);
    const button = await screen.findByRole('button', {
      name: en.people.parentLogins.button_other.replace('{{count}}', '2'),
    });
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog', { name: en.people.parentLogins.title });
    await waitFor(() => {
      expect(cellsOf(dialog)).toHaveLength(2);
    });
    expect(cellsOf(dialog)).toEqual([
      [
        'Valiyev Botir Ali oʻgʻli',
        'b.ogli',
        'b.valiyev',
        en.people.parentLogins.yes,
        en.people.parentLogins.chatLinked,
      ],
      [
        'Karimova Kamola Ali qizi',
        'k.qizi',
        'k.karimova',
        en.people.parentLogins.no,
        en.people.parentLogins.browserOnly,
      ],
    ]);
    expect(
      within(dialog).getByText(en.people.parentLogins.cannotMake_one.replace('{{count}}', '1')),
    ).toBeTruthy();

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: en.people.parentLogins.confirm_other.replace('{{count}}', '2'),
      }),
    );
    await within(dialog).findByText(en.people.parentLogins.done_other.replace('{{count}}', '2'));
    const sent = calls.filter((call) => call.route === CONFIRM);
    expect(sent.map((call) => call.body)).toEqual([
      {
        accounts: [
          { accountId: BOTIR.accountId, oldLogin: 'b.ogli', newLogin: 'b.valiyev' },
          { accountId: KAMOLA.accountId, oldLogin: 'k.qizi', newLogin: 'k.karimova' },
        ],
      },
    ]);
    // The renamed list stays until the dialog is closed, with the account to tell.
    expect(cellsOf(dialog).map((row) => row[2])).toEqual(['b.valiyev', 'k.karimova']);
    expect(
      within(dialog).getByText(
        en.people.parentLogins.tellBrowserOnly_one.replace('{{count}}', '1'),
      ),
    ).toBeTruthy();
  });

  it('reads the preview again when the list changed since it was shown', async () => {
    const first = { accounts: [BOTIR], cannotMake: 0 };
    const second = {
      accounts: [{ ...BOTIR, newLogin: 'b.valiyev2' }],
      cannotMake: 0,
    };
    openList('super_admin', [first, first, second], () => refusal('parent_logins_changed', 409));
    renderApp(PATH);
    fireEvent.click(
      await screen.findByRole('button', {
        name: en.people.parentLogins.button_one.replace('{{count}}', '1'),
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: en.people.parentLogins.title });
    await waitFor(() => {
      expect(cellsOf(dialog)).toHaveLength(1);
    });
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: en.people.parentLogins.confirm_one.replace('{{count}}', '1'),
      }),
    );
    await within(dialog).findByText(en.people.parentLogins.changed);
    await waitFor(() => {
      expect(cellsOf(dialog).map((row) => row[2])).toEqual(['b.valiyev2']);
    });
  });

  it('shows no button when nothing is to make again, nor to the Academic Vice Principal', async () => {
    const calls = openList('super_admin', [{ accounts: [], cannotMake: 0 }]);
    renderApp(PATH);
    await screen.findByRole('heading', { name: en.people.relatives.title });
    await waitFor(() => {
      expect(calls.some((call) => call.route === ROUTE)).toBe(true);
    });
    expect(screen.queryByRole('button', { name: /Logins to make again/ })).toBeNull();
  });

  it('never asks for the list as the Academic Vice Principal', async () => {
    const calls = openList('academic_vice_principal', [{ accounts: [BOTIR], cannotMake: 0 }]);
    renderApp(PATH);
    await screen.findByRole('heading', { name: en.people.relatives.title });
    expect(calls.some((call) => call.route === ROUTE)).toBe(false);
    expect(screen.queryByRole('button', { name: /Logins to make again/ })).toBeNull();
  });
});
