-- 0218 Comments-only journals (task 11.61, pull request #476).
--
-- 05, Subject: "journal type (graded, attendance only or comments only)".
-- 07, Comments-only journals: "there is no attendance, no work, no rating
-- exam, no quarter results". edge/journal, Comments-only journals: a change
-- to comments only in a started quarter shows the entries of the quarters it
-- reaches, in every branch, per quarter and kind, and takes Keep ("stores
-- them unchanged; while the subject is comments only they are not shown and
-- not counted anywhere, and a later change back brings them back as they
-- were") or Delete ("removes them, with the comments on those cells, and is
-- the Super Admin's only, with a reason (a forced delete)"); "A closed
-- quarter is never reached by a change."
--
-- The plan approved on pull request #476 with corrections 1 to 5: no row
-- changes (decision 4); kept entries are hidden on read from the switch log
-- by one function, `lesson_comments_only`.

-- ---------------------------------------------------------------------------
-- The third journal type.

alter table subjects drop constraint subjects_journal_type_check;
alter table subjects add constraint subjects_journal_type_check check (
  journal_type in ('graded', 'attendance_only', 'comments_only')
);

alter table subject_switches add constraint subject_switches_journal_type_check check (
  journal_type in ('graded', 'attendance_only', 'comments_only')
);

-- The cheap first test of `lesson_comments_only`: most subjects were never
-- comments only.
create index subject_switches_comments_only_idx on subject_switches (subject_id)
  where journal_type = 'comments_only';

-- ---------------------------------------------------------------------------
-- The one reader of "comments only" for a quarter and for a day of a
-- branch (decision 4). PL/pgSQL with the cheap test first
-- (`.claude/rules/database.md`, per-row functions). Run as the invoker.

create function quarter_comments_only(subject_ref uuid, quarter_ref uuid) returns boolean
language plpgsql
stable
set search_path = pg_catalog, public
as $$
begin
  if subject_ref is null or quarter_ref is null or not exists (
    select 1 from subject_switches s
    where s.subject_id = subject_ref and s.journal_type = 'comments_only'
  ) then
    return false;
  end if;
  return coalesce(
    (select w.journal_type = 'comments_only' from subject_quarter_switches(subject_ref, quarter_ref) w),
    false
  );
end;
$$;

grant execute on function quarter_comments_only(uuid, uuid) to sodiq_app;

-- A day in no dated quarter of the branch is not comments only.
create function lesson_comments_only(subject_ref uuid, branch_ref uuid, day date) returns boolean
language plpgsql
stable
set search_path = pg_catalog, public
as $$
declare
  quarter_ref uuid;
begin
  if subject_ref is null or not exists (
    select 1 from subject_switches s
    where s.subject_id = subject_ref and s.journal_type = 'comments_only'
  ) then
    return false;
  end if;
  select q.id into quarter_ref from quarters q
    where q.branch_id = branch_ref and q.start_date <= day and q.end_date >= day
    order by q.start_date
    limit 1;
  return quarter_comments_only(subject_ref, quarter_ref);
end;
$$;

grant execute on function lesson_comments_only(uuid, uuid, date) to sodiq_app;

-- The same for a stored lesson.
create function lesson_id_comments_only(lesson_ref uuid) returns boolean
language plpgsql
stable
set search_path = pg_catalog, public
as $$
declare
  lesson_row record;
begin
  select l.subject_id, l.branch_id, l.lesson_date into lesson_row from lessons l where l.id = lesson_ref;
  if not found then
    return false;
  end if;
  return lesson_comments_only(lesson_row.subject_id, lesson_row.branch_id, lesson_row.lesson_date);
end;
$$;

grant execute on function lesson_id_comments_only(uuid) to sodiq_app;

-- ---------------------------------------------------------------------------
-- A person's write of an entry on a comments-only lesson or quarter is
-- refused (plan item 3, decision 5). Only a write that sets a value by a
-- person (`changed_how` of an entry, a late entry, a correction, an offline
-- entry, "not held", an undo) is refused: the system paths that write kept
-- rows back or move them (an exemption given back, a cancellation, a
-- transfer, a leaving, a restore, a carry, a homework move, a student merge)
-- and every clearing and delete go through. A note is allowed.

create function journal_comments_only_guard() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  person constant text[] := array[
    'entry', 'late_entry', 'correction', 'offline_entry', 'not_held', 'undo'
  ];
  lesson_ref uuid;
  exam_ref uuid;
  exam_row record;
  refused boolean := false;
begin
  if journal_homework_move_on() then
    return new;
  end if;
  if tg_table_name = 'journal_cells' then
    if new.mark is null and new.score is null then
      return new;
    end if;
    if tg_op = 'UPDATE' and new.mark is not distinct from old.mark
      and new.score is not distinct from old.score then
      return new;
    end if;
    if not (new.changed_how = any (person)) then
      return new;
    end if;
    lesson_ref := new.lesson_id;
  elsif tg_table_name = 'journal_works' then
    if tg_op = 'UPDATE' and (
      (new.total is not distinct from old.total and new.not_held = old.not_held)
      or (new.total is null and not new.not_held)
    ) then
      return new;
    end if;
    if not (new.changed_how = any (person)) then
      return new;
    end if;
    lesson_ref := new.lesson_id;
  elsif tg_table_name = 'journal_comments' then
    if new.target = 'note' or new.body is null then
      return new;
    end if;
    if tg_op = 'UPDATE' and new.body is not distinct from old.body
      and new.visibility = old.visibility then
      return new;
    end if;
    if not (new.changed_how = any (person)) then
      return new;
    end if;
    lesson_ref := new.lesson_id;
    exam_ref := new.rating_exam_id;
  elsif tg_table_name = 'journal_rating_entries' then
    if new.kind is null then
      return new;
    end if;
    if tg_op = 'UPDATE' and new.kind is not distinct from old.kind
      and new.score is not distinct from old.score then
      return new;
    end if;
    if not (new.changed_how = any (person)) then
      return new;
    end if;
    exam_ref := new.rating_exam_id;
  elsif tg_table_name = 'journal_rating_exams' then
    -- Only "not held" is an entry of the exam; its date is not.
    if not new.not_held or (tg_op = 'UPDATE' and old.not_held) then
      return new;
    end if;
    refused := quarter_comments_only(
      (select j.subject_id from journals j where j.id = new.journal_id), new.quarter_id
    );
  end if;
  if lesson_ref is not null then
    refused := lesson_id_comments_only(lesson_ref);
  elsif exam_ref is not null then
    select j.subject_id, x.quarter_id into exam_row
      from journal_rating_exams x join journals j on j.id = x.journal_id
      where x.id = exam_ref;
    refused := quarter_comments_only(exam_row.subject_id, exam_row.quarter_id);
  end if;
  if refused then
    raise exception 'journal_comments_only'
      using errcode = 'check_violation', constraint = 'journal_comments_only';
  end if;
  return new;
end;
$$;

-- Named to run before the other BEFORE triggers of each table, so that the
-- refusal names the journal type, not a lock or a period.
create trigger journal_cells_a_comments_only
  before insert or update of mark, score on journal_cells
  for each row execute function journal_comments_only_guard();
create trigger journal_works_a_comments_only
  before insert or update of total, not_held on journal_works
  for each row execute function journal_comments_only_guard();
create trigger journal_comments_a_comments_only
  before insert or update of body, visibility on journal_comments
  for each row execute function journal_comments_only_guard();
create trigger journal_rating_entries_a_comments_only
  before insert or update of kind, score on journal_rating_entries
  for each row execute function journal_comments_only_guard();
create trigger journal_rating_exams_a_comments_only
  before insert or update of not_held on journal_rating_exams
  for each row execute function journal_comments_only_guard();

-- ---------------------------------------------------------------------------
-- The entries a change to comments only reaches (plan item 4, correction 1):
-- every quarter the change reaches that is not closed, in every branch, as
-- `subject_quarter_switches` reaches them (dated, ending on or after the
-- change day, of the number or later, or of a later year). An entry is an
-- attendance cell with a mark, a work with a total or "not held" (classwork
-- or homework), a work cell with a score (its work's kind), a rating entry
-- with a kind and a rating exam "not held" (`rating`). One row per entry, so
-- that the counts and the Delete read the same rows (correction of the plan
-- review, item 7). Run as the invoker: the Delete reads it with every branch
-- in its transaction; the counts read it through the definer below.

create function subject_comments_only_rows(subject_ref uuid, from_quarter smallint, moment timestamptz)
returns table (
  branch_id uuid,
  quarter_id uuid,
  quarter_number smallint,
  kind text,
  source text,
  row_id uuid,
  lesson_id uuid,
  rating_exam_id uuid
)
language sql
stable
set search_path = pg_catalog, public
as $$
  with reached as (
    select q.id, q.branch_id, q.number, q.start_date, q.end_date, q.academic_year_id
    from quarters q
    join academic_years y on y.id = q.academic_year_id
    join branches b on b.id = q.branch_id
    where q.start_date is not null
      and q.end_date >= (moment at time zone b.time_zone)::date
      and (q.number >= from_quarter or y.start_date > (moment at time zone b.time_zone)::date)
      and not quarter_is_closed(q.id)
  ), quarter_lessons as (
    select r.id as quarter_id, r.branch_id, r.number, l.id as lesson_id
    from reached r
    join lessons l on l.branch_id = r.branch_id and l.subject_id = subject_ref
      and l.lesson_date between r.start_date and r.end_date
  ), quarter_exams as (
    select r.id as quarter_id, r.branch_id, r.number, x.id as exam_id, x.not_held
    from reached r
    join journals j on j.academic_year_id = r.academic_year_id and j.branch_id = r.branch_id
      and j.subject_id = subject_ref
    join journal_rating_exams x on x.journal_id = j.id and x.quarter_id = r.id
  )
  select ql.branch_id, ql.quarter_id, ql.number::smallint, 'attendance', 'cell', c.id, ql.lesson_id,
    null::uuid
  from quarter_lessons ql
  join journal_cells c on c.lesson_id = ql.lesson_id
  where c.work_id is null and c.mark is not null
  union all
  select ql.branch_id, ql.quarter_id, ql.number::smallint, w.kind, 'work', w.id, ql.lesson_id, null
  from quarter_lessons ql
  join journal_works w on w.lesson_id = ql.lesson_id
  where w.total is not null or w.not_held
  union all
  select ql.branch_id, ql.quarter_id, ql.number::smallint, w.kind, 'cell', c.id, ql.lesson_id, null
  from quarter_lessons ql
  join journal_cells c on c.lesson_id = ql.lesson_id
  join journal_works w on w.id = c.work_id
  where c.score is not null
  union all
  select qe.branch_id, qe.quarter_id, qe.number::smallint, 'rating', 'rating_entry', e.id, null,
    qe.exam_id
  from quarter_exams qe
  join journal_rating_entries e on e.rating_exam_id = qe.exam_id
  where e.kind is not null
  union all
  select qe.branch_id, qe.quarter_id, qe.number::smallint, 'rating', 'rating_exam', qe.exam_id, null,
    qe.exam_id
  from quarter_exams qe
  where qe.not_held
$$;

grant execute on function subject_comments_only_rows(uuid, smallint, timestamptz) to sodiq_app;

-- The counts per quarter number and kind, in every branch (plan item 4,
-- decision 2, Look first): the subject is school-wide and the spec shows the
-- entries "in any branch". Counts only: no id, no name, no value. In the
-- allow-list of `catalog.test.ts`.
create function subject_comments_only_entries(
  subject_ref uuid,
  from_quarter smallint,
  moment timestamptz
)
returns table (quarter_number smallint, kind text, entries integer)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select r.quarter_number, r.kind, count(*)::int
  from subject_comments_only_rows(subject_ref, from_quarter, moment) r
  group by r.quarter_number, r.kind
  order by r.quarter_number, r.kind
$$;

revoke all on function subject_comments_only_entries(uuid, smallint, timestamptz) from public;
grant execute on function subject_comments_only_entries(uuid, smallint, timestamptz) to sodiq_app;

-- ---------------------------------------------------------------------------
-- Delete (plan item 5, decision 3, Look first): a forced delete of the
-- entries of one lesson, or of one rating exam, per store row
-- (`journal_entries`, the lesson's or the exam's id). The store holds the
-- removed rows in the shapes `forced_store_cells` and `forced_store_works`
-- read, and the comments; no restore in this task.

alter table forced_deletes drop constraint forced_deletes_record_type_check;
alter table forced_deletes add constraint forced_deletes_record_type_check check (
  record_type in ('lesson', 'building', 'floor', 'room', 'journal_entries')
);

-- The author of this transaction's forced delete of the entries of a lesson
-- or a rating exam, or null. Run as the invoker.
create function journal_entries_forced(ref uuid) returns uuid
language sql
stable
set search_path = pg_catalog, public
as $$
  select f.deleted_by from forced_deletes f
  where ref is not null
    and f.created_xact = pg_current_xact_id()
    and f.record_type = 'journal_entries'
    and f.record_id = ref
  limit 1
$$;

grant execute on function journal_entries_forced(uuid) to sodiq_app;

-- Whether the stored rows of this transaction's forced delete of `ref` hold
-- the row `row_ref` under `key` (`cells`, `works`, `comments`,
-- `rating_entries`).
create function journal_entries_store_holds(ref uuid, key text, row_ref uuid) returns boolean
language sql
stable
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from forced_deletes f
    cross join lateral jsonb_array_elements(coalesce(f.rows -> key, '[]'::jsonb)) e
    where ref is not null
      and f.created_xact = pg_current_xact_id()
      and f.record_type = 'journal_entries'
      and f.record_id = ref
      and e ->> 'id' = row_ref::text
  )
$$;

grant execute on function journal_entries_store_holds(uuid, text, uuid) to sodiq_app;

-- A cell: as 0189 (the store of a lesson's forced delete), and a cell held by
-- the store of its lesson's entries.
create or replace function journal_cells_delete() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1 from forced_deletes f
    cross join lateral forced_store_cells(f) c
    where f.created_xact = pg_current_xact_id()
      and f.record_type in ('lesson', 'journal_entries')
      and f.record_id = old.lesson_id
      and c.id = old.id
      and c.student_id = old.student_id
      and c.work_id is not distinct from old.work_id
      and c.mark is not distinct from old.mark
      and c.score is not distinct from old.score
      and c.version = old.version
      and c.changed_by = old.changed_by
      and c.changed_how = old.changed_how
      and c.changed_at = old.changed_at
  ) then
    return old;
  end if;
  if old.mark is null and old.score is null and exists (
    select 1 from student_merges m
    join journal_cells a on a.student_id = m.merged_id
      and a.branch_id = old.branch_id
      and a.lesson_id = old.lesson_id
      and a.work_id is not distinct from old.work_id
      and (a.mark is not null or a.score is not null)
    where m.merged_xact = pg_current_xact_id()
      and m.kept_id = old.student_id
  ) then
    return old;
  end if;
  if pg_trigger_depth() <= 1 or old.mark is not null or old.score is not null then
    raise exception 'journal_cell_delete'
      using errcode = 'check_violation', constraint = 'journal_cell_delete';
  end if;
  return old;
end;
$$;

-- The history line of a cell removed by a forced delete names its author.
create or replace function journal_cells_forced_history() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  moment timestamptz;
  author uuid;
begin
  if old.mark is null and old.score is null then
    return null;
  end if;
  select f.deleted_by into author from forced_deletes f
    where f.created_xact = pg_current_xact_id()
      and f.record_type in ('lesson', 'journal_entries')
      and f.record_id = old.lesson_id
    limit 1;
  if author is null then
    return null;
  end if;
  moment := class_tutors_moment();
  if moment is null then
    raise exception 'journal_cell_moment'
      using errcode = 'check_violation', constraint = 'journal_cell_moment';
  end if;
  insert into journal_cell_history (
    branch_id, cell_id, lesson_id, student_id, work_id, version,
    mark_before, score_before, changed_by, changed_how, changed_at
  ) values (
    old.branch_id, old.id, old.lesson_id, old.student_id, old.work_id, old.version + 1,
    old.mark, old.score, author, 'forced_delete', moment
  );
  return null;
end;
$$;

-- A work: as 0186, and a work held by the store of its lesson's entries.
create or replace function journal_works_delete() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1 from forced_deletes f
    cross join lateral forced_store_works(f) w
    where f.created_xact = pg_current_xact_id()
      and f.record_type in ('lesson', 'journal_entries')
      and f.record_id = old.lesson_id
      and w.id = old.id
      and w.kind = old.kind
      and w.total is not distinct from old.total
      and w.not_held = old.not_held
  ) then
    return old;
  end if;
  -- Task 11.43: the delete the route named, of a work with no entry.
  if pg_trigger_depth() <= 1
    and coalesce(current_setting('app.journal_work_delete', true), '') = old.id::text then
    if exists (
      select 1 from journal_cells c
      where c.work_id = old.id and (c.score is not null or c.not_graded)
    ) then
      raise exception 'journal_cell_delete'
        using errcode = 'check_violation', constraint = 'journal_cell_delete';
    end if;
    delete from journal_cells c where c.work_id = old.id;
    return old;
  end if;
  if old.total is not null or old.not_held then
    raise exception 'journal_cell_delete'
      using errcode = 'check_violation', constraint = 'journal_cell_delete';
  end if;
  if pg_trigger_depth() <= 1 then
    if old.plan_work_id is not null or exists (
      select 1 from journal_cells c where c.work_id = old.id and c.score is not null
    ) then
      raise exception 'journal_cell_delete'
        using errcode = 'check_violation', constraint = 'journal_cell_delete';
    end if;
    delete from journal_cells c where c.work_id = old.id;
  end if;
  return old;
end;
$$;

-- The edit guard of a work lets the forced delete of its lesson's entries
-- through, as it lets a lesson's forced delete through (0186).
create or replace function journal_works_edit_guard() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  -- The homework move of 0186 (the migrator only) is checked by the migration.
  if journal_homework_move_on() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 or forced_delete_names('lesson', old.lesson_id)
      or journal_entries_store_holds(old.lesson_id, 'works', old.id) then
      return old;
    end if;
    perform journal_edit_judge(
      old.branch_id, journal_lesson_lock(old.lesson_id), 'deleted', old.changed_by,
      journal_correction_reason(), old.lesson_id, null, null
    );
    return old;
  end if;
  if tg_op = 'INSERT' and journal_restore_names(new.lesson_id, new.id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.lesson_id is distinct from old.lesson_id then
    perform journal_edit_judge_work(
      old.branch_id, journal_lesson_lock(old.lesson_id), new.changed_how, new.changed_by,
      journal_correction_reason(), old.lesson_id, new.plan_work_id
    );
  end if;
  new.changed_how := journal_edit_judge_work(
    new.branch_id, journal_lesson_lock(new.lesson_id), new.changed_how, new.changed_by,
    journal_correction_reason(), new.lesson_id, new.plan_work_id
  );
  return new;
end;
$$;

-- The history line of a work removed by a forced delete names its author.
create or replace function journal_works_history() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  moment timestamptz;
  author uuid;
begin
  if tg_op = 'INSERT' then
    if new.changed_how = 'restored' or journal_restore_names(new.lesson_id, new.id) then
      insert into journal_work_history (
        branch_id, work_id, lesson_id, source_lesson_id, kind, version, total_after,
        not_held_after, carried_from_after, plan_work_after, title_after, changed_by,
        changed_how, changed_at
      ) values (
        new.branch_id, new.id, new.lesson_id, new.source_lesson_id, new.kind, new.version,
        new.total, new.not_held, new.carried_from_lesson_id, new.plan_work_id, new.title,
        new.changed_by, 'restored', coalesce(class_tutors_moment(), new.changed_at)
      );
    end if;
    return null;
  end if;
  if tg_op = 'UPDATE' then
    if new.total is not distinct from old.total
      and new.not_held = old.not_held
      and new.lesson_id = old.lesson_id
      and new.carried_from_lesson_id is not distinct from old.carried_from_lesson_id
      and new.plan_work_id is not distinct from old.plan_work_id
      and new.title is not distinct from old.title then
      return null;
    end if;
    insert into journal_work_history (
      branch_id, work_id, lesson_id, source_lesson_id, kind, version,
      total_before, total_after, not_held_before, not_held_after, lesson_before,
      carried_from_after, plan_work_before, plan_work_after, title_before, title_after,
      changed_by, changed_how, changed_at, reason, unlock_id, orphan_assignment_id,
      plan_request_id
    ) values (
      new.branch_id, new.id, new.lesson_id, new.source_lesson_id, new.kind, new.version,
      old.total, new.total, old.not_held, new.not_held,
      case when new.lesson_id <> old.lesson_id then old.lesson_id end,
      new.carried_from_lesson_id, old.plan_work_id, new.plan_work_id, old.title, new.title,
      case when journal_homework_move_on() then null else new.changed_by end,
      case when journal_homework_move_on() then 'homework_move' else new.changed_how end, new.changed_at,
      journal_line_reason(new.changed_how), journal_line_unlock(new.changed_how),
      journal_line_orphan(new.changed_how), journal_line_plan_request(new.changed_how)
    );
    return null;
  end if;
  moment := class_tutors_moment();
  select f.deleted_by into author from forced_deletes f
    where f.created_xact = pg_current_xact_id()
      and f.record_type in ('lesson', 'journal_entries')
      and f.record_id = old.lesson_id
    limit 1;
  if author is null and pg_trigger_depth() > 1 and old.total is null and not old.not_held then
    return null;
  end if;
  if moment is null then
    if session_user <> 'sodiq_app' then
      return null;
    end if;
    raise exception 'journal_cell_moment'
      using errcode = 'check_violation', constraint = 'journal_cell_moment';
  end if;
  insert into journal_work_history (
    branch_id, work_id, lesson_id, source_lesson_id, kind, version,
    total_before, not_held_before, plan_work_before, title_before, changed_by, changed_how,
    changed_at, reason, unlock_id, orphan_assignment_id
  ) values (
    old.branch_id, old.id, old.lesson_id, old.source_lesson_id, old.kind, old.version + 1,
    old.total, old.not_held, old.plan_work_id, old.title, coalesce(author, old.changed_by),
    case when author is null then 'deleted' else 'forced_delete' end, moment,
    case when author is null then journal_line_reason('deleted') end,
    case when author is null then journal_line_unlock('deleted') end,
    case when author is null then journal_line_orphan('deleted') end
  );
  return null;
end;
$$;

-- The history line of a comment removed by a forced delete names its author;
-- a rating comment by the store of its exam.
create or replace function journal_comments_history() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  author uuid;
  moment timestamptz;
begin
  if tg_op = 'DELETE' then
    select f.deleted_by into author from forced_deletes f
      where f.created_xact = pg_current_xact_id()
        and (
          (f.record_type = 'lesson' and f.record_id = old.lesson_id)
          or (f.record_type = 'journal_entries'
            and f.record_id in (old.lesson_id, old.rating_exam_id))
        )
      limit 1;
    moment := class_tutors_moment();
    if moment is null then
      raise exception 'journal_cell_moment'
        using errcode = 'check_violation', constraint = 'journal_cell_moment';
    end if;
    insert into journal_comment_history (
      branch_id, comment_id, student_id, target, lesson_id, work_id, rating_exam_id, version,
      body_before, visibility_before, changed_by, changed_how, changed_at
    ) values (
      old.branch_id, old.id, old.student_id, old.target, old.lesson_id, old.work_id,
      old.rating_exam_id, old.version + 1, old.body, old.visibility, author, 'forced_delete', moment
    );
    return null;
  end if;
  if tg_op = 'UPDATE' and new.version = old.version then
    return null;
  end if;
  insert into journal_comment_history (
    branch_id, comment_id, student_id, target, lesson_id, work_id, rating_exam_id, version,
    body_before, body_after, visibility_before, visibility_after, changed_by, changed_how, changed_at,
    reason, unlock_id, orphan_assignment_id
  ) values (
    new.branch_id, new.id, new.student_id, new.target, new.lesson_id, new.work_id,
    new.rating_exam_id, new.version,
    case when tg_op = 'UPDATE' then old.body end, new.body,
    case when tg_op = 'UPDATE' then old.visibility end, new.visibility,
    case when journal_homework_move_on() then null else new.changed_by end,
    case when journal_homework_move_on() then 'homework_move' else new.changed_how end,
    coalesce(class_tutors_moment(), new.changed_at),
    journal_line_reason(new.changed_how), journal_line_unlock(new.changed_how),
    journal_line_orphan(new.changed_how)
  );
  return null;
end;
$$;

-- A comment: only a forced delete of its lesson (0120), or one held by the
-- store of its lesson's or its rating exam's entries (correction 3: the
-- comments on the removed marks, works, scores and rating entries; a note
-- is never in that store).
create or replace function journal_comments_delete() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if old.target <> 'note' and (
    journal_entries_store_holds(old.lesson_id, 'comments', old.id)
    or journal_entries_store_holds(old.rating_exam_id, 'comments', old.id)
  ) then
    return old;
  end if;
  if old.lesson_id is null or not exists (
    select 1 from forced_deletes f
    where f.created_xact = pg_current_xact_id()
      and f.record_type = 'lesson'
      and f.record_id = old.lesson_id
  ) then
    raise exception 'journal_comment_delete'
      using errcode = 'check_violation', constraint = 'journal_comment_delete';
  end if;
  return old;
end;
$$;

-- A rating entry is removed only by the forced delete of its exam's entries,
-- with a history line naming its author.
grant delete on journal_rating_entries to sodiq_app;

create function journal_rating_entries_delete() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  author uuid;
  moment timestamptz;
  exam_row journal_rating_exams;
begin
  if not journal_entries_store_holds(old.rating_exam_id, 'rating_entries', old.id) then
    raise exception 'journal_cell_delete'
      using errcode = 'check_violation', constraint = 'journal_cell_delete';
  end if;
  author := journal_entries_forced(old.rating_exam_id);
  moment := class_tutors_moment();
  if moment is null then
    raise exception 'journal_cell_moment'
      using errcode = 'check_violation', constraint = 'journal_cell_moment';
  end if;
  select * into exam_row from journal_rating_exams x where x.id = old.rating_exam_id;
  insert into journal_rating_history (
    branch_id, rating_exam_id, journal_id, quarter_id, student_id, entry_id, version,
    kind_before, score_before, changed_by, changed_how, changed_at
  ) values (
    old.branch_id, old.rating_exam_id, exam_row.journal_id, exam_row.quarter_id, old.student_id,
    old.id, old.version + 1, old.kind, old.score, author, 'forced_delete', moment
  );
  return old;
end;
$$;

create trigger journal_rating_entries_delete
  before delete on journal_rating_entries
  for each row execute function journal_rating_entries_delete();
