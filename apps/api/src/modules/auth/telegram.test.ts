import { Logger } from '@nestjs/common';
import {
  parentAccountSchema,
  relativeReportSchema,
  sessionResponseSchema,
  BOT_CHOOSE_LANGUAGE,
  BOT_SIGN_UP_TEXTS,
  TELEGRAM_TEXTS,
  telegramLinksListSchema,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../database/database.js';
import { Transactions } from '../../database/transactions.js';
import { ShippingLogger } from '../../monitoring/monitoring.service.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { createTestApp } from '../../testing/create-test-app.js';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { ParentsKit } from '../../testing/parents-kit.js';
import { cookieOf, errorCode, NEW_PASSWORD, signInKit } from '../../testing/sign-in-kit.js';
import { signedLaunch, TEST_BOT_TOKEN, TEST_WEBHOOK_SECRET } from '../../testing/telegram-kit.js';
import type { TelegramFetch } from '../portal/telegram/bot-api.js';
import { TellMovedSender } from '../portal/telegram/tell-moved.job.js';

const HOUR_MS = 60 * 60 * 1000;
const WEB_ORIGIN = 'https://app-test.example.invalid';

/** The calls the bot made to the Bot API: the address without the token, and the body. */
interface BotCall {
  method: string;
  body: Record<string, unknown>;
}

// Task 11.4 (pull request #298): the Telegram bot and the chat link; task 11.35 (pull request
// #423): up to five chats per account, language per chat. `10`, Signing in: Telegram;
// `02`, Accounts and sign-in (the webhook); `edge/close-relatives` (a shared phone; a forgotten
// password or lost phone). Every name, token, secret and Telegram id is invented.
describe('the Telegram chat link', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let parents: ParentsKit;
  let southVice: string;
  let tutor: string;
  /** A staff account that locks a parent's account in a test. */
  let lockerId: string;
  let nextChat = 7_000_100;
  const botCalls: BotCall[] = [];
  let botAnswer = { ok: true, status: 200 };

  const fakeFetch: TelegramFetch = (url, init) => {
    const method = url.slice(url.lastIndexOf('/') + 1);
    botCalls.push({
      method,
      body: JSON.parse(typeof init.body === 'string' ? init.body : '{}') as Record<string, unknown>,
    });
    return Promise.resolve(botAnswer);
  };

  const chat = (): number => {
    nextChat += 1;
    return nextChat;
  };

  const launch = (telegramUserId: number, signedAt = t.clock.now()) =>
    signedLaunch({ telegramUserId, signedAt });

  const server = () => t.kit.server;

  const launchSignIn = (telegramInitData: string) =>
    request(server()).post('/api/auth/sign-in').send({ telegramInitData });

  const passwordSignIn = (login: string, password: string, telegramInitData?: string) =>
    request(server())
      .post('/api/auth/sign-in')
      .send(
        telegramInitData === undefined
          ? { login, password }
          : { login, password, telegramInitData },
      );

  const changePassword = (
    cookie: string,
    currentPassword: string,
    newPassword: string,
    telegramInitData?: string,
  ) =>
    request(server())
      .post('/api/auth/password')
      .set('Cookie', cookie)
      .send({
        currentPassword,
        newPassword,
        ...(telegramInitData === undefined ? {} : { telegramInitData }),
      });

  const sessionOf = (cookie: string) =>
    request(server()).get('/api/auth/session').set('Cookie', cookie);

  // Task 11.35: one chat of several, named by its link.
  const unlinkOwn = (linkId: string, cookie?: string) => {
    const call = request(server()).delete(`/api/auth/telegram-links/${linkId}`);
    return cookie === undefined ? call : call.set('Cookie', cookie);
  };

  const ownChats = (cookie?: string) => {
    const call = request(server()).get('/api/auth/telegram-links');
    return cookie === undefined ? call : call.set('Cookie', cookie);
  };

  const unlinkBy = (
    relativeId: string,
    linkId: string,
    branch = t.north,
    cookie = t.vicePrincipal,
  ) => t.post(`/api/people/parents/${relativeId}/telegram-unlink`, branch, { linkId }, cookie);

  /** A request started at once (a supertest request runs only once awaited). */
  const started = (run: () => PromiseLike<Response>): Promise<Response> =>
    new Promise<Response>((resolve, reject) => {
      run().then(resolve, reject);
    });

  const refusedWith = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response)).toBe(code);
  };

  const cookieFrom = (response: Response): string => {
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const cookie = cookieOf(response);
    if (cookie === undefined) throw new Error('The sign-in gave no session cookie.');
    return cookie;
  };

  /** The links of an account, oldest first. */
  const linksOf = (accountId: string) =>
    t.database.migrator
      .selectFrom('telegram_links')
      .selectAll()
      .where('account_id', '=', accountId)
      .orderBy('linked_at')
      .orderBy('id')
      .execute();

  const openLinkOfChat = (chatId: number) =>
    t.database.migrator
      .selectFrom('telegram_links')
      .selectAll()
      .where('telegram_user_id', '=', String(chatId))
      .where('ended_at', 'is', null)
      .executeTakeFirst();

  /** A parent whose own password is chosen (signed in once in a browser). */
  async function parent(branch = t.north) {
    const { studentId, relativeId } = await parents.student(branch);
    const { account } = await parents.session(relativeId);
    return { studentId, relativeId, account, login: account.login };
  }

  /** A further chat of a linked parent, linked and then ended: its link id. */
  async function endedLinkOf(linked: { login: string; account: { id: string } }): Promise<string> {
    const chatId = chat();
    cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(chatId)));
    const link = await openLinkOfChat(chatId);
    await t.database.migrator
      .updateTable('telegram_links')
      .set({ ended_at: t.clock.now(), end_reason: 'unlinked' })
      .where('id', '=', link?.id ?? '')
      .execute();
    return link?.id ?? '';
  }

  /** A parent linked to a new chat through the mini app, with the session it opened. */
  async function linkedParent(branch = t.north) {
    const one = await parent(branch);
    const chatId = chat();
    const cookie = cookieFrom(await passwordSignIn(one.login, NEW_PASSWORD, launch(chatId)));
    return { ...one, chatId, cookie };
  }

  const telegramJobs = async () =>
    (
      await sql<{
        data: { data: { linkId: string } };
      }>`select data from pgboss.job where name = 'telegram.tell_moved' order by created_on`.execute(
        t.database.migrator,
      )
    ).rows.map((row) => row.data.data.linkId);

  /** The log lines written while `work` runs (`ShippingLogger.sink`); none is printed. */
  async function logLinesOf(work: () => Promise<unknown>): Promise<string[]> {
    const lines: string[] = [];
    Logger.overrideLogger(new ShippingLogger());
    ShippingLogger.sink = (_level, text) => {
      lines.push(text);
    };
    try {
      await work();
    } finally {
      ShippingLogger.sink = undefined;
    }
    return lines;
  }

  /** The backend of a held connection. */
  const pidOf = async (connection: Database): Promise<number> =>
    (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(connection)).rows[0]?.pid ??
    0;

  /** Whether a request of this test database waits on the held backend (up to 5 s). */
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

  /**
   * Whether at least `count` requests of this test database wait behind the held backend (5 s):
   * on it, or on a request that waits on it (the second in the queue of a row lock waits on the
   * first, which holds the row's tuple lock).
   */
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

  /**
   * Two real routes in a fixed order behind the held account row (`inOrder` of
   * .claude/rules/api.md): the second starts once the first waits; the answers in that order.
   */
  async function inOrderOnAccount(
    accountId: string,
    first: () => PromiseLike<Response>,
    second: () => PromiseLike<Response>,
  ): Promise<[Response, Response]> {
    return t.database.app.connection().execute(async (holder) => {
      await sql`begin`.execute(holder);
      const pid = await pidOf(holder);
      await sql`select id from accounts where id = ${accountId} for update`.execute(holder);
      const one = started(first);
      expect(await waitingOn(pid, 1)).toBe(true);
      const two = started(second);
      expect(await waitingOn(pid, 2)).toBe(true);
      await sql`commit`.execute(holder);
      return [await one, await two];
    });
  }

  /** The school-wide audit entries of an action (links and sign-ins have no branch). */
  const schoolEntries = (action: string, recordId?: string) => {
    let query = t.database.migrator
      .selectFrom('audit_log_school')
      .selectAll()
      .where('action', '=', action)
      .orderBy('occurred_at')
      .orderBy('id');
    if (recordId !== undefined) query = query.where('record_id', '=', recordId);
    return query.execute();
  };

  /** Every row of the tables a link route writes, and the log: what a refused one leaves. */
  const rowsOf = () =>
    Promise.all(
      ['telegram_links', 'sessions', 'accounts', 'audit_log', 'audit_log_school'].map(
        async (table) =>
          (
            await sql`select * from ${sql.table(table)} as r order by r::text`.execute(
              t.database.migrator,
            )
          ).rows,
      ),
    );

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
    southVice = (
      await signInKit(t.app, {
        newAccountsHold: { role: 'academic_vice_principal', branchId: t.south },
      }).completeSession('Southvice', 'Nazarov')
    ).cookie;
    tutor = (
      await signInKit(t.app, { newAccountsHold: { role: 'tutor', branchId: t.north } }).fullSession(
        'Tutor',
        'Qosimov',
      )
    ).cookie;
  }, 120_000);

  afterAll(async () => {
    await t.close();
  });

  describe('the webhook', () => {
    const webhook = (body: object, secret?: string) => {
      const call = request(server()).post('/api/telegram/webhook');
      return (
        secret === undefined ? call : call.set('X-Telegram-Bot-Api-Secret-Token', secret)
      ).send(body);
    };
    const start = (chatId: number, languageCode?: string, type = 'private', text = '/start') => ({
      update_id: 1,
      message: {
        message_id: 5,
        date: 1_700_000_000,
        chat: { id: chatId, type },
        from: {
          id: chatId,
          is_bot: false,
          first_name: 'Invented',
          ...(languageCode === undefined ? {} : { language_code: languageCode }),
        },
        text,
      },
    });

    it('refuses a call without the secret, or with another one, before reading it', async () => {
      refusedWith(await webhook(start(chat())), 401, 'not_signed_in');
      refusedWith(
        await webhook(start(chat()), 'another-invented-secret-0000'),
        401,
        'not_signed_in',
      );
      refusedWith(await webhook({ not: 'an update' }), 401, 'not_signed_in');
    });

    // Review correction 3: Telegram's call carries no Origin and no Sec-Fetch-Site, and the
    // same-site guard of changing requests lets it through without being loosened.
    // Task 11.36 (`10`, Signing up through the bot; **Look first**, rewritten because the
    // requirement changed): /start in a chat that is not linked begins the sign-up with the
    // language question; a linked chat gets "Open the app" and "Change language".
    it('answers /start in a chat that is not linked with the language question', async () => {
      const response = await webhook(start(chat(), 'ru'), TEST_WEBHOOK_SECRET);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        method: 'sendMessage',
        chat_id: nextChat,
        text: BOT_CHOOSE_LANGUAGE,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "O'zbekcha", callback_data: 'l:uz' },
              { text: 'Русский', callback_data: 'l:ru' },
              { text: 'English', callback_data: 'l:en' },
            ],
          ],
        },
      });
    });

    it('answers /start in a linked chat with the app and the language, in the chat’s language', async () => {
      const linked = await linkedParent();
      await t.database.migrator
        .updateTable('accounts')
        .set({ language: 'en' })
        .where('id', '=', linked.account.id)
        .execute();
      // Task 11.35 (plan of #423, decisions 3 and 4): the chat's own language, Uzbek until chosen;
      // the account's for a link from before, with none of its own.
      const uz = await webhook(start(linked.chatId, 'ru'), TEST_WEBHOOK_SECRET);
      expect(uz.body).toEqual({
        method: 'sendMessage',
        chat_id: linked.chatId,
        text: TELEGRAM_TEXTS.uz.start,
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: TELEGRAM_TEXTS.uz.openPortal,
                web_app: { url: `${WEB_ORIGIN}/portal/telegram` },
              },
            ],
            [{ text: BOT_SIGN_UP_TEXTS.uz.changeLanguage, callback_data: 'cl' }],
          ],
        },
      });
      await t.database.migrator
        .updateTable('telegram_links')
        .set({ language: null })
        .where('account_id', '=', linked.account.id)
        .execute();
      const en = await webhook(start(linked.chatId, 'ru'), TEST_WEBHOOK_SECRET);
      expect((en.body as { text: string }).text).toBe(TELEGRAM_TEXTS.en.start);
      await t.database.migrator
        .updateTable('telegram_links')
        .set({ language: 'ru' })
        .where('account_id', '=', linked.account.id)
        .execute();
      const ru = await webhook(start(linked.chatId, 'en'), TEST_WEBHOOK_SECRET);
      expect(ru.body).toEqual({
        method: 'sendMessage',
        chat_id: linked.chatId,
        text: TELEGRAM_TEXTS.ru.start,
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: TELEGRAM_TEXTS.ru.openPortal,
                web_app: { url: `${WEB_ORIGIN}/portal/telegram` },
              },
            ],
            [{ text: BOT_SIGN_UP_TEXTS.ru.changeLanguage, callback_data: 'cl' }],
          ],
        },
      });
    });

    // Task 11.5 (Release 2 plan, reading 8): a chat that blocked the bot is skipped by the digest
    // until /start or a launch shows it open again.
    it('clears the mark of a chat that blocked the bot on /start and on a launch', async () => {
      const linked = await linkedParent();
      const blocked = () =>
        t.database.migrator
          .updateTable('telegram_links')
          .set({ bot_blocked_at: new Date('2026-10-20T19:00:00+05:00') })
          .where('account_id', '=', linked.account.id)
          .where('ended_at', 'is', null)
          .execute();
      const mark = async () =>
        (
          await t.database.migrator
            .selectFrom('telegram_links')
            .select('bot_blocked_at')
            .where('account_id', '=', linked.account.id)
            .where('ended_at', 'is', null)
            .executeTakeFirstOrThrow()
        ).bot_blocked_at;
      await blocked();
      await webhook(start(chat()), TEST_WEBHOOK_SECRET);
      expect(await mark()).not.toBeNull();
      await webhook(start(linked.chatId), TEST_WEBHOOK_SECRET);
      expect(await mark()).toBeNull();
      await blocked();
      expect((await launchSignIn(launch(linked.chatId))).status).toBe(200);
      expect(await mark()).toBeNull();
    });

    it('answers nothing to a group chat, a command or an update without a message', async () => {
      for (const body of [
        start(chat(), undefined, 'group'),
        start(chat(), undefined, 'private', '/help'),
        { update_id: 2, my_chat_member: { chat: { id: 1 } } },
      ]) {
        const response = await webhook(body, TEST_WEBHOOK_SECRET);
        expect(response.status).toBe(200);
        expect(response.body).toEqual({});
      }
    });
  });

  // Plan decision 13 (permission review of the code, should-fix 4): before the owner sets the
  // values, everything Telegram is refused; no database is reached.
  describe('before the owner set the bot up', () => {
    it('refuses the webhook without a configured secret, and a launch without a token', async () => {
      const noSecret = await createTestApp({
        config: {
          telegram: { botToken: TEST_BOT_TOKEN, webhookSecret: undefined, webOrigin: WEB_ORIGIN },
        },
      });
      const noBot = await createTestApp({ config: { telegram: undefined } });
      try {
        refusedWith(
          await request(noSecret.getHttpServer())
            .post('/api/telegram/webhook')
            .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
            .send({ update_id: 1 }),
          401,
          'not_signed_in',
        );
        refusedWith(
          await request(noBot.getHttpServer())
            .post('/api/auth/sign-in')
            .send({ telegramInitData: launch(chat()) }),
          401,
          'telegram_sign_in_needed',
        );
        refusedWith(
          await request(noBot.getHttpServer())
            .post('/api/telegram/webhook')
            .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
            .send({ update_id: 1 }),
          401,
          'not_signed_in',
        );
      } finally {
        await noSecret.close();
        await noBot.close();
      }
    });
  });

  describe('the first sign-in in the mini app', () => {
    it('links the chat, and the next opening signs in without the password', async () => {
      const one = await parent();
      const chatId = chat();
      const signed = await passwordSignIn(one.login, NEW_PASSWORD, launch(chatId));
      cookieFrom(signed);

      const links = await linksOf(one.account.id);
      expect(links).toHaveLength(1);
      expect(links[0]).toMatchObject({ telegram_user_id: String(chatId), ended_at: null });
      // Task 11.35: the chat's Telegram first name, and Uzbek until its language is chosen.
      expect(links[0]).toMatchObject({ first_name: 'Invented', language: 'uz' });
      expect(await schoolEntries('telegram.linked', links[0]?.id)).toHaveLength(1);

      const opened = await launchSignIn(launch(chatId));
      const cookie = cookieFrom(opened);
      expect(sessionResponseSchema.parse(opened.body)).toMatchObject({
        kind: 'parent',
        login: one.login,
        mustChangePassword: false,
      });
      expect((await sessionOf(cookie)).status).toBe(200);
      const signIns = await schoolEntries('auth.sign_in');
      expect(signIns.at(-1)).toMatchObject({ details: { telegram: true } });
    });

    it('links nothing while a first password is owed, and links at the change sent with the launch', async () => {
      const { relativeId } = await parents.student(t.north);
      const account = await parents.account(relativeId);
      const chatId = chat();
      const signed = await passwordSignIn(account.login, account.firstPassword, launch(chatId));
      const cookie = cookieFrom(signed);
      expect(await linksOf(account.id)).toEqual([]);
      refusedWith(await launchSignIn(launch(chatId)), 401, 'telegram_sign_in_needed');

      const changed = await changePassword(
        cookie,
        account.firstPassword,
        NEW_PASSWORD,
        launch(chatId),
      );
      expect(changed.status, JSON.stringify(changed.body)).toBe(204);
      expect(await linksOf(account.id)).toMatchObject([
        { telegram_user_id: String(chatId), ended_at: null },
      ]);
      cookieFrom(await launchSignIn(launch(chatId)));
    });

    it('keeps the password change when the chat was linked to another account in between', async () => {
      const { relativeId } = await parents.student(t.north);
      const account = await parents.account(relativeId);
      const other = await parent();
      const chatId = chat();
      const cookie = cookieFrom(
        await passwordSignIn(account.login, account.firstPassword, launch(chatId)),
      );
      cookieFrom(await passwordSignIn(other.login, NEW_PASSWORD, launch(chatId)));

      refusedWith(
        await changePassword(cookie, account.firstPassword, NEW_PASSWORD, launch(chatId)),
        409,
        'telegram_chat_linked',
      );
      expect(await linksOf(account.id)).toEqual([]);
      expect((await openLinkOfChat(chatId))?.account_id).toBe(other.account.id);
      // The new password stands.
      cookieFrom(await passwordSignIn(account.login, NEW_PASSWORD));
    });

    it('links nothing for a staff account that signs in with launch data', async () => {
      const staff = await signInKit(t.app).fullSession('Staffer', 'Rahimov');
      const chatId = chat();
      cookieFrom(await passwordSignIn(staff.account.login, NEW_PASSWORD, launch(chatId)));
      expect(await openLinkOfChat(chatId)).toBeUndefined();
    });

    it('links nothing with launch data that does not check out, and the sign-in goes on', async () => {
      const one = await parent();
      const chatId = chat();
      const old = launch(chatId, new Date(t.clock.now().getTime() - 25 * HOUR_MS));
      cookieFrom(await passwordSignIn(one.login, NEW_PASSWORD, old));
      expect(await linksOf(one.account.id)).toEqual([]);
    });
  });

  describe('the opening from a chat', () => {
    it('refuses a chat with no link, a forged launch, one older than 24 hours, and a mixed body', async () => {
      const linked = await linkedParent();
      const before = await rowsOf();
      refusedWith(await launchSignIn(launch(chat())), 401, 'telegram_sign_in_needed');
      refusedWith(
        await launchSignIn(
          signedLaunch({
            telegramUserId: linked.chatId,
            signedAt: t.clock.now(),
            botToken: '987654321:AAanotherInventedTokenNotTheBots_98765',
          }),
        ),
        401,
        'telegram_sign_in_needed',
      );
      refusedWith(
        await launchSignIn(
          launch(linked.chatId, new Date(t.clock.now().getTime() - 24 * HOUR_MS - 1000)),
        ),
        401,
        'telegram_sign_in_needed',
      );
      const mixed = await request(server())
        .post('/api/auth/sign-in')
        .send({ telegramInitData: launch(linked.chatId), trustDevice: true });
      refusedWith(mixed, 400, 'validation_failed');
      expect(await rowsOf()).toEqual(before);
      // Exactly 24 hours old is still accepted.
      cookieFrom(
        await launchSignIn(launch(linked.chatId, new Date(t.clock.now().getTime() - 24 * HOUR_MS))),
      );
    });

    it('ends the link of an account that can no longer sign in, and refuses the opening', async () => {
      const linked = await linkedParent();
      await t.database.migrator
        .updateTable('student_relatives')
        .set({ portal_access: false })
        .where('relative_id', '=', linked.relativeId)
        .execute();
      refusedWith(await launchSignIn(launch(linked.chatId)), 401, 'telegram_sign_in_needed');
      expect(await linksOf(linked.account.id)).toMatchObject([{ end_reason: 'blocked' }]);
      // The session opened through the link ended with it.
      expect((await sessionOf(linked.cookie)).status).toBe(401);
    });

    it('ends the link of a locked account', async () => {
      const linked = await linkedParent();
      await t.database.migrator
        .updateTable('accounts')
        .set({
          locked_at: t.clock.now(),
          locked_by: lockerId,
          lock_reason: 'Invented reason',
        })
        .where('id', '=', linked.account.id)
        .execute();
      refusedWith(await launchSignIn(launch(linked.chatId)), 401, 'telegram_sign_in_needed');
      expect(await linksOf(linked.account.id)).toMatchObject([{ end_reason: 'blocked' }]);
    });

    it('keeps the launch data out of the logs and the audit log', async () => {
      const one = await parent();
      const chatId = chat();
      const data = launch(chatId);
      const hash = new URLSearchParams(data).get('hash') ?? '';
      const lines: string[] = [];
      Logger.overrideLogger(new ShippingLogger());
      ShippingLogger.sink = (_level, text) => {
        lines.push(text);
      };
      try {
        cookieFrom(await passwordSignIn(one.login, NEW_PASSWORD, data));
        cookieFrom(await launchSignIn(data));
        refusedWith(await launchSignIn(launch(chat())), 401, 'telegram_sign_in_needed');
      } finally {
        ShippingLogger.sink = undefined;
      }
      const audit = JSON.stringify(
        (await sql`select * from audit_log_school`.execute(t.database.migrator)).rows,
      );
      for (const secret of [hash, String(chatId), TEST_BOT_TOKEN]) {
        expect(audit).not.toContain(secret);
        expect(lines.join('\n')).not.toContain(secret);
      }
    });
  });

  // Task 11.35 (pull request #423, decision 13, Look first): `10`, Telegram, 30 November 2026:
  // "One account may be linked to up to five chats, and one chat to one account. Signing in from
  // a further chat adds a link; with five open links it is refused until one is unlinked." The
  // 11.4 tests of a link that moved to a new chat became the tests of a further chat.
  describe('up to five chats per account, one chat to one account', () => {
    /** Links four more chats to a linked parent: five open links in all. */
    async function fiveChats(linked: { login: string }): Promise<number[]> {
      const more: number[] = [];
      for (let i = 0; i < 4; i += 1) {
        const chatId = chat();
        cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(chatId)));
        more.push(chatId);
      }
      return more;
    }

    it('adds a further chat; the first stays, both open, and no notice is enqueued', async () => {
      const linked = await linkedParent();
      const newChat = chat();
      const before = await telegramJobs();
      const opened = cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(newChat)));

      const links = await linksOf(linked.account.id);
      expect(links.map((one) => [one.telegram_user_id, one.end_reason])).toEqual([
        [String(linked.chatId), null],
        [String(newChat), null],
      ]);
      expect(await telegramJobs()).toEqual(before);
      expect(await schoolEntries('telegram.moved', links[0]?.id)).toEqual([]);
      expect(await schoolEntries('telegram.linked', links[1]?.id)).toHaveLength(1);
      // Both sessions stay; both chats open the account.
      expect((await sessionOf(linked.cookie)).status).toBe(200);
      expect((await sessionOf(opened)).status).toBe(200);
      for (const chatId of [linked.chatId, newChat]) {
        expect(sessionResponseSchema.parse((await launchSignIn(launch(chatId))).body).login).toBe(
          linked.login,
        );
      }
    });

    // Plan of #423, decision 9: no link moves any more; a notice of a move already queued is still
    // sent, in the chat's language (the account's for a link from before), and tried again.
    describe('a notice of a move queued before 11.35', () => {
      /** A link ended `moved`, as 11.4 wrote it, with no language of its own (a link from before). */
      async function moved(language: string | null) {
        const linked = await linkedParent();
        const linkId = (await linksOf(linked.account.id))[0]?.id ?? '';
        await t.database.migrator
          .updateTable('telegram_links')
          .set({ ended_at: t.clock.now(), end_reason: 'moved', language })
          .where('id', '=', linkId)
          .execute();
        await t.database.migrator
          .updateTable('accounts')
          .set({ language: 'ru' })
          .where('id', '=', linked.account.id)
          .execute();
        const send = () =>
          t.app
            .get(Transactions)
            .run([], (transaction) => t.app.get(TellMovedSender).send(transaction, { linkId }));
        return { linked, linkId, send };
      }

      it('tells the chat once, in the account’s language for a link from before, in the chat’s otherwise', async () => {
        for (const [language, expected] of [
          [null, TELEGRAM_TEXTS.ru.moved],
          ['en', TELEGRAM_TEXTS.en.moved],
        ] as const) {
          const { linked, send } = await moved(language);
          botCalls.length = 0;
          const lines = await logLinesOf(async () => {
            await send();
            await send();
          });
          expect(botCalls).toEqual([
            { method: 'sendMessage', body: { chat_id: String(linked.chatId), text: expected } },
          ]);
          for (const secret of [TEST_BOT_TOKEN, String(linked.chatId)]) {
            expect(lines.join('\n')).not.toContain(secret);
          }
        }
      });

      it('tries the notice again when Telegram fails, and not when the chat blocked the bot', async () => {
        const { linked, linkId, send } = await moved(null);
        botAnswer = { ok: false, status: 502 };
        await expect(send()).rejects.toThrow('Telegram answered 502.');
        expect((await linksOf(linked.account.id))[0]?.told_at).toBeNull();
        botAnswer = { ok: false, status: 403 };
        const lines = await logLinesOf(send);
        expect((await linksOf(linked.account.id))[0]?.told_at).not.toBeNull();
        expect(lines).toEqual([`Link ${linkId}: not told, the chat blocked the bot. Telegram`]);
        botAnswer = { ok: true, status: 200 };
      });
    });

    it('refuses a sixth chat with no session and no failed attempt; a wrong password stays a failed attempt', async () => {
      const linked = await linkedParent();
      await fiveChats(linked);
      const sixth = chat();
      const before = await rowsOf();
      refusedWith(
        await passwordSignIn(linked.login, NEW_PASSWORD, launch(sixth)),
        409,
        'telegram_chats_full',
      );
      expect(await rowsOf()).toEqual(before);
      expect(await openLinkOfChat(sixth)).toBeUndefined();
      // Review correction 1 of the plan: only after the right password; a wrong one from the
      // sixth chat is the ordinary refusal, counted.
      refusedWith(
        await passwordSignIn(linked.login, 'wrong-password-55', launch(sixth)),
        401,
        'sign_in_failed',
      );
      const failed = await schoolEntries('auth.sign_in_failed');
      expect(failed.at(-1)).toMatchObject({ record_id: linked.account.id });
      // Once one is unlinked, the sixth chat signs in.
      const browser = cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD));
      const first = (await linksOf(linked.account.id))[0]?.id ?? '';
      expect((await unlinkOwn(first, browser)).status).toBe(204);
      cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(sixth)));
      expect((await openLinkOfChat(sixth))?.account_id).toBe(linked.account.id);
    });

    it('signs in again with the password from a chat already linked while five are open', async () => {
      const linked = await linkedParent();
      await fiveChats(linked);
      cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(linked.chatId)));
      expect(
        (await linksOf(linked.account.id)).filter((one) => one.ended_at === null),
      ).toHaveLength(5);
    });

    it('refuses a sixth chat on the first change of password; the password change stands', async () => {
      const { relativeId } = await parents.student(t.north);
      const account = await parents.account(relativeId);
      const chatId = chat();
      const cookie = cookieFrom(
        await passwordSignIn(account.login, account.firstPassword, launch(chatId)),
      );
      // Five chats linked meanwhile (written as the routes write them), the account row first.
      for (let i = 0; i < 5; i += 1) {
        await t.database.app
          .insertInto('telegram_links')
          .values({
            account_id: account.id,
            telegram_user_id: String(chat()),
            linked_at: t.clock.now(),
          })
          .execute();
      }
      refusedWith(
        await changePassword(cookie, account.firstPassword, NEW_PASSWORD, launch(chatId)),
        409,
        'telegram_chats_full',
      );
      expect(await openLinkOfChat(chatId)).toBeUndefined();
      cookieFrom(await passwordSignIn(account.login, NEW_PASSWORD));
    });

    it('refuses a chat linked to another account that can still sign in, with no session', async () => {
      const linked = await linkedParent();
      const other = await parent();
      const before = await rowsOf();
      refusedWith(
        await passwordSignIn(other.login, NEW_PASSWORD, launch(linked.chatId)),
        409,
        'telegram_chat_linked',
      );
      expect(await rowsOf()).toEqual(before);
      // The chat opens the first account only.
      const opened = await launchSignIn(launch(linked.chatId));
      expect(sessionResponseSchema.parse(opened.body).login).toBe(linked.login);
    });

    it('takes a shared chat from an account that can no longer sign in (a shared phone)', async () => {
      const linked = await linkedParent();
      // Portal access switched off on every link of the relative (`parent_account_blocked`).
      await t.database.migrator
        .updateTable('student_relatives')
        .set({ portal_access: false })
        .where('relative_id', '=', linked.relativeId)
        .execute();
      const other = await parent();
      cookieFrom(await passwordSignIn(other.login, NEW_PASSWORD, launch(linked.chatId)));
      expect(await linksOf(linked.account.id)).toMatchObject([{ end_reason: 'blocked' }]);
      expect((await openLinkOfChat(linked.chatId))?.account_id).toBe(other.account.id);
    });

    it('answers 409, never 500, when another account links the same new chat at the same moment', async () => {
      for (const commit of [true, false]) {
        const first = await parent();
        const second = await parent();
        const target = chat();
        // The held side writes what the route writes: the account row held, the link inserted.
        const held = await t.database.app.connection().execute(async (connection) => {
          await sql`begin`.execute(connection);
          await sql`select id from accounts where id = ${first.account.id} for update`.execute(
            connection,
          );
          await connection
            .insertInto('telegram_links')
            .values({
              account_id: first.account.id,
              telegram_user_id: String(target),
              linked_at: t.clock.now(),
            })
            .execute();
          const pid = await pidOf(connection);
          const waiting = new Promise<Response>((resolve, reject) => {
            passwordSignIn(second.login, NEW_PASSWORD, launch(target)).then(resolve, reject);
          });
          // The sign-in waits on the index entry of the held link.
          expect(await waitsOn(pid)).toBe(true);
          await sql.raw(commit ? 'commit' : 'rollback').execute(connection);
          return waiting;
        });
        if (commit) {
          refusedWith(held, 409, 'telegram_chat_linked');
          expect((await openLinkOfChat(target))?.account_id).toBe(first.account.id);
        } else {
          cookieFrom(held);
          expect((await openLinkOfChat(target))?.account_id).toBe(second.account.id);
        }
      }
    });

    // Spec review of the code of #298, must-fix 7: the other order, both real routes (`inOrder`
    // of .claude/rules/api.md): the first sign-in waits on its account row while the second links
    // the chat and commits; the first then meets that link and is refused.
    it('refuses the later of two sign-ins that link one chat, the first route held at its account', async () => {
      const first = await parent();
      const second = await parent();
      const target = chat();
      await t.database.app.connection().execute(async (holder) => {
        await sql`begin`.execute(holder);
        const pid = await pidOf(holder);
        await sql`select id from accounts where id = ${first.account.id} for update`.execute(
          holder,
        );
        const firstSignIn = new Promise<Response>((resolve, reject) => {
          passwordSignIn(first.login, NEW_PASSWORD, launch(target)).then(resolve, reject);
        });
        expect(await waitsOn(pid)).toBe(true);
        cookieFrom(await passwordSignIn(second.login, NEW_PASSWORD, launch(target)));
        await sql`commit`.execute(holder);
        refusedWith(await firstSignIn, 409, 'telegram_chat_linked');
      });
      expect((await openLinkOfChat(target))?.account_id).toBe(second.account.id);
      expect(await linksOf(first.account.id)).toEqual([]);
    });

    // Spec review of the code of #298, must-fix 8, since 11.35 a further chat in place of a move:
    // refused after it waited (the chat linked by another account at the same moment), it leaves
    // the account's link and enqueues nothing.
    it('keeps the account’s link and enqueues nothing when a further chat is refused after a wait', async () => {
      const linked = await linkedParent();
      const other = await parent();
      const target = chat();
      const jobsBefore = await telegramJobs();
      await t.database.app.connection().execute(async (holder) => {
        await sql`begin`.execute(holder);
        const pid = await pidOf(holder);
        // The other account's link of the chat, not yet committed: the sign-in does not see it.
        await sql`select id from accounts where id = ${other.account.id} for update`.execute(
          holder,
        );
        await holder
          .insertInto('telegram_links')
          .values({
            account_id: other.account.id,
            telegram_user_id: String(target),
            linked_at: t.clock.now(),
          })
          .execute();
        const signingIn = new Promise<Response>((resolve, reject) => {
          passwordSignIn(linked.login, NEW_PASSWORD, launch(target)).then(resolve, reject);
        });
        expect(await waitsOn(pid)).toBe(true);
        await sql`commit`.execute(holder);
        refusedWith(await signingIn, 409, 'telegram_chat_linked');
      });
      expect(await linksOf(linked.account.id)).toMatchObject([
        { telegram_user_id: String(linked.chatId), ended_at: null },
      ]);
      expect(await telegramJobs()).toEqual(jobsBefore);
      expect((await sessionOf(linked.cookie)).status).toBe(200);
    });

    // Spec review of the plan of #423, must-fix 4: two sign-ins from two new chats when the
    // account has four links, both real routes in a fixed order behind the held account row; the
    // first in order gets the fifth link, the second is refused. Both orders.
    it('gives the fifth link to the first of two sign-ins from new chats, in either order', async () => {
      for (const firstIsA of [true, false]) {
        const linked = await linkedParent();
        for (let i = 0; i < 3; i += 1) {
          cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(chat())));
        }
        const chatA = chat();
        const chatB = chat();
        const [firstChat, secondChat] = firstIsA ? [chatA, chatB] : [chatB, chatA];
        await t.database.app.connection().execute(async (holder) => {
          await sql`begin`.execute(holder);
          const pid = await pidOf(holder);
          await sql`select id from accounts where id = ${linked.account.id} for update`.execute(
            holder,
          );
          const first = started(() =>
            passwordSignIn(linked.login, NEW_PASSWORD, launch(firstChat)),
          );
          expect(await waitingOn(pid, 1)).toBe(true);
          const second = started(() =>
            passwordSignIn(linked.login, NEW_PASSWORD, launch(secondChat)),
          );
          expect(await waitingOn(pid, 2)).toBe(true);
          await sql`commit`.execute(holder);
          cookieFrom(await first);
          refusedWith(await second, 409, 'telegram_chats_full');
        });
        expect((await openLinkOfChat(firstChat))?.account_id).toBe(linked.account.id);
        expect(await openLinkOfChat(secondChat)).toBeUndefined();
      }
    });
  });

  describe('the ends of a link', () => {
    it('ends on a sign-out in the mini app, and the next opening asks for the password', async () => {
      const linked = await linkedParent();
      const opened = cookieFrom(await launchSignIn(launch(linked.chatId)));
      const signedOut = await request(server()).post('/api/auth/sign-out').set('Cookie', opened);
      expect(signedOut.status).toBe(204);
      expect(await linksOf(linked.account.id)).toMatchObject([{ end_reason: 'sign_out' }]);
      // Every session opened through the link ended with it.
      expect((await sessionOf(linked.cookie)).status).toBe(401);
      refusedWith(await launchSignIn(launch(linked.chatId)), 401, 'telegram_sign_in_needed');
    });

    // Permission review of the code of #298, must-fix 2, since 11.35 against a further chat in
    // place of a move (plan of #423, decision 13): a sign-out in the mini app and a sign-in from
    // a new chat both take the account row first; both real routes, in either order behind the
    // held row, finish without a deadlock: the sign-out ends its own chat, the new chat is linked.
    it('signs out of one chat while another chat is linked, in either order', async () => {
      for (const signOutFirst of [true, false]) {
        const linked = await linkedParent();
        const opened = cookieFrom(await launchSignIn(launch(linked.chatId)));
        const newChat = chat();
        const signOut = () => request(server()).post('/api/auth/sign-out').set('Cookie', opened);
        const signIn = () => passwordSignIn(linked.login, NEW_PASSWORD, launch(newChat));
        await t.database.app.connection().execute(async (holder) => {
          await sql`begin`.execute(holder);
          const pid = await pidOf(holder);
          await sql`select id from accounts where id = ${linked.account.id} for update`.execute(
            holder,
          );
          const first = started(signOutFirst ? signOut : signIn);
          expect(await waitingOn(pid, 1)).toBe(true);
          const second = started(signOutFirst ? signIn : signOut);
          expect(await waitingOn(pid, 2)).toBe(true);
          await sql`commit`.execute(holder);
          const [out, inn] = signOutFirst
            ? [await first, await second]
            : [await second, await first];
          expect(out.status, JSON.stringify(out.body)).toBe(204);
          cookieFrom(inn);
        });
        expect((await linksOf(linked.account.id)).map((one) => one.end_reason)).toEqual([
          'sign_out',
          null,
        ]);
        expect((await openLinkOfChat(newChat))?.account_id).toBe(linked.account.id);
      }
    });

    it('stays on a sign-out of a browser session of the same parent', async () => {
      const linked = await linkedParent();
      const browser = cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD));
      expect(
        (await request(server()).post('/api/auth/sign-out').set('Cookie', browser)).status,
      ).toBe(204);
      expect(await linksOf(linked.account.id)).toMatchObject([{ ended_at: null }]);
    });

    // Since 11.35 (decision 13, Look first): "A password change by the parent ends every other
    // session and every other chat's link" (`10`, Telegram); 11.4 ended the own chat's link too.
    it('keeps the own chat on a password change from it and ends every other chat', async () => {
      const linked = await linkedParent();
      const other = chat();
      const otherCookie = cookieFrom(
        await passwordSignIn(linked.login, NEW_PASSWORD, launch(other)),
      );
      const browser = cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD));
      const changed = await changePassword(linked.cookie, NEW_PASSWORD, 'another-password-81');
      expect(changed.status).toBe(204);
      expect(
        (await linksOf(linked.account.id)).map((one) => [one.telegram_user_id, one.end_reason]),
      ).toEqual([
        [String(linked.chatId), null],
        [String(other), 'password_change'],
      ]);
      expect((await sessionOf(linked.cookie)).status).toBe(200);
      expect((await sessionOf(otherCookie)).status).toBe(401);
      expect((await sessionOf(browser)).status).toBe(401);
      cookieFrom(await launchSignIn(launch(linked.chatId)));
      refusedWith(await launchSignIn(launch(other)), 401, 'telegram_sign_in_needed');
    });

    it('ends every chat on a password change from a browser', async () => {
      const linked = await linkedParent();
      cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(chat())));
      const browser = cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD));
      expect((await changePassword(browser, NEW_PASSWORD, 'another-password-82')).status).toBe(204);
      expect((await linksOf(linked.account.id)).map((one) => one.end_reason)).toEqual([
        'password_change',
        'password_change',
      ]);
      expect((await sessionOf(browser)).status).toBe(200);
      refusedWith(await launchSignIn(launch(linked.chatId)), 401, 'telegram_sign_in_needed');
    });

    it('ends every chat on a reset by the Academic Vice Principal', async () => {
      const linked = await linkedParent();
      cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(chat())));
      const reset = await t.post(
        `/api/people/parents/${linked.relativeId}/password-reset`,
        t.north,
        { language: 'uz' },
        t.vicePrincipal,
      );
      expect(reset.status, JSON.stringify(reset.body)).toBe(200);
      expect((await linksOf(linked.account.id)).map((one) => one.end_reason)).toEqual([
        'password_reset',
        'password_reset',
      ]);
      refusedWith(await launchSignIn(launch(linked.chatId)), 401, 'telegram_sign_in_needed');
    });

    // Spec review of the plan of #423, must-fix 4: a password change from chat A and a sign-in
    // from new chat C meet on the account row; both real routes in a fixed order. The change
    // first: the sign-in reads the new password under the lock and is refused. The sign-in first:
    // the change ends C's link.
    it('meets a sign-in from a new chat at a password change, in either order', async () => {
      for (const changeFirst of [true, false]) {
        const linked = await linkedParent();
        const newChat = chat();
        const change = () => changePassword(linked.cookie, NEW_PASSWORD, 'another-password-83');
        const signIn = () => passwordSignIn(linked.login, NEW_PASSWORD, launch(newChat));
        const [one, two] = await inOrderOnAccount(
          linked.account.id,
          changeFirst ? change : signIn,
          changeFirst ? signIn : change,
        );
        const [changed, signed] = changeFirst ? [one, two] : [two, one];
        expect(changed.status, JSON.stringify(changed.body)).toBe(204);
        if (changeFirst) {
          refusedWith(signed, 401, 'sign_in_failed');
          expect(await openLinkOfChat(newChat)).toBeUndefined();
        } else {
          cookieFrom(signed);
          const links = await linksOf(linked.account.id);
          expect(links.map((one) => [one.telegram_user_id, one.end_reason])).toEqual([
            [String(linked.chatId), null],
            [String(newChat), 'password_change'],
          ]);
        }
      }
    });

    it('meets a sign-in from a new chat at a reset, in either order', async () => {
      for (const resetFirst of [true, false]) {
        const linked = await linkedParent();
        const newChat = chat();
        const reset = () =>
          t.post(
            `/api/people/parents/${linked.relativeId}/password-reset`,
            t.north,
            { language: 'uz' },
            t.vicePrincipal,
          );
        const signIn = () => passwordSignIn(linked.login, NEW_PASSWORD, launch(newChat));
        const [one, two] = await inOrderOnAccount(
          linked.account.id,
          resetFirst ? reset : signIn,
          resetFirst ? signIn : reset,
        );
        const [resetAnswer, signed] = resetFirst ? [one, two] : [two, one];
        expect(resetAnswer.status, JSON.stringify(resetAnswer.body)).toBe(200);
        if (resetFirst) {
          refusedWith(signed, 401, 'sign_in_failed');
          expect(await openLinkOfChat(newChat)).toBeUndefined();
        } else {
          cookieFrom(signed);
          expect((await linksOf(linked.account.id)).map((one) => one.end_reason)).toEqual([
            'password_reset',
            'password_reset',
          ]);
        }
      }
    });
  });

  describe('the parent’s own list of chats', () => {
    it('lists the open chats with first name, language and date, this one marked, never the Telegram id', async () => {
      const linked = await linkedParent();
      const other = chat();
      cookieFrom(
        await passwordSignIn(
          linked.login,
          NEW_PASSWORD,
          signedLaunch({ telegramUserId: other, signedAt: t.clock.now(), firstName: 'Dilnoza' }),
        ),
      );
      const listed = await ownChats(linked.cookie);
      expect(listed.status, JSON.stringify(listed.body)).toBe(200);
      const links = await linksOf(linked.account.id);
      const now = t.clock.now().toISOString();
      expect(telegramLinksListSchema.parse(listed.body)).toEqual({
        chats: [
          {
            id: links[0]?.id,
            firstName: 'Invented',
            language: 'uz',
            linkedAt: now,
            phone: null,
            current: true,
          },
          {
            id: links[1]?.id,
            firstName: 'Dilnoza',
            language: 'uz',
            linkedAt: now,
            phone: null,
            current: false,
          },
        ],
      });
      expect(JSON.stringify(listed.body)).not.toContain(String(other));
      // A browser session marks none.
      const browser = cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD));
      expect(
        telegramLinksListSchema
          .parse((await ownChats(browser)).body)
          .chats.map((one) => one.current),
      ).toEqual([false, false]);
    });

    it('keeps the first name of the latest opening from the chat', async () => {
      const linked = await linkedParent();
      cookieFrom(
        await launchSignIn(
          signedLaunch({
            telegramUserId: linked.chatId,
            signedAt: t.clock.now(),
            firstName: 'Aziza',
          }),
        ),
      );
      expect((await linksOf(linked.account.id))[0]?.first_name).toBe('Aziza');
    });

    it('unlinks one chat from another; the other chats stay', async () => {
      const linked = await linkedParent();
      const other = chat();
      const otherCookie = cookieFrom(
        await passwordSignIn(linked.login, NEW_PASSWORD, launch(other)),
      );
      const target = (await linksOf(linked.account.id))[1]?.id ?? '';
      expect((await unlinkOwn(target, linked.cookie)).status).toBe(204);
      expect(
        (await linksOf(linked.account.id)).map((one) => [one.end_reason, one.ended_by]),
      ).toEqual([
        [null, null],
        ['unlinked', null],
      ]);
      expect((await sessionOf(otherCookie)).status).toBe(401);
      expect((await sessionOf(linked.cookie)).status).toBe(200);
      refusedWith(await launchSignIn(launch(other)), 401, 'telegram_sign_in_needed');
      expect(await schoolEntries('telegram.unlinked', target)).toHaveLength(1);
      // The own chat too: its session ends with it.
      const own = (await linksOf(linked.account.id))[0]?.id ?? '';
      expect((await unlinkOwn(own, linked.cookie)).status).toBe(204);
      expect((await sessionOf(linked.cookie)).status).toBe(401);
    });

    it('refuses without a session, another account’s chat, an unknown one, one already ended and a staff account', async () => {
      const linked = await linkedParent();
      const own = (await linksOf(linked.account.id))[0]?.id ?? '';
      refusedWith(await unlinkOwn(own), 401, 'not_signed_in');
      refusedWith(await ownChats(), 401, 'not_signed_in');
      const stranger = await linkedParent();
      const strangers = (await linksOf(stranger.account.id))[0]?.id ?? '';
      // Permission review of the code of #423, should-fix 1: an ended link of another account is
      // 404 too, never 409, which would tell that it exists.
      const strangersEnded = await endedLinkOf(stranger);
      for (const id of [strangers, strangersEnded, UNKNOWN]) {
        const before = await rowsOf();
        refusedWith(await unlinkOwn(id, linked.cookie), 404, 'not_found');
        refusedWith(await unlinkOwn(id, t.teacher), 404, 'not_found');
        expect(await rowsOf()).toEqual(before);
      }
      expect(telegramLinksListSchema.parse((await ownChats(t.teacher)).body)).toEqual({
        chats: [],
      });
      const browser = cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD));
      expect((await unlinkOwn(own, browser)).status).toBe(204);
      refusedWith(await unlinkOwn(own, browser), 409, 'no_telegram_link');
    });

    // Spec review of the plan of #423, should-fix 11: no family member's first name while a step
    // of sign-in is owed.
    it('refuses the list and the unlink while the first password is still owed', async () => {
      const linked = await linkedParent();
      const own = (await linksOf(linked.account.id))[0]?.id ?? '';
      const reset = await t.post(
        `/api/people/parents/${linked.relativeId}/password-reset`,
        t.north,
        { language: 'uz' },
        t.vicePrincipal,
      );
      const password = (reset.body as { slips: { password: string }[] }).slips[0]?.password ?? '';
      const owing = cookieFrom(await passwordSignIn(linked.login, password));
      const listed = await ownChats(owing);
      refusedWith(listed, 403, 'password_change_required');
      expect(JSON.stringify(listed.body)).not.toContain('Invented');
      refusedWith(await unlinkOwn(own, owing), 403, 'password_change_required');
    });
  });

  // Task 11.35 (plan of #423, decisions 3 and 4): the language of a chat.
  describe('the language of a chat', () => {
    const setLanguage = (cookie: string, language: string) =>
      request(server()).put('/api/auth/language').set('Cookie', cookie).send({ language });

    it('is chosen in the portal opened from that chat, also when the account’s is the same', async () => {
      const linked = await linkedParent();
      const other = chat();
      cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(other)));
      await t.database.migrator
        .updateTable('accounts')
        .set({ language: 'ru' })
        .where('id', '=', linked.account.id)
        .execute();
      const opened = cookieFrom(await launchSignIn(launch(linked.chatId)));
      // The chat is Uzbek until chosen, whatever the account's screen language.
      expect(sessionResponseSchema.parse((await sessionOf(opened)).body).language).toBe('uz');
      expect((await setLanguage(opened, 'ru')).status).toBe(204);
      const links = await linksOf(linked.account.id);
      expect(links.map((one) => one.language)).toEqual(['ru', 'uz']);
      expect(sessionResponseSchema.parse((await sessionOf(opened)).body).language).toBe('ru');
      expect(await schoolEntries('telegram.language_changed', links[0]?.id)).toMatchObject([
        { old_value: { language: 'uz' }, new_value: { language: 'ru' } },
      ]);
      expect(await schoolEntries('account.language_changed', linked.account.id)).toEqual([]);
    });

    it('changes no chat from a browser', async () => {
      const linked = await linkedParent();
      const browser = cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD));
      expect((await setLanguage(browser, 'en')).status).toBe(204);
      expect((await linksOf(linked.account.id)).map((one) => one.language)).toEqual(['uz']);
      expect(sessionResponseSchema.parse((await sessionOf(browser)).body).language).toBe('en');
    });

    it('reads the account’s language for a link from before (no language of its own)', async () => {
      const linked = await linkedParent();
      await t.database.migrator
        .updateTable('telegram_links')
        .set({ language: null })
        .where('account_id', '=', linked.account.id)
        .execute();
      await t.database.migrator
        .updateTable('accounts')
        .set({ language: 'en' })
        .where('id', '=', linked.account.id)
        .execute();
      expect(
        telegramLinksListSchema.parse((await ownChats(linked.cookie)).body).chats,
      ).toMatchObject([{ language: 'en' }]);
      expect(sessionResponseSchema.parse((await sessionOf(linked.cookie)).body).language).toBe(
        'en',
      );
    });
  });

  // Plan decision 12 of #298; spec review of the plan, should-fix 11: the reader of the links.
  describe('the personal data report of a relative', () => {
    it('lists each link with its moments, end, first name and language, never the Telegram id', async () => {
      const linked = await linkedParent();
      cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD, launch(chat())));
      const browser = cookieFrom(await passwordSignIn(linked.login, NEW_PASSWORD));
      const first = (await linksOf(linked.account.id))[0]?.id ?? '';
      expect((await unlinkOwn(first, browser)).status).toBe(204);
      const response = await t.post(
        `/api/people/relatives/${linked.relativeId}/report`,
        t.north,
        {},
        t.admin,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const now = t.clock.now().toISOString();
      expect(relativeReportSchema.parse(response.body).relative.account?.telegramLinks).toEqual([
        {
          linkedAt: now,
          endedAt: now,
          endReason: 'unlinked',
          firstName: 'Invented',
          language: 'uz',
          phone: null,
        },
        {
          linkedAt: now,
          endedAt: null,
          endReason: null,
          firstName: 'Invented',
          language: 'uz',
          phone: null,
        },
      ]);
      expect(JSON.stringify(response.body)).not.toContain(String(linked.chatId));
    });
  });

  describe('"Unlink" of one chat on the Parent page', () => {
    it('lists the chats and ends one at once for the Academic Vice Principal, "unlinked by X for Y"', async () => {
      const linked = await linkedParent();
      const other = chat();
      const otherCookie = cookieFrom(
        await passwordSignIn(linked.login, NEW_PASSWORD, launch(other)),
      );
      const account = parentAccountSchema.parse(
        (await t.get(`/api/people/parents/${linked.relativeId}/account`, t.north, t.vicePrincipal))
          .body,
      );
      const links = await linksOf(linked.account.id);
      const now = t.clock.now().toISOString();
      expect(account.account?.telegramChats).toEqual([
        { id: links[0]?.id, firstName: 'Invented', language: 'uz', linkedAt: now, phone: null },
        { id: links[1]?.id, firstName: 'Invented', language: 'uz', linkedAt: now, phone: null },
      ]);
      expect(JSON.stringify(account)).not.toContain(String(linked.chatId));

      const target = links[1]?.id ?? '';
      expect((await unlinkBy(linked.relativeId, target)).status).toBe(204);
      const after = await linksOf(linked.account.id);
      expect(after.map((one) => one.end_reason)).toEqual([null, 'unlinked']);
      expect(after[1]?.ended_by).not.toBeNull();
      const entries = await t.entries('telegram.unlinked', target);
      expect(entries).toMatchObject([
        { branch_id: t.north, details: { reason: 'unlinked', accountId: linked.account.id } },
      ]);
      expect((await sessionOf(otherCookie)).status).toBe(401);
      expect((await sessionOf(linked.cookie)).status).toBe(200);
      refusedWith(await launchSignIn(launch(other)), 401, 'telegram_sign_in_needed');
      refusedWith(await unlinkBy(linked.relativeId, target), 409, 'no_telegram_link');
    });

    it('allows the Super Admin', async () => {
      const linked = await linkedParent();
      const own = (await linksOf(linked.account.id))[0]?.id ?? '';
      expect((await unlinkBy(linked.relativeId, own, t.north, t.admin)).status).toBe(204);
    });

    it('refuses the Principal, a Tutor, a Teacher, a parent and the Vice Principal of another branch', async () => {
      const linked = await linkedParent();
      const own = (await linksOf(linked.account.id))[0]?.id ?? '';
      for (const cookie of [t.principal, tutor, t.teacher, southVice]) {
        const before = await rowsOf();
        refusedWith(
          await unlinkBy(linked.relativeId, own, t.north, cookie),
          403,
          'permission_denied',
        );
        expect(await rowsOf()).toEqual(before);
      }
      refusedWith(
        await unlinkBy(linked.relativeId, own, t.north, linked.cookie),
        403,
        'permission_denied',
      );
      // In the own branch, the Vice Principal of the south reaches no relative of the north.
      refusedWith(await unlinkBy(linked.relativeId, own, t.south, southVice), 404, 'not_found');
      expect(await linksOf(linked.account.id)).toMatchObject([{ ended_at: null }]);
    });

    it('answers 404 for a relative of another branch or unknown', async () => {
      const south = await linkedParent(t.south);
      const southLink = (await linksOf(south.account.id))[0]?.id ?? '';
      for (const id of [south.relativeId, UNKNOWN]) {
        const before = await rowsOf();
        refusedWith(await unlinkBy(id, southLink), 404, 'not_found');
        refusedWith(await unlinkBy(id, southLink, t.north, t.admin), 404, 'not_found');
        expect(await rowsOf()).toEqual(before);
      }
    });

    it('answers 404 for a chat of another account or unknown, with nothing changed', async () => {
      const linked = await linkedParent();
      const stranger = await linkedParent();
      const strangers = (await linksOf(stranger.account.id))[0]?.id ?? '';
      const strangersEnded = await endedLinkOf(stranger);
      for (const linkId of [strangers, strangersEnded, UNKNOWN]) {
        const before = await rowsOf();
        refusedWith(await unlinkBy(linked.relativeId, linkId), 404, 'not_found');
        refusedWith(await unlinkBy(linked.relativeId, linkId, t.north, t.admin), 404, 'not_found');
        expect(await rowsOf()).toEqual(before);
      }
    });

    // Permission review of the code of #423, should-fix 2: a relative of the branch with no
    // account has no chat to unlink.
    it('answers 404 for a relative with no account, with nothing changed', async () => {
      const { relativeId } = await parents.student(t.north);
      const stranger = await linkedParent();
      const strangers = (await linksOf(stranger.account.id))[0]?.id ?? '';
      const before = await rowsOf();
      refusedWith(await unlinkBy(relativeId, strangers), 404, 'not_found');
      refusedWith(await unlinkBy(relativeId, strangers, t.north, t.admin), 404, 'not_found');
      expect(await rowsOf()).toEqual(before);
    });

    // Permission review of the code of #423, should-fix 3: the chats as each reader of the account
    // part reads them; another branch's reader is refused the record.
    it('lists the chats to the Super Admin, and nothing to a reader of another branch', async () => {
      const linked = await linkedParent();
      const read = await t.get(
        `/api/people/parents/${linked.relativeId}/account`,
        t.north,
        t.admin,
      );
      expect(read.status, JSON.stringify(read.body)).toBe(200);
      expect(parentAccountSchema.parse(read.body).account?.telegramChats).toMatchObject([
        { firstName: 'Invented', language: 'uz' },
      ]);
      const elsewhere = await t.get(
        `/api/people/parents/${linked.relativeId}/account`,
        t.south,
        southVice,
      );
      refusedWith(elsewhere, 404, 'not_found');
      expect(JSON.stringify(elsewhere.body)).not.toContain('Invented');
    });

    it('refuses a body without the chat, or with a field of another kind', async () => {
      const linked = await linkedParent();
      const before = await rowsOf();
      for (const body of [{}, { linkId: 'chat' }, { linkId: UNKNOWN, all: true }]) {
        const response = await t.post(
          `/api/people/parents/${linked.relativeId}/telegram-unlink`,
          t.north,
          body,
          t.vicePrincipal,
        );
        expect(response.status).toBe(400);
      }
      expect(await rowsOf()).toEqual(before);
    });
  });

  // Task 11.34 (pull request #422): from the stored moment of the switch to family accounts, an
  // account whose relative is the main contact (responsible relative) of no active child can no
  // longer sign in: the chat opens nothing and its link ends, as for another family's account.
  describe('the switch to family accounts (task 11.34)', () => {
    /** The body of a sign-in that opened a session. */
    const openedBody = (response: Response): unknown => {
      cookieFrom(response);
      return response.body;
    };

    it('refuses the opening and the sign-in of a relative who is not the main contact, the main contact still opens', async () => {
      // The main contact of the child, linked to a chat; a second relative of the same child with
      // portal access on, receives notices on, the child active: every other value lets them in.
      const main = await linkedParent();
      const second = await parents.relativeOf(t.north, main.studentId);
      const { account } = await parents.session(second);
      const chatId = chat();
      const linkedCookie = cookieFrom(
        await passwordSignIn(account.login, NEW_PASSWORD, launch(chatId)),
      );
      // Before the switch: as in 11.4.
      expect(sessionResponseSchema.parse((await sessionOf(linkedCookie)).body).login).toBe(
        account.login,
      );
      expect(
        sessionResponseSchema.parse(openedBody(await launchSignIn(launch(chatId)))).login,
      ).toBe(account.login);
      await parents.switched(t.clock.now(), async () => {
        refusedWith(await launchSignIn(launch(chatId)), 401, 'telegram_sign_in_needed');
        expect(await linksOf(account.id)).toMatchObject([{ end_reason: 'blocked' }]);
        // The session opened through the link ended with it; the password signs in no more.
        expect((await sessionOf(linkedCookie)).status).toBe(401);
        refusedWith(await passwordSignIn(account.login, NEW_PASSWORD), 401, 'sign_in_failed');
        // The main contact of the child still opens the mini app from their chat.
        const opened = await launchSignIn(launch(main.chatId));
        expect(sessionResponseSchema.parse(openedBody(opened)).login).toBe(main.login);
      });
    });
  });
});
