import {
  listName,
  AUDIT_GROUPS,
  AUDIT_PERSON_KINDS,
  AUDIT_SCOPES,
  permits,
  PERMISSIONS,
  type AuditEntryAnswer,
  type AuditPersonKind,
} from '@sodiq/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { DateField, SelectField } from '@/components/field';
import { ListPage } from '@/components/list/list-page';
import { type Column, type ListSearch } from '@/components/list/list-state';
import { PageHeader } from '@/components/page-header';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useView } from '@/features/access/use-view';
import { relativesQuery, staffQuery, studentsQuery } from '@/features/people/people-api';
import { auditEntriesQuery } from './audit-api';
import { filtersOf, personOf, type AuditSearch } from './audit-search';
import { actionName, EntryPanel, recordTypeName } from './entry-panel';
import { formatMoment } from '@/lib/dates';
import { withVia } from '../../lib/via-key';

/** The people of one kind the reader may open in the branch, by name, for the person filter. */
function usePeople(kind: AuditPersonKind | undefined, branchId: string | null) {
  const { role } = useView();
  const views = (area: string) => role !== null && permits(PERMISSIONS, role, area, 'view');
  const staff = useQuery({
    ...staffQuery(branchId),
    enabled: branchId !== null && kind === 'staff' && views('staff'),
  });
  const students = useQuery({
    ...studentsQuery(branchId),
    enabled: branchId !== null && kind === 'student' && views('students'),
  });
  const relatives = useQuery({
    ...relativesQuery(branchId),
    enabled: branchId !== null && kind === 'relative' && views('relatives'),
  });
  const people =
    kind === 'staff'
      ? staff.data?.staff.map((person) => ({
          id: person.id,
          name: listName(person),
        }))
      : kind === 'student'
        ? students.data?.students.map((one) => ({
            id: one.id,
            name: listName(one),
          }))
        : kind === 'relative'
          ? relatives.data?.relatives.map((one) => ({ id: one.id, name: one.fullName }))
          : [];
  // The list the filter reads, so that it tells loading from failure.
  const active = kind === 'staff' ? staff : kind === 'student' ? students : relatives;
  return {
    people: people?.sort((a, b) => a.name.localeCompare(b.name)),
    error: kind === undefined ? null : active.error,
    retry: () => {
      void active.refetch();
    },
  };
}

/**
 * The Audit log (edge/people-roles-accounts, Personal data and the audit log:
 * "It can be searched by person, record and date"; task 2.6a). The shared
 * list, with the search the server answers in the address beside the list
 * state, and the next page loaded with "Load more" (decision 8). The Super
 * Admin chooses the log (decision 4); the server decides what each reader
 * reads and hides.
 */
export function AuditPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const search: AuditSearch = useSearch({ from: '/app/audit' });
  const { branchId, branches } = useView();
  const filters = filtersOf(search);
  const entries = useInfiniteQuery(auditEntriesQuery(branchId, filters));
  const first = entries.data?.pages[0];
  const rows = useMemo(() => entries.data?.pages.flatMap((page) => page.entries), [entries.data]);
  // The server says whether the reader may choose the log (not the role shown).
  const superAdmin = first?.chooseScope === true;
  const person = personOf(search.person);
  const kind = person?.kind ?? search.personKind;
  const people = usePeople(kind, branchId);
  const options = people.people ?? [];
  // A person of the address that the list does not hold (another branch's,
  // or one who left it) stays chosen, named as such: the field shows what the
  // server searches.
  const elsewhere =
    person !== undefined &&
    people.people !== undefined &&
    !options.some((one) => one.id === person.id);

  const setFilters = (patch: Partial<AuditSearch>): void => {
    const next: Record<string, unknown> = { ...search, ...patch, open: undefined };
    void navigate({
      to: '/audit',
      search: Object.fromEntries(
        Object.entries(next).filter(([, value]) => value !== undefined && value !== ''),
      ),
    });
  };

  const columns = useMemo((): Column<AuditEntryAnswer>[] => {
    const named = (value: { name: string | null } | null, none: string) =>
      value === null ? none : (value.name ?? t('audit.unnamed'));
    const branchName = (row: AuditEntryAnswer) =>
      row.branchId === null
        ? t('audit.schoolWide')
        : (branches.find((one) => one.id === row.branchId)?.name ?? '');
    return [
      {
        key: 'when',
        header: t('audit.when'),
        cell: (row) => formatMoment(i18n.language, row.occurredAt),
        sortValue: (row) => row.occurredAt,
        opens: true,
      },
      {
        key: 'action',
        header: t('audit.action'),
        cell: (row) => actionName(t, row.action),
        sortValue: (row) => actionName(t, row.action),
        searchText: (row) => actionName(t, row.action),
      },
      {
        key: 'who',
        header: t('audit.who'),
        cell: (row) =>
          withVia(t, named(row.actor, t('audit.system')), row.viaKey, row.viaAssistant),
        sortValue: (row) => named(row.actor, t('audit.system')),
        searchText: (row) =>
          withVia(t, named(row.actor, t('audit.system')), row.viaKey, row.viaAssistant),
      },
      {
        key: 'about',
        header: t('audit.about'),
        cell: (row) => named(row.person, ''),
        searchText: (row) => named(row.person, ''),
      },
      {
        key: 'record',
        header: t('audit.record'),
        cell: (row) =>
          row.record === null
            ? ''
            : [recordTypeName(t, row.record.type), row.record.name]
                .filter((part) => part !== null)
                .join(': '),
        searchText: (row) => row.record?.name ?? '',
      },
      ...(superAdmin
        ? [
            {
              key: 'branch',
              header: t('audit.branch'),
              cell: branchName,
              sortValue: branchName,
            },
          ]
        : []),
    ];
  }, [t, i18n.language, branches, superAdmin]);

  const open = (next: ListSearch, how: 'push' | 'replace'): void => {
    void navigate({
      to: '/audit',
      search: { ...filters, ...next },
      replace: how === 'replace',
      resetScroll: false,
    });
  };

  const recordFilter =
    search.recordType === undefined ? null : recordTypeName(t, search.recordType);

  // What was done and by whom narrow the log the server answers: behind the list's Filters button
  // (owner, 4 December 2026). The dates and the scope say which log is read and stay above it.
  const pageFilters = {
    inUse: (search.group === undefined ? 0 : 1) + (kind === undefined ? 0 : 1),
    content: (
      <>
        <SelectField
          label={t('audit.group')}
          value={search.group ?? ''}
          options={[
            { value: '', label: t('list.all') },
            ...AUDIT_GROUPS.map((group) => ({ value: group, label: t(`audit.groups.${group}`) })),
          ]}
          onChange={(event) => {
            const group = AUDIT_GROUPS.find((one) => one === event.target.value);
            setFilters({ group });
          }}
        />
        <SelectField
          label={t('audit.personKind')}
          value={kind ?? ''}
          options={[
            { value: '', label: t('audit.anyone') },
            ...AUDIT_PERSON_KINDS.map((kind) => ({
              value: kind,
              label: t(`audit.personKinds.${kind}`),
            })),
          ]}
          onChange={(event) => {
            // A kind without a person yet: the list of that kind is offered.
            setFilters({
              person: undefined,
              personKind: AUDIT_PERSON_KINDS.find((one) => one === event.target.value),
            });
          }}
        />
        {kind !== undefined && (
          <SelectField
            label={t('audit.person')}
            value={person?.id ?? ''}
            disabled={people.people === undefined && people.error === null}
            options={[
              {
                value: '',
                label:
                  people.people === undefined && people.error === null
                    ? t('app.loading')
                    : t('audit.choose'),
              },
              ...(elsewhere ? [{ value: person.id, label: t('audit.personElsewhere') }] : []),
              ...options.map((one) => ({ value: one.id, label: one.name })),
            ]}
            onChange={(event) => {
              setFilters(
                event.target.value === ''
                  ? { person: undefined, personKind: kind }
                  : { person: `${kind}:${event.target.value}`, personKind: undefined },
              );
            }}
          />
        )}
        {people.error !== null && <ErrorState error={people.error} onRetry={people.retry} />}
      </>
    ),
  };

  return (
    <>
      <PageHeader title={t('audit.title')} breadcrumbs={[{ label: t('home.title'), to: '/' }]} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <DateField
          label={t('audit.from')}
          value={search.from ?? first?.from ?? ''}
          onChange={(event) => {
            setFilters({ from: event.target.value || undefined });
          }}
        />
        <DateField
          label={t('audit.to')}
          value={search.to ?? first?.to ?? ''}
          onChange={(event) => {
            setFilters({ to: event.target.value || undefined });
          }}
        />
        {superAdmin && (
          <SelectField
            label={t('audit.scope')}
            value={search.scope ?? 'branch'}
            options={AUDIT_SCOPES.map((scope) => ({
              value: scope,
              label: t(`audit.scopes.${scope}`),
            }))}
            onChange={(event) => {
              const scope = AUDIT_SCOPES.find((one) => one === event.target.value);
              setFilters({ scope: scope === 'branch' ? undefined : scope });
            }}
          />
        )}
        {recordFilter !== null && (
          <div className="flex items-center gap-2 text-sm">
            <span>{t('audit.onlyRecordOf', { name: recordFilter })}</span>
            <Button
              variant="ghost"
              onClick={() => {
                setFilters({ recordType: undefined, recordId: undefined });
              }}
            >
              {t('audit.clear')}
            </Button>
          </div>
        )}
      </div>
      <ListPage
        listId="audit"
        pageFilters={pageFilters}
        caption={t('audit.caption')}
        rows={rows}
        error={entries.error ?? undefined}
        onRetry={() => {
          void entries.refetch();
        }}
        rowId={(row) => row.id}
        rowName={(row) => actionName(t, row.action)}
        columns={columns}
        search={search}
        onSearchChange={open}
        empty={{ title: t('audit.emptyTitle'), text: t('audit.empty') }}
        panel={(row) => <EntryPanel key={row.id} entry={row} />}
        more={
          entries.hasNextPage
            ? {
                onMore: () => {
                  void entries.fetchNextPage();
                },
                loading: entries.isFetchingNextPage,
              }
            : undefined
        }
      />
    </>
  );
}
