import { Logger } from '@nestjs/common';
import {
  loginRemadeText,
  parentLoginsPreviewSchema,
  parentLoginsRemadeSchema,
  REQUEST_KEY_HEADER,
  staffDetailSchema,
  TELEGRAM_TEXTS,
  type ParentLoginsPreview,
} from '@sodiq/shared';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MOMENT_SETTING, Transactions } from '../../database/transactions.js';
import { ShippingLogger } from '../../monitoring/monitoring.service.js';
import { dayTemplatesKit, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { ParentsKit } from '../../testing/parents-kit.js';
import { cookieOf, errorCode, NEW_PASSWORD, signInKit } from '../../testing/sign-in-kit.js';
import { TEST_BOT_TOKEN, TEST_WEBHOOK_SECRET } from '../../testing/telegram-kit.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { Accounts } from '../auth/accounts.service.js';
import type { TelegramFetch } from '../portal/telegram/bot-api.js';
import { TellLoginSender } from '../portal/telegram/tell-login.job.js';

const PATH = '/api/people/parent-accounts/logins-to-remake';
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/** The calls the bot made to the Bot API: the method and the body. */
interface BotCall {
  method: string;
  body: Record<string, unknown>;
}

// Task 11.31 (pull request #419): Parent logins made again. `edge/people-roles-accounts`, the
// attempt limit: "A Parent login made by the earlier rule from the last word of a name with a
// patronymic (`b.ogli`, `k.qizi`) is made again once by the Super Admin, from a preview of old
// and new logins, whether or not the parent has signed in; the old login stays retired and is
// never given again, and each chat linked to the account is told the new login by the bot".
// Every name, login and Telegram id is invented.
describe('the Parent logins made again', () => {
  let t: DayTemplatesKit;
  let parents: ParentsKit;
  let secondAdmin: string;
  let nextChat = 7_500_000;
  const botCalls: BotCall[] = [];
  let botAnswer = { ok: true, status: 200 };

  const fakeFetch: TelegramFetch = (url, init) => {
    botCalls.push({
      method: url.slice(url.lastIndexOf('/') + 1),
      body: JSON.parse(typeof init.body === 'string' ? init.body : '{}') as Record<string, unknown>,
    });
    return Promise.resolve(botAnswer);
  };

  const preview = (cookie = t.admin) => request(t.kit.server).get(PATH).set('Cookie', cookie);

  const confirm = (body: object, cookie = t.admin, key: string = randomUUID()) =>
    request(t.kit.server).post(PATH).set('Cookie', cookie).set(REQUEST_KEY_HEADER, key).send(body);

  const bodyOf = (shown: ParentLoginsPreview) => ({
    accounts: shown.accounts.map(({ accountId, oldLogin, newLogin }) => ({
      accountId,
      oldLogin,
      newLogin,
    })),
  });

  async function previewed(): Promise<ParentLoginsPreview> {
    const response = await preview();
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parentLoginsPreviewSchema.parse(response.body);
  }

  /** Renames whatever is listed now, so that the next test starts from an empty list. */
  async function confirmAll(): Promise<void> {
    const shown = await previewed();
    if (shown.accounts.length > 0) {
      expect((await confirm(bodyOf(shown))).status).toBe(200);
    }
  }

  const refusedWith = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response)).toBe(code);
  };

  const signIn = (login: string, password: string) =>
    request(t.kit.server).post('/api/auth/sign-in').send({ login, password });

  /**
   * A Parent account with a given login, made as the earlier rule made it, for a relative with a
   * given full name, linked to an active student of the north branch.
   */
  async function parentWith(
    fullName: string,
    login: string,
    options: { signedIn?: boolean; chat?: boolean } = {},
  ) {
    const { studentId } = await parents.student(t.north);
    const relativeId = await parents.relativeOf(t.north, studentId, { fullName });
    const created = await t.app.get(Transactions).run([], (transaction) =>
      t.app.get(Accounts).create(transaction, {
        firstName: 'x',
        lastName: 'y',
        login,
        createdBy: null,
        validForMs: MONTH_MS,
      }),
    );
    await t.database.migrator
      .updateTable('relative_accounts')
      .set({ account_id: created.id, switched_on_at: new Date('2026-08-20T09:00:00+05:00') })
      .where('relative_id', '=', relativeId)
      .execute();
    let password = created.firstPassword;
    if (options.signedIn === true) {
      const kit = signInKit(t.app);
      const signed = await kit.signIn(login, created.firstPassword);
      const cookie = cookieOf(signed) ?? '';
      expect((await kit.changePassword(cookie, created.firstPassword, NEW_PASSWORD)).status).toBe(
        204,
      );
      password = NEW_PASSWORD;
    }
    let chatId: number | null = null;
    if (options.chat === true) {
      nextChat += 1;
      chatId = nextChat;
      await t.database.migrator
        .insertInto('telegram_links')
        .values({
          account_id: created.id,
          telegram_user_id: String(chatId),
          linked_at: t.clock.now(),
        })
        .execute();
    }
    return { accountId: created.id, relativeId, studentId, password, chatId };
  }

  let staffCount = 0;
  /** A staff record of the north branch with no account, named with an invented surname. */
  async function staffPerson(lastName: string): Promise<string> {
    staffCount += 1;
    const division = async (table: 'divisions' | 'departments', name: string) =>
      (
        await t.database.migrator
          .selectFrom(table)
          .select('id')
          .where('name_en', '=', name)
          .executeTakeFirstOrThrow()
      ).id;
    const created = await t.post('/api/people/staff', t.north, {
      firstName: 'Akmal',
      lastName,
      fatherName: '',
      sex: 'male',
      birthDate: '1990-01-01',
      educationLevel: 'master',
      phone: `+99891${String(7000400 + staffCount)}`,
      email: '',
      jshshir: '',
      admissionDate: '2026-09-01',
      contractType: 'full_time',
      contractDate: '2026-09-01',
      weeklyLessons: 18,
      dailyLessons: 5,
      divisions: [
        {
          divisionId: await division('divisions', 'Academic'),
          departmentId: await division('departments', 'STEAM'),
          main: true,
        },
      ],
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    return staffDetailSchema.parse(created.body).id;
  }

  const loginOf = async (accountId: string) =>
    (
      await t.database.migrator
        .selectFrom('accounts')
        .select('login')
        .where('id', '=', accountId)
        .executeTakeFirstOrThrow()
    ).login;

  /** Every row of the tables the confirm writes, and the log: what a refused one leaves. */
  const rowsOf = () =>
    Promise.all(
      [
        'accounts',
        'given_logins',
        'retired_logins',
        'login_notices',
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

  const tellJobs = async () =>
    (
      await sql<{
        data: { data: { noticeId: string } };
      }>`select data from pgboss.job where name = 'telegram.tell_login' order by created_on`.execute(
        t.database.migrator,
      )
    ).rows.map((row) => row.data.data.noticeId);

  const entries = (recordId: string) =>
    t.database.migrator
      .selectFrom('audit_log_school')
      .selectAll()
      .where('action', '=', 'parent_account.login_remade')
      .where('record_id', '=', recordId)
      .execute();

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

  beforeAll(async () => {
    t = await dayTemplatesKit({
      jobs: true,
      telegramFetch: fakeFetch,
      config: {
        telegram: {
          botToken: TEST_BOT_TOKEN,
          webhookSecret: TEST_WEBHOOK_SECRET,
          webOrigin: 'https://app-test.example.invalid',
        },
      },
    });
    const classes = new ClassesKit(t.database.migrator);
    parents = new ParentsKit(t.app, t.database.migrator, await classes.account());
    const browser = await t.kit.completeSession('Malika', 'Tosheva');
    await t.kit.giveRole(browser.account.id, { role: 'super_admin' });
    secondAdmin = browser.cookie;
  }, 120_000);

  afterAll(async () => {
    await t.close();
  });

  it('makes a login from a patronymic again: the new login signs in, the old one never again', async () => {
    const father = await parentWith('Valiyev Botir Ali oʻgʻli', 'b.ogli', {
      signedIn: true,
      chat: true,
    });
    const correct = await parentWith('Karimov Bobur Ali oʻgʻli', 'b.karimov', { signedIn: true });

    const shown = await previewed();
    expect(shown).toEqual({
      accounts: [
        {
          accountId: father.accountId,
          relativeId: father.relativeId,
          fullName: 'Valiyev Botir Ali oʻgʻli',
          oldLogin: 'b.ogli',
          newLogin: 'b.valiyev',
          ownPassword: true,
          chatLinked: true,
        },
      ],
      cannotMake: 0,
    });

    const answer = await confirm(bodyOf(shown));
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect(parentLoginsRemadeSchema.parse(answer.body).accounts).toEqual(shown.accounts);
    expect(await loginOf(father.accountId)).toBe('b.valiyev');
    expect(await loginOf(correct.accountId)).toBe('b.karimov');

    // The new login with the same password; the old one is refused as an unknown login is.
    expect((await signIn('b.valiyev', NEW_PASSWORD)).status).toBe(200);
    const old = await signIn('b.ogli', NEW_PASSWORD);
    const unknown = await signIn('q.neverexisted', NEW_PASSWORD);
    expect(old.status).toBe(unknown.status);
    expect(errorCode(old)).toBe(errorCode(unknown));
    // Counted as an unknown login is (review correction 2): the same answers up to the fifth
    // failure and the same delay after it.
    const answers = async (login: string) => {
      const seen: [number, string | undefined, unknown][] = [];
      for (let i = 0; i < 6; i += 1) {
        const response = await signIn(login, 'wrongpassword');
        seen.push([
          response.status,
          errorCode(response),
          (response.body as { error?: { retryAfter?: unknown } }).error?.retryAfter,
        ]);
      }
      return seen;
    };
    const retired = await answers('b.ogli');
    expect(retired).toEqual(await answers('q.neverexisted'));
    expect(retired.at(-1)?.[0]).toBe(429);

    // One audit entry, naming the account, the person and both logins.
    const [entry, ...more] = await entries(father.accountId);
    expect(more).toEqual([]);
    expect(entry).toMatchObject({
      person_id: father.relativeId,
      old_value: { login: 'b.ogli' },
      new_value: { login: 'b.valiyev' },
    });

    // One notice and one job for the linked chat.
    const notices = await t.database.migrator.selectFrom('login_notices').selectAll().execute();
    expect(notices.map((row) => row.retired_login)).toEqual(['b.ogli']);
    expect(await tellJobs()).toEqual(notices.map((row) => row.id));

    // Never listed again.
    expect((await previewed()).accounts).toEqual([]);
  });

  it('refuses the retired login to every new account, generated or typed', async () => {
    const one = await parentWith('Saidov Hamid Ali oʻgʻli', 'h.ogli');
    await confirmAll();
    expect(await loginOf(one.accountId)).toBe('h.saidov');

    // A generated login of the same base skips the retired one.
    const generated = await t.app.get(Transactions).run([], (transaction) =>
      t.app.get(Accounts).create(transaction, {
        firstName: 'Hasan',
        lastName: 'Ogli',
        createdBy: null,
      }),
    );
    expect(generated.login).toBe('h.ogli2');

    // A staff account typed with it: 409 `login_taken`, as for a login in use.
    const division = async (table: 'divisions' | 'departments', name: string) =>
      (
        await t.database.migrator
          .selectFrom(table)
          .select('id')
          .where('name_en', '=', name)
          .executeTakeFirstOrThrow()
      ).id;
    const created = await t.post('/api/people/staff', t.north, {
      firstName: 'Akmal',
      lastName: 'Rahimov',
      fatherName: '',
      sex: 'male',
      birthDate: '1990-01-01',
      educationLevel: 'master',
      phone: '+998917000311',
      email: '',
      jshshir: '',
      admissionDate: '2026-09-01',
      contractType: 'full_time',
      contractDate: '2026-09-01',
      weeklyLessons: 18,
      dailyLessons: 5,
      divisions: [
        {
          divisionId: await division('divisions', 'Academic'),
          departmentId: await division('departments', 'STEAM'),
          main: true,
        },
      ],
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const staff = staffDetailSchema.parse(created.body);
    refusedWith(
      await t.post(`/api/people/staff/${staff.id}/account`, t.north, { login: 'h.ogli' }),
      409,
      'login_taken',
    );
  });

  it('numbers new logins past the taken ones, the ones of the same run and an old login swapped', async () => {
    await parentWith('Ergashev Kamol', 'k.ergashev', { signedIn: true });
    const taken = await parentWith('Ergashev Komil Ali oʻgʻli', 'k.ogli');
    const first = await parentWith('Rahimov Doston Ali oʻgʻli', 'd.ogli');
    const second = await parentWith('Rahimov Dilshod Vali oʻgʻli', 'd.ogli2');
    // Made the other way round: each has the login the other's name gives.
    const swapA = await parentWith('Sobirov Aziz', 's.aliyev');
    const swapB = await parentWith('Aliyev Sardor', 'a.sobirov');
    // A name written name first is listed too (decision 1, Look first).
    const nameFirst = await parentWith('Botir Usmonov', 'b.usmonov');
    // No login fits a surname that is too long: counted, not listed (a name that gives no login
    // at all is a unit test: the relative form takes no such name): counted, not listed.
    await parentWith(`${'R'.repeat(70)} Ali`, 'w.li');
    await parentWith(`${'Q'.repeat(63)} Ali`, 'a.long');

    const shown = await previewed();
    const newOf = new Map(shown.accounts.map((row) => [row.accountId, row.newLogin]));
    expect(newOf.get(taken.accountId)).toBe('k.ergashev2');
    expect(newOf.get(first.accountId)).toBe('d.rahimov');
    expect(newOf.get(second.accountId)).toBe('d.rahimov2');
    expect(newOf.get(swapA.accountId)).toBe('a.sobirov2');
    expect(newOf.get(swapB.accountId)).toBe('s.aliyev2');
    expect(newOf.get(nameFirst.accountId)).toBe('u.botir');
    expect(shown.accounts).toHaveLength(6);
    expect(shown.cannotMake).toBe(2);

    expect((await confirm(bodyOf(shown))).status).toBe(200);
    expect(await loginOf(swapA.accountId)).toBe('a.sobirov2');
    expect(await loginOf(swapB.accountId)).toBe('s.aliyev2');
  });

  it('numbers a generated login and a suggestion past a retired login that is the highest', async () => {
    // `k.saidov` in use; `k.saidov2` and `kamol.saidov` given to accounts whose names make other
    // logins, then retired by the confirm: the highest of each base is retired.
    await parentWith('Saidov Kamol', 'k.saidov');
    const second = await parentWith('Usmonov Komil', 'k.saidov2');
    const third = await parentWith('Usmonov Karim', 'kamol.saidov');
    await confirmAll();
    expect(await loginOf(second.accountId)).not.toBe('k.saidov2');
    expect(await loginOf(third.accountId)).not.toBe('kamol.saidov');
    const generated = await t.app.get(Transactions).run([], (transaction) =>
      t.app.get(Accounts).create(transaction, {
        firstName: 'Kamol',
        lastName: 'Saidov',
        createdBy: null,
      }),
    );
    expect(generated.login).toBe('k.saidov3');
    const suggested = await t.app.get(Transactions).run([], (transaction) =>
      t.app.get(Accounts).suggest(transaction, {
        firstName: 'Kamol',
        lastName: 'Saidov',
        fatherName: null,
      }),
    );
    // `k.saidov` and `kamol.saidov` are taken or retired: the numbered form past the retired one.
    expect(suggested).toBe('kamol.saidov2');
  });

  it('refuses a staff account the login a rename retires at the same moment', async () => {
    const one = await parentWith('Normatov Ulugbek Ali oʻgʻli', 'u.ogli');
    const staff = await staffPerson('Normatov');
    // The held side renames twice, so `u.normatov` is retired and in no account once it commits.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let heldPid = 0;
    let ready: () => void = () => undefined;
    const isReady = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const admin = (
      await t.database.migrator
        .selectFrom('assignments')
        .select('account_id')
        .where('role', '=', 'super_admin')
        .executeTakeFirstOrThrow()
    ).account_id;
    const held = t.database.app.transaction().execute(async (transaction) => {
      await sql`select set_config(${MOMENT_SETTING}, ${t.clock.now().toISOString()}, true)`.execute(
        transaction,
      );
      heldPid =
        (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)).rows[0]
          ?.pid ?? 0;
      for (const login of ['u.normatov', 'u.normatov2']) {
        await sql`select rename_parent_login(${one.accountId}::uuid, ${login}, ${admin}::uuid)`.execute(
          transaction,
        );
      }
      ready();
      await released;
    });
    await isReady;
    const answer = new Promise<Response>((resolve, reject) => {
      t.post(`/api/people/staff/${staff}/account`, t.north, { login: 'u.normatov' }).then(
        resolve,
        reject,
      );
    });
    expect(await waitsOn(heldPid)).toBe(true);
    release();
    await held;
    refusedWith(await answer, 409, 'login_taken');
    expect(
      await t.database.migrator
        .selectFrom('accounts')
        .select('id')
        .where('login', '=', 'u.normatov')
        .execute(),
    ).toEqual([]);
    await confirmAll();
  });

  it('lists the account of a relative with no live link, past the row filter', async () => {
    const one = await parentWith('Nazarov Jamshid Ali oʻgʻli', 'j.ogli');
    await t.database.migrator.transaction().execute(async (transaction) => {
      await sql`select set_config(${MOMENT_SETTING}, ${'2026-09-10T04:00:00.000Z'}, true)`.execute(
        transaction,
      );
      await transaction
        .updateTable('student_relatives')
        .set({ unlinked_at: new Date('2026-09-10T09:00:00+05:00') })
        .where('relative_id', '=', one.relativeId)
        .execute();
    });
    const shown = await previewed();
    expect(shown.accounts.map((row) => [row.accountId, row.newLogin])).toEqual([
      [one.accountId, 'j.nazarov'],
    ]);
    expect((await confirm(bodyOf(shown))).status).toBe(200);
    expect(await loginOf(one.accountId)).toBe('j.nazarov');
  });

  it('refuses a confirm when a new login was taken since the preview, with nothing written', async () => {
    const one = await parentWith('Qodirov Anvar Ali oʻgʻli', 'a.ogli');
    const shown = await previewed();
    expect(shown.accounts.map((row) => row.newLogin)).toEqual(['a.qodirov']);
    // Another account takes the previewed login.
    await t.app.get(Transactions).run([], (transaction) =>
      t.app.get(Accounts).create(transaction, {
        firstName: 'Akbar',
        lastName: 'Qodirov',
        createdBy: null,
      }),
    );
    const before = await rowsOf();
    refusedWith(await confirm(bodyOf(shown)), 409, 'parent_logins_changed');
    expect(await rowsOf()).toEqual(before);
    // A row the preview did not show, and a row left out, are refused the same way.
    const now = await previewed();
    expect(now.accounts.map((row) => row.newLogin)).toEqual(['a.qodirov2']);
    refusedWith(
      await confirm({
        accounts: [{ accountId: one.accountId, oldLogin: 'a.ogli', newLogin: 'a.other' }],
      }),
      409,
      'parent_logins_changed',
    );
    expect(await rowsOf()).toEqual(before);
    const stranger = await parentWith('Tursunov Ilhom', 'i.tursunov');
    const beforeStranger = await rowsOf();
    refusedWith(
      await confirm({
        accounts: [
          ...bodyOf(now).accounts,
          { accountId: stranger.accountId, oldLogin: 'i.tursunov', newLogin: 'i.tursunov2' },
        ],
      }),
      409,
      'parent_logins_changed',
    );
    expect(await rowsOf()).toEqual(beforeStranger);
    await confirmAll();
  });

  it('answers a repeat of the key with the stored list, and refuses the key from another account', async () => {
    await parentWith('Yusupov Ravshan Ali oʻgʻli', 'r.ogli');
    const shown = await previewed();
    const key = randomUUID();
    const first = await confirm(bodyOf(shown), t.admin, key);
    expect(first.status).toBe(200);
    const after = await rowsOf();
    const again = await confirm(bodyOf(shown), t.admin, key);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(await rowsOf()).toEqual(after);
    refusedWith(await confirm(bodyOf(shown), secondAdmin, key), 409, 'request_key_reused');
    // A used key repeated by a role the route refuses: 403, never the stored answer.
    const parent = await parents.session((await parents.student(t.north)).relativeId);
    const kept = await rowsOf();
    for (const cookie of [t.vicePrincipal, parent.cookie]) {
      refusedWith(await confirm(bodyOf(shown), cookie, key), 403, 'permission_denied');
    }
    expect(await rowsOf()).toEqual(kept);
  });

  it('refuses an unknown account and a staff account in the body, writing nothing', async () => {
    const one = await parentWith('Ismoilov Rustam Ali oʻgʻli', 'r.qizi');
    const shown = await previewed();
    const staff = (
      await t.database.migrator
        .selectFrom('assignments')
        .select('account_id')
        .where('role', '=', 'teacher')
        .executeTakeFirstOrThrow()
    ).account_id;
    const before = await rowsOf();
    for (const accountId of ['0199a000-0000-7000-8000-000000000099', staff]) {
      refusedWith(
        await confirm({ accounts: [{ accountId, oldLogin: 't.x', newLogin: 't.y' }] }),
        409,
        'parent_logins_changed',
      );
    }
    expect(await rowsOf()).toEqual(before);
    expect((await confirm(bodyOf(shown))).status).toBe(200);
    expect(await loginOf(one.accountId)).toBe('r.ismoilov');
  });

  it('refuses a confirm whose new login another write takes at the same moment, writing nothing', async () => {
    const one = await parentWith('Jalilov Otabek Ali oʻgʻli', 'o.ogli');
    const shown = await previewed();
    expect(shown.accounts.map((row) => row.newLogin)).toEqual(['o.jalilov']);
    // The held side: an account created with the previewed login, not committed. The confirm
    // reads its list without it, renames, and waits on the login's unique index.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let heldPid = 0;
    let ready: () => void = () => undefined;
    const isReady = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const held = t.database.migrator.transaction().execute(async (transaction) => {
      heldPid =
        (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)).rows[0]
          ?.pid ?? 0;
      await transaction
        .insertInto('accounts')
        .values({
          login: 'o.jalilov',
          password_hash: '$argon2id$preview-no-password',
          must_change_password: true,
          password_expires_at: t.clock.now(),
          created_at: t.clock.now(),
        })
        .execute();
      ready();
      await released;
    });
    await isReady;
    const before = await rowsOf();
    const answer = new Promise<Response>((resolve, reject) => {
      confirm(bodyOf(shown)).then(resolve, reject);
    });
    expect(await waitsOn(heldPid)).toBe(true);
    release();
    await held;
    refusedWith(await answer, 409, 'parent_logins_changed');
    expect(await loginOf(one.accountId)).toBe('o.ogli');
    const after = await rowsOf();
    // Only the held account and its ledger row were written.
    expect(after[2]).toEqual(before[2]);
    expect(after[3]).toEqual(before[3]);
    expect(after[4]).toEqual(before[4]);
    expect(after[5]).toEqual(before[5]);
    await confirmAll();
  });

  it('refuses a second confirm of the same preview that waited for the first', async () => {
    const one = await parentWith('Aminov Sherzod Ali oʻgʻli', 's.ogli');
    const shown = await previewed();
    // The held side does what a confirm does: the account rows locked, the rename written.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let heldPid = 0;
    let ready: () => void = () => undefined;
    const isReady = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const admin = (
      await t.database.migrator
        .selectFrom('assignments')
        .select('account_id')
        .where('role', '=', 'super_admin')
        .executeTakeFirstOrThrow()
    ).account_id;
    const held = t.database.app.transaction().execute(async (transaction) => {
      await sql`select set_config(${MOMENT_SETTING}, ${t.clock.now().toISOString()}, true)`.execute(
        transaction,
      );
      heldPid =
        (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)).rows[0]
          ?.pid ?? 0;
      await transaction
        .selectFrom('accounts')
        .select('id')
        .where('id', '=', one.accountId)
        .forUpdate()
        .execute();
      await sql`select rename_parent_login(${one.accountId}::uuid, ${'s.aminov'}, ${admin}::uuid)`.execute(
        transaction,
      );
      ready();
      await released;
    });
    await isReady;
    const second = new Promise<Response>((resolve, reject) => {
      confirm(bodyOf(shown)).then(resolve, reject);
    });
    expect(await waitsOn(heldPid)).toBe(true);
    release();
    await held;
    refusedWith(await second, 409, 'parent_logins_changed');
    expect(await loginOf(one.accountId)).toBe('s.aminov');
    expect(
      await t.database.migrator
        .selectFrom('retired_logins')
        .select('login')
        .where('account_id', '=', one.accountId)
        .execute(),
    ).toEqual([{ login: 's.ogli' }]);
    expect(await entries(one.accountId)).toEqual([]);
  });

  it('refuses every role but the Super Admin, and a parent session', async () => {
    const parent = await parents.session((await parents.student(t.north)).relativeId);
    for (const cookie of [t.vicePrincipal, t.principal, t.teacher, parent.cookie]) {
      refusedWith(await preview(cookie), 403, 'permission_denied');
      refusedWith(
        await confirm(
          {
            accounts: [{ accountId: parent.account.id, oldLogin: 'x.y', newLogin: 'x.z' }],
          },
          cookie,
        ),
        403,
        'permission_denied',
      );
    }
    expect((await request(t.kit.server).get(PATH)).status).toBe(401);
  });

  describe('the bot message', () => {
    async function noticeOf() {
      const one = await parentWith('Usmonov Farhod Ali oʻgʻli', 'f.ogli', {
        signedIn: true,
        chat: true,
      });
      await confirmAll();
      const notice = await t.database.migrator
        .selectFrom('login_notices')
        .selectAll()
        .where('retired_login', '=', 'f.ogli')
        .executeTakeFirstOrThrow();
      return { ...one, noticeId: notice.id };
    }

    const send = (noticeId: string) =>
      t.app
        .get(Transactions)
        .run([], (transaction) => t.app.get(TellLoginSender).send(transaction, { noticeId }));

    // Task 11.35: in the chat's language (`10`, Telegram: "Each chat keeps its own language for
    // the bot's messages"), no longer the account's.
    it('tells the chat its new login once, in the chat language, and logs no chat or login', async () => {
      const one = await noticeOf();
      await t.database.migrator
        .updateTable('accounts')
        .set({ language: 'en' })
        .where('id', '=', one.accountId)
        .execute();
      await t.database.migrator
        .updateTable('telegram_links')
        .set({ language: 'ru' })
        .where('account_id', '=', one.accountId)
        .execute();
      botCalls.length = 0;
      const lines = await logLinesOf(async () => {
        await send(one.noticeId);
        await send(one.noticeId);
      });
      expect(botCalls).toEqual([
        {
          method: 'sendMessage',
          body: {
            chat_id: String(one.chatId),
            text: loginRemadeText(TELEGRAM_TEXTS.ru, 'f.usmonov'),
          },
        },
      ]);
      for (const secret of [TEST_BOT_TOKEN, String(one.chatId), 'f.usmonov']) {
        expect(lines.join('\n')).not.toContain(secret);
      }
    });

    it('sends nothing to a chat unlinked before the send', async () => {
      const one = await parentWith('Usmonov Fozil Ali oʻgʻli', 'f.qizi', { chat: true });
      await confirmAll();
      const notice = await t.database.migrator
        .selectFrom('login_notices')
        .selectAll()
        .where('retired_login', '=', 'f.qizi')
        .executeTakeFirstOrThrow();
      await t.database.migrator
        .updateTable('telegram_links')
        .set({ ended_at: t.clock.now(), end_reason: 'sign_out' })
        .where('account_id', '=', one.accountId)
        .execute();
      botCalls.length = 0;
      await send(notice.id);
      expect(botCalls).toEqual([]);
    });

    it('tries again when Telegram fails, and marks a chat that blocked the bot as told', async () => {
      const one = await parentWith('Usmonov Fayzi Ali oʻgʻli', 'f.ugli', { chat: true });
      await confirmAll();
      const notice = await t.database.migrator
        .selectFrom('login_notices')
        .selectAll()
        .where('retired_login', '=', 'f.ugli')
        .executeTakeFirstOrThrow();
      const toldAt = async () =>
        (
          await t.database.migrator
            .selectFrom('login_notices')
            .select('told_at')
            .where('id', '=', notice.id)
            .executeTakeFirstOrThrow()
        ).told_at;
      botAnswer = { ok: false, status: 502 };
      await expect(send(notice.id)).rejects.toThrow('Telegram answered 502.');
      expect(await toldAt()).toBeNull();
      botAnswer = { ok: false, status: 403 };
      const lines = await logLinesOf(() => send(notice.id));
      expect(await toldAt()).not.toBeNull();
      expect(lines).toEqual([
        `Login notice ${notice.id}: not told, the chat blocked the bot. Telegram`,
      ]);
      botAnswer = { ok: true, status: 200 };
      expect(one.chatId).not.toBeNull();
    });
  });
});
