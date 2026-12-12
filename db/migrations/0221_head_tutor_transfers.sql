-- 0221 Class transfers by the Head Tutor, on the branch's transfer dates
-- (task 11.62, pull request #477; owner, 12 December 2026).
--
-- docs/spec/03-school-setup.md, Transfer dates: "Each branch has, for each
-- academic year, a list of transfer dates: the only effective dates of a class
-- move by the Head Tutor. The Academic Vice Principal and the Super Admin add
-- and remove them; each is a school day of the year's calendar, today or
-- later. A date on which a Head Tutor move is scheduled cannot be removed: the
-- refusal lists those moves."
-- docs/spec/04-people.md, Movements, Class transfers by the Head Tutor: "The
-- effective date must be one of the branch's transfer dates that is today or
-- later ... A student is moved by the Head Tutor at most twice in an academic
-- year (the year of the effective date): a scheduled move counts, a cancelled
-- or undone one does not, and the moves of the Academic Vice Principal and the
-- Super Admin neither count nor are limited ... The profile's History tab
-- names who made each move."
--
-- The plan approved on pull request #477 with corrections 1 to 5: decisions 4
-- (removal marks the row), 5 (as changed: only a scheduled Head Tutor move
-- holds a date), 7 (the year of the limit is the target class's), 9 (two
-- columns, no row changed: stop-list item 3) and 11 (the count within the
-- branch's year). The calendar's school days are checked by the routes
-- (decision 6); the database checks the year and "today or later".

-- One transfer date of a branch's academic year. Removed by marking it
-- (decision 4: archive, do not delete); a removed date may be added again as a
-- new row. The moments are written from the injected clock.
create table transfer_dates (
  id uuid primary key default uuidv7(),
  branch_id uuid not null references branches (id),
  academic_year_id uuid not null,
  on_date date not null,
  added_by uuid not null references accounts (id),
  added_at timestamptz not null,
  removed_by uuid references accounts (id),
  removed_at timestamptz,
  -- Bookkeeping only; no rule reads it.
  created_at timestamptz not null default now(),
  constraint transfer_dates_year_fkey foreign key (academic_year_id, branch_id)
    references academic_years (id, branch_id),
  constraint transfer_dates_removed_check check ((removed_by is null) = (removed_at is null))
);

-- "One per branch and date" among the dates not removed.
create unique index transfer_dates_branch_date_key on transfer_dates (branch_id, on_date)
  where removed_at is null;
create index transfer_dates_year_idx on transfer_dates (academic_year_id, on_date);

alter table transfer_dates enable row level security;
create policy branch_filter on transfer_dates for all to sodiq_app
  using (branch_id = any ((select app_branch_ids())::uuid[]))
  with check (branch_id = any ((select app_branch_ids())::uuid[]));

grant select on transfer_dates to sodiq_app;
grant insert (branch_id, academic_year_id, on_date, added_by, added_at) on transfer_dates
  to sodiq_app;
grant update (removed_by, removed_at) on transfer_dates to sodiq_app;

-- Who made a move (History; decision 9) and, for a move made under the Head
-- Tutor rules, the Head Tutor assignment that allowed it. Both are empty on
-- every existing move, which stays unchanged and is read as "not by the Head
-- Tutor" (stop-list item 3). 0050's state trigger keeps both as inserted.
alter table student_moves
  add column made_by uuid references accounts (id),
  add column head_tutor_assignment_id uuid references assignments (id);

create index student_moves_head_tutor_idx on student_moves (student_id)
  where head_tutor_assignment_id is not null;

alter table student_moves add constraint student_moves_head_tutor_check check (
  head_tutor_assignment_id is null or (kind = 'class' and made_by is not null)
);

grant insert (made_by, head_tutor_assignment_id) on student_moves to sodiq_app;

-- A new date: inside its year, today or later in the branch's time zone at
-- `app.now` (without a moment, refused), not removed. For every user. Runs as
-- the invoker.
create function transfer_dates_insert_guard() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  today date := branch_today(new.branch_id);
  year record;
begin
  if new.removed_at is not null or new.removed_by is not null then
    raise exception 'transfer_dates_state'
      using errcode = 'check_violation', constraint = 'transfer_dates_state';
  end if;
  select y.start_date, y.end_date into year
    from academic_years y where y.id = new.academic_year_id and y.branch_id = new.branch_id;
  if found and (new.on_date < year.start_date or new.on_date > year.end_date) then
    raise exception 'transfer_dates_outside_year'
      using errcode = 'check_violation', constraint = 'transfer_dates_outside_year';
  end if;
  if today is null or new.on_date < today then
    raise exception 'transfer_dates_past'
      using errcode = 'check_violation', constraint = 'transfer_dates_past';
  end if;
  return new;
end;
$$;

create trigger transfer_dates_insert_guard
  before insert on transfer_dates
  for each row execute function transfer_dates_insert_guard();

-- The scheduled Head Tutor moves on a transfer date: not cancelled nor undone,
-- dated on it and later than today in the branch's time zone (correction 2 of
-- the plan review: a move that has begun does not hold the date).
create function transfer_date_scheduled_moves(branch uuid, day date) returns setof uuid
language sql
stable
set search_path = pg_catalog, public
as $$
  select m.id from student_moves m
  where m.branch_id = branch
    and m.effective_on = day
    and m.head_tutor_assignment_id is not null
    and m.cancelled_at is null
    and m.undone_at is null
    and m.effective_on > branch_today(branch)
$$;

-- Only the removal changes a date, written once; a date with a scheduled Head
-- Tutor move is not removed. The row lock of this update waits on the
-- `for share` that the insert of a Head Tutor move takes on the date (below),
-- and a move waits on the removal's row lock, so the two meet on this row. For
-- every user. Runs as the invoker.
create function transfer_dates_update_guard() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if (to_jsonb(new) - 'removed_by' - 'removed_at')
      is distinct from (to_jsonb(old) - 'removed_by' - 'removed_at')
    or old.removed_at is not null then
    raise exception 'transfer_dates_state'
      using errcode = 'check_violation', constraint = 'transfer_dates_state';
  end if;
  if new.removed_at is not null
    and exists (select 1 from transfer_date_scheduled_moves(new.branch_id, new.on_date)) then
    raise exception 'transfer_dates_has_moves'
      using errcode = 'check_violation', constraint = 'transfer_dates_has_moves';
  end if;
  return new;
end;
$$;

create trigger transfer_dates_update_guard
  before update on transfer_dates
  for each row execute function transfer_dates_update_guard();

-- A Head Tutor move (correction 1 of the plan review: the name sorts after
-- 0050's `student_moves_insert_guard`, which runs first and takes the student
-- `for share`; the application holds the student `for update` before it
-- inserts a move): the assignment is a Head Tutor assignment of the move's
-- branch held by `made_by` and in force at `app.now`; the date is today or
-- later and a transfer date of the branch and of the target class's year, not
-- removed, read `for share`; the student has fewer than two Head Tutor moves
-- not cancelled nor undone into classes of that year. The student is locked
-- `for update` in a statement of its own before the count, so two moves of
-- one student meet there. For every user. Runs as the invoker.
create function student_moves_limit_head_tutor() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  today date := branch_today(new.branch_id);
  moment timestamptz := nullif(current_setting('app.now', true), '')::timestamptz;
  year_id uuid;
  held integer;
begin
  if new.head_tutor_assignment_id is null then
    return new;
  end if;
  -- The shape first (a class move with its maker), so that each later refusal is its own.
  if new.kind <> 'class' or new.made_by is null then
    raise exception 'student_moves_head_tutor_check'
      using errcode = 'check_violation', constraint = 'student_moves_head_tutor_check';
  end if;
  if moment is null or not exists (
    select 1 from assignments a
    where a.id = new.head_tutor_assignment_id
      and a.account_id = new.made_by
      and a.role = 'head_tutor'
      and a.branch_id = new.branch_id
      and a.valid_from <= moment
      and (a.valid_until is null or a.valid_until > moment)
  ) then
    raise exception 'student_moves_head_tutor_assignment'
      using errcode = 'check_violation', constraint = 'student_moves_head_tutor_assignment';
  end if;
  if today is null or new.effective_on < today then
    raise exception 'student_moves_head_tutor_past'
      using errcode = 'check_violation', constraint = 'student_moves_head_tutor_past';
  end if;
  select c.academic_year_id into year_id
    from classes c where c.id = new.to_class_id and c.branch_id = new.branch_id;
  perform 1 from transfer_dates d
    where d.branch_id = new.branch_id
      and d.academic_year_id = year_id
      and d.on_date = new.effective_on
      and d.removed_at is null
    for share;
  if not found then
    raise exception 'student_moves_head_tutor_date'
      using errcode = 'check_violation', constraint = 'student_moves_head_tutor_date';
  end if;
  perform 1 from students s where s.id = new.student_id for update;
  select count(*) into held
    from student_moves m
    join classes c on c.id = m.to_class_id
    where m.student_id = new.student_id
      and m.head_tutor_assignment_id is not null
      and m.cancelled_at is null
      and m.undone_at is null
      and c.academic_year_id = year_id;
  if held >= 2 then
    raise exception 'student_moves_head_tutor_limit'
      using errcode = 'check_violation', constraint = 'student_moves_head_tutor_limit';
  end if;
  return new;
end;
$$;

create trigger student_moves_limit_head_tutor
  before insert on student_moves
  for each row execute function student_moves_limit_head_tutor();
