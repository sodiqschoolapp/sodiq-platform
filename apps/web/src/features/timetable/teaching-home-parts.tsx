import {
  timeText,
  type HomeBusy,
  type HomeExam,
  type HomeLesson,
  type HomeMissing,
  type HomeUnfinished,
  type HomeUnlock,
  type TeachingHome,
} from '@sodiq/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon } from '@/components/icons';
import { FOCUS_RING, PANEL, SECTION_TITLE } from '@/components/ui/control';
import { useSwitchBranch } from '@/features/access/use-switch-branch';
import { useView } from '@/features/access/use-view';
import { momentText, schoolDateText, weekdayName } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useLessonMarks } from './view-lesson-details';

/**
 * The parts of the teaching home as design D (task 11.45; the owner's canvas "Teacher home
 * options", Round 2, design D and its note "D: when each part shows"): Today's lessons, always;
 * Unfinished lessons, only when any; Tomorrow, only when it has lessons; Your edit requests,
 * only while one waits or an approved edit is still open. No buttons in the lists: each row is
 * the link, grey under the pointer, "Open journal ›" on hover and always on the lesson now.
 */

export type Language = 'uz' | 'ru' | 'en';

type Weekday = Parameters<typeof weekdayName>[1];

export const weekdayOf = (date: string): Weekday => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return (day === 0 ? 7 : day) as Weekday;
};

/** One thing of the person's day: a lesson, an exam, or a busy block of another branch. */
export type Item =
  | { kind: 'lesson'; key: string; at: HomeLesson }
  | { kind: 'exam'; key: string; at: HomeExam }
  | { kind: 'busy'; key: string; at: HomeBusy };

/** Every item of the answer in order of its real start moment, across branches (5.9b decision 3). */
export const itemsOf = (home: TeachingHome): Item[] =>
  [
    ...home.lessons.map((at) => ({ kind: 'lesson' as const, key: `lesson-${at.id}`, at })),
    ...home.exams.map((at) => ({ kind: 'exam' as const, key: `exam-${at.id}`, at })),
    ...home.busy.map((at) => ({
      kind: 'busy' as const,
      key: `busy-${at.branch.id}-${at.startsAt}`,
      at,
    })),
  ].sort(
    (a, b) =>
      a.at.startsAt.localeCompare(b.at.startsAt) ||
      a.at.branch.name.localeCompare(b.at.branch.name),
  );

/**
 * The lesson happening now (`12`, Home page): a lesson of today that this teacher gives, from
 * its start to its end. A cancelled lesson, one a substitute took (`replacedHere`), an exam and
 * a busy block of another branch are never it (5.9b decision 3).
 */
export const isNow = (item: Item, now: number | null): boolean =>
  now !== null &&
  item.kind === 'lesson' &&
  item.at.today &&
  item.at.cancelCause === null &&
  !item.at.replacedHere &&
  Date.parse(item.at.startsAt) <= now &&
  now < Date.parse(item.at.endsAt);

/** The minute before a moment that ends at 00:00: "locks 4 Nov, 23:59" (as the journal says it). */
const lastMinuteOf = (iso: string): string => new Date(Date.parse(iso) - 60_000).toISOString();

/** A row that opens a journal: the whole row a link (design D); classes of every such row. */
const ROW_LINK = cn(
  'group grid items-center gap-x-3 gap-y-0.5 rounded-lg px-3 py-2.5 -mx-3 text-sm no-underline',
  'min-h-11 hover:bg-accent',
  FOCUS_RING,
);

/** A row that opens nothing (a busy block, an exam, a lesson with no journal, tomorrow's). */
const ROW_PLAIN = 'grid items-center gap-x-3 gap-y-0.5 px-0 py-2.5 text-sm min-h-11';

/** The columns of a today row: soat and time, the lesson, its state, "Open journal ›". */
const TODAY_COLUMNS =
  'grid-cols-[4.75rem_minmax(0,1fr)_auto] sm:grid-cols-[5.5rem_minmax(0,1fr)_10.5rem_8.5rem]';

/**
 * A link to a journal at a date or quarter, in the journal's own branch: a journal of another
 * branch switches the tab's branch first, through `useSwitchBranch`, so the journal is read with
 * that branch (5.9b; review finding 3 of the plan of task 11.45). Every link of the home that
 * names a journal is one of these.
 */
export function JournalLink({
  journalId,
  branchId,
  search,
  className,
  children,
  ...rest
}: {
  journalId: string;
  branchId: string;
  search: { date?: string; quarter?: string; unlock?: string };
  className: string;
  children: ReactNode;
} & Record<`data-${string}`, string | undefined> & { 'aria-current'?: 'time' }) {
  const { branchId: current } = useView();
  const navigate = useNavigate();
  const switchBranch = useSwitchBranch();
  // The journal opens with its grid over the whole window (owner, 13 November 2026).
  const target = { ...search, view: 'full' as const };
  return (
    <Link
      to="/journal/$journalId"
      params={{ journalId }}
      search={target}
      className={className}
      {...rest}
      onClick={(event) => {
        if (branchId === current) return;
        event.preventDefault();
        void switchBranch(branchId).then((switched) => {
          if (switched) {
            void navigate({ to: '/journal/$journalId', params: { journalId }, search: target });
          }
        });
      }}
    >
      {children}
    </Link>
  );
}

/** What a held lesson lacks, in words ("Attendance of 3 students, 4 numbers, Topic"). */
function useMissingText() {
  const { t } = useTranslation();
  return (missing: HomeMissing): string =>
    [
      missing.unmarked > 0
        ? t('home.teachingDay.missingAttendance', { count: missing.unmarked })
        : null,
      missing.worksMissing > 0
        ? t('home.teachingDay.missingNumbers', { count: missing.worksMissing })
        : null,
      missing.noTopic ? t('home.teachingDay.missingTopic') : null,
    ]
      .filter((one) => one !== null)
      .join(', ');
}

/** "Open journal ›": always on the lesson now (with the gentle pulse), on hover elsewhere. */
function OpenJournalCue({ current }: { current: boolean }) {
  const { t } = useTranslation();
  return (
    <span className="flex items-center justify-end gap-1 font-semibold" data-open-cue="true">
      <span
        className={cn(
          'max-sm:sr-only',
          current
            ? // `12`, Home page: the lesson now's "Open the journal" pulses gently; `motion-safe:`
              // only, so people who ask for reduced motion get the tint alone.
              'rounded-md px-1 motion-safe:animate-now-pulse'
            : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
        )}
        {...(current ? { 'data-pulse': 'true' } : {})}
      >
        {t('home.teachingDay.openJournal')}
      </span>
      <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
    </span>
  );
}

/** Today's lessons (design D): always shown, "No lessons today" when there are none. */
export function TodayPart({
  home,
  items,
  now,
  named,
  language,
}: {
  home: TeachingHome;
  items: Item[];
  /** The server's time now. */
  now: number | null;
  named: boolean;
  language: Language;
}) {
  const { t } = useTranslation();
  // `07`, Lesson status: "The home page sums it up, for example '3 of 5 lessons complete'".
  const held = items.flatMap((item) =>
    item.kind === 'lesson' && item.at.status !== null ? [item.at.status] : [],
  );
  const dayOffs = home.days.filter((day) => day.date === home.today && day.dayOff !== null);
  return (
    <section className={`${PANEL} grid gap-2`} data-home-today="true" aria-labelledby="home-today">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="home-today" className={SECTION_TITLE}>
          {t('home.teachingDay.today')}
        </h2>
        {held.length > 0 && (
          <p className="text-sm text-muted-foreground" data-home-summary="true">
            {t('journal.lessonStatus.summary', {
              count: held.length,
              done: held.filter((one) => one === 'complete').length,
            })}
          </p>
        )}
      </div>
      {items.length === 0 ? (
        <div className="grid gap-1 text-sm" data-home-no-lessons="true">
          <p>{t('home.lessons.noToday')}</p>
          {dayOffs.map((day) => (
            <p key={day.branch.id} className="text-muted-foreground" data-day-off="true">
              {named
                ? t('home.lessons.dayOffIn', {
                    date: schoolDateText(day.date, language, false),
                    branch: day.branch.name,
                    name: day.dayOff ?? '',
                  })
                : t('home.teachingDay.dayOff', { name: day.dayOff ?? '' })}
            </p>
          ))}
        </div>
      ) : (
        <ul className="grid" data-home-today-list="true">
          {items.map((item) => (
            <li key={item.key} className="border-t first:border-t-0">
              <TodayRow item={item} now={now} named={named} language={language} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TodayRow({
  item,
  now,
  named,
  language,
}: {
  item: Item;
  now: number | null;
  named: boolean;
  language: Language;
}) {
  const { t } = useTranslation();
  const marks = useLessonMarks();
  const stateOf = useLessonState();
  const time = timeText(item.at.start);
  const branch = named ? item.at.branch.name : null;
  if (item.kind === 'busy') {
    return (
      <div className={cn(ROW_PLAIN, TODAY_COLUMNS, 'text-muted-foreground')} data-busy="true">
        <span className="tabular-nums">{time}</span>
        <span className="col-span-2 sm:col-span-3">
          {t('home.teachingDay.busyUntil', {
            branch: item.at.branch.name,
            time: timeText(item.at.end),
          })}
        </span>
      </div>
    );
  }
  if (item.kind === 'exam') {
    const exam = item.at;
    return (
      <div className={cn(ROW_PLAIN, TODAY_COLUMNS)} data-exam={exam.id}>
        <span className="tabular-nums">{time}</span>
        <span className="min-w-0">
          <span className="font-semibold">{t('timetable.day.exam')}</span> · {exam.title}
          {exam.subject !== null && <> · {exam.subject.names[language]}</>}
          <span className="block text-muted-foreground">
            {[
              ...exam.rooms.flatMap((room) => room.units),
              ...exam.rooms.map((room) => room.room.name),
              ...(branch === null ? [] : [branch]),
            ].join(' · ')}
          </span>
        </span>
      </div>
    );
  }
  const lesson = item.at;
  const current = isNow(item, now);
  const changes = marks(lesson);
  const state = stateOf(lesson, current, now);
  const content = (
    <>
      <span className="tabular-nums">
        {lesson.lessonNumber !== null && <b className="font-semibold">{lesson.lessonNumber}</b>}{' '}
        <span className={current ? 'font-semibold' : 'text-muted-foreground'}>{time}</span>
      </span>
      <span className="min-w-0">
        <b className="font-semibold">{lesson.unit.name}</b> · {lesson.subject.names[language]}
        {lesson.room !== null && <> · {lesson.room.name}</>}
        {branch !== null && <span className="text-muted-foreground"> · {branch}</span>}
        {changes.length > 0 && (
          <span className="block text-[0.8125rem] text-info" data-change="true">
            {changes.join(' · ')}
          </span>
        )}
      </span>
      <span
        className={cn('text-right text-[0.8125rem] font-semibold sm:text-left', state.className)}
        {...(lesson.status === null ? {} : { 'data-status': lesson.status })}
      >
        {state.text}
      </span>
    </>
  );
  const nowMarks = current
    ? { 'data-now': 'true', 'aria-current': 'time' as const }
    : ({} as Record<string, never>);
  if (lesson.journalId === null) {
    return (
      <div
        className={cn(ROW_PLAIN, TODAY_COLUMNS, current && 'bg-today -mx-3 rounded-lg px-3')}
        data-lesson={lesson.id}
        {...nowMarks}
      >
        {content}
      </div>
    );
  }
  return (
    <JournalLink
      journalId={lesson.journalId}
      branchId={lesson.branch.id}
      search={{ date: lesson.date }}
      className={cn(ROW_LINK, TODAY_COLUMNS, current && 'bg-today hover:bg-today')}
      data-lesson={lesson.id}
      data-row-link="true"
      {...nowMarks}
    >
      {content}
      <span className="max-sm:hidden">
        <OpenJournalCue current={current} />
      </span>
    </JournalLink>
  );
}

/** The state of a lesson of today in words, with its colour (never the colour alone). */
function useLessonState() {
  const { t } = useTranslation();
  const missingText = useMissingText();
  return (
    lesson: HomeLesson,
    current: boolean,
    now: number | null,
  ): { text: string; className: string } => {
    if (lesson.cancelCause !== null || lesson.replacedHere) {
      return { text: '', className: '' };
    }
    if (current) {
      return {
        text: t('home.teachingDay.now', { time: timeText(lesson.end) }),
        className: 'text-foreground',
      };
    }
    if (lesson.status === null) {
      return now !== null && Date.parse(lesson.startsAt) > now
        ? { text: t('home.teachingDay.later'), className: 'font-normal text-muted-foreground' }
        : { text: '', className: '' };
    }
    if (lesson.status === 'locked_incomplete') {
      return { text: t('home.teachingDay.locked'), className: 'text-destructive' };
    }
    if (lesson.missing !== null) {
      return { text: missingText(lesson.missing), className: 'text-warning' };
    }
    if (lesson.status === 'complete') {
      return { text: t('journal.lessonStatus.complete'), className: 'text-success' };
    }
    return { text: t(`journal.lessonStatus.${lesson.status}`), className: 'text-warning' };
  };
}

/** The columns of an Unfinished row: the lesson, what is missing, when it locks, the action. */
const UNFINISHED_COLUMNS =
  'grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_10rem_8rem]';

/**
 * Unfinished lessons (design D): only when there is one; what is missing and when each locks,
 * soonest first (the order of the answer, decision 4). A locked lesson has the text link "Ask to
 * edit" only where the server says the request route would take it (`canAsk`), and the row is
 * not one link then (no link inside a link, review finding 4); the note about locked lessons
 * only when a locked one is listed.
 */
export function UnfinishedPart({
  rows,
  named,
  language,
  timeZones,
}: {
  rows: HomeUnfinished[];
  named: boolean;
  language: Language;
  timeZones: Readonly<Record<string, string>>;
}) {
  const { t } = useTranslation();
  const missingText = useMissingText();
  if (rows.length === 0) return null;
  const at = (iso: string, branchId: string) =>
    momentText(language, lastMinuteOf(iso), { timeZone: timeZones[branchId] });
  const lessonName = (row: HomeUnfinished) =>
    [
      row.kind === 'lesson' ? schoolDateText(row.date, language, false) : null,
      row.unit?.name ?? null,
      row.subject.names[language],
      named ? row.branch.name : null,
    ]
      .filter((one) => one !== null)
      .join(' · ');
  const anyLocked = rows.some((row) => row.kind === 'lesson' && row.locked);
  return (
    <section
      className={`${PANEL} grid gap-2`}
      data-home-unfinished="true"
      aria-labelledby="home-unfinished"
    >
      <h2 id="home-unfinished" className={SECTION_TITLE}>
        {t('home.teachingDay.unfinished')}
      </h2>
      <div
        className={cn(
          'grid gap-x-3 py-1 text-[0.8125rem] font-semibold text-muted-foreground max-sm:hidden',
          UNFINISHED_COLUMNS,
        )}
        aria-hidden="true"
      >
        <span>{t('home.teachingDay.colLesson')}</span>
        <span>{t('home.teachingDay.colMissing')}</span>
        <span>{t('home.teachingDay.colLocks')}</span>
        <span />
      </div>
      <ul className="grid">
        {rows.map((row) => {
          if (row.kind === 'rating') {
            return (
              <li key={`rating-${row.journalId}`} className="border-t">
                <JournalLink
                  journalId={row.journalId}
                  branchId={row.branch.id}
                  search={{ quarter: row.quarterId }}
                  className={cn(ROW_LINK, UNFINISHED_COLUMNS)}
                  data-unfinished="rating"
                  data-row-link="true"
                >
                  <span className="min-w-0">
                    <b className="font-semibold">{t('home.teachingDay.ratingExam')}</b> ·{' '}
                    {lessonName(row)}
                  </span>
                  <span className="max-sm:col-start-1">
                    {t('home.teachingDay.missingRating', { count: row.count })}
                  </span>
                  <span className="max-sm:col-start-1">
                    {t('home.teachingDay.quarterEnds', {
                      date: schoolDateText(row.quarterEnd, language, false),
                    })}
                  </span>
                  <span className="justify-self-end max-sm:col-start-2 max-sm:row-start-1">
                    <OpenJournalCue current={false} />
                  </span>
                </JournalLink>
              </li>
            );
          }
          const missing = row.missing === null ? '' : missingText(row.missing);
          const locks =
            row.locksAt === null ? null : (
              <span
                className={cn(row.aboutToLock && 'font-semibold text-destructive')}
                data-about-to-lock={row.aboutToLock ? 'true' : undefined}
              >
                {row.aboutToLock
                  ? t('home.teachingDay.locksSoon', { at: at(row.locksAt, row.branch.id) })
                  : at(row.locksAt, row.branch.id)}
              </span>
            );
          if (!row.locked) {
            return (
              <li key={row.lessonId} className="border-t">
                {row.journalId === null ? (
                  <div className={cn(ROW_PLAIN, UNFINISHED_COLUMNS)} data-unfinished={row.lessonId}>
                    <span className="min-w-0">{lessonName(row)}</span>
                    <span className="max-sm:col-start-1">{missing}</span>
                    <span className="max-sm:col-start-1">{locks}</span>
                  </div>
                ) : (
                  <JournalLink
                    journalId={row.journalId}
                    branchId={row.branch.id}
                    search={{ date: row.date }}
                    className={cn(ROW_LINK, UNFINISHED_COLUMNS)}
                    data-unfinished={row.lessonId}
                    data-row-link="true"
                  >
                    <span className="min-w-0">{lessonName(row)}</span>
                    <span className="max-sm:col-start-1">{missing}</span>
                    <span className="max-sm:col-start-1">{locks}</span>
                    <span className="justify-self-end max-sm:col-start-2 max-sm:row-start-1">
                      <OpenJournalCue current={false} />
                    </span>
                  </JournalLink>
                )}
              </li>
            );
          }
          // A locked row: the lesson cell links to the journal, "Ask to edit" stands apart.
          const action =
            row.unlock?.status === 'approved' && row.unlock.openUntil !== null ? (
              <span className="text-success">
                {t('home.teachingDay.editUntil', { at: at(row.unlock.openUntil, row.branch.id) })}
              </span>
            ) : row.unlock?.status === 'sent' ? (
              <span className="text-muted-foreground">{t('home.teachingDay.requestSent')}</span>
            ) : row.canAsk && row.journalId !== null ? (
              <JournalLink
                journalId={row.journalId}
                branchId={row.branch.id}
                search={{ date: row.date, unlock: row.lessonId }}
                className={cn(
                  'inline-flex min-h-11 items-center font-semibold text-link underline-offset-4 hover:underline sm:min-h-0',
                  FOCUS_RING,
                )}
                data-ask-to-edit={row.lessonId}
              >
                {t('home.teachingDay.askToEdit')}
              </JournalLink>
            ) : null;
          return (
            <li key={row.lessonId} className="border-t">
              <div
                className={cn(ROW_PLAIN, UNFINISHED_COLUMNS)}
                data-unfinished={row.lessonId}
                data-locked="true"
              >
                <span className="min-w-0">
                  {row.journalId === null ? (
                    lessonName(row)
                  ) : (
                    <JournalLink
                      journalId={row.journalId}
                      branchId={row.branch.id}
                      search={{ date: row.date }}
                      // Below 640 px a tap target of 44 px, as every row (spec review should-fix 7).
                      className={cn(
                        'inline-flex min-h-11 items-center font-semibold text-link underline-offset-4 hover:underline sm:min-h-0',
                        FOCUS_RING,
                      )}
                      data-locked-lesson={row.lessonId}
                    >
                      {lessonName(row)}
                    </JournalLink>
                  )}
                </span>
                <span className="max-sm:col-start-1">{missing}</span>
                <span className="font-semibold text-muted-foreground max-sm:col-start-1">
                  {t('home.teachingDay.locked')}
                </span>
                <span className="justify-self-end text-sm max-sm:col-start-2 max-sm:row-start-1">
                  {action}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {anyLocked && (
        <p
          className="rounded-lg bg-info-bg px-3 py-2 text-[0.8125rem] text-info"
          data-locked-note="true"
        >
          {t('home.teachingDay.lockedNote')}
        </p>
      )}
    </section>
  );
}

/** Tomorrow (design D): only when tomorrow has lessons; the lessons only, no status. */
export function TomorrowPart({
  tomorrow,
  items,
  named,
  language,
}: {
  tomorrow: string;
  items: Item[];
  named: boolean;
  language: Language;
}) {
  const { t } = useTranslation();
  const lessons = items.flatMap((item) =>
    item.kind === 'lesson' && item.at.cancelCause === null && !item.at.replacedHere
      ? [item.at]
      : [],
  );
  if (lessons.length === 0) return null;
  return (
    <section
      className={`${PANEL} grid gap-2`}
      data-home-tomorrow="true"
      aria-labelledby="home-tomorrow"
    >
      <h2 id="home-tomorrow" className={SECTION_TITLE}>
        {t('home.teachingDay.tomorrow', { weekday: weekdayName(language, weekdayOf(tomorrow)) })}
      </h2>
      <ul className="grid">
        {lessons.map((lesson) => (
          <li
            key={lesson.id}
            className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-3 border-t py-2 text-sm"
            data-lesson={lesson.id}
          >
            <span className="tabular-nums">
              {lesson.lessonNumber !== null && (
                <b className="font-semibold">{lesson.lessonNumber}</b>
              )}{' '}
              <span className="text-muted-foreground">{timeText(lesson.start)}</span>
            </span>
            <span className="min-w-0">
              <b className="font-semibold">{lesson.unit.name}</b> · {lesson.subject.names[language]}
              {lesson.room !== null && <> · {lesson.room.name}</>}
              {named && <span className="text-muted-foreground"> · {lesson.branch.name}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Your edit requests (design D): only while a request waits for an answer or an approved edit is
 * still open. A lesson's request opens the journal at the lesson's date; a rating exam's at its
 * quarter, where the rating request was made (review correction 1).
 */
export function RequestsPart({
  unlocks,
  named,
  language,
  timeZones,
}: {
  unlocks: HomeUnlock[];
  named: boolean;
  language: Language;
  timeZones: Readonly<Record<string, string>>;
}) {
  const { t } = useTranslation();
  if (unlocks.length === 0) return null;
  const at = (iso: string, branchId: string) =>
    momentText(language, iso, { timeZone: timeZones[branchId] });
  return (
    <section
      className={`${PANEL} grid gap-2`}
      data-home-requests="true"
      aria-labelledby="home-requests"
    >
      <h2 id="home-requests" className={SECTION_TITLE}>
        {t('home.teachingDay.requests')}
      </h2>
      <ul className="grid">
        {unlocks.map((one) => {
          const name = [
            one.target === 'rating' ? t('home.teachingDay.ratingExam') : null,
            one.date === null ? null : schoolDateText(one.date, language, false),
            one.unit.name,
            one.subject.names[language],
            named ? one.branch.name : null,
          ]
            .filter((part) => part !== null)
            .join(' · ');
          const state =
            one.status === 'approved' && one.openUntil !== null ? (
              <span className="block font-semibold text-success">
                {t('home.teachingDay.approved', {
                  at: at(lastMinuteOf(one.openUntil), one.branch.id),
                })}
              </span>
            ) : (
              <span className="block text-muted-foreground">
                {t('home.teachingDay.waiting', { at: at(one.requestedAt, one.branch.id) })}
              </span>
            );
          const search =
            one.target === 'rating' && one.quarterId !== null
              ? { quarter: one.quarterId }
              : one.date === null
                ? {}
                : { date: one.date };
          return (
            <li key={one.id} className="border-t">
              {one.journalId === null ? (
                <div className={cn(ROW_PLAIN, 'grid-cols-1')} data-request={one.id}>
                  <span>
                    <b className="font-semibold">{name}</b>
                    {state}
                  </span>
                </div>
              ) : (
                <JournalLink
                  journalId={one.journalId}
                  branchId={one.branch.id}
                  search={search}
                  className={cn(ROW_LINK, 'grid-cols-[minmax(0,1fr)_auto]')}
                  data-request={one.id}
                  data-row-link="true"
                >
                  <span className="min-w-0">
                    <b className="font-semibold">{name}</b>
                    {state}
                  </span>
                  <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                </JournalLink>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export type { HomeMissing };
