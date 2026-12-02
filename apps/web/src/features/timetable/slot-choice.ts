import { timeText } from '@sodiq/shared';
import type { TFunction } from 'i18next';

/**
 * A lesson slot offered by its soat and its start (task 11.41, decision 1): the value "7@14:00"
 * of a select sends both, so a soat that holds two lessons of the class, or a bell schedule
 * changed since the form opened, never takes another lesson; a slot in no soat is "@08:00".
 */
export const slotValue = (soat: number | null, start: number): string =>
  `${soat === null ? '' : String(soat)}@${timeText(start)}`;

/** The soat and the start a value names, under the names a body gives them. */
export function slotOf<Soat extends string, Start extends string>(
  value: string,
  soatKey: Soat,
  startKey: Start,
): Partial<Record<Soat, number>> & Partial<Record<Start, string>> {
  if (value === '') return {};
  const [soat = '', start = ''] = value.split('@');
  return {
    ...(soat === '' ? {} : { [soatKey]: Number(soat) }),
    ...(start === '' ? {} : { [startKey]: start }),
  } as Partial<Record<Soat, number>> & Partial<Record<Start, string>>;
}

/** "Period 7, 14:00–14:40", or the time alone for a slot in no soat. */
export const slotText = (
  t: TFunction,
  slot: { lessonNumber: number | null; start: number; end: number },
): string =>
  slot.lessonNumber === null
    ? t('timetable.day.slotTime', { start: timeText(slot.start), end: timeText(slot.end) })
    : t('timetable.day.slotLabel', {
        number: slot.lessonNumber,
        start: timeText(slot.start),
        end: timeText(slot.end),
      });
