import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import type { ru } from '../src/i18n/locales/ru';
import type { uz } from '../src/i18n/locales/uz';
import { NEW_PASSWORD, type Credentials } from './accounts';

/** The texts every language has; the page is checked against the chosen one. */
export type PageTexts = typeof uz | typeof ru | typeof en;

export const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });

/**
 * The name of the page in its breadcrumbs, for a page whose title names a record: the journal is
 * titled by its class and subject, and named "Class journal" here (`07`, Opening a journal).
 */
export const currentPage = (page: Page) =>
  page
    .getByRole('navigation', { name: en.layout.breadcrumbs, exact: true })
    .locator('li[aria-current="page"]');

/**
 * A link of the page's own header (`PageHeader`, inside `main`), never one of the same words
 * elsewhere: an empty list repeats its header's actions in its empty state (`12`, an empty page
 * shows its first action), so "Import from Excel" is on the page twice while the branch holds
 * no record yet, which depends on which tests ran before (CI, 5 November 2026).
 */
export const headerLink = (page: Page, name: string) =>
  page.getByRole('main').locator('header').getByRole('link', { name, exact: true });

/**
 * The address of a list with "All" chosen in the filter that opens it on the records in use
 * (owner, 28 November 2026): a test that reads a record that left, closed, ended or was
 * revoked opens the list so, or chooses the filter with `showEveryRow`.
 */
export const everyRow = (path: string, filter = 'status'): string =>
  `${path}?f=${encodeURIComponent(JSON.stringify({ [filter]: '*' }))}`;

/** "All" chosen in the filter of a list that opens on the records in use (`everyRow`). */
export async function showEveryRow(page: Page, filterLabel: string): Promise<void> {
  await openListFilters(page.getByRole('main'));
  await page
    .getByRole('main')
    .getByRole('combobox', { name: filterLabel, exact: true })
    // The toolbar's filter comes before any field of the same name in a side panel.
    .first()
    .selectOption({ label: en.list.all });
}

/** The language chooser of the page, named in the language the page is in now. */
export const languageChooser = (page: Page, t: PageTexts = en) =>
  page.getByRole('combobox', { name: t.language.label, exact: true });

export async function signIn(
  page: Page,
  t: PageTexts,
  login: string,
  password: string,
): Promise<void> {
  await page.getByLabel(t.signIn.login, { exact: true }).fill(login);
  await page.getByLabel(t.signIn.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: t.signIn.submit, exact: true }).click();
}

/** The forced change of a first password. */
export async function changeFirstPassword(
  page: Page,
  t: PageTexts,
  account: Credentials,
): Promise<void> {
  await expect(heading(page, t.password.titleForced)).toBeVisible();
  await page.getByLabel(t.password.currentOneTime, { exact: true }).fill(account.password);
  await page.getByLabel(t.password.new, { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel(t.password.repeat, { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: t.password.submit, exact: true }).click();
  // Task 11.46: "Password changed" stands before the next step.
  await expect(page.getByText(t.password.changedForced, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: t.password.continue, exact: true }).click();
}

/**
 * The person at the foot of the navy menu (docs/design-system.md, Layout
 * shell; pull request #61, decision 3): the own account, the password, the
 * theme and the language. From 640 px up.
 */
export async function openPersonMenu(page: Page, t: PageTexts = en): Promise<void> {
  await page.getByRole('button', { name: t.layout.account, exact: true }).click();
}

/** Sign-out from the foot of the menu, back to the sign-in page. */
export async function signOutFromMenu(page: Page, t: PageTexts = en): Promise<void> {
  await page.getByRole('button', { name: t.layout.signOut, exact: true }).click();
  await expect(heading(page, t.signIn.title)).toBeVisible();
}

/** A theme chosen in the person menu. */
export async function chooseTheme(
  page: Page,
  t: PageTexts,
  theme: 'device' | 'light' | 'dark',
): Promise<void> {
  await openPersonMenu(page, t);
  await page.getByRole('menuitemradio', { name: t.theme[theme], exact: true }).click();
}

/** The three views of a page in the check of tasks 2.7c-1 and 2.7c-2a. */
const VIEWS = [
  { name: 'light', width: 1440, height: 900, colorScheme: 'light' },
  { name: 'dark', width: 1440, height: 900, colorScheme: 'dark' },
  { name: 'phone', width: 390, height: 844, colorScheme: 'light' },
] as const;

/** Where `checkPage` saves its screenshots with SCREENSHOTS=1, for the report. */
const PAGE_SCREENS = path.join(import.meta.dirname, '../../../docs/screens/2.7c-3');

interface Measured {
  h1: number;
  scrollWidth: number;
  innerWidth: number;
  /** The innermost elements that reach past the right edge, for a readable failure. */
  outside: string[];
  /** Each visible button of the Button part: its height and its words. */
  buttons: { height: number; text: string }[];
  /** Each visible checkbox: the size of its target (its label, or the box without one). */
  checkboxes: { height: number; width: number; text: string }[];
  /**
   * Each visible side panel: its name, the words of its primary buttons, and
   * what of it follows its bottom row of actions (task 2.7c-2b-1).
   */
  panels: { name: string; primaries: string[]; beforeActions: string[] }[];
}

/**
 * Task 2.7c-1 (pull request #80): a page against docs/design-system.md, in
 * light and dark at 1440 x 900 and in light at 390 x 844. One page title; the
 * page never scrolls sideways (Layout shell, phone width); every visible
 * button is one of the sizes of Buttons: 32 or 40 high on a desktop, 44 at
 * phone width, and 48 only on the sign-in frame. The theme follows the
 * device (the account never chose one), so the dark view is the device's.
 * At phone width every checkbox's target is 44 px (task 2.7c-2a). A side
 * panel shows at most one primary button, and nothing of it follows its row of
 * actions (task 2.7c-2b-1).
 * With SCREENSHOTS=1 it saves docs/screens/2.7c-2b-2b/<name>-<view>.png. The page
 * is left in light at 1440 x 900.
 */
/**
 * The page follows the device's theme (`theme.ts`; `theme.test.tsx` holds the following itself).
 * Chromium sometimes drops the media query's change event of `emulateMedia` (task 11.46: the
 * listener never ran while `matchMedia` already said dark; CI and `main` failed the pages walk
 * on it). Then the device is set to the other scheme and back, which reports the change again;
 * the page must still draw the scheme within the wait.
 */
async function expectDeviceTheme(page: Page, colorScheme: 'light' | 'dark'): Promise<void> {
  const drawn = colorScheme === 'dark' ? /dark/ : /^(?!.*dark)/;
  for (let attempt = 1; ; attempt += 1) {
    try {
      await expect(page.locator('html')).toHaveClass(drawn, { timeout: 3_000 });
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      await page.emulateMedia({ colorScheme: colorScheme === 'dark' ? 'light' : 'dark' });
      await page.emulateMedia({ colorScheme });
    }
  }
}

export async function checkPage(
  page: Page,
  name: string,
  {
    signInFrame = false,
  }: {
    signInFrame?: boolean;
  } = {},
): Promise<void> {
  for (const view of VIEWS) {
    await page.setViewportSize({ width: view.width, height: view.height });
    await page.emulateMedia({ colorScheme: view.colorScheme });
    await expectDeviceTheme(page, view.colorScheme);
    // A string, as the other browser tests: the e2e files have no DOM types.
    const measured = await page.evaluate<Measured>(`(() => {
      const visible = (element) => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden';
      };
      return {
        h1: [...document.querySelectorAll('h1')].filter(visible).length,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: document.documentElement.clientWidth,
        outside: [...document.querySelectorAll('body *')]
          .filter((element) => visible(element) && element.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
          .filter((element) => ![...element.children].some((child) => child.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5))
          .slice(0, 5)
          .map((element) => element.tagName.toLowerCase() + ' "' + (element.textContent ?? '').trim().slice(0, 40) + '" ' + String(element.className).slice(0, 80)),
        buttons: [...document.querySelectorAll('[data-slot="button"]')].filter(visible).map((button) => ({
          height: Math.round(button.getBoundingClientRect().height),
          text: (button.getAttribute('aria-label') ?? button.textContent ?? '').trim(),
        })),
        panels: [...document.querySelectorAll('aside')].filter(visible).map((panel) => {
          const actions = [...panel.querySelectorAll('[data-slot="panel-actions"]')].find(visible);
          return {
            name: panel.getAttribute('aria-label') ?? '',
            primaries: [...panel.querySelectorAll('[data-variant="default"], a[class*="bg-primary"]')]
              .filter(visible)
              .map((button) => (button.getAttribute('aria-label') ?? button.textContent ?? '').trim()),
            // What stands between the title row and the actions: nothing, since the actions are in
            // the panel's header (owner, 17 November 2026). The title, its Close and their icons
            // come before them.
            beforeActions: actions === undefined
              ? []
              : [...panel.querySelectorAll('*')]
                  .filter((element) => visible(element) && !actions.contains(element) && !element.contains(actions) && element.closest('h2') === null && element.closest('button') === null && element.querySelector('h2') === null && (actions.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING) !== 0)
                  .slice(0, 3)
                  .map((element) => element.tagName.toLowerCase() + ' "' + (element.textContent ?? '').trim().slice(0, 40) + '"'),
          };
        }),
        checkboxes: [...document.querySelectorAll('input[type="checkbox"]')].filter(visible).map((box) => {
          const target = (box.closest('label') ?? box).getBoundingClientRect();
          return {
            height: Math.round(target.height),
            width: Math.round(target.width),
            text: (box.getAttribute('aria-label') ?? box.closest('label')?.textContent ?? '').trim().slice(0, 40),
          };
        }),
      };
    })()`);
    const where = `${name}, ${view.name}`;
    expect(measured.h1, `${where}: one page title`).toBe(1);
    expect(
      measured.scrollWidth,
      `${where}: no sideways scroll (${measured.outside.join('; ')})`,
    ).toBeLessThanOrEqual(measured.innerWidth);
    // Below 640 px every size is 44 (button.tsx); 32 and 40 on a desktop.
    const allowed = view.name === 'phone' ? [44] : [32, 40];
    if (signInFrame) {
      allowed.push(48);
    }
    const wrong = measured.buttons.filter((button) => !allowed.includes(button.height));
    expect(wrong, `${where}: buttons of the sizes of the design system`).toEqual([]);
    // Accessibility: "touch targets of 44 px at phone width" (task 2.7c-2a).
    if (view.name === 'phone') {
      const small = measured.checkboxes.filter((box) => box.height < 44 || box.width < 44);
      expect(small, `${where}: checkbox targets of 44 px`).toEqual([]);
    }
    // Principle: one primary per area; Layout shell, Lists: the side panel's
    // actions in its header, under the title (owner, 17 November 2026), every
    // side panel without exception.
    for (const panel of measured.panels) {
      expect(
        panel.primaries.length,
        `${where}: one primary in the side panel "${panel.name}" (${panel.primaries.join(', ')})`,
      ).toBeLessThanOrEqual(1);
      expect(
        panel.beforeActions,
        `${where}: the actions of the side panel "${panel.name}" are in its header`,
      ).toEqual([]);
    }
    if (process.env.SCREENSHOTS === '1') {
      mkdirSync(PAGE_SCREENS, { recursive: true });
      await page.screenshot({ path: path.join(PAGE_SCREENS, `${name}-${view.name}.png`) });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
}

/**
 * Task 2.7c-2a (pull request #81): a list's "New …" opens the form in the side
 * panel; the page is checked with it open, and nothing is saved.
 */
export async function checkNewRecord(
  page: Page,
  name: string,
  add: string,
  newTitle: string,
): Promise<void> {
  const button = page.getByRole('button', { name: add, exact: true }).first();
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByRole('complementary', { name: newTitle })).toBeVisible();
  await checkPage(page, `${name}-new`);
}

/**
 * An action of a record in its side panel, by its words (owner, 17 November 2026): a button of
 * the panel's header, a button of a part of the panel (a tab's own "Add"), or an item of its
 * "More" menu, which is opened for it. Waits until the action is there, as a click does: the
 * panel may still be reading the record. Click it after.
 *
 * Task 11.37: each round waits for the state it reads, never for a time. Before, a round clicked
 * "More" and counted its items at once, before the menu had rendered, then closed it again; on a
 * slow runner every round of the 5 s wait did so and the action was never found (moves.spec.ts,
 * pages.spec.ts, people.spec.ts in CI). And a menu closed with Escape was waited for by its
 * button's `aria-expanded` only, while its inert backdrop still covered the panel and caught the
 * next click (moves.spec.ts, CI of 25 November 2026). Now the menu is waited for to be open
 * before its items are read, and to be gone after it is closed.
 */
export async function panelAction(panel: Locator, name: string): Promise<Locator> {
  const page = panel.page();
  await expect(panel).toBeVisible();
  const actions = panel.locator('[data-slot="panel-actions"]');
  const button = actions.getByRole('button', { name, exact: true });
  const inPanel = panel.getByRole('button', { name, exact: true });
  const more = actions.locator('[aria-haspopup="menu"]');
  const item = page.getByRole('menuitem', { name, exact: true });
  const menu = page.getByRole('menu');
  let found: Locator | null = null;
  await expect
    .poll(
      async () => {
        if ((await button.count()) > 0) {
          found = button;
        } else if ((await inPanel.count()) > 0) {
          found = inPanel.first();
        } else if ((await more.count()) > 0) {
          if ((await more.getAttribute('aria-expanded')) !== 'true') {
            await more.click();
          }
          // Its items are read once the menu is open, not while it is still rendering.
          await expect(menu).toBeVisible();
          if ((await item.count()) > 0) {
            found = item;
          } else {
            // Not there yet: the menu is closed again with its own button and waited for to be
            // gone, and asked again.
            await more.click();
            await expect(menu).toHaveCount(0);
          }
        }
        return found !== null;
      },
      { message: `the action "${name}" of the side panel` },
    )
    .toBe(true);
  if (found === null) {
    throw new Error(`The side panel has no action "${name}".`);
  }
  // The header can lay out again while the panel settles (an action moves out of "More"): a
  // menu opened while the action was still in it is closed first, or it covers the button.
  if (found !== item && (await more.count()) > 0) {
    if ((await more.getAttribute('aria-expanded')) === 'true') {
      await page.keyboard.press('Escape');
      await expect(more).toHaveAttribute('aria-expanded', 'false');
    }
    // Gone, with its backdrop, before the button is clicked.
    await expect(menu).toHaveCount(0);
  }
  return found;
}

/** The words of every action of a record in its side panel: the header's, then those in "More". */
export async function allPanelActions(panel: Locator): Promise<string[]> {
  const actions = panel.locator('[data-slot="panel-actions"]');
  await expect(actions).toBeVisible();
  const names = (await actions.locator('[data-slot="button"]').allTextContents()).filter(
    (text) => text !== '',
  );
  const more = actions.locator('[aria-haspopup="menu"]');
  if ((await more.count()) === 0) {
    return names;
  }
  await more.click();
  const menu = panel.page().getByRole('menu');
  await expect(menu).toBeVisible();
  const items = await menu.getByRole('menuitem').allTextContents();
  // Escape closes the menu only, never the panel with it (found by the browser tests, 18 November
  // 2026): every check of a panel's actions checks this too. A menu that closed itself as the
  // record was read again is not pressed for: the panel takes an Escape outside a menu.
  if (await menu.isVisible()) {
    await menu.press('Escape');
  }
  await expect(menu).toHaveCount(0);
  await expect(panel).toBeVisible();
  return [...names, ...items];
}

/** A page of the parent portal by its menu name (19 November 2026: the tab bar and "More"). */
type PortalPageName =
  'today' | 'timetable' | 'homework' | 'grades' | 'attendance' | 'rating' | 'announcements';

/**
 * Opens a page of the parent portal as a parent does: its tab of the tab bar at phone width,
 * the page under "More" for the rest, or the navy menu from 640 px.
 */
export async function openPortalPage(page: Page, name: PortalPageName): Promise<void> {
  const nav = page.getByRole('navigation', { name: en.portal.pages }).filter({ visible: true });
  const tab = nav.getByRole('link', { name: en.portal[name].tab, exact: true });
  const item = nav.getByRole('link', { name: en.portal[name].title, exact: true });
  if ((await tab.count()) > 0) {
    await tab.click();
  } else if ((await item.count()) > 0) {
    await item.click();
  } else {
    await nav.getByRole('button', { name: en.portal.more, exact: true }).click();
    await page
      .getByRole('dialog', { name: en.portal.more })
      .getByRole('link', { name: en.portal[name].title, exact: true })
      .click();
  }
  await expect(page).toHaveURL(new RegExp(`/${name}(\\?.*)?$`));
}

/** The parent's own account page, from "More" at phone width or the menu's foot. */
export async function openPortalAccount(page: Page): Promise<void> {
  const nav = page.getByRole('navigation', { name: en.portal.pages }).filter({ visible: true });
  const more = nav.getByRole('button', { name: en.portal.more, exact: true });
  if ((await more.count()) > 0) {
    await more.click();
    await page
      .getByRole('dialog', { name: en.portal.more })
      .getByRole('link', { name: en.portal.account, exact: true })
      .click();
  } else {
    await page.getByRole('link', { name: en.portal.account, exact: true }).click();
  }
  await expect(page).toHaveURL(/\/parent$/);
}

/** The child switcher at the top of the portal, named for the child shown. */
export function portalChild(page: Page, first: string, last: string): Locator {
  return page.getByRole('button', {
    name: en.portal.switchChild.replace('{{first}}', first).replace('{{last}}', last),
    exact: true,
  });
}

/**
 * Opens the filters of a list, folded behind its Filters button at every width (owner,
 * 4 December 2026: "filters should be inside Filters"); nothing when they are open already.
 */
export async function openListFilters(scope: Page | Locator): Promise<void> {
  const button = scope.getByRole('button', { name: new RegExp(`^${en.list.filters}`, 'u') });
  if ((await button.getAttribute('aria-expanded')) === 'false') await button.click();
}
