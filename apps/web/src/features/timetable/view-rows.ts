import {
  timeText,
  type TimetableView,
  type ViewBusy,
  type ViewDay,
  type ViewExam,
  type ViewLesson,
} from '@sodiq/shared';

/** One thing of a day the view lists: a lesson, an exam, or a busy block of another branch. */
export type Item =
  | { kind: 'lesson'; start: number; end: number; lesson: ViewLesson }
  | { kind: 'exam'; start: number; end: number; exam: ViewExam }
  | { kind: 'busy'; start: number; end: number; busy: ViewBusy };

/** The items of a date in time order. */
export const itemsOf = (view: TimetableView, date: string): Item[] =>
  [
    ...view.lessons
      .filter((one) => one.date === date)
      .map((lesson) => ({ kind: 'lesson' as const, start: lesson.start, end: lesson.end, lesson })),
    ...view.exams
      .filter((one) => one.date === date)
      .map((exam) => ({ kind: 'exam' as const, start: exam.start, end: exam.end, exam })),
    ...view.busy
      .filter((one) => one.date === date)
      .map((busy) => ({ kind: 'busy' as const, start: busy.start, end: busy.end, busy })),
  ].sort((a, b) => a.start - b.start || a.end - b.end);

/** A key of an item, unique in its day. */
export const itemKey = (item: Item): string =>
  `${item.kind}-${String(item.start)}-${
    item.kind === 'lesson'
      ? item.lesson.id
      : item.kind === 'exam'
        ? item.exam.id
        : item.busy.branch.id
  }`;

/** A row of a day or a week: a soat, a lesson number, or a time. */
export interface ViewRow {
  key: string;
  /** The soat or lesson number of the row; `null` for a row of a time (clock axis, a lesson in no soat). */
  number: number | null;
  /** Its clock minutes where the row has them (a soat, a time). */
  start: number | null;
  end: number | null;
  holds: (item: Item, day: ViewDay) => boolean;
}

/**
 * The rows of a view (task 11.42, moved here unchanged from the week grid of task 11.41, so every
 * layout draws the same rows): with a bell schedule one row per soat, an item in the soat that holds
 * its start, and a row by its time for each lesson in no soat; where the branch has no bells the
 * lesson numbers of the day's slots; on the clock axis (a day with a lesson of another branch, a
 * week whose days have other soats, 11.41 decision 17) one row per time.
 */
export function viewRows(view: TimetableView): { clock: boolean; rows: ViewRow[] } {
  const timed = view.days.filter((day) => day.slots.length > 0);
  const soatsOf = (day: ViewDay) =>
    day.slots.map((slot) => `${String(slot.start)}-${String(slot.end)}`).join(',');
  const soatWeek =
    timed.length > 0 &&
    timed.every((day) => day.soats) &&
    new Set(timed.map(soatsOf)).size === 1 &&
    view.days.every((day) => day.axis === 'slots');
  const clock =
    view.days.some((day) => day.axis === 'clock') || (!soatWeek && timed.some((day) => day.soats));
  const items = new Map(view.days.map((day) => [day.date, itemsOf(view, day.date)]));
  const all = [...items.values()].flat();
  if (clock) {
    return {
      clock,
      rows: [...new Set(all.map((item) => `${String(item.start)}-${String(item.end)}`))]
        .map((key) => key.split('-').map(Number) as [number, number])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])
        .map(([start, end]) => ({
          key: `${String(start)}-${String(end)}`,
          number: null,
          start,
          end,
          holds: (item: Item) => item.start === start && item.end === end,
        })),
    };
  }
  if (soatWeek) return { clock, rows: soatRows(timed[0]?.slots ?? [], all) };
  const numberOf = (item: Item, day: ViewDay): number | null =>
    item.kind === 'lesson'
      ? item.lesson.lessonNumber
      : (day.slots.find((slot) => slot.start <= item.start && item.start < slot.end)
          ?.lessonNumber ?? null);
  const numbers = [
    ...new Set([
      ...view.days.flatMap((day) =>
        day.slots.flatMap((slot) => (slot.lessonNumber === null ? [] : [slot.lessonNumber])),
      ),
      ...view.days.flatMap((day) =>
        (items.get(day.date) ?? []).flatMap((item) => {
          const found = numberOf(item, day);
          return found === null ? [] : [found];
        }),
      ),
    ]),
  ].sort((a, b) => a - b);
  // The slots of the first day that has the number give the row its time, where one does.
  const slotOf = (number: number) =>
    view.days.flatMap((day) => day.slots).find((slot) => slot.lessonNumber === number);
  const numbered: ViewRow[] = numbers.map((number) => ({
    key: String(number),
    number,
    start: slotOf(number)?.start ?? null,
    end: slotOf(number)?.end ?? null,
    holds: (item: Item, day: ViewDay) => numberOf(item, day) === number,
  }));
  // An exam or a lesson that no slot holds gets a row of its time, so nothing of a day is left out.
  const outside: ViewRow[] = [
    ...new Set(
      view.days.flatMap((day) =>
        (items.get(day.date) ?? [])
          .filter((item) => numberOf(item, day) === null)
          .map((item) => `${String(item.start)}-${String(item.end)}`),
      ),
    ),
  ].map((key) => {
    const [start = 0, end = 0] = key.split('-').map(Number);
    return {
      key: `time-${key}`,
      number: null,
      start,
      end,
      holds: (item: Item, day: ViewDay) =>
        numberOf(item, day) === null && item.start === start && item.end === end,
    };
  });
  return {
    clock,
    rows: [...numbered, ...outside].sort(
      (a, b) => (a.start ?? 0) - (b.start ?? 0) || (a.number ?? 0) - (b.number ?? 0),
    ),
  };
}

/**
 * The rows of a week of soats (task 11.41): one per soat, an item in the soat that holds its
 * start, and a row by its time for each lesson in no soat, all in time order.
 */
function soatRows(soats: ViewDay['slots'], all: readonly Item[]): ViewRow[] {
  const soatOf = (item: Item): number | null =>
    item.kind === 'lesson'
      ? item.lesson.lessonNumber
      : (soats.find((slot) => slot.start <= item.start && item.start < slot.end)?.lessonNumber ??
        null);
  const rows: ViewRow[] = soats.map((slot) => ({
    key: `soat-${String(slot.lessonNumber)}`,
    number: slot.lessonNumber,
    start: slot.start,
    end: slot.end,
    holds: (item: Item) => slot.lessonNumber !== null && soatOf(item) === slot.lessonNumber,
  }));
  const outside: ViewRow[] = [
    ...new Set(
      all
        .filter((item) => soatOf(item) === null)
        .map((item) => `${String(item.start)}-${String(item.end)}`),
    ),
  ].map((key) => {
    const [start = 0, end = 0] = key.split('-').map(Number);
    return {
      key: `time-${key}`,
      number: null,
      start,
      end,
      holds: (item: Item) => soatOf(item) === null && item.start === start && item.end === end,
    };
  });
  return [...rows, ...outside].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
}

/** The name of a break slot (lunch) that covers the soat of a row on a day, or `null`. */
export function breakOf(day: ViewDay, row: ViewRow): string | null {
  if (!row.key.startsWith('soat-') || row.number === null) return null;
  const number = row.number;
  return day.breaks.find((one) => one.soats.includes(number))?.name ?? null;
}

/** "09:00–09:45" of a row that has its time. */
export const rowTime = (row: ViewRow): string | null =>
  row.start === null || row.end === null ? null : `${timeText(row.start)}–${timeText(row.end)}`;

/** The grade of a class shown with it ("7 Oxford" → "7", "Oxford"); a group has none. */
export function gradeAndName(unit: ViewLesson['unit']): { grade: string | null; name: string } {
  if (unit.kind === 'group') return { grade: null, name: unit.name };
  const match = /^(\d+)\s+(.*)$/u.exec(unit.name);
  return match === null
    ? { grade: null, name: unit.name }
    : { grade: match[1] ?? null, name: match[2] ?? '' };
}
