import { PERMISSIONS, permits } from '@sodiq/shared';
import type { LinkProps } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
  FamilyRestroomIcon,
  ForumIcon,
  GroupIcon,
  PersonSearchIcon,
  SchoolIcon,
  SupervisorAccountIcon,
} from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink, PageMenu, type PageIcon } from '@/components/page-links';
import { EmptyState } from '@/components/states';
import { useView } from '@/features/access/use-view';

/** The lists of People, each with the icon of its link. */
const ICONS = {
  staff: GroupIcon,
  students: SchoolIcon,
  parents: FamilyRestroomIcon,
  vacancies: PersonSearchIcon,
  'head-teachers': SupervisorAccountIcon,
  'student-comments': ForumIcon,
} satisfies Record<string, PageIcon>;

interface PeopleLink {
  key: keyof typeof ICONS;
  to: LinkProps['to'];
  title: string;
  /** The area of the permission table the page belongs to. */
  area: string;
}

/**
 * The entry of the menu item "People" (docs/spec/04-people.md): one link per
 * list that is built, shown when the permission table lets the active role
 * view its area. Staff came with task 2.2a, vacancies with 2.2b, Head Teachers with 2.3b-2 (the accounts never used of 2.3c-1 were removed by 11.40), students with 2.4a, the parents with 2.5a;
 * relatives come with task 2.5.
 */
export function PeoplePage() {
  const { t } = useTranslation();
  const { role } = useView();
  const all: PeopleLink[] = [
    {
      key: 'staff',
      to: '/people/staff',
      title: t('people.staffLink'),
      area: 'staff',
    },
    {
      key: 'students',
      to: '/people/students',
      title: t('people.studentsLink'),
      area: 'students',
    },
    // Task 2.5a: the relatives of the students of the branch.
    {
      key: 'parents',
      to: '/people/parents',
      title: t('people.parentsLink'),
      area: 'relatives',
    },
    {
      key: 'vacancies',
      to: '/people/vacancies',
      title: t('people.vacanciesLink'),
      area: 'vacancies',
    },
    {
      key: 'head-teachers',
      to: '/people/head-teachers',
      title: t('people.headTeachersLink'),
      area: 'head_teachers',
    },
    // Task 11.53: the comments and notes on the students of a class.
    {
      key: 'student-comments',
      to: '/people/student-comments',
      title: t('people.studentCommentsLink'),
      area: 'student_comments',
    },
  ];
  const links = all.filter(
    (link) => role !== null && permits(PERMISSIONS, role, link.area, 'view'),
  );
  return (
    <>
      <PageHeader title={t('people.title')} breadcrumbs={[{ label: t('home.title'), to: '/' }]} />
      {links.length === 0 ? (
        <EmptyState title={t('people.noneTitle')} text={t('people.none')} />
      ) : (
        <PageMenu label={t('people.title')}>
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
