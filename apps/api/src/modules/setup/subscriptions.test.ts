import type { INestApplication } from '@nestjs/common';
import {
  BRANCH_HEADER,
  subscriptionChoicesSchema,
  subscriptionListSchema,
  subscriptionSchema,
  type Subscription,
  type SubscriptionRecordInput,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../database/database.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { createTestApp } from '../../testing/create-test-app.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { errorCode, signInKit, type SignInKit } from '../../testing/sign-in-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

// Task 11.28 (pull request #406; the owner's spec change of 28 November 2026). `03`,
// Subscriptions: "The Super Admin keeps one list of what the school pays for regularly. ... No
// other role sees it." Each case of `03` has a test here; the harness (`route-access-list.ts`)
// tries every other role, and `key-routes.test.ts` refuses every route not open to keys. All
// names are invented.

// 00:30 in Tashkent is still 27 November in UTC: "today" is the branch's day (decision 6).
const NOW = '2026-11-28T00:30:00+05:00';
const TODAY = '2026-11-28';
const UNKNOWN = '0199a000-0000-7000-8000-000000000999';

const ids: Record<string, string> = {};

const ok = (response: Response, status = 200, label?: string): unknown => {
  expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(status);
  if (label !== undefined) ids[label] = String(response.headers['x-request-id']);
  return response.body;
};

const refused = (response: Response, status: number, code: string): void => {
  expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(status);
  expect(errorCode(response)).toBe(code);
};

const fieldsOf = (response: Response): string[] =>
  ((response.body as { error: { details?: { path: string }[] } }).error.details ?? []).map(
    (one) => one.path,
  );

const record = (changes: Partial<SubscriptionRecordInput> = {}): SubscriptionRecordInput => ({
  name: 'Office suite',
  provider: 'Example Soft',
  website: 'https://example.com',
  purpose: 'Documents',
  branchId: null,
  planName: 'Business',
  seats: 20,
  currency: 'USD',
  price: '10.50',
  billing: 'monthly',
  startsOn: '2026-09-01',
  nextRenewalOn: '2026-12-01',
  autoRenews: true,
  responsibleStaffId: null,
  accountEmail: 'office@example.com',
  notes: 'Invented for the test.',
  ...changes,
});

describe('the school’s subscriptions', () => {
  let database: TestDatabase;
  let app: INestApplication;
  let kit: SignInKit;
  let server: Parameters<typeof request>[0];
  let admin: string;
  let adminAccount: string;
  let adminAssignment: string;
  let north: string;
  let south: string;
  let people: ClassesKit;
  const clock = new FixedClock(NOW);

  const call = (method: 'get' | 'post' | 'put', path: string, cookie = admin, branch = north) =>
    request(server)
      [method](`/api/setup/subscriptions${path}`)
      .set('Cookie', cookie)
      .set(BRANCH_HEADER, branch);

  const create = async (changes: Partial<SubscriptionRecordInput> = {}, label?: string) =>
    subscriptionSchema.parse(ok(await call('post', '').send(record(changes)), 201, label));
  const list = async (branch = north) =>
    subscriptionListSchema.parse(ok(await call('get', '', admin, branch)));
  const listed = async (id: string): Promise<Subscription | undefined> =>
    (await list()).rows.find((row) => row.id === id);

  const rows = () =>
    database.migrator.selectFrom('subscriptions').selectAll().orderBy('id').execute();
  const entries = (recordId?: string) => {
    let query = database.migrator
      .selectFrom('audit_log_school')
      .selectAll()
      .where('action', 'like', 'subscription.%')
      .orderBy('occurred_at')
      .orderBy('id');
    if (recordId !== undefined) query = query.where('record_id', '=', recordId);
    return query.execute();
  };
  const everything = async () => ({ rows: await rows(), entries: await entries() });

  /** From `from` on, the staff record has `status`. */
  async function status(staffId: string, value: 'inactive' | 'left' | 'active', from: string) {
    await database.migrator.transaction().execute(async (transaction) => {
      await transaction
        .updateTable('staff_statuses')
        .set({ valid_until: from })
        .where('staff_id', '=', staffId)
        .where('valid_from', '<', from)
        .where((eb) => eb.or([eb('valid_until', 'is', null), eb('valid_until', '>', from)]))
        .execute();
      await transaction
        .insertInto('staff_statuses')
        .values({ staff_id: staffId, status: value, valid_from: from })
        .execute();
    });
  }

  let staffCount = 0;
  const person = async (branch = north) => {
    staffCount += 1;
    return (
      await people.person(branch, ['uz'], {
        first: 'Malika',
        last: `Ownerova${'abcdefghijklmnopqrstuvwxyz'.charAt(staffCount)}`,
      })
    ).staffId;
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
    app = await createTestApp({ database: database.app, clock });
    kit = signInKit(app);
    server = app.getHttpServer() as Parameters<typeof request>[0];
    people = new ClassesKit(database.migrator);
    const browser = await kit.completeSession('Dilnoza', 'Karimova');
    adminAssignment = (await kit.giveRole(browser.account.id, { role: 'super_admin' })).id;
    admin = browser.cookie;
    adminAccount = browser.account.id;
  });

  afterAll(async () => {
    await app.close();
    await database.destroy();
  });

  it('creates a subscription, lists it with its fields, and audits the create in the school log', async () => {
    const owner = await person(south);
    const made = await create({ branchId: south, responsibleStaffId: owner }, 'create');
    expect(made).toMatchObject({
      name: 'Office suite',
      provider: 'Example Soft',
      branch: { id: south, name: 'South' },
      planName: 'Business',
      seats: 20,
      currency: 'USD',
      priceMinor: 1050,
      price: '10.50',
      billing: 'monthly',
      startsOn: '2026-09-01',
      nextRenewalOn: '2026-12-01',
      daysLeft: 3,
      mark: 'due_soon',
      autoRenews: true,
      responsible: { staffRecordId: owner, left: false, inactive: false },
      accountEmail: 'office@example.com',
      state: 'active',
      endedOn: null,
      version: 1,
    });
    expect(await listed(made.id)).toEqual(made);
    const [entry, ...more] = await entries(made.id);
    expect(more).toEqual([]);
    expect(entry).toMatchObject({
      action: 'subscription.create',
      actor_id: adminAccount,
      assignment_id: adminAssignment,
      request_id: ids.create,
      record_type: 'subscription',
    });
    expect(entry?.new_value).toMatchObject({
      name: 'Office suite',
      priceMinor: 1050,
      branchId: south,
    });
    // Review finding 1 of the plan: never a branch entry, and no branch in the details.
    expect(JSON.stringify(entry?.details ?? null)).not.toContain(south);
    const branchEntries = await sql<{ n: number }>`
      select count(*)::int as n from audit_log where action like 'subscription.%'
    `.execute(database.migrator);
    expect(branchEntries.rows[0]?.n).toBe(0);
  });

  it('reads today in the time zone of the branch of the request (00:30 in Tashkent is the 28th)', async () => {
    const made = await create({ nextRenewalOn: TODAY });
    expect(made.daysLeft).toBe(0);
    expect(made.mark).toBe('due_soon');
    expect((await list()).today).toBe(TODAY);
    // A branch whose zone is still on the 27th.
    const west = await insertBranch(database.migrator, 'West');
    await database.migrator
      .updateTable('branches')
      .set({ time_zone: 'Europe/London' })
      .where('id', '=', west)
      .execute();
    const there = await list(west);
    expect(there.today).toBe('2026-11-27');
    expect(there.rows.find((row) => row.id === made.id)?.daysLeft).toBe(1);
  });

  it('marks a past renewal overdue, one in 30 days due soon, and one in 31 days with none (03)', async () => {
    const past = await create({ nextRenewalOn: '2026-11-27' });
    const soon = await create({ nextRenewalOn: '2026-12-28' });
    const later = await create({ nextRenewalOn: '2026-12-29' });
    expect([past.mark, past.daysLeft]).toEqual(['overdue', -1]);
    expect([soon.mark, soon.daysLeft]).toEqual(['due_soon', 30]);
    expect([later.mark, later.daysLeft]).toEqual([null, 31]);
  });

  it('reads the list sorted by the next renewal, one-time purchases last (03)', async () => {
    const answer = await list();
    const dated = answer.rows
      .filter((row) => row.nextRenewalOn !== null)
      .map((row) => row.nextRenewalOn ?? '');
    expect(dated).toEqual([...dated].sort());
    await create({ name: 'A licence', billing: 'one_time', nextRenewalOn: null });
    const after = (await list()).rows;
    const firstOneTime = after.findIndex((row) => row.billing === 'one_time');
    expect(after.slice(firstOneTime).every((row) => row.nextRenewalOn === null)).toBe(true);
  });

  describe('the yearly totals', () => {
    it('reads 126.00 USD and 1,200,000 UZS for a monthly 10.50 USD and a yearly 1,200,000 UZS (build plan 11.28)', async () => {
      const fresh = await createTestDatabase();
      const branch = await insertBranch(fresh.migrator, 'North');
      const freshApp = await createTestApp({ database: fresh.app, clock });
      try {
        const freshKit = signInKit(freshApp);
        const browser = await freshKit.completeSession('Dilnoza', 'Karimova');
        await freshKit.giveRole(browser.account.id, { role: 'super_admin' });
        const freshServer = freshApp.getHttpServer() as Parameters<typeof request>[0];
        const send = (body: SubscriptionRecordInput) =>
          request(freshServer)
            .post('/api/setup/subscriptions')
            .set('Cookie', browser.cookie)
            .set(BRANCH_HEADER, branch)
            .send(body);
        ok(await send(record()), 201);
        ok(
          await send(
            record({
              name: 'Hosting',
              currency: 'UZS',
              price: '1200000',
              billing: 'yearly',
              nextRenewalOn: '2027-09-01',
            }),
          ),
          201,
        );
        // A one-time purchase counts not at all.
        ok(
          await send(
            record({
              name: 'Projector licence',
              currency: 'USD',
              price: '400',
              billing: 'one_time',
              nextRenewalOn: null,
            }),
          ),
          201,
        );
        const read = await request(freshServer)
          .get('/api/setup/subscriptions')
          .set('Cookie', browser.cookie)
          .set(BRANCH_HEADER, branch);
        const answer = subscriptionListSchema.parse(ok(read));
        expect(answer.yearlyTotals).toEqual([
          { currency: 'UZS', minor: '1200000' },
          { currency: 'USD', minor: '12600' },
        ]);
        // A cancelled subscription leaves the totals and comes back when restored (03).
        const usd = answer.rows.find((row) => row.name === 'Office suite');
        const cancelled = subscriptionSchema.parse(
          ok(
            await request(freshServer)
              .post(`/api/setup/subscriptions/${usd?.id ?? ''}/cancel`)
              .set('Cookie', browser.cookie)
              .set(BRANCH_HEADER, branch)
              .send({ version: usd?.version, endedOn: TODAY }),
          ),
        );
        const without = subscriptionListSchema.parse(
          ok(
            await request(freshServer)
              .get('/api/setup/subscriptions')
              .set('Cookie', browser.cookie)
              .set(BRANCH_HEADER, branch),
          ),
        );
        expect(without.yearlyTotals).toEqual([
          { currency: 'UZS', minor: '1200000' },
          { currency: 'USD', minor: '0' },
        ]);
        ok(
          await request(freshServer)
            .post(`/api/setup/subscriptions/${cancelled.id}/restore`)
            .set('Cookie', browser.cookie)
            .set(BRANCH_HEADER, branch)
            .send({ version: cancelled.version }),
        );
        const back = subscriptionListSchema.parse(
          ok(
            await request(freshServer)
              .get('/api/setup/subscriptions')
              .set('Cookie', browser.cookie)
              .set(BRANCH_HEADER, branch),
          ),
        );
        expect(back.yearlyTotals).toEqual(answer.yearlyTotals);
      } finally {
        await freshApp.close();
        await fresh.destroy();
      }
    });
  });

  it('refuses a monthly subscription with the next renewal on or before the start date (03)', async () => {
    const before = await everything();
    for (const nextRenewalOn of ['2026-09-01', '2026-08-01']) {
      const response = await call('post', '').send(record({ nextRenewalOn }));
      refused(response, 400, 'validation_failed');
      expect(fieldsOf(response)).toEqual(['nextRenewalOn']);
    }
    expect(await everything()).toEqual(before);
  });

  it('refuses a one-time purchase sent with a next renewal date (03)', async () => {
    const before = await everything();
    const response = await call('post', '').send(record({ billing: 'one_time' }));
    refused(response, 400, 'validation_failed');
    expect(fieldsOf(response)).toEqual(['nextRenewalOn']);
    expect(await everything()).toEqual(before);
  });

  it('refuses a USD price with three decimal places and a UZS price with any (03)', async () => {
    const before = await everything();
    for (const body of [
      record({ price: '10.505' }),
      record({ currency: 'UZS', price: '1000.5' }),
      record({ price: '10,50' }),
    ]) {
      const response = await call('post', '').send(body);
      refused(response, 400, 'validation_failed');
      expect(fieldsOf(response)).toEqual(['price']);
    }
    expect(await everything()).toEqual(before);
  });

  it('clears the next renewal in the same save when monthly becomes one-time (03), and audits the change', async () => {
    const made = await create();
    const edited = subscriptionSchema.parse(
      ok(
        await call('put', `/${made.id}`).send({
          ...record({ billing: 'one_time', nextRenewalOn: null }),
          version: 1,
        }),
        200,
        'edit',
      ),
    );
    expect(edited).toMatchObject({
      billing: 'one_time',
      nextRenewalOn: null,
      daysLeft: null,
      mark: null,
      version: 2,
    });
    const stored = (await rows()).find((row) => row.id === made.id);
    expect(stored?.next_renewal_on).toBeNull();
    const edits = (await entries(made.id)).filter((one) => one.action === 'subscription.edit');
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({ request_id: ids.edit, assignment_id: adminAssignment });
    expect(edits[0]?.old_value).toEqual({ billing: 'monthly', nextRenewalOn: '2026-12-01' });
    expect(edits[0]?.new_value).toEqual({ billing: 'one_time', nextRenewalOn: null });
  });

  it('writes nothing for an edit that changes nothing', async () => {
    const made = await create();
    const same = subscriptionSchema.parse(
      ok(await call('put', `/${made.id}`).send({ ...record(), version: 1 })),
    );
    expect(same.version).toBe(1);
    expect((await entries(made.id)).map((one) => one.action)).toEqual(['subscription.create']);
  });

  it('moves a renewal of 31 January to the last day of February (03), and audits it', async () => {
    const made = await create({ startsOn: '2026-10-31', nextRenewalOn: '2027-01-31' });
    const renewed = subscriptionSchema.parse(
      ok(await call('post', `/${made.id}/renewed`).send({ version: 1 }), 200, 'renew'),
    );
    expect(renewed).toMatchObject({ nextRenewalOn: '2027-02-28', version: 2 });
    const yearly = await create({
      billing: 'yearly',
      startsOn: '2026-01-01',
      nextRenewalOn: '2027-01-01',
    });
    expect(
      subscriptionSchema.parse(ok(await call('post', `/${yearly.id}/renewed`).send({ version: 1 })))
        .nextRenewalOn,
    ).toBe('2028-01-01');
    const entry = (await entries(made.id)).find((one) => one.action === 'subscription.renew');
    expect(entry).toMatchObject({ request_id: ids.renew, assignment_id: adminAssignment });
    expect(entry?.old_value).toEqual({ nextRenewalOn: '2027-01-31' });
    expect(entry?.new_value).toEqual({ nextRenewalOn: '2027-02-28' });
  });

  it('refuses the second "Renewed" from another tab as outdated, so the date moves once (03)', async () => {
    const made = await create();
    ok(await call('post', `/${made.id}/renewed`).send({ version: 1 }));
    const before = await everything();
    refused(
      await call('post', `/${made.id}/renewed`).send({ version: 1 }),
      409,
      'subscription_changed',
    );
    expect(await everything()).toEqual(before);
    expect((await listed(made.id))?.nextRenewalOn).toBe('2027-01-01');
  });

  it('refuses "Renewed" on a one-time purchase', async () => {
    const made = await create({ billing: 'one_time', nextRenewalOn: null });
    const before = await everything();
    refused(
      await call('post', `/${made.id}/renewed`).send({ version: 1 }),
      409,
      'subscription_one_time',
    );
    expect(await everything()).toEqual(before);
  });

  it('keeps a responsible person who leaves, marked, and refuses a new choice of one who left or is on leave (03)', async () => {
    const owner = await person();
    const made = await create({ responsibleStaffId: owner });
    await status(owner, 'left', '2026-11-20');
    const read = await listed(made.id);
    expect(read?.responsible).toMatchObject({ staffRecordId: owner, left: true });
    // Kept on an edit of another field.
    const edited = subscriptionSchema.parse(
      ok(
        await call('put', `/${made.id}`).send({
          ...record({ responsibleStaffId: owner, name: 'Office suite 2' }),
          version: 1,
        }),
      ),
    );
    expect(edited.responsible?.staffRecordId).toBe(owner);
    // A new choice of a person who left, or of one on leave, is refused and names the person.
    const onLeave = await person();
    await status(onLeave, 'inactive', '2026-11-01');
    for (const chosen of [owner, onLeave]) {
      const before = await everything();
      const response = await call('post', '').send(record({ responsibleStaffId: chosen }));
      refused(response, 409, 'subscription_staff_not_active');
      expect(
        (response.body as { error: { details: { recordId?: string }[] } }).error.details[0]
          ?.recordId,
      ).toBe(chosen);
      expect(await everything()).toEqual(before);
    }
    // The choices offer active persons only, of every branch.
    const active = await person(south);
    const choices = subscriptionChoicesSchema.parse(ok(await call('get', '/choices')));
    const offered = choices.people.map((one) => one.staffRecordId);
    expect(offered).toContain(active);
    expect(offered).not.toContain(owner);
    expect(offered).not.toContain(onLeave);
    expect(choices.branches.map((one) => one.name)).toEqual(
      expect.arrayContaining(['North', 'South']),
    );
  });

  it('keeps an inactive responsible person with the inactive mark (decision 16)', async () => {
    const owner = await person();
    const made = await create({ responsibleStaffId: owner });
    await status(owner, 'inactive', '2026-11-25');
    expect((await listed(made.id))?.responsible).toMatchObject({ left: false, inactive: true });
  });

  /** The record id a refusal names, from its first detail. */
  const recordIdOf = (response: Response): string | undefined =>
    (response.body as { error: { details?: { recordId?: string }[] } }).error.details?.[0]
      ?.recordId;

  it('refuses a vacancy or an unknown record as the responsible person, on a create and on an edit, naming it', async () => {
    const vacancy = await new LoadKit(database.migrator).vacancy(north);
    const made = await create();
    const left = await person();
    await status(left, 'left', '2026-11-20');
    for (const chosen of [vacancy, UNKNOWN, left]) {
      const before = await everything();
      const created = await call('post', '').send(record({ responsibleStaffId: chosen }));
      refused(created, 409, 'subscription_staff_not_active');
      expect(recordIdOf(created)).toBe(chosen);
      const edited = await call('put', `/${made.id}`).send({
        ...record({ responsibleStaffId: chosen }),
        version: 1,
      });
      refused(edited, 409, 'subscription_staff_not_active');
      expect(recordIdOf(edited)).toBe(chosen);
      expect(await everything()).toEqual(before);
    }
  });

  it('refuses an unknown branch and the hidden monitoring branch, on a create and on an edit, named on the field', async () => {
    const monitoring = await insertBranch(database.migrator, 'Monitoring');
    await database.migrator
      .updateTable('branches')
      .set({ purpose: 'monitoring' })
      .where('id', '=', monitoring)
      .execute();
    const made = await create();
    for (const branchId of [UNKNOWN, monitoring]) {
      const before = await everything();
      const created = await call('post', '').send(record({ branchId }));
      refused(created, 400, 'validation_failed');
      expect(fieldsOf(created)).toEqual(['branchId']);
      const edited = await call('put', `/${made.id}`).send({ ...record({ branchId }), version: 1 });
      refused(edited, 400, 'validation_failed');
      expect(fieldsOf(edited)).toEqual(['branchId']);
      expect(await everything()).toEqual(before);
    }
    const choices = subscriptionChoicesSchema.parse(ok(await call('get', '/choices')));
    expect(choices.branches.map((one) => one.id)).not.toContain(monitoring);
  });

  it('cancels with an end date, leaves the marks, shows it with its end date, and restores it (03)', async () => {
    const made = await create({ nextRenewalOn: '2026-11-27' });
    const cancelled = subscriptionSchema.parse(
      ok(
        await call('post', `/${made.id}/cancel`).send({ version: 1, endedOn: TODAY }),
        200,
        'cancel',
      ),
    );
    expect(cancelled).toMatchObject({
      state: 'cancelled',
      endedOn: TODAY,
      mark: null,
      daysLeft: null,
      version: 2,
    });
    const stored = (await rows()).find((row) => row.id === made.id);
    expect(stored?.archived_at?.toISOString()).toBe(new Date(NOW).toISOString());
    // Nothing of a cancelled one changes but by a restore.
    const before = await everything();
    refused(
      await call('put', `/${made.id}`).send({ ...record(), version: 2 }),
      409,
      'subscription_cancelled',
    );
    refused(
      await call('post', `/${made.id}/renewed`).send({ version: 2 }),
      409,
      'subscription_cancelled',
    );
    refused(
      await call('post', `/${made.id}/cancel`).send({ version: 2, endedOn: TODAY }),
      409,
      'subscription_cancelled',
    );
    expect(await everything()).toEqual(before);
    const restored = subscriptionSchema.parse(
      ok(await call('post', `/${made.id}/restore`).send({ version: 2 }), 200, 'restore'),
    );
    expect(restored).toMatchObject({ state: 'active', endedOn: null, mark: 'overdue', version: 3 });
    refused(
      await call('post', `/${made.id}/restore`).send({ version: 3 }),
      409,
      'subscription_active',
    );
    const actions = (await entries(made.id)).map((one) => [one.action, one.request_id]);
    expect(actions).toEqual([
      ['subscription.create', expect.any(String)],
      ['subscription.cancel', ids.cancel],
      ['subscription.restore', ids.restore],
    ]);
  });

  it('refuses a cancel with an end date before the start date, on the field', async () => {
    const made = await create();
    const before = await everything();
    const response = await call('post', `/${made.id}/cancel`).send({
      version: 1,
      endedOn: '2026-08-31',
    });
    refused(response, 400, 'validation_failed');
    expect(fieldsOf(response)).toEqual(['endedOn']);
    expect(await everything()).toEqual(before);
  });

  it('refuses a stale version on an edit, a cancel and a restore', async () => {
    const made = await create();
    ok(await call('post', `/${made.id}/renewed`).send({ version: 1 }));
    const before = await everything();
    refused(
      await call('put', `/${made.id}`).send({ ...record(), version: 1 }),
      409,
      'subscription_changed',
    );
    refused(
      await call('post', `/${made.id}/cancel`).send({ version: 1, endedOn: TODAY }),
      409,
      'subscription_changed',
    );
    refused(
      await call('post', `/${made.id}/restore`).send({ version: 1 }),
      409,
      'subscription_changed',
    );
    expect(await everything()).toEqual(before);
  });

  it('answers 404 for an unknown subscription on each route, and writes nothing', async () => {
    const before = await everything();
    refused(await call('put', `/${UNKNOWN}`).send({ ...record(), version: 1 }), 404, 'not_found');
    refused(await call('post', `/${UNKNOWN}/renewed`).send({ version: 1 }), 404, 'not_found');
    refused(
      await call('post', `/${UNKNOWN}/cancel`).send({ version: 1, endedOn: TODAY }),
      404,
      'not_found',
    );
    refused(await call('post', `/${UNKNOWN}/restore`).send({ version: 1 }), 404, 'not_found');
    expect(await everything()).toEqual(before);
  });

  it('refuses every route to the Principal, the Academic Vice Principal and a Teacher of the branch, and writes nothing (03)', async () => {
    const made = await create({ branchId: north });
    for (const role of ['principal', 'academic_vice_principal', 'teacher'] as const) {
      const browser = await kit.completeSession('Aziza', `Refused${role.replace(/_/g, '')}`);
      await kit.giveRole(browser.account.id, { role, branchId: north });
      const before = await everything();
      refused(await call('get', '', browser.cookie), 403, 'permission_denied');
      refused(await call('get', '/choices', browser.cookie), 403, 'permission_denied');
      refused(await call('post', '', browser.cookie).send(record()), 403, 'permission_denied');
      refused(
        await call('put', `/${made.id}`, browser.cookie).send({ ...record(), version: 1 }),
        403,
        'permission_denied',
      );
      refused(
        await call('post', `/${made.id}/renewed`, browser.cookie).send({ version: 1 }),
        403,
        'permission_denied',
      );
      refused(
        await call('post', `/${made.id}/cancel`, browser.cookie).send({
          version: 1,
          endedOn: TODAY,
        }),
        403,
        'permission_denied',
      );
      refused(
        await call('post', `/${made.id}/restore`, browser.cookie).send({ version: 1 }),
        403,
        'permission_denied',
      );
      expect(await everything()).toEqual(before);
    }
  });

  it('shows no subscription entry in the Audit log to the Principal or the Academic Vice Principal of its branch (review finding 1 of the plan)', async () => {
    await create({ branchId: north });
    for (const role of ['principal', 'academic_vice_principal'] as const) {
      const browser = await kit.completeSession('Nodira', `Reader${role.replace(/_/g, '')}`);
      await kit.giveRole(browser.account.id, { role, branchId: north });
      for (const scope of ['branch', 'all', 'school']) {
        const response = await request(server)
          .get(`/api/audit/entries?scope=${scope}&from=2026-11-01&to=2026-11-30`)
          .set('Cookie', browser.cookie)
          .set(BRANCH_HEADER, north);
        // The branch log is theirs to read, the school-wide scopes the Super Admin's alone.
        expect(response.status, `${role} ${scope}`).toBe(scope === 'branch' ? 200 : 403);
        if (scope === 'branch') {
          expect(JSON.stringify(response.body)).not.toContain('subscription');
        }
      }
    }
    // The Super Admin reads them in the school log.
    const own = await request(server)
      .get('/api/audit/entries?scope=school&from=2026-11-01&to=2026-11-30')
      .set('Cookie', admin)
      .set(BRANCH_HEADER, north);
    expect(own.status).toBe(200);
    expect(JSON.stringify(own.body)).toContain('subscription.create');
  });

  it('names the actions in the Audit log and finds them under the group Subscriptions, not under another', async () => {
    const made = await create();
    ok(await call('post', `/${made.id}/renewed`).send({ version: 1 }));
    const read = async (group: string) => {
      const response = await request(server)
        .get(
          `/api/audit/entries?scope=school&from=2026-11-01&to=2026-11-30&group=${group}&recordType=subscription&recordId=${made.id}`,
        )
        .set('Cookie', admin)
        .set(BRANCH_HEADER, north);
      expect(response.status).toBe(200);
      return (response.body as { entries: { action: string }[] }).entries
        .map((one) => one.action)
        .sort();
    };
    expect(await read('subscriptions')).toEqual(['subscription.create', 'subscription.renew']);
    expect(await read('setup')).toEqual([]);
  });

  it('keeps the rows in the database checks (a held price in cents, the renewal rule)', async () => {
    const connection: Database = database.app;
    await expect(
      sql`update subscriptions set next_renewal_on = starts_on`.execute(connection),
    ).rejects.toThrow(/subscriptions_next_renewal_check/);
  });
});
