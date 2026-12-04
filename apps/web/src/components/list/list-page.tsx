import { cn } from 'cn';
import { ViewColumnIcon, DownloadIcon, SearchIcon } from '@/components/icons';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm, type Confirmation } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { useLeave } from '@/components/unsent/unsent-changes';
import { SidePanel } from '@/components/side-panel';
import { EmptyState, ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Pager, readPageSize, storePageSize, type PageSize } from './pager';
import { useMinWidth, XL } from '@/lib/use-min-width';
import { DataTable, DataTableOutline } from './data-table';
import { FOCUS_RING } from '@/components/ui/control';
import {
  addressKey,
  ALL_ROWS,
  appliedSearch,
  appliedValue,
  chosenValue,
  hideable,
  listSearch,
  matchingRows,
  nextSort,
  readHiddenColumns,
  readShownColumns,
  shownValue,
  sortOf,
  storeHiddenColumns,
  storeShownColumns,
  type Column,
  type CountOf,
  type Filter,
  type ListSearch,
} from './list-state';

/** How long after the last key the typed search is written into the address. */
const SEARCH_TO_ADDRESS_MS = 300;

export interface BulkAction<Row> {
  key: string;
  label: string;
  /** Given every ticked row, also those the search and filters do not show now. */
  run: (rows: Row[]) => void;
  /**
   * With it the action asks first (docs/spec/12-ux-standards.md, No lost
   * work: actions that cannot be undone ask for confirmation and name what
   * will be affected). The list adds the names of the ticked rows.
   */
  confirm?: (rows: Row[]) => Pick<Confirmation, 'title' | 'text' | 'action' | 'destructive'>;
}

/** What the form of a new record in the side panel may do (`ListPage`, `creating`). */
export interface NewRecordActions {
  /**
   * The record is saved: the panel shows it (`open` = its id), or closes
   * when there is no record to show (a bulk form). Written through the list,
   * so what is typed in its search box stays; `also` changes more of the
   * list's address in the same step (a filter that would hide the record).
   */
  saved: (id?: string, also?: Omit<ListSearch, 'open'>) => void;
  /** The form's own "Cancel": asks first when something is typed. */
  close: () => void;
  /**
   * Another record of the list in the panel instead (a holder named by the
   * form): asks first when something is typed, as a row opened from the list.
   */
  open: (id: string) => void;
}

/**
 * A new record in the side panel (pull request #80, decision 14; task
 * 2.7c-2a): the same place as an opened record, before its first save.
 * Shown while set; the page keeps whether it is (`useNewRecord`), not the
 * address.
 */
export interface NewRecord {
  /** Which new form is open: the heading takes the focus when it changes. */
  key: string;
  title: string;
  content: (actions: NewRecordActions) => ReactNode;
  /** The panel closed without a save (after `useLeave()`): the focus goes back to "New …". */
  onClose: () => void;
  /** An opened record took its place (a row, Back, a link): the focus stays with that record. */
  onReplaced: () => void;
  /**
   * The panel closed with a save; `id` is the record saved, when there is one.
   * A list whose rows open elsewhere (`onOpenRow`) shows it there itself.
   */
  onSaved: (id?: string) => void;
}

/** Where an export started by the list stands: on the way, refused, or done with columns left out. */
export interface ExportState {
  pending: boolean;
  /** Why the last export failed; shown above the rows. */
  error: unknown;
  /** The keys of the columns sent that the server did not write (decision 4 of pull request #58). */
  leftOut: readonly string[];
  /**
   * How many rows sent the server left out because the reader's scope does
   * not hold them (a Tutor's own classes, task 3.1c); absent or 0 for none.
   */
  rowsLeftOut?: number;
}

/**
 * A group of export-only columns the person may add to a file (task 2.4b-2,
 * pull request #70): the fields a list does not show, such as the student
 * phone (`04`: "Phone numbers are not shown in the list"), offered by group
 * and off until ticked.
 */
export interface ExportExtra {
  key: string;
  label: string;
  /** The column keys of the file, in its order, with the words that name each. */
  columns: readonly { key: string; header: string }[];
}

interface ListPageProps<Row> {
  /** Names the list in the browser's storage (the hidden columns). */
  listId: string;
  /** The name of the list, read by a screen reader. */
  caption: string;
  /** Every row of the list; `undefined` while they are on the way. */
  rows: readonly Row[] | undefined;
  /**
   * Why the rows could not be loaded. Without rows the list shows the failure
   * in place of the table; with rows (a later load failed) it shows it above
   * the rows it has.
   */
  error?: unknown;
  onRetry?: (() => void) | undefined;
  rowId: (row: Row) => string;
  /** What a person calls the row, for example the name of the student. */
  rowName: (row: Row) => string;
  /**
   * The title of the side panel of a row, when it differs from `rowName`: a
   * person's name in the list is surname first, the panel's title "First name
   * Surname" (owner's answer to finding 27; task 2.7b-1, decision 3).
   */
  panelName?: (row: Row) => string;
  /** Keep the same array between renders (`useMemo`): the rows are matched again when it changes. */
  columns: readonly Column<Row>[];
  /** As `columns`: the same array between renders. */
  filters?: readonly Filter<Row>[];
  /** The list state of the address (`validateSearch: listSearch` on the route). */
  search: ListSearch;
  /** Writes the list state into the address: a new entry of the history, or in place. */
  onSearchChange: (next: ListSearch, how: 'push' | 'replace') => void;
  /** Shown when the list has no row at all: what the page is for and the first action. */
  empty: { title: string; text: string; action?: ReactNode };
  /** With them the rows have checkboxes. */
  bulkActions?: readonly BulkAction<Row>[];
  /**
   * Told the ids of the ticked rows (in id order) whenever they change, also once at the
   * start with none: a page whose own action follows the ticks (the parent slips' Print,
   * which prints the chosen only once some are ticked) reads them here. Keep the same
   * function between renders (a state setter).
   */
  onTickedChange?: ((ids: readonly string[]) => void) | undefined;
  /**
   * With it the list has an Export button. It is given the ticked rows when
   * some are ticked (`04`: "Bulk actions on ticked rows: ... export"), else
   * the rows that match the search and filters, in the order shown; the keys
   * of the columns shown; and the search and filters, which the audit entry
   * records. The file itself is made by the server, which decides what the
   * role may see.
   */
  onExport?:
    | ((
        rows: Row[],
        columnKeys: string[],
        search: ListSearch,
        selection: 'ticked' | 'matching',
      ) => void)
    | undefined;
  /** The state of the export of `onExport` (`useExport`). */
  exportState?: ExportState | undefined;
  /**
   * Groups of export-only columns, chosen under "Also export" beside the
   * Export button; their columns follow the columns shown in `columnKeys`.
   */
  exportExtras?: readonly ExportExtra[] | undefined;
  /** The record of a row, shown in the side panel. Needs a column with `opens`. */
  panel?: ((row: Row) => ReactNode) | undefined;
  /**
   * Instead of `panel`: opening a row (its `opens` cell) hands it to the page,
   * which shows it elsewhere, such as the Branches list that switches to the
   * branch (task 2.7c-3, decision 4). Typed changes of a new record are asked
   * about first.
   */
  onOpenRow?: ((row: Row) => void) | undefined;
  /**
   * Whether a row opens in the side panel, as the server answered it (the
   * `opens` of a student row, task 3.1c); every row when absent.
   */
  rowOpens?: ((row: Row) => boolean) | undefined;
  /**
   * A new record in the side panel, in the place of an opened record. Needs
   * `panel` or `onOpenRow`; with `onOpenRow` its save writes no record into
   * the address and hands the id to `onSaved`.
   */
  creating?: NewRecord | undefined;
  /**
   * Another view of the same rows in the place of the table (the Rooms "By
   * floor" view, task 2.7c-3, decision 8): it gets every row the search and
   * filters leave (no "Show more"), in the order the list chose (`sorted`
   * false: the order of `rows`, which the view may order its own way), and
   * `open`, which opens a row in the side panel as its `opens` cell does.
   * The toolbar and the side panel stay; the rows have no checkboxes and
   * rows ticked in the table are cleared when the view is shown.
   */
  view?:
    | ((shown: { rows: readonly Row[]; sorted: boolean; open: (id: string) => void }) => ReactNode)
    | undefined;
  /**
   * Server paging (task 2.6a): `rows` are the pages loaded so far, and this
   * asks the server for the next one; left out once there is none. The search
   * box and the filters of the list work on the rows loaded.
   */
  more?: { onMore: () => void; loading: boolean } | undefined;
  /**
   * Filter fields the page draws itself (a filter the server answers, a choice with no address of
   * the list): drawn with the list's own filters behind the Filters button, and counted in its
   * number (owner, 4 December 2026: "filters should be inside Filters", on every page).
   */
  pageFilters?: { content: ReactNode; inUse: number } | undefined;
}

/** The form of a new record, handed what it may do. */
function NewRecordContent({
  content,
  actions,
}: {
  content: NewRecord['content'];
  actions: NewRecordActions;
}) {
  return content(actions);
}

/** Another view of the rows, handed what it may do. */
function ViewContent<Row>({
  view,
  rows,
  sorted,
  open,
}: {
  view: NonNullable<ListPageProps<Row>['view']>;
  rows: readonly Row[];
  sorted: boolean;
  open: (id: string) => void;
}) {
  return view({ rows, sorted, open });
}

/**
 * One number of the archive counts, a button that shows its rows: link-styled,
 * or plain words and pressed while its rows are the ones shown. It stays a
 * button either way, so it keeps the focus after its click.
 */
function ArchiveCount({
  chosen,
  onChoose,
  children,
}: {
  chosen: boolean;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      className={cn(
        'inline-flex items-center rounded-sm max-sm:min-h-11',
        chosen ? 'cursor-default' : 'font-semibold text-link underline-offset-4 hover:underline',
        FOCUS_RING,
      )}
      onClick={() => {
        if (!chosen) {
          onChoose();
        }
      }}
    >
      {children}
    </button>
  );
}

const NO_FILTERS: readonly never[] = [];
const NO_ACTIONS: readonly never[] = [];
const NO_EXTRAS: readonly ExportExtra[] = [];

/**
 * The one way every list works (docs/spec/12-ux-standards.md, Lists): search,
 * filters, column chooser, sorting, checkboxes with bulk actions, export, and
 * a side panel that opens a record without leaving the list.
 *
 * The whole list of a branch is loaded, and searching, sorting and filtering
 * happen in the browser (decided by the owner, task 0.8b: such lists are small
 * and the search must answer while typing). A list too long for that (the
 * audit log, 2.6a) keeps the same `ListSearch` in its address, asks the
 * server with filters of its own and loads the next page with `more`.
 */
export function ListPage<Row>({
  listId,
  caption,
  rows,
  error,
  onRetry,
  rowId,
  rowName,
  panelName = rowName,
  columns,
  filters = NO_FILTERS,
  search,
  onSearchChange,
  empty,
  bulkActions = NO_ACTIONS,
  onTickedChange,
  onExport,
  exportState,
  exportExtras = NO_EXTRAS,
  panel,
  onOpenRow,
  rowOpens,
  creating,
  view,
  more,
  pageFilters,
}: ListPageProps<Row>) {
  const { t, i18n } = useTranslation();
  const searchId = useId();
  const root = useRef<HTMLDivElement>(null);
  const number = useMemo(() => new Intl.NumberFormat(i18n.language), [i18n.language]);

  // The list shows its own state at once and writes it into the address, which
  // follows a moment later. `sent` holds what was written and has not arrived
  // yet: an address that arrives and is not among them was changed by somebody
  // else (the Back button, a link), and the list follows it.
  const [state, setState] = useState(search);
  const [typed, setTyped] = useState(search.q ?? '');
  const [sent, setSent] = useState<readonly string[]>([]);
  const [seen, setSeen] = useState(() => addressKey(search));
  const arrived = addressKey(search);
  if (arrived !== seen) {
    setSeen(arrived);
    const own = sent.indexOf(arrived);
    if (own === -1) {
      setState(search);
      setTyped(search.q ?? '');
      setSent([]);
    } else {
      setSent(sent.slice(own + 1));
    }
  }

  // The newest function of the feature, without asking it for a stable one.
  const writeAddress = useRef(onSearchChange);
  useEffect(() => {
    writeAddress.current = onSearchChange;
  }, [onSearchChange]);

  const write = (next: ListSearch, how: 'push' | 'replace'): void => {
    setState(next);
    setSent((before) => [...before, addressKey(next)]);
    writeAddress.current(next, how);
  };

  /** A change of the list other than typing; what is typed goes into the address with it. */
  const change = (patch: Record<string, unknown>, how: 'push' | 'replace'): void => {
    write(listSearch({ ...state, q: typed, ...patch }), how);
  };

  // The search box answers at once; the address follows when the typing stops,
  // in place: the Back button does not walk through every letter.
  useEffect(() => {
    if (typed === (state.q ?? '')) {
      return;
    }
    const timer = window.setTimeout(() => {
      const next = listSearch({ ...state, q: typed });
      setState(next);
      setSent((before) => [...before, addressKey(next)]);
      writeAddress.current(next, 'replace');
    }, SEARCH_TO_ADDRESS_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [typed, state]);

  const current = useMemo(() => listSearch({ ...state, q: typed }), [state, typed]);

  const [hidden, setHidden] = useState(() => readHiddenColumns(listId));
  // Narrow columns ticked in the chooser below 1280 px (task 2.7b-2, finding 14).
  const [shownNarrow, setShownNarrow] = useState(() => readShownColumns(listId));
  const wide = useMinWidth(XL);
  // The filters fold behind one button with the number in use, at every width (the owner,
  // 4 December 2026: "filters should be inside Filters", on every page); search, Reset and the
  // columns stay. The open state is a view setting, not kept in the address.
  const folds = filters.length > 0 || pageFilters !== undefined;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const canHide = hideable(columns);
  /** Not hidden by the person: in the export at every width. */
  const chosen = (column: Column<Row>): boolean =>
    !hidden.includes(column.key) || !canHide.includes(column);
  /**
   * On screen: below 1280 px a list leaves out its less important columns
   * first, unless the person ticked them in the column chooser (the owner's
   * confirmation of 13 October 2026, issue #39, finding 14).
   */
  const onScreen = (column: Column<Row>): boolean =>
    chosen(column) &&
    (wide ||
      column.narrow !== true ||
      !canHide.includes(column) ||
      shownNarrow.includes(column.key));
  const shownColumns = columns.filter(onScreen);
  const exportedColumns = columns.filter(chosen);

  const matching = useMemo(
    () => matchingRows(rows ?? [], columns, filters, current, i18n.language),
    [rows, columns, filters, current, i18n.language],
  );

  // The rows in use and the others that the search and the other filters
  // leave (owner, 28 November 2026): the list opens on the rows in use and
  // says how many of each other kind a click shows (docs/design-system.md,
  // Layout shell).
  const lifecycleCounts = useMemo(
    () =>
      filters.flatMap((filter) => {
        const lifecycle = filter.lifecycle;
        if (lifecycle === undefined) {
          return [];
        }
        const others = matchingRows(
          rows ?? [],
          columns,
          filters,
          { ...current, sort: undefined, f: { ...current.f, [filter.key]: ALL_ROWS } },
          i18n.language,
        );
        const counted = (one: CountOf) => ({
          ...one,
          n: others.filter((row) => filter.matches(row, one.value)).length,
        });
        return [
          {
            filter,
            applied: appliedValue(filter, current),
            current: counted(lifecycle.current),
            ended: lifecycle.ended.map(counted),
          },
        ];
      }),
    [rows, columns, filters, current, i18n.language],
  );

  // The rows are drawn a page at a time (owner, 4 December 2026, in place of "Show more"): a list
  // of thousands stays quick to search. A new search, filter or order starts on the first page.
  const windowKey = JSON.stringify([current.q, current.f, current.sort]);
  const [pageSize, setPageSize] = useState<PageSize>(() => readPageSize(listId));
  const [paged, setPaged] = useState({ key: windowKey, page: 1 });
  if (paged.key !== windowKey) {
    setPaged({ key: windowKey, page: 1 });
  }

  // A ticked row that left the list (archived, moved) is no longer ticked.
  const [tickedIds, setTickedIds] = useState<ReadonlySet<string>>(new Set());
  // The groups of export-only columns chosen; none until the person ticks one.
  const [chosenKeys, setChosenExtras] = useState<ReadonlySet<string>>(new Set());
  // A choice follows the groups offered now (another branch may offer fewer):
  // what the trigger counts is what the file adds (.claude/rules/web.md).
  const chosenExtras: ReadonlySet<string> = new Set(
    exportExtras.filter((extra) => chosenKeys.has(extra.key)).map((extra) => extra.key),
  );
  const tickedRows = (rows ?? []).filter((row) => tickedIds.has(rowId(row)));
  const ticked = new Set(tickedRows.map(rowId));
  // The page is told the ticked ids only when they change (`onTickedChange`).
  const tickedList = [...ticked].sort();
  const tickedKey = JSON.stringify(tickedList);
  const toldKey = useRef<string | null>(null);
  useEffect(() => {
    if (onTickedChange === undefined || toldKey.current === tickedKey) {
      return;
    }
    toldKey.current = tickedKey;
    onTickedChange(tickedList);
  });
  const matchingIds = matching.map(rowId);
  const tickedMatching = matchingIds.filter((id) => ticked.has(id)).length;
  const notShown = ticked.size - tickedMatching;
  const selectedText = [
    t('list.selected', { count: ticked.size, n: number.format(ticked.size) }),
    ...(notShown > 0
      ? [t('list.selectedNotShown', { count: notShown, n: number.format(notShown) })]
      : []),
  ].join(' ');
  // The page shown, within the pages the rows fill now (a row archived on the last page).
  // "All" is one page of every row that matches.
  const perPage = pageSize === 'all' ? Math.max(1, matching.length) : pageSize;
  const pages = Math.max(1, Math.ceil(matching.length / perPage));
  const page = Math.min(paged.key === windowKey ? paged.page : 1, pages);
  const first = Math.min((page - 1) * perPage + 1, matching.length);
  const last = Math.min(page * perPage, matching.length);

  // Ticked rows in the order shown, then those the search and filters hide now.
  const shownIds = new Set(matchingIds);
  const exportRows =
    ticked.size === 0
      ? matching
      : [
          ...matching.filter((row) => ticked.has(rowId(row))),
          ...tickedRows.filter((row) => !shownIds.has(rowId(row))),
        ];

  // Rows ticked in the table are not carried into another view (decision 8).
  const viewShown = view !== undefined;
  const [viewBefore, setViewBefore] = useState(viewShown);
  if (viewBefore !== viewShown) {
    setViewBefore(viewShown);
    if (viewShown) {
      setTickedIds(new Set());
    }
  }

  const selection =
    bulkActions.length === 0 || viewShown
      ? undefined
      : {
          ticked,
          all:
            tickedMatching === 0
              ? ('none' as const)
              : tickedMatching === matchingIds.length
                ? ('all' as const)
                : ('some' as const),
          onToggle: (id: string): void => {
            const next = new Set(ticked);
            if (!next.delete(id)) {
              next.add(id);
            }
            setTickedIds(next);
          },
          // "Tick all" means every row that matches the search and filters,
          // also those not drawn yet (decided by the owner, task 0.8b).
          onToggleAll: (): void => {
            const next = new Set(ticked);
            const all = tickedMatching === matchingIds.length;
            for (const id of matchingIds) {
              if (all) {
                next.delete(id);
              } else {
                next.add(id);
              }
            }
            setTickedIds(next);
          },
        };

  const confirm = useConfirm();
  const { unsent, leave } = useLeave();

  /**
   * Another record in the panel, or none. The record that is open may hold a
   * form with typed changes: the person is asked first, and the panel stays
   * as it is when they stay.
   */
  const openRecord = (id: string | undefined): void => {
    if (id === state.open) {
      return;
    }
    if (!unsent()) {
      change({ open: id }, 'push');
      return;
    }
    void leave().then((leaves) => {
      if (leaves) {
        change({ open: id }, 'push');
      }
    });
  };

  const openId = panel === undefined ? undefined : state.open;
  /** A row opened elsewhere by the page; a new record with typed changes is asked about first. */
  const openElsewhere = (id: string): void => {
    const row = rows?.find((one) => rowId(one) === id);
    if (row === undefined || onOpenRow === undefined) {
      return;
    }
    void leave().then((leaves) => {
      if (leaves) {
        onOpenRow(row);
      }
    });
  };
  const onOpen =
    panel !== undefined ? openRecord : onOpenRow !== undefined ? openElsewhere : undefined;
  const creatingShown = creating !== undefined && (panel !== undefined || onOpenRow !== undefined);
  const creatingKey = creating?.key;

  // The newest functions of the page's new record.
  const latestCreating = useRef(creating);
  useEffect(() => {
    latestCreating.current = creating;
  });

  // "New …" pressed while a record is open (the page has asked to leave it):
  // the new record takes its place, and the address loses the record without
  // a step of its own in the history.
  const creatingBefore = useRef(creatingKey);
  const latestChange = useRef(change);
  useEffect(() => {
    latestChange.current = change;
  });
  const hasOpen = state.open !== undefined;
  useEffect(() => {
    const started = creatingKey !== undefined && creatingKey !== creatingBefore.current;
    creatingBefore.current = creatingKey;
    if (started && hasOpen) {
      latestChange.current({ open: undefined }, 'replace');
    }
  }, [creatingKey, hasOpen]);

  // The address wins over the new record (decision 11): a record that arrives
  // in it while the new record is shown (a row opened, Back, a link) takes
  // its place. The row was asked about by `openRecord`, Back by `UnsentGuard`.
  const openBefore = useRef(state.open);
  useEffect(() => {
    const arrived = state.open !== undefined && state.open !== openBefore.current;
    openBefore.current = state.open;
    if (arrived && latestCreating.current !== undefined) {
      latestCreating.current.onReplaced();
    }
  }, [state.open]);

  // Counts the bulk saves after which the search box takes the focus.
  const [focusList, setFocusList] = useState(0);
  useEffect(() => {
    if (focusList > 0) {
      root.current?.querySelector<HTMLElement>(`#${CSS.escape(searchId)}`)?.focus();
    }
  }, [focusList, searchId]);

  const closeCreating = (): void => {
    void leave().then((leaves) => {
      if (leaves) {
        creating?.onClose();
      }
    });
  };
  const newRecordActions: NewRecordActions = {
    saved: (id, also = {}) => {
      creating?.onSaved(id);
      if (panel === undefined) {
        // The page shows the record elsewhere (`onOpenRow`).
        return;
      }
      // The newest address of the list, not the one of the moment Save was
      // pressed: a filter or an order changed during the save stays.
      if (id !== undefined || Object.keys(also).length > 0) {
        latestChange.current({ ...also, open: id }, 'push');
      }
      if (id === undefined) {
        // Nothing opens (a bulk form): the list takes the focus back.
        setFocusList((before) => before + 1);
      }
    },
    close: closeCreating,
    open: (id) => {
      openRecord(id);
    },
  };
  const openRow = openId === undefined ? undefined : rows?.find((row) => rowId(row) === openId);
  // The row last shown in the panel. When it leaves the list while it is open
  // (archived by somebody else, a reload of the rows), the panel keeps it with
  // a note, so a form in it keeps what was typed (0.8b-1, settled in 2.2a).
  const [shownRow, setShownRow] = useState<{ id: string; row: Row } | null>(null);
  if (openRow !== undefined && openId !== undefined && shownRow?.row !== openRow) {
    setShownRow({ id: openId, row: openRow });
  }
  const goneRow =
    openRow === undefined && shownRow !== null && shownRow.id === openId ? shownRow.row : undefined;
  const panelRow = openRow ?? goneRow;

  // A button that goes away with its click hands the focus on, so the keyboard
  // does not start again from the top of the page.
  const focusOn = (selector: string): void => {
    root.current?.querySelector<HTMLElement>(selector)?.focus();
  };
  const searchBox = `#${CSS.escape(searchId)}`;

  // When the panel closes, the focus goes back to the row it was opened from,
  // or to the search box when that row is not drawn.
  const lastOpen = useRef<string | undefined>(undefined);
  useEffect(() => {
    const before = lastOpen.current;
    lastOpen.current = openId;
    // A new record that took the place of the record has the focus already.
    if (openId === undefined && before !== undefined && latestCreating.current === undefined) {
      const row = root.current?.querySelector<HTMLElement>(
        `[data-open-row="${CSS.escape(before)}"]`,
      );
      (row ?? root.current?.querySelector<HTMLElement>(searchBox))?.focus();
    }
  }, [openId, searchBox]);

  const filtered = current.q !== undefined || current.f !== undefined;
  // A filter at its default is not counted: the person has changed nothing.
  const filtersInUse =
    filters.filter((filter) => {
      const value = current.f?.[filter.key];
      return value !== undefined && value !== filter.defaultValue;
    }).length + (pageFilters?.inUse ?? 0);
  /** A filter set to `value` in the address, through the one rule of its select. */
  const chooseFilter = (key: string, value: string | undefined): void => {
    const others = Object.fromEntries(
      Object.entries(current.f ?? {}).filter(([one]) => one !== key),
    );
    change({ f: value === undefined ? others : { ...others, [key]: value } }, 'push');
  };
  const failed = error !== undefined && error !== null;

  return (
    <div ref={root} className="flex items-start gap-6">
      {/* On a narrow screen the open record takes the place of the list. One
          column that may shrink below the table's width (grid-cols-1 is
          minmax(0, 1fr)): a wide table scrolls inside its panel and never
          pushes the side panel off the page (task 2.7c-1). */}
      <div
        className={cn(
          'min-w-0 flex-1 grid-cols-1 gap-3',
          openId === undefined && !creatingShown ? 'grid' : 'hidden lg:grid',
        )}
      >
        <div className="flex flex-wrap items-end gap-2">
          <div className="relative">
            <label htmlFor={searchId} className="sr-only">
              {t('list.search')}
            </label>
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id={searchId}
              type="search"
              className="w-64 pl-10 max-sm:w-full"
              placeholder={t('list.search')}
              autoComplete="off"
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
            />
          </div>
          {folds && (
            <Button
              variant="secondary"
              aria-expanded={filtersOpen}
              aria-controls={filtersId}
              onClick={() => {
                setFiltersOpen((open) => !open);
              }}
            >
              {filtersInUse === 0
                ? t('list.filters')
                : t('list.filtersInUse', { n: number.format(filtersInUse) })}
            </Button>
          )}
          <div
            id={filtersId}
            hidden={folds && !filtersOpen}
            className={folds ? 'order-last flex basis-full flex-wrap items-end gap-2' : 'contents'}
          >
            {pageFilters?.content}
            {filters.map((filter) => (
              <label key={filter.key} className="grid gap-0.5 text-xs text-muted-foreground">
                {filter.label}
                <Select
                  className="w-auto min-w-40"
                  value={shownValue(filter, current)}
                  onChange={(event) => {
                    chooseFilter(filter.key, chosenValue(filter, event.target.value));
                  }}
                >
                  <option value="">{t('list.all')}</option>
                  {filter.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </label>
            ))}
          </div>
          {rows !== undefined &&
            rows.length > 0 &&
            lifecycleCounts.map(({ filter, applied, current: inUse, ended }) => {
              // An ended kind is named while it has rows or is the one shown;
              // nothing is said while no row is left out or shown.
              const named = ended.filter((one) => one.n > 0 || applied === one.value);
              return named.length === 0 && applied === inUse.value ? null : (
                <p
                  key={filter.key}
                  data-slot="archive-counts"
                  className="flex min-h-10 flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground max-sm:min-h-11"
                >
                  {[inUse, ...named].map((one, index) => (
                    <span key={one.value} className="contents">
                      {index > 0 && <span aria-hidden>·</span>}
                      <ArchiveCount
                        chosen={applied === one.value}
                        onChoose={() => {
                          chooseFilter(filter.key, chosenValue(filter, one.value));
                        }}
                      >
                        {t(`list.counts.${one.kind}`, { count: one.n, n: number.format(one.n) })}
                      </ArchiveCount>
                    </span>
                  ))}
                </p>
              );
            })}
          {/* A quiet "Reset" in the toolbar (docs/design-system.md, Lists). */}
          {filtered && (
            <Button
              variant="ghost"
              onClick={() => {
                setTyped('');
                write(listSearch({ ...state, q: undefined, f: undefined }), 'push');
                focusOn(searchBox);
              }}
            >
              {t('list.clearSearch')}
            </Button>
          )}
          {/* Wraps at phone width: "Also export" and "Export" may not fit one row (3.5a). */}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {canHide.length > 0 && (
              <DropdownMenu>
                {/* The column chooser is an icon button (docs/design-system.md, Lists). */}
                <DropdownMenuTrigger
                  render={<Button variant="ghost" size="icon" aria-label={t('list.columns')} />}
                >
                  <ViewColumnIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {canHide.map((column) => (
                    <DropdownMenuCheckboxItem
                      key={column.key}
                      checked={onScreen(column)}
                      onCheckedChange={(shown) => {
                        const next = shown
                          ? hidden.filter((key) => key !== column.key)
                          : [...hidden, column.key];
                        setHidden(next);
                        storeHiddenColumns(listId, next);
                        // Shown on a narrow screen: a choice that outlasts the width.
                        // Hidden: hidden at every width.
                        const nextNarrow = shown
                          ? !wide && column.narrow === true
                            ? [...shownNarrow, column.key]
                            : shownNarrow
                          : shownNarrow.filter((key) => key !== column.key);
                        if (nextNarrow !== shownNarrow) {
                          setShownNarrow(nextNarrow);
                          storeShownColumns(listId, nextNarrow);
                        }
                      }}
                    >
                      {column.header}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {onExport !== undefined && exportExtras.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" />}>
                  {chosenExtras.size > 0
                    ? t('list.exportAlsoChosen', {
                        count: chosenExtras.size,
                        n: number.format(chosenExtras.size),
                      })
                    : t('list.exportAlso')}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {exportExtras.map((extra) => (
                    <DropdownMenuCheckboxItem
                      key={extra.key}
                      checked={chosenExtras.has(extra.key)}
                      onCheckedChange={(chosen) => {
                        const next = new Set(chosenExtras);
                        if (chosen) {
                          next.add(extra.key);
                        } else {
                          next.delete(extra.key);
                        }
                        setChosenExtras(next);
                      }}
                    >
                      {extra.label}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {onExport !== undefined && (
              <Button
                variant="secondary"
                disabled={exportRows.length === 0 || exportState?.pending === true}
                onClick={() => {
                  onExport(
                    exportRows,
                    [
                      ...exportedColumns
                        .filter((column) => column.exported !== false)
                        .map((column) => column.key),
                      ...exportExtras
                        .filter((extra) => chosenExtras.has(extra.key))
                        .flatMap((extra) => extra.columns.map((column) => column.key)),
                    ],
                    // The filters as they chose the rows, a default included.
                    appliedSearch(filters, current),
                    ticked.size === 0 ? 'matching' : 'ticked',
                  );
                }}
              >
                <DownloadIcon aria-hidden />
                {exportState?.pending === true
                  ? t('list.exporting')
                  : ticked.size > 0
                    ? t('list.exportTicked', { count: ticked.size, n: number.format(ticked.size) })
                    : t('list.export')}
              </Button>
            )}
          </div>
        </div>

        {onExport !== undefined &&
          exportState !== undefined &&
          exportState.error !== null &&
          exportState.error !== undefined && <FailureAlert error={exportState.error} />}
        {onExport !== undefined &&
          exportState !== undefined &&
          (exportState.rowsLeftOut ?? 0) > 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              {t('list.exportRowsLeftOut', { count: exportState.rowsLeftOut ?? 0 })}
            </p>
          )}
        {onExport !== undefined && exportState !== undefined && exportState.leftOut.length > 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            {t('list.exportColumnsLeftOut', {
              columns: exportState.leftOut
                .map(
                  (key) =>
                    columns.find((column) => column.key === key)?.header ??
                    exportExtras
                      .flatMap((extra) => extra.columns)
                      .find((column) => column.key === key)?.header ??
                    key,
                )
                .join(', '),
            })}
          </p>
        )}

        {/* The one live region of the selection: always in the page, so the
            count is read out at the first tick, and empty with nothing ticked. */}
        {selection !== undefined && (
          <p role="status" className="sr-only" data-slot="selection-status">
            {ticked.size > 0 && selectedText}
          </p>
        )}
        {/* Only once a row is ticked (issue #39, hand test of 13 October 2026,
            finding 13): with nothing ticked the bar said nothing useful. */}
        {selection !== undefined && rows !== undefined && rows.length > 0 && ticked.size > 0 && (
          <div
            role="group"
            aria-label={t('list.bulkActions')}
            className="flex flex-wrap items-center gap-2 rounded-lg bg-today px-3 py-2 text-sm"
          >
            <p className="font-medium" data-slot="selection-count">
              {selectedText}
            </p>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {bulkActions.map((action) => (
                <Button
                  key={action.key}
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (action.confirm === undefined) {
                      action.run(tickedRows);
                      return;
                    }
                    void confirm({
                      ...action.confirm(tickedRows),
                      names: tickedRows.map(rowName),
                    }).then((went) => {
                      if (went) {
                        action.run(tickedRows);
                      }
                    });
                  }}
                >
                  {action.label}
                </Button>
              ))}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setTickedIds(new Set());
                  focusOn('thead input[type="checkbox"]');
                }}
              >
                {t('list.clearSelection')}
              </Button>
            </div>
          </div>
        )}

        {failed && rows === undefined ? (
          <ErrorState error={error} onRetry={onRetry} />
        ) : rows === undefined ? (
          <DataTableOutline
            caption={caption}
            columns={shownColumns}
            withSelection={selection !== undefined}
          />
        ) : rows.length === 0 ? (
          <>
            {failed && <FailureAlert error={error} />}
            <EmptyState title={empty.title} text={empty.text} action={empty.action} />
          </>
        ) : view !== undefined ? (
          <>
            {failed && <FailureAlert error={error} />}
            <ViewContent
              view={view}
              rows={matching}
              sorted={current.sort !== undefined}
              open={openRecord}
            />
          </>
        ) : (
          <>
            {failed && <FailureAlert error={error} />}
            <DataTable
              caption={caption}
              columns={shownColumns}
              rows={matching.slice((page - 1) * perPage, page * perPage)}
              rowId={rowId}
              rowName={rowName}
              sort={sortOf(current)}
              onSort={(key) => {
                change({ sort: nextSort(sortOf(current), key) }, 'push');
              }}
              selection={selection}
              openId={openId}
              onOpen={onOpen}
              rowOpens={rowOpens}
            />
            {matching.length === 0 && <p aria-live="polite">{t('list.noMatch')}</p>}
            {matching.length > 0 && (
              <Pager
                page={page}
                pages={pages}
                size={pageSize}
                // Issue #105, H1: the short form while no search or filter leaves a row out.
                range={
                  matching.length === rows.length
                    ? t('list.range', {
                        from: number.format(first),
                        to: number.format(last),
                        total: number.format(rows.length),
                      })
                    : t('list.rangeMatching', {
                        from: number.format(first),
                        to: number.format(last),
                        matching: number.format(matching.length),
                        total: number.format(rows.length),
                      })
                }
                onPage={(next) => {
                  setPaged({ key: windowKey, page: next });
                  // The new page starts at the top of the table, not where the last one ended.
                  const top = root.current?.querySelector('table');
                  if (top != null && top.getBoundingClientRect().top < 0) {
                    top.scrollIntoView({ block: 'start' });
                  }
                }}
                onSize={(size) => {
                  setPageSize(size);
                  storePageSize(listId, size);
                  setPaged({ key: windowKey, page: 1 });
                }}
              />
            )}
            {more !== undefined && page === pages && (
              <div>
                <Button variant="secondary" disabled={more.loading} onClick={more.onMore}>
                  {more.loading ? t('app.loading') : t('list.loadMore')}
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {creating !== undefined && creatingShown && (
        <SidePanel title={creating.title} recordKey={`new:${creating.key}`} onClose={closeCreating}>
          <NewRecordContent content={creating.content} actions={newRecordActions} />
        </SidePanel>
      )}
      {creating === undefined &&
        panel !== undefined &&
        openId !== undefined &&
        !(failed && rows === undefined) && (
          <SidePanel
            title={
              rows === undefined
                ? t('app.loading')
                : openRow === undefined
                  ? goneRow === undefined
                    ? t('list.recordGoneTitle')
                    : panelName(goneRow)
                  : panelName(openRow)
            }
            recordKey={openId}
            onClose={() => {
              openRecord(undefined);
            }}
          >
            {rows === undefined ? (
              // The panel has its place before the rows arrive: the list does not
              // change its width when they do.
              failed ? null : (
                <LoadingOutline />
              )
            ) : panelRow === undefined ? (
              <p>{t('list.recordGone')}</p>
            ) : (
              // One wrapper whether the row is in the list or has left it, so the
              // panel is not drawn anew and keeps what was typed.
              <div className="grid gap-4">
                {openRow === undefined && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {t('list.recordLeft')}
                  </p>
                )}
                {panel(panelRow)}
              </div>
            )}
          </SidePanel>
        )}
    </div>
  );
}
