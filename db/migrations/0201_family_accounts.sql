-- 0201 Family accounts and the switch (task 11.34, pull request #422; the owner's spec change
-- of 30 November 2026).
--
-- docs/spec/edge-cases/close-relatives.md, last row: "When the Super Admin switches to family
-- accounts, after the brothers and sisters are put under one responsible relative, every
-- account whose relative is responsible for no active student is switched off, its sessions
-- and chat links ended, with no message. The switch shows a preview first and is audited."
-- docs/spec/10-portal-notifications-release-2.md, What parents see: "A parent sees each
-- student the family account's relative is responsible for ... whose link has portal access
-- switched on".
--
-- Plan of #422, approved: decision 1 (Look first), the narrowed scope applies from the stored
-- moment of the switch, never from this migration; decision 3 (Look first), a school-wide
-- table and a SECURITY DEFINER preview; decision 4 (Look first), `blocked` added to the
-- reasons a session ends; decision 5, the switch is made once.
--
-- Nothing here changes or removes an existing row: a table, a widened check, functions made
-- again with the same signatures and columns, and grants.

-- The moment the school switched to family accounts: at most one row, written once.
create table family_accounts_switch (
  id boolean primary key default true constraint family_accounts_switch_one_row check (id),
  -- From the injected clock (`app.now`), as every moment a rule compares.
  switched_at timestamptz not null,
  switched_by uuid not null references accounts (id)
);

grant select, insert on family_accounts_switch to sodiq_app;

-- Whether the school had switched to family accounts at a moment. Not SECURITY DEFINER: the
-- table is school-wide and holds no personal data.
create function family_accounts_on(at timestamptz) returns boolean
language sql
stable
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.family_accounts_switch f where f.switched_at <= family_accounts_on.at
  )
$$;

grant execute on function family_accounts_on(timestamptz) to sodiq_app;

-- A list widened for a new requirement (`edge/close-relatives`, "The responsible relative
-- changes": "its sessions and chat links end"); the reasons of 0160 are kept as written.
alter table sessions drop constraint sessions_end_reason_check;
alter table sessions add constraint sessions_end_reason_check check (
  end_reason in (
    'sign_out', 'password_change', 'idle', 'sign_out_everywhere', 'password_reset',
    'expired', 'account_locked', 'trusted_device_removed', 'telegram_unlinked', 'blocked'
  )
);

-- Whether a Parent account can no longer sign in at a moment, as if the school had switched
-- (`switched`) or not: the one rule of `parent_account_blocked` and of the switch's preview, so
-- the two never drift (spec review of the plan of #422, must-fix 3). Its relative archived or
-- merged, or no live link with portal access on to a student active on that date; once
-- switched, only a link where the relative is the main contact counts. Not SECURITY DEFINER
-- and not open to the application: it is called only by the two definer functions below.
create function parent_account_blocked_if(account_id uuid, at timestamptz, switched boolean)
returns boolean
language sql
stable
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.relative_accounts ra
    join public.relatives r on r.id = ra.relative_id
    where ra.account_id = parent_account_blocked_if.account_id
      and (
        r.archived_at is not null
        or r.merged_into is not null
        or not exists (
          select 1
          from public.student_relatives l
          where l.relative_id = r.id
            and l.unlinked_at is null
            and l.portal_access
            and (l.main_contact or not parent_account_blocked_if.switched)
            and public.student_active_at(l.student_id, parent_account_blocked_if.at)
        )
      )
  )
$$;

revoke execute on function parent_account_blocked_if(uuid, timestamptz, boolean) from public;

create or replace function parent_account_blocked(account_id uuid, at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.parent_account_blocked_if(
    parent_account_blocked.account_id,
    parent_account_blocked.at,
    public.family_accounts_on(parent_account_blocked.at)
  )
$$;

-- The children of a Parent account: as 0159, and from the switch only the links where the
-- relative is the main contact. `portal_child_branches`, `portal_past_mark_branches`,
-- `digest_children` and `announcement_recipients` read this function, so they follow (their
-- own check of the link can only meet the same link: one live link per student and relative,
-- 0036). The same signature and columns, so `create or replace` keeps their dependencies.
create or replace function portal_children(account_id uuid, at timestamptz)
returns table (
  student_id uuid,
  branch_id uuid,
  first_name text,
  last_name text,
  class_id uuid,
  class_grade smallint,
  class_name text
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select distinct on (s.id)
    s.id,
    s.branch_id,
    s.first_name,
    s.last_name,
    c.id,
    c.grade::smallint,
    c.name
  from public.relative_accounts ra
  join public.relatives r on r.id = ra.relative_id
  join public.student_relatives l on l.relative_id = r.id
  join public.students s on s.id = l.student_id
  join public.branches b on b.id = s.branch_id
  left join public.class_memberships m
    on m.student_id = s.id
    and m.valid_from <= (portal_children.at at time zone b.time_zone)::date
    and m.valid_until > (portal_children.at at time zone b.time_zone)::date
  left join public.classes c on c.id = m.class_id
  where ra.account_id = portal_children.account_id
    and r.archived_at is null
    and r.merged_into is null
    and l.unlinked_at is null
    and l.portal_access
    and (l.main_contact or not public.family_accounts_on(portal_children.at))
    and public.student_active_at(s.id, portal_children.at)
  order by s.id, m.valid_from desc
$$;

-- The switch's preview, for the Super Admin's school-wide page (`{ branch: 'none' }`): the
-- Parent accounts the switch would block that can still sign in at `at`, each with what the
-- Super Admin sees before confirming (`edge/close-relatives`, last row: "shows a preview
-- first"). Accounts only, never a student; the relative's name and login are the account's
-- own, read by the role that reads every branch.
create function family_switch_accounts(at timestamptz)
returns table (
  account_id uuid,
  relative_name text,
  login text,
  own_password boolean,
  open_chats integer,
  open_sessions integer
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    a.id,
    r.full_name,
    a.login,
    a.password_changed_at is not null,
    (
      select count(*)::integer from public.telegram_links t
      where t.account_id = a.id and t.ended_at is null
    ),
    (
      select count(*)::integer from public.sessions se
      where se.account_id = a.id and se.ended_at is null
    )
  from public.relative_accounts ra
  join public.relatives r on r.id = ra.relative_id
  join public.accounts a on a.id = ra.account_id
  where public.parent_account_blocked_if(a.id, family_switch_accounts.at, true)
    and not public.parent_account_blocked_if(a.id, family_switch_accounts.at, false)
  order by r.name_key, a.id
$$;

revoke execute on function family_switch_accounts(timestamptz) from public;
grant execute on function family_switch_accounts(timestamptz) to sodiq_app;

-- The active students with a live relative and no main contact at `at`, listed apart in the
-- preview (plan decision 10): name, class and branch, never an id.
create function family_switch_no_main(at timestamptz)
returns table (
  first_name text,
  last_name text,
  class_grade smallint,
  class_name text,
  branch_name text
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select distinct on (s.id)
    s.first_name, s.last_name, c.grade::smallint, c.name, b.name
  from public.students s
  join public.branches b on b.id = s.branch_id
  left join public.class_memberships m
    on m.student_id = s.id
    and m.valid_from <= (family_switch_no_main.at at time zone b.time_zone)::date
    and m.valid_until > (family_switch_no_main.at at time zone b.time_zone)::date
  left join public.classes c on c.id = m.class_id
  where public.student_active_at(s.id, family_switch_no_main.at)
    and exists (
      select 1 from public.student_relatives l
      where l.student_id = s.id and l.unlinked_at is null
    )
    and not exists (
      select 1 from public.student_relatives l
      where l.student_id = s.id and l.unlinked_at is null and l.main_contact
    )
  order by s.id, m.valid_from desc
$$;

revoke execute on function family_switch_no_main(timestamptz) from public;
grant execute on function family_switch_no_main(timestamptz) to sodiq_app;
