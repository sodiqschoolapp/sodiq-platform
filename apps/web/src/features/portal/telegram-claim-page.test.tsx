import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, refusal, renderApp, sessionOf } from '@/testing/render-app';
import { captureTelegramLaunch, forgetTelegramLaunch } from './telegram';

// Task 11.36, pull request #424: the mini app's "Choose your password" page that the bot's button
// opens (`10`, Signing up through the bot, step 7). All names, logins, keys and launch data are
// invented; the server checks the signature and the key, the page only hands them on.
const LAUNCH = 'auth_date=1793000000&query_id=AAHinvented&user=%7B%22id%22%3A7001%7D&hash=ab12';
const KEY = 'Inventedkey0123456789-Inventedkey0123456789'.slice(0, 43);
const ADDRESS = `/portal/telegram/claim?key=${KEY}&login=d.karimova`;
const PARENT = sessionOf({
  login: 'd.karimova',
  kind: 'parent',
  fullName: 'Dilfuza Karimova',
  assignments: [],
  branches: [],
});

function launched() {
  captureTelegramLaunch(`#tgWebAppData=${encodeURIComponent(LAUNCH)}&tgWebAppVersion=8.0`);
}

const type = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

describe('the claim page of the mini app', () => {
  afterEach(() => {
    forgetTelegramLaunch();
  });

  it('shows the login read only and the rule, and saves the password with the key and the launch', async () => {
    launched();
    const calls = fakeApi({
      'GET /api/auth/session': () => refusal('not_signed_in', 401),
      'POST /api/auth/sign-in': () => refusal('telegram_sign_in_needed', 401),
      'POST /api/telegram/claim': () => json(PARENT),
      'GET /api/portal/children': () => json({ children: [] }),
    });
    renderApp(ADDRESS);
    const login = await screen.findByLabelText(en.signIn.login);
    expect((login as HTMLInputElement).value).toBe('d.karimova');
    expect((login as HTMLInputElement).readOnly).toBe(true);
    // Task 11.46: the login beside the new password, so the browser saves it under the account;
    // the password fields left as typed by a phone.
    expect(login.getAttribute('autocomplete')).toBe('username');
    for (const field of document.querySelectorAll('input[type="password"]')) {
      expect(field.getAttribute('autocapitalize')).toBe('none');
      expect(field.getAttribute('autocorrect')).toBe('off');
      expect(field.getAttribute('spellcheck')).toBe('false');
    }
    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(2);
    expect(screen.getByText(en.password.rule.replace('{{min}}', '8'))).toBeDefined();

    type(en.password.new, 'chosen-pass-1');
    type(en.password.repeat, 'chosen-pass-2');
    fireEvent.click(screen.getByRole('button', { name: en.portal.claim.submit }));
    expect(await screen.findByText(en.password.mismatch)).toBeDefined();
    expect(calls.some((call) => call.route === 'POST /api/telegram/claim')).toBe(false);

    type(en.password.repeat, 'chosen-pass-1');
    fireEvent.click(screen.getByRole('button', { name: en.portal.claim.submit }));
    await screen.findByText(en.portal.noChild);
    expect(calls.find((call) => call.route === 'POST /api/telegram/claim')?.body).toEqual({
      telegramInitData: LAUNCH,
      key: KEY,
      password: 'chosen-pass-1',
    });
  });

  it.each([
    ['claim_key_invalid', 410],
    ['account_has_password', 409],
    ['claim_not_allowed', 409],
    ['telegram_chat_linked', 409],
  ] as const)('says what to do on %s', async (code, status) => {
    launched();
    fakeApi({
      'GET /api/auth/session': () => refusal('not_signed_in', 401),
      'POST /api/auth/sign-in': () => refusal('telegram_sign_in_needed', 401),
      'POST /api/telegram/claim': () => refusal(code, status),
    });
    renderApp(ADDRESS);
    await screen.findByLabelText(en.signIn.login);
    type(en.password.new, 'chosen-pass-1');
    type(en.password.repeat, 'chosen-pass-1');
    fireEvent.click(screen.getByRole('button', { name: en.portal.claim.submit }));
    await waitFor(() => {
      expect(screen.getByText(en.errors[code])).toBeDefined();
    });
  });

  it('opens the portal at once for a chat already linked, with no form and no claim', async () => {
    // The owner, 1 December 2026: the bot's "Open the app" pressed again after the password was
    // chosen showed "Choose your password" again.
    launched();
    const calls = fakeApi({
      'GET /api/auth/session': () => refusal('not_signed_in', 401),
      'POST /api/auth/sign-in': () => json(PARENT),
      'GET /api/portal/children': () => json({ children: [] }),
    });
    renderApp(ADDRESS);
    await screen.findByText(en.portal.noChild);
    expect(screen.queryByLabelText(en.password.new)).toBeNull();
    expect(calls.find((call) => call.route === 'POST /api/auth/sign-in')?.body).toEqual({
      telegramInitData: LAUNCH,
    });
    expect(calls.some((call) => call.route === 'POST /api/telegram/claim')).toBe(false);
  });

  it('shows the form with what failed when the sign-in by Telegram fails otherwise', async () => {
    launched();
    fakeApi({
      'GET /api/auth/session': () => refusal('not_signed_in', 401),
      'POST /api/auth/sign-in': () => refusal('account_locked', 403),
    });
    renderApp(ADDRESS);
    expect(await screen.findByLabelText(en.password.new)).toBeDefined();
    expect(screen.getByText(en.errors.account_locked)).toBeDefined();
  });

  it('says to open the page from the bot outside Telegram or without a key', async () => {
    fakeApi({ 'GET /api/auth/session': () => refusal('not_signed_in', 401) });
    renderApp(ADDRESS);
    expect(await screen.findByText(en.portal.claim.openFromBot)).toBeDefined();
    expect(screen.queryByLabelText(en.password.new)).toBeNull();
  });
});
