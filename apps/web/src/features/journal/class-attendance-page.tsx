import {
  listName,
  PERMISSIONS,
  permits,
  type ClassAttendance,
  type ClassAttendanceCell,
  type ClassAttendanceColumn,
  type ClassAttendanceStudent,
  type ClassAttendanceWeek,
} from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from '@tanstack/react-router';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CalendarMonthIcon,
  DescriptionIcon,
} from '@/components/icons';
import { listSearch, type ListSearch } from '@/components/list/list-state';
import { PageHeader } from '@/components/page-header';
import { PageLink } from '@/components/page-links';
import { EmptyState, ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { PANEL } from '@/components/ui/control';
import { DateField, SelectField } from '@/components/field';
import { useView } from '@/features/access/use-view';
import { SubjectSwatch } from '@/features/setup/subject-colour';
import { schoolDateText, weekdayName } from '@/lib/dates';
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
  useShortWord,
  nameColumnWidth,
  shortGroup,
} from './class-attendance-card';
import { weekdayOf } from './journal-grid';
import { MISSING_FILTER, ReasonsTab } from './class-attendance-reasons';
import { WeekGrid } from './class-attendance-week';
import { classAttendanceQuery } from './journal-api';

/** The address of the page: the class and the date the server reads. */
export type ClassAttendanceSearch = ListSearch & {
  class?: string;
  date?: string;
  /** Task 11.52: the week of the date; the day when absent. */
  view?: 'week';
  /** Task 11.52: the Sabablar tab; Davomat when absent. */
  tab?: 'reasons';
  /** Task 11.52: the Sabablar tab's quarter; the current one when absent. */
  quarter?: string;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** `validateSearch` of the page. */
export function classAttendanceSearch(search: Record<string, unknown>): ClassAttendanceSearch {
  // The list's own fields (search, sort, filters, the row open) are the Sabablar tab's.
  const result: ClassAttendanceSearch = listSearch(search);
  if (typeof search.class === 'string' && UUID.test(search.class)) result.class = search.class;
  if (typeof search.date === 'string' && DATE.test(search.date)) result.date = search.date;
  if (search.view === 'week') result.view = 'week';
  if (search.tab === 'reasons') result.tab = 'reasons';
  if (typeof search.quarter === 'string' && UUID.test(search.quarter))
    result.quarter = search.quarter;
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
  const weekText = useWeekText();
  const weekView = search.view === 'week';
  const reasonsTab = search.tab === 'reasons';
  const dayQuery = classAttendanceQuery(branchId, {
    ...(search.class === undefined ? {} : { classId: search.class }),
    ...(search.date === undefined ? {} : { date: search.date }),
    ...(weekView ? { span: 'week' as const } : {}),
  });
  // The Sabablar tab reads its own list; the day rests meanwhile.
  const query = useQuery({ ...dayQuery, enabled: dayQuery.enabled !== false && !reasonsTab });
  const data = query.data;
  const week = weekView ? data?.week : undefined;
  // Today is in the answer: the day of today, or the week that holds it.
  const holdsToday =
    data !== undefined &&
    (week === undefined
      ? data.date === data.today
      : week.from <= data.today && data.today <= week.to);
  // An exemption given during the day reaches the cells: read again on activity while it is today.
  const readAgain = useCallback(() => {
    void query.refetch();
  }, [query]);
  useReadAgainOnActivity(holdsToday, readAgain);

  // Task 11.51 (the design file, Header): " · tyutor: <name>" for a reader who is not the class's
  // Tutor; the words of 11.47 (Class teacher for grades 0–4, "acting" while one acts).
  const headerFact = (answer: ClassAttendance): string => {
    const fact = t('journal.classAttendance.students', {
      class: answer.className ?? '',
      count: answer.week?.students.length ?? answer.students.length,
    });
    if (answer.readerIsTutor) return fact;
    const post = answer.grade !== null && answer.grade <= 4 ? 'classTeacher' : 'tutor';
    const tutor =
      answer.tutor === null
        ? t(`journal.classAttendance.tutorWords.none_${post}`)
        : t('journal.classAttendance.tutorNamed', {
            word: t(
              `journal.classAttendance.tutorWords.${answer.tutor.kind === 'acting' ? `acting_${post}` : post}` as 'journal.classAttendance.tutorWords.tutor',
            ),
            name: listName({ firstName: answer.tutor.firstName, lastName: answer.tutor.lastName }),
          });
    return t('journal.classAttendance.withTutor', { fact, tutor });
  };

  const go = (next: ClassAttendanceSearch) => {
    void navigate({
      to: '/journal/class-attendance',
      search: {
        ...next,
        ...(weekView && next.view === undefined ? { view: 'week' as const } : {}),
      },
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
        {...(reasonsTab || data?.className === null || data === undefined
          ? {}
          : { fact: headerFact(data) })}
        related={
          <>
            {/* The class's timetable of the day, which every reader of the page may open. */}
            {!reasonsTab && data?.classId !== null && data !== undefined && (
              <PageLink
                to="/timetable/views"
                search={{
                  kind: 'class',
                  id: data.classId,
                  date: data.date,
                  span: weekView ? 'week' : 'day',
                }}
                icon={CalendarMonthIcon}
              >
                {t('journal.classAttendance.related.timetable', { class: data.className ?? '' })}
              </PageLink>
            )}
          </>
        }
      />
      <PageTabs
        reasons={reasonsTab}
        onChoose={(reasons) => {
          void navigate({
            to: '/journal/class-attendance',
            search: {
              ...(search.class === undefined ? {} : { class: search.class }),
              ...(reasons
                ? { tab: 'reasons' as const, f: { ...MISSING_FILTER } }
                : {
                    ...(search.date === undefined ? {} : { date: search.date }),
                    ...(weekView ? { view: 'week' as const } : {}),
                  }),
            },
          });
        }}
      />
      {reasonsTab ? (
        <ReasonsTab
          search={search}
          onSearchChange={(next, how = 'replace') => {
            void navigate({
              to: '/journal/class-attendance',
              search: { ...next, tab: 'reasons' },
              replace: how === 'replace',
              resetScroll: false,
            });
          }}
        />
      ) : query.isError ? (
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
          <div className="flex flex-wrap items-center gap-3" data-class-attendance-controls="true">
            <div className="w-full sm:w-[180px]">
              <SelectField
                label={t('journal.classAttendance.class')}
                labelHidden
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
            <div className="flex flex-wrap items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                aria-label={
                  week === undefined
                    ? t('journal.classAttendance.previousDay')
                    : t('journal.classAttendance.week.previous')
                }
                onClick={() => {
                  dateTo(addDays(data.date, week === undefined ? -1 : -7));
                }}
              >
                <ChevronLeftIcon />
              </Button>
              <DateChoice
                date={data.date}
                {...(week === undefined ? {} : { shown: weekText(week) })}
                onChange={(date) => {
                  dateTo(date);
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={
                  week === undefined
                    ? t('journal.classAttendance.nextDay')
                    : t('journal.classAttendance.week.next')
                }
                onClick={() => {
                  dateTo(addDays(data.date, week === undefined ? 1 : 7));
                }}
              >
                <ChevronRightIcon />
              </Button>
              <Button
                variant="ghost"
                disabled={holdsToday}
                onClick={() => {
                  dateTo(data.today);
                }}
              >
                {week === undefined
                  ? t('journal.classAttendance.today')
                  : t('journal.classAttendance.week.thisWeek')}
              </Button>
            </div>
            <Segmented
              className="sm:ml-auto"
              label={t('journal.classAttendance.week.view')}
              value={weekView ? 'week' : 'day'}
              options={[
                { value: 'day', label: t('journal.classAttendance.week.day') },
                { value: 'week', label: t('journal.classAttendance.week.week') },
              ]}
              onChange={(value) => {
                void navigate({
                  to: '/journal/class-attendance',
                  search: {
                    ...(search.class === undefined ? {} : { class: search.class }),
                    ...(search.date === undefined ? {} : { date: search.date }),
                    ...(value === 'week' ? { view: 'week' as const } : {}),
                  },
                  replace: true,
                  resetScroll: false,
                });
              }}
            />
          </div>
          {week === undefined ? (
            <>
              <AttendanceGrid answer={data} />
              {data.students.length > 0 && <Legend />}
            </>
          ) : (
            <>
              <WeekGrid answer={data} week={week} />
              {week.students.length > 0 && week.days.length > 0 && <Legend week />}
            </>
          )}
        </div>
      )}
    </section>
  );
}

/** The words of a week in the date field: its first school day to its last ("26-oktabr – 30-oktabr 2026"). */
function useWeekText(): (week: ClassAttendanceWeek) => string {
  const { t, i18n } = useTranslation();
  return (week) => {
    const first = week.days[0]?.date ?? week.from;
    const last = week.days[week.days.length - 1]?.date ?? week.to;
    return t('journal.classAttendance.week.range', {
      from: schoolDateText(first, i18n.language, false),
      to: schoolDateText(last, i18n.language),
    });
  };
}

/**
 * The page's two tabs (task 11.52; the owner, 6 December 2026: "Davomat / Sabablar"), drawn as
 * the tabs of a page's sections (Rooms by floor, task 2.7c-1): words with a navy line under the
 * chosen one; each tab has its own address, so Back and a link work.
 */
function PageTabs({
  reasons,
  onChoose,
}: {
  reasons: boolean;
  onChoose: (reasons: boolean) => void;
}) {
  const { t } = useTranslation();
  const tabs = [
    { key: 'attendance', chosen: !reasons, label: t('journal.classAttendance.tabs.attendance') },
    { key: 'reasons', chosen: reasons, label: t('journal.classAttendance.tabs.reasons') },
  ] as const;
  return (
    <div
      role="tablist"
      aria-label={t('journal.classAttendance.tabs.label')}
      className="mb-4 flex gap-6 border-b border-border whitespace-nowrap"
      data-class-attendance-tabs="true"
    >
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={tab.chosen}
          data-tab={tab.key}
          className={`-mb-px shrink-0 border-b-2 px-1 pb-2 text-[0.9375rem] max-sm:pt-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${tab.chosen ? 'border-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
          onClick={() => {
            if (!tab.chosen) onChoose(tab.key === 'reasons');
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The date of the toolbar (frame A: 220 wide, `calendar_month`, "Dushanba, 7-dekabr 2026"): the
 * weekday and the date in the person's language over the browser's own date input, which opens
 * on a click (decision 10 of pull request #44: no date-picker library).
 */
function DateChoice({
  date,
  shown: given,
  onChange,
}: {
  date: string;
  /** The words shown in place of the date (the week's days, task 11.52). */
  shown?: string;
  onChange: (date: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const shown =
    given ??
    `${weekdayName(i18n.language, weekdayOf(date))}, ${schoolDateText(date, i18n.language)}`;
  return (
    <span
      className={`relative flex h-10 min-w-[220px] items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm max-sm:h-11 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring`}
      data-class-attendance-date="true"
    >
      <CalendarMonthIcon className="size-5 shrink-0" aria-hidden="true" />
      <span className="truncate" aria-hidden="true">
        {shown}
      </span>
      <DateField
        label={t('journal.classAttendance.date')}
        labelHidden
        value={date}
        className="absolute inset-0 h-full cursor-pointer opacity-0"
        onClick={(event) => {
          try {
            event.currentTarget.showPicker();
          } catch {
            // A browser without `showPicker` opens its own way.
          }
        }}
        onChange={(event) => {
          if (DATE.test(event.target.value)) onChange(event.target.value);
        }}
      />
    </span>
  );
}

/** The grid's width: № 40, the name, each soat at least 100, Kun 120; at least 720. */
const gridWidth = (count: number, name: number) => ({
  minWidth: Math.max(720, 160 + name + 100 * count),
});

/**
 * The subjects of a column, each once (task 11.52: "when there are two subjects in one lesson
 * period, only one lesson has colored rectangle"): each is drawn with its own square.
 */
function subjectsOf(column: ClassAttendanceColumn, language: 'uz' | 'ru' | 'en') {
  const seen = new Map<string, ClassAttendanceColumn['lessons'][number]>();
  for (const lesson of column.lessons) {
    const name = lesson.subject[language];
    if (!seen.has(name)) seen.set(name, lesson);
  }
  return [...seen.values()];
}

/** The head cell's caption: the groups, the second subject of a mixed soat, else the teacher. */
function useHeadCaption(): (column: ClassAttendanceColumn) => string {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  return (column) => {
    const [first, ...rest] = column.lessons;
    if (first === undefined) return '';
    if (rest.length === 0) return first.group ?? first.teacher ?? '';
    if (rest.some((one) => one.subject[language] !== first.subject[language])) return '';
    return t('journal.classAttendance.groups', { count: column.lessons.length });
  };
}

/** The grid of frame A, in a white panel that scrolls sideways inside itself. */
function AttendanceGrid({ answer }: { answer: ClassAttendance }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const shortWord = useShortWord();
  const columnName = useColumnName();
  const caption = useHeadCaption();
  const { role } = useView();
  // The name opens the student's record where the chosen role reads students (the server scopes it).
  const opensRecord = role !== null && permits(PERMISSIONS, role, 'students', 'view');
  const [open, setOpen] = useState<{ student: string; anchor: HTMLElement } | null>(null);
  const close = useCallback(() => {
    setOpen(null);
  }, [setOpen]);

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
  const nameWidth = nameColumnWidth(answer.students.map(studentNameOf));
  const nowTint = (column: ClassAttendanceColumn) => (column.now ? 'bg-today' : '');
  // The soat, and the group's full name for a lesson in parallel ("3-soat, 6 English C").
  const lessonName = (column: ClassAttendanceColumn, cell: ClassAttendanceCell) => {
    const group = groupOf(column, cell);
    return group === null ? columnName(column) : `${columnName(column)}, ${group}`;
  };

  return (
    // The frame's panel has no padding: the table fills it (`PANEL` without its `p-6`).
    <div className="rounded-xl bg-card">
      {answer.columns.length === 0 && (
        <p className="px-6 pt-4 text-sm text-muted-foreground">
          {t('journal.classAttendance.noLessons')}
        </p>
      )}
      <div className="overflow-x-auto rounded-xl" data-class-attendance-grid="true">
        <table
          className="w-full table-fixed border-collapse text-left"
          style={gridWidth(answer.columns.length, nameWidth)}
        >
          <colgroup>
            <col className="w-10" />
            <col style={{ width: nameWidth }} />
            {answer.columns.map((column) => (
              <col key={column.start} />
            ))}
            <col className="w-[120px]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-muted align-top text-[0.8125rem]/[1.125rem]">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-muted px-2.5 py-3 font-normal text-muted-foreground"
              >
                {t('journal.classAttendance.number')}
              </th>
              <th scope="col" className="sticky left-10 z-10 bg-muted px-2.5 py-3 font-semibold">
                {t('journal.classAttendance.student')}
              </th>
              {answer.columns.map((column, index) => {
                return (
                  <th
                    scope="col"
                    key={column.start}
                    data-column-soat={soatOf(column, index)}
                    data-column-now={column.now ? 'true' : undefined}
                    className={`border-l border-border p-2.5 font-normal ${column.now ? 'bg-today' : 'bg-muted'}`}
                  >
                    <div className="font-bold">
                      {columnName(column)}
                      {column.now && (
                        <span className="font-semibold">
                          {' '}
                          {t('journal.classAttendance.nowMark')}
                        </span>
                      )}
                    </div>
                    <div className="text-muted-foreground">{columnTime(column)}</div>
                    <div className="mt-1 grid gap-0.5" data-column-subjects="true">
                      {subjectsOf(column, language).map((lesson) => (
                        <div key={lesson.id} className="flex items-center gap-1.5 font-semibold">
                          <SubjectSwatch
                            colour={lesson.colour}
                            className="size-2.5 shrink-0 rounded-[2px]"
                          />
                          {lesson.subject[language]}
                        </div>
                      ))}
                    </div>
                    {caption(column) !== '' && (
                      <div className="text-muted-foreground">{caption(column)}</div>
                    )}
                  </th>
                );
              })}
              <th scope="col" className="border-l border-border px-2.5 py-3 font-semibold">
                {t('journal.classAttendance.day')}
              </th>
            </tr>
          </thead>
          <tbody>
            {answer.students.map((student) => {
              const problem = student.covers.length > 0;
              const reason = reasonText(student);
              const name = studentNameOf(student);
              return (
                <tr
                  key={student.id}
                  className="border-b border-border text-sm"
                  data-student={student.id}
                >
                  <td className="sticky left-0 z-10 bg-card px-2.5 py-2 text-[0.8125rem]/[1.125rem] text-muted-foreground tabular-nums">
                    {student.number}
                  </td>
                  <th
                    scope="row"
                    className="sticky left-10 z-10 truncate bg-card px-2.5 py-2 font-normal"
                    title={name}
                  >
                    {opensRecord ? (
                      <Link
                        to="/people/students"
                        search={{ open: student.id }}
                        className="font-semibold text-link underline-offset-4 hover:underline"
                      >
                        {name}
                      </Link>
                    ) : (
                      <span className="font-semibold">{name}</span>
                    )}
                    {student.exemption !== null && (
                      <span
                        className="block text-xs text-muted-foreground"
                        data-student-exemption={student.exemption}
                      >
                        {student.exemption === 'exempt'
                          ? answer.date === answer.today
                            ? t('journal.classAttendance.exemptToday')
                            : t('journal.classAttendance.exemptOnDay')
                          : t('journal.classAttendance.backToday')}
                      </span>
                    )}
                  </th>
                  {answer.columns.map((column, index) => {
                    const cell = student.cells[index] ?? { kind: 'none' as const };
                    return (
                      <td
                        key={column.start}
                        className={`border-l border-border px-2.5 py-1.5 ${nowTint(column)}`}
                        data-cell={cell.kind}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <CellLabel
                            cell={cell}
                            column={column}
                            className={answer.className}
                            open={
                              open?.student === student.id &&
                              open.anchor.dataset.place === String(index)
                            }
                            place={index}
                            labelValues={{
                              name,
                              lesson: lessonName(column, cell),
                              word: shortWord(cell),
                              reason:
                                reason === null
                                  ? t('journal.classAttendance.reasonMissing')
                                  : t('journal.classAttendance.reasonGiven', { category: reason }),
                            }}
                            title={shortWord(cell)}
                            hasReason={reason !== null}
                            onOpen={(anchor) => {
                              setOpen({ student: student.id, anchor });
                            }}
                          />
                        </span>
                      </td>
                    );
                  })}
                  <td className="border-l border-border px-2.5 py-2" data-day="true">
                    {student.day.marked > 0 && (
                      <div
                        className={`font-semibold tabular-nums ${problem ? 'text-destructive' : ''}`}
                      >
                        {t('journal.classAttendance.dayValue', {
                          attended: student.day.attended,
                          marked: student.day.marked,
                        })}
                      </div>
                    )}
                    {problem && (
                      <div
                        className={`text-xs ${reason === null ? 'font-semibold text-warning' : 'text-muted-foreground'}`}
                        data-reason={reason === null ? 'none' : 'given'}
                      >
                        {reason ?? t('journal.classAttendance.noReason')}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-muted text-[0.8125rem]/[1.125rem] font-semibold">
              <td className="sticky left-0 z-10 bg-muted" />
              <th scope="row" className="sticky left-10 z-10 bg-muted p-2.5">
                {t('journal.classAttendance.total')}
              </th>
              {answer.columns.map((column) => (
                <td
                  key={column.start}
                  className={`border-l border-border p-2.5 ${column.now ? 'bg-today' : ''}`}
                  data-footer="true"
                >
                  <FootText column={column} />
                </td>
              ))}
              <td className="border-l border-border p-2.5 tabular-nums" data-day-total="true">
                {/* The class's day from the server (`dailyAttendance`), never added up here. */}
                {answer.dayFigure !== null &&
                  answer.dayFigure.marked > 0 &&
                  t('journal.classAttendance.dayValue', {
                    attended: answer.dayFigure.attended,
                    marked: answer.dayFigure.marked,
                  })}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {open !== null && openStudent !== undefined && (
        <DayCard answer={answer} student={openStudent} anchor={open.anchor} onClose={close} />
      )}
    </div>
  );
}

/**
 * A cell's label (frame A): the digit on its status tint, 24 high; a 0 or 3 is the button itself,
 * with the 14 px document icon when a reason covers it, and keeps a 2 px navy outline while its
 * card is open; the group of a parallel lesson as a 12 px caption after it.
 */
/** The group of a cell's own lesson in a soat of several lessons; `null` otherwise. */
function groupOf(column: ClassAttendanceColumn, cell: ClassAttendanceCell): string | null {
  if (cell.kind === 'none' || column.lessons.length < 2) return null;
  return column.lessons.find((one) => one.id === cell.lessonId)?.group ?? null;
}

function CellLabel({
  cell,
  column,
  className,
  open,
  place,
  labelValues,
  title,
  hasReason,
  onOpen,
}: {
  cell: ClassAttendanceCell;
  column: ClassAttendanceColumn;
  /** The class's name, left out of the start of a group's name. */
  className: string | null;
  open: boolean;
  place: number;
  /** The words of the button's name: "<name>, <n>-soat: Kelmadi. Sabab: Kasallik". */
  labelValues: { name: string; lesson: string; word: string; reason: string };
  title: string;
  hasReason: boolean;
  onOpen: (anchor: HTMLElement) => void;
}) {
  const { t } = useTranslation();
  const text = cellText(cell);
  const group = groupOf(column, cell);
  return (
    <>
      {opensReason(cell) ? (
        <button
          type="button"
          aria-label={t('journal.classAttendance.cellLabel', labelValues)}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-opens-day="true"
          data-place={place}
          data-open={open ? 'true' : undefined}
          data-has-reason={hasReason ? 'true' : undefined}
          className={`inline-flex h-6 min-w-6 shrink-0 cursor-pointer items-center justify-center gap-[3px] rounded-md px-1.5 text-[0.8125rem] font-semibold ${cellTint(cell)} outline-offset-2 ${open ? 'outline-2 outline-foreground' : 'focus-visible:outline-2 focus-visible:outline-ring'}`}
          onClick={(event) => {
            onOpen(event.currentTarget);
          }}
        >
          {text}
          {hasReason && <DescriptionIcon className="size-3.5" aria-hidden="true" />}
        </button>
      ) : text === '' ? null : (
        <span
          className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1.5 text-[0.8125rem] font-semibold ${cellTint(cell)}`}
          title={title}
        >
          {text}
        </span>
      )}
      {group !== null && (
        <span
          className="min-w-0 truncate text-xs text-muted-foreground"
          title={group}
          data-cell-group="true"
        >
          {shortGroup(group, className)}
        </span>
      )}
    </>
  );
}

/** The foot of a column: attended of marked, "Not entered", "Now" for the lesson now. */
function FootText({ column }: { column: ClassAttendanceColumn }) {
  const { t } = useTranslation();
  if (column.now) return <span>{t('journal.classAttendance.foot.now')}</span>;
  if (column.state === 'not_started') return null;
  if (column.state === 'not_held') {
    return <span className="text-muted-foreground">{t('journal.classAttendance.notHeld')}</span>;
  }
  return (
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
        <span className="text-warning">{t('journal.classAttendance.notEntered')}</span>
      )}
    </span>
  );
}

/** The legend under the panel (frame A), a caption line of labels and words; the week's last line in the week. */
function Legend({ week = false }: { week?: boolean }) {
  const { t } = useTranslation();
  const items: [string, string, string][] = [
    ['1', '', t('journal.classAttendance.legend.present')],
    ['2', 'bg-warning-bg text-warning', t('journal.classAttendance.legend.late')],
    ['0', 'bg-destructive-bg text-destructive', t('journal.classAttendance.legend.absent')],
    ['3', 'bg-destructive-bg text-destructive', t('journal.classAttendance.legend.skipped')],
  ];
  const label =
    'inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 font-semibold';
  return (
    <ul
      className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.8125rem]/[1.125rem] text-muted-foreground"
      data-legend="true"
    >
      {items.map(([mark, tint, text]) => (
        <li key={mark} className="inline-flex items-center gap-1.5">
          <span className={`${label} ${tint === '' ? 'text-foreground' : tint}`}>{mark}</span>
          {text}
        </li>
      ))}
      <li className="inline-flex items-center gap-1.5">
        <span className={`${label} gap-[3px] bg-destructive-bg text-destructive`}>
          0
          <DescriptionIcon className="size-3.5" aria-hidden="true" />
        </span>
        {t('journal.classAttendance.legend.reasonGiven')}
      </li>
      <li className="inline-flex items-center gap-1.5">
        <span className={`${label} bg-muted text-muted-foreground`}>4</span>
        {t('journal.classAttendance.legend.exempt')}
      </li>
      <li className="inline-flex items-center gap-1.5">
        <span className={label}>–</span>
        {t('journal.classAttendance.legend.notEntered')}
      </li>
      <li>
        {week ? t('journal.classAttendance.week.legend') : t('journal.classAttendance.legend.day')}
      </li>
    </ul>
  );
}
