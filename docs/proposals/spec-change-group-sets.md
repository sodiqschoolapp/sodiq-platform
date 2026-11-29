# Spec change proposal: group sets, placing by Head Teachers, exempt students without a group, and group moves through a key

Requested by the owner, 29 November 2026, in chat. Status: **approved by the owner in full on 29 November 2026 ("I fully confirm that") and applied** (`docs/spec-changes.md`, 29 November 2026, group sets), with one move: the row of 3.6 went to `edge/students-classes-groups` instead of `edge/exemptions` (section 4, Pinned edge-case rows). The tasks that build it are 11.29 and 11.30 in `docs/build-plan.md`; the owner lifted their gate on 29 November 2026, in chat.

## 1. The request

The owner's words and answers in chat, 29 November 2026:

- **Group moves through a key.** A department platform should be able to move students between the groups of a set, and place students of the set's classes who are in no group yet. Keys are given only to Head Teachers and Senior Head Teachers, never to plain Teachers.
- **Head Teachers place.** A Head Teacher should be able to place students who are not yet in a group, in the platform and through a key. Today only the Super Admin and the Academic Vice Principal place; Head Teachers only move.
- **The key reads the set.** Through a key the department platform reads the groups of a set, their members and the students not placed.
- **Group sets.** The Groups page is one long list in which nobody can see which groups belong together. Groups should be shown by set: for example the three English groups made from 7 Yale, 7 Oxford and 7 Princeton.
- **One page for the set.** Opening a set shows its groups, the students not placed, and lets the person place them, and mark the chosen ones exempt from the subject there, without going to the Exemptions page.
- **Exempt means no group.** A student exempted from the subject this way needs no group of it (the owner's choice over "exempt, and still placed").
- **Take out of a group.** A student placed in the wrong group can be taken out and left in no group until someone decides where they go (owner, 29 November 2026, in chat). Today a placement in force can only be moved to another group at once.
- **"Not placed yet" on joining or moving to a class.** Placing a student in a group only to take them out again is a detour. Where a student joins a class or moves to another one, each subject that needs a new group offers "Not placed yet" beside a chosen group and the automatic one (owner, 29 November 2026, in chat). Today the move puts the student into the smallest suitable group, tagged "placed automatically, review", for every subject not covered, and a group that also draws from the new class goes on (`student-moves.service.ts`, `moveClass`).
- **Who exempts.** Only the Academic Vice Principal and the Super Admin, as today. Head Teachers see the students but do not exempt, and exemptions are never made through a key.

## 2. What the spec says today

- `02`, roles table, Head Teacher: "Moves students between groups of those subjects."
- `02`, Integration keys, "What a person may do through a key": "Never through a key: exports, a student's record (…), moving students between groups, and the person's own account (…)."
- `04`, Movements: "Head Teachers move students between groups of their subjects; class transfers are done by the Academic Vice Principal."
- `04`, Excel import: "An exempt student is placed like every other; the exemption is entered afterwards."
- `05`, Group: "Every student of the classes involved must be in exactly one group for that subject that is open to them: (…); the screen lists students not yet placed."
- `05`: "A bulk screen places students into classes, and into groups for one subject and one grade, or one pair of grades, at a time, without opening each profile."
- `07`, Exemptions: granted only by the Academic Vice Principal and the Super Admin; "The exemption belongs to the student, so it stays in force through a class or group transfer."
- `07`, Effect on totals, Quarter result: "If none remain, the result is "Exempt": no number and no grade." Rule 11: "A quarter whose result is "Exempt" is left out."
- `edge/students-classes-groups`, first row: "A class membership cannot be saved without a group for every split or group subject of that class that binds the student, from the same date."
- `edge/people-roles-accounts`: "exemptions belong to the Academic Vice Principal and the Super Admin" (unchanged by this proposal).

## 3. Wording for `/spec-change`

### 3.1 `02-roles-and-access.md`

Roles table, Head Teacher. Replace "Moves students between groups of those subjects." with:

> In the group sets of those subjects (`05`, Group sets): places students not yet in a group, moves students between the groups of a set, takes a student out of a group, and withdraws a planned placement or move.

Integration keys, "What a person may do through a key". In the "Never through a key" sentence, remove "moving students between groups, ". After that sentence, add:

> A Head Teacher or Senior Head Teacher may, through a key, read the group sets of own subjects (`05`, Group sets: the groups, their members, the students not placed and the exempt students in no group, by name, with the exemption's kind and dates but never its reason), place students not yet in a group, move students between the groups of a set, take a student out of a group, and withdraw a planned placement or move, with the same dates, seats and checks as on the screen. Groups are never created, edited or archived through a key, and exemptions are never made through one.

### 3.2 `04-people.md`

Movements, Class transfer and group transfer. Replace "Head Teachers move students between groups of their subjects;" with:

> In the group sets of their subjects, Head Teachers place students not yet in a group, move students between the groups of a set, take a student out of a group, and withdraw a planned placement or move (`05`, Group sets);

After the sentence that ends "class transfers are done by the Academic Vice Principal." add:

> When a student joins a class or moves to another one, a group that also draws from the new class goes on. For each other split or group subject of the new class that binds the student, the person chooses a group, leaves it to the platform (the smallest suitable group, tagged "placed automatically, review"; the default), or chooses "Not placed yet": the student is then listed under "not placed" on that subject's group set (`05`, Group sets).

Excel import. After "An exempt student is placed like every other; the exemption is entered afterwards." add:

> A full exemption from a subject then lets the Academic Vice Principal or the Super Admin take the student out of its group (`07`, Exemptions).

### 3.3 `05-classes-groups-subjects.md`

Group row, Notes. Replace "Every student of the classes involved must be in exactly one group for that subject that is open to them:" with:

> Every student of the classes involved must be in exactly one group for that subject that is open to them, except while a full exemption that covers the subject is in force (`07`, Exemptions), and except a student taken out of a group, or left "Not placed yet" on joining or moving to a class (`04`, Movements), who is not placed until put into one (Group sets, below):

and replace "the screen lists students not yet placed." with:

> the group set lists the students not yet placed and the exempt students in no group (Group sets, below).

Replace the bullet "A bulk screen places students into classes, and into groups for one subject and one grade, or one pair of grades, at a time, without opening each profile." with:

> - A bulk screen places students into classes without opening each profile. Students are placed into groups on the page of their group set (Group sets, below).

New section after the bullets under the table:

> ## Group sets
>
> - **What a set is.** The groups of one subject in one academic year that share a class, directly or through another group, form a group set. Examples: the three English groups made from 7 Yale, 7 Oxford and 7 Princeton; the two groups of 7 Harvard split for mathematics; physical education for 9 Edinburgh and 10 Brown together. A set is worked out from the groups' classes and is never typed: when a group gains or loses a class, its set changes with it. A set is named by its subject and classes ("English · 7 Yale, 7 Oxford, 7 Princeton").
> - **The Groups page.** Groups are listed by set. Each set is one row showing the subject, the classes, the number of groups, students placed, students not placed and exempt students in no group. The row unfolds to show its groups. Filters: subject, grade, teacher, and "with students not placed". Archived groups appear under a switch, as before.
> - **The set's page.** It shows:
>   - the groups of the set side by side, each with its teacher, members, free seats and sex rule;
>   - the students of the set's classes who are not placed on a chosen date (today by default);
>   - the exempt students in no group, with the exemption's kind and dates.
> - **What can be done there.**
>   - Tick students not placed and put them into a group from a date.
>   - "Place automatically" puts every student not placed into the smallest suitable group (Edge cases, students, classes and groups) and skips exempt students.
>   - Move a member to another group of the set (a group transfer, `04`, Movements).
>   - Withdraw a planned placement or move.
>   - "Take out of the group" for a member, when the placement was wrong and the right group is not decided yet:
>     - When nothing is entered for the student in that group's journal since the placement began, the placement is removed as if it never was.
>     - Otherwise the student is taken out from a date (tomorrow by default; today only if nothing is entered for them today; a past date for the Super Admin and the Academic Vice Principal only, in an open quarter, with the entries on or after the date handled as for a backdated transfer, Edge cases, students, classes and groups). What was entered before stays in that journal and counts in the student's results, as after a move.
>     - Either way the student is back under "not placed", and counted there, until put into a group.
>   - For the Academic Vice Principal and the Super Admin only: "Exempt from this subject" for the ticked students. It opens the exemption form with the subject filled in, one exemption per student as a batch (`07`, Exemptions). A full exemption saved there leaves those students in no group.
>   - Every placement and move is checked as on the student's record: dates, seats, the sex rule and journal entries.
> - **Who.**
>   - The Super Admin, in every branch, and the Academic Vice Principal, in own branch: every set, and everything above.
>   - The Head Teacher: the sets of own subjects in own branch. The Senior Head Teacher: own subjects in every branch. Both may place students not yet in a group, move students between the groups of a set, take a student out of a group, and withdraw a planned placement or move. They may not exempt, and may not create, edit or archive groups.
>   - The Principal, the Vice Principal for Spiritual and Moral Education and the Head Tutor read the sets. A Tutor reads the sets that draw from own classes.
>   - Through a key: `02`, Integration keys.

### 3.4 `07-journal.md`

Exemptions, after the bullet "The exemption belongs to the student, so it stays in force through a class or group transfer." add:

> - A full exemption that covers a subject (all subjects, or that subject chosen) frees the student from being in a group of that subject while it is in force (`05`, Group). A student not yet placed can be exempted from the group set and left in no group. A student who is already in a group stays there unless the Academic Vice Principal or the Super Admin takes them out, from a date on or after the exemption's start. A temporary exemption frees no one from a group.
> - A student in no group of a subject is in none of its journals.
>   - **Exempt.** A quarter in which the student has no lessons of the subject left, and every day of it that the student spent in no group was covered by a full exemption of the subject, has the result "Exempt" (Effect on totals). The subject still appears with that result in the results, the report card and the closing checklist.
>   - **Not placed, not exempt.** Days in no group that no exemption covers (a student taken out of a group, or left "Not placed yet") never make a result "Exempt". A quarter with no lessons of the subject in which some days in no group were covered by no exemption (the student was not placed all quarter, or exempt for part of it and not placed for the rest) is listed on the closing checklist as "not placed, no lessons", and the quarter cannot be closed until the Academic Vice Principal decides it: place the student from a date in the quarter (Edge cases, students, classes and groups, backdating), or "Not assessed". A quarter with lessons of the subject and some days in no group covered by no exemption gets its result from the lessons of the groups the student was in, as after a move, labelled "not placed from … to …", and the Academic Vice Principal decides it at closing: keep the number, or "Not assessed", as for a flagged result (Quarter result).
> - When such an exemption ends early, is cancelled or is voided while the student is in no group of the subject, the same step asks, for each subject it freed, from the first day the exemption no longer covers: a group chosen, the smallest suitable one, or "Not placed yet".

### 3.5 `edge-cases/students-classes-groups.md`

First row ("A student joins 7 Oxford…"). Replace "A class membership cannot be saved without a group for every split or group subject of that class that binds the student, from the same date." with:

> When a class membership is saved, every split or group subject of that class that binds the student is answered from the same date: a group chosen, the smallest suitable one, or "Not placed yet" (`04`, Movements). Nothing is left unanswered, and a student left "Not placed yet" is listed on the subject's group set. A subject that a full exemption in force covers needs no group (`07`, Exemptions).

New rows at the end of the table:

> | 7 Oxford is newly split into three English groups with 7 Yale and 7 Princeton. 50 students are in none of them. | The set "English · 7 Yale, 7 Oxford, 7 Princeton" shows the 50 under "not placed", and the Groups page counts them on the set's row. The Academic Vice Principal or a Head Teacher of English places them, by hand or with "Place automatically". |
> | A student of 7 Oxford has a full English exemption to the end of the year and is in no English group. | Allowed. The set lists the student under "exempt, no group" with the kind and dates, not under "not placed". The student is in no English journal and is skipped by "Place automatically". Each English quarter the exemption fully covers has the result "Exempt"; a quarter in which it began after some lessons gets a result from those lessons (`07`, Effect on totals). |
> | A Head Teacher of English sees a student not placed who should be exempt. | The Head Teacher cannot exempt. The student stays under "not placed" until the Academic Vice Principal exempts or someone places them. |
> | A student exempt from English and in no English group moves to 7 Yale. | The transfer needs no English group while the exemption covers the student. When the exemption ends, the same step answers English: a group, the smallest suitable one, or "Not placed yet" (`07`, Exemptions). |
> | A student exempt from English and in no English group moves to another branch, and the receiving Academic Vice Principal drops the exemption. | English is answered at the acceptance like every other subject: a group, the smallest suitable one, or "Not placed yet". |
> | At the year rollover a full English exemption is listed "to renew". | Until it is granted again, the student is placed for English in the new year like every other student. |
> | Through a key, a Head Teacher of English places a student into a mathematics group, or into a group of another branch. | Refused, as on the screen: another subject or another branch. |
> | On 1 December a student is placed in English group A by mistake, and the right group is not known yet. | "Take out of the group". When nothing is entered for the student in group A's journal, the placement is removed as if it never was. Otherwise it ends on the date chosen, and what was entered stays in group A's journal. The student is back under "not placed" until put into a group. |
> | A student taken out of a group stays not placed for three weeks. | Allowed. Those weeks' lessons are not the student's: no marks. The set's row and page show the student under "not placed" the whole time. The quarter result comes from the student's other lessons of the subject, labelled "not placed from … to …", and the Academic Vice Principal decides it at closing: keep the number, or "Not assessed" (`07`, Exemptions). It is never "Exempt". |
> | A student left "Not placed yet" for English is still not placed when the quarter ends, with no exemption. | The closing checklist lists "not placed, no lessons", and the quarter cannot close until the Academic Vice Principal places the student from a date in the quarter or sets "Not assessed". The result is never "Exempt" and the quarter is never silently dropped from the year result. |
> | 7 Yale and 7 Oxford share an English set, and a student in English group A, which draws from both, moves from 7 Yale to 7 Oxford. | The student stays in group A: a group that also draws from the new class goes on through a class move. Only the subjects whose groups do not draw from 7 Oxford are answered on the move. |
> | A student moves from 7 Yale to 7 Harvard, and the right mathematics group of 7 Harvard is not decided yet. | The move offers "Not placed yet" for mathematics. From the move's date the student is listed under "not placed" on 7 Harvard's mathematics set; the other subjects are placed as chosen or automatically. |
> | A student was placed in a group only so that a class move could be saved, and is then taken out of it. | Allowed, but not needed: the move itself offers "Not placed yet". |

### 3.6 `edge-cases/students-classes-groups.md` (proposed for `edge-cases/exemptions.md`; moved when applied)

New row at the end of the table, after the rows of 3.5:

> | A full English exemption of a student who is in no English group is cancelled on 10 February. | The cancel answers English from 11 February: a group of the student's class, the smallest suitable one, or "Not placed yet", which lists the student under "not placed". If the student, exempt since the quarter began, then stays not placed to its end, the quarter has no English lessons and days in no group that no exemption covered: it is listed "not placed, no lessons" on the closing checklist and decided there, never "Exempt" (`07`, Exemptions). A temporary exemption never leaves a student without a group. |

## 4. Side effects, and what could go wrong

- **Results must not lose the subject.** Results are built from journal membership today. A student in no group of a subject has no journal row, so the subject could silently vanish from the results table, the report card and the closing checklist instead of showing "Exempt". Task 11.29 checks whether `packages/calc` already gives "Exempt" for a quarter with no lessons, as `07` says. If it does not, the task stops: a change of `packages/calc` is stop-list item 4.
- **Every path that requires a group.** The rule "a group for every subject that binds the student" is enforced in application code (`class-groups.ts`, `group-members.service.ts`, `group-membership-rows.ts`, the student import). Every path must accept a full exemption in place of a group: class membership saves, class transfers, returns, branch acceptance, the end, cancel and void of an exemption, and the year rollover. Every one of these paths except the import also offers "Not placed yet" per subject. The import is unchanged: each row still names a group, and the exemption comes afterwards.
- **Counters.** "Not placed" must leave out exempt students in no group everywhere it is counted: the set's row, the set's page, "Place automatically" and any home-page counter.
- **Pinned edge-case rows.** `packages/calc/src/spec-rows.test.ts` and `apps/api/src/modules/journal/exemption-spec-rows.test.ts` pin every row of `edge/exemptions`. A new row there would need a change in `packages/calc`, which stops a task (stop-list item 4). The row of 3.6 is about a group, so it was added to `edge/students-classes-groups`, which no test pins, and no pinned row changes.
- **Permissions (stop-list item 5).** The rights of the Head Teacher (own subjects, own branch) and the Senior Head Teacher (own subjects, every branch), in the platform and through a key, are one list: **place, move, take out, withdraw**. `group_transfers` leaves `NEVER_THROUGH_KEYS`, and that list and the read of the sets are opened to keys for the Head Teacher and Senior Head Teacher posts only. The `groups` `edit` right (create, edit, archive) stays with the Super Admin and the Academic Vice Principal. Exemptions stay with the Academic Vice Principal and the Super Admin, and stay closed to keys.
  - **Approved by the owner in chat on 29 November 2026:** placing, in the platform and through a key; moving through a key (moving in the platform they already have); reading the sets through a key.
  - **Proposed by Claude, approved only by the owner's `/spec-change` of this proposal:** taking a student out of a group, and withdrawing a planned placement, for these two roles, in the platform and through a key. Withdrawing a planned move they already have (the cancel of a group transfer).
- **Look first: a reading of a journal calculation rule.** A quarter with days in no group that no exemption covered is "not placed, no lessons" or labelled "not placed from … to …", decided at closing (keep, or "Not assessed"), never "Exempt" (3.4). It uses only the result states of `edge/00-definitions` (Result states) and the closing decision of `07`, Quarter result; if building it needs a change of `packages/calc`, task 11.29 stops (stop-list item 4).
- **Lessons missed while taken out.** A student left in no group misses lessons that nobody marks, and nothing in the journal shows them. The "not placed" count on the set's row and page is the only safeguard, so it must be visible on the Groups page.
- **No stored set.** Sets are derived from the groups' classes, so no table is added and no existing row changes (stop-list item 3).
