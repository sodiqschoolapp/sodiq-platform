-- 0222 Automatic student UIDs from one fixed set per grade (task 11.10, pull
-- request #479).
--
-- docs/spec/04-people.md, UID sets: "Each grade has one set, fixed for good: a
-- prefix and then a number from 001 to 999." "A student gets a UID when the
-- record holds both a class and a contract with its number and date, in the
-- same save that completes them. The number is the next one of the set of the
-- grade of the student's first class at the school: one after the last number
-- the system gave in that set (the table's last number at the start),
-- skipping a number another student holds. The system never gives a number
-- twice, even one freed by a correction. There is one count per set for the
-- whole school." "When a set has fewer than 50 numbers left the Super Admins
-- are told once." docs/spec/edge-cases/students-classes-groups.md: "A student
-- is enrolled before the contract is signed. The student is saved without a
-- UID and shows —"; "A student who leaves before that keeps no UID".
-- docs/spec/edge-cases/developer-rules.md, Identifiers: "given by the system
-- from one count per grade's set, in the transaction of the save that
-- completes the class and the contract ... a unique constraint across the
-- school guarantees it is never used twice".
--
-- The plan approved on pull request #479 with the corrections of its review.
-- No existing row changes (stop-list item 3): a new table, the UID allowed
-- empty, and a check of the merges only widened.

-- One set per grade for the whole school: a prefix, a separator, and the last
-- number given. Nothing personal: school-wide, named in SCHOOL_WIDE_TABLES.
-- Read by every user; the count moves only through `student_uid_give`.
create table uid_sets (
  grade smallint primary key constraint uid_sets_grade_check check (grade between 0 and 11),
  prefix text not null constraint uid_sets_prefix_check check (prefix ~ '^[0-9]{2,4}$'),
  separator text not null constraint uid_sets_separator_check check (separator in ('', '-')),
  last_number smallint not null constraint uid_sets_last_number_check check (
    last_number between 0 and 999
  ),
  -- The moment the Super Admins were told the set has fewer than 50 numbers
  -- left (decision 7: told once, a stored moment, no timed job).
  low_told_at timestamptz
);

-- `04`, UID sets: the last number given before the platform (December 2026).
insert into uid_sets (grade, prefix, separator, last_number) values
  (0, '26', '-', 70),
  (1, '2601', '', 131),
  (2, '2602', '', 133),
  (3, '2603', '', 103),
  (4, '2604', '', 73),
  (5, '2605', '', 144),
  (6, '2606', '', 96),
  (7, '2607', '', 148),
  (8, '2507', '', 165),
  (9, '2407', '', 194),
  (10, '2307', '', 230),
  (11, '2308', '', 201);

grant select on uid_sets to sodiq_app;

-- Until the class and the contract are there the student has no UID. The
-- unique index on the key, the reservations of `student_uids` and the
-- deferred key from the UID to its reservation are unchanged; an empty UID
-- has no key and meets none of them.
alter table students alter column uid drop not null;
alter table students alter column uid_key drop not null;

-- A record with no UID may be merged into one with a UID (decision 11): it
-- carries no UIDs.
alter table student_merges alter column merged_uid drop not null;
alter table student_merges drop constraint student_merges_uids_check;
alter table student_merges add constraint student_merges_uids_check check (
  (merged_uid is null and cardinality(merged_uids) = 0)
  or (merged_uids[1] = merged_uid and cardinality(merged_uids) between 1 and 100)
);

create or replace function student_merges_insert_guard() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  perform 1 from students s where s.id in (new.kept_id, new.merged_id) order by s.id for update;
  if not exists (
      select 1 from students s
      where s.id = new.kept_id and s.branch_id = new.branch_id and s.uid = new.kept_uid
    )
    or not exists (
      select 1 from students s
      where s.id = new.merged_id and s.branch_id = new.merged_branch_id
        and s.uid is not distinct from new.merged_uid
    )
    or new.merged_at is distinct from nullif(current_setting('app.now', true), '')::timestamptz then
    raise exception 'student_merges_state'
      using errcode = 'check_violation', constraint = 'student_merges_state';
  end if;
  new.merged_xact := pg_current_xact_id();
  return new;
end;
$$;

-- The UID of number `n` of a set: `2601132`, `26-071`.
create function uid_set_number(prefix text, separator text, n integer) returns text
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select prefix || separator || lpad(n::text, 3, '0')
$$;

-- The numbers of a set after its last one that no student holds, by key
-- (decision 12: "numbers left" are the ones that can still be given). Every
-- UID ever held is in `student_uids`, released, corrected-away and
-- merged-away ones included. Internal: no grant.
create function uid_set_free(grade smallint) returns integer
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select count(*)::integer
  from public.uid_sets u
  cross join generate_series(u.last_number + 1, 999) as n
  where u.grade = uid_set_free.grade
    and not exists (
      select 1 from public.student_uids h
      where h.uid_key = public.student_uid_key(public.uid_set_number(u.prefix, u.separator, n))
    )
$$;

revoke execute on function uid_set_free(smallint) from public;

-- Where a student stands for a UID (decisions 3 and 4 as the review changed
-- them): `has_uid`; `not_active` when the newest status row that is not
-- empty is not active and has begun (a leaving set for a later date has not
-- happened yet); `contract` when the newest contract lacks its number or its
-- date; `class` when no class row of the student is not empty; otherwise
-- `ready` with the grade of the first class row by its start, of any branch.
-- Internal: no grant; its callers check the branch.
create function student_uid_state(student uuid, out state text, out grade smallint)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  found_uid text;
  found_branch uuid;
  newest record;
begin
  select s.uid, s.branch_id into found_uid, found_branch
  from public.students s where s.id = student_uid_state.student;
  if found_uid is not null then
    state := 'has_uid';
    return;
  end if;
  select st.status, st.valid_from into newest
  from public.student_statuses st
  where st.student_id = student_uid_state.student
    and st.valid_until is distinct from st.valid_from
  order by st.valid_from desc, st.id desc
  limit 1;
  if newest.status is distinct from 'active'
    and newest.valid_from <= public.branch_today(found_branch) then
    state := 'not_active';
    return;
  end if;
  if not exists (
    select 1 from (
      select c.number, c.signed_on from public.student_contracts c
      where c.student_id = student_uid_state.student
      order by c.id desc
      limit 1
    ) newest_contract
    where newest_contract.number is not null and newest_contract.signed_on is not null
  ) then
    state := 'contract';
    return;
  end if;
  select cl.grade into grade
  from public.class_memberships m
  join public.classes cl on cl.id = m.class_id
  where m.student_id = student_uid_state.student and m.valid_from < m.valid_until
  order by m.valid_from, m.id
  limit 1;
  state := case when grade is null then 'class' else 'ready' end;
end
$$;

revoke execute on function student_uid_state(uuid) from public;

-- Gives a UID to each student named who is ready for one, in the order
-- named (the import's order of contract date, then of the file). Lock order
-- (review correction 2): the students FOR UPDATE by id, then the sets they
-- need by grade, then the writes. For each: the next number of the set after
-- its last one, skipping one held by any student (by key); the UID written
-- first, then its reservation, the order of the create and of the
-- correction, so that a correction of the same number at the same moment
-- meets it first on `students_uid_key_idx`: the sub-block then takes the next
-- number (decision 6). Answers one row per student: `given` with the UID,
-- the numbers left and whether the Super Admins are told now (the set fell
-- under 50 and was not told before), `set_full`, or the state of
-- `student_uid_state`. A student outside the branches of the transaction is
-- refused. SECURITY DEFINER (decision 2): the count is school-wide and the
-- held numbers and first classes are of every branch.
create function student_uid_give(ids uuid[])
returns table (
  given_student uuid, given_state text, given_uid text, given_grade smallint,
  given_left integer, given_tell boolean
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  one uuid;
  moment timestamptz := nullif(current_setting('app.now', true), '')::timestamptz;
  branch uuid;
  standing record;
  set_row record;
  n integer;
  candidate text;
  left_count integer;
begin
  if moment is null then
    raise exception 'student_uid_give needs the moment of the transaction';
  end if;
  if exists (
    select 1 from unnest(ids) as named (id)
    where not exists (
      select 1 from public.students s
      where s.id = named.id and s.branch_id = any (public.app_branch_ids())
    )
  ) then
    raise exception 'student_uid_give_branch' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.students s where s.id = any (ids) order by s.id for update;
  perform 1 from public.uid_sets u
  where u.grade in (
    select st.grade from unnest(ids) as named (id)
    cross join lateral public.student_uid_state(named.id) st
    where st.state = 'ready'
  )
  order by u.grade
  for update;
  foreach one in array ids loop
    given_student := one;
    given_uid := null;
    given_left := null;
    given_tell := false;
    select st.state, st.grade into standing from public.student_uid_state(one) st;
    given_grade := standing.grade;
    if standing.state <> 'ready' then
      given_state := standing.state;
      return next;
      continue;
    end if;
    select s.branch_id into branch from public.students s where s.id = one;
    select u.* into set_row from public.uid_sets u where u.grade = standing.grade;
    n := set_row.last_number;
    given_state := 'set_full';
    while n < 999 loop
      n := n + 1;
      candidate := public.uid_set_number(set_row.prefix, set_row.separator, n);
      continue when exists (
        select 1 from public.student_uids h where h.uid_key = public.student_uid_key(candidate)
      );
      begin
        update public.students s set uid = candidate where s.id = one;
        insert into public.student_uids (uid, student_id, branch_id, held_from)
        values (candidate, one, branch, moment);
      exception when unique_violation then
        continue;
      end;
      given_state := 'given';
      given_uid := candidate;
      exit;
    end loop;
    if given_state = 'given' then
      update public.uid_sets u set last_number = n where u.grade = standing.grade;
      left_count := public.uid_set_free(standing.grade);
      given_left := left_count;
      if left_count < 50 and set_row.low_told_at is null then
        update public.uid_sets u set low_told_at = moment where u.grade = standing.grade;
        given_tell := true;
      end if;
    end if;
    return next;
  end loop;
end
$$;

revoke execute on function student_uid_give(uuid[]) from public;
grant execute on function student_uid_give(uuid[]) to sodiq_app;

-- What a student without a UID waits for, for the record (`04`: "says so on
-- the record"): `contract`, `class`, `not_active`, `set_full` (ready, and no
-- number left in the set), or null (has a UID). A student outside the
-- branches of the transaction answers null.
create function student_uid_waiting(student uuid) returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  standing record;
begin
  if not exists (
    select 1 from public.students s
    where s.id = student_uid_waiting.student and s.branch_id = any (public.app_branch_ids())
  ) then
    return null;
  end if;
  select st.state, st.grade into standing
  from public.student_uid_state(student_uid_waiting.student) st;
  return case standing.state
    when 'has_uid' then null
    when 'ready' then case when public.uid_set_free(standing.grade) = 0 then 'set_full' end
    else standing.state
  end;
end
$$;

revoke execute on function student_uid_waiting(uuid) from public;
grant execute on function student_uid_waiting(uuid) to sodiq_app;

-- The table of the sets for the Super Admin (`04`, The table): each set with
-- the numbers left, held numbers of every branch left out.
create function uid_sets_left()
returns table (
  grade smallint, prefix text, separator text, last_number smallint, numbers_left integer,
  low_told_at timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select u.grade, u.prefix, u.separator, u.last_number, public.uid_set_free(u.grade),
    u.low_told_at
  from public.uid_sets u
  order by u.grade
$$;

revoke execute on function uid_sets_left() from public;
grant execute on function uid_sets_left() to sodiq_app;
