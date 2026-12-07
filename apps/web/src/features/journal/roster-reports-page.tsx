import { PERMISSIONS, permits, type RosterReport } from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ListPage } from '@/components/list/list-page';
import { type Column, type Filter, type ListSearch } from '@/components/list/list-state';
import { PanelActions } from '@/components/list/panel-actions';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { formatMoment, schoolDateText } from '@/lib/dates';
import { clockText } from '@/features/results/report-parts';
import { languageOf } from './class-attendance-card';
import { useView } from '@/features/access/use-view';
import { invalidateRoster, markRosterReport, rosterReportsQuery } from './roster-reports-api';

type State = 'open' | 'handled';

const stateOf = (row: RosterReport): State => (row.handledAt === null ? 'open' : 'handled');

const LINK = 'font-semibold text-link underline-offset-4 hover:underline';

/**
 * The Roster reports page (task 11.56; `05`, Roster reports: "Newest first, the open ones first,
 * with a filter for open and handled. Each row shows the student, the class or group, the
 * subject, the lesson's date, who sent it, when, and the message"). The server answers the reports
 * of the reader's scope (the branch, or the Head Teacher's own subjects) in that order.
 */
export function RosterReportsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const search = useSearch({ from: '/app/groups/roster-reports' });
  const { branchId } = useView();
  const reports = useQuery(rosterReportsQuery(branchId, null));
  const language = languageOf(i18n.language);

  const columns = useMemo((): Column<RosterReport>[] => {
    const studentOf = (row: RosterReport) =>
      row.student.name ?? t('journal.rosterReports.studentElsewhere');
    const subjectOf = (row: RosterReport) => row.subject.names[language];
    const messageOf = (row: RosterReport) => row.message ?? '';
    return [
      {
        key: 'student',
        header: t('journal.rosterReports.fields.student'),
        cell: studentOf,
        sortValue: studentOf,
        searchText: (row) => `${studentOf(row)} ${row.student.uid ?? ''}`,
        opens: true,
      },
      {
        key: 'unit',
        header: t('journal.rosterReports.unit'),
        cell: (row) => row.unit.name,
        sortValue: (row) => row.unit.name,
        searchText: (row) => row.unit.name,
      },
      {
        key: 'subject',
        header: t('journal.rosterReports.subject'),
        cell: subjectOf,
        sortValue: subjectOf,
        searchText: subjectOf,
      },
      {
        key: 'lesson',
        header: t('journal.rosterReports.lessonDate'),
        cell: (row) => schoolDateText(row.lesson.date, i18n.language),
        sortValue: (row) => row.lesson.date,
      },
      {
        key: 'sender',
        header: t('journal.rosterReports.sentBy'),
        cell: (row) => row.sentBy.name,
        sortValue: (row) => row.sentBy.name,
        searchText: (row) => row.sentBy.name,
      },
      {
        key: 'sent',
        header: t('journal.rosterReports.sentAt'),
        cell: (row) => formatMoment(i18n.language, row.sentAt),
        sortValue: (row) => row.sentAt,
      },
      {
        key: 'message',
        header: t('journal.rosterReports.fields.message'),
        cell: (row) => <span className="line-clamp-2 max-w-prose">{messageOf(row)}</span>,
        searchText: messageOf,
      },
      {
        key: 'state',
        header: t('journal.rosterReports.state'),
        cell: (row) => t(`journal.rosterReports.state_${stateOf(row)}`),
        sortValue: stateOf,
      },
    ];
  }, [t, i18n.language, language]);

  const filters = useMemo(
    (): Filter<RosterReport>[] => [
      {
        key: 'state',
        label: t('journal.rosterReports.state'),
        options: (['open', 'handled'] as const).map((state) => ({
          value: state,
          label: t(`journal.rosterReports.state_${state}`),
        })),
        matches: (row, value) => stateOf(row) === value,
      },
    ],
    [t],
  );

  const open = (next: ListSearch, how: 'push' | 'replace'): void => {
    void navigate({
      to: '/groups/roster-reports',
      search: next,
      replace: how === 'replace',
      resetScroll: false,
    });
  };

  return (
    <>
      <PageHeader
        title={t('journal.rosterReports.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('classes.title'), to: '/classes' },
        ]}
      />
      <ListPage
        listId="roster-reports"
        caption={t('journal.rosterReports.caption')}
        rows={reports.data}
        error={reports.error ?? undefined}
        onRetry={() => {
          void reports.refetch();
        }}
        rowId={(row) => row.id}
        rowName={(row) =>
          t('journal.rosterReports.rowName', {
            name: row.student.name ?? t('journal.rosterReports.studentElsewhere'),
            moment: formatMoment(i18n.language, row.sentAt),
          })
        }
        columns={columns}
        filters={filters}
        search={search}
        onSearchChange={open}
        empty={{
          title: t('journal.rosterReports.emptyTitle'),
          text: t('journal.rosterReports.empty'),
        }}
        panel={(row) => <RosterReportPanel key={row.id} report={row} />}
      />
    </>
  );
}

/** One report: every field, the links to the student and the class or group set, the mark. */
function RosterReportPanel({ report }: { report: RosterReport }) {
  const { t, i18n } = useTranslation();
  const { role } = useView();
  const queryClient = useQueryClient();
  const handled = report.handledAt !== null;
  const mark = useMutation({
    mutationFn: () => markRosterReport(report.id, !handled),
    onSuccess: async () => {
      await invalidateRoster(queryClient);
    },
  });
  const language = languageOf(i18n.language);
  // A link only where the role opens the page it leads to (the server decides all the same).
  const may = (area: 'students' | 'classes' | 'groups') =>
    role !== null && permits(PERMISSIONS, role, area, 'view');
  const unitArea = report.unit.kind === 'class' ? 'classes' : 'groups';
  return (
    <div className="grid gap-4">
      <PanelActions
        primary={
          <Button
            disabled={mark.isPending}
            data-roster-mark={handled ? 'new' : 'handled'}
            onClick={() => {
              mark.mutate();
            }}
          >
            {handled ? t('journal.rosterReports.markNew') : t('journal.rosterReports.markHandled')}
          </Button>
        }
        error={mark.error}
      />
      {report.message !== null && (
        <p className="max-w-prose whitespace-pre-wrap break-words">{report.message}</p>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="font-semibold">{t('journal.rosterReports.fields.student')}</dt>
        <dd>
          {report.student.name === null ? (
            // Now in another branch: the record does not open from this one.
            t('journal.rosterReports.studentElsewhere')
          ) : may('students') ? (
            <Link
              to="/people/students"
              search={{ open: report.student.id }}
              className={LINK}
              data-roster-student={report.student.id}
            >
              {report.student.name}
            </Link>
          ) : (
            report.student.name
          )}
        </dd>
        <dt className="font-semibold">{t(`journal.rosterReports.unit_${report.unit.kind}`)}</dt>
        <dd>
          {!may(unitArea) ? (
            report.unit.name
          ) : report.unit.kind === 'class' ? (
            <Link
              to="/classes"
              search={{ open: report.unit.id }}
              className={LINK}
              data-roster-unit={report.unit.id}
            >
              {report.unit.name}
            </Link>
          ) : (
            <Link
              to="/groups/sets/$groupId"
              params={{ groupId: report.unit.id }}
              className={LINK}
              data-roster-unit={report.unit.id}
            >
              {report.unit.name}
            </Link>
          )}
        </dd>
        <dt className="font-semibold">{t('journal.rosterReports.subject')}</dt>
        <dd>{report.subject.names[language]}</dd>
        <dt className="font-semibold">{t('journal.rosterReports.fields.lesson')}</dt>
        <dd>
          {t('journal.rosterReports.lessonAt', {
            date: schoolDateText(report.lesson.date, i18n.language),
            time: clockText(report.lesson.start),
          })}
        </dd>
        <dt className="font-semibold">{t('journal.rosterReports.sentBy')}</dt>
        <dd>{report.sentBy.name}</dd>
        <dt className="font-semibold">{t('journal.rosterReports.sentAt')}</dt>
        <dd>{formatMoment(i18n.language, report.sentAt)}</dd>
        <dt className="font-semibold">{t('journal.rosterReports.state')}</dt>
        <dd>
          {report.handledAt === null || report.handledBy === null
            ? t('journal.rosterReports.state_open')
            : t('journal.rosterReports.handledBy', {
                name: report.handledBy.name ?? report.handledBy.login ?? t('audit.unnamed'),
                moment: formatMoment(i18n.language, report.handledAt),
              })}
        </dd>
      </dl>
    </div>
  );
}
