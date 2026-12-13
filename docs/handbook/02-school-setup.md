# School setup

Not written yet for most of School setup: task 3.7 describes what is built so far. This page holds the parts that later tasks added.

## Most lessons in a day for a class

<!-- Sources: spec 06 (Rules: "A class has more lessons in a day than the daily maximum in settings"), edge/timetable (Structure, "Rules refer to settings that no record has"); task 5.2, decision 2 -->

**What it is.** One number per branch: the most lessons a class should have in one day. The timetable marks a class that has more.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | See and change it | Every branch |
| Academic Vice Principal | See and change it | Own branch |
| Principal | See it | Own branch |

**How it works.**

1. School setup → Settings (**Sozlamalar**).
2. In **Lessons of a class per day** (**Sinfning kunlik darslari**), type a number in **Most lessons in a day** (**Bir kundagi eng koʻp darslar**), or empty the field to have no limit.
3. Press **Save**.

**Rules.**

- The number is a whole number from 1 to 12, or empty.
- Empty means no limit: no class is marked.
- One number holds for every class of the branch.
- A split lesson (two groups of one class at the same time) counts as one lesson of the class's day.
- Going over the number is a warning in the timetable, never a refusal.
- Every change is kept in the log with the value before and after.

**What happens if…**

| Case | What happens |
| --- | --- |
| A number below 1 or above 12, or with a fraction, is typed | The form does not save it. |
| The same number is saved again | Nothing changes and nothing is written to the log. |
| The Principal opens Settings | The Principal sees the number, or "Not set", and cannot change it. |
| The Academic Vice Principal of another branch tries to change it | The system refuses. |

**What the person sees.**

- Under the field: "1 to 12, or empty for no limit. A class with more lessons in a day is marked in the timetable."
- For a role that only views it, when empty: "Not set".

Not built yet: the mark on the timetable itself (task 5.4a).

## The bell schedule (soats)

<!-- Sources: spec 03 (Bell schedule), spec 06 (Model, Soat; Views and outputs), spec 07 (Layout), spec 09 (the lesson card); task 11.41 -->

**What it is.** The bells of the branch: the soats of the school day, numbered from 1, each with its start and end, as staff count them ("5-soat"). Every lesson is numbered by the soat whose time holds its start, whatever its day template: at a branch whose lunch takes the 6th soat Monday to Thursday and the 5th and 6th on Friday, the lesson at 14:00 is the 7th soat every day.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | See it and save a new one | Every branch |
| Academic Vice Principal | See it and save a new one | Own branch |
| Principal | See it | Own branch |

**How it works.**

1. School setup → Bell schedule (**Qoʻngʻiroqlar jadvali**).
2. Under **New bell schedule**, choose the date it applies from (tomorrow at the earliest) and type the soats, one a line, start and end: 09:00–09:40.
3. Press **Save**. From that date every lesson number is its soat.

**Rules.**

- One bell schedule per branch, the same every weekday and every grade.
- 1 to 20 soats, in time order, never overlapping; gaps between them (the breaks) are allowed.
- A new bell schedule applies from its date; earlier dates keep the numbers they had. So the journal of the current quarter shows the old numbers before the date and the soats from it.
- Saving one from the date of a planned one replaces the planned one. A branch never goes back to having none: a new one is saved instead.
- No lesson moves when the bells change: only the numbers shown change. Clash checks keep using clock time.
- A lunch or other break that covers a soat shows its name in that soat, greyed, in the week of a class.
- A branch with no bell schedule numbers its lessons by their place among the day's lesson slots, as before.
- Two other numbers are not soats: the lesson's number within the quarter in the journal and plans ("No."), and a past mark's number of that subject's lesson on that day.

**Where the soat shows.** The timetable views (a week has the soats as its rows), the teacher's home page, prints and Excel files, the journal heading and the lesson card, lesson plans, the parents' portal, a bulk cancel's choice of soats, a one-day move, an exam's first and last soat, the timetable import's **Soat** column, and the assistant.

**What happens if…**

| Case | What happens |
| --- | --- |
| A lesson starts in no soat (a template that starts earlier than the bells) | It has no number and shows its time; the page lists it so it can be fixed. |
| Two lessons of one class start in one soat (a template whose lessons drift against the bells) | Both show that soat; the page lists them. Where a soat is typed for that class (a bulk cancel, a move, an exam, the import), the person is asked which lesson is meant, by its start time. |
| A soat is a lunch for a class | A move or an exam refuses it; a bulk cancel skips that class for it. |
| The soats overlap or run backwards | The form does not save them. |
| The date is today or earlier | The system refuses: a bell schedule applies from tomorrow at the earliest. |
| The Principal opens the page | The Principal sees the soats and the lists and cannot save. |

## Changing a length or a day template after the timetable is published

<!-- Sources: spec edge/time-dates-calendar ("A slot type's length or a day template is changed mid-year", "A shortened day", the Friday row), 06 (What a change does to existing data, "Day template changed"; How surprises are prevented, Impact preview), edge/timetable (Versions and drafts; Exams); tasks 5.6b-4a and 5.6b-4b, decisions on pull requests #176 and #178 -->

**What it is.** A new length of a lesson or break, a new version of a day template, a template set for a level, or the end of such a setting, saved from a date while a published timetable already has lessons on the dates it changes. The lessons from that date take the new times.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | Make the change and see its preview | Every branch |
| Academic Vice Principal | Make the change and see its preview | Own branch |
| Principal | See the templates and where they apply | Own branch |

**How it works.**

1. School setup → **Slot types** (**Dars va tanaffus turlari**), **Day templates** (**Kun shablonlari**) or **Where templates apply** (**Shablonlar qayerda amal qiladi**). The settings of **Where templates apply** open on those planned or in force; the ended ones are shown by the number beside the filters ("2 ended", "2 ta tugagan") or by the state filter.
2. Make the change with its date: a new length, **New slots or start time from a date** (**Sanadan boshlab yangi slotlar yoki boshlanish vaqti**), **Set a template from a date** (**Sanadan boshlab shablon belgilash**), or **End from a date**, and press **Save**.
3. The preview **The templates after this change** (**Bu oʻzgarishdan keyingi shablonlar**) opens. It shows the table of templates with the changed cells marked and, under it, what the change does to the published timetable:
   - the lessons removed, created and created cancelled, with the reason, and those that will need a teacher;
   - how many teachers are told;
   - the conflicts that stop the save, by date;
   - the lesson slots in use that the change removes or gives another lesson type;
   - the exams on the changed dates, and for a class whose lesson the change puts in a block shared with classes that do not sit, the choice to cancel the whole lesson or keep it for the other classes;
   - the shortened special dates, with the lessons each class keeps, which can be ticked;
   - the one-day changes and bulk cancels of those dates: kept, needs a decision, or dropped.
4. Choose for each item that needs a decision: **Drop the change** (**Oʻzgarishni bekor qilish**) or **Cancel the lesson that day** (**Darsni oʻsha kuni bekor qilish**).
5. Press **Save the change** (**Oʻzgarishni saqlash**), or **Do not save** (**Saqlamaslik**) to go back to the form with nothing changed.

**Rules.**

- The change works from its date, tomorrow at the earliest. Lessons of today and earlier keep their times.
- Lesson slots are matched by their number in the day: lesson 3 before the change is lesson 3 after it, at its new time.
- A lesson number the published timetable uses on a weekday cannot disappear from that weekday's day. The change is refused, with the grade, weekday, lesson number and dates.
- In a new version of the same template, a used lesson number cannot get another lesson type. The change is refused the same way.
- A setting that gives a grade another template is refused only for a used lesson number that template lacks.
- Everything else takes the new times: breaks, the start of the day, lengths, and lesson numbers no lesson uses.
- Every changed date is checked again with all the timetable rules. A teacher, room, class or student that would be in two places stops the save, listed by date.
- One-day changes follow their lessons: a cancelled lesson stays cancelled with its reason, a room change stays, and a moved lesson goes to the new time of its lesson number.
- A bulk cancel cancels the same lesson numbers at their new times, and its choice for a shared block stays.
- Exams follow their lesson slots to the new times and are checked again there.
- Save stays off until every item that needs a decision has a choice and nothing stops the save.
- Each teacher whose lessons change is told once, with the date of the change. The changed lessons carry the "changed" mark.
- The change, the lessons it changes and the one-day changes it moves are kept in the log with the times before and after.

**What happens if…**

| Case | What happens |
| --- | --- |
| A one-day move goes to a lesson number the change removes | The move needs a decision: drop the change, or cancel the lesson that day. |
| A room change meets another lesson in that room at the new time | The room change needs a decision. |
| A lesson moved from a date the change does not touch to a date it touches | The lesson stands at the new time of its lesson number on that date. |
| A lesson moved away from a date the change touches | The lesson stays where it was moved; nothing is added at its old place. |
| A two-grade group whose grades get different times | Its lesson is created cancelled with the reason "not in the day's template" and listed; a one-day change on it is dropped and listed. |
| A special date with fewer lesson slots | The lessons beyond its slots are created cancelled with the reason "not in the day's template"; the lessons each class keeps can be ticked. |
| The timetable changed between the preview and the save | The save is refused; open the preview again. |
| The change touches no date of a published timetable | Only the table of templates is shown, and the save goes on. |

**What the person sees.**

- Over a used lesson slot: "This change removes or reorders a lesson slot that the published timetable uses. Keep the slot, or first publish a timetable version that no longer uses it."
- In the preview, under the lesson slots in use: "The change cannot be saved: keep these lesson slots, or first publish a timetable version that no longer uses them."

## Changing quarter or year dates after the timetable is published

<!-- Sources: spec edge/time-dates-calendar ("Quarter dates are edited after lessons exist", "The academic year is extended or shortened", "Vacations between quarters", "A lesson is moved by a one-day change to a date in another quarter"), edge/00-definitions (Quarter of a lesson), 06 (How surprises are prevented, Impact preview); tasks 5.6b-5a and 5.6b-5b, decisions on pull requests #179 and #180 -->

**What it is.** New dates for the quarters of a year, or for the year itself, saved while a published timetable already has lessons in that year. The lessons follow the quarter dates.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | Change the year's dates; change the quarters and see their preview | Every branch |
| Academic Vice Principal | Change the quarters and see their preview | Own branch |
| Principal | See the year and its quarters | Own branch |

**How it works.**

1. School setup → **Academic years** (**Oʻquv yillari**), and open the year. The list opens on the planned and current years; a closed year is shown by the number beside the filters ("1 closed", "1 ta yopilgan") or by the status filter.
2. Press **Change quarters** (**Choraklarni oʻzgartirish**), type the new dates and press **Save**.
3. When the new dates change anything in the published timetable, the preview **What the new quarter dates change** (**Chorak sanalari nimani oʻzgartiradi**) opens. It shows:
   - what stops the save: lessons already held on dates that would change quarter, exams on dates that would leave every quarter, and lessons moved for one day whose two dates would lie in two quarters, each as a line, then "and N more";
   - the dates whose lessons go to another quarter, with the number of lesson times on each;
   - the lessons removed, created and created cancelled, with the reason, and those that will need a teacher;
   - how many teachers are told;
   - the conflicts that stop the save, by date;
   - the exams on the changed dates, and for a shared block the choice to cancel the whole lesson or keep it for the other classes;
   - the shortened special dates, with the lessons each class keeps, which can be ticked;
   - the one-day changes and bulk cancels of those dates: kept, needs a decision, or dropped.
4. Choose for each item that needs a decision, then press **Save the quarters** (**Choraklarni saqlash**), or **Cancel** (**Bekor qilish**) to go back to the form with nothing changed.
5. When the new dates change nothing in the published timetable, no preview opens and the quarters are saved.
6. The year's own dates are changed with **Edit** on the year (Super Admin). That change adds or removes no lesson.

**Rules.**

- A quarter boundary moves only over dates that hold no lesson of today or earlier. A held lesson never changes quarter.
- A past date with no lesson may still change quarter, so a year can be set up before its lessons start.
- A future date that goes from one quarter to another keeps its lessons. They now count in the new quarter. Nobody is told, as nothing changes for a teacher.
- A future date that leaves every quarter (a longer vacation, an earlier end) loses its lessons.
- A future date that joins a quarter (a shorter vacation, a later end) gets lessons from the timetable in force, checked with all the timetable rules.
- A lesson moved for one day keeps its two dates in one quarter. New dates that would split them are refused.
- An exam on a date that would leave every quarter must be cancelled or moved first.
- A longer year gets its lessons through its last quarter: first the year's end moves later, then the last quarter's end. A shorter year is the other way round: first the last quarter's end moves earlier, then the year's end.
- The year's dates cannot leave out an exam of the year, a cancelled one included. The refusal lists the exams.
- Save stays off until every item that needs a decision has a choice and nothing stops the save.
- Each teacher whose week changes is told once, with the first and last date changed.

**What happens if…**

| Case | What happens |
| --- | --- |
| Quarter 1's end moved before a lesson already held | Refused, with the lessons listed by date, class and subject. |
| Quarter 2 starts a week earlier, all after today | The lessons of that week stay and count in quarter 2. |
| The last quarter's end moved earlier over future lessons | Those lessons are removed and listed in the preview. |
| A lesson was moved for one day inside quarter 1, and its old date would now be in quarter 2 | Refused, with the move listed. Take the move back first, or keep both dates in one quarter. |
| The year's end moved before an exam | Refused, with the exams listed; a cancelled exam is marked "(cancelled)". |
| The timetable changed between the preview and the save | The save is refused; save again to see the new preview. |
| Another person saves the quarters at the same moment | One save waits for the other and is checked against its dates. |

**What the person sees.**

- In the preview, under what stops the save: "The new dates cannot be saved: a held lesson keeps its quarter, an exam is cancelled or moved first, and a one-day move keeps its two dates in one quarter."
- Over held lessons in the way: "These quarter dates would move lessons of today or earlier to another quarter, or out of every quarter. Only future dates can change quarter: keep the dates of the lessons listed."
- Over exams outside the year: "An exam of this year would lie outside the new dates. Keep the year around the exam, or change the exam first."

## Deleting a building, floor or room for good

<!-- Sources: spec 03 (Building, floor, room: "The Super Admin's forced delete (06) also removes a building, floor or room that no lesson, timetable entry or other record references, with a reason, an audit entry and 30 days to restore; a referenced one stays archive-only."), 06 (Protection: "Forced delete is for Super Admin only, with a typed reason."); task 5.8c, pull request #196, decisions 1 to 11 and plan review corrections 1 to 3 -->

**What it is.** A building, floor or room added by mistake can be deleted for good when nothing uses it. It is kept for 30 days on the page **Deleted for good** (**Butunlay oʻchirilganlar**) and can be restored there, with the same name and values. Anything in use is archived instead (a building or a floor) or closed (a room).

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | Delete a building, floor or room for good; restore it | Every branch |
| Every other role | Nothing | |

**How it works.**

1. School setup → **Rooms** (**Xonalar**), open the room, press **Delete for good** (**Butunlay oʻchirish**), type the reason and press **Delete for good**. The room list opens on the rooms in use and under repair; a closed room is shown by the number beside the filters ("1 closed", "1 ta yopilgan") or by the status filter.
2. For a building or a floor: School setup → **Buildings** (**Binolar**), open the building. **Delete for good** is at the bottom when no room is on any of its floors, and beside each floor that has no room. A building takes its floors with it. The list opens on the buildings in use: an archived building is shown by the number of archived ones beside the filters ("1 archived", "1 ta arxivda") or by the status filter, and an archived floor by **Show archived** (**Arxivdagilarni koʻrsatish**) under the floors.
3. To bring it back: School setup → **Deleted for good**, open the record and press **Restore** (**Tiklash**) while its 30 days last. The page opens on the records that can still be restored; the restored ones and those past their 30 days are shown by their numbers beside the filters ("1 restored", "1 ta tiklangan").

**Rules.**

- "In use" means a room on it, a lesson (today's, a past one or a future one), a timetable entry of any version, a class's home room, a room closure, an exam, a one-day room change, the history of a lesson, or a lesson deleted for good in the last 30 days. A room that ever held a lesson stays in its history and can only be closed.
- A building or floor cannot be deleted for good within 30 days of deleting one of its floors or rooms for good: the deleted floor or room still names it.
- A restore checks again what adding the record checks: the name is free, the building of a floor is in use when the floor comes back in use, and the floor of a room is in use. An archived building or floor comes back archived.
- Nobody is told: no lesson, teacher or class changes. The audit log records the delete with its reason, and the restore.

**What the person sees.**

- When the record is in use: "This is still in use (a room on it, a lesson, a timetable entry, the history of a lesson, or a floor, room or lesson of it deleted for good in the last 30 days), so it cannot be deleted for good. Archive a building or floor, or close a room, instead."
- When the building or floor it was in was archived or deleted since: "It cannot come back: the building or floor it was in was archived or deleted for good since. Restore that building or floor first, then this."

## Past marks from before go-live

<!-- Sources: spec 10 (Past marks from before go-live; What parents see; The parents' digest), edge/academic-year (the go-live row; Past marks from before go-live), edge/developer-rules (Past marks), edge/people-roles-accounts (the personal data report), 02 (Academic Vice Principal); the owner's spec change of 25 November 2026; task 11.26, plan decisions 1 to 22 and review corrections 1 and 2 -->

**What it is.** A branch that went live in the middle of the year can import the attendance, classwork and homework of its lessons before its go-live date from an Excel file, so that parents see them in the portal. They are history for parents only: nothing is calculated from them, and staff screens never show them.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | Download the template, import a file, see the uploads, withdraw an upload | Every branch |
| Academic Vice Principal | The same | Own branch |
| Parent | See the imported marks of their child on the Grades, Attendance and Homework pages of the portal | Own children |
| Every other role | Nothing | |

**How it works.**

1. School setup → **Past marks before go-live** (**Ishga tushishdan oldingi baholar**) → **Import from Excel** (**Exceldan import**).
2. Press **Download the template** and fill one row per student, date and subject: the UID, the surname and the first name, the date, the subject (its name in Uzbek, Russian or English), the lesson (1 for the first lesson of that subject that day, 2 for the second; empty means 1), the attendance mark, and the title, total and score of a classwork and of a homework. A second classwork or homework of the same lesson goes on a further row with the attendance left empty.
3. Press **Upload the filled file**. The preview lists every row with its problems, rows with problems first, 500 rows a page. Nothing is saved yet.
4. Correct the file and upload it again until no row has a problem, then press **Save all … rows**. Every row is saved at once, or none.
5. The uploads stand on the page **Past marks before go-live**: file name, who saved it and when, the number of rows, and whether it stands or was withdrawn. To take an upload back, open it and press **Withdraw** (**Qaytarib olish**) with a reason.

**Rules.**

- A file holds at most 50,000 rows and at most 10 MB. A large branch imports several files, for example one per class or per month.
- The attendance mark is 0 absent, 1 present, 2 late, 3 at school but not at the lesson, 4 or 5 exempt, or empty.
- A work's title, total and score are filled together or left empty. The title is at most 100 characters. The total is from 1 to 1000 and the score from 0 to the total, each with at most two digits after a point (7.5, never 7,5).
- The date is before the branch's go-live date, in the current academic year, inside a quarter, and a school day of the calendar for the student's grade. Days off before go-live are entered in the calendar first.
- The name is checked against the UID after spelling differences are taken out (Oʻtkir, O'tkir and Ўткир are one name).
- The student was in the branch of the import on that date: a student who moved to another branch later is imported by the branch where the lesson was.
- An attendance-only subject takes attendance only; a comments-only subject takes no row (task 11.61).
- A lesson has one attendance mark, and a work (the same lesson, kind and title) appears once, in the file and in every upload that stands. Titles are compared without case, spaces at either end or apostrophes.
- The same file cannot be imported again while its upload stands; after it is withdrawn it can.
- A withdrawn upload is kept with its reason and its rows; parents no longer see them.
- Parents see past marks on the Grades, Attendance and Homework pages, in the same lists and the same form as the platform's own, with no label: by date, subject and the lesson's number that day, with no time or teacher. The percent of a score is worked out as for any score.
- Past marks are never in an average, a quarter or year result, the rating, a report, the early-warning list, the Today page's latest scores, the parents' digest, or any staff screen or export. The one exception is the personal data report, which lists them all, withdrawn ones marked.
- The upload, the save and the withdrawal are each an entry in the audit log.

**What happens if…**

| Case | What happens |
| --- | --- |
| The go-live date is changed to a date on or before a standing past mark, or cleared | The change is refused, naming the uploads to withdraw first. |
| Two people save files with the same lesson at the same moment | The second save shows the repeat as a problem of its row and saves nothing. |
| A student with past marks is merged with another record | The past marks go to the record that stays. When both records have a standing mark of the same lesson or the same work, the merge is refused, naming the uploads to withdraw first. |
| A student with past marks moves to another branch | The marks stay, and the parents still see them. |
| A student who left the school | Parents no longer see the child in the portal, as for everything else. |
| The next academic year starts | The past marks stay with their year. |
| The calendar or a year's dates change after an import | The past marks stay where they are. |

**What the person sees.**

- A row with a comma: "Classwork: score: write a point, not a comma."
- A row on the go-live date or later: "Date: the date must be before the go-live date."
- A changed go-live date across a past mark: "Past marks from before go-live would fall on or after this date. Withdraw the uploads named first, or choose a later date."

## The school's subscriptions

<!-- Sources: spec 03 (Subscriptions, with its cases), 02 (Super Admin), 11 (Not planned); the owner's spec change of 28 November 2026; task 11.28, plan decisions 1 to 16 and review correction 1 -->

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | See the list, add, change, mark renewed, cancel and restore | The whole school |
| Every other role | Nothing | |

**What it is.** The Super Admin keeps one list of what the school pays for regularly: software, online services, hosting and licences. It is under Setup, Subscriptions. It is a record only: the platform pays nothing, contacts no provider, and no other screen reads the list.

**What a subscription holds.** A name (required), the provider, the website, what it is used for, the branch it is for or the whole school, the plan and the number of seats, the price per billing period in UZS (whole so'm) or USD (at most two decimals after a point), the billing (monthly, yearly or one-time), the start date, the next renewal (for monthly and yearly, after the start date), whether it renews by itself, the responsible person (an active staff member), the email the account signs in with, and notes. A password, a key or a card number never goes in; the form says so under the email and the notes.

**The list.** It opens on the active subscriptions, sorted by the next renewal, one-time purchases last. Each row shows the days left to the renewal; one within 30 days is marked Due soon, a past one Overdue. Today is the day in the branch chosen in the top bar. The list can be filtered by branch or the whole school, and searched by name or provider. Above it is the yearly cost of the active subscriptions, one total per currency: a monthly price counts 12 times, a yearly price once, a one-time purchase not at all. UZS and USD are never added together, and the totals are those of the whole school whatever the branch filter shows.

**Renewed, cancel and restore.** "Renewed" moves the next renewal one month or one year forward. Cancel ends the subscription with an end date (today by default); it leaves the yearly cost and the marks, and shows under Cancelled with its end date. Restore brings it back. Several ticked subscriptions can be cancelled at once. Every add, change, renewal, cancel and restore is in the audit log, which only the Super Admin reads for this list. Reminders before a renewal come later.

**What happens if…**

| Case | What happens |
| --- | --- |
| A monthly or yearly subscription with the next renewal on or before the start date | Refused. |
| A one-time purchase with a next renewal | Refused; the field is hidden for a one-time purchase. |
| A monthly subscription is changed to one-time | Its next renewal is cleared in the same save. |
| A USD price with three decimals, or a UZS price with any | Refused, on the price. |
| "Renewed" on a subscription renewing on 31 January | The next renewal moves to the last day of February. The next "Renewed" moves it to the 28th of March: the day is not remembered. |
| "Renewed" pressed in two tabs | The second is refused as changed meanwhile, so the date moves once. |
| The responsible person leaves the school or goes on leave | The subscription keeps them, marked "left the school" or "inactive"; a new choice offers active staff only. |
| A cancelled subscription | It cannot be changed or renewed until restored. |
| Any other role, through a screen, the API, an integration key or the assistant | Refused. |

## Transfer dates

<!-- Sources: spec 03 (Transfer dates), spec 04 (Movements, Class transfers by the Head Tutor), edge/students-classes-groups (the four Head Tutor rows); task 11.62, pull request #477 -->

**What it is.** The dates of the current academic year on which the Head Tutor may move students to another class. The Head Tutor moves a student only on one of these dates; the Academic Vice Principal and the Super Admin move on any date.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | See the dates, add and remove them | Every branch |
| Academic Vice Principal | See the dates, add and remove them | Own branch |
| Head Tutor | See the dates | Own branch |

**How it works.**

1. School setup → Transfer dates (**Koʻchirish sanalari**).
2. Under **Add a transfer date**, choose the date and press **Save**.
3. To remove a date, press **Remove** in its row and confirm.

**Rules.**

- A date is a school day of the year's calendar, today or later, inside the year. Each date once per branch.
- The list shows how many Head Tutor moves are scheduled on each date.
- Every add and removal is in the audit log.

**What happens if…**

| Case | What happens |
| --- | --- |
| A Head Tutor move is scheduled on the date | The removal is refused and the moves are listed: move them to another date or cancel them first. |
| A Head Tutor move on the date has already happened | The date can be removed; the move stays. |
| The calendar turns the date into a day off later | The Head Tutor can no longer choose it. |
| A date in the past, outside the year, or not a school day | The system refuses it. |
| A removed date | It can be added again. |

## UID sets

<!-- Sources: spec 04 (Student record: System and Contract; Excel import; UID sets), edge/students-classes-groups (the UID rows), edge/developer-rules (Identifiers); task 11.10, pull request #479 -->

**What it is.** The school's one UID system for all branches: each grade has one set, fixed for good, such as 2607XXX for grade 7 and 26-XXX for grade 0. The system gives each student the next number of a set; this page shows how far each set has gone.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | See the table | The whole school |

**How it works.**

1. School setup → UID sets (**UID toʻplamlari**).
2. Each row is a grade: its set, the last number given and how many numbers are left.

**Rules.**

- The sets change only by a change of the spec: the page has nothing to edit.
- "Numbers left" counts only numbers no student holds: a UID typed by hand above the last number given uses one up.
- When a set falls under 50 numbers left, every Super Admin gets one notification, and the row is marked **Under 50 left**.
- A full set is marked **Full**: it gives no more UIDs (see People, Student UIDs).
