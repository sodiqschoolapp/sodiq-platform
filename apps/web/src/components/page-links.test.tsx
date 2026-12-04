import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { RelatedPages } from '@/components/page-links';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

// The owner, 27 November 2026 (confirmed 29 November): "users complained they didn't even know
// these lead to separate pages". A link that stands alone as a way to another page is the
// secondary button, a fill, with the icon of the page and a chevron (docs/design-system.md,
// This app, Links to other pages).

function open(role: 'super_admin' | 'head_teacher' | 'teacher', path: string) {
  fakeApi({
    'GET /api/auth/session': () => json(sessionOf({ assignments: [{ role, branchId: NORTH.id }] })),
    'GET /api/journal/journals': () =>
      json({ own: { teacherId: null, classIds: [] }, years: [], yearId: null, journals: [] }),
    'GET /api/journal/exports': () =>
      json({ canExportBranch: role === 'super_admin', quarters: [], exports: [] }),
  });
  renderApp(path);
}

/** The icon before the word and the chevron after it, both hidden from screen readers. */
function expectButtonLook(link: HTMLElement): void {
  const icons = link.querySelectorAll('svg');
  expect(icons).toHaveLength(2);
  expect(icons[0]?.getAttribute('aria-hidden')).toBe('true');
  expect(icons[0]?.hasAttribute('data-chevron')).toBe(false);
  expect(icons[1]?.hasAttribute('data-chevron')).toBe(true);
  expect(icons[1]?.getAttribute('aria-hidden')).toBe('true');
  expect(link.lastElementChild).toBe(icons[1]);
  // The secondary kind of button.tsx: a fill, never an outline, 40 high (44 at phone width).
  expect(link.className).toContain('bg-secondary');
  expect(link.className).toContain('text-secondary-foreground');
  expect(link.className).toContain('hover:bg-secondary-hover');
  expect(link.className).not.toMatch(/(^|\s)border(\s|$|-)/);
  expect(link.className).not.toContain('text-link');
  // The focus ring of every control.
  expect(link.className).toContain('focus-visible:outline-2');
}

describe('the related pages under a page title', () => {
  it('are a named navigation region of button-styled links, each to its page', async () => {
    open('super_admin', '/journal');
    const nav = await screen.findByRole('navigation', { name: en.layout.relatedPages });
    // Under the title, in the page header.
    expect(nav.closest('header')?.querySelector('h1')?.textContent).toBe(en.journal.page.title);
    await waitFor(() => {
      expect(within(nav).getAllByRole('link')).toHaveLength(8);
    });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [en.journal.absences.title, '/journal/student-absences'],
      [en.journal.unlocks.title, '/journal/unlocks'],
      [en.journal.exemptions.title, '/journal/exemptions'],
      [en.journal.discipline.title, '/journal/discipline'],
      [en.journal.orphans.title, '/journal/orphans'],
      [en.results.closing.title, '/results/closing'],
      [en.journal.exports.title, '/journal/exports'],
      [en.journal.support.title, '/journal/support'],
    ]);
    // One item each, in one list.
    expect(within(nav).getAllByRole('listitem')).toHaveLength(8);
    for (const link of links) {
      expectButtonLook(link);
      // One size in the row: 40 high, at least 44 at phone width.
      expect(link.className).toContain('h-10');
      expect(link.className).toContain('max-sm:min-h-11');
    }
    // At phone width one row that scrolls sideways, with the faded edge of `.scroll-row`.
    expect(nav.className).toContain('scroll-row');
  });

  it('leave out the pages the role does not see, with no empty place', async () => {
    open('head_teacher', '/journal');
    const nav = await screen.findByRole('navigation', { name: en.layout.relatedPages });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([en.journal.unlocks.title, en.journal.discipline.title]);
    expect(within(nav).getAllByRole('listitem')).toHaveLength(2);
  });

  // Owner, 4 December 2026: the unlock requests are not offered to a teacher for now, which
  // leaves a teacher no related page of the Journals page, and no empty region.
  it('draw no region for a teacher on the Journals page', async () => {
    open('teacher', '/journal');
    await screen.findByRole('heading', { name: en.journal.page.title });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: en.list.filters })).toBeTruthy();
    });
    expect(screen.queryByRole('navigation', { name: en.layout.relatedPages })).toBeNull();
  });

  it('draw nothing when the role sees none of the pages', () => {
    const { container } = render(
      <RelatedPages>
        {false}
        {null}
        <>{false}</>
      </RelatedPages>,
    );
    expect(container.innerHTML).toBe('');
  });
});

describe('the links of a menu page', () => {
  it('are button-styled links the width of their column, in a list named by the page', async () => {
    open('super_admin', '/timetable');
    const list = await screen.findByRole('list', { name: en.timetable.title });
    const links = within(list).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/timetable/views',
      '/timetable/load',
      '/timetable/builder',
      '/timetable/day',
      '/timetable/exams',
      '/timetable/absences',
      '/timetable/room-closures',
      '/timetable/versions',
    ]);
    for (const link of links) {
      expectButtonLook(link);
      expect(link.className).toContain('w-full');
      expect(link.className).toContain('justify-start');
      // A long word wraps inside its button.
      expect(link.className).toContain('whitespace-normal');
    }
  });
});
