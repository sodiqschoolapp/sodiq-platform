import {
  WORK_TOTAL_MAX,
  WORK_TOTAL_MIN,
  type JournalGrid,
  type JournalLesson,
  type JournalWork,
  timeText,
} from '@sodiq/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from 'cn';
import { FailureAlert } from '@/components/failure-alert';
import { DeleteIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { FIELD, SECTION_TITLE } from '@/components/ui/control';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { schoolDateText } from '@/lib/dates';
import { WorkKindTag } from './work-kind-tag';
import { readWorkAmount, refusalText } from './work-amount';
import { CodedName } from '@/components/coded-name';
import { TopicField } from './lesson-mode-topic';
import { titleRenamable, WorkTitleInput, type TypedTitle } from './work-title-input';
import type { LessonEdits } from './works-entry';

/**
 * One place to edit a lesson in the journal (the owner, 20 November 2026: "'Bu dars rejasini
 * o'zgartirish' and 'Dars ishlari' are two confusing and unnecessary buttons. Remove them and make
 * lesson editing inside the journal very simple"; "let the teacher delete and add as much topics,
 * CW, or HW as they want and whenever they want, inside the journal editing period").
 *
 * Opened from the lesson's header and from a work's header. The topic, each classwork with its
 * total, each homework with its total (a homework is graded at the lesson where it was given, `07`,
 * Homework column), each with Delete, and Add for a classwork or a homework. Everything is written while the lesson can be
 * entered (`canEnterWorks`: started, the reader's, inside the edit period); otherwise read only.
 * The owner, 5 December 2026: the topic and the titles are saved while typing, with no Save
 * button; a lesson's plan is its topic, classworks and homeworks only, so the objectives and
 * materials are no longer shown here. The server decides every write; nothing is calculated here.
 */

export interface LessonEditorProps {
  readonly lesson: JournalLesson;
  readonly grid: JournalGrid;
  readonly language: string;
  readonly busy: boolean;
  readonly failure: unknown;
  /** The key of the work whose header opened the editor: its total field takes the focus. */
  readonly focusKey: string | null;
  readonly nameOfWork: (work: JournalWork) => string;
  readonly keyOf: (work: JournalWork) => string;
  /**
   * The topic and the titles, saved while typing as in lesson mode (the owner, 5 December 2026:
   * one way of saving everywhere, no Save button).
   */
  readonly edits: LessonEdits;
  readonly onTotal: (work: JournalWork, total: number) => void;
  readonly onDelete: (work: JournalWork) => void;
  /** Task 11.43: "not held" of a work of the plan. */
  readonly onNotHeld: (work: JournalWork) => void;
  /** Task 11.43: what a work offers, Delete, "Not held" or neither (`removalOf`). */
  readonly removalOf: (work: JournalWork) => 'delete' | 'notHeld' | null;
  readonly onClose: () => void;
}

export function LessonEditor({
  lesson,
  grid,
  language,
  busy,
  failure,
  focusKey,
  nameOfWork,
  keyOf,
  edits,
  onTotal,
  onDelete,
  onNotHeld,
  removalOf,
  onClose,
}: LessonEditorProps) {
  const { t } = useTranslation();
  const enter = lesson.canEnterWorks;
  const date = schoolDateText(lesson.date, language);
  const title =
    lesson.number === null
      ? t('journal.card.titleNoNumber', { date })
      : t('journal.card.title', { number: lesson.number, date });
  const classworks = lesson.works.filter((work) => work.kind === 'classwork');
  const homeworks = lesson.works.filter((work) => work.kind === 'homework');
  const [adding, setAdding] = useState<'classwork' | 'homework' | null>(null);
  // What was typed in a title while its work was added, for the row of the new work.
  const [carry, setCarry] = useState<{ planWorkId: string; rest: TypedTitle } | null>(null);
  // Taken once by the new work's field.
  const startOf = (work: JournalWork) =>
    carry !== null && work.planWorkId === carry.planWorkId
      ? {
          start: carry.rest,
          onStarted: () => {
            setCarry(null);
          },
        }
      : {};
  const added = (planWorkId: string, rest: TypedTitle | undefined) => {
    if (rest !== undefined) setCarry({ planWorkId, rest });
    setAdding(null);
  };
  // Task 11.27 (`09`, Codes: "wherever a work is added in the journal").
  const codesOn = grid.journal.codesOn;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent aria-label={title} className="sm:max-w-xl" data-lesson-editor={lesson.id}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-5 text-sm">
          <p className="text-muted-foreground" data-card-slot="true">
            {lesson.slot === null
              ? t('journal.card.slotTime', {
                  start: timeText(lesson.start),
                  end: timeText(lesson.end),
                })
              : t('journal.card.slotOfDay', { slot: lesson.slot })}
          </p>
          <FailureAlert error={failure} />
          <TopicField lesson={lesson} codesOn={codesOn} edits={edits} />
          <section className="grid gap-2" aria-label={t('journal.editor.classworks')}>
            <h3 className={SECTION_TITLE}>{t('journal.editor.classworks')}</h3>
            {classworks.length === 0 && (
              <p className="text-muted-foreground">{t('journal.card.none')}</p>
            )}
            {classworks.map((work) => (
              <WorkRow
                key={keyOf(work)}
                work={work}
                name={nameOfWork(work)}
                extra={null}
                enter={enter}
                busy={busy}
                focus={focusKey === keyOf(work)}
                lesson={lesson}
                codesOn={codesOn}
                edits={edits}
                {...startOf(work)}
                onTotal={(total) => {
                  onTotal(work, total);
                }}
                removal={removalOf(work)}
                onDelete={() => {
                  onDelete(work);
                }}
                onNotHeld={() => {
                  onNotHeld(work);
                }}
              />
            ))}
            {enter && adding === 'classwork' && (
              <WorkTitleInput
                lesson={lesson}
                kind="classwork"
                work={null}
                codesOn={codesOn}
                edits={edits}
                autoFocus
                onAdded={added}
              />
            )}
            {enter && adding !== 'classwork' && (
              <div>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setAdding('classwork');
                  }}
                >
                  {t('journal.editor.addClasswork')}
                </Button>
              </div>
            )}
          </section>
          <section className="grid gap-2" aria-label={t('journal.card.homeworks')}>
            <h3 className={SECTION_TITLE}>{t('journal.card.homeworks')}</h3>
            {homeworks.length === 0 && (
              <p className="text-muted-foreground">{t('journal.card.none')}</p>
            )}
            {homeworks.map((work) => (
              <WorkRow
                key={keyOf(work)}
                work={work}
                name={nameOfWork(work)}
                extra={null}
                enter={enter}
                busy={busy}
                focus={focusKey === keyOf(work)}
                lesson={lesson}
                codesOn={codesOn}
                edits={edits}
                {...startOf(work)}
                onTotal={(total) => {
                  onTotal(work, total);
                }}
                removal={removalOf(work)}
                onDelete={() => {
                  onDelete(work);
                }}
                onNotHeld={() => {
                  onNotHeld(work);
                }}
              />
            ))}
            {enter && adding === 'homework' && (
              <WorkTitleInput
                lesson={lesson}
                kind="homework"
                work={null}
                codesOn={codesOn}
                edits={edits}
                autoFocus
                onAdded={added}
              />
            )}
            {enter && adding !== 'homework' && (
              <div>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setAdding('homework');
                  }}
                >
                  {t('journal.editor.addHomework')}
                </Button>
              </div>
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

/**
 * One work of the lesson: its title (and code), saved while typing where the card can rename it,
 * its total, and Delete or "Not held".
 */
function WorkRow({
  work,
  lesson,
  name,
  extra,
  enter,
  busy,
  focus,
  codesOn,
  edits,
  start,
  onStarted,
  onTotal,
  removal,
  onDelete,
  onNotHeld,
}: {
  work: JournalWork;
  lesson: JournalLesson;
  /** Task 11.27: the subject's codes are on: the title takes a code too. */
  codesOn: boolean;
  name: string;
  /** A second word beside the title (the day a homework was given). */
  extra: string | null;
  enter: boolean;
  busy: boolean;
  focus: boolean;
  edits: LessonEdits;
  /** The title typed while this work was added. */
  start?: TypedTitle;
  onStarted?: () => void;
  onTotal: (total: number) => void;
  removal: 'delete' | 'notHeld' | null;
  onDelete: () => void;
  onNotHeld: () => void;
}) {
  const { t } = useTranslation();
  const shown = work.total === null ? '' : String(work.total);
  const [typed, setTyped] = useState<{ from: string; text: string } | null>(null);
  const text = typed !== null && typed.from === shown ? typed.text : shown;
  // A total takes the rule of a score, from 1 to 1000 (task 11.25b; `edge/journal`, "A total
  // of 3000 is typed"). The teacher types it: nothing is offered in the empty field (the owner,
  // 5 December 2026).
  const read = readWorkAmount(text, WORK_TOTAL_MIN, WORK_TOTAL_MAX);
  const value = read.kind === 'value' ? read.value : null;
  const valid = value !== null;
  const send = () => {
    if (value === null || value === work.total) return;
    setTyped(null);
    onTotal(value);
  };
  return (
    <div className="grid gap-2" data-editor-work={work.id ?? work.planWorkId ?? ''}>
      {enter && titleRenamable(work) ? (
        <div className="flex items-start gap-2">
          {/* Beside the field's input, under its label. */}
          <span className="mt-7">
            <WorkKindTag kind={work.kind} />
          </span>
          <div className="min-w-0 flex-1">
            <WorkTitleInput
              lesson={lesson}
              kind={work.kind}
              work={work}
              codesOn={codesOn}
              edits={edits}
              {...(start === undefined ? {} : { start })}
              {...(onStarted === undefined ? {} : { onStarted })}
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <WorkKindTag kind={work.kind} />
          <CodedName
            className="min-w-0 flex-1 break-words font-medium"
            code={work.code}
            name={name}
          />
          {extra !== null && <span className="text-muted-foreground">{extra}</span>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5">
          <span className="text-muted-foreground">{t('journal.editor.total')}</span>
          <input
            className={cn(FIELD, 'w-20 text-center')}
            // The decimal keypad; its comma is read as the point (task 11.38).
            inputMode="decimal"
            autoComplete="off"
            // The work's header opened the editor: the total waits for the number.
            autoFocus={focus}
            value={text}
            disabled={!enter || busy}
            aria-label={t('journal.editor.totalOf', { name })}
            aria-invalid={text !== '' && !valid ? true : undefined}
            title={
              read.kind === 'refused'
                ? refusalText(t, { reason: read.reason, min: WORK_TOTAL_MIN, max: WORK_TOTAL_MAX })
                : undefined
            }
            onChange={(event) => {
              setTyped({ from: shown, text: event.target.value });
            }}
            onBlur={send}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              send();
            }}
          />
        </label>
        {enter && removal === 'delete' && (
          <Button
            variant="ghost"
            size="icon"
            disabled={busy}
            aria-label={t('journal.editor.delete', { name })}
            title={t('journal.editor.delete', { name })}
            data-work-delete="true"
            onClick={onDelete}
          >
            <DeleteIcon aria-hidden="true" />
          </Button>
        )}
        {enter && removal === 'notHeld' && (
          <Button
            variant="secondary"
            disabled={busy}
            aria-label={t('journal.editor.notHeld', { name })}
            data-work-not-held="true"
            onClick={onNotHeld}
          >
            {t('journal.lessonMode.notHeld')}
          </Button>
        )}
      </div>
    </div>
  );
}
