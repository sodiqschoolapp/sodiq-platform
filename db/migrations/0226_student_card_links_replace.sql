-- 0226 Replace link in one transaction (task 11.64, pull request #482).
--
-- `04`, Student cards: "Replace link makes a new link and switches the old one
-- off at once". The old link is ended first, naming the new one, and the new
-- one is inserted after it (one live link per student): the key from the old
-- to the new link is checked at the commit. A new table with no row yet:
-- nothing changes (stop-list item 3).

alter table student_card_links
  drop constraint student_card_links_replaced_by_fkey,
  add constraint student_card_links_replaced_by_fkey foreign key (replaced_by)
    references student_card_links (id) deferrable initially deferred;
