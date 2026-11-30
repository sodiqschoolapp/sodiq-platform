import {
  phoneLeftEmpty,
  phoneText,
  RELATIONSHIPS,
  studentRelativesSchema,
  type Relationship,
  type RelativeMatch,
  type ResponsibleChange,
  type ResponsiblePreview,
  type StudentRelative,
  type StudentRelatives,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';
import { FailureAlert } from '@/components/failure-alert';
import { CHECKED, CheckboxField, Field, PhoneField, SelectField } from '@/components/field';
import { filledOnPage } from '@/components/form/page-checks';
import { requiredOf } from '@/components/form/use-record-form';
import { LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SECTION_TITLE } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { invalidateRelatives, responsiblePreviewQuery, studentRelativesQuery } from './people-api';
import { childText, RelativeFinder, type Typed } from './relative-finder';

/** The fields this form needs filled, per kind of new main contact (task 11.18: the mark from a schema). */
const LINKED_PAGE = filledOnPage(['linked']);
const FOUND_PAGE = filledOnPage(['relationship']);
const NEW_PAGE = filledOnPage(['fullName', 'relationship']);

type Target =
  | { kind: 'linked'; relativeId: string }
  | { kind: 'found'; match: RelativeMatch }
  | { kind: 'new'; typed: Typed };

/** The relative id the preview reads for a target: `null` for a new one. */
const previewIdOf = (target: Target): string | null =>
  target.kind === 'linked' ? target.relativeId : target.kind === 'found' ? target.match.id : null;

/**
 * "Change responsible" on the student's Relatives tab (task 11.32; `04`,
 * Close relatives, Change responsible): another relative becomes the main
 * contact, one already linked, one found by the search or a new one; the
 * previous one stays as a record (the default) or is unlinked; "for them too"
 * moves the brothers and sisters the previous one was responsible for,
 * ticked by default; a warning names those left with another responsible
 * relative, and the change is not refused.
 */
export function ChangeResponsible({
  studentId,
  studentName,
  relatives,
  onDone,
  onCancel,
}: {
  studentId: string;
  studentName: string;
  relatives: readonly StudentRelative[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const queryClient = useQueryClient();
  const others = relatives.filter((one) => !one.mainContact);
  const [target, setTarget] = useState<Target | null>(
    others[0] === undefined ? null : { kind: 'linked', relativeId: others[0].relativeId },
  );
  const [searching, setSearching] = useState(others.length === 0);
  const [relationship, setRelationship] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [previous, setPrevious] = useState<'keep' | 'unlink'>('keep');
  const [forSiblings, setForSiblings] = useState(true);
  const [missing, setMissing] = useState(false);
  const change = useMutation({
    mutationFn: async (input: ResponsibleChange) =>
      studentRelativesSchema.parse(
        await answerOf(
          api.POST('/api/people/students/{id}/relatives/responsible', {
            params: { header: branchHeader(), path: { id: studentId } },
            body: input,
          }),
        ),
      ),
    onSuccess: async (answer) => {
      queryClient.setQueryData<StudentRelatives>(
        studentRelativesQuery(branchId, studentId).queryKey,
        answer,
      );
      onDone();
      await invalidateRelatives(queryClient);
    },
  });
  const preview = useQuery({
    ...responsiblePreviewQuery(branchId, studentId, target === null ? null : previewIdOf(target)),
    enabled: branchId !== null && target !== null,
  });
  const option = (value: string, text: string) => ({ value, label: text });
  const relationshipField = (
    <SelectField
      label={t('people.relatives.relationship')}
      options={[
        option('', t('people.relatives.choose')),
        ...RELATIONSHIPS.map((one) => option(one, t(`people.relatives.relationships.${one}`))),
      ]}
      name="relationship"
      value={relationship}
      required={requiredOf(
        target?.kind === 'new' ? NEW_PAGE : FOUND_PAGE,
        { relationship, fullName },
        'relationship',
      )}
      error={missing && relationship === '' ? t('form.required') : undefined}
      onChange={(event) => {
        setRelationship(event.target.value);
      }}
    />
  );
  const send = () => {
    if (target === null || preview.data === undefined) {
      setMissing(true);
      return;
    }
    if (
      (target.kind !== 'linked' && relationship === '') ||
      (target.kind === 'new' && fullName.trim() === '')
    ) {
      setMissing(true);
      return;
    }
    const to: ResponsibleChange['to'] =
      target.kind === 'linked'
        ? { kind: 'linked', relativeId: target.relativeId }
        : target.kind === 'found'
          ? {
              kind: 'existing',
              relativeId: target.match.id,
              phone: target.match.phone,
              relationship: relationship as Relationship,
            }
          : {
              kind: 'new',
              relative: {
                fullName,
                phone: phoneLeftEmpty(phone) ? null : phone,
                workplace: null,
                email: null,
                extraPhones: [],
              },
              relationship: relationship as Relationship,
            };
    const moving = forSiblings && hasSiblings(preview.data);
    change.mutate({
      to,
      previous,
      forSiblings: moving,
      seen: moving ? preview.data.siblings.map((one) => one.id) : [],
    });
  };
  const current = relatives.find((one) => one.mainContact);
  return (
    <form
      data-slot="panel-form"
      className="grid gap-3"
      aria-label={t('people.relatives.changeResponsibleLabel', { name: studentName })}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <h3 className={SECTION_TITLE}>{t('people.relatives.changeResponsible')}</h3>
      {current !== undefined && (
        <p className="text-sm">
          {t('people.relatives.currentResponsible', { name: current.fullName })}
        </p>
      )}
      {others.length > 0 && (
        <SelectField
          label={t('people.relatives.newResponsible')}
          options={[
            ...others.map((one) => option(one.relativeId, one.fullName)),
            option('', t('people.relatives.findOther')),
          ]}
          name="linked"
          value={searching || target?.kind !== 'linked' ? '' : target.relativeId}
          required={requiredOf(LINKED_PAGE, { linked: 'x' }, 'linked')}
          onChange={(event) => {
            const value = event.target.value;
            if (value === '') {
              setSearching(true);
              setTarget(null);
              return;
            }
            setSearching(false);
            setTarget({ kind: 'linked', relativeId: value });
          }}
        />
      )}
      {searching && target === null && (
        <RelativeFinder
          exclude={relatives.map((one) => one.relativeId)}
          onPick={(match) => {
            setTarget({ kind: 'found', match });
          }}
          onCreate={(typed) => {
            setFullName(typed.fullName);
            setPhone(typed.phone);
            setTarget({ kind: 'new', typed });
          }}
        />
      )}
      {target?.kind === 'found' && (
        <>
          <p role="status" className="text-sm">
            {t('people.relatives.linking', {
              name: target.match.fullName,
              phone:
                target.match.phone === null
                  ? t('people.relatives.noPhone')
                  : phoneText(target.match.phone),
            })}
          </p>
          {relationshipField}
        </>
      )}
      {target?.kind === 'new' && (
        <>
          <Field
            label={t('people.relatives.fullNameField')}
            autoComplete="off"
            name="fullName"
            value={fullName}
            required={requiredOf(NEW_PAGE, { relationship, fullName }, 'fullName')}
            error={missing && fullName.trim() === '' ? t('form.required') : undefined}
            onChange={(event) => {
              setFullName(event.target.value);
            }}
          />
          <PhoneField
            label={t('people.relatives.phone')}
            name="phone"
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
            }}
          />
          {relationshipField}
        </>
      )}
      {target !== null && target.kind !== 'linked' && (
        <div>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setTarget(null);
              setSearching(true);
            }}
          >
            {t('people.relatives.searchAgain')}
          </Button>
        </div>
      )}
      <SelectField
        label={t('people.relatives.previousResponsible')}
        options={[
          option('keep', t('people.relatives.previousKeep')),
          option('unlink', t('people.relatives.previousUnlink')),
        ]}
        name="previous"
        value={previous}
        onChange={(event) => {
          setPrevious(event.target.value === 'unlink' ? 'unlink' : 'keep');
        }}
      />
      {target !== null && preview.isError && <FailureAlert error={preview.error} />}
      {target !== null && preview.isPending && <LoadingOutline />}
      {target !== null && preview.data !== undefined && (
        <PreviewPart
          preview={preview.data}
          forSiblings={forSiblings}
          onForSiblings={setForSiblings}
        />
      )}
      <FailureAlert error={change.error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={change.isPending || target === null}>
          {t('people.relatives.changeResponsibleConfirm')}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('form.cancel')}
        </Button>
      </div>
    </form>
  );
}

const hasSiblings = (preview: ResponsiblePreview): boolean =>
  preview.siblings.length > 0 || preview.siblingsElsewhere.length > 0;

/** "For them too" with the brothers and sisters it moves, and the warning of a split. */
function PreviewPart({
  preview,
  forSiblings,
  onForSiblings,
}: {
  preview: ResponsiblePreview;
  forSiblings: boolean;
  onForSiblings: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const noClass = t('people.relatives.noClass');
  const split = [
    ...preview.split
      .filter((one) => !(forSiblings && one.moves))
      .map((one) => `${one.firstName} ${one.lastName}`),
    ...preview.splitElsewhere
      .filter((one) => !(forSiblings && one.moves))
      .map((one) => t('people.relatives.inBranch', { count: one.count, branch: one.branchName })),
  ];
  return (
    <>
      {hasSiblings(preview) && (
        <div className="grid gap-2">
          <CheckboxField
            label={t('people.relatives.forSiblings')}
            name="forSiblings"
            value={forSiblings ? CHECKED : ''}
            onChange={(event) => {
              onForSiblings(event.target.value === CHECKED);
            }}
          />
          <ul className="grid gap-1 text-sm">
            {preview.siblings.map((one) => (
              <li key={one.id}>
                {childText(
                  {
                    firstName: `${one.firstName} ${one.lastName}`,
                    class: one.class,
                    branchName: one.branchName,
                  },
                  noClass,
                )}
                {one.linksAnew && (
                  <span className="text-muted-foreground">
                    {' '}
                    — {t('people.relatives.linksAnew')}
                  </span>
                )}
              </li>
            ))}
            {preview.siblingsElsewhere.map((one) => (
              <li key={one.branchName} className="text-muted-foreground">
                {t('people.relatives.siblingsElsewhere', {
                  count: one.count,
                  branch: one.branchName,
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
      {split.length > 0 && (
        <p role="status" className="text-sm">
          {t('people.relatives.splitWarning', { names: split.join(', ') })}
        </p>
      )}
    </>
  );
}
