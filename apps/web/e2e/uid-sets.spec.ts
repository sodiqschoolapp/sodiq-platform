import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf, type AccountKey } from './accounts';
import { changeFirstPassword, heading, languageChooser, signIn } from './steps';
import { codeNow } from './totp';

const noSidewaysScroll = (page: Page) =>
  page.evaluate<boolean>(
    '(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)()',
  );

/** Signs in a seeded account that sets up the second step of sign-in first (its role needs it). */
async function signedIn(page: Page, key: AccountKey) {
  const account = accountOf(key);
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.setUp.title)).toBeVisible();
  await page.getByRole('button', { name: en.setUp.start, exact: true }).click();
  const secret = await page.locator('dd').innerText();
  await page.getByLabel(en.setUp.code, { exact: true }).fill(codeNow(secret));
  await page.getByRole('button', { name: en.setUp.confirm, exact: true }).click();
  await page.getByRole('checkbox', { name: en.setUp.saved }).check();
  await page.getByRole('button', { name: en.setUp.continue, exact: true }).click();
  await expect(heading(page, en.home.title)).toBeVisible();
}

/** Today in Tashkent, as YYYY-MM-DD. */
const today = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(Date.now());

/** Adds a student of 7 Oxford from today through the side panel's form, with or without a contract. */
async function addStudent(page: Page, last: string, first: string, contract: boolean) {
  // While the list is empty its empty state offers the same button.
  await page.getByRole('button', { name: en.people.students.add, exact: true }).first().click();
  const form = page.getByRole('form', { name: en.people.students.newTitle });
  // Task 11.10: the form has no UID field; the system gives it.
  await expect(form.getByLabel(en.people.students.uid, { exact: true })).toHaveCount(0);
  await form.getByLabel(en.people.students.lastName, { exact: true }).fill(last);
  await form.getByLabel(en.people.students.firstName, { exact: true }).fill(first);
  await form.getByLabel(en.people.students.sex, { exact: true }).selectOption('female');
  await form.getByLabel(en.people.students.grade, { exact: true }).selectOption('7');
  await form.getByLabel(en.people.students.startsOn, { exact: true }).fill(today());
  await form
    .getByLabel(en.people.students.class, { exact: true })
    // The one class of the branch, 7 Oxford.
    .selectOption({ index: 1 });
  if (contract) {
    await form.getByLabel(en.people.students.contractNumber, { exact: true }).fill(`UID-${last}`);
    await form.getByLabel(en.people.students.contractSignedOn, { exact: true }).fill(today());
  }
  await form.getByRole('button', { name: en.form.save, exact: true }).click();
  await expect(page.getByRole('button', { name: `${last} ${first}`, exact: true })).toBeVisible();
}

// Task 11.10: docs/spec/04-people.md, UID sets ("A student gets a UID when the record holds both
// a class and a contract with its number and date, in the same save that completes them ... until
// then the student has no UID, and lists show —"; "The Super Admin sees the table"). The Academic
// Vice Principal adds two students at 1440 × 900, one with a contract and one without; the Super
// Admin reads the UID sets at 375 px. All names are invented.
test('the system gives a UID with the contract, "—" without, and the Super Admin reads the sets', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const vice = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signedIn(vice, 'uidVice');
  await vice.goto('/people/students');
  await expect(heading(vice, en.people.students.title)).toBeVisible();

  await addStudent(vice, 'Shodmonova', 'Gulruh', true);
  await vice.getByRole('button', { name: 'Shodmonova Gulruh', exact: true }).click();
  const given = vice.getByRole('complementary', { name: 'Gulruh Shodmonova' });
  await expect(given.getByText(/^2607[0-9]{3}$/)).toBeVisible();
  const uid = await given.getByText(/^2607[0-9]{3}$/).innerText();
  const row = vice.locator('tbody tr', { hasText: 'Shodmonova Gulruh' });
  await expect(row).toContainText(uid);

  await addStudent(vice, 'Rustamova', 'Zarina', false);
  await vice.getByRole('button', { name: 'Rustamova Zarina', exact: true }).click();
  const waiting = vice.getByRole('complementary', { name: 'Zarina Rustamova' });
  await expect(
    waiting.getByText(`— · ${en.people.students.uidWaiting.contract}`, { exact: true }),
  ).toBeVisible();
  // No correction is offered while the system will give the UID.
  await expect(
    waiting.getByRole('button', { name: en.people.students.uidTitle, exact: true }),
  ).toHaveCount(0);
  await expect(vice.locator('tbody tr', { hasText: 'Rustamova Zarina' })).toContainText('—');
  await vice.close();

  const admin = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await signedIn(admin, 'uidAdmin');
  await admin.goto('/setup/uid-sets');
  await expect(heading(admin, en.setup.uidSets.title)).toBeVisible();
  const seventh = admin.locator('tbody tr[data-grade="7"]');
  await expect(seventh).toContainText('2607XXX');
  // The last number given is the one the student above holds, or a later one of a parallel test.
  await expect(seventh.locator('td').nth(2)).toHaveText(/^2607[0-9]{3}$/);
  expect(Number((await seventh.locator('td').nth(2).innerText()).slice(4))).toBeGreaterThanOrEqual(
    Number(uid.slice(4)),
  );
  await expect(admin.locator('tbody tr')).toHaveCount(12);
  expect(await noSidewaysScroll(admin)).toBe(true);
});
