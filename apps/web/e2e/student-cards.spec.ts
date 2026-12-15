import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { en } from '../src/i18n/locales/en';
import { accountOf, type AccountKey } from './accounts';
import { changeFirstPassword, heading, languageChooser, signIn } from './steps';
import { codeNow } from './totp';

const noSidewaysScroll = (page: Page) =>
  page.evaluate<boolean>(
    '(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)()',
  );

/** Signs in a seeded account that sets up the second step of sign-in first (its role needs it). */
async function signedIn(page: Page, key: AccountKey) {
  const account = accountOf(key);
  await page.goto('/sign-in');
  await languageChooser(page).selectOption('en');
  await signIn(page, en, account.login, account.password);
  await changeFirstPassword(page, en, account);
  await expect(heading(page, en.setUp.title)).toBeVisible();
  await page.getByRole('button', { name: en.setUp.start, exact: true }).click();
  const secret = await page.locator('dd').innerText();
  await page.getByLabel(en.setUp.code, { exact: true }).fill(codeNow(secret));
  await page.getByRole('button', { name: en.setUp.confirm, exact: true }).click();
  await page.getByRole('checkbox', { name: en.setUp.saved }).check();
  await page.getByRole('button', { name: en.setUp.continue, exact: true }).click();
  await expect(heading(page, en.home.title)).toBeVisible();
}

/** The path of a card link, whatever address the server names. */
const pathOf = (url: string): string => new URL(url).pathname;

// Task 11.64: docs/spec/04-people.md, Student cards. The Academic Vice Principal ticks the two
// students of 7 Oxford and makes their links, downloads the QR codes and the list at
// 1440 × 900; anyone opens a card with no sign-in at 375 px; after Replace link the old card
// says only "This card is not valid". All names are invented.
test('makes card links for ticked students, downloads them, and shows the card without sign-in', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const vice = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  await signedIn(vice, 'cardsVice');
  await vice.goto('/people/students');
  await expect(heading(vice, en.people.students.title)).toBeVisible();
  await expect(vice.locator('tbody tr')).toHaveCount(2);
  for (const box of await vice.locator('tbody input[type="checkbox"]').all()) {
    await box.check();
  }
  await vice.getByRole('button', { name: en.studentCards.bulk, exact: true }).click();
  const panel = vice.getByRole('complementary', { name: en.studentCards.panelTitle });
  await panel.getByRole('button', { name: en.studentCards.make, exact: true }).click();
  await expect(
    panel.getByText(
      en.studentCards.made
        .replace('{{made}}', '2')
        .replace('{{kept}}', '0')
        .replace('{{notActive}}', '0'),
      { exact: true },
    ),
  ).toBeVisible();

  const [zip] = await Promise.all([
    vice.waitForEvent('download'),
    panel.getByRole('button', { name: en.studentCards.qr, exact: true }).click(),
  ]);
  expect(zip.suggestedFilename()).toBe(`${en.studentCards.qrFile}.zip`);
  const files = unzipSync(new Uint8Array(await readFile((await zip.path()) ?? '')));
  expect(Object.keys(files).sort()).toEqual([
    '7 Oxford Abdullayeva Shahnoza.png',
    '7 Oxford Mirzayev Jasur.png',
  ]);
  for (const bytes of Object.values(files)) {
    // A PNG file: its signature.
    expect([...bytes.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  }
  const [list] = await Promise.all([
    vice.waitForEvent('download'),
    panel.getByRole('button', { name: en.studentCards.list, exact: true }).click(),
  ]);
  expect(list.suggestedFilename()).toMatch(/\.xlsx$/);
  await panel.getByRole('button', { name: en.people.students.cancel, exact: true }).click();

  await vice.getByRole('button', { name: 'Abdullayeva Shahnoza', exact: true }).click();
  const record = vice.getByRole('complementary', { name: 'Shahnoza Abdullayeva' });
  const link = record.locator('[data-cards="url"]');
  await expect(link).toBeVisible();
  const first = await link.innerText();
  await expect(record.getByRole('img', { name: en.studentCards.profile.qr })).toBeVisible();

  // Anyone, with no session, on a phone.
  const stranger = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const phone = await stranger.newPage();
  await phone.goto(pathOf(first));
  await expect(phone.getByRole('heading', { name: 'Shahnoza Abdullayeva' })).toBeVisible();
  await expect(phone.locator('[data-card="class"]')).toHaveText('7 Oxford');
  await expect(phone.locator('[data-card="uid"]')).toHaveText('2607971');
  await expect(phone.locator('[data-card="branch"]')).toHaveText(
    'Student cards browser test branch',
  );
  await expect(phone.locator('[data-card="no-exemptions"]')).toBeVisible();
  // Task 11.65: where the student should be now: the seed's lesson over the whole of today, with
  // no room and no soat (the branch has no bell schedule), and nothing after it.
  await expect(phone.locator('[data-card="now"]')).toHaveText(
    `${en.studentCards.page.now}: Card mathematics, ${en.studentCards.page.noRoom}, 00:00–23:59`,
  );
  await expect(phone.locator('[data-card="next"]')).toHaveText(en.studentCards.page.noMoreLessons);
  await expect(phone.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    'noindex, nofollow',
  );
  expect(await noSidewaysScroll(phone)).toBe(true);

  // A lost card: Replace link, and the old card is no longer valid.
  await record.getByRole('button', { name: en.studentCards.profile.replace, exact: true }).click();
  const dialog = vice.getByRole('alertdialog', { name: en.studentCards.profile.replaceTitle });
  await dialog.getByRole('button', { name: en.studentCards.profile.replace, exact: true }).click();
  await expect(record.getByText(en.studentCards.profile.replaced, { exact: true })).toBeVisible();
  await expect(link).not.toHaveText(first);
  const second = await link.innerText();

  await phone.goto(pathOf(first));
  await expect(phone.locator('[data-card="not-valid"]')).toHaveText(en.studentCards.page.notValid);
  await phone.goto(pathOf(second));
  await expect(phone.getByRole('heading', { name: 'Shahnoza Abdullayeva' })).toBeVisible();
  await stranger.close();
  await vice.close();
});
