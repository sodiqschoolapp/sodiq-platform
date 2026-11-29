import type { LinkProps } from '@tanstack/react-router';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  EventAvailableIcon,
  QueryStatsIcon,
  RuleIcon,
  TableChartIcon,
  WorkIcon,
} from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink, PageMenu, type PageIcon } from '@/components/page-links';
import { EmptyState } from '@/components/states';
import { useMayView } from '@/features/access/use-view';

/** The reports of `08`, Analytics in Release 1, each shown when the role views its area. */
const REPORTS: readonly {
  area: string;
  titleKey: ParseKeys;
  to: LinkProps['to'];
  icon: PageIcon;
}[] = [
  {
    area: 'attendance_report',
    titleKey: 'results.reports.links.attendance',
    to: '/results/attendance',
    icon: EventAvailableIcon,
  },
  {
    area: 'results_reports',
    titleKey: 'results.reports.links.table',
    to: '/results/table',
    icon: TableChartIcon,
  },
  {
    area: 'results_reports',
    titleKey: 'results.reports.links.mastery',
    to: '/results/mastery',
    icon: QueryStatsIcon,
  },
  {
    area: 'journal_discipline',
    titleKey: 'results.reports.links.discipline',
    to: '/journal/discipline',
    icon: RuleIcon,
  },
  {
    area: 'timetable_load',
    titleKey: 'results.reports.links.load',
    to: '/results/load',
    icon: WorkIcon,
  },
];

/** The areas of the reports: a role that views one of them has the Reports page. */
export const REPORT_AREAS: readonly string[] = [...new Set(REPORTS.map((one) => one.area))];

/** The areas of the reports the role in use views. */
function useReportAreas(): ReadonlySet<string> {
  const attendance = useMayView('attendance_report');
  const results = useMayView('results_reports');
  const discipline = useMayView('journal_discipline');
  const load = useMayView('timetable_load');
  const views = new Set<string>();
  if (attendance) views.add('attendance_report');
  if (results) views.add('results_reports');
  if (discipline) views.add('journal_discipline');
  if (load) views.add('timetable_load');
  return views;
}

/** Whether the role in use views any report. */
export function useMayReport(): boolean {
  return useReportAreas().size > 0;
}

/** A menu page (`.claude/rules/web.md`: a title and its links). */
export function ReportsPage(): React.JSX.Element {
  const { t } = useTranslation();
  const areas = useReportAreas();
  const shown = REPORTS.filter((report) => areas.has(report.area));
  return (
    <>
      <PageHeader
        title={t('results.reports.title')}
        breadcrumbs={[{ label: t('home.title'), to: '/' }]}
      />
      {shown.length > 0 ? (
        <PageMenu label={t('results.reports.title')}>
          {shown.map((report) => (
            <PageLink key={report.titleKey} to={report.to} icon={report.icon} wide>
              {t(report.titleKey)}
            </PageLink>
          ))}
        </PageMenu>
      ) : (
        <EmptyState title={t('results.reports.title')} text={t('problems.noAccessPart')} />
      )}
    </>
  );
}
