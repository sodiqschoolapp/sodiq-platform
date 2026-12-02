-- Task 11.39 (the owner's spec change of 2 December 2026; edge/close-relatives,
-- "Brothers and sisters have different responsible relatives"): brothers and
-- sisters are students who share a relative linked to both as father, mother
-- or guardian; an uncle, a grandmother or an elder brother linked to children
-- of two families does not make them one family. Both readers of families
-- join two students only through a live link of one of these relationships on
-- both sides:
--   * family_links (0200), for the families page and the switch's count of
--     split families: the pairs; the rows of a family stay every live link of
--     its children, so a relative linked to every child can still be proposed;
--   * relative_family (0197), for "for them too" and the warning of Change
--     responsible and of a new main contact.
-- Functions only, same signatures and grants: no table and no existing row is
-- changed (stop-list item 3).

create or replace function family_links(at timestamptz)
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
    select l.student_id, l.relative_id, l.main_contact, s.branch_id,
      l.relationship in ('father', 'mother', 'guardian') as parent
    from public.student_relatives l
    join public.students s on s.id = l.student_id
    where l.unlinked_at is null
      and public.student_active_at(s.id, family_links.at)
  ),
  pairs as materialized (
    select distinct a.student_id as one, b.student_id as other
    from live a
    join live b on b.relative_id = a.relative_id and b.student_id <> a.student_id
    where a.parent and b.parent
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

create or replace function relative_family(student_id uuid, at timestamptz)
returns table (
  student_id uuid,
  branch_id uuid,
  branch_name text,
  main_relative_id uuid,
  linked_relative_ids uuid[]
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with own as (
    select s.id
    from public.students s
    where s.id = relative_family.student_id
      and s.branch_id = any (public.app_branch_ids())
  ),
  shared as (
    select distinct l.relative_id
    from public.student_relatives l
    join own on own.id = l.student_id
    where l.unlinked_at is null
      and l.relationship in ('father', 'mother', 'guardian')
  ),
  others as (
    select distinct l.student_id
    from public.student_relatives l
    join shared on shared.relative_id = l.relative_id
    where l.unlinked_at is null
      and l.relationship in ('father', 'mother', 'guardian')
      and l.student_id <> relative_family.student_id
  )
  select
    case when s.branch_id = any (public.app_branch_ids()) then s.id end,
    s.branch_id,
    br.name,
    (
      select l.relative_id from public.student_relatives l
      where l.student_id = s.id and l.unlinked_at is null and l.main_contact
    ),
    array(
      select l.relative_id from public.student_relatives l
      where l.student_id = s.id and l.unlinked_at is null
      order by l.relative_id
    )
  from others
  join public.students s on s.id = others.student_id
  join public.branches br on br.id = s.branch_id
  where public.student_active_at(s.id, relative_family.at)
  order by br.name, s.branch_id, s.id
$$;
