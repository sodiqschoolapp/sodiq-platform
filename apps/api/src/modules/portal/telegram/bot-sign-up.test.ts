import { Logger } from '@nestjs/common';
import {
  BOT_CHOOSE_LANGUAGE,
  BOT_SIGN_UP_TEXTS,
  fillBotText,
  studentNameKey,
  TELEGRAM_TEXTS,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../../database/database.js';
import { MOMENT_SETTING } from '../../../database/transactions.js';
import { ShippingLogger } from '../../../monitoring/monitoring.service.js';
import { ClassesKit } from '../../../testing/classes-kit.js';
import { dayTemplatesKit, type DayTemplatesKit } from '../../../testing/day-templates-kit.js';
import { ParentsKit } from '../../../testing/parents-kit.js';
import { NEW_PASSWORD, signInKit } from '../../../testing/sign-in-kit.js';
import {
  signedLaunch,
  TEST_BOT_TOKEN,
  TEST_WEBHOOK_SECRET,
} from '../../../testing/telegram-kit.js';
import type { TelegramFetch } from './bot-api.js';

const WEB_ORIGIN = 'https://app-test.example.invalid';
const MINUTE_MS = 60 * 1000;
const uz = BOT_SIGN_UP_TEXTS.uz;

interface Answer {
  method?: string;
  chat_id?: number;
  text?: string;
  reply_markup?: {
    inline_keyboard?: { text: string; callback_data?: string; web_app?: { url: string } }[][];
    keyboard?: { text: string; request_contact: true }[][];
  };
}

// Task 11.36 (pull request #424): the sign-up through the school's bot. `10`, Signing in: Signing
// up through the bot; `edge/close-relatives` (a stranger uses the bot; a name written differently;
// two students of one name); `edge/developer-rules` (time-based state). Every name, phone, token
// and Telegram id is invented.
describe('the sign-up through the bot', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let parents: ParentsKit;
  /** A staff account that locks a parent's account in a test. */
  let lockerId: string;
  let northYear: string;
  let hidden: string;
  let nextChat = 8_100_000;
  let updateId = 1;
  const callbacks: string[] = [];
  /** The messages that took the reply keyboard away (`removeKeyboard`). */
  const keyboardsGone: { chat_id: string; text: string }[] = [];

  const fakeFetch: TelegramFetch = (url, init) => {
    if (url.endsWith('/sendMessage')) {
      const body = JSON.parse(typeof init.body === 'string' ? init.body : '{}') as {
        chat_id: string;
        text: string;
        reply_markup?: { remove_keyboard?: boolean };
      };
      if (body.reply_markup?.remove_keyboard === true) {
        keyboardsGone.push({ chat_id: body.chat_id, text: body.text });
      }
    }
    if (url.endsWith('/answerCallbackQuery')) {
      const body = JSON.parse(typeof init.body === 'string' ? init.body : '{}') as {
        callback_query_id: string;
      };
      callbacks.push(body.callback_query_id);
    }
    return Promise.resolve({ ok: true, status: 200 });
  };

  const chat = (): number => {
    nextChat += 1;
    return nextChat;
  };

  const webhook = (body: object): Promise<Response> =>
    request(t.kit.server)
      .post('/api/telegram/webhook')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(body)
      .then((response) => response);

  const answerOf = (response: Response): Answer => {
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as Answer;
  };

  const text = async (chatId: number, typed: string): Promise<Answer> => {
    updateId += 1;
    return answerOf(
      await webhook({
        update_id: updateId,
        message: {
          message_id: updateId,
          date: 1_700_000_000,
          chat: { id: chatId, type: 'private' },
          from: { id: chatId, is_bot: false, first_name: 'Invented' },
          text: typed,
        },
      }),
    );
  };

  const press = async (chatId: number, data: string): Promise<Answer> => {
    updateId += 1;
    return answerOf(
      await webhook({
        update_id: updateId,
        callback_query: {
          id: `cb-${String(updateId)}`,
          from: { id: chatId, is_bot: false, first_name: 'Invented' },
          message: { message_id: 1, date: 1_700_000_000, chat: { id: chatId, type: 'private' } },
          data,
        },
      }),
    );
  };

  const contact = async (
    chatId: number,
    contactOf: { userId?: number; forwarded?: boolean } = {},
  ): Promise<Answer> => {
    updateId += 1;
    const userId = 'userId' in contactOf ? contactOf.userId : chatId;
    return answerOf(
      await webhook({
        update_id: updateId,
        message: {
          message_id: updateId,
          date: 1_700_000_000,
          chat: { id: chatId, type: 'private' },
          from: { id: chatId, is_bot: false, first_name: 'Invented' },
          contact: {
            phone_number: '998901234567',
            first_name: 'Invented',
            ...(userId === undefined ? {} : { user_id: userId }),
          },
          ...(contactOf.forwarded === true ? { forward_origin: { type: 'user', date: 1 } } : {}),
        },
      }),
    );
  };

  const buttons = (answer: Answer): string[] =>
    (answer.reply_markup?.inline_keyboard ?? []).flat().map((one) => one.callback_data ?? '');

  /** A chat taken through the steps to the name question, in Uzbek. */
  async function atName(chatId: number, grade: number, branch = t.north): Promise<void> {
    await text(chatId, '/start');
    await press(chatId, 'l:uz');
    await contact(chatId);
    await press(chatId, 'ok');
    await press(chatId, `b:${branch}`);
    const asked = await press(chatId, `g:${String(grade)}`);
    expect(asked.text).toBe(uz.askName);
  }

  /** A class of the north branch's current year. */
  const classOf = (grade: number, name: string) =>
    classes.schoolClass(t.north, northYear, { grade, name });

  /** A student of the class, named, with the main relative the kit links (portal access on). */
  async function pupil(classId: string, lastName: string, firstName: string) {
    const { grade } = await t.database.migrator
      .selectFrom('classes')
      .select('grade')
      .where('id', '=', classId)
      .executeTakeFirstOrThrow();
    const studentId = await parents.members.student(t.north, { grade });
    const { relative_id: relativeId } = await t.database.migrator
      .selectFrom('student_relatives')
      .select('relative_id')
      .where('student_id', '=', studentId)
      .executeTakeFirstOrThrow();
    await t.database.migrator
      .updateTable('students')
      .set({
        last_name: lastName,
        first_name: firstName,
        name_key: studentNameKey(lastName, firstName),
      })
      .where('id', '=', studentId)
      .execute();
    await parents.members.member({ branch: t.north, classId, studentId, from: '2026-09-01' });
    return { studentId, relativeId };
  }

  const accountOf = (relativeId: string) =>
    t.database.migrator
      .selectFrom('relative_accounts as ra')
      .leftJoin('accounts as a', 'a.id', 'ra.account_id')
      .select(['ra.account_id', 'a.login', 'a.must_change_password', 'a.password_expires_at'])
      .where('ra.relative_id', '=', relativeId)
      .executeTakeFirstOrThrow();

  const keysOf = (studentId: string) =>
    t.database.migrator
      .selectFrom('bot_claim_keys')
      .selectAll()
      .where('student_id', '=', studentId)
      .orderBy('created_at')
      .execute();

  const expiryJobs = async (): Promise<string[]> =>
    (
      await sql<{
        data: { data: { keyId: string } };
      }>`select data from pgboss.job where name = 'telegram.claim_key_expired'`.execute(
        t.database.migrator,
      )
    ).rows.map((row) => row.data.data.keyId);

  /** Advances the clock by whole minutes, so stored moments stay apart. */
  const later = (minutes: number) => {
    t.clock.advance(minutes * MINUTE_MS);
  };

  /** The backend of a held connection. */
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

  const started = <T>(run: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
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
    northYear = await classes.year(t.north);
    // The hidden Monitoring branch (task 10.2b) is never offered (`10`, step 4).
    hidden = (
      await t.database.migrator
        .insertInto('branches')
        .values({ name: 'Monitoring', purpose: 'monitoring' })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    t.clock.set('2026-10-12T10:00:00+05:00');
  }, 120_000);

  afterAll(async () => {
    await t.close();
  });

  describe('the steps', () => {
    it('asks the language, the own phone, the notice, the branch, the grade and the name', async () => {
      const grade5 = await classOf(5, 'Oxford');
      await classOf(6, 'Yale');
      // A class of a year that is not current gives no grade.
      const planned = await classes.year(t.south, 'planned', '2027-09-01', '2028-05-31');
      await classes.schoolClass(t.south, planned, { grade: 9, name: 'Princeton' });
      expect(grade5).toBeDefined();
      const chatId = chat();

      const first = await text(chatId, '/start');
      expect(first.text).toBe(BOT_CHOOSE_LANGUAGE);
      expect(buttons(first)).toEqual(['l:uz', 'l:ru', 'l:en']);

      const phone = await press(chatId, 'l:ru');
      expect(phone.text).toBe(BOT_SIGN_UP_TEXTS.ru.askPhone);
      expect(phone.reply_markup?.keyboard).toEqual([
        [{ text: BOT_SIGN_UP_TEXTS.ru.sharePhone, request_contact: true }],
      ]);
      expect(callbacks).toContain(`cb-${String(updateId)}`);

      // `10`, step 2: only the sender's own contact; a forwarded one, another user's and one
      // that is no Telegram user are refused, and the step stays.
      for (const refused of [
        await contact(chatId, { forwarded: true }),
        await contact(chatId, { userId: chatId + 1 }),
        await contact(chatId, { userId: undefined }),
      ]) {
        expect(refused.text).toBe(BOT_SIGN_UP_TEXTS.ru.phoneNotOwn);
      }
      const stored = () =>
        t.database.migrator
          .selectFrom('bot_chats')
          .selectAll()
          .where('telegram_user_id', '=', String(chatId))
          .executeTakeFirstOrThrow();
      expect((await stored()).phone).toBeNull();
      const mine = () => keyboardsGone.filter((one) => one.chat_id === String(chatId));
      // A refused contact keeps the phone button.
      expect(mine()).toEqual([]);

      const notice = await contact(chatId);
      expect(notice.text).toBe(BOT_SIGN_UP_TEXTS.ru.notice);
      // The phone button is taken away once, before the notice (the owner, 1 December 2026).
      expect(mine()).toEqual([{ chat_id: String(chatId), text: BOT_SIGN_UP_TEXTS.ru.phoneSaved }]);
      expect(buttons(notice)).toEqual(['ok']);
      expect((await stored()).phone).toBe('+998901234567');

      const branches = await press(chatId, 'ok');
      expect(branches.text).toBe(BOT_SIGN_UP_TEXTS.ru.chooseBranch);
      expect(mine()).toHaveLength(1);
      expect(buttons(branches)).toContain(`b:${t.north}`);
      expect(buttons(branches)).toContain(`b:${t.south}`);
      expect(buttons(branches)).not.toContain(`b:${hidden}`);

      // A hidden branch pressed all the same is not taken.
      const again = await press(chatId, `b:${hidden}`);
      expect(again.text).toBe(
        `${BOT_SIGN_UP_TEXTS.ru.pressAgain}\n\n${BOT_SIGN_UP_TEXTS.ru.chooseBranch}`,
      );
      // A branch with no class in its current year asks for another branch.
      const empty = await press(chatId, `b:${t.south}`);
      expect(empty.text).toBe(BOT_SIGN_UP_TEXTS.ru.noGrades);

      const grades = await press(chatId, `b:${t.north}`);
      expect(grades.text).toBe(BOT_SIGN_UP_TEXTS.ru.chooseGrade);
      expect(buttons(grades)).toEqual(expect.arrayContaining(['g:5', 'g:6']));
      expect(buttons(grades)).not.toContain('g:9');
      expect((await press(chatId, 'g:9')).text).toContain(BOT_SIGN_UP_TEXTS.ru.pressAgain);

      expect((await press(chatId, 'g:5')).text).toBe(BOT_SIGN_UP_TEXTS.ru.askName);
      expect((await stored()).step).toBe('name');
    });

    it('starts again at the language 30 minutes after the last answer, and not a moment before', async () => {
      await classOf(4, 'Harvard');
      const chatId = chat();
      await atName(chatId, 4);
      t.clock.advance(30 * MINUTE_MS - 1);
      expect((await text(chatId, 'Nobody Here')).text).toBe(`${uz.notFound}\n\n${uz.askName}`);
      t.clock.advance(30 * MINUTE_MS);
      expect((await text(chatId, 'Nobody Here')).text).toBe(BOT_CHOOSE_LANGUAGE);
      later(1);
    });

    it('starts again on /start at any step', async () => {
      await classOf(3, 'Stanford');
      const chatId = chat();
      await atName(chatId, 3);
      expect((await text(chatId, '/start')).text).toBe(BOT_CHOOSE_LANGUAGE);
      // A button of a later step is out of date now.
      expect((await press(chatId, 'g:3')).text).toBe(BOT_CHOOSE_LANGUAGE);
    });
  });

  describe('the closest match', () => {
    let grade7: string;

    beforeAll(async () => {
      grade7 = await classOf(7, 'Cambridge');
      await pupil(grade7, 'Salohiddinov', 'Muhammad');
      await pupil(grade7, 'Qodirova', 'Sevara');
    });

    it('offers "Salohiddinov Muhammad" for "Salohiddinov MuhammadFotih", Cyrillic and swapped words', async () => {
      for (const typed of [
        'Salohiddinov MuhammadFotih',
        'Салохиддинов Мухаммад',
        'Muhammad Salohiddinov',
      ]) {
        const chatId = chat();
        await atName(chatId, 7);
        const offered = await text(chatId, typed);
        expect(offered.text).toBe(
          fillBotText(uz.isThisYourChild, { name: 'Salohiddinov Muhammad', class: '7 Cambridge' }),
        );
        expect(buttons(offered)).toHaveLength(2);
        expect(buttons(offered)[1]).toBe('n');
      }
    });

    it('offers nobody for a one-letter name', async () => {
      const chatId = chat();
      await atName(chatId, 7);
      expect((await text(chatId, 'A')).text).toBe(`${uz.notFound}\n\n${uz.askName}`);
    });

    it('lists two students of one name with their classes ("Two students of one grade")', async () => {
      const other = await classOf(8, 'Princeton');
      const another = await classOf(8, 'Columbia');
      const one = await pupil(other, 'Ergasheva', 'Nilufar');
      const two = await pupil(another, 'Ergasheva', 'Nilufar');
      const chatId = chat();
      await atName(chatId, 8);
      const listed = await text(chatId, 'Ergasheva Nilufar');
      expect(listed.text).toBe(uz.chooseChild);
      const labels = (listed.reply_markup?.inline_keyboard ?? []).flat().map((b) => b.text);
      expect(labels).toEqual(
        expect.arrayContaining(['Ergasheva Nilufar, 8 Princeton', 'Ergasheva Nilufar, 8 Columbia']),
      );
      expect(buttons(listed)).toEqual(
        expect.arrayContaining([`y:${one.studentId}`, `y:${two.studentId}`, 'x']),
      );
      // "None of these" asks for the name again.
      expect((await press(chatId, 'x')).text).toBe(uz.askName);
    });

    it('never offers a student who left before the search', async () => {
      const gone = await classOf(9, 'Dartmouth');
      // Left on 1 October: the class row ends that day, the status turns inactive.
      const left = await parents.members.student(t.north, { grade: 9 });
      await t.database.migrator
        .updateTable('students')
        .set({
          last_name: 'Yoqubov',
          first_name: 'Sanjar',
          name_key: studentNameKey('Yoqubov', 'Sanjar'),
        })
        .where('id', '=', left)
        .execute();
      const leavingId = await parents.members.leaving(
        t.database.migrator,
        t.north,
        left,
        '2026-10-01',
      );
      await parents.members.member({
        branch: t.north,
        classId: gone,
        studentId: left,
        from: '2026-09-01',
        until: '2026-10-01',
        endedBy: 'leaving',
        leavingId,
      });
      const chatId = chat();
      await atName(chatId, 9);
      expect((await text(chatId, 'Yoqubov Sanjar')).text).toBe(`${uz.notFound}\n\n${uz.askName}`);
    });

    it('offers the next closest on "No", then asks for the name again', async () => {
      const room = await classOf(10, 'Brown');
      await pupil(room, 'Toshmatov', 'Alisher');
      const next = await pupil(room, 'Toshmatov', 'Alisherjon');
      const chatId = chat();
      await atName(chatId, 10);
      const first = await text(chatId, 'Toshmatov Alisher');
      // Alisher scores 1 and Alisherjon 0.95: listed together, both at most 0.1 apart.
      expect(first.text).toBe(uz.chooseChild);
      const alone = await text(chatId, 'Toshmatov Alisherjon');
      expect(alone.text).toBe(uz.chooseChild);
      expect(buttons(alone)).toContain(`y:${next.studentId}`);
      expect((await press(chatId, 'x')).text).toBe(uz.askName);
    });

    it('offers the next one on "No" for a student offered alone', async () => {
      const room = await classOf(11, 'Cornell');
      await pupil(room, 'Abdullayeva', 'Gulnora');
      const next = await pupil(room, 'Abdullayeva', 'Gulshan');
      const chatId = chat();
      await atName(chatId, 11);
      const first = await text(chatId, 'Abdullayeva Gulnora');
      expect(first.text).toBe(
        fillBotText(uz.isThisYourChild, { name: 'Abdullayeva Gulnora', class: '11 Cornell' }),
      );
      const second = await press(chatId, 'n');
      expect(second.text).toBe(
        fillBotText(uz.isThisYourChild, { name: 'Abdullayeva Gulshan', class: '11 Cornell' }),
      );
      expect(buttons(second)[0]).toBe(`y:${next.studentId}`);
      expect((await press(chatId, 'n')).text).toBe(uz.askName);
    });

    it('takes 5 searches an hour; the 6th is refused and not stored; an hour after the first, one more', async () => {
      const chatId = chat();
      await atName(chatId, 7);
      const firstAt = t.clock.now().getTime();
      for (let i = 0; i < 5; i += 1) {
        expect((await text(chatId, 'Nobody Here')).text).toBe(`${uz.notFound}\n\n${uz.askName}`);
        later(1);
      }
      expect((await text(chatId, 'Nobody Here')).text).toBe(uz.tooManySearches);
      const searches = await t.database.migrator
        .selectFrom('bot_name_searches')
        .select('searched_at')
        .where('telegram_user_id', '=', String(chatId))
        .execute();
      expect(searches).toHaveLength(5);
      // A refused search is still an answer: the conversation lasts on.
      t.clock.set(new Date(firstAt + 30 * MINUTE_MS));
      expect((await text(chatId, 'Nobody Here')).text).toBe(uz.tooManySearches);
      // Exactly 60 minutes after the first search, the first no longer counts.
      t.clock.set(new Date(firstAt + 60 * MINUTE_MS - 1));
      expect((await text(chatId, 'Nobody Here')).text).toBe(uz.tooManySearches);
      t.clock.set(new Date(firstAt + 60 * MINUTE_MS));
      expect((await text(chatId, 'Nobody Here')).text).toBe(`${uz.notFound}\n\n${uz.askName}`);
      later(1);
    });

    it('lets two searches at the 5th meet on the chat row: one is refused', async () => {
      const chatId = chat();
      await atName(chatId, 7);
      for (let i = 0; i < 4; i += 1) {
        await text(chatId, 'Nobody Here');
      }
      const answers = await t.database.app.connection().execute(async (holder) => {
        await sql`begin`.execute(holder);
        const pid = await pidOf(holder);
        await sql`select 1 from bot_chats where telegram_user_id = ${String(chatId)} for update`.execute(
          holder,
        );
        const one = started(() => text(chatId, 'Nobody Here'));
        expect(await waitsOn(pid)).toBe(true);
        const two = started(() => text(chatId, 'Nobody Here'));
        await sql`commit`.execute(holder);
        return [await one, await two];
      });
      expect(answers.map((one) => one.text).sort()).toEqual(
        [`${uz.notFound}\n\n${uz.askName}`, uz.tooManySearches].sort(),
      );
      later(61);
    });
  });

  describe('"Yes"', () => {
    let room: string;

    beforeAll(async () => {
      room = await classOf(2, 'Yale');
    });

    /** A chat at the offer of one student of grade 2. */
    async function offered(name: [string, string]): Promise<number> {
      const chatId = chat();
      await atName(chatId, 2);
      const answer = await text(chatId, `${name[0]} ${name[1]}`);
      expect(answer.text).toContain(`${name[0]} ${name[1]}`);
      return chatId;
    }

    it('creates the missing family account and gives a 15-minute key for that chat, with a job and an entry', async () => {
      const child = await pupil(room, 'Nurmatov', 'Bekzod');
      const chatId = await offered(['Nurmatov', 'Bekzod']);
      expect((await accountOf(child.relativeId)).account_id).toBeNull();

      const answer = await press(chatId, `y:${child.studentId}`);

      const account = await accountOf(child.relativeId);
      expect(account.account_id).not.toBeNull();
      // Decision 5: an unusable password, ended when made; "no password of its own".
      expect(account.must_change_password).toBe(true);
      expect(account.password_expires_at?.getTime()).toBe(t.clock.now().getTime());
      expect(answer.text).toBe(fillBotText(uz.choosePassword, { login: account.login ?? '' }));
      const button = answer.reply_markup?.inline_keyboard?.[0]?.[0];
      expect(button?.text).toBe(uz.choosePasswordButton);
      const address = new URL(button?.web_app?.url ?? '');
      expect(address.origin + address.pathname).toBe(`${WEB_ORIGIN}/portal/telegram/claim`);
      expect(address.searchParams.get('login')).toBe(account.login);
      expect(address.searchParams.get('key')).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const [key] = await keysOf(child.studentId);
      expect(key).toMatchObject({
        telegram_user_id: String(chatId),
        account_id: account.account_id,
        relative_id: child.relativeId,
        used_at: null,
      });
      expect((key?.expires_at.getTime() ?? 0) - (key?.created_at.getTime() ?? 0)).toBe(
        15 * MINUTE_MS,
      );
      // Only the hash is kept.
      expect(key?.key_hash.toString('base64url')).not.toBe(address.searchParams.get('key'));
      expect(await expiryJobs()).toContain(key?.id);
      expect(await t.entries('telegram.claim_key_issued', key?.id)).toMatchObject([
        { branch_id: t.north, actor_id: null },
      ]);
      const created = await t.database.migrator
        .selectFrom('audit_log')
        .select(['action', 'actor_id', 'details'])
        .where('action', '=', 'account.create')
        .where('record_id', '=', account.account_id ?? '')
        .execute();
      expect(created).toHaveLength(1);
      expect(created[0]?.actor_id).toBeNull();
      expect(created[0]?.details).toMatchObject({ parent: true, via: 'bot' });
      later(1);
    });

    it('shows the login of an account with a password of its own, gives no key and counts nothing', async () => {
      const child = await pupil(room, 'Hamidov', 'Doniyor');
      const { account } = await parents.session(child.relativeId);
      for (let i = 0; i < 4; i += 1) {
        const chatId = await offered(['Hamidov', 'Doniyor']);
        const answer = await press(chatId, `y:${child.studentId}`);
        expect(answer.text).toBe(fillBotText(uz.hasPassword, { login: account.login }));
        // The usual sign-in with the login filled in; no key.
        const url = answer.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url ?? '';
        expect(url).toBe(`${WEB_ORIGIN}/portal/telegram?login=${account.login}`);
      }
      expect(await keysOf(child.studentId)).toEqual([]);
      later(1);
    });

    it('tells to contact the school when portal access is off, or the student has no responsible relative', async () => {
      const off = await pupil(room, 'Sobirov', 'Jasur');
      await t.database.migrator
        .updateTable('student_relatives')
        .set({ portal_access: false })
        .where('student_id', '=', off.studentId)
        .execute();
      const none = await pupil(room, 'Karimov', 'Ulugbek');
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config(${MOMENT_SETTING}, ${'2026-09-02T04:00:00.000Z'}, true)`.execute(
          transaction,
        );
        await transaction
          .updateTable('student_relatives')
          .set({ main_contact: false, unlinked_at: new Date('2026-09-02T04:00:00.000Z') })
          .where('student_id', '=', none.studentId)
          .execute();
      });
      for (const [child, name] of [
        [off, ['Sobirov', 'Jasur']],
        [none, ['Karimov', 'Ulugbek']],
      ] as const) {
        const chatId = await offered([name[0], name[1]]);
        expect((await press(chatId, `y:${child.studentId}`)).text).toBe(uz.contactSchool);
        expect(await keysOf(child.studentId)).toEqual([]);
        expect((await accountOf(child.relativeId)).account_id).toBeNull();
      }
      later(1);
    });

    it('takes a student not on the screen as a stale button', async () => {
      const child = await pupil(room, 'Mirzayev', 'Otabek');
      const other = await pupil(room, 'Mirzayeva', 'Zarina');
      const chatId = await offered(['Mirzayev', 'Otabek']);
      const answer = await press(chatId, `y:${other.studentId}`);
      expect(answer.text).toContain(uz.pressAgain);
      expect(await keysOf(other.studentId)).toEqual([]);
      expect(await keysOf(child.studentId)).toEqual([]);
    });

    it('gives 3 keys a day per student; the 4th creates nothing and tells the Academic Vice Principal once', async () => {
      t.clock.set('2026-10-13T23:50:00+05:00');
      const child = await pupil(room, 'Rasulov', 'Sardor');
      for (let i = 0; i < 3; i += 1) {
        const chatId = await offered(['Rasulov', 'Sardor']);
        expect(
          (await press(chatId, `y:${child.studentId}`)).reply_markup?.inline_keyboard?.[0]?.[0]
            ?.text,
        ).toBe(uz.choosePasswordButton);
        later(1);
      }
      expect(await keysOf(child.studentId)).toHaveLength(3);
      const jobsBefore = (await expiryJobs()).length;
      const notices = () =>
        t.database.migrator
          .selectFrom('notifications')
          .select(['data', 'account_id'])
          .where('kind', '=', 'portal.bot_claims_limit')
          .execute();
      const noticesBefore = (await notices()).length;

      t.clock.set('2026-10-13T23:59:59+05:00');
      for (let i = 0; i < 2; i += 1) {
        const chatId = await offered(['Rasulov', 'Sardor']);
        expect((await press(chatId, `y:${child.studentId}`)).text).toBe(uz.tooManyClaims);
      }
      expect(await keysOf(child.studentId)).toHaveLength(3);
      expect(await expiryJobs()).toHaveLength(jobsBefore);
      const told = (await notices()).slice(noticesBefore);
      expect(told).toHaveLength(1);
      expect(told[0]?.data).toEqual({
        student: 'Rasulov Sardor',
        className: '2 Yale',
        date: '2026-10-13',
      });

      // At 00:00 of Tashkent a new day begins.
      t.clock.set('2026-10-14T00:00:00+05:00');
      const chatId = await offered(['Rasulov', 'Sardor']);
      expect((await press(chatId, `y:${child.studentId}`)).text).not.toBe(uz.tooManyClaims);
      expect(await keysOf(child.studentId)).toHaveLength(4);
      later(1);
    });

    /** Two updates started behind a row the holder locks, in this order; their answers. */
    async function behind(
      lockSql: string,
      id: string,
      first: () => Promise<Answer>,
      second: () => Promise<Answer>,
    ): Promise<[Answer, Answer]> {
      return t.database.migrator.connection().execute(async (holder) => {
        await sql`begin`.execute(holder);
        const pid = await pidOf(holder);
        await sql.raw(lockSql.replace('$1', `'${id}'`)).execute(holder);
        const one = started(first);
        expect(await waitingOn(pid, 1)).toBe(true);
        const two = started(second);
        expect(await waitingOn(pid, 2)).toBe(true);
        await sql`commit`.execute(holder);
        return [await one, await two];
      });
    }

    const STUDENT_ROW = 'select 1 from students where id = $1 for update';
    const RELATIVE_ROW = 'select 1 from relative_accounts where relative_id = $1 for update';

    it('gives one 3rd key and one refusal to two "Yes" for one student at the same moment', async () => {
      t.clock.set('2026-10-15T10:00:00+05:00');
      const child = await pupil(room, 'Qosimov', 'Azamat');
      for (let i = 0; i < 2; i += 1) {
        const chatId = await offered(['Qosimov', 'Azamat']);
        await press(chatId, `y:${child.studentId}`);
        later(1);
      }
      const one = await offered(['Qosimov', 'Azamat']);
      const two = await offered(['Qosimov', 'Azamat']);
      const answers = await behind(
        STUDENT_ROW,
        child.studentId,
        () => press(one, `y:${child.studentId}`),
        () => press(two, `y:${child.studentId}`),
      );
      expect(await keysOf(child.studentId)).toHaveLength(3);
      expect(answers[0].reply_markup?.inline_keyboard?.[0]?.[0]?.text).toBe(
        uz.choosePasswordButton,
      );
      expect(answers[1].text).toBe(uz.tooManyClaims);

      // Two refusals at the 4th at the same moment, for a student with 3 keys and no notice yet:
      // the Academic Vice Principal is told once.
      const other = await pupil(room, 'Qosimova', 'Dildora');
      for (let i = 0; i < 3; i += 1) {
        const chatId = await offered(['Qosimova', 'Dildora']);
        await press(chatId, `y:${other.studentId}`);
        later(1);
      }
      const notices = () =>
        t.database.migrator
          .selectFrom('notifications')
          .select('data')
          .where('kind', '=', 'portal.bot_claims_limit')
          .execute();
      const before = (await notices()).length;
      const three = await offered(['Qosimova', 'Dildora']);
      const four = await offered(['Qosimova', 'Dildora']);
      const refused = await behind(
        STUDENT_ROW,
        other.studentId,
        () => press(three, `y:${other.studentId}`),
        () => press(four, `y:${other.studentId}`),
      );
      expect(refused.map((answer) => answer.text)).toEqual([uz.tooManyClaims, uz.tooManyClaims]);
      expect((await notices()).length - before).toBe(1);
      later(1);
    });

    it('makes one account for twins whose two chats say "Yes" at the same moment', async () => {
      const first = await pupil(room, 'Ismoilov', 'Asadbek');
      const second = await pupil(room, 'Ismoilov', 'Jahongir');
      // The twins share their mother: she is the responsible relative of both.
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config(${MOMENT_SETTING}, ${'2026-08-20T04:00:00.000Z'}, true)`.execute(
          transaction,
        );
        await transaction
          .updateTable('student_relatives')
          .set({ main_contact: false })
          .where('student_id', '=', second.studentId)
          .execute();
        await transaction
          .insertInto('student_relatives')
          .values({
            student_id: second.studentId,
            branch_id: t.north,
            relative_id: first.relativeId,
            relationship: 'mother',
            main_contact: true,
            linked_at: new Date('2026-08-20T04:00:00.000Z'),
          })
          .execute();
      });
      const one = await offered(['Ismoilov', 'Asadbek']);
      const two = await offered(['Ismoilov', 'Jahongir']);
      await behind(
        RELATIVE_ROW,
        first.relativeId,
        () => press(one, `y:${first.studentId}`),
        () => press(two, `y:${second.studentId}`),
      );
      const accounts = new Set(
        [...(await keysOf(first.studentId)), ...(await keysOf(second.studentId))].map(
          (key) => key.account_id,
        ),
      );
      expect(accounts.size).toBe(1);
      expect([...accounts][0]).toBe((await accountOf(first.relativeId)).account_id);
      later(1);
    });

    it('makes one account for a "Yes" and a slip print of the same relative at the same moment', async () => {
      const child = await pupil(room, 'Xolmatov', 'Bobur');
      const chatId = await offered(['Xolmatov', 'Bobur']);
      // A session of now: the kit's staff sessions idled out while the clock moved.
      const vice = (
        await signInKit(t.app, {
          newAccountsHold: { role: 'academic_vice_principal', branchId: t.north },
        }).completeSession('Northvice', 'Sultonov')
      ).cookie;
      let printed: Response | undefined;
      await t.database.migrator.connection().execute(async (holder) => {
        await sql`begin`.execute(holder);
        const pid = await pidOf(holder);
        await sql`select 1 from relative_accounts where relative_id = ${child.relativeId} for update`.execute(
          holder,
        );
        const yes = started(() => press(chatId, `y:${child.studentId}`));
        expect(await waitingOn(pid, 1)).toBe(true);
        const print = started(() =>
          t.post(
            `/api/people/classes/${room}/parent-slips`,
            t.north,
            { language: 'uz', printAgain: [] },
            vice,
          ),
        );
        expect(await waitingOn(pid, 2)).toBe(true);
        await sql`commit`.execute(holder);
        await yes;
        printed = await print;
      });
      expect(printed?.status, JSON.stringify(printed?.body)).toBe(200);
      const account = (await accountOf(child.relativeId)).account_id;
      expect(account).not.toBeNull();
      const [key] = await keysOf(child.studentId);
      expect(key?.account_id).toBe(account);
      later(1);
    });

    it('tells to contact the school for a student who left after the offer, or a locked account', async () => {
      // He left after the bot offered him: the chat holds the offer, the status turned inactive
      // (a student of no class, so that the leaving needs no class row of its own).
      const gone = await parents.student(t.north);
      await parents.members.leaving(t.database.migrator, t.north, gone.studentId, '2026-10-01');
      const chatId = chat();
      const now = t.clock.now();
      await t.database.migrator
        .insertInto('bot_chats')
        .values({
          telegram_user_id: String(chatId),
          step: 'offer',
          language: 'uz',
          branch_id: t.north,
          grade: 2,
          candidates: [gone.studentId],
          offered: [gone.studentId],
          expires_at: new Date(now.getTime() + 30 * MINUTE_MS),
          updated_at: now,
        })
        .execute();
      expect((await press(chatId, `y:${gone.studentId}`)).text).toBe(uz.contactSchool);
      expect(await keysOf(gone.studentId)).toEqual([]);

      const locked = await pupil(room, 'Nazarova', 'Kamola');
      const lockedChat = await offered(['Nazarova', 'Kamola']);
      const { account } = await parents.session(locked.relativeId);
      await t.database.migrator
        .updateTable('accounts')
        .set({
          must_change_password: true,
          password_expires_at: t.clock.now(),
          locked_at: t.clock.now(),
          locked_by: lockerId,
          lock_reason: 'Invented reason',
        })
        .where('id', '=', account.id)
        .execute();
      expect((await press(lockedChat, `y:${locked.studentId}`)).text).toBe(uz.contactSchool);
      expect(await keysOf(locked.studentId)).toEqual([]);
      later(1);
    });
  });

  describe('a chat already linked', () => {
    it('shows "Open the app" and "Change language", and changes the chat\'s language', async () => {
      const room = await classOf(1, 'Duke');
      const child = await pupil(room, 'Aliyeva', 'Madina');
      const { account } = await parents.session(child.relativeId);
      const chatId = chat();
      const signed = await request(t.kit.server)
        .post('/api/auth/sign-in')
        .send({
          login: account.login,
          password: NEW_PASSWORD,
          telegramInitData: signedLaunch({ telegramUserId: chatId, signedAt: t.clock.now() }),
        });
      expect(signed.status, JSON.stringify(signed.body)).toBe(200);

      const menu = await text(chatId, '/start');
      expect(menu.text).toBe(TELEGRAM_TEXTS.uz.start);
      expect(buttons(menu)).toEqual(['', 'cl']);
      expect((await press(chatId, 'cl')).text).toBe(BOT_CHOOSE_LANGUAGE);
      const changed = await press(chatId, 'll:en');
      expect(changed.text).toBe(BOT_SIGN_UP_TEXTS.en.languageChanged);
      const link = await t.database.migrator
        .selectFrom('telegram_links')
        .select(['id', 'language'])
        .where('telegram_user_id', '=', String(chatId))
        .where('ended_at', 'is', null)
        .executeTakeFirstOrThrow();
      expect(link.language).toBe('en');
      const entries = await t.database.migrator
        .selectFrom('audit_log_school')
        .select('action')
        .where('action', '=', 'telegram.language_changed')
        .where('record_id', '=', link.id)
        .execute();
      expect(entries).toHaveLength(1);
    });
  });

  describe('privacy', () => {
    it('logs and audits no typed name, phone or key of the webhook', async () => {
      const room = await classOf(6, 'Rice');
      const child = await pupil(room, 'Zokirov', 'Sherzod');
      const lines: string[] = [];
      Logger.overrideLogger(new ShippingLogger());
      ShippingLogger.sink = (_level, line) => {
        lines.push(line);
      };
      let key: string | undefined;
      const since = t.clock.now();
      try {
        const chatId = chat();
        await atName(chatId, 6);
        await text(chatId, 'Zokirov Sherzod');
        const answer = await press(chatId, `y:${child.studentId}`);
        key =
          new URL(
            answer.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url ?? 'http://x',
          ).searchParams.get('key') ?? '';
        await request(t.kit.server).get(`/portal/telegram/claim?key=${key}&login=x`);
      } finally {
        ShippingLogger.sink = undefined;
      }
      if (key === undefined || key === '') throw new Error('No key was given.');
      const audit = JSON.stringify(
        (
          await sql`select * from audit_log where occurred_at >= ${since}`.execute(
            t.database.migrator,
          )
        ).rows.concat(
          (
            await sql`select * from audit_log_school where occurred_at >= ${since}`.execute(
              t.database.migrator,
            )
          ).rows,
        ),
      );
      for (const secret of ['Zokirov', 'Sherzod', '998901234567', key]) {
        expect(lines.join('\n')).not.toContain(secret);
        expect(audit).not.toContain(secret);
      }
    });
  });
});
