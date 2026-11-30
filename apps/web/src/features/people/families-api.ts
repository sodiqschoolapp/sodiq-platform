import { splitFamiliesSchema, type SplitFamilies } from '@sodiq/shared';
import { queryOptions } from '@tanstack/react-query';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';

/** Task 11.33: the families of brothers and sisters whose main contacts differ. */
export const familiesKey = (branchId: string | null) => ['split-families', branchId] as const;

export const familiesQuery = (branchId: string | null) =>
  queryOptions({
    queryKey: familiesKey(branchId),
    queryFn: async () =>
      splitFamiliesSchema.parse(
        await answerOf(api.GET('/api/people/families', { params: { header: branchHeader() } })),
      ),
    enabled: branchId !== null,
  });

/** One family of a confirm: its children as the list showed them, and the relative chosen. */
export interface FamilyChoice {
  studentIds: string[];
  relativeId: string;
}

/** The confirm; one key per confirm. Answers the families left. */
export async function confirmFamilies(
  families: readonly FamilyChoice[],
  key: string,
): Promise<SplitFamilies> {
  return splitFamiliesSchema.parse(
    await answerOf(
      api.POST('/api/people/families/confirm', {
        params: { header: { ...branchHeader(), 'Idempotency-Key': key } },
        body: { families: families.map((family) => ({ ...family })) },
      }),
    ),
  );
}
