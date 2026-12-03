import { searchWords, spellingKey } from '@sodiq/shared';
import type { ReactNode } from 'react';

/** One column of a list. The texts are given translated. */
export interface Column<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** What the column sorts by; a column without it cannot be sorted. `null` sorts last. */
  sortValue?: (row: Row) => string | number | null;
  /** What the search box looks at in this column; a column without it is not searched. */
  searchText?: (row: Row) => string;
  /**
   * A fold of the column's own (the class names, task 3.1a): the row also
   * matches when the typed text, folded so, is in the column's text folded
   * so (`classNameKey`: look-alike Cyrillic and Latin letters as the same).
   */
  searchFold?: (text: string) => string;
  /** The cell opens the record in the side panel. Such a column cannot be hidden. */
  opens?: boolean;
  /** The column cannot be hidden in the column chooser. */
  fixed?: boolean;
  /**
   * Less important: left out below 1280 px unless ticked in the column chooser,
   * kept in the export and the side panel (task 2.7b-2, finding 14). An `opens`
   * or `fixed` column is never left out.
   */
  narrow?: boolean;
  /** Numbers: set to the end of the cell. */
  numeric?: boolean;
  /** `false`: not a cell of the Excel file (a photo, task 2.2c-2); the export never asks for it. */
  exported?: boolean;
}

/** A filter above a list: one value of a short set, or all. */
export interface Filter<Row> {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  matches: (row: Row, value: string) => boolean;
  /**
   * The value the list opens on when its address names none for this filter
   * (owner, 28 November 2026: archived records are not in the active list).
   * The person may still choose "All", kept in the address as `ALL_ROWS`, or
   * another value.
   */
  defaultValue?: string;
  /**
   * The values of a filter of the records in use (`opensOnCurrent`): with
   * them the list says how many rows in use and how many of each other kind
   * the search and the other filters leave, each number one click from its
   * rows (docs/design-system.md, Layout shell: "74 active, 6 archived").
   */
  lifecycle?: Lifecycle;
}

/**
 * What a number beside the filters says, by the kind of its records: the
 * text `list.counts.<kind>` of the locale files ("12 current", "3 left").
 */
export type CountKind =
  | 'active'
  | 'archived'
  | 'current'
  | 'left'
  | 'inactive'
  | 'graduated'
  | 'notClosed'
  | 'closed'
  | 'open'
  | 'revoked'
  | 'pastEnd'
  | 'plannedOrNow'
  | 'ended'
  | 'withdrawn'
  | 'inForceOrComing'
  | 'voided'
  | 'restorable'
  | 'restored'
  | 'expired'
  // Task 11.28: a cancelled subscription.
  | 'cancelled';

/** One number of the counts: the filter value that shows its rows, and its words. */
export interface CountOf {
  value: string;
  kind: CountKind;
}

/**
 * The records in use of a filter, which the list opens on, and the values of
 * the records no longer in use (left, closed, archived, revoked), each one
 * click away (owner, 28 November 2026).
 */
export interface Lifecycle {
  current: CountOf;
  ended: readonly CountOf[];
}

/**
 * The value in the address of a filter with a `defaultValue` when the person
 * chose "All": every row, which differs from nothing chosen (the default).
 */
export const ALL_ROWS = '*';

/**
 * Spread into the filter of a list whose records end their use (archived,
 * left, closed, revoked): the list opens on the value `current` (owner, 28
 * November 2026: "Every list should show active"), and says how many rows of
 * it and of each `ended` value there are, each number one click from its rows.
 * The filter keeps its own `key`, `options` and `matches` written out, which
 * the map of the platform reads (`tooling/platform-map/walk.ts`); `current`
 * and every `ended` value are among its options.
 */
export function opensOnCurrent(
  current: CountOf,
  ...ended: CountOf[]
): Pick<Filter<unknown>, 'defaultValue' | 'lifecycle'> {
  return { defaultValue: current.value, lifecycle: { current, ended } };
}

/**
 * Spread into the filter of a list whose records are archived and restored,
 * with the options `active` and `archived`: the list opens on the active ones,
 * and the archived ones are one click away (owner, 28 November 2026).
 */
export const OPENS_ON_ACTIVE = opensOnCurrent(
  { value: 'active', kind: 'active' },
  { value: 'archived', kind: 'archived' },
);

/**
 * The value a filter applies to the rows: the address's, else the filter's
 * default; `undefined` when it applies none (nothing chosen and no default,
 * "All", or a value the filter does not offer, which is passed over).
 */
export function appliedValue<Row>(filter: Filter<Row>, search: ListSearch): string | undefined {
  const value = search.f?.[filter.key] ?? filter.defaultValue;
  return value !== undefined && filter.options.some((option) => option.value === value)
    ? value
    : undefined;
}

/**
 * The search with each filter as it applies to the rows: a default written
 * in, "All" left out, and a value the filter does not offer left out too (the screen passes
 * over it; task 11.40: a file that applies the filters again must not get it). What an export
 * records of the list it came from.
 */
export function appliedSearch<Row>(
  filters: readonly Filter<Row>[],
  search: ListSearch,
): ListSearch {
  const f: Record<string, string> = { ...search.f };
  for (const filter of filters) {
    const value = appliedValue(filter, search);
    if (value !== undefined) {
      f[filter.key] = value;
    } else {
      delete f[filter.key];
    }
  }
  const rest: ListSearch = { ...search };
  delete rest.f;
  return Object.keys(f).length > 0 ? { ...rest, f } : rest;
}

/**
 * What the address holds for a filter after the person chose `chosen` in its
 * select (`''` is "All"); `undefined` when it holds nothing.
 */
export function chosenValue<Row>(filter: Filter<Row>, chosen: string): string | undefined {
  if (filter.defaultValue === undefined) {
    return chosen === '' ? undefined : chosen;
  }
  return chosen === '' ? ALL_ROWS : chosen === filter.defaultValue ? undefined : chosen;
}

/** The value a filter's select shows: `''` is "All". */
export function shownValue<Row>(filter: Filter<Row>, search: ListSearch): string {
  const value = search.f?.[filter.key] ?? filter.defaultValue;
  return value === undefined || value === ALL_ROWS ? '' : value;
}

/**
 * The part of a list that lives in the address of its page
 * (docs/spec/12-ux-standards.md, Navigation: every page has its own address,
 * so links and the browser Back button work).
 */
export interface ListSearch {
  /** The typed search. */
  q?: string;
  /** The key of the sorted column; with `-` in front, from the end. */
  sort?: string;
  /** Filter key to the chosen value. */
  f?: Record<string, string>;
  /** The id of the record open in the side panel. */
  open?: string;
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== ''
    ? value
    : typeof value === 'number'
      ? String(value)
      : undefined;

/**
 * `validateSearch` of a route that shows a list: what the address says, with
 * everything that is not a list state dropped. An address typed by hand can
 * hold anything.
 */
export function listSearch(search: Record<string, unknown>): ListSearch {
  const result: ListSearch = {};
  const q = text(search.q);
  const sort = text(search.sort);
  const open = text(search.open);
  if (q !== undefined) {
    result.q = q;
  }
  if (sort !== undefined) {
    result.sort = sort;
  }
  if (open !== undefined) {
    result.open = open;
  }
  if (typeof search.f === 'object' && search.f !== null && !Array.isArray(search.f)) {
    const filters: Record<string, string> = {};
    for (const [key, value] of Object.entries(search.f)) {
      const chosen = text(value);
      if (chosen !== undefined) {
        filters[key] = chosen;
      }
    }
    if (Object.keys(filters).length > 0) {
      result.f = filters;
    }
  }
  return result;
}

/** One text per list state: two states with the same content have the same key. */
export function addressKey(search: ListSearch): string {
  return JSON.stringify([
    search.q ?? null,
    search.sort ?? null,
    search.open ?? null,
    Object.entries(search.f ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  ]);
}

export interface Sort {
  key: string;
  descending: boolean;
}

export function sortOf(search: ListSearch): Sort | null {
  if (search.sort === undefined) {
    return null;
  }
  return search.sort.startsWith('-')
    ? { key: search.sort.slice(1), descending: true }
    : { key: search.sort, descending: false };
}

/** A click on a column header: from the start, then from the end, then as the list came. */
export function nextSort(current: Sort | null, key: string): string | undefined {
  if (current?.key !== key) {
    return key;
  }
  return current.descending ? undefined : `-${key}`;
}

/**
 * A text as the search compares it: `spellingKey` of packages/shared, the one
 * folding of the platform (answer 18: "Search and the duplicate check treat
 * look-alike spellings as the same (Oʻtkir, O'tkir, Ўткир)"): no difference
 * of case, of apostrophes, of composed letters or of script (task 2.4a).
 */
export function searchKey(value: string): string {
  return spellingKey(value);
}

/**
 * Whether every typed word is found in the texts, folded as every list folds them (`searchWords`
 * and `spellingKey`: kh, x and h; oʻ and gʻ; Cyrillic). True when nothing is typed. For a search
 * that is not a `ListPage` (the people picker of Integration keys, Assistant settings; task 11.46).
 */
export function findsEveryWord(typed: string, texts: readonly string[]): boolean {
  const words = searchWords(typed);
  if (words === null) {
    return true;
  }
  const haystack = searchKey(texts.join('\n'));
  return words.every((word) => haystack.includes(word));
}

/**
 * The rows of a list that match its search and filters, in its order
 * (docs/spec/12-ux-standards.md, Lists). A filter with nothing chosen applies
 * its `defaultValue`. A filter or a sort column the list does not have, or a
 * filter value it does not offer ("All" among them), is passed over.
 *
 * Every typed word must be found in the searched columns of the row. Rows
 * that sort alike keep the order they came in.
 */
export function matchingRows<Row>(
  rows: readonly Row[],
  columns: readonly Column<Row>[],
  filters: readonly Filter<Row>[],
  search: ListSearch,
  language: string,
): Row[] {
  const chosen = filters.flatMap((filter) => {
    const value = appliedValue(filter, search);
    return value === undefined ? [] : [{ filter, value }];
  });
  const words = searchWords(search.q);
  const searched = columns.flatMap((column) =>
    column.searchText === undefined ? [] : [column.searchText],
  );
  const folded = columns.flatMap((column) =>
    column.searchText === undefined || column.searchFold === undefined
      ? []
      : [{ fold: column.searchFold, text: column.searchText }],
  );

  const matching = rows.filter((row) => {
    if (!chosen.every(({ filter, value }) => filter.matches(row, value))) {
      return false;
    }
    if (words === null) {
      return true;
    }
    const haystack = searchKey(searched.map((textOf) => textOf(row)).join('\n'));
    return (
      words.every((word) => haystack.includes(word)) ||
      folded.some(({ fold, text }) => fold(text(row)).includes(fold(search.q ?? '')))
    );
  });

  const sort = sortOf(search);
  const sortValue = columns.find((column) => column.key === sort?.key)?.sortValue;
  if (sort === null || sortValue === undefined) {
    return matching;
  }
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
  const direction = sort.descending ? -1 : 1;
  return matching
    .map((row, index) => ({ row, index, value: sortValue(row) }))
    .sort((a, b) => {
      // A row without a value is last in both directions.
      if (a.value === null || b.value === null) {
        return a.value === b.value ? a.index - b.index : a.value === null ? 1 : -1;
      }
      const order =
        typeof a.value === 'number' && typeof b.value === 'number'
          ? a.value - b.value
          : collator.compare(String(a.value), String(b.value));
      return order === 0 ? a.index - b.index : order * direction;
    })
    .map(({ row }) => row);
}

/** The columns a person may hide. */
export function hideable<Row>(columns: readonly Column<Row>[]): Column<Row>[] {
  return columns.filter((column) => column.fixed !== true && column.opens !== true);
}

const hiddenKey = (listId: string): string => `sodiq.list.${listId}.hidden`;

/**
 * The hidden columns of a list are kept in the browser (decided by the owner,
 * task 0.8b). A browser may refuse storage: the choice then lasts for the visit.
 * A browser that holds no choice (or one it cannot read) gets `fallback`, the
 * list's default; a stored choice is kept, an empty one included (task 10.7).
 */
export function readHiddenColumns(listId: string, fallback: readonly string[] = []): string[] {
  try {
    const raw = window.localStorage.getItem(hiddenKey(listId));
    if (raw === null) return [...fallback];
    const stored: unknown = JSON.parse(raw);
    return Array.isArray(stored)
      ? stored.filter((key): key is string => typeof key === 'string')
      : [...fallback];
  } catch {
    return [...fallback];
  }
}

export function storeHiddenColumns(listId: string, keys: readonly string[]): void {
  try {
    window.localStorage.setItem(hiddenKey(listId), JSON.stringify(keys));
  } catch {
    // Nothing to do: see above.
  }
}

const shownKey = (listId: string): string => `sodiq.list.${listId}.shown`;

/**
 * The narrow columns the person ticked in the column chooser below 1280 px:
 * shown at every width from then on, until hidden again. Kept in the browser
 * like the hidden columns.
 */
export function readShownColumns(listId: string): string[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(shownKey(listId)) ?? '[]');
    return Array.isArray(stored)
      ? stored.filter((key): key is string => typeof key === 'string')
      : [];
  } catch {
    return [];
  }
}

export function storeShownColumns(listId: string, keys: readonly string[]): void {
  try {
    window.localStorage.setItem(shownKey(listId), JSON.stringify(keys));
  } catch {
    // Nothing to do: see readHiddenColumns.
  }
}
