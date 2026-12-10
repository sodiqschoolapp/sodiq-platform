import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { changeFirstPassword, heading, languageChooser, signIn } from './steps';

const COMPUTER = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 667 };

/** A screenshot for the report. */
const shot = async (page: Page, name: string) => {
  const body = await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
  await test.info().attach(name, { body, contentType: 'image/png' });
};

const noSidewaysScroll = (page: Page) =>
  page.evaluate<boolean>(
    '(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)()',
  );

// Task 11.59 (`08`, the Tutor row; `07`, Entering data, Comments; the owner, 10 December 2026).
// The "Class attendance browser test branch": a comment for the tutor on Boboyev Botir at
// yesterday's first lesson, and an acting Tutor of 7 Oxford, who reads it on the home at 375 and
// resolves it with the required note at 1440. All names are invented.
test('the acting Tutor reads a comment for the tutor on the home and resolves it with a note, at 375 and 1440', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const account = accountOf('classAttendanceActing');
  await page.setViewportSize(PHONE);
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();

  const section = page.locator('[data-tutor-comments]');
  await expect(section.getByRole('heading', { name: en.home.tutorComments.title })).toBeVisible();
  const comment = section.locator('[data-tutor-comment]');
  await expect(comment).toHaveCount(1);
  await expect(comment).toContainText('Boboyev Botir');
  await expect(comment).toContainText('Did not bring the atlas for the third time');
  await expect(comment).toContainText('Regional geography');
  await expect(comment).toContainText('Rashidov Farrux');
  const resolve = comment.getByRole('button', { name: /Boboyev Botir/ });
  await expect(resolve).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  await shot(page, 'tutor-comments-375');

  await page.setViewportSize(COMPUTER);
  await shot(page, 'tutor-comments-1440');
  await resolve.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Did not bring the atlas for the third time');
  // The note is required: Resolve with none sends nothing and says so.
  const note = dialog.getByRole('textbox', { name: en.home.tutorComments.note });
  await dialog.getByRole('button', { name: en.home.tutorComments.resolve, exact: true }).click();
  await expect(note).toHaveAttribute('aria-invalid', 'true');
  await note.fill('Talked to his parents; he will bring it tomorrow');
  await shot(page, 'tutor-comments-dialog-1440');
  await dialog.getByRole('button', { name: en.home.tutorComments.resolve, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // Resolved: no comment is open, so the section leaves the home.
  await expect(page.locator('[data-tutor-comments]')).toHaveCount(0);
  await page.reload();
  await expect(heading(page, en.home.title)).toBeVisible();
  await expect(page.locator('[data-tutor-comments]')).toHaveCount(0);
});
