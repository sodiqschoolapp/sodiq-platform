import { CLASS_GRADES, classDisplayName, type GroupSetRow } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ListPage } from '@/components/list/list-page';
import type { Column, Filter, ListSearch } from '@/components/list/list-state';
import { MoveGroupIcon } from '@/components/icons';
import { PageLink } from '@/components/page-links';
import { useView } from '@/features/access/use-view';
import { nameOf } from '@/features/setup/setup-api';
import { groupTeacherText } from './group-teacher';
import { groupSetsQuery } from './groups-api';

/** The classes of a set as a cell: "7 Yale, 7 Oxford, 7 Princeton". */
const classesText = (set: GroupSetRow): string =>
  set.classes.map((one) => classDisplayName(one.grade, one.name)).join(', ');

interface GroupSetsListProps {
  search: ListSearch;
  onSearchChange: (next: ListSearch, how: 'push' | 'replace') => void;
  /** "Archived groups appear under a switch, as before" (`05`, Group sets). */
  archived: boolean;
  toolbar?: React.ReactNode;
  /** The archived switch, behind the list's Filters button (owner, 4 December 2026). */
  pageFilters?: { content: React.ReactNode; inUse: number };
}

/**
 * The Groups page by set (`05`, Group sets; task 11.29): one row per set with the subject, the
 * classes, the number of groups and the students placed, not placed and exempt in no group
 * today; the row opens to its groups and to the set's page. Filters: subject, grade, teacher and
 * "with students not placed". The sets the reader sees are the server's (its scope).
 */
export function GroupSetsList({
  search,
  onSearchChange,
  archived,
  toolbar,
  pageFilters,
}: GroupSetsListProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { branchId } = useView();
  const number = useMemo(() => new Intl.NumberFormat(language), [language]);
  const sets = useQuery(groupSetsQuery(branchId, archived ? { archived: 'true' } : {}));

  const columns = useMemo(
    (): Column<GroupSetRow>[] => [
      {
        key: 'subject',
        header: t('groups.set.subject'),
        cell: (row) => nameOf(row.subject.names, language),
        sortValue: (row) => nameOf(row.subject.names, language),
        searchText: (row) => nameOf(row.subject.names, language),
        opens: true,
      },
      {
        key: 'classes',
        header: t('groups.set.classes'),
        cell: (row) => classesText(row),
        sortValue: (row) => classesText(row),
        searchText: (row) => classesText(row),
      },
      {
        key: 'groups',
        header: t('groups.set.groupCount'),
        cell: (row) => number.format(row.groups.length),
        sortValue: (row) => row.groups.length,
        numeric: true,
      },
      {
        key: 'placed',
        header: t('groups.set.placed'),
        cell: (row) => number.format(row.placed),
        sortValue: (row) => row.placed,
        numeric: true,
      },
      {
        key: 'notPlaced',
        header: t('groups.set.notPlaced'),
        cell: (row) => number.format(row.notPlaced),
        sortValue: (row) => row.notPlaced,
        numeric: true,
      },
      {
        key: 'exempt',
        header: t('groups.set.exemptCount'),
        cell: (row) => number.format(row.exemptNoGroup),
        sortValue: (row) => row.exemptNoGroup,
        numeric: true,
      },
    ],
    [t, number, language],
  );

  const filters = useMemo((): Filter<GroupSetRow>[] => {
    const rows = sets.data?.sets ?? [];
    const subjects = [
      ...new Map(rows.map((row) => [row.subject.id, nameOf(row.subject.names, language)])),
    ].map(([value, label]) => ({ value, label }));
    const teachers = [
      ...new Map(
        rows.flatMap((row) =>
          row.groups.flatMap((group) =>
            group.teacher?.kind === 'person' && group.teacher.name !== null
              ? [[group.teacher.id, group.teacher.name] as const]
              : [],
          ),
        ),
      ),
    ].map(([value, label]) => ({ value, label }));
    return [
      {
        key: 'subject',
        label: t('groups.set.subject'),
        options: subjects,
        matches: (row, value) => row.subject.id === value,
      },
      {
        key: 'grade',
        label: t('groups.grade'),
        options: CLASS_GRADES.map((grade) => ({
          value: String(grade),
          label: t('groups.gradeOption', { grade: number.format(grade) }),
        })),
        matches: (row, value) => row.classes.some((one) => one.grade === Number(value)),
      },
      {
        key: 'teacher',
        label: t('groups.set.teacherFilter'),
        options: teachers,
        matches: (row, value) => row.groups.some((group) => group.teacher?.id === value),
      },
      {
        key: 'notPlaced',
        label: t('groups.set.notPlaced'),
        options: [{ value: 'yes', label: t('groups.set.withNotPlaced') }],
        matches: (row) => row.notPlaced > 0,
      },
    ];
  }, [t, number, language, sets.data]);

  return (
    <>
      {toolbar}
      <ListPage
        listId="group-sets"
        pageFilters={pageFilters}
        caption={t('groups.set.caption')}
        rows={sets.data?.sets}
        error={sets.error ?? undefined}
        onRetry={() => {
          void sets.refetch();
        }}
        rowId={(row) => row.key}
        rowName={(row) => `${nameOf(row.subject.names, language)} · ${classesText(row)}`}
        columns={columns}
        filters={filters}
        search={search}
        onSearchChange={onSearchChange}
        empty={{ title: t('groups.emptyTitle'), text: t('groups.set.empty') }}
        panel={(row) => (
          <div className="grid gap-3">
            <div>
              <PageLink
                to="/groups/sets/$groupId"
                params={{ groupId: row.key }}
                icon={MoveGroupIcon}
              >
                {t('groups.set.open')}
              </PageLink>
            </div>
            <ul className="grid gap-2">
              {row.groups.map((group) => (
                <li key={group.id} className="grid gap-0.5 text-sm">
                  <Link
                    to="/groups"
                    search={{ by: 'groups', open: group.id }}
                    className="text-link"
                  >
                    {group.name}
                  </Link>
                  <span className="text-muted-foreground">
                    {group.classes.map((one) => classDisplayName(one.grade, one.name)).join(', ')}
                  </span>
                  <span className="text-muted-foreground">
                    {groupTeacherText(t, group)} ·{' '}
                    {t('groups.placement.groupLine', {
                      members: number.format(group.students),
                      max: number.format(group.maxSize),
                      free: number.format(group.maxSize - group.students),
                    })}
                  </span>
                  {group.archived && (
                    <span className="text-muted-foreground">{t('groups.archived')}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      />
    </>
  );
}
