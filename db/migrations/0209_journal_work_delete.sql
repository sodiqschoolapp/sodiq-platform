-- 0209 The delete of a work made in the journal with its total (task 11.43, pull request #436).
--
-- The owner, 2 December 2026: a work added in the journal (into the plan from the journal, or by
-- hand) shows Delete while no student has a number or "-" in it, with a total set or not, and its
-- "not held" of before goes with it; a work of the plan is never deleted in the journal. The guard
-- of 0119 refuses the delete of any work with a total or "not held", and of one that names a plan
-- work. It stays as it was for every other delete; it lets a delete through only for the one work
-- the route of the delete names in the transaction (`app.journal_work_delete`, set by
-- `WorksService.remove` and `removePlanWork` after their checks, read here and cleared by the
-- route after the delete), and then still refuses the delete while a cell of the work holds a
-- number or "not graded". A forced delete keeps its own path of 0119.
--
-- Nothing here reads, changes or removes a stored row.

create or replace function journal_works_delete() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1 from forced_deletes f
    cross join lateral forced_store_works(f) w
    where f.created_xact = pg_current_xact_id()
      and f.record_type = 'lesson'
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
