-- 0205 The bell schedule of a branch (task 11.41; the owner's spec change of 2 December 2026).
--
-- docs/spec/03-school-setup.md, Bell schedule: "The soats (periods) of the branch's school day,
-- numbered from 1, each with a start and an end time … Entered by the branch's Academic Vice
-- Principal and applying from a date, kept as versions like a day template. A lesson's soat is
-- the soat whose time holds the lesson's start."
--
-- Two new tables; no existing row changes (stop-list item 3). The soat of a lesson is worked out
-- on read (`packages/timetable-rules`, bells.ts); nothing stored is numbered by it.
--
-- A version is a dated row as the day template versions of 0017: in force over
-- [valid_from, valid_until), open while valid_until is empty; one version per branch on a date
-- (bell_schedule_versions_no_overlap); a version only ever shrinks (dated_rows_only_shrink, a
-- planned version withdrawn by valid_until = valid_from, an empty range kept as history);
-- nothing is deleted. Its soats are written once, in the transaction that wrote the version.

create table bell_schedule_versions (
  id uuid primary key default uuidv7(),
  branch_id uuid not null references branches (id),
  valid_from date not null,
  valid_until date,
  -- The transaction that wrote the version, granted to nobody: its soats are written in that
  -- transaction only (bell_schedule_soats_same_transaction).
  created_xact xid8 not null default pg_current_xact_id(),
  -- Bookkeeping only; no rule reads it.
  created_at timestamptz not null default now(),
  constraint bell_schedule_versions_range_check check (
    valid_until is null or valid_until >= valid_from
  ),
  constraint bell_schedule_versions_id_branch_key unique (id, branch_id),
  constraint bell_schedule_versions_no_overlap exclude using gist (
    branch_id with =,
    daterange(valid_from, valid_until, '[)') with &&
  )
);

alter table bell_schedule_versions enable row level security;
create policy branch_filter on bell_schedule_versions for all to sodiq_app
  using (branch_id = any ((select app_branch_ids())::uuid[]))
  with check (branch_id = any ((select app_branch_ids())::uuid[]));

create trigger bell_schedule_versions_only_shrink
  before update on bell_schedule_versions
  for each row execute function dated_rows_only_shrink();

grant select on bell_schedule_versions to sodiq_app;
grant insert (branch_id, valid_from, valid_until) on bell_schedule_versions to sodiq_app;
grant update (valid_until) on bell_schedule_versions to sodiq_app;

-- The soats of a version: 1 to 20, numbered 1..n, each in whole minutes after midnight in
-- branch time, half-open, in time order and never overlapping (gaps, the breaks between bells,
-- allowed). Written once, with the version; never changed.
create table bell_schedule_soats (
  version_id uuid not null,
  branch_id uuid not null references branches (id),
  number smallint not null constraint bell_schedule_soats_number_check check (
    number between 1 and 20
  ),
  start_minutes smallint not null constraint bell_schedule_soats_start_check check (
    start_minutes between 0 and 1439
  ),
  end_minutes smallint not null constraint bell_schedule_soats_end_check check (
    end_minutes between 1 and 1440
  ),
  constraint bell_schedule_soats_pkey primary key (version_id, number),
  constraint bell_schedule_soats_range_check check (start_minutes < end_minutes),
  constraint bell_schedule_soats_version_fkey foreign key (version_id, branch_id)
    references bell_schedule_versions (id, branch_id)
);

alter table bell_schedule_soats enable row level security;
create policy branch_filter on bell_schedule_soats for all to sodiq_app
  using (branch_id = any ((select app_branch_ids())::uuid[]))
  with check (branch_id = any ((select app_branch_ids())::uuid[]));

create function bell_schedule_soats_same_transaction() returns trigger
language plpgsql
as $$
begin
  if not exists (
    select 1 from bell_schedule_versions
    where id = new.version_id and created_xact = pg_current_xact_id()
  ) then
    raise exception 'bell_schedule_soats_same_transaction'
      using errcode = 'check_violation', constraint = 'bell_schedule_soats_same_transaction';
  end if;
  return new;
end
$$;

create trigger bell_schedule_soats_same_transaction
  before insert on bell_schedule_soats
  for each row execute function bell_schedule_soats_same_transaction();

-- At the end of the transaction, for the version written: 1 to 20 soats numbered 1..n without
-- a gap, each starting at or after the end of the one before.
create function bell_schedule_version_soats_check() returns trigger
language plpgsql
as $$
declare
  checked_id uuid;
  soat_count integer;
  last_number integer;
  out_of_order integer;
begin
  if tg_table_name = 'bell_schedule_soats' then
    checked_id := new.version_id;
  else
    checked_id := new.id;
  end if;

  select count(*), coalesce(max(number), 0)
    into soat_count, last_number
    from bell_schedule_soats
    where version_id = checked_id;

  if soat_count < 1 or soat_count > 20 or last_number <> soat_count then
    raise exception 'bell_schedule_version_soats_count'
      using errcode = 'check_violation', constraint = 'bell_schedule_version_soats_count';
  end if;

  select count(*) into out_of_order
    from bell_schedule_soats soat
    join bell_schedule_soats earlier
      on earlier.version_id = soat.version_id and earlier.number = soat.number - 1
    where soat.version_id = checked_id
      and soat.start_minutes < earlier.end_minutes;

  if out_of_order > 0 then
    raise exception 'bell_schedule_version_soats_order'
      using errcode = 'check_violation', constraint = 'bell_schedule_version_soats_order';
  end if;
  return null;
end
$$;

create constraint trigger bell_schedule_version_soats_check
  after insert on bell_schedule_versions
  deferrable initially deferred
  for each row execute function bell_schedule_version_soats_check();

create constraint trigger bell_schedule_version_soats_check
  after insert on bell_schedule_soats
  deferrable initially deferred
  for each row execute function bell_schedule_version_soats_check();

grant select on bell_schedule_soats to sodiq_app;
grant insert (version_id, branch_id, number, start_minutes, end_minutes)
  on bell_schedule_soats to sodiq_app;
