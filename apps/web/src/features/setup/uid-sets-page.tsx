import { uidSetListSchema } from '@sodiq/shared';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { answerOf } from '@/api/failure';
import { ErrorIcon, WarningIcon } from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { ErrorState, LoadingOutline } from '@/components/states';
import { PANEL } from '@/components/ui/control';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

/** The table of the UID sets, school-wide (task 11.10; `04`, UID sets, The table). */
export const uidSetsQuery = () =>
  queryOptions({
    queryKey: ['setup', 'uidSets'],
    queryFn: async () => uidSetListSchema.parse(await answerOf(api.GET('/api/setup/uid-sets'))),
  });

/**
 * UID sets (`04`, UID sets, The table: "The Super Admin sees the table: each grade's set, the
 * last number given and the numbers left. When a set has fewer than 50 numbers left ... the
 * table marks it."). Read only: the sets change only by a change of the spec. A set under 50 is
 * marked in words with the warning colour and icon, a full one with the danger colour and icon
 * (`docs/design-system.md`: status in plain words, with an icon where it helps).
 */
export function UidSetsPage() {
  const { t, i18n } = useTranslation();
  const list = useQuery(uidSetsQuery());
  const number = new Intl.NumberFormat(i18n.language);

  let body;
  if (list.isError) {
    body = (
      <ErrorState
        error={list.error}
        onRetry={() => {
          void list.refetch();
        }}
      />
    );
  } else if (list.data === undefined) {
    body = <LoadingOutline lines={6} />;
  } else {
    body = (
      <div className={`min-w-0 ${PANEL}`}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('setup.uidSets.grade')}</TableHead>
              <TableHead>{t('setup.uidSets.set')}</TableHead>
              <TableHead>{t('setup.uidSets.lastGiven')}</TableHead>
              <TableHead className="text-right">{t('setup.uidSets.left')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.data.sets.map((set) => (
              <TableRow key={set.grade} data-grade={set.grade}>
                <TableCell className="tabular-nums">{set.grade}</TableCell>
                <TableCell className="tabular-nums">{set.set}</TableCell>
                <TableCell className="tabular-nums">
                  {set.lastGiven ?? (
                    <span className="text-muted-foreground">{t('setup.uidSets.none')}</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <span className="inline-flex flex-wrap items-center justify-end gap-2">
                    {set.full ? (
                      <span className="inline-flex items-center gap-1 text-destructive">
                        <ErrorIcon aria-hidden className="size-4" />
                        {t('setup.uidSets.full')}
                      </span>
                    ) : set.low ? (
                      <span className="inline-flex items-center gap-1 text-warning">
                        <WarningIcon aria-hidden className="size-4" />
                        {t('setup.uidSets.low')}
                      </span>
                    ) : null}
                    <span>{number.format(set.left)}</span>
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={t('setup.uidSets.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('setup.title'), to: '/setup' },
        ]}
      />
      <div className="grid max-w-3xl gap-6">{body}</div>
    </>
  );
}
