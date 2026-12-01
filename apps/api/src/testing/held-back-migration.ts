import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from 'pg';
import { migrationsDirectory } from '../database/config.js';
import { MigrationError, migrate, readMigrationFiles } from '../database/migrate.js';

/**
 * Task 11.37, item 2: a database with every migration except one held back (and the files named
 * as its followers), for a test that runs today's code before that migration and then runs it.
 *
 * Today's code reads every table and column of today's migrations. A test that migrated only up
 * to the number before the held-back file broke at each later migration the code reads
 * (`decimal-switch.test.ts`: 0191 in #399, 0195 in #419), and the files had to be named by hand.
 * Here every later file is applied by the runner, as on a server (an index-only file too), so a
 * later migration that adds a table or a column needs no change of the test. A later file that
 * cannot run before the held-back one stops the runner with its own name.
 *
 * The held-back file cannot go through the runner afterwards (it refuses a number below one
 * already applied), so `applyHeldBack` runs each held file as the runner does: its SQL and its
 * `schema_migrations` row in one transaction. A later `migrate` over the whole directory then
 * finds nothing to apply.
 */
export async function migrateHoldingBack(
  migrationUrl: string,
  heldBack: string,
  {
    follows = [],
    directory = migrationsDirectory,
  }: { follows?: string[]; directory?: string } = {},
): Promise<{ applyHeldBack: () => Promise<void> }> {
  const held = [heldBack, ...follows];
  const names = (await readdir(directory)).filter((name) => name.endsWith('.sql'));
  for (const name of held) {
    if (!names.includes(name)) throw new Error(`No migration ${name} in ${directory}.`);
  }
  const scratch = await mkdtemp(path.join(tmpdir(), 'sodiq-held-back-'));
  try {
    for (const name of names.filter((one) => !held.includes(one))) {
      await copyFile(path.join(directory, name), path.join(scratch, name));
    }
    await migrate({ connectionString: migrationUrl, directory: scratch });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  const files = (await readMigrationFiles(directory)).filter((file) =>
    held.includes(`${file.name}.sql`),
  );
  return {
    applyHeldBack: async () => {
      const client = new Client({ connectionString: migrationUrl });
      await client.connect();
      try {
        for (const name of held) {
          const file = files.find((one) => `${one.name}.sql` === name);
          if (file === undefined) throw new Error(`No migration ${name} in ${directory}.`);
          if (file.indexOnly) {
            throw new Error(`${name} builds indexes only; hold back a migration with a change.`);
          }
          await client.query('begin');
          try {
            await client.query(file.sql);
            await client.query(
              'insert into schema_migrations (number, name, checksum) values ($1, $2, $3)',
              [file.number, file.name, file.checksum],
            );
            await client.query('commit');
          } catch (error) {
            await client.query('rollback').catch(() => undefined);
            const reason = error instanceof Error ? error.message : String(error);
            throw new MigrationError(
              `Migration ${file.name} failed and was rolled back: ${reason}`,
              {
                cause: error,
              },
            );
          }
        }
      } finally {
        await client.end();
      }
    },
  };
}
