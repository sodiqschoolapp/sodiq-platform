-- 0219 The comments-only guard of cells and works fires on every update (task 11.61, pull
-- request #476, CI of the review).
--
-- 0218 created `journal_cells_a_comments_only` with `update of mark, score` and
-- `journal_works_a_comments_only` with `update of total, not_held`. A trigger that names a column
-- depends on it, and 0189 (the switch to decimal amounts) replaces `score` and `total`: the test
-- that holds 0189 back and applies every later file first (`decimal-switch.test.ts`) could then
-- not run 0189. The guard already returns at once when the value is unchanged, so it fires on
-- every update and names no column.

drop trigger journal_cells_a_comments_only on journal_cells;
create trigger journal_cells_a_comments_only
  before insert or update on journal_cells
  for each row execute function journal_comments_only_guard();

drop trigger journal_works_a_comments_only on journal_works;
create trigger journal_works_a_comments_only
  before insert or update on journal_works
  for each row execute function journal_comments_only_guard();
