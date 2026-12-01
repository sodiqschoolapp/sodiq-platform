import { randomUUID } from 'node:crypto';
import {
  REQUEST_KEY_HEADER,
  familySwitchSchema,
  portalChildrenSchema,
  type FamilySwitch,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { dayTemplatesKit, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { familyKit, type FamilyKit } from '../../testing/family-kit.js';
import { ParentsKit } from '../../testing/parents-kit.js';
import { cookieOf, errorCode, NEW_PASSWORD, signInKit } from '../../testing/sign-in-kit.js';
import { signedLaunch, TEST_BOT_TOKEN } from '../../testing/telegram-kit.js';
import { FAMILY_SWITCH_LOCK } from './family-switch.service.js';

// All names and phones are invented. Task 11.34; edge/close-relatives, last row: "When the
// Super Admin switches to family accounts, after the brothers and sisters are put under one
// responsible relative, every account whose relative is responsible for no active student is
// switched off, its sessions and chat links ended, with no message. The switch shows a preview
// first and is audited." And "The responsible relative changes": "The child leaves the mother's
// family account and appears in the father's at once ... An account whose relative is
// responsible for no active student can no longer sign in, and its sessions and chat links end."
describe('family accounts and the switch (task 11.34)', () => {
  let t: DayTemplatesKit;
  let f: FamilyKit;
  let parents: ParentsKit;
  let chats = 0;

  const PATH = '/api/people/parent-accounts/family-switch';

  const preview = (cookie = '') =>
    request(t.kit.server)
      .get(PATH)
      .set('Cookie', cookie || t.admin);

  const confirm = (seen: string[], cookie = '', key: string = randomUUID()) =>
    request(t.kit.server)
      .post(PATH)
      .set('Cookie', cookie || t.admin)
      .set(REQUEST_KEY_HEADER, key)
      .send({ seen });

  async function previewed(): Promise<FamilySwitch> {
    const response = await preview();
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return familySwitchSchema.parse(response.body);
  }

  const refused = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response as never)).toBe(code);
  };

  /** The children the portal shows a parent's browser, by id. */
  async function children(cookie: string): Promise<string[]> {
    const response = await request(t.kit.server).get('/api/portal/children').set('Cookie', cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return portalChildrenSchema
      .parse(response.body)
      .children.map((child) => child.id)
      .sort();
  }

  /** A Parent account signed in with a password of its own, and a linked chat if asked. */
  async function parentOf(relativeId: string, chat = false) {
    const session = await parents.session(relativeId);
    let telegramUserId: number | null = null;
    if (chat) {
      chats += 1;
      telegramUserId = 7_340_000 + chats;
      const linked = await request(t.kit.server)
        .post('/api/auth/sign-in')
        .send({
          login: session.account.login,
          password: NEW_PASSWORD,
          telegramInitData: signedLaunch({ telegramUserId, signedAt: t.clock.now() }),
        });
      expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    }
    return {
      accountId: session.account.id,
      login: session.account.login,
      cookie: session.cookie,
      telegramUserId,
    };
  }

  const openTelegram = (telegramUserId: number) =>
    request(t.kit.server)
      .post('/api/auth/sign-in')
      .send({ telegramInitData: signedLaunch({ telegramUserId, signedAt: t.clock.now() }) });

  async function mainOf(studentId: string): Promise<string> {
    return (await f.links(studentId)).find((link) => link.main_contact)?.relative_id ?? '';
  }

  /** Makes a relative the main contact of a student (Change responsible of 11.32). */
  async function makeResponsible(studentId: string, relativeId: string, branch: string) {
    const response = await t.post(
      `/api/people/students/${studentId}/relatives/responsible`,
      branch,
      { to: { kind: 'linked', relativeId }, previous: 'keep', forSiblings: false, seen: [] },
      t.admin,
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(await mainOf(studentId)).toBe(relativeId);
  }

  /**
   * The Done when: a mother responsible for one child and a father for the other, both linked
   * to both, the children in north and south.
   */
  async function twoParents(names: { mother: string; father: string }) {
    const motherPhone = f.phone();
    const first = await f.student(
      [
        f.newRelative(motherPhone, { fullName: names.mother }),
        f.newRelative(null, { fullName: names.father, mainContact: false, relationship: 'father' }),
      ],
      t.north,
      { firstName: 'Aziza' },
    );
    const links = await f.links(first.id);
    const mother = links.find((link) => link.main_contact)?.relative_id ?? '';
    const father = links.find((link) => !link.main_contact)?.relative_id ?? '';
    const second = await f.student(
      [f.existing(father, null, true), f.existing(mother, motherPhone, false)],
      t.south,
      { firstName: 'Bobur' },
    );
    return { first: first.id, second: second.id, mother, father };
  }

  async function signedIn(first: string, last: string, role: string, branchId?: string) {
    const browser = await t.kit.completeSession(first, last);
    await t.kit.giveRole(browser.account.id, {
      role: role as never,
      ...(branchId === undefined ? {} : { branchId }),
    });
    return browser.cookie;
  }

  /** The school-wide entries of an action (the switch names no branch). */
  async function schoolEntries(action: string, recordId?: string) {
    let query = t.database.migrator
      .selectFrom('audit_log_school')
      .selectAll()
      .where('action', '=', action)
      .orderBy('occurred_at')
      .orderBy('id');
    if (recordId !== undefined) {
      query = query.where('record_id', '=', recordId);
    }
    return query.execute();
  }

  /** The jobs of the bot in the queue (every state). */
  async function telegramJobs(): Promise<number> {
    const found = await sql<{ n: number }>`
      select count(*)::int as n from pgboss.job where name like 'telegram.%' or name like 'announcement%'
    `.execute(t.database.migrator);
    return found.rows[0]?.n ?? 0;
  }

  const switchRow = () =>
    t.database.migrator.selectFrom('family_accounts_switch').selectAll().executeTakeFirst();

  beforeAll(async () => {
    t = await dayTemplatesKit({
      jobs: true,
      config: {
        telegram: {
          botToken: TEST_BOT_TOKEN,
          webhookSecret: undefined,
          webOrigin: 'https://app-test.example.invalid',
        },
      },
    });
    f = familyKit(t, 3400000);
    await f.years();
    const admin = await t.database.migrator
      .selectFrom('accounts')
      .select('id')
      .orderBy('id')
      .executeTakeFirstOrThrow();
    parents = new ParentsKit(t.app, t.database.migrator, admin.id);
  });

  afterAll(async () => {
    await t.close();
  });

  describe('the switch, from a split family to one responsible relative', () => {
    afterEach(async () => {
      // Each test starts before the switch: the migrator takes the moment back (owner only).
      await t.database.migrator.deleteFrom('family_accounts_switch').execute();
    });

    it('switches the school once the family is under one relative, as the Done when says', async () => {
      const family = await twoParents({ mother: 'Malika Yusupova', father: 'Rustam Yusupov' });
      const mother = await parentOf(family.mother);
      const father = await parentOf(family.father, true);
      // Before the switch every account reads its relative's links as before (decision 1).
      expect(await children(father.cookie)).toEqual([family.first, family.second].sort());

      // The preview: the family is split, so the switch waits.
      const split = await previewed();
      expect(split.switched).toBeNull();
      expect(split.splitFamilies).toBeGreaterThanOrEqual(1);
      refused(await confirm(split.accounts.map((one) => one.accountId)), 409, 'families_split');
      expect(await switchRow()).toBeUndefined();

      // The family put under the mother (11.33 or Change responsible).
      await makeResponsible(family.second, family.mother, t.south);
      const ready = await previewed();
      expect(ready.splitFamilies).toBe(0);
      const listed = ready.accounts.find((one) => one.accountId === father.accountId);
      expect(listed).toEqual({
        accountId: father.accountId,
        relativeName: 'Rustam Yusupov',
        login: father.login,
        ownPassword: true,
        openChats: 1,
        openSignIns: expect.any(Number) as number,
      });
      expect(listed?.openSignIns).toBeGreaterThanOrEqual(1);
      expect(ready.accounts.some((one) => one.accountId === mother.accountId)).toBe(false);
      // Until the switch the father still sees both children.
      expect(await children(father.cookie)).toEqual([family.first, family.second].sort());

      // A changed list is refused, with nothing written.
      refused(
        await confirm(ready.accounts.map((one) => one.accountId).slice(1)),
        409,
        'family_switch_changed',
      );
      expect(await switchRow()).toBeUndefined();

      const jobsBefore = await telegramJobs();
      const done = await confirm(ready.accounts.map((one) => one.accountId));
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      // No message: no job of the bot was queued by the switch.
      expect(await telegramJobs()).toBe(jobsBefore);
      const answer = familySwitchSchema.parse(done.body);
      expect(answer.switched?.at).toBe(t.clock.now().toISOString());
      expect(answer.accounts).toEqual([]);

      // The father, not responsible, is refused at sign-in as a wrong password is.
      refused(await signInKit(t.app).signIn(father.login, NEW_PASSWORD), 401, 'sign_in_failed');
      // His browser session was ended by the switch.
      const portal = await request(t.kit.server)
        .get('/api/portal/children')
        .set('Cookie', father.cookie);
      expect(portal.status).toBe(401);
      const fatherSessions = await t.database.migrator
        .selectFrom('sessions')
        .select(['ended_at', 'end_reason'])
        .where('account_id', '=', father.accountId)
        .execute();
      expect(fatherSessions.length).toBeGreaterThan(0);
      for (const one of fatherSessions) {
        expect(one.end_reason).toBe('blocked');
      }
      // His chat no longer opens the portal; its link ended with no message.
      const chat = await t.database.migrator
        .selectFrom('telegram_links')
        .select(['ended_at', 'end_reason', 'told_at'])
        .where('account_id', '=', father.accountId)
        .executeTakeFirstOrThrow();
      expect([chat.end_reason, chat.told_at]).toEqual(['blocked', null]);
      const opened = await openTelegram(father.telegramUserId ?? 0);
      expect(opened.status).not.toBe(200);
      expect(cookieOf(opened)).toBeUndefined();
      const notices = await t.database.migrator
        .selectFrom('login_notices')
        .select('id')
        .where(
          'telegram_link_id',
          'in',
          t.database.migrator
            .selectFrom('telegram_links')
            .select('id')
            .where('account_id', '=', father.accountId),
        )
        .execute();
      expect(notices).toEqual([]);

      // The mother, responsible for children in two branches, sees both.
      expect(await children(mother.cookie)).toEqual([family.first, family.second].sort());

      // Audited: the switch, and the account switched off.
      const switched = await schoolEntries('family_accounts.switch');
      expect(switched.at(-1)?.details).toMatchObject({
        accountsSwitchedOff: ready.accounts.length,
      });
      const off = await schoolEntries('parent_account.switched_off', father.accountId);
      expect(off).toHaveLength(1);
      expect(off[0]?.details).toMatchObject({ chatsEnded: 1 });
      expect(off[0]?.person_id).toBe(family.father);

      // Made once.
      refused(await confirm([]), 409, 'family_switch_done');
      const after = await previewed();
      expect(after.switched?.at).toBe(answer.switched?.at);
    });

    it('moves a child between accounts at once after the switch, and ends an account left with none', async () => {
      const family = await twoParents({ mother: 'Nodira Saidova', father: 'Sardor Saidov' });
      await makeResponsible(family.second, family.mother, t.south);
      const mother = await parentOf(family.mother, true);
      const done = await confirm((await previewed()).accounts.map((one) => one.accountId));
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      expect(await children(mother.cookie)).toEqual([family.first, family.second].sort());

      // The father becomes responsible for the first child: it is in his account at once.
      await makeResponsible(family.first, family.father, t.north);
      const father = await parentOf(family.father);
      expect(await children(father.cookie)).toEqual([family.first]);
      expect(await children(mother.cookie)).toEqual([family.second]);

      // And for the second: the mother is left with none, refused from her next request.
      await makeResponsible(family.second, family.father, t.south);
      expect(await children(father.cookie)).toEqual([family.first, family.second].sort());
      const refusedNow = await request(t.kit.server)
        .get('/api/portal/children')
        .set('Cookie', mother.cookie);
      expect(refusedNow.status).toBe(401);
      // The refused request ended her session, and the end survived the refusal (correction 2).
      const ended = await t.database.migrator
        .selectFrom('sessions')
        .select(['ended_at', 'end_reason'])
        .where('account_id', '=', mother.accountId)
        .where('end_reason', '=', 'blocked')
        .execute();
      expect(ended.length).toBeGreaterThan(0);
      expect(ended[0]?.ended_at).not.toBeNull();
      // And her chat link (edge/close-relatives: "its sessions and chat links end").
      const chat = await t.database.migrator
        .selectFrom('telegram_links')
        .select(['end_reason', 'told_at'])
        .where('account_id', '=', mother.accountId)
        .executeTakeFirstOrThrow();
      expect([chat.end_reason, chat.told_at]).toEqual(['blocked', null]);
      // Made responsible again, her old session stays ended: she signs in again.
      await makeResponsible(family.second, family.mother, t.south);
      const again = await request(t.kit.server)
        .get('/api/portal/children')
        .set('Cookie', mother.cookie);
      expect(again.status).toBe(401);
      const signed = await signInKit(t.app).signIn(mother.login, NEW_PASSWORD);
      expect(signed.status).toBe(200);
      // The family under one relative again, for the tests that follow.
      await makeResponsible(family.first, family.mother, t.north);
    });
  });

  describe('refusals, the request key and atomicity', () => {
    afterEach(async () => {
      await t.database.migrator.deleteFrom('family_accounts_switch').execute();
    });

    async function ready(): Promise<string[]> {
      const answer = await previewed();
      expect(answer.splitFamilies, 'the school has split families').toBe(0);
      return answer.accounts.map((one) => one.accountId);
    }

    it("is the Super Admin's alone: the Academic Vice Principal and a parent are refused", async () => {
      const vice = await signedIn('Dilnoza', 'Rahimova', 'academic_vice_principal', t.north);
      refused(await preview(vice), 403, 'permission_denied');
      refused(await confirm([], vice), 403, 'permission_denied');
      const own = await f.student(
        [f.newRelative(f.phone(), { fullName: 'Zarina Qodirova' })],
        t.north,
        {
          firstName: 'Kamron',
        },
      );
      const parent = await parentOf(await mainOf(own.id));
      expect((await preview(parent.cookie)).status).toBe(403);
      expect((await confirm([], parent.cookie)).status).toBe(403);
      expect(await switchRow()).toBeUndefined();
    });

    it("answers a repeated key with the stored answer, and refuses another account's key and a role refused", async () => {
      const key = randomUUID();
      const seen = await ready();
      const first = await confirm(seen, '', key);
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      const repeat = await confirm(seen, '', key);
      expect([repeat.status, repeat.body]).toEqual([200, first.body]);
      const other = await signedIn('Javohir', 'Olimov', 'super_admin');
      refused(await confirm(seen, other, key), 409, 'request_key_reused');
      const vice = await signedIn('Feruza', 'Azimova', 'academic_vice_principal', t.north);
      refused(await confirm(seen, vice, key), 403, 'permission_denied');
    });

    it('leaves nothing written when the switch fails after the sessions ended', async () => {
      const family = await twoParents({ mother: 'Sevara Jurayeva', father: 'Ulugbek Jurayev' });
      await makeResponsible(family.second, family.mother, t.south);
      const father = await parentOf(family.father, true);
      const seen = await ready();
      expect(seen).toContain(father.accountId);
      // The last write of the switch, its own audit entry, fails.
      await sql`
        create function test_fail_switch() returns trigger language plpgsql as $$
        begin
          if new.action = 'family_accounts.switch' then
            raise exception 'test failure';
          end if;
          return new;
        end $$
      `.execute(t.database.migrator);
      await sql`
        create trigger test_fail_switch before insert on audit_log_school
        for each row execute function test_fail_switch()
      `.execute(t.database.migrator);
      try {
        expect((await confirm(seen)).status).toBe(500);
      } finally {
        await sql`drop trigger test_fail_switch on audit_log_school`.execute(t.database.migrator);
        await sql`drop function test_fail_switch()`.execute(t.database.migrator);
      }
      expect(await switchRow()).toBeUndefined();
      const open = await t.database.migrator
        .selectFrom('sessions')
        .select('id')
        .where('account_id', '=', father.accountId)
        .where('ended_at', 'is', null)
        .execute();
      expect(open.length).toBeGreaterThan(0);
      const chat = await t.database.migrator
        .selectFrom('telegram_links')
        .select('ended_at')
        .where('account_id', '=', father.accountId)
        .executeTakeFirstOrThrow();
      expect(chat.ended_at).toBeNull();
      expect(await schoolEntries('parent_account.switched_off', father.accountId)).toEqual([]);
      expect(await children(father.cookie)).toContain(family.first);
    });
  });

  describe('at the same moment', () => {
    afterEach(async () => {
      await t.database.migrator.deleteFrom('family_accounts_switch').execute();
    });

    it('a second confirm waits on the lock of the first and is refused family_switch_done', async () => {
      const seen = (await previewed()).accounts.map((one) => one.accountId);
      const account = await t.database.migrator
        .selectFrom('accounts')
        .select('id')
        .orderBy('id')
        .executeTakeFirstOrThrow();
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let pid = 0;
      let ready: () => void = () => undefined;
      const isReady = new Promise<void>((resolve) => {
        ready = resolve;
      });
      // The held side does what the route does: the lock first, then the switch row.
      const held = t.app
        .get(Transactions)
        .run([], async (transaction) => {
          pid =
            (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction))
              .rows[0]?.pid ?? 0;
          await sql`select pg_advisory_xact_lock(hashtextextended(${FAMILY_SWITCH_LOCK}, 0))`.execute(
            transaction,
          );
          await transaction
            .insertInto('family_accounts_switch')
            .values({ switched_at: t.clock.now(), switched_by: account.id })
            .execute();
          ready();
          await released;
        })
        .catch((error: unknown) => error);
      await Promise.race([isReady, held]);
      const waiting = new Promise<Response>((resolve, reject) => {
        confirm(seen).then(resolve, reject);
      });
      await expect
        .poll(
          async () =>
            (
              await sql<{ n: number }>`
                select count(*)::int as n from pg_stat_activity a
                where a.datname = current_database()
                  and ${pid}::int = any(pg_blocking_pids(a.pid))
              `.execute(t.database.migrator)
            ).rows[0]?.n ?? 0,
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);
      release();
      expect(await held).toBeUndefined();
      refused(await waiting, 409, 'family_switch_done');
    });

    /** A transaction held open after `work`, with its backend's pid. */
    async function hold(work: (transaction: Transaction) => Promise<void>) {
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let ready: () => void = () => undefined;
      const isReady = new Promise<void>((resolve) => {
        ready = resolve;
      });
      let pid = 0;
      const done = t.app
        .get(Transactions)
        .run([], async (transaction) => {
          pid =
            (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction))
              .rows[0]?.pid ?? 0;
          await work(transaction);
          ready();
          await released;
        })
        .catch((error: unknown) => error);
      await Promise.race([isReady, done]);
      return { release, done, pid: () => pid };
    }

    /** Waits until a backend of this database is blocked by the held transaction's pid. */
    async function blockedBy(pid: number) {
      await expect
        .poll(
          async () =>
            (
              await sql<{ n: number }>`
                select count(*)::int as n from pg_stat_activity a
                where a.datname = current_database() and ${pid}::int = any(pg_blocking_pids(a.pid))
              `.execute(t.database.migrator)
            ).rows[0]?.n ?? 0,
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);
    }

    it('a password sign-in waiting on a switch that holds the account is refused (switch first)', async () => {
      const family = await twoParents({ mother: 'Dilbar Hasanova', father: 'Otabek Hasanov' });
      await makeResponsible(family.second, family.mother, t.south);
      const father = await parentOf(family.father);
      const seen = (await previewed()).accounts.map((one) => one.accountId);
      expect(seen).toContain(father.accountId);
      const admin = await t.database.migrator
        .selectFrom('accounts')
        .select('id')
        .orderBy('id')
        .executeTakeFirstOrThrow();
      // The held side does what the switch does: the lock, the account row, the switch row.
      const held = await hold(async (transaction) => {
        await sql`select pg_advisory_xact_lock(hashtextextended(${FAMILY_SWITCH_LOCK}, 0))`.execute(
          transaction,
        );
        await transaction
          .selectFrom('accounts')
          .select('id')
          .where('id', '=', father.accountId)
          .forUpdate()
          .execute();
        await transaction
          .insertInto('family_accounts_switch')
          .values({ switched_at: t.clock.now(), switched_by: admin.id })
          .execute();
      });
      const signing = new Promise<Response>((resolve, reject) => {
        signInKit(t.app).signIn(father.login, NEW_PASSWORD).then(resolve, reject);
      });
      await blockedBy(held.pid());
      held.release();
      expect(await held.done).toBeUndefined();
      refused(await signing, 401, 'sign_in_failed');
    });

    it('a switch waiting on a sign-in that holds the account ends the new session (sign-in first)', async () => {
      const family = await twoParents({ mother: 'Mohira Aliyeva', father: 'Bekzod Aliyev' });
      await makeResponsible(family.second, family.mother, t.south);
      const father = await parentOf(family.father);
      const seen = (await previewed()).accounts.map((one) => one.accountId);
      // The held side does what a sign-in does: the account row, then a new session.
      let heldSession = '';
      const held = await hold(async (transaction) => {
        await transaction
          .selectFrom('accounts')
          .select('id')
          .where('id', '=', father.accountId)
          .forUpdate()
          .execute();
        heldSession = (
          await transaction
            .insertInto('sessions')
            .values({
              account_id: father.accountId,
              token_hash: randomUUID().replace(/-/g, '').repeat(2),
              created_at: t.clock.now(),
              last_used_at: t.clock.now(),
              trust_requested: false,
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      });
      const switching = new Promise<Response>((resolve, reject) => {
        confirm(seen).then(resolve, reject);
      });
      await blockedBy(held.pid());
      held.release();
      expect(await held.done).toBeUndefined();
      const done = await switching;
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      const session = await t.database.migrator
        .selectFrom('sessions')
        .select(['ended_at', 'end_reason'])
        .where('id', '=', heldSession)
        .executeTakeFirstOrThrow();
      expect(session.end_reason).toBe('blocked');
    });

    it('a sign-in made before the switch is ended by it; one after the switch is refused', async () => {
      const family = await twoParents({ mother: 'Shahnoza Karimova', father: 'Jasur Karimov' });
      await makeResponsible(family.second, family.mother, t.south);
      const father = await parentOf(family.father);
      // Signed in before: a second session, ended by the switch.
      const before = await signInKit(t.app).signIn(father.login, NEW_PASSWORD);
      expect(before.status).toBe(200);
      const done = await confirm((await previewed()).accounts.map((one) => one.accountId));
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      const open = await t.database.migrator
        .selectFrom('sessions')
        .select('id')
        .where('account_id', '=', father.accountId)
        .where('ended_at', 'is', null)
        .execute();
      expect(open).toEqual([]);
      // After: refused.
      refused(await signInKit(t.app).signIn(father.login, NEW_PASSWORD), 401, 'sign_in_failed');
    });
  });
});
