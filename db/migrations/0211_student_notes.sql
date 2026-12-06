-- 0211 Notes on a student, not tied to a lesson (task 11.53).
--
-- docs/spec/04-people.md, Notes on a student (owner, 6 December 2026): "A note is a comment on the
-- student that is not tied to a lesson or a mark: a text of at most 1000 characters, 'staff only'
-- or 'visible to parents'. The Super Admin, the Academic Vice Principal, the Principal and the
-- Head Tutor write notes on the students of their branch ... Only its author edits it; the
-- author, the Academic Vice Principal and the Super Admin archive it and restore it." `10`, The
-- parents' digest: "notes on the child marked 'visible to parents', with the date they were
-- written". Approved by the owner in chat on 6 December 2026 (build plan 11.53).
--
-- Nothing here changes or removes an existing row: a new table, its trigger and grants, and the
-- digest's check of entry kinds widened by one kind.

-- ---------------------------------------------------------------------------
-- A note stays in the branch where it was written, as a reason of absence (0113): a student who
-- moves to another branch leaves it there. Archived, never deleted (no delete grant). The text's
-- bound is STUDENT_NOTE_MAX_LENGTH of packages/shared (a test compares them).

create table student_notes (
  id uuid primary key default uuidv7(),
  branch_id uuid not null references branches (id),
  -- No action (From 2.4b-1): a student with a note is never deleted.
  student_id uuid not null,
  body text not null constraint student_notes_body_check check (
    length(btrim(body)) between 1 and 1000
  ),
  visibility text not null constraint student_notes_visibility_check check (
    visibility in ('staff', 'parents')
  ),
  -- Set by the trigger: 1 on insert, one more on each change of the text, the visibility or the
  -- archive. A write names the version it read (the route).
  version integer not null constraint student_notes_version_check check (version >= 1),
  written_by uuid not null references accounts (id),
  -- From the injected clock (the trigger).
  written_at timestamptz not null,
  changed_by uuid not null references accounts (id),
  -- From the injected clock (the trigger); the digest's period compares it.
  changed_at timestamptz not null,
  -- From the injected clock (the trigger); empty while active.
  archived_at timestamptz,
  archived_by uuid references accounts (id),
  -- Bookkeeping only; no rule reads it.
  created_at timestamptz not null default now(),
  constraint student_notes_student_fkey foreign key (student_id) references students (id),
  constraint student_notes_archived_check check ((archived_at is null) = (archived_by is null))
);

create index student_notes_student_idx on student_notes (student_id);
create index student_notes_branch_student_idx on student_notes (branch_id, student_id);

alter table student_notes enable row level security;
create policy branch_filter on student_notes for all to sodiq_app
  using (branch_id = any ((select app_branch_ids())::uuid[]))
  with check (branch_id = any ((select app_branch_ids())::uuid[]));

-- The author and the moment written never change; the student only in a merge (below).
grant select on student_notes to sodiq_app;
grant insert (id, branch_id, student_id, body, visibility, written_by, changed_by)
  on student_notes to sodiq_app;
grant update (student_id, body, visibility, changed_by, archived_at, archived_by)
  on student_notes to sodiq_app;

-- The moments from the injected clock; the version; the student changes only to the other
-- record of a merge written in this transaction, and alone (as student_absence_reasons_write of
-- 0113). For every user. Runs as the invoker.
create function student_notes_write() returns trigger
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
    new.version := old.version;
    new.archived_at := old.archived_at;
    new.archived_by := old.archived_by;
    return new;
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

create trigger student_notes_write
  before insert or update on student_notes
  for each row execute function student_notes_write();

-- ---------------------------------------------------------------------------
-- The digest lists a note visible to parents as it lists a comment (`10`): a kind of its own, so
-- that an entry names its row's table.

alter table digest_entries drop constraint digest_entries_kind_check;
alter table digest_entries add constraint digest_entries_kind_check check (
  kind in ('attendance', 'score', 'rating', 'comment', 'note')
) not valid;
alter table digest_entries validate constraint digest_entries_kind_check;
