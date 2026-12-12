-- School accommodation on the student record (task 11.60; owner, 12 December
-- 2026; `04` Student record: Personal; `docs/spec-changes.md`): whether the
-- student stays in the school's accommodation, "no" by default for new and
-- existing students, and turned on for a student who stays.
--
-- A column with a constant default is added without rewriting the table
-- (PostgreSQL 11 and later). Every existing student reads "no" (stop-list
-- item 3, approved by the owner in chat on 12 December 2026); no other row
-- changes. The `students` row filter covers the column.

alter table students add column school_accommodation boolean not null default false;

-- Written by the create and the edit, as every typed field (0032).
grant insert (school_accommodation) on students to sodiq_app;
grant update (school_accommodation) on students to sodiq_app;
