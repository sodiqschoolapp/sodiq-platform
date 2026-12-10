import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { changeFirstPassword, heading, languageChooser, signIn } from './steps';
import { codeNow } from './totp';

// Task 11.58 (the owner's spec change of 10 December 2026): `06`, Rules, the
// Warning row ("never blocks generating, publishing or filling a vacancy");
// How surprises are prevented, Impact preview ("by group set, the students of
// the version's blocks who are not placed in a group on a date of the
// version, with the dates; the person publishing acknowledges this warning").
// The publishable grid scene with 7-Ecology shared by 7 Oxford and 7
// Princeton and one student of 7 Oxford in no group of it. All names are
// invented.
test('an Academic Vice Principal publishes a draft with a student not placed after ticking the warning', async ({
  page,
}) => {
  const account = accountOf('unplacedPublish');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.setUp.title)).toBeVisible();
  await page.getByRole('button', { name: en.setUp.start, exact: true }).click();
  const key = await page.locator('dd').innerText();
  await page.getByLabel(en.setUp.code, { exact: true }).fill(codeNow(key));
  await page.getByRole('button', { name: en.setUp.confirm, exact: true }).click();
  await page.getByRole('checkbox', { name: en.setUp.saved }).check();
  await page.getByRole('button', { name: en.setUp.continue, exact: true }).click();
  await expect(heading(page, en.home.title)).toBeVisible();

  const builder = en.timetable.builder;
  const texts = en.timetable.publish;
  await page.goto('/timetable/builder');
  await expect(heading(page, builder.title)).toBeVisible();
  await page.getByRole('button', { name: builder.confirm, exact: true }).click();
  await expect(page.getByText(builder.confirmed, { exact: true })).toBeVisible();

  // The load step lists the row as a warning, not a problem.
  await page.locator('[data-step="load"] button').click();
  await expect(page.locator('[data-warning-row]')).toContainText('1 student not placed');
  await expect(page.locator('[data-problem-row]')).toHaveCount(0);

  await page.locator('[data-step="publish"] button').click();
  await expect(page.locator('[data-can-publish]')).toHaveText(texts.nothingRefused);
  const section = page.locator('[data-unplaced]');
  await expect(section).toContainText(texts.unplaced.title);
  await expect(section.locator('[data-unplaced-student]')).toContainText(
    'Turdiyeva Kamola, 7 Oxford',
  );
  const action = page.getByRole('button', { name: texts.action, exact: true });
  await expect(action).toBeDisabled();
  await expect(page.locator('[data-unplaced-tick-needed]')).toHaveText(texts.unplaced.tickNeeded);
  await page.getByRole('checkbox', { name: texts.unplaced.tick }).check();
  await expect(action).toBeEnabled();
  await action.click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: texts.action, exact: true }).click();

  await expect(page.locator('[data-published]')).toBeVisible();
  await expect(page.locator('[data-step="publish"]')).toContainText(
    en.timetable.load.statuses.published,
  );
});
