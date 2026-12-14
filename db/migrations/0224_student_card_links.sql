-- 0224 Student cards: a link and a QR code per student (task 11.64, pull
-- request #482).
--
-- docs/spec/04-people.md, Student cards: "A student can have a card link: a
-- web address with a random key of 22 letters and digits that cannot be
-- guessed, printed as a QR code on the student's card. One link per student;
-- links of different students are separate." "Replace link makes a new link
-- and switches the old one off at once (a lost card); Switch off ends it with
-- no new one." "Each link shows when it was last opened and how many times;
-- the person opening it is not recorded." docs/spec/02-roles-and-access.md:
-- the student card page is a route without sign-in, "for a key that cannot be
-- guessed".
--
-- The plan approved on pull request #482. No existing row changes (stop-list
-- item 3): two new tables and a reader.

create table student_card_links (
  id uuid primary key default uuidv7(),
  branch_id uuid not null references branches (id),
  student_id uuid not null,
  -- 22 letters and digits from a secure random source (decision 4), kept so
  -- that the QR codes can be downloaded again.
  card_key text not null constraint student_card_links_key_check check (
    card_key ~ '^[A-Za-z0-9]{22}$'
  ),
  made_at timestamptz not null,
  made_by uuid not null references accounts (id),
  made_assignment_id uuid references assignments (id),
  -- Replaced (a lost card), switched off, or ended by a merge of the record
  -- into another one (decision 13).
  ended_at timestamptz,
  ended_by uuid references accounts (id),
  end_cause text constraint student_card_links_end_cause_check check (
    end_cause in ('replaced', 'switched_off', 'merged')
  ),
  replaced_by uuid references student_card_links (id),
  -- `04`, Opened: when and how often, nothing of the reader (decision 10).
  last_opened_at timestamptz,
  opened_count integer not null default 0 constraint student_card_links_opened_check check (
    opened_count >= 0
  ),
  -- Bookkeeping only; no rule reads it.
  created_at timestamptz not null default now(),
  -- The link follows the student on a branch move (decision 3): the move's
  -- `update students set branch_id` carries it, as 0033 does for its rows.
  constraint student_card_links_student_fkey foreign key (student_id, branch_id)
    references students (id, branch_id) on update cascade,
  constraint student_card_links_end_check check (
    (ended_at is null) = (ended_by is null)
    and (ended_at is null) = (end_cause is null)
    and (replaced_by is null or end_cause = 'replaced')
    and (end_cause is distinct from 'replaced' or replaced_by is not null)
  )
);

-- A key names one link in the whole school: the public route knows no branch
-- (decision 3, Look first).
create unique index student_card_links_key_idx on student_card_links (card_key);

-- One live link per student.
create unique index student_card_links_live_idx on student_card_links (branch_id, student_id)
  where ended_at is null;

create index student_card_links_student_idx on student_card_links (student_id);

alter table student_card_links enable row level security;
create policy branch_filter on student_card_links for all to sodiq_app
  using (branch_id = any ((select app_branch_ids())::uuid[]))
  with check (branch_id = any ((select app_branch_ids())::uuid[]));

grant select on student_card_links to sodiq_app;
grant insert (
  id, branch_id, student_id, card_key, made_at, made_by, made_assignment_id
) on student_card_links to sodiq_app;
grant update (
  ended_at, ended_by, end_cause, replaced_by, last_opened_at, opened_count
) on student_card_links to sodiq_app;

-- An ended link never works again: its end stays as it was written. The
-- column grants keep the key, the student and the made columns unchanged.
create function student_card_links_end_kept() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if old.ended_at is not null and (
    new.ended_at is distinct from old.ended_at
    or new.ended_by is distinct from old.ended_by
    or new.end_cause is distinct from old.end_cause
    or new.replaced_by is distinct from old.replaced_by
  ) then
    raise exception 'an ended card link stays ended'
      using errcode = 'check_violation', constraint = 'student_card_links_ended_kept';
  end if;
  return new;
end;
$$;

create trigger student_card_links_end_kept
  before update on student_card_links
  for each row execute function student_card_links_end_kept();

-- Failed openings of the card page per network address (decision 7), counted
-- before any branch is known. School-wide, named in SCHOOL_WIDE_TABLES: a row
-- holds a hash, a count and moments, nothing personal.
create table student_card_misses (
  address_hash text primary key,
  misses integer not null constraint student_card_misses_count_check check (misses >= 0),
  last_miss_at timestamptz not null,
  blocked_until timestamptz
);

create index student_card_misses_last_idx on student_card_misses (last_miss_at);

grant select, insert, update, delete on student_card_misses to sodiq_app;

-- The link and branch of a live key, for the card page that has no sign-in and
-- so no branch (decision 2, Look first). Nothing of the student: every field
-- of the card is read afterwards in a transaction of that one branch, under
-- the row filter, and the link is read there again.
create function student_card_find(key text, out link_id uuid, out branch_id uuid)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select l.id, l.branch_id
  from public.student_card_links l
  where l.card_key = student_card_find.key and l.ended_at is null
$$;

revoke execute on function student_card_find(text) from public;
grant execute on function student_card_find(text) to sodiq_app;
