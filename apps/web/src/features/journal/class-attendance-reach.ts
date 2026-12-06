import { timeText, type ClassAttendanceColumn } from '@sodiq/shared';
import type { TFunction } from 'i18next';

/**
 * The line of the reason's reach (task 11.51; `07`, Class attendance, Reasons: "a line naming the
 * lessons the reason covers (the day's 0 and 3 cells, for example 'The reason covers lessons 2, 3
 * and 4')"; the design file: "Sabab 2-, 3- va 4-soatlarga tegishli", one lesson "Sabab
 * 3-soatga tegishli"). The soats come first in their order, then the lessons with no soat by
 * their start (the 11.50 decision: a soat-less column is named by its start). Russian takes "ко"
 * before a first soat 2 ("ко 2-му"), "к" otherwise.
 */
export function reachText(
  t: TFunction,
  columns: readonly Pick<ClassAttendanceColumn, 'soat' | 'start'>[],
): string {
  const soats = columns.flatMap((one) => (one.soat === null ? [] : [one.soat]));
  const times = columns.flatMap((one) => (one.soat === null ? [timeText(one.start)] : []));
  const ko = soats[0] === 2;
  const soatPart = (): string | null => {
    const last = soats[soats.length - 1];
    if (last === undefined) return null;
    if (soats.length === 1) {
      return ko
        ? t('journal.classAttendance.card.reachSoatOneKo', { n: last })
        : t('journal.classAttendance.card.reachSoatOne', { n: last });
    }
    const list = soats
      .slice(0, -1)
      .map((n) => t('journal.classAttendance.card.reachSoatItem', { n }))
      .join(', ');
    return ko
      ? t('journal.classAttendance.card.reachSoatManyKo', { list, last })
      : t('journal.classAttendance.card.reachSoatMany', { list, last });
  };
  const timePart = (): string | null => {
    const last = times[times.length - 1];
    if (last === undefined) return null;
    if (times.length === 1) return t('journal.classAttendance.card.reachTimeOne', { time: last });
    return t('journal.classAttendance.card.reachTimeMany', {
      list: times.slice(0, -1).join(', '),
      last,
    });
  };
  const first = soatPart();
  const second = timePart();
  const what =
    first !== null && second !== null
      ? t('journal.classAttendance.card.reachBoth', { first, second })
      : (first ?? second ?? '');
  return t('journal.classAttendance.card.reach', { what });
}
