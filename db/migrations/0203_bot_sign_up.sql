-- 0203 Sign-up through the bot (task 11.36, pull request #424; the owner's spec change of
-- 30 November 2026).
--
-- docs/spec/10-portal-notifications-release-2.md, Signing in: Signing up through the bot: "The bot
-- keeps the state of each chat's conversation, which expires 30 minutes after the last answer";
-- the phone "is kept with the chat as a record"; "The button carries a one-time key, valid for 15
-- minutes and for that Telegram user only"; Limits: "Each chat may make 5 name searches an hour.
-- Each student may be claimed 3 times a day through the bot ... past the second, the Academic
-- Vice Principal is told"; Audit: "a one-time key that expires unused is logged too".
--
-- Plan of #424, approved: decision 2 (Look first), the chats and their searches are school-wide,
-- like telegram_links (0160); the keys and the notices carry the student's branch and the row
-- filter (review correction 2); decision 7 (Look first), the shared phone is copied to each link
-- made from the chat. Every moment is stored and compared with the clock on each request.
--
-- Nothing here changes or removes an existing row: new tables, one nullable column, a function
-- and grants.

-- ---------------------------------------------------------------------------
-- The conversation of one private chat with the bot (the chat id is the Telegram user id, 0160,
-- decision 4 of #298). No name typed is kept: only the step, the choices and the student ids
-- offered.

create table bot_chats (
  telegram_user_id bigint primary key check (telegram_user_id > 0),
  step text not null check (
    step in ('language', 'phone', 'notice', 'branch', 'grade', 'name', 'offer', 'done')
  ),
  language text check (language in ('uz', 'ru', 'en')),
  -- The sender's own number from Telegram's contact button, as Telegram sends it.
  phone text check (char_length(phone) between 4 and 32),
  phone_at timestamptz,
  branch_id uuid references branches (id),
  grade smallint check (grade between 0 and 13),
  -- The students of the last search at 0.75 or above, best first (CLOSEST_KEPT), and those on
  -- the screen now (CLOSEST_LISTED).
  candidates uuid[] not null default '{}' check (cardinality(candidates) <= 20),
  offered uuid[] not null default '{}' check (cardinality(offered) <= 3),
  expires_at timestamptz not null,
  updated_at timestamptz not null,
  check ((phone is null) = (phone_at is null))
);

grant select, insert on bot_chats to sodiq_app;
grant update (
  step, language, phone, phone_at, branch_id, grade, candidates, offered, expires_at, updated_at
) on bot_chats to sodiq_app;

-- One row per name search taken (a refused one is not written, plan of #424, finding 11): the
-- count of 5 an hour per chat. No text is kept ("Name searches are not logged").
create table bot_name_searches (
  telegram_user_id bigint not null references bot_chats (telegram_user_id),
  searched_at timestamptz not null
);

create index bot_name_searches_chat_idx on bot_name_searches (telegram_user_id, searched_at);

grant select, insert on bot_name_searches to sodiq_app;

-- ---------------------------------------------------------------------------
-- The one-time keys the bot gives after "Yes". Only the SHA-256 of the key is kept.

create table bot_claim_keys (
  id uuid primary key default uuidv7(),
  branch_id uuid not null references branches (id),
  key_hash bytea not null constraint bot_claim_keys_hash_key unique check (length(key_hash) = 32),
  telegram_user_id bigint not null check (telegram_user_id > 0),
  account_id uuid not null references accounts (id),
  relative_id uuid not null references relatives (id),
  student_id uuid not null references students (id),
  created_at timestamptz not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  expired_logged_at timestamptz,
  check (expires_at = created_at + interval '15 minutes'),
  check (used_at is null or (used_at >= created_at and used_at < expires_at)),
  check (used_at is null or expired_logged_at is null),
  check (expired_logged_at is null or expired_logged_at >= expires_at)
);

create index bot_claim_keys_student_idx on bot_claim_keys (student_id, created_at);

alter table bot_claim_keys enable row level security;
create policy branch_filter on bot_claim_keys for all to sodiq_app
  using (branch_id = any ((select app_branch_ids())::uuid[]))
  with check (branch_id = any ((select app_branch_ids())::uuid[]));

grant select, insert on bot_claim_keys to sodiq_app;
grant update (used_at, expired_logged_at) on bot_claim_keys to sodiq_app;

-- The branch of a key, for the public claim route, which opens its transaction with that branch
-- only. The hash alone: a caller without the key learns nothing.
create function bot_claim_key_branch(hash bytea)
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select k.branch_id from public.bot_claim_keys k where k.key_hash = bot_claim_key_branch.hash
$$;

revoke all on function bot_claim_key_branch(bytea) from public;
grant execute on function bot_claim_key_branch(bytea) to sodiq_app;

-- The Academic Vice Principal told once per student and day of the branch's time zone (plan of
-- #424, decision 4): the key of this table is the guard.
create table bot_claim_notices (
  branch_id uuid not null references branches (id),
  student_id uuid not null references students (id),
  day date not null,
  told_at timestamptz not null,
  primary key (branch_id, student_id, day)
);

alter table bot_claim_notices enable row level security;
create policy branch_filter on bot_claim_notices for all to sodiq_app
  using (branch_id = any ((select app_branch_ids())::uuid[]))
  with check (branch_id = any ((select app_branch_ids())::uuid[]));

grant select, insert on bot_claim_notices to sodiq_app;

-- ---------------------------------------------------------------------------
-- The phone the chat shared, kept with each link made from that chat (decision 7, Look first):
-- never compared with relatives' phones, never changing a relative.

alter table telegram_links
  add column phone text constraint telegram_links_phone_check check (
    char_length(phone) between 4 and 32
  );
