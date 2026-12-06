import {
  PERMISSIONS,
  permits,
  timeText,
  type ClassAttendance,
  type ClassAttendanceStudent,
} from '@sodiq/shared';
import { Link } from '@tanstack/react-router';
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
  const { role } = useView();
  // The name opens the student's record where the chosen role reads students (the server scopes it).
  const opensRecord = role !== null && permits(PERMISSIONS, role, 'students', 'view');

  // The places (from 0) of a student's counted cells of one mark, and those attended (1 or 2).
  const placesOf = (student: ClassAttendanceStudent, marks: readonly number[]) =>
    student.cells.flatMap((cell, place) =>
      cell.kind === 'mark' && cell.counted && marks.includes(cell.mark) ? [place] : [],
    );
  // "2–4-soat" for consecutive soats, else "2, 4-soat"; a column with no soat by its start.
  const periods = (places: readonly number[]) => {
    const soats = places.map((place) => answer.columns[place]?.soat ?? null);
    // Lessons with no soat of the bell schedule are named by their starts alone.
    if (soats.some((soat) => soat === null)) {
      return places.map((place) => coverText(answer, place)).join(', ');
    }
    const first = soats[0];
    const last = soats[soats.length - 1];
    const run =
      soats.length > 1 &&
      soats.every((soat, index) => soat !== null && first != null && soat === first + index);
    return t('home.absentToday.periods', {
      count: places.length,
      list:
        run && first != null && last != null
          ? `${String(first)}–${String(last)}`
          : places.map((place) => coverText(answer, place)).join(', '),
    });
  };
  // The lines of a student (the frame): one for the 0s and one for the 3s.
  const linesOf = (student: ClassAttendanceStudent) => {
    const lines: { mark: 0 | 3; word: string; caption: string }[] = [];
    const absent = placesOf(student, [0]);
    if (absent.length > 0) {
      const present = placesOf(student, [1, 2]);
      const from = answer.columns[absent[0] ?? 0];
      lines.push({
        mark: 0,
        word: t('home.absentToday.absent'),
        caption:
          present.length === 0
            ? t('home.absentToday.wholeDay', { periods: periods(absent) })
            : [
                t('home.absentToday.absentFrom', {
                  periods: periods(absent),
                  time: from === undefined ? '' : timeText(from.start),
                }),
                // A lesson with no soat is named by its start (the 11.50 decision).
                present.some((place) => answer.columns[place]?.soat == null)
                  ? t('home.absentToday.wasAtTimes', {
                      list: present.map((place) => coverText(answer, place)).join(', '),
                    })
                  : t('home.absentToday.wasAt', {
                      count: present.length,
                      list: present.map((place) => coverText(answer, place)).join(', '),
                    }),
              ].join(' · '),
      });
    }
    const skipped = placesOf(student, [3]);
    if (skipped.length > 0) {
      lines.push({
        mark: 3,
        word: t('home.absentToday.skipped'),
        caption: skipped
          .flatMap((place) => {
            const column = answer.columns[place];
            const cell = student.cells[place];
            return column === undefined || cell === undefined
              ? []
              : [
                  column.soat === null
                    ? t('home.absentToday.skippedAt', {
                        subject: subjectOf(column, cell, language),
                        time: timeText(column.start),
                      })
                    : t('home.absentToday.skippedLine', {
                        lesson: columnName(column),
                        subject: subjectOf(column, cell, language),
                        time: timeText(column.start),
                      }),
                ];
          })
          .join('; '),
      });
    }
    return lines;
  };
  const columnsClass =
    'sm:grid-cols-[minmax(10rem,1.1fr)_minmax(12rem,1.6fr)_minmax(12rem,1.3fr)] sm:gap-4';

  return (
    <section
      className={`${PANEL} overflow-hidden px-0 pb-0`}
      data-absent-today={answer.classId ?? ''}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-6 pb-3">
        <h2 className={SECTION_TITLE}>{t('home.absentToday.title')}</h2>
        <span className="text-[0.8125rem]/[1.125rem] text-muted-foreground">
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
        <>
          <div
            aria-hidden="true"
            className={`hidden border-t border-border bg-muted px-6 py-2 text-[0.8125rem] font-semibold sm:grid ${columnsClass}`}
            data-absent-head="true"
          >
            <span>{t('home.absentToday.student')}</span>
            <span>{t('home.absentToday.lessons')}</span>
            <span>{t('home.absentToday.reason')}</span>
          </div>
          <ul className="grid">
            {listed.map((student) => {
              const category = student.reason?.category ?? null;
              const note = student.reason?.note ?? '';
              const name = studentNameOf(student);
              return (
                <li
                  key={student.id}
                  data-absent-student={student.id}
                  className={`grid gap-2 border-t border-border px-6 py-3 sm:items-center ${columnsClass}`}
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
                  <span className="grid gap-2">
                    {linesOf(student).map((line) => (
                      <span
                        key={line.mark}
                        className="flex items-center gap-2.5"
                        data-absent-line={line.mark}
                      >
                        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-destructive-bg px-1.5 text-[0.8125rem] font-semibold text-destructive">
                          {line.mark}
                        </span>
                        <span className="grid">
                          <span className="font-semibold">{line.word}</span>
                          <span className="text-[0.8125rem]/[1.125rem] text-muted-foreground">
                            {line.caption}
                          </span>
                        </span>
                      </span>
                    ))}
                  </span>
                  <span className="flex flex-wrap items-center gap-3">
                    {category !== null ? (
                      <span className="text-sm text-muted-foreground" data-absent-reason="true">
                        {note === ''
                          ? t(`journal.absences.categories.${category}`)
                          : t('home.absentToday.reasonNote', {
                              category: t(`journal.absences.categories.${category}`),
                              note,
                            })}
                      </span>
                    ) : (
                      <span className="text-sm text-warning" data-absent-reason="none">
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
        </>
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
