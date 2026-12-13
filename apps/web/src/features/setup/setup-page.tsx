import { PERMISSIONS, permits, type Action } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import type { LinkProps } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
  AccountTreeIcon,
  ApartmentIcon,
  AutoStoriesIcon,
  CalendarMonthIcon,
  CategoryIcon,
  ChatIcon,
  DateRangeIcon,
  DeleteIcon,
  DirectionsWalkIcon,
  EventIcon,
  EventRepeatIcon,
  FeedbackIcon,
  KeyIcon,
  LocationCityIcon,
  MeetingRoomIcon,
  MonitorHeartIcon,
  NotificationsIcon,
  ScheduleIcon,
  SmartToyIcon,
  TableChartIcon,
  StoreIcon,
  SubscriptionsIcon,
  TuneIcon,
  UploadFileIcon,
  ViewTimelineIcon,
} from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink, PageMenu, type PageIcon } from '@/components/page-links';
import { EmptyState } from '@/components/states';
import { useView } from '@/features/access/use-view';
import { SetupChecklist } from './setup-checklist';
import { demoClockQuery } from './demo-clock-page';

/** The parts of School setup, each with the icon of its link. */
const ICONS = {
  branches: ApartmentIcon,
  branch: StoreIcon,
  buildings: LocationCityIcon,
  rooms: MeetingRoomIcon,
  divisions: AccountTreeIcon,
  years: DateRangeIcon,
  slotTypes: CategoryIcon,
  dayTemplates: ViewTimelineIcon,
  bellSchedule: NotificationsIcon,
  templateSettings: EventRepeatIcon,
  calendar: CalendarMonthIcon,
  transferDates: EventIcon,
  uidSets: TableChartIcon,
  settings: TuneIcon,
  assistantSettings: SmartToyIcon,
  demoClock: ScheduleIcon,
  travelTimes: DirectionsWalkIcon,
  subjects: AutoStoriesIcon,
  pastMarks: UploadFileIcon,
  forcedDeletes: DeleteIcon,
  feedbackReports: FeedbackIcon,
  integrationKeys: KeyIcon,
  subscriptions: SubscriptionsIcon,
  assistantConversations: ChatIcon,
  systemStatus: MonitorHeartIcon,
} satisfies Record<string, PageIcon>;

interface SetupLink {
  key: keyof typeof ICONS;
  to: LinkProps['to'];
  title: string;
  /** The area of the permission table the page belongs to. */
  area: string;
  /** What the role must be allowed in the area to see the link; `view` when left out. */
  action?: Action;
}

/**
 * The entry of the menu item "School setup" (docs/spec/03-school-setup.md:
 * "Setup is done once per branch and then drives every other screen"). One
 * link per part that is built; a part is shown when the permission table lets
 * the active role view its area. Above the links, the setup checklist of the
 * branch for the roles that view the settings (task 1.6, answer 23).
 */
export function SetupPage() {
  const { t } = useTranslation();
  const { role } = useView();
  // Task 10.5: the Demo time page for the Super Admin, where the demo clock runs (the test
  // environment): only a role that may read it asks.
  const mayMoveTime = role !== null && permits(PERMISSIONS, role, 'demo_clock', 'edit');
  const demoClockOn =
    useQuery({ ...demoClockQuery(), enabled: mayMoveTime }).data?.enabled === true;
  const all: SetupLink[] = [
    {
      // The Branches list is the Super Admin's (task 2.7c-3, decision 2).
      key: 'branches',
      to: '/setup/branches',
      title: t('setup.branchesLink'),
      area: 'branches',
      action: 'create',
    },
    {
      key: 'branch',
      to: '/setup/branch',
      title: t('setup.branchLink'),
      area: 'branches',
    },
    {
      key: 'buildings',
      to: '/setup/buildings',
      title: t('setup.buildingsLink'),
      area: 'rooms',
    },
    {
      key: 'rooms',
      to: '/setup/rooms',
      title: t('setup.roomsLink'),
      area: 'rooms',
    },
    {
      key: 'divisions',
      to: '/setup/divisions',
      title: t('setup.divisionsLink'),
      area: 'divisions',
    },
    {
      key: 'years',
      to: '/setup/years',
      title: t('setup.yearsLink'),
      area: 'academic_years',
    },
    {
      key: 'slotTypes',
      to: '/setup/slot-types',
      title: t('setup.slotTypesLink'),
      area: 'day_templates',
    },
    {
      key: 'dayTemplates',
      to: '/setup/day-templates',
      title: t('setup.dayTemplatesLink'),
      area: 'day_templates',
    },
    {
      key: 'bellSchedule',
      to: '/setup/bell-schedule',
      title: t('setup.bellScheduleLink'),
      area: 'bell_schedules',
    },
    {
      key: 'templateSettings',
      to: '/setup/day-template-settings',
      title: t('setup.templateSettingsLink'),
      area: 'day_templates',
    },
    {
      key: 'calendar',
      to: '/setup/calendar',
      title: t('setup.calendarLink'),
      area: 'calendar',
    },
    {
      // Task 11.62: the dates of the Head Tutor's class moves.
      key: 'transferDates',
      to: '/setup/transfer-dates',
      title: t('setup.transferDatesLink'),
      area: 'transfer_dates',
    },
    {
      // Task 11.10: the UID sets of the school, the Super Admin's.
      key: 'uidSets',
      to: '/setup/uid-sets',
      title: t('setup.uidSetsLink'),
      area: 'uid_sets',
    },
    {
      key: 'settings',
      to: '/setup/settings',
      title: t('setup.settingsLink'),
      area: 'settings',
    },
    {
      key: 'assistantSettings',
      to: '/setup/assistant',
      title: t('setup.assistantSettingsLink'),
      area: 'school_settings',
    },
    ...(demoClockOn
      ? [
          {
            key: 'demoClock',
            to: '/setup/demo-clock',
            title: t('setup.demoClockLink'),
            area: 'demo_clock',
            action: 'edit',
          } satisfies SetupLink,
        ]
      : []),
    {
      key: 'travelTimes',
      to: '/setup/travel-times',
      title: t('setup.travelTimesLink'),
      area: 'branches',
    },
    {
      key: 'subjects',
      to: '/setup/subjects',
      title: t('setup.subjectsLink'),
      area: 'subjects',
    },
    {
      // Task 11.26: the past marks from before go-live, for parents.
      key: 'pastMarks',
      to: '/setup/past-marks',
      title: t('setup.pastMarksLink'),
      area: 'past_marks',
    },
    {
      // The records deleted for good, the Super Admin's (tasks 5.8b and 5.8c).
      key: 'forcedDeletes',
      to: '/forced-deletes',
      title: t('setup.forcedDeletesLink'),
      area: 'forced_deletes',
    },
    {
      // The Super Admin's feedback reports and system status (pull request #361).
      key: 'feedbackReports',
      to: '/feedback-reports',
      title: t('setup.feedbackReportsLink'),
      area: 'monitoring',
    },
    {
      // The Super Admin's integration keys (task 10.9).
      key: 'integrationKeys',
      to: '/integration-keys',
      title: t('setup.integrationKeysLink'),
      area: 'integration_keys',
    },
    {
      // Task 11.28: the school's subscriptions.
      key: 'subscriptions',
      to: '/setup/subscriptions',
      title: t('setup.subscriptionsLink'),
      area: 'subscriptions',
    },
    {
      // Task 11.12: every conversation of the assistant, archived ones too.
      key: 'assistantConversations',
      to: '/assistant-conversations',
      title: t('setup.assistantConversationsLink'),
      area: 'monitoring',
    },
    {
      key: 'systemStatus',
      to: '/system-status',
      title: t('setup.systemStatusLink'),
      area: 'monitoring',
    },
  ];
  const showsChecklist = role !== null && permits(PERMISSIONS, role, 'settings', 'view');
  const links = all.filter(
    (link) => role !== null && permits(PERMISSIONS, role, link.area, link.action ?? 'view'),
  );

  return (
    <>
      <PageHeader title={t('setup.title')} breadcrumbs={[{ label: t('home.title'), to: '/' }]} />
      {showsChecklist && <SetupChecklist />}
      {links.length === 0 ? (
        <EmptyState title={t('setup.noneTitle')} text={t('setup.none')} />
      ) : (
        <PageMenu label={t('setup.title')}>
          {links.map((link) => (
            <PageLink key={link.key} to={link.to} icon={ICONS[link.key]} wide>
              {link.title}
            </PageLink>
          ))}
        </PageMenu>
      )}
    </>
  );
}
