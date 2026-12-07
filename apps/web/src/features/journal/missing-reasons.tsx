import { listName, PERMISSIONS, permits, type StudentAbsenceDay } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FactCheckIcon } from '@/components/icons';
import { PageLink } from '@/components/page-links';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { schoolDateText, weekdayName } from '@/lib/dates';
import { SM, useMinWidth } from '@/lib/use-min-width';
import { LoadedDayCard } from './class-attendance-card';
import { DayLessons, MISSING_FILTER, useAgo } from './class-attendance-reasons';
import { weekdayOf } from './journal-grid';
import { studentAbsencesQuery } from './journal-api';
import { ShortName } from './short-name';
import { shortNames } from './short-names';
import { shownName } from '@/lib/shown-name';

/** The rows the home shows; the rest are in the Sabablar tab (the design, frame "Home"). */
export const MISSING_SHOWN = 5;

const studentName = (day: StudentAbsenceDay) =>
  listName({ firstName: day.student.firstName, lastName: day.student.lastName });

/**
 * "Sababi yozilmagan yoʻqliklar" on the Tutor's and the Class teacher's home (task 11.52; `08`,
 * Home pages by role, the Tutor row; the owner, 6 December 2026): the earlier days of the open
 * quarter on which a student of own classes had a 0 or 3 and no reason is written, oldest first,
 * five of them; "Sabab yozish" opens the same card as Class attendance, and the button under them
 * opens its Sabablar tab on the days with no reason yet. Today's days are in the list above, so
 * nothing shows twice. Shown only when there is one. The server reads the own classes (no class
 * named: All classes of a Tutor) and decides each row's rights (`canEdit`).
 */
export function MissingReasons(): React.JSX.Element | null {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { branchId, role } = useView();
  const ago = useAgo();
  const phone = !useMinWidth(SM);
  const list = useQuery(studentAbsencesQuery(branchId, { quarter: 'current' }));
  const [open, setOpen] = useState<{ day: StudentAbsenceDay; anchor: HTMLElement } | null>(null);
  const close = useCallback(() => {
    setOpen(null);
  }, [setOpen]);
  // The name opens the student's record where the chosen role reads students (the server scopes it).
  const opensRecord = role !== null && permits(PERMISSIONS, role, 'students', 'view');

  if (list.isError) {
    return (
      <section className={PANEL}>
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      </section>
    );
  }
  const data = list.data;
  if (data === undefined) return null;
  const days = data.days
    .filter((day) => day.reason === null && day.lessons.length > 0 && day.date < data.today)
    .sort(
      (one, other) =>
        one.date.localeCompare(other.date) || studentName(one).localeCompare(studentName(other)),
    );
  if (days.length === 0) return null;
  const shown = days.slice(0, MISSING_SHOWN);
  const more = days.length - shown.length;
  const quarter = data.quarters.find((one) => one.id === data.quarterId);
  const severalClasses = data.classes.length > 1;
  // At phone width the same table in smaller type (the owner, 7 December 2026, the design "Mobile
  // fixes", frame "Absences C": "keep the exact table ... make texts smaller"), with the short names.
  const columns = phone
    ? 'grid-cols-[5rem_4.25rem_minmax(0,1fr)_4.75rem] gap-1 px-3'
    : 'grid-cols-[minmax(10rem,1.1fr)_minmax(9rem,0.9fr)_minmax(12rem,1.6fr)_8rem] gap-4 px-6';
  const short = shortNames(shown.map((day) => day.student));
  const caption = phone ? 'text-[0.6875rem]/[0.875rem]' : 'text-[0.8125rem]/[1.125rem]';

  return (
    <section className={`${PANEL} overflow-hidden px-0 pb-0`} data-missing-reasons="true">
      <div
        className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-3 ${phone ? 'px-3' : 'px-6'}`}
      >
        <h2 className={SECTION_TITLE}>{t('home.missingReasons.title')}</h2>
        <span className={`${caption} text-muted-foreground`}>
          {quarter === undefined
            ? t('home.missingReasons.count', { count: days.length })
            : t('home.missingReasons.caption', {
                count: days.length,
                number: quarter.number,
                date: schoolDateText(quarter.end, language, false),
              })}
        </span>
      </div>
      <div
        aria-hidden="true"
        className={`grid border-t border-border bg-muted py-2 font-semibold ${phone ? 'text-[0.6875rem]' : 'text-[0.8125rem]'} ${columns}`}
      >
        <span>{t('home.missingReasons.student')}</span>
        <span>{t('home.missingReasons.day')}</span>
        <span>{t('home.missingReasons.lessons')}</span>
        <span />
      </div>
      <ul className="grid">
        {shown.map((day) => {
          const name = studentName(day);
          const nameShown = phone ? (short.get(day.student.id) ?? name) : name;
          const named = nameShown === name ? undefined : name;
          return (
            <li
              key={`${day.student.id}/${day.date}`}
              data-missing-day={day.date}
              data-missing-student={day.student.id}
              className={`grid items-center border-t border-border ${phone ? 'py-2 text-xs' : 'py-3'} ${columns}`}
              data-phone={phone ? 'true' : undefined}
            >
              <span className="grid">
                {opensRecord ? (
                  <Link
                    to="/people/students"
                    search={{ open: day.student.id }}
                    className="font-semibold [overflow-wrap:anywhere] text-link underline-offset-4 hover:underline"
                    title={named}
                    data-missing-name="true"
                  >
                    <ShortName shown={nameShown} name={named} />
                  </Link>
                ) : (
                  <span
                    className="font-semibold [overflow-wrap:anywhere]"
                    title={named}
                    data-missing-name="true"
                  >
                    <ShortName shown={nameShown} name={named} />
                  </span>
                )}
                {severalClasses && (
                  <span className={`${caption} text-muted-foreground`}>{day.class.name}</span>
                )}
              </span>
              <span className="grid">
                <span className="font-semibold">
                  {t('journal.classAttendance.reasons.day', {
                    weekday: phone
                      ? t(
                          `dates.weekdaysShort.${String(weekdayOf(day.date))}` as 'dates.weekdaysShort.1',
                        )
                      : weekdayName(language, weekdayOf(day.date)),
                    date: schoolDateText(day.date, language, false),
                  })}
                </span>
                <span className={`${caption} text-muted-foreground`}>
                  {ago(day.date, data.today)}
                </span>
              </span>
              <DayLessons day={day} compact={phone} />
              <span>
                {day.canEdit && (
                  <Button
                    variant="secondary"
                    size="sm"
                    // At phone width the column is narrow: the button keeps its size and shows
                    // "Sabab", its name the whole "Sabab yozish" (design-system.md, Tables at phone
                    // width).
                    className={phone ? 'w-full min-w-0 px-2' : 'min-w-28'}
                    aria-label={
                      phone
                        ? shownName(
                            t('home.missingReasons.write'),
                            t('journal.classAttendance.reasons.action'),
                          )
                        : undefined
                    }
                    aria-haspopup="dialog"
                    data-write-reason="true"
                    onClick={(event) => {
                      setOpen({ day, anchor: event.currentTarget });
                    }}
                  >
                    {!phone
                      ? t('home.missingReasons.write')
                      : t('journal.classAttendance.reasons.action')}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <div className={`border-t border-border pt-3 pb-4 ${phone ? 'px-3' : 'px-6'}`}>
        <PageLink
          to="/journal/class-attendance"
          search={{ tab: 'reasons', f: { ...MISSING_FILTER } }}
          icon={FactCheckIcon}
          wide
          data-missing-all="true"
        >
          {more > 0
            ? t('home.missingReasons.allMore', { count: more })
            : t('home.missingReasons.all')}
        </PageLink>
      </div>
      {open !== null && (
        <LoadedDayCard
          classId={open.day.class.id}
          date={open.day.date}
          studentId={open.day.student.id}
          anchor={open.anchor}
          onClose={close}
        />
      )}
    </section>
  );
}
