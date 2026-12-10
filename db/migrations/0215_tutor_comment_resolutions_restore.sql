-- 0215 A forced delete's restore puts the resolutions of its comments back (task 11.59).
--
-- docs/spec/07-journal.md, Entering data, Comments: "A resolution cannot be taken back." A forced
-- delete of a lesson removes its comments, and their resolutions with them (0214, on delete
-- cascade); the store row now keeps the resolutions beside the comments
-- (`forced-deletes.service.ts`), and a restore of that lesson in the same transaction inserts them
-- again with the moment they were written, never the moment of the restore. Every other insert
-- still takes the moment from `app.now`.
--
-- Nothing here changes or removes an existing row: the trigger function is replaced.

create or replace function journal_comment_resolutions_write() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  moment timestamptz;
  found_comment record;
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
  if not found
    or found_comment.branch_id <> new.branch_id
    or found_comment.visibility <> 'tutor'
    or found_comment.body is null
    or found_comment.version <> new.comment_version then
    raise exception 'journal_comment_resolutions_comment'
      using errcode = 'check_violation', constraint = 'journal_comment_resolutions_comment';
  end if;
  -- A restore of the comment's lesson in this transaction keeps the stored moment.
  if not (
    found_comment.lesson_id is not null
    and forced_restore_names('lesson', found_comment.lesson_id)
    and new.resolved_at is not null
    and new.resolved_at <= moment
  ) then
    new.resolved_at := moment;
  end if;
  return new;
end;
$$;
