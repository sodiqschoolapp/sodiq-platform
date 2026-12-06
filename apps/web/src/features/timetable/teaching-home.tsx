import { HOME_KIND, PERMISSIONS, permits } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarMonthIcon, CampaignIcon, FactCheckIcon } from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink } from '@/components/page-links';
import { ErrorState, LoadingOutline } from '@/components/states';
import { FOCUS_RING, PANEL } from '@/components/ui/control';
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
 * The one header of the teaching and Tutor homes as design D (task 11.45; owner, 4 December 2026:
 * "build D on both"): today's date as the title, the quarter's end and the school days left under
 * it, and at the right the quiet links "My timetable for the week" (the week is on the views page)
 * and the announcements. At phone width "My timetable" is left out where the tab bar's Timetable
 * opens the same views page (a role that reads no draft, `use-menu.ts`). Before the answer, and
 * on its failure, the page's name.
 */
export function TeachingHomeHeader() {
  const { t, i18n } = useTranslation();
  const { branchId, role } = useView();
  const phone = !useMinWidth(SM);
  const tabOpensViews = role !== null && !permits(PERMISSIONS, role, 'timetable', 'view');
  // Task 11.7: the announcements addressed to the person, from the home of every staff role.
  const reads = role !== null && permits(PERMISSIONS, role, 'announcements_feed', 'view');
  // Task 11.50: the Tutor's home links to the Class attendance page (the proposed `08` text).
  const attendance =
    role !== null &&
    HOME_KIND[role] === 'tutor' &&
    permits(PERMISSIONS, role, 'class_attendance', 'view');
  const language = languageOf(i18n.language);
  const home = useQuery(teachingHomeQuery(branchId));
  const data = home.data;
  // The date shown as the title; the page's heading stays "Home" for a screen reader.
  const shown =
    data === undefined
      ? undefined
      : `${weekdayName(language, weekdayOf(data.today))}, ${schoolDateText(data.today, language, false)}`;
  const under =
    data === undefined
      ? undefined
      : data.quarter === null
        ? t('home.teachingDay.holidays')
        : t('home.teachingDay.quarterLeft', {
            number: data.quarter.number,
            date: schoolDateText(data.quarter.endDate, language, false),
            count: data.quarter.schoolDaysLeft,
          });
  const week = !(phone && tabOpensViews);
  // Task 11.51 (the design file, The Tutor's home; frame "Home · absent and skipped today"): the
  // Tutor's and Class teacher's home takes its pages as related pages, "My weekly timetable",
  // "Class attendance" and the announcements; the teaching home keeps design D's quiet links.
  if (role !== null && HOME_KIND[role] === 'tutor') {
    return (
      <PageHeader
        title={t('home.title')}
        {...(shown === undefined ? {} : { shown })}
        {...(under === undefined ? {} : { under })}
        {...(week || reads || attendance
          ? {
              related: (
                <>
                  {week && (
                    <PageLink to="/timetable/views" icon={CalendarMonthIcon}>
                      {t('home.teachingDay.myWeek')}
                    </PageLink>
                  )}
                  {attendance && (
                    <PageLink to="/journal/class-attendance" icon={FactCheckIcon}>
                      {t('journal.classAttendance.title')}
                    </PageLink>
                  )}
                  {reads && (
                    <PageLink to="/announcements" icon={CampaignIcon}>
                      {t('announcements.title')}
                    </PageLink>
                  )}
                </>
              ),
            }
          : {})}
      />
    );
  }
  return (
    <PageHeader
      title={t('home.title')}
      {...(shown === undefined ? {} : { shown })}
      {...(under === undefined ? {} : { under })}
      {...(week || reads || attendance
        ? {
            actions: (
              <span className="flex flex-wrap items-center gap-x-5" data-home-links="true">
                {week && (
                  <Link to="/timetable/views" className={HOME_LINK} data-home-week="true">
                    {t('home.teachingDay.myWeek')}
                  </Link>
                )}
                {attendance && (
                  <Link
                    to="/journal/class-attendance"
                    className={HOME_LINK}
                    data-home-class-attendance="true"
                  >
                    {t('journal.classAttendance.title')}
                  </Link>
                )}
                {reads && (
                  <Link to="/announcements" className={HOME_LINK}>
                    {t('announcements.title')}
                  </Link>
                )}
              </span>
            ),
          }
        : {})}
    />
  );
}

/** The header's links of design D: quiet text links, underlined, a finger's height on a phone. */
const HOME_LINK = cn(
  'inline-flex min-h-11 items-center text-sm font-semibold text-link underline underline-offset-4 sm:min-h-0',
  FOCUS_RING,
);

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
          today={data.today}
          tomorrow={data.tomorrow}
        />
      </div>
      {hasRight && <div className="grid min-w-0 gap-6">{right}</div>}
    </div>
  );
}
