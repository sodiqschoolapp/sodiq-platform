# Journal

> Part of the Sodiq School platform spec, baseline of 3 October 2026 (document revision 88).
> Index and reading order: `docs/spec/00-index.md`. Where an edge-case file is more specific than a module file, the edge-case file applies.

There is one journal for each class or group and subject in an academic year. Its columns are the dated lessons from the timetable, and all results are calculated by one set of rules written below.

## Opening a journal

- From the teacher's timetable: clicking a lesson opens the journal already scrolled sideways to that date. Opened any other way, it scrolls to the lesson closest to today.
- From the Journals page: tabs Classes and Groups, then the subject, the teacher or the class. A journal's teachers are the people its lessons of the year, not cancelled, count for: the timetable's teacher, a substitute for the lessons taken, and the acting teacher of a vacancy. A vacancy is never listed. On the Groups tab the class filter keeps the groups that draw students from that class. A teacher's name on the journal discipline page and in a journal's header opens the Journals page filtered by that teacher, for that year.
- Header, in this order: the class or group and the subject as the page title (for example "5 Oxford · Ingliz tili"), then Quarter · Month, then "Teacher: name". The breadcrumbs name the page in the person's language: "Sinf jurnali", "Классный журнал", "Class journal".
- Selectors: class or group, subject, academic year, quarter, month. Student search. Filter.

## Layout

| Part | Content | Behaviour |
| --- | --- | --- |
| Student list | Number, surname and name in alphabetical order, UID. The number counts the students of the main list only, from 1 without gaps; a student in the folded "Left or moved" section has no number, and a student in the folded "Exempt" section keeps theirs. | Fixed on the left. Filled by the system. |
| Quarter results | Attendance average, classwork average, homework average, rating exam (rating subjects only), quarter result, grade 2–5. | Fixed next to the names. Calculated by the system; a switch shows the same figures for the selected month. |
| Lessons | One block per dated lesson. Row 1: date, weekday, soat (`03`, Bell schedule). Row 2: the attendance column, then one classwork column for each classwork of the lesson and one homework column for each homework given at it, each with its title (its code first where the subject has codes on and one is filled; `09`, Codes) and, in front of it, a small coloured tag with the letter of its kind (S for sinf ishi and U for uyga vazifa in Uzbek, К and Д in Russian, C and H in English; the full word on hover). Row 3: "all present" button; under each classwork and each homework, the total label and the total set by the teacher for that work (for example 30, 5 or 100). The short labels follow the person's language, with the full word on hover (table below). A lesson with no classwork and no homework is one narrow attendance column. | Scrolls sideways. Cancelled lessons are grey with the reason. |
| Lesson cells | Attendance mark; for each classwork and each homework, the number typed by the teacher and next to it the percent. | The teacher types the attendance mark and the numbers. The system calculates the percents. |
| Bottom row | Class or group averages: attendance, classwork, homework, rating exam, quarter result. | Calculated. |
| Legend | Attendance marks, grade bands, and the weights in force for this subject and quarter. | Always visible under the grid. |

Short labels of the lesson columns, in the grid and in the exported and printed journal:

| Column | Uzbek | Russian | English |
| --- | --- | --- | --- |
| Attendance | Dav | Пос | Att |
| Classwork | SI | Кл/р | CW |
| Homework | UV | Д/з | HW |
| Total label (a total of 30) | Soni 30 | из 30 | of 30 |

Students who left or moved are shown in a folded section at the bottom with their data intact and without a number.

## Entering data

| Mark | Meaning |
| --- | --- |
| 1 | Present |
| 0 | Absent from school |
| 2 | Late |
| 3 | At school but did not come to the lesson |
| 4 | Temporarily exempt. Set by the system from an exemption; the teacher cannot type it. |
| 5 | Fully exempt. Set by the system from an exemption; the teacher cannot type it. |

- **Attendance.** "All present" marks 1 for every student who is not yet marked and not exempt; the teacher then types the exceptions: 0, 2 or 3. This takes seconds.
- **Classwork and homework.** The columns come from the lesson plan, so a lesson shows only the works it really has. A lesson can have any number of classworks and any number of homeworks, including none of one kind, for example three homeworks and no classwork. Each work has its own column and its own total. The teacher sets the total of a work, then types a number for each student. The system shows the percent next to the number. The rules are under "The total" below. A work added in the journal goes into the plan: in a lesson held while its plan item is missing, the teacher can add any number of classworks and homeworks in the journal, each with a title typed when adding it (required, at most 60 characters) and, in a subject with codes on, an optional code (`09`, Codes), and each is written into the lesson's plan item, created for it (with the plan, when there is none). So every work column comes from the plan (`09`, In the journal).
- **Homework column.** A homework is graded at the lesson where it was given (owner, 25 November 2026). Each homework of a lesson's plan item is a homework column of that lesson: the teacher sets its total and types the numbers there, as for a classwork. No other lesson has a column for it. A homework column follows the edit period, locks and unlocks of its lesson and counts in that lesson's quarter, so homework given at the last lesson of a quarter belongs to that quarter, and homework given at the last lesson of the year has a column like any other.
- **Topic.** Taken from the lesson plan. The plan's owner can change it on the lesson card, which changes the plan item under the plan's rules (`09`, In the journal).
- **Rating exam.** One exam per journal and quarter, only in rating journals (grades 2–11). Like a work, the exam has a total, which the journal's teacher or the Academic Vice Principal sets: 100 until it is changed (owner, 25 December 2026). Each student gets one score from 0 up to the total. The total and the score follow the rules of "The total" below, and the exam counts as its percent: score ÷ total × 100. When one exam is shared by several classes, each journal has its own total, set in that journal. The Head Teacher of the subject in the branch and its Senior Head Teacher oversee the exam as the Academic Vice Principal does: they set its date and total at any time of an open quarter and correct a score or "did not sit" with a reason, and the journal's teacher is told; "exempt" and "not held" stay the Academic Vice Principal's (owner, 26 December 2026).
- **Comments.** A comment can be attached to any attendance mark or score, and a general note to a student for a lesson. Each comment is "staff only", "visible to parents" or "for the tutor" (owner, 10 December 2026).
  - **For the tutor.** A teacher warns the Tutor or Class teacher of the student's class with it. It is staff only: a parent never sees it. It is open until the Tutor or Class teacher of the class the student is in today (an acting one while set) resolves it with a note of what was done, required, at most 500 characters. A resolved comment shows who resolved it, when, and the note, to everyone who reads the comment, its writer included. A resolution cannot be taken back.
  - **A resolution is not data on a lesson.** It is written whatever the lesson's edit period, lock or closed quarter, and changes nothing in the journal.
  - **A change by the writer.** A change of the text or of the choice ends the resolution; changed back to "for the tutor", the comment is open again. A cleared comment is no longer listed.
  - **No Tutor.** A student of a class with no Tutor or Class teacher keeps the comment open until one is set; a student who left the school leaves the Tutor's list.
  - Every resolution is audited.
- **Not in this group.** Beside the comment button of each student's row, in lesson mode and in the name column of the grid, a ⋮ menu holds "Not in this group" ("Not in this class" in a class journal). It sends a report with an optional message of at most 500 characters to the people who place students (`05`, Roster reports); the report names the student, the class or group, the subject, the lesson and its date, who sent it and when. It changes nothing by itself: the student stays in the list and is marked as usual. While a report on a student and journal is open, the row shows "Reported" and the item cannot be sent again. Whoever may enter the lesson may send it, also after the edit period (owner, 7 December 2026).
- **Saving.** Every cell saves by itself and shows a saved sign. There is no Save button. If the connection drops, entries wait on the device and are sent when it returns; the page warns before closing with unsent entries.
- **Keyboard.** Arrows, Tab and Enter move between cells; digits and a point (or a comma) type; a key opens the comment.
- **Lesson mode.** On a phone, one lesson is shown at a time (owner, 2 December 2026; the journal grid on a computer is unchanged):
  - **Order.** The lesson comes first; Print, PDF and Excel, the filter, the edit period and the reminders follow below it. There is no separate "edit lesson" button: what the lesson card edits is on the page.
  - **Topic.** The topic shows with its field, ready to type, under the rules of the lesson card (`09`, In the journal); where the plan row is closed it is read only, with "Ask to edit this lesson".
  - **Three tabs, always shown: attendance, classwork, homework**, each with the number of students marked out of the students to mark (exempt students are not counted), for example 10/22. The classwork and homework tabs are there for convenience: a lesson has a classwork or a homework only once the teacher types its title, under the card's rules. A work's tab shows its title and its total, then each student with one number box, which takes a number once the total is set and shows "/ total" after it. A "+" adds another work of that kind as a tab of its own. A planned work that was not done is marked "not held" from its tab. At the bottom of a work's tab, "Mark the rest not graded" is the one click of "not graded" (Lesson status).
  - **Attendance in words.** Under each name, four buttons: Keldi, Kelmadi, Kech, Kirmadi (Present, Absent, Late, Skipped in English), for the marks 1, 0, 2 and 3; one tap saves the mark. The chosen button is a light tint with its text in the matching colour, never a solid fill: Keldi the success tint, Kelmadi and Kirmadi the danger tint, Kech the warning tint; the others white with muted text. The grid on a computer keeps its marks as `docs/design-system.md` (Status labels) draws them. "All present" stays at the top. An exempt student shows the kind of exemption and no buttons.
  - **Names** take up to two lines and are never broken inside a word; the buttons or the number box stay in the same place on every row.
  - **Saving** is automatic, as everywhere in the journal: each box shows that it is being sent, saved (a small mark inside it) or not saved (tap to try again), in space that is always there, and one line at the top of the tab says that everything is saved, that saving is in progress, or how many entries are not saved. A sign or message that appears in some states never moves the layout.
  - **The keyboard** of a number box is the phone's decimal keypad, with no extra buttons on the rows.

## The total: one flexible way to grade

Every classwork and homework has a total, set by the teacher in the column header. The teacher types a number for each student and the system turns it into a percent of the total. The school does not prescribe a scale: each teacher chooses for each work, and every choice ends as a percent.

| The teacher wants to | Sets the total to | Types for a student | System shows |
| --- | --- | --- | --- |
| Count completed questions | 30, the number of questions given | 12 | 40% |
| Grade on a 5 scale | 5 | 4 | 80% |
| Grade in percent | 100 | 85 | 85% |
| Give half points | 10 | 7.5 | 75% |

- The total is a number of 1 or more, with up to two digits after the decimal point, for example 30 or 7.5, typed and shown like a score (owner, 25 November 2026). Numbers cannot be typed for a work until its total is set.
- The number typed is from 0 up to the total. A number above the total is refused.
- The number typed may have up to two digits after the decimal point, for example 7.5 or 8.25 (owner, 25 November 2026). A comma typed is read as the point, in every language (a phone set to Uzbek or Russian shows a comma on its decimal keypad; owner, 2 December 2026). The number is kept exactly as typed, enters every calculation as an exact fraction, and is shown with a point, without trailing zeros (7.50 shows 7.5).
- The percent is shown as a whole number: 13 out of 30 shows 43%. The exact value is kept and used in every average.
- Each work has its own total. A teacher can use 30 for one homework and 5 for the next. The last total the teacher used in that journal is offered for the next work.
- The teacher can change a total inside the edit period. All percents of that work are recalculated at once. If a number already typed is above the new total, the change is refused and those students are listed.
- Only the percent goes into averages, results, rating and reports. The number and the total stay visible in the journal and in the cell history.

## Exemptions

An exemption is granted by the Academic Vice Principal; it is not a mark the teacher chooses. While it lasts, the student is out of the journal: their cells are closed, and the teacher works only with the students who are expected in the lesson.

| Field | Notes |
| --- | --- |
| Student | One student per exemption. |
| Kind | Temporary: from a date to a date. Full: from a date to the end of the academic year, or until cancelled. |
| Scope | All subjects, or chosen subjects (for example physical education only). |
| Dates | Whole days, or chosen lesson slots of one day: for example a competition in the afternoon, or a student who falls ill and is allowed to leave after the third lesson. |
| Reason and document | A reason is required. A file such as a medical certificate can be attached. |
| Granted by | The Academic Vice Principal of the branch, and the Super Admin, who can do everything any role can. No other role can create, change or request an exemption in the platform. |

In the journal:

- Cells of exempt lessons show mark 4 (temporary) or 5 (full), set by the system, and are closed. The teacher types only 0, 1, 2 and 3.
- "All present" skips exempt students. Reminders about missing attendance or missing numbers do not count them.
- A student who is exempt for the whole month on screen is moved to a folded "Exempt" section at the bottom, with the dates. A student exempt for part of the month stays in the list, with the closed cells grey.
- The teacher sees the kind and the dates, not the reason or the document.
- The exemption belongs to the student, so it stays in force through a class or group transfer.
- A full exemption that covers a subject (all subjects, or that subject chosen) frees the student from being in a group of that subject while it is in force (`05`, Group). A student not yet placed can be exempted from the group set and left in no group. A student who is already in a group stays there unless the Academic Vice Principal or the Super Admin takes them out, from a date on or after the exemption's start. A temporary exemption frees no one from a group.
- A student in no group of a subject is in none of its journals.
  - **Exempt.** A quarter in which the student has no lessons of the subject left, and every day of it that the student spent in no group was covered by a full exemption of the subject, has the result "Exempt" (Effect on totals). The subject still appears with that result in the results, the report card and the closing checklist.
  - **Not placed, not exempt.** Days in no group that no exemption covers (a student taken out of a group, or left "Not placed yet") never make a result "Exempt". A quarter with no lessons of the subject in which some days in no group were covered by no exemption (the student was not placed all quarter, or exempt for part of it and not placed for the rest) is listed on the closing checklist as "not placed, no lessons", and the quarter cannot be closed until the Academic Vice Principal decides it: place the student from a date in the quarter (Edge cases, students, classes and groups, backdating), or "Not assessed". A quarter with lessons of the subject and some days in no group covered by no exemption gets its result from the lessons of the groups the student was in, as after a move, labelled "not placed from … to …", and the Academic Vice Principal decides it at closing: keep the number, or "Not assessed", as for a flagged result (Quarter result).
- When such an exemption ends early, is cancelled or is voided while the student is in no group of the subject, the same step asks, for each subject it freed, from the first day the exemption no longer covers: a group chosen, the smallest suitable one, or "Not placed yet".

### Effect on totals

One rule covers every figure: a student is measured only on the lessons they were expected at.

| Figure | Effect of an exemption |
| --- | --- |
| Student's attendance, classwork and homework averages | Exempt lessons, and works given in them, are left out. |
| Quarter result | Calculated from the remaining lessons. If none remain, the result is "Exempt": no number and no grade. If fewer than one third of the quarter's lessons remain, the result is calculated and flagged with the count, for example "based on 8 of 40 lessons". When closing the quarter, the Academic Vice Principal decides each flagged case: keep the number, or set "Exempt". The quarter cannot be closed while a flagged result is undecided. |
| Rating exam | If the exemption covers the exam date, the student is exempt from the exam (that part is left out and the other weights are scaled up), or sits it later and the score is entered then. |
| Year result | The mean of the quarters that have a result, each as published (rule 11). |
| Class and group averages, subject mastery | Exempt lessons and "Exempt" results are not counted. |
| Rating | In one subject, a student with "Exempt" is not ranked. Across subjects, the mean covers the subjects that have a result, and the student is marked as having fewer subjects. |
| Stipend list | A candidate with an "Exempt" or flagged result is marked for the Super Admin's decision. |
| Attendance reports and daily percent | Exempt is its own category. It is never counted as absent, and exempt students are taken out of the number expected that day. |
| Journal discipline report | Exempt cells do not count as unmarked. |
| The parent portal and digest (Release 2) | An exempt lesson is never shown or sent as an absence. |

### Problem cases

| Case | Solution |
| --- | --- |
| The exemption is entered after the fact, for example a certificate arrives a week later. | Before saving, the system lists the lessons in the range that already hold data. Absent, skipped and empty cells become exempt automatically. Each lesson with a "present" or "late" mark, or any number, needs a choice by the Academic Vice Principal: leave it as attended (the exemption skips it) or exempt it and clear the numbers. Earlier values stay in the cell history. |
| The student returns early, or the exemption must be longer. | The Academic Vice Principal changes the end date. Cells open or close from that date. |
| Two exemptions would overlap. | Refused only when both cover all subjects, or both name the same subject. A year-long exemption from one subject and a short all-subjects exemption can exist together. The system offers to extend an existing one where that is what is meant. |
| The dates fall in a closed quarter. | The part inside a closed quarter is refused until that quarter is reopened, because final results would change. The part in an open quarter is applied. |
| A teacher finds a student missing for a reason that deserves an exemption. | The teacher marks what happened (absent). When the exemption is granted, the mark changes to exempt automatically. |
| An exempt student takes part in the lesson anyway. | Nothing is recorded. If the student should be graded again, the exemption is ended from that date. |
| Exemptions are used too freely. | An Exemptions page lists all of them with filters (class, kind, subject, in force, ending this week), each with its reason, document and who granted it. Every change is in the audit log. |
| An exemption ends. | Cells open by themselves from the next day. The student's Tutor and teachers see "back from exemption" on that day. |
| A student leaves during the day for a competition, or falls ill and is allowed to go home. | The Academic Vice Principal exempts the remaining lesson slots of that day. Lessons already held keep their marks and numbers. |

## Calculation rules

1. Attendance value of a lesson: present 100, late 50, skipped lesson 0, absent 0. The values for late and skipped can be changed in settings. Exempt lessons (marks 4 and 5, set by the system from exemptions) are left out of all that student's averages.
2. Classwork percent = number typed ÷ total of that work × 100. Homework percent is calculated the same way. Whatever total the teacher chose, only this percent is used from here on.
3. There is no lesson score (owner, 24 November 2026). A lesson's attendance and works count only in the quarter averages of rules 5 and 6. This rule keeps its number so that the numbers of the rules after it do not change.
4. An empty score is not counted. For work not done the teacher types 0. Reminders show lessons where some present students have no score.
5. Quarter attendance average = the mean of the attendance values of all the student's lessons held in the quarter, without exempt and cancelled lessons.
6. Quarter classwork average = the mean of the student's classwork scores in the quarter; each work counts equally, also when one lesson has several. The homework average is calculated the same way.
7. Quarter result = attendance average × its weight + classwork average × its weight + homework average × its weight + rating exam × its weight, using the weights of that subject and quarter.
8. While a part has no data, the result is shown as provisional: calculated on the parts that exist, scaled to 100, and marked. A quarter cannot be closed in a rating subject until every student has a rating exam score, "did not sit" (counts 0) or "exempt" (the part is left out).
9. Grade = the band of the rounded quarter result: 0–49 is 2, 50–66 is 3, 67–83 is 4, 84–100 is 5.
10. Numbers are kept exact and rounded only for display: to a whole number, halves up. The year result is the one figure calculated from rounded numbers, the quarter results as published (rule 11).
11. Year result = the mean of the four quarter results as published, each rounded to a whole number as it is shown, rounded once more for the year. A quarter whose result is "Exempt" is left out. Quarters shown 50, 50, 49 and 50 give 49.75, shown as 50, grade 3: a report card must add up.

Worked example with weights 20 · 20 · 20 · 40: attendance 100, classwork 50, homework 30, rating exam 49 give 20 + 10 + 6 + 19.6 = 55.6, shown as 56, grade 3. This matches a real row in last year's journal on myss.uz.

## Editing rules and locks

- Attendance and scores can be entered from the lesson's start time, not before.
- A teacher can change a lesson for 7 days after it; the number is a setting of the Academic Vice Principal. After that the lesson is locked and can be unlocked for a limited time by the Head Teacher or Academic Vice Principal.
- The Academic Vice Principal closes a quarter, using the checklist described under Closing a quarter. Journals of that quarter become read only and the results are stored as final. Reopening needs a reason and is logged.
- Every cell keeps its history: old value, new value, who and when. It opens from the cell.
- Two people can work in one journal. Changes appear live for both. If both change the same cell, the second person is told and sees both values.
- A student's cells start on the date they joined the class or group and end on the date they left. Other cells are closed.

## Closing a quarter

The Academic Vice Principal closes a quarter from one checklist screen. It lists everything unfinished, grouped by teacher and class, with a link to each item and a "remind" button that sends the list to the teachers concerned.

| Item | Effect |
| --- | --- |
| A rating exam entry is missing: no score, "did not sit" or "exempt" | Blocks closing |
| A result flagged "based on few lessons" is undecided | Blocks closing |
| A graded subject has weights that do not total 100 for this quarter | Blocks closing |
| A lesson is temporarily unlocked for editing | Blocks closing until it locks again |
| Lessons with no attendance | Warning |
| Planned works with numbers missing | Warning |
| Lesson plans incomplete, or items "not covered" | Warning |
| Students with no result in a subject and no exemption | Warning |

- With no blocking item left, the quarter can be closed. Warnings must be acknowledged; they are stored with the closing record.
- A quarter cannot be closed before its last day. The checklist opens two weeks earlier so problems can be fixed in time.
- Closing is never automatic. After the last day the Academic Vice Principal is reminded until the quarter is closed.
- The whole branch is closed in one step.
- Homework given at the last lesson of the quarter belongs to that quarter, like every work of that lesson.

## Transfers

Results follow the student. The quarter result in a subject uses all of the student's lessons in that subject during the quarter, from the old and the new class or group. The new journal shows the carried-in averages with a marker; the old journal keeps the student in the folded section.

## Reminders

A panel on the journal and on the teacher home page lists: lessons with no attendance, planned works whose numbers are missing, lessons with no topic (graded subjects only), rating exam scores missing in the last two weeks of a quarter, and lessons about to lock.

## Lesson status

Every lesson that has been held shows a status, on the teacher's home page, on the timetable and in the journal header. The home page sums it up, for example "3 of 5 lessons complete".

| Status | Meaning |
| --- | --- |
| Nothing entered | The lesson was held and nothing is entered. |
| In progress | Attendance is marked, but a planned work still lacks its total or some numbers. |
| Complete | Attendance is marked for every expected student, and every planned work is graded or marked "not held". |
| Locked incomplete | The edit period ended before the lesson was complete. It needs an unlock. |

- A lesson with no classwork and no homework is complete as soon as attendance is marked.
- Exempt and absent students are not waited for. A present student left without a number keeps the lesson in progress; the teacher can set those cells to "not graded" in one click, which completes the lesson and leaves them out of the average.
- Future and cancelled lessons have no status and are not counted.
- A substituted lesson counts for the substitute on that day.
- Head Teachers and the Academic Vice Principal see the same counts per teacher; they feed the journal discipline report.

## Class attendance

A page of its own, Class attendance (Sinf davomati), in the menu of the roles below. A class and a date are chosen: today by default, the day before and after one click away.

- **Rows and columns.** Rows are the class's students on that date; columns are the class's lessons of the day in soat order. Lessons of one soat in parallel (the groups of a subject, the halves of physical education) share one column, and each cell shows the student's own lesson with its group. Cancelled lessons are left out.
- **Cells.** A cell is the attendance mark as the journal draws it: 1, 2, 0 or 3, an exempt 4 or 5, empty while not entered, and nothing for a lesson not yet started. A student exempt that day, or back from exemption that day, is marked so beside the name.
- **Figures.** Each row ends with the lessons attended out of the lessons marked that day, and the day's reason or "no reason"; the foot of each column shows the same for the lesson, or "not entered". The figures come from the calculation module, as the daily attendance percent of `edge/journal` does.
- **Reasons.** A 0 or 3 is a button. It opens a card over the grid, not a side panel, with the student's day, a line naming the lessons the reason covers (the day's 0 and 3 cells, for example "The reason covers lessons 2, 3 and 4"), and the day's reason (`edge/journal`: one record per student and date). Those who edit reasons edit it there; the others read it. A 0 or 3 already covered by a reason shows a small document icon.
- **Week.** A switch shows the week of the date in place of the day, and the arrows then move a week at a time. Rows are the class's students of any school day of the week; columns are its school days: the days the branch works (a setting of the branch), and another day only when it holds a lesson of the class, or of a group of its students, that is not cancelled. Each day shows one small square per lesson in soat order, with the mark as the day draws it; each row ends with the week's lessons attended out of the lessons marked, the foot of each day holds the class's day, and the foot of the week the class's week. The week shows the marks only, not the reasons; a day's name opens that day, and a 0 or 3 opens the card of its day.
- **Tabs.** The page has two tabs: **Davomat** (Attendance: the day or the week, above) and **Sabablar** (Reasons).
- **Sabablar.** The one list of absences and their reasons: the days of the chosen classes (every class the reader may read first) in a quarter (the current one by default; a reason can be written until its quarter closes) on which a student had a 0 or 3, or has a reason, oldest first, each with the day, the student and the class, the marks and their lessons, and the reason. It opens on the days with no reason yet, and shows them all at a switch. Writing the reason opens the same card as a 0 or 3 of Davomat; a row opens the day's record, where a file is attached to the reason. The Vice Principal for Spiritual and Moral Education has no such list.
- **Who opens it.** The Tutor and the Class teacher, own classes only; the Head Tutor, the Academic Vice Principal, the Principal and the Super Admin, every class of the branch.

## Comments-only journals

A journal of a comments-only subject (`05`, Subject; owner, 12 December 2026) shows the student list and one column per dated lesson, each cell holding the note to the student for that lesson; there is no attendance, no work, no rating exam, no quarter results and no legend of weights. Lesson mode shows the student list with the comment button only. Its lessons have no lesson status: they are not counted on the teacher's home, in reminders, in "lessons about to lock" or in the journal discipline report. They are not columns of Class attendance and do not count in any attendance figure. The edit period and locks apply to its notes as to every comment.

## Who can do what

| Role | Journal access |
| --- | --- |
| Teacher | Enters and edits in own journals inside the edit period. |
| Substitute teacher | Enters for the substituted lesson only. |
| Head Teacher, Senior Head Teacher | View all journals of their subjects, a Head Teacher in own branch and a Senior Head Teacher in every branch; unlock lessons. Oversee the rating exam of those journals as the Academic Vice Principal does: set its date and total and correct its scores with a reason; "exempt" and "not held" are not theirs, nor a reopened quarter, nor the exam of a journal they teach themselves (owner, 26 December 2026). |
| Academic Vice Principal | Views all journals; corrects with a reason; unlocks; grants exemptions; closes quarters. |
| Principal, Vice Principal for Spiritual and Moral Education, Head Tutor | View only (the last two see attendance). |
| Tutor | Views journals of own class. Enters attendance in own Ma'naviyat soati and Homework slot journals. |
| Student, Parent | Own results in the portal (Release 2). |

Export to Excel and PDF, and print, for a month or a quarter.
