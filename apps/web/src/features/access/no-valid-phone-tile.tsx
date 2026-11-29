import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from 'cn';
import { ErrorState, LoadingOutline } from '@/components/states';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import { relativeNoValidPhoneQuery } from '@/features/people/people-api';
import { useView } from './use-view';
import { PhoneDisabledIcon } from '@/components/icons';
import { PageLink } from '@/components/page-links';

/**
 * The parents with "no valid phone" on the Academic Vice Principal's home page
 * (`edge/close-relatives`, row 2: "listed for the Academic Vice Principal
 * while a linked student is active"; task 2.5b-1, decision 3), as the "No
 * class" counter. Hidden at 0; the link opens the Parents list with the same
 * filter, so the rows shown are the ones counted.
 */
export function NoValidPhoneTile() {
  const { t, i18n } = useTranslation();
  const number = useMemo(() => new Intl.NumberFormat(i18n.language), [i18n.language]);
  const { branchId } = useView();
  const counted = useQuery(relativeNoValidPhoneQuery(branchId));
  if (counted.isError) {
    return (
      <div className={PANEL}>
        <ErrorState
          error={counted.error}
          onRetry={() => {
            void counted.refetch();
          }}
        />
      </div>
    );
  }
  if (counted.data === undefined) {
    return (
      <div className={PANEL}>
        <LoadingOutline lines={1} />
      </div>
    );
  }
  if (counted.data.count === 0) {
    return null;
  }
  return (
    <section
      aria-label={t('home.noValidPhone.title')}
      className={cn(PANEL, 'grid max-w-sm gap-1')}
      data-tile="no-valid-phone"
    >
      <h2 className={SECTION_TITLE}>{t('home.noValidPhone.title')}</h2>
      {/* The Page title style of docs/design-system.md, with tabular figures. */}
      <p className="text-[1.75rem]/[2.125rem] font-bold tracking-[-0.01em] tabular-nums" data-count>
        {number.format(counted.data.count)}
      </p>
      <PageLink
        to="/people/parents"
        search={{ f: { phone: 'no_valid_phone' } }}
        icon={PhoneDisabledIcon}
        className="mt-2"
      >
        {t('home.noValidPhone.link')}
      </PageLink>
    </section>
  );
}
