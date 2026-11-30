-- Task 11.33: one responsible relative for brothers and sisters
-- (edge/close-relatives, "Brothers and sisters have different responsible
-- relatives": "Brothers and sisters are students who share a linked relative
-- ... The Super Admin sees every family whose main contacts differ and a
-- proposed responsible relative for each ... The Academic Vice Principal fixes
-- the families with a child in their branch one at a time"). Families are
-- worked out on every read and never stored (build plan 11.33).
--
-- `family_links` gives the live links of every active student who shares a
-- live linked relative with another active student, in every branch: the API
-- joins them into families (connected groups, plan decision 2) and the branch
-- filter would cut a family in two. The id of every student is given (plan
-- decision 12): it reaches the API only, never an answer to a reader of
-- another branch. Every personal column is null outside the branches of the
-- transaction: a student's name and class when the student's branch is not
-- one of them, a relative's name, creation moment, own password and first
-- chat when the relative has no live link to an active student of them.
-- Functions only: no table and no existing row is changed.

create function family_links(at timestamptz)
returns table (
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
  with live as (
    select l.student_id, l.relative_id, l.main_contact, s.branch_id
    from public.student_relatives l
    join public.students s on s.id = l.student_id
    where l.unlinked_at is null
      and public.student_active_at(s.id, family_links.at)
  ),
  shared as (
    select live.relative_id
    from live
    group by live.relative_id
    having count(distinct live.student_id) > 1
  ),
  members as (
    select distinct live.student_id
    from live
    join shared on shared.relative_id = live.relative_id
  ),
  seen as (
    select distinct live.relative_id
    from live
    where live.branch_id = any (public.app_branch_ids())
  )
  select
    live.student_id,
    live.branch_id,
    br.name,
    live.relative_id,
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
  join members on members.student_id = live.student_id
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
  order by live.student_id, live.relative_id
$$;

revoke execute on function family_links(timestamptz) from public;
grant execute on function family_links(timestamptz) to sodiq_app;
