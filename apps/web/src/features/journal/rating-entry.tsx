import {
  ratingDateSchema,
  ratingTotalSchema,
  ratingEntrySaveSchema,
  ratingEntrySaveRequiredWhen,
  type JournalGrid,
  type JournalStudent,
  type RatingEntryValue,
  type RatingExam,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { DateField, Field, TextAreaField } from '@/components/field';
import { requiredOf } from '@/components/form/use-record-form';
import { ErrorState, EmptyState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SUBSECTION_TITLE } from '@/components/ui/control';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useView } from '@/features/access/use-view';
import { momentText, schoolDateText } from '@/lib/dates';
import {
  invalidateJournal,
  ratingHistoryQuery,
  saveRatingEntry,
  setRatingDate,
  setRatingNotHeld,
  setRatingTotal,
} from './journal-api';
import { readWorkAmount } from './work-amount';
import { withViaKey } from '../../lib/via-key';

/**
 * The rating exam of the quarter shown (task 8.2, pull request #218;
 * `edge/calculation`, "The rating exam"): scores typed in the grid's column,
 * a dialog for a student's entry ("did not sit", "exempt", the reason of a
 * late sitting or a retake, the history) and one for the exam (its date and
 * "not held"). The server decides who may do what (`canEnter`, `canExempt`,
 * `canSetDate`, `canSetNotHeld`); nothing is calculated here. Task 8.4: in
 * the correction of the exam (the Academic Vice Principal or the Super Admin,
 * code review 1, finding 2) every save carries `correction` with the reason
 * asked once, which is the reason of the entry (review correction 2), and
 * "exempt" may be replaced by a mark.
 */

/** What the grid calls to enter rating scores and open the dialogs. */
export interface RatingInput {
  readonly exam: RatingExam;
  /** Saves a typed score; over a stored entry it opens the dialog that asks the reason. */
  score: (student: JournalStudent, score: number | null) => void;
  openEntry: (student: JournalStudent) => void;
  openExam: () => void;
  busy: boolean;
}

/** The entry of a student, `null` when none. */
export const ratingEntryOf = (exam: RatingExam, studentId: string) =>
  exam.entries.find((one) => one.studentId === studentId) ?? null;

/** The text of an entry in a cell or a line: the score, or the words. */
export function useEntryText(): (entry: RatingEntryValue | null) => string {
  const { t } = useTranslation();
  // The same function while the language stays: the grid's columns are built from it, and a
  // new one on every render redrew the whole grid and dropped what a cell was being typed.
  return useCallback(
    (entry: RatingEntryValue | null) =>
      entry === null
        ? '—'
        : entry.kind === 'score'
          ? String(entry.score)
          : t(`journal.rating.kinds.${entry.kind}`),
    [t],
  );
}

export function useRatingEntry(
  grid: JournalGrid,
  correction?: { readonly reason: string },
): {
  rating: RatingInput | undefined;
  dialogs: React.JSX.Element;
} {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { t } = useTranslation();
  const [failure, setFailure] = useState<unknown>(null);
  const [entryOpen, setEntryOpen] = useState<{ studentId: string; typed: number | null } | null>(
    null,
  );
  const [examOpen, setExamOpen] = useState(false);
  // The students whose scores are above a total refused as too low (`total_below_numbers`).
  const [belowNames, setBelowNames] = useState<string | null>(null);
  const exam = grid.rating;

  const done = async () => {
    await invalidateJournal(queryClient);
  };

  const mutation = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onMutate: () => {
      setFailure(null);
    },
    onSuccess: done,
    onError: async (error) => {
      setFailure(error);
      await done();
    },
  });
  const { mutate, isPending } = mutation;

  const rating = useMemo((): RatingInput | undefined => {
    if (exam === null) return undefined;
    return {
      exam,
      score: (student, value) => {
        const stored = ratingEntryOf(exam, student.id);
        if (correction !== undefined) {
          if (stored === null && value === null) return;
          mutate(() =>
            saveRatingEntry(exam.journalId, exam.quarterId, {
              studentId: student.id,
              entry: value === null ? null : { kind: 'score', score: value },
              reason: correction.reason,
              version: stored?.version ?? null,
              correction: true,
            }),
          );
          return;
        }
        if (stored !== null) {
          // A write over an entry needs its reason (decision 9): the dialog asks it.
          setEntryOpen({ studentId: student.id, typed: value });
          return;
        }
        if (value === null) return;
        mutate(() =>
          saveRatingEntry(exam.journalId, exam.quarterId, {
            studentId: student.id,
            entry: { kind: 'score', score: value },
            reason: null,
            version: null,
          }),
        );
      },
      openEntry: (student) => {
        setEntryOpen({ studentId: student.id, typed: null });
      },
      openExam: () => {
        setExamOpen(true);
      },
      busy: isPending,
    };
  }, [exam, mutate, isPending, correction]);

  const student =
    entryOpen === null ? undefined : grid.students.find((one) => one.id === entryOpen.studentId);

  const dialogs = (
    <>
      {failure !== null && entryOpen === null && !examOpen && <FailureAlert error={failure} />}
      {exam !== null && student !== undefined && entryOpen !== null && (
        <EntryDialog
          exam={exam}
          student={student}
          typed={entryOpen.typed}
          correction={correction}
          busy={isPending}
          failure={failure}
          onSave={(entry, reason) => {
            const stored = ratingEntryOf(exam, student.id);
            mutate(
              () =>
                saveRatingEntry(exam.journalId, exam.quarterId, {
                  studentId: student.id,
                  entry,
                  reason: reason ?? correction?.reason ?? null,
                  version: stored?.version ?? null,
                  ...(correction === undefined ? {} : { correction: true }),
                }),
              {
                onSuccess: () => {
                  setEntryOpen(null);
                },
              },
            );
          }}
          onClose={() => {
            setEntryOpen(null);
            setFailure(null);
          }}
        />
      )}
      {exam !== null && examOpen && (
        <ExamDialog
          exam={exam}
          busy={isPending}
          failure={failure}
          onDate={(date) => {
            mutate(() =>
              setRatingDate(exam.journalId, exam.quarterId, { date, version: exam.version }),
            );
          }}
          belowNames={belowNames}
          onTotal={(total) => {
            setBelowNames(null);
            // As a work's total (`07`, The total): over scores it asks first, listing each
            // percent before and after; below a score the server refuses and names the students.
            mutate(async () => {
              try {
                return await setRatingTotal(exam.journalId, exam.quarterId, {
                  total,
                  version: exam.version,
                });
              } catch (error) {
                const nameOf = (studentId: string) => {
                  const found = grid.students.find((one) => one.id === studentId);
                  return found === undefined ? '—' : `${found.lastName} ${found.firstName}`;
                };
                if (error instanceof ApiFailure && error.code === 'total_below_numbers') {
                  setBelowNames(
                    (error.details ?? [])
                      .flatMap((detail) =>
                        detail.recordId === undefined ? [] : [nameOf(detail.recordId)],
                      )
                      .join(', '),
                  );
                }
                if (!(error instanceof ApiFailure) || error.code !== 'rating_exam_total_confirm')
                  throw error;
                const sure = await confirm({
                  title: t('journal.works.confirmTotalTitle'),
                  text: t('journal.works.confirmTotalText'),
                  names: (error.details ?? []).flatMap((detail) =>
                    detail.workScore === undefined || detail.recordId === undefined
                      ? []
                      : [
                          t('journal.works.confirmTotalLine', {
                            student: nameOf(detail.recordId),
                            score: detail.workScore.score,
                            before: detail.workScore.percentBefore ?? '—',
                            after: detail.workScore.percentAfter ?? '—',
                          }),
                        ],
                  ),
                  action: t('journal.works.confirmTotalAction'),
                });
                if (!sure) return null;
                return setRatingTotal(exam.journalId, exam.quarterId, {
                  total,
                  version: exam.version,
                  confirm: true,
                });
              }
            });
          }}
          onNotHeld={(notHeld) => {
            mutate(async () => {
              try {
                return await setRatingNotHeld(exam.journalId, exam.quarterId, {
                  notHeld,
                  version: exam.version,
                });
              } catch (error) {
                if (!(error instanceof ApiFailure) || error.code !== 'rating_exam_entries') {
                  throw error;
                }
                const count = error.details?.[0]?.count ?? 0;
                const confirmed = await confirm({
                  title: t('journal.rating.notHeldTitle'),
                  text: t('journal.rating.notHeldConfirm', { count }),
                  action: t('journal.rating.notHeld'),
                });
                if (!confirmed) return null;
                return setRatingNotHeld(exam.journalId, exam.quarterId, {
                  notHeld,
                  version: exam.version,
                  confirm: true,
                });
              }
            });
          }}
          onClose={() => {
            setExamOpen(false);
            setFailure(null);
            setBelowNames(null);
          }}
        />
      )}
    </>
  );

  return { rating, dialogs };
}

/** A student's entry: a score, "did not sit", "exempt", a clear, the reason over an entry, the history. */
function EntryDialog({
  exam,
  student,
  typed,
  correction,
  busy,
  failure,
  onSave,
  onClose,
}: {
  exam: RatingExam;
  student: JournalStudent;
  typed: number | null;
  correction: { readonly reason: string } | undefined;
  busy: boolean;
  failure: unknown;
  onSave: (entry: RatingEntryValue | null, reason: string | null) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { branchId } = useView();
  const entryText = useEntryText();
  const stored = ratingEntryOf(exam, student.id);
  const [score, setScore] = useState(
    typed === null
      ? stored?.entry?.kind === 'score'
        ? String(stored.entry.score)
        : ''
      : String(typed),
  );
  const [reason, setReason] = useState('');
  // A score from 0 up to the exam's total, with at most two digits after the point (the owner's
  // spec change of 25 December 2026), read as a work's number is.
  const amount = readWorkAmount(score, 0, exam.total);
  const read = amount.kind === 'value' ? amount.value : null;
  const valid = read !== null;
  // A correction's reason, asked once, is the reason of every entry it writes.
  const needsReason = stored !== null && correction === undefined;
  // Under a correction, "exempt" may be replaced by a mark (code review 1, finding 1).
  const entersOver = stored?.entry?.kind !== 'exempt' || correction !== undefined;
  const reasonText = reason.trim() === '' ? null : reason.trim();
  const ready = !needsReason || reasonText !== null;
  // The red asterisk (task 11.18) from the schema of the save: a score is a
  // whole number; the reason is required by the server over a stored entry
  // (`rating_exam_reason`), which the schema leaves nullable: its map says so.
  // Under a correction its reason is asked once, not here.
  const entryRequired = (field: 'entry' | 'reason') =>
    requiredOf(ratingEntrySaveSchema, { entry: score, reason }, field, {
      read: (values) => ({
        studentId: student.id,
        entry: {
          kind: 'score',
          score: ((typed) => (typed.kind === 'value' ? typed.value : null))(
            readWorkAmount(values.entry, 0, exam.total),
          ),
        },
        reason: values.reason.trim() === '' ? null : values.reason.trim(),
        version: null,
        correction: false,
      }),
      requiredWhen: ratingEntrySaveRequiredWhen,
      known: { stored: needsReason },
    });
  const history = useQuery(
    ratingHistoryQuery(branchId, exam.journalId, exam.quarterId, student.id),
  );
  const name = `${student.lastName} ${student.firstName}`;
  const title = t('journal.rating.entryTitle', { student: name });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent aria-label={title}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <p>
            {t('journal.rating.stored')}:{' '}
            <span data-stored-entry="true">{entryText(stored?.entry ?? null)}</span>
          </p>
          {exam.canEnter && (
            <Field
              type="text"
              inputMode="decimal"
              autoComplete="off"
              label={t('journal.rating.score')}
              value={score}
              required={entryRequired('entry')}
              error={
                score === '' || valid
                  ? undefined
                  : amount.kind === 'refused' && amount.reason === 'decimals'
                    ? t('journal.refusals.decimals')
                    : t('journal.works.amount', { total: exam.total })
              }
              onChange={(event) => {
                setScore(event.target.value);
              }}
            />
          )}
          {needsReason && (exam.canEnter || exam.canExempt) && (
            <TextAreaField
              label={t('journal.rating.reason')}
              value={reason}
              required={entryRequired('reason')}
              onChange={(event) => {
                setReason(event.target.value);
              }}
            />
          )}
          {failure !== null && <FailureAlert error={failure} />}
          <div className="flex flex-wrap gap-2">
            {exam.canEnter && entersOver && (
              <>
                <Button
                  disabled={busy || !valid || !ready}
                  onClick={() => {
                    if (read !== null) onSave({ kind: 'score', score: read }, reasonText);
                  }}
                >
                  {t('journal.rating.saveScore')}
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy || !ready}
                  onClick={() => {
                    onSave({ kind: 'did_not_sit' }, reasonText);
                  }}
                >
                  {t('journal.rating.kinds.did_not_sit')}
                </Button>
              </>
            )}
            {exam.canExempt && stored?.entry?.kind !== 'exempt' && (
              <Button
                variant="secondary"
                disabled={busy || !ready}
                onClick={() => {
                  onSave({ kind: 'exempt' }, reasonText);
                }}
              >
                {t('journal.rating.kinds.exempt')}
              </Button>
            )}
            {stored?.entry != null &&
              ((stored.entry.kind === 'exempt' && exam.canExempt) ||
                (stored.entry.kind !== 'exempt' && exam.canEnter)) && (
                <Button
                  variant="ghost"
                  disabled={busy || !ready}
                  onClick={() => {
                    onSave(null, reasonText);
                  }}
                >
                  {t('journal.rating.clear')}
                </Button>
              )}
          </div>
          <section className="grid gap-1">
            <h4 className={SUBSECTION_TITLE}>{t('journal.rating.history')}</h4>
            {history.isError ? (
              <ErrorState error={history.error} onRetry={() => void history.refetch()} />
            ) : history.data === undefined ? (
              <LoadingOutline />
            ) : history.data.lines.length === 0 ? (
              <EmptyState text={t('journal.rating.noHistory')} />
            ) : (
              <ul className="grid gap-1" aria-label={t('journal.rating.history')}>
                {history.data.lines.map((line) => (
                  <li key={`${line.kind}:${String(line.version)}:${line.changedAt}`}>
                    {t(
                      line.reason === null
                        ? 'journal.rating.line'
                        : 'journal.rating.lineWithReason',
                      {
                        change:
                          // A change of the total (the owner's spec change of 25 December 2026).
                          line.kind === 'exam' &&
                          line.totalBefore !== null &&
                          line.totalAfter !== null &&
                          line.totalBefore !== line.totalAfter
                            ? t('journal.rating.totalLine', {
                                before: line.totalBefore,
                                after: line.totalAfter,
                              })
                            : line.kind === 'exam'
                              ? t('journal.rating.examLine', {
                                  date:
                                    line.dateAfter === null
                                      ? '—'
                                      : schoolDateText(line.dateAfter, i18n.language),
                                })
                              : t('journal.rating.change', {
                                  before: entryText(line.before),
                                  after: entryText(line.after),
                                }),
                        reason: line.reason ?? '',
                        who: withViaKey(t, line.changedBy ?? '—', line.viaKey),
                        when: momentText(i18n.language, line.changedAt),
                      },
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('journal.entry.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The exam of the journal and quarter: its date by hand (or the linked exam's) and "not held". */
function ExamDialog({
  exam,
  busy,
  failure,
  onDate,
  onTotal,
  onNotHeld,
  onClose,
  belowNames,
}: {
  exam: RatingExam;
  busy: boolean;
  failure: unknown;
  belowNames: string | null;
  onDate: (date: string | null) => void;
  onTotal: (total: number) => void;
  onNotHeld: (notHeld: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState(exam.date ?? '');
  // The exam's total (the owner's spec change of 25 December 2026), typed as a work's total.
  const [total, setTotal] = useState(String(exam.total));
  const typedTotal = readWorkAmount(total, 1, 1000);
  const totalValue = typedTotal.kind === 'value' ? typedTotal.value : null;
  const title = t('journal.rating.examTitle');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent aria-label={title}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <DateField
            label={t('journal.rating.date')}
            value={date}
            // Optional: an empty date clears it (task 11.18, from `ratingDateSchema`).
            required={requiredOf(ratingDateSchema, { date }, 'date', {
              read: (values) => ({ date: values.date === '' ? null : values.date, version: null }),
            })}
            disabled={!exam.canSetDate}
            note={exam.fromExam ? t('journal.rating.fromExam') : undefined}
            onChange={(event) => {
              setDate(event.target.value);
            }}
          />
          <Field
            type="text"
            autoComplete="off"
            label={t('journal.rating.total')}
            value={total}
            required={requiredOf(ratingTotalSchema, { total }, 'total', {
              read: () => ({ total: totalValue, version: null }),
            })}
            disabled={!exam.canSetTotal}
            inputMode="decimal"
            error={
              total === '' || totalValue !== null
                ? undefined
                : typedTotal.kind === 'refused' && typedTotal.reason === 'decimals'
                  ? t('journal.refusals.decimals')
                  : t('journal.works.totalAmount')
            }
            onChange={(event) => {
              setTotal(event.target.value);
            }}
          />
          {failure !== null && <FailureAlert error={failure} />}
          {belowNames !== null && belowNames !== '' && (
            <p className="text-sm" data-below-total="true">
              {t('journal.works.aboveTotal', { names: belowNames })}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {exam.canSetTotal && (
              <Button
                disabled={busy || totalValue === null || totalValue === exam.total}
                onClick={() => {
                  if (totalValue !== null) onTotal(totalValue);
                }}
              >
                {t('journal.rating.saveTotal')}
              </Button>
            )}
            {exam.canSetDate && (
              <Button
                disabled={busy || date === (exam.date ?? '')}
                onClick={() => {
                  onDate(date === '' ? null : date);
                }}
              >
                {t('journal.rating.saveDate')}
              </Button>
            )}
            {exam.canSetNotHeld && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  onNotHeld(!exam.notHeld);
                }}
              >
                {exam.notHeld ? t('journal.rating.undoNotHeld') : t('journal.rating.notHeld')}
              </Button>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('journal.entry.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
