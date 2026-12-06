import {
  type ClassAttendance,
  type ClassAttendanceCell,
  type ClassAttendanceColumn,
  type ClassAttendanceWeek,
} from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FailureAlert } from '@/components/failure-alert';
import { EmptyState } from '@/components/states';
import { PANEL } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { schoolDateText, weekdayName } from '@/lib/dates';
import {
  DayCard,
  cellText,
  cellTint,
  languageOf,
  opensReason,
  studentNameOf,
  subjectOf,
  useColumnName,
  useShortWord,
  nameColumnWidth,
} from './class-attendance-card';
import { weekdayOf } from './journal-grid';
import { classAttendanceQuery } from './journal-api';

/** The width of a lesson's square in a day of the week, with its gap. */
const SQUARE = 22;

/** A day's column: its lessons' squares, at least 120 wide. */
const dayWidth = (columns: number) => Math.max(120, columns * SQUARE + 24);

/**
 * The week of a class (task 11.52; `07`, Class attendance, Week; the owner, 6 December 2026: marks
 * only): the students in rows, the school days in columns, each day one small square per lesson in
 * soat order with the mark as the day draws it, each row ending with the week's lessons attended
 * out of those marked; a day's name opens that day; a 0 or 3 opens the card of its day. Every figure
 * is the server's (`dailyAttendance`).
 */
export function WeekGrid({ answer, week }: { answer: ClassAttendance; week: ClassAttendanceWeek }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const shortWord = useShortWord();
  const columnName = useColumnName();
  const { branchId } = useView();
  const [open, setOpen] = useState<{
    date: string;
    student: string;
    anchor: HTMLElement;
  } | null>(null);
  const close = useCallback(() => {
    setOpen(null);
  }, [setOpen]);
  // The card of a day is drawn from that day's own answer (its reason, its rights, its "covers").
  const day = useQuery({
    ...classAttendanceQuery(branchId, {
      ...(answer.classId === null ? {} : { classId: answer.classId }),
      date: open?.date ?? answer.date,
    }),
    enabled: branchId !== null && open !== null,
  });

  if (week.students.length === 0 || week.days.length === 0) {
    return (
      <div className={PANEL}>
        <EmptyState
          title={t('journal.classAttendance.title')}
          text={
            week.days.length === 0
              ? t('journal.classAttendance.week.noDays')
              : t('journal.classAttendance.noStudents')
          }
        />
      </div>
    );
  }
  const nameWidth = nameColumnWidth(week.students.map(studentNameOf));
  const widths = week.days.map((one) => dayWidth(one.columns.length));
  const dayName = (date: string) => weekdayName(i18n.language, weekdayOf(date));
  const dayStudent =
    open === null || day.data?.date !== open.date
      ? undefined
      : day.data.students.find((one) => one.id === open.student);

  return (
    <div className="rounded-xl bg-card" data-class-attendance-week="true">
      <div className="overflow-x-auto rounded-xl">
        <table
          className="w-full table-fixed border-collapse text-left"
          style={{
            minWidth: 40 + nameWidth + widths.reduce((sum, one) => sum + one, 0) + 100,
          }}
        >
          <colgroup>
            <col className="w-10" />
            <col style={{ width: nameWidth }} />
            {week.days.map((one, index) => (
              <col key={one.date} style={{ width: widths[index] }} />
            ))}
            <col className="w-[100px]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-muted align-top text-[0.8125rem]/[1.125rem]">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-muted px-2.5 py-3 font-normal text-muted-foreground"
              >
                {t('journal.classAttendance.number')}
              </th>
              <th scope="col" className="sticky left-10 z-10 bg-muted px-2.5 py-3 font-semibold">
                {t('journal.classAttendance.student')}
              </th>
              {week.days.map((one) => (
                <th
                  scope="col"
                  key={one.date}
                  data-week-day={one.date}
                  data-today={one.date === answer.today ? 'true' : undefined}
                  className={`border-l border-border p-2.5 font-normal ${one.date === answer.today ? 'bg-today' : 'bg-muted'}`}
                >
                  <Link
                    to="/journal/class-attendance"
                    search={{
                      ...(answer.classId === null ? {} : { class: answer.classId }),
                      ...(one.date === answer.today ? {} : { date: one.date }),
                    }}
                    aria-label={t('journal.classAttendance.week.openDay', {
                      day: `${dayName(one.date)}, ${schoolDateText(one.date, i18n.language, false)}`,
                    })}
                    className="font-bold text-link underline-offset-4 hover:underline"
                  >
                    {dayName(one.date)}
                  </Link>
                  <div className="text-muted-foreground">
                    {schoolDateText(one.date, i18n.language, false)}
                  </div>
                  <div className="text-muted-foreground">
                    {one.columns.length === 0
                      ? t('journal.classAttendance.week.noLessons')
                      : t('journal.classAttendance.week.lessons', { count: one.columns.length })}
                  </div>
                </th>
              ))}
              <th scope="col" className="border-l border-border px-2.5 py-3 font-semibold">
                {t('journal.classAttendance.week.total')}
              </th>
            </tr>
          </thead>
          <tbody>
            {week.students.map((student) => {
              const name = studentNameOf(student);
              const problem = student.days.some((cells) => cells.some(opensReason));
              return (
                <tr
                  key={student.id}
                  className="border-b border-border text-sm"
                  data-student={student.id}
                >
                  <td className="sticky left-0 z-10 bg-card px-2.5 py-2 text-[0.8125rem]/[1.125rem] text-muted-foreground tabular-nums">
                    {student.number}
                  </td>
                  <th
                    scope="row"
                    className="sticky left-10 z-10 truncate bg-card px-2.5 py-2 font-semibold"
                    title={name}
                  >
                    {name}
                  </th>
                  {week.days.map((one, place) => (
                    <td
                      key={one.date}
                      className={`border-l border-border px-2.5 py-1.5 ${one.date === answer.today ? 'bg-today' : ''}`}
                      data-week-cells={one.date}
                    >
                      <span className="flex items-center gap-0.5">
                        {one.columns.map((column, index) => {
                          const cell = student.days[place]?.[index] ?? { kind: 'none' as const };
                          const lesson = t('journal.classAttendance.week.lesson', {
                            soat: columnName(column),
                            subject: subjectOf(column, cell, language),
                          });
                          // Open once the card is drawn: the day's answer has come (review, 5).
                          const isOpen =
                            dayStudent !== undefined &&
                            open?.student === student.id &&
                            open.date === one.date &&
                            open.anchor.dataset.weekPlace === String(index);
                          return (
                            <Square
                              key={column.start}
                              cell={cell}
                              column={column}
                              place={index}
                              open={isOpen}
                              title={t('journal.classAttendance.week.square', {
                                lesson,
                                word: shortWord(cell),
                              })}
                              labelValues={{
                                name,
                                lesson: t('journal.classAttendance.week.cell', {
                                  day: dayName(one.date),
                                  lesson,
                                }),
                                word: shortWord(cell),
                              }}
                              onOpen={(anchor) => {
                                setOpen({ date: one.date, student: student.id, anchor });
                              }}
                            />
                          );
                        })}
                      </span>
                    </td>
                  ))}
                  <td className="border-l border-border px-2.5 py-2" data-week="true">
                    {student.week.marked > 0 && (
                      <span
                        className={`font-semibold tabular-nums ${problem ? 'text-destructive' : ''}`}
                      >
                        {t('journal.classAttendance.dayValue', {
                          attended: student.week.attended,
                          marked: student.week.marked,
                        })}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-muted text-[0.8125rem]/[1.125rem] font-semibold">
              <td className="sticky left-0 z-10 bg-muted" />
              <th scope="row" className="sticky left-10 z-10 bg-muted p-2.5">
                {t('journal.classAttendance.total')}
              </th>
              {week.days.map((one) => (
                <td
                  key={one.date}
                  className={`border-l border-border p-2.5 tabular-nums ${one.date === answer.today ? 'bg-today' : ''}`}
                  data-week-footer={one.date}
                >
                  {/* The class's day from the server (`dailyAttendance`), never added up here. */}
                  {one.dayFigure !== null &&
                    one.dayFigure.marked > 0 &&
                    t('journal.classAttendance.dayValue', {
                      attended: one.dayFigure.attended,
                      marked: one.dayFigure.marked,
                    })}
                </td>
              ))}
              <td className="border-l border-border p-2.5 tabular-nums" data-week-total="true">
                {week.weekFigure !== null &&
                  week.weekFigure.marked > 0 &&
                  t('journal.classAttendance.dayValue', {
                    attended: week.weekFigure.attended,
                    marked: week.weekFigure.marked,
                  })}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {open !== null && day.isError && (
        <div className="px-6 pb-4">
          <FailureAlert error={day.error} />
        </div>
      )}
      {open !== null && day.data !== undefined && dayStudent !== undefined && (
        <DayCard answer={day.data} student={dayStudent} anchor={open.anchor} onClose={close} />
      )}
    </div>
  );
}

/**
 * One lesson of a day of the week: the mark's digit on its tint in a small square (the day's
 * colours); a counted 0 or 3 is the button that opens the day's card, with a navy outline while it
 * is open; an empty square for no lesson or one not yet started.
 */
function Square({
  cell,
  column,
  place,
  open,
  title,
  labelValues,
  onOpen,
}: {
  cell: ClassAttendanceCell;
  column: ClassAttendanceColumn;
  place: number;
  open: boolean;
  title: string;
  /** The words of the button's name: "<name>, <day>, <soat> · <subject>: Kelmadi". */
  labelValues: { name: string; lesson: string; word: string };
  onOpen: (anchor: HTMLElement) => void;
}) {
  const { t } = useTranslation();
  const text = cellText(cell);
  const square = `inline-flex h-[22px] w-5 shrink-0 items-center justify-center rounded-md text-xs font-semibold ${cellTint(cell)}`;
  if (opensReason(cell)) {
    return (
      <button
        type="button"
        aria-label={t('journal.classAttendance.week.cellLabel', labelValues)}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-opens-day="true"
        data-week-place={place}
        data-soat={column.soat ?? undefined}
        title={title}
        className={`${square} cursor-pointer outline-offset-1 ${open ? 'outline-2 outline-foreground' : 'focus-visible:outline-2 focus-visible:outline-ring'}`}
        onClick={(event) => {
          onOpen(event.currentTarget);
        }}
      >
        {text}
      </button>
    );
  }
  return (
    <span className={square} title={text === '' ? undefined : title} data-square={cell.kind}>
      {text}
    </span>
  );
}
