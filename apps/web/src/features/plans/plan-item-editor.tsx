import { PLAN_WORKS_MAX, type PlanItem } from '@sodiq/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from '@/components/field';
import { RecordForm } from '@/components/form/record-form';
import { useRecordForm } from '@/components/form/use-record-form';
import { Button } from '@/components/ui/button';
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

/**
 * Task 10.8: the form of a plan item, shared by the plan's row panel and the lesson card (`09`,
 * In the journal: "The lesson card is a second way into the plan item of its lesson").
 */

/**
 * The form of one row: the topic, the classworks and the homeworks, nothing else (the owner,
 * 5 December 2026: "Each lesson plan should have Topic, CW and HW. No other thing is needed for
 * now"). The objectives, links, descriptions and files an item already holds are not shown and are
 * sent back as they are, so a save drops none of them. `onSaved` gets the saved item.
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
  onCancel,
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
  onCancel: () => void;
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
  const form = useRecordForm({
    schema: planFormSchema(item, codesOn),
    initial: initialOf(item),
    message: (field) => (field === 'links' ? t('plans.panel.linksInvalid') : undefined),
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
          : await savePlanItem(item.id, { base: baseOf(item), values });
      await invalidatePlans(queryClient);
      onSaved(saved);
    },
  });
  const shownNotes = { ...notes, ...(failureNotes?.(form.failure, item) ?? {}) };

  /** The id of the stored work of a slot, if the item holds one there. */
  const storedWork = (kind: WorkKind, slot: number): string | undefined =>
    (kind === 'classwork' ? item?.classworks : item?.homeworks)?.[slot]?.id;
  return (
    <RecordForm form={form} label={label} onCancel={onCancel}>
      {sameTopic !== undefined && (
        <div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              form.bind('topic').onChange({ target: { value: sameTopic } });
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
            {...form.bind('topicCode')}
          />
          <Field label={t('plans.plan.topic')} note={shownNotes.topic} {...form.bind('topic')} />
        </div>
      ) : (
        <Field label={t('plans.plan.topic')} note={shownNotes.topic} {...form.bind('topic')} />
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
              return (
                <div key={slot} className="grid gap-2">
                  <div className={codesOn ? 'grid gap-2 sm:grid-cols-[8rem_1fr]' : 'grid gap-2'}>
                    {codesOn && (
                      <Field
                        label={t('plans.codes.workCode', { number: slot + 1 })}
                        note={shownNotes[codeField(kind, slot)]}
                        autoComplete="off"
                        {...form.bind(codeField(kind, slot))}
                      />
                    )}
                    <Field
                      label={t(`plans.panel.${kind}Title`, { number: slot + 1 })}
                      note={shownNotes[titleField(kind, slot)]}
                      autoComplete="off"
                      {...form.bind(titleField(kind, slot))}
                    />
                  </div>
                  {storedWork(kind, slot) !== undefined &&
                    item?.addedInJournal.includes(storedWork(kind, slot) ?? '') === true && (
                      <p className="text-sm text-muted-foreground">
                        {t('plans.plan.addedInJournal')}
                      </p>
                    )}
                </div>
              );
            })}
            {count < PLAN_WORKS_MAX && (
              <div>
                <Button
                  type="button"
                  variant="ghost"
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
    </RecordForm>
  );
}
