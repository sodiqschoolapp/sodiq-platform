import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { currentPage, changeFirstPassword, heading, languageChooser, signIn } from './steps';

// The owner, 20 November 2026: the lesson is edited in the journal in one lesson editor, its
// topic and its works written into the lesson's plan item (before: the lesson card opened the plan's
// form, task 10.8). The "Lesson card plan browser test branch" holds a lesson yesterday ("Map
// scales") and one today at 00:05 with no plan item. All names are invented.
test('the teacher writes the topic and gives a homework in the lesson editor and finds both in the plan', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const account = accountOf('cardPlanTeacher');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();

  await page
    // Task 11.45, design D: the row of the lesson is the link to its journal.
    .locator('[data-home-today] a[data-row-link]')
    .first()
    .click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);
  const journalId = /\/journal\/([0-9a-f-]+)/.exec(page.url())?.[1] ?? '';
  expect(journalId).not.toBe('');

  // Today's lesson: its row has no item yet.
  const today = await page.locator('.ag-header-cell[col-id$=":a"]').last().getAttribute('col-id');
  await page
    .locator(`.ag-header-cell[col-id="${today ?? ''}"]`)
    .getByRole('button', { name: en.journal.card.open, exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  // The owner, 5 December 2026: the topic is saved as it is typed, with no Save button.
  await dialog.getByLabel(en.journal.card.topic, { exact: true }).fill('Scale bars');
  await expect(dialog.locator('[data-lesson-mode-topic-state="saved"]')).toHaveCount(1);
  await expect(
    dialog.getByRole('button', { name: en.journal.editor.saveTopic, exact: true }),
  ).toHaveCount(0);
  await dialog.getByRole('button', { name: en.journal.editor.addHomework, exact: true }).click();
  const homeworkTitle = dialog.getByLabel(en.journal.works.homeworkTitle, { exact: true }).last();
  await homeworkTitle.fill('Measure the route');
  await homeworkTitle.press('Enter');
  // Task 11.24: the editor lists the homework in its one Homework section (`09`, In the journal),
  // its title a field saved while typing.
  await expect(
    dialog
      .getByRole('region', { name: en.journal.card.homeworks, exact: true })
      .getByLabel(en.journal.editor.totalOf.replace('{{name}}', 'Measure the route'), {
        exact: true,
      }),
  ).toHaveCount(1);
  await dialog.getByRole('button', { name: en.journal.entry.close, exact: true }).click();

  // The plan holds the same item: its topic and the homework.
  await page.goto(`/plans/${journalId}`);
  const row = page.locator('tbody tr').filter({ hasText: 'Scale bars' });
  await expect(row).toHaveCount(1);
  await row.getByRole('button').first().click();
  const panel = page.getByRole('complementary', { name: 'Row' });
  // The owner, 5 December 2026: the row opens in its fields (topic, classworks, homeworks only).
  await expect(panel.getByRole('textbox', { name: en.plans.plan.topic })).toHaveValue('Scale bars');
  await expect(panel.getByRole('textbox', { name: 'Homework 1' })).toHaveValue('Measure the route');
});
