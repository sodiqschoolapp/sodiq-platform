import type { JournalList } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { SelectField } from '@/components/field';
import { ListPage } from '@/components/list/list-page';
import type { Column, Filter, ListSearch } from '@/components/list/list-state';
import {
  DoNotDisturbOnIcon,
  DownloadIcon,
  EventBusyIcon,
  FactCheckIcon,
  LinkOffIcon,
  LockOpenIcon,
  ManageSearchIcon,
  RuleIcon,
} from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink } from '@/components/page-links';
import { Segmented } from '@/components/ui/segmented';
import { useMayView, useView } from '@/features/access/use-view';
import { nameOf } from '@/features/setup/setup-api';
import { SubjectChip } from '@/features/setup/subject-colour';
import { journalExportsQuery, journalsQuery } from './journal-api';
import type { JournalsSearch } from './journal-search';

type Row = JournalList['journals'][number];

/** Whether the teacher is among the journal's teachers of the year (owner, 28 November 2026). */
const teachesIn = (row: Row, teacherId: string): boolean =>
  row.teachers.some((one) => one.id === teacherId);

/** The teachers of a journal, comma-separated, as the server sorts them. */
const teacherNames = (row: Row): string => row.teachers.map((one) => one.name).join(', ');

/** "2026–2027": the years an academic year spans. */
export const yearText = (year: { startDate: string; endDate: string }): string =>
  `${year.startDate.slice(0, 4)}–${year.endDate.slice(0, 4)}`;

/**
 * The Journals page (task 6.2, pull request #210; `07`, Opening a journal:
 * "From the Journals page: tabs Classes and Groups, then the subject"): the
 * journals of the year the role may open, as the server answers them; a row
 * opens its journal.
 */
export function JournalsPage(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const search: JournalsSearch = useSearch({ from: '/app/journal' });
  const { branchId } = useView();
  // Task 6.3: the roles that read the reasons of absence reach their page from here.
  const absences = useMayView('absence_reasons');
  // Task 8.4: the unlock requests and the branch-wide extension.
  const unlocks = useMayView('journal_unlocks');
  const exemptions = useMayView('exemptions');
  // Task 8.7: the counts per teacher and the orphan lessons.
  const discipline = useMayView('journal_discipline');
  const orphans = useMayView('journal_orphans');
  // Task 9.2a: the closing checklist of a quarter.
  const closing = useMayView('quarter_closing');
  // Task 8.9: the export of the branch (decision 3: the server answers who may) and the support view.
  const exportsList = useQuery(journalExportsQuery(branchId));
  const branchExports = exportsList.data?.canExportBranch === true;
  const support = useMayView('journal_support');
  const list = useQuery(journalsQuery(branchId, search.year ?? null));
  const language = i18n.language;
  const journals = list.data?.journals;
  const teacherId = search.f?.teacher;
  // Owner, 28 November 2026: a link to a teacher's journals names no tab; it opens on Groups
  // when every journal of the teacher is a group's, so the list is never empty for nothing.
  const groupsOnly =
    search.tab === undefined &&
    teacherId !== undefined &&
    journals !== undefined &&
    !journals.some((row) => row.unit.kind === 'class' && teachesIn(row, teacherId)) &&
    journals.some((row) => row.unit.kind === 'group' && teachesIn(row, teacherId));
  const tab = search.tab ?? (groupsOnly ? 'group' : 'class');

  const subjectName = useMemo(() => (row: Row) => nameOf(row.subject.names, language), [language]);

  const columns = useMemo(
    (): Column<Row>[] => [
      {
        key: 'unit',
        header: tab === 'class' ? t('journal.page.class') : t('journal.page.group'),
        cell: (row) => row.unit.name,
        sortValue: (row) => row.unit.name,
        searchText: (row) => `${row.unit.name} ${subjectName(row)}`,
        opens: true,
        fixed: true,
      },
      {
        key: 'subject',
        header: t('journal.page.subject'),
        cell: (row) => <SubjectChip colour={row.subject.colour} name={subjectName(row)} />,
        sortValue: subjectName,
      },
      {
        key: 'teachers',
        header: t('journal.page.teachers'),
        cell: teacherNames,
        sortValue: (row) => teacherNames(row) || null,
        searchText: teacherNames,
        narrow: true,
      },
    ],
    [t, tab, subjectName],
  );

  const rows = useMemo(() => journals?.filter((row) => row.unit.kind === tab), [journals, tab]);

  const filters = useMemo(
    (): Filter<Row>[] => [
      {
        key: 'subject',
        label: t('journal.page.subject'),
        options: [
          ...new Map((journals ?? []).map((row) => [row.subject.id, subjectName(row)])).entries(),
        ]
          .map(([value, label]) => ({ value, label }))
          .sort((a, b) => a.label.localeCompare(b.label, language)),
        matches: (row, value) => row.subject.id === value,
      },
      {
        // Owner, 28 November 2026: the teachers of every journal listed, of both tabs, so that a
        // teacher chosen on one tab stays chosen on the other.
        key: 'teacher',
        label: t('journal.page.teacherFilter'),
        options: [
          ...new Map(
            (journals ?? []).flatMap((row) => row.teachers.map((one) => [one.id, one.name])),
          ).entries(),
        ]
          .map(([value, label]) => ({ value, label }))
          .sort((a, b) => a.label.localeCompare(b.label, language)),
        matches: teachesIn,
      },
      {
        // The classes of the tab: on Groups, a class keeps the groups that draw from it.
        key: 'class',
        label: t('journal.page.class'),
        options: [
          ...new Map(
            (rows ?? []).flatMap((row) => row.unit.classes.map((one) => [one.id, one.name])),
          ).entries(),
        ]
          .map(([value, label]) => ({ value, label }))
          .sort((a, b) => a.label.localeCompare(b.label, language, { numeric: true })),
        matches: (row, value) => row.unit.classes.some((one) => one.id === value),
      },
    ],
    [t, rows, journals, subjectName, language],
  );

  const go = (next: JournalsSearch, how: 'push' | 'replace' = 'push'): void => {
    void navigate({ to: '/journal', search: next, replace: how === 'replace' });
  };
  const keep = {
    ...(search.tab === undefined ? {} : { tab: search.tab }),
    ...(search.year === undefined ? {} : { year: search.year }),
  };
  // The filters stay on a change of tab or year: a teacher or a class means the same on both
  // tabs, and a teacher is often one of another year too.
  const keepFilters = search.f === undefined ? {} : { f: search.f };
  // The tab chosen for a teacher of groups only is written into the address, so that another
  // filter chosen next does not move the list back to Classes.
  // Owner, 3 December 2026: "My journals" and "My class" in one tap, for a person who is a
  // teacher and a Tutor or Class teacher at once (their rights add up, so the list holds both).
  // They set the list's own Teacher or Class filter; any other choice of those filters is "All".
  const own = list.data?.own;
  const mine =
    own?.teacherId != null &&
    (journals ?? []).some((row) => own.teacherId !== null && teachesIn(row, own.teacherId))
      ? own.teacherId
      : null;
  const classNames = new Map(
    (journals ?? []).flatMap((row) => row.unit.classes.map((one) => [one.id, one.name])),
  );
  const myClasses = (own?.classIds ?? []).filter((id) => classNames.has(id));
  const showOptions = [
    { value: 'all', label: t('journal.page.allJournals') },
    ...(mine === null ? [] : [{ value: 'mine', label: t('journal.page.myJournals') }]),
    ...myClasses.slice(0, 2).map((id) => ({
      value: `class:${id}`,
      label:
        myClasses.length === 1
          ? t('journal.page.myClass')
          : t('journal.page.myClassNamed', { name: classNames.get(id) ?? '' }),
    })),
  ];
  const chosenTeacher = search.f?.teacher;
  const chosenClass = search.f?.class;
  const shown =
    mine !== null && chosenTeacher === mine && chosenClass === undefined
      ? 'mine'
      : chosenClass !== undefined &&
          chosenTeacher === undefined &&
          myClasses.slice(0, 2).includes(chosenClass)
        ? `class:${chosenClass}`
        : 'all';
  const show = (value: string): void => {
    const rest = { ...search.f };
    delete rest.teacher;
    delete rest.class;
    const f =
      value === 'mine' && mine !== null
        ? { ...rest, teacher: mine }
        : value.startsWith('class:')
          ? { ...rest, class: value.slice('class:'.length) }
          : rest;
    go({ ...keep, ...(Object.keys(f).length === 0 ? {} : { f }) });
  };

  useEffect(() => {
    if (groupsOnly)
      void navigate({ to: '/journal', search: { ...search, tab: 'group' }, replace: true });
  }, [groupsOnly, navigate, search]);

  return (
    <>
      <PageHeader
        title={t('journal.page.title')}
        breadcrumbs={[{ label: t('home.title'), to: '/' }]}
        related={
          <>
            {absences && (
              <PageLink to="/journal/student-absences" icon={EventBusyIcon}>
                {t('journal.absences.title')}
              </PageLink>
            )}
            {unlocks && (
              <PageLink to="/journal/unlocks" icon={LockOpenIcon}>
                {t('journal.unlocks.title')}
              </PageLink>
            )}
            {exemptions && (
              <PageLink to="/journal/exemptions" icon={DoNotDisturbOnIcon}>
                {t('journal.exemptions.title')}
              </PageLink>
            )}
            {discipline && (
              <PageLink to="/journal/discipline" icon={RuleIcon}>
                {t('journal.discipline.title')}
              </PageLink>
            )}
            {orphans && (
              <PageLink to="/journal/orphans" icon={LinkOffIcon}>
                {t('journal.orphans.title')}
              </PageLink>
            )}
            {closing && (
              <PageLink to="/results/closing" icon={FactCheckIcon}>
                {t('results.closing.title')}
              </PageLink>
            )}
            {branchExports && (
              <PageLink to="/journal/exports" icon={DownloadIcon}>
                {t('journal.exports.title')}
              </PageLink>
            )}
            {support && (
              <PageLink to="/journal/support" icon={ManageSearchIcon}>
                {t('journal.support.title')}
              </PageLink>
            )}
          </>
        }
      />
      <div className="grid gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <Segmented
            label={t('journal.page.tabs')}
            options={[
              { value: 'class', label: t('journal.page.classes') },
              { value: 'group', label: t('journal.page.groups') },
            ]}
            value={tab}
            onChange={(value) => {
              go({ ...keep, ...keepFilters, tab: value });
            }}
          />
          {showOptions.length > 1 && (
            <Segmented
              label={t('journal.page.show')}
              options={showOptions}
              value={shown}
              onChange={show}
            />
          )}
          {list.data !== undefined && list.data.years.length > 1 && (
            <div className="w-48">
              <SelectField
                label={t('journal.page.year')}
                value={list.data.yearId ?? ''}
                options={list.data.years.map((year) => ({ value: year.id, label: yearText(year) }))}
                onChange={(event) => {
                  go({ ...keepFilters, tab, year: event.target.value });
                }}
              />
            </div>
          )}
        </div>
        <ListPage
          listId="journals"
          caption={t('journal.page.caption')}
          rows={rows}
          error={list.error ?? undefined}
          onRetry={() => {
            void list.refetch();
          }}
          rowId={(row) => row.id}
          rowName={(row) => `${row.unit.name} · ${subjectName(row)}`}
          columns={columns}
          filters={filters}
          search={search}
          onSearchChange={(next: ListSearch, how) => {
            go({ ...keep, ...next }, how);
          }}
          onOpenRow={(row) => {
            void navigate({ to: '/journal/$journalId', params: { journalId: row.id } });
          }}
          empty={{ title: t('journal.page.emptyTitle'), text: t('journal.page.empty') }}
        />
      </div>
    </>
  );
}
