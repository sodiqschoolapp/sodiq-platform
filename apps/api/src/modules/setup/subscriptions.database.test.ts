import {
  SUBSCRIPTION_EMAIL_MAX_LENGTH,
  SUBSCRIPTION_NAME_MAX_LENGTH,
  SUBSCRIPTION_NOTES_MAX_LENGTH,
  SUBSCRIPTION_PLAN_MAX_LENGTH,
  SUBSCRIPTION_PRICE_MINOR_MAX,
  SUBSCRIPTION_PROVIDER_MAX_LENGTH,
  SUBSCRIPTION_PURPOSE_MAX_LENGTH,
  SUBSCRIPTION_SEATS_MAX,
  SUBSCRIPTION_WEBSITE_MAX_LENGTH,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SystemClock } from '../../clock/system-clock.js';
import { Transactions } from '../../database/transactions.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const INSUFFICIENT_PRIVILEGE = '42501';
const CHECK_VIOLATION = '23514';

const HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2FsdA$aGFzaA';
const MOMENT = new Date('2026-11-28T09:00:00+05:00');

// The rules of the school's subscriptions that the database keeps itself (db/migrations/0192;
// task 11.28), also when the application has a fault: `03`'s rules of the next renewal, the
// price as whole minor units of UZS or USD, the bounds of `packages/shared`, the end date of a
// cancel, and no delete by the application.
describe('subscriptions in the database', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let accountId: string;

  const codeOf = async (work: Promise<unknown>): Promise<string | undefined> => {
    try {
      await work;
      return undefined;
    } catch (error) {
      // A check names itself, so a test proves which rule refused (code review, should-fix 5).
      const { code, constraint } = error as { code?: string; constraint?: string };
      return code === CHECK_VIOLATION ? constraint : code;
    }
  };

  /** A subscription written as the application, with the changes given. */
  const insert = (changes: Record<string, unknown> = {}) =>
    transactions.run([], (transaction) =>
      transaction
        .insertInto('subscriptions')
        .values({
          name: 'Office suite',
          currency: 'USD',
          price_minor: '1050',
          billing: 'monthly',
          starts_on: '2026-09-01',
          next_renewal_on: '2026-10-01',
          auto_renews: true,
          created_at: MOMENT,
          created_by: accountId,
          ...changes,
        })
        .returning('id')
        .executeTakeFirstOrThrow(),
    );

  beforeAll(async () => {
    database = await createTestDatabase();
    transactions = new Transactions(database.app, new SystemClock());
    const account = await database.migrator
      .insertInto('accounts')
      .values({
        login: 'd.subova',
        password_hash: HASH,
        must_change_password: false,
        created_at: MOMENT,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    accountId = account.id;
  });

  afterAll(async () => {
    await database.destroy();
  });

  it('takes a monthly, a yearly and a one-time one', async () => {
    expect(await codeOf(insert())).toBeUndefined();
    expect(
      await codeOf(insert({ billing: 'yearly', next_renewal_on: '2027-09-01' })),
    ).toBeUndefined();
    expect(await codeOf(insert({ billing: 'one_time', next_renewal_on: null }))).toBeUndefined();
  });

  it('refuses a next renewal on or before the start, one missing for monthly, and one for one-time (03)', async () => {
    expect(await codeOf(insert({ next_renewal_on: '2026-09-01' }))).toBe(
      'subscriptions_next_renewal_check',
    );
    expect(await codeOf(insert({ next_renewal_on: '2026-08-01' }))).toBe(
      'subscriptions_next_renewal_check',
    );
    expect(await codeOf(insert({ next_renewal_on: null }))).toBe(
      'subscriptions_next_renewal_check',
    );
    expect(await codeOf(insert({ billing: 'yearly', next_renewal_on: null }))).toBe(
      'subscriptions_next_renewal_check',
    );
    expect(await codeOf(insert({ billing: 'one_time' }))).toBe('subscriptions_next_renewal_check');
    expect(await codeOf(insert({ billing: 'weekly' }))).toBe('subscriptions_billing_check');
  });

  it('keeps the price whole, 0 or more, up to the shared bound, in UZS or USD', async () => {
    expect(await codeOf(insert({ price_minor: '0' }))).toBeUndefined();
    expect(await codeOf(insert({ price_minor: '-1' }))).toBe('subscriptions_price_minor_check');
    expect(
      await codeOf(insert({ price_minor: String(SUBSCRIPTION_PRICE_MINOR_MAX) })),
    ).toBeUndefined();
    expect(await codeOf(insert({ price_minor: String(SUBSCRIPTION_PRICE_MINOR_MAX + 1) }))).toBe(
      'subscriptions_price_minor_check',
    );
    expect(await codeOf(insert({ currency: 'EUR' }))).toBe('subscriptions_currency_check');
    // A bigint: a decimal is no price here.
    expect(await codeOf(insert({ price_minor: '10.5' }))).not.toBeUndefined();
  });

  it('bounds each text as packages/shared does, with no space at either end', async () => {
    const bounds: [string, number][] = [
      ['name', SUBSCRIPTION_NAME_MAX_LENGTH],
      ['provider', SUBSCRIPTION_PROVIDER_MAX_LENGTH],
      ['purpose', SUBSCRIPTION_PURPOSE_MAX_LENGTH],
      ['plan_name', SUBSCRIPTION_PLAN_MAX_LENGTH],
      ['notes', SUBSCRIPTION_NOTES_MAX_LENGTH],
    ];
    for (const [column, max] of bounds) {
      expect(await codeOf(insert({ [column]: 'x'.repeat(max) })), column).toBeUndefined();
      expect(await codeOf(insert({ [column]: 'x'.repeat(max + 1) })), column).toBe(
        `subscriptions_${column}_check`,
      );
      expect(await codeOf(insert({ [column]: ' x' })), column).toBe(
        `subscriptions_${column}_check`,
      );
      expect(await codeOf(insert({ [column]: '' })), column).toBe(`subscriptions_${column}_check`);
    }
    const site = 'https://example.com/';
    expect(
      await codeOf(
        insert({ website: site + 'x'.repeat(SUBSCRIPTION_WEBSITE_MAX_LENGTH - site.length) }),
      ),
    ).toBeUndefined();
    expect(
      await codeOf(
        insert({ website: site + 'x'.repeat(SUBSCRIPTION_WEBSITE_MAX_LENGTH - site.length + 1) }),
      ),
    ).toBe('subscriptions_website_check');
    expect(await codeOf(insert({ website: 'example.com' }))).toBe('subscriptions_website_check');
    const mail = '@example.com';
    expect(
      await codeOf(
        insert({ account_email: 'x'.repeat(SUBSCRIPTION_EMAIL_MAX_LENGTH - mail.length) + mail }),
      ),
    ).toBeUndefined();
    expect(
      await codeOf(
        insert({
          account_email: 'x'.repeat(SUBSCRIPTION_EMAIL_MAX_LENGTH - mail.length + 1) + mail,
        }),
      ),
    ).toBe('subscriptions_account_email_check');
    expect(await codeOf(insert({ account_email: 'office' }))).toBe(
      'subscriptions_account_email_check',
    );
    expect(await codeOf(insert({ seats: 0 }))).toBe('subscriptions_seats_check');
    expect(await codeOf(insert({ seats: SUBSCRIPTION_SEATS_MAX }))).toBeUndefined();
    expect(await codeOf(insert({ seats: SUBSCRIPTION_SEATS_MAX + 1 }))).toBe(
      'subscriptions_seats_check',
    );
  });

  it('holds a cancel as an end date and a moment together, the end not before the start', async () => {
    const { id } = await insert();
    const update = (set: string) =>
      transactions.run([], (transaction) =>
        sql.raw(`update subscriptions set ${set} where id = '${id}'`).execute(transaction),
      );
    expect(await codeOf(update(`ended_on = '2026-11-28'`))).toBe('subscriptions_archived_check');
    expect(await codeOf(update(`archived_at = now()`))).toBe('subscriptions_archived_check');
    expect(await codeOf(update(`ended_on = '2026-08-31', archived_at = now()`))).toBe(
      'subscriptions_archived_check',
    );
    expect(await codeOf(update(`ended_on = '2026-09-01', archived_at = now()`))).toBeUndefined();
    expect(await codeOf(update(`version = 0`))).toBe('subscriptions_version_check');
  });

  it('lets the application delete nothing and change no author or create moment', async () => {
    const { id } = await insert();
    const asApp = (statement: string) =>
      transactions.run([], (transaction) => sql.raw(statement).execute(transaction));
    expect(await codeOf(asApp(`delete from subscriptions where id = '${id}'`))).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
    expect(
      await codeOf(asApp(`update subscriptions set created_by = created_by where id = '${id}'`)),
    ).toBe(INSUFFICIENT_PRIVILEGE);
    expect(
      await codeOf(asApp(`update subscriptions set created_at = created_at where id = '${id}'`)),
    ).toBe(INSUFFICIENT_PRIVILEGE);
  });
});
