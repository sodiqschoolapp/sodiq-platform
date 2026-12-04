import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf, type AccountKey } from './accounts';
import { changeFirstPassword, currentPage, heading, languageChooser, signIn } from './steps';

// Task 11.45: the teacher home as design D (the owner's canvas "Teacher home options", Round 2,
// and its note "D: when each part shows"). The "Teacher home browser test branch" has, for Mohira
// Zokirova (7 Kent) and Feruza Qodirova (7 Bath), a lesson today from 00:01 to 23:58 (happening
// now), one yesterday with nothing entered, one 6 days ago that locks within 48 hours, one 10 days
// ago locked (to ask for), one 12 days ago with a waiting request, one 14 days ago with an
// approved request still open, and one tomorrow; Nilufar Ergasheva has no lesson and no request;
// Zebo Karimova has the same lessons and one more yesterday in a second branch.
// All names are invented.

const PHONE = { width: 375, height: 667 };
const COMPUTER = { width: 1440, height: 900 };
const day = en.home.teachingDay;

async function signedIn(page: Page, key: AccountKey) {
  const account = accountOf(key);
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();
}

// The browser tests are typed without the DOM: the script is given as text.
const sideways = (page: Page) =>
  page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );

test('the teacher home on a computer: each part in its condition, the rows as links, the lesson now, Ask to edit', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize(COMPUTER);
  await signedIn(page, 'homeTeacher');

  // Design D: the date as the title, the quarter's line under it, "My timetable for the week" and
  // the announcements as quiet links at the right.
  await expect(page.locator('[data-page-shown]')).toContainText(/\d/);
  await expect(page.locator('[data-page-under]')).toContainText(/school days? left/);
  await expect(page.getByRole('link', { name: day.myWeek })).toBeVisible();

  // Today's lessons: the lesson happening now, tinted, its "Open journal" shown without hover.
  const today = page.locator('[data-home-today]');
  await expect(today.getByRole('heading', { name: day.today, exact: true })).toBeVisible();
  const now = today.locator('a[data-row-link][data-now]');
  await expect(now).toHaveCount(1);
  await expect(now).toHaveAttribute('aria-current', 'time');
  await expect(now.locator('[data-pulse]')).toBeVisible();
  await expect(now.locator('[data-pulse]')).toHaveText(day.openJournal);

  // Unfinished lessons: today's (held from 00:01), yesterday's and the one locking soon as links; the locked ones with
  // "Ask to edit", "Request sent" and "You can edit until"; the note about locked lessons.
  const unfinished = page.locator('[data-home-unfinished]');
  await expect(unfinished).toBeVisible();
  await expect(unfinished.locator('a[data-row-link]')).toHaveCount(3);
  await expect(unfinished.locator('[data-about-to-lock]')).toHaveCount(1);
  await expect(unfinished.locator('[data-locked]')).toHaveCount(3);
  await expect(unfinished.locator('[data-ask-to-edit]')).toHaveCount(1);
  await expect(unfinished).toContainText(day.requestSent);
  await expect(unfinished).toContainText('You can edit until');
  await expect(page.locator('[data-locked-note]')).toHaveText(day.lockedNote);
  // "Open journal" of another row appears only under the pointer.
  const other = unfinished.locator('a[data-row-link]').first();
  const cue = other.locator('[data-open-cue] span').first();
  await expect(cue).toHaveCSS('opacity', '0');
  await other.hover();
  await expect(cue).toHaveCSS('opacity', '1');

  // Tomorrow and Your edit requests: a waiting and an approved request.
  await expect(page.locator('[data-home-tomorrow] [data-lesson]')).toHaveCount(1);
  await expect(page.locator('[data-home-requests] [data-request]')).toHaveCount(2);
  // Each request is a link to its lesson's journal (spec review must-fix 2).
  await expect(page.locator('[data-home-requests] a[data-request]')).toHaveCount(2);
  await expect(page.locator('[data-home-requests]')).toContainText('Waiting for an answer');
  await expect(page.locator('[data-home-requests]')).toContainText('Approved');
  // No buttons in the lists, no link inside a link.
  for (const part of ['today', 'unfinished', 'tomorrow', 'requests']) {
    // A phone's "+ N more" of Unfinished (design D, 4 December 2026) is a button on a phone only.
    await expect(page.locator(`[data-home-${part}] button:visible`)).toHaveCount(0);
  }
  await expect(page.locator('a a')).toHaveCount(0);

  // "Ask to edit" opens the journal with the request dialog of that lesson.
  await unfinished.locator('[data-ask-to-edit]').click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);
  await expect(page.getByRole('form', { name: /^Request unlock:/ })).toBeVisible();
  await page.getByRole('button', { name: en.journal.locks.back }).click();
  await expect(page.getByRole('form', { name: /^Request unlock:/ })).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('unlock')).toBeNull();

  // The row of the lesson now opens its journal.
  await page.goto('/');
  await page.locator('[data-home-today] a[data-row-link][data-now]').click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);

  // A request's row opens the journal at its lesson's date.
  await page.goto('/');
  const request = page.locator('[data-home-requests] a[data-request]').first();
  const href = (await request.getAttribute('href')) ?? '';
  expect(href).toMatch(/\/journal\/[0-9a-f-]+\?.*date=\d{4}-\d{2}-\d{2}/);
  await request.click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);
});

test('the teacher home on a phone: the same parts, rows as tap targets, no sideways scroll', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize(PHONE);
  await signedIn(page, 'homePhoneTeacher');
  const today = page.locator('[data-home-today]');
  await expect(today.locator('a[data-row-link][data-now]')).toHaveCount(1);
  await expect(page.locator('[data-home-unfinished]')).toBeVisible();
  await expect(page.locator('[data-home-tomorrow]')).toBeVisible();
  await expect(page.locator('[data-home-requests]')).toBeVisible();
  expect(await sideways(page)).toBe(0);
  // Each lesson of today reads on a phone, as design D (owner, 4 December 2026: a long state beside
  // the lesson left it a word a line): the lesson keeps a readable width, and the short state at
  // the right never runs over it.
  const rows = await page.evaluate<{ width: number; clear: boolean }[]>(`(() =>
    [...document.querySelectorAll('[data-home-today] [data-lesson]')].map((row) => {
      const [, lesson, state] = row.children;
      const box = lesson.getBoundingClientRect();
      return { width: box.width, clear: state.getBoundingClientRect().left >= box.right - 1 };
    }))()`);
  expect(rows.length).toBeGreaterThan(0);
  for (const one of rows) {
    expect(one.width, 'the lesson keeps a readable width').toBeGreaterThan(150);
    expect(one.clear, 'the state beside the lesson, not over it').toBe(true);
  }
  // Every row that opens something is at least 44 px high (`docs/design-system.md`).
  const targets = page.locator(
    // Visible ones: a phone folds the quiet unfinished lessons under "+ N more" (design D).
    'a[data-row-link]:visible, [data-ask-to-edit]:visible, [data-locked-lesson]:visible, a[data-request]:visible, [data-unfinished-more]:visible',
  );
  const count = await targets.count();
  expect(count).toBeGreaterThan(4);
  for (let index = 0; index < count; index += 1) {
    const box = await targets.nth(index).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  // "+ N more" opens the folded lessons in place.
  const more = page.locator('[data-unfinished-more]');
  if ((await more.count()) > 0) {
    const shown = await page.locator('[data-home-unfinished] [data-unfinished]:visible').count();
    await more.click();
    await expect(more).toHaveCount(0);
    expect(
      await page.locator('[data-home-unfinished] [data-unfinished]:visible').count(),
    ).toBeGreaterThan(shown);
  }
  await today.locator('a[data-row-link][data-now]').click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);
});

test('a teacher with no lesson and no request sees only Today’s lessons, "No lessons today"', async ({
  page,
}) => {
  for (const size of [COMPUTER, PHONE]) {
    await page.setViewportSize(size);
    if (size === COMPUTER) await signedIn(page, 'homeQuietTeacher');
    else await page.goto('/');
    await expect(page.locator('[data-home-today]')).toContainText(en.home.lessons.noToday);
    await expect(page.locator('[data-home-unfinished]')).toHaveCount(0);
    await expect(page.locator('[data-home-tomorrow]')).toHaveCount(0);
    await expect(page.locator('[data-home-requests]')).toHaveCount(0);
    await expect(page.locator('[data-locked-note]')).toHaveCount(0);
    expect(await sideways(page)).toBe(0);
  }
});

test('a lesson of a second branch: its row names the branch, switches the tab to it and opens its journal', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize(COMPUTER);
  await signedIn(page, 'homeTwoBranchTeacher');
  const bar = page.getByRole('banner', { name: en.layout.topBar });
  const branch = bar.getByLabel(en.switcher.branch);
  // Start in the first branch, so the row of the second one must switch the tab.
  await branch.selectOption({ label: 'Teacher home browser test branch' });
  await expect(branch.locator('option:checked')).toHaveText('Teacher home browser test branch');
  const row = page
    .locator('[data-home-unfinished] a[data-row-link]')
    .filter({ hasText: 'Teacher home second browser test branch' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('7 Oxford');
  await row.click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);
  await expect(branch.locator('option:checked')).toHaveText(
    'Teacher home second browser test branch',
  );
  await expect(page.locator('.ag-row').filter({ hasText: 'Nazarov Sardor' }).first()).toBeVisible();
});
