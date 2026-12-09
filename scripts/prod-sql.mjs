#!/usr/bin/env node
// Reads the production database for a session the owner drives in the cloud
// environment `sodiq-production` (CLAUDE.md, Production access). The cloud
// proxy passes HTTPS only, so the query goes to Neon's SQL-over-HTTP endpoint
// with the address of `sodiq_reader` (db/setup/reader.sql) from the
// environment variable PROD_DATABASE_URL. The address is never printed.
//
//   node scripts/prod-sql.mjs "select count(*) from staff"
//   node scripts/prod-sql.mjs "select id, status from staff_statuses where staff_id = $1" <uuid>
//
// Prints the rows as JSON. The role is read only; a write is refused by the
// database whatever is sent here.

const url = process.env.PROD_DATABASE_URL;
if (url === undefined || url === '') {
  console.error('PROD_DATABASE_URL is not set: this works only in a sodiq-production session.');
  process.exit(2);
}
const [query, ...params] = process.argv.slice(2);
if (query === undefined || query.trim() === '') {
  console.error('Usage: node scripts/prod-sql.mjs "<query>" [param ...]');
  process.exit(2);
}

let host;
try {
  host = new URL(url).hostname;
} catch {
  console.error(
    'PROD_DATABASE_URL is not an address of the form postgres://user:password@host/sodiq.',
  );
  process.exit(2);
}
if (!host.endsWith('.neon.tech')) {
  console.error('PROD_DATABASE_URL does not name a Neon host.');
  process.exit(2);
}

// Neon's own driver sends to api.<region host>; the endpoint host answers too.
const endpoints = [`https://${host.replace(/^[^.]+\./, 'api.')}/sql`, `https://${host}/sql`];

let lastError = '';
for (const endpoint of endpoints) {
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Neon-Connection-String': url,
        'Neon-Raw-Text-Output': 'true',
      },
      body: JSON.stringify({ query, params }),
    });
  } catch (error) {
    lastError = `${endpoint}: ${error instanceof Error ? error.message : String(error)}`;
    continue;
  }
  const text = await response.text();
  if (!response.ok) {
    // Neon's answer names the database error; it never holds the address.
    lastError = `${endpoint}: ${response.status} ${text.slice(0, 500)}`;
    if (response.status === 404 || response.status === 403) continue;
    console.error(lastError);
    process.exit(1);
  }
  const body = JSON.parse(text);
  console.log(JSON.stringify(body.rows ?? body, null, 2));
  if (typeof body.rowCount === 'number') console.error(`${body.rowCount} row(s)`);
  process.exit(0);
}
console.error(lastError);
process.exit(1);
