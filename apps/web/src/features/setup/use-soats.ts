import { bellScheduleAnswerSchema, type BellScheduleVersion } from '@sodiq/shared';
import { numberDay, soatAt, type Bells, type Day } from '@sodiq/timetable-rules';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';
import { useView } from '@/features/access/use-view';

/** The versions of the branch's bell schedule, without the page's lists (task 11.41). */
export const bellVersionsQuery = (branchId: string | null) =>
  queryOptions({
    queryKey: ['setup', 'bellVersions', branchId],
    queryFn: async () =>
      bellScheduleAnswerSchema.parse(
        await answerOf(
          api.GET('/api/setup/bell-schedule', {
            params: { header: branchHeader(), query: { lists: 'no' } },
          }),
        ),
      ).versions,
    enabled: branchId !== null,
  });

/** The soats in force on a date; `null` where the branch has none (the old numbering). */
export function bellsOn(versions: readonly BellScheduleVersion[], date: string): Bells | null {
  const version = versions.find(
    (one) =>
      !one.withdrawn &&
      one.validFrom <= date &&
      (one.validUntil === null || date < one.validUntil),
  );
  return version === undefined ? null : version.soats;
}

/**
 * The soat of a slot of the builder's screens (task 11.41: W8, W10 to W15 of the inventory),
 * read by the rule engine from the bells of the branch on a date. Where the bells are not read
 * yet, failed, or the branch has none, `soatOf` answers `undefined` and the screen keeps its old
 * label; with bells, a slot in no soat answers `null`.
 */
export function useSoats() {
  const { branchId } = useView();
  const versions = useQuery(bellVersionsQuery(branchId)).data;
  return {
    /** The soat holding `start` on `date`. */
    soatOf: (date: string, start: number): number | null | undefined => {
      const bells = versions === undefined ? null : bellsOn(versions, date);
      return bells === null ? undefined : soatAt(bells, start);
    },
    /** The slots of a day numbered by soat on `date`; `null` where the branch has no bells. */
    numbered: (date: string, day: Day) => {
      const bells = versions === undefined ? null : bellsOn(versions, date);
      return bells === null ? null : numberDay(day, bells);
    },
  };
}
