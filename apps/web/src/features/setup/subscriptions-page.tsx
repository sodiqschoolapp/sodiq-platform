import {
  subscriptionCancelSchema,
  nextRenewalAfter,
  priceTextOf,
  SUBSCRIPTION_BILLINGS,
  SUBSCRIPTION_CURRENCIES,
  subscriptionRecordRequiredWhen,
  subscriptionRecordSchema,
  type Subscription,
  type SubscriptionChoices,
  type SubscriptionCurrency,
  type SubscriptionPerson,
  type SubscriptionRecord,
  type SubscriptionTotal,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '@/components/confirm-dialog';
import {
  CHECKED,
  CheckboxField,
  DateField,
  Field,
  NumberField,
  SelectField,
  TextAreaField,
} from '@/components/field';
import { RecordForm } from '@/components/form/record-form';
import { useRecordForm } from '@/components/form/use-record-form';
import { ListPage, type BulkAction } from '@/components/list/list-page';
import {
  opensOnCurrent,
  type Column,
  type Filter,
  type ListSearch,
} from '@/components/list/list-state';
import { PanelActions } from '@/components/list/panel-actions';
import { useNewRecord } from '@/components/list/use-new-record';
import { PageHeader } from '@/components/page-header';
import { LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PANEL, SECTION_TITLE } from '@/components/ui/control';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FailureAlert } from '@/components/failure-alert';
import { useView } from '@/features/access/use-view';
import { schoolDateText } from '@/lib/dates';
import { cn } from '@/lib/utils';
import {
  cancelSubscription,
  createSubscription,
  editSubscription,
  invalidateSubscriptions,
  renewSubscription,
  restoreSubscription,
  subscriptionChoicesQuery,
  subscriptionsQuery,
} from './subscriptions-api';

/** The branch filter's value for a subscription of the whole school. */
const WHOLE_SCHOOL = 'school';

/**
 * Minor units as the reader's language writes money: grouped whole units, the decimal sign of
 * the language for cents, then the currency ("126.00 USD", "1,200,000 UZS"). Read from the
 * decimal text digit by digit; never a floating-point number (`CLAUDE.md`, Exact arithmetic).
 */
export function moneyText(
  minor: number | string,
  currency: SubscriptionCurrency,
  language: string,
): string {
  const text = priceTextOf(minor, currency);
  const [whole = '0', cents] = text.split('.');
  const format = new Intl.NumberFormat(language);
  const grouped = format.format(BigInt(whole));
  const point = format.formatToParts(0.5).find((part) => part.type === 'decimal')?.value ?? '.';
  return `${grouped}${cents === undefined ? '' : `${point}${cents}`} ${currency}`;
}

const personName = (person: SubscriptionPerson): string =>
  `${person.lastName} ${person.firstName}`.trim();

/**
 * The Subscriptions page under Setup (`03`, Subscriptions; task 11.28): the Super Admin's list of
 * what the school pays for regularly, the yearly cost per currency above it, and the side panel
 * to add, change, mark renewed, cancel and restore.
 */
export function SubscriptionsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const search = useSearch({ from: '/app/setup/subscriptions' });
  const { branchId } = useView();
  const queryClient = useQueryClient();
  const newRecord = useNewRecord();
  const confirm = useConfirm();
  const list = useQuery(subscriptionsQuery(branchId));
  const choices = useQuery(subscriptionChoicesQuery(branchId));
  const [bulkRefused, setBulkRefused] = useState<string[]>([]);

  const columns = useMemo((): Column<Subscription>[] => {
    const date = (value: string) => schoolDateText(value, i18n.language);
    return [
      {
        key: 'name',
        header: t('setup.subscriptions.name'),
        cell: (row) => row.name,
        sortValue: (row) => row.name.toLowerCase(),
        searchText: (row) => `${row.name} ${row.provider ?? ''}`,
        opens: true,
      },
      {
        key: 'provider',
        header: t('setup.subscriptions.provider'),
        cell: (row) => row.provider ?? '',
        sortValue: (row) => (row.provider ?? '').toLowerCase(),
      },
      {
        key: 'branch',
        header: t('setup.subscriptions.branch'),
        cell: (row) => row.branch?.name ?? t('setup.subscriptions.wholeSchool'),
        sortValue: (row) => row.branch?.name ?? '',
      },
      {
        key: 'plan',
        header: t('setup.subscriptions.planAndSeats'),
        cell: (row) =>
          [
            row.planName,
            row.seats === null
              ? null
              : t('setup.subscriptions.seatsCount', {
                  count: row.seats,
                  n: new Intl.NumberFormat(i18n.language).format(row.seats),
                }),
          ]
            .filter((part) => part !== null)
            .join(' · '),
      },
      {
        key: 'price',
        header: t('setup.subscriptions.price'),
        cell: (row) =>
          `${moneyText(row.priceMinor, row.currency, i18n.language)} · ${t(`setup.subscriptions.billing_${row.billing}`)}`,
        sortValue: (row) => row.priceMinor,
      },
      {
        key: 'nextRenewal',
        header: t('setup.subscriptions.nextRenewal'),
        cell: (row) => <RenewalCell row={row} />,
        // `03`: "sorted by the next renewal, one-time purchases last".
        sortValue: (row) => row.nextRenewalOn ?? '9999-12-31',
      },
      {
        key: 'autoRenews',
        header: t('setup.subscriptions.autoRenews'),
        cell: (row) =>
          row.autoRenews ? t('setup.subscriptions.yes') : t('setup.subscriptions.no'),
      },
      {
        key: 'responsible',
        header: t('setup.subscriptions.responsible'),
        cell: (row) => (row.responsible === null ? '' : <PersonText person={row.responsible} />),
      },
      {
        key: 'state',
        header: t('setup.subscriptions.state'),
        cell: (row) =>
          row.state === 'cancelled' && row.endedOn !== null
            ? t('setup.subscriptions.cancelledOn', { date: date(row.endedOn) })
            : t(`setup.subscriptions.state_${row.state}`),
        sortValue: (row) => row.state,
      },
    ];
  }, [t, i18n.language]);

  const branchOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const row of list.data?.rows ?? []) {
      if (row.branch !== null) byId.set(row.branch.id, row.branch.name);
    }
    for (const branch of choices.data?.branches ?? []) byId.set(branch.id, branch.name);
    return [...byId.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [list.data, choices.data]);

  const filters = useMemo(
    (): Filter<Subscription>[] => [
      {
        key: 'state',
        label: t('setup.subscriptions.state'),
        options: (['active', 'cancelled'] as const).map((state) => ({
          value: state,
          label: t(`setup.subscriptions.state_${state}`),
        })),
        matches: (row, value) => row.state === value,
        // `03`: "It opens on the active subscriptions"; the cancelled ones one click away.
        ...opensOnCurrent(
          { value: 'active', kind: 'active' },
          { value: 'cancelled', kind: 'cancelled' },
        ),
      },
      {
        key: 'branch',
        label: t('setup.subscriptions.branch'),
        options: [
          { value: WHOLE_SCHOOL, label: t('setup.subscriptions.wholeSchool') },
          ...branchOptions,
        ],
        matches: (row, value) =>
          value === WHOLE_SCHOOL ? row.branch === null : row.branch?.id === value,
      },
    ],
    [t, branchOptions],
  );

  const bulkActions = useMemo(
    (): BulkAction<Subscription>[] => [
      {
        key: 'cancel',
        label: t('setup.subscriptions.bulkCancel'),
        run: (ticked) => {
          void (async () => {
            const today = list.data?.today;
            if (today === undefined) return;
            const refused: string[] = [];
            // Each through its own route with its version; a refused one is named and the
            // others go on.
            for (const row of ticked) {
              if (row.state === 'cancelled') continue;
              try {
                await cancelSubscription(
                  row.id,
                  row.version,
                  today < row.startsOn ? row.startsOn : today,
                );
              } catch {
                refused.push(row.name);
              }
            }
            setBulkRefused(refused);
            await invalidateSubscriptions(queryClient);
          })();
        },
        confirm: (ticked) => ({
          title: t('setup.subscriptions.bulkCancelTitle', {
            count: ticked.length,
            n: new Intl.NumberFormat(i18n.language).format(ticked.length),
          }),
          text: t('setup.subscriptions.bulkCancelText'),
          action: t('setup.subscriptions.bulkCancel'),
          destructive: true,
        }),
      },
    ],
    [t, i18n.language, list.data, queryClient],
  );

  const open = (next: ListSearch, how: 'push' | 'replace'): void => {
    void navigate({
      to: '/setup/subscriptions',
      search: next,
      replace: how === 'replace',
      resetScroll: false,
    });
  };

  const addButton = newRecord.value === null && (
    <Button
      id={newRecord.buttonId}
      disabled={list.data === undefined || choices.data === undefined}
      onClick={() => {
        newRecord.start(true);
      }}
    >
      {t('setup.subscriptions.add')}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={t('setup.subscriptions.title')}
        breadcrumbs={[
          { label: t('home.title'), to: '/' },
          { label: t('setup.title'), to: '/setup' },
        ]}
        actions={addButton === false ? undefined : addButton}
      />
      {list.data !== undefined && list.data.yearlyTotals.length > 0 && (
        <YearlyTotals totals={list.data.yearlyTotals} />
      )}
      {bulkRefused.length > 0 && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {t('setup.subscriptions.bulkRefused', { names: bulkRefused.join(', ') })}
        </p>
      )}
      <ListPage
        listId="subscriptions"
        caption={t('setup.subscriptions.caption')}
        rows={list.data?.rows}
        error={list.error ?? choices.error ?? undefined}
        onRetry={() => {
          void list.refetch();
          void choices.refetch();
        }}
        rowId={(row) => row.id}
        rowName={(row) => row.name}
        columns={columns}
        filters={filters}
        bulkActions={bulkActions}
        search={search}
        onSearchChange={open}
        empty={{
          title: t('setup.subscriptions.emptyTitle'),
          text: t('setup.subscriptions.empty'),
          action: addButton === false ? undefined : addButton,
        }}
        creating={
          newRecord.value === null || choices.data === undefined || list.data === undefined
            ? undefined
            : {
                key: 'subscription',
                title: t('setup.subscriptions.add'),
                content: ({ saved, close }) => (
                  <div className="grid gap-4">
                    <SubscriptionForm
                      subscription={null}
                      choices={choices.data}
                      today={list.data.today}
                      label={t('setup.subscriptions.add')}
                      onSave={async (record) => {
                        const made = await createSubscription(record);
                        await invalidateSubscriptions(queryClient);
                        saved(made.id);
                      }}
                    />
                    <div>
                      <Button variant="ghost" onClick={close}>
                        {t('form.cancel')}
                      </Button>
                    </div>
                  </div>
                ),
                ...newRecord.handlers,
              }
        }
        panel={(row) => (
          <SubscriptionPanel
            key={`${row.id}-${String(row.version)}`}
            subscription={row}
            choices={choices.data}
            today={list.data?.today ?? row.startsOn}
            confirm={confirm}
          />
        )}
      />
    </>
  );
}

/** `03`: "the yearly cost of the active subscriptions, one total per currency". */
function YearlyTotals({ totals }: { totals: readonly SubscriptionTotal[] }) {
  const { t, i18n } = useTranslation();
  return (
    <section aria-label={t('setup.subscriptions.yearly')} className={cn(PANEL, 'mb-4')}>
      <h2 className={SECTION_TITLE}>{t('setup.subscriptions.yearly')}</h2>
      <ul className="mt-1 flex flex-wrap gap-x-8 gap-y-1">
        {totals.map((total) => (
          <li
            key={total.currency}
            data-currency={total.currency}
            className="text-2xl font-semibold tabular-nums"
          >
            {moneyText(total.minor, total.currency, i18n.language)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The next renewal with the days left and its mark, in words (never by colour alone). */
function RenewalCell({ row }: { row: Subscription }) {
  const { t, i18n } = useTranslation();
  if (row.nextRenewalOn === null) {
    return <span className="text-muted-foreground">{t('setup.subscriptions.noRenewal')}</span>;
  }
  const days = row.daysLeft;
  const number = new Intl.NumberFormat(i18n.language);
  const left =
    days === null
      ? null
      : days === 0
        ? t('setup.subscriptions.daysToday')
        : days > 0
          ? t('setup.subscriptions.daysLeft', { count: days, n: number.format(days) })
          : t('setup.subscriptions.daysAgo', { count: -days, n: number.format(-days) });
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span>{schoolDateText(row.nextRenewalOn, i18n.language)}</span>
      {left !== null && <span className="text-muted-foreground">{left}</span>}
      {row.mark !== null && (
        <span
          data-mark={row.mark}
          className={cn('font-semibold', row.mark === 'overdue' && 'text-destructive')}
        >
          {t(`setup.subscriptions.mark_${row.mark}`)}
        </span>
      )}
    </span>
  );
}

function PersonText({ person }: { person: SubscriptionPerson }) {
  const { t } = useTranslation();
  return (
    <span>
      {personName(person)}
      {person.left ? (
        <span className="ml-2 text-muted-foreground">{t('setup.subscriptions.personLeft')}</span>
      ) : person.inactive ? (
        <span className="ml-2 text-muted-foreground">
          {t('setup.subscriptions.personInactive')}
        </span>
      ) : null}
    </span>
  );
}

interface SubscriptionFormProps {
  /** The subscription as saved; `null` for a new one. */
  subscription: Subscription | null;
  choices: SubscriptionChoices;
  today: string;
  label: string;
  onSave: (record: SubscriptionRecord) => Promise<void>;
}

/** The record of a subscription (`03`, the fields), checked with the schema the server checks. */
function SubscriptionForm({ subscription, choices, today, label, onSave }: SubscriptionFormProps) {
  const { t } = useTranslation();
  const form = useRecordForm({
    schema: subscriptionRecordSchema,
    requiredWhen: subscriptionRecordRequiredWhen,
    initial: {
      name: subscription?.name ?? '',
      provider: subscription?.provider ?? '',
      website: subscription?.website ?? '',
      purpose: subscription?.purpose ?? '',
      branchId: subscription?.branch?.id ?? '',
      planName: subscription?.planName ?? '',
      seats:
        subscription?.seats === null || subscription === null ? '' : String(subscription.seats),
      currency: subscription?.currency ?? 'UZS',
      price: subscription?.price ?? '',
      billing: subscription?.billing ?? 'monthly',
      startsOn: subscription?.startsOn ?? today,
      nextRenewalOn: subscription?.nextRenewalOn ?? '',
      autoRenews: subscription === null || subscription.autoRenews ? CHECKED : '',
      responsibleStaffId: subscription?.responsible?.staffRecordId ?? '',
      accountEmail: subscription?.accountEmail ?? '',
      notes: subscription?.notes ?? '',
    },
    read: (typed) => ({
      name: typed.name,
      provider: typed.provider,
      website: typed.website,
      purpose: typed.purpose,
      branchId: typed.branchId === '' ? null : typed.branchId,
      planName: typed.planName,
      seats: typed.seats.trim() === '' ? null : Number(typed.seats),
      currency: typed.currency,
      price: typed.price,
      billing: typed.billing,
      startsOn: typed.startsOn,
      // `03`: "Changed from monthly to one-time: the next renewal is cleared in the same save".
      nextRenewalOn:
        typed.billing === 'one_time' || typed.nextRenewalOn === '' ? null : typed.nextRenewalOn,
      autoRenews: typed.autoRenews === CHECKED,
      responsibleStaffId: typed.responsibleStaffId === '' ? null : typed.responsibleStaffId,
      accountEmail: typed.accountEmail,
      notes: typed.notes,
    }),
    save: async (record) => {
      await onSave(record);
    },
  });
  // The people offered: the active staff, and the person kept on the record (`03`).
  const people = useMemo(() => {
    const kept = subscription?.responsible ?? null;
    const all = [...choices.people];
    if (kept !== null && !all.some((one) => one.staffRecordId === kept.staffRecordId)) {
      all.unshift(kept);
    }
    return all;
  }, [choices.people, subscription]);
  const branches = useMemo(() => {
    const kept = subscription?.branch ?? null;
    const all = [...choices.branches];
    if (kept !== null && !all.some((one) => one.id === kept.id)) all.unshift(kept);
    return all;
  }, [choices.branches, subscription]);
  const billing = form.bind('billing').value;
  const currency = form.bind('currency').value;
  return (
    <RecordForm form={form} label={label}>
      <Field label={t('setup.subscriptions.name')} autoComplete="off" {...form.bind('name')} />
      <Field
        label={t('setup.subscriptions.provider')}
        autoComplete="off"
        {...form.bind('provider')}
      />
      <Field
        label={t('setup.subscriptions.website')}
        type="url"
        autoComplete="off"
        {...form.bind('website')}
      />
      <Field
        label={t('setup.subscriptions.purpose')}
        autoComplete="off"
        {...form.bind('purpose')}
      />
      <SelectField
        label={t('setup.subscriptions.branch')}
        options={[
          { value: '', label: t('setup.subscriptions.wholeSchool') },
          ...branches.map((one) => ({ value: one.id, label: one.name })),
        ]}
        {...form.bind('branchId')}
      />
      <Field
        label={t('setup.subscriptions.planName')}
        autoComplete="off"
        {...form.bind('planName')}
      />
      <NumberField label={t('setup.subscriptions.seats')} {...form.bind('seats')} />
      <SelectField
        label={t('setup.subscriptions.currency')}
        options={SUBSCRIPTION_CURRENCIES.map((one) => ({ value: one, label: one }))}
        {...form.bind('currency')}
      />
      <Field
        label={t('setup.subscriptions.price')}
        inputMode="decimal"
        autoComplete="off"
        note={
          currency === 'USD'
            ? t('setup.subscriptions.priceNoteUSD')
            : t('setup.subscriptions.priceNoteUZS')
        }
        {...form.bind('price')}
      />
      <SelectField
        label={t('setup.subscriptions.billing')}
        options={SUBSCRIPTION_BILLINGS.map((one) => ({
          value: one,
          label: t(`setup.subscriptions.billing_${one}`),
        }))}
        {...form.bind('billing')}
      />
      <DateField label={t('setup.subscriptions.startsOn')} {...form.bind('startsOn')} />
      {billing !== 'one_time' && (
        <DateField label={t('setup.subscriptions.nextRenewal')} {...form.bind('nextRenewalOn')} />
      )}
      <CheckboxField label={t('setup.subscriptions.autoRenews')} {...form.bind('autoRenews')} />
      <SelectField
        label={t('setup.subscriptions.responsible')}
        options={[
          { value: '', label: t('setup.subscriptions.nobody') },
          ...people.map((one) => ({
            value: one.staffRecordId,
            label: one.staffId === null ? personName(one) : `${personName(one)} · ${one.staffId}`,
          })),
        ]}
        {...form.bind('responsibleStaffId')}
      />
      <Field
        label={t('setup.subscriptions.accountEmail')}
        type="email"
        autoComplete="off"
        note={t('setup.subscriptions.noSecrets')}
        {...form.bind('accountEmail')}
      />
      <TextAreaField
        label={t('setup.subscriptions.notes')}
        note={t('setup.subscriptions.noSecrets')}
        {...form.bind('notes')}
      />
    </RecordForm>
  );
}

function SubscriptionPanel({
  subscription,
  choices,
  today,
  confirm,
}: {
  subscription: Subscription;
  choices: SubscriptionChoices | undefined;
  today: string;
  confirm: ReturnType<typeof useConfirm>;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const refresh = () => invalidateSubscriptions(queryClient);
  const [cancelling, setCancelling] = useState(false);
  const renew = useMutation({
    mutationFn: () => renewSubscription(subscription.id, subscription.version),
    onSettled: refresh,
  });
  const restore = useMutation({
    mutationFn: () => restoreSubscription(subscription.id, subscription.version),
    onSettled: refresh,
  });
  const date = (value: string) => schoolDateText(value, i18n.language);
  const cancelled = subscription.state === 'cancelled';
  const next =
    subscription.nextRenewalOn === null
      ? null
      : nextRenewalAfter(subscription.nextRenewalOn, subscription.billing);

  const askRenew = async () => {
    if (subscription.nextRenewalOn === null || next === null) return;
    if (
      await confirm({
        title: t('setup.subscriptions.renewedTitle', { name: subscription.name }),
        text: t('setup.subscriptions.renewedText', {
          from: date(subscription.nextRenewalOn),
          to: date(next),
        }),
        action: t('setup.subscriptions.renewed'),
      })
    ) {
      renew.mutate();
    }
  };
  const askRestore = async () => {
    if (
      await confirm({
        title: t('setup.subscriptions.restoreTitle', { name: subscription.name }),
        text: t('setup.subscriptions.restoreText'),
        action: t('setup.subscriptions.restore'),
      })
    ) {
      restore.mutate();
    }
  };

  if (cancelled) {
    return (
      <div className="grid gap-6">
        <PanelActions
          secondary={
            <Button
              variant="secondary"
              disabled={restore.isPending}
              onClick={() => {
                void askRestore();
              }}
            >
              {t('setup.subscriptions.restore')}
            </Button>
          }
          error={restore.error}
        />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="font-semibold">{t('setup.subscriptions.state')}</dt>
          <dd>
            {subscription.endedOn === null
              ? t('setup.subscriptions.state_cancelled')
              : t('setup.subscriptions.cancelledOn', { date: date(subscription.endedOn) })}
          </dd>
          <dt className="font-semibold">{t('setup.subscriptions.provider')}</dt>
          <dd>{subscription.provider ?? ''}</dd>
          <dt className="font-semibold">{t('setup.subscriptions.price')}</dt>
          <dd>
            {moneyText(subscription.priceMinor, subscription.currency, i18n.language)} ·{' '}
            {t(`setup.subscriptions.billing_${subscription.billing}`)}
          </dd>
          <dt className="font-semibold">{t('setup.subscriptions.startsOn')}</dt>
          <dd>{date(subscription.startsOn)}</dd>
          <dt className="font-semibold">{t('setup.subscriptions.responsible')}</dt>
          <dd>
            {subscription.responsible === null ? (
              t('setup.subscriptions.nobody')
            ) : (
              <PersonText person={subscription.responsible} />
            )}
          </dd>
        </dl>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <PanelActions
        secondary={[
          ...(subscription.billing === 'one_time'
            ? []
            : [
                <Button
                  key="renewed"
                  variant="secondary"
                  disabled={renew.isPending}
                  onClick={() => {
                    void askRenew();
                  }}
                >
                  {t('setup.subscriptions.renewed')}
                </Button>,
              ]),
        ]}
        danger={
          <Button
            variant="destructive"
            onClick={() => {
              setCancelling(true);
            }}
          >
            {t('setup.subscriptions.cancel')}
          </Button>
        }
        error={renew.error}
      />
      <CancelDialog
        open={cancelling}
        subscription={subscription}
        today={today}
        onClose={() => {
          setCancelling(false);
        }}
        onCancelled={refresh}
      />
      {choices === undefined ? (
        <LoadingOutline lines={4} />
      ) : (
        <SubscriptionForm
          subscription={subscription}
          choices={choices}
          today={today}
          label={subscription.name}
          onSave={async (record) => {
            await editSubscription(subscription.id, { ...record, version: subscription.version });
            await refresh();
          }}
        />
      )}
    </div>
  );
}

/**
 * "Cancel" (`03`: "archives the subscription with an end date"; plan decision 8): a dialog that
 * sends once, with the end date (today by default, not before the start) checked by the schema
 * the server checks.
 */
function CancelDialog({
  open,
  subscription,
  today,
  onClose,
  onCancelled,
}: {
  open: boolean;
  subscription: Subscription;
  today: string;
  onClose: () => void;
  onCancelled: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const form = useRecordForm({
    schema: subscriptionCancelSchema,
    initial: { endedOn: today < subscription.startsOn ? subscription.startsOn : today },
    read: (typed) => ({ version: subscription.version, endedOn: typed.endedOn }),
    save: async ({ version, endedOn }) => {
      await cancelSubscription(subscription.id, version, endedOn);
      await onCancelled();
      onClose();
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.submit();
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>
              {t('setup.subscriptions.cancelTitle', { name: subscription.name })}
            </DialogTitle>
            <DialogDescription>{t('setup.subscriptions.cancelText')}</DialogDescription>
          </DialogHeader>
          <DateField
            label={t('setup.subscriptions.endedOn')}
            min={subscription.startsOn}
            {...form.bind('endedOn')}
          />
          <FailureAlert error={form.failure} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('form.cancel')}
            </Button>
            <Button type="submit" variant="destructive" disabled={form.status === 'saving'}>
              {t('setup.subscriptions.cancel')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
