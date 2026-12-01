import { setTimeout as delay } from 'node:timers/promises';
import { Client, escapeIdentifier } from 'pg';
import { databaseUrl, loadLocalEnvFile } from '../database/config.js';

// What the API tests (test-database.ts) and the database of the browser tests
// (e2e/) share: creating and dropping whole databases on this machine. Nothing
// here needs vitest.

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export function withDatabaseName(url: string, name: string): string {
  const copy = new URL(url);
  copy.pathname = `/${name}`;
  return copy.toString();
}

/** The tests create and force-drop databases, so they only ever talk to a PostgreSQL on this machine. */
export function requireLocalDatabase(url: string): void {
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.includes(host)) {
    throw new Error(
      `The tests create and drop databases and refuse to run against "${host}". DATABASE_URL and DATABASE_MIGRATION_URL must point at localhost.`,
    );
  }
}

/** Runs statements as the migration user in the server's `postgres` database. */
export async function onServer<T>(run: (client: Client) => Promise<T>): Promise<T> {
  loadLocalEnvFile();
  const url = withDatabaseName(databaseUrl('DATABASE_MIGRATION_URL'), 'postgres');
  requireLocalDatabase(url);
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** A database with nothing in it: for the template and for tests of the migration runner. */
export async function createEmptyDatabase(name: string): Promise<string> {
  await onServer((client) => client.query(`create database ${escapeIdentifier(name)}`));
  return withDatabaseName(databaseUrl('DATABASE_MIGRATION_URL'), name);
}

/**
 * Drops a database whose connections were just closed, or does nothing when it does not exist.
 * Never `with (force)`: the owner may not terminate a backend of the application user, and a
 * teardown that could would hide a pool a test forgot to close.
 *
 * Task 11.37: before, this waited until `pg_stat_activity` showed no backend of the database and
 * then dropped `with (force)`. A backend that is exiting leaves `pg_stat_activity`
 * (`pgstat_beshutdown_hook`, registered by `pgstat_beinit` in `InitPostgres`) before it leaves the
 * process array (`RemoveProcFromArray`, registered earlier by `InitProcessPhase2`; the exit
 * callbacks run in reverse order). In that moment the count was 0, the forced drop still found the
 * `sodiq_app` backend in the process array, and it failed with "permission denied to terminate
 * process" (42501) after every test of the part had passed (8 CI parts, 17 November to 1 December
 * 2026). A plain `drop database` reads the process array itself and waits up to 5 s for backends
 * to exit (`CountOtherDBBackends`), then answers 55006 (`object_in_use`); it is tried again until
 * `limitMs` (30 s: the job queue of `worker.test.ts` closes its pool after `stop`, which took
 * more than 5 s on a busy runner, 5 November 2026). At the limit the backends still open are named.
 */
export async function dropDatabaseOnceUnused(
  name: string,
  { limitMs = 30_000 }: { limitMs?: number } = {},
): Promise<void> {
  await onServer(async (client) => {
    // Test tooling, not business code: the time only bounds the wait.
    const until = Date.now() + limitMs;
    for (;;) {
      try {
        await client.query(`drop database if exists ${escapeIdentifier(name)}`);
        return;
      } catch (error) {
        if (!isInUse(error)) throw error;
        if (Date.now() >= until) throw await stillOpen(client, name, error);
      }
      await delay(50);
    }
  });
}

function isInUse(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === '55006';
}

/** The backends that kept a database in use: who they are, not only how many. */
async function stillOpen(client: Client, name: string, cause: unknown): Promise<Error> {
  const found = await client.query<{ line: string }>(
    `select format('%s (application %L, %s, since %s): %s', usename, application_name, state,
       backend_start, left(query, 200)) as line
     from pg_stat_activity where datname = $1 order by pid`,
    [name],
  );
  const lines = found.rows.map((row) => row.line).join('; ');
  return new Error(
    `The test database ${name} is still in use, so it was not dropped: ${
      lines === '' ? 'a backend that is still exiting' : lines
    }. Close every pool of the test (the application, the job queue) before destroy.`,
    { cause },
  );
}
