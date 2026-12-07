-- 0213 Reports that a student is not in a group or class, sent from the journal (task 11.56).
--
-- docs/spec/07-journal.md, Entering data, Not in this group (owner, 7 December 2026): "a ⋮ menu
-- holds 'Not in this group' ('Not in this class' in a class journal). It sends a report with an
-- optional message of at most 500 characters to the people who place students ... While a report
-- on a student and journal is open, the row shows 'Reported' and the item cannot be sent again."
-- docs/spec/05-classes-groups-subjects.md, Roster reports: "'Mark handled' closes it and 'Mark
-- new' opens it again; both are audited. A report is never deleted." Approved by the owner in chat
-- on 7 December 2026 (build plan 11.56).
--
-- Nothing here changes or removes an existing row: a new table, its trigger and grants.

-- ---------------------------------------------------------------------------
-- A report stays in the branch of its lesson. Never deleted (no delete grant). The message's bound
-- is ROSTER_REPORT_MESSAGE_MAX of packages/shared (a test compares them).

create table roster_reports (
  id uuid primary key default uuidv7(),
  branch_id uuid not null references branches (id),
  -- No action (From 2.4b-1): a student with a report is never deleted.
  student_id uuid not null,
  journal_id uuid not null references journals (id),
  -- Empty once a forced delete removes the lesson (06, Protection): the report stays (05: "A report
  -- is never deleted"), named by the lesson's date and start kept below.
  lesson_id uuid references lessons (id) on delete set null,
  -- The lesson's date and start, copied by the trigger from the lesson when the report is sent.
  lesson_date date not null,
  lesson_starts_at timestamptz not null,
  sent_by uuid not null references accounts (id),
  -- The sender's staff record in the branch, as the journal names a teacher.
  sent_by_staff uuid not null references staff (id),
  message text constraint roster_reports_message_check check (
    message is null or length(btrim(message)) between 1 and 500
  ),
  -- From the injected clock (the trigger).
  sent_at timestamptz not null,
  -- From the injected clock (the trigger); empty while open.
  handled_at timestamptz,
  handled_by uuid references accounts (id),
  -- Bookkeeping only; no rule reads it.
  created_at timestamptz not null default now(),
  constraint roster_reports_student_fkey foreign key (student_id) references students (id),
  constraint roster_reports_handled_check check ((handled_at is null) = (handled_by is null))
);

-- One open report per student and journal (`07`: "the item cannot be sent again").
create unique index roster_reports_open_key on roster_reports (branch_id, student_id, journal_id)
  where handled_at is null;
-- The reports of a student (a merge, a forced delete's check of the key).
create index roster_reports_student_idx on roster_reports (student_id);
create index roster_reports_branch_sent_idx on roster_reports (branch_id, sent_at desc);
create index roster_reports_journal_idx on roster_reports (journal_id) where handled_at is null;

alter table roster_reports enable row level security;
create policy branch_filter on roster_reports for all to sodiq_app
  using (branch_id = any ((select app_branch_ids())::uuid[]))
  with check (branch_id = any ((select app_branch_ids())::uuid[]));

-- What was sent never changes; the handled mark and, in a merge, the student do.
grant select on roster_reports to sodiq_app;
-- `sent_at`, `lesson_date` and `lesson_starts_at` are in the insert for the generated types; the
-- trigger writes them from the clock and the lesson.
grant insert (
  id, branch_id, student_id, journal_id, lesson_id, lesson_date, lesson_starts_at, sent_by,
  sent_by_staff, message, sent_at
) on roster_reports to sodiq_app;
grant update (student_id, handled_at, handled_by) on roster_reports to sodiq_app;

-- The moments from the injected clock; the student changes only to the other record of a merge
-- written in this transaction, and alone (as student_notes_write of 0211). For every user. Runs as
-- the invoker.
create function roster_reports_write() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  moment timestamptz;
begin
  if tg_op = 'UPDATE' and new.student_id is distinct from old.student_id then
    if (to_jsonb(new) - 'student_id') is distinct from (to_jsonb(old) - 'student_id')
      or not student_merge_here(old.student_id, new.student_id) then
      raise exception 'roster_reports_merge'
        using errcode = 'check_violation', constraint = 'roster_reports_merge';
    end if;
    return new;
  end if;
  -- A forced delete of the lesson empties the reference (on delete set null) and nothing else.
  if tg_op = 'UPDATE' and old.lesson_id is not null and new.lesson_id is null
    and (to_jsonb(new) - 'lesson_id') is not distinct from (to_jsonb(old) - 'lesson_id') then
    return new;
  end if;
  moment := class_tutors_moment();
  if moment is null then
    raise exception 'roster_reports_moment'
      using errcode = 'check_violation', constraint = 'roster_reports_moment';
  end if;
  if tg_op = 'INSERT' then
    select l.lesson_date, l.starts_at into new.lesson_date, new.lesson_starts_at
    from lessons l where l.id = new.lesson_id;
    if new.lesson_date is null then
      raise exception 'roster_reports_lesson'
        using errcode = 'check_violation', constraint = 'roster_reports_lesson';
    end if;
    new.sent_at := moment;
    new.handled_at := null;
    new.handled_by := null;
    return new;
  end if;
  if (new.handled_at is null) = (old.handled_at is null) then
    -- No change of state: the stored moment and person stay.
    new.handled_at := old.handled_at;
    new.handled_by := old.handled_by;
    return new;
  end if;
  if new.handled_at is not null then
    new.handled_at := moment;
  else
    new.handled_by := null;
  end if;
  return new;
end;
$$;

create trigger roster_reports_write
  before insert or update on roster_reports
  for each row execute function roster_reports_write();
