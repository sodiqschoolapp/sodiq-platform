import { PERMISSIONS, permits, timeText, type ViewLesson } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { ApiFailure } from '@/api/failure';
import { failureText } from '@/api/failure-text';
import { useTranslation } from 'react-i18next';
import { MenuBookIcon } from '@/components/icons';
import { PageLink } from '@/components/page-links';
import { SECTION_TITLE } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { journalGridQuery, lessonCardQuery } from '@/features/journal/journal-api';
import { SubjectSwatch } from '@/features/setup/subject-colour';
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
 * it"; plan decision 2): asked of the lesson card route, which decides the scope of the reader for
 * every lesson; on a refusal neither is shown. Asked only where the lesson has a journal and the
 * role chosen may view journals (`web.md`: the role of the switcher and the permission table).
 */
function JournalPart({ lesson, compact }: { lesson: ViewLesson; compact: boolean }) {
  const { t } = useTranslation();
  const { role, branchId } = useView();
  const journalId = lesson.journalId;
  const may = journalId !== null && role !== null && permits(PERMISSIONS, role, 'journal', 'view');
  const card = useQuery({
    ...lessonCardQuery(branchId, lesson.id),
    enabled: may && branchId !== null,
    retry: false,
  });
  // "Open the journal" follows the journal page's own read (approval correction 2): the card also
  // answers readers the journal page refuses (the lesson's teacher who holds no Teacher role, a
  // Teacher who reads plans of the subject and grade by profile); the button shows only when the
  // journal's read of the lesson's quarter answers and holds the lesson.
  const grid = useQuery({
    ...journalGridQuery(branchId, journalId ?? '', card.data?.plan.quarterId ?? null),
    enabled: card.data !== undefined && journalId !== null && branchId !== null,
    retry: false,
  });
  const opens = grid.data?.lessons.some((one) => one.id === lesson.id) === true;
  // A refusal (another class, no journal reading) shows nothing (decision 2); any other failure
  // says so in one line (`web.md`: a part that waits on a query tells loading from failure).
  const refused =
    card.error instanceof ApiFailure &&
    (card.error.code === 'journal_scope' || card.error.code.endsWith('not_found'));
  if (may && card.isError && !refused) {
    return (
      <p className="text-destructive" data-card-failed="">
        {failureText(t, card.error)}
      </p>
    );
  }
  if (!may || journalId === null || card.data === undefined) return null;
  return (
    <>
      {card.data.topic !== null && (
        <p data-topic="" className={cn(compact && 'truncate')}>
          <span className="text-muted-foreground">{t('timetable.views.topic')}: </span>
          {card.data.topic}
        </p>
      )}
      {opens && (
        <PageLink
          to="/journal/$journalId"
          params={{ journalId }}
          search={{ date: lesson.date }}
          icon={MenuBookIcon}
          // On a phone a lower button, so the lesson and its link fit above the tab bar.
          className={cn(compact && 'max-sm:h-8 max-sm:min-h-8 max-sm:py-1')}
          data-open-journal=""
        >
          {t('timetable.views.openJournal')}
        </PageLink>
      )}
    </>
  );
}

/** The clicked or tapped item of a view with every detail it has. */
export function LessonDetails({
  item,
  language,
  number,
  className,
  compact = false,
}: {
  item: Item;
  language: Language;
  /** Its soat or lesson number, or `null` (a lesson in no soat shows its time only). */
  number: number | null;
  className?: string;
  /** On a phone: small type, the lesson in fewer lines (`06`, On a phone: one screen). */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const marks = useLessonMarks();
  const date =
    item.kind === 'lesson'
      ? item.lesson.date
      : item.kind === 'exam'
        ? item.exam.date
        : item.busy.date;
  const people =
    item.kind !== 'lesson'
      ? ''
      : [
          item.lesson.replacedHere
            ? (item.lesson.substitution?.replaced?.name ?? '')
            : (item.lesson.teacher?.name ?? t('timetable.day.needsTeacher')),
          item.lesson.room === null
            ? t('timetable.day.needsRoom')
            : `${t('timetable.day.room')}: ${item.lesson.room.name}`,
        ]
          .filter((one) => one !== '')
          .join(' · ');
  const when = [
    `${weekdayName(language, weekdayOf(date))}, ${schoolDateText(date, language, false)}`,
    ...(number === null ? [] : [t('timetable.views.lessonNumber', { number })]),
    `${timeText(item.start)}–${timeText(item.end)}`,
  ].join(' · ');
  return (
    <section
      className={cn('grid gap-1 text-sm', compact && 'gap-0.5 text-xs', className)}
      data-details=""
      aria-live="polite"
    >
      <p className={cn('text-muted-foreground', compact && 'truncate')}>{when}</p>
      {item.kind === 'busy' && (
        <p>{t('timetable.views.busyIn', { branch: item.busy.branch.name })}</p>
      )}
      {item.kind === 'exam' && (
        <>
          <p className="font-semibold">
            {t('timetable.day.exam')} · {item.exam.title}
            {item.exam.subject !== null && <> · {item.exam.subject.names[language]}</>}
          </p>
          <p>
            {item.exam.rooms.map((one) => `${one.room.name}: ${one.units.join(', ')}`).join('; ')}
          </p>
        </>
      )}
      {item.kind === 'lesson' && (
        <>
          <p className={cn('flex min-w-0 items-center gap-1.5', !compact && 'font-semibold')}>
            <SubjectSwatch colour={item.lesson.subject.colour} />
            <span className="truncate">
              {[
                `${item.lesson.subject.names[language]} · ${item.lesson.unit.name}`,
                ...(compact ? [people] : []),
              ].join(' · ')}
            </span>
          </p>
          {!compact && <p>{people}</p>}
          {(marks(item.lesson).length > 0 || item.lesson.status !== null) && (
            <p className={cn('font-semibold', compact && 'truncate')}>
              {marks(item.lesson).join(' · ')}
              {marks(item.lesson).length > 0 && item.lesson.status !== null && ' · '}
              {item.lesson.status !== null && (
                <span data-status={item.lesson.status}>
                  {t(`journal.lessonStatus.${item.lesson.status}`)}
                </span>
              )}
            </p>
          )}
          <JournalPart lesson={item.lesson} compact={compact} />
        </>
      )}
    </section>
  );
}

/** The heading of a part of the side panel. */
export function PanelTitle({ children }: { children: React.ReactNode }) {
  return <h2 className={SECTION_TITLE}>{children}</h2>;
}
