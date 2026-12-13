# Spec change proposal: automatic student UIDs

**Status:** approved in full by the owner in chat, 13 December 2026, with the new area for the Super Admin (stop-list item 5), and applied (`docs/spec-changes.md`, 13 December 2026). Task 11.10 rewritten and moved above the gate of 15 November by the owner.

The owner asked in chat on 13 December 2026: "We need to automatise UID generation process", from the school's document "UID nomer berish" (uploaded in chat; not kept in the repository). The document says: a new student gets a UID after signing a contract; the UID is unique, never repeats, and stays with the student for good, also after leaving and coming back; it has three parts, the year in which the student's grade was opened at Sodiq School, that grade at the time, and the student's number in the grade's set in order of contract date; the table of sets for 2026–2027 and the numbers given so far; "the platform must keep a way to correct a student's UID".

The owner's answers to Claude's questions:

- **One fixed set per grade, for good.** "All grades are available at Sodiq School … if grade 4 is made in 2026, then all grade 4s will be given 2604XXX even when they join in 2030." The same for grade 0: "each grade 0 class from this year on gets 26-XXX". Sets do not move up with the students and no new set opens each year.
- **Given automatically**, one after the last number given (2601132, 2601133, …), across all branches, "once contract number + date is entered".
- **"UID is never typed."** It is typed by hand only to correct one, and then the system checks that no one has it.
- **Grade 0** is written with a dash: 26-071.
- **A full set:** warn, then the UID is typed by hand.

This replaces the rule written on 26 October 2026 for Release 2 (sets per academic year moving up with their grades, the lowest free number, a set for each new grade 0). Each part below quotes the spec text today ("Now") and gives the wording proposed ("New"). The points marked *Decided without the owner* are Claude's readings.

---

## 1. `04-people.md`, Student record, the System row

- Now: "… See UID sets below. In Release 1 it is typed by hand when the student is created, in any form; the system checks only that it is filled and not already used. From Release 2 the system takes the next free number of the grade's set. Shown on the profile and in every list."
- New:

> … See UID sets below. The system gives it once the student has a class and a contract with its number and date; until then the student has no UID, and lists show "—". It is typed by hand only to correct one. Shown on the profile and in every list.

## 2. `04-people.md`, Student record, the Contract row

- Now: "Optional: a contract number and a contract date. A contract entered has its date; its number may be left empty. Two students may have the same contract number."
- New: "Optional: a contract number and a contract date. A contract entered has its date; its number may be left empty, but the UID is given only once both are entered (UID sets). Two students may have the same contract number."

## 3. `04-people.md`, Excel import of students

- Now: "One row is one student: every typed field of the student record, the UID, the start date, the class (grade and name), …"
- New: "One row is one student: every typed field of the student record, the start date, the class (grade and name), …"

and at the end of the paragraph's sentence on saving, add:

> Each row with a contract number and date gets its UID on confirming, as a student saved by hand, the rows taken in order of contract date and then of the file.

## 4. `04-people.md`, the section UID sets (replaced whole)

> ## UID sets
>
> The school has one UID system for all branches ("Yagona UID tizimi"; the school's document "UID nomer berish", owner, 13 December 2026). Each grade has one set, fixed for good: a prefix and then a number from 001 to 999. The prefix is the year and the grade in which the school opened that grade's classes, and it does not change from year to year: a student who joins grade 4 in 2030 gets a 2604 number, as one who joined in 2026.
>
> | Grade | Set | Last number given before the platform (December 2026) |
> | --- | --- | --- |
> | 0 | 26-XXX | 26-070 |
> | 1 | 2601XXX | 2601131 |
> | 2 | 2602XXX | 2602133 |
> | 3 | 2603XXX | 2603103 |
> | 4 | 2604XXX | 2604073 |
> | 5 | 2605XXX | 2605144 |
> | 6 | 2606XXX | 2606096 |
> | 7 | 2607XXX | 2607148 |
> | 8 | 2507XXX | 2507165 |
> | 9 | 2407XXX | 2407194 |
> | 10 | 2307XXX | 2307230 |
> | 11 | 2308XXX | 2308201 |
>
> - **Given by the system.** A student gets a UID when the record holds both a class and a contract with its number and date, in the same save that completes them. The number is the next one of the set of the grade of the student's first class at the school: one after the last number the system gave in that set (the table's last number at the start), skipping a number another student holds. The system never gives a number twice, even one freed by a correction. There is one count per set for the whole school, so two students saved at the same moment, in any branches, never get the same number.
> - **Until then** the student has no UID. A UID once given stays when the contract is changed or removed.
> - **For good.** A UID stays with the student. It does not change when the student moves up a grade, changes class or branch, or leaves and returns, and it is never given to another student.
> - **Correction.** A UID is typed by hand only to correct one (`edge/students-classes-groups`): in any form, digits, letters or both, up to 20 characters. The system refuses one already held by any student of any branch, inactive and graduated ones included, compared without spaces and ignoring upper and lower case.
> - **The table.** The Super Admin sees the table: each grade's set, the last number given and the numbers left. When a set has fewer than 50 numbers left the Super Admins are told once, and the table marks it. When a set is full the system gives no UID and says so on the record, and the Academic Vice Principal types one by hand as a correction. The sets change only by a change of this spec.
> - Students who already have a UID keep it.

## 5. `edge-cases/students-classes-groups.md`, the two UID rows (replaced)

- Now: "| Release 1: UIDs are typed by hand. Two people type the same one, or one is mistyped. | Saving is refused if the UID is empty or already belongs to any student … A mistyped UID can be corrected by the Academic Vice Principal with a reason; the old value stays in history. |" and "| Release 2: UIDs are taken from the set of the student's grade. | The Super Admin keeps the table of UID sets for the academic year … When a set is full, the system says so and the UID is typed by hand. |"
- New:

> | Two students of grade 7 get their contracts saved at the same moment, in two branches. | The set's count is taken in the transaction of each save: they get two numbers in turn, never the same one. A number another student already holds (one typed by hand in a correction) is skipped. |
> | A UID is wrong, or two people type the same one in a correction. | The Academic Vice Principal corrects it with a reason; the old value stays in history. A correction is refused if the UID is empty or already belongs to any student of any branch, including inactive and graduated ones; the message names that student when they are in the same branch, and says "a student of another branch" otherwise. When two people save the same UID at the same moment, the second is refused. A UID does not change when a student is promoted, transferred or returns. |
> | A student is enrolled before the contract is signed. | The student is saved without a UID and shows "—"; the UID is given when the contract number and date are entered. A student who leaves before that keeps no UID. |
> | A set is full. | The system gives no UID and says so on the record and in the table; the Academic Vice Principal types one by hand as a correction. The Super Admins were told when 50 numbers were left. |

## 6. `edge-cases/developer-rules.md`, Identifiers

- Now: "A student UID is typed in Release 1 and taken from a per-grade pool in Release 2; either way a unique constraint across the school guarantees it is never used twice."
- New: "A student UID is given by the system from one count per grade's set, in the transaction of the save that completes the class and the contract, and typed by hand only to correct one; either way a unique constraint across the school guarantees it is never used twice."

## 7. `16-open-questions.md`, question 12

Add after "… how sets move up with their grades is decided with Release 2.":

> Decided again on 13 December 2026 (owner, from the school's document "UID nomer berish"): one fixed set per grade for good, the next number given by the system once the student has a class and a contract number and date, typed by hand only to correct one (`04`, UID sets).

---

## Decided without the owner

- **The grade is the grade of the student's first class** at the school (the class the student was admitted to, as the document says), also when the contract comes later.
- **The import template loses its UID column**, since a UID is never typed; rows with a contract get theirs in order of contract date, as the document numbers by contract date.
- **Who corrects** stays as today: the Academic Vice Principal, with a reason.
- **Who sees the table:** the Super Admin only (read; the sets are fixed by the spec). The warning goes once to the Super Admins as a notice.
- **A correction to a number above the count** (typing 2601500 by hand) does not move the count; the system skips 2601500 when it reaches it.
- **Stop-list item 3:** the migration lets a student have no UID and adds the table with the last numbers of the document; it changes no existing UID. **Item 5:** the table is a new area for the Super Admin (`permissions.ts`); the build plan asks for the approval explicitly. **Item 4:** `packages/calc` is not touched.

## Task

Task 11.10 is rewritten for this rule (below), and moved above the gate of 15 November 2026 if the owner wants the loop to build it, as with 11.60 to 11.62.

> **11.10 Automatic student UIDs** (owner, 13 December 2026, in chat, from the school's document "UID nomer berish": one fixed set per grade, the next number once the class and the contract number and date are there, typed only to correct)
>
> - Read: `04` (Student record: System and Contract; Excel import; UID sets), `edge/students-classes-groups` (the UID rows), `edge/developer-rules` (Identifiers), `docs/spec-changes.md` (13 December 2026); `students` (0032, 0138), the student create and edit, `student-imports.service.ts`, `student-import-template.ts`, the profile and the list.
> - Build: the migration (the table `uid_sets`: grade, prefix, separator, last number given, filled from `04`; `students.uid` may be empty until given; the unique constraint unchanged); the giving of a UID in the transaction of the save that completes the class and the contract (create, edit, import in order of contract date), the set's row locked, numbers held skipped; "—" where a student has none; the correction unchanged; the table for the Super Admin with the numbers left, the notice once under 50 and the full set; texts in three languages; handbook.
> - Done when: route tests of a create with and without a contract, a contract added later, a contract number without a date, a change of class before the contract (the first class decides), an import with several rows of one grade in contract-date order, a held number skipped, a full set, a correction refused for a held UID; same-moment tests of two saves of one set in two branches; database tests of the table and the constraint; page tests; a browser test at 1440 × 900 and 375 px.
> - Stop list item 5 (a new area; `permissions.ts`): to be approved by the owner. Item 3: the migration adds a table and lets the UID be empty; no existing UID changes. Item 4: `packages/calc` is not touched.
