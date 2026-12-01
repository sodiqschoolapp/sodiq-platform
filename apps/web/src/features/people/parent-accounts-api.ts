import {
  parentAccountSchema,
  parentLoginsPreviewSchema,
  parentLoginsRemadeSchema,
  parentSlipListSchema,
  parentsNeverUsedSchema,
  printedParentSlipsSchema,
  type Language,
  type ParentLoginsPreview,
  type ParentLoginsRemade,
  type PrintedParentSlips,
} from '@sodiq/shared';
import { queryOptions } from '@tanstack/react-query';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';

/**
 * The calls of the Parent accounts (task 11.1). The printed slips are answered once by a
 * mutation (`gcTime: 0` where it is used) and kept in no query cache.
 */

export const parentSlipsKey = (branchId: string | null, classId: string) =>
  ['parent-slips', branchId, classId] as const;

export const parentSlipsQuery = (branchId: string | null, classId: string) =>
  queryOptions({
    queryKey: parentSlipsKey(branchId, classId),
    queryFn: async () =>
      parentSlipListSchema.parse(
        await answerOf(
          api.GET('/api/people/classes/{classId}/parent-slips', {
            params: { header: branchHeader(), path: { classId } },
          }),
        ),
      ),
    enabled: branchId !== null,
  });

/**
 * Prints the slips of a class: with `only` null every parent to print; with the ids of the rows
 * ticked, those parents and no one else (a valid slip among them printed again).
 */
export async function printParentSlips(
  classId: string,
  language: Language,
  only: readonly string[] | null,
): Promise<PrintedParentSlips> {
  return printedParentSlipsSchema.parse(
    await answerOf(
      api.POST('/api/people/classes/{classId}/parent-slips', {
        params: { header: branchHeader(), path: { classId } },
        body: { language, printAgain: [], ...(only === null ? {} : { only: [...only] }) },
      }),
    ),
  );
}

export async function resetParentPassword(
  relativeId: string,
  language: Language,
): Promise<PrintedParentSlips> {
  return printedParentSlipsSchema.parse(
    await answerOf(
      api.POST('/api/people/parents/{relativeId}/password-reset', {
        params: { header: branchHeader(), path: { relativeId } },
        body: { language },
      }),
    ),
  );
}

export const parentAccountKey = (branchId: string | null, relativeId: string) =>
  ['parent-account', branchId, relativeId] as const;

export const parentAccountQuery = (branchId: string | null, relativeId: string) =>
  queryOptions({
    queryKey: parentAccountKey(branchId, relativeId),
    queryFn: async () =>
      parentAccountSchema.parse(
        await answerOf(
          api.GET('/api/people/parents/{relativeId}/account', {
            params: { header: branchHeader(), path: { relativeId } },
          }),
        ),
      ),
    enabled: branchId !== null,
  });

export const parentsNeverUsedQuery = (branchId: string | null) =>
  queryOptions({
    queryKey: ['parents-never-used', branchId] as const,
    queryFn: async () =>
      parentsNeverUsedSchema.parse(
        await answerOf(
          api.GET('/api/people/parent-accounts/never-used', {
            params: { header: branchHeader() },
          }),
        ),
      ),
    enabled: branchId !== null,
  });

/** Task 11.4: "Unlink" on the Parent page; task 11.35: one chat, named by its link. */
export async function unlinkParentTelegram(relativeId: string, linkId: string): Promise<void> {
  await answerOf(
    api.POST('/api/people/parents/{relativeId}/telegram-unlink', {
      params: { header: branchHeader(), path: { relativeId } },
      body: { linkId },
    }),
  );
}

/** Task 11.31: the Parent logins to make again, for the Super Admin (school-wide). */
export const parentLoginsKey = ['parent-logins'] as const;

export const parentLoginsQuery = (enabled: boolean) =>
  queryOptions({
    queryKey: parentLoginsKey,
    queryFn: async () =>
      parentLoginsPreviewSchema.parse(
        await answerOf(api.GET('/api/people/parent-accounts/logins-to-remake')),
      ),
    enabled,
  });

/** Renames the accounts of the preview, each row as it was shown; one key per confirm. */
export async function remakeParentLogins(
  shown: ParentLoginsPreview,
  key: string,
): Promise<ParentLoginsRemade> {
  return parentLoginsRemadeSchema.parse(
    await answerOf(
      api.POST('/api/people/parent-accounts/logins-to-remake', {
        params: { header: { 'Idempotency-Key': key } },
        body: {
          accounts: shown.accounts.map(({ accountId, oldLogin, newLogin }) => ({
            accountId,
            oldLogin,
            newLogin,
          })),
        },
      }),
    ),
  );
}
