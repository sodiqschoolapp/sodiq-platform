import {
  classDisplayName,
  listName,
  nextDay,
  PERMISSIONS,
  permits,
  type GroupMember,
  type GroupSetBoard,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { SaveCancelled } from '@/components/form/save-cancelled';
import { DateField, SelectField } from '@/components/field';
import { FailureAlert } from '@/components/failure-alert';
import { ListPage, type BulkAction } from '@/components/list/list-page';
import type { Column, ListSearch } from '@/components/list/list-state';
import { GroupWorkIcon } from '@/components/icons';
import { PageHeader } from '@/components/page-header';
import { PageLink } from '@/components/page-links';
import { ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import { useView } from '@/features/access/use-view';
import { useJournalEntries } from '@/features/people/journal-entries';
import { invalidateStudents } from '@/features/people/people-api';
import { nameOf } from '@/features/setup/setup-api';
import { schoolDateText } from '@/lib/dates';
import { refusedNames } from './class-members';
import {
  groupMembersQuery,
  groupSetQuery,
  invalidateGroups,
  placeAutomatically,
  placeInGroup,
  takeOutMember,
  withdrawGroupMember,
} from './groups-api';

type NotPlaced = GroupSetBoard['notPlaced'][number];
type SetGroup = GroupSetBoard['groups'][number];

/** What an action of the page did: how many students went in, or the failure. */
type Outcome =
  | { kind: 'placed' | 'automatic'; count: number }
  | { kind: 'takenOut' | 'removed' | 'moved' | 'withdrawn' }
  | { kind: 'failed'; error: unknown };

/** "English · 7 Yale, 7 Oxford, 7 Princeton" (`05`, Group sets). */
export const setName = (
  set: Pick<GroupSetBoard, 'subject' | 'classes'>,
  language: string,
): string =>
  `${nameOf(set.subject.names, language)} · ${set.classes
    .map((one) => classDisplayName(one.grade, one.name))
    .join(', ')}`;

/**
 * The set's page (`05`, Group sets; task 11.29): the groups of the set side by side with their
 * teacher, members, free seats and sex rule; the students of the set's classes not placed on a
 * date (today by default), ticked into a group from that date or placed automatically; the
 * exempt students in no group with the exemption's kind and dates. A member is moved to another
 * group of the set, taken out of the group, or a planned placement withdrawn. "Exempt from this
 * subject" opens the exemption form with the subject and the ticked students filled in, for the
 * Academic Vice Principal and the Super Admin. The buttons follow the role; the server decides.
 */
export function GroupSetPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const navigate = useNavigate();
  const { groupId } = useParams({ from: '/app/groups/sets/$groupId' });
  const search = useSearch({ from: '/app/groups/sets/$groupId' });
  const { role, branchId } = useView();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const number = useMemo(() => new Intl.NumberFormat(language), [language]);
  const canPlace = role !== null && permits(PERMISSIONS, role, 'group_transfers', 'edit');
  const canExempt = role !== null && permits(PERMISSIONS, role, 'exemptions', 'create');
  const [typedOn, setTypedOn] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const board = useQuery(groupSetQuery(branchId, groupId, typedOn ?? ''));
  // A cleared date falls back to today (.claude/rules/web.md).
  const on = typedOn !== null && typedOn !== '' ? typedOn : (board.data?.today ?? '');
  const refresh = () =>
    Promise.all([invalidateGroups(queryClient), invalidateStudents(queryClient)]);
  const nameOfStudent = (id: string) => {
    const found = board.data?.notPlaced.find((one) => one.id === id);
    return found === undefined ? undefined : listName(found);
  };

  const place = useMutation({
    mutationFn: (input: { groupId: string; rows: NotPlaced[] }) =>
      placeInGroup(input.groupId, {
        students: input.rows.map((row) => ({ id: row.id })),
        from: on,
      }),
    onSuccess: (_answer, input) => {
      setOutcome({ kind: 'placed', count: input.rows.length });
    },
    onError: (error) => {
      setOutcome({ kind: 'failed', error });
    },
    onSettled: refresh,
  });
  const automatic = useMutation({
    mutationFn: async () => {
      const count = board.data?.notPlaced.length ?? 0;
      const go = await confirm({
        title: t('groups.placement.automaticTitle'),
        text: t('groups.set.automaticText', { count, n: number.format(count) }),
        names: (board.data?.notPlaced ?? []).map((one) => listName(one)),
        action: t('groups.placement.automatic'),
      });
      return go ? placeAutomatically(groupId, { from: on }) : null;
    },
    onSuccess: (answer) => {
      if (answer !== null) setOutcome({ kind: 'automatic', count: answer.placed.length });
    },
    onError: (error) => {
      setOutcome({ kind: 'failed', error });
    },
    onSettled: refresh,
  });

  const columns = useMemo(
    (): Column<NotPlaced>[] => [
      {
        key: 'uid',
        header: t('people.students.uid'),
        cell: (row) => row.uid ?? '—',
        sortValue: (row) => row.uid ?? '',
        searchText: (row) => row.uid ?? '',
      },
      {
        key: 'name',
        header: t('groups.placement.student'),
        cell: (row) => listName(row),
        sortValue: (row) => `${row.lastName} ${row.firstName}`,
        searchText: (row) => listName(row),
        opens: true,
      },
      {
        key: 'class',
        header: t('groups.placement.class'),
        cell: (row) => classDisplayName(row.class.grade, row.class.name),
        sortValue: (row) => `${String(row.class.grade).padStart(2, '0')} ${row.class.name}`,
        searchText: (row) => classDisplayName(row.class.grade, row.class.name),
      },
    ],
    [t],
  );

  const bulkActions = useMemo((): BulkAction<NotPlaced>[] => {
    const groups = (board.data?.groups ?? []).filter((group) => !group.archived);
    const placing: BulkAction<NotPlaced>[] = canPlace
      ? groups.map((group) => ({
          key: `place:${group.id}`,
          label: t('groups.placement.putInto', { group: group.name }),
          confirm: () => ({
            title: t('groups.placement.putIntoTitle', { group: group.name }),
            text: t('groups.placement.putIntoText', { date: schoolDateText(on, language) }),
            action: t('groups.placement.putInto', { group: group.name }),
          }),
          run: (rows: NotPlaced[]) => {
            setOutcome(null);
            place.mutate({ groupId: group.id, rows });
          },
        }))
      : [];
    const exempting: BulkAction<NotPlaced>[] =
      canExempt && board.data !== undefined
        ? [
            {
              key: 'exempt',
              label: t('groups.set.exempt'),
              run: (rows: NotPlaced[]) => {
                void navigate({
                  to: '/journal/exemptions',
                  search: {
                    create: 'true',
                    students: rows.map((row) => row.id).join(','),
                    subject: board.data.subject.id,
                  },
                });
              },
            },
          ]
        : [];
    return [...placing, ...exempting];
  }, [board.data, canPlace, canExempt, place, t, on, language, navigate]);

  const open = (next: ListSearch, how: 'push' | 'replace'): void => {
    void navigate({
      to: '/groups/sets/$groupId',
      params: { groupId },
      search: next,
      replace: how === 'replace',
      resetScroll: false,
    });
  };

  const header = (
    <PageHeader
      title={board.data === undefined ? t('groups.set.title') : setName(board.data, language)}
      breadcrumbs={[
        { label: t('home.title'), to: '/' },
        { label: t('classes.title'), to: '/classes' },
        { label: t('groups.title'), to: '/groups' },
      ]}
      related={
        <PageLink to="/groups" icon={GroupWorkIcon}>
          {t('groups.title')}
        </PageLink>
      }
    />
  );

  if (board.isError) {
    return (
      <>
        {header}
        <ErrorState
          error={board.error}
          onRetry={() => {
            void board.refetch();
          }}
        />
      </>
    );
  }
  if (board.data === undefined) {
    return (
      <>
        {header}
        <LoadingOutline lines={4} />
      </>
    );
  }
  const set = board.data;
  const failedNames = outcome?.kind === 'failed' ? refusedNames(outcome.error, nameOfStudent) : [];

  return (
    <>
      {header}
      <div className={`${PANEL} mb-4 grid gap-4 p-4 sm:grid-cols-3`}>
        <DateField
          label={t('groups.placement.on')}
          value={on}
          onChange={(event) => {
            setTypedOn(event.target.value);
            setOutcome(null);
          }}
        />
      </div>
      {outcome !== null && outcome.kind !== 'failed' && (
        <p role="status" className="mb-3 text-sm">
          {outcome.kind === 'placed'
            ? t('groups.placed', { count: outcome.count, n: number.format(outcome.count) })
            : outcome.kind === 'automatic'
              ? t('groups.placement.placedAutomatically', {
                  count: outcome.count,
                  n: number.format(outcome.count),
                })
              : t(`groups.set.done.${outcome.kind}`)}
        </p>
      )}
      {outcome?.kind === 'failed' && (
        <div className="mb-3 grid gap-2">
          <FailureAlert error={outcome.error} />
          {failedNames.length > 0 && (
            <p className="text-sm">{t('groups.refusedNames', { names: failedNames.join(', ') })}</p>
          )}
        </div>
      )}
      <section className="mb-4 grid gap-3" aria-label={t('groups.set.groups')}>
        <h2 className={SECTION_TITLE}>{t('groups.set.groups')}</h2>
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {set.groups.map((group) => (
            <li key={group.id} className={`${PANEL} grid content-start gap-2 p-4`}>
              <SetGroupCard
                group={group}
                groups={set.groups}
                today={set.today}
                canPlace={canPlace}
                onDone={(kind) => {
                  setOutcome({ kind });
                  void refresh();
                }}
                onFailed={(error) => {
                  setOutcome({ kind: 'failed', error });
                }}
              />
            </li>
          ))}
        </ul>
      </section>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid content-start gap-3">
          <h2 className={SECTION_TITLE}>{t('groups.set.notPlaced')}</h2>
          {canPlace && set.notPlaced.length > 0 && set.groups.some((group) => !group.archived) && (
            <div>
              <Button
                disabled={automatic.isPending}
                onClick={() => {
                  setOutcome(null);
                  automatic.mutate();
                }}
              >
                {t('groups.placement.automatic')}
              </Button>
            </div>
          )}
          <ListPage
            listId="group-set"
            caption={t('groups.set.notPlacedCaption')}
            rows={set.notPlaced}
            rowId={(row) => row.id}
            rowName={(row) => listName(row)}
            columns={columns}
            search={search}
            onSearchChange={open}
            bulkActions={bulkActions}
            empty={{
              title: t('groups.placement.emptyTitle'),
              text: t('groups.placement.empty'),
            }}
            panel={(row) => (
              <dl className="grid gap-3">
                {(
                  [
                    [t('people.students.uid'), row.uid],
                    [
                      t('groups.placement.class'),
                      classDisplayName(row.class.grade, row.class.name),
                    ],
                    [t('groups.from'), schoolDateText(row.from, language)],
                  ] as const
                ).map(([term, value]) => (
                  <div key={term} className="grid gap-0.5">
                    <dt className="text-sm text-muted-foreground">{term}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          />
          {set.othersCount > 0 && (
            <p className="text-sm text-muted-foreground">
              {t('groups.set.othersCount', {
                count: set.othersCount,
                n: number.format(set.othersCount),
              })}
            </p>
          )}
        </div>
        <section className={`${PANEL} grid content-start gap-3 p-4`}>
          <h2 className={SECTION_TITLE}>{t('groups.set.exemptNoGroup')}</h2>
          {set.exemptNoGroup.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('groups.set.noExempt')}</p>
          ) : (
            <ul className="grid gap-2">
              {set.exemptNoGroup.map((one) => (
                <li key={one.id} className="grid gap-0.5 text-sm">
                  <span className="font-semibold">{listName(one)}</span>
                  <span className="text-muted-foreground">
                    {classDisplayName(one.class.grade, one.class.name)}
                  </span>
                  <span className="text-muted-foreground">
                    {t('groups.set.exemptLine', {
                      from: schoolDateText(one.exemption.from, language),
                      until: schoolDateText(one.exemption.until, language),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

interface SetGroupCardProps {
  group: SetGroup;
  groups: readonly SetGroup[];
  today: string;
  canPlace: boolean;
  onDone: (kind: 'takenOut' | 'removed' | 'moved' | 'withdrawn') => void;
  onFailed: (error: unknown) => void;
}

/**
 * One group of the set: its teacher, members and free seats, its sex rule, and for each member
 * "Move", "Take out of the group" and the withdraw of a planned placement.
 */
function SetGroupCard({ group, groups, today, canPlace, onDone, onFailed }: SetGroupCardProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { branchId } = useView();
  const number = useMemo(() => new Intl.NumberFormat(language), [language]);
  const members = useQuery(groupMembersQuery(branchId, group.id));
  const [acting, setActing] = useState<{ member: GroupMember; how: 'move' | 'out' } | null>(null);
  const [from, setFrom] = useState('');
  const [toGroup, setToGroup] = useState('');
  const others = groups.filter((one) => one.id !== group.id && !one.archived);
  // `05`, Group sets: a take-out or a move from a past date meets the entries of the group's
  // journals on or after it, voided with a reason or the date moved past them (as a transfer).
  const { withEntries, dialog } = useJournalEntries({ movesDate: true });

  const act = useMutation({
    mutationFn: async (input: { member: GroupMember; how: 'move' | 'out' | 'withdraw' }) => {
      if (input.how === 'withdraw') {
        await withdrawGroupMember(group.id, input.member.id);
        return 'withdrawn' as const;
      }
      try {
        if (input.how === 'out') {
          const answer = await withEntries((journalEntries) =>
            takeOutMember(group.id, input.member.id, {
              ...(from === '' ? {} : { from }),
              ...(journalEntries === undefined ? {} : { journalEntries }),
            }),
          );
          return answer.result === 'removed' ? ('removed' as const) : ('takenOut' as const);
        }
        await withEntries((journalEntries) =>
          answerOf(
            api.POST('/api/groups/transfers', {
              params: { header: branchHeader() },
              body: {
                studentId: input.member.studentId,
                memberId: input.member.id,
                toGroupId: toGroup === '' ? (others[0]?.id ?? '') : toGroup,
                from: from === '' ? nextDay(today) : from,
                ...(journalEntries === undefined ? {} : { journalEntries }),
              },
            }),
          ),
        );
        return 'moved' as const;
      } catch (error) {
        // The person closed the list of entries: nothing was sent, nothing to say.
        if (error instanceof SaveCancelled) return 'cancelled' as const;
        throw error;
      }
    },
    onSuccess: (kind) => {
      if (kind === 'cancelled') return;
      setActing(null);
      setFrom('');
      onDone(kind);
    },
    onError: onFailed,
  });

  return (
    <>
      {dialog}
      <h3 className={SECTION_TITLE}>{group.name}</h3>
      <p className="text-sm text-muted-foreground">
        {group.classes.map((one) => classDisplayName(one.grade, one.name)).join(', ')}
      </p>
      <p className="text-sm">
        {group.teacher === null
          ? t('groups.set.noTeacher')
          : t('groups.set.teacher', { name: group.teacher.name ?? t('groups.set.vacancy') })}
      </p>
      <p className="text-sm text-muted-foreground">
        {t('groups.placement.groupLine', {
          members: number.format(group.members),
          max: number.format(group.maxSize),
          free: number.format(group.free),
        })}
      </p>
      {group.sex !== null && (
        <p className="text-sm text-muted-foreground">{t(`groups.set.sex.${group.sex}`)}</p>
      )}
      {group.archived && <p className="text-sm text-muted-foreground">{t('groups.archived')}</p>}
      {members.data !== undefined && members.data.members.length > 0 && (
        <ul className="grid gap-2 border-t pt-2">
          {members.data.members.map((member) => (
            <li key={member.id} className="grid gap-1 text-sm">
              <span>
                {member.state === 'planned'
                  ? [
                      listName(member),
                      t('groups.joinsOn', { date: schoolDateText(member.from, language) }),
                    ].join(' · ')
                  : listName(member)}
              </span>
              {canPlace && (
                <div className="flex flex-wrap gap-2">
                  {member.state === 'planned' ? (
                    <Button
                      variant="ghost"
                      disabled={act.isPending}
                      onClick={() => {
                        act.mutate({ member, how: 'withdraw' });
                      }}
                    >
                      {t('groups.withdraw')}
                    </Button>
                  ) : (
                    <>
                      {others.length > 0 && (
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setActing({ member, how: 'move' });
                          }}
                        >
                          {t('groups.set.move')}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setActing({ member, how: 'out' });
                        }}
                      >
                        {t('groups.set.takeOut')}
                      </Button>
                    </>
                  )}
                </div>
              )}
              {acting !== null && acting.member.id === member.id && (
                <div className="grid gap-2 rounded-md border p-2">
                  <p>
                    {acting.how === 'out' ? t('groups.set.takeOutText') : t('groups.set.moveText')}
                  </p>
                  {acting.how === 'move' && (
                    <SelectField
                      label={t('groups.set.toGroup')}
                      value={toGroup === '' ? (others[0]?.id ?? '') : toGroup}
                      onChange={(event) => {
                        setToGroup(event.target.value);
                      }}
                      options={others.map((one) => ({ value: one.id, label: one.name }))}
                    />
                  )}
                  <DateField
                    label={t('groups.set.from')}
                    value={from === '' ? nextDay(today) : from}
                    onChange={(event) => {
                      setFrom(event.target.value);
                    }}
                  />
                  <div className="flex gap-2">
                    <Button
                      disabled={act.isPending}
                      onClick={() => {
                        act.mutate({ member, how: acting.how });
                      }}
                    >
                      {acting.how === 'out' ? t('groups.set.takeOut') : t('groups.set.move')}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setActing(null);
                      }}
                    >
                      {t('groups.cancel')}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
