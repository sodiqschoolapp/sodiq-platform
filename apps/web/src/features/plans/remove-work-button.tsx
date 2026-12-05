import { useTranslation } from 'react-i18next';
import { useConfirm } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';

/**
 * Remove of a stored classwork or homework of a plan row or a master item: the one way a work leaves
 * the row. An emptied title never removes it (`planFormSchema`), since the row saves itself while it
 * is typed and the form does not show a description or files the work may hold (review of pull
 * request #457, CLAUDE.md "Archive, do not delete"). Asks first, naming the work.
 */
export function RemoveWorkButton({
  label,
  title,
  onRemove,
}: {
  /** The label of the work's field ("Classwork 1"). */
  label: string;
  /** The title stored, named by the question. */
  title: string;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  return (
    <div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-plan-remove-work="true"
        onClick={() => {
          void (async () => {
            const sure = await confirm({
              title: t('plans.panel.removeWorkTitle'),
              text: t('plans.panel.removeWorkText'),
              names: [title],
              action: t('plans.panel.removeWork', { name: label }),
              destructive: true,
            });
            if (sure) onRemove();
          })();
        }}
      >
        {t('plans.panel.removeWork', { name: label })}
      </Button>
    </div>
  );
}
