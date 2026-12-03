import type { AttendanceMark, JournalGrid, JournalStudent } from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { ErrorState, EmptyState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useMayView, useView } from '@/features/access/use-view';
import {
  accountText,
  cellKindText,
  cellValueText,
  titleChanged,
} from '@/features/people/cell-lines';
import { momentText } from '@/lib/dates';
import {
  StaleDialog,
  storedOf,
  useSaveStates,
  type LastAction,
  type SaveState,
  type StaleCell,
} from './cell-saves';
import {
  cellHistoryQuery,
  copyAttendance,
  invalidateJournal,
  markAllPresent,
  saveAttendance,
  showTyped,
} from './journal-api';
import { withViaKey } from '../../lib/via-key';
import { ManageSearchIcon } from '@/components/icons';
import { PageLink } from '@/components/page-links';

/**
 * Attendance entry in the journal (task 6.3, pull request #211; `07`,
 * Entering data: "Every cell saves by itself and shows a saved sign";
 * "'All present' marks 1 for every student who is not yet marked"): the
 * typed mark of a cell, "all present" of a lesson, the notices of their
 * answers and the history that opens from a cell (decision 16). The server
 * decides who may enter (`canEnter` of each lesson); the grid follows it.
 */

/** The key of a cell: lesson and student. */
export const cellKey = (lessonId: string, studentId: string) => `${lessonId}/${studentId}`;

/** What the grid and lesson mode call to enter. */
export interface AttendanceEntry {
  /** Saves a mark (or clears the cell with `null`) on the version the grid read. */
  mark: (lessonId: string, student: JournalStudent, mark: AttendanceMark | null) => void;
  allPresent: (lessonId: string) => void;
  /** "Copy attendance" into the second lesson of a double (task 8.3a). */
  copy: (lessonId: string) => void;
  openHistory: (lessonId: string, student: JournalStudent) => void;
  /** Where each cell typed in this visit stands, for its sign (task 8.3a). */
  stateOf: (lessonId: string, studentId: string) => SaveState | undefined;
  /** Sends a mark "not saved" again (task 11.38: "not saved (tap to try again)"). */
  retry: (lessonId: string, studentId: string) => void;
  /** A save or "all present" is on its way. */
  busy: boolean;
  /**
   * "All present" or "copy attendance" is on its way: every cell of the lesson waits. A single
   * mark leaves the other students' buttons free, so marks tapped one after another on a phone
   * are not lost while the first is saved (owner, 20 November 2026).
   */
  bulk: boolean;
  /**
   * Whether a student's cell waits for its save and the journal read after it: a second mark
   * sent before the read lands would carry the old version and be refused as stale.
   */
  waiting: (lessonId: string, studentId: string) => boolean;
}

interface Notice {
  readonly kind: 'allPresent' | 'copy' | 'presentEarlier';
  readonly filled?: number;
  readonly skipped?: number;
  readonly names?: string;
}

/** A typed mark on its way: the key is made once and sent again on a retry. */
interface TypedMark {
  lessonId: string;
  studentId: string;
  mark: AttendanceMark | null;
  version: number | null;
  key: string;
  /** The "clear" answer once given: a retry sends the body last sent (spec review should-fix 6). */
  numbers?: 'clear';
}

/**
 * Task 11.43: the person answered Cancel to "Clear the classwork numbers?": nothing is sent and
 * the stored mark comes back on screen (the person chose not to change it; no entry is lost).
 */
class ClearDeclined extends Error {}

export function useAttendanceEntry(
  grid: JournalGrid,
  record: (action: LastAction) => void = () => undefined,
  /** Task 8.4: the correction a save of a lesson carries, if any. */
  correctionOf: (lessonId: string) => { reason: string } | undefined = () => undefined,
): {
  entry: AttendanceEntry;
  notices: React.JSX.Element;
} {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const saves = useSaveStates();
  const [stale, setStale] = useState<{ input: TypedMark; cell: StaleCell } | null>(null);
  // The cells whose save and the read after it are on their way (lesson mode waits on them).
  const [inFlight, setInFlight] = useState<ReadonlySet<string>>(new Set());
  // One "keep or clear" question at a time: marks saved at once each wait for the question
  // before them to be answered (a new question would answer the open one "keep" unseen).
  const questions = useRef<Promise<unknown>>(Promise.resolve());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [history, setHistory] = useState<{ lessonId: string; student: JournalStudent } | null>(
    null,
  );
  const nameOf = (id: string) => {
    const found = grid.students.find((one) => one.id === id);
    return found === undefined ? '' : `${found.lastName} ${found.firstName}`;
  };

  const save = useMutation({
    mutationFn: async (input: TypedMark) => {
      const send = (numbers?: 'clear') =>
        saveAttendance(
          input.lessonId,
          {
            saves: [
              {
                studentId: input.studentId,
                mark: input.mark,
                version: input.version,
                ...(numbers === undefined ? {} : { numbers }),
              },
            ],
            ...(correctionOf(input.lessonId) === undefined
              ? {}
              : { correction: correctionOf(input.lessonId) }),
          },
          input.key,
        );
      if (input.numbers !== undefined) return send(input.numbers);
      try {
        return await send();
      } catch (error) {
        // Task 11.43 (the owner, 2 December 2026): a student marked absent or skipped gets no
        // classwork number, so the question is Clear or Cancel only; homework numbers stay.
        if (!(error instanceof ApiFailure) || error.code !== 'numbers_keep_or_clear') throw error;
        const asked = questions.current.then(() =>
          confirm({
            title: t('journal.works.clearTitle'),
            text: t('journal.works.clearText', { names: nameOf(input.studentId) }),
            action: t('journal.works.clear'),
            destructive: true,
          }),
        );
        questions.current = asked.catch(() => undefined);
        if (!(await asked)) throw new ClearDeclined();
        input.numbers = 'clear';
        return send(input.numbers);
      }
    },
    onMutate: (input) => {
      setFailure(null);
      // Shown at once (`12`: "Save a journal cell: shown at once").
      showTyped(queryClient, {
        lessonId: input.lessonId,
        studentId: input.studentId,
        workIndex: null,
        value: input.mark,
      });
      saves.set(cellKey(input.lessonId, input.studentId), 'saving');
      setInFlight((now) => new Set(now).add(cellKey(input.lessonId, input.studentId)));
    },
    // After `onSuccess` and its read of the journal, or after a failure.
    onSettled: (_answer, _error, input) => {
      setInFlight((now) => {
        const next = new Set(now);
        next.delete(cellKey(input.lessonId, input.studentId));
        return next;
      });
    },
    onSuccess: async (answer, input) => {
      const key = cellKey(input.lessonId, input.studentId);
      saves.set(key, 'saved');
      saves.keepUnsent(key, null);
      record({
        lessonId: input.lessonId,
        cells: [...answer.cells.map((one) => ({ ...one, workId: null })), ...answer.cleared],
      });
      setNotice(
        answer.presentEarlier.length === 0
          ? null
          : { kind: 'presentEarlier', names: answer.presentEarlier.map(nameOf).join(', ') },
      );
      await invalidateJournal(queryClient);
    },
    onError: async (error, input) => {
      const key = cellKey(input.lessonId, input.studentId);
      if (error instanceof ClearDeclined) {
        saves.set(key, null);
        saves.keepUnsent(key, null);
        // The read puts the stored mark back in place of the one tapped.
        await invalidateJournal(queryClient);
        return;
      }
      // No answer, or a page too old for the server (edge/system-behaviour: "the page asks
      // to reload and keeps the unsent entries"): the typed value stays, "not saved".
      if (
        error instanceof ApiFailure &&
        (error.code === 'no_answer' || error.code === 'app_outdated')
      ) {
        // No answer: the typed value stays, "not saved", until the retry with the same key.
        saves.set(key, 'failed');
        saves.keepUnsent(key, { retry: () => save.mutate(input) });
        return;
      }
      saves.set(key, null);
      saves.keepUnsent(key, null);
      if (error instanceof ApiFailure && error.code === 'cell_stale') {
        // Both values, for the person to choose (edge/journal); the stored one is kept meanwhile.
        setStale({
          input,
          cell: {
            student: nameOf(input.studentId),
            attendance: true,
            workKind: null,
            mine: input.mark,
            stored: storedOf(error),
          },
        });
      } else {
        setFailure(error);
      }
      await invalidateJournal(queryClient);
    },
  });

  const all = useMutation({
    mutationFn: (lessonId: string) => markAllPresent(lessonId),
    onMutate: () => {
      setFailure(null);
    },
    onSuccess: async (answer, lessonId) => {
      for (const one of answer.filled) saves.set(cellKey(lessonId, one.studentId), 'saved');
      record({ lessonId, cells: answer.filled.map((one) => ({ ...one, workId: null })) });
      setNotice({
        kind: 'allPresent',
        filled: answer.filled.length,
        skipped: answer.skipped.length,
      });
      await invalidateJournal(queryClient);
    },
    onError: (error) => {
      setFailure(error);
    },
  });

  // Task 8.3a: "copy attendance" (From 6.3, review correction 4), reported as "all present" is.
  const copy = useMutation({
    mutationFn: (lessonId: string) => copyAttendance(lessonId),
    onMutate: () => {
      setFailure(null);
    },
    onSuccess: async (answer, lessonId) => {
      for (const one of answer.filled) saves.set(cellKey(lessonId, one.studentId), 'saved');
      record({ lessonId, cells: answer.filled.map((one) => ({ ...one, workId: null })) });
      setNotice({ kind: 'copy', filled: answer.filled.length, skipped: answer.skipped.length });
      await invalidateJournal(queryClient);
    },
    onError: (error) => {
      setFailure(error);
    },
  });

  const { mutate: saveMark, isPending: saving } = save;
  const { mutate: fillAll, isPending: filling } = all;
  const { mutate: copyMarks, isPending: copying } = copy;
  const { states, retry: retryCell } = saves;
  const entry = useMemo(
    (): AttendanceEntry => ({
      mark: (lessonId, student, mark) => {
        const index = grid.lessons.findIndex((one) => one.id === lessonId);
        saveMark({
          lessonId,
          studentId: student.id,
          mark,
          version: student.cells[index]?.version ?? null,
          key: crypto.randomUUID(),
        });
      },
      allPresent: (lessonId) => {
        fillAll(lessonId);
      },
      copy: (lessonId) => {
        copyMarks(lessonId);
      },
      openHistory: (lessonId, student) => {
        setHistory({ lessonId, student });
      },
      stateOf: (lessonId, studentId) => states.get(cellKey(lessonId, studentId)),
      retry: (lessonId, studentId) => {
        retryCell(cellKey(lessonId, studentId));
      },
      busy: saving || filling || copying,
      bulk: filling || copying,
      waiting: (lessonId, studentId) => inFlight.has(cellKey(lessonId, studentId)),
    }),
    [
      grid.lessons,
      saveMark,
      fillAll,
      copyMarks,
      states,
      retryCell,
      saving,
      filling,
      copying,
      inFlight,
    ],
  );

  const notices = (
    <>
      <div role="status" aria-live="polite" className="text-sm" data-entry-notice="true">
        {notice?.kind === 'allPresent' && (
          <p className="flex flex-wrap gap-x-1" data-all-present="true">
            <span>{t('journal.entry.allPresentFilled', { count: notice.filled ?? 0 })}</span>
            {(notice.skipped ?? 0) > 0 && (
              <span>{t('journal.entry.allPresentSkipped', { count: notice.skipped ?? 0 })}</span>
            )}
          </p>
        )}
        {notice?.kind === 'copy' && (
          <p className="flex flex-wrap gap-x-1" data-copy-attendance="true">
            <span>{t('journal.saving.copied', { count: notice.filled ?? 0 })}</span>
            {(notice.skipped ?? 0) > 0 && (
              <span>{t('journal.saving.copySkipped', { count: notice.skipped ?? 0 })}</span>
            )}
          </p>
        )}
        {notice?.kind === 'presentEarlier' && (
          <p data-present-earlier="true">
            {t('journal.entry.presentEarlier', { names: notice.names ?? '' })}
          </p>
        )}
      </div>
      {saves.notice}
      <FailureAlert error={failure} />
      {stale !== null && (
        <StaleDialog
          cells={[stale.cell]}
          onKeep={() => {
            setStale(null);
          }}
          onMine={() => {
            const { input, cell } = stale;
            setStale(null);
            saveMark({
              ...input,
              version: cell.stored?.version ?? null,
              key: crypto.randomUUID(),
            });
          }}
        />
      )}
      {history !== null && (
        <CellHistoryDialog
          lessonId={history.lessonId}
          student={history.student}
          journalId={grid.journal.id}
          date={grid.lessons.find((one) => one.id === history.lessonId)?.date ?? null}
          language={i18n.language}
          onClose={() => {
            setHistory(null);
          }}
        />
      )}
    </>
  );

  return { entry, notices };
}

/** The history of a student's cells in a lesson (`07`: "It opens from the cell"). */
function CellHistoryDialog({
  lessonId,
  student,
  journalId,
  date,
  language,
  onClose,
}: {
  lessonId: string;
  student: JournalStudent;
  journalId: string;
  date: string | null;
  language: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const history = useQuery(cellHistoryQuery(branchId, lessonId, student.id));
  // Task 8.9 (decision 2): the support view of the student, journal and date.
  const support = useMayView('journal_support');
  const title = t('journal.entry.historyTitle', {
    student: `${student.lastName} ${student.firstName}`,
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {support && date !== null && (
          <PageLink
            to="/journal/support"
            search={{ journal: journalId, student: student.id, date }}
            icon={ManageSearchIcon}
          >
            {t('journal.support.open')}
          </PageLink>
        )}
        {history.isError ? (
          <ErrorState error={history.error} onRetry={() => void history.refetch()} />
        ) : history.data === undefined ? (
          <LoadingOutline />
        ) : history.data.lines.length === 0 && history.data.workLines.length === 0 ? (
          <EmptyState text={t('journal.entry.historyEmpty')} />
        ) : (
          <Table aria-label={title}>
            <TableHeader>
              <TableRow>
                <TableHead>{t('journal.entry.historyCell')}</TableHead>
                <TableHead>{t('journal.entry.historyBefore')}</TableHead>
                <TableHead>{t('journal.entry.historyAfter')}</TableHead>
                <TableHead>{t('journal.entry.historyWho')}</TableHead>
                <TableHead>{t('journal.entry.historyWhen')}</TableHead>
                <TableHead>{t('journal.entry.historyHow')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.data.lines.map((line) => {
                const cell = {
                  attendance: line.work === null,
                  workKind: line.work?.kind ?? null,
                };
                return (
                  <TableRow key={`${line.work?.id ?? 'a'}:${String(line.version)}`}>
                    <TableCell>{cellKindText(t, cell)}</TableCell>
                    <TableCell>{cellValueText(t, cell, line.before)}</TableCell>
                    <TableCell>{cellValueText(t, cell, line.after)}</TableCell>
                    <TableCell>
                      {withViaKey(
                        t,
                        line.changedBy === null ? '—' : accountText(line.changedBy, '—'),
                        line.viaKey,
                      )}
                    </TableCell>
                    <TableCell>{momentText(language, line.changedAt)}</TableCell>
                    <TableCell>{t(`journal.changes.${line.changedHow}`)}</TableCell>
                  </TableRow>
                );
              })}
              {/* Task 8.1: the total and "not held" of the lesson's works (07: "The number and the total stay visible ... in the cell history"). */}
              {history.data.workLines.map((line) => {
                const work = t(
                  line.workKind === 'classwork'
                    ? 'journal.grid.parts.classwork'
                    : 'journal.grid.parts.homework',
                );
                const total = line.totalBefore !== line.totalAfter;
                // Task 10.6: a rename, or the takeover that replaced a typed title.
                const titled = titleChanged(line);
                const yesNo = (value: boolean | null) =>
                  value === null ? '—' : value ? t('journal.works.yes') : t('journal.works.no');
                return (
                  <TableRow key={line.id} data-work-line="true">
                    <TableCell>
                      {total
                        ? t('journal.works.historyTotal', { work })
                        : titled
                          ? t('journal.works.historyTitle', { work })
                          : t('journal.works.historyNotHeld', { work })}
                    </TableCell>
                    <TableCell>
                      {total
                        ? (line.totalBefore ?? '—')
                        : titled
                          ? (line.titleBefore ?? '—')
                          : yesNo(line.notHeldBefore)}
                    </TableCell>
                    <TableCell>
                      {total
                        ? (line.totalAfter ?? '—')
                        : titled
                          ? (line.titleAfter ?? '—')
                          : yesNo(line.notHeldAfter)}
                    </TableCell>
                    <TableCell>
                      {withViaKey(
                        t,
                        line.changedBy === null ? '—' : accountText(line.changedBy, '—'),
                        line.viaKey,
                      )}
                    </TableCell>
                    <TableCell>{momentText(language, line.changedAt)}</TableCell>
                    <TableCell>{t(`journal.works.changes.${line.changedHow}`)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('journal.entry.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
