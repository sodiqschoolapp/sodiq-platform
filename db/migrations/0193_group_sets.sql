-- 0193 Group sets: a student in no group of a subject (task 11.29, pull request #415).
--
-- docs/spec/05-classes-groups-subjects.md, Group: "Every student of the
-- classes involved must be in exactly one group for that subject that is open
-- to them, except while a full exemption that covers the subject is in force
-- (`07`, Exemptions), and except a student taken out of a group, or left "Not
-- placed yet" on joining or moving to a class (`04`, Movements), who is not
-- placed until put into one (Group sets, below)".
-- docs/spec/05-classes-groups-subjects.md, Group sets, "Take out of the group":
-- "When nothing is entered for the student in that group's journal since the
-- placement began, the placement is removed as if it never was. Otherwise the
-- student is taken out from a date".
-- edge/students-classes-groups, first row (29 November 2026): "When a class
-- membership is saved, every split or group subject of that class that binds
-- the student is answered from the same date: a group chosen, the smallest
-- suitable one, or "Not placed yet"."
--
-- The plan approved on pull request #415: decisions 1 and 2 (Look first), 18,
-- and correction 3 of the plan review. No existing row changes.

-- ---------------------------------------------------------------------------
-- 1. Decision 1 (Look first, the requirement changed): a class row may be
-- saved with a binding subject left "Not placed yet" or covered by a full
-- exemption. Neither is stored, so no commit check can tell them from a
-- forgotten group: the check of 0049 on the insert of a class row goes, and
-- so does the same check of 0062 on a class row that grows back. Every path
-- answers each subject in its own code (`coverClassRows`).

drop trigger class_memberships_need_groups on class_memberships;
drop function class_memberships_need_groups();

-- 0062 (`class_memberships_regained`) without its group check; every other
-- rule, lock and order as there.
create or replace function class_memberships_regained() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  now_row record;
  pupil record;
  held record;
  from_day date := old.valid_until;
begin
  select m.* into now_row from class_memberships m where m.id = new.id;
  if not found or now_row.valid_until <= from_day
    or exists (
      select 1 from class_memberships j
      where j.joined_into_id = new.id
        and j.joined_xact = pg_current_xact_id()
        and j.valid_from = old.valid_until
    ) then
    return null;
  end if;
  perform 1 from classes c where c.id = now_row.class_id for update;
  select s.grade, s.branch_id into pupil from students s where s.id = now_row.student_id;
  if not found or pupil.branch_id is distinct from now_row.branch_id then
    raise exception 'class_memberships_student_branch'
      using errcode = 'check_violation', constraint = 'class_memberships_student_branch';
  end if;
  select c.archived_at, c.academic_year_id, c.grade, c.max_size into held
    from classes c where c.id = now_row.class_id;
  if held.archived_at is not null then
    raise exception 'class_memberships_class_archived'
      using errcode = 'check_violation', constraint = 'class_memberships_class_archived';
  end if;
  perform class_year_open(held.academic_year_id);
  if pupil.grade <> held.grade then
    raise exception 'class_memberships_grade'
      using errcode = 'check_violation', constraint = 'class_memberships_grade';
  end if;
  if class_members_peak(now_row.class_id, from_day, now_row.valid_until) > held.max_size then
    raise exception 'class_memberships_full'
      using errcode = 'check_violation', constraint = 'class_memberships_full';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Decision 2 (Look first): the days of a student under a full exemption
-- that covers the subject (all subjects, or the subject chosen; not voided;
-- from its start to its end, both included) need no group, so they are not
-- gaps: a student exempt in no group never blocks the timetable's readiness
-- or publish (`load_group_gaps`) and is never counted as not placed on a set
-- (proposal, section 4, Counters). A student left "Not placed yet" still is.

create function student_full_exemption_days(student_ref uuid, subject_ref uuid)
returns datemultirange
language sql
stable
set search_path = pg_catalog, public
as $$
  select coalesce(range_agg(daterange(e.start_date, e.end_date + 1)), '{}'::datemultirange)
  from exemptions e
  where e.student_id = student_ref
    and e.kind = 'full'
    and e.voided_at is null
    and e.start_date <= e.end_date
    and (
      e.all_subjects
      or exists (
        select 1 from exemption_subjects s
        where s.exemption_id = e.id and s.subject_id = subject_ref
      )
    )
$$;

grant execute on function student_full_exemption_days(uuid, uuid) to sodiq_app;

-- 0049 with the days of a full exemption of the subject taken out of the gaps.
-- Runs as the invoker.
create or replace function group_placement_gaps(class_refs uuid[], subject_ref uuid, from_day date)
returns table (student_id uuid, class_id uuid, membership_id uuid, first_day date)
language sql
stable
set search_path = pg_catalog, public
as $$
  select m.student_id, m.class_id, m.id, lower(gaps.left_over)
  from class_memberships m
  cross join lateral (
    select coalesce(class_row_gaps(m.id, subject_ref, from_day), '{}'::datemultirange)
      - student_full_exemption_days(m.student_id, subject_ref) as left_over
  ) gaps
  where m.class_id = any (class_refs)
    and m.valid_from < m.valid_until
    and m.valid_until > from_day
    and not isempty(gaps.left_over)
  order by m.student_id, m.valid_from
$$;

-- ---------------------------------------------------------------------------
-- 3. "Take out of the group": `taken_out` ends a row from a date and keeps
-- its days before it; `removed` empties a row in which nothing was entered,
-- "as if it never was". Both are final: a taken-out row never grows back
-- (the shrink rule of 0064 lets only `leaving` and `transfer` grow), a
-- removed one never changes again (below).

alter table group_memberships drop constraint group_memberships_ended_by_check;
alter table group_memberships add constraint group_memberships_ended_by_check check (
  ended_by in (
    'leaving', 'withdrawn', 'class_withdrawn', 'transfer', 'undone', 'branch_move', 'merge',
    'joined', 'taken_out', 'removed'
  )
);
alter table group_memberships drop constraint group_memberships_withdrawn_check;
alter table group_memberships add constraint group_memberships_withdrawn_check check (
  ended_by is null or ended_by in ('leaving', 'transfer', 'branch_move', 'merge', 'taken_out')
    or valid_until = valid_from
);

-- A row ended `taken_out` or `removed` keeps that end: only the carry of a
-- merge (the student alone, guarded by `memberships_merge` of 0054), a
-- further shrink of a taken-out row by a leaving or a move, or nothing at
-- all. A row is `removed` only from a row that holds days, only in one step
-- to an empty range at its start, and only when the student has nothing
-- entered in the group's journals from that start on (correction 3 of the
-- plan review): the update has locked this row, which every entry trigger
-- takes `for share` before it checks that the student is expected
-- (`lesson_student_expected`, 0108 to 0186), so an entry written at the same
-- moment either committed before (and is read here, in a statement of its
-- own) or waits and is then refused `journal_cell_not_member`. The days given
-- up are checked against closed quarters by `memberships_closed_quarter`
-- (0133), so a row that began in a closed quarter is never removed
-- (decision 18).
-- The day a row was taken out from (`taken_out`), kept through a later cut so that the
-- give-back of that cut ends the row there again; written only by the trigger below.
alter table group_memberships add column taken_out_on date;

create function group_memberships_taken_out() returns trigger
language plpgsql
volatile
set search_path = pg_catalog, public
as $$
begin
  if (to_jsonb(new) - 'student_id') = (to_jsonb(old) - 'student_id') then
    return new;
  end if;
  if old.ended_by = 'removed' then
    raise exception 'group_memberships_only_shrink'
      using errcode = 'check_violation', constraint = 'group_memberships_only_shrink';
  end if;
  if old.ended_by = 'taken_out'
    and (new.valid_until > old.valid_until
      or new.ended_by is null
      or new.ended_by not in ('taken_out', 'leaving', 'transfer', 'branch_move', 'merge', 'joined'))
  then
    raise exception 'group_memberships_only_shrink'
      using errcode = 'check_violation', constraint = 'group_memberships_only_shrink';
  end if;
  if new.ended_by = 'taken_out' and old.ended_by is distinct from 'taken_out'
    and (old.ended_by is not null or new.valid_until <= new.valid_from)
    and not (old.taken_out_on is not null and new.valid_until = old.taken_out_on) then
    raise exception 'group_memberships_only_shrink'
      using errcode = 'check_violation', constraint = 'group_memberships_only_shrink';
  end if;
  if new.ended_by = 'removed' then
    if old.ended_by is not null
      or old.valid_from >= old.valid_until
      or new.valid_until <> new.valid_from then
      raise exception 'group_memberships_only_shrink'
        using errcode = 'check_violation', constraint = 'group_memberships_only_shrink';
    end if;
    if group_member_has_entries(old.student_id, old.group_id, old.valid_from) then
      raise exception 'group_memberships_removed_empty'
        using errcode = 'check_violation', constraint = 'group_memberships_removed_empty';
    end if;
  end if;
  -- The day of the take-out stays with the row through a later cut (the review of the code,
  -- round 1, finding 3): a leaving or a move dated before it and then taken back gives the row
  -- back to that day, ended `taken_out` again, and never past it. Kept here, after
  -- group_memberships_only_shrink (BEFORE triggers run in name order), which compares every
  -- other column.
  if old.taken_out_on is not null then
    if new.valid_until > old.taken_out_on then
      raise exception 'group_memberships_only_shrink'
        using errcode = 'check_violation', constraint = 'group_memberships_only_shrink';
    end if;
    new.taken_out_on := old.taken_out_on;
  elsif new.ended_by = 'taken_out' and old.ended_by is distinct from 'taken_out' then
    new.taken_out_on := new.valid_until;
  else
    new.taken_out_on := null;
  end if;
  return new;
end;
$$;

-- Whether the student has anything entered in the group's journals on or
-- after the day: a mark or a score in a cell, a comment, a rating entry
-- (score or "did not sit"), as `entriesFrom` (journal/journal-entries.ts)
-- reads them for a move. Volatile, so each call reads what committed before
-- it. Runs as the invoker.
create function group_member_has_entries(student_ref uuid, group_ref uuid, from_day date)
returns boolean
language plpgsql
volatile
set search_path = pg_catalog, public
as $$
begin
  return exists (
    select 1
    from lessons l
    join journal_cells c on c.lesson_id = l.id
    where l.group_id = group_ref
      and l.lesson_date >= from_day
      and c.student_id = student_ref
      and (c.mark is not null or c.score is not null)
  ) or exists (
    select 1
    from lessons l
    join journal_comments c on c.lesson_id = l.id
    where l.group_id = group_ref
      and l.lesson_date >= from_day
      and c.student_id = student_ref
      and c.body is not null
  ) or exists (
    select 1
    from journal_rating_entries e
    join journal_rating_exams x on x.id = e.rating_exam_id
    join journals j on j.id = x.journal_id
    where j.group_id = group_ref
      and e.student_id = student_ref
      and e.kind in ('score', 'did_not_sit')
      and journal_rating_date(x.journal_id, x.quarter_id) >= from_day
  ) or exists (
    -- A comment on a rating entry (target `rating`, 0120): of the exam, not of a lesson.
    select 1
    from journal_comments c
    join journal_rating_exams x on x.id = c.rating_exam_id
    join journals j on j.id = x.journal_id
    where j.group_id = group_ref
      and c.student_id = student_ref
      and c.body is not null
      and journal_rating_date(x.journal_id, x.quarter_id) >= from_day
  );
end;
$$;

grant execute on function group_member_has_entries(uuid, uuid, date) to sodiq_app;

create trigger group_memberships_taken_out
  before update on group_memberships
  for each row execute function group_memberships_taken_out();

-- 0064's guard of group rows, with one change: the give-back of a leaving or a move taken back
-- may grow a row cut over a take-out back to the day of the take-out, ended `taken_out` again
-- (above).
create or replace function group_memberships_only_shrink() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  year_id uuid;
  joining boolean := new.valid_until > old.valid_until
    and new.student_id = old.student_id
    and group_membership_joining(new.id, old.valid_until);
  joined boolean := new.ended_by = 'joined' and old.ended_by is distinct from 'joined';
begin
  -- The follow of a year's new last day (decision 3 of 3.6b-2): exactly its
  -- shape, written by `academic_years_dates_follow`, and nothing else grows
  -- or moves an own end.
  if (to_jsonb(new) - 'valid_until' - 'own_until') = (to_jsonb(old) - 'valid_until' - 'own_until')
    and (new.own_until <> old.own_until or new.valid_until <> old.valid_until)
    and old.ended_by is not distinct from new.ended_by
    and membership_year_follow(
      to_jsonb(old), to_jsonb(new),
      (select h.academic_year_id from groups h where h.id = new.group_id)
    ) then
    return new;
  end if;
  -- The carry of a merge moves a row to the other record and changes
  -- nothing else of it, an ended row included (`memberships_merge` of 0054
  -- guards it): a row emptied `joined`, `withdrawn` or `undone` goes with
  -- its record too.
  if (to_jsonb(new) - 'student_id') = (to_jsonb(old) - 'student_id') then
    return new;
  end if;
  if (to_jsonb(new) - 'valid_until' - 'ended_by' - 'leaving_id' - 'review' - 'ended_by_move_id'
        - 'ended_by_branch_move_id' - 'student_id' - 'own_until' - 'joined_into_id' - 'joined_xact')
      is distinct from (to_jsonb(old) - 'valid_until' - 'ended_by' - 'leaving_id' - 'review'
        - 'ended_by_move_id' - 'ended_by_branch_move_id' - 'student_id' - 'own_until'
        - 'joined_into_id' - 'joined_xact')
    or old.ended_by in ('withdrawn', 'class_withdrawn', 'undone', 'joined')
    or (new.own_until <> old.own_until and not joining)
    or ((new.joined_into_id is distinct from old.joined_into_id
      or new.joined_xact is distinct from old.joined_xact) and not joined)
    or (old.ended_by in ('branch_move', 'merge') and not joining and not joined
      and (new.ended_by is distinct from old.ended_by or new.valid_until <> old.valid_until))
    or (new.review and not old.review) then
    raise exception 'group_memberships_only_shrink'
      using errcode = 'check_violation', constraint = 'group_memberships_only_shrink';
  end if;
  if joined then
    if old.valid_from >= old.valid_until
      or new.joined_xact is distinct from pg_current_xact_id()
      or new.student_id <> old.student_id
      or not exists (
        select 1 from group_memberships r
        where r.id = new.joined_into_id
          and r.id <> new.id
          and r.student_id = new.student_id
          and r.group_id = new.group_id
          and r.valid_from < r.valid_until
          and r.valid_until = old.valid_from
      ) then
      raise exception 'group_memberships_join'
        using errcode = 'check_violation', constraint = 'group_memberships_join';
    end if;
  elsif new.valid_until > old.valid_until and not joining then
    if old.ended_by is null
      or old.ended_by not in ('leaving', 'transfer')
      or not membership_cut_taken_back(
        old.ended_by, old.leaving_id, old.ended_by_move_id, old.valid_until, new.valid_until
      )
      or (new.ended_by is not null and new.ended_by not in ('leaving', 'transfer')
        -- 0193: the give-back of a cut over a take-out ends the row at the take-out again.
        and not (new.ended_by = 'taken_out' and new.valid_until = old.taken_out_on))
      or (new.ended_by = 'leaving' and not membership_leaving_stands(new.leaving_id, new.valid_until)) then
      raise exception 'group_memberships_only_shrink'
        using errcode = 'check_violation', constraint = 'group_memberships_only_shrink';
    end if;
  elsif not joining
    and old.ended_by in ('leaving', 'transfer', 'branch_move', 'merge') and new.ended_by is null then
    raise exception 'group_memberships_only_shrink'
      using errcode = 'check_violation', constraint = 'group_memberships_only_shrink';
  end if;
  if new.ended_by in ('withdrawn', 'class_withdrawn') and old.ended_by is distinct from new.ended_by
    and old.valid_from <= coalesce(branch_today(new.branch_id), 'infinity'::date) then
    raise exception 'group_memberships_withdraw_planned'
      using errcode = 'check_violation', constraint = 'group_memberships_withdraw_planned';
  end if;
  if new.leaving_id is not null
    and new.leaving_id is distinct from old.leaving_id
    and not class_membership_leaving_valid(new.student_id, new.leaving_id) then
    raise exception 'group_memberships_leaving'
      using errcode = 'check_violation', constraint = 'group_memberships_leaving';
  end if;
  if (new.ended_by_move_id is not null
      and new.ended_by_move_id is distinct from old.ended_by_move_id
      and not student_move_of(new.student_id, new.ended_by_move_id))
    or (new.ended_by = 'undone'
      and new.ended_by_move_id is distinct from old.written_by_move_id) then
    raise exception 'group_memberships_move'
      using errcode = 'check_violation', constraint = 'group_memberships_move';
  end if;
  if new.valid_until <> old.valid_until and not joining and not joined then
    perform 1 from groups g where g.id = new.group_id for share;
    select g.academic_year_id into year_id from groups g where g.id = new.group_id;
    perform class_year_open(year_id);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- A take-out from a past date voids the entries of the group's journals on or
-- after the date with a reason, as a backdated transfer does (`05`, Group sets,
-- "Take out of the group"; edge/students-classes-groups, the row of the
-- student placed in the wrong group). The void names the group row it ended.

alter table journal_voids add column group_membership_id uuid references group_memberships (id);

alter table journal_voids drop constraint journal_voids_one_source;
alter table journal_voids add constraint journal_voids_one_source check (
  num_nonnulls(
    move_id, leaving_id, branch_move_id, return_status_id, merge_id, group_membership_id
  ) = 1
);

create index journal_voids_group_membership_idx on journal_voids (group_membership_id)
  where group_membership_id is not null;

grant insert (group_membership_id) on journal_voids to sodiq_app;

-- ---------------------------------------------------------------------------
-- The results now read the stretches a student spent in no group of a subject
-- (`noGroupOf`, journal/subject-quarter-lessons.ts): the runs of the class's
-- split or group subjects from the published version (`teaching_load_rows`,
-- `timetable_versions`, through `class_group_subject_runs`) and the student's
-- sex (`students`, the groups open to them). A change of them marks the
-- branch's prepared totals out of date, as 0140 does for every input of the
-- preparation (the inputs check of `speed.database.test.ts`).

create trigger students_report_insert
  after insert on students referencing new table as new_rows
  for each statement execute function report_changed_branch();
-- Of a student only the sex is read (the groups open to them): a rename or any other change of
-- the record leaves the prepared totals as they are, as the closing test of 10.1b holds.
create function students_report_sex() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  found jsonb;
begin
  select jsonb_agg(x) into found from (
    select distinct n.branch_id
    from new_rows n join old_rows o on o.id = n.id
    where n.sex is distinct from o.sex or n.branch_id is distinct from o.branch_id
  ) x;
  if found is not null then
    perform report_changed_rows(found);
  end if;
  return null;
end;
$$;

create trigger students_report_update
  after update on students referencing old table as old_rows new table as new_rows
  for each statement execute function students_report_sex();
create trigger students_report_delete
  after delete on students referencing old table as old_rows
  for each statement execute function report_changed_branch();
-- Of the load rows only those of a published version are read (a draft's rows are not runs).
create function teaching_load_rows_report_published() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  found jsonb;
begin
  if tg_op = 'INSERT' then
    select jsonb_agg(x) into found from (
      select distinct r.branch_id from new_rows r
      join timetable_versions v on v.id = r.version_id and v.status = 'published'
    ) x;
  elsif tg_op = 'DELETE' then
    select jsonb_agg(x) into found from (
      select distinct r.branch_id from old_rows r
      join timetable_versions v on v.id = r.version_id and v.status = 'published'
    ) x;
  else
    select jsonb_agg(x) into found from (
      select r.branch_id from new_rows r
      join timetable_versions v on v.id = r.version_id and v.status = 'published'
      union
      select r.branch_id from old_rows r
      join timetable_versions v on v.id = r.version_id and v.status = 'published'
    ) x;
  end if;
  if found is not null then
    perform report_changed_rows(found);
  end if;
  return null;
end;
$$;

create trigger teaching_load_rows_report_insert
  after insert on teaching_load_rows referencing new table as new_rows
  for each statement execute function teaching_load_rows_report_published();
create trigger teaching_load_rows_report_update
  after update on teaching_load_rows referencing old table as old_rows new table as new_rows
  for each statement execute function teaching_load_rows_report_published();
create trigger teaching_load_rows_report_delete
  after delete on teaching_load_rows referencing old table as old_rows
  for each statement execute function teaching_load_rows_report_published();
create trigger timetable_versions_report_insert
  after insert on timetable_versions referencing new table as new_rows
  for each statement execute function report_changed_branch();
-- Of a version only what `class_group_subject_runs` reads (its status, first day, number and
-- year): its edit lock and every other column leave the prepared totals as they are.
create function timetable_versions_report_runs() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  found jsonb;
begin
  select jsonb_agg(x) into found from (
    select distinct n.branch_id
    from new_rows n join old_rows o on o.id = n.id
    where (n.status, n.starts_on, n.number, n.academic_year_id, n.branch_id)
      is distinct from (o.status, o.starts_on, o.number, o.academic_year_id, o.branch_id)
  ) x;
  if found is not null then
    perform report_changed_rows(found);
  end if;
  return null;
end;
$$;

create trigger timetable_versions_report_update
  after update on timetable_versions referencing old table as old_rows new table as new_rows
  for each statement execute function timetable_versions_report_runs();
create trigger timetable_versions_report_delete
  after delete on timetable_versions referencing old table as old_rows
  for each statement execute function report_changed_branch();
