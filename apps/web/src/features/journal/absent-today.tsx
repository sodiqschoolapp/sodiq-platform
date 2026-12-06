import { timeText, type ClassAttendance, type ClassAttendanceStudent } from '@sodiq/shared';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WarningIcon } from '@/components/icons';
import { ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import {
  DayCard,
  coverText,
  languageOf,
  useColumnName,
  studentNameOf,
  subjectOf,
} from './class-attendance-card';
import { classAttendanceQuery } from './journal-api';

/**
 * The Tutor's (and the Class teacher's) home: who was absent (0) or skipped a lesson (3) today
 * (task 11.50; the proposed `08` text, the Tutor row; frame "Home · absent and skipped today").
 * One panel per own class, from the Class attendance route with `own` (the classes of the
 * person's Tutor rows in force, plan decision 8); "Write the reason" opens the same card.
 */
export function AbsentToday(): React.JSX.Element {
  const { branchId } = useView();
  const first = useQuery(classAttendanceQuery(branchId, { own: 'true' }));
  const others = (first.data?.classes ?? []).slice(1);
  const rest = useQueries({
    queries: others.map((one) => classAttendanceQuery(branchId, { classId: one.id, own: 'true' })),
  });
  if (first.isError) {
    return (
      <section className={PANEL}>
        <ErrorState error={first.error} onRetry={() => void first.refetch()} />
      </section>
    );
  }
  if (first.data === undefined) return <LoadingOutline />;
  if (first.data.classId === null) return <></>;
  return (
    <>
      <ClassPanel answer={first.data} />
      {rest.map((one, index) =>
        one.isError ? (
          <section key={others[index]?.id ?? index} className={PANEL}>
            <ErrorState error={one.error} onRetry={() => void one.refetch()} />
          </section>
        ) : one.data === undefined ? (
          <LoadingOutline key={others[index]?.id ?? index} />
        ) : (
          <ClassPanel key={one.data.classId ?? index} answer={one.data} />
        ),
      )}
    </>
  );
}

/** One own class's students with a counted 0 or 3 today. */
function ClassPanel({ answer }: { answer: ClassAttendance }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const columnName = useColumnName();
  const [open, setOpen] = useState<{ student: string; anchor: HTMLElement } | null>(null);
  const close = useCallback(() => {
    setOpen(null);
  }, []);
  const listed = answer.students.filter((one) => one.covers.length > 0);
  // Each held lesson with no attendance yet, a group of a parallel soat on its own.
  const missing = answer.columns.flatMap((column) =>
    column.lessons
      .filter((lesson) => column.notEntered.includes(lesson.id))
      .map((lesson) => ({ column, lesson })),
  );
  const openStudent = answer.students.find((one) => one.id === open?.student);

  const lessonsOf = (student: ClassAttendanceStudent) => {
    const absent = student.cells.some(
      (cell) => cell.kind === 'mark' && cell.counted && cell.mark === 0,
    );
    const subjects = answer.columns.flatMap((column, index) => {
      const cell = student.cells[index];
      return cell !== undefined &&
        cell.kind === 'mark' &&
        cell.counted &&
        (cell.mark === 0 || cell.mark === 3)
        ? [subjectOf(column, cell, language)]
        : [];
    });
    return { absent, subjects };
  };

  return (
    <section
      className={`${PANEL} overflow-hidden px-0 pb-0`}
      data-absent-today={answer.classId ?? ''}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-6 pb-3">
        <h2 className={SECTION_TITLE}>{t('home.absentToday.title')}</h2>
        <span className="text-sm text-muted-foreground">
          {t('home.absentToday.students', {
            class: answer.className ?? '',
            count: listed.length,
          })}
        </span>
      </div>
      {listed.length === 0 ? (
        <p className="border-t border-border px-6 py-3 text-sm text-muted-foreground">
          {t('home.absentToday.none')}
        </p>
      ) : (
        <ul className="grid">
          {listed.map((student) => {
            const { absent, subjects } = lessonsOf(student);
            const category = student.reason?.category ?? null;
            return (
              <li
                key={student.id}
                data-absent-student={student.id}
                className="grid gap-2 border-t border-border px-6 py-3 sm:grid-cols-[minmax(10rem,1.1fr)_minmax(12rem,1.6fr)_minmax(12rem,1.3fr)] sm:items-center sm:gap-4"
              >
                <span className="font-semibold">{studentNameOf(student)}</span>
                <span className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-destructive-bg px-1.5 text-sm font-semibold text-destructive">
                    {absent ? '0' : '3'}
                  </span>
                  <span className="grid">
                    <span className="font-semibold">
                      {absent ? t('home.absentToday.absent') : t('home.absentToday.skipped')}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {t('home.absentToday.lessonsLine', {
                        periods: t('home.absentToday.periods', {
                          count: student.covers.length,
                          list: student.covers.map((place) => coverText(answer, place)).join(', '),
                        }),
                        subjects: subjects.join(', '),
                      })}
                    </span>
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  {category !== null ? (
                    <span className="text-sm text-muted-foreground" data-absent-reason="true">
                      {t(`journal.absences.categories.${category}`)}
                    </span>
                  ) : (
                    <span className="text-sm font-semibold text-warning" data-absent-reason="none">
                      {t('home.absentToday.notEntered')}
                    </span>
                  )}
                  {answer.editsReasons && category === null && (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-haspopup="dialog"
                      onClick={(event) => {
                        setOpen({ student: student.id, anchor: event.currentTarget });
                      }}
                    >
                      {t('home.absentToday.write')}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {missing.map(({ column, lesson }) => (
        <p
          key={lesson.id}
          data-attendance-missing="true"
          className="flex items-center gap-2 border-t border-border bg-warning-bg px-6 py-3 text-sm text-warning"
        >
          <WarningIcon className="size-5 shrink-0" aria-hidden="true" />
          {t('home.absentToday.missing', {
            lesson: columnName(column),
            subject:
              lesson.group === null
                ? lesson.subject[language]
                : `${lesson.subject[language]} · ${lesson.group}`,
            time: timeText(column.start),
          })}
        </p>
      ))}
      {open !== null && openStudent !== undefined && (
        <DayCard answer={answer} student={openStudent} anchor={open.anchor} onClose={close} />
      )}
    </section>
  );
}
