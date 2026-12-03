-- 0210 The classwork guard on a change of value only (task 11.43, pull request #436).
--
-- The classwork guard of 0208 checks an update only when it changes the mark, the number or "not
-- graded" (found by the code review of task 11.43): a write that moves a cell without changing its
-- value (a student merge carrying the merged record's cells, `update … set student_id`) is not a
-- write of the pair, and a pair stored before 0208 stays until one of its cells is written again.
-- An insert is checked as before. The function is the same.

drop trigger journal_cells_classwork_absent on journal_cells;

create constraint trigger journal_cells_classwork_absent
  after update on journal_cells
  deferrable initially deferred
  for each row
  when (
    (new.mark is distinct from old.mark
      or new.score is distinct from old.score
      or new.not_graded is distinct from old.not_graded)
    and (new.mark in (0, 3) or new.score is not null or new.not_graded)
  )
  execute function journal_cells_classwork_absent();

create constraint trigger journal_cells_classwork_absent_insert
  after insert on journal_cells
  deferrable initially deferred
  for each row
  when (new.mark in (0, 3) or new.score is not null or new.not_graded)
  execute function journal_cells_classwork_absent();
