import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  notFound,
  Outlet,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import {
  personalDataKindSchema,
  telegramClaimSearchSchema,
  type Action,
  type Area,
} from '@sodiq/shared';
import { HomePage } from '@/features/access/home-page';
import { AccountPage } from '@/features/auth/account-page';
import { AuditPage } from '@/features/audit/audit-page';
import { auditSearch } from '@/features/audit/audit-search';
import { ForcedDeletesPage } from '@/features/audit/forced-deletes-page';
import { FeedbackReportsPage } from '@/features/feedback/feedback-reports-page';
import { AssistantConversationsPage } from '@/features/assistant/assistant-conversations-page';
import { AssistantPage, assistantSearch } from '@/features/assistant/assistant-page';
import { SubscriptionsPage } from '@/features/setup/subscriptions-page';
import { IntegrationKeysPage } from '@/features/access/integration-keys-page';
import { SystemStatusPage } from '@/features/feedback/system-status-page';
import { CodePage } from '@/features/auth/code-page';
import { ForgotPasswordPage } from '@/features/auth/forgot-password-page';
import { ResetPasswordPage } from '@/features/auth/reset-password-page';
import { CardPage } from '@/features/people/card-page';
import { PasswordPage } from '@/features/auth/password-page';
import {
  PASSWORD_CHANGED_KEY,
  sessionQuery,
  STEP_PATH,
  stepOf,
  type Step,
} from '@/features/auth/session';
import { SetUpPage } from '@/features/auth/set-up-page';
import { SampleListPage, sampleSearch } from '@/features/sample/sample-list-page';
import { BranchPage } from '@/features/setup/branch-page';
import { BranchesPage } from '@/features/setup/branches-page';
import { BuildingsPage } from '@/features/setup/buildings-page';
import { DivisionsPage } from '@/features/setup/divisions-page';
import { SubjectsPage } from '@/features/setup/subjects-page';
import { PastMarkImportPage } from '@/features/setup/past-mark-import-page';
import { PastMarksPage } from '@/features/setup/past-marks-page';
import { SubjectImportPage } from '@/features/setup/subject-import-page';
import { LoadImportPage } from '@/features/timetable/load-import-page';
import { PatternImportPage } from '@/features/timetable/pattern-import-page';
import { ClassesPage } from '@/features/classes/classes-page';
import { GroupSetPage } from '@/features/classes/group-set-page';
import { GroupsPage, groupsSearch } from '@/features/classes/groups-page';
import { RosterReportsPage } from '@/features/journal/roster-reports-page';
import { LoadPage } from '@/features/timetable/load-page';
import { loadSearch } from '@/features/timetable/load-search';
import { BuilderPage } from '@/features/timetable/builder-page';
import { builderSearch } from '@/features/timetable/builder-search';
import { TimetablePage } from '@/features/timetable/timetable-page';
import { DayPage } from '@/features/timetable/day-page';
import { daySearch } from '@/features/timetable/day-search';
import { AbsencesPage } from '@/features/timetable/absences-page';
import { RoomClosuresPage } from '@/features/timetable/room-closures-page';
import { VersionsPage } from '@/features/timetable/versions-page';
import { ExamsPage } from '@/features/timetable/exams-page';
import { examsSearch } from '@/features/timetable/exams-search';
import { HeadTeachersPage } from '@/features/people/head-teachers-page';
import { ParentSlipsPage } from '@/features/people/parent-slips-page';
import { ParentHomePage } from '@/features/auth/parent-home-page';
import { PortalAttendancePage } from '@/features/portal/portal-attendance-page';
import { PortalFrame } from '@/features/portal/portal-frame';
import { PortalGradesPage } from '@/features/portal/portal-grades-page';
import { PortalRatingPage } from '@/features/portal/portal-rating-page';
import { PortalAnnouncementsPage } from '@/features/portal/portal-announcements-page';
import { monthSearch } from '@/features/announcements/announcement-month';
import { AnnouncementsPage } from '@/features/announcements/announcements-page';
import { AnnouncementsManagePage } from '@/features/announcements/announcements-manage-page';
import { PortalHomeworkPage } from '@/features/portal/portal-homework-page';
import { PortalIndexPage } from '@/features/portal/portal-index-page';
import {
  portalGradesSearch,
  portalQuarterSearch,
  portalSearch,
  portalTargetSearch,
  telegramStartSearch,
} from '@/features/portal/portal-search';
import { PortalTimetablePage } from '@/features/portal/portal-timetable-page';
import { PortalTodayPage } from '@/features/portal/portal-today-page';
import { TelegramClaimPage } from '@/features/portal/telegram-claim-page';
import { TelegramStartPage } from '@/features/portal/telegram-start-page';
import { ResetEntriesPage, resetEntriesSearch } from '@/features/people/reset-entries-page';
import {
  StudentCommentsPage,
  studentCommentsSearch,
} from '@/features/people/student-comments-page';
import { PeoplePage } from '@/features/people/people-page';
import { PersonalDataReportPage } from '@/features/people/personal-data-report-page';
import { StaffPage } from '@/features/people/staff-page';
import { StaffImportPage } from '@/features/people/staff-import-page';
import { StudentImportPage } from '@/features/people/student-import-page';
import { StudentsPage } from '@/features/people/students-page';
import { ParentsPage } from '@/features/people/parents-page';
import { SplitFamiliesPage } from '@/features/people/split-families-page';
import { FamilySwitchPage } from '@/features/people/family-switch-page';
import { DigestLogPage } from '@/features/portal/digest-log-page';
import { VacanciesPage } from '@/features/people/vacancies-page';
import { YearsPage } from '@/features/setup/years-page';
import { SlotTypesPage } from '@/features/setup/slot-types-page';
import { CalendarPage } from '@/features/setup/calendar-page';
import { SettingsPage } from '@/features/setup/settings-page';
import { AssistantSettingsPage } from '@/features/assistant/assistant-settings-page';
import { TravelTimesPage } from '@/features/setup/travel-times-page';
import { DemoClockPage } from '@/features/setup/demo-clock-page';
import { DayTemplatesPage } from '@/features/setup/day-templates-page';
import { BellSchedulePage } from '@/features/setup/bell-schedule-page';
import { TransferDatesPage } from '@/features/setup/transfer-dates-page';
import { UidSetsPage } from '@/features/setup/uid-sets-page';
import { TemplateSettingsPage } from '@/features/setup/template-settings-page';
import { RoomsPage, roomsSearch } from '@/features/setup/rooms-page';
import { SetupPage } from '@/features/setup/setup-page';
import { listSearch } from '@/components/list/list-state';
import { SignInPage } from '@/features/auth/sign-in-page';
import { JournalPage } from '@/features/journal/journal-page';
import { journalSearch, journalsSearch } from '@/features/journal/journal-search';
import { JournalsPage } from '@/features/journal/journals-page';
import { PlanPage } from '@/features/plans/plan-page';
import { PlanMasterPage } from '@/features/plans/plan-master-page';
import { PlanMastersPage } from '@/features/plans/plan-masters-page';
import { PlanParallelPage } from '@/features/plans/plan-parallel-page';
import { PlanRequestsPage } from '@/features/plans/plan-requests-page';
import { PlanWindowsPage } from '@/features/plans/plan-windows-page';
import { PlanReportsPage, planReportsSearch } from '@/features/plans/plan-reports-page';
import { PlansPage } from '@/features/plans/plans-page';
import { planSearch, plansSearch } from '@/features/plans/plans-search';
import {
  ClassAttendancePage,
  classAttendanceSearch,
} from '@/features/journal/class-attendance-page';
import { UnlockRequestsPage, unlockRequestsSearch } from '@/features/journal/unlock-requests-page';
import { DisciplinePage, disciplineSearch } from '@/features/journal/discipline-page';
import { OrphansPage, orphansSearch } from '@/features/journal/orphans-page';
import { ClosingPage, closingSearch } from '@/features/results/closing-page';
import { EarlyWarningPage, earlyWarningSearch } from '@/features/results/early-warning-page';
import { RatingPage, ratingSearch } from '@/features/results/rating-page';
import {
  AttendanceReportPage,
  attendanceReportSearch,
} from '@/features/results/attendance-report-page';
import { LoadReportPage, loadReportSearch } from '@/features/results/load-report-page';
import { ReportsPage, useMayReport } from '@/features/results/reports-page';
import { ResultsTablePage, resultsTableSearch } from '@/features/results/results-table-page';
import { SubjectMasteryPage, subjectMasterySearch } from '@/features/results/subject-mastery-page';
import { BranchExportsPage, branchExportsSearch } from '@/features/journal/branch-exports-page';
import { SupportPage, supportSearch } from '@/features/journal/support-page';
import { ExemptionsPage, exemptionsSearch } from '@/features/journal/exemptions-page';
import { ViewsPage } from '@/features/timetable/views-page';
import { viewsSearch } from '@/features/timetable/views-search';
import { AppLayout } from './app-layout';
import { useMayView } from '@/features/access/use-view';
import { AuthPendingPage, ErrorPage, NoAccessPage, NotFoundPage, PendingPage } from './pages';

interface RouterContext {
  queryClient: QueryClient;
}

/**
 * A page opens only for a session that stands at one of these steps; any other
 * session is sent to the page of its own step. This is for the person's
 * convenience: the server refuses every route a session may not call yet.
 */
function only(...steps: Step[]) {
  return async ({ context }: { context: RouterContext }): Promise<void> => {
    const step = stepOf(await context.queryClient.fetchQuery(sessionQuery));
    if (!steps.includes(step)) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's way to redirect
      throw redirect({ to: STEP_PATH[step] });
    }
  };
}

/**
 * A page of one area opens only when an assignment of the person permits that
 * area in the branch of the tab; otherwise the full-page "no access" screen,
 * and none of the page's calls is made (issue #39, hand test of 13 October
 * 2026, finding 4). The check is drawn by the route's component because the
 * branch of the tab lives in the view store of the shell. Display only: the
 * server refuses the calls anyway.
 */
function guarded(area: Area, Page: () => React.JSX.Element, action: Action = 'view') {
  return function Guarded() {
    return useMayView(area, action) ? <Page /> : <NoAccessPage inLayout />;
  };
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: () => <NotFoundPage />,
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  // `ended`: the session was over when the person tried to go on;
  // `password_changed`: a new password was chosen with a reset link (2.3c-2);
  // `signed_out`: the person signed out, or removed this trusted device (2.7a);
  // `password_not_changed`: the session ended during the forced password change (11.46).
  validateSearch: (
    search: Record<string, unknown>,
  ): { reason?: 'ended' | 'password_changed' | 'signed_out' | 'password_not_changed' } =>
    search.reason === 'ended' ||
    search.reason === 'password_changed' ||
    search.reason === 'signed_out' ||
    search.reason === 'password_not_changed'
      ? { reason: search.reason }
      : {},
  beforeLoad: only('sign_in'),
  component: SignInPage,
  pendingComponent: AuthPendingPage,
});

/** "Forgot your password?" (task 2.3c-2): before sign-in only. */
const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/forgot-password',
  beforeLoad: only('sign_in'),
  component: ForgotPasswordPage,
  pendingComponent: AuthPendingPage,
});

/**
 * The link of the reset mail (task 2.3c-2). Open in any state: the routes it
 * calls are public, and a person signed in on this browser may follow a link
 * for their account all the same.
 */
const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reset-password',
  component: ResetPasswordPage,
});

/**
 * The student card page (task 11.64; `04`, Student cards): opened from a card's QR code by anyone,
 * signed in or not. Its routes are public; it never asks for sign-in and calls nothing else.
 */
const cardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/card/$key',
  component: CardPage,
});

const codeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in/code',
  beforeLoad: only('code'),
  component: CodePage,
  pendingComponent: AuthPendingPage,
});

const passwordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/password',
  // The forced change, while a first or reset password is in use. By choice the
  // page is inside the layout (task 0.8d); a bookmark of this address still
  // lands there.
  beforeLoad: async ({ context }): Promise<void> => {
    // Task 11.46: "Password changed" stays until Continue.
    if (context.queryClient.getQueryData(PASSWORD_CHANGED_KEY) === true) {
      return;
    }
    const step = stepOf(await context.queryClient.fetchQuery(sessionQuery));
    if (step === 'none') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's way to redirect
      throw redirect({ to: '/account/password' });
    }
    if (step !== 'password') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's way to redirect
      throw redirect({ to: STEP_PATH[step] });
    }
  },
  component: PasswordPage,
  pendingComponent: AuthPendingPage,
});

const setUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/second-step/set-up',
  beforeLoad: only('set_up'),
  component: SetUpPage,
  pendingComponent: AuthPendingPage,
});

/** A staff page: a session that owes no step and is not a parent's (task 11.1). */
async function staffOnly({ context }: { context: RouterContext }): Promise<void> {
  await only('none')({ context });
  const session = await context.queryClient.fetchQuery(sessionQuery);
  if (session?.kind === 'parent') {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's way to redirect
    throw redirect({ to: '/portal' });
  }
}

/**
 * Every page inside the app layout needs a session that owes no step. A parent session has no
 * staff page: it goes to its own frame (task 11.1; the server refuses it every staff route).
 */
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  beforeLoad: staffOnly,

  component: AppLayout,
});

/** A page of the parent's own frame: a parent session that owes no step (task 11.1). */
async function parentOnly({ context }: { context: RouterContext }): Promise<void> {
  await only('none')({ context });
  const session = await context.queryClient.fetchQuery(sessionQuery);
  if (session?.kind !== 'parent') {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's way to redirect
    throw redirect({ to: '/' });
  }
}

/** The parent's frame (task 11.1): language, password and sign-out. */
const parentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/parent',
  beforeLoad: parentOnly,
  component: ParentHomePage,
  pendingComponent: AuthPendingPage,
});

/**
 * The parent portal (task 11.2, pull request #294): the frame with the child switcher, and the
 * timetable and homework of a child. A parent session lands here (decision 13).
 */
const portalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/portal',
  beforeLoad: parentOnly,
  component: PortalFrame,
  pendingComponent: AuthPendingPage,
});

const portalIndexRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/',
  validateSearch: portalTargetSearch,
  component: PortalIndexPage,
});

/** The first page of a child (19 November 2026): today's lessons, homework and scores. */
const portalTodayRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '$studentId/today',
  component: PortalTodayPage,
});

const portalTimetableRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '$studentId/timetable',
  validateSearch: portalSearch,
  component: PortalTimetablePage,
});

const portalHomeworkRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '$studentId/homework',
  validateSearch: portalSearch,
  component: PortalHomeworkPage,
});

/** Task 11.3: the grades of a quarter and the attendance of a week. */
const portalGradesRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '$studentId/grades',
  validateSearch: portalGradesSearch,
  component: PortalGradesPage,
});

const portalAttendanceRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '$studentId/attendance',
  validateSearch: portalSearch,
  component: PortalAttendancePage,
});

/** Task 11.6: the own position in the rating, by quarter. */
const portalRatingRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '$studentId/rating',
  validateSearch: portalQuarterSearch,
  component: PortalRatingPage,
});

/** Task 11.7: the announcements and events that reach the child, by month. */
const portalAnnouncementsRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '$studentId/announcements',
  validateSearch: monthSearch,
  component: PortalAnnouncementsPage,
});

/**
 * Task 11.4: the page the school's bot opens (`MINI_APP_PATH`). Open in any state: it signs in
 * from Telegram's launch data, or asks for the login and password once.
 */
const telegramStartRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/portal/telegram',
  validateSearch: telegramStartSearch,
  component: TelegramStartPage,
  pendingComponent: AuthPendingPage,
});

/**
 * Task 11.36: the page the bot's "Choose a password" button opens (`MINI_APP_CLAIM_PATH`), with
 * the one-time key and the login in its address. Open in any state.
 */
const telegramClaimRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/portal/telegram/claim',
  validateSearch: telegramClaimSearchSchema,
  component: TelegramClaimPage,
  pendingComponent: AuthPendingPage,
});

/** The parent's password change by choice (task 11.1). */
const parentPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/parent/password',
  beforeLoad: parentOnly,
  component: PasswordPage,
  pendingComponent: AuthPendingPage,
});

const homeRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  component: HomePage,
});

/** The own account (task 0.8d): sessions, trusted devices, the second step, the language. */
const accountRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/account',
  component: AccountPage,
});

/** The password change by choice, inside the layout; the forced one is `/password`. */
const ownPasswordRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/account/password',
  component: PasswordPage,
});

/** School setup (task 1.1): the branch record, buildings and floors, rooms; divisions and departments (task 1.2); academic years (task 1.3); slot types, day templates and where they apply (task 1.5). */
const setupRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup',
  component: SetupPage,
});

/**
 * The Branches list (task 2.7c-3): the Super Admin's, on `branches` `create`,
 * which a Super Admin passes before the first branch exists.
 */
const branchesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/branches',
  validateSearch: listSearch,
  component: guarded('branches', BranchesPage, 'create'),
});

const branchRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/branch',
  component: guarded('branches', BranchPage),
});

const buildingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/buildings',
  validateSearch: listSearch,
  component: guarded('rooms', BuildingsPage),
});

const roomsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/rooms',
  validateSearch: roomsSearch,
  component: guarded('rooms', RoomsPage),
});

const divisionsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/divisions',
  validateSearch: listSearch,
  component: guarded('divisions', DivisionsPage),
});

/** The uploads of past marks from before go-live (task 11.26). */
const pastMarksRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/past-marks',
  validateSearch: listSearch,
  component: guarded('past_marks', PastMarksPage),
});

/** The school's subscriptions, the Super Admin's alone (task 11.28). */
const subscriptionsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/subscriptions',
  validateSearch: listSearch,
  component: guarded('subscriptions', SubscriptionsPage),
});

/** The import of past marks from the system's template (task 11.26). */
const pastMarkImportRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/past-marks/import',
  validateSearch: listSearch,
  component: guarded('past_marks', PastMarkImportPage, 'create'),
});

/** The subject import from the system's template (the owner's change of 7 November 2026, #316). */
const subjectImportRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/subjects/import',
  validateSearch: listSearch,
  component: guarded('subjects', SubjectImportPage),
});

/** Subjects and their weights (task 2.1). */
const subjectsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/subjects',
  validateSearch: listSearch,
  component: guarded('subjects', SubjectsPage),
});

/** Classes and their Tutors (task 3.1a). */
const classesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/classes',
  validateSearch: listSearch,
  component: guarded('classes', ClassesPage),
});

/** Groups and splits (task 3.2a), under the Classes item of the menu. */
const groupsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/groups',
  validateSearch: groupsSearch,
  component: guarded('groups', GroupsPage),
});

/** Task 11.29: the set's page of a group's set (`05`, Group sets), for every reader of groups. */
const groupSetRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/groups/sets/$groupId',
  validateSearch: listSearch,
  component: guarded('groups', GroupSetPage),
});

/** Task 11.56: the Roster reports page (`05`, Roster reports), linked from Groups and Classes. */
const rosterReportsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/groups/roster-reports',
  validateSearch: listSearch,
  component: guarded('roster_reports', RosterReportsPage),
});

/** The entry of the Timetable item (task 3.4a). */
const timetableRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable',
  component: guarded('timetable', TimetablePage),
});

/** The teaching load of a version (task 3.4a). */
const loadRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/load',
  validateSearch: loadSearch,
  component: guarded('timetable', LoadPage),
});

/** The load import into a draft (task 5.13). */
const loadImportRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/load/import',
  validateSearch: loadSearch,
  component: guarded('timetable', LoadImportPage),
});

/** The timetable import into a draft (task 5.14). */
const patternImportRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/pattern/import',
  validateSearch: loadSearch,
  component: guarded('timetable', PatternImportPage),
});

/** The draft builder, steps 1 to 4 (task 5.3a). */
const builderRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/builder',
  validateSearch: builderSearch,
  component: guarded('timetable', BuilderPage),
});

/** Day changes: the one-day cancel and restore of a class's lessons (task 5.6a-1). */
const dayRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/day',
  validateSearch: daySearch,
  component: guarded('timetable', DayPage),
});

/** Exams of a date (task 5.6c-2). */
const examsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/exams',
  validateSearch: examsSearch,
  component: guarded('timetable', ExamsPage),
});

/** Teacher absences (task 5.7a-1). */
const absencesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/absences',
  validateSearch: listSearch,
  component: guarded('timetable', AbsencesPage),
});

/** Room closures (task 5.7a-2b). */
const roomClosuresRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/room-closures',
  validateSearch: listSearch,
  component: guarded('timetable', RoomClosuresPage),
});

/** The read-only timetable views by class, teacher, room and school (task 5.9a). */
const viewsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/views',
  validateSearch: viewsSearch,
  component: guarded('timetable_views', ViewsPage),
});

/** The Journals page (task 6.2): tabs Classes and Groups, then the subject. */
const journalsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal',
  validateSearch: journalsSearch,
  component: guarded('journal', JournalsPage),
});

/** Class attendance (task 11.50). */
const classAttendanceRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal/class-attendance',
  validateSearch: classAttendanceSearch,
  component: guarded('class_attendance', ClassAttendancePage),
});

/**
 * Student absences and their reasons (task 6.3) moved into Class attendance as its Sabablar tab
 * (task 11.52; the owner, 6 December 2026: "remove old page"): the old address opens the tab on
 * the absences with no reason yet, so a bookmark or an old link still works.
 */
const studentAbsencesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal/student-absences',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's way to redirect
    throw redirect({
      to: '/journal/class-attendance',
      search: { tab: 'reasons', f: { category: 'none' } },
      replace: true,
    });
  },
});

/** Unlock requests and the branch-wide extension of the edit period (task 8.4). */
const unlockRequestsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal/unlocks',
  validateSearch: unlockRequestsSearch,
  component: guarded('journal_unlocks', UnlockRequestsPage),
});

/** The counts per teacher and the orphan lessons (task 8.7). */
const disciplineRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal/discipline',
  validateSearch: disciplineSearch,
  component: guarded('journal_discipline', DisciplinePage),
});

/** Task 8.9: the export of the branch's journals and the support view. */
const branchExportsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal/exports',
  validateSearch: branchExportsSearch,
  component: guarded('journal', BranchExportsPage, 'export'),
});

const supportRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal/support',
  validateSearch: supportSearch,
  component: guarded('journal_support', SupportPage),
});

/** The closing checklist of a quarter (task 9.2a). */
const closingRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/results/closing',
  validateSearch: closingSearch,
  component: guarded('quarter_closing', ClosingPage),
});

/** The rating (task 9.3a). */
const ratingRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/results/rating',
  validateSearch: ratingSearch,
  component: guarded('rating', RatingPage),
});

/** The early-warning list (task 9.4a). */
const earlyWarningRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/results/early-warning',
  validateSearch: earlyWarningSearch,
  component: guarded('early_warning', EarlyWarningPage),
});

/** The reports of `08`, Analytics (task 9.3b-2). */
const reportsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/results/reports',
  component: function Reports() {
    return useMayReport() ? <ReportsPage /> : <NoAccessPage inLayout />;
  },
});

const attendanceReportRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/results/attendance',
  validateSearch: attendanceReportSearch,
  component: guarded('attendance_report', AttendanceReportPage),
});

const resultsTableRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/results/table',
  validateSearch: resultsTableSearch,
  component: guarded('results_reports', ResultsTablePage),
});

const subjectMasteryRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/results/mastery',
  validateSearch: subjectMasterySearch,
  component: guarded('results_reports', SubjectMasteryPage),
});

const loadReportRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/results/load',
  validateSearch: loadReportSearch,
  component: guarded('timetable_load', LoadReportPage),
});

const orphansRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal/orphans',
  validateSearch: orphansSearch,
  component: guarded('journal_orphans', OrphansPage),
});

/** Exemptions (task 8.5). */
const exemptionsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal/exemptions',
  validateSearch: exemptionsSearch,
  component: guarded('exemptions', ExemptionsPage),
});

/** A journal for one quarter (task 6.2): the grid, or lesson mode. */
const journalRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/journal/$journalId',
  validateSearch: journalSearch,
  component: guarded('journal', JournalPage),
});

/** The Lesson plans page (task 7.1a): tabs Classes and Groups, the state of each quarter. */
const plansRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/plans',
  validateSearch: plansSearch,
  component: guarded('plans', PlansPage),
});

/** The plan windows of a year (task 7.2). */
const planWindowsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/plans/windows',
  component: guarded('plan_windows', PlanWindowsPage),
});

/** The plan reports (task 8.8): completeness, progress and edit requests. */
const planReportsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/plans/reports',
  validateSearch: planReportsSearch,
  component: guarded('plan_reports', PlanReportsPage),
});

/** The master plans of a year (task 7.3). */
const planMastersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/plans/masters',
  validateSearch: plansSearch,
  component: guarded('plan_masters', PlanMastersPage),
});

/** One master plan with its items (task 7.3). */
const planMasterRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/plans/masters/$masterId',
  validateSearch: listSearch,
  component: guarded('plan_masters', PlanMasterPage),
});

/** The parallel classes of a grade (task 7.3). */
const planParallelRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/plans/parallel',
  component: guarded('plans', PlanParallelPage),
});

/** The plan edit requests the reader decides (task 7.2). */
const planRequestsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/plans/requests',
  validateSearch: listSearch,
  component: guarded('plan_requests', PlanRequestsPage, 'edit'),
});

/** The plan of a journal for one quarter (task 7.1a). */
const planRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/plans/$journalId',
  validateSearch: planSearch,
  component: guarded('plans', PlanPage),
});

/** Version history (task 5.8a). */
const versionsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/timetable/versions',
  validateSearch: listSearch,
  component: guarded('timetable', VersionsPage),
});

/** People (task 2.2a): the entry of the menu item and the staff list. */
const peopleRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people',
  component: PeoplePage,
});

const staffRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/staff',
  validateSearch: listSearch,
  component: guarded('staff', StaffPage),
});

/** The students of the branch (task 2.4a). */
const studentsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/students',
  validateSearch: listSearch,
  component: guarded('students', StudentsPage),
});

/** The staff import from the system's template, for the Super Admin (task 9.4h). */
const staffImportRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/staff/import',
  validateSearch: listSearch,
  component: guarded('staff', StaffImportPage),
});

/** The student import from the system's template (task 9.4g). */
const studentImportRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/students/import',
  validateSearch: listSearch,
  component: guarded('students', StudentImportPage),
});

/** The relatives of the students of the branch, the Parents (task 2.5a). */
const parentsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/parents',
  validateSearch: listSearch,
  component: guarded('relatives', ParentsPage),
});

/** Brothers and sisters with different responsible relatives (task 11.33). */
const splitFamiliesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/parents/families',
  component: guarded('families', SplitFamiliesPage),
});

/** The switch to family accounts, the Super Admin alone (task 11.34). */
const familySwitchRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/parents/family-switch',
  component: guarded('family_accounts', FamilySwitchPage),
});

/** The vacancies, the second section of the teacher list (task 2.2b). */
const vacanciesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/vacancies',
  validateSearch: listSearch,
  component: guarded('vacancies', VacanciesPage),
});

/** The Head Teachers of the branch, the third section of People (task 2.3b-2). */
const headTeachersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/head-teachers',
  validateSearch: listSearch,
  component: guarded('head_teachers', HeadTeachersPage),
});

/**
 * The personal data report of a student, a staff member or a parent (task
 * 2.6b): opened from the panel by the Super Admin; the server decides who
 * reaches it. An unknown kind is no page.
 */
const personalDataRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/report/$kind/$id',
  component: guarded('personal_data_report', PersonalDataRouteView, 'export'),
});

function PersonalDataRouteView() {
  const { kind, id } = personalDataRoute.useParams();
  const parsed = personalDataKindSchema.safeParse(kind);
  if (!parsed.success) {
    return <NotFoundPage inLayout />;
  }
  // A new person is a new page: the report is produced once per person.
  return <PersonalDataReportPage key={`${parsed.data}:${id}`} kind={parsed.data} id={id} />;
}

// The Audit log (task 2.6a): the list state and the search the server answers.
const auditRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/audit',
  validateSearch: auditSearch,
  component: guarded('audit_log', AuditPage),
});

// The lessons the Super Admin deleted for good, restorable for 30 days (task 5.8b).
const forcedDeletesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/forced-deletes',
  validateSearch: listSearch,
  component: guarded('forced_deletes', ForcedDeletesPage),
});

// The Super Admin's feedback reports and system status (pull request #361), school-wide.
const feedbackReportsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/feedback-reports',
  validateSearch: listSearch,
  component: guarded('monitoring', FeedbackReportsPage),
});

// Task 11.16: the Assistant page of the three roles of the assistant, in the tab's branch.
const assistantRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/assistant',
  validateSearch: assistantSearch,
  component: guarded('assistant', AssistantPage),
});

// Task 11.12: every conversation of the assistant, the Super Admin's (monitoring), school-wide.
const assistantConversationsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/assistant-conversations',
  validateSearch: listSearch,
  component: guarded('monitoring', AssistantConversationsPage),
});

// Task 10.9: the Super Admin's integration keys, school-wide.
const integrationKeysRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/integration-keys',
  validateSearch: listSearch,
  component: guarded('integration_keys', IntegrationKeysPage),
});

const systemStatusRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/system-status',
  // Pull request #363: the period of the outside services' history; 24 hours when left out.
  validateSearch: (search: Record<string, unknown>): { period?: '7d' | '14d' } =>
    search.period === '7d' || search.period === '14d' ? { period: search.period } : {},
  component: guarded('monitoring', SystemStatusPage),
});

/** The slips of the parents of a class (task 11.1). */
const parentSlipsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/classes/$classId/parent-slips',
  validateSearch: listSearch,
  component: guarded('parent_accounts', ParentSlipsPage),
});

/** The send log of the parents' digest, a section of People (task 11.5). */
const digestLogRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/digest-log',
  validateSearch: listSearch,
  component: guarded('digest_log', DigestLogPage),
});

/** Task 11.7: what is addressed to the staff member, by month. */
const announcementsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/announcements',
  validateSearch: monthSearch,
  component: guarded('announcements_feed', AnnouncementsPage),
});

/** Task 11.7: the authors' list of announcements and events. */
const announcementsManageRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/announcements/manage',
  validateSearch: listSearch,
  component: guarded('announcements', AnnouncementsManagePage),
});

/** The entries after a password reset of the branch, a section of People (task 6.1c). */
const resetEntriesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/reset-entries',
  validateSearch: resetEntriesSearch,
  component: guarded('account_access', ResetEntriesPage),
});

// Task 11.53: the comments and notes on the students of a class.
const studentCommentsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people/student-comments',
  validateSearch: studentCommentsSearch,
  component: guarded('student_comments', StudentCommentsPage),
});

const yearsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/years',
  validateSearch: listSearch,
  component: guarded('academic_years', YearsPage),
});

const slotTypesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/slot-types',
  validateSearch: listSearch,
  component: guarded('day_templates', SlotTypesPage),
});

const dayTemplatesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/day-templates',
  validateSearch: listSearch,
  component: guarded('day_templates', DayTemplatesPage),
});

// Task 11.41: the bell schedule, for the readers of `bell_schedules`.
const bellScheduleRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/bell-schedule',
  component: guarded('bell_schedules', BellSchedulePage),
});

// Task 11.62: the transfer dates, for the readers of `transfer_dates`.
const transferDatesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/transfer-dates',
  component: guarded('transfer_dates', TransferDatesPage),
});

// Task 11.10: the table of the UID sets, the Super Admin's (`uid_sets` `view`).
const uidSetsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/uid-sets',
  component: guarded('uid_sets', UidSetsPage),
});

const templateSettingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/day-template-settings',
  validateSearch: listSearch,
  component: guarded('day_templates', TemplateSettingsPage),
});

const calendarRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/calendar',
  validateSearch: listSearch,
  component: guarded('calendar', CalendarPage),
});

const settingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/settings',
  component: guarded('settings', SettingsPage),
});

// Task 11.20: the Assistant settings page (`02`, Assistant, Switches), the Super Admin's.
const assistantSettingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/assistant',
  component: guarded('school_settings', AssistantSettingsPage),
});

// Task 10.5: the demo time of the test environment, the Super Admin's.
const demoClockRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/demo-clock',
  component: guarded('demo_clock', DemoClockPage),
});

const travelTimesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/setup/travel-times',
  component: guarded('branches', TravelTimesPage),
});

/**
 * The sample list of task 0.8b-1, built only from the shared pieces. It opens
 * in development and in the tests; in the built app the address does not
 * exist, and the bundler leaves the page out.
 */
const patternsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/dev/patterns',
  validateSearch: sampleSearch,
  beforeLoad: () => {
    if (!import.meta.env.DEV) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's way to say "no such page"
      throw notFound();
    }
  },
  component: import.meta.env.DEV ? SampleListPage : NotFoundPage,
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  forgotPasswordRoute,
  resetPasswordRoute,
  cardRoute,
  codeRoute,
  passwordRoute,
  setUpRoute,
  parentRoute,
  parentPasswordRoute,
  telegramStartRoute,
  telegramClaimRoute,
  portalRoute.addChildren([
    portalIndexRoute,
    portalTodayRoute,
    portalTimetableRoute,
    portalHomeworkRoute,
    portalGradesRoute,
    portalAttendanceRoute,
    portalRatingRoute,
    portalAnnouncementsRoute,
  ]),
  appRoute.addChildren([
    homeRoute,
    accountRoute,
    ownPasswordRoute,
    setupRoute,
    branchesRoute,
    branchRoute,
    buildingsRoute,
    roomsRoute,
    divisionsRoute,
    yearsRoute,
    slotTypesRoute,
    calendarRoute,
    dayTemplatesRoute,
    bellScheduleRoute,
    transferDatesRoute,
    uidSetsRoute,
    templateSettingsRoute,
    settingsRoute,
    assistantSettingsRoute,
    demoClockRoute,
    travelTimesRoute,
    subjectsRoute,
    subjectImportRoute,
    pastMarksRoute,
    subscriptionsRoute,
    pastMarkImportRoute,
    classesRoute,
    groupsRoute,
    groupSetRoute,
    rosterReportsRoute,
    timetableRoute,
    builderRoute,
    dayRoute,
    examsRoute,
    absencesRoute,
    roomClosuresRoute,
    versionsRoute,
    viewsRoute,
    journalsRoute,
    studentAbsencesRoute,
    classAttendanceRoute,
    unlockRequestsRoute,
    disciplineRoute,
    ratingRoute,
    earlyWarningRoute,
    reportsRoute,
    attendanceReportRoute,
    resultsTableRoute,
    subjectMasteryRoute,
    loadReportRoute,
    orphansRoute,
    closingRoute,
    branchExportsRoute,
    supportRoute,
    exemptionsRoute,
    journalRoute,
    plansRoute,
    planWindowsRoute,
    planReportsRoute,
    planRequestsRoute,
    planMastersRoute,
    planMasterRoute,
    planParallelRoute,
    planRoute,
    loadRoute,
    loadImportRoute,
    patternImportRoute,
    peopleRoute,
    staffRoute,
    staffImportRoute,
    studentsRoute,
    studentImportRoute,
    parentsRoute,
    vacanciesRoute,
    headTeachersRoute,
    resetEntriesRoute,
    studentCommentsRoute,
    parentSlipsRoute,
    splitFamiliesRoute,
    familySwitchRoute,
    digestLogRoute,
    announcementsRoute,
    announcementsManageRoute,
    auditRoute,
    forcedDeletesRoute,
    feedbackReportsRoute,
    assistantConversationsRoute,
    assistantRoute,
    integrationKeysRoute,
    systemStatusRoute,
    personalDataRoute,
    patternsRoute,
  ]),
]);

/** `history` is given by tests; the browser's own is used otherwise. */
export function createAppRouter(queryClient: QueryClient, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPendingComponent: PendingPage,
    defaultErrorComponent: ErrorPage,
    defaultNotFoundComponent: () => <NotFoundPage />,
    ...(history === undefined ? {} : { history }),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
