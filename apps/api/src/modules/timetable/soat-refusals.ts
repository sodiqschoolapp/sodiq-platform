import { timeText } from '@sodiq/shared';
import { ApiException } from '../../http/api-exception.js';

/**
 * The refusal of a soat that holds two lesson slots of a class (task 11.41,
 * decision 1; `03`, Bell schedule: "where a soat is typed for such a class …
 * the person is asked which lesson is meant"): the starts, so that the request
 * is sent again naming one by its start. `path` names the field of the soat,
 * `recordId` the class or group where several are chosen.
 */
export function soatTwoLessons(
  starts: readonly number[],
  options: { readonly path?: string; readonly soat?: number; readonly recordId?: string } = {},
): ApiException {
  return new ApiException('soat_two_lessons', 409, undefined, [
    {
      path: options.path ?? 'lessonNumber',
      code: 'soat_two_lessons',
      message: `The soat holds lessons starting at ${starts.map(timeText).join(', ')}.`,
      ...(options.soat === undefined ? {} : { soat: options.soat }),
      ...(options.recordId === undefined ? {} : { recordId: options.recordId }),
      lessonStarts: starts.map(timeText),
    },
  ]);
}
