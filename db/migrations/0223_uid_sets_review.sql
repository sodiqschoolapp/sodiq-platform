-- 0223 UIDs given by the system: the code reviews of task 11.10 (pull request #479).
--
-- `student_uid_give` checks the branch of each student after their row lock, in a statement of
-- its own (`.claude/rules/database.md`: a condition read before the wait keeps its snapshot), and
-- locks the set row it writes again (a no-op when already held), so the count it writes back is
-- always the one it read under its lock. `super_admin_accounts` answers the accounts that
-- `super_admin_active_count` (0027) counts, the people told when a set falls under 50 (`04`, UID
-- sets: "the Super Admins are told once"). No row changes (stop-list item 3); 0222 is not merged
-- but already applied on local databases, so it is not edited.

create or replace function student_uid_give(ids uuid[])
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
  perform 1 from public.students s where s.id = any (ids) order by s.id for update;
  -- After the lock, in a statement of its own: a branch move committed meanwhile is seen.
  if exists (
    select 1 from unnest(ids) as named (id)
    where not exists (
      select 1 from public.students s
      where s.id = named.id and s.branch_id = any (public.app_branch_ids())
    )
  ) then
    raise exception 'student_uid_give_branch' using errcode = 'insufficient_privilege';
  end if;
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
    -- Locked again (a no-op when held): the set used is always the one written.
    select u.* into set_row from public.uid_sets u where u.grade = standing.grade for update;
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

-- The active Super Admins at a moment, by the rule of `super_admin_active_count` (0027): a
-- Super Admin assignment that has begun and has no end, an account that is not locked, and no
-- inactive or left status of the staff record in force on the date of the moment or planned after
-- it. A Super Admin's record may be in any branch: account ids only.
create function super_admin_accounts(at timestamptz)
returns table (account_id uuid)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select distinct a.account_id
  from public.assignments a
  join public.accounts ac on ac.id = a.account_id
  where a.role = 'super_admin'
    and a.valid_from <= super_admin_accounts.at
    and a.valid_until is null
    and ac.locked_at is null
    and not exists (
      select 1
      from public.staff s
      join public.staff_branches b on b.staff_id = s.id and b.is_main
      join public.branches br on br.id = b.branch_id
      join public.staff_statuses st on st.staff_id = s.id
      where s.account_id = a.account_id
        and st.status in ('inactive', 'left')
        and st.valid_until is distinct from st.valid_from
        and (
          st.valid_until is null
          or st.valid_until > (super_admin_accounts.at at time zone br.time_zone)::date
        )
    )
  order by a.account_id
$$;

revoke execute on function super_admin_accounts(timestamptz) from public;
grant execute on function super_admin_accounts(timestamptz) to sodiq_app;
