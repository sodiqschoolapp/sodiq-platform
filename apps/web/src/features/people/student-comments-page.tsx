import { listName, type StudentCommentsClass } from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { SelectField } from '@/components/field';
import { ListPage } from '@/components/list/list-page';
import { listSearch, type Column, type ListSearch } from '@/components/list/list-state';
import { PageHeader } from '@/components/page-header';
import { useView } from '@/features/access/use-view';
import { momentText } from '@/lib/dates';
import { PeopleTabs } from './people-tabs';
import { StudentComments } from './student-comments';
import { studentCommentsClassQuery } from './student-comments-api';

type Row = StudentCommentsClass['students'][number];

export type StudentCommentsSearch = ListSearch & { class?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function studentCommentsSearch(search: Record<string, unknown>): StudentCommentsSearch {
  const result: StudentCommentsSearch = listSearch(search);
  if (typeof search.class === 'string' && UUID.test(search.class)) result.class = search.class;
  return result;
}

const typedName = (row: Pick<Row, 'firstName' | 'lastName'>) => `${row.firstName} ${row.lastName}`;

/**
 * The Student comments page (task 11.53; `04`, Student comments page): a class
 * of the reader's chosen above the list, its students with the count of the
 * journals' comments and of the notes, and a student's comments and notes in
 * the side panel. The server answers the classes the reader may choose (every
 * class of the branch, or a Tutor's and a Class teacher's own) and the first of
 * them when none is named.
 */
export function StudentCommentsPage(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const search: StudentCommentsSearch = useSearch({ from: '/app/people/student-comments' });
  const { branchId } = useView();
  const answer = useQuery(studentCommentsClassQuery(branchId, search.class));
  const go = (next: StudentCommentsSearch, how: 'push' | 'replace' = 'push') => {
    void navigate({
      to: '/people/student-comments',
      search: next,
      replace: how === 'replace',
      resetScroll: false,
    });
  };
  const keep = search.class === undefined ? {} : { class: search.class };
  // A class named by an old address that is gone or no longer the reader's (another branch's,
  // a Tutor's former class): the page falls back to the default class, in place of a refusal
  // that a retry never changes (spec review of task 11.53).
  const staleClass =
    search.class !== undefined &&
    answer.error instanceof ApiFailure &&
    (answer.error.code === 'not_found' || answer.error.code === 'student_comments_scope');
  useEffect(() => {
    if (!staleClass) return;
    const rest: StudentCommentsSearch = { ...search };
    delete rest.class;
    delete rest.open;
    go(rest, 'replace');
    // `go` and `search` are read when the class turns stale, once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staleClass]);
  const columns = useMemo(
    (): Column<Row>[] => [
      {
        key: 'name',
        header: t('people.studentComments.student'),
        cell: (row) => listName(row),
        sortValue: (row) => listName(row),
        searchText: (row) => `${listName(row)} ${row.uid}`,
        opens: true,
        fixed: true,
      },
      {
        key: 'uid',
        header: t('people.studentComments.uid'),
        cell: (row) => row.uid,
        sortValue: (row) => row.uid,
      },
      {
        key: 'journalComments',
        header: t('people.studentComments.journalCount'),
        cell: (row) => row.journalComments,
        sortValue: (row) => row.journalComments,
        numeric: true,
      },
      {
        // Task 11.59: the comments for the tutor still open.
        key: 'openForTutor',
        header: t('people.studentComments.openForTutor'),
        cell: (row) => row.openForTutor,
        sortValue: (row) => row.openForTutor,
        numeric: true,
      },
      {
        key: 'notes',
        header: t('people.studentComments.noteCount'),
        cell: (row) => row.notes,
        sortValue: (row) => row.notes,
        numeric: true,
      },
      {
        key: 'latest',
        header: t('people.studentComments.latest'),
        cell: (row) =>
          row.latestAt === null
            ? t('people.report.empty')
            : momentText(i18n.language, row.latestAt),
        sortValue: (row) => row.latestAt,
      },
    ],
    [t, i18n.language],
  );
  const data = answer.data;
  const classes = data?.classes ?? [];
  return (
    <>
      <PageHeader
        title={t('people.studentComments.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('people.title'), to: '/people' },
        ]}
      />
      <PeopleTabs current="student-comments" />
      <div className="grid gap-4">
        {data !== undefined && classes.length > 0 && (
          <div className="w-56">
            <SelectField
              label={t('people.studentComments.class')}
              value={data.classId ?? ''}
              options={classes.map((one) => ({ value: one.id, label: one.name }))}
              onChange={(event) => {
                // Another class: its students, none of them open.
                go({ class: event.target.value });
              }}
            />
          </div>
        )}
        <ListPage
          listId="people-student-comments"
          caption={t('people.studentComments.title')}
          rows={data?.students}
          error={answer.isError && !staleClass ? answer.error : undefined}
          onRetry={() => void answer.refetch()}
          rowId={(row) => row.id}
          rowName={(row) => listName(row)}
          panelName={typedName}
          columns={columns}
          search={search}
          onSearchChange={(next: ListSearch, how) => {
            go({ ...next, ...keep }, how);
          }}
          empty={{
            title: t('people.studentComments.title'),
            text:
              data !== undefined && classes.length === 0
                ? t('people.studentComments.noClasses')
                : t('people.studentComments.noStudents'),
          }}
          panel={(row) => <StudentComments studentId={row.id} name={typedName(row)} />}
        />
      </div>
    </>
  );
}
