import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from 'cn';
import { ErrorState, LoadingOutline } from '@/components/states';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import { studentNoClassQuery } from '@/features/people/people-api';
import { useView } from './use-view';
import { SchoolIcon } from '@/components/icons';
import { PageLink } from '@/components/page-links';

/**
 * The "No class" counter of the Academic Vice Principal's home page
 * (`edge/students-classes-groups`: "An active student with no class ...
 * appear with class \"—\", under a \"No class\" filter and in a counter on the
 * Academic Vice Principal's home page"; task 2.4b-2, decision 9). Hidden at
 * 0; the link opens the list with the "No class" and "Active" filters, so the
 * rows shown are the ones counted.
 */
export function NoClassTile() {
  const { t, i18n } = useTranslation();
  const number = useMemo(() => new Intl.NumberFormat(i18n.language), [i18n.language]);
  const { branchId } = useView();
  const noClass = useQuery(studentNoClassQuery(branchId));
  if (noClass.isError) {
    return (
      <div className={PANEL}>
        <ErrorState
          error={noClass.error}
          onRetry={() => {
            void noClass.refetch();
          }}
        />
      </div>
    );
  }
  if (noClass.data === undefined) {
    return (
      <div className={PANEL}>
        <LoadingOutline lines={1} />
      </div>
    );
  }
  if (noClass.data.count === 0) {
    return null;
  }
  return (
    <section
      aria-label={t('home.noClass.title')}
      className={cn(PANEL, 'grid max-w-sm gap-1')}
      data-tile="no-class"
    >
      <h2 className={SECTION_TITLE}>{t('home.noClass.title')}</h2>
      {/* The Page title style of docs/design-system.md, with tabular figures. */}
      <p className="text-[1.75rem]/[2.125rem] font-bold tracking-[-0.01em] tabular-nums" data-count>
        {number.format(noClass.data.count)}
      </p>
      <PageLink
        to="/people/students"
        search={{ f: { class: 'none', status: 'active' } }}
        icon={SchoolIcon}
        className="mt-2"
      >
        {t('home.noClass.link')}
      </PageLink>
    </section>
  );
}
