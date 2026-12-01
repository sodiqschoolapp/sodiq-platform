-- 0202 Several chats per account, language per chat (task 11.35, pull request #423; the owner's
-- spec change of 30 November 2026).
--
-- docs/spec/10-portal-notifications-release-2.md, Signing in: Telegram: "One account may be
-- linked to up to five chats, and one chat to one account ... Each chat keeps its own language
-- for the bot's messages." The parents' digest: "One message to each chat linked to a family
-- account, in that chat's language ... since that chat's previous digest".
--
-- Plan of #423, approved: decision 1 (Look first), the unique index of one open link per
-- account is replaced by a trigger of five under the account's row; decision 2 (Look first),
-- the keys of the digests and of the announcement deliveries become keys per chat; decision 3,
-- a link from before has no language of its own and reads the account's; decision 6, the
-- chat's Telegram first name.
--
-- Nothing here changes or removes an existing row: two nullable columns (the default applies to
-- new rows only), triggers, keys that every existing row already meets, and grants.

alter table telegram_links
  add column language text constraint telegram_links_language_check check (
    language in ('uz', 'ru', 'en')
  ),
  add column first_name text constraint telegram_links_first_name_check check (
    char_length(first_name) between 1 and 64
  );

-- A second statement: rows already there keep `null` (decision 3); a new link is Uzbek until
-- chosen (`10`, Language).
alter table telegram_links alter column language set default 'uz';

grant update (language, first_name) on telegram_links to sodiq_app;

-- ---------------------------------------------------------------------------
-- At most five open links per account (decision 1, Look first). The account's row is taken
-- first, the lock order of every write of a link (`TelegramLinks`); the count is a statement of
-- its own, so a link committed while this one waited is counted.

drop index telegram_links_open_account_key;

create function telegram_links_five() returns trigger
language plpgsql
as $$
declare
  open_links integer;
begin
  perform 1 from accounts where id = new.account_id for update;
  select count(*) into open_links
  from telegram_links
  where account_id = new.account_id and ended_at is null;
  if open_links >= 5 then
    raise exception 'telegram_links_five'
      using errcode = 'check_violation', constraint = 'telegram_links_five';
  end if;
  return new;
end;
$$;

create trigger telegram_links_five
  before insert on telegram_links
  for each row when (new.ended_at is null)
  execute function telegram_links_five();

-- A link that ended stays ended: opening it again would pass the count above.
create function telegram_links_stay_ended() returns trigger
language plpgsql
as $$
begin
  if old.ended_at is not null and new.ended_at is null then
    raise exception 'telegram_link_ended'
      using errcode = 'check_violation', constraint = 'telegram_link_ended';
  end if;
  return new;
end;
$$;

create trigger telegram_links_stay_ended
  before update of ended_at on telegram_links
  for each row execute function telegram_links_stay_ended();

-- ---------------------------------------------------------------------------
-- One digest per chat and date, one announcement delivery per chat (decision 2, Look first).
-- Each existing row names one link of one account, so the new keys hold on the rows as they are.

alter table digests drop constraint digests_key;
alter table digests add constraint digests_chat_key unique (telegram_link_id, digest_date);

alter table announcement_deliveries drop constraint announcement_deliveries_key;
alter table announcement_deliveries
  add constraint announcement_deliveries_chat_key unique (announcement_id, telegram_link_id);
