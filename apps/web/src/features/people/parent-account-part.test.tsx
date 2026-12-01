import type { PrintedParentSlips, RelativeDetail, RelativeListItem } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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

function open(telegramLinkedAt: string | null = null, responsible = true) {
  let linkedAt = telegramLinkedAt;
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(sessionOf({ assignments: [{ role: 'academic_vice_principal', branchId: NORTH.id }] })),
    'GET /api/setup/branch': () =>
      json({ id: NORTH.id, name: NORTH.name, timeZone: 'Asia/Tashkent' }),
    'GET /api/people/relatives': () =>
      json({ relatives: [MOTHER], searchesPhone: true, canEdit: true }),
    [`GET /api/people/relatives/${MOTHER.id}`]: () => json(DETAIL),
    [`GET /api/people/parents/${MOTHER.id}/account`]: () =>
      json({
        responsible,
        account: {
          login: 'd.rahimova',
          signedIn: true,
          lastSignInAt: '2026-10-08T05:00:00.000Z',
          slip: {
            kind: 'first',
            printedAt: '2026-09-20T05:00:00.000Z',
            validUntil: '2026-10-20T05:00:00.000Z',
            valid: false,
            otherBranch: false,
            className: '7 Oxford',
          },
          telegramLinkedAt: linkedAt,
        },
      }),
    [RESET_ROUTE]: () => json(RESET),
    [UNLINK_ROUTE]: () => {
      linkedAt = null;
      return nothing();
    },
  });
  const shell = renderApp(`/people/parents?open=${MOTHER.id}`);
  return { calls, shell };
}

describe('the Parent account on the Parent panel', () => {
  // Task 11.4: "Unlink Telegram" on the Parent page (`edge/close-relatives`).
  it('names the Telegram link and unlinks it after asking', async () => {
    const { calls } = open('2026-10-08T05:00:00.000Z');
    const part = await screen.findByRole('region', { name: en.people.parentAccount.title });
    await waitFor(() => {
      expect(part.textContent).toContain(
        en.people.parentAccount.telegramLinked.replace('{{date}}', '8 October 2026'),
      );
    });
    fireEvent.click(within(part).getByRole('button', { name: en.people.parentAccount.unlink }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Dilfuza Rahimova');
    expect(calls.some((call) => call.route === UNLINK_ROUTE)).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: en.people.parentAccount.unlink }));
    await waitFor(() => {
      expect(part.textContent).toContain(en.people.parentAccount.telegramNone);
    });
    expect(calls.filter((call) => call.route === UNLINK_ROUTE)).toHaveLength(1);
    expect(within(part).queryByRole('button', { name: en.people.parentAccount.unlink })).toBeNull();
  });

  // Task 11.34: only the responsible relative holds the family account.
  it('says when the relative is not the responsible relative, and still unlinks the chat', async () => {
    open('2026-10-08T05:00:00.000Z', false);
    const part = await screen.findByRole('region', { name: en.people.parentAccount.title });
    await waitFor(() => {
      expect(part.querySelector('[data-not-responsible]')?.textContent).toBe(
        en.people.parentAccount.notResponsibleHeld,
      );
    });
    expect(within(part).getByRole('button', { name: en.people.parentAccount.unlink })).toBeTruthy();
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
    expect(part.textContent).toContain(en.people.parentAccount.signedIn);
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
