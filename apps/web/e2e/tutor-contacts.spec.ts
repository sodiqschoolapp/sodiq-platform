import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { changeFirstPassword, heading, languageChooser, signIn } from './steps';

// Task 11.47: the Tutor of the class and their phone, for the teachers of the class. In the
// "Timetable screens browser test branch" (task 11.42) Laylo Nazarova teaches Singing to 5
// Cambridge on Wednesdays; the Tutor of 5 Cambridge, from the year's first day, is Gulchehra
// Yusupova with the phone +998 93 555 11 48. All names and phones are invented.

const PHONE = { width: 375, height: 667 };
const COMPUTER = { width: 1440, height: 900 };
const LINE = 'Tutor: Gulchehra Yusupova · +998 93 555 11 48';
const TEL = 'tel:+998935551148';

/** Wednesday of this week in Tashkent: the day of the teacher's Singing lesson. */
function wednesday(): string {
  const today = new Date(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(Date.now()),
  );
  const monday = today.getTime() - ((today.getUTCDay() + 6) % 7) * 86_400_000;
  return new Date(monday + 2 * 86_400_000).toISOString().slice(0, 10);
}

async function expectLine(page: Page, root: string) {
  const line = page.locator(`${root} [data-tutor-contact]`);
  await expect(line).toHaveText(LINE);
  await expect(line.locator('a')).toHaveAttribute('href', TEL);
}

test('the Tutor and their phone in the lesson details and the journal, on a computer and a phone', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const account = accountOf('contactTeacher');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();
  const date = wednesday();

  // On a computer: the clicked lesson's details in the side panel, then its journal.
  await page.setViewportSize(COMPUTER);
  await page.goto(`/timetable/views?kind=teacher&date=${date}&span=week`);
  const grid = page.locator('[data-view-grid]');
  await expect(grid).toBeVisible();
  await grid.locator('[data-cell]').first().click();
  const panel = page.locator('[data-side-panel]');
  await expect(panel.locator('[data-details]')).toContainText('Singing');
  await expectLine(page, '[data-side-panel] [data-details]');
  const open = panel.getByRole('link', { name: en.timetable.views.openJournal });
  await expect(open).toBeVisible();
  await open.click();
  await expect(page).toHaveURL(/\/journal\/[0-9a-f-]{36}\?date=/u);
  await expectLine(page, '[data-journal-header]');
  const journal = page.url();

  // On a phone: the journal in lesson mode keeps the line under its title, and the day's tapped
  // lesson shows it in its details; the phone is a tel: link.
  await page.setViewportSize(PHONE);
  await page.goto(journal);
  await expectLine(page, '[data-journal-header]');
  await page.goto(`/timetable/views?kind=teacher&date=${date}&span=day`);
  await page.locator(`[data-phone-day="${date}"] [data-lesson-row]`).first().click();
  await expectLine(page, '[role="dialog"] [data-details]');
});
