import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf, type AccountKey } from './accounts';
import { keepSecondStep } from './second-steps';
import { changeFirstPassword, heading, languageChooser, signIn } from './steps';
import { codeNow } from './totp';

// Task 11.42: the timetable on a phone and on a computer (`06`, Views and outputs, On a computer
// and On a phone; the owner's choices of 2 December 2026). The "Timetable screens browser test
// branch" has 8 soats from 09:00, 30 classes of grades 5 to 11 (task 11.45: more than the window holds) with a lesson in five of the
// soats 1 to 6 every school day of this week, three subjects and a room per class. Kamol Usmonov
// teaches Stargazing to 5 Oxford, 5 Cambridge and 6 Oxford, Sherzod Aliqulov to 6 Cambridge, 7
// Oxford and 7 Cambridge; Dilfuza Rahimova is the Tutor of 5 Oxford and teaches Gardening to 8
// Oxford without a Teacher role; Bahodir Qosimov and Nodira Xolmatova are Academic Vice
// Principals. All names are invented.

const PHONE = { width: 375, height: 667 };
const COMPUTER = { width: 1440, height: 900 };
const views = en.timetable.views;

/** Tuesday of this week in Tashkent, the seed's week: a school day with lessons. */
function tuesday(): string {
  const today = new Date(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(Date.now()),
  );
  const monday = today.getTime() - ((today.getUTCDay() + 6) % 7) * 86_400_000;
  return new Date(monday + 86_400_000).toISOString().slice(0, 10);
}

async function signedIn(page: Page, key: AccountKey) {
  const account = accountOf(key);
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  if (key === 'screensVice' || key === 'screensSchoolVice') {
    // The Academic Vice Principal sets up the second step of sign-in first.
    await expect(heading(page, en.setUp.title)).toBeVisible();
    await page.getByRole('button', { name: en.setUp.start, exact: true }).click();
    const secret = await page.locator('dd').innerText();
    keepSecondStep(account.login, secret);
    await page.getByLabel(en.setUp.code, { exact: true }).fill(codeNow(secret));
    await page.getByRole('button', { name: en.setUp.confirm, exact: true }).click();
    await page.getByRole('checkbox', { name: en.setUp.saved }).check();
    await page.getByRole('button', { name: en.setUp.continue, exact: true }).click();
  }
  await expect(heading(page, en.home.title)).toBeVisible();
}

/**
 * The page does not scroll: its whole height is the window's, and on a phone nothing of the view
 * lies under the fixed tab bar.
 */
async function expectNoPageScroll(page: Page) {
  const sizes = await page.evaluate<[number, number, number, number, number, number]>(
    `(() => {
      const view = document.querySelector('[data-views-page]').getBoundingClientRect();
      const bar = [...document.querySelectorAll('nav')].find(
        (one) => getComputedStyle(one).position === 'fixed' && one.getBoundingClientRect().height > 0,
      );
      return [document.scrollingElement.scrollHeight, window.innerHeight,
        document.scrollingElement.scrollWidth, window.innerWidth,
        Math.round(view.bottom), bar === undefined ? window.innerHeight : Math.round(bar.getBoundingClientRect().top)];
    })()`,
  );
  expect(sizes[0], 'page height').toBeLessThanOrEqual(sizes[1]);
  expect(sizes[2], 'page width').toBeLessThanOrEqual(sizes[3]);
  expect(sizes[4], 'the view above the tab bar').toBeLessThanOrEqual(sizes[5]);
}

/**
 * No text of the view is cut off but by an ellipsis: every element whose text is wider than its
 * box ends it with an ellipsis, and no cell is higher inside than its box.
 */
async function expectNothingCut(page: Page, root: string) {
  const cut = await page.evaluate<string[]>(`(() => {
    const found = [];
    for (const one of document.querySelectorAll(${JSON.stringify(`${root} *`)})) {
      const style = getComputedStyle(one);
      if (style.display === 'contents' || one.children.length > 0) continue;
      if (one.scrollWidth > one.clientWidth + 1 && style.textOverflow !== 'ellipsis') {
        found.push('wide: ' + one.textContent);
      }
    }
    for (const one of document.querySelectorAll(${JSON.stringify(`${root} [role="cell"] > *`)})) {
      if (one.scrollHeight > one.clientHeight + 1) found.push('high: ' + one.textContent);
    }
    return found;
  })()`);
  expect(cut).toEqual([]);
}

/** A part of the view ends above another: nothing is drawn over the clicked lesson below a grid. */
async function expectAbove(page: Page, upper: string, lower: string) {
  const [bottom, top] = await page.evaluate<[number, number]>(
    `[document.querySelector(${JSON.stringify(upper)}).getBoundingClientRect().bottom,
      document.querySelector(${JSON.stringify(lower)}).getBoundingClientRect().top]`,
  );
  expect(bottom).toBeLessThanOrEqual(top);
}

/**
 * The classes of the whole school's view scroll inside their own area (task 11.45): the area is
 * higher inside than its box, its last class is reached by scrolling it, every row stays inside the
 * area's box, and the part below it (the clicked lesson) begins under it.
 */
async function expectClassesScroll(page: Page, area: string, below: string[]) {
  const found = await page.evaluate<{
    scrolls: boolean;
    lastInside: boolean;
    rowsInside: boolean;
    belowTops: number[];
    bottom: number;
  }>(`(() => {
    const area = document.querySelector(${JSON.stringify(area)});
    const box = area.getBoundingClientRect();
    const scrolls = area.scrollHeight > area.clientHeight + 1;
    area.scrollTop = area.scrollHeight;
    const heads = [...area.querySelectorAll('[role="rowheader"]')];
    const last = heads[heads.length - 1].getBoundingClientRect();
    const lastInside = last.top >= box.top - 1 && last.bottom <= box.bottom + 1;
    // A row drawn outside the area's box would lie over the clicked lesson: every
    // row the area shows is clipped by it (its overflow), so the box holds what is seen.
    const rowsInside = getComputedStyle(area).overflowY === 'auto';
    const belowTops = ${JSON.stringify(below)}.map(
      (one) => document.querySelector(one).getBoundingClientRect().top,
    );
    area.scrollTop = 0;
    return { scrolls, lastInside, rowsInside, belowTops, bottom: box.bottom };
  })()`);
  expect(found.scrolls, 'the classes scroll in their area').toBe(true);
  expect(found.lastInside, 'the last class reached by scrolling').toBe(true);
  expect(found.rowsInside, 'the area clips its rows').toBe(true);
  for (const top of found.belowTops) expect(top).toBeGreaterThanOrEqual(found.bottom);
}

/**
 * The whole school's week slides sideways inside its area when its soats do not fit (owner,
 * 3 December 2026): the area is wider inside than its box, the page is not; the class names stay at
 * the left edge and the days' header at the top while it slides; every soat shows its start and end
 * whole; and the week opened at today's day when today is in it.
 */
async function expectWeekSlides(page: Page, area: string) {
  const found = await page.evaluate<{
    slides: boolean;
    openedAtToday: boolean;
    namesStay: boolean;
    headerStays: boolean;
    timesShown: boolean;
    timesCut: string[];
  }>(`(() => {
    const area = document.querySelector(${JSON.stringify(area)});
    const box = area.getBoundingClientRect();
    const slides = area.scrollWidth > area.clientWidth + 1;
    const today = area.querySelector('[data-today="true"]');
    const names = area.querySelector('[role="columnheader"]').getBoundingClientRect();
    // Today's day just right of the class names, or the week slid as far as it goes.
    const openedAtToday = today === null ||
      Math.abs(today.getBoundingClientRect().left - names.right - 6) < 2 ||
      area.scrollLeft >= area.scrollWidth - area.clientWidth - 1;
    area.scrollLeft = area.scrollWidth;
    area.scrollTop = area.scrollHeight / 2;
    const name = area.querySelector('[role="rowheader"]').getBoundingClientRect();
    const head = area.querySelector('[role="columnheader"]').getBoundingClientRect();
    const namesStay = Math.abs(name.left - box.left) < 1;
    const headerStays = Math.abs(head.top - box.top) < 1;
    const times = [...area.querySelectorAll('[data-soat-start], [data-soat-end]')];
    const timesShown = times.length > 0 && times.every((one) => getComputedStyle(one).display !== 'none');
    const timesCut = times.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.textContent);
    area.scrollLeft = 0;
    area.scrollTop = 0;
    return { slides, openedAtToday, namesStay, headerStays, timesShown, timesCut };
  })()`);
  expect(found.slides, 'the week slides sideways').toBe(true);
  expect(found.openedAtToday, 'the week opened at today').toBe(true);
  expect(found.namesStay, 'the class names stay at the left').toBe(true);
  expect(found.headerStays, 'the days stay at the top').toBe(true);
  expect(found.timesShown, 'every soat shows its times').toBe(true);
  expect(found.timesCut, 'no soat time cut').toEqual([]);
}

/** The height of a part of the page, in pixels. */
async function heightOf(page: Page, selector: string): Promise<number> {
  return page.evaluate<number>(
    `document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().height`,
  );
}

/**
 * The clicked lessons of the whole school's view appear below it and never take its place (owner,
 * 3 December 2026: "it should just appear below … everyone can just easily scroll down"): the
 * classes' area keeps the height it had before the click, the lessons begin under the window-high
 * view, the page scrolls to show the top of them, and with far more lessons than fit (made here by
 * copying the ones shown) the area still keeps its height, the lessons do not scroll in a box of
 * their own and the page grows to hold them.
 */
async function expectDetailsBelow(page: Page, area: string, before: number) {
  await expect
    .poll(
      () =>
        page.evaluate<number>(
          `document.querySelector('[data-picked-strip] [data-details-head]').getBoundingClientRect().bottom - window.innerHeight`,
        ),
      { message: 'the top of the lessons scrolled into view' },
    )
    .toBeLessThanOrEqual(0);
  const found = await page.evaluate<{
    area: number;
    below: boolean;
    many: number;
    stripScrolls: boolean;
    pageGrows: boolean;
    pageWidth: number;
  }>(`(() => {
    const area = () => document.querySelector(${JSON.stringify(area)}).getBoundingClientRect().height;
    const strip = document.querySelector('[data-picked-strip]');
    const view = document.querySelector('[data-views-page]').getBoundingClientRect();
    const first = area();
    const below = strip.getBoundingClientRect().top >= view.bottom;
    const shown = strip.firstElementChild;
    for (let i = 0; i < 12; i += 1) shown.append(shown.firstElementChild.cloneNode(true));
    return {
      area: first,
      below,
      many: area(),
      stripScrolls: strip.scrollHeight > strip.clientHeight + 1,
      pageGrows: document.scrollingElement.scrollHeight > window.innerHeight,
      pageWidth: document.scrollingElement.scrollWidth - window.innerWidth,
    };
  })()`);
  expect(Math.abs(found.area - before), 'the classes keep their height').toBeLessThanOrEqual(1);
  expect(found.below, 'the lessons begin under the view').toBe(true);
  expect(
    Math.abs(found.many - before),
    'the classes keep it with many lessons',
  ).toBeLessThanOrEqual(1);
  expect(found.stripScrolls, 'no box of its own scrolls').toBe(false);
  expect(found.pageGrows, 'the page scrolls to the lessons').toBe(true);
  expect(found.pageWidth, 'the page is no wider than the window').toBeLessThanOrEqual(0);
}

async function openMenu(page: Page) {
  await page.getByRole('button', { name: views.menu, exact: true }).click();
  for (const name of [views.print, views.pdf, views.excel]) {
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');
}

test('a teacher’s day and week on a phone fit one screen, with the tapped lesson and the menu', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signedIn(page, 'screensTeacher');
  await page.setViewportSize(PHONE);
  const date = tuesday();

  // Option A: the day as a list, one row per soat.
  await page.goto(`/timetable/views?kind=teacher&date=${date}&span=day`);
  const day = page.locator(`[data-phone-day="${date}"]`);
  await expect(day).toBeVisible();
  await expect(day.locator(':scope > li')).toHaveCount(8);
  await expect(day.locator('[data-free="true"]').first()).toBeVisible();
  await expect(page.locator(`[data-strip-day="${date}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expectNoPageScroll(page);
  await expectNothingCut(page, '[data-phone-day]');
  // Task 11.45: a teacher who sees only their own timetable has no selector, and no name (owner,
  // 4 December 2026).
  await expect(page.locator('[data-view-subject]')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: views.kind_teacher, exact: true })).toHaveCount(
    0,
  );
  // Task 11.45: a tap on a lesson of the day opens its details in a dialog.
  await day.locator('[data-lesson-row]').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[data-details]')).toContainText('Stargazing');
  await expect(dialog.locator('[data-detail="time"]')).toBeVisible();
  await expect(dialog.locator('[data-detail="room"]')).toBeVisible();
  await dialog.getByRole('button', { name: en.app.close, exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
  await openMenu(page);

  // Option C: the week as a grid of soats by days.
  await page.goto(`/timetable/views?kind=teacher&date=${date}&span=week`);
  const week = page.locator('[data-phone-week]');
  await expect(week).toBeVisible();
  await expect(week.locator('[role="row"]')).toHaveCount(8);
  await expectNoPageScroll(page);
  await expectNothingCut(page, '[data-phone-week]');
  await week.locator('[data-cell]').first().click();
  const details = page.locator('[data-details]');
  await expect(details).toContainText('Stargazing');
  // Measured with the link there, not only before its reads come back (owner, 3 December 2026).
  await expect(page.locator('[data-open-journal]')).toBeVisible();
  await expectNoPageScroll(page);
  await openMenu(page);
});

test('a class’s and a room’s week on a phone fit one screen the same way', async ({ page }) => {
  test.setTimeout(120_000);
  await signedIn(page, 'screensVice');
  await page.setViewportSize(PHONE);
  const date = tuesday();
  for (const kind of ['class', 'room'] as const) {
    for (const span of ['day', 'week'] as const) {
      await page.goto(`/timetable/views?kind=${kind}&date=${date}&span=${span}`);
      const root = span === 'day' ? '[data-phone-day]' : '[data-phone-week]';
      await expect(page.locator(root)).toBeVisible();
      await expectNoPageScroll(page);
      await expectNothingCut(page, root);
    }
    await page.locator('[data-phone-week] [data-cell]').first().click();
    await expect(page.locator('[data-details]')).toBeVisible();
    // Measured with the link there, not only before its reads come back (owner, 3 December 2026).
    await expect(page.locator('[data-details] [data-open-journal]')).toBeVisible();
    await expectNoPageScroll(page);
  }
  // A class's week cell writes the subject and the room (decision 6, approval correction 3).
  await page.goto(`/timetable/views?kind=class&date=${date}&span=week`);
  const cell = page.locator('[data-phone-week] [data-cell]').first();
  await expect(cell).toContainText(/^(Sta|Gar|Sin)30\d$/u);
});

test('a teacher’s week on a computer: the clicked lesson in the panel opens its journal (D2)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signedIn(page, 'screensDeskTeacher');
  await page.setViewportSize(COMPUTER);
  const date = tuesday();
  await page.goto(`/timetable/views?kind=teacher&date=${date}&span=week`);
  const grid = page.locator('[data-view-grid]');
  await expect(grid).toBeVisible();
  await expect(grid.locator('[role="row"]')).toHaveCount(8);
  await expectNoPageScroll(page);
  await grid.locator('[data-cell]').first().click();
  const panel = page.locator('[data-side-panel]');
  await expect(panel.locator('[data-details]')).toContainText('Stargazing');
  // Owner, 4 December 2026: no list of today's lessons beside the grid.
  await expect(panel.locator('[data-today-list]')).toHaveCount(0);
  const open = panel.getByRole('link', { name: views.openJournal });
  await expect(open).toBeVisible();
  await expectNoPageScroll(page);
  await open.click();
  await expect(page).toHaveURL(/\/journal\/[0-9a-f-]{36}\?date=/u);
});

test('the whole school by day and by week on a computer, and the Tutor’s refused journal (D3, D4)', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const date = tuesday();
  await signedIn(page, 'screensSchoolVice');
  await page.setViewportSize(COMPUTER);
  await page.goto(`/timetable/views?kind=branch&date=${date}&span=day`);
  const schoolDay = page.locator(`[data-school-day="${date}"]`);
  await expect(schoolDay.locator('[role="row"]')).toHaveCount(30);
  await expectNoPageScroll(page);
  const dayHeight = await heightOf(page, '[data-school-day]');
  await schoolDay.locator('[data-cell]').first().click();
  await expect(page.locator('[data-picked-strip] [data-details]')).toBeVisible();
  await expectNothingCut(page, '[data-school-day]');
  await expectAbove(page, '[data-school-day]', '[data-picked-strip]');
  await expectClassesScroll(page, '[data-school-day]', ['[data-picked-strip]']);
  await expectDetailsBelow(page, '[data-school-day]', dayHeight);
  await page.goto(`/timetable/views?kind=branch&date=${date}&span=week`);
  const schoolWeek = page.locator('[data-school-week]');
  await expect(schoolWeek.locator('[role="row"]')).toHaveCount(30);
  // No legend under the week (owner, 4 December 2026); a cell names its subject on hover.
  await expect(page.locator('[data-legend]')).toHaveCount(0);
  // The seed's soats do not fit 1440 px at a readable width: the week slides inside its area,
  // opened at today (checked before a click slides it to the clicked lesson).
  await expectWeekSlides(page, '[data-school-week]');
  await expectNoPageScroll(page);
  const weekHeight = await heightOf(page, '[data-school-week]');
  const first = schoolWeek.locator('[data-cell]').first();
  await expect(first).toHaveAttribute('title', /^Period \d · (Stargazing|Gardening|Singing)$/u);
  await first.click();
  await expect(page.locator('[data-picked-strip] [data-details]')).toBeVisible();
  await expectAbove(page, '[data-school-week]', '[data-picked-strip]');
  await expectClassesScroll(page, '[data-school-week]', ['[data-picked-strip]']);
  await expectDetailsBelow(page, '[data-school-week]', weekHeight);
  await expectNothingCut(page, '[data-school-week]');

  // Task 11.48: the Head Tutor reads the whole school's week (a Tutor no longer does) and every
  // journal of the branch (attendance only, task 6.2), so another class's lesson offers its
  // journal; the page scrolls to the lessons below the view (owner, 3 December 2026). The link
  // withheld for a lesson the journal page refuses is held below on the Tutor's own week.
  const headContext = await browser.newContext();
  const headTutor = await headContext.newPage();
  await signedIn(headTutor, 'screensHeadTutor');
  await headTutor.setViewportSize(COMPUTER);
  await headTutor.goto(`/timetable/views?kind=branch&date=${date}&span=week`);
  const headWeek = headTutor.locator('[data-school-week]');
  await expect(headWeek.locator('[role="row"]')).toHaveCount(30);
  await headWeek
    .locator('[role="row"]')
    .filter({ hasText: '9 Oxford' })
    .locator('[data-cell]')
    .first()
    .click();
  const headStrip = headTutor.locator('[data-picked-strip]');
  await expect(headStrip.locator('[data-details]').first()).toContainText('9 Oxford');
  const headJournal = headStrip.getByRole('link', { name: views.openJournal }).first();
  await expect(headJournal).toBeVisible();
  await expect(headJournal).toBeInViewport();
  await headContext.close();

  // Task 11.48 (06: "Tutors and Class teachers see the timetable of their own class, not the
  // whole school"; was: the Tutor opened the school's week). An address naming the school opens
  // the Tutor's own view with no "School" offered; the own class's week offers its journal.
  const tutorContext = await browser.newContext();
  const tutor = await tutorContext.newPage();
  await signedIn(tutor, 'screensTutor');
  await tutor.setViewportSize(COMPUTER);
  await tutor.goto(`/timetable/views?kind=branch&date=${date}&span=week`);
  const kinds = tutor.getByRole('radiogroup', { name: views.kind });
  await expect(kinds).toBeVisible();
  await expect(kinds.getByText(views.kind_branch, { exact: true })).toHaveCount(0);
  await expect(tutor.locator('[data-view-grid]')).toBeVisible();
  await expect(tutor.locator('[data-school-week]')).toHaveCount(0);
  await tutor.goto(`/timetable/views?kind=class&date=${date}&span=week`);
  await expect(tutor.locator('[data-view-subject]')).toContainText('5 Oxford');
  const classGrid = tutor.locator('[data-view-grid]');
  await classGrid.locator('[data-cell]').first().click();
  const own = tutor.getByRole('link', { name: views.openJournal });
  await expect(own).toBeVisible();
  await own.click();
  await expect(tutor).toHaveURL(/\/journal\/[0-9a-f-]{36}\?date=/u);

  // Approval correction 2: the Tutor teaches Gardening to 8 Oxford without a Teacher role; the journal
  // page refuses her that lesson, and so does the lesson card, so her own week never offers "Open
  // the journal" for it (the panel also needs the journal's own read to hold the lesson).
  await tutor.goto(`/timetable/views?kind=teacher&date=${date}&span=week`);
  const grid = tutor.locator('[data-view-grid]');
  await expect(grid.locator('[data-cell]').first()).toBeVisible();
  const card = tutor.waitForResponse(
    (response) => response.url().includes('/card') && response.status() === 403,
  );
  await grid.locator('[data-cell]').first().click();
  await card;
  const panel = tutor.locator('[data-side-panel]');
  // The subject heads the panel, the class on the line under it (owner, 4 December 2026).
  await expect(panel.locator('[data-details]').first()).toContainText('Gardening');
  await expect(panel.locator('[data-details-unit]').first()).toHaveText('8 Oxford');
  await expect(panel.getByRole('link', { name: views.openJournal })).toHaveCount(0);
  await tutorContext.close();
});
