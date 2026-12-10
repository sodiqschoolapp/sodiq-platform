-- 0214 Comments for the tutor; "other" and a required text in a reason of absence (task 11.59).
--
-- docs/spec/07-journal.md, Entering data, Comments (owner, 10 December 2026): "Each comment is
-- 'staff only', 'visible to parents' or 'for the tutor' ... It is open until the Tutor or Class
-- teacher of the class the student is in today (an acting one while set) resolves it with a note
-- of what was done, required, at most 500 characters ... A resolution cannot be taken back ... A
-- resolution is not data on a lesson ... A change of the text or of the choice ends the
-- resolution." docs/spec/edge-cases/journal.md, A Tutor records why a student was absent: "a
-- category (illness, family, permitted by the school, unexcused, unknown, other), a text of 1 to
-- 500 characters, required whatever the category ... a reason saved before without a text keeps
-- it until it is next changed". Approved by the owner in chat on 10 December 2026 (build plan
-- 11.59).
--
-- Nothing here changes or removes an existing row: two checks widened, a table, two triggers.

-- ---------------------------------------------------------------------------
-- The third choice of a journal comment. The history (journal_comment_history) and the voids
-- (journal_voids) keep the visibility as text with no check of their own.

alter table journal_comments drop constraint journal_comments_visibility_check;
alter table journal_comments add constraint journal_comments_visibility_check check (
  visibility in ('staff', 'parents', 'tutor')
);

-- ---------------------------------------------------------------------------
-- A resolution names the comment and the version it resolved: a later change of the comment
-- (a new version) ends it, with no write here, and a change back to "for the tutor" is open
-- again. Never changed and never deleted by the application (no update or delete grant); a
-- forced delete of the lesson removes it with its comment (on delete cascade, run as the
-- owner, as journal_voids). No student column: a merge moves the comment, and the resolution
-- follows it. The note's bound is TUTOR_COMMENT_NOTE_MAX of packages/shared (a test compares).

create table journal_comment_resolutions (
  id uuid primary key default uuidv7(),
  branch_id uuid not null references branches (id),
  comment_id uuid not null,
  comment_version integer not null,
  note text not null constraint journal_comment_resolutions_note_check check (
    length(btrim(note)) between 1 and 500 and length(note) <= 500
  ),
  resolved_by uuid not null references accounts (id),
  -- From the injected clock (the trigger).
  resolved_at timestamptz not null,
  -- Bookkeeping only; no rule reads it.
  created_at timestamptz not null default now(),
  constraint journal_comment_resolutions_comment_fkey foreign key (comment_id)
    references journal_comments (id) on delete cascade,
  -- One resolution per version of a comment.
  constraint journal_comment_resolutions_key unique (branch_id, comment_id, comment_version)
);

create index journal_comment_resolutions_comment_idx on journal_comment_resolutions (comment_id);

alter table journal_comment_resolutions enable row level security;
create policy branch_filter on journal_comment_resolutions for all to sodiq_app
  using (branch_id = any ((select app_branch_ids())::uuid[]))
  with check (branch_id = any ((select app_branch_ids())::uuid[]));

grant select on journal_comment_resolutions to sodiq_app;
-- `resolved_at` is in the insert for the generated types; the trigger writes it from the clock.
grant insert (id, branch_id, comment_id, comment_version, note, resolved_by, resolved_at)
  on journal_comment_resolutions to sodiq_app;

-- The comment is locked `for share` (a change of it waits, or this waits for the change) and
-- must be of the same branch, "for the tutor", not cleared and at the version named. The moment
-- from `app.now`. For every user. Runs as the invoker: the comment is read through the branch
-- filter, so a comment of another branch is not found.
create function journal_comment_resolutions_write() returns trigger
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
  select c.branch_id, c.visibility, c.body, c.version into found_comment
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
  new.resolved_at := moment;
  return new;
end;
$$;

create trigger journal_comment_resolutions_write
  before insert on journal_comment_resolutions
  for each row execute function journal_comment_resolutions_write();

-- ---------------------------------------------------------------------------
-- A reason of absence: the category "other", and a text whenever a set reason's category or
-- text changes. A reason saved before with an empty text keeps it through a change that
-- touches neither (a file, a merge): the check is a trigger, not a constraint, so no stored row
-- is refused. ABSENCE_REASON_NOTE_MAX of packages/shared keeps the bound of 0113.

alter table student_absence_reasons drop constraint student_absence_reasons_category_check;
alter table student_absence_reasons add constraint student_absence_reasons_category_check check (
  category in ('illness', 'family', 'school_permitted', 'unexcused', 'unknown', 'other')
);

create function student_absence_reasons_note() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.category is not null
    and btrim(new.note) = ''
    and (tg_op = 'INSERT'
      or new.category is distinct from old.category
      or new.note is distinct from old.note) then
    raise exception 'student_absence_reasons_note'
      using errcode = 'check_violation', constraint = 'student_absence_reasons_note';
  end if;
  return new;
end;
$$;

create trigger student_absence_reasons_note
  before insert or update of category, note on student_absence_reasons
  for each row execute function student_absence_reasons_note();
