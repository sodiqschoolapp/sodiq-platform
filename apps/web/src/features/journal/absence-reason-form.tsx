import {
  ABSENCE_CATEGORIES,
  ABSENCE_REASON_NOTE_MAX,
  absenceReasonRecordRequiredWhen,
  absenceReasonRecordSchema,
  type AbsenceReason,
  type AbsenceReasonRecord,
} from '@sodiq/shared';
import { useTranslation } from 'react-i18next';
import { SelectField, TextAreaField } from '@/components/field';
import { RecordForm } from '@/components/form/record-form';
import { useRecordForm } from '@/components/form/use-record-form';

/**
 * The form of a day's reason of absence (task 6.3; `edge/journal`, "A Tutor records why a
 * student was absent"): a category and a note. Used by the Student absences page and the Class
 * attendance card (task 11.50), which save through the same reason route.
 */
export function ReasonForm({
  reason,
  onSave,
  onCancel,
}: {
  reason: AbsenceReason | null;
  onSave: (record: AbsenceReasonRecord) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const form = useRecordForm({
    // A reason is set here with a category; clearing is its own action.
    schema: absenceReasonRecordSchema.refine((record) => record.category !== null, {
      path: ['category'],
    }),
    initial: { category: reason?.category ?? '', note: reason?.note ?? '' },
    read: (typed) => ({
      category: ABSENCE_CATEGORIES.find((category) => category === typed.category) ?? null,
      note: typed.note,
    }),
    message: (field) =>
      field === 'category'
        ? t('journal.absences.noCategory')
        : field === 'note'
          ? t('journal.absences.noteNeeded')
          : undefined,
    // The refine above makes the category required here; zod reports it as a
    // custom issue, so the red asterisk is told (task 11.18, decision 2). Task 11.59: a note
    // whatever the category (`edge/journal`; owner, 10 December 2026).
    requiredWhen: { ...absenceReasonRecordRequiredWhen, category: () => true },
    save: onSave,
  });
  return (
    <RecordForm form={form} label={t('journal.absences.setReason')} onCancel={onCancel}>
      <SelectField
        label={t('journal.absences.category')}
        options={[
          { value: '', label: t('journal.absences.noCategory') },
          ...ABSENCE_CATEGORIES.map((category) => ({
            value: category,
            label: t(`journal.absences.categories.${category}`),
          })),
        ]}
        {...form.bind('category')}
      />
      <TextAreaField
        label={t('journal.absences.note')}
        rows={3}
        maxLength={ABSENCE_REASON_NOTE_MAX}
        {...form.bind('note')}
      />
    </RecordForm>
  );
}
