import { copyFile, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../database/migrate.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { MembersKit } from '../../testing/members-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const MIGRATIONS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../../db/migrations',
);
const SEVERAL = '0202_several_chats.sql';
const AT = new Date('2026-11-20T10:00:00+05:00');
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

// Task 11.35 (pull request #423; the plan's migration test, spec review of the code, must-fix 1):
// the rows 0160, 0161 and 0164 wrote (one open link per account, its digests and announcement
// deliveries) stay as they were through 0202 and meet the new rules: the link keeps no language
// of its own (it reads the account's, decision 3), the keys per chat hold on them, and a further
// chat of the same account is let in. Every name and Telegram id is invented.
describe('0202 over the rows of one chat per account', () => {
  let database: TestDatabase;
  let directory: string;
  let accountId: string;
  let linkId: string;
  let digestId: string;
  let announcementId: string;
  let before: unknown[];

  const rows = async (): Promise<unknown[]> =>
    Promise.all(
      ['telegram_links', 'digests', 'announcement_deliveries'].map(
        async (table) =>
          (await sql`select * from ${sql.table(table)} order by id`.execute(database.migrator))
            .rows,
      ),
    );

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
    database = await createTestDatabase({ empty: true });
    directory = await mkdtemp(path.join(tmpdir(), 'sodiq-several-chats-'));
    for (const name of (await readdir(MIGRATIONS)).filter((one) => one.endsWith('.sql'))) {
      if (name < SEVERAL) await copyFile(path.join(MIGRATIONS, name), path.join(directory, name));
    }
    await migrate({ connectionString: database.migrationUrl, directory });

    // A Parent account with one open link, as 11.4 wrote it.
    const branch = await insertBranch(database.migrator, 'North');
    const staff = await database.migrator
      .insertInto('accounts')
      .values({
        login: 's.admin',
        password_hash: '$argon2id$v=19$m=19456,t=2,p=1$invented$invented',
        must_change_password: false,
        created_at: AT,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const members = new MembersKit(database.migrator, staff.id);
    accountId = (
      await database.migrator
        .insertInto('accounts')
        .values({
          login: 'd.karimova',
          password_hash: '$argon2id$v=19$m=19456,t=2,p=1$invented$invented',
          must_change_password: false,
          created_at: AT,
          language: 'ru',
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    const studentId = await members.student(branch);
    const relative = await database.migrator
      .selectFrom('student_relatives')
      .select('relative_id')
      .where('student_id', '=', studentId)
      .executeTakeFirstOrThrow();
    await database.migrator
      .updateTable('relative_accounts')
      .set({ account_id: accountId, switched_on_at: AT })
      .where('relative_id', '=', relative.relative_id)
      .execute();
    linkId = (
      await database.migrator
        .insertInto('telegram_links')
        .values({ account_id: accountId, telegram_user_id: '7300001', linked_at: AT })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    // A delivered digest of that link, as 11.5 wrote it.
    digestId = (
      await database.migrator
        .insertInto('digests')
        .values({
          account_id: accountId,
          digest_date: '2026-11-21',
          telegram_link_id: linkId,
          due_at: AT,
          next_try_at: AT,
          status: 'delivered',
          attempts: 1,
          period_from: AT,
          period_until: AT,
          sent_at: AT,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    // An announcement to the school and its delivery to the account's chat, as 11.7 wrote them.
    announcementId = (
      await database.migrator
        .insertInto('announcements')
        .values({
          branch_id: null,
          kind: 'news',
          title: 'Open doors',
          body: 'Invented text.',
          audience: 'school',
          for_staff: false,
          for_parents: true,
          published_at: AT,
          published_by: staff.id,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    await database.migrator
      .insertInto('announcement_deliveries')
      .values({
        announcement_id: announcementId,
        account_id: accountId,
        telegram_link_id: linkId,
        next_try_at: AT,
      })
      .execute();
    before = await rows();

    await sql
      .raw(await readFile(path.join(MIGRATIONS, SEVERAL), 'utf8'))
      .execute(database.migrator);
  }, 240_000);

  afterAll(async () => {
    await database.destroy();
    await rm(directory, { recursive: true, force: true });
  });

  it('changes no row; the link keeps no language of its own and no first name', async () => {
    const [links, digests, deliveries] = (await rows()) as Record<string, unknown>[][];
    const [linksBefore, digestsBefore, deliveriesBefore] = before as Record<string, unknown>[][];
    expect(links?.map(({ language, first_name, ...rest }) => [language, first_name, rest])).toEqual(
      linksBefore?.map((row) => [null, null, row]),
    );
    expect(digests).toEqual(digestsBefore);
    expect(deliveries).toEqual(deliveriesBefore);
  });

  it('lets a further chat of the same account in, Uzbek until chosen', async () => {
    const further = await database.app
      .insertInto('telegram_links')
      .values({ account_id: accountId, telegram_user_id: '7300002', linked_at: AT })
      .returning(['id', 'language'])
      .executeTakeFirstOrThrow();
    expect(further.language).toBe('uz');
    // A digest of the same account and date for the further chat: the key is per chat now.
    await database.app
      .insertInto('digests')
      .values({
        account_id: accountId,
        digest_date: '2026-11-21',
        telegram_link_id: further.id,
        due_at: AT,
        next_try_at: AT,
      })
      .execute();
    await database.app
      .insertInto('announcement_deliveries')
      .values({
        announcement_id: announcementId,
        account_id: accountId,
        telegram_link_id: further.id,
        next_try_at: AT,
      })
      .execute();
  });

  it('holds the keys per chat on the rows written before', async () => {
    expect(
      await codeOf(
        database.app
          .insertInto('digests')
          .values({
            account_id: accountId,
            digest_date: '2026-11-21',
            telegram_link_id: linkId,
            due_at: AT,
            next_try_at: AT,
          })
          .execute(),
      ),
    ).toMatchObject({ code: UNIQUE_VIOLATION, constraint: 'digests_chat_key' });
    expect(
      await codeOf(
        database.app
          .insertInto('announcement_deliveries')
          .values({
            announcement_id: announcementId,
            account_id: accountId,
            telegram_link_id: linkId,
            next_try_at: AT,
          })
          .execute(),
      ),
    ).toMatchObject({ code: UNIQUE_VIOLATION, constraint: 'announcement_deliveries_chat_key' });
    expect(digestId).toBeTruthy();
  });

  it('counts the link written before among the five', async () => {
    // The link of before and the further chat of the test above: three more make five.
    for (const chat of ['7300003', '7300004', '7300005']) {
      await database.app
        .insertInto('telegram_links')
        .values({ account_id: accountId, telegram_user_id: chat, linked_at: AT })
        .execute();
    }
    expect(
      await codeOf(
        database.app
          .insertInto('telegram_links')
          .values({ account_id: accountId, telegram_user_id: '7300006', linked_at: AT })
          .execute(),
      ),
    ).toMatchObject({ code: CHECK_VIOLATION, constraint: 'telegram_links_five' });
  });
});
