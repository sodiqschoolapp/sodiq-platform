import {
  COMMENT_MAX_LENGTH,
  COMMENT_VISIBILITIES,
  commentSaveSchema,
  type CommentHistoryQuery,
  type CommentTarget,
  type CommentVisibility,
  type JournalComment,
  type JournalGrid,
} from '@sodiq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cn } from 'cn';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { failureText } from '@/api/failure-text';
import { CheckCircleIcon, ErrorIcon } from '@/components/icons';
import { requiredOf } from '@/components/form/use-record-form';
import { SelectField, TextAreaField } from '@/components/field';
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
import { momentText } from '@/lib/dates';
import { commentHistoryQuery, invalidateJournal, saveComment } from './journal-api';
import { withViaKey } from '../../lib/via-key';
import { useAutosave } from './autosave';
import type { SaveState } from './cell-saves';

/**
 * Comments in the journal (task 8.2, pull request #218; `07`, Entering data,
 * Comments: "A comment can be attached to any attendance mark or score, and a
 * general note to a student for a lesson. Each comment is either 'staff only'
 * or 'visible to parents'"; Keyboard: "a key opens the comment"). The grid
 * opens the dialog of a cell with the key at `KeyC` (decision 11); the attendance
 * cell also shows the student's note of the lesson, a work's cell only its own
 * comment, and a new comment is "visible to parents" (the owner, 20 November 2026). The server decides who
 * may write (decision 10: whoever may enter the target). Task 8.4: a comment
 * saved while its lesson or the rating exam is being corrected carries the
 * correction (code review 1, finding 2).
 */

/** A cell of the grid a comment is on; `rating` is the quarter's rating entry. */
export type CommentCell =
  | { readonly target: 'mark' | 'note'; readonly lessonId: string; readonly studentId: string }
  | {
      readonly target: 'work';
      readonly lessonId: string;
      readonly workId: string;
      readonly studentId: string;
    }
  | { readonly target: 'rating'; readonly studentId: string };

/** The correction a save on a cell carries, if its lesson or the rating exam is being corrected. */
export type CommentCorrectionOf = (cell: CommentCell) => { reason: string } | undefined;

/** What the grid calls: the comment stored on a cell, and the dialog. */
export interface CommentsInput {
  commentOn: (cell: CommentCell) => JournalComment | undefined;
  open: (cell: CommentCell) => void;
}

const matches = (comment: JournalComment, cell: CommentCell): boolean =>
  comment.studentId === cell.studentId &&
  comment.target === cell.target &&
  (cell.target === 'rating'
    ? true
    : comment.lessonId === cell.lessonId &&
      (cell.target !== 'work' || comment.workId === cell.workId));

export function useComments(
  grid: JournalGrid,
  correctionOf: CommentCorrectionOf = () => undefined,
): {
  comments: CommentsInput;
  dialogs: React.JSX.Element;
} {
  const [opened, setOpened] = useState<CommentCell | null>(null);
  const all = useMemo(() => grid.students.flatMap((one) => one.comments), [grid.students]);
  const comments = useMemo(
    (): CommentsInput => ({
      commentOn: (cell) => all.find((one) => matches(one, cell)),
      open: (cell) => {
        setOpened(cell);
      },
    }),
    [all],
  );
  const dialogs =
    opened === null ? (
      <></>
    ) : (
      <CommentsDialog
        grid={grid}
        cell={opened}
        stored={all}
        correctionOf={correctionOf}
        onClose={() => {
          setOpened(null);
        }}
      />
    );
  return { comments, dialogs };
}

/** The target as the API names it. */
function targetOf(grid: JournalGrid, cell: CommentCell): CommentTarget {
  if (cell.target === 'rating') {
    return {
      target: 'rating',
      journalId: grid.journal.id,
      quarterId: grid.quarter.id,
      studentId: cell.studentId,
    };
  }
  return cell.target === 'work'
    ? { target: 'work', lessonId: cell.lessonId, workId: cell.workId, studentId: cell.studentId }
    : { target: cell.target, lessonId: cell.lessonId, studentId: cell.studentId };
}

function historyQueryOf(grid: JournalGrid, cell: CommentCell): CommentHistoryQuery {
  if (cell.target === 'rating') {
    return {
      target: 'rating',
      studentId: cell.studentId,
      journalId: grid.journal.id,
      quarterId: grid.quarter.id,
    };
  }
  return cell.target === 'work'
    ? { target: 'work', studentId: cell.studentId, lessonId: cell.lessonId, workId: cell.workId }
    : { target: cell.target, studentId: cell.studentId, lessonId: cell.lessonId };
}

/** Whether the reader may write on the cell, as the grid shows it. */
function writable(grid: JournalGrid, cell: CommentCell): boolean {
  if (cell.target === 'rating') {
    return grid.rating !== null && (grid.rating.canEnter || grid.rating.canExempt);
  }
  const lesson = grid.lessons.find((one) => one.id === cell.lessonId);
  if (lesson === undefined) return false;
  return cell.target === 'work' ? lesson.canEnterWorks : lesson.canEnter;
}

function CommentsDialog({
  grid,
  cell,
  stored,
  correctionOf,
  onClose,
}: {
  grid: JournalGrid;
  cell: CommentCell;
  stored: readonly JournalComment[];
  correctionOf: CommentCorrectionOf;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const student = grid.students.find((one) => one.id === cell.studentId);
  const name = student === undefined ? '' : `${student.lastName} ${student.firstName}`;
  const title = t('journal.comments.title', { student: name });
  // The owner, 20 November 2026: the attendance cell shows the student's note of the lesson
  // beside its own comment; a classwork or homework cell shows its own comment only.
  const cells: CommentCell[] =
    cell.target === 'mark'
      ? [cell, { target: 'note', lessonId: cell.lessonId, studentId: cell.studentId }]
      : [cell];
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
        <div className="grid gap-5">
          {cells.map((one) => (
            <CommentSection
              key={one.target}
              grid={grid}
              cell={one}
              comment={stored.find((comment) => matches(comment, one))}
              correction={correctionOf(one)}
            />
          ))}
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

/** A comment as typed: its text and who may read it. */
interface TypedComment {
  readonly body: string;
  readonly visibility: CommentVisibility;
}

/** No text, no comment: who may read it matters only once there is a text. */
const sameComment = (a: TypedComment, b: TypedComment) =>
  a.body.trim() === b.body.trim() && (a.body.trim() === '' || a.visibility === b.visibility);

/** Faults that a later try may not meet: no answer, or the server's own failure. */
const AGAIN_LATER = new Set(['no_answer', 'internal_error']);

/**
 * One comment of the cell, saved while typing (the owner, 5 December 2026: "comments should also
 * be auto save when typed"): a moment after the last key and on leaving the field; who may read it
 * is saved as soon as it is chosen. Emptying the text clears the comment.
 */
function CommentSection({
  grid,
  cell,
  comment,
  correction,
}: {
  grid: JournalGrid;
  cell: CommentCell;
  comment: JournalComment | undefined;
  correction: { reason: string } | undefined;
}) {
  const { t, i18n } = useTranslation();
  const { branchId } = useView();
  const queryClient = useQueryClient();
  const field = useRef<HTMLTextAreaElement>(null);
  const history = useQuery(commentHistoryQuery(branchId, historyQueryOf(grid, cell)));
  // The version of the comment after this section's last save: the next save may be sent before
  // the journal read after it is drawn.
  const savedVersion = useRef<number | null>(null);
  const canWrite = writable(grid, cell);
  const heading = t(`journal.comments.targets.${cell.target}`);
  const auto = useAutosave<TypedComment>({
    stored: {
      body: comment?.body ?? '',
      // The owner, 20 November 2026: a new comment is visible to parents unless chosen otherwise.
      visibility: comment?.visibility ?? 'parents',
    },
    same: sameComment,
    sendable: (value) => canWrite && value.body.trim().length <= COMMENT_MAX_LENGTH,
    save: async (value) => {
      const text = value.body.trim();
      const version = Math.max(comment?.version ?? 0, savedVersion.current ?? 0);
      try {
        const saved = await saveComment({
          on: targetOf(grid, cell),
          body: text === '' ? null : text,
          visibility: value.visibility,
          version: version === 0 ? null : version,
          ...(correction === undefined ? {} : { correction }),
        });
        savedVersion.current = saved.version;
        await invalidateJournal(queryClient);
        return 'saved';
      } catch (error) {
        void invalidateJournal(queryClient);
        return error instanceof ApiFailure && !AGAIN_LATER.has(error.code)
          ? { refused: error }
          : 'failed';
      }
    },
    label: heading,
    focus: () => {
      field.current?.focus();
    },
  });
  // The red asterisk (task 11.18): the typed comment, checked by `commentSaveSchema`.
  const commentRequired = (name: 'body' | 'visibility') =>
    requiredOf(
      commentSaveSchema,
      { body: auto.value.body, visibility: auto.value.visibility },
      name,
      {
        read: (values) => ({
          on: targetOf(grid, cell),
          body: (values.body ?? '').trim(),
          visibility: values.visibility,
          version: comment?.version ?? null,
        }),
      },
    );
  return (
    <section className="grid gap-2 text-sm" aria-label={heading}>
      <h4 className={SUBSECTION_TITLE}>{heading}</h4>
      <TextAreaField
        ref={field}
        label={t('journal.comments.body')}
        value={auto.value.body}
        required={commentRequired('body')}
        disabled={!canWrite}
        maxLength={COMMENT_MAX_LENGTH}
        data-comment-body={cell.target}
        data-save-state={auto.state}
        onChange={(event) => {
          auto.type({ ...auto.current(), body: event.target.value });
        }}
        onBlur={auto.flush}
      />
      <SelectField
        label={t('journal.comments.visibility')}
        value={auto.value.visibility}
        required={commentRequired('visibility')}
        disabled={!canWrite}
        // Task 11.59 (`07`, Entering data, Comments): "for the tutor", a warning the Tutor or
        // Class teacher of the student's class resolves.
        options={COMMENT_VISIBILITIES.map((value) => ({
          value,
          label: t(`journal.comments.visibilities.${value}`),
        }))}
        onChange={(event) => {
          auto.type({
            ...auto.current(),
            visibility:
              COMMENT_VISIBILITIES.find((value) => value === event.target.value) ?? 'staff',
          });
          auto.flush();
        }}
      />
      {comment?.visibility === 'tutor' && comment.body !== null && (
        <TutorState comment={comment} />
      )}
      {canWrite && (
        <CommentState
          state={auto.state}
          refusal={auto.refused === null ? null : failureText(t, auto.refused)}
          onRetry={auto.retry}
        />
      )}
      {canWrite && comment?.body != null && (
        <div>
          <Button
            variant="ghost"
            disabled={auto.state === 'saving'}
            onClick={() => {
              auto.type({ ...auto.current(), body: '' });
              auto.flush();
            }}
          >
            {t('journal.comments.clear')}
          </Button>
        </div>
      )}
      {history.isError ? (
        <ErrorState error={history.error} onRetry={() => void history.refetch()} />
      ) : history.data === undefined ? (
        <LoadingOutline />
      ) : history.data.lines.length === 0 ? (
        <EmptyState text={t('journal.comments.noHistory')} />
      ) : (
        <ul className="grid gap-1 text-muted-foreground" aria-label={t('journal.comments.history')}>
          {history.data.lines.map((line) => (
            <li key={`${String(line.version)}:${line.changedAt}`}>
              {t('journal.comments.line', {
                text: line.bodyAfter ?? t('journal.comments.cleared'),
                who: withViaKey(t, line.changedBy ?? '—', line.viaKey),
                when: momentText(i18n.language, line.changedAt),
              })}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Task 11.59: whether the Tutor resolved the comment for the tutor at its version now, and with
 * what note (`07`: "A resolved comment shows who resolved it, when, and the note, to everyone who
 * reads the comment, its writer included").
 */
function TutorState({ comment }: { comment: JournalComment }) {
  const { t, i18n } = useTranslation();
  const resolution = comment.resolution;
  return (
    <p className="text-sm" data-tutor-state={resolution === null ? 'open' : 'resolved'}>
      {resolution === null ? (
        <span className="text-muted-foreground">{t('journal.comments.tutorOpen')}</span>
      ) : (
        t('journal.comments.tutorResolved', {
          who: resolution.resolvedBy ?? '—',
          when: momentText(i18n.language, resolution.resolvedAt),
          note: resolution.note,
        })
      )}
    </p>
  );
}

/** "Saving…", "Saved", "Not saved · tap to try again" or the refusal, on a line always there. */
function CommentState({
  state,
  refusal,
  onRetry,
}: {
  state: SaveState | undefined;
  refusal: string | null;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        'flex min-h-6 min-w-0 items-center gap-1.5 text-sm',
        state === 'failed'
          ? 'text-destructive'
          : state === 'saved'
            ? 'text-success'
            : 'text-muted-foreground',
      )}
      data-comment-state={state ?? 'none'}
    >
      {state === 'saving' && <span>{t('journal.lessonMode.topicState.saving')}</span>}
      {state === 'saved' && (
        <>
          <CheckCircleIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>{t('journal.lessonMode.topicState.saved')}</span>
        </>
      )}
      {state === 'failed' && (
        <>
          <ErrorIcon className="size-4 shrink-0" aria-hidden="true" />
          <span
            className="min-w-0 break-words"
            data-comment-refusal={refusal === null ? undefined : 'true'}
          >
            {refusal ?? t('journal.lessonMode.topicState.notSaved')}
          </span>
          {refusal === null && (
            <>
              <span aria-hidden="true">·</span>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                data-comment-retry="true"
                onClick={onRetry}
              >
                {t('journal.lessonMode.topicState.retry')}
              </Button>
            </>
          )}
        </>
      )}
    </p>
  );
}
