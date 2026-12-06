import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { accountOf } from './accounts';
import { currentPage, changeFirstPassword, heading, languageChooser, signIn } from './steps';

// docs/spec/07-journal.md, Opening a journal: "From the teacher's timetable:
// clicking a lesson opens the journal already scrolled sideways to that date";
// 06, Views and outputs: "Teacher home page: today's lessons as a list (...
// button to open the journal)"; 12, Speed targets: "Open a journal for a
// quarter: under 1 second" (task 6.2). The seeded journal of the "Journal
// browser test branch" holds a quarter of lessons with marks and a classwork.
// All names are invented.
test('a teacher opens the journal from today’s lesson on the home page and reads the grid', async ({
  page,
}, testInfo) => {
  const account = accountOf('journalTeacher');
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.home.title)).toBeVisible();

  const today = page.locator('[data-home-today]');
  // Task 11.45, design D: the row of the lesson is the link to its journal.
  const open = today.locator('a[data-row-link]').first();
  await expect(open).toBeVisible();
  const started = Date.now();
  await open.click();
  await expect(currentPage(page)).toHaveText(en.journal.sheet);
  const zokirova = page.locator('.ag-row').filter({ hasText: 'Zokirova Nodira' }).first();
  await expect(zokirova).toBeVisible();
  const opened = Date.now() - started;
  // Decision 18: the time is recorded for the report, not asserted (CI machines vary).
  testInfo.annotations.push({ type: 'journal-open-ms', description: String(opened) });

  // Opened from the home page, the grid covers the whole window (owner, 13 November 2026);
  // leaving it brings back the selectors, and the address no longer asks for it.
  await expect(page.locator('[data-journal-full-screen] [data-journal-grid]')).toBeVisible();
  await page.getByRole('button', { name: en.journal.page.exitFullScreen, exact: true }).click();
  await expect(page.locator('[data-journal-full-screen]')).toHaveCount(0);
  await expect(page).not.toHaveURL(/view=full/);

  // The title is the class and the subject (spec change of 18 November 2026).
  await expect(heading(page, '7 Oxford · Geography')).toBeVisible();
  await expect(page.locator('[data-journal-header]')).toContainText('Quarter 1');
  await expect(page.locator('[data-journal-header]')).toContainText('Teacher: Qodirov Sanjar');
  // The students in the one fixed order: A, Z, then oʻ after z.
  const names = page.locator('[row-id]:not([row-id="bottom"]) [col-id="name"]');
  await expect(names).toHaveText(['Abdullayeva Lola', 'Zokirova Nodira', 'Oʻktamov Bekzod']);
  // Figures from packages/calc in the pinned columns, and the bottom row.
  await expect(page.locator('[row-id="bottom"] [col-id="name"]')).toHaveText(
    en.journal.grid.classAverage,
  );
  await expect(page.locator('[data-journal-legend]')).toContainText(
    'Quarter result: attendance 20 · classwork 40 · homework 40',
  );

  // The student search, by another apostrophe.
  await page.getByLabel(en.journal.page.search, { exact: true }).fill("O'ktamov");
  await expect(names).toHaveText(['Oʻktamov Bekzod']);
  await page.getByLabel(en.journal.page.search, { exact: true }).fill('');

  // Task 8.1: the classwork of yesterday's lesson (seeded with a total of 10 and numbers):
  // its total changes to 20 after the confirmation, and a number typed in a cell shows its
  // percent from the server (07, The total).
  const work = page.getByRole('button', { name: /^Work: / }).last();
  await expect(work).toBeVisible();
  const column = await work.locator('xpath=ancestor::*[@col-id][1]').getAttribute('col-id');
  // The header names a work added by hand "… · unplanned"; the editor by its name alone.
  const workName = ((await work.getAttribute('aria-label')) ?? '')
    .replace(/^Work: /, '')
    .replace(` · ${en.journal.works.unplanned}`, '');
  // The owner, 20 November 2026: the work's header opens the lesson editor at its total.
  await work.click();
  const dialog = page.getByRole('dialog');
  const total = dialog.getByLabel(en.journal.editor.totalOf.replace('{{name}}', workName), {
    exact: true,
  });
  await total.fill('20');
  await total.press('Enter');
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText(en.journal.works.confirmTotalTitle);
  await question
    .getByRole('button', { name: en.journal.works.confirmTotalAction, exact: true })
    .click();
  await dialog.getByRole('button', { name: en.journal.entry.close, exact: true }).click();
  await expect(page.locator(`.ag-header-cell[col-id="${column ?? ''}"]`)).toContainText(
    en.journal.grid.total.replace('{{total}}', '20'),
  );
  const oktamov = await page
    .locator('.ag-row')
    .filter({ hasText: 'Oʻktamov Bekzod' })
    .first()
    .getAttribute('row-id');
  const cell = page.locator(`[row-id="${oktamov ?? ''}"] [col-id="${column ?? ''}"]`).last();
  await cell.click();
  await page.keyboard.type('15');
  await page.keyboard.press('Enter');
  await expect(cell).toContainText('15');
  await expect(cell).toContainText('75%');
  // Enter saved the number and moved down to the next student in the same column (owner,
  // 27 October 2026).
  const focused = page.locator('.ag-cell-focus');
  await expect(focused).toHaveAttribute('col-id', column ?? '');
  const below = await focused.locator('xpath=ancestor::*[@row-id][1]').getAttribute('row-id');
  expect(below).not.toBe(oktamov);
  // The lesson has no plan item ("No plan"): a classwork is added by hand.
  const before = await page.getByRole('button', { name: /^Work: / }).count();
  // The button under the A of the same lesson; the pinned columns may cover its place on screen,
  // so it is pressed from the keyboard.
  const lessonId = (column ?? '').split(':')[0] ?? '';
  const button = page
    .locator(`.ag-header-cell[col-id="${lessonId}:a"]`)
    .getByRole('button', { name: en.journal.card.open, exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
  // The owner, 20 November 2026: the lesson's button opens the one lesson editor.
  const works = page.getByRole('dialog');
  await works.getByRole('button', { name: en.journal.editor.addClasswork, exact: true }).click();
  // Task 10.6: the classwork is named when it is added, and the title is its column title.
  // The owner, 5 December 2026: no Add button; Enter (or a pause) adds it with its title.
  const added = works.getByLabel(en.journal.works.classworkTitle, { exact: true }).last();
  await added.fill('Fractions dictation');
  await added.press('Enter');
  await expect(
    works.getByRole('button', { name: en.journal.editor.addClasswork, exact: true }),
  ).toBeVisible();
  await works.getByRole('button', { name: en.journal.entry.close, exact: true }).click();
  await expect(page.getByRole('button', { name: /^Work: / })).toHaveCount(before + 1);
  await expect(
    page.getByRole('button', {
      name: 'Work: Fractions dictation',
      exact: true,
    }),
  ).toHaveCount(1);

  // Task 8.2 (07, Keyboard: "a key opens the comment"): the key C on an A cell opens the
  // comments of the student for that lesson; a note "visible to parents" is saved and the
  // cell shows its marker.
  const attendance = page.locator(`[row-id="${oktamov ?? ''}"] [col-id="${lessonId}:a"]`).last();
  await attendance.click();
  await page.keyboard.press('c');
  const comments = page.getByRole('dialog', { name: 'Comments: Oʻktamov Bekzod' });
  const note = comments.getByRole('region', { name: en.journal.comments.targets.note });
  await note.getByLabel(en.journal.comments.body, { exact: true }).fill('Helped a classmate');
  // The owner, 5 December 2026: saved as it is typed; the choice of readers saves at once.
  await note.getByLabel(en.journal.comments.visibility, { exact: true }).selectOption('parents');
  // The history shows after the save, the journal's read again and the history's read again: on a
  // loaded CI runner that took over the default 5 s (CI of pull request #460), so it waits longer.
  await expect(note.getByRole('list', { name: en.journal.comments.history })).toContainText(
    'Helped a classmate',
    { timeout: 15_000 },
  );
  await comments.getByRole('button', { name: en.journal.entry.close, exact: true }).click();
  await expect(attendance).toHaveClass(/after:border-t-info/);

  // Lesson mode for today's lesson.
  await page
    .getByRole('radio', { name: en.journal.page.lessonMode, exact: true })
    .check({ force: true });
  await expect(page.locator('[data-lesson-mode] [data-student]')).toHaveCount(3);

  // Opening a journal from the list brings its grid into view, also a second time, when its
  // data is already in the cache and the page draws before the router's own scroll to the
  // top (owner, 27 October 2026).
  const gridInView = async () => {
    await expect(page.locator('[data-journal-grid]')).toBeVisible();
    await expect.poll(() => page.evaluate<number>('window.scrollY')).toBeGreaterThan(0);
    // The box is measured from the top of the window: the grid starts inside it.
    const box = await page.locator('[data-journal-grid]').boundingBox();
    expect(box?.y ?? Infinity).toBeLessThan(page.viewportSize()?.height ?? 720);
  };
  const openFromList = async () => {
    await expect(heading(page, en.journal.page.title)).toBeVisible();
    await page.evaluate('window.scrollTo(0, 0)');
    await page.locator('main tbody tr').first().getByRole('button').first().click();
    await gridInView();
  };
  await page.getByRole('link', { name: en.journal.page.title, exact: true }).click();
  await openFromList();
  await page.goBack();
  await openFromList();

  // Fast entry (owner, 28 October 2026): numbers typed with Enter in one burst land in the
  // students' rows in turn, each saved, with no "changed by someone else" question. Before,
  // the redraw after the first save stopped the next edit: a number was lost or went into the
  // first row again. The classwork's total is 20 since above.
  const rowOf = async (name: string) =>
    (await page.locator('.ag-row').filter({ hasText: name }).first().getAttribute('row-id')) ?? '';
  const ids = [
    await rowOf('Abdullayeva Lola'),
    await rowOf('Zokirova Nodira'),
    await rowOf('Oʻktamov Bekzod'),
  ];
  const workCell = (id: string) =>
    page.locator(`[row-id="${id}"] [col-id="${column ?? ''}"]`).last();
  await workCell(ids[0] ?? '').click();
  await page.keyboard.type('7\n9\n8\n');
  await expect(workCell(ids[0] ?? '')).toContainText('35%');
  await expect(workCell(ids[1] ?? '')).toContainText('45%');
  await expect(workCell(ids[2] ?? '')).toContainText('40%');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Task 11.25b took 7.5; task 11.38 (requirement changed, plan decision 2; `07`, The total: "A
  // comma typed is read as the point, in every language"): "7,5" is saved as 7.5, 7.5 out of 20
  // shows 38%.
  await workCell(ids[0] ?? '').click();
  await page.keyboard.type('7,5\n');
  await expect(page.locator('[data-refused-number]')).toHaveCount(0);
  await expect(workCell(ids[0] ?? '')).toContainText('7.5');
  await expect(workCell(ids[0] ?? '')).toContainText('38%');

  // On a phone (owner, 20 November 2026): lesson mode with the selectors folded, today's lessons
  // as rows that each open the journal on the home page, and neither page scrolls sideways.
  const sideways = 'document.documentElement.scrollWidth - document.documentElement.clientWidth';
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('[data-lesson-mode] [data-student]')).toHaveCount(3);
  await expect(page.locator('[data-journal-choose]')).toBeVisible();
  await expect(page.locator('[data-journal-grid]')).toHaveCount(0);
  expect(await page.evaluate<number>(sideways)).toBe(0);
  await page.goto('/');
  const cards = page.locator('[data-home-today-list]');
  await expect(cards.locator('a[data-row-link]').first()).toBeVisible();
  await expect(page.locator('[data-home-today] table')).toHaveCount(0);
  expect(await page.evaluate<number>(sideways)).toBe(0);
});
