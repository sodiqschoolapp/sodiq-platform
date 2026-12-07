import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { changeFirstPassword, checkPage, heading, languageChooser, signIn } from './steps';

async function signedIn(page: Page) {
  const account = accountOf('commentsHeadTutor');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();
}

// docs/spec/04-people.md, Comments tab and the Student comments page; Notes on a student (task
// 11.53): "a class is chosen, its students are listed with the number of journal comments and
// notes of each, and a student opens the list"; "The Super Admin, the Academic Vice Principal,
// the Principal and the Head Tutor write notes on the students of their branch". The Head Tutor of
// the Attendance browser test branch writes a note on a student of 7 Cambridge, sees it in the
// list and in the student's profile, at 1440 and at 375 pixels. All names are invented.
test('the Head Tutor writes a note on a student, sees it counted and in the profile’s Comments tab', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signedIn(page);
  await page.goto('/people');
  await page.getByRole('link', { name: en.people.studentComments.title, exact: true }).click();
  await expect(heading(page, en.people.studentComments.title)).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: en.people.studentComments.class, exact: true }),
  ).toHaveValue(/.+/);
  const row = page.locator('tbody tr').filter({ hasText: 'Normatov Aziz' });
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: 'Normatov Aziz', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Aziz Normatov' });
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: en.people.studentComments.newNote, exact: true }).click();
  const form = panel.getByRole('form', {
    name: en.people.studentComments.newNoteOf.replace('{{name}}', 'Aziz Normatov'),
  });
  await expect(
    form.getByRole('combobox', { name: en.journal.comments.visibility, exact: true }),
  ).toHaveValue('staff');
  await form
    .getByLabel(en.people.studentComments.body, { exact: true })
    .fill('Asked to join the chess club after lessons.');
  await form.getByRole('button', { name: en.form.save, exact: true }).click();
  await expect(form).toHaveCount(0);
  const note = panel.locator('[data-note]').filter({
    hasText: 'Asked to join the chess club after lessons.',
  });
  await expect(note).toHaveCount(1);
  await expect(note).toContainText(en.journal.comments.visibilities.staff);
  // The author edits and archives the own note.
  await expect(note.getByRole('button', { name: en.form.edit, exact: true })).toBeVisible();
  await expect(
    note.getByRole('button', { name: en.people.studentComments.archive, exact: true }),
  ).toBeVisible();
  // The count of notes in the student's row follows.
  await expect(row.locator('td').nth(3)).toHaveText('1');
  await checkPage(page, 'student-comments-record');

  // The same list in the profile's Comments tab.
  await page.goto('/people/students');
  await expect(heading(page, en.people.students.title)).toBeVisible();
  await page
    .locator('tbody tr')
    .filter({ hasText: 'Normatov Aziz' })
    .getByRole('button')
    .first()
    .click();
  const profile = page.getByRole('complementary', { name: 'Aziz Normatov' });
  // The tab's word is clicked, as the other profile tabs are: its label covers the radio.
  await profile.getByText(en.people.students.tabs.comments, { exact: true }).click();
  await expect(
    profile
      .locator('[data-note]')
      .filter({ hasText: 'Asked to join the chess club after lessons.' }),
  ).toHaveCount(1);

  // At phone width the page, its chooser and the panel fit.
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/people/student-comments');
  await expect(heading(page, en.people.studentComments.title)).toBeVisible();
  await page.locator('tbody tr').filter({ hasText: 'Normatov Aziz' }).getByRole('button').click();
  await expect(page.getByRole('complementary', { name: 'Aziz Normatov' })).toBeVisible();
  expect(
    await page.evaluate<boolean>(
      'document.documentElement.scrollWidth <= document.documentElement.clientWidth',
    ),
  ).toBe(true);
});
