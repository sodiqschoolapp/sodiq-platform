import type { JournalLesson, JournalStudent, JournalWork } from '@sodiq/shared';
import { cn } from 'cn';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, ErrorIcon } from '@/components/icons';
import { FIELD } from '@/components/ui/control';
import type { SaveState } from './cell-saves';
import { isRefusal, NOT_GRADED_TEXT, storedWorkEntry, typedWorkEntry } from './journal-grid';
import type { NumberRefusal } from './work-amount';
import { useWorkLabel } from './work-kind-tag';
import type { WorksEntry } from './works-entry';

/**
 * The small sign inside a box or a chosen button (task 11.38; `07`, Lesson mode, Saving: "each box
 * shows that it is being sent, saved (a small mark inside it) or not saved (tap to try again), in
 * space that is always there"): nothing while sending (the box's border says it), `check_circle`
 * once saved, `error` when not saved. Icons of the one set, named in words for a screen reader.
 */
export function SaveMark({ state }: { state: SaveState | undefined }) {
  const { t } = useTranslation();
  if (state === undefined || state === 'saving') return null;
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

/**
 * A number of one work for one student in lesson mode (`07`, Lesson mode: "one number box, which
 * takes a number once the total is set and shows "/ total" after it"). It saves as the grid does:
 * when the box is left or Enter is pressed, through `works.score` on the version the grid read; a
 * number over the total or with three decimals is refused here and stays in the box, marked.
 *
 * The phone's decimal keypad (`inputMode="decimal"`), whose comma is read as the point
 * (`work-amount.ts`); no buttons beside the box (`07`: "with no extra buttons on the rows"); a
 * typed "-" is still "not graded". Enter, the keypad's "Next", saves and goes on to the next
 * student's box of the same work. The box is never switched off while another number is saved
 * (owner, 20 November 2026). The percent the server worked out follows "/ total", in reserved
 * width (`07`, Classwork and homework: "The system shows the percent next to the number").
 */
export function LessonModeScore({
  lesson,
  index,
  work,
  workIndex,
  student,
  name,
  works,
  onRefused,
}: {
  lesson: JournalLesson;
  /** The place of the lesson in the grid: a student's cells follow the grid's lessons. */
  index: number;
  work: JournalWork;
  workIndex: number;
  student: JournalStudent;
  /** The work's name in a sentence: the plan's title, or "CW 1" / "HW 1". */
  name: string;
  works: WorksEntry;
  /** The reason of a refused number for the tab's status line, `null` once it is corrected. */
  onRefused: (refusal: NumberRefusal | null) => void;
}) {
  const { t } = useTranslation();
  const workLabel = useWorkLabel();
  const total = work.total;
  const typedCell = student.cells[index]?.works[workIndex];
  const stored = storedWorkEntry(typedCell);
  const shown = stored === null ? '' : stored === 'notGraded' ? NOT_GRADED_TEXT : String(stored);
  // What the person types, until it is sent; the server's value again after each answer.
  const [typed, setTyped] = useState<{ from: string; text: string } | null>(null);
  const text = typed !== null && typed.from === shown ? typed.text : shown;
  // The same entry, read at once: Enter sends it and moves the focus on, and the blur that follows
  // must not send it a second time (a second save on the old version was refused as stale).
  const unsent = useRef<{ from: string; text: string } | null>(null);
  const [refused, setRefused] = useState<NumberRefusal | null>(null);
  const state = works.stateOf(lesson.id, student.id, work);
  const invalid = refused !== null && typed !== null;

  /** Sends what was typed; false when the number is refused, so Enter stays on it. */
  const send = (): boolean => {
    const entry = unsent.current;
    unsent.current = null;
    if (entry === null || entry.from !== shown || total === null) return true;
    const value = typedWorkEntry(entry.text, total);
    if (isRefusal(value)) {
      setRefused(value);
      onRefused(value);
      return false;
    }
    setTyped(null);
    setRefused(null);
    onRefused(null);
    if (value !== stored) works.score(lesson, work, student, value);
    return true;
  };

  return (
    <span className="flex w-44 shrink-0 items-center gap-2" data-lesson-mode-work={work.id ?? ''}>
      <span className="relative w-18 shrink-0">
        <input
          // Task 11.46: 18 px, above the 16 px every field takes at phone width.
          data-large-text=""
          className={cn(
            FIELD,
            'pr-5 text-center text-lg font-semibold tabular-nums',
            // `07`, Saving: a soft border while sending, red when not saved; the width of the
            // border never changes, so nothing moves.
            state === 'saving' && 'border-dashed',
            (state === 'failed' || invalid) &&
              'outline-2 -outline-offset-2 outline-destructive outline-solid',
          )}
          inputMode="decimal"
          enterKeyHint="next"
          autoComplete="off"
          data-lesson-mode-field="true"
          data-save-state={state}
          aria-label={t('journal.lessonMode.score', {
            work: workLabel(work.kind, name),
            name: `${student.lastName} ${student.firstName}`,
          })}
          value={text}
          // Until the total is set no number can be typed (`07`, The total).
          disabled={total === null}
          // Its own save and the read after it are on their way: a second number would be sent on
          // the old version. Read only, not switched off, so the focus and keyboard stay.
          readOnly={works.waiting(lesson.id, student.id, work)}
          aria-invalid={invalid ? true : undefined}
          onClick={() => {
            // `07`, Saving: "not saved (tap to try again)".
            if (state === 'failed') works.retry(lesson.id, student.id, work);
          }}
          onChange={(event) => {
            const next = { from: shown, text: event.target.value };
            unsent.current = next;
            setTyped(next);
            if (refused !== null) {
              setRefused(null);
              onRefused(null);
            }
          }}
          onBlur={() => {
            send();
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            if (!send()) return;
            // The next student's box of this work, as Enter moves down in the grid.
            const fields = [
              ...(event.currentTarget
                .closest('[data-lesson-mode]')
                ?.querySelectorAll<HTMLInputElement>('input[data-lesson-mode-field]') ?? []),
            ];
            const next = fields[fields.indexOf(event.currentTarget) + 1];
            if (next === undefined) {
              event.currentTarget.blur();
              return;
            }
            next.focus();
            if (typeof next.scrollIntoView === 'function') {
              next.scrollIntoView({ block: 'center', behavior: 'smooth' });
            }
          }}
        />
        <span className="pointer-events-none absolute top-1 right-1 size-3.5">
          <SaveMark state={state} />
        </span>
      </span>
      <span
        className="w-11 shrink-0 text-sm text-muted-foreground tabular-nums"
        data-lesson-mode-out-of="true"
      >
        {total === null ? null : t('journal.lessonMode.outOf', { total })}
      </span>
      <span
        className="w-9 shrink-0 text-sm text-muted-foreground tabular-nums"
        data-lesson-mode-percent="true"
      >
        {typedCell?.percent !== null && typedCell?.percent !== undefined && (
          <>{t('journal.lessonMode.percent', { percent: typedCell.percent })}</>
        )}
      </span>
    </span>
  );
}
