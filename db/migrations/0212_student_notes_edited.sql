-- 0212 The moment a note's text or visibility last changed (task 11.53).
--
-- `04`, Notes on a student: "A note shows who wrote it and when, and 'edited' after a change."
-- 0211 counts an archive and a restore in `version` and `changed_at` too, so neither tells an
-- edit; `edited_at` is set by the trigger only when the text or the visibility changes. Written in
-- the same pull request as 0211, before any row exists; nothing here changes or removes a row.

alter table student_notes add column edited_at timestamptz;

create or replace function student_notes_write() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  moment timestamptz;
begin
  if tg_op = 'UPDATE' and new.student_id is distinct from old.student_id then
    if (to_jsonb(new) - 'student_id') is distinct from (to_jsonb(old) - 'student_id')
      or not student_merge_here(old.student_id, new.student_id) then
      raise exception 'student_notes_merge'
        using errcode = 'check_violation', constraint = 'student_notes_merge';
    end if;
    return new;
  end if;
  moment := class_tutors_moment();
  if moment is null then
    raise exception 'student_notes_moment'
      using errcode = 'check_violation', constraint = 'student_notes_moment';
  end if;
  if tg_op = 'INSERT' then
    new.version := 1;
    new.written_at := moment;
    new.changed_at := moment;
    new.edited_at := null;
    new.archived_at := null;
    new.archived_by := null;
    return new;
  end if;
  new.written_by := old.written_by;
  new.written_at := old.written_at;
  if new.body is not distinct from old.body
    and new.visibility = old.visibility
    and (new.archived_at is null) = (old.archived_at is null) then
    -- A write that changes nothing: no version, no moment, no author.
    new.changed_by := old.changed_by;
    new.changed_at := old.changed_at;
    new.edited_at := old.edited_at;
    new.version := old.version;
    new.archived_at := old.archived_at;
    new.archived_by := old.archived_by;
    return new;
  end if;
  if new.body is distinct from old.body or new.visibility <> old.visibility then
    new.edited_at := moment;
  else
    new.edited_at := old.edited_at;
  end if;
  if new.archived_at is not null and old.archived_at is null then
    new.archived_at := moment;
  elsif new.archived_at is not null then
    new.archived_at := old.archived_at;
    new.archived_by := old.archived_by;
  end if;
  new.version := old.version + 1;
  new.changed_at := moment;
  return new;
end;
$$;

-- The trigger writes the version and the moments; an insert names them (as journal_comments,
-- 0120), with what the trigger then replaces.
grant insert (version, written_at, changed_at) on student_notes to sodiq_app;
