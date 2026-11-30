import { studentNameKey } from '@sodiq/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SystemClock } from '../../clock/system-clock.js';
import type { Database } from '../../database/database.js';
import { MOMENT_SETTING, Transactions } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { linkRelative } from '../../testing/relatives-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const INSUFFICIENT_PRIVILEGE = '42501';
const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';

const HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g';
const MOMENT = new Date('2026-11-30T09:00:00+05:00');

// Task 11.31 (pull request #419): logins are never reused, held by the database
// (db/migrations/0195). `edge/people-roles-accounts`, the attempt limit: "Logins are generated
// … and never reused … the old login stays retired and is never given again". Plan decision 4:
// the ledger `given_logins`; the function `rename_parent_login` is the only way a login changes.
// All names are invented.
describe('retired logins in the database', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let admin: string;
  let branch: string;

  async function account(login: string): Promise<string> {
    return (
      await database.migrator
        .insertInto('accounts')
        .values({
          login,
          password_hash: HASH,
          must_change_password: true,
          password_expires_at: new Date(MOMENT.getTime() + 30 * 86_400_000),
          created_at: MOMENT,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  }

  let count = 0;

  /** A Parent account: an account linked to a relative of an active student. */
  async function parentAccount(login: string): Promise<string> {
    const id = await account(login);
    count += 1;
    const relative = await database.migrator.transaction().execute(async (transaction) => {
      const student = (
        await transaction
          .insertInto('students')
          .values({
            branch_id: branch,
            uid: String(2611300 + count),
            first_name: 'Nodira',
            last_name: 'Qodirova',
            name_key: studentNameKey('Qodirova', 'Nodira'),
            sex: 'female',
            birth_date: '2014-03-02',
            grade: 7,
            starts_on: '2026-09-02',
            created_by: admin,
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
      await transaction
        .insertInto('student_uids')
        .values({
          uid: String(2611300 + count),
          student_id: student,
          branch_id: branch,
          held_from: MOMENT,
        })
        .execute();
      await transaction
        .insertInto('student_contracts')
        .values({
          student_id: student,
          branch_id: branch,
          number: `RL-${String(count)}`,
          signed_on: '2026-08-20',
        })
        .execute();
      await transaction
        .insertInto('student_statuses')
        .values({
          student_id: student,
          branch_id: branch,
          status: 'active',
          valid_from: '2026-09-02',
          cause: 'start',
        })
        .execute();
      await transaction
        .insertInto('student_accounts')
        .values({ student_id: student, branch_id: branch, created_at: MOMENT })
        .execute();
      return linkRelative(transaction, student, branch, MOMENT, {
        fullName: 'Valiyev Botir Ali oʻgʻli',
      });
    });
    await database.migrator
      .updateTable('relative_accounts')
      .set({ account_id: id, switched_on_at: MOMENT })
      .where('relative_id', '=', relative)
      .execute();
    return id;
  }

  /** The rename as the application calls it, in a transaction with its moment. */
  const rename = (accountId: string, login: string) =>
    transactions.run(
      [],
      async (transaction) =>
        (
          await sql<{ old: string }>`
          select rename_parent_login(${accountId}::uuid, ${login}, ${admin}::uuid) as old
        `.execute(transaction)
        ).rows[0]?.old,
    );

  const loginOf = async (id: string) =>
    (
      await database.migrator
        .selectFrom('accounts')
        .select('login')
        .where('id', '=', id)
        .executeTakeFirstOrThrow()
    ).login;

  beforeAll(async () => {
    database = await createTestDatabase();
    transactions = new Transactions(database.app, new SystemClock());
    admin = await account('s.admin');
    branch = await insertBranch(database.migrator, 'North');
  }, 120_000);

  afterAll(async () => {
    await database.destroy();
  });

  it('keeps every login given in the ledger, the ones before the migration too', async () => {
    const id = await account('n.ledger');
    const rows = await database.migrator
      .selectFrom('given_logins')
      .selectAll()
      .where('login', 'in', ['s.admin', 'n.ledger'])
      .orderBy('login')
      .execute();
    expect(rows.map((row) => [row.login, row.account_id])).toEqual([
      ['n.ledger', id],
      ['s.admin', admin],
    ]);
  });

  it('renames a Parent account and retires its old login, with the moment and the actor', async () => {
    const id = await parentAccount('b.ogli');
    expect(await rename(id, 'b.valiyev')).toBe('b.ogli');
    expect(await loginOf(id)).toBe('b.valiyev');
    const retired = await database.migrator
      .selectFrom('retired_logins')
      .selectAll()
      .where('login', '=', 'b.ogli')
      .executeTakeFirstOrThrow();
    expect(retired).toMatchObject({ account_id: id, retired_by: admin });
    expect(retired.retired_at).toBeInstanceOf(Date);
    const given = await database.migrator
      .selectFrom('given_logins')
      .select('login')
      .where('account_id', '=', id)
      .orderBy('login')
      .execute();
    expect(given.map((row) => row.login)).toEqual(['b.ogli', 'b.valiyev']);
  });

  it('refuses to rename a staff account', async () => {
    const id = await account('k.staff');
    await expect(rename(id, 'k.other')).rejects.toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'parent_login_not_parent',
    });
    expect(await loginOf(id)).toBe('k.staff');
  });

  it('refuses an account created with a retired login, and with one in use', async () => {
    const id = await parentAccount('d.ogli');
    await rename(id, 'd.rahimov');
    await expect(account('d.ogli')).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
      constraint: 'given_logins_pkey',
    });
    await expect(account('d.rahimov')).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
      constraint: 'accounts_login_key',
    });
  });

  it('refuses a rename to a login retired by another Parent account', async () => {
    const first = await parentAccount('m.ogli');
    await rename(first, 'm.saidov');
    const second = await parentAccount('m.qizi');
    // `m.ogli` is in no account: only the ledger refuses it.
    await expect(rename(second, 'm.ogli')).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
      constraint: 'given_logins_pkey',
    });
    expect(await loginOf(second)).toBe('m.qizi');
  });

  it('keeps both earlier logins retired when an account is renamed again', async () => {
    const id = await parentAccount('a.ogli');
    await rename(id, 'a.karimov');
    await rename(id, 'a.karimova');
    const retired = await database.migrator
      .selectFrom('retired_logins')
      .select('login')
      .where('account_id', '=', id)
      .orderBy('login')
      .execute();
    expect(retired.map((row) => row.login)).toEqual(['a.karimov', 'a.ogli']);
  });

  it('gives the application no way to write a login or the ledger but the function', async () => {
    const id = await parentAccount('z.ogli');
    await rename(id, 'z.yusupov');
    const refused = (work: Parameters<Transactions['run']>[1]) =>
      expect(transactions.run([], work)).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    await refused((transaction) =>
      transaction.updateTable('accounts').set({ login: 'z.free' }).where('id', '=', id).execute(),
    );
    await refused((transaction) =>
      transaction
        .insertInto('retired_logins')
        .values({ login: 'z.yusupov', account_id: id, retired_at: MOMENT, retired_by: admin })
        .execute(),
    );
    await refused((transaction) =>
      transaction.updateTable('retired_logins').set({ retired_at: MOMENT }).execute(),
    );
    await refused((transaction) =>
      transaction.deleteFrom('retired_logins').where('login', '=', 'z.ogli').execute(),
    );
    await refused((transaction) =>
      transaction
        .insertInto('given_logins')
        .values({ login: 'z.extra', account_id: id, given_at: MOMENT })
        .execute(),
    );
    await refused((transaction) =>
      transaction.updateTable('given_logins').set({ given_at: MOMENT }).execute(),
    );
    await refused((transaction) =>
      transaction.deleteFrom('given_logins').where('login', '=', 'z.ogli').execute(),
    );
    await refused((transaction) => transaction.deleteFrom('login_notices').execute());
  });

  it('refuses the old login to an insert made while its rename is not committed yet', async () => {
    const id = await parentAccount('h.ogli');
    // The held side: the rename of `h.ogli` to `h.tursunov`, not committed.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let heldPid = 0;
    let renamed: () => void = () => undefined;
    const done = new Promise<void>((resolve) => {
      renamed = resolve;
    });
    const held = database.app.transaction().execute(async (transaction) => {
      await sql`select set_config(${MOMENT_SETTING}, ${MOMENT.toISOString()}, true)`.execute(
        transaction,
      );
      heldPid =
        (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)).rows[0]
          ?.pid ?? 0;
      await sql`select rename_parent_login(${id}::uuid, ${'h.tursunov'}, ${admin}::uuid)`.execute(
        transaction,
      );
      renamed();
      await released;
    });
    await done;
    // The other side: an account with the old login, which waits on `accounts_login_key`.
    // Its failure is caught at once: it comes while the test awaits the held side.
    const insert = new Promise<unknown>((resolve) => {
      account('h.ogli').then(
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
    expect(await insert).toMatchObject({
      code: UNIQUE_VIOLATION,
      constraint: 'given_logins_pkey',
    });
    expect(await loginOf(id)).toBe('h.tursunov');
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
