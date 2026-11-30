-- 0195 Parent logins made again (task 11.31, pull request #419; the owner's spec change of 30
-- November 2026).
--
-- docs/spec/edge-cases/people-roles-accounts.md, the attempt limit: "Logins are generated (for
-- example a.karimov) and never reused. A Parent login made by the earlier rule from the last
-- word of a name with a patronymic (`b.ogli`, `k.qizi`) is made again once by the Super Admin,
-- from a preview of old and new logins, whether or not the parent has signed in; the old login
-- stays retired and is never given again". docs/proposals/spec-change-family-account-and-bot-
-- sign-up.md, 4.5: "A new database function renames a Parent account's login and writes the old
-- one into a new table, `retired_logins`. A trigger refuses an account created or renamed to a
-- login that is in use or retired."
--
-- Plan of #419, decision 4: "never reused" is held by `given_logins`, one row for every login
-- ever given, filled by a trigger. A trigger that only read `retired_logins` would not see a
-- rename that is not committed yet, and an insert of the old login would then pass once the
-- rename commits; a primary key holds whatever the snapshot.
--
-- Nothing here changes or removes an existing row: tables, functions, a trigger and grants are
-- added, and the new `given_logins` is filled from `accounts`.

-- Every login ever given to an account, in use or retired. Written by the trigger below only.
create table given_logins (
  login text primary key,
  account_id uuid not null references accounts (id),
  given_at timestamptz not null
);

insert into given_logins (login, account_id, given_at)
select login, id, created_at from accounts;

grant select on given_logins to sodiq_app;

-- The logins of Parent accounts made again (the build plan: "the login, the account, when, by
-- whom"). Written by `rename_parent_login` only; never changed or deleted.
create table retired_logins (
  login text primary key references given_logins (login),
  account_id uuid not null references accounts (id),
  retired_at timestamptz not null,
  retired_by uuid not null references accounts (id)
);
create index retired_logins_account_idx on retired_logins (account_id);

grant select on retired_logins to sodiq_app;

-- A login given to an account, at its creation or at a rename, is written to `given_logins`:
-- a login in use or retired is already there, and the primary key refuses it
-- (`given_logins_pkey`). An insert with a login in use is refused earlier by
-- `accounts_login_key`. SECURITY DEFINER: `sodiq_app` has no right to write the table.
create function accounts_login_given() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and new.login = old.login then
    return null;
  end if;
  insert into public.given_logins (login, account_id, given_at)
  values (
    new.login,
    new.id,
    coalesce(nullif(current_setting('app.now', true), '')::timestamptz, new.created_at)
  );
  return null;
end
$$;

create trigger accounts_login_given
  after insert or update of login on accounts
  for each row execute function accounts_login_given();

-- The only way a login changes (`sodiq_app` has no `update (login)` on `accounts`, 0005): a
-- Parent account's login made again by the Super Admin's confirm. The old login is retired at
-- the moment of the transaction (`app.now`, the injected clock). Answers the old login.
create function rename_parent_login(account_id uuid, new_login text, retired_by uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  old_login text;
  at timestamptz := nullif(current_setting('app.now', true), '')::timestamptz;
begin
  if at is null then
    raise exception 'rename_parent_login needs the moment of the transaction (app.now)';
  end if;
  if not public.is_parent_account(rename_parent_login.account_id) then
    raise exception 'parent_login_not_parent'
      using errcode = 'check_violation', constraint = 'parent_login_not_parent';
  end if;
  select a.login into old_login
  from public.accounts a
  where a.id = rename_parent_login.account_id
  for update;
  insert into public.retired_logins (login, account_id, retired_at, retired_by)
  values (old_login, rename_parent_login.account_id, at, rename_parent_login.retired_by);
  update public.accounts a set login = new_login where a.id = rename_parent_login.account_id;
  return old_login;
end
$$;

revoke all on function rename_parent_login(uuid, text, uuid) from public;
grant execute on function rename_parent_login(uuid, text, uuid) to sodiq_app;

-- Every Parent account with its relative, for the Super Admin's "Logins to make again" (plan
-- of #419, decision 3): `relatives` and `relative_accounts` are filtered by live links (0036),
-- and an account of a relative with no live link keeps its login all the same. Called by the
-- Super Admin's routes only, after the guard.
create function parent_login_accounts()
returns table (
  account_id uuid,
  relative_id uuid,
  full_name text,
  login text,
  own_password boolean,
  chat_linked boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select a.id, r.id, r.full_name, a.login, a.password_changed_at is not null,
    exists (
      select 1 from public.telegram_links t where t.account_id = a.id and t.ended_at is null
    )
  from public.relative_accounts ra
  join public.relatives r on r.id = ra.relative_id
  join public.accounts a on a.id = ra.account_id
  order by a.login
$$;

revoke all on function parent_login_accounts() from public;
grant execute on function parent_login_accounts() to sodiq_app;

-- The bot's message to a chat linked to a renamed account ("Your login is now …"), one row per
-- open link at the rename; the job `telegram.tell_login` marks it told.
create table login_notices (
  id uuid primary key default uuidv7(),
  retired_login text not null references retired_logins (login),
  telegram_link_id uuid not null references telegram_links (id),
  told_at timestamptz,
  constraint login_notices_once unique (retired_login, telegram_link_id)
);

grant select, insert on login_notices to sodiq_app;
grant update (told_at) on login_notices to sodiq_app;
