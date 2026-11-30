-- Task 11.33, the permission review of the code, finding 1: a SECURITY DEFINER
-- reader that a route calls for the branch of the request answers no id of
-- another branch (`.claude/rules/database.md`). `family_links` of 0199 gave
-- every student id so that the API could join whole families; it now joins
-- them itself (connected groups of active students through shared live
-- relatives, plan of #421, decision 2) and answers, per call:
--   * `family_no`, the number of the family in this answer, and `child_no`,
--     the number of the child in this answer, in place of ids;
--   * `student_id` only when the student's branch is one of the transaction
--     (null otherwise), the branch id and name for counting;
--   * `relative_id` and the relative's columns only for a relative linked to
--     an active student of a branch of the transaction (null otherwise).
-- Functions only: no table and no existing row is changed.

drop function family_links(timestamptz);

create function family_links(at timestamptz)
returns table (
  family_no integer,
  child_no integer,
  student_id uuid,
  branch_id uuid,
  branch_name text,
  relative_id uuid,
  main_contact boolean,
  first_name text,
  last_name text,
  grade smallint,
  class_name text,
  relative_name text,
  relative_created_at timestamptz,
  own_password boolean,
  first_chat_at timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with recursive live as materialized (
    select l.student_id, l.relative_id, l.main_contact, s.branch_id
    from public.student_relatives l
    join public.students s on s.id = l.student_id
    where l.unlinked_at is null
      and public.student_active_at(s.id, family_links.at)
  ),
  pairs as materialized (
    select distinct a.student_id as one, b.student_id as other
    from live a
    join live b on b.relative_id = a.relative_id and b.student_id <> a.student_id
  ),
  reach (start, reached) as (
    select distinct pairs.one, pairs.one from pairs
    union
    select reach.start, pairs.other
    from reach
    join pairs on pairs.one = reach.reached
  ),
  families as (
    select reach.start as student_id, min(reach.reached::text) as root
    from reach
    group by reach.start
  ),
  numbered as (
    select
      families.student_id,
      dense_rank() over (order by families.root)::integer as family_no,
      dense_rank() over (order by families.student_id)::integer as child_no
    from families
  ),
  seen as (
    select distinct live.relative_id
    from live
    where live.branch_id = any (public.app_branch_ids())
  )
  select
    numbered.family_no,
    numbered.child_no,
    case when own.yes then live.student_id end,
    live.branch_id,
    br.name,
    seen.relative_id,
    live.main_contact,
    case when own.yes then s.first_name end,
    case when own.yes then s.last_name end,
    case when own.yes then c.grade end,
    case when own.yes then c.name end,
    case when seen.relative_id is not null then r.full_name end,
    case when seen.relative_id is not null then r.created_at end,
    case when seen.relative_id is not null then coalesce(account.own_password, false) end,
    case when seen.relative_id is not null then account.first_chat_at end
  from live
  join numbered on numbered.student_id = live.student_id
  join public.students s on s.id = live.student_id
  join public.branches br on br.id = live.branch_id
  join public.relatives r on r.id = live.relative_id
  cross join lateral (select live.branch_id = any (public.app_branch_ids()) as yes) own
  left join seen on seen.relative_id = live.relative_id
  left join lateral (
    select cl.grade, cl.name
    from public.class_memberships m
    join public.classes cl on cl.id = m.class_id
    where m.student_id = s.id
      and m.valid_from < m.valid_until
      and m.valid_from <= (family_links.at at time zone br.time_zone)::date
      and m.valid_until > (family_links.at at time zone br.time_zone)::date
    order by m.valid_from desc
    limit 1
  ) c on true
  left join lateral (
    select
      a.password_changed_at is not null as own_password,
      (
        select min(t.linked_at) from public.telegram_links t
        where t.account_id = a.id and t.ended_at is null
      ) as first_chat_at
    from public.relative_accounts ra
    join public.accounts a on a.id = ra.account_id
    where ra.relative_id = live.relative_id
    limit 1
  ) account on true
  order by numbered.family_no, numbered.child_no, seen.relative_id
$$;

revoke execute on function family_links(timestamptz) from public;
grant execute on function family_links(timestamptz) to sodiq_app;
