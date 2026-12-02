import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { keepSecondStep } from './second-steps';
import { changeFirstPassword, heading, languageChooser, signIn } from './steps';
import { codeNow } from './totp';

// Task 11.41: the bell schedule (`03`, Bell schedule; `06`, Model, Soat). The Academic Vice
// Principal of the "Bell schedule browser test branch" saves Aeroport's bells, 8 soats from 09:00
// to 15:30, from tomorrow; the page then shows them as the version from that date. All names are
// invented.

const at = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const AEROPORT = [0, 1, 2, 3, 4, 5, 6, 7].map(
  (index) => `${at(540 + index * 50)}–${at(580 + index * 50)}`,
);

test('the Academic Vice Principal saves the bell schedule from tomorrow', async ({ page }) => {
  const account = accountOf('bellScheduleVice');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  // The Academic Vice Principal sets up the second step of sign-in first.
  await expect(heading(page, en.setUp.title)).toBeVisible();
  await page.getByRole('button', { name: en.setUp.start, exact: true }).click();
  const key = await page.locator('dd').innerText();
  keepSecondStep(account.login, key);
  await page.getByLabel(en.setUp.code, { exact: true }).fill(codeNow(key));
  await page.getByRole('button', { name: en.setUp.confirm, exact: true }).click();
  await page.getByRole('checkbox', { name: en.setUp.saved }).check();
  await page.getByRole('button', { name: en.setUp.continue, exact: true }).click();
  await expect(heading(page, en.home.title)).toBeVisible();

  await page.goto('/setup');
  await expect(heading(page, en.setup.title)).toBeVisible();
  await page.getByRole('link', { name: en.setup.bellScheduleLink }).click();
  await expect(heading(page, en.setup.bellSchedule.title)).toBeVisible();
  await expect(page.getByText(en.setup.bellSchedule.none)).toBeVisible();

  const form = page.getByRole('region', { name: en.setup.bellSchedule.newVersion });
  const from = await form.getByLabel(en.setup.bellSchedule.from).inputValue();
  await form.getByLabel(en.setup.bellSchedule.soats).fill(AEROPORT.join('\n'));
  await form.getByRole('button', { name: en.form.save }).click();

  const versions = page.getByRole('region', { name: en.setup.bellSchedule.versions });
  await expect(versions.locator('tbody tr')).toHaveCount(1);
  await expect(versions.locator('tbody tr').first()).toContainText('8 periods');
  // The answer of the save shows the version from its date: period 7 at 14:00.
  const inForce = page.getByRole('region', { name: en.setup.bellSchedule.inForce });
  await expect(inForce.locator('tbody tr')).toHaveCount(8);
  await expect(inForce.locator('tbody tr').nth(6)).toHaveText('Period 714:00–14:40');
  expect(from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
