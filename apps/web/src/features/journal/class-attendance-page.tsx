import type { ClassAttendance, ClassAttendanceStudent } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DateField, SelectField } from '@/components/field';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CalendarMonthIcon,
  DescriptionIcon,
  EventBusyIcon,
} from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink } from '@/components/page-links';
import { EmptyState, ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PANEL } from '@/components/ui/control';
import { useMayView, useView } from '@/features/access/use-view';
import {
  DayCard,
  cellText,
  cellTint,
  columnTime,
  languageOf,
  opensReason,
  useColumnName,
  useReadAgainOnActivity,
  soatOf,
  studentNameOf,
  useCellWord,
} from './class-attendance-card';
import { classAttendanceQuery } from './journal-api';

/** The address of the page: the class and the date the server reads. */
export interface ClassAttendanceSearch {
  class?: string;
  date?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** `validateSearch` of the page. */
export function classAttendanceSearch(search: Record<string, unknown>): ClassAttendanceSearch {
  const result: ClassAttendanceSearch = {};
  if (typeof search.class === 'string' && UUID.test(search.class)) result.class = search.class;
  if (typeof search.date === 'string' && DATE.test(search.date)) result.date = search.date;
  return result;
}

const DAY_MS = 86_400_000;

const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * Class attendance (task 11.50; the proposed `07` text, Class attendance; frame A of the design
 * canvas "Tutor pages: class attendance and home"): a class and a date, the class's students in
 * rows and its lessons of the day in columns by soat, each cell the mark as the journal draws it;
 * a 0 or 3 opens the day's card. The server decides the classes, the cells and the rights.
 */
export function ClassAttendancePage(): React.JSX.Element {
  const { t } = useTranslation();
  const { branchId } = useView();
  const search = useSearch({ from: '/app/journal/class-attendance' });
  const navigate = useNavigate();
  const readsReasons = useMayView('absence_reasons');
  const query = useQuery(
    classAttendanceQuery(branchId, {
      ...(search.class === undefined ? {} : { classId: search.class }),
      ...(search.date === undefined ? {} : { date: search.date }),
    }),
  );
  const data = query.data;
  // An exemption given during the day reaches the cells: read again on activity while it is today.
  const readAgain = useCallback(() => {
    void query.refetch();
  }, [query]);
  useReadAgainOnActivity(data !== undefined && data.date === data.today, readAgain);

  const go = (next: ClassAttendanceSearch) => {
    void navigate({
      to: '/journal/class-attendance',
      search: next,
      replace: true,
      resetScroll: false,
    });
  };
  // Today is sent as no date, so the page reads again while it shows today.
  const dateTo = (date: string) => {
    go({
      ...(search.class === undefined ? {} : { class: search.class }),
      ...(data !== undefined && date === data.today ? {} : { date }),
    });
  };

  return (
    <section>
      <PageHeader
        title={t('journal.classAttendance.title')}
        breadcrumbs={[{ label: t('home.title'), to: '/' }]}
        {...(data?.className === null || data === undefined
          ? {}
          : {
              fact: t('journal.classAttendance.students', {
                class: data.className,
                count: data.students.length,
              }),
            })}
        related={
          <>
            {readsReasons && (
              <PageLink to="/journal/student-absences" icon={EventBusyIcon}>
                {t('journal.classAttendance.related.absences')}
              </PageLink>
            )}
            {/* The class's timetable of the day, which every reader of the page may open. */}
            {data?.classId !== null && data !== undefined && (
              <PageLink
                to="/timetable/views"
                search={{ kind: 'class', id: data.classId, date: data.date, span: 'day' }}
                icon={CalendarMonthIcon}
              >
                {t('journal.classAttendance.related.timetable', { class: data.className ?? '' })}
              </PageLink>
            )}
          </>
        }
      />
      {query.isError ? (
        <div className={PANEL}>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : data === undefined ? (
        <LoadingOutline />
      ) : data.classes.length === 0 ? (
        <div className={PANEL}>
          <EmptyState
            title={t('journal.classAttendance.title')}
            text={t('journal.classAttendance.noClasses')}
          />
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <div className="flex flex-wrap items-end gap-3" data-class-attendance-controls="true">
            <div className="w-full sm:w-56">
              <SelectField
                label={t('journal.classAttendance.class')}
                value={data.classId ?? ''}
                options={data.classes.map((one) => ({ value: one.id, label: one.name }))}
                onChange={(event) => {
                  go({
                    class: event.target.value,
                    ...(search.date === undefined ? {} : { date: search.date }),
                  });
                }}
              />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Button
                variant="secondary"
                size="icon"
                aria-label={t('journal.classAttendance.previousDay')}
                onClick={() => {
                  dateTo(addDays(data.date, -1));
                }}
              >
                <ChevronLeftIcon />
              </Button>
              <div className="w-40">
                <DateField
                  label={t('journal.classAttendance.date')}
                  value={data.date}
                  onChange={(event) => {
                    if (DATE.test(event.target.value)) dateTo(event.target.value);
                  }}
                />
              </div>
              <Button
                variant="secondary"
                size="icon"
                aria-label={t('journal.classAttendance.nextDay')}
                onClick={() => {
                  dateTo(addDays(data.date, 1));
                }}
              >
                <ChevronRightIcon />
              </Button>
              <Button
                variant="secondary"
                disabled={data.date === data.today}
                onClick={() => {
                  dateTo(data.today);
                }}
              >
                {t('journal.classAttendance.today')}
              </Button>
            </div>
          </div>
          <AttendanceGrid answer={data} />
        </div>
      )}
    </section>
  );
}

/** The grid of frame A, in a white panel that scrolls sideways inside itself. */
function AttendanceGrid({ answer }: { answer: ClassAttendance }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const word = useCellWord();
  const columnName = useColumnName();
  const [open, setOpen] = useState<{ student: string; anchor: HTMLElement } | null>(null);
  const close = useCallback(() => {
    setOpen(null);
  }, []);

  if (answer.students.length === 0) {
    return (
      <div className={PANEL}>
        <EmptyState
          title={t('journal.classAttendance.title')}
          text={t('journal.classAttendance.noStudents')}
        />
      </div>
    );
  }
  const reasonText = (student: ClassAttendanceStudent) =>
    student.reason === null || student.reason.category === null
      ? null
      : t(`journal.absences.categories.${student.reason.category}`);
  const openStudent = answer.students.find((one) => one.id === open?.student);

  return (
    <div className={`${PANEL} p-0`}>
      {answer.columns.length === 0 && (
        <p className="px-6 pt-4 text-sm text-muted-foreground">
          {t('journal.classAttendance.noLessons')}
        </p>
      )}
      <div className="overflow-x-auto" data-class-attendance-grid="true">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-muted align-top">
              <th scope="col" className="sticky left-0 z-10 bg-muted px-3 py-2 text-left">
                {t('journal.classAttendance.number')}
              </th>
              <th scope="col" className="sticky left-10 z-10 min-w-44 bg-muted px-3 py-2 text-left">
                {t('journal.classAttendance.student')}
              </th>
              {answer.columns.map((column, index) => {
                const groups = column.lessons.filter((one) => one.group !== null).length;
                const first = column.lessons[0];
                return (
                  <th
                    key={column.start}
                    scope="col"
                    data-column-soat={soatOf(column, index)}
                    className={`min-w-28 px-3 py-2 text-left font-semibold ${column.now ? 'bg-accent' : ''}`}
                  >
                    <div>
                      {column.now
                        ? t('journal.classAttendance.withNow', { name: columnName(column) })
                        : columnName(column)}
                    </div>
                    <div className="font-normal text-muted-foreground">{columnTime(column)}</div>
                    <div className="font-normal">{first?.subject[language] ?? ''}</div>
                    <div className="font-normal text-muted-foreground">
                      {groups > 1
                        ? t('journal.classAttendance.groups', { count: groups })
                        : (first?.group ?? first?.teacher ?? '')}
                    </div>
                  </th>
                );
              })}
              <th scope="col" className="px-3 py-2 text-left">
                {t('journal.classAttendance.day')}
              </th>
              <th scope="col" className="min-w-40 px-3 py-2 text-left">
                {t('journal.classAttendance.reason')}
              </th>
            </tr>
          </thead>
          <tbody>
            {answer.students.map((student) => {
              const problem = student.covers.length > 0;
              const reason = reasonText(student);
              return (
                <tr key={student.id} className="border-t border-border" data-student={student.id}>
                  <td className="sticky left-0 z-10 bg-card px-3 py-2 tabular-nums">
                    {student.number}
                  </td>
                  <th
                    scope="row"
                    className="sticky left-10 z-10 bg-card px-3 py-2 text-left font-semibold"
                  >
                    {studentNameOf(student)}
                  </th>
                  {answer.columns.map((column, index) => {
                    const cell = student.cells[index] ?? { kind: 'none' as const };
                    const text = cellText(cell);
                    const group =
                      cell.kind === 'none' || column.lessons.length < 2
                        ? null
                        : (column.lessons.find((one) => one.id === cell.lessonId)?.group ?? null);
                    const label = t('journal.classAttendance.cellLabel', {
                      name: studentNameOf(student),
                      lesson: columnName(column),
                      word: word(cell),
                      reason:
                        reason === null
                          ? t('journal.classAttendance.reasonMissing')
                          : t('journal.classAttendance.reasonGiven', { category: reason }),
                    });
                    return (
                      <td
                        key={column.start}
                        className={`px-3 py-2 ${column.now ? 'bg-accent/40' : ''}`}
                        data-cell={cell.kind}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {opensReason(cell) ? (
                            <button
                              type="button"
                              aria-label={label}
                              aria-haspopup="dialog"
                              aria-expanded={open?.student === student.id}
                              data-opens-day="true"
                              data-has-reason={reason !== null ? 'true' : undefined}
                              className={`inline-flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-md px-1.5 font-semibold ${cellTint(cell)} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
                              onClick={(event) => {
                                setOpen({ student: student.id, anchor: event.currentTarget });
                              }}
                            >
                              {text}
                              {reason !== null && (
                                <DescriptionIcon className="size-3.5" aria-hidden="true" />
                              )}
                            </button>
                          ) : text === '' ? null : (
                            <span
                              className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 ${cellTint(cell)}`}
                              title={word(cell)}
                            >
                              {text}
                            </span>
                          )}
                          {group !== null && (
                            <span className="text-xs text-muted-foreground">{group}</span>
                          )}
                        </span>
                      </td>
                    );
                  })}
                  <td
                    className={`px-3 py-2 tabular-nums ${problem ? 'font-semibold text-destructive' : ''}`}
                    data-day="true"
                  >
                    {student.day.marked === 0
                      ? null
                      : t('journal.classAttendance.dayValue', {
                          attended: student.day.attended,
                          marked: student.day.marked,
                        })}
                  </td>
                  <td className="px-3 py-2" data-reason="true">
                    {reason !== null ? (
                      <span className="text-muted-foreground">{reason}</span>
                    ) : problem ? (
                      <span className="font-semibold text-warning">
                        {t('journal.classAttendance.noReason')}
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-border bg-muted">
              <th
                scope="row"
                colSpan={2}
                className="sticky left-0 z-10 bg-muted px-3 py-2 text-left"
              >
                {t('journal.classAttendance.total')}
              </th>
              {answer.columns.map((column) => (
                <td key={column.start} className="px-3 py-2" data-footer="true">
                  {column.state === 'not_started' ? (
                    <span className="text-muted-foreground">
                      {t('journal.classAttendance.notStarted')}
                    </span>
                  ) : column.state === 'not_held' ? (
                    <span className="text-muted-foreground">
                      {t('journal.classAttendance.notHeld')}
                    </span>
                  ) : (
                    <span className="grid">
                      {column.figure !== null && column.figure.marked > 0 && (
                        <span>
                          {t('journal.classAttendance.came', {
                            attended: column.figure.attended,
                            marked: column.figure.marked,
                          })}
                        </span>
                      )}
                      {column.notEntered.length > 0 && (
                        <span className="font-semibold text-warning">
                          {t('journal.classAttendance.notEntered')}
                        </span>
                      )}
                    </span>
                  )}
                </td>
              ))}
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
      <Legend />
      {open !== null && openStudent !== undefined && (
        <DayCard answer={answer} student={openStudent} anchor={open.anchor} onClose={close} />
      )}
    </div>
  );
}

/** The legend under the grid (frame A). */
function Legend() {
  const { t } = useTranslation();
  const items: [string, string, string][] = [
    ['1', '', t('journal.classAttendance.legend.present')],
    ['2', 'bg-warning-bg text-warning', t('journal.classAttendance.legend.late')],
    ['0', 'bg-destructive-bg text-destructive', t('journal.classAttendance.legend.absent')],
    ['3', 'bg-destructive-bg text-destructive', t('journal.classAttendance.legend.skipped')],
    ['4 5', 'bg-muted text-muted-foreground', t('journal.classAttendance.legend.exempt')],
    ['–', 'text-muted-foreground', t('journal.classAttendance.legend.notEntered')],
  ];
  return (
    <div className="grid gap-2 border-t border-border px-6 py-4 text-sm" data-legend="true">
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {items.map(([mark, tint, text]) => (
          <li key={mark} className="inline-flex items-center gap-1.5">
            <span
              className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 font-semibold ${tint}`}
            >
              {mark}
            </span>
            {text}
          </li>
        ))}
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-6 items-center gap-0.5 rounded-md bg-destructive-bg px-1.5 font-semibold text-destructive">
            0
            <DescriptionIcon className="size-3.5" aria-hidden="true" />
          </span>
          {t('journal.classAttendance.legend.reasonGiven')}
        </li>
      </ul>
      <p className="text-muted-foreground">{t('journal.classAttendance.legend.day')}</p>
    </div>
  );
}
