import { tutorCommentSchema, tutorCommentsSchema, type TutorCommentResolve } from '@sodiq/shared';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';
import { journalKey } from './journal-api';

/**
 * Comments for the tutor (task 11.59; `07`, Entering data, Comments; `08`, the Tutor row): the open
 * ones of the reader's own classes, and their resolution.
 */
const tutorCommentsKey = (branchId: string | null) => [...journalKey(branchId), 'tutorComments'];

export const tutorCommentsQuery = (branchId: string | null) =>
  queryOptions({
    queryKey: tutorCommentsKey(branchId),
    queryFn: async () =>
      tutorCommentsSchema.parse(
        await answerOf(
          api.GET('/api/journal/tutor-comments', { params: { header: branchHeader() } }),
        ),
      ).comments,
    enabled: branchId !== null,
  });

/** After a resolution: the home's list and every journal read (the comment's dialog shows it). */
export const invalidateTutorComments = (queryClient: QueryClient): Promise<unknown> =>
  queryClient.invalidateQueries({ queryKey: journalKey() });

/** "Resolve": the version read and what was done. */
export const resolveTutorComment = (id: string, body: TutorCommentResolve) =>
  answerOf(
    api.POST('/api/journal/tutor-comments/{id}/resolve', {
      params: { header: branchHeader(), path: { id } },
      body,
    }),
  ).then((answer) => tutorCommentSchema.parse(answer));
