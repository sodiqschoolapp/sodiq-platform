import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, renderApp, sessionOf, SOUTH } from '@/testing/render-app';
import { activeOptionsOf, initialsOf, litItem, MenuItemText, tabBarSplit } from './app-menu';
import { MENU_STORAGE_KEY } from './menu-state';

const heading = (name: string) => screen.findByRole('heading', { name });
const side = () => within(screen.getByRole('navigation', { name: en.layout.menu }));

// docs/design-system.md, This app, Phone tab bar: "The role's first four menu
// items and \"More\""; "More" is always there (pull request #61, plan review 6).
describe('the split of the tab bar', () => {
  it.each([
    [2, 2, 0],
    [4, 4, 0],
    [5, 4, 1],
    [9, 4, 5],
  ])('gives %i items as %i tabs and %i under "More"', (count, tabs, more) => {
    const items = Array.from({ length: count }, (_, index) => index);
    const split = tabBarSplit(items);
    expect(split.tabs).toEqual(items.slice(0, tabs));
    expect(split.more).toEqual(items.slice(tabs));
    expect(split.more).toHaveLength(more);
  });

  it('keeps "More" for a role with few items', async () => {
    fakeApi({ 'GET /api/auth/session': () => json(sessionOf()) });
    renderApp('/');
    await heading(en.home.title);
    const bar = within(screen.getByRole('navigation', { name: en.menu.tabs }));
    expect(bar.getAllByRole('link').length).toBeLessThanOrEqual(4);
    expect(bar.getByRole('button', { name: en.menu.more })).toBeDefined();
  });
});

// docs/design-system.md, Layout shell, Menu: "a count as a plain number at
// the right of an item"; What we never do 4 and 12: no pill, no dot.
describe('a count in the menu', () => {
  it('is a plain number beside the word, and nothing when there is none', () => {
    const { container, rerender } = render(<MenuItemText title="Requests" count={3} />);
    const count = container.querySelector('[data-count]');
    expect(count?.textContent).toBe('3');
    expect(count?.className).not.toMatch(/rounded|bg-/);
    rerender(<MenuItemText title="Requests" count={0} />);
    expect(container.querySelector('[data-count]')).toBeNull();
    rerender(<MenuItemText title="Requests" />);
    expect(container.textContent).toBe('Requests');
  });
});

describe('the person at the foot of the menu', () => {
  it('has initials from the parts of the login', () => {
    expect(initialsOf('d.karimova')).toBe('DK');
    expect(initialsOf('aziz')).toBe('AZ');
    // The modifier letter of oʻ is not a letter of its own.
    expect(initialsOf('oʻ.rahimov')).toBe('OR');
    expect(initialsOf('')).toBe('');
  });

  // Pull request #61, decision 6: the login and the role on display.
  it('shows the login, the role and the initials, with sign-out beside it', async () => {
    fakeApi({ 'GET /api/auth/session': () => json(sessionOf({ login: 'n.saidova' })) });
    renderApp('/');
    await heading(en.home.title);

    const person = screen.getByRole('button', { name: en.layout.account });
    expect(person.textContent).toContain('NS');
    expect(person.textContent).toContain('n.saidova');
    expect(person.textContent).toContain(en.roles.teacher);
    expect(screen.getByRole('button', { name: en.layout.signOut })).toBeDefined();
  });

  // Task 2.3a: the person's name (from the staff record) replaces the login.
  it('shows the name of the person, with its initials, and not the login', async () => {
    fakeApi({
      'GET /api/auth/session': () =>
        json(
          sessionOf({ login: 'n.saidova', name: { firstName: 'Nargiza', lastName: 'Saidova' } }),
        ),
    });
    renderApp('/');
    await heading(en.home.title);

    const person = screen.getByRole('button', { name: en.layout.account });
    expect(person.textContent).toContain('Nargiza Saidova');
    expect(person.textContent).toContain('NS');
    expect(person.textContent).not.toContain('n.saidova');

    // The same name at the top of "More" on a phone.
    fireEvent.click(
      within(screen.getByRole('navigation', { name: en.menu.tabs })).getByRole('button', {
        name: en.menu.more,
      }),
    );
    const more = await screen.findByRole('dialog', { name: en.menu.more });
    expect(more.querySelector('[data-person]')?.textContent).toBe('NSNargiza Saidova');
  });
});

// Edge cases, Accounts and sign-in: "A banner shows while fewer than two
// exist" (task 2.3a).
describe('the Super Admin banner', () => {
  const superAdmin = () =>
    sessionOf({ assignments: [{ role: 'super_admin', branchId: null }], branches: [NORTH, SOUTH] });

  it('shows to a Super Admin while fewer than two are active', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(superAdmin()),
      'GET /api/access/super-admins': () => json({ active: 1 }),
    });
    renderApp('/');
    expect(await screen.findByText(en.layout.superAdminBanner)).toBeDefined();
  });

  it('is not there with two', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(superAdmin()),
      'GET /api/access/super-admins': () => json({ active: 2 }),
    });
    renderApp('/');
    await heading(en.home.title);
    expect(calls.some((call) => call.route === 'GET /api/access/super-admins')).toBe(true);
    expect(screen.queryByText(en.layout.superAdminBanner)).toBeNull();
  });

  it('is never asked for by a Teacher', async () => {
    const calls = fakeApi({ 'GET /api/auth/session': () => json(sessionOf()) });
    renderApp('/');
    await heading(en.home.title);
    expect(calls.some((call) => call.route === 'GET /api/access/super-admins')).toBe(false);
  });
});

// docs/design-system.md, Layout shell, Menu: "It can collapse to a 72-wide
// rail of icons with the shield logo; the choice is kept in the browser"
// ("Decided ahead for tasks 2.2d and 2.7", item 5: key `sodiq.menu`).
describe('the collapsed menu', () => {
  it('keeps its items by name, and is kept in the browser', async () => {
    fakeApi({ 'GET /api/auth/session': () => json(sessionOf()) });
    renderApp('/');
    await heading(en.home.title);

    const collapse = screen.getByRole('button', { name: en.menu.collapse });
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(collapse);

    expect(window.localStorage.getItem(MENU_STORAGE_KEY)).toBe('rail');
    const expand = screen.getByRole('button', { name: en.menu.expand });
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    // An icon alone is named (Icons; pull request #61, decision 9).
    const home = side().getByRole('link', { name: en.menu.home });
    expect(home.textContent).toBe('');
    expect(home.getAttribute('aria-current')).toBe('page');
    // The login and role leave the foot; the person keeps its name.
    expect(screen.getByRole('button', { name: en.layout.account }).textContent).not.toContain(
      'm.ergasheva',
    );
  });

  it('is read back when the app opens again', async () => {
    window.localStorage.setItem(MENU_STORAGE_KEY, 'rail');
    fakeApi({ 'GET /api/auth/session': () => json(sessionOf()) });
    renderApp('/');
    await heading(en.home.title);

    expect(screen.getByRole('button', { name: en.menu.expand })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: en.menu.expand }));
    expect(window.localStorage.getItem(MENU_STORAGE_KEY)).toBe('open');
  });

  it('opens as the full menu when the browser refuses its storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage refused');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage refused');
    });
    fakeApi({ 'GET /api/auth/session': () => json(sessionOf()) });
    try {
      renderApp('/');
      await heading(en.home.title);
      expect(screen.getByRole('button', { name: en.menu.collapse })).toBeDefined();
      // The choice still holds for the visit.
      fireEvent.click(screen.getByRole('button', { name: en.menu.collapse }));
      expect(screen.getByRole('button', { name: en.menu.expand })).toBeDefined();
    } finally {
      vi.restoreAllMocks();
    }
  });
});

// `12`, Context: "The branch, academic year and quarter in use are always
// shown in the top bar."
describe('the branch in the top bar', () => {
  it('is its name with one branch, and a select with two', async () => {
    fakeApi({ 'GET /api/auth/session': () => json(sessionOf()) });
    renderApp('/');
    await heading(en.home.title);
    const banner = within(screen.getByRole('banner', { name: en.layout.topBar }));
    expect(banner.getByTitle(en.switcher.branch).textContent).toContain(NORTH.name);
    expect(banner.queryByRole('combobox', { name: en.switcher.branch })).toBeNull();
  });

  it('is a select with two branches', async () => {
    fakeApi({
      'GET /api/auth/session': () =>
        json(
          sessionOf({
            assignments: [
              { role: 'teacher', branchId: NORTH.id },
              { role: 'teacher', branchId: SOUTH.id },
            ],
            branches: [NORTH, SOUTH],
          }),
        ),
    });
    renderApp('/');
    await heading(en.home.title);
    expect(
      within(screen.getByRole('banner', { name: en.layout.topBar })).getByRole('combobox', {
        name: en.switcher.branch,
      }),
    ).toBeDefined();
  });
});

// docs/design-system.md, Layout shell, Top bar: "the search field with \"Ctrl
// K\" as plain text at its right, and at the right the notifications button".
describe('the top bar', () => {
  it('holds the search with its shortcut as plain text, the notifications and the feedback', async () => {
    fakeApi({ 'GET /api/auth/session': () => json(sessionOf()) });
    renderApp('/');
    await heading(en.home.title);
    const banner = within(screen.getByRole('banner', { name: en.layout.topBar }));

    const search = banner.getByRole('button', { name: en.search.label });
    expect(search.textContent).toContain(en.search.shortcut);
    expect(search.querySelector('kbd')).toBeNull();
    expect(banner.getByRole('button', { name: en.notifications.button })).toBeDefined();
    expect(banner.getByRole('button', { name: en.feedback.button })).toBeDefined();
    // The theme and the language are in the person menu (pull request #61, decision 3).
    expect(banner.queryByRole('radiogroup', { name: en.theme.label })).toBeNull();
    expect(banner.queryByRole('combobox', { name: en.language.label })).toBeNull();
  });
});

// Task 11.52 (owner, 6 December 2026: "why two pages are highlighted in the sidebar?"): one item
// is lit, the one whose address holds the page most closely.
describe('the item lit for a page', () => {
  const items = ['/', '/people', '/journal', '/journal/class-attendance', '/results/rating'];

  it.each([
    ['/journal/class-attendance', '/journal/class-attendance'],
    ['/journal', '/journal'],
    ['/journal/0193a2b4-0000-7000-8000-000000000001', '/journal'],
    ['/journal/student-absences', '/journal'],
    ['/', '/'],
    ['/people/students', '/people'],
    ['/settings', null],
  ])('lights for %s the item %s', (path, lit) => {
    expect(litItem(items, path)).toBe(lit);
  });

  it('makes a held item exact when another holds the page more closely, so the router lights one', () => {
    const lit = litItem(items, '/journal/class-attendance');
    expect(activeOptionsOf('/journal', lit)).toEqual({ exact: true });
    expect(activeOptionsOf('/journal/class-attendance', lit)).toEqual({ exact: false });
    // On a journal page Jurnal is lit as before; the home is always exact.
    expect(activeOptionsOf('/journal', litItem(items, '/journal/abc'))).toEqual({ exact: false });
    expect(activeOptionsOf('/', litItem(items, '/'))).toEqual({ exact: true });
  });

  it('lights Sinf davomati alone in the menu on the Class attendance page', async () => {
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'tutor', branchId: NORTH.id }] })),
    });
    renderApp('/journal/class-attendance');
    await heading(en.journal.classAttendance.title);
    const current = side()
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page')
      .map((link) => link.textContent);
    expect(current).toEqual([en.menu.class_attendance]);
  });
});
