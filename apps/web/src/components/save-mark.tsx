import { cn } from 'cn';
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, ErrorIcon, ProgressActivityIcon } from '@/components/icons';

/** Where a field or a box saved while typing stands in this visit. */
export type SaveState = 'saving' | 'saved' | 'failed';

/**
 * The small sign inside a field or a box that saves itself (task 11.38; `07`, Lesson mode, Saving:
 * "each box shows that it is being sent, saved (a small mark inside it) or not saved (tap to try
 * again), in space that is always there"; `12`: "Entries save automatically, with a visible saved
 * sign"). The owner, 5 December 2026: one sign for every field saved while typing, in the journal
 * and in the plans: a turning circle while it is sent, the green `check_circle` once saved, the red
 * `error` when not saved. Nothing before the first key. Icons of the one set, named in words for a
 * screen reader.
 */
export function SaveMark({ state }: { state: SaveState | undefined }) {
  const { t } = useTranslation();
  if (state === undefined) return null;
  if (state === 'saving') {
    return (
      <ProgressActivityIcon
        className="size-3.5 text-muted-foreground motion-safe:animate-spin"
        role="img"
        aria-label={t('journal.saving.saving')}
        data-save-state={state}
      />
    );
  }
  const label = state === 'saved' ? t('journal.entry.saved') : t('journal.saving.notSaved');
  const Icon = state === 'saved' ? CheckCircleIcon : ErrorIcon;
  return (
    <Icon
      className={cn('size-3.5', state === 'saved' ? 'text-success' : 'text-destructive')}
      role="img"
      aria-label={label}
      data-save-state={state}
    />
  );
}
