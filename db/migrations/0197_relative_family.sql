-- Task 11.32: the brothers and sisters of a student for "Change responsible"
-- (docs/spec/04-people.md, Change responsible: "When the previous one is also
-- responsible for the student's brothers and sisters, the action offers 'for
-- them too' ... A change of main contact that would leave brothers and sisters
-- with different responsible relatives shows a warning naming the others";
-- edge/close-relatives: "Brothers and sisters are students who share a linked
-- relative"). Brothers and sisters may study in another branch, which the
-- branch filter hides: this reader gives them for a student of a branch of the
-- request, with the id of a student only when the student's branch is one of
-- the request (null otherwise), the branch, and the relative ids of the
-- student's main contact and live links (school-wide records). Functions
-- only: no table and no existing row is changed.

create function relative_family(student_id uuid, at timestamptz)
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
  ),
  others as (
    select distinct l.student_id
    from public.student_relatives l
    join shared on shared.relative_id = l.relative_id
    where l.unlinked_at is null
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

revoke execute on function relative_family(uuid, timestamptz) from public;
grant execute on function relative_family(uuid, timestamptz) to sodiq_app;
