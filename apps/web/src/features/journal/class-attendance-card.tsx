import {
  listName,
  timeText,
  type AbsenceReasonRecord,
  type ClassAttendance,
  type ClassAttendanceCell,
  type ClassAttendanceColumn,
  type ClassAttendanceStudent,
} from '@sodiq/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { FailureAlert } from '@/components/failure-alert';
import { CloseIcon } from '@/components/icons';
import { useLeave } from '@/components/unsent/unsent-changes';
import { Button } from '@/components/ui/button';
import { SECTION_TITLE } from '@/components/ui/control';
import { schoolDateText } from '@/lib/dates';
import { SM, useMinWidth } from '@/lib/use-min-width';
import { ReasonForm } from './absence-reason-form';
import { invalidateJournal, setAbsenceReason } from './journal-api';
import { MARK_TINT } from './journal-grid';

type Language = 'uz' | 'ru' | 'en';

export const languageOf = (language: string): Language =>
  language === 'ru' || language === 'en' ? language : 'uz';

export const studentNameOf = (student: ClassAttendanceStudent): string =>
  listName({ firstName: student.firstName, lastName: student.lastName });

/** The number shown for a column: its soat, or its place from 1 where it has none. */
export const soatOf = (column: ClassAttendanceColumn, place: number): number =>
  column.soat ?? place + 1;

/** The digit or sign of a cell as the journal draws it (`07`, Entering data); `''` for nothing. */
export function cellText(cell: ClassAttendanceCell): string {
  switch (cell.kind) {
    case 'mark':
      return String(cell.mark);
    case 'exempt':
      return cell.exemption === 'full' ? '5' : '4';
    case 'not_entered':
      return '–';
    default:
      return '';
  }
}

/** The tint of a cell (docs/design-system.md, Status labels). */
export function cellTint(cell: ClassAttendanceCell): string {
  if (cell.kind === 'mark') return MARK_TINT[cell.mark] ?? '';
  if (cell.kind === 'exempt') return 'bg-muted text-muted-foreground';
  if (cell.kind === 'not_entered') return 'text-muted-foreground';
  return '';
}

/** The word of a cell, for the card and a screen reader. */
export function useCellWord(): (cell: ClassAttendanceCell) => string {
  const { t } = useTranslation();
  return (cell) => {
    switch (cell.kind) {
      case 'mark':
        return t(`journal.classAttendance.words.mark${String(cell.mark) as '0' | '1' | '2' | '3'}`);
      case 'exempt':
        return t(`journal.classAttendance.words.${cell.exemption}`);
      case 'not_entered':
        return t('journal.classAttendance.words.notEntered');
      case 'not_started':
        return t('journal.classAttendance.words.notStarted');
      default:
        return t('journal.classAttendance.words.none');
    }
  };
}

/** A counted 0 or 3: the cell opens the day's reason (`07`, Class attendance). */
export const opensReason = (cell: ClassAttendanceCell): boolean =>
  cell.kind === 'mark' && cell.counted && (cell.mark === 0 || cell.mark === 3);

/** The subject of a cell's own lesson in a column. */
export function subjectOf(
  column: ClassAttendanceColumn,
  cell: ClassAttendanceCell,
  language: Language,
): string {
  const lessonId = cell.kind === 'none' ? null : cell.lessonId;
  const lesson = column.lessons.find((one) => one.id === lessonId) ?? column.lessons[0];
  return lesson === undefined ? '' : lesson.subject[language];
}

const CARD_WIDTH = 360;
const GAP = 6;

/**
 * The card of a student's day (the proposed `07` text, Class attendance: "A 0 or 3 is a button: it
 * opens a card over the grid (not a side panel) with the student's day, the line 'The reason
 * covers lessons 2, 3 and 4' ... and the reason of the day, which those who edit reasons edit
 * there"). Anchored to the cell, opening down or up to stay in view; a sheet from the bottom at
 * phone width. Closed by Escape, its close button or a click outside; the focus goes back to the
 * cell. The reason saves through the reason route of `absence_reasons` (same rights and audit).
 */
export function DayCard({
  answer,
  student,
  anchor,
  onClose,
}: {
  answer: ClassAttendance;
  student: ClassAttendanceStudent;
  anchor: HTMLElement;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const word = useCellWord();
  const phone = !useMinWidth(SM);
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number; up: boolean } | null>(null);
  const queryClient = useQueryClient();
  // The reason form is a record form: every way of closing asks about typed text first
  // (`.claude/rules/web.md`, a dialog that draws a record form).
  const leave = useLeave();
  const closing = useRef(false);
  const close = useCallback(async () => {
    if (closing.current) return;
    closing.current = true;
    try {
      if (await leave.leave()) onClose();
    } finally {
      closing.current = false;
    }
  }, [leave, onClose]);
  const save = useMutation({
    mutationFn: (record: AbsenceReasonRecord) => setAbsenceReason(student.id, answer.date, record),
    onSuccess: () => invalidateJournal(queryClient),
  });

  // Down when it fits below the cell, else up; kept inside the window sideways.
  useLayoutEffect(() => {
    if (phone || card.current === null) return;
    const cell = anchor.getBoundingClientRect();
    const height = card.current.offsetHeight;
    const below = window.innerHeight - cell.bottom;
    const up = below < height + GAP && cell.top > below;
    const left = Math.max(8, Math.min(cell.left, window.innerWidth - CARD_WIDTH - 8));
    setPlace({ top: up ? cell.top - height - GAP : cell.bottom + GAP, left, up });
  }, [anchor, phone, save.isSuccess]);

  // Escape and a click outside close it; the focus goes into it and back to the cell.
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !closing.current) {
        event.preventDefault();
        void close();
      }
    };
    const pointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target === null) return;
      if (card.current?.contains(target) === true || anchor.contains(target)) return;
      // A menu of a select opened from the card renders outside it; it is never "outside".
      // So is the question about typed text, a dialog of its own.
      if (
        target instanceof Element &&
        target.closest('[data-radix-popper-content-wrapper], [role="alertdialog"]') !== null
      ) {
        return;
      }
      void close();
    };
    document.addEventListener('keydown', keydown);
    document.addEventListener('pointerdown', pointer);
    card.current?.querySelector<HTMLElement>('[data-card-close]')?.focus();
    return () => {
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('pointerdown', pointer);
      anchor.focus();
    };
  }, [anchor, close]);

  const lessons = answer.columns.flatMap((column, index) => {
    const cell = student.cells[index];
    if (cell === undefined || cell.kind === 'none') return [];
    return [{ column, index, cell }];
  });
  const covers = student.covers;
  const reason = student.reason;
  const titleId = `day-card-${student.id}`;

  return createPortal(
    <div
      ref={card}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      data-day-card={place?.up === true ? 'up' : 'down'}
      data-day-sheet={phone ? 'true' : undefined}
      className={
        phone
          ? 'fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-xl bg-popover p-4 text-popover-foreground shadow-[0_8px_24px_-8px_rgb(6_17_60/0.2)]'
          : 'fixed z-50 max-h-[80vh] w-[360px] overflow-y-auto rounded-xl bg-popover p-4 text-popover-foreground shadow-[0_8px_24px_-8px_rgb(6_17_60/0.2)]'
      }
      style={
        phone
          ? undefined
          : place === null
            ? { top: 0, left: 0, visibility: 'hidden' }
            : { top: place.top, left: place.left }
      }
    >
      <div className="mb-3 flex items-start gap-2">
        <div className="grow">
          <h2 id={titleId} className={SECTION_TITLE}>
            {studentNameOf(student)}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('journal.classAttendance.card.subtitle', {
              class: answer.className ?? '',
              date: schoolDateText(answer.date, i18n.language, false),
            })}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          data-card-close="true"
          aria-label={t('journal.classAttendance.card.close')}
          onClick={() => {
            void close();
          }}
        >
          <CloseIcon />
        </Button>
      </div>
      <ul className="mb-3 grid gap-1 text-sm" data-day-lessons="true">
        {lessons.map(({ column, index, cell }) => (
          <li key={column.start} className="flex items-center justify-between gap-3">
            <span>
              {t('journal.classAttendance.card.lessonLine', {
                soat: soatOf(column, index),
                subject: subjectOf(column, cell, language),
              })}
            </span>
            <span className={`rounded-md px-2 py-0.5 font-semibold ${cellTint(cell)}`}>
              {word(cell)}
            </span>
          </li>
        ))}
      </ul>
      {covers.length > 0 && (
        <p className="mb-3 text-sm font-semibold" data-day-covers="true">
          {t('journal.classAttendance.card.covers', {
            count: covers.length,
            list: covers.join(', '),
          })}
        </p>
      )}
      {answer.editsReasons ? (
        <>
          <ReasonForm
            key={`${reason?.category ?? ''}|${reason?.note ?? ''}`}
            reason={reason}
            onSave={async (record) => {
              await save.mutateAsync(record);
              onClose();
            }}
            onCancel={() => {
              void close();
            }}
          />
          <FailureAlert error={save.error} />
        </>
      ) : (
        <div className="grid gap-1 text-sm" data-day-reason="read">
          <p className="font-semibold">{t('journal.classAttendance.reason')}</p>
          {reason === null || reason.category === null ? (
            <p className="text-muted-foreground">{t('journal.classAttendance.card.noReason')}</p>
          ) : (
            <>
              <p>{t(`journal.absences.categories.${reason.category}`)}</p>
              {reason.note !== '' && <p className="text-muted-foreground">{reason.note}</p>}
            </>
          )}
          <p className="text-muted-foreground">{t('journal.classAttendance.card.readOnly')}</p>
        </div>
      )}
    </div>,
    document.body,
  );
}

/** "08:30–09:15" of a column. */
export const columnTime = (column: ClassAttendanceColumn): string =>
  `${timeText(column.start)}–${timeText(column.end)}`;
