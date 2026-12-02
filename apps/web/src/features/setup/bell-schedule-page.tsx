import {
  bellScheduleAnswerSchema,
  bellScheduleRecordSchema,
  bellSoatsOf,
  PERMISSIONS,
  permits,
  timeText,
  type BellScheduleAnswer,
  type BellScheduleVersion,
  type Weekday,
} from '@sodiq/shared';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';
import { DateField, TextAreaField } from '@/components/field';
import { RecordForm } from '@/components/form/record-form';
import { useRecordForm } from '@/components/form/use-record-form';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingOutline } from '@/components/states';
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

export const bellScheduleQuery = (branchId: string | null) =>
  queryOptions({
    queryKey: ['setup', 'bellSchedule', branchId],
    queryFn: async () =>
      bellScheduleAnswerSchema.parse(
        await answerOf(
          api.GET('/api/setup/bell-schedule', { params: { header: branchHeader(), query: {} } }),
        ),
      ),
    enabled: branchId !== null,
  });

const timesOf = (version: BellScheduleVersion) =>
  version.soats.map((soat) => `${timeText(soat.start)}–${timeText(soat.end)}`).join('\n');

/** The date after `today`: a version starts tomorrow at the earliest. */
function dayAfter(today: string): string {
  const next = new Date(`${today}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/** A new version from a date: the soats one a line, "09:00–09:40". */
function VersionForm({ answer }: { answer: BellScheduleAnswer }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { branchId } = useView();
  const save = useMutation({
    mutationFn: (record: { from: string; soats: string }) =>
      answerOf(
        api.POST('/api/setup/bell-schedule/versions', {
          params: { header: branchHeader() },
          body: { from: record.from, soats: bellSoatsOf(record.soats) ?? [] },
        }),
      ),
    onSuccess: (saved) => {
      queryClient.setQueryData(
        bellScheduleQuery(branchId).queryKey,
        bellScheduleAnswerSchema.parse(saved),
      );
    },
  });
  const last = answer.versions.filter((one) => !one.withdrawn).at(-1);
  const form = useRecordForm({
    schema: bellScheduleRecordSchema,
    initial: {
      from: dayAfter(answer.today),
      soats: last === undefined ? '' : timesOf(last),
    },
    save: async (record) => {
      await save.mutateAsync(record);
    },
  });
  return (
    <RecordForm form={form} label={t('setup.bellSchedule.newVersion')}>
      <DateField label={t('setup.bellSchedule.from')} {...form.bind('from')} />
      <TextAreaField
        label={t('setup.bellSchedule.soats')}
        note={t('setup.bellSchedule.soatsNote')}
        rows={10}
        {...form.bind('soats')}
      />
    </RecordForm>
  );
}

/**
 * The bell schedule of the branch (docs/spec/03-school-setup.md, Bell schedule; task 11.41): the
 * soats in force with their times, the versions, a new version from a date for the Academic Vice
 * Principal and the Super Admin, and the lists of the templates and lessons whose start falls in
 * no soat or shares one, "so they are fixed".
 */
export function BellSchedulePage() {
  const { t, i18n } = useTranslation();
  const { role, branchId } = useView();
  const canSave = role !== null && permits(PERMISSIONS, role, 'bell_schedules', 'create');
  const read = useQuery(bellScheduleQuery(branchId));
  const date = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(`${value}T00:00:00Z`),
    );
  const weekday = (day: Weekday) => t(`dates.weekdays.${String(day)}` as 'dates.weekdays.1');
  const starts = (list: readonly number[]) => list.map(timeText).join(', ');

  let body;
  if (branchId === null) {
    body = <EmptyState text={t('setup.bellSchedule.noBranch')} />;
  } else if (read.isError) {
    body = (
      <ErrorState
        error={read.error}
        onRetry={() => {
          void read.refetch();
        }}
      />
    );
  } else if (read.data === undefined) {
    body = <LoadingOutline lines={4} />;
  } else {
    const answer = read.data;
    const problem = (kind: 'outside' | 'shared', soat: number | null) =>
      kind === 'outside'
        ? t('setup.bellSchedule.outside')
        : t('setup.bellSchedule.shared', { soat: soat ?? 0 });
    body = (
      <>
        <section aria-labelledby="bells-now" className={`grid gap-3 ${PANEL}`}>
          <h2 id="bells-now" className={SECTION_TITLE}>
            {t('setup.bellSchedule.inForce')}
          </h2>
          {answer.inForce === null ? (
            <EmptyState text={t('setup.bellSchedule.none')} />
          ) : (
            <div className="min-w-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('setup.bellSchedule.soat')}</TableHead>
                    <TableHead>{t('setup.bellSchedule.time')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {answer.inForce.soats.map((soat) => (
                    <TableRow key={soat.number}>
                      <TableCell>
                        {t('timetable.views.lessonNumber', { number: soat.number })}
                      </TableCell>
                      <TableCell>
                        {timeText(soat.start)}–{timeText(soat.end)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        {answer.inForce !== null && (
          <section aria-labelledby="bells-problems" className={`grid gap-3 ${PANEL}`}>
            <h2 id="bells-problems" className={SECTION_TITLE}>
              {t('setup.bellSchedule.problems')}
            </h2>
            {answer.templates.length === 0 && answer.lessons.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('setup.bellSchedule.allMatched')}</p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {answer.templates.map((one, index) => (
                  <li key={`t-${String(index)}`} data-problem="template">
                    {t('setup.bellSchedule.templateLine', {
                      template: one.template.name,
                      where:
                        one.dates === null
                          ? [
                              one.weekdays.map(weekday).join(', '),
                              t('setup.bellSchedule.grades', {
                                grades: one.grades.join(', '),
                              }),
                            ].join(' · ')
                          : `${date(one.dates.from)}–${date(one.dates.to)}`,
                      problem: problem(one.kind, one.soat),
                      starts: starts(one.starts),
                    })}
                  </li>
                ))}
                {answer.lessons.map((one, index) => (
                  <li key={`l-${String(index)}`} data-problem="lesson">
                    {t('setup.bellSchedule.lessonLine', {
                      date: date(one.date),
                      unit: one.unit,
                      problem: problem(one.kind, one.soat),
                      starts: starts(one.starts),
                    })}
                  </li>
                ))}
                {answer.lessonCount > answer.lessons.length && (
                  <li className="text-muted-foreground">
                    {t('setup.bellSchedule.more', {
                      count: answer.lessonCount - answer.lessons.length,
                    })}
                  </li>
                )}
              </ul>
            )}
          </section>
        )}

        {canSave && (
          <section aria-labelledby="bells-new" className={`grid gap-3 ${PANEL}`}>
            <h2 id="bells-new" className={SECTION_TITLE}>
              {t('setup.bellSchedule.newVersion')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('setup.bellSchedule.newVersionNote')}
            </p>
            <VersionForm key={answer.versions.length} answer={answer} />
          </section>
        )}

        {answer.versions.length > 0 && (
          <section aria-labelledby="bells-versions" className={`grid gap-3 ${PANEL}`}>
            <h2 id="bells-versions" className={SECTION_TITLE}>
              {t('setup.bellSchedule.versions')}
            </h2>
            <div className="min-w-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('setup.bellSchedule.validFrom')}</TableHead>
                    <TableHead>{t('setup.bellSchedule.validUntil')}</TableHead>
                    <TableHead>{t('setup.bellSchedule.soats')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...answer.versions].reverse().map((version) => (
                    <TableRow key={version.id}>
                      <TableCell>{date(version.validFrom)}</TableCell>
                      <TableCell>
                        {version.withdrawn
                          ? t('setup.bellSchedule.withdrawn')
                          : version.validUntil === null
                            ? t('setup.bellSchedule.open')
                            : date(version.validUntil)}
                      </TableCell>
                      <TableCell>
                        {t('setup.bellSchedule.soatCount', { count: version.soats.length })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </section>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('setup.bellSchedule.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('setup.title'), to: '/setup' },
        ]}
      />
      <div className="grid max-w-3xl gap-6">{body}</div>
    </>
  );
}
