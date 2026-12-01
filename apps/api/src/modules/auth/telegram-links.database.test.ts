import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../database/database.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { MembersKit } from '../../testing/members-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const INSUFFICIENT_PRIVILEGE = '42501';
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const AT = new Date('2026-11-07T10:00:00+05:00');

// Task 11.4 (pull request #298): the Telegram chat links of db/migrations/0160; task 11.35
// (pull request #423, 0202): "up to five chats, and one chat to one account" (`10`, Telegram) is
// held by the database; a
// link belongs to a Parent account only; the application may end a link, never delete or move
// one. Every name and Telegram id is invented.
describe('Telegram links in the database', () => {
  let database: TestDatabase;
  let count = 0;
  let chat = 7_400_000;
  let members: MembersKit;
  let branch: string;

  const nextChat = (): string => {
    chat += 1;
    return String(chat);
  };

  async function account(): Promise<string> {
    count += 1;
    const row = await database.migrator
      .insertInto('accounts')
      .values({
        login: `t.link${String(count)
          .padStart(3, '0')
          .replace(/\d/g, (d) => 'abcdefghij'.charAt(Number(d)))}`,
        password_hash: '$argon2id$v=19$m=19456,t=2,p=1$invented$invented',
        must_change_password: false,
        created_at: AT,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  /** A Parent account: the account of the relative of a student (`relative_accounts`, 0158). */
  async function parentAccount(): Promise<string> {
    const accountId = await account();
    const studentId = await members.student(branch);
    const link = await database.migrator
      .selectFrom('student_relatives')
      .select('relative_id')
      .where('student_id', '=', studentId)
      .executeTakeFirstOrThrow();
    await database.migrator
      .updateTable('relative_accounts')
      .set({ account_id: accountId, switched_on_at: AT })
      .where('relative_id', '=', link.relative_id)
      .execute();
    return accountId;
  }

  const insertLink = (accountId: string, telegramUserId: string) =>
    database.app
      .insertInto('telegram_links')
      .values({ account_id: accountId, telegram_user_id: telegramUserId, linked_at: AT })
      .returning('id')
      .executeTakeFirstOrThrow();

  const codeOf = async (
    work: Promise<unknown>,
  ): Promise<{ code?: string; constraint?: string }> => {
    try {
      await work;
    } catch (error) {
      return error as { code?: string; constraint?: string };
    }
    return {};
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    branch = await insertBranch(database.migrator, 'North');
    members = new MembersKit(database.migrator, await account());
  });

  afterAll(async () => {
    await database.destroy();
  });

  // Task 11.35 (plan of #423, decisions 1 and 13, Look first): the requirement changed from
  // one open link per account to five (`10`, Telegram: "One account may be linked to up to five
  // chats"), so the test of one link per account became the test of five.
  it('holds at most five open links per account', async () => {
    const parent = await parentAccount();
    for (let i = 0; i < 5; i += 1) {
      await insertLink(parent, nextChat());
    }
    expect(await codeOf(insertLink(parent, nextChat()))).toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'telegram_links_five',
    });
  });

  it('does not count an ended link among the five', async () => {
    const parent = await parentAccount();
    const links = [];
    for (let i = 0; i < 5; i += 1) {
      links.push(await insertLink(parent, nextChat()));
    }
    await database.app
      .updateTable('telegram_links')
      .set({ ended_at: AT, end_reason: 'unlinked' })
      .where('id', '=', links[0]?.id ?? '')
      .execute();
    await insertLink(parent, nextChat());
  });

  it('refuses an ended link set open again', async () => {
    const link = await insertLink(await parentAccount(), nextChat());
    await database.app
      .updateTable('telegram_links')
      .set({ ended_at: AT, end_reason: 'unlinked' })
      .where('id', '=', link.id)
      .execute();
    expect(
      await codeOf(
        database.app
          .updateTable('telegram_links')
          .set({ ended_at: null, end_reason: null })
          .where('id', '=', link.id)
          .execute(),
      ),
    ).toMatchObject({ code: CHECK_VIOLATION, constraint: 'telegram_link_ended' });
  });

  it('writes a new link in Uzbek until its language is chosen, and takes only the three', async () => {
    const link = await insertLink(await parentAccount(), nextChat());
    const row = await database.app
      .selectFrom('telegram_links')
      .select(['language', 'first_name'])
      .where('id', '=', link.id)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ language: 'uz', first_name: null });
    await database.app
      .updateTable('telegram_links')
      .set({ language: 'ru', first_name: 'Dilnoza' })
      .where('id', '=', link.id)
      .execute();
    expect(
      await codeOf(
        database.app
          .updateTable('telegram_links')
          .set({ language: 'de' })
          .where('id', '=', link.id)
          .execute(),
      ),
    ).toMatchObject({ code: CHECK_VIOLATION, constraint: 'telegram_links_language_check' });
    expect(
      await codeOf(
        database.app
          .updateTable('telegram_links')
          .set({ first_name: '' })
          .where('id', '=', link.id)
          .execute(),
      ),
    ).toMatchObject({ code: CHECK_VIOLATION, constraint: 'telegram_links_first_name_check' });
  });

  it('counts a fifth link written at the same moment: the second waits on the account and is refused', async () => {
    const parent = await parentAccount();
    for (let i = 0; i < 4; i += 1) {
      await insertLink(parent, nextChat());
    }
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let heldPid = 0;
    let inserted: () => void = () => undefined;
    const done = new Promise<void>((resolve) => {
      inserted = resolve;
    });
    // The held side: the fifth link, not committed.
    const held = database.app.transaction().execute(async (transaction) => {
      heldPid =
        (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)).rows[0]
          ?.pid ?? 0;
      await transaction
        .insertInto('telegram_links')
        .values({ account_id: parent, telegram_user_id: nextChat(), linked_at: AT })
        .execute();
      inserted();
      await released;
    });
    await done;
    // The other side: a sixth chat, which waits on the account's row and then counts five.
    const sixth = new Promise<unknown>((resolve) => {
      insertLink(parent, nextChat()).then(
        () => {
          resolve(undefined);
        },
        (error: unknown) => {
          resolve(error);
        },
      );
    });
    expect(await waitsOn(database.migrator, heldPid)).toBe(true);
    release();
    await held;
    expect(await sixth).toMatchObject({ code: CHECK_VIOLATION, constraint: 'telegram_links_five' });
  });

  it('holds one open link per chat', async () => {
    const shared = nextChat();
    await insertLink(await parentAccount(), shared);
    expect(await codeOf(insertLink(await parentAccount(), shared))).toMatchObject({
      code: UNIQUE_VIOLATION,
      constraint: 'telegram_links_open_chat_key',
    });
  });

  it('lets a new link in once the old one ended, for the account and for the chat', async () => {
    const parent = await parentAccount();
    const shared = nextChat();
    const first = await insertLink(parent, shared);
    await database.app
      .updateTable('telegram_links')
      .set({ ended_at: AT, end_reason: 'moved' })
      .where('id', '=', first.id)
      .execute();
    await insertLink(parent, shared);
  });

  it('refuses a link of a staff account', async () => {
    expect(await codeOf(insertLink(await account(), nextChat()))).toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'telegram_link_not_parent',
    });
  });

  it('refuses an end without its reason, and an end reason the list does not hold', async () => {
    const link = await insertLink(await parentAccount(), nextChat());
    expect(
      await codeOf(
        database.app
          .updateTable('telegram_links')
          .set({ ended_at: AT })
          .where('id', '=', link.id)
          .execute(),
      ),
    ).toMatchObject({ code: CHECK_VIOLATION });
    expect(
      await codeOf(
        database.app
          .updateTable('telegram_links')
          .set({ ended_at: AT, end_reason: 'forgotten' })
          .where('id', '=', link.id)
          .execute(),
      ),
    ).toMatchObject({ code: CHECK_VIOLATION });
  });

  it('lets the application neither delete a link nor move it to another account or chat', async () => {
    const link = await insertLink(await parentAccount(), nextChat());
    const other = await parentAccount();
    for (const work of [
      () => database.app.deleteFrom('telegram_links').where('id', '=', link.id).execute(),
      () =>
        database.app
          .updateTable('telegram_links')
          .set({ account_id: other })
          .where('id', '=', link.id)
          .execute(),
      () =>
        database.app
          .updateTable('telegram_links')
          .set({ telegram_user_id: nextChat() })
          .where('id', '=', link.id)
          .execute(),
      () =>
        database.app
          .updateTable('telegram_links')
          .set({ linked_at: AT })
          .where('id', '=', link.id)
          .execute(),
    ]) {
      expect(await codeOf(work())).toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    }
  });

  it('takes the new end reason of a session, and no other', async () => {
    const parent = await parentAccount();
    const session = await database.migrator
      .insertInto('sessions')
      .values({ account_id: parent, token_hash: 'a'.repeat(64), created_at: AT, last_used_at: AT })
      .returning('id')
      .executeTakeFirstOrThrow();
    await database.app
      .updateTable('sessions')
      .set({ ended_at: AT, end_reason: 'telegram_unlinked' })
      .where('id', '=', session.id)
      .execute();
    expect(
      await codeOf(
        database.migrator
          .updateTable('sessions')
          .set({ end_reason: 'telegram_gone' })
          .where('id', '=', session.id)
          .execute(),
      ),
    ).toMatchObject({ code: CHECK_VIOLATION, constraint: 'sessions_end_reason_check' });
  });
});

/** Whether a backend of this test database waits on the held one (up to 5 s). */
async function waitsOn(connection: Database, pid: number): Promise<boolean> {
  for (let i = 0; i < 200; i += 1) {
    const blocked = await sql<{ n: number }>`
      select count(*)::int as n from pg_stat_activity
      where datname = current_database() and ${pid}::int = any(pg_blocking_pids(pid))
    `.execute(connection);
    if ((blocked.rows[0]?.n ?? 0) > 0) return true;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return false;
}
