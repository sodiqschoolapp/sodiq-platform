# People

> Part of the Sodiq School platform spec, baseline of 3 October 2026 (document revision 88).
> Index and reading order: `docs/spec/00-index.md`. Where an edge-case file is more specific than a module file, the edge-case file applies.

Every student and staff member has one profile that keeps its full history. Records with data are archived, never deleted.

## Student record

| Block | Fields |
| --- | --- |
| System | UID: the student's number in the school's unified UID system (for example 2607001; the main file writes it as SI2607001). See UID sets below. In Release 1 it is typed by hand when the student is created, in any form; the system checks only that it is filled and not already used. From Release 2 the system takes the next free number of the grade's set. Shown on the profile and in every list. |
| Personal | Photo, name, surname, paternal name, sex, date of birth (optional), passport or ID with JSHSHIR or birth certificate number, phone, email, address (optional), region, previous school, diagnostic test score. |
| Close relatives (optional) | Full name, relationship (father, mother, grandfather, grandmother, uncle, aunt, brother, sister, guardian, other), main phone (optional), workplace, email. A relative is a separate record that can be linked to several students. One relative of the student is the responsible relative, who holds the family account; see Close relatives below. |
| Contract | Optional: a contract number and a contract date. A contract entered has its date; its number may be left empty. Two students may have the same contract number. |
| Academic | Class, groups, tutor and main classroom (both come from the class), transfer history. |
| Payment | Scholarship type and amount; with no scholarship chosen, the type is None. Stipend history (filled from Release 2). |
| Medical | Filled by the nurse module in Release 3. |
| Status | Active: studying at the school, including while exempt. Inactive (archived): left the school entirely; all data is kept and the student can be brought back. Graduated. |

- Student list columns, in this order: checkbox, number, photo, UID, name and surname, class (grade and name, for example 7 Oxford), groups, tutor, status. A last column shows the current quarter's attendance percent and average.
- Filters: grade, class, group, status, language. Search by name or UID. Phone numbers are not shown in the list.
- Bulk actions on ticked rows: put into a class, put into a group, archive, export.
- **Excel import.** Students are imported from the system's Excel template, downloaded from the student list, with its column headings in Uzbek, Russian and English. One row is one student: every typed field of the student record, the UID, the start date, the class (grade and name), the contract, the scholarship, and up to three close relatives (full name, relationship, main phone, workplace, email; the first is the main contact, the responsible relative). The date of birth, the scholarship (None when empty), the contract (a number needs its date) and the relatives may be left empty; the same contract number may stand on several rows. The Super Admin and the Academic Vice Principal import into their branch. The upload first shows a preview of every row with its problems. Nothing is saved until every row is clean; confirming checks everything again and saves all rows or none (Edge cases, students, classes and groups). Each student is placed in the class from the start date, and into the groups the row names: up to eight group columns, each holding a group name such as 7-M-1 (the subject is the group's). The row names one group for every split or group subject of the class that binds the student (Classes, groups and subjects, Group), a group of the year of the start date that takes students from that class and has a free seat from the start date; nothing is placed automatically. A missing, unknown, full or unsuitable group, or two groups of one subject, is a problem of the row (owner, 7 November 2026). An exempt student is placed like every other; the exemption is entered afterwards. A full exemption from a subject then lets the Academic Vice Principal or the Super Admin take the student out of its group (`07`, Exemptions). Students can still be entered by hand, with the bulk screens for placing them. Export to Excel is available from the start.
- Profile tabs: Overview, Results, Attendance, Exemptions, Timetable, Relatives, Contract and scholarship, History, Comments.
- **Who reads what.** Each role sees the data related to its work. The fields are grouped, and each group has named readers (Edge cases, people, roles and accounts: Personal data and the audit log); the diagnostic test score has readers of its own there. A Teacher sees only the students they teach, with the Basic fields.

## UID sets

The school has one UID system for all branches ("Yagona UID tizimi"). Each grade has a set for the academic year: four digits, followed by a number from 001 to 999.

| Grade in 2026–2027 | Set |
| --- | --- |
| 1 | 2601XXX |
| 2 | 2602XXX |
| 3 | 2603XXX |
| 4 | 2604XXX |
| 5 | 2605XXX |
| 6 | 2606XXX |
| 7 | 2607XXX |
| 8 | 2507XXX |
| 9 | 2407XXX |
| 10 | 2307XXX |
| 11 | 2308XXX |

- From Release 2, a new student receives a UID from the set of the grade they join.
- A UID stays with the student for good. It does not change when the student moves up a grade, changes class or branch, or leaves and returns, and it is never given to another student.
- A set belongs to the students who are in a grade together and moves up with them: the set 2607 will serve grade 8 in 2027–2028, and a new set is opened for the new grade 0 (a reading of the table, decided with Release 2).
- **Release 1.** The UID is typed by hand, in any form: digits, letters or both, up to 20 characters. The system refuses an empty UID and one already used by any student, compared without spaces and ignoring upper and lower case. It does not check the grade's set.
- **Release 2.** The Super Admin keeps the table of sets for each academic year. When a student is created, the system offers the lowest free number in the set of the student's grade and reserves it in the same step as the save. At year rollover the sets move up with their grades and a set for the new grade 0 is proposed for confirmation. When a set is full, the system says so and the UID is typed by hand.

## Close relatives

A close relative is a person record of its own, not a set of fields inside the student. One relative can be linked to several students, and one student can have several relatives. In the platform a relative is a "Parent": the relative list and the relative's page are the Parent list and Parent page, whatever the relationship. Each student has one family account, held by the main contact, the responsible relative. One relative can be responsible for several students and sees them all in one account; brothers and sisters have one responsible relative. The other relatives are records only: they have no account, slip or digest (owner, 30 November 2026).

| Field | Rule |
| --- | --- |
| Full name | Required. |
| Main phone | Optional (owner, 30 November 2026). Unique when given: no two relatives can have the same main phone, and one phone number belongs to one adult, a staff member or a relative. A relative whose main phone is a staff member's phone is marked as the same person automatically (see Edge cases). A student's own phone may repeat a relative's. Stored in international format, +998 by default; other country codes are accepted. |
| Workplace | Optional. |
| Email | Optional. |
| Relationship | Required. Kept on the link between the relative and each student, so the same person can be father of one student and uncle of another. |

- **Relatives are optional.** A student can be saved with no relative, by hand or by the import, and the last relative of a student can be removed. When a student has relatives, exactly one is the main contact. A student with no relative has no parent access in the portal.
- **Adding a relative.** One search field finds an existing relative of the whole school, by any words of the name (in Latin or Cyrillic letters) or by the phone from 4 digits. Each result shows the name, the full phone, and each linked child's first name, class and branch (owner, 30 November 2026). Picking one links that relative to the student, and a second record is not created. Otherwise "Create a new relative" takes what was typed. A new relative with the name of an existing one is shown with the question "Is this the same person?" and the existing ones listed; it is not refused, because names repeat. The search is for the roles that add relatives.
- **Changing a phone.** If the new number already belongs to another relative, the change is refused and that relative is shown.
- **Main contact.** One relative of each student is marked as the main contact and receives notices first. The main contact is the responsible relative and holds the student's family account.
- **Change responsible.** One action on the student's Relatives tab makes another relative the main contact: one already linked, an existing relative found by the search above, or a new one. The previous responsible relative stays linked as a record (the default) or is unlinked. When the previous one is also responsible for the student's brothers and sisters, the action offers "for them too", ticked by default, so the family keeps one account. The child moves to the new relative's family account at once. The previous relative's account stops signing in once they are responsible for no student. A change of main contact that would leave brothers and sisters with different responsible relatives shows a warning naming the others; it is not refused.
- **Relative's page.** Shows the relative's data and all linked students. Editing the phone or name here changes it for every linked student.
- **Finding relatives.** The Academic Vice Principal has a Relatives list with search by name and phone. For the readers of family accounts (the Super Admin; the Academic Vice Principal, the own branch) it filters by the family account (no account yet, waiting for a password, password chosen, not the responsible relative) and by Telegram (linked, not linked); its Excel export follows the filters (owner, 2 December 2026). Ctrl+K finds a relative by phone for the Super Admin, the Principal and the Academic Vice Principal, and lists the relative's children. The student's Relatives tab shows the linked relatives.
- **Removing a link.** Unlinking a relative from one student does not affect their other students. A relative with no linked students is archived.
- **Family account.** In Release 2 the responsible relative's record holds the family account. It is claimed through the school's bot or with a printed slip (`10`). The family shares its login and password. The account sees every active student the relative is responsible for whose link has portal access switched on, in any branch. The main phone is not used for sign-in, and the bot does not check it; it stays unique because one phone belongs to one adult. The Parent page shows the account's state: no account yet (it is made when the parent connects through the bot, or a slip is printed); waiting for the parent to choose a password (with the date of a reset after one); password chosen by the parent; or not the responsible relative; and its Telegram chats.

## Teacher and staff record

| Block | Fields |
| --- | --- |
| Personal | Category: the person's current roles in the branch, read from their assignments and never typed (Super Admin, Principal, Academic Vice Principal, Vice Principal for Spiritual and Moral Education, Head Tutor, Tutor, Class teacher, Senior Head Teacher, Head Teacher, Teacher); a role whose assignment covers every branch (Super Admin, Senior Head Teacher) counts in each branch. Photo, full name, sex, date of birth (optional), education level, phone (optional), email. Staff ID given automatically when the record is first saved, in the form S-YYNNNN: "S", a hyphen, the last two digits of the year the person was first hired (the year of the admission date, or, for a record saved without one, of the day it is first saved in the branch's time zone) and a four-digit number in order of hiring within that year (S-260001 is the first person hired in 2026). |
| Academic | Branches: one main branch and any further branches where the person works. Division: one main division and any further divisions. Department: required in Academic, optional in other divisions; a teacher's subjects come from one department, except subjects taught only in grades 0–4, which may come from any department. Subjects, each with the grades taught (multiple). Languages of instruction: Uzbek, Russian or both. Classes taught, filled from the teaching load. Admission date (optional). Contract type (full or part time) and date. |
| Availability | Days and hours the teacher is at school, entered for each branch where they work as entries that each apply from a date. Used by the timetable. A new entry starts tomorrow at the earliest while an entry of that branch is in force today, so hours that already applied are kept. It may start today when no entry is in force today, or when the person has no lesson dated today in that branch (as teacher or substitute) and the branch's first lesson of today has not begun. |
| Status | Active, inactive, left. |

- For the readers of staff accounts (the Super Admin, the Principal, the Academic Vice Principal) the teacher list also filters by the account (no account, waiting for a first sign-in, password chosen, locked) and shows the date of the last slip; its export follows the filter (owner, 2 December 2026).
- Teacher list columns: checkbox, number, photo, name, ID, category, branches, department, subjects, grades (7-sinf, 8-sinf), languages of instruction, phone, status. A last column shows the quarter average of the teacher's students. The category column shows the person's current roles in the branch, and the category filter offers every role.
- Excel export as for students. Staff are imported from the system's Excel template in the same way as students: one row per person, with the personal fields, the main division and department, the subjects with the grades taught, the languages of instruction, the admission date, the contract type and date, the role (Teacher or Tutor, or none), and the availability. The date of birth, the phone and the admission date may be left empty. The availability has one column per weekday, Monday to Saturday, each holding the hours of that day, such as 08:00-16:05, or several ranges separated by commas, such as 08:00-12:00, 13:30-16:05; an empty cell means not at school that day, and a row with every day empty adds no availability. The hours apply in the branch the import runs in, from the admission date, or from the day of the import (in the branch's time zone) for a row without one. A wrong hours cell (not a time, an end before its start, overlapping ranges, a time outside the day) is a problem of its row in the preview, checked as availability entered by hand. Only the Super Admin imports staff (Edge cases, people, roles and accounts). Each person given a role gets an account, and the first passwords are printed on slips. Availability can also be entered by hand.
- In Release 1 the Super Admin creates staff accounts; the Academic Vice Principal sees the teacher list. HR takes this over in Release 3.
- **Vacancy.** A vacancy is a staff record that stands for a teacher not yet hired: a name such as "English vacancy 2", one branch, the Academic division and one department, subjects with the grades taught, languages of instruction, availability and contract load, and nothing personal. It has no staff ID, no account, no category and no roles; it cannot be a Tutor, a Class teacher, a Head Teacher or hold any assignment. The Academic Vice Principal of the branch creates, edits, fills and closes it. The teacher list shows vacancies in a section of their own, and exports leave them out unless asked. Status: open or closed; its history lists every fill with the date, the person and the rows. A vacancy cannot be closed while a load row names it or a future lesson is under it. One that never held a load can be deleted; one that did is closed and kept.

## Movements

- **Class transfer and group transfer.** One action with an effective date. The student's past attendance and marks stay where they were entered, and results follow the student (see Journal). The profile History tab shows each move with dates. In the group sets of their subjects, Head Teachers place students not yet in a group, move students between the groups of a set, take a student out of a group, and withdraw a planned placement or move (`05`, Group sets); class transfers are done by the Academic Vice Principal. When a student joins a class or moves to another one, a group that also draws from the new class goes on. For each other split or group subject of the new class that binds the student, the person chooses a group, leaves it to the platform (the smallest suitable group, tagged "placed automatically, review"; the default), or chooses "Not placed yet": the student is then listed under "not placed" on that subject's group set (`05`, Group sets).
- **Leaving the school.** Asks for confirmation, date and reason. The student becomes inactive (archived): taken out of classes and groups from that date, signed out everywhere, and kept in the Inactive list with all data (profile, relatives, results, attendance, history). **Coming back.** A returning student is restored from the Inactive list with the same UID and full history, and is placed in a class from the return date. Journals take the student from that date; everything earlier stays readable in the profile.
- **Graduation.** Grade 11 students are marked graduated when the year closes.
- **Year rollover.** A guided step at year end creates next year's classes (7 Oxford becomes 8 Oxford: the name stays and the grade goes up), moves students, and makes last year's journals read only.
- **Archive.** Students, staff, classes, groups and subjects have Archive instead of Delete once they hold any data.
