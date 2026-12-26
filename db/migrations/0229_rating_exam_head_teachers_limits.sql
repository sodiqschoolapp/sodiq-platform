-- The limits of the subject's Head Teachers on the rating exam (the owner, 26
-- December 2026; the permission review of 0228): "exempt" and "not held" stay
-- the Academic Vice Principal's on every path, a correction's too, and a
-- quarter that was ever closed stays a corrector's (`journal_corrector`), as
-- every entry of a reopened journal is (0135). The two guards of 0228 again,
-- with those refusals.

-- ---------------------------------------------------------------------------
-- 1. The exam's date, "not held" and total from the lock: the date and the
-- total an overseer's, "not held" a corrector's (decision 7 of task 8.2).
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
    and not journal_corrector(new.changed_by, new.branch_id, moment)
    and (
      new.not_held <> old.not_held
      or quarter_ever_closed(old.quarter_id)
      or not journal_rating_overseer(new.changed_by, old.journal_id, moment)
    ) then
    raise exception 'journal_locked'
      using errcode = 'check_violation', constraint = 'journal_locked';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. A correction of an entry by the subject's Head Teacher: a score or "did
-- not sit" only, never to or from "exempt", and never in a quarter that was
-- ever closed (those go to the judge, which refuses anyone but a corrector).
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
    and new.kind is distinct from 'exempt'
    and not (tg_op = 'UPDATE' and old.kind is not distinct from 'exempt')
    and not quarter_ever_closed(exam_row.quarter_id)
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
