# Classes and groups

## Group sets

**What it is.** The groups of one subject in one academic year that share a class, directly or through another group, form a group set: for example the three English groups made from 7 Yale, 7 Oxford and 7 Princeton, or the two mathematics groups of 7 Harvard. The platform works a set out from the groups' classes. Nobody types it, and when a group gains or loses a class its set changes with it.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | See every set; place, move, take out and withdraw; exempt from the subject | Every branch |
| Academic Vice Principal | The same as the Super Admin | Own branch |
| Senior Head Teacher | See the sets of own subjects; place, move, take out and withdraw | Own subjects, every branch |
| Head Teacher | See the sets of own subjects; place, move, take out and withdraw | Own subjects, own branch |
| Principal, Vice Principal for Spiritual and Moral Education, Head Tutor | See every set | Own branch |
| Tutor, Class teacher | See the sets that draw from own classes; only the students of own classes are named | Own classes |

Head Teachers and Senior Head Teachers cannot exempt a student, and cannot create, edit or archive a group.

**How it works.**

1. Open Classes and groups → Groups (**Guruhlar**). The page opens **By set** (**Toʻplamlar boʻyicha**): one row per set, with the subject, the classes, the number of groups, and the students placed, not placed and exempt in no group today.
2. Filter by subject, grade, teacher, or "With students not placed". Tick **Show archived groups** to see archived groups in their sets. **All groups** (**Barcha guruhlar**) shows the list of every group, as before.
3. Open a row to see its groups, then **Open the set** (**Toʻplamni ochish**).
4. The set's page shows the groups side by side (teacher, members, free seats, for girls or boys only), the students of the set's classes not placed on the date chosen (today by default), and the exempt students in no group, with the dates of their exemption.
5. Tick students and choose **Put into 7-E-1** to place them from the date, or press **Place automatically** (**Avtomatik joylashtirish**): every student not placed goes into the smallest suitable group, and exempt students are skipped.
6. For a member of a group: **Move** (**Oʻtkazish**) to another group of the set from a date, **Take out of the group** (**Guruhdan chiqarish**), or **Withdraw** a placement that has not started.
7. The Academic Vice Principal and the Super Admin can tick students and choose **Exempt from this subject** (**Bu fandan ozod qilish**). The exemption form opens with the students and the subject filled in, as a full exemption.

**Rules.**

- "Take out of the group": when nothing was entered for the student in the group's journal since the placement began, the placement is removed as if it never was. Otherwise the student leaves the group from the date chosen, tomorrow by default. What was entered before stays in that journal and counts in the student's results.
- "Today" is allowed for a take-out only when nothing is entered for the student today. A past date is for the Academic Vice Principal and the Super Admin only, in an open quarter. What was entered for the student in the group's journal on or after that date is listed, as for a backdated move: void it with a reason, or choose a date after it.
- A student taken out is listed under "not placed" until someone places them.
- A full exemption from the subject frees the student from being in a group of it while the exemption lasts. A temporary exemption frees no one.
- A Head Teacher cannot take out a student who has a full exemption from the subject in force. The Academic Vice Principal does that.
- A student left "Not placed yet" still counts as not placed for the timetable: the teaching load and the publish preview list the student as a warning, and the timetable can still be generated and published (see "Students not placed in a group" in [Teaching load and timetable](05-teaching-load-and-timetable.md)). The student has no lesson of the subject until placed. A student exempt in no group is not listed.

**Joining or moving to a class.** On a class move the platform keeps every group that also draws from the new class. Every form that puts a student into a class (the class's **Put into a class**, the student list's **Put into a class**, a new student with a class, a move and its change, a return, a restore, and accepting a student from another branch) shows each other split or group subject of the class under **Groups** (**Guruhlar**): **The smallest suitable group** (**Eng mos boʻsh oʻrinli guruh**, the default, tagged "placed automatically, review"), one of its groups, or **Not placed yet** (**Hali joylashtirilmasin**). "Not placed yet" leaves the student under "not placed" on that subject's set, and the History tab records it. A subject the student is fully exempt from needs no group while the exemption lasts.

**Ending a full exemption.** When a full exemption ends early or is voided while the student is in no group of the subject, the end or void asks about each such subject: a group, the smallest suitable group, or "Not placed yet". The answer counts from the first day the exemption no longer covers, also when that day is already past.

**Results.**

- A quarter in which the student had no lessons of the subject, and every day spent in no group was covered by a full exemption, has the result "Exempt". The year result leaves that quarter out.
- A quarter with no lessons and days in no group that no exemption covered is "Not placed, no lessons". It is listed on the closing checklist and the quarter cannot close until the Academic Vice Principal places the student from a date in the quarter or sets "Not assessed". While it is undecided the year result shows "No year result: a quarter decision is missing".
- A quarter with lessons and such days gets its result from those lessons, labelled "not placed from … to …". It is decided at closing: keep the number, or "Not assessed".

**What happens if…**

| Case | What happens |
| --- | --- |
| 7 Oxford is newly split into three English groups with 7 Yale and 7 Princeton, and 50 students are in none of them | The set shows the 50 under "not placed". The Academic Vice Principal or the Head Teacher of English places them, by hand or with **Place automatically**. |
| A Head Teacher of English tries to place a student into a mathematics group, or into a group of another branch | Refused: another subject, or another branch. |
| A Head Teacher of English sees a student who should be exempt | The Head Teacher cannot exempt. The student stays under "not placed" until the Academic Vice Principal exempts or someone places them. |
| A student is placed in the wrong group on 1 December | **Take out of the group**. With nothing entered, the placement is removed. Otherwise it ends on the date chosen; the Academic Vice Principal may choose a past date, and what was entered from it is voided with a reason. |
| A student moves from 7 Yale to 7 Oxford and is in an English group that draws from both | The student stays in that group. |
| A full English exemption is cancelled on 10 February for a student in no English group | The cancel asks about English: the smallest suitable group from 11 February, or "Not placed yet". |

**What the person sees.**

- "The student has a full exemption from this subject. Only the Academic Vice Principal or the Super Admin can take them out of the group."
- "The student already has entries today in this group's journal. Take them out from tomorrow."
- "A past date is only for the Academic Vice Principal or the Super Admin, in an open quarter."

<!-- Sources: spec 05 (Group, Group sets), 04 (Movements, Excel import), 07 (Exemptions, Effect on totals), 02 (Head Teacher), edge/students-classes-groups (the rows of 29 November 2026); task 11.29, pull request #415 -->

## Roster reports

**What it is.** A teacher who finds a student in their journal who does not come to their group or class reports it from the journal (**Bu guruhda emas**, see the journal chapter). The reports come to the page **Roster reports** (**Roʻyxat xabarlari**), so the people who place students can put the lists right. A report changes nothing by itself.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin | See every report; mark it handled or new | Every branch |
| Academic Vice Principal | See every report; mark it handled or new | Own branch |
| Senior Head Teacher | See the reports of own subjects; mark them handled or new | Own subjects, every branch |
| Head Teacher | See the reports of own subjects; mark them handled or new | Own subjects, own branch |

The Principal and the other roles do not open the page.

**How it works.**

1. Open Classes and groups → Classes or Groups, then **Roʻyxat xabarlari** at the top.
2. The list shows the open reports first, newest first: the student, the class or group, the subject, the date of the lesson (with its time in the side panel), who sent it, when, the message, and the state. **Filtrlar** shows the open or the handled ones.
3. Open a report by the student's name. The side panel shows every field, with links to the student's record and to the class or to the group's set.
4. Put the list right on the group set's page or in the class, then press **Koʻrib chiqildi deb belgilash** (Mark handled). **Yangi deb belgilash** (Mark new) opens it again.

**Rules.**

- A new report notifies the Academic Vice Principal and the Head Teachers of the subject, the Senior Head Teacher included; never the person who sent it.
- A student whose record moved to another branch since is shown as "Student now in another branch", without a link; the report can still be marked.
- When a lesson is deleted by force, its reports stay, with the lesson's date and time.
- A report is never deleted. Marking it handled or new is recorded in the audit log.
- While a report on a student is open, the journal row shows **Xabar berilgan** (Reported) and nobody can send another one for that student in that journal. Once it is handled, the mark goes and a new report may be sent.
- When two records of one student are merged, their reports go to the record that stays; if both had an open report in the same journal, the merged record's one is marked handled.
- The reports are part of the student's personal data report.

<!-- Sources: spec 05 (Roster reports), 07 (Entering data: Not in this group), 10 (Notifications to staff), 02; task 11.56 (owner, 7 December 2026) -->

## Class moves by the Head Tutor

<!-- Sources: spec 04 (Movements, Class transfers by the Head Tutor), spec 02 (Head Tutor), spec 03 (Transfer dates), edge/students-classes-groups (the four Head Tutor rows); task 11.62, pull request #477 -->

**What it is.** The Head Tutor moves a student to another class of the same grade of the branch, on one of the branch's transfer dates (School setup → Transfer dates). The move is the same as the Academic Vice Principal's: the student's groups are answered the same way, the seat is checked, and the old journals keep what was entered.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Head Tutor | Move a student on a transfer date, at most twice per student in a year; change or cancel a scheduled Head Tutor move | Own branch |
| Academic Vice Principal, Super Admin | Every move, on any date, with no limit; change or cancel any scheduled move; undo a move | Own branch (Super Admin: every branch) |

**How it works.**

1. Open the student in the student list and choose **Move to another class**.
2. Choose the class and one of the open transfer dates. The form says how many Head Tutor moves are left for the student this year.
3. Press **Save**. Until the date the move is scheduled and can be changed or cancelled.

**Rules.**

- At most two Head Tutor moves per student in an academic year. A scheduled move counts; a cancelled or undone one does not. The moves of the Academic Vice Principal and the Super Admin neither count nor are limited.
- The History tab names who made each move.
- Backdating, an undo after the date, a move to another grade and a first placement in a class stay with the Academic Vice Principal.

**What happens if…**

| Case | What happens |
| --- | --- |
| The Head Tutor moves a student a third time in a year | Refused, naming the two earlier moves with their dates. The Academic Vice Principal can make the move. |
| No transfer date is open | The form says so; the Academic Vice Principal adds dates. |
| The Head Tutor wants a date that is not a transfer date, or one in the past | Not offered; the system refuses it too. |
| The Head Tutor opens a move the Academic Vice Principal made | No change or cancel is offered; the system refuses it too. |
| The Academic Vice Principal changes a Head Tutor move | The new move is the Academic Vice Principal's and does not count toward the two. |
| Two people move the same student at the same moment | The second gets "student changed, reload". |
