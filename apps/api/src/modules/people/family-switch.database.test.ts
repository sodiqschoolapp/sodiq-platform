import { studentNameKey } from '@sodiq/shared';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { SystemClock } from '../../clock/system-clock.js';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { linkRelative } from '../../testing/relatives-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const INSUFFICIENT_PRIVILEGE = '42501';
const UNIQUE_VIOLATION = '23505';

const HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g';
const MOMENT = new Date('2026-11-06T09:00:00+05:00');
/** The moment of the switch, and the microsecond before it. */
const SWITCHED = '2026-11-20T09:00:00.000000+05:00';
const BEFORE = '2026-11-20T08:59:59.999999+05:00';

// The switch to family accounts in the database (db/migrations/0201; task 11.34, pull request
// #422). From the stored moment of the switch, only the links where the relative is the main
// contact count (plan decision 1); `parent_account_blocked` and `portal_children` keep one rule
// (an account is blocked exactly when it has no child), and the preview lists exactly the
// accounts the switch blocks (spec review of the plan, must-fix 3). All names are invented.
describe('family accounts in the database', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let north: string;
  let south: string;
  let admin: string;
  let count = 0;

  const inBranch = <T>(branch: string, work: (transaction: Transaction) => Promise<T>) =>
    transactions.run([branch], work);

  async function newAccount(): Promise<string> {
    count += 1;
    return (
      await database.migrator
        .insertInto('accounts')
        .values({
          login: `p.oila${String(count)}`,
          password_hash: HASH,
          must_change_password: false,
          password_changed_at: MOMENT,
          created_at: MOMENT,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  }

  async function writeStudent(transaction: Transaction, branch: string): Promise<string> {
    count += 1;
    const found = await sql<{ id: string }>`select uuidv7() as id`.execute(transaction);
    const id = found.rows[0]?.id ?? '';
    const uid = String(2607700 + count);
    await transaction
      .insertInto('students')
      .values({
        id,
        branch_id: branch,
        uid,
        first_name: 'Madina',
        last_name: 'Sobirova',
        name_key: studentNameKey('Sobirova', 'Madina'),
        sex: 'female',
        birth_date: '2014-03-02',
        grade: 7,
        starts_on: '2026-09-02',
        created_by: admin,
      })
      .execute();
    await transaction
      .insertInto('student_uids')
      .values({ uid, student_id: id, branch_id: branch, held_from: MOMENT })
      .execute();
    await transaction
      .insertInto('student_contracts')
      .values({ student_id: id, branch_id: branch, number: `FA-${uid}`, signed_on: '2026-08-20' })
      .execute();
    await transaction
      .insertInto('student_statuses')
      .values({
        student_id: id,
        branch_id: branch,
        status: 'active',
        valid_from: '2026-09-02',
        cause: 'start',
      })
      .execute();
    await transaction
      .insertInto('student_accounts')
      .values({ student_id: id, branch_id: branch, created_at: MOMENT })
      .execute();
    return id;
  }

  /** A student of the branch with its main relative, and the relative's account. */
  async function family(branch: string) {
    const { student, relative } = await inBranch(branch, async (transaction) => {
      const student = await writeStudent(transaction, branch);
      const relative = await linkRelative(transaction, student, branch, MOMENT, {
        fullName: 'Gulnora Sobirova',
      });
      return { student, relative };
    });
    const account = await newAccount();
    await inBranch(branch, (transaction) =>
      transaction
        .updateTable('relative_accounts')
        .set({ account_id: account, switched_on_at: MOMENT })
        .where('relative_id', '=', relative)
        .execute(),
    );
    return { student, relative, account };
  }

  /** A second relative of a student, not the main contact, with its account; every switch on. */
  async function recordOnly(branch: string, student: string) {
    const relative = await inBranch(branch, (transaction) =>
      linkRelative(transaction, student, branch, MOMENT, {
        fullName: 'Rustam Sobirov',
        mainContact: false,
      }),
    );
    const account = await newAccount();
    await inBranch(branch, (transaction) =>
      transaction
        .updateTable('relative_accounts')
        .set({ account_id: account, switched_on_at: MOMENT })
        .where('relative_id', '=', relative)
        .execute(),
    );
    return { relative, account };
  }

  /** A further link of an existing relative to a student, as a record (not the main contact). */
  const linkAlso = (branch: string, student: string, relative: string, portalAccess = true) =>
    inBranch(branch, (transaction) =>
      transaction
        .insertInto('student_relatives')
        .values({
          student_id: student,
          branch_id: branch,
          relative_id: relative,
          relationship: 'father',
          main_contact: false,
          portal_access: portalAccess,
          linked_at: MOMENT,
        })
        .execute(),
    );

  const switchAt = (moment: string) =>
    sql`insert into family_accounts_switch (switched_at, switched_by) values (${moment}::timestamptz, ${admin}::uuid)`.execute(
      database.migrator,
    );

  const blocked = async (account: string, at: string) =>
    (
      await sql<{
        blocked: boolean;
      }>`select parent_account_blocked(${account}::uuid, ${at}::timestamptz) as blocked`.execute(
        database.app,
      )
    ).rows[0]?.blocked;

  const childrenOf = async (account: string, at: string) =>
    (
      await sql<{
        student_id: string;
      }>`select student_id from portal_children(${account}::uuid, ${at}::timestamptz) order by student_id`.execute(
        database.app,
      )
    ).rows.map((row) => row.student_id);

  const digestOf = async (account: string, at: string) =>
    (
      await sql<{
        student_id: string;
      }>`select student_id from digest_children(${account}::uuid, ${at}::timestamptz) order by student_id`.execute(
        database.app,
      )
    ).rows.map((row) => row.student_id);

  const previewed = async (at: string) =>
    (
      await sql<{
        account_id: string;
        open_chats: number;
      }>`select account_id, open_chats from family_switch_accounts(${at}::timestamptz)`.execute(
        database.app,
      )
    ).rows.map((row) => row.account_id);

  beforeAll(async () => {
    database = await createTestDatabase();
    transactions = new Transactions(database.app, new SystemClock());
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
    admin = await newAccount();
  });

  afterEach(async () => {
    await database.migrator.deleteFrom('family_accounts_switch').execute();
  });

  afterAll(async () => {
    await database.destroy();
  });

  it('counts a link that is not the main one until the switch, and not from its moment', async () => {
    const mother = await family(north);
    const father = await recordOnly(north, mother.student);
    await switchAt(SWITCHED);
    // Every other value lets the father in: portal access and receives notices on, active.
    for (const at of [BEFORE]) {
      expect(await childrenOf(father.account, at)).toEqual([mother.student]);
      expect(await digestOf(father.account, at)).toEqual([mother.student]);
      expect(await blocked(father.account, at)).toBe(false);
    }
    // At the moment of the switch itself.
    expect(await childrenOf(father.account, SWITCHED)).toEqual([]);
    expect(await digestOf(father.account, SWITCHED)).toEqual([]);
    expect(await blocked(father.account, SWITCHED)).toBe(true);
    // The main contact keeps the child on both sides.
    for (const at of [BEFORE, SWITCHED]) {
      expect(await childrenOf(mother.account, at)).toEqual([mother.student]);
      expect(await blocked(mother.account, at)).toBe(false);
    }
  });

  it('keeps an account blocked exactly when it has no child, on both sides of the switch', async () => {
    const one = await family(north);
    const other = await family(south);
    const father = await recordOnly(north, one.student);
    await linkAlso(south, other.student, father.relative, false);
    await switchAt(SWITCHED);
    for (const account of [one.account, other.account, father.account]) {
      for (const at of [BEFORE, SWITCHED]) {
        expect(await blocked(account, at), `${account} at ${at}`).toBe(
          (await childrenOf(account, at)).length === 0,
        );
      }
    }
  });

  it('lists in the preview exactly the accounts the switch blocks', async () => {
    // A: main contact of one child with portal access off, a record of another with it on.
    const first = await family(north);
    const second = await family(north);
    await inBranch(north, (transaction) =>
      transaction
        .updateTable('student_relatives')
        .set({ portal_access: false })
        .where('relative_id', '=', first.relative)
        .where('student_id', '=', first.student)
        .execute(),
    );
    await linkAlso(north, second.student, first.relative, true);
    // B: a record only, with every switch on.
    const father = await recordOnly(north, second.student);
    // Exactly: of this test's accounts, the two the switch blocks and no other.
    const own = new Set([first.account, second.account, father.account]);
    const before = (await previewed(BEFORE)).filter((one) => own.has(one));
    expect(before.sort()).toEqual([first.account, father.account].sort());
    // Each listed account is one the switch blocks and that signs in before it.
    await switchAt(SWITCHED);
    for (const account of [first.account, father.account]) {
      expect(await blocked(account, BEFORE)).toBe(false);
      expect(await blocked(account, SWITCHED)).toBe(true);
    }
    expect(await blocked(second.account, SWITCHED)).toBe(false);
  });

  it('lists the students with relatives and no main contact', async () => {
    const lone = await family(south);
    await database.migrator.transaction().execute(async (transaction) => {
      await sql`alter table student_relatives disable trigger student_relatives_guard`.execute(
        transaction,
      );
      await transaction
        .updateTable('student_relatives')
        .set({ main_contact: false })
        .where('student_id', '=', lone.student)
        .execute();
      await sql`alter table student_relatives enable trigger student_relatives_guard`.execute(
        transaction,
      );
    });
    const found = await sql<{
      first_name: string;
      branch_name: string;
    }>`select first_name, branch_name from family_switch_no_main(${SWITCHED}::timestamptz)`.execute(
      database.app,
    );
    expect(found.rows).toEqual([{ first_name: 'Madina', branch_name: 'South' }]);
    // The row is put back, so the other tests keep one main contact per student.
    await inBranch(south, (transaction) =>
      transaction
        .updateTable('student_relatives')
        .set({ main_contact: true })
        .where('student_id', '=', lone.student)
        .execute(),
    );
  });

  it('is written once: one row, never updated or deleted by the application', async () => {
    await switchAt(SWITCHED);
    await expect(
      sql`insert into family_accounts_switch (switched_at, switched_by) values (${BEFORE}::timestamptz, ${admin}::uuid)`.execute(
        database.app,
      ),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await expect(
      sql`update family_accounts_switch set switched_at = ${BEFORE}::timestamptz`.execute(
        database.app,
      ),
    ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    await expect(
      sql`delete from family_accounts_switch`.execute(database.app),
    ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    expect(
      (
        await sql<{ on: boolean }>`select family_accounts_on(${BEFORE}::timestamptz) as on`.execute(
          database.app,
        )
      ).rows[0]?.on,
    ).toBe(false);
  });

  it('takes "blocked" as the end of a session, and the inner rule is not open to the application', async () => {
    const definition = await sql<{ def: string }>`
      select pg_get_constraintdef(oid) as def from pg_constraint
      where conname = 'sessions_end_reason_check'
    `.execute(database.migrator);
    expect(definition.rows[0]?.def).toContain("'blocked'");
    // A session ended with it is written by the application.
    const session = await sql<{ id: string }>`
      insert into sessions (account_id, token_hash, created_at, last_used_at, trust_requested)
      values (${admin}::uuid, ${'b'.repeat(64)}, ${MOMENT}, ${MOMENT}, false)
      returning id
    `.execute(database.app);
    await sql`
      update sessions set ended_at = ${MOMENT}, end_reason = 'blocked'
      where id = ${session.rows[0]?.id ?? ''}::uuid
    `.execute(database.app);
    const ended = await sql<{ end_reason: string }>`
      select end_reason from sessions where id = ${session.rows[0]?.id ?? ''}::uuid
    `.execute(database.migrator);
    expect(ended.rows[0]?.end_reason).toBe('blocked');
    await expect(
      sql`select parent_account_blocked_if(${admin}::uuid, ${SWITCHED}::timestamptz, true)`.execute(
        database.app,
      ),
    ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
  });
});
