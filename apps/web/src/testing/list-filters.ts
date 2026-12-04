import { fireEvent, within } from '@testing-library/react';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { uz } from '@/i18n/locales/uz';

/** The Filters button of a list, in any of the three languages, with or without its count. */
const FILTERS = new RegExp(
  `^(${[en, ru, uz].map((one) => one.list.filters.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
);

/**
 * Opens the filters of a list (they fold behind the Filters button at every width; owner,
 * 4 December 2026) and gives the select of the filter named `name`. Inside `root` when the page
 * holds more than one list.
 */
export function listFilter(
  name: string | RegExp,
  root: HTMLElement = document.body,
): HTMLSelectElement {
  const button = within(root).getByRole('button', { name: FILTERS });
  if (button.getAttribute('aria-expanded') === 'false') fireEvent.click(button);
  return within(root).getByRole<HTMLSelectElement>('combobox', { name });
}
