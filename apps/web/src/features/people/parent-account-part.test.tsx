import type { PrintedParentSlips, RelativeDetail, RelativeListItem } from '@sodiq/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { uz } from '@/i18n/locales/uz';
import { generatedPasswordsIn } from '@/testing/generated-password';
import { fakeApi, json, NORTH, nothing, renderApp, sessionOf } from '@/testing/render-app';

const uid = (n: number): string => `0199f100-0000-7000-8000-${String(n).padStart(12, '0')}`;

// Task 11.1, pull request #292: the Parent account on the Parent panel, and its reset
// (`edge/close-relatives`, forgotten password). All names are invented.
const MOTHER: RelativeListItem = {
  id: uid(1),
  fullName: 'Dilfuza Rahimova',
  phone: null,
  students: [
    {
      id: uid(11),
      firstName: 'Oʻtkir',
      lastName: 'Rahimov',
      uid: '2607001',
      relationship: 'mother',
      mainContact: true,
    },
  ],
  elsewhere: 0,
  phoneInvalidSince: null,
  account: null,
};

const DETAIL: RelativeDetail = {
  ...MOTHER,
  extraPhones: [],
  samePerson: null,
  samePersonElsewhere: false,
  identity: { workplace: null, email: null },
  identityHidden: false,
  canEdit: true,
};

const RESET: PrintedParentSlips = {
  language: 'uz',
  className: null,
  botUsername: null,
  slips: [
    {
      relativeId: MOTHER.id,
      fullName: 'Dilfuza Rahimova',
      children: [{ studentId: uid(11), firstName: 'Oʻtkir', lastName: 'Rahimov' }],
      login: 'd.rahimova',
      password: 'rz7ftm4ky8',
      kind: 'reset',
      printedAt: '2026-10-10T05:00:00.000Z',
      validUntil: '2026-10-17T05:00:00.000Z',
    },
  ],
};

const RESET_ROUTE = `POST /api/people/parents/${MOTHER.id}/password-reset`;

const UNLINK_ROUTE = `POST /api/people/parents/${MOTHER.id}/telegram-unlink`;

const CHAT_A = '0190a000-0000-7000-8000-0000000000c1';
const CHAT_B = '0190a000-0000-7000-8000-0000000000c2';

/** Task 11.35: the chats of the account, as the account part reads them. */
const TWO_CHATS = [
  {
    id: CHAT_A,
    firstName: 'Dilfuza',
    language: 'ru',
    linkedAt: '2026-10-08T05:00:00.000Z',
    phone: '+998901234567',
  },
  {
    id: CHAT_B,
    firstName: null,
    language: 'uz',
    linkedAt: '2026-10-09T05:00:00.000Z',
    phone: null,
  },
] as const;

function open(
  telegramChats: readonly (typeof TWO_CHATS)[number][] = [],
  responsible = true,
  state: { state: 'waiting' | 'chosen'; resetAt: string | null } = {
    state: 'chosen',
    resetAt: null,
  },
  noAccount = false,
) {
  let chats = [...telegramChats];
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(sessionOf({ assignments: [{ role: 'academic_vice_principal', branchId: NORTH.id }] })),
    'GET /api/setup/branch': () =>
      json({ id: NORTH.id, name: NORTH.name, timeZone: 'Asia/Tashkent' }),
    'GET /api/people/relatives': () =>
      json({
        relatives: [MOTHER],
        searchesPhone: true,
        canEdit: true,
        familyAccountsSwitched: null,
      }),
    [`GET /api/people/relatives/${MOTHER.id}`]: () => json(DETAIL),
    [`GET /api/people/parents/${MOTHER.id}/account`]: () =>
      json({
        responsible,
        account: noAccount
          ? null
          : {
              login: 'd.rahimova',
              ...state,
              lastSignInAt: '2026-10-08T05:00:00.000Z',
              slip: {
                kind: 'first',
                printedAt: '2026-09-20T05:00:00.000Z',
                validUntil: '2026-10-20T05:00:00.000Z',
                valid: false,
                otherBranch: false,
                className: '7 Oxford',
              },
              telegramChats: chats,
            },
      }),
    [RESET_ROUTE]: () => json(RESET),
    [UNLINK_ROUTE]: (body) => {
      const { linkId } = body as { linkId: string };
      chats = chats.filter((chat) => chat.id !== linkId);
      return nothing();
    },
  });
  const shell = renderApp(`/people/parents?open=${MOTHER.id}`);
  return { calls, shell };
}

describe('the Parent account on the Parent panel', () => {
  // Task 11.39 (`04`, Family account): the state in the spec's words.
  it('names each state of the family account, with the date of a reset', async () => {
    const cases = [
      [{ state: 'chosen', resetAt: null }, en.people.parentAccount.chosen],
      [{ state: 'waiting', resetAt: null }, en.people.parentAccount.waiting],
      [
        { state: 'waiting', resetAt: '2026-10-12T05:00:00.000Z' },
        // The moment of the reset in branch time, as the other moments of the part.
        `${en.people.parentAccount.waitingReset.split('{{date}}')[0] ?? ''}12 October 2026`,
      ],
    ] as const;
    for (const [state, text] of cases) {
      open([], true, state);
      const part = await screen.findByRole('region', { name: en.people.parentAccount.title });
      await waitFor(() => {
        expect(part.textContent).toContain(text);
      });
      cleanup();
    }
    open([], true, undefined, true);
    const part = await screen.findByRole('region', { name: en.people.parentAccount.title });
    await waitFor(() => {
      expect(part.textContent).toContain(en.people.parentAccount.none);
    });
    expect(en.people.parentAccount.none).toContain('bot');
    cleanup();
  });

  // Task 11.4, several chats since task 11.35 (`10`, Telegram: "the Parent page shows the same
  // list to staff"; `edge/close-relatives`: "\"Unlink\" on the Parent page ends one chat's link").
  it('lists the chats and unlinks one after asking, naming the chat and the parent', async () => {
    const { calls } = open(TWO_CHATS);
    const part = await screen.findByRole('region', { name: en.people.parentAccount.title });
    const list = await within(part).findByRole('list', { name: en.people.parentAccount.telegram });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Dilfuza');
    expect(rows[0]?.textContent).toContain('Linked 8 October 2026');
    expect(rows[0]?.textContent).toContain('messages in Русский');
    // Task 11.36 (decision 7): the phone the chat shared with the bot; none for the other.
    expect(rows[0]?.textContent).toContain('Phone shared with the bot: +998901234567');
    expect(rows[1]?.textContent).not.toContain('Phone shared');
    expect(rows[1]?.textContent).toContain(en.people.parentAccount.chatUnnamed);
    fireEvent.click(
      within(rows[1] as HTMLElement).getByRole('button', { name: en.people.parentAccount.unlink }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Dilfuza Rahimova');
    expect(dialog.textContent).toContain(en.people.parentAccount.chatUnnamed);
    expect(calls.some((call) => call.route === UNLINK_ROUTE)).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.parentAccount.unlink }));
    await waitFor(() => {
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    });
    expect(calls.filter((call) => call.route === UNLINK_ROUTE).map((call) => call.body)).toEqual([
      { linkId: CHAT_B },
    ]);
  });

  // Task 11.34: only the responsible relative holds the family account.
  it('says when the relative is not the responsible relative, and still unlinks the chat', async () => {
    open(TWO_CHATS, false);
    const part = await screen.findByRole('region', { name: en.people.parentAccount.title });
    await waitFor(() => {
      expect(part.querySelector('[data-not-responsible]')?.textContent).toBe(
        en.people.parentAccount.notResponsibleHeld,
      );
    });
    expect(
      within(part).getAllByRole('button', { name: en.people.parentAccount.unlink }),
    ).toHaveLength(2);
  });

  it('offers no unlink without a link', async () => {
    open();
    const part = await screen.findByRole('region', { name: en.people.parentAccount.title });
    await waitFor(() => {
      expect(part.textContent).toContain(en.people.parentAccount.telegramNone);
    });
    expect(within(part).queryByRole('button', { name: en.people.parentAccount.unlink })).toBeNull();
  });

  it('names the login and the last slip, and resets the password on a slip after asking', async () => {
    const { calls, shell } = open();
    const part = await screen.findByRole('region', { name: en.people.parentAccount.title });
    await waitFor(() => {
      expect(part.textContent).toContain('d.rahimova');
    });
    expect(part.textContent).toContain(en.people.parentAccount.chosen);
    expect(part.textContent).toContain('7 Oxford, 20 September 2026');

    fireEvent.change(
      within(part).getByRole('combobox', { name: en.people.parentAccount.resetLanguage }),
      { target: { value: 'uz' } },
    );
    fireEvent.click(within(part).getByRole('button', { name: en.people.parentAccount.reset }));
    // It asks first, naming the parent; nothing is sent before the answer.
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Dilfuza Rahimova');
    expect(calls.some((call) => call.route === RESET_ROUTE)).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.parentAccount.reset }));

    const sheet = await screen.findByRole('region', { name: '1 slip' });
    expect(calls.find((call) => call.route === RESET_ROUTE)?.body).toEqual({ language: 'uz' });
    expect(generatedPasswordsIn(sheet)).toEqual(['rz7ftm4ky8']);
    expect(sheet.textContent).toContain(uz.people.parentSlip.title);

    // Back: the password leaves the screen, and no cache ever held it.
    fireEvent.click(within(sheet).getByRole('button', { name: en.people.parentSlips.back }));
    await waitFor(() => {
      expect(document.body.textContent).not.toContain('rz7ftm4ky8');
    });
    expect(
      JSON.stringify([
        shell.queryClient
          .getQueryCache()
          .getAll()
          .map((query) => query.state.data),
        shell.queryClient
          .getMutationCache()
          .getAll()
          .map((mutation) => mutation.state.data),
      ]),
    ).not.toContain('rz7ftm4ky8');
  });
});
