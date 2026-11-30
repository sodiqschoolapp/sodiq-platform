import type { SchoolGroup } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SelectField } from '@/components/field';
import { SUBSECTION_TITLE } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { nameOf } from '@/features/setup/setup-api';
import { groupsQuery } from './groups-api';

/**
 * The group answers of a class path (`04`, Movements; `edge/students-classes-groups`, rows 1
 * and 32; task 11.29): for each split or group subject of the class the student joins, the
 * smallest suitable group (the default, left to the platform), a group chosen, or "Not placed
 * yet". A subject the student is fully exempt from needs no answer: the server skips it.
 */

/** The value of "Not placed yet" in a subject's select; the empty value is the smallest group. */
export const NOT_PLACED_ANSWER = 'not_placed';

export interface AnswerSubject {
  readonly subjectId: string;
  readonly name: string;
  readonly groups: readonly { id: string; name: string }[];
}

/** The answers typed, by subject id: '' (smallest group), a group id, or `NOT_PLACED_ANSWER`. */
export type TypedAnswers = Readonly<Record<string, string>>;

/**
 * The split or group subjects of a class, each with its groups that draw from the class (not
 * archived); `keep` leaves out a subject (one whose group the student keeps).
 */
export function answerSubjectsOf(
  groups: readonly SchoolGroup[],
  classId: string,
  language: string,
  keep: (subjectId: string) => boolean = () => true,
): AnswerSubject[] {
  if (classId === '') return [];
  const bySubject = new Map<string, { name: string; groups: { id: string; name: string }[] }>();
  for (const group of groups) {
    if (group.archived || !group.classes.some((one) => one.id === classId)) continue;
    if (!keep(group.subject.id)) continue;
    const seen = bySubject.get(group.subject.id) ?? {
      name: nameOf(group.subject.names, language),
      groups: [],
    };
    seen.groups.push({ id: group.id, name: group.name });
    bySubject.set(group.subject.id, seen);
  }
  return [...bySubject].map(([subjectId, one]) => ({
    subjectId,
    name: one.name,
    groups: [...one.groups].sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

/** The answers as the API takes them (`groupAnswersShape`), only for the subjects shown. */
export function readAnswers(
  typed: TypedAnswers,
  subjects: readonly AnswerSubject[],
): { groups?: { subjectId: string; groupId: string }[]; notPlaced?: string[] } {
  const groups: { subjectId: string; groupId: string }[] = [];
  const notPlaced: string[] = [];
  for (const subject of subjects) {
    const value = typed[subject.subjectId] ?? '';
    if (value === NOT_PLACED_ANSWER) notPlaced.push(subject.subjectId);
    else if (subject.groups.some((group) => group.id === value)) {
      groups.push({ subjectId: subject.subjectId, groupId: value });
    }
  }
  return {
    ...(groups.length === 0 ? {} : { groups }),
    ...(notPlaced.length === 0 ? {} : { notPlaced }),
  };
}

/** One select per subject: the smallest suitable group, a group, or "Not placed yet". */
export function GroupAnswerFields({
  subjects,
  answers,
  onChange,
}: {
  subjects: readonly AnswerSubject[];
  answers: TypedAnswers;
  onChange: (next: TypedAnswers) => void;
}) {
  const { t } = useTranslation();
  if (subjects.length === 0) return null;
  return (
    <fieldset className="grid gap-3">
      <legend className={SUBSECTION_TITLE}>{t('groups.answers.title')}</legend>
      {subjects.map((subject) => (
        <SelectField
          key={subject.subjectId}
          label={subject.name}
          value={answers[subject.subjectId] ?? ''}
          onChange={(event) => {
            onChange({ ...answers, [subject.subjectId]: event.target.value });
          }}
          options={[
            { value: '', label: t('groups.answers.smallest') },
            ...subject.groups.map((group) => ({ value: group.id, label: group.name })),
            { value: NOT_PLACED_ANSWER, label: t('groups.answers.notPlaced') },
          ]}
        />
      ))}
    </fieldset>
  );
}

/**
 * The group answers of one form: the fields for the class it names now, and what the request
 * takes for a class; `keep` as for `answerSubjectsOf`. The class is given at each call, so a
 * form whose class field changes needs no copy of it.
 */
export function useGroupAnswers(keep?: (subjectId: string) => boolean): {
  fieldsFor: (classId: string) => ReactNode;
  read: (classId: string) => ReturnType<typeof readAnswers>;
} {
  const { i18n } = useTranslation();
  const { branchId } = useView();
  const groups = useQuery(groupsQuery(branchId));
  const [answers, setAnswers] = useState<TypedAnswers>({});
  const of = (id: string) => answerSubjectsOf(groups.data?.groups ?? [], id, i18n.language, keep);
  return {
    fieldsFor: (classId) => (
      <GroupAnswerFields subjects={of(classId)} answers={answers} onChange={setAnswers} />
    ),
    read: (classId) => readAnswers(answers, of(classId)),
  };
}
