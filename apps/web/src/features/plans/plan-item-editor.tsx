import { PLAN_WORKS_MAX, type PlanItem } from '@sodiq/shared';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from 'cn';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { FailureAlert } from '@/components/failure-alert';
import { Field } from '@/components/field';
import { useRecordForm, type RecordFormState } from '@/components/form/use-record-form';
import { CheckCircleIcon, ErrorIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { SaveMark, type SaveState } from '@/components/save-mark';
import { useUnsentEntry } from '@/components/unsent/unsent-changes';
import { AUTOSAVE_PAUSE_MS } from '@/features/journal/autosave';
import {
  baseOf,
  codeField,
  filledSlots,
  initialOf,
  planFormSchema,
  titleField,
  WORK_KINDS,
  type PlanField,
  type WorkKind,
} from './plan-item-form';
import { createPlanItem, invalidatePlans, savePlanItem } from './plans-api';
import { RemoveWorkButton } from './remove-work-button';

/**
 * Task 10.8: the form of a plan item, shared by the plan's row panel and the lesson card (`09`,
 * In the journal: "The lesson card is a second way into the plan item of its lesson").
 */

/**
 * The form of one row: the topic, the classworks and the homeworks, nothing else (the owner,
 * 5 December 2026: "Each lesson plan should have Topic, CW and HW. No other thing is needed for
 * now"). The objectives, links, descriptions and files an item already holds are not shown and are
 * sent back as they are, so a save drops none of them. `onSaved` gets the saved item.
 *
 * It saves itself, as the journal's texts do (the owner, 5 December 2026: "The plans page should
 * also save while typing, like the journal: no Saqlash button"): a moment after the last key
 * (`AUTOSAVE_PAUSE_MS`) and on leaving a field, one save at a time (`usePlanAutosave`).
 */
export function PlanItemEditor({
  journalId,
  quarterId,
  position,
  lessonId,
  item,
  label,
  notes = {},
  sameTopic,
  onSaved,
  failureNotes,
  codesOn = false,
}: {
  journalId: string;
  quarterId: string;
  position: number;
  lessonId: string;
  item: PlanItem | null;
  label: string;
  notes?: Partial<Record<PlanField, string>>;
  /** The topic of the lesson before on the same day ("same topic as the previous lesson"). */
  sameTopic?: string;
  onSaved: (saved: PlanItem) => void;
  /** The notes of fields a save was refused for, from the failure (the row panel's). */
  failureNotes?: (failure: unknown, item: PlanItem | null) => Partial<Record<PlanField, string>>;
  /** Task 11.27: the subject's codes are on (`09`, Codes): the code fields are shown and sent. */
  codesOn?: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [shown, setShown] = useState<Record<WorkKind, number>>({
    classwork: item?.classworks.length ?? 0,
    homework: item?.homeworks.length ?? 0,
  });
  // A row this form created, until its item is read back (`usePlanAutosave`).
  const createdRef = useRef(false);
  // Whether the save on its way was stored: each field it sent shows its sign from it.
  const outcomeRef = useRef<'saved' | null>(null);
  // The stored works Remove took out: the next save sends the row without them.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const form = useRecordForm({
    schema: planFormSchema(item, codesOn, removed),
    initial: initialOf(item),
    message: (field) => (field === 'links' ? t('plans.panel.linksInvalid') : undefined),
    // The row's form stays open (the owner, 5 December 2026): after its own save, or a change from
    // elsewhere, it shows the stored item, with the ids of the works the save made.
    followInitial: true,
    save: async (values) => {
      const saved =
        item === null
          ? await createPlanItem(journalId, {
              quarterId,
              position,
              // Task 7.1b: refused `plan_row_moved` when the rows shifted meanwhile.
              lessonId,
              values: {
                ...values,
                classworks: values.classworks.map(({ title, code, description }) => ({
                  title,
                  ...(code === undefined ? {} : { code }),
                  description,
                })),
                homeworks: values.homeworks.map(({ title, code, description }) => ({
                  title,
                  ...(code === undefined ? {} : { code }),
                  description,
                })),
              },
            })
          : await savePlanItem(item.id, { base: baseOf(item), values }).catch(
              async (error: unknown) => {
                // `plan_item_stale`: the values stored now are read, so the person sees them beside
                // what they typed, and the next change is sent on them.
                if (error instanceof ApiFailure && error.code === 'plan_item_stale') {
                  await invalidatePlans(queryClient);
                }
                throw error;
              },
            );
      if (item === null) createdRef.current = true;
      outcomeRef.current = 'saved';
      await invalidatePlans(queryClient);
      onSaved(saved);
    },
  });
  const { formRef, send, typed, marks } = usePlanAutosave(
    form,
    item,
    label,
    createdRef,
    outcomeRef,
  );
  // The owner, 5 December 2026: "Each input should have green tick when saved. When it is being
  // saved, it should have also being saved icon": the sign of each field, inside it.
  const markOf = (field: PlanField) => ({
    mark: <SaveMark state={marks.get(field)} />,
    'data-save-state': marks.get(field),
  });
  const shownNotes = { ...notes, ...(failureNotes?.(form.failure, item) ?? {}) };

  return (
    <form
      ref={formRef}
      aria-label={label}
      data-slot="plan-item-form"
      className="grid gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      onChange={(event) => {
        const target = event.target;
        typed(target instanceof HTMLInputElement ? target.name : undefined);
      }}
      // Leaving a field (a tap elsewhere, Tab, the phone's Done) sends at once.
      onBlur={send}
    >
      {sameTopic !== undefined && (
        <div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              form.bind('topic').onChange({ target: { value: sameTopic } });
              typed('topic');
            }}
          >
            {t('plans.panel.sameTopic')}
          </Button>
        </div>
      )}
      {codesOn ? (
        <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
          <Field
            label={t('plans.codes.topicCode')}
            note={shownNotes.topicCode}
            autoComplete="off"
            {...markOf('topicCode')}
            {...form.bind('topicCode')}
          />
          <Field
            label={t('plans.plan.topic')}
            note={shownNotes.topic}
            {...markOf('topic')}
            {...form.bind('topic')}
          />
        </div>
      ) : (
        <Field
          label={t('plans.plan.topic')}
          note={shownNotes.topic}
          {...markOf('topic')}
          {...form.bind('topic')}
        />
      )}
      {WORK_KINDS.map((kind) => {
        const count = Math.max(
          shown[kind],
          ...filledSlots(initialOf(item), kind).map((slot) => slot + 1),
        );
        return (
          <fieldset key={kind} className="grid gap-3">
            <legend className="font-semibold">
              {kind === 'classwork' ? t('plans.plan.classworks') : t('plans.plan.homeworks')}
            </legend>
            {Array.from({ length: count }, (_, slot) => {
              const stored = (kind === 'classwork' ? item?.classworks : item?.homeworks)?.[slot];
              // A work removed is not drawn: its row goes with the next save.
              if (stored !== undefined && removed.has(stored.id)) return null;
              const fieldLabel = t(`plans.panel.${kind}Title`, { number: slot + 1 });
              return (
                <div key={slot} className="grid gap-2">
                  <div className={codesOn ? 'grid gap-2 sm:grid-cols-[8rem_1fr]' : 'grid gap-2'}>
                    {codesOn && (
                      <Field
                        label={t('plans.codes.workCode', { number: slot + 1 })}
                        note={shownNotes[codeField(kind, slot)]}
                        autoComplete="off"
                        {...markOf(codeField(kind, slot))}
                        {...form.bind(codeField(kind, slot))}
                      />
                    )}
                    <Field
                      label={fieldLabel}
                      note={shownNotes[titleField(kind, slot)]}
                      autoComplete="off"
                      {...markOf(titleField(kind, slot))}
                      {...form.bind(titleField(kind, slot))}
                    />
                  </div>
                  {stored !== undefined && (
                    <RemoveWorkButton
                      label={fieldLabel}
                      title={stored.title}
                      onRemove={() => {
                        setRemoved((before) => new Set(before).add(stored.id));
                        setShown((before) => ({
                          ...before,
                          [kind]: Math.max(0, before[kind] - 1),
                        }));
                        form.bind(titleField(kind, slot)).onChange({ target: { value: '' } });
                        typed(titleField(kind, slot));
                      }}
                    />
                  )}
                </div>
              );
            })}
            {count < PLAN_WORKS_MAX && (
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full justify-start sm:w-auto"
                  onClick={() => {
                    setShown((before) => ({ ...before, [kind]: count + 1 }));
                  }}
                >
                  {kind === 'classwork'
                    ? t('plans.panel.addClasswork')
                    : t('plans.panel.addHomework')}
                </Button>
              </div>
            )}
          </fieldset>
        );
      })}
      <FailureAlert error={form.failure} />
      <PlanSaveState status={form.status} onRetry={send} />
    </form>
  );
}

/**
 * Saves the row's form while it is typed: a moment after the last key, at once on leaving a field
 * or on Enter, and when the form leaves the screen. One save at a time: what is typed while one is on
 * its way goes in one more save after its answer. A new row is created once: until the created item
 * is read back, the next save waits for it, so it is sent as a change of that item with its works'
 * ids. A refusal is shown and sent again only after a change or "Try again". What is not saved yet is
 * an entry of the tab's unsent store, and a question about leaving sends it first.
 *
 * Each field has its own sign (`marks`, the owner, 5 December 2026): the fields typed since their
 * last save are sent with the next one and show "saving" while it is on its way, then "saved" or
 * "not saved" by its answer; a key typed in a field takes its sign away until the field is sent
 * again. `outcomeRef` is set to `saved` by the form's save once the server stored the row.
 */
function usePlanAutosave<Field extends string>(
  form: RecordFormState<Field>,
  item: PlanItem | null,
  label: string,
  createdRef: React.RefObject<boolean>,
  outcomeRef: React.RefObject<'saved' | null>,
) {
  const formRef = useRef<HTMLFormElement>(null);
  const latest = useRef({ form, item });
  useEffect(() => {
    latest.current = { form, item };
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flying = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  // Each answer draws the form again, so a save waiting for it is sent with what it holds now.
  const [answers, setAnswers] = useState(0);
  // The sign of each field typed in this visit, by its name.
  const [marks, setMarks] = useState<ReadonlyMap<string, SaveState>>(new Map());
  // The fields typed since their last stored save; those sent with the save on its way; those
  // typed again while it is.
  const pending = useRef(new Set<string>());
  const sending = useRef(new Set<string>());
  const typedAgain = useRef(new Set<string>());
  const mark = (fields: Iterable<string>, state: SaveState | null) => {
    setMarks((before) => {
      const next = new Map(before);
      for (const field of fields) {
        if (state === null) next.delete(field);
        else next.set(field, state);
      }
      return next;
    });
  };

  const stopTimer = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };
  const send = () => {
    stopTimer();
    const now = latest.current;
    if (flying.current !== null || (now.item === null && createdRef.current)) {
      again.current = true;
      return;
    }
    if (!now.form.dirty) return;
    const fields = new Set(pending.current);
    sending.current = fields;
    typedAgain.current = new Set();
    outcomeRef.current = null;
    mark(fields, 'saving');
    const run = now.form.submit().then((checked) => {
      flying.current = null;
      // A field typed again meanwhile has no sign until it is sent again.
      const answered = [...fields].filter((field) => !typedAgain.current.has(field));
      if (!checked) {
        // A field is wrong: nothing was sent, and the field says what to fix.
        mark(answered, null);
      } else if (outcomeRef.current === 'saved') {
        for (const field of answered) pending.current.delete(field);
        mark(answered, 'saved');
      } else {
        mark(answered, 'failed');
      }
      sending.current = new Set();
      setAnswers((before) => before + 1);
    });
    flying.current = run;
  };
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });

  // An answer read, or the created item read back: a save that waited is sent now.
  useEffect(() => {
    if (item !== null) createdRef.current = false;
    if (!again.current) return;
    again.current = false;
    sendRef.current();
  }, [answers, item, createdRef]);

  // The form leaving the screen while its pause runs sends the save, never drops it.
  useEffect(
    () => () => {
      if (timer.current !== null) sendRef.current();
    },
    [],
  );

  useUnsentEntry(
    form.dirty || form.status === 'failed'
      ? {
          label,
          state: form.status === 'failed' ? 'failed' : 'typed',
          discard: () => {
            stopTimer();
            again.current = false;
            pending.current = new Set();
            setMarks(new Map());
            form.reset();
          },
          settled: async () => {
            // A question about leaving sends what waits for its pause first.
            if (timer.current !== null) sendRef.current();
            await flying.current;
            await latest.current.form.settled();
          },
          focus: () => {
            const wrong = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
            (wrong ?? formRef.current?.querySelector<HTMLElement>('input'))?.focus();
          },
        }
      : null,
  );

  return {
    formRef,
    send: () => {
      sendRef.current();
    },
    marks,
    /** A key typed in a field (its name): the save follows after the pause. */
    typed: (field: string | undefined) => {
      if (field !== undefined && field !== '') {
        pending.current.add(field);
        if (sending.current.has(field)) typedAgain.current.add(field);
        mark([field], null);
      }
      stopTimer();
      timer.current = setTimeout(() => {
        timer.current = null;
        sendRef.current();
      }, AUTOSAVE_PAUSE_MS);
    },
  };
}

/** "Saving…", "Saved", or "Not saved" with "Try again", under the row's form. */
function PlanSaveState({
  status,
  onRetry,
}: {
  status: RecordFormState<string>['status'];
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  return (
    <p
      role="status"
      aria-live="polite"
      data-plan-save-state={status}
      className={cn(
        'flex min-h-6 items-center gap-1.5 text-sm',
        status === 'failed'
          ? 'text-destructive'
          : status === 'saved'
            ? 'text-success'
            : 'text-muted-foreground',
      )}
    >
      {status === 'saving' && <span>{t('form.saving')}</span>}
      {status === 'saved' && (
        <>
          <CheckCircleIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>{t('form.saved')}</span>
        </>
      )}
      {status === 'failed' && (
        <>
          <ErrorIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>{t('journal.lessonMode.topicState.notSaved')}</span>
          <span aria-hidden="true">·</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive"
            data-plan-retry="true"
            onClick={onRetry}
          >
            {t('problems.retry')}
          </Button>
        </>
      )}
    </p>
  );
}
