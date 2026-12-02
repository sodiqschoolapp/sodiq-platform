-- 0208 Journal rules of 2 December 2026 (task 11.43, pull request #436).
--
-- 1. No classwork number and no "not graded" (a typed "-") for a student
--    marked absent (0) or skipped (3) in the same lesson. The owner, 2
--    December 2026: "Kirmadi and Kelmadi students should never be expected to
--    get a score for CW and the system should not allow for that ... but for
--    HW, it should allow". This replaces `edge/journal`, row "A student is
--    absent (0) or skipped the lesson (3), and the lesson has a classwork",
--    for classwork (Look first 1 of the plan; the owner's `/spec-change`).
--
--    A constraint trigger checked at the end of the transaction, so that one
--    save may change a mark and clear its classwork in any order. It reads the
--    rows as they are at that moment, never `new`, so a cell written and then
--    cleared in one transaction passes. It first takes an advisory lock of
--    (lesson, student): a classwork number and a 0 saved for one student by
--    two transactions at the same moment meet there, and the second one's
--    reads come after the first's commit (read committed: each statement of
--    the function takes a new snapshot), so it sees the other cell and is
--    refused. Every writer writes in the order of `saveCells` (lesson,
--    student, work), and the deferred events fire in the order of the writes,
--    so the locks are taken in one order.
--
--    A homework cell is never checked. Only a write of one of the pair's own
--    cells is checked: a write of a homework, or of another classwork cleared,
--    leaves a pair stored before this migration alone; that pair is refused
--    once its mark or its classwork cell is written again with a value.
--    Nothing here reads, changes or removes a stored row (stop-list item 3).
--
-- 2. Titles of works of at most 100 characters (was 60; the owner, 2 December
--    2026): the four checks are widened without a rewrite, each added under a
--    temporary name `not valid`, validated, the old one dropped and the new one
--    renamed to the old name, so that every map of a constraint name to an
--    error code keeps working.

create function journal_cells_classwork_absent() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  mark_now smallint;
begin
  perform pg_advisory_xact_lock(
    hashtextextended('journal_cells_absent:' || new.lesson_id::text || ':' || new.student_id::text, 0)
  );
  if new.work_id is not null then
    -- The written cell as it is now: a classwork holding a number or "-".
    if not exists (
      select 1 from journal_cells c
        join journal_works w on w.id = c.work_id
      where c.id = new.id
        and w.kind = 'classwork'
        and (c.score is not null or c.not_graded)
    ) then
      return null;
    end if;
  end if;
  select c.mark into mark_now from journal_cells c
    where c.lesson_id = new.lesson_id
      and c.student_id = new.student_id
      and c.work_id is null;
  if mark_now is null or mark_now not in (0, 3) then
    return null;
  end if;
  if exists (
    select 1 from journal_cells c
      join journal_works w on w.id = c.work_id
    where c.lesson_id = new.lesson_id
      and c.student_id = new.student_id
      and w.kind = 'classwork'
      and (c.score is not null or c.not_graded)
  ) then
    raise exception 'journal_cell_classwork_absent'
      using errcode = 'check_violation', constraint = 'journal_cell_classwork_absent';
  end if;
  return null;
end;
$$;

create constraint trigger journal_cells_classwork_absent
  after insert or update on journal_cells
  deferrable initially deferred
  for each row
  when (new.mark in (0, 3) or new.score is not null or new.not_graded)
  execute function journal_cells_classwork_absent();

-- ---------------------------------------------------------------------------
-- Titles of 100.

alter table journal_works
  add constraint journal_works_title_check_100 check (
    title is null or (
      char_length(title) between 1 and 100 and title = btrim(title, E' \t\r\n')
    )
  ) not valid;
alter table journal_works validate constraint journal_works_title_check_100;
alter table journal_works drop constraint journal_works_title_check;
alter table journal_works
  rename constraint journal_works_title_check_100 to journal_works_title_check;

alter table lesson_plan_works
  add constraint lesson_plan_works_title_check_100 check (
    length(btrim(title)) >= 1 and length(title) <= 100
  ) not valid;
alter table lesson_plan_works validate constraint lesson_plan_works_title_check_100;
alter table lesson_plan_works drop constraint lesson_plan_works_title_check;
alter table lesson_plan_works
  rename constraint lesson_plan_works_title_check_100 to lesson_plan_works_title_check;

alter table lesson_plan_master_works
  add constraint lesson_plan_master_works_title_check_100 check (
    length(btrim(title)) >= 1 and length(title) <= 100
  ) not valid;
alter table lesson_plan_master_works validate constraint lesson_plan_master_works_title_check_100;
alter table lesson_plan_master_works drop constraint lesson_plan_master_works_title_check;
alter table lesson_plan_master_works
  rename constraint lesson_plan_master_works_title_check_100 to lesson_plan_master_works_title_check;

alter table past_works
  add constraint past_works_title_check_100 check (
    char_length(title) between 1 and 100 and title = btrim(title)
  ) not valid;
alter table past_works validate constraint past_works_title_check_100;
alter table past_works drop constraint past_works_title_check;
alter table past_works rename constraint past_works_title_check_100 to past_works_title_check;
