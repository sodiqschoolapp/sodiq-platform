import { givenUid } from '../../testing/uids.js';
import { STUDENT_NOTE_MAX_LENGTH, studentNameKey } from '@sodiq/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const INSUFFICIENT_PRIVILEGE = '42501';
const CHECK_VIOLATION = '23514';

const HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g';
class RolledBack extends Error {}

const MOMENT = '2026-12-07T10:00:00+05:00';

// Task 11.53 (db/migrations/0211, 0212): the notes on a student, not tied to a lesson (`04`,
// Notes on a student). The trigger writes the version and the moments from `app.now`; the
// application never deletes a note and never changes its author. All names are invented.
describe('the notes on a student in the database', () => {
  let database: TestDatabase;
  let clock: FixedClock;
  let transactions: Transactions;
  let author: string;
  let other: string;
  let north: string;
  let south: string;
  let count = 0;

  async function account(login: string): Promise<string> {
    return (
      await database.migrator
        .insertInto('accounts')
        .values({
          login,
          password_hash: HASH,
          must_change_password: false,
          password_expires_at: new Date('2027-06-01T00:00:00Z'),
          created_at: new Date(MOMENT),
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  }

  async function student(branch: string): Promise<string> {
    count += 1;
    const uid = String(2612070 + count);
    // The UID and its holder in one transaction (the deferred check of 0032).
    return database.migrator.transaction().execute(async (transaction) => {
      const id = (
        await transaction
          .insertInto('students')
          .values({
            branch_id: branch,
            uid,
            first_name: 'Nodira',
            last_name: 'Qodirova',
            name_key: studentNameKey('Qodirova', 'Nodira'),
            sex: 'female',
            birth_date: '2014-03-02',
            grade: 7,
            starts_on: '2026-09-02',
            created_by: author,
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
      await transaction
        .insertInto('student_uids')
        .values({ uid, student_id: id, branch_id: branch, held_from: new Date(MOMENT) })
        .execute();
      return id;
    });
  }

  /** A note written as the application writes it, at the clock's moment. */
  const write = (branch: string, studentId: string, body = 'Talked with the family') =>
    transactions.run([branch], async (transaction) =>
      transaction
        .insertInto('student_notes')
        .values({
          branch_id: branch,
          student_id: studentId,
          body,
          visibility: 'staff',
          // Replaced by the trigger.
          version: 7,
          written_at: new Date('2020-01-01T00:00:00Z'),
          changed_at: new Date('2020-01-01T00:00:00Z'),
          written_by: author,
          changed_by: author,
        })
        .returning([
          'id',
          'version',
          'written_at',
          'changed_at',
          'edited_at',
          'archived_at',
          'archived_by',
        ])
        .executeTakeFirstOrThrow(),
    );

  const noteOf = (id: string) =>
    database.migrator
      .selectFrom('student_notes')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow();

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = new FixedClock(MOMENT);
    transactions = new Transactions(database.app, clock);
    author = await account('n.author');
    other = await account('n.other');
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
  }, 120_000);

  afterAll(async () => {
    await database.destroy();
  });

  it('writes the version and the moments from the clock, never from the values sent', async () => {
    clock.set(MOMENT);
    const note = await write(north, await student(north));
    expect(note).toEqual({
      id: note.id,
      version: 1,
      written_at: new Date(MOMENT),
      changed_at: new Date(MOMENT),
      edited_at: null,
      archived_at: null,
      archived_by: null,
    });
  });

  it('counts a change of text, visibility or archive, marks only a text or visibility change edited, and writes nothing for a change of nothing', async () => {
    clock.set(MOMENT);
    const note = await write(north, await student(north));
    const at = (moment: string, set: Parameters<typeof update>[1]) => {
      clock.set(moment);
      return update(note.id, set);
    };
    const update = (
      id: string,
      set: {
        body?: string;
        visibility?: string;
        archived_at?: Date | null;
        archived_by?: string | null;
      },
    ) =>
      transactions.run([north], (transaction) =>
        transaction
          .updateTable('student_notes')
          .set({ ...set, changed_by: other })
          .where('id', '=', id)
          .execute(),
      );
    // The same text: no version, no moment, no author of the change.
    await at('2026-12-07T11:00:00+05:00', { body: 'Talked with the family' });
    expect(await noteOf(note.id)).toMatchObject({
      version: 1,
      changed_by: author,
      changed_at: new Date(MOMENT),
      edited_at: null,
    });
    await at('2026-12-07T12:00:00+05:00', { visibility: 'parents' });
    expect(await noteOf(note.id)).toMatchObject({
      version: 2,
      changed_by: other,
      changed_at: new Date('2026-12-07T12:00:00+05:00'),
      edited_at: new Date('2026-12-07T12:00:00+05:00'),
      written_by: author,
      written_at: new Date(MOMENT),
    });
    // The archive takes the clock's moment, whatever was sent; it is not an edit.
    await at('2026-12-07T13:00:00+05:00', {
      archived_at: new Date('2020-01-01T00:00:00Z'),
      archived_by: other,
    });
    expect(await noteOf(note.id)).toMatchObject({
      version: 3,
      archived_at: new Date('2026-12-07T13:00:00+05:00'),
      changed_at: new Date('2026-12-07T13:00:00+05:00'),
      edited_at: new Date('2026-12-07T12:00:00+05:00'),
    });
    await at('2026-12-07T14:00:00+05:00', { archived_at: null, archived_by: null });
    expect(await noteOf(note.id)).toMatchObject({
      version: 4,
      archived_at: null,
      edited_at: new Date('2026-12-07T12:00:00+05:00'),
    });
  });

  it(`refuses an empty text, one over ${String(STUDENT_NOTE_MAX_LENGTH)} characters and another visibility`, async () => {
    clock.set(MOMENT);
    const id = await student(north);
    expect((await write(north, id, 'x'.repeat(STUDENT_NOTE_MAX_LENGTH))).version).toBe(1);
    for (const body of ['   ', 'x'.repeat(STUDENT_NOTE_MAX_LENGTH + 1)]) {
      await expect(write(north, id, body)).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'student_notes_body_check',
      });
    }
    const note = await write(north, id);
    await expect(
      transactions.run([north], (transaction) =>
        transaction
          .updateTable('student_notes')
          .set({ visibility: 'everyone' })
          .where('id', '=', note.id)
          .execute(),
      ),
    ).rejects.toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'student_notes_visibility_check',
    });
    await expect(
      transactions.run([north], (transaction) =>
        transaction
          .updateTable('student_notes')
          .set({ archived_at: new Date(MOMENT) })
          .where('id', '=', note.id)
          .execute(),
      ),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION, constraint: 'student_notes_archived_check' });
  });

  it('refuses a write and a change without the moment of the clock', async () => {
    const id = await student(north);
    await expect(
      database.app.transaction().execute(async (transaction) => {
        await sql`select set_config('app.branch_ids', ${`{${north}}`}, true)`.execute(transaction);
        await transaction
          .insertInto('student_notes')
          .values({
            branch_id: north,
            student_id: id,
            body: 'No moment',
            visibility: 'staff',
            version: 1,
            written_at: new Date(MOMENT),
            changed_at: new Date(MOMENT),
            written_by: author,
            changed_by: author,
          })
          .execute();
      }),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION, constraint: 'student_notes_moment' });
    // An update needs the moment too: an edit is stamped from it.
    clock.set(MOMENT);
    const note = await write(north, id);
    await expect(
      database.app.transaction().execute(async (transaction) => {
        await sql`select set_config('app.branch_ids', ${`{${north}}`}, true)`.execute(transaction);
        await transaction
          .updateTable('student_notes')
          .set({ body: 'Changed without a moment', changed_by: author })
          .where('id', '=', note.id)
          .execute();
      }),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION, constraint: 'student_notes_moment' });
    expect((await noteOf(note.id)).body).toBe('Talked with the family');
  });

  it('moves a note to the record that stays in a merge, and refuses a merge that changes anything else', async () => {
    clock.set(MOMENT);
    const kept = await student(north);
    const merged = await student(north);
    const note = await write(north, merged);
    const uidOf = async (id: string) =>
      (
        await database.migrator
          .selectFrom('students')
          .select('uid')
          .where('id', '=', id)
          .executeTakeFirstOrThrow()
      ).uid;
    const merging = async (set: { student_id: string; body?: string }) =>
      database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
        await transaction
          .insertInto('student_merges')
          .values({
            branch_id: north,
            kept_id: kept,
            merged_id: merged,
            merged_branch_id: north,
            kept_uid: givenUid(await uidOf(kept)),
            merged_uid: givenUid(await uidOf(merged)),
            merged_uids: [givenUid(await uidOf(merged))],
            merged_record: JSON.stringify({ id: merged }),
            left_rows: '{}',
            reason: 'Created twice by mistake',
            merged_by: author,
            merged_at: new Date(MOMENT),
          })
          .execute();
        await transaction.updateTable('student_notes').set(set).where('id', '=', note.id).execute();
        // Nothing of the merge is kept: the test reads the note only.
        throw new RolledBack();
      });
    // The merge that also changes the text is refused by the trigger.
    await expect(merging({ student_id: kept, body: 'Changed in the merge' })).rejects.toMatchObject(
      {
        code: CHECK_VIOLATION,
        constraint: 'student_notes_merge',
      },
    );
    // The same merge that moves the note only passes, so the refusal above is the text's.
    await expect(merging({ student_id: kept })).rejects.toBeInstanceOf(RolledBack);
    expect(await noteOf(note.id)).toMatchObject({
      student_id: merged,
      body: 'Talked with the family',
    });
  });

  it('never deletes a note, never changes its author, and never moves it to another student outside a merge', async () => {
    clock.set(MOMENT);
    const id = await student(north);
    const note = await write(north, id);
    await expect(
      transactions.run([north], (transaction) =>
        transaction.deleteFrom('student_notes').where('id', '=', note.id).execute(),
      ),
    ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    await expect(
      transactions.run([north], (transaction) =>
        sql`update student_notes set written_by = ${other}::uuid where id = ${note.id}::uuid`.execute(
          transaction,
        ),
      ),
    ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
    const another = await student(north);
    await expect(
      transactions.run([north], (transaction) =>
        transaction
          .updateTable('student_notes')
          .set({ student_id: another })
          .where('id', '=', note.id)
          .execute(),
      ),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION, constraint: 'student_notes_merge' });
    // A student with a note is never deleted: the reference takes no action (the forced delete
    // refuses it through `DATA_KEYS` of student-statuses.service.ts).
    const reference = await sql<{ confdeltype: string; confupdtype: string }>`
      select confdeltype, confupdtype from pg_constraint
      where conname = 'student_notes_student_fkey' and conrelid = 'student_notes'::regclass
    `.execute(database.migrator);
    expect(reference.rows).toEqual([{ confdeltype: 'a', confupdtype: 'a' }]);
  });

  it('keeps every request to the notes of its branch', async () => {
    clock.set(MOMENT);
    const southern = await student(south);
    const away = await write(south, southern);
    const seen = await transactions.run([north], (transaction) =>
      transaction.selectFrom('student_notes').select('id').where('id', '=', away.id).execute(),
    );
    expect(seen).toEqual([]);
    await expect(
      transactions.run([north], (transaction) =>
        transaction
          .insertInto('student_notes')
          .values({
            branch_id: south,
            student_id: southern,
            body: 'Into another branch',
            visibility: 'staff',
            version: 1,
            written_at: new Date(MOMENT),
            changed_at: new Date(MOMENT),
            written_by: author,
            changed_by: author,
          })
          .execute(),
      ),
    ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
  });
});
