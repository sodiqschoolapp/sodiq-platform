import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf, NEW_PASSWORD } from './accounts';
import {
  currentPage,
  changeFirstPassword,
  heading,
  languageChooser,
  signIn,
  openListFilters,
} from './steps';

async function signedIn(
  page: Page,
  key: 'attendanceTeacher' | 'attendanceTutor' | 'attendanceHeadTutor',
) {
  const account = accountOf(key);
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();
}

// docs/spec/07-journal.md, Entering data: "'All present' marks 1 for every
// student who is not yet marked ... the teacher then types the exceptions";
// docs/spec/edge-cases/journal.md, "A Tutor records why a student was absent"
// (task 6.3). The "Attendance browser test branch" holds a class of three
// students with one lesson yesterday at 08:00 and the class's Tutor. All names
// are invented.
test('a teacher marks all present and an absence, and the Tutor records its reason', async ({
  page,
  browser,
}) => {
  // Three sign-ins (the teacher, the same teacher on a second device, the Tutor) pass the
  // default 30 s on CI, as in the other tests with several sessions.
  test.setTimeout(150_000);
  await signedIn(page, 'attendanceTeacher');
  await page.goto('/journal');
  await page
    .locator('tbody tr')
    .filter({ hasText: '7 Cambridge' })
    .getByRole('button')
    .first()
    .click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);
  await expect(
    page.locator('.ag-row').filter({ hasText: 'Ergasheva Kamola' }).first(),
  ).toBeVisible();

  await page.getByRole('button', { name: en.journal.entry.allPresent, exact: true }).click();
  await expect(page.locator('[data-all-present]')).toContainText('3 students marked present.');
  const marks = page.locator('[row-id]:not([row-id="bottom"]) [col-id$=":a"] [data-mark]');
  await expect(marks).toHaveText(['1', '1', '1']);

  // The exception: Toshmatov is absent from school (0), typed in his A cell.
  const toshmatov = page
    .locator('.ag-row')
    .filter({ hasText: 'Toshmatov Jasur' })
    .first()
    .locator('[col-id$=":a"]')
    .last();
  await toshmatov.click();
  await page.keyboard.press('0');
  await expect(toshmatov.locator('[data-mark]')).toHaveText('0');
  await expect(toshmatov.locator('[data-saved]')).toBeVisible();

  // The Tutor of the class, in a browser of their own.
  const context = await browser.newContext();
  const tutor = await context.newPage();
  await signedIn(tutor, 'attendanceTutor');
  // Task 11.52: the old address opens the Sabablar tab of Class attendance, on the days with no
  // reason yet, over the quarter.
  await tutor.goto('/journal/student-absences');
  await expect(heading(tutor, en.journal.classAttendance.title)).toBeVisible();
  await expect(
    tutor.getByRole('tab', { name: en.journal.classAttendance.tabs.reasons, exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  const row = tutor.locator('tbody tr').filter({ hasText: 'Toshmatov' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(en.journal.classAttendance.notEntered);
  await row.getByRole('button', { name: /Toshmatov/ }).click();
  await tutor.getByRole('button', { name: en.journal.absences.setReason, exact: true }).click();
  const form = tutor.getByRole('form', { name: en.journal.absences.setReason, exact: true });
  await form
    .getByRole('combobox', { name: en.journal.absences.category, exact: true })
    .selectOption('illness');
  await form.getByRole('textbox', { name: en.journal.absences.note, exact: true }).fill('Fever');
  await form.getByRole('button', { name: en.form.save, exact: true }).click();
  // Written: the day leaves the days with no reason, and shows with its reason under All.
  await expect(row).toHaveCount(0);
  await tutor
    .getByRole('radiogroup', { name: en.journal.classAttendance.reasons.show })
    .getByText(/^All \d+$/)
    .click();
  await expect(row).toContainText(en.journal.absences.categories.illness);
  await expect(row).toContainText('Fever');
  // A Tutor of one class gets that class, as before task 11.49: no All classes. The classes
  // choice sits behind the list's Filters button (owner, 4 December 2026).
  await openListFilters(tutor);
  await expect(
    tutor
      .getByRole('combobox', { name: en.journal.absences.classes, exact: true })
      .locator('option'),
  ).toHaveText(['7 Cambridge']);
  await context.close();

  // Task 11.49: the Head Tutor opens on All classes, with the class of each row, at 1440 and 375.
  const headContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const head = await headContext.newPage();
  await signedIn(head, 'attendanceHeadTutor');
  await head.goto('/journal/class-attendance?tab=reasons');
  await expect(heading(head, en.journal.classAttendance.title)).toBeVisible();
  await openListFilters(head);
  const classes = head.getByRole('combobox', { name: en.journal.absences.classes, exact: true });
  await expect(classes).toHaveValue('');
  await expect(classes.locator('option:checked')).toHaveText(en.journal.absences.allClasses);
  const headRow = head.locator('tbody tr').filter({ hasText: 'Toshmatov' });
  await expect(headRow).toHaveCount(1);
  await expect(headRow).toContainText('7 Cambridge');
  await expect(headRow).toContainText(en.journal.absences.categories.illness);
  // The Class filter of the list keeps the class's rows.
  await openListFilters(head);
  await head
    .getByRole('combobox', { name: en.journal.absences.class, exact: true })
    .selectOption({ label: '7 Cambridge' });
  await expect(head).toHaveURL(/f=/);
  await expect(head.locator('tbody tr').filter({ hasText: 'Toshmatov' })).toHaveCount(1);
  await head.setViewportSize({ width: 375, height: 667 });
  await expect(head.locator('tbody tr').filter({ hasText: 'Toshmatov' })).toContainText(
    '7 Cambridge',
  );
  // No sideways scroll of the page at 375 px.
  const wide = await head.evaluate<boolean>(
    '(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)()',
  );
  expect(wide).toBe(false);
  await headContext.close();

  // The teacher sees the category on the 0, never the note.
  await page.reload();
  await expect(toshmatov.locator('[data-reason="illness"]')).toBeVisible();
  await expect(page.getByText('Fever')).toHaveCount(0);

  // Task 8.3a, the Done when: two saves of one cell from two sessions. The same teacher on a
  // second device saves Toshmatov's cell first; this page, read before, types on the old
  // version, is told and sees both values (edge/journal, Saving and working together).
  const second = await browser.newContext();
  const phone = await second.newPage();
  await phone.goto('/sign-in');
  await languageChooser(phone).selectOption('en');
  await signIn(phone, en, accountOf('attendanceTeacher').login, NEW_PASSWORD);
  await expect(heading(phone, en.home.title)).toBeVisible();
  await phone.goto(page.url());
  const phoneCell = phone
    .locator('.ag-row')
    .filter({ hasText: 'Toshmatov Jasur' })
    .first()
    .locator('[col-id$=":a"]')
    .last();
  await phoneCell.click();
  await phone.keyboard.press('2');
  await expect(phoneCell.locator('[data-save-state="saved"]')).toBeVisible();
  await second.close();

  await toshmatov.click();
  await page.keyboard.press('3');
  const dialog = page.getByRole('dialog', { name: en.journal.saving.staleTitle });
  await expect(dialog.locator('[data-stale-stored]')).toContainText('2 (Late)');
  await expect(dialog.locator('[data-stale-mine]')).toContainText('3 (');
  await dialog.getByRole('button', { name: en.journal.saving.useMine, exact: true }).click();
  await expect(toshmatov.locator('[data-mark]')).toHaveText('3');
  await expect(toshmatov.locator('[data-save-state="saved"]')).toBeVisible();
});
