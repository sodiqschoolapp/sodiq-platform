import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../../database/transactions.js';
import { insertBranch } from '../../../testing/branch-filter-sql.js';
import { FixedClock } from '../../../testing/fixed-clock.js';
import { MembersKit } from '../../../testing/members-kit.js';
import { createTestDatabase, type TestDatabase } from '../../../testing/test-database.js';

const INSUFFICIENT_PRIVILEGE = '42501';
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const AT = new Date('2026-12-01T10:00:00+05:00');
const LATER = new Date(AT.getTime() + 15 * 60 * 1000);

// Task 11.36 (pull request #424): the tables of the bot's sign-up, db/migrations/0203. The
// conversation of a chat and its searches are school-wide (decision 2, Look first); the one-time
// keys and the notices carry the student's branch and the row filter (review correction 2); only
// a key's hash is kept, for 15 minutes; nothing is deleted. Every id and phone is invented.
describe('the tables of the bot sign-up', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let members: MembersKit;
  let north: string;
  let south: string;
  let accountId: string;
  let chat = 9_100_000;
  let keys = 0;

  const nextChat = (): string => {
    chat += 1;
    return String(chat);
  };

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

  /** A student of the branch and the relative the kit links. */
  async function student(branch: string): Promise<{ studentId: string; relativeId: string }> {
    const studentId = await members.student(branch);
    const link = await database.migrator
      .selectFrom('student_relatives')
      .select('relative_id')
      .where('student_id', '=', studentId)
      .executeTakeFirstOrThrow();
    return { studentId, relativeId: link.relative_id };
  }

  const hashOf = (key: string): Buffer => createHash('sha256').update(key).digest();

  const keyRow = (
    branch: string,
    one: { studentId: string; relativeId: string },
    values: { createdAt?: Date; expiresAt?: Date; hash?: Buffer } = {},
  ) => {
    keys += 1;
    const createdAt = values.createdAt ?? AT;
    return {
      branch_id: branch,
      key_hash: values.hash ?? hashOf(`invented-key-${String(keys)}`),
      telegram_user_id: nextChat(),
      account_id: accountId,
      relative_id: one.relativeId,
      student_id: one.studentId,
      created_at: createdAt,
      expires_at: values.expiresAt ?? new Date(createdAt.getTime() + 15 * 60 * 1000),
    };
  };

  const inBranch = <T>(branch: string, work: (transaction: Transaction) => Promise<T>) =>
    transactions.run([branch], work);

  beforeAll(async () => {
    database = await createTestDatabase();
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
    accountId = (
      await database.migrator
        .insertInto('accounts')
        .values({
          login: 'b.bot',
          password_hash: '$argon2id$v=19$m=19456,t=2,p=1$invented$invented',
          must_change_password: false,
          created_at: AT,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    members = new MembersKit(database.migrator, accountId);
    transactions = new Transactions(database.app, new FixedClock(AT));
  });

  afterAll(async () => {
    await database.destroy();
  });

  describe('bot_chats and bot_name_searches', () => {
    it('keep a conversation and its searches, the phone and its moment together', async () => {
      const id = nextChat();
      await database.app
        .insertInto('bot_chats')
        .values({ telegram_user_id: id, step: 'language', expires_at: AT, updated_at: AT })
        .execute();
      await database.app
        .updateTable('bot_chats')
        .set({ step: 'notice', phone: '+998901234567', phone_at: AT, language: 'ru' })
        .where('telegram_user_id', '=', id)
        .execute();
      await database.app
        .insertInto('bot_name_searches')
        .values({ telegram_user_id: id, searched_at: AT })
        .execute();
      expect(
        await codeOf(
          database.app
            .updateTable('bot_chats')
            .set({ phone: null })
            .where('telegram_user_id', '=', id)
            .execute(),
        ),
      ).toMatchObject({ code: CHECK_VIOLATION });
      expect(
        await codeOf(
          database.app
            .updateTable('bot_chats')
            .set({ step: 'somewhere' })
            .where('telegram_user_id', '=', id)
            .execute(),
        ),
      ).toMatchObject({ code: CHECK_VIOLATION });
      expect(
        await codeOf(
          database.app
            .updateTable('bot_chats')
            .set({
              offered: [
                '00000000-0000-7000-8000-000000000001',
                '00000000-0000-7000-8000-000000000002',
                '00000000-0000-7000-8000-000000000003',
                '00000000-0000-7000-8000-000000000004',
              ],
            })
            .where('telegram_user_id', '=', id)
            .execute(),
        ),
      ).toMatchObject({ code: CHECK_VIOLATION });
    });

    it('are never deleted by the application', async () => {
      for (const table of ['bot_chats', 'bot_name_searches'] as const) {
        expect(
          await codeOf(sql`delete from ${sql.table(table)}`.execute(database.app)),
        ).toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
      }
    });
  });

  describe('bot_claim_keys', () => {
    it('keep a key of 15 minutes, used before its end, unique by hash', async () => {
      const one = await student(north);
      const hash = hashOf('invented-unique');
      await inBranch(north, (transaction) =>
        transaction
          .insertInto('bot_claim_keys')
          .values(keyRow(north, one, { hash }))
          .execute(),
      );
      expect(
        await codeOf(
          inBranch(north, (transaction) =>
            transaction
              .insertInto('bot_claim_keys')
              .values(keyRow(north, one, { hash }))
              .execute(),
          ),
        ),
      ).toMatchObject({ code: UNIQUE_VIOLATION, constraint: 'bot_claim_keys_hash_key' });
      expect(
        await codeOf(
          inBranch(north, (transaction) =>
            transaction
              .insertInto('bot_claim_keys')
              .values(keyRow(north, one, { expiresAt: new Date(LATER.getTime() + 1) }))
              .execute(),
          ),
        ),
      ).toMatchObject({ code: CHECK_VIOLATION });
      // Used at its end, or logged as expired before it, is refused.
      expect(
        await codeOf(
          inBranch(north, (transaction) =>
            transaction
              .updateTable('bot_claim_keys')
              .set({ used_at: LATER })
              .where('key_hash', '=', hash)
              .execute(),
          ),
        ),
      ).toMatchObject({ code: CHECK_VIOLATION });
      expect(
        await codeOf(
          inBranch(north, (transaction) =>
            transaction
              .updateTable('bot_claim_keys')
              .set({ expired_logged_at: AT })
              .where('key_hash', '=', hash)
              .execute(),
          ),
        ),
      ).toMatchObject({ code: CHECK_VIOLATION });
      expect(await codeOf(sql`delete from bot_claim_keys`.execute(database.app))).toMatchObject({
        code: INSUFFICIENT_PRIVILEGE,
      });
    });

    it('show a key to its branch only, and give its branch by the hash alone', async () => {
      const one = await student(south);
      const hash = hashOf('invented-south');
      await inBranch(south, (transaction) =>
        transaction
          .insertInto('bot_claim_keys')
          .values(keyRow(south, one, { hash }))
          .execute(),
      );
      const seen = (branch: string) =>
        inBranch(branch, (transaction) =>
          transaction
            .selectFrom('bot_claim_keys')
            .select('id')
            .where('key_hash', '=', hash)
            .execute(),
        );
      expect(await seen(north)).toEqual([]);
      expect(await seen(south)).toHaveLength(1);
      const branchOf = async (key: Buffer) =>
        (
          await sql<{
            branch: string | null;
          }>`select bot_claim_key_branch(${key}) as branch`.execute(database.app)
        ).rows[0]?.branch;
      expect(await branchOf(hash)).toBe(south);
      expect(await branchOf(hashOf('invented-unknown'))).toBeNull();
      // A key written for another branch is refused by the filter.
      expect(
        await codeOf(
          inBranch(north, (transaction) =>
            transaction.insertInto('bot_claim_keys').values(keyRow(south, one)).execute(),
          ),
        ),
      ).toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    });
  });

  describe('bot_claim_notices', () => {
    it('hold one notice per student and day, in its branch', async () => {
      const one = await student(north);
      const row = { branch_id: north, student_id: one.studentId, day: '2026-12-01', told_at: AT };
      await inBranch(north, (transaction) =>
        transaction.insertInto('bot_claim_notices').values(row).execute(),
      );
      expect(
        await codeOf(
          inBranch(north, (transaction) =>
            transaction.insertInto('bot_claim_notices').values(row).execute(),
          ),
        ),
      ).toMatchObject({ code: UNIQUE_VIOLATION });
      expect(
        await inBranch(south, (transaction) =>
          transaction.selectFrom('bot_claim_notices').select('day').execute(),
        ),
      ).toEqual([]);
    });
  });

  it('writes the shared phone of a link with the link only, never changed after', async () => {
    expect(
      await codeOf(
        sql`update telegram_links set phone = '+998900000000' where false`.execute(database.app),
      ),
    ).toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    const checks = await sql<{ name: string }>`
      select conname as name from pg_constraint where conname = 'telegram_links_phone_check'
    `.execute(database.migrator);
    expect(checks.rows).toHaveLength(1);
  });
});
