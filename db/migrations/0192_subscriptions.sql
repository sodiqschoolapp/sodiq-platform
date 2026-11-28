-- 0192 The school's subscriptions (task 11.28, pull request #406; the owner's
-- spec change of 28 November 2026, docs/proposals/spec-change-subscriptions.md).
--
-- 03, Subscriptions: "The Super Admin keeps one list of what the school pays
-- for regularly. It is a record only: the platform pays nothing, contacts no
-- provider, and no other screen reads the list. No other role sees it."
-- Fields: name (required, at most 100 characters), provider, website,
-- purpose, branch ("One branch, or the whole school (the default)"), plan and
-- seats ("a whole number of seats of at least 1"), price and currency
-- ("0 or more, in UZS (whole so'm) or USD (at most two decimal places)"),
-- billing ("Monthly, yearly or one-time"), start date, next renewal
-- ("Required for monthly and yearly, after the start date. A one-time
-- purchase has none"), auto-renews, responsible person, account email
-- ("A password, key or card number is never stored here"), notes (at most
-- 1,000 characters). "Cancel archives the subscription with an end date; it
-- can be restored."
--
-- School-wide (plan decision 1, Look first; review correction 1): a row of
-- the whole school has no branch for a filter to read, and only the Super
-- Admin reads the table. In SCHOOL_WIDE_TABLES and SCHOOL_WIDE_WITH_BRANCH of
-- catalog.test.ts: `branch_id` references branches, no row security, no
-- policy. One new table, no existing row changes (stop-list item 3).

create table subscriptions (
  id uuid primary key default uuidv7(),
  -- SUBSCRIPTION_*_MAX_LENGTH of packages/shared (plan decision 11). Every
  -- optional text is null for none and has no space at either end.
  name text not null constraint subscriptions_name_check check (
    name = btrim(name) and length(name) between 1 and 100
  ),
  provider text constraint subscriptions_provider_check check (
    provider = btrim(provider) and length(provider) between 1 and 100
  ),
  website text constraint subscriptions_website_check check (
    website = btrim(website) and length(website) between 1 and 500
    and website ~* '^https?://[^[:space:]]+$'
  ),
  purpose text constraint subscriptions_purpose_check check (
    purpose = btrim(purpose) and length(purpose) between 1 and 500
  ),
  -- Null: the whole school (03, "the default"). An archived branch is kept
  -- (03, "A branch is archived").
  branch_id uuid references branches (id),
  plan_name text constraint subscriptions_plan_name_check check (
    plan_name = btrim(plan_name) and length(plan_name) between 1 and 100
  ),
  seats integer constraint subscriptions_seats_check check (seats between 1 and 100000),
  -- The price per billing period as a whole number of minor units: so'm for
  -- UZS, cents for USD (plan decision 4; CLAUDE.md, money is whole numbers).
  currency text not null constraint subscriptions_currency_check check (
    currency in ('UZS', 'USD')
  ),
  price_minor bigint not null constraint subscriptions_price_minor_check check (
    price_minor between 0 and 999999999999
  ),
  billing text not null constraint subscriptions_billing_check check (
    billing in ('monthly', 'yearly', 'one_time')
  ),
  starts_on date not null,
  next_renewal_on date,
  constraint subscriptions_next_renewal_check check (
    (billing = 'one_time') = (next_renewal_on is null)
    and (next_renewal_on is null or next_renewal_on > starts_on)
  ),
  auto_renews boolean not null,
  -- Kept when the person leaves (03, "The responsible person leaves the
  -- school"); a new choice is checked by the route.
  responsible_staff_id uuid references staff (id),
  account_email text constraint subscriptions_account_email_check check (
    account_email = btrim(account_email) and length(account_email) between 3 and 254
    and account_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'
  ),
  notes text constraint subscriptions_notes_check check (
    notes = btrim(notes) and length(notes) between 1 and 1000
  ),
  -- The record version (03, "Renewed pressed twice, from two tabs": "refused
  -- as outdated (record version)"; plan decision 9).
  version integer not null default 1 constraint subscriptions_version_check check (version >= 1),
  -- Cancelled: the end date typed and the moment from the injected clock
  -- (plan decision 8). Who cancelled is in the audit log.
  ended_on date,
  archived_at timestamptz,
  constraint subscriptions_archived_check check (
    (archived_at is null) = (ended_on is null)
    and (ended_on is null or ended_on >= starts_on)
  ),
  -- From the injected clock.
  created_at timestamptz not null,
  created_by uuid not null references accounts (id)
);

grant select, insert on subscriptions to sodiq_app;
grant update (
  name, provider, website, purpose, branch_id, plan_name, seats, currency, price_minor,
  billing, starts_on, next_renewal_on, auto_renews, responsible_staff_id, account_email,
  notes, version, ended_on, archived_at
) on subscriptions to sodiq_app;
