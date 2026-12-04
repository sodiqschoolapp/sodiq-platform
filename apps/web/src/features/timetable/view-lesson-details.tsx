import { PERMISSIONS, permits, timeText, type ViewKind, type ViewLesson } from '@sodiq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { ApiFailure } from '@/api/failure';
import { failureText } from '@/api/failure-text';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon, MenuBookIcon } from '@/components/icons';
import { PageLink } from '@/components/page-links';
import { buttonVariants } from '@/components/ui/button';
import { SECTION_TITLE } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { journalGridQuery, lessonCardQuery } from '@/features/journal/journal-api';
import { TutorContacts } from '@/features/classes/tutor-contacts';
import { SubjectSwatch, subjectTint } from '@/features/setup/subject-colour';
import { schoolDateText, weekdayName } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Item } from './view-rows';

type Language = 'uz' | 'ru' | 'en';

type Weekday = Parameters<typeof weekdayName>[1];

const weekdayOf = (date: string): Weekday => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return (day === 0 ? 7 : day) as Weekday;
};

/** The words of a lesson's state: cancelled with its reason, needs a teacher or a room, changed. */
export function useLessonMarks() {
  const { t } = useTranslation();
  return (lesson: ViewLesson): string[] => [
    ...(lesson.cancelCause === 'reason'
      ? [t('timetable.day.cancelledReason', { reason: lesson.cancelReason ?? '' })]
      : lesson.cancelCause !== null
        ? [t(`timetable.day.cause_${lesson.cancelCause}`)]
        : []),
    ...(lesson.replacedHere && lesson.teacher !== null
      ? [t('timetable.views.replacedBy', { name: lesson.teacher.name })]
      : []),
    ...(!lesson.replacedHere && lesson.substitution?.replaced
      ? [t('timetable.day.substituteFor', { name: lesson.substitution.replaced.name })]
      : []),
    ...(lesson.teacher === null || lesson.away !== null ? [t('timetable.day.needsTeacher')] : []),
    ...(lesson.room === null || lesson.roomOut !== null ? [t('timetable.day.needsRoom')] : []),
    ...(lesson.changed ? [t('timetable.day.changed')] : []),
  ];
}

/**
 * The topic and "Open the journal" of a lesson (`06`, On a computer: "the panel shows the clicked
 * lesson's day, soat and time, room and topic with 'Open the journal' where the person may open
 * it"; plan decision 2 of task 11.42): asked of the lesson card route, which decides the scope of
 * the reader for every lesson; on a refusal neither is shown. Asked only where the lesson has a
 * journal and the role chosen may view journals (`web.md`: the role of the switcher and the
 * permission table).
 */
function useJournalPart(lesson: ViewLesson | null) {
  const { role, branchId } = useView();
  const journalId = lesson?.journalId ?? null;
  const may =
    lesson !== null &&
    journalId !== null &&
    role !== null &&
    permits(PERMISSIONS, role, 'journal', 'view');
  const card = useQuery({
    ...lessonCardQuery(branchId, lesson?.id ?? ''),
    enabled: may && branchId !== null,
    retry: false,
  });
  // "Open the journal" follows the journal page's own read (approval correction 2 of task 11.42):
  // the card also answers readers the journal page refuses (the lesson's teacher who holds no
  // Teacher role, a Teacher who reads plans of the subject and grade by profile); the link shows
  // only when the journal's read of the lesson's quarter answers and holds the lesson.
  const grid = useQuery({
    ...journalGridQuery(branchId, journalId ?? '', card.data?.plan.quarterId ?? null),
    enabled: card.data !== undefined && journalId !== null && branchId !== null,
    retry: false,
  });
  // A refusal (another class, no journal reading) shows nothing; any other failure says so in one
  // line (`web.md`: a part that waits on a query tells loading from failure).
  const refused =
    card.error instanceof ApiFailure &&
    (card.error.code === 'journal_scope' || card.error.code.endsWith('not_found'));
  return {
    journalId,
    topic: may ? (card.data?.topic ?? null) : null,
    opens:
      may && lesson !== null && grid.data?.lessons.some((one) => one.id === lesson.id) === true,
    // Either read still on its way: the link's place is held, so it never moves the box when it
    // comes (owner, 3 December 2026: the button "appearing slightly after" was disturbing).
    pending: may && (card.isPending || (card.data !== undefined && grid.isPending)),
    failure: may && card.isError && !refused ? card.error : null,
  };
}

/** How long the pointer rests on a lesson before its reads start: crossing the grid asks nothing. */
const PEEK_DELAY_MS = 150;

/**
 * Starts the two reads of "Open the journal" (the lesson card, then the journal of its quarter)
 * when the pointer rests on a lesson or a lesson takes the focus, so that the link is there when
 * the lesson is clicked (owner, 3 December 2026). The same queries as `useJournalPart`, fresh for
 * half a minute; nothing for a role that reads no journal or a lesson with none. A request only
 * follows the person's own pointer or keyboard, never a timer of its own.
 */
export function useJournalPeek(): { enter: (item: Item) => void; leave: () => void } {
  const queryClient = useQueryClient();
  const { role, branchId } = useView();
  const timer = useRef<number | null>(null);
  const leave = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => leave, []);
  const enter = (item: Item) => {
    leave();
    if (item.kind !== 'lesson') return;
    const { lesson } = item;
    const journalId = lesson.journalId;
    if (
      journalId === null ||
      branchId === null ||
      role === null ||
      !permits(PERMISSIONS, role, 'journal', 'view')
    ) {
      return;
    }
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void queryClient
        .fetchQuery({ ...lessonCardQuery(branchId, lesson.id), retry: false, staleTime: 30_000 })
        .then((card) =>
          queryClient.prefetchQuery({
            ...journalGridQuery(branchId, journalId, card.plan.quarterId),
            retry: false,
            staleTime: 30_000,
          }),
        )
        .catch(() => undefined);
    }, PEEK_DELAY_MS);
  };
  return { enter, leave };
}

/** A line of the details: its label and its value (`06`: day, soat and time, room, topic). */
function Line({
  label,
  children,
  compact,
  name,
}: {
  label: string;
  children: React.ReactNode;
  compact: boolean;
  name: string;
}) {
  return (
    <div className={cn(compact ? 'flex min-w-0 max-w-full gap-1' : 'contents')} data-detail={name}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('min-w-0', compact && 'truncate')}>{children}</dd>
    </div>
  );
}

/**
 * The clicked or tapped item of a view with every detail it has (task 11.45, the owner's design of
 * 2 December 2026): a head on the subject's light colour with its square, the subject and the class
 * or group (and the teacher, but in a teacher's own view); then day, soat and time, room, status
 * and topic, each with its label; and "Open the journal" where the journal page's own read holds
 * the lesson. The same part on a phone and on a computer; `compact` puts the lines side by side.
 */
export function LessonDetails({
  item,
  language,
  number,
  className,
  compact = false,
  tutorLine = true,
  viewKind,
}: {
  item: Item;
  language: Language;
  /** Its soat or lesson number, or `null` (a lesson in no soat shows its time only). */
  number: number | null;
  className?: string;
  /** On a phone and under the whole school's views: small type, the lines side by side. */
  compact?: boolean;
  /** Task 11.47: the Tutor line under the details; off in the strip under a phone's week (decision 9). */
  tutorLine?: boolean;
  /** The view it was picked in: a teacher's own view leaves the teacher out of the head. */
  viewKind?: ViewKind;
}) {
  const { t } = useTranslation();
  const marks = useLessonMarks();
  const lesson = item.kind === 'lesson' ? item.lesson : null;
  const journal = useJournalPart(lesson);
  const date =
    item.kind === 'lesson'
      ? item.lesson.date
      : item.kind === 'exam'
        ? item.exam.date
        : item.busy.date;
  const time = [
    ...(number === null ? [] : [t('timetable.views.lessonNumber', { number })]),
    `${timeText(item.start)}–${timeText(item.end)}`,
  ].join(' · ');
  const head =
    item.kind === 'lesson'
      ? [
          item.lesson.unit.name,
          ...(viewKind === 'teacher'
            ? []
            : [
                item.lesson.replacedHere
                  ? (item.lesson.substitution?.replaced?.name ?? '')
                  : (item.lesson.teacher?.name ?? t('timetable.day.needsTeacher')),
              ]),
        ].filter((one) => one !== '')
      : [];
  const words = lesson === null ? [] : marks(lesson);
  // In the small details (a phone, the strip under the whole school) the link sits at the end of
  // the head, so the lesson and its link fit above the tab bar (`06`, On a phone: one screen).
  // It is the small button of docs/design-system.md, Buttons (32 high, 44 at phone width), never
  // smaller (owner, 3 December 2026: the buttons are to be sized and placed professionally); on a
  // phone the head loses its own padding around it, so the details grow by the button alone.
  const linkSize = compact
    ? 'ml-auto h-8 shrink-0 px-3 text-[0.8125rem] max-sm:h-11 max-sm:py-0 max-sm:text-sm max-sm:whitespace-nowrap'
    : undefined;
  const journalLink =
    journal.opens && journal.journalId !== null && lesson !== null ? (
      <PageLink
        to="/journal/$journalId"
        params={{ journalId: journal.journalId }}
        search={{ date: lesson.date }}
        icon={MenuBookIcon}
        className={linkSize}
        data-open-journal=""
      >
        {t('timetable.views.openJournal')}
      </PageLink>
    ) : journal.pending ? (
      // The link's place while its reads are on their way (owner, 3 December 2026): the same size
      // and words, quiet and not a link, so the link never moves the details when it comes.
      <span
        aria-hidden="true"
        className={cn(
          buttonVariants({ variant: 'secondary' }),
          'pointer-events-none max-w-full justify-self-start opacity-50 max-sm:min-h-11',
          linkSize,
        )}
        data-open-journal-pending=""
      >
        <MenuBookIcon />
        {t('timetable.views.openJournal')}
        <ChevronRightIcon className="-mr-1 ml-auto text-muted-foreground" />
      </span>
    ) : null;
  const when = [
    time,
    ...(item.kind === 'exam' && item.exam.rooms.length > 0
      ? [item.exam.rooms.map((one) => `${one.room.name}: ${one.units.join(', ')}`).join('; ')]
      : []),
  ].join(' · ');
  if (!compact) {
    // The panel beside the grid (owner, 4 December 2026): the day, the soat and time and the room
    // are left out, since the clicked cell shows them; the head, the state as a badge, the topic
    // under its label, the Tutor and "Open the journal" across the panel's width.
    return (
      <section className={cn('grid gap-4 text-sm', className)} data-details="" aria-live="polite">
        <div
          className={cn(
            'grid gap-1 rounded-lg px-3 py-2.5',
            lesson === null ? 'bg-muted' : subjectTint(lesson.subject.colour),
          )}
          data-details-head=""
          data-subject-colour={lesson?.subject.colour}
        >
          <p className="flex min-w-0 items-center gap-2 text-base font-semibold">
            {lesson !== null && <SubjectSwatch colour={lesson.subject.colour} />}
            <span className="min-w-0 break-words">
              {item.kind === 'lesson'
                ? item.lesson.subject.names[language]
                : item.kind === 'exam'
                  ? [
                      t('timetable.day.exam'),
                      item.exam.title,
                      ...(item.exam.subject === null ? [] : [item.exam.subject.names[language]]),
                    ].join(' · ')
                  : t('timetable.views.busyIn', { branch: item.busy.branch.name })}
            </span>
          </p>
          {head.length > 0 && (
            <p className="min-w-0 break-words" data-details-unit="">
              {head.join(' · ')}
            </p>
          )}
          {/* An exam's rooms and a busy hour's time are not in the cell's words. */}
          {item.kind !== 'lesson' && (
            <p className="text-muted-foreground" data-details-when="">
              {when}
            </p>
          )}
        </div>
        {lesson !== null && (words.length > 0 || lesson.status !== null) && (
          <ul
            className="flex flex-wrap gap-1.5"
            aria-label={t('timetable.views.details.status')}
            data-detail="status"
          >
            {words.map((one) => (
              <li
                key={one}
                className="rounded-full bg-warning-bg px-2.5 py-0.5 text-xs font-semibold text-warning"
              >
                {one}
              </li>
            ))}
            {lesson.status !== null && (
              <li
                className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold"
                data-status={lesson.status}
              >
                {t(`journal.lessonStatus.${lesson.status}`)}
              </li>
            )}
          </ul>
        )}
        {journal.topic !== null && (
          <div className="grid gap-0.5" data-detail="topic">
            <p className="text-xs font-semibold text-muted-foreground">
              {t('timetable.views.details.topic')}
            </p>
            <p className="break-words" data-topic="">
              {journal.topic}
            </p>
          </div>
        )}
        {tutorLine && item.kind === 'lesson' && (
          <TutorContacts of={{ lessonId: item.lesson.id }} className="text-muted-foreground" />
        )}
        {journal.failure !== null && (
          <p className="text-destructive" data-card-failed="">
            {failureText(t, journal.failure)}
          </p>
        )}
        {journalLink !== null && <div className="grid [&>*]:w-full">{journalLink}</div>}
      </section>
    );
  }
  return (
    <section
      className={cn('grid gap-2 text-sm', compact && 'gap-0.5 text-xs max-sm:gap-0', className)}
      data-details=""
      aria-live="polite"
    >
      <p
        className={cn(
          'flex min-w-0 items-center gap-2 rounded-md px-2 py-1',
          lesson === null ? 'bg-muted' : subjectTint(lesson.subject.colour),
          compact &&
            'px-1.5 py-0.5 has-[[data-open-journal]]:max-sm:py-0 has-[[data-open-journal-pending]]:max-sm:py-0',
        )}
        data-details-head=""
        data-subject-colour={lesson?.subject.colour}
      >
        {lesson !== null && <SubjectSwatch colour={lesson.subject.colour} />}
        <span className="min-w-0 truncate">
          <span className={cn('font-semibold', !compact && 'text-base')}>
            {item.kind === 'lesson'
              ? item.lesson.subject.names[language]
              : item.kind === 'exam'
                ? [
                    t('timetable.day.exam'),
                    item.exam.title,
                    ...(item.exam.subject === null ? [] : [item.exam.subject.names[language]]),
                  ].join(' · ')
                : t('timetable.views.busyIn', { branch: item.busy.branch.name })}
          </span>
          {head.map((one) => ` · ${one}`).join('')}
        </span>
        {compact && journalLink}
      </p>
      <dl
        className={cn(
          compact
            ? 'flex flex-wrap gap-x-3 gap-y-0.5'
            : 'grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1',
        )}
      >
        <Line label={t('timetable.views.details.day')} compact={compact} name="day">
          {weekdayName(language, weekdayOf(date))}, {schoolDateText(date, language, false)}
        </Line>
        <Line label={t('timetable.views.details.time')} compact={compact} name="time">
          {time}
        </Line>
        {item.kind === 'lesson' && (
          <Line label={t('timetable.views.details.room')} compact={compact} name="room">
            {item.lesson.room === null ? t('timetable.day.needsRoom') : item.lesson.room.name}
          </Line>
        )}
        {item.kind === 'exam' && (
          <Line label={t('timetable.views.details.room')} compact={compact} name="room">
            {item.exam.rooms.map((one) => `${one.room.name}: ${one.units.join(', ')}`).join('; ')}
          </Line>
        )}
        {lesson !== null && (words.length > 0 || lesson.status !== null) && (
          <Line label={t('timetable.views.details.status')} compact={compact} name="status">
            <span className="font-semibold">
              {words.join(' · ')}
              {words.length > 0 && lesson.status !== null && ' · '}
              {lesson.status !== null && (
                <span data-status={lesson.status}>
                  {t(`journal.lessonStatus.${lesson.status}`)}
                </span>
              )}
            </span>
          </Line>
        )}
        {journal.topic !== null && (
          <Line label={t('timetable.views.details.topic')} compact={compact} name="topic">
            <span data-topic="">{journal.topic}</span>
          </Line>
        )}
      </dl>
      {/* Task 11.47: the Tutor of the lesson's class or classes at its start, and their phone, for
          the teachers of the class; not in the strip under a phone's week, which must still fit one
          screen (06, On a phone; decision 9). */}
      {tutorLine && item.kind === 'lesson' && (
        // The size of the lines above it: small in the strip under the whole school's views.
        <TutorContacts
          of={{ lessonId: item.lesson.id }}
          className={compact ? 'text-xs' : undefined}
        />
      )}
      {journal.failure !== null && (
        <p className="text-destructive" data-card-failed="">
          {failureText(t, journal.failure)}
        </p>
      )}
      {!compact && journalLink}
    </section>
  );
}

/** The heading of a part of the side panel. */
export function PanelTitle({ children }: { children: React.ReactNode }) {
  return <h2 className={SECTION_TITLE}>{children}</h2>;
}
