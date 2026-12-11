import { HOME_KIND, PERMISSIONS, permits } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CampaignIcon } from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink } from '@/components/page-links';
import { EmptyState } from '@/components/states';
import { relativeNoValidPhoneQuery, studentNoClassQuery } from '@/features/people/people-api';
import { AbsentToday } from '@/features/journal/absent-today';
import { MissingReasons } from '@/features/journal/missing-reasons';
import { TutorComments } from '@/features/journal/tutor-comments';
import { ExemptionCards } from '@/features/journal/exemption-cards';
import { TeachingHome, TeachingHomeHeader } from '@/features/timetable/teaching-home';
import { attentionQuery } from '@/features/timetable/timetable-api';
import { AttentionTiles } from './attention-tiles';
import {
  AttendanceOverview,
  BranchSummary,
  ConflictsCard,
  EarlyWarningCard,
  LessonsTodayCard,
  QuarterProgressCard,
  RequestsCard,
} from './home-cards';
import { NoClassTile } from './no-class-tile';
import { NoValidPhoneTile } from './no-valid-phone-tile';
import { SystemStatusCard } from '@/features/feedback/system-status-card';
import { useMayView, useView } from './use-view';

/**
 * The first screen of the active role (`08`, Home pages by role). Each later
 * task fills the page of its kind; until then a kind with nothing on it is
 * the empty page of the design system with one short line of its own and no
 * action, since there is nothing to act on yet (pull request #80, decision 3).
 */
export function HomePage() {
  const { t } = useTranslation();
  const { role } = useView();
  const kind = role === null ? null : HOME_KIND[role];
  // Task 11.7: the announcements addressed to the person. The menu holds at most ten items
  // (`12`), so the page opens from the home page of every staff role.
  const reads = role !== null && permits(PERMISSIONS, role, 'announcements_feed', 'view');
  // A link to another page is a `PageLink` among the page's related pages, not a button among its
  // actions (`.claude/rules/web.md`; owner, 3 December 2026: the two kinds side by side on a phone).
  const announcements = reads ? (
    <PageLink to="/announcements" icon={CampaignIcon}>
      {t('announcements.title')}
    </PageLink>
  ) : undefined;
  return (
    <section>
      {kind === 'teaching' || kind === 'tutor' ? (
        // Task 11.45: one header, its title today's date and the quarter's line (design D).
        // Its links, the announcements' among them, are its own (design D, 4 December 2026).
        <TeachingHomeHeader />
      ) : (
        <PageHeader
          title={t('home.title')}
          {...(announcements === undefined ? {} : { related: announcements })}
        />
      )}
      {kind === 'academic_vice_principal' ? (
        <ViceHome />
      ) : kind === 'teaching' ? (
        <TeachingFirst />
      ) : kind === 'tutor' ? (
        // Task 11.50 (the proposed `08` text, the Tutor row): who was absent or skipped today in
        // each own class, then the Tutor's own lessons (5.9b). The class card, "exempt today" and
        // the early-warning card left the home; "back from exemption" stays (`07`, Exemptions,
        // Problem cases; plan decision 9, Look first).
        <div className="grid gap-6">
          <AbsentToday />
          {/* Task 11.52: the earlier days of the quarter with no reason yet. */}
          <MissingReasons />
          {/* Task 11.59: the open comments for the tutor on the students of own classes. */}
          <TutorComments />
          <ExemptionCards only="backToday" />
          <TeachingHome />
        </div>
      ) : kind === 'attendance_overview' ? (
        <AttendanceOverview />
      ) : kind === 'branch_summary' ? (
        <BranchSummaryHome />
      ) : (
        <EmptyState
          title={t('home.emptyTitle')}
          text={kind === null ? t('home.noRole') : t(`home.${kind}`)}
        />
      )}
    </section>
  );
}

/**
 * The home of the Principal and the Super Admin (`08`, last row): the branch summary. For a role
 * that views `monitoring` (the Super Admin alone), the system status card above it (pull
 * request #363); the Principal neither sees it nor makes its calls.
 */
function BranchSummaryHome() {
  const monitors = useMayView('monitoring');
  return monitors ? (
    <div className="grid gap-6">
      <SystemStatusCard />
      <BranchSummary />
    </div>
  ) : (
    <BranchSummary />
  );
}

/**
 * The home of a Teacher, a Head Teacher and a Senior Head Teacher (`08`, first row; task 9.4b):
 * today's lessons with their status and the reminders (5.9b, 8.7), the early-warning list for own
 * journals (the card My journals went: the owner, 5 December 2026), and for the Head Teachers the requests waiting.
 */
function TeachingFirst() {
  const { role } = useView();
  const heads = role === 'head_teacher' || role === 'senior_head_teacher';
  return (
    <div className="grid gap-6">
      <TeachingHome />
      <div className="grid gap-6 lg:grid-cols-2">
        <EarlyWarningCard scope={{ kind: 'own_journals' }} />
        {heads && <RequestsCard unlocks />}
      </div>
    </div>
  );
}

/**
 * The Academic Vice Principal's home: the "No class" counter (task 2.4b-2)
 * and the parents with no valid phone (task 2.5b-1), each hidden at 0, 24
 * apart; the lessons that need a teacher and the unresolved ones (task
 * 5.7a-1), each hidden when empty. When all have answered 0 the page is never blank: it is the empty
 * page with the kind's own line (pull request #80, correction 1). Each tile
 * keeps its own loading and error state; the queries are the tiles' own, so
 * nothing is asked twice.
 */
function ViceHome() {
  const { t } = useTranslation();
  const { branchId } = useView();
  const noClass = useQuery(studentNoClassQuery(branchId));
  const noValidPhone = useQuery(relativeNoValidPhoneQuery(branchId));
  const attention = useQuery(attentionQuery(branchId));
  // A failed refetch keeps the old answer: the tile then shows its failure,
  // and the page is not called empty under it.
  const nothing =
    noClass.data?.count === 0 &&
    noValidPhone.data?.count === 0 &&
    attention.data?.needsTeacher.length === 0 &&
    attention.data.unresolved.length === 0 &&
    attention.data.needsInvigilator.length === 0 &&
    attention.data.needsRoom.length === 0 &&
    attention.data.examsNeedRoom.length === 0 &&
    !noClass.isError &&
    !noValidPhone.isError &&
    !attention.isError;
  return (
    <div className="grid gap-6">
      {/* Task 9.4b: the rest of `08`'s row; the free now board comes with 5.7c. */}
      <div className="grid gap-6 lg:grid-cols-2">
        <LessonsTodayCard />
        <QuarterProgressCard />
        <ConflictsCard />
        <RequestsCard unlocks={false} />
      </div>
      <NoClassTile />
      <NoValidPhoneTile />
      <AttentionTiles />
      {nothing && <p className="text-muted-foreground">{t('home.vice.nothingWaiting')}</p>}
      <EarlyWarningCard scope={{ kind: 'all' }} title={t('home.earlyWarning.forBranch')} />
    </div>
  );
}
