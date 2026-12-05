import { expect, test, type Page, type Route } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { ru } from '../src/i18n/locales/ru';
import { accountOf, NEW_PASSWORD } from './accounts';
import { pngOf } from './photos';
import { currentPage, changeFirstPassword, heading, languageChooser, signIn } from './steps';

// Task 11.38: the journal on a phone (`07`, Entering data, Lesson mode, the owner's spec change of
// 2 December 2026; `edge/journal`, "1 then 2" and "All present" and "not graded"). The "Phone
// journal browser test branch" holds 7 Cambridge's History journal with lessons the two days
// before today, no mark and no work, and five students, the last exempt yesterday. All names are
// invented.

const PHONE = { width: 375, height: 667 };

/** Each row of lesson mode and the tab's status line: where it is and how high. */
const layout = (page: Page) =>
  page.evaluate<number[][]>(`[...document.querySelectorAll(
    '[data-lesson-mode] li[data-student], [data-lesson-mode] [data-lesson-mode-status]',
  )].map((one) => {
    const box = one.getBoundingClientRect();
    return [Math.round(box.top + window.scrollY), Math.round(box.height)];
  })`);

const row = (page: Page, name: string) =>
  page.locator('[data-lesson-mode] li[data-student]').filter({ hasText: name });

const word = (page: Page, name: string, text: string) =>
  row(page, name).getByRole('button', { name: new RegExp(`^${text}`) });

const box = (page: Page, name: string) => row(page, name).locator('input[data-lesson-mode-field]');

const count = (page: Page, kind: string) =>
  page.locator(`[data-lesson-mode-tab="${kind}"] [data-lesson-mode-count]`).first();

/** Holds the next request to a route until `release` is called. */
async function hold(page: Page, pattern: string) {
  let release = () => undefined as void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    pattern,
    async (route: Route) => {
      await released;
      await route.continue();
    },
    { times: 1 },
  );
  return () => {
    release();
  };
}

test('a teacher enters a lesson on a phone: tabs, words, works and saves that move nothing', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const account = accountOf('phoneJournalTeacher');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();
  await page.goto('/journal');
  await page
    .locator('tbody tr')
    .filter({ hasText: '7 Cambridge' })
    .getByRole('button')
    .first()
    .click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);
  const journal = page.url().split('?')[0] ?? '';

  await page.setViewportSize(PHONE);
  const lesson = page.locator('[data-lesson-mode]');
  await expect(lesson).toBeVisible();
  await expect(page.locator('[data-journal-grid]')).toHaveCount(0);

  // The order: the lesson, then Print, PDF and Excel, the selectors with the filter, the edit
  // period and the reminders (`07`, Lesson mode, Order); no "Edit lesson".
  const topOf = async (selector: string) =>
    (await page.locator(selector).first().boundingBox())?.y ?? Number.NaN;
  const order = [await topOf('[data-lesson-mode]'), await topOf('[data-journal-files]')];
  order.push(await topOf('[data-journal-choose]'));
  // Both are there: a lesson ten days ago is past its edit period and has no attendance.
  order.push(await topOf('section[aria-labelledby="edit-period"]'));
  order.push(await topOf('[data-reminders]'));
  expect(order.every((top) => !Number.isNaN(top))).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  await expect(page.getByRole('button', { name: en.journal.editor.open })).toHaveCount(0);

  // Three tabs, always shown, with counters; the exempt student is not counted.
  await expect(page.getByRole('tab')).toHaveCount(3);
  // Task 11.44: they share the width of the phone, each name on one line with its counter under
  // it, and the row never scrolls sideways (its scroll width equals its width).
  const tabRow = page.locator('[data-lesson-mode-tabs]');
  const tabsFit = () =>
    page.evaluate<boolean[]>(`(() => {
      const row = document.querySelector('[data-lesson-mode-tabs]');
      const out = [row.scrollWidth === row.clientWidth];
      for (const tab of row.querySelectorAll('[role="tab"]')) {
        const name = tab.querySelector('[data-lesson-mode-tab-name]').getBoundingClientRect();
        const count = tab.querySelector('[data-lesson-mode-count]').getBoundingClientRect();
        const text = tab.querySelector('[data-lesson-mode-tab-name]');
        const line = parseFloat(getComputedStyle(text).lineHeight);
        // One line, and never cut: the whole name in its room.
        out.push(
          count.top >= name.bottom - 1,
          name.height <= line + 1 && text.scrollWidth <= text.clientWidth + 1,
        );
      }
      return out;
    })()`);
  await expect(tabRow).toBeVisible();
  expect(await tabsFit()).toEqual(Array.from({ length: 7 }, () => true));

  // Task 11.44: each row has its number of the main list (the exempt student keeps hers) and
  // the photo; a tap on a photo opens it large, as in the grid.
  await expect(
    page.locator('[data-lesson-mode] li[data-student] [data-student-number]'),
  ).toHaveText(['1', '2', '3', '4', '5']);
  await expect(
    page.locator('[data-lesson-mode] li[data-student] [data-student-photo]'),
  ).toHaveCount(5);
  // The photos of the browser tests live in the server's memory: the seeded one is answered here.
  await page.route('**/api/people/students/*/photo', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: pngOf(40, 40) }),
  );
  await row(page, 'Abdullayev').locator('button[data-student-photo]').click();
  const photo = page.getByRole('dialog');
  await expect(photo.locator('[data-student-photo-large]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(photo).toHaveCount(0);
  await expect(count(page, 'attendance')).toHaveText('0/4');
  const exempt = row(page, 'Yoʻldosheva');
  await expect(exempt).toContainText(en.journal.lessonMode.exempt.temporary);
  await expect(exempt.getByRole('button')).toHaveCount(0);

  // The four words save 1, 0, 2 and 3; nothing moves while a mark is on its way.
  const marks = en.journal.lessonMode.marks;
  const before = await layout(page);
  const releaseMark = await hold(page, '**/attendance');
  await word(page, 'Abdullayev', marks.present).click();
  await expect(page.locator('[data-lesson-mode-status="saving"]')).toBeVisible();
  expect(await layout(page)).toEqual(before);
  releaseMark();
  await expect(page.locator('[data-lesson-mode-status="saved"]')).toBeVisible();
  expect(await layout(page)).toEqual(before);
  await expect(count(page, 'attendance')).toHaveText('1/4');
  await word(page, 'Ergasheva', marks.absent).click();
  await expect(count(page, 'attendance')).toHaveText('2/4');
  await word(page, 'Hamidov', marks.late).click();
  await expect(count(page, 'attendance')).toHaveText('3/4');
  await word(page, 'Karimova', marks.skipped).click();
  await expect(count(page, 'attendance')).toHaveText('4/4');
  await expect(word(page, 'Karimova', marks.skipped)).toHaveAttribute('aria-pressed', 'true');
  await expect(word(page, 'Karimova', marks.skipped)).toBeEnabled();
  await word(page, 'Karimova', marks.present).click();
  await expect(word(page, 'Karimova', marks.present)).toHaveAttribute('aria-pressed', 'true');
  expect(await layout(page)).toEqual(before);
  // The marks are stored: read again after a reload.
  await page.reload();
  for (const [name, text] of [
    ['Abdullayev', marks.present],
    ['Ergasheva', marks.absent],
    ['Hamidov', marks.late],
    ['Karimova', marks.present],
  ] as const) {
    await expect(word(page, name, text)).toHaveAttribute('aria-pressed', 'true');
  }

  // Comments on a phone (owner, 4 December 2026): a quiet button at the end of each name's line,
  // a finger's size; it opens the comment window of the mark, and a written comment shows dark.
  // The exempt student has none (her row has no buttons at all, above).
  const comment = row(page, 'Ergasheva').locator('[data-lesson-mode-comment]');
  await expect(comment).toHaveAttribute('data-lesson-mode-comment', 'none');
  expect((await comment.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await comment.click();
  const commentDialog = page.getByRole('dialog');
  const onMark = commentDialog.getByRole('region', { name: en.journal.comments.targets.mark });
  await onMark.getByRole('textbox').fill('Was ill; the parents called.');
  // The owner, 5 December 2026: no Save button; the comment is saved as it is typed.
  await expect(onMark.getByRole('button', { name: en.journal.comments.save })).toHaveCount(0);
  await onMark.getByRole('textbox').blur();
  await expect(comment).toHaveAttribute('data-lesson-mode-comment', 'written');
  await commentDialog.getByRole('button', { name: en.app.close }).last().click();
  await expect(commentDialog).toHaveCount(0);
  await page.reload();
  await expect(row(page, 'Ergasheva').locator('[data-lesson-mode-comment]')).toHaveAttribute(
    'data-lesson-mode-comment',
    'written',
  );

  // An untouched tab makes no work.
  await page.getByRole('tab', { name: /^Homework/ }).click();
  await page.getByRole('tab', { name: /^Classwork/ }).click();
  await expect(count(page, 'classwork')).toHaveText('0/3');

  // A classwork made by typing its title, then its total.
  const title = page.getByRole('textbox', { name: en.journal.works.classworkTitle });
  await title.fill('Map reading');
  await title.press('Enter');
  const total = page.getByRole('textbox', { name: en.journal.lessonMode.total });
  await expect(total).toBeEnabled();
  await total.fill('10');
  await total.press('Enter');
  await expect(row(page, 'Karimova').locator('[data-lesson-mode-out-of]')).toHaveText('/ 10');
  // The owner, 5 December 2026: each field shows its green tick once saved, the title of the work
  // it added included.
  await expect(title).toHaveAttribute('data-save-state', 'saved');
  await expect(total).toHaveAttribute('data-save-state', 'saved');
  // Task 11.43 (the owner, 2 December 2026): no classwork for a student marked absent: the mark's
  // word stands in place of the box.
  await expect(box(page, 'Ergasheva')).toHaveCount(0);
  await expect(row(page, 'Ergasheva').locator('[data-classwork-closed]')).toHaveText(marks.absent);

  // "7,5" on the phone is 7.5 (`07`, The total).
  // Nothing moves while a number is on its way, nor after.
  const working = await layout(page);
  const releaseScore = await hold(page, '**/scores');
  await box(page, 'Karimova').fill('7,5');
  await box(page, 'Karimova').press('Enter');
  await expect(box(page, 'Karimova')).toHaveAttribute('data-save-state', 'saving');
  await expect(page.locator('[data-lesson-mode-status="saving"]')).toBeVisible();
  expect(await layout(page)).toEqual(working);
  releaseScore();
  await expect(box(page, 'Karimova')).toHaveAttribute('data-save-state', 'saved');
  await expect(box(page, 'Karimova')).toHaveValue('7.5');
  await expect(row(page, 'Karimova').locator('[data-lesson-mode-percent]')).toHaveText('75%');
  await expect(count(page, 'classwork')).toHaveText('1/3');
  expect(await layout(page)).toEqual(working);

  // A refused number stays in its box with its reason; nothing moves.
  await box(page, 'Abdullayev').fill('12');
  await box(page, 'Abdullayev').press('Enter');
  await expect(box(page, 'Abdullayev')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('[data-lesson-mode-status="message"]')).toHaveText(
    en.journal.works.amount.replace('{{total}}', '10'),
  );
  expect(await layout(page)).toEqual(working);
  await box(page, 'Abdullayev').fill('');
  await box(page, 'Abdullayev').blur();

  // A save that fails is "not saved" in the box and the line; a tap sends it again.
  await page.route('**/scores', (route) => route.abort(), { times: 1 });
  await box(page, 'Abdullayev').fill('6');
  await box(page, 'Abdullayev').press('Enter');
  await expect(page.locator('[data-lesson-mode-status="failed"]')).toBeVisible();
  await expect(box(page, 'Abdullayev')).toHaveAttribute('data-save-state', 'failed');
  expect(await layout(page)).toEqual(working);
  await box(page, 'Abdullayev').click();
  await expect(box(page, 'Abdullayev')).toHaveAttribute('data-save-state', 'saved');
  expect(await layout(page)).toEqual(working);

  // "Mark the rest not graded": the empty box of a student present or late, not the absent
  // one's, nor a box already typed.
  await page.getByRole('button', { name: en.journal.lessonMode.rest.action }).click();
  // Review correction 2: the late student's empty box is filled, the absent one's is left, and
  // the boxes already typed keep their numbers.
  await expect(box(page, 'Hamidov')).toHaveValue('-');
  await expect(box(page, 'Ergasheva')).toHaveCount(0);
  await expect(box(page, 'Karimova')).toHaveValue('7.5');
  await expect(box(page, 'Abdullayev')).toHaveValue('6');
  await expect(count(page, 'classwork')).toHaveText('3/3');

  // "+" adds a second classwork once its title is typed.
  await page.getByRole('button', { name: en.journal.lessonMode.add.classwork }).click();
  const second = page.getByRole('textbox', { name: en.journal.works.classworkTitle });
  await expect(second).toHaveValue('');
  await second.fill('Quiz');
  await second.press('Enter');
  // Task 11.44: one Classwork tab; its two works are chosen inside it, each with its counter.
  const choices = page.locator('[data-lesson-mode-works="classwork"] button');
  await expect(choices).toHaveCount(2);
  await expect(choices.nth(1)).toContainText('Quiz');
  expect(await tabsFit()).toEqual(Array.from({ length: 7 }, () => true));

  // After a reload: two classworks and still no homework.
  await page.reload();
  await page.getByRole('tab', { name: /^Classwork/ }).click();
  await expect(page.getByRole('tab')).toHaveCount(3);
  await expect(page.locator('[data-lesson-mode-works="classwork"] button')).toHaveCount(2);
  await page.getByRole('tab', { name: /^Homework/ }).click();
  await expect(page.getByRole('textbox', { name: en.journal.works.homeworkTitle })).toHaveValue('');
  await expect(page.getByRole('button', { name: en.journal.lessonMode.rest.action })).toHaveCount(
    0,
  );
  // Task 11.43: a homework is open to every student, the absent one too, with no warning, and
  // waits for all four students to mark.
  const homeworkTitle = page.getByRole('textbox', { name: en.journal.works.homeworkTitle });
  await homeworkTitle.fill('Exercises');
  await homeworkTitle.press('Enter');
  const homeworkTotal = page.getByRole('textbox', { name: en.journal.lessonMode.total });
  await expect(homeworkTotal).toBeEnabled();
  await homeworkTotal.fill('10');
  await homeworkTotal.press('Enter');
  await expect(count(page, 'homework')).toHaveText('0/4');
  await expect(box(page, 'Ergasheva')).toBeVisible();
  await expect(row(page, 'Ergasheva').locator('[data-classwork-closed]')).toHaveCount(0);
  await box(page, 'Ergasheva').fill('8');
  await box(page, 'Ergasheva').press('Enter');
  await expect(box(page, 'Ergasheva')).toHaveAttribute('data-save-state', 'saved');
  await expect(row(page, 'Ergasheva').locator('[data-on-absent]')).toHaveCount(0);
  await expect(count(page, 'homework')).toHaveText('1/4');
  const sideways = 'document.documentElement.scrollWidth - document.documentElement.clientWidth';
  expect(await page.evaluate<number>(sideways)).toBe(0);

  // Task 11.44: the topic saves itself a moment after the last key. Its save is held unanswered
  // and the page reloaded without leaving the field: the warning before leaving comes, and the
  // text typed is there after the reload, sent again and saved.
  const topic = page.locator('[data-lesson-mode-topic-field]');
  await page.route('**/api/journal/lessons/*/topic', () => undefined, { times: 1 });
  const held = page.waitForRequest('**/api/journal/lessons/*/topic');
  await topic.click();
  await topic.fill('Cities of the Silk Road');
  await held;
  await expect(page.locator('[data-lesson-mode-topic-state="saving"]')).toBeVisible();
  const asked: string[] = [];
  page.once('dialog', (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  await page.reload();
  expect(asked).toEqual(['beforeunload']);
  await expect(topic).toHaveValue('Cities of the Silk Road');
  await expect(page.locator('[data-lesson-mode-topic-state="saved"]')).toBeVisible();
  await page.reload();
  await expect(topic).toHaveValue('Cities of the Silk Road');

  // A failed save is "Not saved", keeps the text, and a tap tries again.
  await page.route('**/api/journal/lessons/*/topic', (route) => route.abort(), { times: 1 });
  await topic.fill('Cities and roads');
  await topic.press('Enter');
  await expect(page.locator('[data-lesson-mode-topic-state="failed"]')).toContainText(
    en.journal.lessonMode.topicState.notSaved,
  );
  await expect(topic).toHaveValue('Cities and roads');
  await page.getByRole('button', { name: en.journal.lessonMode.topicState.retry }).click();
  await expect(page.locator('[data-lesson-mode-topic-state="saved"]')).toBeVisible();

  // On a computer the grid shows the 7.5 typed with a comma on the phone.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(journal);
  await expect(page.locator('[data-journal-grid]')).toBeVisible();
  await expect(
    page.locator('.ag-row').filter({ hasText: 'Karimova Shahzoda' }).first(),
  ).toContainText('7.5');
  // Task 11.43: the grid shows the absent student's classwork cells locked with the mark's word,
  // and the homework number with no warning.
  const absentRow = page
    .locator('.ag-row')
    .filter({ has: page.locator('[data-classwork-closed]') });
  await expect(absentRow.locator('[data-classwork-closed]').first()).toHaveText(marks.absent);
  await expect(page.locator('[data-on-absent]')).toHaveCount(0);

  // The Russian words fit at 375: no sideways scroll, no word cut.
  const context = await browser.newContext({ viewport: PHONE });
  const russian = await context.newPage();
  await russian.goto('/sign-in');
  await languageChooser(russian).selectOption('ru');
  await signIn(russian, ru, account.login, NEW_PASSWORD);
  await expect(heading(russian, ru.home.title)).toBeVisible();
  await russian.goto(journal);
  const buttons = russian.locator('[data-lesson-mode-marks] button');
  await expect(buttons.first()).toBeVisible();
  await expect(buttons.first()).toContainText(ru.journal.lessonMode.marks.present);
  // A word cut inside the button would make its text wider than the room it has.
  const cut = await russian.evaluate<number>(`[...document.querySelectorAll(
    '[data-lesson-mode-marks] button > span:first-child',
  )].filter((one) => one.scrollWidth > one.clientWidth + 1).length`);
  expect(cut).toBe(0);
  // Task 11.44: the Russian names of the three tabs fit on one line, never cut.
  const tabNames = await russian.evaluate<string[]>(`[...document.querySelectorAll(
    '[data-lesson-mode-tab-name]',
  )].filter((one) => one.scrollWidth > one.clientWidth + 1).map((one) => one.textContent + ' ' + one.scrollWidth + '/' + one.clientWidth)`);
  expect(tabNames).toEqual([]);
  expect(await russian.evaluate<number>(sideways)).toBe(0);
  await context.close();
});
