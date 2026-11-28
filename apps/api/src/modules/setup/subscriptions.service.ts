import { Injectable } from '@nestjs/common';
import {
  BILLING_TIMES_A_YEAR,
  daysFrom,
  nextRenewalAfter,
  priceMinorOf,
  priceTextOf,
  renewalMark,
  schoolDateOf,
  SUBSCRIPTION_CURRENCIES,
  type Subscription,
  type SubscriptionBilling,
  type SubscriptionCancel,
  type SubscriptionChoices,
  type SubscriptionCurrency,
  type SubscriptionEdit,
  type SubscriptionList,
  type SubscriptionPerson,
  type SubscriptionRecord,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { transactionMoment, Transactions, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { changesOf, notFound } from './setup-refusals.js';

interface Row {
  id: string;
  name: string;
  provider: string | null;
  website: string | null;
  purpose: string | null;
  branch_id: string | null;
  plan_name: string | null;
  seats: number | null;
  currency: string;
  price_minor: string;
  billing: string;
  starts_on: string;
  next_renewal_on: string | null;
  auto_renews: boolean;
  responsible_staff_id: string | null;
  account_email: string | null;
  notes: string | null;
  version: number;
  ended_on: string | null;
  archived_at: Date | null;
}

const COLUMNS = sql<Row>`
  s.id, s.name, s.provider, s.website, s.purpose, s.branch_id, s.plan_name, s.seats,
  s.currency, s.price_minor::text as price_minor, s.billing,
  to_char(s.starts_on, 'YYYY-MM-DD') as starts_on,
  to_char(s.next_renewal_on, 'YYYY-MM-DD') as next_renewal_on,
  s.auto_renews, s.responsible_staff_id, s.account_email, s.notes, s.version,
  to_char(s.ended_on, 'YYYY-MM-DD') as ended_on, s.archived_at`;

/** The fields a change compares and the audit entry holds, as the form names them. */
interface Values {
  name: string;
  provider: string | null;
  website: string | null;
  purpose: string | null;
  branchId: string | null;
  planName: string | null;
  seats: number | null;
  currency: string;
  priceMinor: number;
  billing: string;
  startsOn: string;
  nextRenewalOn: string | null;
  autoRenews: boolean;
  responsibleStaffId: string | null;
  accountEmail: string | null;
  notes: string | null;
}

function valuesOfRow(row: Row): Values {
  return {
    name: row.name,
    provider: row.provider,
    website: row.website,
    purpose: row.purpose,
    branchId: row.branch_id,
    planName: row.plan_name,
    seats: row.seats,
    currency: row.currency,
    priceMinor: Number(row.price_minor),
    billing: row.billing,
    startsOn: row.starts_on,
    nextRenewalOn: row.next_renewal_on,
    autoRenews: row.auto_renews,
    responsibleStaffId: row.responsible_staff_id,
    accountEmail: row.account_email,
    notes: row.notes,
  };
}

function valuesOfRecord(record: SubscriptionRecord): Values {
  const priceMinor = priceMinorOf(record.price, record.currency);
  if (priceMinor === null) {
    // The schema refused it already (`checkFields`); kept for the type.
    throw new ApiException('validation_failed', 400, undefined, [
      { path: 'price', code: 'custom', message: 'Not a price of the currency.' },
    ]);
  }
  return {
    name: record.name,
    provider: record.provider,
    website: record.website,
    purpose: record.purpose,
    branchId: record.branchId === null ? null : record.branchId.toLowerCase(),
    planName: record.planName,
    seats: record.seats,
    currency: record.currency,
    priceMinor,
    billing: record.billing,
    startsOn: record.startsOn,
    // `03`: "Changed from monthly to one-time: the next renewal is cleared in the same save"; the
    // schema takes none for a one-time purchase.
    nextRenewalOn: record.billing === 'one_time' ? null : record.nextRenewalOn,
    autoRenews: record.autoRenews,
    responsibleStaffId:
      record.responsibleStaffId === null ? null : record.responsibleStaffId.toLowerCase(),
    accountEmail: record.accountEmail,
    notes: record.notes,
  };
}

function columnsOf(values: Values) {
  return {
    name: values.name,
    provider: values.provider,
    website: values.website,
    purpose: values.purpose,
    branch_id: values.branchId,
    plan_name: values.planName,
    seats: values.seats,
    currency: values.currency,
    price_minor: String(values.priceMinor),
    billing: values.billing,
    starts_on: values.startsOn,
    next_renewal_on: values.nextRenewalOn,
    auto_renews: values.autoRenews,
    responsible_staff_id: values.responsibleStaffId,
    account_email: values.accountEmail,
    notes: values.notes,
  };
}

/**
 * The school's subscriptions (`03`, Subscriptions; task 11.28, pull request #406). The Super
 * Admin's alone (area `subscriptions`). The table is school-wide (plan decision 1, Look first):
 * every transaction here holds every branch, so that the names of branches and of the staff of
 * every branch can be read (decision 2, as the integration keys of 10.9). "Today" is read in the
 * time zone of the branch of the request (decision 6). Every audit entry is written to the school
 * log with no branch (review finding 1 of the plan): no branch reader sees one.
 */
@Injectable()
export class Subscriptions {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
  ) {}

  private async everyBranch(): Promise<string[]> {
    return this.transactions.run([], async (transaction) =>
      (await transaction.selectFrom('branches').select('id').orderBy('id').execute()).map(
        (row) => row.id,
      ),
    );
  }

  /**
   * Every branch in the transaction, for the Super Admin only: checked here again from every
   * current assignment before the widening, as the Audit log's school-wide reads do, so that a
   * later change of the permission table cannot open every branch by itself (permission review
   * of the code, finding 4).
   */
  private async run<T>(access: Access, work: (transaction: Transaction) => Promise<T>): Promise<T> {
    if (!access.assignments.some((assignment) => assignment.role === 'super_admin')) {
      throw new ApiException('permission_denied', 403);
    }
    return this.transactions.run(await this.everyBranch(), work);
  }

  /** Today in the time zone of the branch of the request. */
  private async today(transaction: Transaction, access: Access, now: Date): Promise<string> {
    const branch =
      access.branchId === null
        ? undefined
        : await transaction
            .selectFrom('branches')
            .select('time_zone')
            .where('id', '=', access.branchId)
            .executeTakeFirst();
    if (branch === undefined) {
      throw notFound();
    }
    return schoolDateOf(now, branch.time_zone);
  }

  async list(access: Access): Promise<SubscriptionList> {
    return this.run(access, async (transaction) => {
      const now = await transactionMoment(transaction);
      const today = await this.today(transaction, access, now);
      // `03`: "sorted by the next renewal, one-time purchases last" (review finding 10 of the plan).
      const rows = (
        await sql<Row>`
          select ${COLUMNS} from subscriptions s
          order by s.next_renewal_on is null, s.next_renewal_on, lower(s.name), s.id
        `.execute(transaction)
      ).rows;
      const totals = (
        await sql<{ currency: string; minor: string }>`
          select currency, sum(
            price_minor * case billing
              when 'monthly' then ${BILLING_TIMES_A_YEAR.monthly}::bigint
              when 'yearly' then ${BILLING_TIMES_A_YEAR.yearly}::bigint
              else ${BILLING_TIMES_A_YEAR.one_time}::bigint
            end
          )::text as minor
          from subscriptions
          where archived_at is null
          group by currency
        `.execute(transaction)
      ).rows;
      const answers = await this.answersOf(transaction, rows, today, now);
      return {
        today,
        rows: answers,
        // `03`: "one total per currency … The two currencies are never added together." A
        // currency with no active subscription has none.
        yearlyTotals: SUBSCRIPTION_CURRENCIES.flatMap((currency) => {
          const found = totals.find((total) => total.currency === currency);
          return found === undefined ? [] : [{ currency, minor: found.minor }];
        }),
      };
    });
  }

  /** The school's branches (not the hidden monitoring one) and the active staff of every branch. */
  async choices(access: Access): Promise<SubscriptionChoices> {
    return this.run(access, async (transaction) => {
      const now = await transactionMoment(transaction);
      const branches = await transaction
        .selectFrom('branches')
        .select(['id', 'name'])
        .where((eb) => eb.or([eb('purpose', 'is', null), eb('purpose', '<>', 'monitoring')]))
        .orderBy('name')
        .orderBy('id')
        .execute();
      const people = (await this.people(transaction, null, now)).filter(
        (person) => !person.left && !person.inactive && person.activeToday,
      );
      return {
        branches,
        people: people.map((person) => ({
          staffRecordId: person.staffRecordId,
          staffId: person.staffId,
          firstName: person.firstName,
          lastName: person.lastName,
          left: person.left,
          inactive: person.inactive,
        })),
      };
    });
  }

  async create(
    access: Access,
    record: SubscriptionRecord,
    requestId: string,
  ): Promise<Subscription> {
    return this.run(access, async (transaction) => {
      const now = await transactionMoment(transaction);
      const values = valuesOfRecord(record);
      await this.checkChoices(transaction, values, null, now);
      const inserted = await transaction
        .insertInto('subscriptions')
        .values({ ...columnsOf(values), created_at: now, created_by: access.accountId })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(transaction, {
        branchId: null,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'subscription.create',
        record: { type: 'subscription', id: inserted.id },
        newValue: { ...values },
        requestId,
      });
      return this.answer(transaction, access, inserted.id, now);
    });
  }

  async edit(
    access: Access,
    id: string,
    change: SubscriptionEdit,
    requestId: string,
  ): Promise<Subscription> {
    return this.run(access, async (transaction) => {
      const now = await transactionMoment(transaction);
      const row = await this.locked(transaction, id, change.version);
      if (row.archived_at !== null) {
        throw new ApiException('subscription_cancelled', 409);
      }
      const before = valuesOfRow(row);
      const after = valuesOfRecord(change);
      await this.checkChoices(transaction, after, before, now);
      const changes = changesOf({ ...before }, { ...after });
      if (changes !== null) {
        await transaction
          .updateTable('subscriptions')
          .set({ ...columnsOf(after), version: row.version + 1 })
          .where('id', '=', row.id)
          .execute();
        await this.audit.record(transaction, {
          branchId: null,
          actorId: access.accountId,
          assignmentId: access.assignmentId,
          action: 'subscription.edit',
          record: { type: 'subscription', id: row.id },
          oldValue: changes.oldValue,
          newValue: changes.newValue,
          requestId,
        });
      }
      return this.answer(transaction, access, row.id, now);
    });
  }

  /** "Renewed": the next renewal one billing period forward (`03`; plan decision 7). */
  async renewed(
    access: Access,
    id: string,
    version: number,
    requestId: string,
  ): Promise<Subscription> {
    return this.run(access, async (transaction) => {
      const now = await transactionMoment(transaction);
      const row = await this.locked(transaction, id, version);
      if (row.archived_at !== null) {
        throw new ApiException('subscription_cancelled', 409);
      }
      const next =
        row.next_renewal_on === null
          ? null
          : nextRenewalAfter(row.next_renewal_on, row.billing as SubscriptionBilling);
      if (next === null) {
        throw new ApiException('subscription_one_time', 409);
      }
      await transaction
        .updateTable('subscriptions')
        .set({ next_renewal_on: next, version: row.version + 1 })
        .where('id', '=', row.id)
        .execute();
      await this.audit.record(transaction, {
        branchId: null,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'subscription.renew',
        record: { type: 'subscription', id: row.id },
        oldValue: { nextRenewalOn: row.next_renewal_on },
        newValue: { nextRenewalOn: next },
        requestId,
      });
      return this.answer(transaction, access, row.id, now);
    });
  }

  /** "Cancel": archived with an end date (`03`; plan decision 8). */
  async cancel(
    access: Access,
    id: string,
    body: SubscriptionCancel,
    requestId: string,
  ): Promise<Subscription> {
    return this.run(access, async (transaction) => {
      const now = await transactionMoment(transaction);
      const row = await this.locked(transaction, id, body.version);
      if (row.archived_at !== null) {
        throw new ApiException('subscription_cancelled', 409);
      }
      // Review finding 4 of the plan: the start date is stored, so the route checks it.
      if (body.endedOn < row.starts_on) {
        throw new ApiException('validation_failed', 400, undefined, [
          {
            path: 'endedOn',
            code: 'before_start',
            message: 'The end date is on or after the start date.',
          },
        ]);
      }
      await transaction
        .updateTable('subscriptions')
        .set({ ended_on: body.endedOn, archived_at: now, version: row.version + 1 })
        .where('id', '=', row.id)
        .execute();
      await this.audit.record(transaction, {
        branchId: null,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'subscription.cancel',
        record: { type: 'subscription', id: row.id },
        newValue: { endedOn: body.endedOn },
        requestId,
      });
      return this.answer(transaction, access, row.id, now);
    });
  }

  async restore(
    access: Access,
    id: string,
    version: number,
    requestId: string,
  ): Promise<Subscription> {
    return this.run(access, async (transaction) => {
      const now = await transactionMoment(transaction);
      const row = await this.locked(transaction, id, version);
      if (row.archived_at === null) {
        throw new ApiException('subscription_active', 409);
      }
      await transaction
        .updateTable('subscriptions')
        .set({ ended_on: null, archived_at: null, version: row.version + 1 })
        .where('id', '=', row.id)
        .execute();
      await this.audit.record(transaction, {
        branchId: null,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'subscription.restore',
        record: { type: 'subscription', id: row.id },
        oldValue: { endedOn: row.ended_on },
        requestId,
      });
      return this.answer(transaction, access, row.id, now);
    });
  }

  /** The row, locked, at the version read (`03`, "Renewed" pressed twice; plan decision 9). */
  private async locked(transaction: Transaction, id: string, version: number): Promise<Row> {
    const row = (
      await sql<Row>`
        select ${COLUMNS} from subscriptions s where s.id = ${id} for update
      `.execute(transaction)
    ).rows[0];
    if (row === undefined) {
      throw notFound();
    }
    if (row.version !== version) {
      throw new ApiException('subscription_changed', 409);
    }
    return row;
  }

  /**
   * A branch or a responsible person newly chosen is one the panel offers; one kept as it was
   * stays, also a person who left (`03`, the two cases; plan decision 10).
   */
  private async checkChoices(
    transaction: Transaction,
    values: Values,
    before: Values | null,
    now: Date,
  ): Promise<void> {
    if (values.branchId !== null && values.branchId !== before?.branchId) {
      const branch = await transaction
        .selectFrom('branches')
        .select('id')
        .where('id', '=', values.branchId)
        .where((eb) => eb.or([eb('purpose', 'is', null), eb('purpose', '<>', 'monitoring')]))
        .executeTakeFirst();
      if (branch === undefined) {
        throw new ApiException('validation_failed', 400, undefined, [
          { path: 'branchId', code: 'unknown_branch', message: 'Not a branch of the school.' },
        ]);
      }
    }
    if (
      values.responsibleStaffId !== null &&
      values.responsibleStaffId !== before?.responsibleStaffId
    ) {
      const [person] = await this.people(transaction, [values.responsibleStaffId], now);
      if (person === undefined || person.left || person.inactive || !person.activeToday) {
        throw new ApiException('subscription_staff_not_active', 409, undefined, [
          {
            path: 'responsibleStaffId',
            code: 'staff_not_active',
            message: 'Not an active staff member.',
            recordId: values.responsibleStaffId,
          },
        ]);
      }
    }
  }

  /**
   * Persons (never a vacancy) with their state now: out for good (`staff_out_for_good`, 0024),
   * out on today's date (`staff_out_on`), and inactive (on leave) today, each in the time zone of
   * the person's main branch (review finding 5 of the plan; decision 16).
   * The inactive state is read from the status rows and the main branch link directly: no
   * SECURITY DEFINER function answers it by staff record (`staff_account_blocked` needs an
   * account). That is safe here because `run` lets only a Super Admin in and puts every branch in
   * the transaction, so the membership filter hides no link of the person (`.claude/rules/
   * database.md`, a function that tells whether a row is out of service).
   */
  private async people(
    transaction: Transaction,
    ids: readonly string[] | null,
    now: Date,
  ): Promise<(SubscriptionPerson & { activeToday: boolean })[]> {
    if (ids !== null && ids.length === 0) {
      return [];
    }
    const found = await sql<{
      id: string;
      staff_id: string | null;
      first_name: string | null;
      last_name: string | null;
      left: boolean;
      out_today: boolean;
      inactive: boolean;
    }>`
      select s.id, s.staff_id, s.first_name, s.last_name,
        staff_out_for_good(s.id, ${now}) as left,
        staff_out_on(s.id, ${now}) as out_today,
        exists (
          select 1
          from staff_statuses st
          join staff_branches b on b.staff_id = st.staff_id and b.is_main
          join branches br on br.id = b.branch_id
          where st.staff_id = s.id
            and st.status = 'inactive'
            and st.valid_from <= (${now}::timestamptz at time zone br.time_zone)::date
            and (
              st.valid_until is null
              or st.valid_until > (${now}::timestamptz at time zone br.time_zone)::date
            )
        ) as inactive
      from staff s
      where s.kind = 'person'
        ${ids === null ? sql`` : sql`and s.id in (${sql.join(ids)})`}
      order by s.last_name, s.first_name, s.staff_id, s.id
    `.execute(transaction);
    return found.rows.map((row) => ({
      staffRecordId: row.id,
      staffId: row.staff_id,
      firstName: row.first_name ?? '',
      lastName: row.last_name ?? '',
      left: row.left,
      inactive: row.inactive,
      activeToday: !row.out_today,
    }));
  }

  private async answer(
    transaction: Transaction,
    access: Access,
    id: string,
    now: Date,
  ): Promise<Subscription> {
    const today = await this.today(transaction, access, now);
    const rows = (
      await sql<Row>`select ${COLUMNS} from subscriptions s where s.id = ${id}`.execute(transaction)
    ).rows;
    const [answer] = await this.answersOf(transaction, rows, today, now);
    if (answer === undefined) {
      throw notFound();
    }
    return answer;
  }

  private async answersOf(
    transaction: Transaction,
    rows: readonly Row[],
    today: string,
    now: Date,
  ): Promise<Subscription[]> {
    const branchIds = [
      ...new Set(rows.flatMap((row) => (row.branch_id === null ? [] : [row.branch_id]))),
    ];
    const branches =
      branchIds.length === 0
        ? []
        : await transaction
            .selectFrom('branches')
            .select(['id', 'name'])
            .where('id', 'in', branchIds)
            .execute();
    const people = await this.people(
      transaction,
      [
        ...new Set(
          rows.flatMap((row) =>
            row.responsible_staff_id === null ? [] : [row.responsible_staff_id],
          ),
        ),
      ],
      now,
    );
    return rows.map((row) => {
      const currency = row.currency as SubscriptionCurrency;
      const active = row.archived_at === null;
      const person = people.find((one) => one.staffRecordId === row.responsible_staff_id);
      const branch = branches.find((one) => one.id === row.branch_id);
      return {
        id: row.id,
        name: row.name,
        provider: row.provider,
        website: row.website,
        purpose: row.purpose,
        branch: branch === undefined ? null : { id: branch.id, name: branch.name },
        planName: row.plan_name,
        seats: row.seats,
        currency,
        priceMinor: Number(row.price_minor),
        price: priceTextOf(row.price_minor, currency),
        billing: row.billing as SubscriptionBilling,
        startsOn: row.starts_on,
        nextRenewalOn: row.next_renewal_on,
        // `03`, the cancelled case: "It drops out of … the renewal marks".
        daysLeft:
          active && row.next_renewal_on !== null ? daysFrom(today, row.next_renewal_on) : null,
        mark:
          active && row.next_renewal_on !== null ? renewalMark(today, row.next_renewal_on) : null,
        autoRenews: row.auto_renews,
        responsible:
          person === undefined
            ? null
            : {
                staffRecordId: person.staffRecordId,
                staffId: person.staffId,
                firstName: person.firstName,
                lastName: person.lastName,
                left: person.left,
                inactive: person.inactive,
              },
        accountEmail: row.account_email,
        notes: row.notes,
        state: active ? 'active' : 'cancelled',
        endedOn: row.ended_on,
        version: row.version,
      };
    });
  }
}
