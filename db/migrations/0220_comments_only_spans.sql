-- 0220 The quarters in which a subject is comments only, as a set (task 11.61, pull request
-- #476, code round 1, finding 2).
--
-- The readers of lessons and comments left out the lessons of a comments-only quarter with a
-- function asked once per row (`lesson_comments_only`). `.claude/rules/database.md` (per-row
-- functions) asks the read to narrow its rows before such a function. This view gives the
-- quarters in which a subject is comments only, for the subjects that were ever comments only
-- (the partial index of 0218), asking `subject_quarter_switches` once per such subject and
-- quarter; a reader leaves a lesson out with an anti-join on it (`notCommentsOnly`), and no
-- function runs per lesson. It reads through the branch filter of the reader (security
-- invoker). Same rule as `quarter_comments_only`: a quarter is comments only when the switch in
-- force in it says so.

create view comments_only_spans with (security_invoker = true) as
  select q.branch_id, c.subject_id, q.id as quarter_id, q.start_date, q.end_date
  from (
    select distinct s.subject_id from subject_switches s where s.journal_type = 'comments_only'
  ) c
  join quarters q on q.start_date is not null and q.end_date is not null
  cross join lateral subject_quarter_switches(c.subject_id, q.id) w
  where w.journal_type = 'comments_only';

grant select on comments_only_spans to sodiq_app;
