import type { CardExemption, CardLesson, StudentCard } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { Logo } from '@/components/brand/logo';
import { LanguageChooser } from '@/components/language-chooser';
import { initialsOf, PersonPhoto } from '@/components/person-photo';
import { LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import { languageOf } from '@/i18n/i18n';
import { momentDateText, schoolDateText } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { studentCardPhotoQuery, studentCardQuery } from './student-cards-api';

/**
 * Tells search engines not to list the page (`04`, The card page), beside the server's
 * `X-Robots-Tag`; taken away when the page closes.
 */
function useNoIndex(): void {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.append(meta);
    return () => {
      meta.remove();
    };
  }, []);
}

/** The time of a moment on the 24-hour clock, in the device's time zone. */
function timeOf(iso: string): string {
  const moment = new Date(iso);
  return `${String(moment.getHours()).padStart(2, '0')}:${String(moment.getMinutes()).padStart(2, '0')}`;
}

/**
 * The student card page (docs/spec/04-people.md, Student cards; task 11.64): opened from the
 * card's QR code, with no sign-in. It shows only what `04` names; any key that does not work
 * shows "This card is not valid" alone. In the browser's language, with a switch.
 */
export function CardPage() {
  const { t } = useTranslation();
  const { key } = useParams({ from: '/card/$key' });
  useNoIndex();
  const card = useQuery(studentCardQuery(key));

  let body;
  if (card.isPending) {
    body = <LoadingOutline lines={5} />;
  } else if (card.isError) {
    const code = card.error instanceof ApiFailure ? card.error.code : null;
    body =
      code === 'card_not_valid' || code === 'not_found' ? (
        <p role="alert" className="text-center text-lg font-semibold" data-card="not-valid">
          {t('studentCards.page.notValid')}
        </p>
      ) : (
        <div className="grid justify-items-center gap-3 text-center">
          <p role="alert">
            {code === 'too_many_attempts'
              ? t('studentCards.page.tooMany')
              : t('studentCards.page.failed')}
          </p>
          {code !== 'too_many_attempts' && (
            <Button onClick={() => void card.refetch()}>{t('studentCards.page.retry')}</Button>
          )}
        </div>
      );
  } else {
    body = <CardBody cardKey={key} card={card.data} />;
  }

  return (
    <main className="min-h-dvh bg-background px-4 py-6 text-foreground">
      <div className="mx-auto grid w-full max-w-md gap-4">
        <header className="flex items-center justify-between gap-3">
          {/* The colour logo on white; the on-dark one on the dark theme's navy (Logo). The logo
              holds the school's name; the words are for a screen reader. */}
          <div className="flex items-center">
            <Logo variant="horizontal" className="h-8 dark:hidden" />
            <Logo variant="horizontal-on-dark" className="hidden h-8 dark:block" />
            <span className="sr-only" data-card="school">
              {t('studentCards.page.school')}
            </span>
          </div>
          <LanguageChooser />
        </header>
        <section className={cn(PANEL, 'grid gap-5 p-5')} aria-label={t('studentCards.page.title')}>
          {body}
        </section>
      </div>
    </main>
  );
}

function CardBody({ cardKey, card }: { cardKey: string; card: StudentCard }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n);
  const name = `${card.firstName} ${card.lastName}`;
  return (
    <>
      <div className="grid justify-items-center gap-3 text-center">
        <PersonPhoto
          size="lg"
          name={t('studentCards.page.photo', { name })}
          initials={initialsOf(card.firstName, card.lastName)}
          photo={card.hasPhoto ? studentCardPhotoQuery(cardKey, true) : null}
        />
        <h1 className="font-heading text-2xl font-semibold" data-card="name">
          {name}
        </h1>
        <WhereNow card={card} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-muted-foreground">{t('studentCards.page.uid')}</dt>
        <dd className="font-medium tabular-nums" data-card="uid">
          {card.uid ?? '—'}
        </dd>
        <dt className="text-muted-foreground">{t('studentCards.page.branch')}</dt>
        <dd className="font-medium" data-card="branch">
          {card.branch}
        </dd>
        <dt className="text-muted-foreground">{t('studentCards.page.class')}</dt>
        <dd className="font-medium" data-card="class">
          {card.className ?? t('studentCards.page.noClass')}
        </dd>
      </dl>
      <div className="grid gap-2">
        <h2 className={SECTION_TITLE}>{t('studentCards.page.exemptions')}</h2>
        {card.exemptions.length === 0 ? (
          <p className="text-muted-foreground" data-card="no-exemptions">
            {t('studentCards.page.noExemptions')}
          </p>
        ) : (
          <ul className="grid gap-1.5" data-card="exemptions">
            {card.exemptions.map((one, index) => (
              <li key={index}>
                <ExemptionLine exemption={one} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-sm text-muted-foreground" data-card="read-at">
        {t('studentCards.page.readAt', {
          time: timeOf(card.readAt),
          date: momentDateText(language, card.readAt),
        })}
      </p>
    </>
  );
}

/**
 * Where the student should be at the moment the page was read (`04`, The card page; task
 * 11.65): "Now:" a lesson, or "Free now" (exempt from the lesson under way); "Next:" the next
 * lesson of the day, or "No more lessons today". No teacher is shown.
 */
function WhereNow({ card }: { card: StudentCard }) {
  const { t } = useTranslation();
  return (
    <div className="grid w-full gap-1.5 rounded-md bg-muted px-3 py-2 text-left" data-card="where">
      <p data-card="now">
        {card.now.kind === 'lesson' ? (
          <>
            <span className="font-semibold">{t('studentCards.page.now')}: </span>
            <LessonText lesson={card.now.lesson} />
          </>
        ) : (
          <>
            <span className="font-semibold">{t('studentCards.page.freeNow')}</span>
            {card.now.exempt && (
              <span className="text-muted-foreground">, {t('studentCards.page.exemptNow')}</span>
            )}
          </>
        )}
      </p>
      <p data-card="next">
        {card.next === null ? (
          <span className="text-muted-foreground">{t('studentCards.page.noMoreLessons')}</span>
        ) : (
          <>
            <span className="font-semibold">{t('studentCards.page.next')}: </span>
            <LessonText lesson={card.next} />
            {card.next.exempt && (
              <span className="text-muted-foreground"> · {t('studentCards.page.nextExempt')}</span>
            )}
          </>
        )}
      </p>
    </div>
  );
}

/** "Mathematics, room 204, period 3, 10:00–10:45" in the page's language. */
function LessonText({ lesson }: { lesson: CardLesson }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n);
  const room =
    lesson.room === null
      ? t('studentCards.page.noRoom')
      : t('studentCards.page.room', { room: lesson.room });
  const time =
    lesson.soat === null
      ? t('studentCards.page.lessonTimes', { start: lesson.start, end: lesson.end })
      : t('studentCards.page.lessonSoat', {
          soat: lesson.soat,
          start: lesson.start,
          end: lesson.end,
        });
  return (
    <span>
      {lesson.subject[language]}, {room}, {time}
    </span>
  );
}

function ExemptionLine({ exemption }: { exemption: CardExemption }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n);
  const subjects = exemption.allSubjects
    ? t('studentCards.page.allSubjects')
    : exemption.subjects.map((one) => one[language]).join(', ');
  const { end } = exemption;
  let ends: string;
  switch (end.kind) {
    case 'until':
      ends = t('studentCards.page.until', { date: schoolDateText(end.date, language) });
      break;
    case 'year_end':
      ends = t('studentCards.page.yearEnd');
      break;
    case 'lessons': {
      const numbers = end.lessons.map(String);
      const last = numbers.pop() ?? '';
      const list =
        numbers.length === 0 ? last : `${numbers.join(', ')}${t('studentCards.page.and')}${last}`;
      ends = t('studentCards.page.lessons', { list });
      break;
    }
    case 'times':
      ends = t('studentCards.page.times', { start: end.start, end: end.end });
      break;
  }
  return (
    <span>
      <span className="font-medium">{subjects}</span>
      <span className="text-muted-foreground"> · {ends}</span>
    </span>
  );
}
