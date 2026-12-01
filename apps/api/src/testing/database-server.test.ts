import { escapeIdentifier, Client } from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { dropDatabaseOnceUnused, onServer } from './database-server.js';
import { createTestDatabase, type TestDatabase } from './test-database.js';

// Task 11.37, item 1: the drop at the end of a test file failed now and then with "permission
// denied to terminate process" (42501) after every test of the CI part had passed. A backend of the
// application user that is exiting leaves pg_stat_activity before it leaves the process array, and
// the forced drop must terminate what is left there; the migrator may not terminate another role's
// backend. The drop no longer forces: it waits for the backends to exit, and names them at its
// limit.
describe('the drop of a test database', () => {
  const open: Client[] = [];
  let database: TestDatabase | undefined;

  afterEach(async () => {
    await Promise.all(open.splice(0).map((client) => client.end().catch(() => undefined)));
    if (database !== undefined) await dropDatabaseOnceUnused(database.name);
    database = undefined;
  });

  /** A database with its two pools closed, and a connection of the application user left open. */
  async function withAppConnection(): Promise<{ name: string; app: Client }> {
    database = await createTestDatabase();
    await database.app.destroy();
    await database.migrator.destroy();
    const app = new Client({ connectionString: database.appUrl });
    await app.connect();
    open.push(app);
    return { name: database.name, app };
  }

  const exists = (name: string) =>
    onServer(async (client) => {
      const found = await client.query('select 1 from pg_database where datname = $1', [name]);
      return found.rowCount === 1;
    });

  it("waits for a second role's connection that closes while it waits, and drops the database", async () => {
    const { name, app } = await withAppConnection();
    const dropping = dropDatabaseOnceUnused(name);
    setTimeout(() => void app.end(), 300);
    await dropping;
    expect(await exists(name)).toBe(false);
  });

  it("refuses at its limit while a second role's connection stays open, naming it, and drops nothing", async () => {
    const { name, app } = await withAppConnection();
    await expect(dropDatabaseOnceUnused(name, { limitMs: 1_000 })).rejects.toThrow(
      /still in use.*sodiq_app/,
    );
    expect(await exists(name)).toBe(true);
    await app.end();
    await dropDatabaseOnceUnused(name);
    expect(await exists(name)).toBe(false);
  });

  // The old failure itself, on the migrator of db/setup/local.sql: neither a superuser nor a
  // member of sodiq_app or pg_signal_backend. A superuser on another machine fails the first
  // expect, never the second.
  it("shows the old cause: a forced drop with a second role's backend is refused 42501 for a migrator without the right to terminate it", async () => {
    const { name } = await withAppConnection();
    const rights = await onServer(async (client) => {
      const found = await client.query<{ superuser: boolean; app: boolean; signal: boolean }>(
        `select rolsuper as superuser,
                pg_has_role(current_user, 'sodiq_app', 'usage') as app,
                pg_has_role(current_user, 'pg_signal_backend', 'usage') as signal
         from pg_roles where rolname = current_user`,
      );
      return found.rows[0];
    });
    expect(rights).toEqual({ superuser: false, app: false, signal: false });
    await expect(
      onServer((client) => client.query(`drop database ${escapeIdentifier(name)} with (force)`)),
    ).rejects.toMatchObject({ code: '42501' });
    expect(await exists(name)).toBe(true);
  });
});
