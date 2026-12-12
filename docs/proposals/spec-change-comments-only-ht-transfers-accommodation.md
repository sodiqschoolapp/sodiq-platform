# Spec change proposal: the owner's requests of 12 December 2026

**Status:** approved in full by the owner in chat, 12 December 2026, and applied (`docs/spec-changes.md`, 12 December 2026). Tasks 11.60, 11.61 and 11.62 of the build plan. One move: the rows of 1.4 and 1.5 went to `edge-cases/journal.md`, a new section "Comments-only journals", as the exception to the row of `edge/calculation`, which is unchanged; every row of `edge/calculation` is pinned by `packages/calc/src/spec-rows.test.ts`, and changing one would need a change in `packages/calc` (stop-list item 4).

The owner asked in chat on 12 December 2026 for three changes, and answered four questions:

1. "We need third type of journal for few subjects. No attendance and no grading. If that subject has att or CW, HW, once we move it to no att and no grading, it should ask the admin whether to delete or keep all entries if they exist before this change." Answers: the journal keeps **comments only**; **keep** means the entries are stored, not shown and not counted anywhere, and come back as they were if the subject is switched back.
2. "Head tutor should be able to change the classes of students … two class changes allowed per student … we should be able to put open date or open dates for transfers." Answers: the limit is **two moves by the Head Tutor per student in an academic year** (the Academic Vice Principal and the Super Admin keep moving without a limit); the Head Tutor saves a move at any time, but its **effective date must be one of the open transfer dates still ahead**.
3. "When creating a student profile there should be option fields which asks whether student stays in school accommodation." Then: "School accomodation should be no by default and we can turn that on."

Each part below quotes the spec text today ("Now") and gives the wording proposed ("New"). The points marked *Decided without the owner* are Claude's readings, for the owner to confirm or change.

---

## Part 1. A third journal type: comments only

### 1.1 `05-classes-groups-subjects.md`, the Subject row

- Now: "journal type (graded or attendance only)"
- New: "journal type (graded, attendance only or comments only)"

### 1.2 `05-classes-groups-subjects.md`, the line on attendance-only subjects (line 78)

- Now: "\"Attendance only\" subjects have a journal with attendance and comments but no marks. Ma'naviyat soati and the Homework slot are attendance only."
- New:

> "Attendance only" subjects have a journal with attendance and comments but no marks. Ma'naviyat soati and the Homework slot are attendance only. "Comments only" subjects (owner, 12 December 2026) have a journal with comments only: a general note to a student for a lesson, "staff only", "visible to parents" or "for the tutor" (`07`, Entering data: Comments), and no attendance and no marks. Their lessons are in the timetable like any lesson.

### 1.3 `07-journal.md`, new section after "Class attendance"

> ## Comments-only journals
>
> A journal of a comments-only subject (`05`, Subject) shows the student list and one column per dated lesson, each cell holding the note to the student for that lesson; there is no attendance, no work, no rating exam, no quarter results and no legend of weights. Lesson mode shows the student list with the comment button only. Its lessons have no lesson status: they are not counted on the teacher's home, in reminders, in "lessons about to lock" or in the journal discipline report. They are not columns of Class attendance and do not count in any attendance figure. The edit period and locks apply to its notes as to every comment.

### 1.4 `edge-cases/calculation.md`, the row "Ma'naviyat soati and the Homework slot."

Add a row after it:

> | A subject is comments only. | Comments-only subjects have no weights, no averages, no result and no grade. They are left out of the results table, rating, year result, attendance reports, the daily percent and early warnings. |

### 1.5 `edge-cases/calculation.md`, the row "\"Rating exam\" is switched off, or a subject becomes attendance only, in week 5."

- Now: "These switches are stored per quarter. They are free before the quarter's first lesson. In a started quarter the change is refused while scores exist."
- New:

> These switches are stored per quarter. They are free before the quarter's first lesson. In a started quarter the change is refused while scores exist, except a change to comments only (owner, 12 December 2026): when the quarters it reaches hold attendance marks, works, scores or rating exam entries of the subject, in any branch, the person is shown their numbers per quarter and kind and chooses **Keep** or **Delete**. Keep stores them unchanged; while the subject is comments only they are not shown and not counted anywhere, and a later change back brings them back as they were. Delete removes them, with the comments on those cells, and is the Super Admin's only, with a reason (a forced delete); the Academic Vice Principal can only keep. The general notes to a student for a lesson stay either way. A closed quarter is never reached by a change. Lesson plans are not entries: they are kept either way and are not required while the subject is comments only. A change back from comments only in a started quarter is free; a lesson held meanwhile has nothing entered and is listed like any such lesson.

### 1.6 `09-lesson-plans.md`, What a plan contains (line 24)

- Now: "A plan is required for every graded subject. Attendance-only subjects, which are the Homework slot and Ma'naviyat soati, have no plan. This is not a setting."
- New: "A plan is required for every graded subject. Attendance-only subjects, which are the Homework slot and Ma'naviyat soati, and comments-only subjects have no plan. This is not a setting."

### 1.7 `edge-cases/academic-year.md`, the row "The timetable is published on 1 September while a subject has no weights."

- Now (last sentence): "Attendance-only subjects need no weights."
- New: "Attendance-only and comments-only subjects need no weights."

### 1.8 `10-portal-notifications-release-2.md`, the past-marks import (line 29)

- Now (last sentence): "An attendance-only subject takes attendance only."
- New: "An attendance-only subject takes attendance only; a comments-only subject takes no row."

### 1.9 `05-classes-groups-subjects.md`, Excel import of subjects

No wording change: "the journal type" now has three values in the template.

*Decided without the owner (Part 1):*

- **Name.** "Comments only" (uz "Faqat izohlar", ru "Только комментарии").
- **Delete is the Super Admin's, with a reason.** The rule "Archive, do not delete" allows removing data only through the Super Admin's forced delete with a reason; Keep is the archive. A subject belongs to every branch, so the numbers shown and the choice cover every branch.
- **Comments on deleted cells go with them**; the general notes for a lesson stay. Absence reasons (one per student and day) stay: they cover other lessons of the day.
- **A rating subject** cannot be comments only (as today for attendance only): the rating exam switch goes off in the same change.
- **Exemptions** of a comments-only subject leave nothing to mark; they stay recorded.
- **Parents** see the notes visible to parents in the portal and digest as today, and no grade for the subject.
- `packages/calc` is not expected to change: the readers leave the lessons of comments-only quarters out before they call it. If the build finds that it must change, that is stop-list item 4 and waits for the owner.

---

## Part 2. Class transfers by the Head Tutor, on the branch's transfer dates

### 2.1 `04-people.md`, Movements, "Class transfer and group transfer"

- Now: "… class transfers are done by the Academic Vice Principal."
- New: "… class transfers are done by the Academic Vice Principal, and by the Head Tutor under the rules below."

Add a bullet after it:

> - **Class transfers by the Head Tutor** (owner, 12 December 2026). The Head Tutor moves an active student of the branch from the student's class to another class of the same grade of the branch, with the same group step as any class move. The effective date must be one of the branch's transfer dates (`03`, Transfer dates) that is today or later ("today" under the rule for a transfer saved the same day); without such a date the Head Tutor cannot move anyone. A student is moved by the Head Tutor at most twice in an academic year (the year of the effective date): a scheduled move counts, a cancelled or undone one does not, and the moves of the Academic Vice Principal and the Super Admin neither count nor are limited. The Head Tutor changes or cancels a scheduled Head Tutor move until its date; backdating, an undo after the date, a move to another grade and a first placement stay with the Academic Vice Principal. The profile's History tab names who made each move.

### 2.2 `03-school-setup.md`, new section

> ## Transfer dates
>
> Each branch has, for each academic year, a list of transfer dates: the only effective dates of a class move by the Head Tutor (`04`, Movements). The Academic Vice Principal and the Super Admin add and remove them; each is a school day of the year's calendar, today or later. A date on which a Head Tutor move is scheduled cannot be removed: the refusal lists those moves. The list is shown to the Head Tutor in the move dialog. Every change is audited.

### 2.3 `02-roles-and-access.md`, the Head Tutor row

After "Sees the student list of the branch (view only) …" add:

> Moves students between classes of the same grade on the branch's transfer dates, at most twice per student in a year (`04`, Movements; owner, 12 December 2026).

### 2.4 `edge-cases/students-classes-groups.md`, new rows

> | The Head Tutor moves a student a third time in a year. | Refused, naming the two earlier moves with their dates. The Academic Vice Principal can make the move. |
> | The Head Tutor wants a move from a date that is not a transfer date, or from last week. | Refused: the Head Tutor chooses one of the branch's transfer dates, today or later. Backdating stays with the Academic Vice Principal. |
> | A transfer date is removed while Head Tutor moves are scheduled on it. | Refused, listing the moves; they are moved to another date or cancelled first. |
> | A Head Tutor move is cancelled before its date. | It does not count toward the two of the year. |

*Decided without the owner (Part 2):*

- **Same grade only** (7 Stanford → 7 Yale); a move to another grade stays with the Academic Vice Principal.
- **Only Head Tutor moves count** toward the two, as in the answer chosen.
- **Who sets the dates:** the Academic Vice Principal and the Super Admin, per branch and year.
- **Removing a date with moves on it is refused**, so a saved move never loses its date silently.
- **Stop-list item 5:** this widens what the Head Tutor may do (a new permission area for the moves and one for the transfer dates in `packages/shared/src/permissions.ts`). The owner asked for it; the build plan of the task asks for the approval explicitly.

---

## Part 3. School accommodation on the student record

### 3.1 `04-people.md`, Student record, the Personal row

- Now: "… region, previous school, diagnostic test score."
- New: "… region, previous school, diagnostic test score, school accommodation (a switch: whether the student stays in the school's accommodation; off, meaning no, by default, and turned on for a student who stays)."

### 3.2 `04-people.md`, the student list and the Excel import

- Filters, now: "Filters: grade, class, group, status, language." New: "Filters: grade, class, group, status, language, school accommodation."
- Excel import: after "every typed field of the student record" no change is needed; the template gains one column, School accommodation (yes or no; empty means no).

### 3.3 `edge-cases/people-roles-accounts.md`, the Basic field group

- Now: "Basic (name, class, photo, UID): all staff of the branch, …"
- New: "Basic (name, class, photo, UID, school accommodation): all staff of the branch, …"

*Decided without the owner (Part 3):*

- **Off by default** (owner, 12 December 2026). The switch is off on the create form and on every student already on the platform; it is turned on for those who stay. Stop-list item 3: the migration adds the column as "no" for every existing student; that is the value the owner asked for, and it changes no other data. The owner approved it by this request; the task's plan names it.
- **Basic group:** every staff member who reads the student reads it (a Tutor and a teacher may need to know who sleeps at school). The owner may prefer a narrower group.
- Written by those who create and edit students (Super Admin, Academic Vice Principal); audited like every field.

---

## Proposed tasks

- **11.60 School accommodation on the student record** (Part 3): migration (one column, "no" by default for every student), schema, form, profile, list filter, Excel template and import, export, three languages, handbook.
- **11.61 Comments-only journals** (Part 1): the third value of the journal type and its quarter switch; the Keep and Delete step with its counts; Delete as the Super Admin's forced delete with a reason; every reader (journal grid and lesson mode, lesson status, discipline, reminders, Class attendance, attendance reports, results, rating, year result, early warnings, portal, past-marks import, plan requirement) leaving out comments-only quarters; database refusal of attendance and score writes in such a quarter.
- **11.62 Head Tutor class transfers and transfer dates** (Part 2): the transfer dates setting; the Head Tutor's move with its date and limit checks (and a database guard for the limit and the date); History naming who moved; stop-list item 5 approval in the plan.

Each is built in the owner's session, as 11.49 to 11.59 were, once the wording above is approved and applied with `/spec-change`.
