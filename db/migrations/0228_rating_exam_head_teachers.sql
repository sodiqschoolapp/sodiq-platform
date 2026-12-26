-- The Head Teacher and the Senior Head Teacher of a journal's subject oversee
-- its rating exam as the Academic Vice Principal does (the owner, 26 December
-- 2026; `07`, Entering data, Rating exam): they set the exam's date and total
-- at any time of an open quarter and correct its entries with a reason. "Exempt"
-- and "not held" stay the Academic Vice Principal's, and a reopened quarter
-- stays a corrector's (`journal_corrector`, 0135), so neither guard changes.
--
-- `journal_corrector` (0122) is shared by every cell, work and comment of the
-- journal; it does not change. The rating exam's two guards ask a function of
-- their own, `journal_rating_overseer`, which adds the subject's Head Teachers.

-- ---------------------------------------------------------------------------
-- 1. Who oversees a journal's rating exam at a moment: a corrector of its
-- branch (the Academic Vice Principal, the Super Admin), or the account's
-- Head Teacher (of the journal's branch) or Senior Head Teacher (any branch)
-- assignment that holds the journal's subject at that moment (`02`, Head
-- Teachers: a subject passes from one to the next at a moment). The API
-- decides the same in `subjectOverseerOf` (`rating.ts`).
create function journal_rating_overseer(account_ref uuid, journal_ref uuid, moment timestamptz)
returns boolean
language sql
stable
set search_path = pg_catalog, public
as $$
  select journal_corrector(account_ref, j.branch_id, moment)
    or exists (
      select 1
      from assignment_subjects s
      join assignments a on a.id = s.assignment_id
      where a.account_id = account_ref
        and s.subject_id = j.subject_id
        and (s.role = 'senior_head_teacher' or s.branch_id = j.branch_id)
        and a.valid_from <= moment
        and (a.valid_until is null or moment < a.valid_until)
        and s.valid_from <= moment
        and (s.valid_until is null or moment < s.valid_until)
    )
  from journals j
  where j.id = journal_ref
$$;

grant execute on function journal_rating_overseer(uuid, uuid, timestamptz) to sodiq_app;

-- ---------------------------------------------------------------------------
-- 2. The exam's date, "not held" and total from the lock: an overseer's. The
-- body of 0227 with `journal_rating_overseer` in place of `journal_corrector`.
-- "Not held" is refused to a Head Teacher by the route (the Academic Vice
-- Principal's, decision 7), as before the lock.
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
    and not journal_rating_overseer(new.changed_by, old.journal_id, moment) then
    raise exception 'journal_locked'
      using errcode = 'check_violation', constraint = 'journal_locked';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. A correction of an entry by the subject's Head Teacher: judged as the
-- judge (`journal_edit_judge`, 0135) judges a corrector's: the quarter open for
-- the journal, a reason, no unlock. Every other write goes to the judge as in
-- 0122, so a correction of the Academic Vice Principal or the Super Admin, a
-- teacher's entry and "exempt" are judged as before.
create or replace function journal_rating_entries_edit_guard() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  exam_row journal_rating_exams;
  moment timestamptz;
begin
  if tg_op = 'DELETE' then
    return old;
  end if;
  select * into exam_row from journal_rating_exams x where x.id = new.rating_exam_id;
  moment := class_tutors_moment();
  if new.changed_how <> 'correction' and moment is not null
    and (new.kind is not distinct from 'exempt'
      or (tg_op = 'UPDATE' and old.kind is not distinct from 'exempt' and new.kind is null))
    and journal_corrector(new.changed_by, new.branch_id, moment) then
    return new;
  end if;
  if new.changed_how = 'correction' and moment is not null
    and not journal_corrector(new.changed_by, new.branch_id, moment)
    and journal_rating_overseer(new.changed_by, exam_row.journal_id, moment) then
    perform quarter_journal_open_guard(exam_row.quarter_id, exam_row.journal_id);
    if length(btrim(coalesce(new.reason, ''))) = 0 then
      raise exception 'journal_correction_reason'
        using errcode = 'check_violation', constraint = 'journal_correction_reason';
    end if;
    return new;
  end if;
  new.changed_how := journal_edit_judge(
    new.branch_id, journal_rating_lock(exam_row.journal_id, exam_row.quarter_id),
    new.changed_how, new.changed_by,
    case when new.changed_how = 'correction' then coalesce(new.reason, '') else '' end,
    null, exam_row.journal_id, exam_row.quarter_id
  );
  return new;
end;
$$;
