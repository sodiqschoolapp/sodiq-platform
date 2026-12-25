-- 0227 The rating exam's total (the owner's spec change of 25 December 2026,
-- approved in chat with the change applied in the same session).
--
-- 07, Entering data, Rating exam: "Like a work, the exam has a total, which the
-- journal's teacher or the Academic Vice Principal sets: 100 until it is
-- changed. Each student gets one score from 0 up to the total. The total and
-- the score follow the rules of 'The total' below, and the exam counts as its
-- percent: score ÷ total × 100." edge/calculation, "The rating exam" and "The
-- total of a rating exam is changed after scores were entered, or one exam is
-- shared by several classes".
--
-- What this migration does:
-- 1. `journal_rating_exams.total`, a `work_amount` of 1 or more, 100 by
--    default: every existing exam gets 100, which is what its scores were out
--    of, so no score, stored result or closed quarter changes (the owner's
--    approval, stop-list item 3, 25 December 2026). A column with a constant
--    default rewrites no row.
-- 2. `journal_rating_entries.score` and the history's `score_before` and
--    `score_after` become `work_amount` (0188): two digits after the point,
--    refused, never rounded, beyond. The check of 0 to 100 goes: the upper
--    limit is now the exam's total, read in a trigger, since a check cannot
--    read another row. The two tables are small (one entry per student, rating
--    subject and quarter), so the type change is one step, not the two of
--    0188 and 0189. The running version reads a `numeric` as a JS number
--    (`database.ts`) and writes whole numbers from 0 to 100, which the new
--    type takes, so it works on this schema while the deploy runs.
-- 3. The history of the exam row keeps the total before and after.
-- 4. A total is a setting of the exam, as its date is: it follows the date's
--    lock (`journal_rating_exams_edit_guard`) and closed and reopened quarters
--    (`journal_closed_quarter`), and a change is refused while a stored score
--    is above the new total (`journal_rating_total_below`), as a work's is
--    (`journal_work_total_below`, 0119). A score above the exam's total is
--    refused (`journal_rating_above_total`).

-- ---------------------------------------------------------------------------
-- 1. The total.
alter table journal_rating_exams
  add column total work_amount not null default 100
    constraint journal_rating_exams_total_check check (total >= 1);

grant insert (total), update (total) on journal_rating_exams to sodiq_app;

-- ---------------------------------------------------------------------------
-- 2. Scores with two digits after the point. The comments-only trigger names
-- `score` in its column list, which a type change refuses: it is dropped and
-- created again as it was (0218).
drop trigger journal_rating_entries_a_comments_only on journal_rating_entries;

alter table journal_rating_entries
  drop constraint journal_rating_entries_score_check,
  alter column score type work_amount;

create trigger journal_rating_entries_a_comments_only
  before insert or update of kind, score on journal_rating_entries
  for each row execute function journal_comments_only_guard();

alter table journal_rating_history
  alter column score_before type work_amount,
  alter column score_after type work_amount,
  add column total_before work_amount,
  add column total_after work_amount;

-- ---------------------------------------------------------------------------
-- A score is from 0 up to the exam's total (the domain holds 0 and the two
-- digits). The exam row is read `for share`, so a change of its total, which
-- holds the row for update, waits for the entry or is waited for.
create function journal_rating_entries_total_guard() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  exam_total work_amount;
begin
  if new.kind is distinct from 'score' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.kind is not distinct from old.kind
    and new.score is not distinct from old.score then
    return new;
  end if;
  select x.total into exam_total from journal_rating_exams x
    where x.id = new.rating_exam_id for share;
  if new.score > exam_total then
    raise exception 'journal_rating_above_total'
      using errcode = 'check_violation', constraint = 'journal_rating_above_total';
  end if;
  return new;
end;
$$;

create trigger journal_rating_entries_total_guard
  before insert or update on journal_rating_entries
  for each row execute function journal_rating_entries_total_guard();

-- A total below a stored score is refused, as a work's total is
-- (`journal_work_total_below`, 0119); the entries are locked first, so an
-- entry written meanwhile waits on them or on the exam row.
create function journal_rating_exams_total_guard() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.total is not distinct from old.total then
    return new;
  end if;
  perform 1 from journal_rating_entries e
    where e.rating_exam_id = new.id and e.kind = 'score'
    for share;
  if exists (
    select 1 from journal_rating_entries e
    where e.rating_exam_id = new.id and e.kind = 'score' and e.score > new.total
  ) then
    raise exception 'journal_rating_total_below'
      using errcode = 'check_violation', constraint = 'journal_rating_total_below';
  end if;
  return new;
end;
$$;

create trigger journal_rating_exams_total_guard
  before update on journal_rating_exams
  for each row execute function journal_rating_exams_total_guard();

-- ---------------------------------------------------------------------------
-- 3. The history of the exam row: the total with the date and "not held".
-- Same name as 0120; the row written at the first write of an entry, with no
-- date, not "not held" and the total 100, still changes nothing to show.
create or replace function journal_rating_exams_history() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and new.exam_date is not distinct from old.exam_date
    and new.not_held = old.not_held and new.total = old.total then
    return null;
  end if;
  if tg_op = 'INSERT' and new.exam_date is null and not new.not_held and new.total = 100 then
    return null;
  end if;
  insert into journal_rating_history (
    branch_id, rating_exam_id, journal_id, quarter_id, version, date_before, date_after,
    not_held_before, not_held_after, total_before, total_after, changed_by, changed_how,
    changed_at
  ) values (
    new.branch_id, new.id, new.journal_id, new.quarter_id, new.version,
    case when tg_op = 'UPDATE' then old.exam_date end, new.exam_date,
    case when tg_op = 'UPDATE' then old.not_held end, new.not_held,
    case when tg_op = 'UPDATE' then old.total end, new.total,
    new.changed_by, 'entry', new.changed_at
  );
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The total follows the lock of the exam's date (0122): from the lock only
-- the Academic Vice Principal or the Super Admin changes the exam's date,
-- "not held" and total. Same name and signature as 0122; only the first test
-- names the total.
create or replace function journal_rating_exams_edit_guard() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  moment timestamptz;
  lock_at timestamptz;
begin
  if new.exam_date is not distinct from old.exam_date and new.not_held = old.not_held
    and new.total = old.total then
    return new;
  end if;
  moment := class_tutors_moment();
  if moment is null then
    if session_user = 'sodiq_app' then
      raise exception 'journal_cell_moment'
        using errcode = 'check_violation', constraint = 'journal_cell_moment';
    end if;
    return new;
  end if;
  lock_at := journal_rating_lock(old.journal_id, old.quarter_id);
  if lock_at is not null and moment >= lock_at
    and not journal_corrector(new.changed_by, new.branch_id, moment) then
    raise exception 'journal_locked'
      using errcode = 'check_violation', constraint = 'journal_locked';
  end if;
  return new;
end;
$$;

-- The total in a closed quarter is refused, and in a reopened one is a
-- corrector's, as the date is. The body of 0186 with the total added to the
-- exam row's compare; nothing else changes.
create or replace function journal_closed_quarter()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  row_new jsonb;
  row_old jsonb;
  quarter_ref uuid;
  journal_ref uuid;
  lesson_ref uuid;
begin
  -- The homework move of 0186 (the migrator only) is checked by the migration.
  if journal_homework_move_on() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    -- A person's delete goes through the judge (`deleted`), which checks it.
    return old;
  end if;
  row_new := to_jsonb(new);
  if tg_op = 'UPDATE' then
    row_old := to_jsonb(old);
    if (row_new - array['student_id', 'lesson_id']) = (row_old - array['student_id', 'lesson_id']) then
      return new;
    end if;
  end if;
  if tg_table_name = 'journal_rating_exams' then
    if (row_new -> 'exam_date', row_new -> 'not_held', row_new -> 'total')
      is not distinct from (row_old -> 'exam_date', row_old -> 'not_held', row_old -> 'total') then
      return new;
    end if;
    quarter_ref := (row_new ->> 'quarter_id')::uuid;
    journal_ref := (row_new ->> 'journal_id')::uuid;
    perform quarter_journal_open_guard(quarter_ref, journal_ref);
    -- The exam's date, "not held" and total in a reopened quarter: a corrector's only.
    if quarter_ever_closed(quarter_ref) and not journal_corrector(
      (row_new ->> 'changed_by')::uuid, new.branch_id, class_tutors_moment()
    ) and class_tutors_moment() is not null then
      raise exception 'journal_locked'
        using errcode = 'check_violation', constraint = 'journal_locked';
    end if;
    return new;
  end if;
  if coalesce(row_new ->> 'changed_how', '') not in (
    'entry', 'offline_entry', 'not_held', 'carry', 'deleted', 'undo', 'late_entry', 'correction'
  ) then
    return new;
  end if;
  if row_new ->> 'rating_exam_id' is not null then
    select x.quarter_id, x.journal_id into quarter_ref, journal_ref from journal_rating_exams x
      where x.id = (row_new ->> 'rating_exam_id')::uuid;
  else
    lesson_ref := (row_new ->> 'lesson_id')::uuid;
    quarter_ref := lesson_quarter(lesson_ref);
    journal_ref := lesson_journal(lesson_ref);
  end if;
  perform quarter_journal_open_guard(quarter_ref, journal_ref);
  perform journal_reopened_check(
    quarter_ref, journal_ref, lesson_ref, row_new ->> 'changed_how',
    (row_new ->> 'changed_by')::uuid, journal_correction_reason()
  );
  return new;
end
$function$;

-- ---------------------------------------------------------------------------
-- Every PL/pgSQL function is compiled again (0189): a session of the running
-- version keeps a compiled function that holds `score` as `smallint`, and its
-- next write would fail ("type of parameter … does not match that when
-- preparing the plan").
do $$
declare
  found regprocedure;
  found_cost real;
begin
  for found, found_cost in
    select p.oid::regprocedure, p.procost
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    where n.nspname = 'public' and l.lanname = 'plpgsql'
  loop
    execute format('alter function %s cost %s', found, found_cost);
  end loop;
end;
$$;
