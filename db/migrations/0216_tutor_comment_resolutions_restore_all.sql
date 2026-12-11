-- 0216 A restore puts back the resolutions of every version of its comments (task 11.59).
--
-- A resolution is stored per version of its comment (0214). A comment resolved and then changed or
-- cleared by its writer keeps the resolution of its earlier version, which no longer counts but is
-- part of the comment's record. 0215 let a restore keep a resolution's moment, but still checked it
-- against the comment as it is now (the version, "for the tutor", not cleared), so a lesson with
-- such a comment could not be restored (code review round 1 of pull request #472). A restore of
-- the comment's lesson in this transaction now checks only that the comment is back in the same
-- branch, and keeps the stored moment. docs/spec/07-journal.md, Entering data, Comments: "A
-- resolution cannot be taken back"; docs/spec/06-timetable.md, Protection.
--
-- Nothing here changes or removes an existing row: the trigger function is replaced.

create or replace function journal_comment_resolutions_write() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  moment timestamptz;
  found_comment record;
  restoring boolean;
begin
  moment := class_tutors_moment();
  if moment is null then
    raise exception 'journal_comment_resolutions_moment'
      using errcode = 'check_violation', constraint = 'journal_comment_resolutions_moment';
  end if;
  select c.branch_id, c.visibility, c.body, c.version, c.lesson_id into found_comment
  from journal_comments c
  where c.id = new.comment_id
  for share;
  if not found or found_comment.branch_id <> new.branch_id then
    raise exception 'journal_comment_resolutions_comment'
      using errcode = 'check_violation', constraint = 'journal_comment_resolutions_comment';
  end if;
  -- A restore of the comment's lesson in this transaction, with the stored moment.
  restoring := found_comment.lesson_id is not null
    and forced_restore_names('lesson', found_comment.lesson_id)
    and new.resolved_at is not null
    and new.resolved_at <= moment
    and new.comment_version <= found_comment.version;
  if restoring then
    return new;
  end if;
  if found_comment.visibility <> 'tutor'
    or found_comment.body is null
    or found_comment.version <> new.comment_version then
    raise exception 'journal_comment_resolutions_comment'
      using errcode = 'check_violation', constraint = 'journal_comment_resolutions_comment';
  end if;
  new.resolved_at := moment;
  return new;
end;
$$;
