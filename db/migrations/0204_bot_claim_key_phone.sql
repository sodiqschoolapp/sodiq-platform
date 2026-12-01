-- 0204 The phone of a bot claim kept with its key (task 11.36, pull request #424; permission
-- review of the code, must-fix 1).
--
-- docs/spec/10-portal-notifications-release-2.md, Audit: "A claim is logged with the chat and the
-- phone". The chat's conversation (`bot_chats`, 0203) starts again on /start or after 30 minutes
-- and clears its phone, so the phone the chat shared when the key was given is kept on the key and
-- the claim's entry and link read it there. A new nullable column of a table no row was written
-- to before this task; no existing row changes.

alter table bot_claim_keys
  add column phone text constraint bot_claim_keys_phone_check check (
    char_length(phone) between 4 and 32
  );
