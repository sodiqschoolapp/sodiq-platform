-- Task 11.32, the spec review of the code, finding 1 (review correction 3 of
-- the plan): a new student linked to a relative found by the search shows the
-- warning of `04`, Change responsible ("A change of main contact that would
-- leave brothers and sisters with different responsible relatives shows a
-- warning naming the others"). The form names the children the search already
-- shows, so the reader of the search also tells whether the relative found is
-- the responsible relative (main contact) of each child. Functions only: no
-- table and no existing row is changed.

drop function relative_children(uuid[], timestamptz);

create function relative_children(relative_ids uuid[], at timestamptz)
returns table (
  relative_id uuid,
  first_name text,
  grade smallint,
  class_name text,
  branch_name text,
  responsible boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select l.relative_id, s.first_name, c.grade, c.name, br.name, l.main_contact
  from public.student_relatives l
  join public.students s on s.id = l.student_id
  join public.branches br on br.id = s.branch_id
  left join lateral (
    select cl.grade, cl.name
    from public.class_memberships m
    join public.classes cl on cl.id = m.class_id
    where m.student_id = s.id
      and m.valid_from < m.valid_until
      and m.valid_from <= (relative_children.at at time zone br.time_zone)::date
      and m.valid_until > (relative_children.at at time zone br.time_zone)::date
    order by m.valid_from desc
    limit 1
  ) c on true
  where l.relative_id = any (relative_children.relative_ids)
    and l.unlinked_at is null
  order by l.relative_id, s.first_name, l.id
$$;

revoke execute on function relative_children(uuid[], timestamptz) from public;
grant execute on function relative_children(uuid[], timestamptz) to sodiq_app;
