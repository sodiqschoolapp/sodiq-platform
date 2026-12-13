import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import {
  changeFirstPassword,
  currentPage,
  heading,
  languageChooser,
  panelAction,
  signIn,
} from './steps';
import { codeNow } from './totp';

const noSidewaysScroll = (page: Page) =>
  page.evaluate<boolean>(
    '(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)()',
  );

// Task 11.61: docs/spec/07-journal.md, Comments-only journals: "A journal of a comments-only
// subject shows the student list and one column per dated lesson, each cell holding the note to
// the student for that lesson ... Lesson mode shows the student list with the comment button
// only." The seeded Rhetoric of the "Comments-only browser test branch" became comments only
// after its marks were written, so they are kept and hidden; its teacher reads the note of
// yesterday in the grid at 1440 × 900 and the lesson's list at 375 px. All names are invented.
test('a teacher reads a comments-only journal: notes only, in the grid and in lesson mode', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const account = accountOf('notesTeacher');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();

  // The first lesson of today is Rhetoric, at 08:00; its row opens its journal.
  await page.locator('[data-home-today] a[data-row-link]').first().click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);
  const exit = page.getByRole('button', { name: en.journal.page.exitFullScreen, exact: true });
  if (await exit.isVisible()) await exit.click();
  await expect(heading(page, '7 Oxford · Rhetoric')).toBeVisible();
  const row = page.locator('.ag-row').filter({ hasText: 'Ergasheva Shahzoda' }).first();
  await expect(row).toContainText('Spoke clearly and calmly');
  // The kept marks are not shown: no 1 in any lesson cell of the row.
  await expect(row.locator('[data-mark]')).toHaveCount(0);
  // No legend of marks or weights.
  await expect(page.locator('[data-journal-legend]')).toHaveCount(0);

  // At phone width, lesson mode of yesterday lists the students with the comment button only.
  // The full-screen grid is left first: a window in full screen cannot be resized.
  await page.evaluate(
    '(async () => { if (document.fullscreenElement !== null) await document.exitFullscreen(); })()',
  );
  const yesterday = await page.evaluate(() => {
    const now = new Date(Date.now() + 5 * 3_600_000 - 86_400_000);
    return now.toISOString().slice(0, 10);
  });
  const url = new URL(page.url());
  url.searchParams.set('mode', 'lesson');
  url.searchParams.set('date', yesterday);
  url.searchParams.delete('view');
  await page.goto(url.toString());
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  const list = page.locator('[data-lesson-mode-list="notes"]');
  await expect(list).toBeVisible();
  await expect(list.locator('[data-student]')).toHaveCount(2);
  await expect(
    page.getByRole('button', { name: en.journal.entry.allPresent, exact: true }),
  ).toHaveCount(0);
  expect(await noSidewaysScroll(page)).toBe(true);
});

async function viceSignedIn(page: Page) {
  const account = accountOf('notesVice');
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

const subjectsText = en.setup.subjects;

// Task 11.61: docs/spec/edge-cases/journal.md, Comments-only journals: "the person is shown their
// numbers per quarter and kind and chooses Keep or Delete ... the Academic Vice Principal can only
// keep". The branch's Academic Vice Principal makes the seeded Etiquette comments only, sees the
// attendance marks of the first quarter and keeps them, at 1440 × 900, and reads the subject at
// 375 px. All names are invented.
test('an Academic Vice Principal makes a subject comments only and keeps its entries', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await viceSignedIn(page);
  await page.goto('/setup/subjects');
  await expect(heading(page, subjectsText.title)).toBeVisible();
  await page.getByRole('button', { name: 'Etiquette', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Etiquette' });
  await (await panelAction(panel, en.form.edit)).click();
  const form = panel.getByRole('form');
  await form.getByLabel(subjectsText.journalType, { exact: true }).selectOption('comments_only');
  await form.getByRole('button', { name: en.form.save, exact: true }).click();

  const dialog = page.getByRole('form', { name: subjectsText.entries.title });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-entry-counts] li[data-kind="attendance"]')).toContainText(
    subjectsText.entries.kinds.attendance,
  );
  // The Academic Vice Principal can only keep.
  await expect(
    dialog.getByRole('button', { name: subjectsText.entries.delete, exact: true }),
  ).toHaveCount(0);
  await dialog.getByRole('button', { name: subjectsText.entries.keep, exact: true }).click();
  await expect(panel.getByRole('form')).toHaveCount(0);
  await expect(panel).toContainText(subjectsText.journalTypes.comments_only);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/setup/subjects');
  await page.getByRole('button', { name: 'Etiquette', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Etiquette' })).toContainText(
    subjectsText.journalTypes.comments_only,
  );
  expect(await noSidewaysScroll(page)).toBe(true);
});

// Task 11.63: docs/spec/10-portal-notifications-release-2.md, Grades: "the comments marked
// "visible to parents""; What parents see: "A parent never sees staff-only comments". The mother
// of the first student of Oxford opens Grades at 375 px: Rhetoric, comments only, says so in its
// row, with no result, attendance or "provisional", and opens to the note of yesterday visible to
// parents, never the staff-only note of the day before. All names are invented.
test('a parent reads the notes of a comments-only subject on the Grades page at phone width', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 375, height: 812 });
  const account = accountOf('notesParent');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(page).toHaveURL(/\/portal\/[0-9a-f-]+\/today$/);
  await page.goto(page.url().replace(/\/today$/, '/grades'));
  // The switch's label covers its radio, as in portal.spec.ts.
  await page
    .getByRole('radio', { name: en.portal.grades.views.quarter, exact: true })
    .check({ force: true });
  const row = page.locator('li[data-subject-row]').filter({ hasText: 'Rhetoric' });
  await expect(row.locator('[data-comments-only]')).toHaveText(
    en.portal.grades.commentsOnlyShort,
  );
  await expect(row.locator('[data-result]')).toHaveCount(0);
  await expect(row.locator('[data-subject-state]')).toHaveCount(0);
  await row.getByRole('button').click();
  const notes = row.locator('[data-lesson-note]');
  await expect(notes).toHaveCount(1);
  await expect(notes).toContainText('Spoke clearly and calmly');
  await expect(row).not.toContainText('Staff only: spoke too fast');
  await expect(row.locator('[data-figure]')).toHaveCount(0);
  await expect(row.locator('[data-score]')).toHaveCount(0);
  await expect(row).not.toContainText(en.portal.grades.scores);
  expect(await noSidewaysScroll(page)).toBe(true);
});
