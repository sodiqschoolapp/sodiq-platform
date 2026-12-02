-- 0207 The last slip of each staff account of a branch (task 11.40, pull
-- request #434).
--
-- docs/spec/04-people.md, Teacher and staff record: "For the readers of staff
-- accounts ... the teacher list also filters by the account ... and shows the
-- date of the last slip" (owner, 2 December 2026).
-- docs/spec/edge-cases/people-roles-accounts.md, Accounts and sign-in: "Every
-- password the platform generates for a staff account (first password, reset,
-- the reset that goes with a second-step reset, re-hire)", and "400 first
-- passwords": "printed once on per-person slips and not stored".
--
-- A function only: no table, no row changes (decision 1 of the plan of #434,
-- Look first). No column of `accounts` keeps the moment of the last slip:
-- `password_reset_at` and `password_expires_at` are cleared once the person
-- chooses a password (0005: "empty once the person chose a password") and on
-- a re-hire. The audit log keeps it, but an account's entries may sit in
-- another branch's log (a person of two branches, made in the other one) or in
-- the school's, which the row filter of the branch hides; so the function
-- reads both logs, as `password_resets_of_branch` (0112) does. It answers ids
-- and moments only.
--
-- The last slip is the newest `account.create` (a first password, by hand or
-- by import), `account.password_reset` (also the one written with a
-- second-step reset) or `account.rehire_password` entry of the account; a
-- reset by email is a password the person chose and is not a slip (decision 2,
-- Look first). For the staff records (people, not vacancies) linked to
-- `branch_ref` that hold an account. Called by the route with the branch of
-- the request only; a branch outside `app_branch_ids()` answers no row.
create function staff_last_slips(branch_ref uuid)
returns table (staff_id uuid, last_slip_at timestamptz)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with people as (
    select s.id, s.account_id
    from public.staff s
    join public.staff_branches b on b.staff_id = s.id
    where b.branch_id = branch_ref
      -- A branch outside the request's answers nothing (.claude/rules/database.md).
      and branch_ref = any (public.app_branch_ids())
      and s.kind = 'person'
      and s.account_id is not null
  ),
  slips as (
    select l.record_id, l.occurred_at
    from public.audit_log l
    where l.action in ('account.create', 'account.password_reset', 'account.rehire_password')
      and l.record_type = 'account'
      and l.record_id in (select account_id from people)
    union all
    select l.record_id, l.occurred_at
    from public.audit_log_school l
    where l.action in ('account.create', 'account.password_reset', 'account.rehire_password')
      and l.record_type = 'account'
      and l.record_id in (select account_id from people)
  )
  select p.id, max(s.occurred_at)
  from people p
  join slips s on s.record_id = p.account_id
  group by p.id
$$;

revoke execute on function staff_last_slips(uuid) from public;
grant execute on function staff_last_slips(uuid) to sodiq_app;
