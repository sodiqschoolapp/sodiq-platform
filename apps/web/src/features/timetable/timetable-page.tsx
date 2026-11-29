import { PERMISSIONS, permits } from '@sodiq/shared';
import { useTranslation } from 'react-i18next';
import {
  ConstructionIcon,
  EditCalendarIcon,
  HistoryIcon,
  NoMeetingRoomIcon,
  PersonOffIcon,
  QuizIcon,
  VisibilityIcon,
  WorkIcon,
} from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink, PageMenu } from '@/components/page-links';
import { useView } from '@/features/access/use-view';

/**
 * The entry of the menu item "Timetable" (task 3.4a): a title and its links.
 * The teaching load, the draft builder (task 5.3a) and the day changes (task
 * 5.6a-1), the exams of a date (task 5.6c-2), the absences (task 5.7a-1), the version
 * history (task 5.8a) and the timetable views (task 5.9a).
 */
export function TimetablePage() {
  const { t } = useTranslation();
  const { role } = useView();
  const views = role !== null && permits(PERMISSIONS, role, 'timetable', 'view');
  return (
    <>
      <PageHeader
        title={t('timetable.title')}
        breadcrumbs={[{ label: t('home.title'), to: '/' }]}
      />
      {views && (
        <PageMenu label={t('timetable.title')}>
          {/* Task 5.9a: the read-only views by class, teacher, room and school. */}
          <PageLink to="/timetable/views" icon={VisibilityIcon} wide>
            {t('timetable.viewsLink')}
          </PageLink>
          <PageLink to="/timetable/load" icon={WorkIcon} wide>
            {t('timetable.loadLink')}
          </PageLink>
          <PageLink to="/timetable/builder" icon={ConstructionIcon} wide>
            {t('timetable.builderLink')}
          </PageLink>
          <PageLink to="/timetable/day" icon={EditCalendarIcon} wide>
            {t('timetable.dayLink')}
          </PageLink>
          <PageLink to="/timetable/exams" icon={QuizIcon} wide>
            {t('timetable.examsLink')}
          </PageLink>
          <PageLink to="/timetable/absences" icon={PersonOffIcon} wide>
            {t('timetable.absencesLink')}
          </PageLink>
          <PageLink to="/timetable/room-closures" icon={NoMeetingRoomIcon} wide>
            {t('timetable.roomClosuresLink')}
          </PageLink>
          <PageLink to="/timetable/versions" icon={HistoryIcon} wide>
            {t('timetable.versionsLink')}
          </PageLink>
        </PageMenu>
      )}
    </>
  );
}
