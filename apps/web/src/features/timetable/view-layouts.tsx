import { timeText, type TimetableView, type ViewDay, type ViewKind } from '@sodiq/shared';
import type { TFunction } from 'i18next';
import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { schoolDateText, weekdayName } from '@/lib/dates';
import { SubjectSwatch, subjectTint } from '@/features/setup/subject-colour';
import {
  breakOf,
  gradeAndName,
  itemKey,
  itemsOf,
  rowTime,
  viewRows,
  type Item,
  type ViewRow,
} from './view-rows';
import { shortNames } from './subject-short';
import { useJournalPeek, useLessonMarks } from './view-lesson-details';

/** A clock time without its leading zero ("9:00", "10:30"): the narrow soat columns of D4. */
const clockText = (minutes: number): string => timeText(minutes).replace(/^0/u, '');

/** "09:00–09:40": a soat's whole time, on hover. */
const rangeText = (time: { start: number; end: number }): string =>
  [timeText(time.start), timeText(time.end)].join('–');

/**
 * The time of a soat on a day (D4's header): the time of a lesson of that day the soat holds, so a
 * day with times of its own (a short Friday) shows them, else the row's own time from the slots;
 * `null` when neither says.
 */
function soatTime(
  view: TimetableView,
  day: ViewDay,
  row: ViewRow,
): { start: number; end: number } | null {
  const held = itemsOf(view, day.date).find((item) => row.holds(item, day));
  if (held !== undefined) return { start: held.start, end: held.end };
  return row.start === null || row.end === null ? null : { start: row.start, end: row.end };
}

/** The early start of a lesson's journal reads while the pointer rests on it (owner, 3 December 2026). */
type Peek = ReturnType<typeof useJournalPeek>;

/** The handlers of a lesson's cell that start its journal reads before a click. */
const peekOn = (peek: Peek, item: Item) => ({
  onPointerEnter: () => {
    peek.enter(item);
  },
  onPointerLeave: peek.leave,
  onFocus: () => {
    peek.enter(item);
  },
  onBlur: peek.leave,
});

export type Language = 'uz' | 'ru' | 'en';

type Weekday = Parameters<typeof weekdayName>[1];

/** The ISO weekday of a school date, Monday 1 to Sunday 7, read as a calendar day. */
export const weekdayOf = (date: string): Weekday => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return (day === 0 ? 7 : day) as Weekday;
};

/** The item chosen on the page: its date and key. */
export interface Picked {
  date: string;
  key: string;
  /** The class whose row of the whole school's view was clicked. */
  classId?: string;
}

export interface LayoutProps {
  view: TimetableView;
  language: Language;
  /** The clock minutes now on `view.today`, or `null`. */
  now: number | null;
  picked: Picked | null;
  onPick: (picked: Picked) => void;
}

/** "Today lightly highlighted" and "the lesson now" (`06`): the today tint (`--today`, docs/design-system.md), with words beside it. */
const TODAY = 'bg-today';

/** A header row of the whole school's views that stays in view while the classes scroll (task 11.45). */
const STICKY_TOP = 'sticky top-0 z-10 bg-card';

/** A lesson that is on now: today, not cancelled, its start passed and its end not. */
export const isNow = (item: Item, date: string, view: TimetableView, now: number | null) =>
  now !== null &&
  date === view.today &&
  item.kind === 'lesson' &&
  item.lesson.cancelCause === null &&
  item.start <= now &&
  now < item.end;

/** "Mon" of a date (the journal's short weekdays). */
function useShortDay() {
  const { t } = useTranslation();
  return (date: string): string =>
    t(`dates.weekdaysShort.${String(weekdayOf(date))}` as 'dates.weekdaysShort.1');
}

/** The label of a row: its soat ("Period 5"), lesson number, or time. */
function useRowLabel() {
  const { t } = useTranslation();
  return (row: ViewRow): string =>
    row.number === null
      ? (rowTime(row) ?? '')
      : t('timetable.views.lessonNumber', { number: row.number });
}

/** The class or group of a lesson, a busy block's branch, an exam's title. */
function unitText(item: Item, language: Language, t: TFunction) {
  if (item.kind === 'busy') return t('timetable.views.busyIn', { branch: item.busy.branch.name });
  if (item.kind === 'exam') {
    return [
      t('timetable.day.exam'),
      item.exam.title,
      ...(item.exam.subject === null ? [] : [item.exam.subject.names[language]]),
    ].join(' · ');
  }
  return item.lesson.unit.name;
}

const roomOf = (item: Item): string =>
  item.kind === 'lesson'
    ? (item.lesson.room?.name ?? '')
    : item.kind === 'exam'
      ? item.exam.rooms.map((one) => one.room.name).join(', ')
      : '';

const teacherOf = (item: Item): string =>
  item.kind === 'lesson'
    ? item.lesson.replacedHere
      ? (item.lesson.substitution?.replaced?.name ?? '')
      : (item.lesson.teacher?.name ?? '')
    : item.kind === 'exam'
      ? item.exam.rooms.flatMap((one) => one.invigilators).join(', ')
      : '';

/** A one-line text that ends in an ellipsis where it does not fit (`06`: "cut with an ellipsis"). */
function Line({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn('block min-w-0 truncate', className)}>{children}</span>;
}

/** The marks of a cell's items in words: changed, cancelled, needs a teacher (`06`: "a change in words"). */
function MarksLine({ item, now = false }: { item: Item; now?: boolean }) {
  const { t } = useTranslation();
  const marks = useLessonMarks();
  if (item.kind !== 'lesson') return null;
  const words = [...(now ? [t('timetable.views.now')] : []), ...marks(item.lesson)];
  return words.length === 0 ? null : <Line className="font-semibold">{words.join(' · ')}</Line>;
}

/**
 * A day on a phone (`06`, On a phone, Day; option A): one row per soat with the soat, the start
 * and end time, the class or group, the subject and the room; a free soat as a thin row; lunch
 * greyed with its name; the lesson now lightly highlighted; a change marked in words.
 */
export function PhoneDay({ view, language, now, picked, onPick }: LayoutProps) {
  const { t } = useTranslation();
  const label = useRowLabel();
  const day = view.days[0];
  if (day === undefined) return null;
  const { rows } = viewRows(view);
  const items = itemsOf(view, day.date);
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('timetable.views.noLessons')}</p>;
  }
  return (
    <ol className="grid" data-phone-day={day.date}>
      {rows.map((row) => {
        const held = items.filter((item) => row.holds(item, day));
        const lunch = held.length === 0 ? breakOf(day, row) : null;
        if (held.length === 0) {
          return (
            <li
              key={row.key}
              className="flex h-5 items-center gap-2 border-b border-dashed px-1 text-xs text-muted-foreground"
              data-free={lunch === null ? 'true' : undefined}
              data-break={lunch === null ? undefined : 'true'}
            >
              <span className="w-24 shrink-0">
                <span className="font-semibold">{row.number ?? ''}</span> {rowTime(row)}
              </span>
              <Line>{lunch ?? t('timetable.views.free')}</Line>
            </li>
          );
        }
        return held.map((item, index) => {
          const key = itemKey(item);
          const on = isNow(item, day.date, view, now);
          return (
            <li key={key} className="border-b">
              <button
                type="button"
                className={cn(
                  'grid w-full grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-x-2 px-1 py-0.5 text-left text-sm',
                  on && TODAY,
                  picked?.key === key && 'outline-2 -outline-offset-2 outline-ring',
                  item.kind === 'busy' && 'text-muted-foreground',
                )}
                data-lesson-row={key}
                data-now={on ? 'true' : undefined}
                onClick={() => {
                  onPick({ date: day.date, key });
                }}
              >
                <span className="text-xs" title={label(row)}>
                  <span className="font-semibold">{index === 0 ? (row.number ?? '') : ''}</span>{' '}
                  {timeText(item.start)}–{timeText(item.end)}
                </span>
                <span className="grid min-w-0">
                  <Line className="font-semibold">
                    {item.kind === 'lesson'
                      ? t('timetable.views.unitSubject', {
                          unit: item.lesson.unit.name,
                          subject: item.lesson.subject.names[language],
                        })
                      : unitText(item, language, t)}
                  </Line>
                  <MarksLine item={item} now={on} />
                </span>
                <span className="text-xs">{roomOf(item)}</span>
              </button>
            </li>
          );
        });
      })}
    </ol>
  );
}

/** The days of a week the grid shows as columns: Monday to Saturday, and Sunday when it holds anything. */
const weekColumns = (view: TimetableView): ViewDay[] =>
  view.days.filter((day) => weekdayOf(day.date) !== 7 || itemsOf(view, day.date).length > 0);

/** What a week cell writes of an item, by the view (`06`; plan decision 6). */
function WeekCellText({
  item,
  kind,
  language,
  short,
}: {
  item: Item;
  kind: ViewKind;
  language: Language;
  short: ReadonlyMap<string, string>;
}) {
  const { t } = useTranslation();
  if (item.kind !== 'lesson') {
    return (
      <>
        <Line>{item.kind === 'busy' ? t('timetable.views.busy') : t('timetable.day.exam')}</Line>
        <Line>{roomOf(item)}</Line>
      </>
    );
  }
  const { lesson } = item;
  if (kind === 'class') {
    return (
      <>
        <Line className="font-semibold">
          {short.get(lesson.subject.id) ?? lesson.subject.names[language]}
        </Line>
        <Line>{lesson.room?.name ?? ''}</Line>
      </>
    );
  }
  const { grade, name } = gradeAndName(lesson.unit);
  return (
    <>
      <Line>
        {grade !== null && <span className="font-semibold">{grade} </span>}
        {name}
      </Line>
      <Line>
        {kind === 'room'
          ? (short.get(lesson.subject.id) ?? lesson.subject.names[language])
          : (lesson.room?.name ?? '')}
      </Line>
    </>
  );
}

/**
 * A week on a phone (`06`, On a phone, Week; option C): soat rows and day columns, each cell with
 * the grade, the class or group name (cut with an ellipsis) and the room; today's column lightly
 * highlighted; a tap picks the lesson, whose details the page shows below the grid.
 */
export function PhoneWeek({ view, language, picked, onPick }: LayoutProps) {
  const { t } = useTranslation();
  const shortDay = useShortDay();
  const { rows } = viewRows(view);
  const days = weekColumns(view);
  const short = shortNames(
    view.lessons.map((one) => ({ id: one.subject.id, name: one.subject.names[language] })),
  );
  return (
    <div
      className="grid text-[0.6875rem]/[0.75rem]"
      style={{ gridTemplateColumns: `2rem repeat(${String(days.length)}, minmax(0, 1fr))` }}
      data-phone-week=""
      role="table"
      aria-label={t('timetable.views.span_week')}
    >
      <span role="columnheader" />
      {days.map((day) => (
        <span
          key={day.date}
          role="columnheader"
          className={cn(
            'truncate py-0.5 text-center font-semibold',
            day.date === view.today && TODAY,
          )}
          data-today={day.date === view.today ? 'true' : undefined}
        >
          {shortDay(day.date)}
        </span>
      ))}
      {rows.map((row) => (
        <div key={row.key} role="row" className="contents">
          <span
            role="rowheader"
            className="self-center py-0.5 font-semibold"
            title={rowTime(row) ?? ''}
          >
            {row.number ?? (row.start === null ? '' : timeText(row.start))}
          </span>
          {days.map((day) => {
            const held = itemsOf(view, day.date).filter((item) => row.holds(item, day));
            const first = held[0];
            const lunch = first === undefined ? breakOf(day, row) : null;
            const key = first === undefined ? null : itemKey(first);
            return (
              <span
                key={day.date}
                role="cell"
                className={cn(
                  'min-w-0 border-t border-l p-0',
                  day.date === view.today && TODAY,
                  first === undefined && 'border-dashed',
                )}
              >
                {first === undefined || key === null ? (
                  <span
                    className="block h-full min-h-6 truncate px-0.5 text-muted-foreground"
                    data-free={lunch === null ? 'true' : undefined}
                    data-break={lunch === null ? undefined : 'true'}
                  >
                    {lunch ?? ''}
                  </span>
                ) : (
                  <button
                    type="button"
                    className={cn(
                      'grid h-full min-h-6 w-full content-center px-0.5 text-left',
                      first.kind === 'lesson' && subjectTint(first.lesson.subject.colour),
                      picked?.key === key && 'outline-2 -outline-offset-2 outline-ring',
                    )}
                    data-cell={key}
                    onClick={() => {
                      onPick({ date: day.date, key });
                    }}
                  >
                    <WeekCellText item={first} kind={view.kind} language={language} short={short} />
                    {held.length > 1 && (
                      <Line className="font-semibold">
                        {t('timetable.views.more', { count: held.length - 1 })}
                      </Line>
                    )}
                  </button>
                )}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** A cell of D2 or D3: the subject's tile with its lines (`06`, On a computer). */
function Tile({
  item,
  lines,
  picked,
  now,
  onClick,
  cellKey,
  title,
  peek,
}: {
  /** The whole text of a cell whose line is cut (D3). */
  title?: string;
  item: Item;
  lines: React.ReactNode;
  picked: boolean;
  now: boolean;
  onClick: () => void;
  cellKey: string;
  peek: Peek;
}) {
  return (
    <button
      type="button"
      className={cn(
        'grid h-full w-full min-w-0 content-center gap-0 rounded-sm px-1.5 py-0.5 text-left text-xs',
        item.kind === 'lesson' ? subjectTint(item.lesson.subject.colour) : 'bg-muted',
        item.kind === 'busy' && 'text-muted-foreground',
        now && 'ring-2 ring-info',
        picked && 'outline-2 -outline-offset-2 outline-ring',
      )}
      data-cell={cellKey}
      data-now={now ? 'true' : undefined}
      {...(title === undefined ? {} : { title })}
      {...peekOn(peek, item)}
      onClick={onClick}
    >
      {lines}
    </button>
  );
}

/**
 * D2 (`06`, On a computer: a teacher, a class or a room, by day and by week): the grid of soat rows
 * and day columns; each cell the class or group (or the subject and teacher, in a class's view),
 * the subject and the room; today lightly highlighted, a free soat dashed, lunch greyed, a change in
 * words. The side panel is the page's.
 */
export function ViewGrid({ view, language, now, picked, onPick }: LayoutProps) {
  const { t } = useTranslation();
  const peek = useJournalPeek();
  const label = useRowLabel();
  const { rows, clock } = viewRows(view);
  const days = view.span === 'day' ? view.days : weekColumns(view);
  const nameOfSubject = (item: Item) =>
    item.kind === 'lesson' ? item.lesson.subject.names[language] : unitText(item, language, t);
  return (
    <div
      className="grid h-full min-h-0 gap-px text-xs"
      style={{
        gridTemplateColumns: `6.5rem repeat(${String(days.length)}, minmax(0, 1fr))`,
        gridTemplateRows: `auto repeat(${String(Math.max(rows.length, 1))}, minmax(2.75rem, 1fr))`,
      }}
      data-view-grid=""
      data-axis={clock ? 'clock' : 'slots'}
      role="table"
      aria-label={t('timetable.views.title')}
    >
      <span role="columnheader" className="px-1 py-1 font-semibold">
        {clock ? t('timetable.day.time') : t('timetable.views.lesson')}
      </span>
      {days.map((day) => (
        <span
          key={day.date}
          role="columnheader"
          className={cn(
            'truncate rounded-sm px-1.5 py-1 font-semibold',
            day.date === view.today && TODAY,
          )}
          data-today={day.date === view.today ? 'true' : undefined}
        >
          {weekdayName(language, weekdayOf(day.date))}, {schoolDateText(day.date, language, false)}
          {day.date === view.today && <> · {t('timetable.views.today')}</>}
        </span>
      ))}
      {rows.map((row) => (
        <div key={row.key} role="row" className="contents">
          <span role="rowheader" className="grid content-center px-1">
            <span className="font-semibold">{label(row)}</span>
            {row.number !== null && <span className="text-muted-foreground">{rowTime(row)}</span>}
          </span>
          {days.map((day) => {
            const held = itemsOf(view, day.date).filter((item) => row.holds(item, day));
            const lunch = held.length === 0 ? breakOf(day, row) : null;
            return (
              <span
                key={day.date}
                role="cell"
                className={cn(
                  'grid min-h-0 min-w-0 gap-px rounded-sm',
                  day.date === view.today && TODAY,
                  held.length === 0 && 'border border-dashed',
                )}
                data-free={held.length === 0 && lunch === null ? 'true' : undefined}
              >
                {lunch !== null && (
                  <span
                    className="grid content-center bg-muted px-1.5 text-muted-foreground"
                    data-break="true"
                  >
                    <Line>{lunch}</Line>
                  </span>
                )}
                {held.slice(0, 1).map((item) => {
                  const key = itemKey(item);
                  return (
                    <Tile
                      key={key}
                      cellKey={key}
                      item={item}
                      picked={picked?.key === key}
                      now={isNow(item, day.date, view, now)}
                      peek={peek}
                      onClick={() => {
                        onPick({ date: day.date, key });
                      }}
                      lines={
                        <>
                          <Line className="font-semibold">
                            {item.kind !== 'lesson'
                              ? unitText(item, language, t)
                              : view.kind === 'class'
                                ? item.lesson.subject.names[language]
                                : item.lesson.unit.name}
                          </Line>
                          <Line>
                            {item.kind !== 'lesson'
                              ? roomOf(item)
                              : view.kind === 'class'
                                ? [teacherOf(item), roomOf(item)]
                                    .filter((one) => one !== '')
                                    .join(' · ')
                                : [
                                    nameOfSubject(item),
                                    ...(view.kind === 'room' ? [] : [roomOf(item)]),
                                  ]
                                    .filter((one) => one !== '')
                                    .join(' · ')}
                          </Line>
                          <MarksLine item={item} />
                          {held.length > 1 && (
                            <Line className="font-semibold">
                              {t('timetable.views.more', { count: held.length - 1 })}
                            </Line>
                          )}
                        </>
                      }
                    />
                  );
                })}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** The items of a class on a date: its lessons (also a group's that draws from it) and exams. */
const ofClass = (view: TimetableView, date: string, classId: string): Item[] =>
  itemsOf(view, date).filter((item) =>
    item.kind === 'lesson'
      ? item.lesson.classIds.includes(classId)
      : item.kind === 'exam'
        ? item.exam.rooms.some((room) => room.classIds.includes(classId))
        : false,
  );

/**
 * D3 (`06`, On a computer, the whole school by day): classes as rows and soats as columns, each
 * cell with the subject, the teacher and the room, the soat now highlighted.
 */
export function SchoolDay({ view, language, now, picked, onPick }: LayoutProps) {
  const { t } = useTranslation();
  const peek = useJournalPeek();
  const marks = useLessonMarks();
  /** A change in words (`06`, On a computer), after the room. */
  const marksOf = (item: Item): string[] => (item.kind === 'lesson' ? marks(item.lesson) : []);
  const label = useRowLabel();
  const day = view.days[0];
  const { rows } = viewRows(view);
  if (day === undefined) return null;
  if (itemsOf(view, day.date).length === 0) {
    return <p className="text-sm text-muted-foreground">{t('timetable.views.noLessons')}</p>;
  }
  const nowRow =
    day.date === view.today && now !== null
      ? rows.find(
          (row) => row.start !== null && row.end !== null && row.start <= now && now < row.end,
        )
      : undefined;
  return (
    <div
      // Task 11.45: the classes scroll inside this area, the soats stay in view above them.
      className="grid h-full min-h-0 gap-px overflow-y-auto text-xs"
      style={{
        gridTemplateColumns: `7rem repeat(${String(rows.length)}, minmax(0, 1fr))`,
        gridTemplateRows: `auto repeat(${String(Math.max(view.classes.length, 1))}, minmax(1.375rem, 1fr))`,
      }}
      data-school-day={day.date}
      role="table"
      aria-label={t('timetable.views.title')}
    >
      <span role="columnheader" className={cn(STICKY_TOP, 'left-0 z-20 px-1 py-1 font-semibold')}>
        {t('timetable.views.kind_class')}
      </span>
      {rows.map((row) => (
        <span
          key={row.key}
          role="columnheader"
          className={cn(STICKY_TOP, 'grid rounded-sm px-1.5 py-1', row === nowRow && TODAY)}
          data-now={row === nowRow ? 'true' : undefined}
        >
          <span className="truncate font-semibold">{label(row)}</span>
          {row.number !== null && (
            <span className="truncate text-muted-foreground">{rowTime(row)}</span>
          )}
        </span>
      ))}
      {view.classes.map((one) => {
        const own = ofClass(view, day.date, one.id);
        return (
          <div key={one.id} role="row" className="contents" data-class={one.id}>
            <span
              role="rowheader"
              className="sticky left-0 z-[5] grid content-center truncate bg-card px-1 font-semibold"
            >
              {one.name}
            </span>
            {rows.map((row) => {
              const held = own.filter((item) => row.holds(item, day));
              const first = held[0];
              return (
                <span
                  key={row.key}
                  role="cell"
                  className={cn(
                    'grid min-h-0 min-w-0 rounded-sm',
                    row === nowRow && TODAY,
                    first === undefined && 'border border-dashed',
                  )}
                  data-free={first === undefined ? 'true' : undefined}
                >
                  {first !== undefined && (
                    <Tile
                      cellKey={`${one.id}-${itemKey(first)}`}
                      item={first}
                      picked={picked?.key === itemKey(first)}
                      now={isNow(first, day.date, view, now)}
                      peek={peek}
                      onClick={() => {
                        onPick({ date: day.date, key: itemKey(first), classId: one.id });
                      }}
                      title={[
                        first.kind === 'lesson'
                          ? first.lesson.subject.names[language]
                          : unitText(first, language, t),
                        teacherOf(first),
                        roomOf(first),
                        ...marksOf(first),
                      ]
                        .filter((x) => x !== '')
                        .join(' · ')}
                      // One line per class, the classes scrolling in their area (`06`, On a computer, D3): the
                      // subject, the teacher and the room, cut with an ellipsis, whole on hover.
                      lines={
                        <Line>
                          <span className="font-semibold">
                            {first.kind === 'lesson'
                              ? first.lesson.subject.names[language]
                              : unitText(first, language, t)}
                          </span>
                          {[teacherOf(first), roomOf(first), ...marksOf(first)]
                            .filter((x) => x !== '')
                            .map((x) => ` · ${x}`)
                            .join('')}
                          {held.length > 1 && (
                            <> · {t('timetable.views.more', { count: held.length - 1 })}</>
                          )}
                        </Line>
                      }
                    />
                  )}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The least width of a soat's column in D4: its start and end ("10:45") and a short subject name
 * with a "+1" whole; the browser test finds no time cut at this width.
 */
export const SOAT_MIN = '2.25rem';

/** The gap between D4's columns, `gap-x-1.5` in pixels. */
const GAP_X = 6;

/**
 * D4 (`06`, On a computer, the whole school by week): classes as rows and days as columns, each
 * day a strip of the soats, each cell a short subject name on the subject's light colour, its soat
 * and full name on hover and its lesson on a click, with a legend of the short names.
 *
 * Task 11.42 fitted the whole week into the window; the owner changed that on 3 December 2026 for
 * readability ("make it slide horizontally so more text is visible", like the school's own
 * dashboard): each soat's column is at least `SOAT_MIN` wide, so a week wider than its area slides
 * sideways inside it, the class names fixed on the left and the days and soats fixed at the top.
 * Where the window holds the whole week, nothing slides. A week that slides opens at today's day.
 */
export function SchoolWeek({ view, language, picked, onPick }: LayoutProps) {
  const { t } = useTranslation();
  const peek = useJournalPeek();
  const marks = useLessonMarks();
  const shortDay = useShortDay();
  const label = useRowLabel();
  const { rows } = viewRows(view);
  const days = weekColumns(view);
  const { short } = weekSubjects(view, language);
  const soats = Math.max(rows.length, 1);
  const strip = `repeat(${String(soats)}, minmax(${SOAT_MIN}, 1fr))`;
  const area = useRef<HTMLDivElement>(null);
  const firstDay = days[0]?.date;
  // A week wider than its area opens at today's day, just right of the class names: once for each
  // week and each set of soats, when the area first has its width (it can settle after the first
  // draw), never again while the person slides it.
  const weekKey = `${view.today}|${firstDay ?? ''}|${String(days.length)}|${String(soats)}`;
  useLayoutEffect(() => {
    const box = area.current;
    if (box === null) return;
    let done = false;
    const toToday = () => {
      const today = box.querySelector<HTMLElement>('[data-today="true"]');
      const names = box.querySelector<HTMLElement>('[role="columnheader"]');
      if (done || today === null || names === null) return;
      if (box.scrollWidth <= box.clientWidth) return;
      done = true;
      box.scrollLeft +=
        today.getBoundingClientRect().left - names.getBoundingClientRect().right - GAP_X;
    };
    toToday();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(toToday);
    observer.observe(box);
    return () => {
      observer.disconnect();
    };
  }, [weekKey]);
  return (
    <div className="h-full min-h-0">
      <div
        ref={area}
        // Task 11.45: the classes scroll inside this area, the days stay in view above them; the
        // days slide sideways in it when they do not fit (owner, 3 December 2026).
        className="grid h-full min-h-0 gap-x-1.5 gap-y-px overflow-auto text-[0.6875rem]/[0.875rem]"
        style={{
          // A day is at least its soats wide, with the 1 px gaps between them.
          gridTemplateColumns: `6rem repeat(${String(days.length)}, minmax(calc(${String(soats)} * ${SOAT_MIN} + ${String(soats - 1)}px), 1fr))`,
          gridTemplateRows: `auto repeat(${String(Math.max(view.classes.length, 1))}, minmax(1.5rem, 1fr))`,
        }}
        data-school-week=""
        role="table"
        aria-label={t('timetable.views.title')}
      >
        <span role="columnheader" className={cn(STICKY_TOP, 'left-0 z-20 px-1 font-semibold')}>
          {t('timetable.views.kind_class')}
        </span>
        {days.map((day) => (
          <span
            key={day.date}
            role="columnheader"
            className={cn(
              STICKY_TOP,
              'grid min-w-0 rounded-sm text-center font-semibold',
              day.date === view.today && TODAY,
            )}
            data-today={day.date === view.today ? 'true' : undefined}
          >
            <span className="block truncate px-1">
              {shortDay(day.date)} {schoolDateText(day.date, language, false)}
            </span>
            {/* The soats of the day's strip, each over its column (owner, 3 December 2026: "we
                should have period numbers at top"); the cells name their soat to a screen reader. */}
            <span
              aria-hidden="true"
              className="grid gap-px font-normal text-muted-foreground tabular-nums"
              style={{ gridTemplateColumns: strip }}
              data-soat-numbers=""
            >
              {/* Each soat's start and end under its number (owner, 3 December 2026: "below
                  period numbers we should have period hour"), one above the other, as a column
                  of the strip is narrow; a column is at least `SOAT_MIN` wide, and the container
                  query still hides a time rather than cut it; the whole time on hover always. */}
              {rows.map((row) => {
                const time = soatTime(view, day, row);
                return (
                  <span
                    key={row.key}
                    className="@container grid min-w-0 text-[0.5625rem]/[0.6875rem]"
                    title={time === null ? '' : rangeText(time)}
                    data-soat=""
                  >
                    <span
                      className="truncate text-[0.6875rem]/[0.875rem] font-semibold text-foreground"
                      data-soat-number=""
                    >
                      {row.number ?? ''}
                    </span>
                    <span className="hidden truncate @min-[1.5rem]:block" data-soat-start="">
                      {time === null ? '' : clockText(time.start)}
                    </span>
                    <span className="hidden truncate @min-[1.5rem]:block" data-soat-end="">
                      {time === null ? '' : clockText(time.end)}
                    </span>
                  </span>
                );
              })}
            </span>
          </span>
        ))}
        {view.classes.map((one) => (
          <div key={one.id} role="row" className="contents" data-class={one.id}>
            <span
              role="rowheader"
              className="sticky left-0 grid content-center truncate bg-card px-1 font-semibold"
            >
              {one.name}
            </span>
            {days.map((day) => {
              const own = ofClass(view, day.date, one.id);
              return (
                <span
                  key={day.date}
                  role="cell"
                  className={cn('grid min-w-0 gap-px rounded-sm', day.date === view.today && TODAY)}
                  style={{ gridTemplateColumns: strip }}
                >
                  {rows.map((row) => {
                    const held = own.filter((item) => row.holds(item, day));
                    const first = held[0];
                    if (first === undefined) {
                      return (
                        <span key={row.key} className="border border-dashed" data-free="true" />
                      );
                    }
                    const key = itemKey(first);
                    const name =
                      first.kind === 'lesson'
                        ? first.lesson.subject.names[language]
                        : unitText(first, language, t);
                    return (
                      <button
                        key={row.key}
                        type="button"
                        // The change in words on hover (`06`: "a change in words"); in full on a click.
                        title={[
                          t('timetable.views.cellTitle', { soat: label(row), subject: name }),
                          ...(first.kind === 'lesson' ? marks(first.lesson) : []),
                        ].join(' · ')}
                        aria-label={t('timetable.views.cellLabel', {
                          day: weekdayName(language, weekdayOf(day.date)),
                          soat: label(row),
                          subject: name,
                        })}
                        className={cn(
                          'min-w-0 truncate rounded-[2px] text-center font-semibold',
                          first.kind === 'lesson'
                            ? subjectTint(first.lesson.subject.colour)
                            : 'bg-muted',
                          picked?.key === key && 'outline-2 -outline-offset-1 outline-ring',
                        )}
                        data-cell={`${one.id}-${key}`}
                        {...peekOn(peek, first)}
                        onClick={() => {
                          onPick({ date: day.date, key, classId: one.id });
                        }}
                      >
                        {first.kind === 'lesson'
                          ? (short.get(first.lesson.subject.id) ?? '')
                          : first.kind === 'exam'
                            ? t('timetable.views.examShort')
                            : '·'}
                        {held.length > 1 &&
                          t('timetable.views.moreShort', { count: held.length - 1 })}
                      </button>
                    );
                  })}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The subjects of a whole school's week, sorted by name, with their short names. */
function weekSubjects(view: TimetableView, language: Language) {
  const subjects = [
    ...new Map(view.lessons.map((one) => [one.subject.id, one.subject])).values(),
  ].sort((a, b) => a.names[language].localeCompare(b.names[language]));
  const short = shortNames(subjects.map((one) => ({ id: one.id, name: one.names[language] })));
  return { subjects, short };
}

/**
 * The legend of D4 (`06`: "with a legend of the short names"): below the classes' area, never
 * over it (task 11.45).
 */
export function SchoolLegend({ view, language }: { view: TimetableView; language: Language }) {
  const { t } = useTranslation();
  const { subjects, short } = weekSubjects(view, language);
  return (
    <ul
      className="flex flex-wrap gap-x-3 gap-y-1 text-xs"
      aria-label={t('timetable.views.legend')}
      data-legend=""
    >
      {subjects.map((one) => (
        <li key={one.id} className="flex items-center gap-1">
          <span className={cn('rounded-[2px] px-1 font-semibold', subjectTint(one.colour))}>
            {short.get(one.id)}
          </span>
          <SubjectSwatch colour={one.colour} />
          {one.names[language]}
        </li>
      ))}
    </ul>
  );
}

/**
 * The items of a pick (decision 7: a soat with two items lists both): the item clicked first, then
 * the others of its soat on its day (of the class clicked, on the whole school's views); none
 * once the view no longer holds it.
 */
export function pickedItems(view: TimetableView, picked: Picked | null): Item[] {
  if (picked === null) return [];
  const day = view.days.find((one) => one.date === picked.date);
  const ofTheClass =
    picked.classId === undefined
      ? null
      : new Set(ofClass(view, picked.date, picked.classId).map(itemKey));
  const items = itemsOf(view, picked.date).filter(
    (item) => ofTheClass === null || ofTheClass.has(itemKey(item)),
  );
  const chosen = items.find((item) => itemKey(item) === picked.key);
  if (day === undefined || chosen === undefined) return [];
  const row = viewRows(view).rows.find((one) => one.holds(chosen, day));
  return [
    chosen,
    ...items.filter((item) => item !== chosen && row !== undefined && row.holds(item, day)),
  ];
}
