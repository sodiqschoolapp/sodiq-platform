# Classes, groups and subjects

> Part of the Sodiq School platform spec, baseline of 3 October 2026 (document revision 88).
> Index and reading order: `docs/spec/00-index.md`. Where an edge-case file is more specific than a module file, the edge-case file applies.

A class is where a student belongs; a group is where a student studies one leveled subject. Subjects carry the grading weights that the journal uses.

| Object | Fields | Rules |
| --- | --- | --- |
| Class | Grade (0–11), name (Oxford, Princeton), language of instruction (Uzbek or Russian), tutor (grades 5–11) or Class teacher (grades 0–4), main classroom, maximum size, academic year. A class is shown as grade and name: 7 Oxford, 0 London. | A student is in exactly one class at a time. There are no class codes such as 7-A. The name is unique within a branch, grade and year. |
| Group | Subject, grade or two grades, name (7-M-1), language, teacher (or a vacancy), maximum size, for girls only or boys only (optional). | Two kinds. A group across classes takes students from several classes of one grade (7-M-1, or a third English group made from 1 Oxford and 1 Princeton), or of two grades (physical education for 9 Edinburgh and 10 Brown together); a group of grades 1 and 2 in a rating subject is refused. A split divides one class, or a pair of classes that do the subject together, into parts for one subject (group 1 and group 2). A group may be for girls only or for boys only; it takes only students of that sex. Whether a class is split for a subject is set in the teaching load; the subject's group switch is only the default. Every student of the classes involved must be in exactly one group for that subject that is open to them, except while a full exemption that covers the subject is in force (`07`, Exemptions), and except a student taken out of a group, or left "Not placed yet" on joining or moving to a class (`04`, Movements), who is not placed until put into one (Group sets, below): a subject whose groups in a class are all for one sex binds only the students of that sex (taekwondo for the boys only); the group set lists the students not yet placed and the exempt students in no group (Group sets, below). |
| Subject | Name in three languages, colour, department, grades, rating exam switch, group subject switch, active switch, journal type (graded, attendance only or comments only), quarterly distribution, language rule switch (on by default), codes switch (off by default; set by the Super Admin only; `09`, Codes). | Inactive subjects do not appear in pickers. Subjects with data are archived, not deleted. |
| Teaching load | Class or group, subject, one teacher or one vacancy, lessons per week, the room or room type if a special one is needed, whether double lessons are allowed, for a group whether it is part of a mixed block. | The journal for that class or group and subject is created when the timetable version containing the row is published. Only teachers whose profile has the subject and every grade of the class or group, and the language of the class or group where the language rule applies, can be chosen. A vacancy can be chosen under the same conditions as a teacher: subject, grades and language. A subject whose groups are all for one sex is always marked as part of a mixed block. |

- Class cards show grade, name, language, number of students, tutor, main classroom, and the current quarter's average and attendance. Group cards show grade, name, number of students, language, teacher, and the same two figures. Both have Edit and Archive.
- A bulk screen places students into classes without opening each profile. Students are placed into groups on the page of their group set (Group sets, below).
- **Excel import of subjects.** Subjects are imported from the system's Excel template, with its column headings in Uzbek, Russian and English, by the Super Admin and the Academic Vice Principal. One row is one subject: the name in the three languages, the department, the grades, the colour, the journal type, the rating exam, group subject, language rule and demanding switches, and for a graded subject the quarterly distribution of the branch of the import; the quarterly distribution applies to every quarter of the current and later years of that branch. The upload first shows a preview of every row with its problems. Nothing is saved until every row is clean; confirming checks everything again and saves all rows or none, and the same file is not imported twice. The codes switch is not in the template; the Super Admin sets it on the subject. A name already used by a subject is a problem of the row, as by hand. The distributions of other branches are set on screen (owner, 7 November 2026).

## Group sets

- **What a set is.** The groups of one subject in one academic year that share a class, directly or through another group, form a group set. Examples: the three English groups made from 7 Yale, 7 Oxford and 7 Princeton; the two groups of 7 Harvard split for mathematics; physical education for 9 Edinburgh and 10 Brown together. A set is worked out from the groups' classes and is never typed: when a group gains or loses a class, its set changes with it. A set is named by its subject and classes ("English · 7 Yale, 7 Oxford, 7 Princeton").
- **The Groups page.** Groups are listed by set. Each set is one row showing the subject, the classes, the number of groups, students placed, students not placed and exempt students in no group. The row unfolds to show its groups. Filters: subject, grade, teacher, and "with students not placed". Archived groups appear under a switch, as before.
- **The set's page.** It shows:
  - the groups of the set side by side, each with its teacher, members, free seats and sex rule;
  - the students of the set's classes who are not placed on a chosen date (today by default);
  - the exempt students in no group, with the exemption's kind and dates.
- **What can be done there.**
  - Tick students not placed and put them into a group from a date.
  - "Place automatically" puts every student not placed into the smallest suitable group (Edge cases, students, classes and groups) and skips exempt students.
  - Move a member to another group of the set (a group transfer, `04`, Movements).
  - Withdraw a planned placement or move.
  - "Take out of the group" for a member, when the placement was wrong and the right group is not decided yet:
    - When nothing is entered for the student in that group's journal since the placement began, the placement is removed as if it never was.
    - Otherwise the student is taken out from a date (tomorrow by default; today only if nothing is entered for them today; a past date for the Super Admin and the Academic Vice Principal only, in an open quarter, with the entries on or after the date handled as for a backdated transfer, Edge cases, students, classes and groups). What was entered before stays in that journal and counts in the student's results, as after a move.
    - Either way the student is back under "not placed", and counted there, until put into a group.
  - For the Academic Vice Principal and the Super Admin only: "Exempt from this subject" for the ticked students. It opens the exemption form with the subject filled in, one exemption per student as a batch (`07`, Exemptions). A full exemption saved there leaves those students in no group.
  - Every placement and move is checked as on the student's record: dates, seats, the sex rule and journal entries.
- **Who.**
  - The Super Admin, in every branch, and the Academic Vice Principal, in own branch: every set, and everything above.
  - The Head Teacher: the sets of own subjects in own branch. The Senior Head Teacher: own subjects in every branch. Both may place students not yet in a group, move students between the groups of a set, take a student out of a group, and withdraw a planned placement or move. They may not exempt, and may not create, edit or archive groups.
  - The Principal, the Vice Principal for Spiritual and Moral Education and the Head Tutor read the sets. A Tutor reads the sets that draw from own classes.
  - Through a key: `02`, Integration keys.

## Roster reports

A teacher reports from the journal that a student is not in their group or class (`07`, Entering data: Not in this group). The reports are listed on the page Roster reports (Roʻyxat xabarlari), linked from the Groups page and the Classes page (owner, 7 December 2026).

- **The list.** Newest first, the open ones first, with a filter for open and handled. Each row shows the student, the class or group, the subject, the lesson's date, who sent it, when, and the message.
- **A report** opens with its fields and links to the student and to the group's set or the class. "Mark handled" closes it and "Mark new" opens it again; both are audited. A report is never deleted. Once handled, the journal row no longer shows "Reported", and a new report may be sent.
- **Who.** The Super Admin and the Academic Vice Principal: every report of the branch. The Head Teacher: the reports of own subjects in own branch; the Senior Head Teacher: own subjects in every branch. The Principal and the other roles do not open the page.
- **Notice.** A new report notifies the Academic Vice Principal and the Head Teachers of the subject (`10`, Notifications to staff).

## Language of instruction

- **Classes.** Every class is an Uzbek class or a Russian class. The Academic Vice Principal sets this when the class is created. It is shown on the class card and is a filter wherever classes are listed.
- **Teachers.** A teacher's profile lists the languages they can teach in: Uzbek, Russian, or both. It is required for anyone who has subjects.
- **The rule.** In the teaching load a teacher can be given a class or group only if they can teach in its language. This is blocked, not a warning. The same holds when a Tutor or a Class teacher is given a class.
- **Subjects outside the rule.** Each subject has a "language rule" switch, on by default. It is switched off for subjects taught in another language whatever the class, for example English, IELTS and SAT. With the switch off, any teacher of the subject can take any class.
- **Groups.** A group takes its language from its classes when they share one. A group that mixes Uzbek and Russian classes is possible; the Academic Vice Principal then chooses the group's language and confirms a warning. For subjects outside the rule there is no warning.
- **Substitution.** For a lesson where the rule applies, teachers who cannot teach in its language are listed last and marked. Choosing one needs a confirmation.
- **Lesson plans.** A shared plan can join only classes with the same language. A master plan is kept per subject, grade and language.
- **Students.** Moving a student between an Uzbek class and a Russian class asks for confirmation.
- **Reports.** Language is a filter in class lists, results, rating and analytics.
- **The list.** The languages are Uzbek and Russian. The Super Admin can add another later.

## Grading weights on a subject

| Distribution | Parts | Used for | Example from the school's notes |
| --- | --- | --- | --- |
| Quarterly, rating subject | Attendance, classwork, homework, rating exam | The quarter result | A 10 · CW 30 · HW 20 · RE 40 |
| Quarterly, other subject | Attendance, classwork, homework | The quarter result | A 10 · CW 50 · HW 40 |

- Each distribution must total 100. The form will not save otherwise.
- The quarterly distribution is set for each quarter separately, so quarter 1 can differ from quarter 2.
- A subject without a rating exam has no rating part, and its journal has no rating exam column.
- **Grades 0 and 1.** Rating subjects have their rating exam in grades 2–11 only. A journal of grades 0 or 1 of a rating subject has no rating exam column, and its quarter result leaves the rating exam out, the other weights scaled up. There is no separate distribution and no setting (owner, 10 November 2026).
- Weights of a quarter can change until the quarter is closed. Each change is logged and results are recalculated at once.
- "Attendance only" subjects have a journal with attendance and comments but no marks. Ma'naviyat soati and the Homework slot are attendance only. "Comments only" subjects (owner, 12 December 2026) have a journal with comments only: a general note to a student for a lesson, "staff only", "visible to parents" or "for the tutor" (`07`, Entering data: Comments), and no attendance and no marks. Their lessons are in the timetable like any lesson.
