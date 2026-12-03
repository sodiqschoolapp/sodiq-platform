import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader } from '@/components/page-header';
import { setWindowWidth } from '@/testing/window-width';

// The owner, 3 December 2026: at phone width an action alone at the right of its own line and the
// related pages on another line were "very bad". Below 640 px they share the related pages' row.

const width = (phone: boolean) => {
  setWindowWidth(phone ? 390 : 1440);
};

function header(withRelated: boolean): void {
  render(
    <PageHeader
      title="Home"
      actions={<button type="button">Add</button>}
      {...(withRelated ? { related: <a href="/elsewhere">Elsewhere</a> } : {})}
    />,
  );
}

const row = () => document.querySelector('[data-related-pages]');
const actionsBox = () => document.querySelector('[data-page-actions]');

describe('PageHeader', () => {
  it('keeps the actions at the right of the title from 640 px', () => {
    width(false);
    header(true);
    const add = screen.getByRole('button', { name: 'Add' });
    expect(actionsBox()?.contains(add)).toBe(true);
    expect(row()?.contains(add)).toBe(false);
    expect(row()?.textContent).toBe('Elsewhere');
  });

  it('puts the actions in the row of the related pages at phone width, after them', () => {
    width(true);
    header(true);
    const add = screen.getByRole('button', { name: 'Add' });
    expect(actionsBox()).toBeNull();
    const items = [...(row()?.querySelectorAll('li') ?? [])].map((one) => one.textContent);
    expect(items).toEqual(['Elsewhere', 'Add']);
    expect(row()?.contains(add)).toBe(true);
    // Drawn once: no copy hidden at another width.
    expect(screen.getAllByRole('button', { name: 'Add' })).toHaveLength(1);
  });

  it('keeps the actions on the title line at phone width when there are no related pages', () => {
    width(true);
    header(false);
    expect(actionsBox()?.contains(screen.getByRole('button', { name: 'Add' }))).toBe(true);
    expect(row()).toBeNull();
  });
});
