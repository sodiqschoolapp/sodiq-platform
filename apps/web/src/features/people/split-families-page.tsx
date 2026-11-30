import type { SplitFamilies, SplitFamily } from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CHECKBOX, CHECKBOX_TARGET, PANEL, SECTION_TITLE } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { confirmFamilies, familiesKey, familiesQuery, type FamilyChoice } from './families-api';

/** The key of a family on the page: the sorted ids of the children the reader sees. */
const familyKey = (family: SplitFamily): string =>
  family.students
    .map((child) => child.id)
    .sort()
    .join(',');

/**
 * Task 11.33: brothers and sisters under one responsible relative
 * (`edge/close-relatives`, "Brothers and sisters have different responsible
 * relatives"). Every family whose main contacts differ, with the relatives
 * linked to every child and the proposed one chosen; another may be chosen.
 * The server says whether the reader confirms them all at once (the Super
 * Admin) or one at a time, and which family the reader may confirm.
 */
export function SplitFamiliesPage() {
  const { t } = useTranslation();
  const { branchId } = useView();
  const queryClient = useQueryClient();
  const ask = useConfirm();
  const families = useQuery(familiesQuery(branchId));
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [changed, setChanged] = useState(false);
  const key = useRef(crypto.randomUUID());

  const choiceOf = (family: SplitFamily): string | null => {
    const picked = chosen[familyKey(family)];
    // A choice no longer offered falls back to the proposal.
    return picked !== undefined && family.relatives.some((one) => one.id === picked && one.common)
      ? picked
      : family.proposedRelativeId;
  };

  const confirm = useMutation({
    mutationFn: (choices: FamilyChoice[]) => confirmFamilies(choices, key.current),
    onSuccess: (answer: SplitFamilies) => {
      key.current = crypto.randomUUID();
      setChanged(false);
      queryClient.setQueryData(familiesKey(branchId), answer);
      void queryClient.invalidateQueries({ queryKey: familiesKey(branchId) });
    },
    onError: (error) => {
      key.current = crypto.randomUUID();
      if (error instanceof ApiFailure && error.code === 'families_changed') {
        setChanged(true);
        void families.refetch();
      }
    },
  });

  const choicesOf = (list: readonly SplitFamily[]): FamilyChoice[] =>
    list.flatMap((family) => {
      const relativeId = choiceOf(family);
      return relativeId === null
        ? []
        : [{ studentIds: family.students.map((child) => child.id), relativeId }];
    });

  const childName = (child: SplitFamily['students'][number]) =>
    `${child.lastName} ${child.firstName}`;

  async function confirmAll(list: readonly SplitFamily[]) {
    const ok = await ask({
      title: t('people.families.confirmAllTitle', { count: list.length }),
      text: t('people.families.confirmText'),
      names: list.map((family) => family.students.map(childName).join(', ')),
      action: t('people.families.confirmAll'),
    });
    if (ok) confirm.mutate(choicesOf(list));
  }

  async function confirmOne(family: SplitFamily) {
    const relative = family.relatives.find((one) => one.id === choiceOf(family));
    const ok = await ask({
      title: t('people.families.confirmOneTitle', { name: relative?.fullName ?? '' }),
      text: t('people.families.confirmText'),
      names: family.students.map(childName),
      action: t('people.families.confirm'),
    });
    if (ok) confirm.mutate(choicesOf([family]));
  }

  const header = (
    <PageHeader
      title={t('people.families.title')}
      breadcrumbs={[
        { label: t('home.title'), to: '/' },
        { label: t('people.title'), to: '/people' },
        { label: t('people.relatives.title'), to: '/people/parents' },
      ]}
    />
  );

  if (families.isError) {
    return (
      <>
        {header}
        <div className={PANEL}>
          <ErrorState
            error={families.error}
            onRetry={() => {
              void families.refetch();
            }}
          />
        </div>
      </>
    );
  }
  if (families.data === undefined) {
    return (
      <>
        {header}
        <div className={PANEL}>
          <LoadingOutline />
        </div>
      </>
    );
  }
  const { families: fixable, apart, allAtOnce } = families.data;
  const confirmable = fixable.filter((family) => family.canConfirm);

  const familyPanel = (family: SplitFamily, withChoice: boolean) => {
    const name = `family-${familyKey(family)}`;
    const relativeName = (id: string) =>
      family.relatives.find((one) => one.id === id)?.fullName ?? t('people.families.otherRelative');
    return (
      <li key={familyKey(family)} className={PANEL} data-family={familyKey(family)}>
        <ul className="grid gap-1">
          {family.students.map((child) => (
            <li key={child.id} data-child={child.id}>
              <span className="font-semibold">{childName(child)}</span>
              <span className="text-muted-foreground">
                {' · '}
                {[child.className, child.branchName].filter((part) => part !== null).join(' · ')}
                {' · '}
                {t('people.families.responsibleNow', { name: relativeName(child.mainRelativeId) })}
              </span>
            </li>
          ))}
          {family.elsewhere.map((counted) => (
            <li key={counted.branchName} className="text-muted-foreground" data-elsewhere="">
              {t('people.families.elsewhere', { count: counted.count, branch: counted.branchName })}
            </li>
          ))}
        </ul>
        {withChoice ? (
          <fieldset className="mt-4 grid gap-2">
            <legend className="mb-1 text-sm font-semibold">
              {t('people.families.responsible')}
            </legend>
            {family.relatives
              .filter((one) => one.common)
              .map((relative) => (
                <label key={relative.id} className={CHECKBOX_TARGET}>
                  <input
                    type="radio"
                    name={name}
                    className={CHECKBOX}
                    value={relative.id}
                    disabled={!family.canConfirm || confirm.isPending}
                    checked={choiceOf(family) === relative.id}
                    onChange={() => {
                      setChosen((all) => ({ ...all, [familyKey(family)]: relative.id }));
                    }}
                  />
                  <span>
                    {relative.fullName}
                    <span className="text-muted-foreground">
                      {relative.ownPassword && (
                        <>
                          {' · '}
                          {t('people.families.signedIn')}
                        </>
                      )}
                      {relative.id === family.proposedRelativeId && (
                        <>
                          {' · '}
                          {t('people.families.proposed')}
                        </>
                      )}
                    </span>
                  </span>
                </label>
              ))}
          </fieldset>
        ) : (
          <ul className="mt-4 grid gap-1">
            {family.relatives.map((relative) => (
              <li key={relative.id}>{relative.fullName}</li>
            ))}
          </ul>
        )}
        {withChoice && !allAtOnce && family.canConfirm && (
          <div className="mt-4">
            <Button
              disabled={confirm.isPending}
              onClick={() => {
                void confirmOne(family);
              }}
            >
              {t('people.families.confirm')}
            </Button>
          </div>
        )}
        {withChoice && !family.canConfirm && (
          <p className="mt-4 text-sm text-muted-foreground">{t('people.families.forSuperAdmin')}</p>
        )}
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title={t('people.families.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('people.title'), to: '/people' },
          { label: t('people.relatives.title'), to: '/people/parents' },
        ]}
        actions={
          allAtOnce && confirmable.length > 0 ? (
            <Button
              disabled={confirm.isPending}
              onClick={() => {
                void confirmAll(confirmable);
              }}
            >
              {t('people.families.confirmAll')}
            </Button>
          ) : undefined
        }
      />
      {changed && (
        <p role="status" className="mb-4 text-sm">
          {t('errors.families_changed')}
        </p>
      )}
      {confirm.isError && !changed && <FailureAlert error={confirm.error} />}
      {fixable.length === 0 && apart.length === 0 ? (
        <div className={PANEL}>
          <EmptyState title={t('people.families.emptyTitle')} text={t('people.families.empty')} />
        </div>
      ) : (
        <div className="grid gap-6">
          {fixable.length > 0 && (
            <section aria-labelledby="families-fixable" className="grid gap-3">
              <h2 id="families-fixable" className={SECTION_TITLE}>
                {t('people.families.fixable', { count: fixable.length })}
              </h2>
              <ul className="grid gap-3">{fixable.map((family) => familyPanel(family, true))}</ul>
            </section>
          )}
          {apart.length > 0 && (
            <section aria-labelledby="families-apart" className="grid gap-3">
              <h2 id="families-apart" className={SECTION_TITLE}>
                {t('people.families.apart', { count: apart.length })}
              </h2>
              <p className="text-sm text-muted-foreground">{t('people.families.apartText')}</p>
              <ul className="grid gap-3">{apart.map((family) => familyPanel(family, false))}</ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}
