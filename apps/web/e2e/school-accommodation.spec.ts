import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { changeFirstPassword, heading, languageChooser, panelAction, signIn } from './steps';
import { codeNow } from './totp';

async function signedIn(page: Page) {
  const account = accountOf('accommodationVice');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  // The Academic Vice Principal sets up the second step at the first sign-in.
  await expect(heading(page, en.setUp.title)).toBeVisible();
  await page.getByRole('button', { name: en.setUp.start, exact: true }).click();
  const key = await page.locator('dd').innerText();
  await page.getByLabel(en.setUp.code, { exact: true }).fill(codeNow(key));
  await page.getByRole('button', { name: en.setUp.confirm, exact: true }).click();
  await page.getByRole('checkbox', { name: en.setUp.saved }).check();
  await page.getByRole('button', { name: en.setUp.continue, exact: true }).click();
  await expect(heading(page, en.home.title)).toBeVisible();
}

const texts = en.people.students;
const filtered = (value: 'yes' | 'no') =>
  `/people/students?f=${encodeURIComponent(JSON.stringify({ accommodation: value }))}`;

// Task 11.60: docs/spec/04-people.md, Student record (Personal: "school accommodation (a switch
// ...; off, meaning no, by default, and turned on for a student who stays)"; Filters: "...,
// school accommodation"). The Academic Vice Principal of the Class attendance branch finds every
// student at "No", turns on the accommodation of Davronova Dilnoza on the record's form, sees
// "Yes" in the Overview and filters the list by it, at 1440 × 900 and at 375 px. All names are
// invented.
test('an Academic Vice Principal turns on a student’s school accommodation and filters the list by it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signedIn(page);

  // Every student of the branch starts at "No".
  await page.goto(filtered('yes'));
  await expect(heading(page, texts.title)).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(0);
  await page.goto(filtered('no'));
  await expect(page.locator('tbody tr')).toHaveCount(3);

  await page.getByRole('button', { name: 'Davronova Dilnoza', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Dilnoza Davronova' });
  const term = panel.locator('dt', { hasText: texts.schoolAccommodation });
  await expect(term.locator('xpath=following-sibling::dd[1]')).toHaveText(texts.no);
  await (await panelAction(panel, en.form.edit)).click();
  const form = panel.getByRole('form');
  const box = form.getByRole('checkbox', { name: texts.staysInAccommodation, exact: true });
  await expect(box).not.toBeChecked();
  await box.check();
  await form.getByRole('button', { name: en.form.save, exact: true }).click();
  await expect(panel.getByRole('form')).toHaveCount(0);
  await expect(term.locator('xpath=following-sibling::dd[1]')).toHaveText(texts.yes);

  await page.goto(filtered('yes'));
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody tr').first()).toContainText('Davronova Dilnoza');
  await page.goto(filtered('no'));
  await expect(page.locator('tbody tr')).toHaveCount(2);

  // At phone width the filtered list and the Overview row are there too.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(filtered('yes'));
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Davronova Dilnoza', exact: true }).click();
  const small = page.getByRole('complementary', { name: 'Dilnoza Davronova' });
  await expect(
    small
      .locator('dt', { hasText: texts.schoolAccommodation })
      .locator('xpath=following-sibling::dd[1]'),
  ).toHaveText(texts.yes);
  // No sideways scroll at phone width.
  expect(
    await page.evaluate<boolean>(
      '(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)()',
    ),
  ).toBe(true);
});
