import { classDisplayName, type PublishImpactAnswer } from '@sodiq/shared';
import { useTranslation } from 'react-i18next';
import { WarningIcon } from '@/components/icons';
import { CHECKBOX, CHECKBOX_TARGET, SUBSECTION_TITLE } from '@/components/ui/control';
import { nameOf } from '@/features/setup/setup-api';
import { schoolDateText } from '@/lib/dates';

/**
 * The students not placed in a group of the impact preview (task 11.58;
 * `06`, How surprises are prevented, Impact preview: "It also lists, by group
 * set, the students of the version's blocks who are not placed in a group on
 * a date of the version, with the dates; the person publishing acknowledges
 * this warning before publishing"), with its tick. A student the server did
 * not name (outside the reader's scope) is counted, never named.
 */
export function PublishUnplaced({
  impact,
  ticked,
  onTick,
  canEdit,
}: {
  impact: PublishImpactAnswer;
  ticked: boolean;
  onTick: (ticked: boolean) => void;
  canEdit: boolean;
}): React.JSX.Element | null {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const unplaced = impact.unplaced;
  if (unplaced === null) return null;
  const { names } = impact;

  const unitName = (id: string): string => {
    const unit = names.units.find((one) => one.id === id);
    if (unit === undefined) return t('timetable.publish.impact.unknownUnit');
    return unit.kind === 'class' ? classDisplayName(unit.grades[0] ?? 0, unit.name) : unit.name;
  };
  const subjectName = (id: string): string => {
    const subject = names.subjects.find((one) => one.id === id);
    return subject === undefined
      ? t('timetable.publish.impact.unknownSubject')
      : nameOf(subject.names, language);
  };
  const rangeText = (range: { from: string; to: string }): string =>
    range.from === range.to
      ? schoolDateText(range.from, language)
      : t('timetable.publish.unplaced.range', {
          first: schoolDateText(range.from, language),
          last: schoolDateText(range.to, language),
        });

  return (
    <section className="grid gap-2" data-unplaced="true" aria-labelledby="publish-unplaced">
      <h4 id="publish-unplaced" className={`${SUBSECTION_TITLE} flex items-center gap-1`}>
        <WarningIcon aria-hidden="true" className="size-4 shrink-0" />
        {t('timetable.publish.unplaced.title')}
      </h4>
      <p className="text-sm text-muted-foreground">{t('timetable.publish.unplaced.note')}</p>
      {unplaced.sets.map((set) => {
        const named = set.students
          .filter((one) => one.name !== null)
          .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', language));
        const unnamed = set.students.length - named.length;
        return (
          <div
            key={`${set.subjectId}|${set.classIds.join(',')}`}
            className="grid gap-1"
            data-unplaced-set={set.subjectId}
          >
            <p className="text-sm font-semibold">
              {t('timetable.publish.unplaced.set', {
                subject: subjectName(set.subjectId),
                classes: set.classIds.map(unitName).join(', '),
              })}
            </p>
            <ul className="grid gap-1 text-sm">
              {named.map((one) => (
                <li key={one.id} data-unplaced-student={one.id}>
                  {t('timetable.publish.unplaced.student', {
                    name: one.name,
                    unit: unitName(one.classId),
                    dates: one.ranges.map(rangeText).join(', '),
                  })}
                </li>
              ))}
              {unnamed > 0 && (
                <li data-unplaced-unnamed={unnamed}>
                  {t('timetable.publish.unplaced.unnamed', { count: unnamed })}
                </li>
              )}
            </ul>
          </div>
        );
      })}
      {canEdit && (
        <label className={`${CHECKBOX_TARGET} text-sm font-medium select-none`}>
          <input
            type="checkbox"
            name="unplacedChecked"
            className={CHECKBOX}
            checked={ticked}
            onChange={(event) => {
              onTick(event.target.checked);
            }}
          />
          {t('timetable.publish.unplaced.tick')}
        </label>
      )}
    </section>
  );
}
