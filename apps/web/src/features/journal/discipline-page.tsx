import type { Discipline, DisciplineColumn, DisciplineRow, Filling } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FailureAlert } from '@/components/failure-alert';
import { DateField, SelectField } from '@/components/field';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons';
import { ListPage } from '@/components/list/list-page';
import { listSearch, type Column, type ListSearch } from '@/components/list/list-state';
import { PageHeader } from '@/components/page-header';
import { PreparedStamp } from '@/components/prepared-stamp';
import { Button } from '@/components/ui/button';
import { CHECKBOX, CHECKBOX_TARGET, PANEL, SECTION_TITLE } from '@/components/ui/control';
import { Segmented } from '@/components/ui/segmented';
import { useView } from '@/features/access/use-view';
import { ExcelButton, useDownload } from '@/features/results/report-parts';
import { exportDiscipline } from '@/features/results/reports-api';
import { nameOf } from '@/features/setup/setup-api';
import { appNow } from '@/lib/app-now';
import { schoolDateText, weekRangeText } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { DisciplineItemsDialog } from './discipline-items-dialog';
import { weekdayOf } from './journal-grid';
import { disciplineQuery } from './journal-api';
import { teacherJournals } from './journal-search';

export type DisciplineSearch = ListSearch & {
  from?: string;
  to?: string;
  department?: string;
  /** Task 11.57: the day view, a week at a time. */
  view?: 'days';
  /** The Monday of the week of the day view. */
  week?: string;
  /** "All columns": every count of the report row. */
  all?: '1';
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function disciplineSearch(search: Record<string, unknown>): DisciplineSearch {
  const result: DisciplineSearch = listSearch(search);
  if (typeof search.from === 'string' && DATE.test(search.from)) result.from = search.from;
  if (typeof search.to === 'string' && DATE.test(search.to)) result.to = search.to;
  if (typeof search.department === 'string' && search.department !== '') {
    result.department = search.department;
  }
  if (search.view === 'days') result.view = 'days';
  if (typeof search.week === 'string' && DATE.test(search.week)) {
    result.week = mondayOf(search.week);
  }
  if (search.all === '1' || search.all === 1) result.all = '1';
  return result;
}

/** Today of the browser's calendar, in demo time on the test environment (task 10.5). */
const todayDate = (): string => {
  const at = appNow();
  return `${String(at.getFullYear())}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
};

/** A school date `days` after `date`, as a day of the calendar. */
const plusDays = (date: string, days: number): string => {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

/** The Monday of the week that holds `date`. */
function mondayOf(date: string): string {
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return plusDays(date, -weekday);
}

/** The ranges offered with one tap: the days before today (`08`: the 7 days before today by default). */
const PRESETS = [7, 30] as const;

/** Every count of the report row, shown with "All columns" (`08`, Journal discipline: The table). */
const COUNTS: readonly DisciplineColumn[] = [
  'held',
  'notStarted',
  'inProgress',
  'complete',
  'lockedIncomplete',
  'noAttendance',
  'noTopic',
  'worksMissing',
  'unplanned',
];

/** What is missing, each count above zero opening its lessons (`08`, Journal discipline). */
const MISSING = [
  { key: 'noAttendance', label: 'missingAttendance' },
  { key: 'noTopic', label: 'missingTopic' },
  { key: 'worksMissing', label: 'missingScores' },
] as const;

/** The fill of a band's bar; the percent is always written beside it (`08`, Bands). */
const BAR = { high: 'bg-success', middle: 'bg-warning', low: 'bg-destructive' } as const;

/** A square of the day view: all complete, some, none (`08`, Journal discipline: Days). */
const SQUARE = {
  all: 'bg-success-bg text-success',
  some: 'bg-warning-bg text-warning',
  none: 'bg-destructive-bg text-destructive',
} as const;

/** The legend: a square of each kind, as the grid draws it. */
const SAMPLE = { all: [4, 4], some: [2, 4], none: [0, 4] } as const;

const squareKind = (complete: number, held: number): keyof typeof SQUARE =>
  complete === held ? 'all' : complete === 0 ? 'none' : 'some';

/**
 * Ranks by share, the lowest first (`08`, Journal discipline: "the teachers by share, the lowest
 * first ... Each row: the rank"): teachers at the same percent share a rank; a teacher with no
 * lesson held before today has none.
 */
function ranked(rows: readonly DisciplineRow[]): {
  rows: DisciplineRow[];
  rank: ReadonlyMap<string, number>;
} {
  const ordered = [...rows].sort((a, b) => {
    const left = a.filled.percent;
    const right = b.filled.percent;
    if (left !== right) {
      if (left === null) return 1;
      if (right === null) return -1;
      return left - right;
    }
    return a.teacher.name.localeCompare(b.teacher.name);
  });
  const rank = new Map<string, number>();
  ordered.forEach((row, index) => {
    if (row.filled.percent === null) return;
    const before = ordered[index - 1];
    const previous = before === undefined ? undefined : rank.get(before.teacher.id);
    rank.set(
      row.teacher.id,
      before !== undefined && previous !== undefined && before.filled.percent === row.filled.percent
        ? previous
        : index + 1,
    );
  });
  return { rows: ordered, rank };
}

/**
 * Which teachers fill their journals, how much, and what is missing (task 11.57; `08`, Journal
 * discipline; before it task 8.7 and 9.3b). The server decides the scope, every count and every
 * share (`journalFilling` of `packages/calc`); the page orders and draws them.
 */
export function DisciplinePage(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const navigate = useNavigate();
  const search: DisciplineSearch = useSearch({ from: '/app/journal/discipline' });
  const { branchId } = useView();
  const today = todayDate();
  const days = search.view === 'days';
  // The 7 days before today by default (`08`, Reports); the day view reads its week, up to today.
  const week = search.week ?? mondayOf(plusDays(today, -1));
  const weekEnd = plusDays(week, 6);
  const from = days ? week : (search.from ?? plusDays(today, -PRESETS[0]));
  const to = days ? (weekEnd < today ? weekEnd : today) : (search.to ?? plusDays(today, -1));
  const range = { from, to, departmentId: search.department ?? null };
  const counts = useQuery(disciplineQuery(branchId, range));
  const data = counts.data;
  const yearId = data?.yearId;
  // Task 9.3b-2: the file of the counts, and the items behind one count.
  const download = useDownload(() => exportDiscipline(range));
  const [opened, setOpened] = useState<{
    teacher: DisciplineRow['teacher'];
    column: DisciplineColumn;
    day?: { date: string; today: boolean };
  } | null>(null);
  const go = (next: DisciplineSearch, how: 'push' | 'replace' = 'push') => {
    void navigate({
      to: '/journal/discipline',
      search: next,
      replace: how === 'replace',
      resetScroll: false,
    });
  };
  const keep: DisciplineSearch = {
    ...(search.from === undefined ? {} : { from: search.from }),
    ...(search.to === undefined ? {} : { to: search.to }),
    ...(search.department === undefined ? {} : { department: search.department }),
    ...(search.view === undefined ? {} : { view: search.view }),
    ...(search.week === undefined ? {} : { week: search.week }),
    ...(search.all === undefined ? {} : { all: search.all }),
  };
  const without = (key: keyof DisciplineSearch): DisciplineSearch => {
    const next = { ...keep };
    delete next[key];
    return next;
  };
  const departmentName = useMemo(() => {
    const names = new Map(
      (data?.departments ?? []).map((one) => [one.id, nameOf(one.names, language)]),
    );
    return (id: string | null) => (id === null ? undefined : names.get(id));
  }, [data?.departments, language]);
  const order = useMemo(() => ranked(data?.teachers ?? []), [data?.teachers]);
  const open = (row: DisciplineRow, column: DisciplineColumn) => {
    setOpened({ teacher: row.teacher, column });
  };
  const teacherColumn: Column<DisciplineRow> = {
    key: 'teacher',
    header: t('journal.discipline.teacher'),
    // Owner, 28 November 2026: the name leads to the teacher's journals of the range's year.
    cell: (row) => (
      <div className="grid">
        <Link to="/journal" search={teacherJournals(row.teacher.id, yearId)} className="text-link">
          {row.teacher.name}
        </Link>
        {departmentName(row.departmentId) !== undefined && (
          <span className="text-[0.8125rem]/[1.125rem] text-muted-foreground" data-department="">
            {departmentName(row.departmentId)}
          </span>
        )}
      </div>
    ),
    sortValue: (row) => row.teacher.name,
    searchText: (row) => [row.teacher.name, departmentName(row.departmentId) ?? ''].join(' '),
    fixed: true,
  };
  const rankColumn: Column<DisciplineRow> = {
    key: 'rank',
    header: t('journal.discipline.rank'),
    cell: (row) => (
      <span className="text-muted-foreground tabular-nums" data-rank="">
        {order.rank.get(row.teacher.id) ?? ''}
      </span>
    ),
    sortValue: (row) => order.rank.get(row.teacher.id) ?? null,
    numeric: true,
    exported: false,
  };
  const filledColumn: Column<DisciplineRow> = {
    key: 'filled',
    header: t('journal.discipline.filled'),
    cell: (row) => <Share filled={row.filled} />,
    sortValue: (row) => row.filled.percent,
    numeric: true,
  };
  const lessonsColumn: Column<DisciplineRow> = {
    key: 'lessons',
    header: t('journal.discipline.lessons'),
    cell: (row) => (
      <span className="tabular-nums" data-lessons="">
        {t('journal.discipline.ofHeld', { complete: row.filled.complete, held: row.filled.held })}
      </span>
    ),
    sortValue: (row) => row.filled.held,
    numeric: true,
  };
  const countButton = (row: DisciplineRow, key: DisciplineColumn, text: React.ReactNode) => (
    <button
      type="button"
      className="text-link tabular-nums"
      aria-label={t('journal.discipline.showItems', { column: t(`journal.discipline.${key}`) })}
      onClick={() => {
        open(row, key);
      }}
    >
      {text}
    </button>
  );
  const columns: Column<DisciplineRow>[] = [
    rankColumn,
    teacherColumn,
    filledColumn,
    lessonsColumn,
    {
      key: 'missing',
      header: t('journal.discipline.missing'),
      cell: (row) => {
        const shown = MISSING.filter((one) => row[one.key] > 0);
        if (shown.length === 0) {
          return row.filled.held === 0 ? null : (
            <span className="text-muted-foreground">{t('journal.discipline.nothingMissing')}</span>
          );
        }
        return (
          <span className="flex flex-wrap gap-x-3 gap-y-1" data-missing="">
            {shown.map((one) => (
              <span key={one.key} data-missing-count={one.key}>
                {countButton(
                  row,
                  one.key,
                  <>
                    {t(`journal.discipline.${one.label}`)} {row[one.key]}
                  </>,
                )}
              </span>
            ))}
          </span>
        );
      },
      exported: false,
    },
    {
      key: 'lateEntries',
      header: t('journal.discipline.lateEntries'),
      cell: (row) => (row.lateEntries === 0 ? 0 : countButton(row, 'lateEntries', row.lateEntries)),
      sortValue: (row) => row.lateEntries,
      numeric: true,
    },
    ...(search.all === '1'
      ? COUNTS.map((key): Column<DisciplineRow> => ({
          key,
          header: t(`journal.discipline.${key}`),
          cell: (row) => (row[key] === 0 ? 0 : countButton(row, key, row[key])),
          sortValue: (row) => row[key],
          numeric: true,
        }))
      : []),
  ];
  return (
    <>
      <PageHeader
        title={t('journal.discipline.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('journal.page.title'), to: '/journal' },
        ]}
        actions={
          <ExcelButton
            area="journal_discipline"
            download={download}
            disabled={data === undefined}
          />
        }
      />
      {opened !== null && (
        <DisciplineItemsDialog
          range={range}
          teacher={opened.teacher}
          column={opened.column}
          day={opened.day}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
      <div className="grid gap-4">
        {download.isError && <FailureAlert error={download.error} />}
        {data !== undefined && (
          <PreparedStamp
            stamp={data.prepared}
            refreshing={counts.isFetching}
            onRefresh={() => {
              void counts.refetch();
            }}
          />
        )}
        <div className="flex flex-wrap items-end gap-4">
          <Segmented
            label={t('journal.discipline.view')}
            options={[
              { value: 'list', label: t('journal.discipline.viewList') },
              { value: 'days', label: t('journal.discipline.viewDays') },
            ]}
            value={days ? 'days' : 'list'}
            onChange={(value) => {
              go(value === 'days' ? { ...keep, view: 'days' } : without('view'));
            }}
          />
          {days ? (
            <div className="flex items-center gap-2" data-week="">
              <Button
                variant="secondary"
                size="icon"
                aria-label={t('journal.discipline.previousWeek')}
                onClick={() => {
                  go({ ...keep, week: plusDays(week, -7) });
                }}
              >
                <ChevronLeftIcon aria-hidden="true" />
              </Button>
              <span className="min-w-44 text-center text-sm font-semibold" data-week-range="">
                {weekRangeText(week, weekEnd, language)}
              </span>
              <Button
                variant="secondary"
                size="icon"
                aria-label={t('journal.discipline.nextWeek')}
                disabled={weekEnd >= today}
                onClick={() => {
                  go({ ...keep, week: plusDays(week, 7) });
                }}
              >
                <ChevronRightIcon aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <>
              {PRESETS.map((count) => {
                const presetFrom = plusDays(today, -count);
                const presetTo = plusDays(today, -1);
                return (
                  <Button
                    key={count}
                    variant={from === presetFrom && to === presetTo ? 'default' : 'secondary'}
                    aria-pressed={from === presetFrom && to === presetTo}
                    onClick={() => {
                      go({ ...keep, from: presetFrom, to: presetTo });
                    }}
                  >
                    {t(count === 7 ? 'journal.discipline.last7' : 'journal.discipline.last30')}
                  </Button>
                );
              })}
              <div className="w-44">
                <DateField
                  label={t('journal.discipline.from')}
                  value={from}
                  onChange={(event) => {
                    go({ ...keep, from: event.target.value });
                  }}
                />
              </div>
              <div className="w-44">
                <DateField
                  label={t('journal.discipline.to')}
                  value={to}
                  onChange={(event) => {
                    go({ ...keep, to: event.target.value });
                  }}
                />
              </div>
              <label className={cn(CHECKBOX_TARGET, 'h-10 text-sm max-sm:h-11')}>
                <input
                  type="checkbox"
                  className={CHECKBOX}
                  checked={search.all === '1'}
                  onChange={(event) => {
                    go(event.target.checked ? { ...keep, all: '1' } : without('all'));
                  }}
                />
                {t('journal.discipline.allColumns')}
              </label>
            </>
          )}
        </div>
        {data !== undefined && <Summary data={data} />}
        <ListPage
          listId="journal-discipline"
          // The department is a filter the server answers: behind the list's Filters button (owner,
          // 4 December 2026).
          pageFilters={
            data !== undefined && data.departments.length > 0
              ? {
                  inUse: search.department === undefined ? 0 : 1,
                  content: (
                    <div className="grid gap-4">
                      <div className="w-56">
                        <SelectField
                          label={t('journal.discipline.department')}
                          value={search.department ?? ''}
                          options={[
                            { value: '', label: t('journal.discipline.allDepartments') },
                            ...data.departments.map((one) => ({
                              value: one.id,
                              label: nameOf(one.names, language),
                            })),
                          ]}
                          onChange={(event) => {
                            const rest = without('department');
                            go(
                              event.target.value === ''
                                ? rest
                                : { ...rest, department: event.target.value },
                            );
                          }}
                        />
                      </div>
                    </div>
                  ),
                }
              : undefined
          }
          caption={t('journal.discipline.title')}
          rows={data === undefined ? undefined : order.rows}
          error={counts.isError ? counts.error : undefined}
          onRetry={() => void counts.refetch()}
          rowId={(row) => row.teacher.id}
          rowName={(row) => row.teacher.name}
          columns={days ? [teacherColumn, filledColumn, lessonsColumn] : columns}
          search={search}
          onSearchChange={(next: ListSearch, how) => {
            go({ ...next, ...keep }, how);
          }}
          empty={{ title: t('journal.discipline.title'), text: t('journal.discipline.empty') }}
          view={
            days && data !== undefined
              ? ({ rows }) => (
                  <DayGrid
                    data={data}
                    rows={rows}
                    today={today}
                    teacherCell={teacherColumn.cell}
                    onOpen={(row, date) => {
                      setOpened({
                        teacher: row.teacher,
                        column: 'held',
                        day: { date, today: date === today },
                      });
                    }}
                  />
                )
              : undefined
          }
        />
      </div>
    </>
  );
}

/** A share: its bar in the band's colour and the percent, always written (`08`, Bands). */
function Share({ filled }: { filled: Filling }): React.JSX.Element {
  const { t } = useTranslation();
  if (filled.percent === null || filled.band === null) {
    return <span className="text-muted-foreground">{t('journal.discipline.noShare')}</span>;
  }
  return (
    <span className="inline-flex items-center gap-2" data-filled={filled.band}>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span
          className={cn('block h-full rounded-full', BAR[filled.band])}
          style={{ width: `${String(filled.percent)}%` }}
        />
      </span>
      <span className="w-10 text-right font-semibold tabular-nums" data-percent="">
        {t('journal.discipline.percent', { percent: filled.percent })}
      </span>
    </span>
  );
}

/** The figures above the table, all of the server (`08`, Journal discipline: Above the table). */
function Summary({ data }: { data: Discipline }): React.JSX.Element {
  const { t } = useTranslation();
  const { totals } = data;
  const figure = 'text-[1.75rem]/[2.125rem] font-bold tracking-[-0.01em] tabular-nums';
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-summary="">
      <section className={cn(PANEL, 'grid content-start gap-1')} data-card="filled">
        <h2 className={SECTION_TITLE}>{t('journal.discipline.cardFilled')}</h2>
        <p className={figure}>
          {totals.filled.percent === null
            ? t('journal.discipline.noShare')
            : t('journal.discipline.percent', { percent: totals.filled.percent })}
        </p>
        <p className="text-sm text-muted-foreground">
          {t('journal.discipline.cardFilledLine', {
            count: totals.filled.held,
            complete: totals.filled.complete,
          })}
        </p>
      </section>
      <section className={cn(PANEL, 'grid content-start gap-1')} data-card="low">
        <h2 className={SECTION_TITLE}>{t('journal.discipline.cardLow')}</h2>
        <p className={figure}>{totals.teachers.low}</p>
        <p className="text-sm text-muted-foreground">
          {t('journal.discipline.cardLowLine', {
            middle: totals.teachers.middle,
            high: totals.teachers.high,
          })}
        </p>
      </section>
      <section className={cn(PANEL, 'grid content-start gap-2')} data-card="open">
        <h2 className={SECTION_TITLE}>{t('journal.discipline.cardOpen')}</h2>
        <dl className="grid gap-1 text-sm">
          {(['inProgress', 'notStarted', 'lockedIncomplete'] as const).map((key) => (
            <div key={key} className="flex justify-between gap-4" data-open={key}>
              <dt className="text-muted-foreground">{t(`journal.discipline.${key}`)}</dt>
              <dd className="font-semibold tabular-nums">{totals[key]}</dd>
            </div>
          ))}
        </dl>
      </section>
      {data.today !== null && (
        <section className={cn(PANEL, 'grid content-start gap-1')} data-card="today">
          <h2 className={SECTION_TITLE}>{t('journal.discipline.cardToday')}</h2>
          <p className={figure}>
            {t('journal.discipline.ofHeld', {
              complete: data.today.complete,
              held: data.today.held,
            })}
          </p>
          <p className="text-sm text-muted-foreground">{t('journal.discipline.cardTodayLine')}</p>
        </section>
      )}
    </div>
  );
}

/**
 * The day view (`08`, Journal discipline: Days): a square per teacher and school day of the week,
 * the lessons complete out of held that day; today's square uncoloured and not counted.
 */
function DayGrid({
  data,
  rows,
  today,
  teacherCell,
  onOpen,
}: {
  data: Discipline;
  rows: readonly DisciplineRow[];
  today: string;
  teacherCell: (row: DisciplineRow) => React.ReactNode;
  onOpen: (row: DisciplineRow, date: string) => void;
}): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  return (
    <div className="grid gap-3 rounded-xl bg-card pb-4" data-days="">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">{t('journal.discipline.viewDays')}</caption>
          <thead>
            <tr className="border-b border-border bg-muted text-[0.8125rem]/[1.125rem]">
              <th scope="col" className="px-3 py-2.5 font-semibold">
                {t('journal.discipline.teacher')}
              </th>
              {data.schoolDays.map((date) => (
                <th
                  key={date}
                  scope="col"
                  className={cn(
                    'px-2 py-2.5 text-center font-semibold',
                    date === today && 'bg-today',
                  )}
                  data-day={date}
                >
                  <span className="block">
                    {t(`dates.weekdaysShort.${String(weekdayOf(date))}` as 'dates.weekdaysShort.1')}
                  </span>
                  <span className="block font-normal text-muted-foreground">
                    {schoolDateText(date, language, false)}
                  </span>
                </th>
              ))}
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                {t('journal.discipline.filled')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const byDate = new Map(row.days.map((day) => [day.date, day]));
              return (
                <tr
                  key={row.teacher.id}
                  className="border-b border-border"
                  data-row={row.teacher.id}
                >
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    {teacherCell(row)}
                  </th>
                  {data.schoolDays.map((date) => {
                    const day =
                      date === today && row.today !== null
                        ? { complete: row.today.complete, held: row.today.held }
                        : byDate.get(date);
                    return (
                      <td
                        key={date}
                        className={cn('px-2 py-2 text-center', date === today && 'bg-today')}
                      >
                        {day === undefined ? null : (
                          <button
                            type="button"
                            className={cn(
                              'inline-flex h-8 min-w-14 items-center justify-center rounded-md px-2 font-semibold tabular-nums',
                              'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                              date === today
                                ? 'bg-card text-foreground'
                                : SQUARE[squareKind(day.complete, day.held)],
                            )}
                            data-square={
                              date === today ? 'today' : squareKind(day.complete, day.held)
                            }
                            aria-label={t(
                              date === today
                                ? 'journal.discipline.todaySquare'
                                : 'journal.discipline.daySquare',
                              {
                                date: schoolDateText(date, language, false),
                                complete: day.complete,
                                held: day.held,
                              },
                            )}
                            onClick={() => {
                              onOpen(row, date);
                            }}
                          >
                            {t('journal.discipline.ofHeld', {
                              complete: day.complete,
                              held: day.held,
                            })}
                          </button>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-right">
                    <Share filled={row.filled} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 px-3 text-[0.8125rem]/[1.125rem] text-muted-foreground">
        {(['all', 'some', 'none'] as const).map((kind) => (
          <li key={kind} className="flex items-center gap-2">
            <span
              className={cn(
                'inline-flex h-6 min-w-10 items-center justify-center rounded-md px-1.5 font-semibold tabular-nums',
                SQUARE[kind],
              )}
              aria-hidden="true"
            >
              {t('journal.discipline.ofHeld', { complete: SAMPLE[kind][0], held: SAMPLE[kind][1] })}
            </span>
            {t(`journal.discipline.legend.${kind}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}
