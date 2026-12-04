import {
  PERMISSIONS,
  permits,
  viewDates,
  type TimetableView,
  type ViewDay,
  type ViewKind,
  type ViewSpan,
} from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { FailureAlert } from '@/components/failure-alert';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FIELD, PANEL } from '@/components/ui/control';
import { Segmented } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { useView } from '@/features/access/use-view';
import { schoolDateText } from '@/lib/dates';
import { LG, SM, useMinWidth } from '@/lib/use-min-width';
import { cn } from '@/lib/utils';
import { timetableViewQuery, viewChoicesQuery } from './timetable-api';
import { useViewFile, ViewFilesMenu, type ShownView } from './view-files';
import {
  pickedItems,
  PhoneDay,
  PhoneWeek,
  SchoolDay,
  SchoolWeek,
  ViewGrid,
  weekdayOf,
  type Language,
  type LayoutProps,
  type Picked,
} from './view-layouts';
import { LessonDetails, PanelTitle } from './view-lesson-details';
import { itemKey } from './view-rows';
import type { ViewsSearch } from './views-search';

export { useLessonMarks } from './view-lesson-details';

const languageOf = (language: string): Language =>
  language === 'ru' || language === 'en' ? language : 'uz';

const DAY_MS = 86_400_000;

/** A school date moved by whole days. */
const plusDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * The clock minutes now on the view's `today` (decision 10): the server's minutes at its answer
 * plus the time since the answer came, as the teacher home does (task 10.7); `null` once the day
 * has passed. Nothing is asked of the server on a timer.
 */
function nowOf(view: TimetableView | undefined, receivedAt: number): number | null {
  if (view === undefined) return null;
  const minutes = view.nowMinutes + Math.floor(Math.max(0, Date.now() - receivedAt) / 60_000);
  return minutes < 1440 ? minutes : null;
}

/**
 * The timetable views (task 5.9a, pull request #197; `06`, Views and outputs: "Views by class, by
 * teacher, by room and the whole school; by day and by week"): read only, from the dated lessons
 * with every one-day change. What a role may open comes from the server (`choices`), which also
 * refuses the rest; the marks are words ("Changed", "Exam", "Cancelled: <reason>").
 *
 * Task 11.42 (`06`, On a computer and On a phone, the owner's choices of 2 December 2026): below
 * 640 px the day as a list (A) and the week as a grid (C), with the tapped lesson below; from
 * 640 px a teacher's, a class's and a room's day and week as a grid with a side panel (D2), the
 * whole school by day as classes by soats (D3) and by week as classes by days of soat strips (D4).
 * Print, PDF and Excel are in the page's "⋯" menu. From 1024 px the page fits the window.
 *
 * The owner changed D4 on 3 December 2026 for readability: the whole week no longer has to fit the
 * window; its soats keep a readable width and the week slides sideways inside its own area
 * (`SchoolWeek`), the page itself still never scrolls.
 */
export function ViewsPage(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const search: ViewsSearch = useSearch({ from: '/app/timetable/views' });
  const { role, branchId } = useView();
  const language = languageOf(i18n.language);
  const phone = !useMinWidth(SM);
  const fits = useMinWidth(LG);
  // Below the window-high view: the clicked lessons of the whole school's views (owner,
  // 3 December 2026: they appear under the timetable and never shrink it; the page scrolls to them).
  const [below, setBelow] = useState<HTMLElement | null>(null);
  const drafts = role !== null && permits(PERMISSIONS, role, 'timetable', 'view');
  // Task 5.9c-1: the server decides again for every file.
  const files = role !== null && permits(PERMISSIONS, role, 'timetable_views', 'export');
  // Without a date in the address, the server answers for today in the branch and names it.
  const choices = useQuery(viewChoicesQuery(branchId, search.date ?? null));
  const date = search.date ?? choices.data?.today ?? null;
  const span: ViewSpan = search.span ?? 'day';

  const offered = choices.data;
  const kinds: ViewKind[] =
    offered === undefined
      ? []
      : [
          ...(offered.branch ? (['branch'] as const) : []),
          ...(offered.classes.length > 0 ? (['class'] as const) : []),
          ...(offered.teachers.length > 0 ? (['teacher'] as const) : []),
          ...(offered.rooms.length > 0 ? (['room'] as const) : []),
        ];
  // The caller's own teacher view first, when that is all there is to choose.
  const kind: ViewKind | null =
    search.kind !== undefined && kinds.includes(search.kind)
      ? search.kind
      : (kinds.find((one) => one === 'teacher' && offered?.own !== null && !offered?.branch) ??
        kinds[0] ??
        null);
  const subjects =
    offered === undefined || kind === null || kind === 'branch'
      ? []
      : kind === 'class'
        ? offered.classes
        : kind === 'teacher'
          ? offered.teachers
          : offered.rooms;
  const id =
    kind === 'branch'
      ? null
      : search.id !== undefined && subjects.some((one) => one.id === search.id)
        ? search.id
        : (subjects[0]?.id ?? null);
  const view = useQuery({
    ...timetableViewQuery(branchId, { kind: kind ?? 'branch', id, date, span }),
    enabled:
      branchId !== null && date !== null && kind !== null && (kind === 'branch' || id !== null),
  });
  const shown: ShownView | null =
    kind === null || date === null || (kind !== 'branch' && id === null)
      ? null
      : { kind, id, date, span };
  const file = useViewFile(shown);

  const go = (next: ViewsSearch) => {
    void navigate({
      to: '/timetable/views',
      search: {
        ...(kind === null ? {} : { kind }),
        ...(id === null ? {} : { id }),
        ...(date === null ? {} : { date }),
        span,
        ...next,
      },
    });
  };

  const header = (
    <PageHeader
      title={t('timetable.views.title')}
      // On a phone the page has the room of one screen (`06`, On a phone): no breadcrumbs; the
      // tab bar leads back.
      breadcrumbs={
        phone
          ? []
          : [
              { label: t('home.title'), to: '/' },
              ...(drafts ? [{ label: t('timetable.title'), to: '/timetable' as const }] : []),
            ]
      }
      {...(files && shown !== null
        ? { actions: <ViewFilesMenu file={file} disabled={false} /> }
        : {})}
    />
  );
  if (choices.isError) {
    return (
      <>
        {header}
        <ErrorState error={choices.error} onRetry={() => void choices.refetch()} />
      </>
    );
  }
  if (offered === undefined || date === null) {
    return (
      <>
        {header}
        <LoadingOutline />
      </>
    );
  }
  if (kind === null) {
    return (
      <>
        {header}
        <EmptyState text={t('timetable.views.nothing')} />
      </>
    );
  }

  const kindLabel: Record<ViewKind, string> = {
    branch: t('timetable.views.kind_branch'),
    class: t('timetable.views.kind_class'),
    teacher: t('timetable.views.kind_teacher'),
    room: t('timetable.views.kind_room'),
  };
  const step = span === 'week' ? 7 : 1;
  const today = choices.data?.today ?? view.data?.today ?? null;

  return (
    <>
      {/* From 1024 px the page is the window less the top bar (64 and its border) and the main area's padding (`06`, On a
    // computer: "fits the window without scrolling the page at 1440 × 900"). */}
      <div
        className={cn(
          // On a phone the main area keeps 96 px under the page for the tab bar of 64: 32 of them are
          // the page's (`06`, On a phone: one screen without scrolling).
          'grid content-start max-sm:-mb-8',
          fits && 'h-[calc(100dvh-8rem-1px)] grid-rows-[auto_auto_minmax(0,1fr)]',
        )}
        data-views-page=""
      >
        <div className="[&>header]:mb-2 max-sm:[&_h1]:text-xl">{header}</div>
        {/* `06`: "the view, the person or class or room, the week or day with 'Today', and Day or
          Week on two lines above the grid". */}
        <div className="mb-2 grid gap-2" data-view-controls="">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {kinds.length > 1 &&
              (phone ? (
                <Select
                  aria-label={t('timetable.views.kind')}
                  className="w-28 shrink-0"
                  value={kind}
                  onChange={(event) => {
                    const value = kinds.find((one) => one === event.target.value);
                    if (value !== undefined) go({ kind: value, id: undefined });
                  }}
                >
                  {kinds.map((one) => (
                    <option key={one} value={one}>
                      {kindLabel[one]}
                    </option>
                  ))}
                </Select>
              ) : (
                <Segmented
                  label={t('timetable.views.kind')}
                  options={kinds.map((one) => ({ value: one, label: kindLabel[one] }))}
                  value={kind}
                  onChange={(value) => {
                    go({ kind: value, id: undefined });
                  }}
                />
              ))}
            {kind !== 'branch' && kind !== 'teacher' && id !== null && subjects.length === 1 && (
              // One choice (a Tutor who sees only their class; task 11.45): its name, no select that
              // offers nothing. A teacher sees only their own timetable, and no name either (owner,
              // 4 December 2026: "no need for the name of the teacher").
              <span className="min-w-0 truncate font-semibold" data-view-subject="">
                {subjects[0]?.name}
              </span>
            )}
            {kind !== 'branch' && id !== null && subjects.length > 1 && (
              <Select
                aria-label={kindLabel[kind]}
                className="min-w-0 flex-1 sm:max-w-xs"
                value={id}
                onChange={(event) => {
                  go({ id: event.target.value });
                }}
              >
                {subjects.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="icon"
              aria-label={
                span === 'week'
                  ? t('timetable.views.previousWeek')
                  : t('timetable.views.previousDay')
              }
              onClick={() => {
                go({ date: plusDays(date, -step) });
              }}
            >
              <ChevronLeftIcon aria-hidden="true" />
            </Button>
            <Button
              variant="secondary"
              disabled={today === null || date === today}
              onClick={() => {
                if (today !== null) go({ date: today });
              }}
            >
              {t('timetable.views.today')}
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label={
                span === 'week' ? t('timetable.views.nextWeek') : t('timetable.views.nextDay')
              }
              onClick={() => {
                go({ date: plusDays(date, step) });
              }}
            >
              <ChevronRightIcon aria-hidden="true" />
            </Button>
            <input
              type="date"
              aria-label={t('timetable.views.date')}
              // On a phone the strip of days, the arrows and Today choose the date (decision 11).
              className={cn(FIELD, 'w-auto min-w-0 max-sm:hidden')}
              value={date}
              onChange={(event) => {
                if (event.target.value !== '') go({ date: event.target.value });
              }}
            />
            <Segmented
              label={t('timetable.views.span')}
              options={[
                { value: 'day', label: t('timetable.views.span_day') },
                { value: 'week', label: t('timetable.views.span_week') },
              ]}
              value={span}
              onChange={(value) => {
                go({ span: value });
              }}
            />
          </div>
          <FailureAlert error={file.error} />
        </div>
        <div className={cn('min-h-0', !phone && `${PANEL} p-3`)}>
          {view.isError ? (
            <ErrorState error={view.error} onRetry={() => void view.refetch()} />
          ) : view.data === undefined ? (
            <LoadingOutline />
          ) : (
            <ViewBody
              // A new view starts with nothing picked.
              key={`${kind}-${id ?? ''}-${date}-${span}`}
              view={view.data}
              language={language}
              now={nowOf(view.data, view.dataUpdatedAt)}
              phone={phone}
              date={date}
              onDate={(next) => {
                go({ date: next });
              }}
              below={below}
            />
          )}
        </div>
      </div>
      <div ref={setBelow} data-below-view="" />
    </>
  );
}

/** The day notes of a view: outside the year, no version, a day off, read from the pattern. */
function useDayNotes(language: Language) {
  const { t } = useTranslation();
  return (day: ViewDay): string[] =>
    [
      ...(day.outsideYear ? [t('timetable.views.outsideYear')] : []),
      ...(!day.outsideYear && day.version === null ? [t('timetable.views.noVersion')] : []),
      ...(day.dayOff !== null ? [t('timetable.views.dayOff', { name: day.dayOff })] : []),
      ...(day.fromPattern ? [t('timetable.views.fromPattern')] : []),
    ].map((note) =>
      day.dayOff === null && !day.fromPattern && !day.outsideYear && day.version !== null
        ? note
        : `${schoolDateText(day.date, language, false)}: ${note}`,
    );
}

function ViewBody({
  view,
  language,
  now,
  phone,
  date,
  onDate,
  below,
}: {
  view: TimetableView;
  language: Language;
  now: number | null;
  phone: boolean;
  date: string;
  onDate: (date: string) => void;
  /** Where the whole school's clicked lessons are drawn: under the window-high view. */
  below: HTMLElement | null;
}) {
  const { t } = useTranslation();
  const notes = useDayNotes(language);
  const [picked, setPicked] = useState<Picked | null>(null);
  const gridArea = useRef<HTMLDivElement>(null);
  const chosen = pickedItems(view, picked);
  // A click on the whole school's view shows the top of its lessons below the view, scrolling
  // the page no further than that (the view itself keeps its place and size).
  const shownBelow = view.kind === 'branch' && chosen.length > 0;
  const firstKey = chosen[0] === undefined ? null : itemKey(chosen[0]);
  useEffect(() => {
    if (!shownBelow || firstKey === null) return;
    const top = document.querySelector('[data-picked-strip] [data-details-head]');
    if (!(top instanceof HTMLElement) || typeof top.scrollIntoView !== 'function') return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    top.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [shownBelow, firstKey, picked]);
  if (view.days.length === 0) {
    return <EmptyState text={t('timetable.views.empty')} />;
  }
  const versionLines = [
    ...new Map(
      view.days.flatMap((day) =>
        day.version === null ? [] : [[day.version.number, day.version] as const],
      ),
    ).values(),
  ];
  const dayNotes = view.days.flatMap(notes);
  const props: LayoutProps = { view, language, now, picked, onPick: setPicked };
  const head = (
    <div className="grid gap-0.5 text-xs text-muted-foreground">
      <p data-version-line="true">
        {versionLines.length === 0
          ? t('timetable.views.noVersion')
          : versionLines
              .map((one) =>
                t('timetable.views.version', {
                  number: one.number,
                  date: schoolDateText(one.startsOn, language),
                }),
              )
              .join(' · ')}
      </p>
      {dayNotes.length > 0 && <p data-day-notes="">{dayNotes.join(' · ')}</p>}
    </div>
  );
  // Decision 7: every item of the soat clicked, the clicked one first.
  const details =
    chosen.length === 0 ? null : (
      <div className="grid gap-2">
        {chosen.map((item) => (
          <LessonDetails
            key={itemKey(item)}
            item={item}
            language={language}
            number={item.kind === 'lesson' ? item.lesson.lessonNumber : null}
            viewKind={view.kind}
            // On a phone, and in the strip under the whole school's views, which share the window.
            compact={phone || view.kind === 'branch'}
            // Task 11.47 (decision 9): on a phone the Tutor line is in the day's dialog only.
            tutorLine={!phone || (view.kind !== 'branch' && view.span === 'day')}
          />
        ))}
      </div>
    );

  if (phone && view.kind !== 'branch') {
    return (
      <div className={cn('grid gap-1', view.span === 'week' && details !== null && 'gap-0.5')}>
        {view.span === 'day' ? (
          // A: the list fills the screen; a tapped lesson opens its details in a dialog (task
          // 11.45, plan decision 6).
          <>
            {head}
            <DayStrip date={date} today={view.today} language={language} onDate={onDate} />
            <PhoneDay {...props} />
            {details !== null && chosen[0] !== undefined && (
              <Dialog
                open
                onOpenChange={(open) => {
                  if (!open) setPicked(null);
                }}
              >
                <DialogContent data-details-dialog="">
                  <DialogHeader>
                    <DialogTitle>{t('timetable.views.chosenLesson')}</DialogTitle>
                  </DialogHeader>
                  {details}
                  <DialogFooter>
                    <DialogClose render={<Button variant="secondary" />}>
                      {t('app.close')}
                    </DialogClose>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </>
        ) : (
          // C: the tapped lesson below the grid, in the place of the version line.
          <>
            <PhoneWeek {...props} />
            {details === null ? (
              head
            ) : (
              <div className="rounded-lg bg-card px-2 py-1 max-sm:p-0">{details}</div>
            )}
          </>
        )}
      </div>
    );
  }

  if (view.kind === 'branch') {
    // D3 and D4: the clicked lessons below the view (decision 4), drawn under the window-high
    // part of the page (owner, 3 December 2026: "it should just appear below … everyone can just
    // easily scroll down"): the classes' area keeps its size whatever they hold.
    const strip =
      details === null ? null : (
        <div className={cn(!phone && `${PANEL} p-3`, 'mt-3')} data-picked-strip="">
          {details}
        </div>
      );
    return (
      // Task 11.45: the classes scroll inside their own area; nothing sits over the grid,
      // whatever the number of classes.
      <>
        <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-1 max-sm:overflow-x-auto">
          {head}
          {/* The week slides sideways inside its own area, never the page (owner, 3 December 2026). */}
          <div className="min-h-0 min-w-0 max-sm:min-w-[48rem]">
            {view.span === 'day' ? <SchoolDay {...props} /> : <SchoolWeek {...props} />}
          </div>
        </div>
        {/* The clicked lessons; nothing until one is clicked (owner, 3 December 2026: no
            "click a lesson to see it here" note). */}
        {strip !== null && (below === null ? strip : createPortal(strip, below))}
      </>
    );
  }

  // D2: the grid, and the clicked lesson in a panel beside it (owner, 4 December 2026: no list of
  // today's lessons, which the grid already shows). As a list's side panel: the grid takes the whole
  // width until a lesson is clicked, and makes room for it.
  return (
    <div
      className={cn(
        'grid h-full min-h-0 gap-4',
        details !== null && 'lg:grid-cols-[minmax(0,1fr)_20rem]',
      )}
    >
      <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] max-lg:overflow-x-auto">
        {head}
        {/* A window too short for every soat row at its least height: the rows scroll inside the
            panel, never past its edge (owner, 4 December 2026). */}
        <div ref={gridArea} className="min-h-0 lg:overflow-y-auto" data-grid-scroll="">
          <ViewGrid {...props} />
        </div>
      </div>
      {details !== null && (
        // The clicked lesson scrolls inside the panel when it does not fit, never cut off at its
        // bottom (owner, 4 December 2026).
        <aside
          className="grid min-h-0 content-start gap-3 border-l pl-4 max-lg:border-t max-lg:border-l-0 max-lg:pt-3 max-lg:pl-0 lg:overflow-y-auto lg:overscroll-contain"
          aria-label={t('timetable.views.chosenLesson')}
          data-side-panel=""
        >
          <div className="flex items-center justify-between gap-2">
            <PanelTitle>{t('timetable.views.chosenLesson')}</PanelTitle>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('app.close')}
              onClick={() => {
                // Closed by the person: the focus goes back to the lesson it came from, which stays
                // in the grid (.claude/rules/web.md).
                const from =
                  picked === null
                    ? null
                    : gridArea.current?.querySelector<HTMLElement>(
                        `[data-cell="${CSS.escape(picked.key)}"]`,
                      );
                setPicked(null);
                from?.focus();
              }}
            >
              <CloseIcon />
            </Button>
          </div>
          {details}
        </aside>
      )}
    </div>
  );
}

/**
 * The strip of the week's days on a phone (`06`, On a phone, Day: "a strip of the week's days at
 * the top"): Monday to Saturday, the date shown chosen, today marked.
 */
function DayStrip({
  date,
  today,
  language,
  onDate,
}: {
  date: string;
  today: string;
  language: Language;
  onDate: (date: string) => void;
}) {
  const { t } = useTranslation();
  const days = viewDates(date, 'week').filter((one) => weekdayOf(one) !== 7);
  return (
    <div className="grid grid-cols-6 gap-1" role="group" aria-label={t('timetable.views.days')}>
      {days.map((one) => (
        <button
          key={one}
          type="button"
          aria-pressed={one === date}
          className={cn(
            'grid rounded-md py-0.5 text-center text-xs',
            one === today && 'bg-today',
            one === date && 'bg-primary text-primary-foreground',
          )}
          data-strip-day={one}
          onClick={() => {
            onDate(one);
          }}
        >
          <span className="font-semibold">
            {t(`dates.weekdaysShort.${String(weekdayOf(one))}` as 'dates.weekdaysShort.1')}
          </span>
          <span>{Number(one.slice(8, 10))}</span>
        </button>
      ))}
      <span className="sr-only">{schoolDateText(date, language)}</span>
    </div>
  );
}
