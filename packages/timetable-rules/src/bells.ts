/**
 * The bell schedule of a branch and the soat of a lesson
 * (docs/spec/03-school-setup.md, Bell schedule; docs/spec/06-timetable.md,
 * Model, Soat; task 11.41).
 *
 * "A lesson's soat is the soat whose time holds the lesson's start, on every
 * day and in every day template, so a lunch that takes one or two soats moves
 * no number. A slot of break kind that covers a soat (lunch) shows its name in
 * that soat. A lesson whose start falls in no soat has no number and shows its
 * time … A branch with no bell schedule numbers its lessons by their place
 * among the day's lesson slots, as before."
 *
 * The soat is only for what people see, type and choose. Every rule of order
 * (a double, a free period, the shortened day, the used-slot check, the
 * weekly-to-dated matching) counts `lessonOrder`, and every clash check keeps
 * clock time (build plan 11.41).
 *
 * Times are whole minutes after midnight of the school date, in branch time;
 * ranges are half-open (docs/spec/edge-cases/developer-rules.md, Lesson times).
 */
import type { Day, DaySlot } from './day.js';

/** One soat of a bell schedule. */
export interface Bell {
  readonly number: number;
  readonly start: number;
  readonly end: number;
}

/** The soats of the bell schedule in force on a date, in number order; `null` when the branch has none. */
export type Bells = readonly Bell[];

/** A slot of a day with its soat. */
export interface NumberedSlot extends DaySlot {
  /**
   * The number shown, typed and chosen for a lesson slot: its soat, or, with no
   * bell schedule, its place among the lesson slots. `null` for a break, and for
   * a lesson slot whose start falls in no soat.
   */
  readonly soat: number | null;
  /** The soats whose start a break slot covers (lunch); empty for a lesson slot and with no bells. */
  readonly soatsCovered: readonly number[];
}

/** The soat whose time holds the minute, or `null`. */
export function soatAt(bells: Bells, minute: number): number | null {
  return bells.find((bell) => bell.start <= minute && minute < bell.end)?.number ?? null;
}

/** The slots of a day with the soat of each. */
export function numberDay(day: Day, bells: Bells | null): NumberedSlot[] {
  return day.slots.map((slot): NumberedSlot => {
    if (slot.kind === 'lesson') {
      return {
        ...slot,
        soat: bells === null ? slot.lessonOrder : soatAt(bells, slot.start),
        soatsCovered: [],
      };
    }
    return {
      ...slot,
      soat: null,
      soatsCovered:
        bells === null
          ? []
          : bells
              .filter((bell) => slot.start <= bell.start && bell.start < slot.end)
              .map((bell) => bell.number),
    };
  });
}

/**
 * The soat of a dated lesson from its own start (a moved lesson, a shortened
 * day and a special date take the soat of their real start). With no bells,
 * its place among the lesson slots of the day that holds it at that start, or
 * `null` when no lesson slot of that day starts then.
 */
export function soatOfLesson(bells: Bells | null, start: number, day: Day | null): number | null {
  if (bells !== null) return soatAt(bells, start);
  return (
    day?.slots.find((slot) => slot.kind === 'lesson' && slot.start === start)?.lessonOrder ?? null
  );
}

/** The lesson slots of the day whose soat is `soat`: none, one, or two that drift against the bells. */
export function slotsOfSoat(day: Day, bells: Bells | null, soat: number): NumberedSlot[] {
  return numberDay(day, bells).filter((slot) => slot.kind === 'lesson' && slot.soat === soat);
}

export interface BellProblems {
  /** Lesson slots whose start falls in no soat. */
  readonly outside: readonly { start: number; end: number }[];
  /** Soats that hold the start of two or more lesson slots. */
  readonly shared: readonly { soat: number; starts: readonly number[] }[];
}

/** What the bell schedule's page lists for one day (`03`: "so they are fixed"). */
export function bellProblems(day: Day, bells: Bells): BellProblems {
  const lessons = numberDay(day, bells).filter((slot) => slot.kind === 'lesson');
  const outside = lessons
    .filter((slot) => slot.soat === null)
    .map((slot) => ({ start: slot.start, end: slot.end }));
  const bySoat = new Map<number, number[]>();
  for (const slot of lessons) {
    if (slot.soat === null) continue;
    bySoat.set(slot.soat, [...(bySoat.get(slot.soat) ?? []), slot.start]);
  }
  const shared = [...bySoat]
    .filter(([, starts]) => starts.length > 1)
    .sort(([a], [b]) => a - b)
    .map(([soat, starts]) => ({ soat, starts }));
  return { outside, shared };
}

/** Whether two bell schedules have the same soats (numbers and times); two `null` are the same. */
export function sameBells(a: Bells | null, b: Bells | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.length === b.length &&
    a.every((bell, index) => {
      const other = b[index];
      return (
        other !== undefined &&
        other.number === bell.number &&
        other.start === bell.start &&
        other.end === bell.end
      );
    })
  );
}

/** What a typed soat (and start) names on a day. */
export type SoatChoice =
  | { readonly slot: NumberedSlot }
  | { readonly problem: 'no_such_lesson_slot' }
  | { readonly problem: 'soat_two_lessons'; readonly starts: readonly number[] };

/**
 * The lesson slot a person names by its soat, its start, or both (`03`, Bell
 * schedule: "where a soat is typed for such a class … the person is asked
 * which lesson is meant"; task 11.41, decision 1). A start names the lesson
 * slot that begins then, and must agree with a soat given with it. A soat alone
 * that holds two lesson slots is answered with their starts, so the person
 * chooses; one that holds none (a lunch, a soat past the day) names nothing.
 */
export function chooseSoat(
  day: Day,
  bells: Bells | null,
  soat: number | undefined,
  start: number | undefined,
): SoatChoice {
  const lessons = numberDay(day, bells).filter((slot) => slot.kind === 'lesson');
  if (start !== undefined) {
    const slot = lessons.find((one) => one.start === start);
    if (slot === undefined || (soat !== undefined && slot.soat !== soat)) {
      return { problem: 'no_such_lesson_slot' };
    }
    return { slot };
  }
  const found = lessons.filter((one) => soat !== undefined && one.soat === soat);
  const [only] = found;
  if (only === undefined) return { problem: 'no_such_lesson_slot' };
  if (found.length > 1) {
    return { problem: 'soat_two_lessons', starts: found.map((one) => one.start) };
  }
  return { slot: only };
}
