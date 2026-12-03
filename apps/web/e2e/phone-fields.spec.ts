import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf, NEW_PASSWORD } from './accounts';
import { heading, languageChooser } from './steps';

// Task 11.46 (the owner's report of teachers whose chosen password did not work; `12`, Devices):
// at phone width a teacher's phone capitalised the login, a field below 16 px made iOS Safari
// zoom, and nothing said whether a forced change stood. All names are invented.
test.use({ viewport: { width: 375, height: 667 } });

/** The computed font size of every field, select and text area of the page, by its name. */
const fieldSizes = (page: Page) =>
  page.evaluate<string[]>(`(() =>
    [...document.querySelectorAll('input, select, textarea')]
      .filter((one) => !['checkbox', 'radio', 'hidden'].includes(one.getAttribute('type') ?? '') && !one.hidden)
      .map((one) => (one.getAttribute('name') ?? one.tagName) + ' ' + getComputedStyle(one).fontSize))()`);

test('signs in with a login typed in capitals, fields at 16 px, and says the forced change stood', async ({
  page,
}) => {
  const account = accountOf('phoneSignIn');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await expect(heading(page, en.signIn.title)).toBeVisible();

  // No field below 16 px at phone width (iOS Safari zooms on such a field); the page's zoom
  // is never switched off.
  const sizes = await fieldSizes(page);
  expect(sizes.length).toBeGreaterThanOrEqual(3);
  for (const size of sizes) expect(size).toMatch(/ 16px$/);
  expect(await page.locator('meta[name="viewport"]').getAttribute('content')).not.toMatch(
    /maximum-scale|user-scalable/,
  );

  // The password field: left as typed by the phone; a Cyrillic warning, in the browser only.
  const password = page.getByLabel(en.signIn.password, { exact: true });
  await expect(password).toHaveAttribute('autocapitalize', 'none');
  await expect(password).toHaveAttribute('autocorrect', 'off');
  await expect(password).toHaveAttribute('spellcheck', 'false');
  await password.fill('пароль');
  await expect(page.getByText(en.password.cyrillic, { exact: true })).toBeVisible();

  // The login as a phone writes it: capitalised, with a space after it.
  const capitalised = `${account.login.toUpperCase()} `;
  await page.getByLabel(en.signIn.login, { exact: true }).fill(capitalised);
  await password.fill(account.password);
  await expect(page.getByText(en.password.cyrillic, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: en.signIn.submit, exact: true }).click();

  // The forced change: a hidden login field for the browser, fields at 16 px, then "Password
  // changed" on the same frame before going on.
  await expect(heading(page, en.password.titleForced)).toBeVisible();
  await expect(page.locator('form input[autocomplete="username"]')).toHaveValue(account.login);
  for (const size of await fieldSizes(page)) expect(size).toMatch(/ 16px$/);
  await page.getByLabel(en.password.currentOneTime, { exact: true }).fill(account.password);
  await page.getByLabel(en.password.new, { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel(en.password.repeat, { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: en.password.submit, exact: true }).click();
  await expect(page.getByText(en.password.changedForced, { exact: true })).toBeVisible();
  await expect(heading(page, en.password.titleForced)).toBeVisible();
  await page.getByRole('button', { name: en.password.continue, exact: true }).click();
  await expect(page).not.toHaveURL(/\/password$/);
  expect(
    await page.evaluate<boolean>(
      '(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)()',
    ),
  ).toBe(false);
});
