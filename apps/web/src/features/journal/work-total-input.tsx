import {
  WORK_TOTAL_MAX,
  WORK_TOTAL_MIN,
  type JournalLesson,
  type JournalWork,
} from '@sodiq/shared';
import { cn } from 'cn';
import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { failureText } from '@/api/failure-text';
import { SaveMark } from '@/components/save-mark';
import { Button } from '@/components/ui/button';
import { FIELD } from '@/components/ui/control';
import { useAutosave } from './autosave';
import { readWorkAmount, refusalText } from './work-amount';
import type { LessonEdits } from './works-entry';

const textOf = (total: number | null | undefined): string =>
  total === null || total === undefined ? '' : String(total);

/** Two typed totals are the same for the server when they read as the same number. */
const sameTotal = (a: string, b: string): boolean => {
  const one = readWorkAmount(a, WORK_TOTAL_MIN, WORK_TOTAL_MAX);
  const other = readWorkAmount(b, WORK_TOTAL_MIN, WORK_TOTAL_MAX);
  return one.kind === 'value' && other.kind === 'value'
    ? one.value === other.value
    : a.trim() === b.trim();
};

/**
 * The total of a work (Jami ball; `07`, The total), saved while typing as its title is (the owner,
 * 5 December 2026: "Total of CW and HW is not auto saving until outside of the input is tapped"):
 * a moment after the last key, on leaving the field and on Enter (`useAutosave`), with the sign of
 * every field saved while typing inside the box. The teacher types it each time: nothing is offered
 * in the empty field, and an emptied field sends nothing.
 *
 * A total over numbers already typed asks first (`total_confirm`, the percents before and after):
 * that change waits for leaving the field or Enter, so no question opens between two keys; "keep"
 * gives the stored total back. A number the box refuses (letters, three decimals, out of range) is
 * said under it and never sent.
 */
export function WorkTotalInput({
  lesson,
  work,
  edits,
  layout,
  name,
  disabled = false,
  autoFocus = false,
}: {
  lesson: JournalLesson;
  /** `null` until the work exists: the field is switched off. */
  work: JournalWork | null;
  edits: Pick<LessonEdits, 'total' | 'entriesIn'>;
  /** `stacked`: label, box and message under each other (lesson mode); `inline`: the editor's row. */
  layout: 'stacked' | 'inline';
  /** The work's name, for the box's label in the editor's row. */
  name?: string;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const withNumbers = work !== null && edits.entriesIn(lesson, work) > 0;
  const auto = useAutosave<string>({
    stored: textOf(work?.total),
    same: sameTotal,
    sendable: (value) => {
      const read = readWorkAmount(value, WORK_TOTAL_MIN, WORK_TOTAL_MAX);
      return work !== null && read.kind === 'value' && read.value !== null;
    },
    save: async (value) => {
      const read = readWorkAmount(value, WORK_TOTAL_MIN, WORK_TOTAL_MAX);
      if (work === null || read.kind !== 'value' || read.value === null) return 'failed';
      return edits.total(lesson, work, read.value);
    },
    label: t('journal.lessonMode.total'),
    focus: () => {
      input.current?.focus();
    },
    pause: !withNumbers,
  });
  const read = readWorkAmount(auto.value, WORK_TOTAL_MIN, WORK_TOTAL_MAX);
  const problem =
    read.kind === 'refused'
      ? refusalText(t, { reason: read.reason, min: WORK_TOTAL_MIN, max: WORK_TOTAL_MAX })
      : null;
  const refusal = auto.refused === null ? null : failureText(t, auto.refused);
  const leave = () => {
    // An emptied total is not sent: the stored one comes back.
    if (auto.current().trim() === '' && work !== null && work.total !== null) {
      auto.type(textOf(work.total));
      return;
    }
    auto.flush();
  };
  const message = problem ?? refusal;
  const box = (
    <span className={cn('relative', layout === 'inline' ? 'w-24' : 'block')}>
      <input
        ref={input}
        id={id}
        className={cn(FIELD, 'pr-7 text-center tabular-nums')}
        // The decimal keypad; its comma is read as the point (task 11.38).
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        // The work's header opened the editor: the total waits for the number.
        autoFocus={autoFocus}
        value={auto.value}
        disabled={work === null || disabled}
        aria-describedby={`${id}-message`}
        aria-invalid={message === null ? undefined : true}
        {...(layout === 'inline' && name !== undefined
          ? { 'aria-label': t('journal.editor.totalOf', { name }) }
          : {})}
        data-lesson-mode-total={layout === 'stacked' ? 'true' : undefined}
        data-work-total="true"
        data-save-state={auto.state}
        onClick={() => {
          // `07`, Saving: "not saved (tap to try again)"; a refusal is not sent again.
          if (auto.state === 'failed' && auto.refused === null) auto.retry();
        }}
        onChange={(event) => {
          auto.type(event.target.value);
        }}
        onBlur={leave}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          event.currentTarget.blur();
        }}
      />
      <span className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2">
        <SaveMark state={auto.state} />
      </span>
    </span>
  );
  // The message's line is always there, so a refusal moves nothing (`07`, Saving).
  const line = (
    <span
      id={`${id}-message`}
      className="min-h-4 text-xs text-destructive"
      data-work-total-message="true"
    >
      {message ??
        (auto.state === 'failed' ? (
          <>
            {t('journal.lessonMode.topicState.notSaved')}
            {' · '}
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              data-work-total-retry="true"
              onClick={auto.retry}
            >
              {t('journal.lessonMode.topicState.retry')}
            </Button>
          </>
        ) : null)}
    </span>
  );
  if (layout === 'stacked') {
    return (
      <div className="grid gap-1 text-sm sm:w-32">
        <label htmlFor={id} className="font-semibold">
          {t('journal.lessonMode.total')}
        </label>
        {box}
        {line}
      </div>
    );
  }
  return (
    <div className="grid gap-1">
      <span className="flex items-center gap-1.5">
        <span className="text-muted-foreground">{t('journal.editor.total')}</span>
        {box}
      </span>
      {line}
    </div>
  );
}
