import { type Plan, type PlanItem, type PlanRow } from '@sodiq/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { PanelActions } from '@/components/list/panel-actions';
import { usePanelEditing } from '@/components/list/use-panel-editing';
import { Button } from '@/components/ui/button';
import { CodedName } from '@/components/coded-name';
import { rowDateText } from './plan-page';
import { CopiedFrom } from './plan-sharing';
import { PlanItemEditor } from './plan-item-editor';
import { titleField, WORK_KINDS, type PlanField, type WorkKind } from './plan-item-form';
import { clearPlanItem, invalidatePlans } from './plans-api';

/** The value stored now of each field a save was refused for (`plan_item_stale`), by field. */
function storedNotes(
  failure: unknown,
  item: PlanItem | null,
  t: TFunction,
): Partial<Record<PlanField, string>> {
  if (!(failure instanceof ApiFailure) || failure.code !== 'plan_item_stale') return {};
  const notes: Partial<Record<PlanField, string>> = {};
  for (const detail of failure.details ?? []) {
    const value = detail.storedPlanValue;
    const [, field, workId] = detail.path.split('.');
    const text =
      value === null || value === undefined
        ? t('plans.panel.removedMeanwhile')
        : typeof value === 'string'
          ? t('plans.panel.storedNow', { value: value === '' ? '—' : value })
          : Array.isArray(value)
            ? t('plans.panel.storedNow', { value: value.join(', ') || '—' })
            : t('plans.panel.storedNow', { value: value.title });
    if (field === 'topic' || field === 'objectives' || field === 'links') {
      notes[field] = text;
    } else if ((field === 'classworks' || field === 'homeworks') && item !== null) {
      const kind: WorkKind = field === 'classworks' ? 'classwork' : 'homework';
      const slot = item[field].findIndex((work) => work.id === workId);
      if (slot >= 0) notes[titleField(kind, slot)] = text;
    }
  }
  return notes;
}

/**
 * A row of a plan in the side panel (task 7.1a): the item it holds, read; the
 * owner fills or edits it (`09`, What a plan contains) and clears a row whose
 * lesson is not yet held (`edge/lesson-plans`, "Clear"). A save refused because
 * a field changed meanwhile shows the value stored now beside the value typed
 * (edge: "both values are shown"). The owner, 5 December 2026: a row shows its
 * topic, classworks and homeworks only ("No other thing is needed for now").
 */
export function PlanRowPanel({ plan, row }: { plan: Plan; row: PlanRow }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const panel = usePanelEditing();
  const item = row.item;
  const index = plan.rows.findIndex((one) => one.lessonId === row.lessonId);
  const previous = index > 0 ? plan.rows[index - 1] : undefined;
  // Task 7.2: the window or an open period opens the row (`row.open`); the server decides.
  const editable = plan.canEdit && row.open !== 'none';
  const slotText = (slot: number) => t('plans.plan.slot', { number: slot });

  const clear = useMutation({
    mutationFn: async (id: string) => {
      const sure = await confirm({
        title: t('plans.panel.clearTitle'),
        text: t('plans.panel.clearText'),
        names: [t('plans.plan.rowName', { number: row.number })],
        action: t('plans.panel.clear'),
        destructive: true,
      });
      if (!sure) return;
      await clearPlanItem(id);
      await invalidatePlans(queryClient);
    },
  });
  const works = (kind: WorkKind) => {
    const list = item === null ? [] : kind === 'classwork' ? item.classworks : item.homeworks;
    return list;
  };

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">{rowDateText(row, i18n.language, slotText)}</p>
      {item?.copiedFrom != null && <CopiedFrom from={item.copiedFrom} />}
      {panel.editing === 'item' ? (
        <PlanItemEditor
          journalId={plan.journalId}
          quarterId={plan.quarterId}
          position={row.number}
          lessonId={row.lessonId}
          item={item}
          label={t('plans.plan.rowName', { number: row.number })}
          failureNotes={(failure, stored) => storedNotes(failure, stored, t)}
          codesOn={plan.codesOn}
          {...(item === null &&
          previous !== undefined &&
          previous.date === row.date &&
          previous.item !== null
            ? { sameTopic: previous.item.topic }
            : {})}
          onSaved={() => {
            panel.stop({ saved: true, key: 'item' });
          }}
          onCancel={() => {
            panel.stop();
          }}
        />
      ) : (
        <dl className="grid gap-3">
          <div className="grid gap-0.5">
            <dt className="text-sm text-muted-foreground">{t('plans.plan.topic')}</dt>
            <dd>
              {item === null ? (
                t('plans.plan.emptyRow')
              ) : (
                <CodedName code={item.topicCode} name={item.topic} />
              )}
            </dd>
          </div>
          {WORK_KINDS.map((kind) =>
            works(kind).length === 0 ? null : (
              <div key={kind} className="grid gap-0.5">
                <dt className="text-sm text-muted-foreground">
                  {kind === 'classwork' ? t('plans.plan.classworks') : t('plans.plan.homeworks')}
                </dt>
                <dd>
                  <ol className="grid list-decimal gap-2 pl-5">
                    {works(kind).map((work) => (
                      <li key={work.id}>
                        <CodedName code={work.code} name={work.title} />
                      </li>
                    ))}
                  </ol>
                </dd>
              </div>
            ),
          )}
        </dl>
      )}
      {panel.editing === null && editable && (
        <PanelActions
          primary={
            <Button
              {...panel.opener('item')}
              onClick={() => {
                // The editor is drawn fresh each time it opens (`PlanItemEditor`).
                panel.start('item', () => undefined);
              }}
            >
              {item === null ? t('plans.panel.fill') : t('form.edit')}
            </Button>
          }
          secondary={
            item !== null && !row.held && row.open === 'all' ? (
              <Button
                variant="ghost"
                disabled={clear.isPending}
                onClick={() => {
                  clear.mutate(item.id);
                }}
              >
                {t('plans.panel.clear')}
              </Button>
            ) : undefined
          }
          saved={panel.saved}
        />
      )}
      <FailureAlert error={clear.error} />
    </div>
  );
}
