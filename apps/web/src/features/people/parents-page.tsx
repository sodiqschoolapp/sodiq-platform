import {
  listName,
  PARENT_ACCOUNT_STATES,
  PARENT_TELEGRAM_FILTERS,
  PERMISSIONS,
  permits,
  phoneText,
  type ParentAccountState,
  type ParentTelegramFilter,
  type RelativeListItem,
} from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ListPage } from '@/components/list/list-page';
import { type Column, type Filter, type ListSearch } from '@/components/list/list-state';
import { useExport } from '@/components/list/use-export';
import { PageHeader } from '@/components/page-header';
import { PageLink } from '@/components/page-links';
import { GroupIcon } from '@/components/icons';
import { buttonVariants } from '@/components/ui/button';
import { useView } from '@/features/access/use-view';
import { ParentLoginsButton } from './parent-logins-dialog';
import { ParentPanel } from './parent-panel';
import { relativesQuery, type RelativeFilters } from './people-api';
import { PeopleTabs } from './people-tabs';

/** The one option of the phone filter (`edge/close-relatives`, row 2; task 2.5b-1). */
const NO_VALID_PHONE = 'no_valid_phone';

const isAccountState = (value: string | undefined): value is ParentAccountState =>
  (PARENT_ACCOUNT_STATES as readonly (string | undefined)[]).includes(value);

const isTelegramFilter = (value: string | undefined): value is ParentTelegramFilter =>
  (PARENT_TELEGRAM_FILTERS as readonly (string | undefined)[]).includes(value);

/**
 * The Parents of the branch (`04`, Close relatives: "The Academic Vice
 * Principal has a Relatives list with search by name and phone"; task 2.5a):
 * the relatives with a student of the branch, each opened in the side panel.
 * The main phone is shown (decision 7); the search takes it only for the
 * readers that may search by phone (`edge/people-roles-accounts`, Ctrl+K row).
 * Relatives are added with their students. Task 11.39: for the readers of Parent accounts the
 * list shows and filters each relative's family account and Telegram, and exports to Excel with
 * the same filters, which the server applies again (`04`, Finding relatives).
 */
export function ParentsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const search = useSearch({ from: '/app/people/parents' });
  const { branchId, role } = useView();
  // Task 11.39: the family account's state, Telegram and the file, for the readers of
  // `parent_accounts` in the role chosen (the server decides again).
  const readsAccounts = role !== null && permits(PERMISSIONS, role, 'parent_accounts', 'view');
  const canExport = role !== null && permits(PERMISSIONS, role, 'parent_accounts', 'export');
  const exporter = useExport<RelativeListItem>('parents', (row) => row.id);
  const canReadDigestLog = role !== null && permits(PERMISSIONS, role, 'digest_log', 'view');
  // Task 11.31: "Logins to make again: N", the Super Admin alone (`parent_logins`).
  const canRemakeLogins = role !== null && permits(PERMISSIONS, role, 'parent_logins', 'view');
  // Task 11.33: brothers and sisters under one responsible relative.
  const canFixFamilies = role !== null && permits(PERMISSIONS, role, 'families', 'view');
  const canSwitchFamilies = role !== null && permits(PERMISSIONS, role, 'family_accounts', 'view');
  // "No valid phone" comes from the server, which knows the active students
  // of the branch (task 2.5b-1, decision 3); so do the family account's state
  // and Telegram (task 11.39), sent only by a reader of Parent accounts.
  const chosen: RelativeFilters = {};
  if (search.f?.phone === NO_VALID_PHONE) {
    chosen.filter = NO_VALID_PHONE;
  }
  const account = search.f?.account;
  if (readsAccounts && isAccountState(account)) {
    chosen.account = account;
  }
  const telegram = search.f?.telegram;
  if (readsAccounts && isTelegramFilter(telegram)) {
    chosen.telegram = telegram;
  }
  const relatives = useQuery(relativesQuery(branchId, chosen));
  const searchesPhone = relatives.data?.searchesPhone === true;
  // Task 11.39: the link to the switch is hidden once the switch is made; the page stays.
  const switchMade = relatives.data?.familyAccountsSwitched !== false;

  const columns = useMemo((): Column<RelativeListItem>[] => {
    const students = (row: RelativeListItem) =>
      row.students.map((student) => listName(student)).join(', ');
    const stateText = (row: RelativeListItem) =>
      row.account === null ? '' : t(`people.relatives.accountStates.${row.account.state}`);
    const telegramText = (row: RelativeListItem) =>
      row.account === null
        ? ''
        : row.account.telegram
          ? t('people.relatives.telegramLinked')
          : t('people.relatives.telegramNotLinked');
    const accountColumns: Column<RelativeListItem>[] = readsAccounts
      ? [
          {
            key: 'account',
            header: t('people.relatives.account'),
            cell: stateText,
            sortValue: stateText,
          },
          {
            key: 'telegram',
            header: t('people.relatives.telegram'),
            cell: telegramText,
            sortValue: telegramText,
          },
        ]
      : [];
    return [
      {
        key: 'name',
        header: t('people.relatives.listName'),
        cell: (row) => row.fullName,
        sortValue: (row) => row.fullName,
        searchText: (row) =>
          // The phone as stored and as shown, so it is found typed with or without spaces.
          searchesPhone && row.phone !== null
            ? `${row.fullName} ${row.phone} ${phoneText(row.phone)}`
            : row.fullName,
        opens: true,
      },
      {
        key: 'phone',
        header: t('people.relatives.phone'),
        cell: (row) =>
          (row.phone === null ? null : phoneText(row.phone)) ??
          t(
            row.phoneInvalidSince === null
              ? 'people.relatives.noPhone'
              : 'people.relatives.noValidPhone',
          ),
      },
      {
        key: 'students',
        header: t('people.relatives.students'),
        cell: students,
        sortValue: students,
        searchText: students,
      },
      {
        key: 'elsewhere',
        header: t('people.relatives.elsewhere'),
        cell: (row) => (row.elsewhere === 0 ? '' : String(row.elsewhere)),
        sortValue: (row) => String(row.elsewhere).padStart(4, '0'),
      },
      ...accountColumns,
    ];
  }, [t, searchesPhone, readsAccounts]);

  const filters = useMemo(
    (): Filter<RelativeListItem>[] => [
      {
        key: 'phone',
        label: t('people.relatives.phone'),
        options: [{ value: NO_VALID_PHONE, label: t('people.relatives.noValidPhoneFilter') }],
        matches: (row) => row.phoneInvalidSince !== null,
      },
      ...(readsAccounts
        ? [
            {
              key: 'account',
              label: t('people.relatives.account'),
              options: PARENT_ACCOUNT_STATES.map((state) => ({
                value: state,
                label: t(`people.relatives.accountStates.${state}`),
              })),
              matches: (row: RelativeListItem, value: string) => row.account?.state === value,
            },
            {
              key: 'telegram',
              label: t('people.relatives.telegram'),
              options: [
                { value: 'linked', label: t('people.relatives.telegramLinked') },
                { value: 'not_linked', label: t('people.relatives.telegramNotLinked') },
              ],
              matches: (row: RelativeListItem, value: string) =>
                row.account !== null && row.account.telegram === (value === 'linked'),
            },
          ]
        : []),
    ],
    [t, readsAccounts],
  );

  const open = (next: ListSearch, how: 'push' | 'replace'): void => {
    void navigate({ to: '/people/parents', search: next, replace: how === 'replace' });
  };

  return (
    <>
      <PageHeader
        title={t('people.relatives.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('people.title'), to: '/people' },
        ]}
        related={
          canFixFamilies || (canSwitchFamilies && !switchMade) ? (
            <>
              {canFixFamilies ? (
                <PageLink to="/people/parents/families" icon={GroupIcon}>
                  {t('people.families.link')}
                </PageLink>
              ) : null}
              {canSwitchFamilies && !switchMade ? (
                <PageLink to="/people/parents/family-switch" icon={GroupIcon}>
                  {t('people.familySwitch.link')}
                </PageLink>
              ) : null}
            </>
          ) : undefined
        }
        actions={
          canReadDigestLog || canRemakeLogins ? (
            <>
              <ParentLoginsButton enabled={canRemakeLogins} />
              {/* Task 11.5: the send log of the parents' digest, for the Super Admin. */}
              {canReadDigestLog ? (
                <Link to="/people/digest-log" className={buttonVariants({ variant: 'secondary' })}>
                  {t('digest.log.title')}
                </Link>
              ) : null}
            </>
          ) : undefined
        }
      />
      <PeopleTabs current="parents" />
      <ListPage
        listId="parents"
        caption={t('people.relatives.caption')}
        rows={relatives.data?.relatives}
        error={relatives.error ?? undefined}
        onRetry={() => {
          void relatives.refetch();
        }}
        rowId={(row) => row.id}
        rowName={(row) => row.fullName}
        columns={columns}
        filters={filters}
        search={search}
        onSearchChange={open}
        empty={{ title: t('people.relatives.emptyTitle'), text: t('people.relatives.empty') }}
        panel={(row) => <ParentPanel key={row.id} id={row.id} name={row.fullName} />}
        onExport={canExport ? exporter.onExport : undefined}
        exportState={exporter.state}
      />
    </>
  );
}
