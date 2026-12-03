import { PERMISSIONS, permits } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarMonthIcon } from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink } from '@/components/page-links';
import { ErrorState, LoadingOutline } from '@/components/states';
import { PANEL } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { schoolDateText, weekdayName } from '@/lib/dates';
import { SM, useMinWidth } from '@/lib/use-min-width';
import {
  itemsOf,
  RequestsPart,
  TodayPart,
  TomorrowPart,
  UnfinishedPart,
  weekdayOf,
  type Language,
} from './teaching-home-parts';
import { teachingHomeQuery } from './timetable-api';

const languageOf = (language: string): Language =>
  language === 'ru' || language === 'en' ? language : 'uz';

/** How often the today list looks at the time again: a re-render, never a call to the API. */
const NOW_TICK_MS = 30_000;

/**
 * The server's time now (task 10.7): the moment the home answer carried (`now`, the injected
 * clock, the demo clock where it is on) moved on by the time since the answer arrived, so a
 * browser whose own clock is wrong still marks the right lesson. A timer draws the page again;
 * it asks the server nothing (`.claude/rules/web.md`: nothing calls the API on a timer).
 */
function useServerNow(now: string | undefined, receivedAt: number): number | null {
  // The browser's clock as last looked at, kept in state so a render stays pure.
  const [looked, setLooked] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setLooked(Date.now());
    }, NOW_TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  // An answer newer than the last look is taken at its own moment.
  return now === undefined ? null : Date.parse(now) + Math.max(0, looked - receivedAt);
}

/**
 * The one header of the teaching and Tutor homes (task 11.45, design D; review finding 5 of the
 * plan): the home's title with today's date, the quarter's end and the school days left as its
 * short fact, and "My timetable" among the related pages (the week is on the views page), then the
 * home's other related pages (the announcements). Before the answer, and on its failure, no fact.
 */
export function TeachingHomeHeader({ related }: { related?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { branchId, role } = useView();
  // At phone width "My timetable" is left out where the tab bar's Timetable opens the same views
  // page (a role that reads no draft, `use-menu.ts`): the row then holds the announcements whole
  // (owner, 3 December 2026).
  const phone = !useMinWidth(SM);
  const tabOpensViews = role !== null && !permits(PERMISSIONS, role, 'timetable', 'view');
  const language = languageOf(i18n.language);
  const home = useQuery(teachingHomeQuery(branchId));
  const data = home.data;
  // Task 11.45, design D: the date and the quarter's line; the title stays the page's name, with
  // the date as its short fact on the same line (`docs/design-system.md`, Page: "Monday, 12 October").
  const fact =
    data === undefined
      ? undefined
      : [
          `${weekdayName(language, weekdayOf(data.today))}, ${schoolDateText(data.today, language, false)}`,
          data.quarter === null
            ? t('home.teachingDay.holidays')
            : t('home.teachingDay.quarterLeft', {
                number: data.quarter.number,
                date: schoolDateText(data.quarter.endDate, language, false),
                count: data.quarter.schoolDaysLeft,
              }),
        ].join(' · ');
  return (
    <PageHeader
      title={t('home.title')}
      {...(fact === undefined ? {} : { fact })}
      related={
        <>
          {!(phone && tabOpensViews) && (
            <PageLink to="/timetable/views" icon={CalendarMonthIcon}>
              {t('home.teachingDay.myTimetable')}
            </PageLink>
          )}
          {related}
        </>
      }
    />
  );
}

/**
 * The home page of a person who teaches as design D (task 11.45; the owner's canvas "Teacher home
 * options", Round 2): Today's lessons always; Unfinished lessons, Tomorrow and Your edit requests
 * each only in its condition. From 1024 px two columns, Tomorrow and the requests at the right;
 * below, one column in the same order. `06`, Teachers who work in several branches: today's
 * lessons from all branches together in time order, each labelled with its branch.
 */
export function TeachingHome(): React.JSX.Element {
  const { i18n } = useTranslation();
  const { branchId } = useView();
  const language = languageOf(i18n.language);
  const home = useQuery(teachingHomeQuery(branchId));
  const now = useServerNow(home.data?.now, home.dataUpdatedAt);
  if (home.isError) {
    return (
      <section className={PANEL}>
        <ErrorState error={home.error} onRetry={() => void home.refetch()} />
      </section>
    );
  }
  if (home.data === undefined) {
    return (
      <section className={PANEL}>
        <LoadingOutline />
      </section>
    );
  }
  const data = home.data;
  const items = itemsOf(data);
  const today = items.filter((item) => item.at.today);
  const tomorrow = items.filter((item) => !item.at.today && item.at.date === data.tomorrow);
  const named =
    new Set([
      ...items.map((item) => item.at.branch.id),
      ...data.unfinished.map((row) => row.branch.id),
      ...data.unlocks.map((one) => one.branch.id),
    ]).size > 1;
  const right = [
    <TomorrowPart
      key="tomorrow"
      tomorrow={data.tomorrow}
      items={tomorrow}
      named={named}
      language={language}
    />,
    <RequestsPart
      key="requests"
      unlocks={data.unlocks}
      named={named}
      language={language}
      timeZones={data.timeZones}
    />,
  ];
  const hasRight =
    data.unlocks.length > 0 ||
    tomorrow.some(
      (item) => item.kind === 'lesson' && item.at.cancelCause === null && !item.at.replacedHere,
    );
  return (
    <div
      className={
        hasRight ? 'grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21.25rem]' : 'grid gap-6'
      }
      data-home-teaching="true"
    >
      <div className="grid min-w-0 gap-6">
        <TodayPart home={data} items={today} now={now} named={named} language={language} />
        <UnfinishedPart
          rows={data.unfinished}
          named={named}
          language={language}
          timeZones={data.timeZones}
        />
      </div>
      {hasRight && <div className="grid min-w-0 gap-6">{right}</div>}
    </div>
  );
}
