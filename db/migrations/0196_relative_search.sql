-- Task 11.32: one search for relatives across the school, and the link of a
-- relative found by it (docs/spec/04-people.md, Close relatives: Adding a
-- relative, Change responsible; edge/close-relatives, the branch row: "The
-- search for linking a relative to a student is the exception: it finds every
-- relative of the school and shows the full phone and each child's first
-- name, class and branch"; owner, 30 November 2026, approved as item 5 of the
-- spec change, Look first). Functions only: no table and no existing row is
-- changed.

-- The relatives of the whole school whose folded name holds every folded word
-- typed (`spellingKey` of packages/shared, applied by the caller), or whose
-- main phone holds the digits typed (4 or more). Archived relatives are found
-- (a link restores them, decision 14 of 2.5a); merged ones are not (0037,
-- "never linked again"). At most `max_rows`, ordered by the folded name, then
-- the id.
create function relatives_found(words text[], digits text, max_rows integer)
returns table (id uuid, full_name text, name_key text, phone text, archived boolean)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select r.id, r.full_name, r.name_key, r.phone, r.archived_at is not null
  from public.relatives r
  where r.merged_into is null
    and (
      (
        cardinality(relatives_found.words) > 0
        and not exists (
          select 1 from unnest(relatives_found.words) as w (word)
          where position(w.word in r.name_key) = 0
        )
      )
      or (
        length(coalesce(relatives_found.digits, '')) >= 4
        and r.phone is not null
        and position(
          relatives_found.digits in regexp_replace(r.phone, '[^0-9]', '', 'g')
        ) > 0
      )
    )
  order by r.name_key, r.id
  limit greatest(relatives_found.max_rows, 0)
$$;

revoke execute on function relatives_found(text[], text, integer) from public;
grant execute on function relatives_found(text[], text, integer) to sodiq_app;

-- The children of the relatives found, in every branch: for each live link,
-- the student's first name, the class the student is in on the day of `at` in
-- the student's own branch (grade and name; null with no class that day, as
-- for a student who left) and the branch's name. No id, surname or UID of a
-- student leaves the function (the owner's approval names exactly these).
create function relative_children(relative_ids uuid[], at timestamptz)
returns table (
  relative_id uuid,
  first_name text,
  grade smallint,
  class_name text,
  branch_name text
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select l.relative_id, s.first_name, c.grade, c.name, br.name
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

-- A relative a link may take (an `existing` link found by the search): its id
-- and its main phone, archived included, merged left out. The save compares
-- the phone with the one the search showed (`relative_phone_changed`).
create function relative_for_link(relative_id uuid)
returns table (id uuid, phone text)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select r.id, r.phone
  from public.relatives r
  where r.id = relative_for_link.relative_id and r.merged_into is null
$$;

revoke execute on function relative_for_link(uuid) from public;
grant execute on function relative_for_link(uuid) to sodiq_app;
