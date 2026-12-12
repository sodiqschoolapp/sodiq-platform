import {
  ENTRIES_DELETE_REASON_MAX_LENGTH,
  entriesDeleteReasonSchema,
  SUBJECT_ENTRY_KINDS,
  type ErrorDetail,
  type SubjectEntriesChoice,
} from '@sodiq/shared';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { TextAreaField } from '@/components/field';
import { requiredOf } from '@/components/form/use-record-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type Answer = (choice: SubjectEntriesChoice | null) => void;

type EntryKind = (typeof SUBJECT_ENTRY_KINDS)[number];

/** One count of the refusal: a quarter, a kind and how many entries. */
interface Count {
  readonly quarter: number;
  readonly kind: EntryKind;
  readonly entries: number;
}

const kindOf = (code: string): EntryKind | undefined =>
  SUBJECT_ENTRY_KINDS.find((one) => one === code);

/** The counts of a `subject_comments_only_entries` refusal, and whether Delete is offered. */
export function entriesOf(details: readonly ErrorDetail[]): {
  counts: Count[];
  mayDelete: boolean;
} {
  const counts = details.flatMap((one) => {
    const kind = kindOf(one.code);
    return kind === undefined || one.quarter === undefined || one.count === undefined
      ? []
      : [{ quarter: one.quarter, kind, entries: one.count }];
  });
  return { counts, mayDelete: details.some((one) => one.mayDelete === true) };
}

const REASON_SCHEMA = entriesDeleteReasonSchema;

/** The reason's one field as a form reads it, so its red asterisk comes from the schema. */
const REASON_FORM = {
  safeParse: (input: unknown) => {
    const reason =
      typeof input === 'object' && input !== null && 'reason' in input ? input.reason : undefined;
    const checked = REASON_SCHEMA.safeParse(reason);
    return checked.success
      ? { success: true as const, data: checked.data }
      : {
          success: false as const,
          error: {
            issues: checked.error.issues.map((issue) => ({
              ...issue,
              path: ['reason', ...issue.path],
            })),
          },
        };
  },
};

/**
 * Task 11.61 (`edge/journal`, Comments-only journals): the choice for the entries of the quarters a
 * change to comments only reaches, in every branch. The server answers their counts per quarter
 * and kind (409 `subject_comments_only_entries`); the person keeps them (stored and hidden, back
 * on a change back) or, the Super Admin only (`mayDelete` of the answer), deletes them with a
 * reason. `ask` answers the choice with the number shown, or `null` when the person went back.
 */
export function useEntriesChoice(): {
  ask: (details: readonly ErrorDetail[]) => Promise<SubjectEntriesChoice | null>;
  dialog: ReactNode;
} {
  const [open, setOpen] = useState<ReturnType<typeof entriesOf> | null>(null);
  const answer = useRef<Answer | null>(null);
  const ask = useCallback(
    (details: readonly ErrorDetail[]): Promise<SubjectEntriesChoice | null> =>
      new Promise((resolve) => {
        answer.current = resolve;
        setOpen(entriesOf(details));
      }),
    [],
  );
  const close = (choice: SubjectEntriesChoice | null) => {
    answer.current?.(choice);
    answer.current = null;
    setOpen(null);
  };
  return {
    ask,
    dialog: open === null ? null : <EntriesDialog {...open} onClose={close} />,
  };
}

function EntriesDialog({
  counts,
  mayDelete,
  onClose,
}: {
  counts: readonly Count[];
  mayDelete: boolean;
  onClose: (choice: SubjectEntriesChoice | null) => void;
}): React.JSX.Element {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState(false);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const checked = REASON_SCHEMA.safeParse(reason);
  const seen = counts.reduce((sum, one) => sum + one.entries, 0);
  const title = t('setup.subjects.entries.title');
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          aria-label={title}
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!deleting) return;
            setTried(true);
            if (checked.success) onClose({ choice: 'delete', seen, reason: checked.data });
          }}
        >
          <ul className="grid gap-1 text-sm" data-entry-counts="true">
            {counts.map((one) => (
              <li
                key={`${String(one.quarter)}:${one.kind}`}
                data-quarter={one.quarter}
                data-kind={one.kind}
              >
                <span className="font-semibold">
                  {t('setup.subjects.entries.quarter', { number: one.quarter })}
                </span>
                {' · '}
                {t(`setup.subjects.entries.kinds.${one.kind}`)}
                {': '}
                {t('setup.subjects.entries.count', { count: one.entries })}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">{t('setup.subjects.entries.keepText')}</p>
          {deleting && (
            <>
              <TextAreaField
                label={t('setup.subjects.entries.reason')}
                value={reason}
                required={requiredOf(REASON_FORM, { reason }, 'reason')}
                maxLength={ENTRIES_DELETE_REASON_MAX_LENGTH}
                aria-invalid={tried && !checked.success}
                onChange={(event) => setReason(event.target.value)}
              />
              {tried && !checked.success && (
                <span role="alert" className="text-sm text-destructive">
                  {t('setup.subjects.entries.reasonMissing')}
                </span>
              )}
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onClose(null)}>
              {t('setup.subjects.entries.back')}
            </Button>
            {deleting ? (
              <Button type="submit" variant="destructive-fill">
                {t('setup.subjects.entries.deleteNow')}
              </Button>
            ) : (
              <>
                {mayDelete && (
                  <Button type="button" variant="destructive" onClick={() => setDeleting(true)}>
                    {t('setup.subjects.entries.delete')}
                  </Button>
                )}
                <Button type="button" onClick={() => onClose({ choice: 'keep', seen })}>
                  {t('setup.subjects.entries.keep')}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
