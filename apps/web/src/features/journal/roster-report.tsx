import {
  rosterReportSendSchema,
  type JournalGrid,
  type JournalStudent,
  type RosterReportSend,
} from '@sodiq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { FailureAlert } from '@/components/failure-alert';
import { TextAreaField } from '@/components/field';
import { useRecordForm } from '@/components/form/use-record-form';
import { MoreVertIcon } from '@/components/icons';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useView } from '@/features/access/use-view';
import { invalidateRoster, rosterOpenQuery, sendRosterReport } from './roster-reports-api';

/**
 * "Not in this group" (task 11.56; `07`, Entering data: "Beside the comment button of each
 * student's row, in lesson mode and in the name column of the grid, a ⋮ menu holds 'Not in this
 * group' ('Not in this class' in a class journal). It sends a report with an optional message of
 * at most 500 characters ... While a report on a student and journal is open, the row shows
 * 'Reported' and the item cannot be sent again. Whoever may enter the lesson may send it, also
 * after the edit period"). The server decides who may send (`canReport` of each lesson) and
 * refuses a second open report.
 */

/** What a row calls: whether the student has an open report, and the report's dialog. */
export interface RosterInput {
  /** The class's or the group's word: "Not in this class" or "Not in this group". */
  readonly unit: 'class' | 'group';
  reported: (studentId: string) => boolean;
  open: (student: JournalStudent, lessonId: string) => void;
}

/**
 * The reports of the journal for its rows: `roster` is `undefined` when the reader may report
 * from no lesson of the grid. `notice` says that the "Reported" marks could not be read, with a
 * retry; `dialog` is the report's window.
 */
export function useRosterReports(grid: JournalGrid): {
  roster: RosterInput | undefined;
  notice: ReactNode;
  dialog: ReactNode;
} {
  const { branchId } = useView();
  const reports = grid.lessons.some((one) => one.canReport);
  const open = useQuery(rosterOpenQuery(branchId, grid.journal.id, reports));
  const [asked, setAsked] = useState<{ student: JournalStudent; lessonId: string } | null>(null);
  // What was typed and not sent, per student, kept in the tab while the dialog is closed.
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const reported = useMemo(() => new Set(open.data?.studentIds ?? []), [open.data]);
  const unit = grid.journal.unit.kind;
  const roster = useMemo(
    (): RosterInput | undefined =>
      reports
        ? {
            unit,
            reported: (studentId) => reported.has(studentId),
            open: (student, lessonId) => {
              setAsked({ student, lessonId });
            },
          }
        : undefined,
    [reports, reported, unit],
  );
  const notice = open.isError ? (
    <div data-roster-failed="true">
      <ErrorState
        error={open.error}
        onRetry={() => {
          void open.refetch();
        }}
      />
    </div>
  ) : null;
  const close = useCallback(() => {
    setAsked(null);
  }, []);
  const dialog =
    asked === null ? null : (
      <RosterDialog
        unit={unit}
        student={asked.student}
        lessonId={asked.lessonId}
        draft={drafts[asked.student.id] ?? ''}
        onTyped={(text) => {
          setDrafts((all) => ({ ...all, [asked.student.id]: text }));
        }}
        onSent={() => {
          setDrafts((all) => {
            const { [asked.student.id]: _sent, ...rest } = all;
            return rest;
          });
          close();
        }}
        onClose={close}
      />
    );
  return { roster, notice, dialog };
}

/**
 * The ⋮ of a student's row: "Not in this group" (or "Not in this class"), or "Reported" in its
 * place while a report is open. Nothing for a row the reader may not report from.
 */
export function RosterMenu({
  roster,
  student,
  lessonId,
  compact = false,
}: {
  roster: RosterInput | undefined;
  student: JournalStudent;
  /** The lesson the report is sent from; `null` for none the reader may report from. */
  lessonId: string | null;
  /** In a row of the grid (36 high): the small square at every width. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  if (roster === undefined || lessonId === null) return null;
  const name = `${student.lastName} ${student.firstName}`;
  const done = roster.reported(student.id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size={compact ? 'icon-sm' : 'icon'}
            className={cn(
              'shrink-0 text-muted-foreground [&_svg]:size-5',
              compact && 'max-sm:size-8',
            )}
            aria-label={t('journal.rosterReports.menu', { name })}
            title={t('journal.rosterReports.menu', { name })}
            data-roster-menu={student.id}
          />
        }
      >
        <MoreVertIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem
          disabled={done}
          data-roster-item={done ? 'reported' : 'send'}
          onClick={() => {
            if (!done) roster.open(student, lessonId);
          }}
        >
          {done
            ? t('journal.rosterReports.reported')
            : t(`journal.rosterReports.notIn.${roster.unit}`)}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Reported" under a student's name while a report on them is open (`07`). */
export function ReportedMark({
  roster,
  studentId,
}: {
  roster: RosterInput | undefined;
  studentId: string;
}) {
  const { t } = useTranslation();
  if (roster === undefined || !roster.reported(studentId)) return null;
  return (
    <span className="text-xs text-muted-foreground" data-roster-reported="true">
      {t('journal.rosterReports.reported')}
    </span>
  );
}

type Field = 'message';

/**
 * The report's window: the student, the optional message and Send. Not a record form: a report is
 * sent once, so the button says Send and the window does not enter the store of unsent changes;
 * what was typed is kept while it is closed (as the feedback report).
 */
function RosterDialog({
  unit,
  student,
  lessonId,
  draft,
  onTyped,
  onSent,
  onClose,
}: {
  unit: 'class' | 'group';
  student: JournalStudent;
  lessonId: string;
  draft: string;
  onTyped: (text: string) => void;
  onSent: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const name = `${student.lastName} ${student.firstName}`;
  const title = t(`journal.rosterReports.notIn.${unit}`);
  const read = useCallback(
    (typed: Record<Field, string>): RosterReportSend => ({
      lessonId,
      studentId: student.id,
      message: typed.message,
    }),
    [lessonId, student.id],
  );
  const succeeded = useRef(false);
  const form = useRecordForm<Field, RosterReportSend>({
    schema: rosterReportSendSchema,
    initial: { message: draft },
    read,
    save: async (report) => {
      try {
        await sendRosterReport(report);
      } finally {
        // Sent, or refused as sent already by another tab: the marks are read again.
        await invalidateRoster(queryClient);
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
    if (succeeded.current) onSent();
  };
  const binding = form.bind('message');
  const already = form.failure instanceof ApiFailure && form.failure.code === 'roster_report_open';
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
          data-roster-dialog={student.id}
          onSubmit={(event) => {
            void send(event);
          }}
        >
          <p className="font-medium">{name}</p>
          <TextAreaField
            label={t('journal.rosterReports.message')}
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
            <Button type="submit" disabled={form.status === 'saving' || already}>
              {t('journal.rosterReports.send')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
