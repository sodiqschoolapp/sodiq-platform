import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../database/migrate.js';
import { migrateHoldingBack } from './held-back-migration.js';
import { createTestDatabase, type TestDatabase } from './test-database.js';

// Task 11.37, item 2: "a demo built on the oldest migration it uses after a later migration adds
// a column". Invented migrations in a directory of their own: 0002 is held back, 0003 comes later
// and adds a column and a table that today's code would read.
describe('a database with one migration held back', () => {
  let database: TestDatabase;
  let directory: string;

  beforeEach(async () => {
    database = await createTestDatabase({ empty: true });
    directory = await mkdtemp(path.join(tmpdir(), 'sodiq-held-back-test-'));
    const files: Record<string, string> = {
      '0001_notes.sql': 'create table notes (id integer primary key, body text not null);',
      '0002_rename_body.sql': 'alter table notes rename column body to words;',
      '0003_note_colour.sql':
        'alter table notes add column colour text; create table labels (id integer primary key);',
    };
    for (const [name, text] of Object.entries(files)) {
      await writeFile(path.join(directory, name), text);
    }
  });

  afterEach(async () => {
    await database.destroy();
    await rm(directory, { recursive: true, force: true });
  });

  const columns = async () =>
    (
      await sql<{ name: string }>`
        select column_name as name from information_schema.columns
        where table_name = 'notes' order by column_name
      `.execute(database.migrator)
    ).rows.map((row) => row.name);
  const tableExists = async (name: string) =>
    (
      await sql<{ found: string | null }>`select to_regclass(${name})::text as found`.execute(
        database.migrator,
      )
    ).rows[0]?.found === name;
  const applied = async () =>
    (
      await sql<{ name: string }>`select name from schema_migrations order by number`.execute(
        database.migrator,
      )
    ).rows.map((row) => row.name);

  it('applies a later migration that adds a column and a table before the held-back one, then that one', async () => {
    const held = await migrateHoldingBack(database.migrationUrl, '0002_rename_body.sql', {
      directory,
    });
    expect(await columns()).toEqual(['body', 'colour', 'id']);
    expect(await tableExists('labels')).toBe(true);
    expect(await applied()).toEqual(['0001_notes', '0003_note_colour']);

    await held.applyHeldBack();
    expect(await columns()).toEqual(['colour', 'id', 'words']);
    expect(await applied()).toEqual(['0001_notes', '0002_rename_body', '0003_note_colour']);
    // The runner over the whole directory accepts the database and has nothing left to apply.
    expect(await migrate({ connectionString: database.migrationUrl, directory })).toEqual([]);
  });

  it('holds a follower back too and runs it after the held-back file', async () => {
    await writeFile(
      path.join(directory, '0004_words_required.sql'),
      "alter table notes alter column words set default '';",
    );
    const held = await migrateHoldingBack(database.migrationUrl, '0002_rename_body.sql', {
      directory,
      follows: ['0004_words_required.sql'],
    });
    expect(await applied()).toEqual(['0001_notes', '0003_note_colour']);
    await held.applyHeldBack();
    expect(await applied()).toEqual([
      '0001_notes',
      '0002_rename_body',
      '0003_note_colour',
      '0004_words_required',
    ]);
  });

  it('stops with the name of a later migration that cannot run before the held-back one', async () => {
    await writeFile(
      path.join(directory, '0004_words_required.sql'),
      "alter table notes alter column words set default '';",
    );
    await expect(
      migrateHoldingBack(database.migrationUrl, '0002_rename_body.sql', { directory }),
    ).rejects.toThrow(/0004_words_required/);
  });
});
