import {
  subscriptionChoicesSchema,
  subscriptionListSchema,
  subscriptionSchema,
  type SubscriptionEdit,
  type SubscriptionRecord,
} from '@sodiq/shared';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';

/**
 * The school's subscriptions (task 11.28; `03`, Subscriptions): the Super Admin's alone. The rows
 * are the same in every branch; the branch of the request gives "today" (plan decision 6), so the
 * key holds it.
 */
export const subscriptionsKey = (branchId: string | null) =>
  ['setup', 'subscriptions', branchId] as const;

export const subscriptionsQuery = (branchId: string | null) =>
  queryOptions({
    queryKey: subscriptionsKey(branchId),
    enabled: branchId !== null,
    queryFn: async () =>
      subscriptionListSchema.parse(
        await answerOf(
          api.GET('/api/setup/subscriptions', { params: { header: branchHeader() } }),
        ),
      ),
  });

export const subscriptionChoicesQuery = (branchId: string | null) =>
  queryOptions({
    queryKey: [...subscriptionsKey(branchId), 'choices'],
    enabled: branchId !== null,
    queryFn: async () =>
      subscriptionChoicesSchema.parse(
        await answerOf(
          api.GET('/api/setup/subscriptions/choices', { params: { header: branchHeader() } }),
        ),
      ),
  });

/** Every branch's copy of the list, since the rows are of the whole school. */
export const invalidateSubscriptions = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ['setup', 'subscriptions'] });

export const createSubscription = async (record: SubscriptionRecord) =>
  subscriptionSchema.parse(
    await answerOf(
      api.POST('/api/setup/subscriptions', {
        params: { header: branchHeader() },
        body: record,
      }),
    ),
  );

export const editSubscription = async (id: string, edit: SubscriptionEdit) =>
  subscriptionSchema.parse(
    await answerOf(
      api.PUT('/api/setup/subscriptions/{id}', {
        params: { header: branchHeader(), path: { id } },
        body: edit,
      }),
    ),
  );

export const renewSubscription = async (id: string, version: number) =>
  subscriptionSchema.parse(
    await answerOf(
      api.POST('/api/setup/subscriptions/{id}/renewed', {
        params: { header: branchHeader(), path: { id } },
        body: { version },
      }),
    ),
  );

export const cancelSubscription = async (id: string, version: number, endedOn: string) =>
  subscriptionSchema.parse(
    await answerOf(
      api.POST('/api/setup/subscriptions/{id}/cancel', {
        params: { header: branchHeader(), path: { id } },
        body: { version, endedOn },
      }),
    ),
  );

export const restoreSubscription = async (id: string, version: number) =>
  subscriptionSchema.parse(
    await answerOf(
      api.POST('/api/setup/subscriptions/{id}/restore', {
        params: { header: branchHeader(), path: { id } },
        body: { version },
      }),
    ),
  );
