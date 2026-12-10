import {
  listName,
  PERMISSIONS,
  permits,
  tutorCommentResolveSchema,
  type TutorComment,
  type TutorCommentResolve,
} from '@sodiq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useCallback, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { FailureAlert } from '@/components/failure-alert';
import { TextAreaField } from '@/components/field';
import { useRecordForm } from '@/components/form/use-record-form';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useView } from '@/features/access/use-view';
import { accountText } from '@/features/people/cell-lines';
import { momentText, schoolDateText } from '@/lib/dates';
import { invalidateStudentComments } from '@/features/people/student-comments-api';
import {
  invalidateTutorComments,
  resolveTutorComment,
  tutorCommentsQuery,
} from './tutor-comments-api';

const studentName = (comment: TutorComment) =>
  listName({ firstName: comment.student.firstName, lastName: comment.student.lastName });

/**
 * "Comments for the tutor" on the Tutor's and the Class teacher's home (task 11.59; `08`, the Tutor
 * row: "the open comments 'for the tutor' on the students of own classes, oldest first, each with
 * the student, the text, the teacher, the subject and the lesson's date, and Resolve, which asks
 * for the note"; `07`, Entering data, Comments). Shown only when there is one. The server reads the
 * own classes and decides who resolves.
 */
export function TutorComments(): React.JSX.Element | null {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'ru' ? 'ru' : i18n.language === 'en' ? 'en' : 'uz';
  const { branchId, role } = useView();
  const list = useQuery(tutorCommentsQuery(branchId));
  const [open, setOpen] = useState<TutorComment | null>(null);
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const close = useCallback(() => {
    setOpen(null);
  }, []);
  // The name opens the student's record where the chosen role reads students (the server scopes it).
  const opensRecord = role !== null && permits(PERMISSIONS, role, 'students', 'view');

  if (list.isError) {
    return (
      <section className={PANEL}>
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      </section>
    );
  }
  const comments = list.data;
  if (comments === undefined || comments.length === 0) return null;
  const severalClasses = new Set(comments.map((one) => one.class.id)).size > 1;

  return (
    <section className={`${PANEL} grid gap-3`} data-tutor-comments="true">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className={SECTION_TITLE}>{t('home.tutorComments.title')}</h2>
        <span className="text-[0.8125rem]/[1.125rem] text-muted-foreground">
          {t('home.tutorComments.count', { count: comments.length })}
        </span>
      </div>
      <ul className="grid gap-3">
        {comments.map((comment) => {
          const name = studentName(comment);
          return (
            <li
              key={comment.id}
              className="grid gap-2 rounded-lg border border-border p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-4"
              data-tutor-comment={comment.id}
            >
              <div className="grid min-w-0 gap-1">
                <p className="font-semibold [overflow-wrap:anywhere]">
                  {opensRecord ? (
                    <Link
                      to="/people/students"
                      search={{ open: comment.student.id }}
                      className="text-link underline-offset-4 hover:underline"
                    >
                      {name}
                    </Link>
                  ) : (
                    name
                  )}
                  {severalClasses && (
                    <span className="font-normal text-muted-foreground">
                      {' · '}
                      {comment.class.name}
                    </span>
                  )}
                </p>
                <p className="text-muted-foreground">
                  {[
                    comment.subject[language],
                    comment.date === null ? null : schoolDateText(comment.date, i18n.language),
                    comment.changedBy === null
                      ? null
                      : accountText(comment.changedBy, t('people.report.empty')),
                  ]
                    .filter((part) => part !== null)
                    .join(' · ')}
                </p>
                <p className="break-words whitespace-pre-line">{comment.body}</p>
                <p className="text-muted-foreground">
                  {momentText(i18n.language, comment.changedAt)}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="justify-self-start sm:min-w-28"
                aria-haspopup="dialog"
                aria-label={t('home.tutorComments.resolveOf', { name })}
                data-resolve-comment="true"
                onClick={() => {
                  setOpen(comment);
                }}
              >
                {t('home.tutorComments.resolve')}
              </Button>
            </li>
          );
        })}
      </ul>
      {open !== null && (
        <ResolveDialog
          comment={open}
          draft={drafts[open.id] ?? ''}
          onTyped={(text) => {
            setDrafts((now) => ({ ...now, [open.id]: text }));
          }}
          onResolved={() => {
            setDrafts((now) =>
              Object.fromEntries(Object.entries(now).filter(([id]) => id !== open.id)),
            );
            close();
          }}
          onClose={close}
        />
      )}
    </section>
  );
}

type Field = 'note';

/**
 * Resolve: the comment and the required note of what was done. Not a record form: a resolution is
 * sent once and cannot be taken back, so the button says Resolve and the window does not enter the
 * store of unsent changes; what was typed is kept while it is closed (as the roster report).
 */
function ResolveDialog({
  comment,
  draft,
  onTyped,
  onResolved,
  onClose,
}: {
  comment: TutorComment;
  draft: string;
  onTyped: (text: string) => void;
  onResolved: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const title = t('home.tutorComments.dialogTitle', { name: studentName(comment) });
  const read = useCallback(
    (typed: Record<Field, string>): TutorCommentResolve => ({
      version: comment.version,
      note: typed.note,
    }),
    [comment.version],
  );
  const succeeded = useRef(false);
  const form = useRecordForm<Field, TutorCommentResolve>({
    schema: tutorCommentResolveSchema,
    initial: { note: draft },
    read,
    save: async (body) => {
      try {
        await resolveTutorComment(comment.id, body);
      } finally {
        // Resolved, or refused as changed or resolved already: the list is read again.
        await Promise.all([
          invalidateTutorComments(queryClient),
          invalidateStudentComments(queryClient),
        ]);
      }
      succeeded.current = true;
    },
  });
  const element = useRef<HTMLFormElement>(null);
  const send = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const checked = await form.submit();
    if (!checked) {
      element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    if (succeeded.current) onResolved();
  };
  const binding = form.bind('note');
  const gone =
    form.failure instanceof ApiFailure &&
    (form.failure.code === 'tutor_comment_changed' ||
      form.failure.code === 'tutor_comment_resolved');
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
        <form
          ref={element}
          aria-label={title}
          className="grid gap-4"
          data-resolve-dialog={comment.id}
          onSubmit={(event) => {
            void send(event);
          }}
        >
          <blockquote className="rounded-md bg-muted px-3 py-2 break-words whitespace-pre-line">
            {comment.body}
          </blockquote>
          <TextAreaField
            label={t('home.tutorComments.note')}
            rows={4}
            {...binding}
            onChange={(event) => {
              binding.onChange(event);
              onTyped(event.target.value);
            }}
          />
          <FailureAlert error={form.failure} />
          <DialogFooter>
            <DialogClose render={<Button variant="ghost" />}>{t('confirm.cancel')}</DialogClose>
            <Button type="submit" disabled={form.status === 'saving' || gone}>
              {t('home.tutorComments.resolve')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
