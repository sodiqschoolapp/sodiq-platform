import {
  STUDENT_NOTE_MAX_LENGTH,
  studentNoteRecordSchema,
  type StudentJournalComment,
  type StudentNote,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { SelectField, TextAreaField } from '@/components/field';
import { RecordForm } from '@/components/form/record-form';
import { useRecordForm } from '@/components/form/use-record-form';
import { EmptyState, ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SUBSECTION_TITLE } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { momentText, schoolDateText } from '@/lib/dates';
import { accountText } from './cell-lines';
import {
  archiveNote,
  createNote,
  editNote,
  invalidateStudentComments,
  studentCommentsQuery,
} from './student-comments-api';

/**
 * The comments on a student (task 11.53; `04`, Comments tab and the Student comments page, Notes
 * on a student): the notes not tied to a lesson, with the form of a new one for the writers, and
 * every comment of the journals with a text, newest first. Drawn in the profile's Comments tab
 * and in the side panel of the Student comments page. The server answers what the reader may
 * read and do (`canWrite`, `canEdit`, `canArchive`).
 */
export function StudentComments({ studentId, name }: { studentId: string; name: string }) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const query = useQuery(studentCommentsQuery(branchId, studentId));
  // One form at a time: a new note (`new`) or the note being edited (its id).
  const [editing, setEditing] = useState<string | null>(null);
  if (query.isError) {
    // A student outside the reader's own class is a refusal a retry never changes: it reads as
    // the refusal of a role does, with no retry (spec review of task 11.53).
    const outside =
      query.error instanceof ApiFailure && query.error.code === 'student_comments_scope';
    return outside ? (
      <p role="alert">{t('problems.noAccessPart')}</p>
    ) : (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    );
  }
  const data = query.data;
  if (data === undefined) {
    return <LoadingOutline />;
  }
  const close = () => {
    setEditing(null);
  };
  return (
    <div className="grid gap-6" data-student-comments={studentId}>
      <section className="grid gap-3" aria-label={t('people.studentComments.notes')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className={SUBSECTION_TITLE}>{t('people.studentComments.notes')}</h4>
          {data.canWrite && editing === null && (
            <Button
              variant="secondary"
              onClick={() => {
                setEditing('new');
              }}
            >
              {t('people.studentComments.newNote')}
            </Button>
          )}
        </div>
        {editing === 'new' && (
          <NoteForm studentId={studentId} name={name} record={null} onDone={close} />
        )}
        {data.notes.length === 0 ? (
          <EmptyState text={t('people.studentComments.noNotes')} />
        ) : (
          <ul className="grid gap-3">
            {data.notes.map((note) =>
              editing === note.id ? (
                <li key={note.id}>
                  <NoteForm studentId={studentId} name={name} record={note} onDone={close} />
                </li>
              ) : (
                <NoteItem
                  key={note.id}
                  studentId={studentId}
                  note={note}
                  busy={editing !== null}
                  onEdit={() => {
                    setEditing(note.id);
                  }}
                />
              ),
            )}
          </ul>
        )}
      </section>
      <section className="grid gap-3" aria-label={t('people.studentComments.journal')}>
        <h4 className={SUBSECTION_TITLE}>{t('people.studentComments.journal')}</h4>
        {data.journal.length === 0 ? (
          <EmptyState text={t('people.studentComments.noJournal')} />
        ) : (
          <ul className="grid gap-3">
            {data.journal.map((comment) => (
              <JournalItem key={comment.id} comment={comment} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** A note: its text, who wrote it and when, "edited", who sees it, and its actions. */
function NoteItem({
  studentId,
  note,
  busy,
  onEdit,
}: {
  studentId: string;
  note: StudentNote;
  busy: boolean;
  onEdit: () => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const archived = note.archivedAt !== null;
  const change = useMutation({
    mutationFn: async () => {
      if (!archived) {
        const goes = await confirm({
          title: t('people.studentComments.archiveTitle'),
          text: t('people.studentComments.archiveText'),
          names: [note.body.length > 80 ? `${note.body.slice(0, 80)}…` : note.body],
          action: t('people.studentComments.archive'),
        });
        if (!goes) return null;
      }
      return archiveNote(studentId, note.id, note.version, !archived);
    },
    onSettled: async (_answer, error) => {
      // A note changed meanwhile is read again, with the refusal left on screen.
      if (
        error === null ||
        (error instanceof ApiFailure && error.code.startsWith('student_note'))
      ) {
        await invalidateStudentComments(queryClient);
      }
    },
  });
  const who = accountText(note.writtenBy, t('people.report.empty'));
  return (
    <li
      className={`grid gap-1 rounded-lg border p-3 text-sm ${archived ? 'opacity-70' : ''}`}
      data-note={note.id}
      data-archived={archived ? '' : undefined}
    >
      <p className="break-words whitespace-pre-line">{note.body}</p>
      <p className="text-muted-foreground">
        {[
          t('people.studentComments.by', {
            who,
            when: momentText(i18n.language, note.writtenAt),
          }),
          note.edited ? t('people.studentComments.edited') : null,
          t(`journal.comments.visibilities.${note.visibility}`),
          archived && note.archivedAt !== null
            ? t('people.studentComments.archivedAt', {
                when: momentText(i18n.language, note.archivedAt),
              })
            : null,
        ]
          .filter((part) => part !== null)
          .join(' · ')}
      </p>
      {(note.canEdit || note.canArchive) && !busy && (
        <div className="flex flex-wrap gap-2 pt-1">
          {note.canEdit && (
            <Button variant="ghost" size="sm" onClick={onEdit}>
              {t('form.edit')}
            </Button>
          )}
          {note.canArchive && (
            <Button
              variant="ghost"
              size="sm"
              disabled={change.isPending}
              onClick={() => {
                change.mutate();
              }}
            >
              {archived ? t('people.studentComments.restore') : t('people.studentComments.archive')}
            </Button>
          )}
        </div>
      )}
      <FailureAlert error={change.error} />
    </li>
  );
}

/** A new note, or the edit of one's own (its version named). */
function NoteForm({
  studentId,
  name,
  record: note,
  onDone,
}: {
  studentId: string;
  name: string;
  /** The note edited; `null` for a new one. */
  record: StudentNote | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const form = useRecordForm({
    schema: studentNoteRecordSchema,
    initial: {
      body: note?.body ?? '',
      // A note is for the staff unless the writer chooses otherwise (task 11.53).
      visibility: note?.visibility ?? 'staff',
    },
    save: async (values) => {
      try {
        if (note === null) {
          await createNote(studentId, values);
        } else {
          await editNote(studentId, note.id, { ...values, version: note.version });
        }
      } catch (error) {
        if (error instanceof ApiFailure && error.code.startsWith('student_note')) {
          void invalidateStudentComments(queryClient);
        }
        throw error;
      }
      await invalidateStudentComments(queryClient);
      onDone();
    },
  });
  return (
    <RecordForm
      form={form}
      label={t(
        note === null ? 'people.studentComments.newNoteOf' : 'people.studentComments.noteOf',
        {
          name,
        },
      )}
      onCancel={onDone}
    >
      <TextAreaField
        label={t('people.studentComments.body')}
        maxLength={STUDENT_NOTE_MAX_LENGTH}
        rows={4}
        {...form.bind('body')}
      />
      <SelectField
        label={t('journal.comments.visibility')}
        options={[
          { value: 'staff', label: t('journal.comments.visibilities.staff') },
          { value: 'parents', label: t('journal.comments.visibilities.parents') },
        ]}
        {...form.bind('visibility')}
      />
    </RecordForm>
  );
}

/** A comment of a journal, with what it is on, the lesson and who wrote it. */
function JournalItem({ comment }: { comment: StudentJournalComment }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'ru' || i18n.language === 'en' ? i18n.language : 'uz';
  const work =
    comment.work === null
      ? null
      : t(`people.studentComments.works.${comment.work.kind}`, { n: comment.work.position });
  const on =
    comment.target === 'work' && comment.work !== null && work !== null
      ? comment.work.title === null
        ? work
        : t('people.studentComments.onWork', { work, title: comment.work.title })
      : comment.target === 'rating' && comment.quarter !== null
        ? t('people.studentComments.onRating', { quarter: comment.quarter })
        : t(`journal.comments.targets.${comment.target}`);
  return (
    <li className="grid gap-1 rounded-lg border p-3 text-sm" data-journal-comment={comment.id}>
      <p className="font-semibold">
        {[
          comment.date === null ? null : schoolDateText(comment.date, i18n.language),
          comment.subject[language],
          comment.taughtTo === '' ? null : comment.taughtTo,
        ]
          .filter((part) => part !== null)
          .join(' · ')}
      </p>
      <p className="text-muted-foreground">{on}</p>
      <p className="break-words whitespace-pre-line">{comment.body}</p>
      <p className="text-muted-foreground">
        {[
          comment.changedBy === null
            ? momentText(i18n.language, comment.changedAt)
            : t('people.studentComments.by', {
                who: accountText(comment.changedBy, t('people.report.empty')),
                when: momentText(i18n.language, comment.changedAt),
              }),
          t(`journal.comments.visibilities.${comment.visibility}`),
        ].join(' · ')}
      </p>
      {/* Task 11.59: a comment for the tutor, open or with its resolution. */}
      {comment.visibility === 'tutor' && (
        <p
          className={
            comment.resolution === null
              ? 'justify-self-start rounded-md bg-warning-bg px-2 py-1 text-warning'
              : ''
          }
          data-tutor-state={comment.resolution === null ? 'open' : 'resolved'}
        >
          {comment.resolution === null
            ? t('journal.comments.tutorOpen')
            : t('journal.comments.tutorResolved', {
                who: comment.resolution.resolvedBy ?? '—',
                when: momentText(i18n.language, comment.resolution.resolvedAt),
                note: comment.resolution.note,
              })}
        </p>
      )}
    </li>
  );
}
