import type { FamilySwitch } from '@sodiq/shared';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { PageHeader } from '@/components/page-header';
import { ErrorState, LoadingOutline } from '@/components/states';
import { Button, buttonVariants } from '@/components/ui/button';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import { formatMoment } from '@/lib/dates';
import { familySwitchKey, familySwitchQuery, switchToFamilyAccounts } from './family-switch-api';

/**
 * Task 11.34: the switch to family accounts, for the Super Admin (`edge/close-relatives`, last
 * row). A preview first: the families still split (which must be none), the accounts to be
 * switched off, signed in or not, and the students with relatives and no main contact; then one
 * confirm, made once for the whole school.
 */
export function FamilySwitchPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const ask = useConfirm();
  const preview = useQuery(familySwitchQuery());
  const [changed, setChanged] = useState(false);
  const key = useRef(crypto.randomUUID());

  const confirm = useMutation({
    mutationFn: (shown: FamilySwitch) => switchToFamilyAccounts(shown, key.current),
    onSuccess: (answer: FamilySwitch) => {
      key.current = crypto.randomUUID();
      setChanged(false);
      queryClient.setQueryData(familySwitchKey, answer);
    },
    onError: (error) => {
      key.current = crypto.randomUUID();
      if (error instanceof ApiFailure && error.code === 'family_switch_changed') {
        setChanged(true);
        void preview.refetch();
      }
    },
  });

  const header = (
    <PageHeader
      title={t('people.familySwitch.title')}
      breadcrumbs={[
        { label: t('home.title'), to: '/' },
        { label: t('people.title'), to: '/people' },
        { label: t('people.relatives.title'), to: '/people/parents' },
      ]}
    />
  );

  if (preview.isError) {
    return (
      <>
        {header}
        <div className={PANEL}>
          <ErrorState
            error={preview.error}
            onRetry={() => {
              void preview.refetch();
            }}
          />
        </div>
      </>
    );
  }
  if (preview.data === undefined) {
    return (
      <>
        {header}
        <div className={PANEL}>
          <LoadingOutline />
        </div>
      </>
    );
  }
  const shown = preview.data;

  if (shown.switched !== null) {
    return (
      <>
        {header}
        <div className={PANEL} data-switched="">
          <p>
            {t('people.familySwitch.switchedOn', {
              date: formatMoment(i18n.language, shown.switched.at),
              login: shown.switched.byLogin ?? '—',
            })}
          </p>
        </div>
      </>
    );
  }

  const start = async () => {
    const yes = await ask({
      title: t('people.familySwitch.confirmTitle', { count: shown.accounts.length }),
      text: t('people.familySwitch.confirmText'),
      action: t('people.familySwitch.confirm'),
    });
    if (yes) {
      confirm.mutate(shown);
    }
  };

  return (
    <>
      {header}
      <div className="grid gap-4">
        <div className={PANEL}>
          <p>{t('people.familySwitch.intro')}</p>
        </div>
        <section className={PANEL} data-split={shown.splitFamilies}>
          <h2 className={SECTION_TITLE}>{t('people.familySwitch.splitTitle')}</h2>
          {shown.splitFamilies === 0 ? (
            <p>{t('people.familySwitch.noneSplit')}</p>
          ) : (
            <>
              <p>{t('people.familySwitch.split', { count: shown.splitFamilies })}</p>
              <Link
                to="/people/parents/families"
                className={buttonVariants({ variant: 'secondary' })}
              >
                {t('people.families.link')}
              </Link>
            </>
          )}
        </section>
        <section className={PANEL}>
          <h2 className={SECTION_TITLE}>
            {t('people.familySwitch.accountsTitle', { count: shown.accounts.length })}
          </h2>
          {shown.accounts.length === 0 ? (
            <p>{t('people.familySwitch.noAccounts')}</p>
          ) : (
            <ul className="grid gap-1">
              {shown.accounts.map((account) => (
                <li key={account.accountId} data-account={account.accountId}>
                  <span className="font-semibold">{account.relativeName}</span>
                  <span className="text-muted-foreground">
                    {' · '}
                    {account.login}
                    {' · '}
                    {account.ownPassword
                      ? t('people.familySwitch.signedIn')
                      : t('people.familySwitch.notSignedIn')}
                    {account.openChats > 0 && (
                      <>
                        {' · '}
                        {t('people.familySwitch.chats', { count: account.openChats })}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        {shown.noMainContact.length > 0 && (
          <section className={PANEL}>
            <h2 className={SECTION_TITLE}>
              {t('people.familySwitch.noMainTitle', { count: shown.noMainContact.length })}
            </h2>
            <p className="mb-2 text-muted-foreground">{t('people.familySwitch.noMainText')}</p>
            <ul className="grid gap-1">
              {shown.noMainContact.map((student, index) => (
                <li key={`${student.lastName}-${student.firstName}-${String(index)}`}>
                  {[student.lastName, student.firstName].join(' ')}
                  <span className="text-muted-foreground">
                    {' · '}
                    {[student.className, student.branchName]
                      .filter((part) => part !== null)
                      .join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {changed && <p role="status">{t('people.familySwitch.changed')}</p>}
        {confirm.isError && !changed && <FailureAlert error={confirm.error} />}
        <div>
          <Button
            disabled={shown.splitFamilies > 0 || confirm.isPending}
            onClick={() => {
              void start();
            }}
          >
            {t('people.familySwitch.confirm')}
          </Button>
        </div>
      </div>
    </>
  );
}
