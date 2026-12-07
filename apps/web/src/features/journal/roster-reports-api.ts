import {
  rosterReportSchema,
  rosterReportsOpenSchema,
  rosterReportsSchema,
  type RosterReportSend,
  type RosterReportState,
} from '@sodiq/shared';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';
import { journalKey } from './journal-api';

/**
 * Reports that a student is not in a group or class (task 11.56; `07`, Not in this group; `05`,
 * Roster reports).
 */
const rosterKey = (branchId: string | null) => [...journalKey(branchId), 'roster'];

/** The students of a journal with an open report: the rows marked "Reported". */
export const rosterOpenQuery = (branchId: string | null, journalId: string, enabled: boolean) =>
  queryOptions({
    queryKey: [...rosterKey(branchId), 'open', journalId],
    queryFn: async () =>
      rosterReportsOpenSchema.parse(
        await answerOf(
          api.GET('/api/journal/journals/{journalId}/roster-reports', {
            params: { header: branchHeader(), path: { journalId } },
          }),
        ),
      ),
    enabled: branchId !== null && enabled,
  });

/** The Roster reports page: every report of the reader's scope, or the open or handled ones. */
export const rosterReportsQuery = (branchId: string | null, state: RosterReportState | null) =>
  queryOptions({
    queryKey: [...rosterKey(branchId), 'list', state],
    queryFn: async () =>
      rosterReportsSchema.parse(
        await answerOf(
          api.GET('/api/journal/roster-reports', {
            params: { header: branchHeader(), query: state === null ? {} : { state } },
          }),
        ),
      ).reports,
    enabled: branchId !== null,
  });

/** Every roster query of every branch, after a report is sent or marked. */
export const invalidateRoster = (queryClient: QueryClient): Promise<unknown> =>
  queryClient.invalidateQueries({
    queryKey: journalKey(),
    predicate: (query) => query.queryKey[2] === 'roster',
  });

/** "Not in this group": sends the report from a lesson (a second one while it is open is refused). */
export const sendRosterReport = (body: RosterReportSend) =>
  answerOf(
    api.POST('/api/journal/roster-reports', {
      params: { header: branchHeader() },
      body,
    }),
  ).then((answer) => rosterReportSchema.parse(answer));

/** "Mark handled" (`true`) or "Mark new" (`false`). */
export const markRosterReport = (id: string, handled: boolean) =>
  answerOf(
    api.POST('/api/journal/roster-reports/{id}/handled', {
      params: { header: branchHeader(), path: { id } },
      body: { handled },
    }),
  ).then((answer) => rosterReportSchema.parse(answer));
