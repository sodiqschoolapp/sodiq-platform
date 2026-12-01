import { familySwitchSchema, type FamilySwitch } from '@sodiq/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';
import { answerOf } from '@/api/failure';

/** Task 11.34: the switch to family accounts, school-wide (no branch header). */
export const familySwitchKey = ['family-switch'] as const;

export const familySwitchQuery = () =>
  queryOptions({
    queryKey: familySwitchKey,
    queryFn: async () =>
      familySwitchSchema.parse(
        await answerOf(api.GET('/api/people/parent-accounts/family-switch')),
      ),
  });

/** The confirm: the accounts of the preview, exactly as shown; one key per confirm. */
export async function switchToFamilyAccounts(
  shown: FamilySwitch,
  key: string,
): Promise<FamilySwitch> {
  return familySwitchSchema.parse(
    await answerOf(
      api.POST('/api/people/parent-accounts/family-switch', {
        params: { header: { 'Idempotency-Key': key } },
        body: { seen: shown.accounts.map((one) => one.accountId) },
      }),
    ),
  );
}
