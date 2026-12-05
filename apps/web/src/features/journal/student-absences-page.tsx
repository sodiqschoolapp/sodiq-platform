import {
  EXEMPTION_FILE_TYPES,
  ABSENCE_CATEGORIES,
  absenceReasonRecordSchema,
  listName,
  timeText,
  type AbsenceReasonRecord,
  type StudentAbsenceDay,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { DateField, SelectField, TextAreaField } from '@/components/field';
import { RecordForm } from '@/components/form/record-form';
import { useRecordForm } from '@/components/form/use-record-form';
import { ListPage } from '@/components/list/list-page';
import {
  listSearch,
  type Column,
  type Filter,
  type ListSearch,
} from '@/components/list/list-state';
import { PanelActions } from '@/components/list/panel-actions';
import { usePanelEditing } from '@/components/list/use-panel-editing';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { useView } from '@/features/access/use-view';
import { accountText } from '@/features/people/cell-lines';
import { schoolDateText } from '@/lib/dates';
import { downloadAbsenceFile, putAbsenceFile, removeAbsenceFile } from './exemptions-api';
import { invalidateJournal, setAbsenceReason, studentAbsencesQuery } from './journal-api';

/** The address of the page: the class and the days, as the server reads them, and the list's own. */
export type StudentAbsencesSearch = ListSearch & { class?: string; from?: string; to?: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** `validateSearch` of the page. */
export function studentAbsencesSearch(search: Record<string, unknown>): StudentAbsencesSearch {
  const result: StudentAbsencesSearch = listSearch(search);
  for (const key of ['from', 'to'] as const) {
    const value = search[key];
    if (typeof value === 'string' && DATE.test(value)) result[key] = value;
  }
  if (typeof search.class === 'string' && UUID.test(search.class)) result.class = search.class;
  return result;
}

const rowIdOf = (row: StudentAbsenceDay) => `${row.student.id}/${row.date}`;

const studentName = (row: StudentAbsenceDay) =>
  listName({ firstName: row.student.firstName, lastName: row.student.lastName });

/** Sorts classes by grade, then name: 5 before 10 (task 11.49). */
const classOrder = (row: StudentAbsenceDay) =>
  `${String(row.class.grade).padStart(2, '0')} ${row.class.name}`;

/**
 * Student absences (task 6.3, pull request #211; `edge/journal`, "A Tutor
 * records why a student was absent": "The reason is its own record per
 * student and date: a category ..., a text"; decisions 6 to 9 and 13): the
 * days of a class with a 0 or 3, or a reason, over at most 31 days (task
 * 11.49: of every class the reader may read at once, All classes, with the
 * class of each day), and in
 * the side panel the reason, set or cleared by the class Tutor, the
 * Academic Vice Principal and the Super Admin. The server decides what each
 * row may change (`canEdit`).
 */
export function StudentAbsencesPage(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const navigate = useNavigate();
  const search: StudentAbsencesSearch = useSearch({ from: '/app/journal/student-absences' });
  const { branchId } = useView();
  const query = {
    ...(search.class === undefined ? {} : { classId: search.class }),
    ...(search.from === undefined || search.to === undefined
      ? {}
      : { from: search.from, to: search.to }),
  };
  const list = useQuery(studentAbsencesQuery(branchId, query));
  const data = list.data;
  // All classes (task 11.49): the answer names no class. A reader the server gave its one
  // class (a Tutor of one class, no class asked) is not offered All classes.
  const all = data !== undefined && data.classId === null && data.classes.length > 0;
  const offerAll = !(search.class === undefined && data?.classId != null);

  const go = (next: StudentAbsencesSearch, how: 'push' | 'replace' = 'replace') => {
    void navigate({
      to: '/journal/student-absences',
      search: next,
      replace: how === 'replace',
      resetScroll: false,
    });
  };
  const keep = {
    ...(search.class === undefined ? {} : { class: search.class }),
    ...(search.from === undefined ? {} : { from: search.from }),
    ...(search.to === undefined ? {} : { to: search.to }),
  };

  const columns = useMemo((): Column<StudentAbsenceDay>[] => {
    const subject = (names: { uz: string; ru: string; en: string }) =>
      language === 'ru' ? names.ru : language === 'en' ? names.en : names.uz;
    return [
      {
        key: 'date',
        header: t('journal.absences.date'),
        cell: (row) => schoolDateText(row.date, language),
        sortValue: (row) => row.date,
      },
      {
        key: 'student',
        header: t('journal.absences.student'),
        cell: studentName,
        sortValue: studentName,
        searchText: (row) => `${studentName(row)} ${row.student.uid}`,
        opens: true,
        fixed: true,
      },
      ...(all
        ? [
            {
              key: 'class',
              header: t('journal.absences.class'),
              cell: (row: StudentAbsenceDay) => row.class.name,
              sortValue: classOrder,
              searchText: (row: StudentAbsenceDay) => row.class.name,
            },
          ]
        : []),
      {
        key: 'lessons',
        header: t('journal.absences.lessons'),
        cell: (row) =>
          row.lessons
            // The mark's word, not its code: Kelmadi (0) or Kirmadi (3) (owner, 4 December 2026:
            // "how can I know what type of absence are these?").
            .map(
              (one) =>
                `${timeText(one.start)} ${subject(one.subject)} (${t(
                  one.mark === 0
                    ? 'journal.lessonMode.marks.absent'
                    : 'journal.lessonMode.marks.skipped',
                )})`,
            )
            .join(', '),
      },
      {
        key: 'earlier',
        header: t('journal.absences.atSchoolEarlier'),
        cell: (row) => (row.presentEarlier ? t('journal.absences.atSchoolEarlier') : ''),
        sortValue: (row) => (row.presentEarlier ? 0 : 1),
      },
      {
        key: 'category',
        header: t('journal.absences.category'),
        cell: (row) =>
          row.reason?.category == null
            ? t('journal.absences.none')
            : t(`journal.absences.categories.${row.reason.category}`),
        sortValue: (row) => row.reason?.category ?? '',
      },
      {
        key: 'note',
        header: t('journal.absences.note'),
        cell: (row) => row.reason?.note ?? '',
        searchText: (row) => row.reason?.note ?? '',
      },
    ];
  }, [t, language, all]);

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

  return (
    <>
      <PageHeader
        title={t('journal.absences.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('journal.page.title'), to: '/journal' },
        ]}
      />
      <div className="grid gap-4">
        {data !== undefined && (
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-44">
              <DateField
                label={t('journal.absences.from')}
                value={data.from}
                onChange={(event) => {
                  if (DATE.test(event.target.value)) {
                    go({ ...keep, from: event.target.value, to: search.to ?? data.to });
                  }
                }}
              />
            </div>
            <div className="w-44">
              <DateField
                label={t('journal.absences.to')}
                value={data.to}
                onChange={(event) => {
                  if (DATE.test(event.target.value)) {
                    go({ ...keep, from: search.from ?? data.from, to: event.target.value });
                  }
                }}
              />
            </div>
          </div>
        )}
        <ListPage
          // The classes are a filter the server answers: behind the list's Filters button (owner, 4 December 2026).
          pageFilters={
            data !== undefined
              ? {
                  inUse: search.class === undefined ? 0 : 1,
                  content: (
                    <>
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
                            const rest = { ...keep };
                            delete rest.class;
                            go(chosen === '' ? rest : { ...rest, class: chosen }, 'push');
                          }}
                        />
                      </div>
                    </>
                  ),
                }
              : undefined
          }
          listId="student-absences"
          caption={t('journal.absences.caption')}
          rows={data?.days}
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
            go({ ...keep, ...next }, how);
          }}
          empty={
            data !== undefined && data.classId === null && data.classes.length === 0
              ? { title: t('journal.absences.noClass'), text: t('journal.absences.empty') }
              : { title: t('journal.absences.emptyTitle'), text: t('journal.absences.empty') }
          }
          panel={(row) => <ReasonPanel key={rowIdOf(row)} day={row} columns={columns} />}
        />
      </div>
    </>
  );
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
          day={day}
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
          {columns.map((column) => (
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

function ReasonForm({
  day,
  onSave,
  onCancel,
}: {
  day: StudentAbsenceDay;
  onSave: (record: AbsenceReasonRecord) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const form = useRecordForm({
    // A reason is set here with a category; clearing is its own action.
    schema: absenceReasonRecordSchema.refine((record) => record.category !== null, {
      path: ['category'],
    }),
    initial: { category: day.reason?.category ?? '', note: day.reason?.note ?? '' },
    read: (typed) => ({
      category: ABSENCE_CATEGORIES.find((category) => category === typed.category) ?? null,
      note: typed.note,
    }),
    message: (field) => (field === 'category' ? t('journal.absences.noCategory') : undefined),
    // The refine above makes the category required here; zod reports it as a
    // custom issue, so the red asterisk is told (task 11.18, decision 2).
    requiredWhen: { category: () => true },
    save: onSave,
  });
  return (
    <RecordForm form={form} label={t('journal.absences.setReason')} onCancel={onCancel}>
      <SelectField
        label={t('journal.absences.category')}
        options={[
          { value: '', label: t('journal.absences.noCategory') },
          ...ABSENCE_CATEGORIES.map((category) => ({
            value: category,
            label: t(`journal.absences.categories.${category}`),
          })),
        ]}
        {...form.bind('category')}
      />
      <TextAreaField label={t('journal.absences.note')} rows={3} {...form.bind('note')} />
    </RecordForm>
  );
}
