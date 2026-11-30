-- 0194 The largest maximum size of a group: 100 students (was 60).
--
-- The owner raised the limit on 30 November 2026: in the Istirohat branch,
-- Moliya (Finance) is taught to three grade-11 classes together as one group
-- of 63 students, which the student import refused. The spec fixes no number;
-- docs/decisions.md, task 3.2a decision 7, and the line of 30 November 2026.
-- GROUP_MAX_SIZE of packages/shared follows. The class limit (0042,
-- CLASS_MAX_SIZE, 60) is unchanged.
--
-- A wider check: every existing row meets it, no row changes. A group row is
-- one per group of a branch and year, a small table, so one step.
alter table groups drop constraint groups_max_size_check;
alter table groups
  add constraint groups_max_size_check check (max_size between 1 and 100);
