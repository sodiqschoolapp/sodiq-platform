-- 0225 Student card links on a merge of two student records (task 11.64, pull
-- request #482, decision 13).
--
-- A merge removes the merged record (0054). Its card links are left behind on
-- the merge row (`left_rows`), its live link ended `merged` first, and the
-- rows go with the record, as the links to relatives do (0036). A new table
-- with no row yet: nothing changes (stop-list item 3).

alter table student_card_links
  drop constraint student_card_links_student_fkey,
  add constraint student_card_links_student_fkey foreign key (student_id, branch_id)
    references students (id, branch_id) on update cascade on delete cascade;
