-- 0208 No classwork number for a student marked absent or skipped (the
-- owner, 2 December 2026).
--
-- The owner: "Kirmadi and Kelmadi students should never be expected to get a
-- score for CW and the system should not allow for that ... but for HW, it
-- should allow": a student who was not at the lesson did no classwork there,
-- while a homework may still be handed in at a later lesson. This replaces
-- `edge/journal`, row "A student is absent (0) or skipped the lesson (3), and
-- the lesson has a classwork" for classwork ("A number typed there is
-- accepted, counted and marked"), which the owner's `/spec-change` writes
-- again; a homework keeps that row.
--
-- The guard is a constraint trigger checked at the end of the transaction,
-- so that one save may change a mark and clear its classwork numbers in any
-- order (`saveCells` writes the attendance cell first). It looks at the cell
-- written only: a mark of 0 or 3 with a classwork number of the same lesson
-- and student, or a classwork number with a mark of 0 or 3. A homework cell is
-- never checked. Rows stored before this migration are not changed (none is
-- read or written here); such a pair is refused only when one of its two cells
-- is written again, and a cleared number (null) always passes.

create function journal_cells_classwork_absent()
returns trigger
language plpgsql
as $$
declare
  current_mark smallint;
begin
  if new.work_id is null then
    select mark into current_mark from journal_cells
      where lesson_id = new.lesson_id and student_id = new.student_id and work_id is null;
    if current_mark in (0, 3) and exists (
      select 1 from journal_cells c
        join journal_works w on w.id = c.work_id
      where c.lesson_id = new.lesson_id
        and c.student_id = new.student_id
        and c.score is not null
        and w.kind = 'classwork'
    ) then
      raise exception 'journal_cell_classwork_absent'
        using errcode = 'check_violation', constraint = 'journal_cell_classwork_absent';
    end if;
    return null;
  end if;
  if exists (
    select 1 from journal_cells c
      join journal_works w on w.id = c.work_id
    where c.lesson_id = new.lesson_id
      and c.student_id = new.student_id
      and c.work_id = new.work_id
      and c.score is not null
      and w.kind = 'classwork'
  ) and exists (
    select 1 from journal_cells a
    where a.lesson_id = new.lesson_id
      and a.student_id = new.student_id
      and a.work_id is null
      and a.mark in (0, 3)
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
  when (new.mark in (0, 3) or new.score is not null)
  execute function journal_cells_classwork_absent();
