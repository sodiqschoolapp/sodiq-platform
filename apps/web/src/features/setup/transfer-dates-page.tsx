import {
  transferDateCreateSchema,
  transferDateListSchema,
  transferDateSchema,
  type TransferDate,
  type TransferDateCreate,
} from '@sodiq/shared';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, branchHeader } from '@/api/client';
import { answerOf, ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { DateField } from '@/components/field';
import { RecordForm } from '@/components/form/record-form';
import { useRecordForm } from '@/components/form/use-record-form';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useView } from '@/features/access/use-view';
import { schoolDateText } from '@/lib/dates';

/** The transfer dates of the branch's current year (task 11.62). */
export const transferDatesQuery = (branchId: string | null) =>
  queryOptions({
    queryKey: ['setup', 'transferDates', branchId],
    queryFn: async () =>
      transferDateListSchema.parse(
        await answerOf(
          api.GET('/api/setup/transfer-dates', { params: { header: branchHeader() } }),
        ),
      ),
    enabled: branchId !== null,
  });

/** "Add the date", for the Super Admin and the Academic Vice Principal. */
function AddDateForm({ academicYearId, today }: { academicYearId: string; today: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { branchId } = useView();
  const form = useRecordForm<'date', TransferDateCreate>({
    schema: transferDateCreateSchema,
    initial: { date: today },
    read: (typed) => ({ academicYearId, date: typed.date }),
    save: async (input) => {
      transferDateSchema.parse(
        await answerOf(
          api.POST('/api/setup/transfer-dates', {
            params: { header: branchHeader() },
            body: input,
          }),
        ),
      );
      await queryClient.invalidateQueries({ queryKey: transferDatesQuery(branchId).queryKey });
    },
  });
  return (
    <section className={`grid gap-3 ${PANEL}`}>
      <h2 className={SECTION_TITLE}>{t('setup.transferDates.addTitle')}</h2>
      <RecordForm form={form} label={t('setup.transferDates.addTitle')}>
        <DateField label={t('setup.transferDates.date')} {...form.bind('date')} />
      </RecordForm>
    </section>
  );
}

/** The moves a removal was refused for (`03`: "the refusal lists those moves"). */
function HeldMoves({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!(error instanceof ApiFailure) || error.code !== 'transfer_date_has_moves') {
    return <FailureAlert error={error} />;
  }
  const moves = (error.details ?? []).flatMap((detail) =>
    detail.transferMove === undefined ? [] : [detail.transferMove],
  );
  return (
    <div role="alert" className="grid gap-1 text-sm text-destructive">
      <p>{t('setup.transferDates.hasMoves')}</p>
      <ul className="list-disc ps-5">
        {moves.map((move) => (
          <li key={move.studentId}>
            {t('setup.transferDates.moveLine', { student: move.studentName, class: move.toClass })}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Transfer dates (docs/spec/03-school-setup.md, Transfer dates; task 11.62): the dates of the
 * branch's current year on which the Head Tutor moves students between classes. Added and
 * removed by the Super Admin and the Academic Vice Principal, read by the Head Tutor; the server
 * says who may change them (`canEdit`).
 */
export function TransferDatesPage() {
  const { t, i18n } = useTranslation();
  const { branchId } = useView();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const list = useQuery(transferDatesQuery(branchId));
  const remove = useMutation({
    mutationFn: async (date: TransferDate) => {
      const go = await confirm({
        title: t('setup.transferDates.removeTitle'),
        text: t('setup.transferDates.removeText'),
        names: [schoolDateText(date.date, i18n.language)],
        action: t('setup.transferDates.remove'),
      });
      if (!go) {
        return null;
      }
      return transferDateListSchema.parse(
        await answerOf(
          api.POST('/api/setup/transfer-dates/{id}/remove', {
            params: { header: branchHeader(), path: { id: date.id } },
            body: {},
          }),
        ),
      );
    },
    onSuccess: (answer) => {
      if (answer !== null) {
        queryClient.setQueryData(transferDatesQuery(branchId).queryKey, answer);
      }
    },
  });

  let body;
  if (branchId === null) {
    body = <EmptyState text={t('setup.transferDates.none')} />;
  } else if (list.isError) {
    body = (
      <ErrorState
        error={list.error}
        onRetry={() => {
          void list.refetch();
        }}
      />
    );
  } else if (list.data === undefined) {
    body = <LoadingOutline lines={3} />;
  } else if (list.data.academicYearId === null) {
    body = <EmptyState text={t('setup.transferDates.noYear')} />;
  } else {
    const data = list.data;
    const canEdit = data.canEdit;
    body = (
      <>
        {canEdit && data.academicYearId !== null && (
          <AddDateForm academicYearId={data.academicYearId} today={data.today} />
        )}
        {remove.error !== null && <HeldMoves error={remove.error} />}
        {data.dates.length === 0 ? (
          <EmptyState text={t('setup.transferDates.empty')} />
        ) : (
          <div className={`min-w-0 ${PANEL}`}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('setup.transferDates.date')}</TableHead>
                  <TableHead>{t('setup.transferDates.moves')}</TableHead>
                  <TableHead>{t('setup.transferDates.addedBy')}</TableHead>
                  {canEdit && <TableHead aria-label={t('setup.transferDates.remove')} />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.dates.map((date) => (
                  <TableRow key={date.id}>
                    <TableCell>{schoolDateText(date.date, i18n.language)}</TableCell>
                    <TableCell>
                      {new Intl.NumberFormat(i18n.language).format(date.scheduledMoves)}
                    </TableCell>
                    <TableCell>{date.addedBy?.name ?? ''}</TableCell>
                    {canEdit && (
                      <TableCell>
                        <Button
                          variant="secondary"
                          disabled={remove.isPending}
                          onClick={() => {
                            remove.mutate(date);
                          }}
                        >
                          {t('setup.transferDates.remove')}
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('setup.transferDates.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('setup.title'), to: '/setup' },
        ]}
      />
      <div className="grid max-w-3xl gap-6">{body}</div>
    </>
  );
}
