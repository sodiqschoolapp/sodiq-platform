import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf, type AccountKey } from './accounts';
import { changeFirstPassword, heading, languageChooser, panelAction, signIn } from './steps';
import { codeNow } from './totp';

const noSidewaysScroll = (page: Page) =>
  page.evaluate<boolean>(
    '(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)()',
  );

async function signedIn(page: Page, key: AccountKey) {
  const account = accountOf(key);
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  if (key === 'transferVice') {
    // The Academic Vice Principal sets up the second step of sign-in first.
    await expect(heading(page, en.setUp.title)).toBeVisible();
    await page.getByRole('button', { name: en.setUp.start, exact: true }).click();
    const secret = await page.locator('dd').innerText();
    await page.getByLabel(en.setUp.code, { exact: true }).fill(codeNow(secret));
    await page.getByRole('button', { name: en.setUp.confirm, exact: true }).click();
    await page.getByRole('checkbox', { name: en.setUp.saved }).check();
    await page.getByRole('button', { name: en.setUp.continue, exact: true }).click();
  }
  await expect(heading(page, en.home.title)).toBeVisible();
}

/** The next weekday (Monday to Friday) after today in Tashkent, as YYYY-MM-DD. */
function nextWeekday(): string {
  const dayMs = 24 * 60 * 60 * 1000;
  for (let ahead = 1; ahead < 8; ahead += 1) {
    const moment = Date.now() + ahead * dayMs;
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(moment);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (weekday >= 1 && weekday <= 5) return date;
  }
  throw new Error('No weekday ahead.');
}

// Task 11.62: docs/spec/03-school-setup.md, Transfer dates ("The Academic Vice Principal and the
// Super Admin add and remove them ... The list is shown to the Head Tutor in the move dialog");
// docs/spec/04-people.md, Movements, Class transfers by the Head Tutor ("The effective date must
// be one of the branch's transfer dates ... at most twice in an academic year"). The Academic
// Vice Principal adds a transfer date at 1440 × 900; the Head Tutor moves the seeded student of
// 7 Oxford to 7 Yale on it at 375 px. All names are invented.
test('the Academic Vice Principal adds a transfer date and the Head Tutor moves a student on it', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const date = nextWeekday();
  const vice = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signedIn(vice, 'transferVice');
  await vice.goto('/setup/transfer-dates');
  await expect(heading(vice, en.setup.transferDates.title)).toBeVisible();
  const form = vice.getByRole('form', { name: en.setup.transferDates.addTitle });
  await form.getByLabel(en.setup.transferDates.date, { exact: true }).fill(date);
  await form.getByRole('button', { name: en.form.save, exact: true }).click();
  await expect(vice.locator('tbody tr')).toHaveCount(1);
  await vice.close();

  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await signedIn(page, 'transferHeadTutor');
  await page.goto('/people/students');
  await page.getByRole('button', { name: 'Ismoilova Sarvinoz', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Sarvinoz Ismoilova' });
  const moves = en.people.students.moves;
  await (await panelAction(panel, moves.moveClass)).click();
  const move = panel.getByRole('form', { name: moves.moveClass });
  await expect(move.getByText(moves.headTutorLeft_other.replace('{{count}}', '2'))).toBeVisible();
  await move.getByLabel(moves.toClass, { exact: true }).selectOption({ label: '7 Yale' });
  await move.getByLabel(moves.transferDate, { exact: true }).selectOption(date);
  expect(await noSidewaysScroll(page)).toBe(true);
  await move.getByRole('button', { name: en.form.save, exact: true }).click();
  await expect(panel.getByText(/Moves to 7 Yale on/)).toBeVisible();
  // The Head Tutor changes or cancels own move.
  await expect(
    await panelAction(panel, moves.cancel.replace('{{target}}', '7 Yale')),
  ).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
});
