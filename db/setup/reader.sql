-- The read-only user of the production database for Claude sessions the owner
-- starts in the cloud environment `sodiq-production` (owner, 9 December 2026;
-- CLAUDE.md, "Production access"). Run once by the owner, as the project's
-- own role (the one Neon made with the project), after db/setup/server.sql:
--
--   psql "postgresql://<the project's own role>@<host>/sodiq?sslmode=verify-full" -f db/setup/reader.sql
--
-- The password is asked by \prompt, as in server.sql, and shows on the screen:
-- close the terminal window afterwards. Letters and digits only.
--
-- What the user may do:
-- - read every table and view of the school, in every branch: it bypasses the
--   row filters, which are written for sodiq_app only, so a reader that must
--   see one branch's problem next to another's sees both;
-- - nothing else: no insert, update, delete, function that writes, or DDL is
--   granted, and each transaction starts read only.
-- What it never reads: the secrets of sign-in. The session, device, throttle,
-- second-step, recovery-code, reset-link and integration-key tables are left
-- out, and of `accounts` every column but `password_hash`.
--
-- A later migration that adds a table holding a secret revokes it from
-- sodiq_reader in the same migration (the default privileges below grant every
-- new table).

\set ON_ERROR_STOP on

\prompt 'Password for sodiq_reader (long and random, letters and digits only): ' reader_password

create role sodiq_reader login password :'reader_password' bypassrls;
alter role sodiq_reader set default_transaction_read_only = on;
grant connect on database sodiq to sodiq_reader;

\connect sodiq

grant usage on schema public to sodiq_reader;

-- The tables belong to sodiq_migrator; it grants on them and on its future ones.
set role sodiq_migrator;
grant select on all tables in schema public to sodiq_reader;
alter default privileges for role sodiq_migrator in schema public
  grant select on tables to sodiq_reader;

revoke select on
  sessions,
  known_devices,
  sign_in_throttle,
  account_second_steps,
  second_step_recovery_codes,
  password_reset_links,
  integration_keys
from sodiq_reader;

revoke select on accounts from sodiq_reader;
grant select (
  id, login, must_change_password, password_expires_at, password_changed_at,
  created_at, created_by, password_reset_by, password_reset_at,
  locked_at, locked_by, lock_reason, language
) on accounts to sodiq_reader;
reset role;

\echo 'Done. Address for the environment variable PROD_DATABASE_URL:'
\echo 'postgres://sodiq_reader:<password>@<host>/sodiq?sslmode=verify-full'
\echo 'The password was shown above: close this terminal window now.'
