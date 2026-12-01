import { Logger } from '@nestjs/common';
import {
  printedParentSlipsSchema,
  relativeReportSchema,
  sessionResponseSchema,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../../database/database.js';
import { Transactions } from '../../../database/transactions.js';
import { ShippingLogger } from '../../../monitoring/monitoring.service.js';
import { ClassesKit } from '../../../testing/classes-kit.js';
import { dayTemplatesKit, type DayTemplatesKit } from '../../../testing/day-templates-kit.js';
import { ParentsKit } from '../../../testing/parents-kit.js';
import { cookieOf, errorCode, NEW_PASSWORD, signInKit } from '../../../testing/sign-in-kit.js';
import {
  signedLaunch,
  TEST_BOT_TOKEN,
  TEST_WEBHOOK_SECRET,
} from '../../../testing/telegram-kit.js';
import type { TelegramFetch } from './bot-api.js';
import { ClaimKeyExpiry } from './claim-key-expired.job.js';

const WEB_ORIGIN = 'https://app-test.example.invalid';
const MINUTE_MS = 60 * 1000;
const CHOSEN = 'invented-chosen-pass';
const PHONE = '+998901112233';

// Task 11.36 (pull request #424): the claim of a family account from the mini app with the
// bot's one-time key. `10`, Signing up through the bot, step 7 and "Which accounts"; `02`,
// Accounts and sign-in: build order (the public claim route); `edge/close-relatives` (a stranger
// uses the bot; a forgotten password; twins). Every name, phone, token and Telegram id is invented.
describe('the claim of a family account through the bot', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let parents: ParentsKit;
  /** A staff account that locks a parent's account in a test. */
  let lockerId: string;
  let nextChat = 8_500_000;
  let updateId = 1;

  const fakeFetch: TelegramFetch = () => Promise.resolve({ ok: true, status: 200 });

  const chat = (): number => {
    nextChat += 1;
    return nextChat;
  };

  const launch = (telegramUserId: number, signedAt = t.clock.now()) =>
    signedLaunch({ telegramUserId, signedAt, firstName: 'Invented' });

  const claim = (key: string, telegramInitData: string, password = CHOSEN) =>
    request(t.kit.server).post('/api/telegram/claim').send({ telegramInitData, key, password });

  const refusedWith = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response)).toBe(code);
  };

  /**
   * A key given by the bot to a chat for a student: the chat is put at the offer of that student
   * (its earlier steps are tested in `bot-sign-up.test.ts`) and "Yes" is pressed.
   */
  async function keyFor(
    chatId: number,
    studentId: string,
    branch = t.north,
    language: 'uz' | 'ru' | 'en' = 'uz',
  ): Promise<string> {
    const now = t.clock.now();
    await t.database.migrator
      .insertInto('bot_chats')
      .values({
        telegram_user_id: String(chatId),
        step: 'offer',
        language,
        phone: PHONE,
        phone_at: now,
        branch_id: branch,
        grade: 7,
        candidates: [studentId],
        offered: [studentId],
        expires_at: new Date(now.getTime() + 30 * MINUTE_MS),
        updated_at: now,
      })
      .onConflict((conflict) =>
        conflict.column('telegram_user_id').doUpdateSet({
          step: 'offer',
          language,
          branch_id: branch,
          offered: [studentId],
          candidates: [studentId],
          expires_at: new Date(now.getTime() + 30 * MINUTE_MS),
          updated_at: now,
        }),
      )
      .execute();
    updateId += 1;
    const answer = await request(t.kit.server)
      .post('/api/telegram/webhook')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send({
        update_id: updateId,
        callback_query: {
          id: `cb-${String(updateId)}`,
          from: { id: chatId, is_bot: false, first_name: 'Invented' },
          message: { message_id: 1, date: 1, chat: { id: chatId, type: 'private' } },
          data: `y:${studentId}`,
        },
      });
    const body = answer.body as {
      reply_markup?: { inline_keyboard?: { web_app?: { url: string } }[][] };
    };
    const url = body.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url;
    if (url === undefined) throw new Error(`No key: ${JSON.stringify(answer.body)}`);
    return new URL(url).searchParams.get('key') ?? '';
  }

  const accountOf = async (relativeId: string) => {
    const row = await t.database.migrator
      .selectFrom('relative_accounts as ra')
      .innerJoin('accounts as a', 'a.id', 'ra.account_id')
      .select(['a.id', 'a.login', 'a.must_change_password', 'a.password_hash'])
      .where('ra.relative_id', '=', relativeId)
      .executeTakeFirstOrThrow();
    return row;
  };

  const signIn = (login: string, password: string) =>
    request(t.kit.server).post('/api/auth/sign-in').send({ login, password });

  const childrenOf = (cookie: string) =>
    request(t.kit.server).get('/api/portal/children').set('Cookie', cookie);

  /** Every row of the tables a claim writes: what a refused one leaves. */
  const rowsOf = () =>
    Promise.all(
      [
        'accounts',
        'sessions',
        'telegram_links',
        'bot_claim_keys',
        'audit_log',
        'audit_log_school',
      ].map(
        async (table) =>
          (
            await sql`select * from ${sql.table(table)} as r order by r::text`.execute(
              t.database.migrator,
            )
          ).rows,
      ),
    );

  const pidOf = async (connection: Database): Promise<number> =>
    (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(connection)).rows[0]?.pid ??
    0;

  async function waitsOn(pid: number): Promise<boolean> {
    for (let i = 0; i < 200; i += 1) {
      const blocked = await sql<{ n: number }>`
        select count(*)::int as n from pg_stat_activity
        where datname = current_database() and ${pid}::int = any(pg_blocking_pids(pid))
      `.execute(t.database.migrator);
      if ((blocked.rows[0]?.n ?? 0) > 0) return true;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return false;
  }

  /** Whether at least `count` requests wait behind the held backend, also in a queue (5 s). */
  async function waitingOn(pid: number, count: number): Promise<boolean> {
    for (let i = 0; i < 200; i += 1) {
      const blocked = await sql<{ n: number }>`
        with first as (
          select pid from pg_stat_activity
          where datname = current_database() and ${pid}::int = any(pg_blocking_pids(pid))
        )
        select count(*)::int as n from pg_stat_activity a
        where a.datname = current_database()
          and (${pid}::int = any(pg_blocking_pids(a.pid))
            or pg_blocking_pids(a.pid) && array(select pid from first))
      `.execute(t.database.migrator);
      if ((blocked.rows[0]?.n ?? 0) >= count) return true;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return false;
  }

  const started = (run: () => PromiseLike<Response>): Promise<Response> =>
    new Promise<Response>((resolve, reject) => {
      run().then(resolve, reject);
    });

  beforeAll(async () => {
    t = await dayTemplatesKit({
      jobs: true,
      telegramFetch: fakeFetch,
      config: {
        telegram: {
          botToken: TEST_BOT_TOKEN,
          webhookSecret: TEST_WEBHOOK_SECRET,
          webOrigin: WEB_ORIGIN,
        },
      },
    });
    classes = new ClassesKit(t.database.migrator);
    lockerId = await classes.account();
    parents = new ParentsKit(t.app, t.database.migrator, lockerId);
    t.clock.set('2026-10-12T10:00:00+05:00');
  }, 120_000);

  afterAll(async () => {
    await t.close();
  });

  it('sets the password, links the chat with its phone and language, and opens the portal', async () => {
    const { studentId, relativeId } = await parents.student(t.north);
    const chatId = chat();
    const key = await keyFor(chatId, studentId, t.north, 'ru');
    const account = await accountOf(relativeId);
    expect(account.must_change_password).toBe(true);

    const lines: string[] = [];
    Logger.overrideLogger(new ShippingLogger());
    ShippingLogger.sink = (_level, line) => {
      lines.push(line);
    };
    let response: Response;
    try {
      response = await claim(key, launch(chatId));
    } finally {
      ShippingLogger.sink = undefined;
    }
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const session = sessionResponseSchema.parse(response.body);
    expect(session.login).toBe(account.login);
    const cookie = cookieOf(response) ?? '';

    const children = await childrenOf(cookie);
    expect(children.status, JSON.stringify(children.body)).toBe(200);
    expect(JSON.stringify(children.body)).toContain(studentId);

    const after = await accountOf(relativeId);
    expect(after.must_change_password).toBe(false);
    expect((await signIn(account.login, CHOSEN)).status).toBe(200);

    const link = await t.database.migrator
      .selectFrom('telegram_links')
      .selectAll()
      .where('telegram_user_id', '=', String(chatId))
      .where('ended_at', 'is', null)
      .executeTakeFirstOrThrow();
    expect(link).toMatchObject({ account_id: account.id, phone: PHONE, language: 'ru' });

    const keyRow = await t.database.migrator
      .selectFrom('bot_claim_keys')
      .select(['id', 'used_at'])
      .where('student_id', '=', studentId)
      .executeTakeFirstOrThrow();
    expect(keyRow.used_at?.getTime()).toBe(t.clock.now().getTime());
    // `10`, Audit: "A claim is logged with the chat and the phone".
    expect(await t.entries('telegram.claimed', keyRow.id)).toMatchObject([
      {
        branch_id: t.north,
        actor_id: account.id,
        details: { telegramUserId: String(chatId), phone: PHONE, studentId },
      },
    ]);
    // Neither the key nor the password reaches a log line or the audit log.
    const audit = JSON.stringify(
      (await sql`select * from audit_log`.execute(t.database.migrator)).rows.concat(
        (await sql`select * from audit_log_school`.execute(t.database.migrator)).rows,
      ),
    );
    for (const secret of [key, CHOSEN]) {
      expect(lines.join('\n')).not.toContain(secret);
      expect(audit).not.toContain(secret);
    }

    // Decision 7 (Look first): the shared phone is on the Parent page of the Academic Vice
    // Principal, and on no relatives' read, the Relatives tab of the Spiritual Vice Principal
    // included.
    const vice = (
      await signInKit(t.app, {
        newAccountsHold: { role: 'academic_vice_principal', branchId: t.north },
      }).completeSession('Northvice', 'Sultonov')
    ).cookie;
    const page = await t.get(`/api/people/parents/${relativeId}/account`, t.north, vice);
    expect(page.status, JSON.stringify(page.body)).toBe(200);
    expect(
      (page.body as { account: { telegramChats: { phone: string | null }[] } }).account
        .telegramChats[0]?.phone,
    ).toBe(PHONE);
    const spiritual = (
      await signInKit(t.app, {
        newAccountsHold: { role: 'spiritual_vice_principal', branchId: t.north },
      }).completeSession('Spiritual', 'Rustamov')
    ).cookie;
    for (const [path, cookie] of [
      [`/api/people/students/${studentId}/relatives`, spiritual],
      [`/api/people/students/${studentId}/relatives`, vice],
      [`/api/people/relatives/${relativeId}`, vice],
    ] as const) {
      const read = await t.get(path, t.north, cookie);
      expect(read.status, JSON.stringify(read.body)).toBe(200);
      expect(JSON.stringify(read.body)).not.toContain('998901112233');
    }
    expect(
      (await t.get(`/api/people/parents/${relativeId}/account`, t.north, spiritual)).status,
    ).toBe(403);

    // The same key again is refused, and nothing changes.
    const before = await rowsOf();
    refusedWith(await claim(key, launch(chatId), 'another-pass-123'), 410, 'claim_key_invalid');
    expect(await rowsOf()).toEqual(before);
    t.clock.advance(MINUTE_MS);
  });

  it('refuses a key at 15 minutes, of another Telegram user, unknown, or with a forged or old signature', async () => {
    const { studentId, relativeId } = await parents.student(t.north);
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    const issuedAt = t.clock.now().getTime();
    const before = await rowsOf();

    refusedWith(await claim(key, launch(chatId + 1)), 410, 'claim_key_invalid');
    refusedWith(await claim('A'.repeat(43), launch(chatId)), 410, 'claim_key_invalid');
    const forged = launch(chatId).replace(/hash=[0-9a-f]{64}/, `hash=${'0'.repeat(64)}`);
    refusedWith(await claim(key, forged), 401, 'telegram_sign_in_needed');
    const old = launch(chatId, new Date(issuedAt - 25 * 60 * MINUTE_MS));
    refusedWith(await claim(key, old), 401, 'telegram_sign_in_needed');
    t.clock.set(new Date(issuedAt + 15 * MINUTE_MS));
    refusedWith(await claim(key, launch(chatId)), 410, 'claim_key_invalid');
    expect(await rowsOf()).toEqual(before);

    // One millisecond before the 15 minutes, the key is taken.
    t.clock.set(new Date(issuedAt + 15 * MINUTE_MS - 1));
    expect((await claim(key, launch(chatId))).status).toBe(200);
    expect((await accountOf(relativeId)).must_change_password).toBe(false);
    t.clock.set(new Date(issuedAt + 16 * MINUTE_MS));
  });

  it('never takes over an account that has a password of its own', async () => {
    const { studentId, relativeId } = await parents.student(t.north);
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    // The family chose its password in a browser after the key was given.
    await t.database.migrator
      .updateTable('accounts')
      .set({ must_change_password: false, password_expires_at: null })
      .where('id', '=', (await accountOf(relativeId)).id)
      .execute();
    const before = await rowsOf();
    refusedWith(await claim(key, launch(chatId)), 409, 'account_has_password');
    expect(await rowsOf()).toEqual(before);
  });

  it('refuses a locked account, a relative no longer responsible, portal access off, a student who left', async () => {
    const cases: [string, (one: { studentId: string; relativeId: string }) => Promise<void>][] = [
      [
        'locked',
        async ({ relativeId }) => {
          const { id } = await accountOf(relativeId);
          await t.database.migrator
            .updateTable('accounts')
            .set({ locked_at: t.clock.now(), locked_by: lockerId, lock_reason: 'Invented reason' })
            .where('id', '=', id)
            .execute();
        },
      ],
      [
        'not responsible',
        async ({ studentId }) => {
          await parents.responsibleOf(t.north, studentId);
        },
      ],
      [
        'portal access off',
        async ({ studentId }) => {
          await t.database.migrator
            .updateTable('student_relatives')
            .set({ portal_access: false })
            .where('student_id', '=', studentId)
            .execute();
        },
      ],
      [
        'left',
        async ({ studentId }) => {
          await parents.members.leaving(t.database.migrator, t.north, studentId, '2026-10-12');
        },
      ],
    ];
    for (const [name, change] of cases) {
      const one = await parents.student(t.north);
      const chatId = chat();
      const key = await keyFor(chatId, one.studentId);
      await change(one);
      const before = await rowsOf();
      const response = await claim(key, launch(chatId));
      expect(errorCode(response), name).toBe('claim_not_allowed');
      expect(response.status).toBe(409);
      expect(await rowsOf()).toEqual(before);
    }
  });

  it('refuses a chat linked meanwhile to another account that can still sign in', async () => {
    const { studentId, relativeId } = await parents.student(t.north);
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    const other = await parents.student(t.north);
    const { account } = await parents.session(other.relativeId);
    const linked = await request(t.kit.server)
      .post('/api/auth/sign-in')
      .send({ login: account.login, password: NEW_PASSWORD, telegramInitData: launch(chatId) });
    expect(linked.status).toBe(200);
    const before = await rowsOf();
    refusedWith(await claim(key, launch(chatId)), 409, 'telegram_chat_linked');
    expect(await rowsOf()).toEqual(before);
    expect((await accountOf(relativeId)).must_change_password).toBe(true);
  });

  it('lets a family reset by the school claim through the bot; the slip and its session end', async () => {
    const { studentId, relativeId } = await parents.student(t.north);
    const { account, cookie: browser } = await parents.session(relativeId);
    // A session of now: the kit's staff sessions idle out while the clock moves.
    const vice = (
      await signInKit(t.app, {
        newAccountsHold: { role: 'academic_vice_principal', branchId: t.north },
      }).completeSession('Northvice', 'Sultonov')
    ).cookie;
    const reset = await t.post(
      `/api/people/parents/${relativeId}/password-reset`,
      t.north,
      { language: 'uz' },
      vice,
    );
    expect(reset.status, JSON.stringify(reset.body)).toBe(200);
    const slip = printedParentSlipsSchema.parse(reset.body).slips[0]?.password ?? '';
    expect(
      (await request(t.kit.server).get('/api/auth/session').set('Cookie', browser)).status,
    ).toBe(401);
    // The family signs in with the slip in a browser, and then chooses through the bot instead.
    const withSlip = await signIn(account.login, slip);
    expect(withSlip.status).toBe(200);
    const slipSession = cookieOf(withSlip) ?? '';
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    expect((await claim(key, launch(chatId))).status).toBe(200);
    expect((await signIn(account.login, CHOSEN)).status).toBe(200);
    expect((await signIn(account.login, slip)).status).toBe(401);
    expect(
      (await request(t.kit.server).get('/api/auth/session').set('Cookie', slipSession)).status,
    ).toBe(401);
    const open = await t.database.migrator
      .selectFrom('telegram_links')
      .select('telegram_user_id')
      .where('account_id', '=', account.id)
      .where('ended_at', 'is', null)
      .execute();
    expect(open.map((one) => one.telegram_user_id)).toEqual([String(chatId)]);
  });

  it('shows both twins after a claim through one of them', async () => {
    const { studentId, relativeId } = await parents.student(t.north);
    const twin = await parents.childOf(t.north, relativeId);
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    const response = await claim(key, launch(chatId));
    expect(response.status).toBe(200);
    const children = JSON.stringify((await childrenOf(cookieOf(response) ?? '')).body);
    expect(children).toContain(studentId);
    expect(children).toContain(twin);
  });

  it('takes one of two claims of one key at the same moment', async () => {
    const { studentId } = await parents.student(t.north);
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    const answers = await t.database.migrator.connection().execute(async (holder) => {
      await sql`begin`.execute(holder);
      const pid = await pidOf(holder);
      await sql`select 1 from bot_claim_keys where student_id = ${studentId} for update`.execute(
        holder,
      );
      const one = started(() => claim(key, launch(chatId)));
      expect(await waitsOn(pid)).toBe(true);
      const two = started(() => claim(key, launch(chatId), 'second-pass-1234'));
      await sql`commit`.execute(holder);
      return [await one, await two];
    });
    expect(answers.map((one) => one.status).sort()).toEqual([200, 410]);
  });

  it('checks portal access again after the student row that its switch holds', async () => {
    const { studentId, relativeId } = await parents.student(t.north);
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    const answer = await t.database.migrator.connection().execute(async (holder) => {
      await sql`begin`.execute(holder);
      const pid = await pidOf(holder);
      // What the switch of portal access writes, under the student row it locks.
      await sql`select 1 from students where id = ${studentId} for update`.execute(holder);
      await sql`update student_relatives set portal_access = false where student_id = ${studentId}`.execute(
        holder,
      );
      const claiming = started(() => claim(key, launch(chatId)));
      expect(await waitsOn(pid)).toBe(true);
      await sql`commit`.execute(holder);
      return claiming;
    });
    refusedWith(answer, 409, 'claim_not_allowed');
    expect((await accountOf(relativeId)).must_change_password).toBe(true);
  });

  /** A fresh session of a role (the kit's staff sessions idle out while the clock moves). */
  const staff = async (role: 'academic_vice_principal' | 'super_admin', last: string) =>
    (
      await signInKit(t.app, {
        newAccountsHold: role === 'super_admin' ? { role } : { role, branchId: t.north },
      }).completeSession('Invented', last)
    ).cookie;

  /** Every row a claim writes or a same-moment pair settles, for a refused claim. */
  async function inOrderBehind(
    lockSql: string,
    first: () => PromiseLike<Response>,
    second: () => PromiseLike<Response>,
  ): Promise<[Response, Response]> {
    return t.database.migrator.connection().execute(async (holder) => {
      await sql`begin`.execute(holder);
      const pid = await pidOf(holder);
      await sql.raw(lockSql).execute(holder);
      const one = started(first);
      expect(await waitingOn(pid, 1)).toBe(true);
      const two = started(second);
      expect(await waitingOn(pid, 2)).toBe(true);
      await sql`commit`.execute(holder);
      return [await one, await two];
    });
  }

  it('shows after a claim only the children the relative is responsible for, with portal access, active', async () => {
    const own = await parents.student(t.north);
    // A brother the mother is linked to but not responsible for.
    const notResponsible = await parents.childOf(t.north, own.relativeId);
    await parents.responsibleOf(t.north, notResponsible);
    // A sister with portal access off on the mother's link.
    const off = await parents.childOf(t.north, own.relativeId);
    await t.database.migrator
      .updateTable('student_relatives')
      .set({ portal_access: false })
      .where('student_id', '=', off)
      .where('relative_id', '=', own.relativeId)
      .execute();
    // A brother who left.
    const left = await parents.childOf(t.north, own.relativeId);
    await parents.members.leaving(t.database.migrator, t.north, left, '2026-10-01');
    // Another family's child, in this branch and in another.
    const strangerNorth = await parents.student(t.north);
    const strangerSouth = await parents.student(t.south);
    // From the school's switch to family accounts (task 11.34), only responsible links count.
    await parents.switched(new Date('2026-10-01T00:00:00+05:00'), async () => {
      const chatId = chat();
      const key = await keyFor(chatId, own.studentId);
      const response = await claim(key, launch(chatId));
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const cookie = cookieOf(response) ?? '';
      const listed = JSON.stringify((await childrenOf(cookie)).body);
      expect(listed).toContain(own.studentId);
      for (const hidden of [
        notResponsible,
        off,
        left,
        strangerNorth.studentId,
        strangerSouth.studentId,
      ]) {
        expect(listed).not.toContain(hidden);
        const read = await request(t.kit.server)
          .get(`/api/portal/children/${hidden}/grades`)
          .set('Cookie', cookie);
        expect(read.status, hidden).toBe(404);
      }
    });
  });

  it('refuses a password shorter than 8 or longer than 128 characters', async () => {
    const { studentId } = await parents.student(t.north);
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    const before = await rowsOf();
    refusedWith(await claim(key, launch(chatId), 'short7!'), 400, 'validation_failed');
    refusedWith(await claim(key, launch(chatId), 'x'.repeat(129)), 400, 'validation_failed');
    expect(await rowsOf()).toEqual(before);
  });

  it('keeps the phone of the key when the chat starts again before the claim', async () => {
    const { studentId, relativeId } = await parents.student(t.north);
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    // /start clears the conversation and its phone.
    await request(t.kit.server)
      .post('/api/telegram/webhook')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send({
        update_id: 999_001,
        message: {
          message_id: 1,
          date: 1,
          chat: { id: chatId, type: 'private' },
          from: { id: chatId, is_bot: false, first_name: 'Invented' },
          text: '/start',
        },
      });
    const response = await claim(key, launch(chatId));
    expect(response.status).toBe(200);
    const link = await t.database.migrator
      .selectFrom('telegram_links')
      .select('phone')
      .where('telegram_user_id', '=', String(chatId))
      .where('ended_at', 'is', null)
      .executeTakeFirstOrThrow();
    expect(link.phone).toBe(PHONE);
    const keyRow = await t.database.migrator
      .selectFrom('bot_claim_keys')
      .select('id')
      .where('student_id', '=', studentId)
      .executeTakeFirstOrThrow();
    expect(await t.entries('telegram.claimed', keyRow.id)).toMatchObject([
      { details: { phone: PHONE } },
    ]);
    // The parent's own list shows the phone; another family's list does not.
    const own = await request(t.kit.server)
      .get('/api/auth/telegram-links')
      .set('Cookie', cookieOf(response) ?? '');
    expect((own.body as { chats: { phone: string | null }[] }).chats[0]?.phone).toBe(PHONE);
    const other = await parents.student(t.north);
    const { cookie: otherCookie } = await parents.session(other.relativeId);
    const theirs = await request(t.kit.server)
      .get('/api/auth/telegram-links')
      .set('Cookie', otherCookie);
    expect(JSON.stringify(theirs.body)).not.toContain(PHONE);
    // The personal data report of the Super Admin keeps it with the link.
    const report = await t.post(
      `/api/people/relatives/${relativeId}/report`,
      t.north,
      {},
      await staff('super_admin', 'Reportov'),
    );
    expect(report.status, JSON.stringify(report.body)).toBe(200);
    expect(
      relativeReportSchema
        .parse(report.body)
        .relative.account?.telegramLinks.map((one) => one.phone),
    ).toEqual([PHONE]);
  });

  it('ends the other chats of the account at the claim', async () => {
    const { studentId, relativeId } = await parents.student(t.north);
    const chatId = chat();
    const key = await keyFor(chatId, studentId);
    const { id: accountId } = await accountOf(relativeId);
    // A chat linked before a reset that left no password of its own (written as it was).
    const otherChat = chat();
    await t.database.migrator
      .insertInto('telegram_links')
      .values({
        account_id: accountId,
        telegram_user_id: String(otherChat),
        linked_at: t.clock.now(),
      })
      .execute();
    expect((await claim(key, launch(chatId))).status).toBe(200);
    const links = await t.database.migrator
      .selectFrom('telegram_links')
      .select(['telegram_user_id', 'end_reason'])
      .where('account_id', '=', accountId)
      .orderBy('linked_at')
      .orderBy('id')
      .execute();
    expect(links).toEqual([
      { telegram_user_id: String(otherChat), end_reason: 'password_change' },
      { telegram_user_id: String(chatId), end_reason: null },
    ]);
  });

  describe('at the same moment', () => {
    const responsibleChange = (studentId: string, father: string, cookie: string) =>
      t.post(
        `/api/people/students/${studentId}/relatives/responsible`,
        t.north,
        {
          to: { kind: 'linked', relativeId: father },
          previous: 'keep',
          forSiblings: false,
          seen: [],
        },
        cookie,
      );

    it('refuses the claim when Change responsible comes first, and takes it when the claim does', async () => {
      const vice = await staff('academic_vice_principal', 'Changer');
      // Change responsible first: the mother is no longer responsible at the claim.
      const a = await parents.student(t.north);
      const fatherA = await parents.relativeOf(t.north, a.studentId);
      const chatA = chat();
      const keyA = await keyFor(chatA, a.studentId);
      const [changedA, claimedA] = await inOrderBehind(
        `select 1 from students where id = '${a.studentId}' for update`,
        () => responsibleChange(a.studentId, fatherA, vice),
        () => claim(keyA, launch(chatA)),
      );
      expect(changedA.status, JSON.stringify(changedA.body)).toBe(200);
      refusedWith(claimedA, 409, 'claim_not_allowed');
      expect((await accountOf(a.relativeId)).must_change_password).toBe(true);

      // The claim first: it is taken, and the change comes after it.
      const b = await parents.student(t.north);
      const fatherB = await parents.relativeOf(t.north, b.studentId);
      const chatB = chat();
      const keyB = await keyFor(chatB, b.studentId);
      const [claimedB, changedB] = await inOrderBehind(
        `select 1 from students where id = '${b.studentId}' for update`,
        () => claim(keyB, launch(chatB)),
        () => responsibleChange(b.studentId, fatherB, vice),
      );
      expect(claimedB.status, JSON.stringify(claimedB.body)).toBe(200);
      expect(changedB.status, JSON.stringify(changedB.body)).toBe(200);
      expect((await accountOf(b.relativeId)).must_change_password).toBe(false);
    });

    it("meets the school's reset on the account in both orders", async () => {
      const vice = await staff('academic_vice_principal', 'Resetov');
      const reset = (relativeId: string) =>
        t.post(
          `/api/people/parents/${relativeId}/password-reset`,
          t.north,
          { language: 'uz' },
          vice,
        );

      // The reset first: the claim still sets the family's password over the new slip.
      const a = await parents.student(t.north);
      await parents.session(a.relativeId);
      const resetFirst = await reset(a.relativeId);
      expect(resetFirst.status).toBe(200);
      const chatA = chat();
      const keyA = await keyFor(chatA, a.studentId);
      const { id: accountA, login: loginA } = await accountOf(a.relativeId);
      const [resetA, claimedA] = await inOrderBehind(
        `select 1 from accounts where id = '${accountA}' for update`,
        () => reset(a.relativeId),
        () => claim(keyA, launch(chatA)),
      );
      expect(resetA.status, JSON.stringify(resetA.body)).toBe(200);
      expect(claimedA.status, JSON.stringify(claimedA.body)).toBe(200);
      expect((await signIn(loginA, CHOSEN)).status).toBe(200);

      // The claim first: the reset after it takes the password back.
      const b = await parents.student(t.north);
      const chatB = chat();
      const keyB = await keyFor(chatB, b.studentId);
      const { id: accountB, login: loginB } = await accountOf(b.relativeId);
      const [claimedB, resetB] = await inOrderBehind(
        `select 1 from accounts where id = '${accountB}' for update`,
        () => claim(keyB, launch(chatB)),
        () => reset(b.relativeId),
      );
      expect(claimedB.status, JSON.stringify(claimedB.body)).toBe(200);
      expect(resetB.status, JSON.stringify(resetB.body)).toBe(200);
      expect((await signIn(loginB, CHOSEN)).status).toBe(401);
      expect((await accountOf(b.relativeId)).must_change_password).toBe(true);
    });
  });

  describe('the job of a key that expired unused', () => {
    const run = (keyId: string) =>
      t.app
        .get(Transactions)
        .run([t.north], (transaction) => t.app.get(ClaimKeyExpiry).log(transaction, { keyId }));

    it('logs an unused key once at its expiry, never before, and never a used one', async () => {
      const unused = await parents.student(t.north);
      const used = await parents.student(t.north);
      const chatA = chat();
      const chatB = chat();
      await keyFor(chatA, unused.studentId);
      const usedKey = await keyFor(chatB, used.studentId);
      expect((await claim(usedKey, launch(chatB))).status).toBe(200);
      const keys = await t.database.migrator
        .selectFrom('bot_claim_keys')
        .select(['id', 'student_id', 'expires_at'])
        .where('student_id', 'in', [unused.studentId, used.studentId])
        .execute();
      const unusedId = keys.find((key) => key.student_id === unused.studentId)?.id ?? '';
      const usedId = keys.find((key) => key.student_id === used.studentId)?.id ?? '';

      // Taken early, the job fails so that pg-boss tries again; nothing is logged.
      await expect(run(unusedId)).rejects.toThrow('not expired yet');
      expect(await t.entries('telegram.claim_key_expired', unusedId)).toEqual([]);
      t.clock.advance(15 * MINUTE_MS);
      await run(unusedId);
      await run(unusedId);
      await run(usedId);
      expect(await t.entries('telegram.claim_key_expired', unusedId)).toHaveLength(1);
      expect(await t.entries('telegram.claim_key_expired', usedId)).toEqual([]);
      t.clock.advance(MINUTE_MS);
    });
  });
});
