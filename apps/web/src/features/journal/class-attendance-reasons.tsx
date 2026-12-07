import {
  EXEMPTION_FILE_TYPES,
  ABSENCE_CATEGORIES,
  listName,
  timeText,
  type AbsenceReasonRecord,
  type StudentAbsenceDay,
  type StudentAbsences,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { SelectField } from '@/components/field';
import { ListPage } from '@/components/list/list-page';
import { type Column, type Filter, type ListSearch } from '@/components/list/list-state';
import { PanelActions } from '@/components/list/panel-actions';
import { usePanelEditing } from '@/components/list/use-panel-editing';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { useView } from '@/features/access/use-view';
import { accountText } from '@/features/people/cell-lines';
import { schoolDateText, weekdayName } from '@/lib/dates';
import { downloadAbsenceFile, putAbsenceFile, removeAbsenceFile } from './exemptions-api';
import { ReasonForm } from './absence-reason-form';
import { LoadedDayCard } from './class-attendance-card';
import { weekdayOf } from './journal-grid';
import { invalidateJournal, setAbsenceReason, studentAbsencesQuery } from './journal-api';

/** The address of the Sabablar tab: the class, the quarter and the list's own. */
export type ReasonsSearch = ListSearch & { class?: string; quarter?: string };

/** The tab opens on the absences with no reason yet (owner, 6 December 2026). */
export const MISSING_FILTER = { category: 'none' } as const;

const rowIdOf = (row: StudentAbsenceDay) => `${row.student.id}/${row.date}`;

const studentName = (row: StudentAbsenceDay) =>
  listName({ firstName: row.student.firstName, lastName: row.student.lastName });

/** Sorts classes by grade, then name: 5 before 10 (task 11.49). */
const classOrder = (row: StudentAbsenceDay) =>
  `${String(row.class.grade).padStart(2, '0')} ${row.class.name}`;

const DAY_MS = 86_400_000;

/** The whole days from a school date to today (0 today). */
export const daysAgo = (date: string, today: string): number =>
  Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS);

/** "Bugun", "Kecha" or "N kun oldin" of a school date. */
export function useAgo(): (date: string, today: string) => string {
  const { t } = useTranslation();
  return (date, today) => {
    const days = daysAgo(date, today);
    if (days <= 0) return t('journal.classAttendance.reasons.today');
    if (days === 1) return t('journal.classAttendance.reasons.yesterday');
    return t('journal.classAttendance.reasons.ago', { count: days });
  };
}

/** The day's marks as words on their tints, and its lessons ("08:00 Matematika, 09:25 Tarix"). */
export function DayLessons({
  day,
  compact = false,
}: {
  day: StudentAbsenceDay;
  /**
   * In smaller type, the marks' short words ("Kirmadi") and the lessons each on one line cut at
   * the end, the whole text their title (the home at phone width).
   */
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const subject = (names: { uz: string; ru: string; en: string }) =>
    language === 'ru' ? names.ru : language === 'en' ? names.en : names.uz;
  const marks = [...new Set(day.lessons.map((one) => one.mark))];
  const lessons = day.lessons
    .map((one) => `${timeText(one.start)} ${subject(one.subject)}`)
    .join(', ');
  return (
    <span
      className={`flex min-w-0 items-center ${compact ? 'gap-1.5' : 'gap-2.5'}`}
      data-day-lessons-cell="true"
    >
      <span className="flex shrink-0 gap-1">
        {marks.map((mark) => (
          <span
            key={mark}
            className={`inline-flex items-center justify-center rounded-md bg-destructive-bg font-semibold text-destructive ${compact ? 'h-5 min-w-5 px-1 text-[0.6875rem]' : 'h-6 min-w-6 px-1.5 text-[0.8125rem]'}`}
          >
            {mark}
          </span>
        ))}
      </span>
      <span className="grid min-w-0">
        <span
          className={compact ? 'truncate font-semibold' : 'font-semibold'}
          title={
            compact
              ? marks
                  .map((mark) =>
                    t(
                      mark === 0
                        ? 'journal.lessonMode.marks.absent'
                        : 'journal.lessonMode.marks.skipped',
                    ),
                  )
                  .join(', ')
              : undefined
          }
          data-day-marks="true"
        >
          {marks
            .map((mark) =>
              compact
                ? t(
                    mark === 0
                      ? 'journal.classAttendance.short.mark0'
                      : 'journal.classAttendance.short.mark3',
                  )
                : t(
                    mark === 0
                      ? 'journal.lessonMode.marks.absent'
                      : 'journal.lessonMode.marks.skipped',
                  ),
            )
            .join(', ')}
        </span>
        <span
          className={
            compact
              ? 'truncate text-[0.6875rem]/[0.875rem] text-muted-foreground'
              : 'text-[0.8125rem]/[1.125rem] text-muted-foreground'
          }
          title={compact ? lessons : undefined}
        >
          {day.presentEarlier
            ? t('journal.classAttendance.reasons.lessonsEarlier', { lessons })
            : lessons}
        </span>
      </span>
    </span>
  );
}

/**
 * The Sabablar tab of Class attendance (task 11.52; `07`, Class attendance, Sabablar; the owner,
 * 6 December 2026: the Student absences page moves here). The days of the chosen classes (All
 * classes first) in a quarter with a 0 or 3, or a reason, oldest first; it opens on the ones with
 * no reason yet. Sabab yozish opens the same card as the Davomat tab; a row opens in the side panel
 * with the reason's file (task 8.5). The server decides what each row may change (`canEdit`).
 */
export function ReasonsTab({
  search,
  onSearchChange,
}: {
  search: ReasonsSearch;
  /** Moves the address of the tab (the page keeps `tab`). */
  onSearchChange: (next: ReasonsSearch, how?: 'push' | 'replace') => void;
}): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { branchId } = useView();
  const ago = useAgo();
  const quarterLabel = useQuarterText();
  const list = useQuery(
    studentAbsencesQuery(branchId, {
      ...(search.class === undefined ? {} : { classId: search.class }),
      quarter: search.quarter ?? 'current',
    }),
  );
  const data = list.data;
  // All classes (task 11.49): the answer names no class. A reader the server gave its one class
  // is not offered All classes.
  const all = data !== undefined && data.classId === null && data.classes.length > 0;
  const offerAll = !(search.class === undefined && data?.classId != null);
  const [open, setOpen] = useState<{ day: StudentAbsenceDay; anchor: HTMLElement } | null>(null);
  const close = useCallback(() => {
    setOpen(null);
  }, [setOpen]);

  const keep: ReasonsSearch = {
    ...(search.class === undefined ? {} : { class: search.class }),
    ...(search.quarter === undefined ? {} : { quarter: search.quarter }),
  };
  // Oldest first (the design, frame A): the absences that have waited longest come first.
  const rows = useMemo(
    () =>
      data === undefined
        ? undefined
        : [...data.days].sort(
            (one, other) =>
              one.date.localeCompare(other.date) ||
              studentName(one).localeCompare(studentName(other)),
          ),
    [data],
  );
  const missing = data?.days.filter((day) => day.reason === null).length ?? 0;

  const columns = useMemo((): Column<StudentAbsenceDay>[] => {
    const today = data?.today ?? '';
    return [
      {
        key: 'date',
        header: t('journal.absences.date'),
        cell: (row) => (
          <span className="grid">
            <span className="font-semibold">
              {t('journal.classAttendance.reasons.day', {
                weekday: weekdayName(language, weekdayOf(row.date)),
                date: schoolDateText(row.date, language, false),
              })}
            </span>
            <span className="text-[0.8125rem]/[1.125rem] text-muted-foreground">
              {ago(row.date, today)}
            </span>
          </span>
        ),
        sortValue: (row) => row.date,
      },
      {
        key: 'student',
        header: t('journal.absences.student'),
        cell: (row) =>
          all ? (
            <span className="grid">
              <span>{studentName(row)}</span>
              <span className="text-[0.8125rem]/[1.125rem] font-normal text-muted-foreground">
                {row.class.name}
              </span>
            </span>
          ) : (
            studentName(row)
          ),
        sortValue: studentName,
        searchText: (row) => `${studentName(row)} ${row.student.uid} ${row.class.name}`,
        opens: true,
        fixed: true,
      },
      {
        key: 'lessons',
        header: t('journal.absences.lessons'),
        cell: (row) => <DayLessons day={row} />,
      },
      {
        key: 'category',
        header: t('journal.absences.category'),
        cell: (row) =>
          row.reason?.category == null ? (
            <span className="font-semibold text-warning" data-reason="none">
              {t('journal.classAttendance.notEntered')}
            </span>
          ) : (
            <span className="grid" data-reason="given">
              <span>{t(`journal.absences.categories.${row.reason.category}`)}</span>
              {row.reason.note !== '' && (
                <span className="text-[0.8125rem]/[1.125rem] text-muted-foreground">
                  {row.reason.note}
                </span>
              )}
            </span>
          ),
        sortValue: (row) => row.reason?.category ?? '',
        searchText: (row) => row.reason?.note ?? '',
      },
      {
        key: 'write',
        header: t('journal.classAttendance.reasons.action'),
        cell: (row) => (
          <Button
            variant="secondary"
            size="sm"
            className="min-w-28"
            aria-haspopup="dialog"
            data-write-reason="true"
            onClick={(event) => {
              // The card, not the row's side panel.
              event.stopPropagation();
              setOpen({ day: row, anchor: event.currentTarget });
            }}
          >
            {row.reason === null && row.canEdit
              ? t('journal.classAttendance.reasons.write')
              : t('journal.classAttendance.reasons.open')}
          </Button>
        ),
      },
    ];
  }, [t, language, all, data?.today, ago]);

  const filters = useMemo((): Filter<StudentAbsenceDay>[] => {
    // The classes of the rows, by grade and name (task 11.49), under All classes only.
    const classes = new Map<string, StudentAbsenceDay>();
    for (const row of data?.days ?? []) classes.set(row.class.id, row);
    const byClass: Filter<StudentAbsenceDay>[] = all
      ? [
          {
            key: 'class',
            label: t('journal.absences.class'),
            options: [...classes.values()]
              .sort((one, other) => classOrder(one).localeCompare(classOrder(other)))
              .map((row) => ({ value: row.class.id, label: row.class.name })),
            matches: (row, value) => row.class.id === value,
          },
        ]
      : [];
    return [
      ...byClass,
      {
        key: 'category',
        label: t('journal.absences.category'),
        options: [
          { value: 'none', label: t('journal.absences.none') },
          ...ABSENCE_CATEGORIES.map((category) => ({
            value: category,
            label: t(`journal.absences.categories.${category}`),
          })),
        ],
        matches: (row, value) => (row.reason?.category ?? 'none') === value,
      },
    ];
  }, [t, all, data?.days]);

  const shown: 'missing' | 'all' = search.f?.category === 'none' ? 'missing' : 'all';

  return (
    <div className="grid gap-4" data-reasons-tab="true">
      {data !== undefined && (
        <div className="flex flex-wrap items-end gap-3">
          {data.quarters.length > 0 && (
            <div className="w-full sm:w-[300px]">
              <SelectField
                label={t('journal.classAttendance.reasons.quarter')}
                labelHidden
                value={data.quarterId ?? ''}
                options={data.quarters.map((one) => ({
                  value: one.id,
                  label: quarterLabel(one),
                }))}
                onChange={(event) => {
                  onSearchChange({ ...keep, quarter: event.target.value }, 'push');
                }}
              />
            </div>
          )}
          <Segmented
            className="sm:ml-auto"
            label={t('journal.classAttendance.reasons.show')}
            value={shown}
            options={[
              {
                value: 'missing',
                label: t('journal.classAttendance.reasons.missing', { count: missing }),
              },
              {
                value: 'all',
                label: t('journal.classAttendance.reasons.all', { count: data.days.length }),
              },
            ]}
            onChange={(value) => {
              const f = { ...search.f };
              if (value === 'missing') f.category = MISSING_FILTER.category;
              else delete f.category;
              onSearchChange({
                ...keep,
                ...(search.q === undefined ? {} : { q: search.q }),
                ...(search.sort === undefined ? {} : { sort: search.sort }),
                ...(Object.keys(f).length === 0 ? {} : { f }),
              });
            }}
          />
        </div>
      )}
      <ListPage
        // The classes are a filter the server answers: behind the list's Filters button (owner,
        // 4 December 2026); the quarter says what the list is of and stays above it.
        pageFilters={
          data !== undefined
            ? {
                inUse: search.class === undefined ? 0 : 1,
                content: (
                  <div className="w-48">
                    <SelectField
                      label={t('journal.absences.classes')}
                      value={data.classId ?? ''}
                      options={[
                        ...(offerAll
                          ? [{ value: '', label: t('journal.absences.allClasses') }]
                          : []),
                        ...data.classes.map((one) => ({ value: one.id, label: one.name })),
                      ]}
                      onChange={(event) => {
                        const chosen = event.target.value;
                        const next: ReasonsSearch = {
                          ...(search.quarter === undefined ? {} : { quarter: search.quarter }),
                          ...(search.f === undefined ? {} : { f: search.f }),
                        };
                        onSearchChange(chosen === '' ? next : { ...next, class: chosen }, 'push');
                      }}
                    />
                  </div>
                ),
              }
            : undefined
        }
        listId="class-attendance-reasons"
        caption={t('journal.absences.caption')}
        rows={rows}
        error={list.error ?? undefined}
        onRetry={() => {
          void list.refetch();
        }}
        rowId={rowIdOf}
        rowName={(row) => `${studentName(row)} · ${schoolDateText(row.date, language)}`}
        columns={columns}
        filters={filters}
        search={search}
        onSearchChange={(next, how) => {
          onSearchChange({ ...keep, ...next }, how);
        }}
        empty={
          data !== undefined && data.classId === null && data.classes.length === 0
            ? { title: t('journal.absences.noClass'), text: t('journal.absences.empty') }
            : shown === 'missing'
              ? {
                  title: t('journal.classAttendance.reasons.noneMissingTitle'),
                  text: t('journal.classAttendance.reasons.noneMissing'),
                }
              : { title: t('journal.absences.emptyTitle'), text: t('journal.absences.empty') }
        }
        panel={(row) => <ReasonPanel key={rowIdOf(row)} day={row} columns={columns} />}
      />
      {open !== null && (
        <LoadedDayCard
          classId={open.day.class.id}
          date={open.day.date}
          studentId={open.day.student.id}
          anchor={open.anchor}
          onClose={close}
        />
      )}
    </div>
  );
}

/** "2-chorak · 9-noyabr – 26-dekabr" of a quarter. */
export function useQuarterText(): (quarter: StudentAbsences['quarters'][number]) => string {
  const { t, i18n } = useTranslation();
  return (quarter) =>
    t('journal.classAttendance.reasons.quarterOption', {
      number: quarter.number,
      from: schoolDateText(quarter.start, i18n.language, false),
      to: schoolDateText(quarter.end, i18n.language, false),
    });
}

/** A student's day in the side panel: its lines, and the reason set or cleared (decision 8). */
function ReasonPanel({
  day,
  columns,
}: {
  day: StudentAbsenceDay;
  columns: readonly Column<StudentAbsenceDay>[];
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const panel = usePanelEditing();
  const save = useMutation({
    mutationFn: (record: AbsenceReasonRecord) => setAbsenceReason(day.student.id, day.date, record),
    onSuccess: () => invalidateJournal(queryClient),
  });
  const reason = day.reason;
  const set = reason !== null && reason.category !== null;

  const askClear = async () => {
    if (
      await confirm({
        title: t('journal.absences.clearTitle'),
        text: t('journal.absences.clearText'),
        names: [studentName(day)],
        action: t('journal.absences.clear'),
        destructive: true,
      })
    ) {
      save.mutate({ category: null, note: '' });
    }
  };

  return (
    <div className="grid gap-6">
      {day.canEdit && panel.editing === 'reason' ? (
        <ReasonForm
          reason={day.reason}
          onSave={async (record) => {
            await save.mutateAsync(record);
            panel.stop({ saved: true, key: 'reason' });
          }}
          onCancel={() => {
            panel.stop();
          }}
        />
      ) : (
        <dl className="grid gap-3">
          {columns
            .filter((column) => column.key !== 'write')
            .map((column) => (
              <div key={column.key} className="grid gap-0.5">
                <dt className="text-sm text-muted-foreground">{column.header}</dt>
                <dd>{column.cell(day)}</dd>
              </div>
            ))}
        </dl>
      )}
      {set && panel.editing === null && (
        <p className="text-sm text-muted-foreground" data-reason-changed="true">
          {t('journal.absences.changedBy', {
            name: accountText(reason.changedBy, '—'),
            date: schoolDateText(reason.changedAt.slice(0, 10), i18n.language),
          })}
        </p>
      )}
      {set && panel.editing === null && <ReasonFile day={day} />}
      {day.canEdit && panel.editing === null && (
        <PanelActions
          primary={
            <Button
              {...panel.opener('reason')}
              onClick={() => {
                panel.start('reason');
              }}
            >
              {t('journal.absences.setReason')}
            </Button>
          }
          danger={
            set && (
              <Button
                variant="destructive"
                disabled={save.isPending}
                onClick={() => {
                  void askClear();
                }}
              >
                {t('journal.absences.clear')}
              </Button>
            )
          }
          error={save.error}
          saved={panel.saved}
        />
      )}
    </div>
  );
}

/**
 * The file of a reason (task 8.5; From 6.3, decision 10, Look first): a
 * medical certificate, for example. The Tutor of the class and the Academic
 * Vice Principal attach and remove it; every opening is logged on the server.
 */
function ReasonFile({ day }: { day: StudentAbsenceDay }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const file = day.reason?.file ?? null;
  const upload = useMutation({
    mutationFn: (chosen: File) => putAbsenceFile(day.student.id, day.date, chosen),
    onSuccess: () => invalidateJournal(queryClient),
  });
  const download = useMutation({
    mutationFn: () => downloadAbsenceFile(day.student.id, day.date, file?.name ?? 'file'),
  });
  const remove = useMutation({
    mutationFn: async () => {
      const went = await confirm({
        title: t('journal.absences.file.remove'),
        names: [file?.name ?? ''],
        action: t('journal.absences.file.remove'),
        destructive: true,
      });
      if (went) await removeAbsenceFile(day.student.id, day.date);
    },
    onSuccess: () => invalidateJournal(queryClient),
  });
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {file !== null && (
          <Button
            variant="ghost"
            disabled={download.isPending}
            onClick={() => {
              download.mutate();
            }}
          >
            {t('journal.absences.file.open', { name: file.name })}
          </Button>
        )}
        {day.canEdit && (
          <>
            <input
              ref={input}
              type="file"
              className="hidden"
              accept={EXEMPTION_FILE_TYPES.join(',')}
              aria-label={t('journal.absences.file.attach')}
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                if (chosen !== undefined) upload.mutate(chosen);
                event.target.value = '';
              }}
            />
            <Button
              variant="secondary"
              disabled={upload.isPending}
              onClick={() => {
                input.current?.click();
              }}
            >
              {t('journal.absences.file.attach')}
            </Button>
            {file !== null && (
              <Button
                variant="ghost"
                disabled={remove.isPending}
                onClick={() => {
                  remove.mutate();
                }}
              >
                {t('journal.absences.file.remove')}
              </Button>
            )}
          </>
        )}
      </div>
      <FailureAlert error={upload.error ?? download.error ?? remove.error} />
    </div>
  );
}
