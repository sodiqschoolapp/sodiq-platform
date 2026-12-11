import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { changeFirstPassword, heading, languageChooser, signIn } from './steps';

const COMPUTER = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 667 };

async function signedIn(page: Page, key: 'classAttendanceTutor' | 'classAttendanceHeadTutor') {
  const account = accountOf(key);
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();
}

/** A school date in Tashkent, `offset` days from today. */
const day = (offset: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(
    Date.now() + offset * 86_400_000,
  );

/** A screenshot for the report's comparison with the frames (task 11.51). */
const shot = async (page: Page, name: string) => {
  const body = await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
  await test.info().attach(name, { body, contentType: 'image/png' });
};

const noSidewaysScroll = (page: Page) =>
  page.evaluate<boolean>(
    '(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)()',
  );

// Task 11.50 (the proposed `07` text, Class attendance; the proposed `08` text, the Tutor row).
// The "Class attendance browser test branch": 7 Oxford of three students; yesterday two lessons
// (Abdullayev 0 and 0, Boboyev 1 and 1, Davronova 3 and 1), today one at 00:05 (Abdullayev 0,
// Boboyev 1, Davronova 3). All names are invented.
test('the Tutor writes a reason from the home list, and reads the class’s day on the page at 1440 and 375', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize(COMPUTER);
  await signedIn(page, 'classAttendanceTutor');

  // The home: the two students with a 0 or 3 today, with no reason yet.
  const list = page.locator('[data-absent-today]');
  await expect(list.getByRole('heading', { name: en.home.absentToday.title })).toBeVisible();
  const rows = list.locator('[data-absent-student]');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Abdullayev Anvar');
  await expect(rows.nth(1)).toContainText('Davronova Dilnoza');
  await expect(page.locator('[data-card="tutor-class"]')).toHaveCount(0);
  await expect(page.locator('[data-card="early-warning"]')).toHaveCount(0);
  // Task 11.52: yesterday's absences have no reason yet: the section under today's list.
  const missing = page.locator('[data-missing-reasons]');
  await expect(missing.getByRole('heading', { name: en.home.missingReasons.title })).toBeVisible();
  await expect(missing.locator(`[data-missing-day="${day(-1)}"]`)).toHaveCount(2);
  await shot(page, 'tutor-home-1440');
  await rows.nth(1).getByRole('button', { name: en.home.absentToday.write, exact: true }).click();
  const card = page.getByRole('dialog');
  await expect(card).toBeVisible();
  await card.getByRole('combobox').selectOption('family');
  await card.getByRole('textbox').fill('A wedding in the family');
  await card.getByRole('button', { name: en.form.save, exact: true }).click();
  await expect(card).toHaveCount(0);
  // Task 11.51: the category and the note, as the frame writes them.
  await expect(rows.nth(1).locator('[data-absent-reason="true"]')).toHaveText(
    `${en.journal.absences.categories.family} · A wedding in the family`,
  );

  // The page, from the menu, on yesterday: one row per student, the day and its reason.
  await page.getByRole('link', { name: en.menu.class_attendance }).first().click();
  await expect(heading(page, en.journal.classAttendance.title)).toBeVisible();
  await page.goto(`/journal/class-attendance?date=${day(-1)}`);
  const grid = page.locator('[data-class-attendance-grid]');
  await expect(grid.locator('tbody tr')).toHaveCount(3);
  const abdullayev = grid.locator('tbody tr').filter({ hasText: 'Abdullayev' });
  await expect(abdullayev.locator('[data-day] > div').first()).toHaveText('0/2');
  // A 0 opens the card below the cell, with the lessons the day's reason covers.
  const zero = abdullayev.locator('[data-opens-day]').first();
  await zero.click();
  await expect(card).toHaveAttribute('data-day-card', 'down');
  // The seeded lessons have no soat of the bell schedule: named by their start (task 11.51).
  await expect(card.locator('[data-day-covers]')).toHaveText(
    'The reason covers the lessons at 08:00 and 08:55',
  );
  // Task 11.51: 380 wide with a border, and the cell's button keeps its outline while it is open.
  expect((await card.boundingBox())?.width).toBe(380);
  await expect(zero).toHaveAttribute('data-open', 'true');
  await shot(page, 'tutor-card-down-1440');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(zero).toBeFocused();
  // A reason saved from the card is the day's one record: the 0 then shows the document icon.
  await expect(zero).not.toHaveAttribute('data-has-reason', 'true');
  await zero.click();
  await card.getByRole('combobox').selectOption('illness');
  // Task 11.59: a reason needs its text whatever the category.
  await card.getByRole('textbox').fill('Fever');
  await card.getByRole('button', { name: en.form.save, exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect(zero).toHaveAttribute('data-has-reason', 'true');
  await expect(zero.locator('svg')).toBeVisible();
  await expect(abdullayev.locator('[data-reason]')).toHaveText(
    en.journal.absences.categories.illness,
  );
  // In a short window, a cell near the bottom opens the card above it.
  await page.setViewportSize({ width: 1440, height: 420 });
  const three = grid
    .locator('tbody tr')
    .filter({ hasText: 'Davronova' })
    .locator('[data-opens-day]');
  await three.evaluate('(element) => element.scrollIntoView({ block: "end" })');
  await three.click();
  await expect(card).toHaveAttribute('data-day-card', 'up');
  await card.getByRole('button', { name: en.journal.classAttendance.card.close }).click();
  await expect(card).toHaveCount(0);

  // Task 11.52: one menu item lit on the page, not Jurnal as well.
  const lit = page
    .getByRole('navigation', { name: en.layout.menu })
    .locator('a[aria-current="page"]');
  await expect(lit).toHaveCount(1);
  await expect(lit).toHaveAccessibleName(en.menu.class_attendance);

  // Task 11.52: the week of yesterday, by the switch; yesterday's two lessons as small squares.
  // The switch's word, as a person clicks it: its radio follows the address a moment later.
  const views = page.getByRole('radiogroup', { name: en.journal.classAttendance.week.view });
  await views.getByText(en.journal.classAttendance.week.week, { exact: true }).click();
  await expect(
    page.getByRole('radio', { name: en.journal.classAttendance.week.week }),
  ).toBeChecked();
  const week = page.locator('[data-class-attendance-week]');
  await expect(week).toBeVisible();
  await expect(page).toHaveURL(/view=week/);
  await expect(week.locator('tbody tr')).toHaveCount(3);
  const weekRow = week.locator('tbody tr').filter({ hasText: 'Abdullayev' });
  const yesterday = weekRow.locator(`[data-week-cells="${day(-1)}"]`);
  await expect(yesterday.locator('[data-opens-day]')).toHaveCount(2);
  await shot(page, 'tutor-week-1440');
  await yesterday.locator('[data-opens-day]').first().click();
  await expect(card).toBeVisible();
  await expect(card.locator('[data-day-covers]')).toHaveText(
    'The reason covers the lessons at 08:00 and 08:55',
  );
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await views.getByText(en.journal.classAttendance.week.day, { exact: true }).click();
  await expect(grid).toBeVisible();

  // At 375 px the grid scrolls inside its panel and the card is a sheet from the bottom.
  await page.setViewportSize(PHONE);
  await expect(grid).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  // The owner, 7 December 2026 (the design "Mobile fixes", frame "Class attendance D"): the same
  // table smaller, with the short names, whole in their column, and the soat numbers alone.
  await expect(grid.locator('table')).toHaveAttribute('data-phone', 'true');
  const names = grid.locator('tbody th[data-student-name] [data-short-name]');
  await expect(names).toHaveText(['A. Anvar', 'B. Botir', 'D. Dilnoza']);
  // Each short name on one line of its column (a name that does not fit would wrap, never cut).
  expect(
    await page.evaluate<boolean>(
      '(() => [...document.querySelectorAll("[data-class-attendance-grid] tbody th[data-student-name] [data-short-name]")].every((name) => name.getClientRects().length === 1 && name.closest("th").scrollWidth <= name.closest("th").clientWidth))()',
    ),
  ).toBe(true);
  await expect(grid.locator('thead th[data-column-soat]')).toHaveText(['1', '2']);
  await shot(page, 'tutor-grid-375');
  const phoneZero = grid
    .locator('tbody tr')
    .filter({ hasText: 'A. Anvar' })
    .locator('[data-opens-day]')
    .first();
  // Task 11.52: the Day / Week switch takes a row of its own at 375 px, so the first row starts
  // under the tab bar: the window is scrolled down past it (the grid's own sideways scroll is left
  // as it is), and given a moment to settle after the resize, then the cell is clicked there.
  await page.evaluate('window.scrollBy(0, 300)');
  await page.waitForTimeout(300);
  await phoneZero.click();
  await expect(card).toHaveAttribute('data-day-sheet', 'true');
  expect(await noSidewaysScroll(page)).toBe(true);
  await shot(page, 'tutor-sheet-375');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);

  // The home at 375 px (frame "Absences C"): yesterday's days with no reason in the same table,
  // smaller, Davronova's 3 by her short name; nothing reaches past the window, the mark's short
  // word is whole, and the lessons (cut with an ellipsis) stop before the button.
  await page.goto('/');
  const phoneMissing = page.locator('[data-missing-reasons] [data-missing-day]');
  await expect(phoneMissing).toHaveCount(1);
  await expect(phoneMissing).toHaveAttribute('data-phone', 'true');
  await expect(phoneMissing.locator('[data-missing-name] [data-short-name]')).toHaveText(
    'D. Dilnoza',
  );
  // The button keeps its size with the short word; its name is the whole "Write the reason".
  const phoneWrite = phoneMissing.getByRole('button', {
    name: en.home.missingReasons.write,
    exact: true,
  });
  await expect(phoneWrite).toBeVisible();
  await expect(phoneWrite).toHaveText(en.journal.classAttendance.reasons.action);
  expect((await phoneWrite.boundingBox())?.height).toBe(44);
  expect(await noSidewaysScroll(page)).toBe(true);
  expect(
    await page.evaluate<boolean>(
      `(() => [...document.querySelectorAll('[data-missing-reasons] [data-missing-day]')].every((row) => {
      const marks = row.querySelector('[data-day-marks]');
      const lessons = row.querySelector('[data-day-lessons-cell]');
      const button = row.querySelector('[data-write-reason]');
      return (
        row.scrollWidth <= row.clientWidth &&
        marks.scrollWidth <= marks.clientWidth &&
        button.scrollWidth <= button.clientWidth &&
        [...lessons.querySelectorAll('span')].every(
          (part) => part.getBoundingClientRect().right <= button.getBoundingClientRect().left,
        )
      );
    }))()`,
    ),
  ).toBe(true);
  await phoneMissing.scrollIntoViewIfNeeded();
  await shot(page, 'tutor-home-375');

  // The Head Tutor reads the same day, with the reason read only.
  const headContext = await browser.newContext({ viewport: COMPUTER });
  const head = await headContext.newPage();
  await signedIn(head, 'classAttendanceHeadTutor');
  await head.goto(`/journal/class-attendance?date=${day(0)}`);
  const headGrid = head.locator('[data-class-attendance-grid]');
  // Task 11.51: the Tutor of the class is named to a reader who is not its Tutor.
  await expect(head.getByText(/ · Tutor: /)).toBeVisible();
  // Opened upwards, as the Head Tutor's frame draws it: the cell low in a shorter window.
  await head.setViewportSize({ width: 1440, height: 560 });
  const headThree = headGrid
    .locator('tbody tr')
    .filter({ hasText: 'Davronova' })
    .locator('[data-opens-day]');
  await headThree.evaluate('(element) => element.scrollIntoView({ block: "end" })');
  await headThree.click();
  const headCard = head.getByRole('dialog');
  await expect(headCard).toHaveAttribute('data-day-card', 'up');
  await shot(head, 'head-tutor-card-up-1440');
  await expect(headCard.locator('[data-day-reason="read"]')).toContainText(
    en.journal.absences.categories.family,
  );
  await expect(headCard.getByRole('combobox')).toHaveCount(0);
  await headContext.close();
});
