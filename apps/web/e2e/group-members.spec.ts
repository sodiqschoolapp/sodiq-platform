import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { changeFirstPassword, heading, languageChooser, signIn } from './steps';
import { codeNow } from './totp';

// docs/spec/05-classes-groups-subjects.md, Group ("Every student of the
// classes involved must be in exactly one group for that subject; the screen
// lists students not yet placed"; "A bulk screen places students ... into
// groups for one subject and one grade ... at a time");
// docs/spec/edge-cases/students-classes-groups.md ("Bulk placement puts
// students into the smallest suitable group and tags them \"placed
// automatically, review\""); task 3.2b, pull request #92. An Academic Vice
// Principal puts two students of 7 Oxford into 7-G-1 from its panel, then
// places the other two with "Place automatically" on the placement screen,
// where both go into the smaller 7-G-2, tagged for review, and marks one
// reviewed. With SCREENSHOTS=1 the screens are saved for the report under
// docs/screens/3.2b/ (and the class path of task 3.2c, pull request #93,
// under docs/screens/3.2c/). All names are invented.
const SCREENS = path.join(import.meta.dirname, '../../../docs/screens/3.2b');

async function screenshot(page: Page, name: string, folder = SCREENS): Promise<void> {
  if (process.env.SCREENSHOTS !== '1') {
    return;
  }
  await page.waitForTimeout(400);
  mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: path.join(folder, `${name}.png`) });
}

test('an Academic Vice Principal places students into groups by hand and automatically', async ({
  page,
}) => {
  const account = accountOf('groupMembers');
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

  const texts = en.groups;
  // Task 11.29: the Groups page opens by set; "All groups" is the list of every group.
  await page.goto('/groups?by=groups');
  await expect(heading(page, texts.title)).toBeVisible();
  await page.getByRole('button', { name: '7-G-1', exact: true }).click();
  const panel = page.getByRole('complementary', { name: '7-G-1' });
  await expect(panel.getByText(texts.noMembers)).toBeVisible();
  await panel.getByRole('button', { name: texts.putIntoGroup, exact: true }).click();
  const form = panel.getByRole('form', { name: texts.putIntoNamed.replace('{{group}}', '7-G-1') });
  await form.getByRole('checkbox', { name: /Aliyeva Nodira/ }).check();
  await form.getByRole('checkbox', { name: /Bakirova Feruza/ }).check();
  await screenshot(page, 'put-into-group');
  await form.getByRole('button', { name: en.form.save, exact: true }).click();
  await expect(panel.getByText('Aliyeva Nodira', { exact: true })).toBeVisible();
  await expect(panel.getByText('Bakirova Feruza', { exact: true })).toBeVisible();

  // Task 11.29 (`05`, Group sets): the Geometry set of 7 Oxford, opened from the Groups page.
  await page.goto('/groups');
  await page
    .getByRole('row')
    .filter({ hasText: '7 Oxford' })
    .getByRole('button', { name: 'Geometry', exact: true })
    .click();
  await page.getByRole('link', { name: texts.set.open }).click();
  await expect(heading(page, 'Geometry · 7 Oxford')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Davronova Gulchehra' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Aliyeva Nodira' })).toHaveCount(0);
  await screenshot(page, 'placement-screen');
  await page.getByRole('button', { name: texts.placement.automatic, exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Ergasheva Iroda');
  await dialog.getByRole('button', { name: texts.placement.automatic, exact: true }).click();
  await expect(
    page.getByText(texts.placement.placedAutomatically_other.replace('{{n}}', '2')),
  ).toBeVisible();
  await expect(page.getByText(texts.placement.emptyTitle)).toBeVisible();

  // Both went into the smaller group, tagged for review.
  await page.goto('/groups?by=groups');
  await page.getByRole('button', { name: '7-G-2', exact: true }).click();
  const second = page.getByRole('complementary', { name: '7-G-2' });
  await expect(second.getByText(texts.review)).toHaveCount(2);
  await screenshot(page, 'review-tags');
  await second.getByRole('button', { name: texts.markReviewed, exact: true }).first().click();
  await expect(second.getByText(texts.review)).toHaveCount(1);

  // The student list shows the groups.
  await page.goto('/people/students');
  await expect(page.getByRole('row').filter({ hasText: 'Aliyeva Nodira' })).toContainText('7-G-1');
  await expect(page.getByRole('row').filter({ hasText: 'Ergasheva Iroda' })).toContainText('7-G-2');

  // Task 3.2c: a student put into 7 Oxford, which feeds the Geometry groups,
  // goes into the smallest of them at once (both hold two: 7-G-1 by name),
  // tagged for review, and the panel says so with a link to the screen.
  await page.goto('/classes');
  await page
    .getByRole('row')
    .filter({ hasText: '7 Oxford' })
    .getByRole('button', { name: '7 Oxford' })
    .click();
  const classPanel = page.getByRole('complementary', { name: '7 Oxford' });
  await classPanel.getByRole('button', { name: en.classes.putIntoClass, exact: true }).click();
  const placing = classPanel.getByRole('form', {
    name: en.classes.putIntoNamed.replace('{{class}}', '7 Oxford'),
  });
  await placing.getByRole('checkbox', { name: 'Fozilova Komila (9999905)' }).check();
  await placing.getByRole('button', { name: en.form.save, exact: true }).click();
  const notice = classPanel.getByRole('status').filter({
    hasText: en.classes.groupsPlaced_one.replace('{{n}}', '1'),
  });
  await expect(notice).toBeVisible();
  await expect(notice.getByRole('link', { name: en.classes.reviewGroups })).toBeVisible();
  await screenshot(page, 'class-path-groups', path.join(SCREENS, '../3.2c'));
  await page.goto('/groups?by=groups');
  await page.getByRole('button', { name: '7-G-1', exact: true }).click();
  const first = page.getByRole('complementary', { name: '7-G-1' });
  await expect(first.getByText('Fozilova Komila', { exact: true })).toBeVisible();
  await expect(first.getByText(texts.review)).toHaveCount(1);

  // Task 11.29: "Take out of the group" on the set's page. Nothing was entered for Ergasheva
  // Iroda in 7-G-2, so the placement is removed as if it never was, and she is listed under
  // "not placed" again.
  await page.goto('/groups');
  await page
    .getByRole('row')
    .filter({ hasText: '7 Oxford' })
    .getByRole('button', { name: 'Geometry', exact: true })
    .click();
  await page.getByRole('link', { name: texts.set.open }).click();
  await expect(heading(page, 'Geometry · 7 Oxford')).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: '7-G-2' }).first();
  const member = card.getByRole('listitem').filter({ hasText: 'Ergasheva Iroda' });
  await member.getByRole('button', { name: texts.set.takeOut, exact: true }).click();
  // The second: the button of the box that opened, beside the date (tomorrow by default).
  await member.getByRole('button', { name: texts.set.takeOut, exact: true }).last().click();
  await expect(page.getByRole('status').filter({ hasText: texts.set.done.removed })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Ergasheva Iroda' })).toBeVisible();
  await screenshot(page, 'set-take-out', path.join(SCREENS, '../11.29'));
});
