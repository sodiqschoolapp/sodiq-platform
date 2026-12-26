# Progress log

Newest entry first. Each finished task adds an entry: what was built, what was left out, and what the next session must know. A session that stops half-way writes where it stopped.

## 26 December 2026: the subject's Head Teachers on the rating exam; one Save in the exam window

- Changed: the Head Teacher and the Senior Head Teacher of a journal's subject set the rating exam's date and total and correct its scores with a reason, as the Academic Vice Principal does (owner, 26 December 2026; `docs/spec-changes.md`). New permission area `journal_rating` for the exam's four writes; migrations 0228 (`journal_rating_overseer`, the exam's two guards) and 0229 (the guards again, with "exempt", "not held" and a reopened quarter refused to the Head Teachers, found by the permission review). The exam window has one **Save** and no **Not held** button. Not a build-plan task: nothing to tick. Decisions: `docs/decisions.md`, 26 December 2026.
- Tests: `permissions.test.ts`, `journal-locks.database.test.ts` ("the rating exam's Head Teachers"), `journal-locks.test.ts` (the Head Teacher, the Senior Head Teacher, a Head Teacher of another subject), `rating-entry.test.tsx` (one Save), the route lists and `spec-rows.test.ts`.
- Left as before: "exempt" and "not held" are the Academic Vice Principal's; a reopened quarter is a corrector's. A Head Teacher who teaches the journal is its teacher there.
- Not tested: a Head Teacher's key person, and a Senior Head Teacher in a second branch. A Head Teacher who teaches the journal is tested (`journal-locks.test.ts`, review of #491).
- With the button gone, an exam already marked "not held" is put back only through the API.

## 25 December 2026: two audit findings (pnpm, es-toolkit)

- Changed: `pnpm` 12.8.1 to 12.10.1 and an override of `es-toolkit` to 1.54.0, in pull request #489, because the audit step of CI was red. Decision: `docs/decisions.md`, 25 December 2026.
- For the owner: `render.yaml` changed its build commands, and the Blueprint's Auto-Sync is off (`docs/deploy.md`): apply it by hand on Render (Manual Sync).

## 25 December 2026: no missing topic on the teacher's home page

- Changed: the teaching home no longer warns that a lesson has no topic, in Today's lessons and in Unfinished lessons (`views.service.ts`, `homeMissingSchema`, `teaching-home-parts.tsx`, the text `home.teachingDay.missingTopic` removed in three languages, the API client). The journal's Reminders, Journal discipline, the plan reports and the closing checklist are as before. No migration, no permission change. Asked in chat by the second developer; not a build-plan task: nothing to tick. Decision: `docs/decisions.md`, 25 December 2026.
- Tests: `teaching-home-day.test.ts` (a complete lesson with no topic is out of Unfinished and has nothing missing, while the journal's reminders still name it), `teaching-home.test.tsx`.
- Left: `07`, Reminders still says the home page lists lessons with no topic; the owner runs `/spec-change` with the wording in the decision.

## 25 December 2026: the rating exam has a total (spec change)

- Changed: the rating exam has a total, set as a work's: 1 to 1000 with two digits after the point, 100 until changed; a score is from 0 up to it with two digits after the point, and the exam counts as score ÷ total × 100. Asked by the owner in chat on 25 December 2026, with the spec change and the code made in the same session; not a build-plan task, nothing to tick. Spec: `docs/spec-changes.md`, 25 December 2026. Decisions: `docs/decisions.md`, 25 December 2026.
- Database: 0227 adds `journal_rating_exams.total` (100 for every existing exam), turns the entry's score and the history's scores into `work_amount`, keeps the total before and after in the exam's history, refuses a score above the total (`journal_rating_above_total`) and a total below a score (`journal_rating_total_below`), and follows the total in the exam's lock and in closed and reopened quarters.
- `packages/calc` (version 12): the exam part is `workPercent(score, total)`; a stored record with no total is read out of 100. API: `PUT /api/journal/journals/:journalId/rating/:quarterId/total` (the journal's teacher until the lock, the Academic Vice Principal), refused `total_below_numbers` below a score and `rating_exam_total_confirm` over scores (asked as for a work), and a score above the total `rating_exam_above_total`. Web: the exam window's **Total**, "of 50" in the column's header, decimals typed in the cell, "42 / 50" in the student's results and the portal. Handbook: `06-journal.md`, "The rating exam's total".
- Tests: `quarter.test.ts` and `record.test.ts` (failing first), `rating.database.test.ts`, `rating.test.ts` ("the rating exam total"), `journal-locks.test.ts` and `journal-locks.database.test.ts` (the total after the lock), `journal-closed-quarter.test.ts` (closed, and a reopened quarter through the database's guard), `exams.test.ts` (each linked journal keeps its own total), `rating-total.migration.test.ts` (the running version's connection writes after 0227), `scope-refusals.test.ts`, the route lists, `rating-entry.test.tsx` (the total, its question, the names above a refused total). Changed because the requirement changed: the tests that refused 101 as out of range and 7.5 as not whole, and `typedScore`'s tests (the helper was the exam's whole-number reader and is gone; the exam uses `readWorkAmount`).
- Left as before: exports and reports show the exam's percent figure; a correction notice shows the score without its total.
- Not done: same-moment tests of a total change against a score save (both lock the exam row, the routes in one order). A give-back of a voided entry locks the entry before the exam row, an order older than 0227 (`journal_rating_entries_write`, 0120), which can meet a score save of the same student; a change of its own.

The next sessions must know:

- A rating exam score is always read with its exam's total (`calcEntryOf` of `rating.ts`); never pass a stored score to `packages/calc` without it.

## 21 December 2026: a second developer in the loop

- Changed: the loop counts the comments of two GitHub accounts, `abbosc` (the owner) and `mexriddin1` (the second developer), asked by the owner in chat. The bridge and Merge reviewed workflows, `merge-reviewed.ts`, `scripts/loop/task-state.mjs`, the heartbeat hook, the three skills, `docs/cloud-loop.md` (with both routine prompts) and `docs/deploy.md`. Decision: `docs/decisions.md`, 21 December 2026. Not a build-plan task: nothing to tick.
- Tests: `scripts/loop/task-state.test.mjs` (a verdict, a heartbeat, the silence rule and a resume by the second account; the watchdog's call with both mentions, and an earlier call with one mention still resets the count); `merge-reviewed.test.ts` (a ready to merge by the second account merges; a changes needed by one account holds a ready to merge by the other); `merge-workflow.test.ts` (the workflow's `if:`).

The next sessions must know:

- The list of loop accounts is written in five places (the two workflows, `merge-reviewed.ts`, `task-state.mjs`, the skills and `docs/cloud-loop.md`); change them together.
- The routines keep the prompt they were created with: after this merges, the owner copies the prompts of `docs/cloud-loop.md` sections 4 and 6 into both routines again.

## 21 December 2026: ten Super Admins (spec change)

- Changed: at most 10 accounts may hold the Super Admin role at the same time (before, 5), asked and approved by the owner in chat. `MAX_SUPER_ADMINS = 10`, the refusal `too_many_super_admins` in the API and the three languages, the spec row of `02`, the spec-change log, the standing decision, the deploy notes and the security checklist. No migration: `super_admin_active_count` (0027) only counts.
- Tests: `assignments.test.ts` types 10 (nine given, then two at the same moment, one refused); `staff-accounts.test.ts` refuses an eleventh. The browser-test seed keeps its three Super Admins.
- **Look first** (widening who may hold the widest role): asked for and approved by the owner on 21 December 2026; posted on issue #42.

## 18 December 2026: a typed `create=true` and `archived=true` from the address

- Fixed: TanStack Router's default parse reads a typed `?create=true` as the boolean, and `exemptionsSearch` kept only the string, so a pasted address did not open the new-exemption form. The quoted form the app writes (`create=%22true%22`) always worked. The cause given in #485's report ("mayCreate is read before the session's branch is known") was wrong: the session is read in `appRoute`'s `beforeLoad`, before any page draws. `groupsSearch` had the same fault for `archived`. Both now take the boolean or the string and keep `'true'`. Pull request #486.

The next sessions must know:

- A search validator's flag takes both forms (`=== 'true' || === true`): the router writes it quoted, a person types it plain.

## 18 December 2026: exemptions and archived subjects (bug found on production, 17 December)

- Fixed: the new-exemption form offered archived subjects (`GET /api/setup/subjects` answers them, marked), and the server answered one 404 `not_found` ("deleted or wrong address"). The form now offers active subjects only and sends only the ticks it shows (an archived `?subject=` from a set's page is left out); `05`, Subject: "Inactive subjects do not appear in pickers".
- Server: `refuseForeign` of `exemptions.service.ts` answers an unknown subject 404 first, then an archived one 409 `exemption_subject_archived` (new code, texts in three languages), on preview, create, edit preview and edit.
- Kept on purpose: the list's subject filter (built from the stored exemptions, so old rows stay findable) and `ChangeDialog`'s name lookup show archived subjects. Not a build-plan task: nothing to tick. Pull request #485.

The next sessions must know:

- Subjects are school-wide (0020): a picker of subjects filters `archivedAt === null` itself; the subjects list answers archived ones too.

## 15 December 2026: the student card shows where the student should be now (task 11.65)

- Built: the public card answer gains `now` (a lesson, or free with `exempt`) and `next` (a lesson with `exempt`, or none), read through the timetable view builder (`TimetableViews.childDayIn`, span `day`) at the transaction's moment in the branch's time zone; the portal's `childUnits` and `isChildLesson` pick the class's and the student's groups' lessons; cancelled lessons are skipped; "exempt" is the journal's `exemptionMarksOf`, kept blocks included. No teacher in the answer.
- Web: the card page's Now / Next part under the name, texts in three languages; handbook `03`; the browser test at 375 px reads it (seed: one all-day lesson of the cards branch).
- Left out: the exam itself on the card (`04` names lessons only; suggested on #42). Plan correction 2 (a group lesson for a student with no class) cannot be built: 0048 refuses such a group row, and a test proves it. On a pattern day (versions before 0079) no "exempt" is found: named, not fixed.

The next sessions must know:

- `PeopleModule` imports `TimetableModule` (for `TimetableViews`); `TimetableModule` must never import `PeopleModule`.
- A day of a version published before 0079 is read from its pattern: no one-day changes and no "exempt" there (decision 5).

## 14 December 2026: student cards with a QR code (task 11.64)

- Built: migrations 0224 to 0226 (`student_card_links`, one live link per student, the branch filter, `student_card_find`, `student_card_misses`; the cascades on a move and a merge; the deferred key of a replaced link). Area `student_cards` (Super Admin, Academic Vice Principal): make links, read, replace, switch off, the QR rows and the Excel list, each download logged. The public `GET /api/student-cards/:key` and its photo, with one "not valid" answer, the slowing per address, `noindex`, `no-referrer`, `no-store`, and no key in the logs.
- Web: `/card/$key` outside the signed-in shell, in three languages; Card links in the student list (the zip drawn in the browser with `fflate`); the profile's Card link part; texts in three languages; handbook `03`; browser test `student-cards.spec.ts` (1440 × 900 and 375 px).
- Left out: nothing of the task.

The next sessions must know:

- `student_card_links` follows the student by its foreign key (move and merge); a new route that removes a student keeps the links in its audit or merge row.
- Any request line or report that writes a path goes through `loggedPath` (API) or `pageOf` (web), so no card key is logged.

## 13 December 2026: comments-only notes on the portal's Grades page (task 11.63)

- Built: `familyGrades` answers the child's subjects that are comments only in the quarter shown (`comments_only_spans`, only those missing from the results); `lessonNotes` (`portal-grades.query.ts`) reads their notes for a lesson visible to parents, not on a cancelled or exempt lesson, newest first; the subject's past scores are not shown. `portalSubjectGradesSchema` has `commentsOnly` and `lessonNotes`.
- Web: the Quarter view's row says "Comments only" and opens to the notes, or "No notes from the teacher in this quarter."; texts in three languages; handbook `10` and `06`. Browser test in `comments-only.spec.ts` at 375 px (seed: the parent `notesParent` and a staff-only note).
- Left out: nothing of the task.

The next sessions must know:

- A new field of `portalSubjectGradesSchema` is set on every subject the Grades answer builds (graded, attendance only, past scores only, comments only).

## 13 December 2026: automatic student UIDs (task 11.10)

- Built: migration 0222 (`uid_sets`, the twelve sets of `04`; `students.uid` may be empty; `student_uid_give`, one count per set for the school, the students and then the sets locked, held numbers skipped, the Super Admins told once under 50; the merge of a record without a UID). The UID is given in the create, the edit, the status changes, the putting into a class, the branch-move acceptance and the import's confirm (contract-date order). Area `uid_sets` and `GET /api/setup/uid-sets` for the Super Admin.
- Web: no UID field on the new student form and none in the import template; "—" with what the record waits for; Correct the UID only with a UID or a full set; School setup → UID sets; the notice; texts in three languages; handbook `02` and `03`.
- Left out: nothing of the task.

The next sessions must know:

- `students.uid` is `string | null`: a new reader shows "—" (screens) or an empty cell (files); a test that needs one reads it through `givenUid` (`apps/api/src/testing/uids.ts`) and types one only through the correction.
- A new save that writes a student's first class row, newest contract or active status calls `UidGiving.give` after its writes, with the student already locked `for update`.

## 12 December 2026: class transfers by the Head Tutor on transfer dates (task 11.62)

- Built: migration 0221 (`transfer_dates` with the branch filter, removal by marking; `student_moves.made_by` and `head_tutor_assignment_id`; the guard `student_moves_limit_head_tutor`: a Head Tutor assignment in force, today or later, an open transfer date of the target year, at most two live Head Tutor moves per student and year; a date with a scheduled Head Tutor move is not removed). Areas `class_transfers` (the transfer, change and cancel routes moved there) and `transfer_dates`, as the owner approved.
- Routes: the transfer dates' list, add and remove (`/api/setup/transfer-dates`); the Head Tutor rule on the class transfer, change and cancel (`head-tutor-moves.ts`); the record answers `classMoveRule`, `headTutorMovesLeft`, `transferDates`; each move `byHeadTutor` and `madeBy`.
- Web: School setup → Transfer dates; the Head Tutor's move form (the open dates in a select, the moves left, why when none); change and cancel of Head Tutor moves only, no undo; History names who moved; texts in three languages; handbook `02` and `04`.
- Left out: nothing of the task. A notice of a Head Tutor move (the spec names none).

The next sessions must know:

- A class move now writes `made_by`; a move under the Head Tutor rule also `head_tutor_assignment_id`. Decide the rule with `classMoverOf` (`classes/head-tutor-moves.ts`), never from `access.role`.
- The class transfer routes are `class_transfers` `edit`; the undo is still `classes` `edit`.

## 12 December 2026: comments-only journals (task 11.61)

- Built: migration 0218 (the third journal type; `lesson_comments_only` and `quarter_comments_only`, the one reader of the switch log; refusal `journal_comments_only` of a person's mark, score, work, rating entry and comment on a kept entry; counts of every branch, `subject_comments_only_entries`; the forced delete of entries, `journal_entries` stores). The subject edit takes Keep or the Super Admin's Delete with a reason; a change from comments only is free.
- Readers leave the lessons and kept entries out: lesson status and home counts, reminders, about to lock, discipline, Class attendance, reasons of absence, the daily percent, prepared attendance (shape 6), closing, results, rating, early warnings, the digest, comments lists, comments for the tutor; the grid and lesson mode show notes only; past marks, plan minimums and the subject import refuse it. Web: the type, the Keep/Delete dialog, the notes-only grid and lesson mode, the support view's "hidden by"; handbook `06`, `02`.
- Left out: a restore of a Delete (decision 3); the portal's Grades page lists no comments-only subject (its notes reach parents in the digest).

The next sessions must know:

- `JournalQuarterSwitches.attendanceOnly` is true for comments-only quarters too (no marks); `commentsOnly` tells them apart. A reader of graded figures reads `attendanceOnly`, a reader of attendance also `commentsOnly`.
- A new SQL reader of lessons for a status, a count or an attendance figure adds `notCommentsOnly()` (`journal/comments-only.ts`); a reader of comments adds `commentShown()`.

## 12 December 2026: school accommodation on the student record (task 11.60)

- Built: migration 0217 (`students.school_accommodation`, not null, false by default: every existing student reads "no"); the create takes it (default "no"), the edit changes it and keeps it when left out, both audited; the list and the record answer it to every Basic reader.
- The import template's column (yes or no in three languages, empty is no, another word `value_unknown`), the export column (Basic), the merge's field, the personal data report and the audit log's Basic keys. Web: the checkbox on the form, the Overview row, the list filter; handbook `03`.
- Left out: nothing of the task.

The next sessions must know:

- An import file made from an older template is refused as not the template (its keys changed).
- `StudentRecord.schoolAccommodation` is optional: an edit without it keeps the stored value (`students.service.ts`, `edit`).

## 10 December 2026: comments for the tutor; "other" and a required text in a reason of absence (task 11.59)

- Built in the owner's session (branch `claude/laughing-bohr-y4euti`), from the owner's request and answers in chat; spec change of the same day (`07`, `04`, `02`, `08`, `10`, `edge/journal`).
- Database (0214): `journal_comments` takes `tutor`; `journal_comment_resolutions` (one per comment and version, the comment checked under its lock, moment from `app.now`, select and insert only; a forced delete keeps the resolutions in its store and a restore puts them back with their moment, every version, 0215 and 0216); `student_absence_reasons` takes `other` and needs a text when its category or text changes. Area `tutor_comments` (Tutor and so Class teacher, Super Admin by the table's rule), approved in chat.
- API: `GET /api/journal/tutor-comments`, `POST /api/journal/tutor-comments/:id/resolve` (own-class assignment of the student's class today only; audited `journal.comment_resolve`); the journal's comments and the Student comments lists answer the resolution, the counts `openForTutor`. Web: the third choice in the comment dialog, the home's "Comments for the tutor" with Resolve, the label on Student comments, "Other" and the required text in the reason form; handbook `03`, `06`.
- Left out: a notification of a new comment for the tutor (the owner chose the home list only).

The next sessions must know:

- A resolution is valid only for the comment's version it names: any change of the comment by its writer bumps the version and so reopens it, with no write to the resolutions. Read it through `resolutionsOf` (`comments.query.ts`), never by the comment id alone.
- Notes on a student keep two choices (`NOTE_VISIBILITIES`); `COMMENT_VISIBILITIES` is the journal's three. The portal and the digest read `visibility = 'parents'` only.
- A test or seed that writes a reason of absence with a category gives it a text (`student_absence_reasons_note`).

## 10 December 2026: students not placed in a group, a warning (task 11.58)

- Built: `load_group_gaps` is a warning (`WARNING_PROBLEMS`, `heldProblems`) that never holds step 2, the gate of generation, publishing, a vacancy fill or a carried change; the rule engine's `split_apart` leaves out the students not placed (`Facts.notPlaced`, `apps/api/src/modules/timetable/not-placed.ts`) and reports them as the warning `students_not_placed` in the conflict panel.
- The publish preview lists them by set with their lesson dates (`impact.unplaced`, `unplaced-preview.ts`), names by the reader's scope; the publish needs `unplacedKey` (`unplaced_unacknowledged` otherwise) and its audit entry records what was acknowledged. Web: the load page's warning tone, step 2's warning rows, the preview's section and tick; handbook `04` and `05`.
- Tests: rules (`readiness.test.ts`, `check.test.ts`), API (`readiness.test.ts`, `unplaced-publish.test.ts`, `vacancy-fills.test.ts`), web (`builder-page.test.tsx`, `load-page.test.tsx`), browser (`timetable-unplaced.spec.ts`, its seed branch).
- Left out: a route test of a one-day change and of an exam save on a block with a student not placed (both now read `notPlaced`; the publish's dated check is tested); for a later timetable task.

The next sessions must know:

- `readUnplaced` is now a count over `readUnplacedDays`, which gives each student's runs of days; both read the same gaps.
- A new caller that builds dated `Facts` gives `notPlaced` (from `datedLessonsOf`'s `notPlacedOn`), or a student not placed splits the block apart again.

## 8 December 2026: the CI run of main that never started (no build-plan task)

- The `CI` run of the merge of pull request #467 (`5c7e441`, 7 December, 19:22 UTC) ended as `startup_failure` with no job run; the `Routines` run of the same moment did too, and the scheduled runs after it passed. No workflow file changed in that merge: a fault of GitHub Actions, not of the code.
- Such a run cannot be retried (GitHub answers "This workflow run cannot be retried"), and `ci.yml` has no `workflow_dispatch`. Deploy production accepts only a head of `main` whose `CI` run passed `checks`, `e2e` and `deploy-test` (`release-check.ts`), so 11.56 and 11.57 could not go to production until a new commit reached `main`. This entry is that commit; its `CI` run on `main` carries them.
- The next sessions must know: when the `CI` run of `main` ends as `startup_failure`, merge a real change (never an empty commit) to get a run the release check accepts. Written also in `docs/deploy.md`, How a production release runs.
- The same pull request clears a high audit finding published meanwhile in `unzipper` (through `exceljs`), which turned every head red: an override in `pnpm-workspace.yaml` (`docs/decisions.md`, 8 December 2026, **Look first**).

## 7 December 2026: "Not in this group" from the journal and the Roster reports page (task 11.56)

- Built in the owner's session (branch `claude/eager-carson-d44wgr`), from the owner's request in chat ("beside Comment put one more feature like three dots … 'Not in this group' … optional message … In admin panel we recieve those"), then "vertical three dots", the wording, the area and the migration approved.
- Spec: `07` (Entering data: Not in this group), `05` (Roster reports), `10` (Notifications to staff), `02`; `docs/spec-changes.md`, 7 December 2026.
- Database: `roster_reports` (0213): the branch filter, the moments from `app.now`, one open report per student and journal, the message 1 to 500 characters or none, no delete, what was sent never changed, the student moved only by a merge; the lesson's date and start copied onto the report, and its lesson reference emptied when a forced delete removes the lesson (the report stays).
- Permission: the area `roster_reports` (view and edit: Super Admin, Academic Vice Principal, Senior Head Teacher, Head Teacher, own subjects; create: Super Admin, Academic Vice Principal, Teacher, Tutor and so the Class teacher), approved by the owner in chat.
- API (`journal/roster-reports.*`): send from a lesson the reader may enter (also after the edit period), the open reports of a journal, the list, one report, handled and new; each change audited in its transaction; the assistant's lines of the five routes (`assistant/lines/journal.ts`); `roster.reported` notifies the Academic Vice Principal and the subject's Head Teachers and Senior Head Teacher, never the sender; `canReport` on each lesson of the grid; the merge carries the reports; a student with a report counts as one with data and is never deleted; the personal data report lists them.
- Web: the ⋮ (`MoreVertIcon`) beside the comment button in lesson mode and in the grid's name column, its dialog, "Reported" under the name (`roster-report.tsx`); the page `/groups/roster-reports` with its panel and the handled mark (`roster-reports-page.tsx`), linked from Groups and Classes; the section of the personal data report; the audit record type; the texts in three languages; the assistant's map; the handbook (`04-classes-and-groups.md`, `06-journal.md`).
- Tests: `roster-reports.test.ts` (16: the Tutor and Class teacher, the acting teacher, a substitute and an orphan lesson after the edit period, the Super Admin who teaches, `canReport`, the refusals, a send at the same moment) and `roster-reports.database.test.ts` (8) of the API, `forced-deletes.test.ts` (+1), the merge (a report on each record of the 404 test), status, notice and route lists; `roster-reports-page.test.tsx` (9), `journal-page.test.tsx` (+4, the grid), `lesson-mode.test.tsx` (+5), `personal-data-report-page.test.tsx` (+2).
- Browser: checked at 375 px (lesson mode) and 1440 px (the grid and the page) with Playwright against a stubbed API. Not done: a browser test (`e2e/`) on the seeded database; the seed has no lesson whose reader may report and no roster report. Left for a later task.
- Decided without the owner: in `docs/decisions.md` (7 December 2026, task 11.56) and on issue #42; two are **Look first** (the open reports of a journal read under the journal's view area; the lesson-mode test of extra buttons now leaves out the ⋮).

The next sessions must know:

- A migrator insert into `roster_reports` needs `app.now` set in its transaction, or the trigger refuses it (`roster_reports_moment`).
- The roster queries sit under the journal's key (`[..., 'roster', ...]`); a write calls `invalidateRoster`.

## 7 December 2026: Journal discipline, the share filled and the days of a week (task 11.57)

- Built in the owner's session (branch `claude/eager-carson-d44wgr`), from the owner's request and answers in chat ("we really struggle which teachers are filling their lessons fully, how much percent …"; the share up to yesterday, since the edit period is about 30 days on purpose; layout A with the day squares of C on the design canvas "Jurnal intizomi: layout options").
- Spec: `08` (Reports row; the new section Journal discipline); `docs/spec-changes.md`, 7 December 2026.
- `packages/calc`: `journalFilling` (the share as an exact fraction, rounded once half up, its band); `CALC_VERSION` 11 (owner's approval of stop list item 4 in chat).
- API: the discipline answer holds each teacher's share, department, days and today's lessons, the totals (share, teachers per band, lessons by status), today's lessons and the school days; a lesson held today is in no figure of the range; the items route reads today's lessons with `today=true`; the Excel file has the share column. No migration, no permission change.
- Web: the page rebuilt (`discipline-page.tsx`): the 7 days before today by default with "Last 7 days" and "Last 30 days", the figures above the table, the list by share with place, bar, complete out of held, what is missing as links and late entries, "All columns", and the Kunlar view (a week of squares, its arrows, a square opening the day's lessons); the texts in three languages; the assistant's map; the handbook (`06-journal.md`).
- Tests: `journal-filling.test.ts` (6, with fast-check), `version.test.ts`, `closing.test.ts`, `discipline-report.test.ts` and `lesson-status.test.ts` of the API (today apart, totals, days, export); `lesson-status-pages.test.tsx` (+4: order and ranks, figures, a missing count, All columns, the default range, the week and today's square), `reports-pages.test.tsx`.
- Browser: checked at 1440 px in Uzbek and English with Playwright against a stubbed API (both views, the week holding today). Not done: a browser test on the seeded database; the seed has no branch with lessons of past days in several statuses for a reader of the report.
- Decided without the owner: in `docs/decisions.md` (7 December 2026, task 11.57) and on issue #42. One is **Look first**: the home page test of the Academic Vice Principal now reads today's lessons apart from the range (`08`), found by CI on pull request #467.

The next sessions must know:

- A figure of a report that compares people over days counts a lesson from the day after it was held; today's lessons are shown apart.

## 7 December 2026: the Speed run's filler within PostgreSQL's lock table (task 11.55)

- Built in the owner's session. The Speed run of 6 December 2026 (run 47714415114) stopped in its build phase: "out of shared memory" at the advisory lock of `journal_cells_classwork_absent` (0208, task 11.43), which takes one lock per student and lesson written with an absence or a classwork, held to the commit. The filler wrote a triple branch's whole day (about 12,000 pairs) in one transaction, three branches at once, past the lock table of the workflow's database (64 × 100 entries).
- `speed-data.ts`: a branch's day in transactions of at most 20 lessons (`LESSONS_PER_TRANSACTION`), the homework still on every second lesson of the day; each transaction runs its commit checks (the deferred triggers and `assertLessonChangesAudited`) before it ends and counts its lock-table entries, its advisory locks and the pairs the guard locks. `speed.database.test.ts` reports them and fails when a branch's transactions are not the sum of ceil(lessons / 20) over its days, when a pair has no lock counted, or above 2,500 entries (`LOCK_BUDGET`); the small run writes 4 lessons a transaction.
- The Speed run on CI (run 47796729679, three times the data): the build phase passed in 2 h 32 min, past the step where the run of 6 December stopped, every assert of the count held.
- Small run here: 148 transactions for 37 days of each branch, at most 48 pairs a transaction. It fails with a day in one transaction ("expected 37 to be greater than 37") and without the commit checks before the count ("4766 pairs without a lock").
- Measured on the way (the small run, instrumented once): the commit check of every writing transaction (`lesson_history_unaudited`, 0149) holds about 560 lock-table entries (every partition of the history tables and the audit log, with their indexes), 1,904 the first time a connection plans it. That is the school's own cost on every save, not the filler's.
- Production: the school's writes of cells cover one lesson ("All present", copy attendance, a save, a forced delete's restore) or one student (an exemption, a journal entry given back), except the end and the void of an exemption batch (`exemptions.service.ts`, `endRun`, `voidRun`): up to 60 students in one transaction, each given back mark or number taking a lock. A void of a long backdated batch could take thousands; on production's larger lock table (0.5 to 2 CU) it would need about ten thousand. **Look first** on issue #42, a follow-up: the guard of 0208 is unchanged here. The demo data workflow passed on 5 December with 0208.
- Decided without the owner: in `docs/decisions.md` (7 December 2026, task 11.55) and on issue #42.

The next sessions must know:

- A filler that writes many students' journal cells keeps a transaction to a few dozen lessons: each student and lesson written with an absence or a number takes a lock-table entry to the commit (0208), beside the about 560 of the commit check.

## 7 December 2026: phone width of the home's absences, the theme in "More" and Class attendance (task 11.54)

- Built in the owner's session from their screenshots of the test site and their choices on the design "Mobile fixes" (claude.ai artifact 7YJ7scQisf2Er83MSiuRaj): frames "Absences C", "Theme A" and "Class attendance D".
- Web: `Segmented`'s `equal` form (icons, short words, equal thirds) for `ThemeSwitch`; `MissingReasons` keeps its table below 640 px in smaller type, the marks by their short words ("Kirmadi", the whole word their title); the day grid of Class attendance below 640 px (short names, soat numbers alone, narrow columns, short foot); `shortNames` (`features/journal/short-names.ts`); the texts `theme.short.*` in three languages; `DevicesIcon`.
- Docs: `docs/design-system.md` (the equal segmented control; Tables at phone width).
- Tests: `short-names.test.ts` (8), `shown-name.test.ts` (3), `class-attendance-page.test.tsx` (+2), `missing-reasons.test.tsx` (+3), the browser tests `class-attendance.spec.ts` and `design.spec.ts` at 375 px.
- After the spec review: one student on two days is one short name; the ʻ joins only o and g; the home's button keeps its size with "Sabab"; names and the Kun reason wrap, never cut; the whole name is hidden text for a screen reader; the Russian theme choice's name holds its shown word.
- Decided without the owner: in `docs/decisions.md` (7 December 2026, task 11.54) and on issue #42.
- Not done: the week view of Class attendance at phone width (not asked; its squares already fit more days than the day grid's columns).

The next sessions must know:

- A table of students at phone width names them with `shortNames`, the whole name as title and as hidden text for a screen reader (`ShortName` of `short-name.tsx`); a browser test finds such a row by its short name (`[data-short-name]`).

## 6 December 2026: the comments on a student and the notes not tied to a lesson (task 11.53)

- Built in the owner's session, from the owner's request in chat ("AVP and Super Admin needs a page where they will be able to see all the comments for each student … Plus, AVP and admin should be able to add comments to students, not tied to lessons or marks") and their answers: a page and a profile tab, a choice per note between staff only and visible to parents, the Principal and the Head Tutor writing as the Academic Vice Principal and the Super Admin do, the Tutor and the Class teacher reading their own class.
- Spec: `04` (Comments tab and the Student comments page; Notes on a student), `02`, `edge/people-roles-accounts`, `10` (Grades; the digest); `docs/spec-changes.md`, 6 December 2026.
- Database: `student_notes` (0211; `edited_at` and the insert grant in 0212), the branch filter, a trigger that writes the version and moments from `app.now`, no delete, the author never changed, a student's merge the only move; the digest's entry kind `note`.
- Permission: the area `student_comments` (view: Super Admin, Principal, Academic Vice Principal, Head Tutor, Tutor and so the Class teacher, class-scoped; create, edit, archive: the first four), approved by the owner in chat; the Principal's write is in `PRINCIPAL_WRITE_AREAS`.
- API (`people/student-comments.*`): a student's comments and notes, the students of a class with their counts, a note's create, edit (author only, with its version), archive and restore (author, Academic Vice Principal, Super Admin), each audited in its transaction; the notes moved by a merge and counted as data by the forced delete; the parent-visible notes of the quarter in the portal's Grades and in the digest, "corrected" or "removed" as a comment; every note in the student's personal data report.
- Web: People → Student comments (`/people/student-comments`, a tab of People), the profile's Comments tab (`StudentComments` of `student-comments.tsx`, shared by both), the portal's "Notes from the school" on the Grades page, the audit panel's record type `student_note`, the texts in three languages, the assistant's map.
- Tests: `student-comments.test.ts` (16) and `student-notes.database.test.ts` (7) of the API, the merge, status, audit, portal and digest tests, the route lists; `student-comments.test.ts` of `packages/shared`; `student-comments.test.tsx` of the web (15), the portal grades test, the personal data report page test; the browser test `student-comments.spec.ts` (a Head Tutor of the Attendance browser test branch, seeded as `commentsHeadTutor`).
- Decided without the owner: in `docs/decisions.md` (6 December 2026, task 11.53) and on issue #42; three are **Look first** (the Principal writes; the Tutor reads the staff-only comments of the own class; the audit log keeps an archived note's text).
- Reviews before the pull request: the spec review and the permission review. Fixed: the restore matrix of the author, the Academic Vice Principal and the Super Admin (route tests of every pair); the digest's "corrected" after a text edit (the note's text hash, not its version, which an archive and restore also raise); route tests of a work and a rating comment in a group journal; the error texts true on every path; the scope refusal and a stale class in the address on the page; database tests of a merge that changes more and of an update without the moment; the notes in the personal data report; `/people/student-comments` in the page index. Not done: folding 0212 into 0211 (it needs the local database reset; in `docs/decisions.md`).

The next sessions must know:

- A migrator insert into `student_notes` (as into `journal_comments`) needs `app.now` set in its transaction, or the trigger refuses it (`student_notes_moment`).
- The comments' queries have a key root of their own (`studentComments` under People): a write calls `invalidateStudentComments`.
- `StudentComments` takes the student's id and name; anything that shows a student's comments uses it.

## 6 December 2026: the Sabablar tab of Class attendance and the absences without a reason on the home (task 11.52, continued)

- Built in the owner's session: the Sabablar tab (the Student absences page moved into Class attendance; its old address opens the tab), the route reading a quarter (`quarter=current` or an id; the marks of the days with a 0 or 3 only), Sabab yozish opening the day's card (`LoadedDayCard`), and the home's absences without a reason with a button to the tab.
- Tests: `student-absences.test.ts` (a quarter: 3), `attendance.test.ts` of `packages/shared`, `class-attendance-reasons.test.tsx` (19, the moved page's tests among them), `missing-reasons.test.tsx` (5), the browser tests `attendance.spec.ts` and `class-attendance.spec.ts`.
- Spec: `07`, Class attendance: Tabs, Sabablar; `08`, the Tutor row (owner, 6 December 2026).
- Decided without the owner (in the pull request and on issue #42): the class choice behind Filters, the quarter above the list (the list rule of 4 December 2026); the tabs' navy line, not the frame's orange; the side panel kept for the day's record and its file beside the card; "Ochish" for a day with a reason or one the reader may not change; the home leaves out today's days and asks the route for the current quarter.

The next sessions must know:

- `ReasonsTab` (`class-attendance-reasons.tsx`) is the old Student absences page; `/journal/student-absences` only redirects (listed in `LEFT_OUT_PAGES` of the assistant's map).
- `LoadedDayCard` (`class-attendance-card.tsx`) draws the day's card from anywhere that holds a class, a date and a student.

## 6 December 2026: the week of Class attendance, one menu item lit, and the owner's notes on the page (task 11.52)

- Built in the owner's session: the week (`span=week` of the Class attendance route; the Kun / Hafta switch and the week grid), the menu lighting one item, the name column as wide as the names, each subject of a soat with its square, a group's name on one line, no legend line telling to click.
- Tests: `class-attendance.test.ts` (the week: 8, each way a day the branch does not work comes in or stays out included), `class-attendance-page.test.tsx` (the week: 5, its empty states included; the notes: 4), `app-menu.test.tsx` (the lit item: 3), `class-attendance.test.ts` of `packages/shared` (the span), the browser test `class-attendance.spec.ts` (the week and the lit item).
- Spec: `07`, Class attendance: Week (owner, 6 December 2026).
- Decided without the owner (in the pull request and on issue #42): a week reads each school day by the day's own function (one read per day, up to seven, in one transaction); the class's students of the week are those of any of its days; the card from the week reads that day's own answer; a soat of two subjects has no caption; the name column is 8 px a letter plus 24, between 140 and 220; the week's squares are 20 × 22 with corner 6, smaller than a finger (the week is read on a computer, the day tapped on a phone).
- An independent spec review asked for: tests of a non-working day with a group lesson and with a cancelled one, the joiner's later days, the week's empty states, corner 6, `addDays` of `@sodiq/timetable-rules`, the week's button open only once its card is drawn, and the spec's wording of the week (the class's week in the foot; a lesson not cancelled, of the class or a group of its students): all done. The browser test taps at 375 px after scrolling the window past the tab bar.

The next sessions must know:

- A menu item's `activeOptions` come from `activeOptionsOf` and `litItem` (`app-menu.tsx`): a new item under another one's address lights alone.
- `dayOf` and `weekOf` of `class-attendance.service.ts` are the class's day and week; a new rule of the day goes into `dayOf` and reaches the week by itself.
- `nameColumnWidth` and `shortGroup` live in `class-attendance-card.tsx`.

## 6 December 2026: Class attendance matched to the design (task 11.51)

- Built: the route answers the class's Tutor row in force (`tutorRowAt`, now for today, the date's last moment otherwise), its grade, `readerIsTutor`, each student's `exemption` (exempt that day or back from one) and each lesson's subject colour. The page as frames A: the header names the Tutor to other readers (Class teacher for grades 0–4, Acting while one acts), "Exempt today" / "Back from exemption" under the name, the reason under the day figure (no Reason column), the table filling its panel, the head row's colour squares and "· now" on `--today`, "Now" in the foot, the toolbar's date as "Weekday, date", the legend under the panel.
- Built: the day card 380 wide with a border, the day as short words on their tints, the reach line on the info tint ("Sabab 2-, 3- va 4-soatlarga tegishli", `reachText`), a Close footer for readers; the open 0 or 3 keeps a navy outline. The Tutor's home as its frame: related pages as `PageLink`s, a head row, one line for the 0s and one for the 3s, "Whole day", the reason with its note, the name linked to the record.
- Tests: `class-attendance.test.ts` (4 new: the Tutor of the moment, a handover, acting, a Class teacher; the exemption marks; the colour), `class-attendance-reach.test.ts`, `class-attendance-page.test.tsx` (10 new), `home-page.test.tsx`; browser `class-attendance.spec.ts` with four screenshots (1440 × 900 down and up, 375 px, the home).
- Left out: the reason form keeps the shared `RecordForm` footer (Save before Cancel, at the left) where the frame draws Cancel then Save at the right.

The next sessions must know:

- The reach line is `reachText` (`journal/class-attendance-reach.ts`); the home's lines use `home.absentToday.*`.
- `PANEL` with `p-0` keeps its `p-6`: a panel without padding is `rounded-xl bg-card`.

## 6 December 2026: the Class attendance page and the Tutor's home list of who was absent or skipped today (task 11.50)

- Built: `GET /api/journal/class-attendance` (area `class_attendance`, class-scoped): a class's day, the students in rows, the lessons by soat in columns (parallel groups in one), each cell the mark, exempt 4 or 5, not entered or not started; the day and the footer from `dailyAttendance`; the "covers" soats; the day's reason; `editsReasons`.
- Built: the page Class attendance (`/journal/class-attendance`, menu item `fact_check`) with the class and date choice, the grid, the footer and legend, and the day card (down or up, a sheet at phone width; Escape, close, a click outside); the reason saves through the reason route. The Tutor's home: one panel per own class of who was absent or skipped today, "Write the reason", the line for a held lesson with no attendance, "Back from exemption", the link Class attendance.
- Tests: `class-attendance.test.ts` (20: content, scope, reasons, closed quarter), the menu and permission pins, `class-attendance-page.test.tsx`, `home-page.test.tsx` (the Tutor's home, the Teacher's unchanged), browser `class-attendance.spec.ts` at 1440 × 900 and 375 px.
- Left out: the "Day / Week" switch and "Download" of frame A (not in the task); a test counting the statements of one read.
- The owner runs `/spec-change` for the three texts of 11.50 and for `12` (twelve menu items).

The next sessions must know:

- The Class attendance route is the source of the Tutor's home list (`own=true`); a figure there comes from `dailyAttendance` over held, expected cells only.
- `MENU_MAX_ITEMS` is 12; the Super Admin's and the Academic Vice Principal's rows are full again.
- `ReasonForm` lives in `journal/absence-reason-form.tsx` and takes the reason, not a list row.

## 5 December 2026: the total saved while typing, one save sign in every field, and a plan row that opens in place (owner's request, not a build-plan task)

- Built: the total of a work saves while typing, in lesson mode and in the lesson editor (`WorkTotalInput`, `journal/work-total-input.tsx`, on `useAutosave`), with its reason under the box when refused; a total over numbers already typed waits for leaving the field and asks first, and Cancel gives the stored total back (`AutoSaved` `kept`). The next save of a work goes on the version the last one answered (`rows` of `works-entry.tsx`).
- Built: one sign inside every field saved while typing (`components/save-mark.tsx`): turning while sent, green tick once saved, red when not saved; lesson mode's boxes, titles, topic and totals, and each field of a plan row (`Field`'s `mark`; `usePlanAutosave`'s `marks`).
- Built: lesson mode's tab and the lesson editor's work row keep their fields through a planned column's first write (`workIdentity` in place of `workKey` as the key), so the focus, the sign and what is typed stay; the title that added a work keeps its "saved" sign in the new work's field.
- Built: a row opened in any list (the plans first, then the 59 other list pages) opens without the page jumping to the top, and so does a search, a filter, an order or a view (`resetScroll: false`), and the side panel of every list stays in view beside the list from 1024 px (`side-panel.tsx`).
- Tests: `works-entry.test.tsx` (the total after the pause on the row the first made, its turning sign and tick, a total over numbers waiting for leaving and kept on Cancel; the refusal's reason under the box), `plans-page.test.tsx` (the sign of each field), a total keeping its field, focus and tick when the read gives the column its row; browser `plans.spec.ts` (each field's tick; a row opened in a scrolled page keeps the scroll and shows the panel in view), `journal-phone.spec.ts` (the title's and the total's ticks), `pages.spec.ts` (the last subject opened low in a short window keeps the scroll; fails without the fix); `tooling/list-keeps-scroll.test.ts` (every list page passes `resetScroll`). Checked at 1440 and 375 px.
- No spec text changes: `07` already asks for a sign of saving in each box.

The next sessions must know:

- A field or tab of a work that must stay drawn through a save is keyed by `workIdentity`, never `workKey` (whose value changes when the first write makes the column's row).
- A new list page passes `resetScroll: false` on its `navigate` of the list's address, or `tooling/list-keeps-scroll.test.ts` fails.
- A new field saved while typing shows `SaveMark` (`components/save-mark.tsx`) inside it; a `Field` takes it as `mark`.

## 5 December 2026: one way of saving in the journal, and a simpler lesson plan (owner's request, not a build-plan task)

- Built: the journal saves its texts while they are typed, a moment after the last key (800 ms), on leaving the field and on Enter, with no Save, Add or Rename button: the topic in the lesson editor (lesson mode's `TopicField`, task 11.44), the title (and code) of a classwork or homework in the lesson editor and in lesson mode (`work-title-input.tsx`; an empty title adds the work on its first save, and what is typed while it is added is saved on the new work), and the comments (the text while typed; who may read it as soon as it is chosen; emptying the text clears the comment). One hook, `useAutosave` (`journal/autosave.ts`): one save at a time, the keys typed meanwhile in one more save on the new base, a refusal shown and sent again only after a change, "not saved · tap to try again" for no answer, the unsent store. The total of a work (Jami ball) is never offered: no placeholder, nothing saved from an empty field.
- Built: a lesson plan row is its topic, classworks and homeworks only. The plan table lost its Marks and Files columns; the row panel and the plan editor lost the objectives, links, descriptions, files and materials, and the "added in the journal" mark; a master item's form and panel the same; the lesson editor no longer lists the plan's objectives and materials. Nothing stored is dropped: a save sends the stored objectives, links and descriptions back as they are, and files stay attached on the server. A work now counts by its title alone (`filledSlots`). A stored work leaves only by its Remove button, after a confirmation; an emptied title of a stored work is "Fill in this field" and is never sent (review of pull request #457: a title cleared to be retyped removed the work with its hidden description and files).
- Built: a plan row the reader may change opens straight in its fields (no read view, no Edit button), and saves itself as the journal does: 800 ms after the last key, at once on leaving a field, with no Save button (`usePlanAutosave` in `plan-item-editor.tsx`, on `useRecordForm` with `followInitial`). One save at a time; a new row is created once, and what is typed while it is created waits for the created item and is saved on it with its works' ids; a `plan_item_stale` refusal reads the plan again, so the stored value shows beside the typed one and the next change is sent on it. A status line says Saving…, Saved, or Not saved with Try again; the unsent store sends what waits before a question about leaving. A row the reader may not change is shown to read. Checked at 375 px (plan row, lesson mode's titles and totals, the comment window): nothing wider than the screen.
- Tests: `autosave.test.tsx`; `works-entry.test.tsx`, `lesson-mode.test.tsx` (a rename after the pause, keeping the field; text typed while a work is added), `rating-entry.test.tsx`, `lesson-card.test.tsx`, `plans-page.test.tsx` (the row as topic, CW and HW with the rest kept on a save; an emptied title keeps a work with and without a description and a file, Remove takes it, also in a master item (`plan-masters-page.test.tsx`); saved after the pause with no Save button; created once while typed on); browser `journal.spec.ts`, `journal-phone.spec.ts`, `plans-in-journal.spec.ts`, `lesson-card-plan.spec.ts`, `plans.spec.ts`. The pinned lists `tooling/required-marks.test.ts` and the assistant's map (`pnpm assistant:map`) follow the moved and removed controls.
- Look first: tests removed because the requirement changed: the four plan tests of files and of the "added in the journal" mark (task 10.8), the lesson card's list of objectives and materials, and the offered last total.
- Left out: the spec text. `docs/spec/07-journal.md` (The total: "The last total the teacher used in that journal is offered for the next work"; also `16-open-questions.md` row 42) and `docs/spec/09-lesson-plans.md` (What a plan contains: "Objectives and materials", "Files ... can be attached while a row is being written"; In the journal: the card's objectives, links and materials) still say the old way; the owner runs `/spec-change`. The API still takes and stores objectives, links, descriptions and files, and still answers `lastTotal`; the plan exports (PDF, Excel) still have their Objectives and Materials columns (`plan-exports.service.ts`).

The next sessions must know:

- A new text of the journal saved while typing uses `useAutosave`, never a Save button, and a call of its own outside the shared change of `works-entry.tsx` (as `saveTopicOn` and `saveTitleOn`), so a save per pause switches no other action off.
- The plan row's form is not a `RecordForm` (it has no Save button by the owner's word): it registers its own unsent entry; a new form saved while typing follows it or `useAutosave`.
- A field saved while typing is never keyed by its stored value (lesson mode's `WorkFields` was keyed by the title): the read after its own save would draw it again and drop the keys typed meanwhile.

## 5 December 2026: the card My journals leaves the home page (owner's request, not a build-plan task)

- Built: the home of the Teacher, Head Teacher and Senior Head Teacher no longer shows the card My journals; its texts `home.journals` went. Handbook `08`, The home pages.
- Tests: `home-cards.test.tsx` finds no such card for a Teacher and a Head Teacher.
- Left out: the spec text. `docs/spec/08-results-rating-analytics.md`, Home pages by role, still names "quick entry to each journal"; the owner runs `/spec-change` with the wording in `docs/decisions.md`.

## 5 December 2026: a Teacher sees own lesson plans only (owner's request, not a build-plan task)

- Built: a Teacher reads only the plans of journals they own on some day of the quarter: the plan list, the plan page, the item of a lesson, files, export, copy sources, shared-plan lines, the impact preview and the assistant. A colleague's plan of the same subject and grade is no longer read; copies come from own plans and masters only. The earlier teacher after a change of teacher keeps reading the plan; a teacher taking over later in the quarter reads it now and edits it from the plan's date. Handbook `07`, Who sees a plan; `01`, the assistant line.
- Tests: `plan-scope.test.ts`, `journal-owners.test.ts` (`ownersBetween`), and the route tests that read through the profile, rewritten to a colleague being refused or to the teacher owning the journal through a published load row (`plans`, `plan-requests`, `plan-follow`, `plan-delivery`, `plan-codes-copies`, `scope-refusals`, `assistant-teacher`, `assistant-helpers`).
- Also: the plan list answers `null` for a quarter the reader may not read (permission review of the change, must-fix 1); the copy dialog asks the quarter first. Web: `plans-page.test.tsx`.
- Left out: the spec text. `docs/spec/09-lesson-plans.md` and `docs/spec/edge-cases/lesson-plans.md` still name the reading by profile and the copy from another teacher; the owner runs `/spec-change` with the wording in the report.

The next sessions must know:

- `planReachOf` takes the quarter's owners (`quarterOwnersOf`, or `ownersBetween` over facts already read); a new reader of plans passes them. Reading a plan is no longer a reason to reach a write route's later refusals: a test of such a refusal makes the teacher the owner (a published load row) or uses a whole-branch role.

## 4 December 2026: Student absences of every class at once (task 11.49)

- Built: `GET /api/journal/student-absences` without `classId` reads every class the reader may read in one read (whole readers: every class of the branch whose memberships meet the dates; a Tutor or Class teacher: own classes in force now; one own class: that class, as before). Each day carries the class of that date's membership (`class: { id, name, grade }`), and `canEdit` is decided per day. The page opens on **All classes** (field **Classes**), with a Class column and a Class filter under All classes. Handbook `06`, Student absences.
- Tests: `student-absences.test.ts` (All classes, each role of `absence_reasons`), `student-absences-page.test.tsx`; browser `attendance.spec.ts` as the seeded Head Tutor of the attendance branch at 1440 and 375.
- Left out: nothing of the task.

The next sessions must know:

- No `classId` now means All classes (before: the first class); the page's class field label is `journal.absences.classes`, the column and filter `journal.absences.class`.

## 4 December 2026: three faults of production found in Sentry (owner's report, not a build-plan task)

- Built: the portal's Grades page answers a quarter "not placed, no lessons" and a year waiting for its decision (`portalOutcomeOf`, `portalYearOf` in `portal/portal-outcomes.ts`; `portalOutcomeSchema`, `portalYearSchema`), in the staff page's words; it answered 500 for every child in no group of a subject. Families also get the "not placed from … to …" dates (`notPlaced` of the figures), which task 11.29 gave the staff page only. The page is never handed to a browser's own translation (`translate="no"`). Every portal page inside the mini app loads Telegram's script (`PortalFrame`).
- Tests: `portal-grades.test.ts` (a child in no group of a subject, through the route: 500 before the fix), `portal-outcomes.test.ts`, `portal-grades-pages.test.tsx` (the row and the year; Telegram's script in and outside the mini app), `tooling/no-page-translation.test.ts`.
- Also: the web app's reports run the SDK's event filters again (`reportingIntegrations`), which drop "Script error." and the ResizeObserver notice; `defaultIntegrations: false` had switched them off.
- Left out: a route test of the year `decision_missing` (it reaches families only after a closed quarter is reopened; the unit test parses it). The `TelegramGameProxy` error of Telegram's in-app browser (not the mini app) may stay, and so may a mini app tab first loaded outside `/portal` (the Content Security Policy refuses the script there; the page goes on).

The next sessions must know:

- A new kind of the staff results (`quarterOutcomeShownSchema`, the year) fails the type-check of `portal-outcomes.ts` until the portal answers it; give families the staff page's words without the steps of closing.
- These faults were read in Sentry and Grafana once, at the owner's explicit request in that session. It is no standing permission: no session reads production logs or data on its own (`CLAUDE.md`). The web app's reports carry no browser and no breadcrumbs by design (`reporting.ts`).

## 3 December 2026: Tutors and Class teachers, own class and not the whole school (task 11.48)

- Built: the whole school's timetable views (day, week, Print, PDF, Excel) only for the whole-branch roles and the Head Tutor (`scopeOf` of `views.service.ts`); a Tutor or Class teacher keeps own class and own teacher view, and "School" is not offered. `listsBranchStudents` is now the class-wide roles only: a Tutor or Class teacher lists the students of own classes (acting class while acting) and, when they also teach, the students taught with the Basic fields; the no-class counter and other classes' photos are refused. The list answers `listScope` (`branch`, `own_classes`, `taught`) in place of `taughtOnly`; the empty text for a Tutor. Handbook `03` and `05`.
- Tests: `views.test.ts`, `views-export.test.ts`, `class-scope.test.ts`, `students.test.ts`, `who-sees-what.test.ts`, `student-photos.test.ts`, `student-exports.test.ts`, `students-page.test.tsx`, `views-page.test.tsx`, route scopes; browser `classes.spec.ts` (1440 and 375) and `timetable-screens.spec.ts`.
- Left out: nothing of the task. The edge row "Basic: all staff of the branch" waits for a `/spec-change` (Look first on issue #42).

The next sessions must know:

- The export reads `listItems(..., everyRow = true)`: every row of the branch, so a ticked student outside the Tutor's scope is left out and counted (`inScope`), never 404.
- `listScope` is optional in the schema only for older recorded answers; the server always sends it.

## 3 December 2026: the Tutor and their phone for the teachers of the class (task 11.47)

- Built: `GET /api/classes/tutor-contacts?journalId=|lessonId=` (area `tutor_contacts`) answers the Tutor (Class teacher in grades 0–4, acting one first) with name and phone of the classes the person teaches on the year's day or substitutes in today; the Super Admin, Principal and Academic Vice Principal read every class. `TutorContacts` draws "Tutor: name · phone" (a `tel:` link) under the journal's title (grid: now; lesson mode: the lesson shown) and in a lesson's details (not in the strip under a phone's week). Handbook `05` and `06`.
- Tests: `tutor-contacts.test.ts` (12 route tests), `tutors.test.ts` (`tutorRowAt`), `field-filter.test.ts`, `views-page.test.tsx`, `journal-page.test.tsx`, the route lists; browser `tutor-contacts.spec.ts` at 1440 × 900 and 375 px (seed: Laylo Nazarova teaches Singing to 5 Cambridge, Tutor Gulchehra Yusupova).
- Left out: the Tutor's phone anywhere else (the home page, a staff list for teachers): not asked.

The next sessions must know:

- "The classes a person teaches" for this line is `taughtAmong` of `classes/tutor-contacts.service.ts` (journal owner on the year's day, or a lesson recorded to them today); a widening of who reads the line goes there and into `tutor_contacts` together.
- `LessonDetails` takes `tutorLine`; the views page switches it off on a phone except in the day's dialog, because the strip under a phone's week must fit 667 px.

## 3 December 2026: sign-in, search and small fixes (task 11.46)

- Built: every `PasswordField` without auto-capitalise, autocorrect and spell-check, with a Cyrillic and a Caps Lock warning worked out in the browser; a hidden `autocomplete="username"` field on the own and forced change; the login trimmed and lower-cased on sign-in and in the mini app; the forced change says "Password changed" with Continue, reads the session again after a lost answer before saying "NOT changed", and an ended session lands on `/sign-in?reason=password_not_changed` (`meta.passwordChange` in `shell.tsx`). Every field 16 px below 640 px (one unlayered rule in `index.css`). The Integration keys picker and Assistant settings search fold with `findsEveryWord`. The Audit log, its one-entry reader and the forced deletes list name a staff-less account by its login (`staffless-logins.ts`); a Parent account and the personal data report keep "No name". The portal's attendance week carries `soat` (`slotNumbers`) and `summary` (`dailyAttendance`); the page writes the digest's sentence, a muted "Not marked yet" line and the soat. Handbook `01` and `10`.
- Tests: `auth-pages.test.tsx`, `telegram-start-page.test.tsx`, `tooling/no-zoom-fields.test.ts`, `integration-keys-page.test.tsx`, `assistant-switches.test.tsx`, `portal-attendance-summary.test.ts`, `portal-grades-pages.test.tsx`; API `audit-entries.test.ts`, `forced-deletes.test.ts`, `personal-data.test.ts`, `portal-grades.test.ts`; browser `phone-fields.spec.ts` and `portal.spec.ts` at phone width.
- Left out: a count-down of the attempt wait; the login lower-cased on the server (decision 3); a hidden login field on the email reset page (decision 7).

The next sessions must know:

- A forced password change stops on "Password changed" until Continue: a browser test that changes a first password uses `changeFirstPassword` of `e2e/steps.ts`, which clicks it.
- The choice of the attendance sentence is `attendanceSummaryKind` of `packages/shared/src/digest.ts`; the portal's keys are held equal to `attendanceSummaryLine` by `portal-attendance-summary.test.ts`, so a change to a digest text changes the portal key too.

## 3 December 2026: the teacher's day, the timetable views and the home page (task 11.45)

- Built: the teacher's home as the owner's design D: Today's lessons as row links ("Open journal ›" on hover, always on the lesson now with its pulse), Unfinished lessons (what is missing, when it locks, "Ask to edit" where the request route would take it), Tomorrow, Your edit requests, each only in its condition; the date and the quarter's school days left in the header; "My timetable" to the views. The home answer reads today and tomorrow, the reminders' own reading (`ownUnfinished`), the caller's open requests (`ownOpenRequests`) and `canAsk` (`mayAskLesson`); the journal opens its request dialog from `?unlock=`. Views: the whole school's classes scroll in their own area with the legend below, the lesson's details redesigned, the phone day's details in a dialog, no selector with one choice. Handbook `05-teaching-load-and-timetable.md`.
- Tests: `teaching-home-day.test.ts` (API: facts, order, branches, about to lock, canAsk against the route, requests, rating row, tomorrow, quarter), `teaching-home.test.ts`, `lesson-status.test.ts`, the web tests of the home, the journal's `?unlock=`, the views page, the contrast pairs; browser `teacher-home.spec.ts` and `timetable-screens.spec.ts` (30 classes).
- Left out: a request sent from the home page itself (it is sent from the journal); the week table on the home (the views page draws the week).

The next sessions must know:

- A new check of the unlock request route goes into `lessonRequestCheck` (`unlocks.service.ts`), which the home's `canAsk` runs too; never into `requestLesson` alone.
- `home.teaching` is the empty-home line of the kind; the design D texts are `home.teachingDay.*`.

## 3 December 2026: the journal on a phone, photos, numbers, the tabs, the topic saved while typing (task 11.44)

- Built: in lesson mode each row starts with the student's number of the main list (`student.number`, none for a left or moved student) and photo (`StudentPhotoCell`, a tap opens it large); three tabs sharing the width with the name on one line and the counter under it (`kindCount` with several works); the works of a kind chosen inside its tab (two to four side by side, five to ten from a select); below 640 px the number box under the name. The topic (`lesson-mode-topic.tsx`) saves 800 ms after the last key, on leaving and on Enter, through its own call (`LessonEdits.topic` with its base), with "Saving…", "Saved", "Not saved · tap to try again" on a reserved line, a draft in the tab's `sessionStorage` per login and lesson that a reload puts back and sends, the dialog "The topic was changed" on `plan_item_stale`, and a draft of a lesson locked since kept until Discard. No route, permission or migration change; `packages/calc` untouched. Handbook `06-journal.md`.
- Tests: `lesson-mode.test.tsx` (numbers and photos, the tabs and the chooser, `kindCount`, the topic: pause, Enter, a save during a save, failure, changed, restore, another account, locked since, unmount, no other action switched off), `journal-phone.spec.ts` at 375 × 667 (numbers, the photo, the tabs fit, the topic across a reload with its save held, "Not saved"); the e2e seed gives one phone-branch student a photo id.
- Left out: the offline queue of every journal entry (8.3c, parked); the lesson card on a computer still saves its topic on leaving the field.

The next sessions must know:

- `TopicField` is keyed by the lesson only: a read after a save is taken in by the field when nothing is unsent. Keying it by the stored topic again would take the field away while typing.
- The photos of the browser tests live in the server's memory; a browser test that opens a seeded photo answers `/api/people/students/*/photo` itself (`journal-phone.spec.ts`).

## 2 December 2026: journal rules, classwork on absent students, homework for all, Delete, titles of 100 (task 11.43)

- Built: no classwork number or "-" for a student marked 0 or 3 (`classwork_on_absent` in `saveCells`, the deferred trigger of 0208 with an advisory lock; every writer of cells keeps it); homework open to and waited for from every student (`waitedForWork` in `packages/shared`, `PREPARED_SHAPE` 5); the question "Clear the classwork numbers?"; Delete for works made in the journal with their total (0209), "not held" for works of the plan only; titles of 100. The phone and the grid lock the classwork box with the mark's word. Handbook `06-journal.md`.
- Tests: `classwork-absent.database.test.ts`, `journal-works.database.test.ts`, `journal-works.test.ts`, `journal-saves.test.ts`, `exemptions.test.ts`, `journal-transfers.test.ts`, `student-merges.test.ts`, `lesson-status.test.ts` (shared), the web tests of lesson mode, the grid and attendance, `journal-phone.spec.ts`. Migrations 0208, 0209 (the named delete of a work), 0210 (the guard on a change of value).
- Left out (named in the report of #436): the same-moment tests of copy attendance and "Mark the rest not graded" against a mark save, a browser test of Delete, route tests through the plan editors at 100, a test of the exemption give-back beside a "-", and the permission review's should-fixes 2, 3, 5 and 6.

The next sessions must know:

- A new writer of `journal_cells` runs `checkClassworkAbsent` (`cells.ts`) at the end of its writes, or inside each cell's savepoint when it skips refused cells.
- A delete of a work with a total goes through `deleteNamedWork` (`works.service.ts`); the guard of 0119 refuses every other.

## 2 December 2026: Staff, the Account filter and the Last slip; "Accounts never used" removed (task 11.40)

- Built: the account of each row of the Staff list for the readers of `account_access` (`staff-account-state.ts`: none, locked whatever the password, waiting while a generated password is not replaced, chosen; `lastSlipAt` and the branch's day `lastSlipOn` from `staff_last_slips`, migration 0207, a function only, reading both audit logs). `GET /api/people/staff?account=` filters (403 `account_access_only` for any other reader); the file applies every filter of the list again (`staffListFiltersSchema`: 404 for a row left out, 400 for another key or value) and has the column `lastSlip`. The page, route, tab, link and texts of "Accounts never used" are removed; the record keeps its "never used" line. Texts in three languages; the handbook (`03-people.md`, The Staff list: accounts and slips).
- Tests: `staff-accounts-list.test.ts` (each state, each slip kind, the second-step reset through its route, another branch's log, the readers, the file and every filter key, the near-midnight day, the non-reader through the service), `account-access.test.ts` (404 for the removed route), `staff-page.test.tsx`, `people-page.test.tsx`, `list-state.test.ts`, `people.spec.ts` (the filter, the file and the lock in a browser).
- Left out: nothing of the task.

The next sessions must know:

- No role holds `staff` view without `account_access` view today; the refusal is tested through the service. A role given one without the other needs a route test of the 403.
- `appliedSearch` now leaves out a filter value the screen does not offer, so no list's file gets a stale value.

## 2 December 2026: Parents, account states, filters, the families rule, the switch link (task 11.39)

- Built: the family account's state read in one place (`parent-account-state.ts`: not responsible = the main contact of no active student of the branch, whatever portal access; none; waiting with `resetAt`; chosen; Telegram = an open chat). The Parent page names it; the Parents list shows Account and Telegram, filters by `account` and `telegram` in its query (403 `parent_accounts_only` without `parent_accounts` view) and exports through the new `POST /api/people/relatives/export` (`parent_accounts` `export`, audit `relative.export`), the server applying the filters again. The report "Parents never signed in" is removed (two routes, page, texts). Migration 0206 (functions only): `family_links` and `relative_family` join brothers and sisters only through a father, mother or guardian on both links. The link "Switch to family accounts" is hidden once made (`familyAccountsSwitched`, for `family_accounts` readers); the page is in Ctrl+K.
- Tests: `parent-accounts.test.ts` (each state and filter, the two-role reader, the reset date cleared by a slip, the export and its 404s, the removed routes), `families.test.ts` and `change-responsible.test.ts` (the uncle, the father-of-one uncle-of-the-other in both directions, the mother and guardian), the web page tests, `parent-slips.spec.ts` (the filter and the file in a browser).
- Left out: the staff side and "Accounts never used" (11.40).

The next sessions must know:

- The state of a parent's family account comes from `parentAccountStates`; the slips and the reset keep their own rule (main contact with portal access on).
- The audit actions `parent_account.never_used*` stay for past entries; nothing writes them now.

## 2 December 2026: the timetable on a phone and on a computer (task 11.42)

- Built: the views page draws the owner's layouts: on a phone (below 640 px) the day as a list (A) with a strip of the week's days and the week as a grid (C) with the tapped lesson below; from 640 px a teacher's, a class's and a room's day and week as a grid with a side panel (D2: the clicked lesson, its topic and "Open the journal", today's lessons), the school by day (D3) and by week (D4, strips of short subject names on the subject colours, a legend). Print, PDF and Excel in the "⋯" menu. The views' answer (and the teacher home's, which shares the lesson shape) carries `subject.colour` and `nowMinutes`; no new route, permission or migration.
- Tests: `views.test.ts` (colour, `nowMinutes` with `today`), `view-rows.test.ts`, `subject-short.test.ts`, `views-page.test.tsx` (rewritten for the layouts), the contrast pairs on `--today`, the browser test `timetable-screens.spec.ts` (375 × 667 and 1440 × 900, its own seeded branch); `timetable-views`, `timetable-walk` and `timetable-files` follow the new page.
- Left out: the prints and files keep their layout; the teacher home and the builder are unchanged.

The next sessions must know:

- The rows of every layout come from `viewRows` (`view-rows.ts`); a soat with two items shows the first and "+1", the click lists all (`pickedItems`).
- "Open the journal" shows only where the journal page's own read of the lesson's quarter holds the lesson; the topic comes from the lesson card (`view-lesson-details.tsx`).
- From 1024 px the page is `100dvh` less the top bar and the main padding; on a phone it takes 32 px of the main area's bottom padding. A new line above the grid must be measured again with `timetable-screens.spec.ts`.

## 2 December 2026: Soat, lessons numbered by the bell schedule (task 11.41)

- Built: migration 0205 (`bell_schedule_versions`, `bell_schedule_soats`: two branch tables, no existing row changed); the area `bell_schedules` (view: the readers of day templates; create: the Super Admin and the Academic Vice Principal); `GET /api/setup/bell-schedule` and `POST /api/setup/bell-schedule/versions` with the audit action `bell_schedule.save`; the page School setup → Bell schedule (the soats in force, the versions, a new version from tomorrow, the templates and dated lessons in no soat or with two lessons in one soat). In the rule engine `bells.ts` (`soatAt`, `numberDay`, `soatOfLesson`, `slotsOfSoat`, `chooseSoat`, `bellProblems`) and `DaySlot.lessonNumber` renamed `lessonOrder`, which every rule of order keeps. The soat in the views (the week's rows are the soats, lunch greyed, a lesson in no soat on a row of its time, the clock axis when the week's days have other soats or a lesson of another branch), the teacher home, the journal heading and lesson card, plans, prints and Excel files, version files, the portal; typed in bulk cancels (picks per class where a soat holds two lessons), one-day moves and exams (soat and start, `soat_two_lessons`), the timetable import ("7", "14:35" or "7 14:35"). The exam mix-up of `firstSlot: body.firstLesson` fixed. Texts in three languages, the handbook (`02-school-setup.md`, the bell schedule; `05`, the import), the integration guide, the assistant's instruction and the move's description.
- Tests: `bells.test.ts` (engine, a fast-check property for no bells), `bell-schedules.database.test.ts`, `bell-schedules.test.ts` (routes, the Aeroport done-when: the 14:00 lesson is the 7th soat Monday and Friday in the class, teacher and room views, the teacher home and the journal; move, bulk cancel and exam by soat; the lunch soat refused or empty; two lessons in one soat asked by start; the lists), the pick 404 of `bulk-cancels.test.ts`, the web page test, the week by soats in `views-page.test.tsx`, the browser test `bell-schedule.spec.ts` and the page in `pages.spec.ts`.
- Not changed, with the reason in the pull request (review round 1): the version compare, the left-out lessons of a copy, the publish chain and the out-of-date panel still name a place of the weekly pattern by its position ("slot N"): their answers hold no time to number a soat by. A bulk cancel soat that is a break for every chosen class is not switched off; the check answers that nothing is cancelled (`bulk_cancel_empty`). Built in round 1: the shortened-day ticks, the slots in use, the template editor, the builder's rows and pins by soat; a lesson in no soat shows its time in the journal; the assistant's move tool requires the start (S8).

The next sessions must know:

- A lesson's number shown, typed or chosen is its soat: `soatOfLesson` (dated, from its own start in branch time), `numberDay` (a template day) or `chooseSoat` (typed). Every rule of order uses `lessonOrder`; never a soat.
- The bells of a request are read per branch (`loadBells`, `bellsOn` of `apps/api/src/modules/setup/bells-state.ts`); `TemplateStore.bells` carries them, so `dayOf` gives each `TimedSlot` its `soat`.
- The web sends a slot as "soat@start" (`slot-choice.ts`), never a soat alone.

## 2 December 2026: the journal on a phone (task 11.38)

- Built: lesson mode rebuilt (`lesson-mode.tsx`, `lesson-mode-score.tsx`): the lesson first, then Print/PDF/Excel, the selectors, the edit period and the reminders; the topic as a field (read only with "Ask to edit this lesson", the unlock request, where the reader may not enter); three tabs with counters; a work made by typing its title, "+", the total (the last one offered), "Not held", "Mark the rest not graded"; the four attendance words in light tints; a sign inside each box and one status line per tab, in reserved space. A comma is read as the point in `work-amount.ts`, in the grid and the card too; the point buttons are gone. No route, permission or migration change; `packages/calc` untouched.
- Tests: `lesson-mode.test.tsx` (rewritten), `work-amount.test.ts`, the comma cases of `works-entry.test.tsx`, the contrast pairs, the browser test `journal-phone.spec.ts` at 375 × 667 (with its own seeded branch) and the comma line of `journal.spec.ts`.
- Left out: the soat numbers in the lesson head (11.41); the timetable on a phone (11.42).

The next sessions must know:

- A work's counter counts out of the students the server waits for (present or late, or with an entry), `tabCount` of `lesson-mode.tsx`; keep it the same as `lesson-status.query.ts`.
- Anything in lesson mode that changes with an entry (a status, a message, a sign) has a place of its own of fixed height; `journal-phone.spec.ts` compares the rows' positions before and after.
- `tooling/required-marks.test.ts` is now among the web list tests of `pnpm test:task`: a raw input outside a form is named in its `NOT_FORM_FIELDS`.

## 1 December 2026: the bot takes the phone button away; the claim page opens the portal of a linked chat (outside the build plan)

- The owner, testing the bot on 1 December 2026: the "Send my number" button stayed after the phone was shared, and the bot's "Open the app" pressed again after the password was chosen showed "Choose your password" again.
- The phone: once the own phone is taken, the webhook sends "Thank you, your number is saved." with `remove_keyboard` (`TelegramBot.removeKeyboard`), after the commit and before its answer (the notice keeps its Confirm button; a message holds one keyboard only). Its failure is ignored. Test: `bot-sign-up.test.ts`, the steps.
- The claim page first signs in by the launch data, as `/portal/telegram` does: a linked chat opens the portal with no form and no claim; only a chat that is not linked sees the form. Tests: `telegram-claim-page.test.tsx`.
- **Look first**, a test changed because the requirement changed: the end of `e2e/bot-sign-up.spec.ts` pressed "Open the app" again and expected the form and `claim_key_invalid`; it now expects the portal and no form. The key still works once: `telegram-claim.test.ts` refuses it the second time.

## 1 December 2026: steady CI (task 11.37)

The CI history was read: 23 CI runs since 15 November had a re-run, and each failed part's cause is named below with its fix.
- **The teardown** (`database-server.ts`): drops without `force`, waiting on 55006, and names the backends at its limit (`database-server.test.ts`, with the old 42501 shown).
- **The decimal-switch demo** is built on every migration but 0189 (`held-back-migration.ts` and its test). A later migration that adds a table or a column needs no change of it.
- **Unordered reads**: substitutions was already fixed (e093cd2, 26 November). `closing.test.ts` and the generic table reads of 22 test files (`order by 1`) now use a total order.
- **past-marks**: already fixed (e284d50, 28 November: fixed zip times).
- **trusted-devices**: the wait checks the held pid.
- **Browser tests**: `panelAction` waits for the menu; `password-reset` waits for the photo's save and read; `polish` waits for a settled row.
- **The lint of `apps/api`** ran out of heap on this pull request's first CI run (the typed lint peaks near 4.8 GB, Node's default on the runner is about 4 GB): it now states a 6 GB heap in its script.
- Named only:
  - `checkPage`'s dark class after `emulateMedia` (run 46160936032): not reproduced, no cause found;
  - the home "today" card missing (run 46297987966): one branch's change;
  - the unhandled 23P01 of `availability-vacancies.database.test.ts`: fixed on 28 November;
  - `template-lessons.test.ts` on one branch: failed on both attempts, not flaky.

The next sessions must know:

- A test that runs today's code before a migration uses `migrateHoldingBack`, never a copy of the files below a number.
- `dropDatabaseOnceUnused` now refuses, naming the backend, when a test leaves a connection open for 30 s. Close the pool; do not raise the limit.
- These test files still wait for "any lock not granted" instead of the held pid (`.claude/rules/api.md`, task 10.8), left for a later task because none failed in CI since 15 November: `auth/account-locks`, `auth/password-reset-email`, `classes/class-groups`, `classes/class-members`, `classes/class-memberships.database`, `classes/class-tutors`, `classes/group-members`, `classes/groups`, `journal/cells.database`, `journal/cells`, `journal/exemptions`, `journal/journal-works.database`, `journal/journal-works`, `journal/lesson-status`, `people/account-access`, `people/availability-vacancies.database`, `people/availability-vacancies`, `people/branch-moves`, `people/class-transfers`, `people/department-moves`, `people/one-stay`, `people/own-photo`, `people/parent-accounts`, `people/relative-owners.database`, `people/relative-owners`, `people/relatives.database`, `people/relatives`, `people/same-person`, `people/staff-accounts`, `people/staff-email`, `people/staff-imports`, `people/staff-photos`, `people/staff.database`, `people/staff`, `people/student-imports`, `people/student-leaving.database`, `people/student-merges`, `people/student-photos`, `people/student-return-class`, `people/student-statuses`, `people/students.database`, `people/students`, `people/vacancy-kept`, `plans/plan-delivery`, `results/closing-same-moment`, `setup/place-forced-deletes`, `setup/quarter-lessons`, `setup/template-lessons`, `timetable/bulk-cancels`, `timetable/calendar-lessons`, `timetable/copy-pattern`, `timetable/day-changes`, `timetable/exams`, `timetable/forced-deletes`, `timetable/journal-substitutions`, `timetable/lessons.database`, `timetable/load-blocks.database`, `timetable/load-blocks`, `timetable/out-of-date`, `timetable/pattern.database`, `timetable/pattern`, `timetable/publish`, `timetable/substitutions`, `timetable/teaching-load.database`, `timetable/teaching-load`, `timetable/tutor-lessons`, `timetable/up-to-date`, `timetable/vacancy-close.database`, `timetable/vacancy-fills`, `timetable/withdraw`, `src/testing/cells-kit.ts`, `src/testing/claims-harness.ts`.

## 1 December 2026: the task's own tests locally, the reviews while CI runs (outside the build plan)

- `pnpm test:task` (`scripts/test-task.mjs`, tested by `scripts/test-task.test.mjs` in CI's lint-types job) replaces `pnpm test:changed` in `finish-task` step 1, `CLAUDE.md` and `docs/cloud-loop.md`. `finish-task` step 2 pushes at once; step 3 runs the reviewers while CI runs; step 4 reads CI's result with theirs. The `spec-reviewer` runs no tests. Why: `docs/decisions.md`, 1 December 2026.
- Task 11.37 added: the flaky parts of CI.

The next sessions must know:

- `pnpm test:task --list` prints what it will run. A test that holds a list of everything (routes, tables, audit actions, texts) belongs in `API_LIST_TESTS` or `WEB_LIST_TESTS` of `scripts/test-task.mjs`, or CI finds its failures after the push.

## 1 December 2026: sign-up through the bot (task 11.36)

- Built: migrations 0203 (`bot_chats`, `bot_name_searches`, `bot_claim_keys` with `bot_claim_key_branch`, `bot_claim_notices`, `telegram_links.phone`) and 0204 (`bot_claim_keys.phone`); no row changed. The bot's conversation (`BotConversation`): language, own phone by the contact button, the notice, branch, grade, name, the closest match (`closestStudents` of `packages/shared`, exact fractions), Yes/No, then the family account created if missing and a 15-minute key, or the login with a sign-in button; a linked chat's "Open the app" and "Change language". The public `POST /api/telegram/claim` (`Sessions.signInByClaim`): Telegram's signature and the key, the password set, every other session and chat ended, the chat linked with its phone and language. Limits (5 searches an hour per chat, 3 keys a day per student, the Academic Vice Principal told once), audit (`telegram.claim_key_issued`, `telegram.claimed` with chat and phone, `telegram.claim_key_expired` by a job). Web: the claim page `/portal/telegram/claim`, the shared phone in both chats lists, the login filled in on the start page; texts in three languages; handbook "Signing up through the bot".
- Tests: `closest-students.test.ts`, `bot-sign-up.test.ts`, `telegram-claim.test.ts`, `bot-sign-up.database.test.ts`, the claim page and start page web tests, the browser test `bot-sign-up.spec.ts`; the 11.4 and 11.35 webhook and chats-list tests updated.
- Left out: running every 11.2 to 11.7 privacy file through a claimed session (the claim test checks the same cases once); a menu button in BotFather (the owner's step).
- The next sessions must know:
  - The webhook runs one transaction per update with the chat's chosen branch; never open a second transaction while the chat row is held.
  - A claim's phone is the key's (`bot_claim_keys.phone`), not the conversation's, which a /start clears.
  - The match folds beyond `spellingKey` only in `closest-students.ts`; never change `spellingKey` for the bot.

## 1 December 2026: several chats per account, language per chat (task 11.35)

- Built: migration 0202 (`telegram_links.language` and `first_name`, the trigger `telegram_links_five` under the account row in place of the unique index of one open link per account, a guard against an ended link opened again, keys per chat for `digests` and `announcement_deliveries`; no row changed). A further chat adds a link, a sixth is `409 telegram_chats_full` after the right password only; a password change keeps the own chat and ends the others (all from a browser); a reset ends all. `GET /api/auth/telegram-links` and `DELETE /api/auth/telegram-links/:linkId` (own account) in place of `DELETE /api/auth/telegram-link`; the Parent page's unlink takes `{ linkId }`. The chat's language (the account's for a link from before) for the bot, the digest, the announcements and the notices; chosen in the portal opened from the chat (`telegram.language_changed`). The digest per chat: period, language and the "corrected/removed" memory; the send log names the chat. Web: the chats list in the portal and on the Parent page; the sixth-chat message; texts in three languages; handbook `10-parents-portal.md`.
- Tests: `telegram-links.database.test.ts` (five, ended links, reopen guard, language default, two inserts at one moment), `telegram.test.ts` (the 11.4 move tests rewritten for several chats; same-moment pairs on the account row in both orders; list and unlink; language), the digest and announcements per chat, the Parent page and portal web tests, the browser test of the chats list.
- Left out: choosing the language in the bot and "Change language" on /start (11.36, which builds the bot's buttons); the shared phone in the chats list (11.36 stores it).
- The next sessions must know:
  - Read a chat's language with `chatLanguage(link.language, account.language)`; never the account's alone.
  - The count of five is the trigger's only; `TelegramLinks.link` maps its refusal and counts nothing itself.
  - A digest and an announcement delivery belong to one link: read the link by `telegram_link_id`, never "the open link of the account".

## 1 December 2026: family accounts and the switch (task 11.34)

- Built: migration 0201 (`family_accounts_switch`, one row written once; `portal_children` and `parent_account_blocked` count only main-contact links from the stored switch moment, the digest, announcements and past marks following; `family_switch_accounts` and `family_switch_no_main` for the preview; `sessions.end_reason` takes `blocked`). `GET` and `POST /api/people/parent-accounts/family-switch` (area `family_accounts`, the Super Admin only, request key, advisory lock): the confirm switches off the accounts of the preview, ends their sessions and chat links with no message, audits `family_accounts.switch` and `parent_account.switched_off`. Slips for responsible relatives only (`parent_not_responsible`); the reset after the switch for the branch's responsible relatives only; a blocked parent's next request ends its session and chat links; sign-in re-checks the block under the account lock. Web: `/people/parents/family-switch`, the switches only on the main contact's link ("Record only" elsewhere), "Not the responsible relative" on the Parent page; texts in three languages; handbook `03-people.md` and new `10-parents-portal.md`.
- Tests: `family-switch.test.ts` (Done when, refusals, request key, atomicity, two confirms and the switch against a sign-in at the same moment), `family-switch.database.test.ts`, the privacy tests of 11.2 to 11.7 with a non-responsible relative before and after the switch, slips and reset in `parent-accounts.test.ts`, the audit filter, web page tests, a browser test of the preview.
- Left out: several chats per account and the language per chat (11.35); sign-up through the bot (11.36). The browser test reads the preview only: the switch is made once and the browser tests share one school.
- The next sessions must know:
  - Read the scope only through `portal_children` / `parent_account_blocked`; never test `main_contact` beside them, or the switch moment is lost.
  - A test that needs the switch inserts the row and deletes it after (`ParentsKit.switched`); the application cannot delete it.

## 30 November 2026: one responsible relative for brothers and sisters (task 11.33)

- Built: migrations 0199 and 0200 `family_links(at)` (SECURITY DEFINER of the allow-list, functions only, no row changed): the families of active students who share relatives, joined across branches in SQL and numbered per call, with no id of another branch (permission review of the code, finding 1). The pure `families.ts` groups the rows and proposes the responsible relative by the order of `edge/close-relatives`. New area `families` (view, edit) for the Super Admin and the Academic Vice Principal. `GET /api/people/families` and `POST /api/people/families/confirm` (request key): the Super Admin confirms every family at once, the Academic Vice Principal one family of the branch at a time; a family across branches is the Super Admin's (`family_across_branches`); any difference under the locks is `families_changed` and nothing changes; entries `relative.link_edit` with `details.via = family_fix`. Web page `/people/parents/families`, linked from the Parents list; texts in three languages; handbook section in `03-people.md`; a split family in the demo seed and in the browser-test seed.
- Tests: `families.unit.test.ts` (each rule of the proposal, fast-check of the order of rows), `families.test.ts` (the Done when, the chain across branches, the refusals, atomicity, request key, both orders against Change responsible, `family_links`), `split-families-page.test.tsx`, the browser test in `people.spec.ts`.
- Left out: family accounts, the portal scope and the switch (11.34). The demo seed's new family was type-checked, not run (the owner loads the demo with the Demo data workflow).
- The next sessions must know:
  - `family_links` answers no id of another branch: other branches' children come as numbered rows with their branch, and the answer of `GET /api/people/families` counts them by branch.
  - Change responsible (11.32) keeps its direct reading of brothers and sisters; this page reads connected families (decision 2 of #421).

## 30 November 2026: relatives, phone optional, one search, "Change responsible" (task 11.32)

- Built: migrations 0196 (`relatives_found`, `relative_children`, `relative_for_link`), 0197 (`relative_family`) and 0198 (`relative_children` also tells whether the relative is each child's main contact), SECURITY DEFINER readers of the allow-list, no row changed. `GET /api/people/relatives/find` (`relatives` `create`): every relative of the school by name words or 4+ phone digits, archived found, merged not, with each child's first name, class and branch only. `POST /api/people/students/:id/relatives/responsible` and `/preview` (`students` `edit`): linked, found or new relative becomes the main contact, previous kept or unlinked, "for them too" for brothers and sisters (other branches for the Super Admin only), `seen` checked (`relatives_changed`), entries with `details.via = change_responsible`. An `existing` link takes a relative with no phone. Web: the search on the Relatives tab and the student create form, "Is this the same person?", no "no phone" box (an empty phone is none, "receives notices" no longer needs a phone), Change responsible with the split warning, the warning also on every other main-contact change and on the student create form. Handbook page `03-people.md` (Relatives only).
- Tests: `relatives-find.test.ts`, `change-responsible.test.ts`, shared schema tests, web tests in `student-relatives.test.tsx`, the browser test in `people.spec.ts`.
- Left out: the portal scope following the main contact and the switch of family accounts (11.34); the Super Admin's list of split families (11.33).
- The next sessions must know:
  - Relatives of other branches are read only through `relatives_found`, `relative_children` and `relative_family`; nothing else of another branch's student leaves them.
  - `relative_family` gives a student id only for a branch of the transaction: the Super Admin's change runs with every branch.
  - The rest of `docs/handbook/03-people.md` (staff, students, search, exports) is still to be written.

## 30 November 2026: Parent logins made again (task 11.31)

- Built: migration 0195: `given_logins` (every login ever given, filled by the trigger `accounts_login_given`; its primary key is the guard of "never reused", also at the same moment), `retired_logins` (login, account, when, by whom), `rename_parent_login` (the only way a login changes; Parent accounts only), `parent_login_accounts()` (every Parent account past the row filter of relatives) and `login_notices`. `Accounts.nextFreeLogin` and `everGiven` read the ledger, so generated logins skip retired ones and a typed staff login ever given is `login_taken`; the preview and the confirm number new logins with the same `nextFreeLogin`. Routes `GET` and `POST /api/people/parent-accounts/logins-to-remake` (new area `parent_logins`, Super Admin only, school-wide); the confirm takes each row as the preview showed it and answers 409 `parent_logins_changed` when anything differs. The job `telegram.tell_login` sends "Your login for the portal is now …" to each chat linked at the rename. The button and dialog on the Parents list; texts in three languages; the assistant's lines (the confirm starts off, as an account action); the handbook section in `01-signing-in-and-roles.md`.
- Tests: `retired-logins.database.test.ts` (rights, the function, the ledger, an insert of the old login while its rename is held), `parent-logins.test.ts` (the Done when, the throttle of a retired login, numbering past taken and swapped logins, a relative with no live link, a stale confirm, the key, two confirms at the same moment, roles, the bot message), `parent-logins.unit.test.ts`, `parent-logins-dialog.test.tsx`, an audit-filter test.
- Left out: a language per chat and five chats (11.35); new slips for browser-only accounts are printed with the existing slip action.
- The next sessions must know:
  - A login is never written to `accounts` without passing `given_logins`: a new login is numbered with `Accounts.nextFreeLogin`, never by reading `accounts`.
  - The bot message uses `accounts.language`; 11.35 moves it to the chat's language.

## 30 November 2026: a group holds up to 100 students (the owner, outside the build plan)

- Built: `GROUP_MAX_SIZE` 60 → 100 (`packages/shared/src/groups.ts`; the group form's note and the bound of one placement follow it) and migration 0194, `groups_max_size_check` `between 1 and 100`. The class limit stays 60. Decision: `docs/decisions.md`, 30 November 2026.
- Tests: 100 taken and 101 refused by the schema (`packages/shared/src/groups.test.ts`), the route (`groups.test.ts`, 400 with nothing written) and the check (`groups.database.test.ts`); a placement of 100 students taken.
- The next sessions must know: the 63 Istirohat students of the Moliya group (11 Princeton, 11 Yale, 11 Princeton Plus) can be imported only after a deploy, and after the group's maximum size is raised to 63 or more on its form.

## 30 November 2026: group sets and group moves through an integration key (task 11.30)

- Built: the reads of the group sets (`GET /api/groups/sets`, `GET /api/groups/:id/set`, `GET /api/groups/:id/members`) and placing, "Place automatically", withdraw and take-out opened to keys with `@OpenToKeys()`. Four new routes, `POST /api/groups/:id/members/:memberId/move` and `POST /api/groups/moves/:moveId/{change,cancel,undo}` (`GroupMovesController`), run the work of `/api/groups/transfers` and answer the move by ids (`groupMoveResultSchema`), never the student's record; they are open to keys. A member carries `moveId`, the group move that wrote the row (`null` for a placement and for a class move's row). `group_transfers` left `NEVER_THROUGH_KEYS`; `groups` stays on it, with `KEY_GROUP_SET_READS` naming the three reads. `KEY_ROUTES`, `KEY_OPERATION_TEXTS` and a guide section "Group sets and moves", section 4 and the worked example 9.8 of `docs/integration-guide.md`, the permission checklist, the assistant's lines and tools (with the action names in three languages), the handbook's Integration keys.
- Tests: `group-set-keys.test.ts` (a fake department platform for a Head Teacher of English who is also the Academic Vice Principal, a Senior Head Teacher and a Teacher), the set moves in `group-transfers.test.ts` and `journal-transfers.test.ts`, `key-routes.test.ts`.
- Left out: no screen changes (the set's page keeps `/api/groups/transfers`); no reverse pairs for the new moves in `reverses.ts`, as none exist for the old ones.
- The next sessions must know:
  - A route open to keys never answers `studentDetailSchema`: give it an answer of ids and names, as the set moves do.
  - A `groups` route opens to keys only by name in `KEY_GROUP_SET_READS`.

## 30 November 2026: group sets, Head Teachers place, exempt students without a group (task 11.29)

- Built: calculation version 10, a student in no group of a subject: "Exempt" in no group, "not placed, no lessons", the flag `not_placed`, and the year's "decision missing". Migration 0193 drops the commit check of a group per class row and adds `taken_out` and `removed`. The Groups page by set, the set's page (place, Place automatically, move, take out, withdraw, Exempt from this subject), placing by Head Teachers under `group_transfers` `edit`. "Not placed yet" and chosen groups on every class path, full exemptions in place of a group, and the group answers when a full exemption ends, is voided or is edited.
- Left out: the rollover (9.5b, From line added); the report card (no task builds one yet); keys (11.30). The Results tab shows a subject in no group all quarter through the journal of the set's first group.
- The next sessions must know:
  - A student may now be in no group of a binding subject. Read it through `noGroup` of `subjectQuarterLessons`, never as "left the subject".
  - `group_placement_gaps` leaves out full-exemption days. A student "Not placed yet" still blocks the timetable's publish.
  - Every class path takes `groups` and `notPlaced`. A new class path passes them to `coverClassRows` (`answers`) and checks chosen groups with `refuseForeignAnswerGroups` first.
  - "Not placed, no lessons" is an `undecided` item of the checklist with the flag `not_placed`; no new item kind.
  - A take-out from a past date voids entries as a backdated transfer does (`followJournal`, `settle`, source `groupMembershipId`). A new writer of group rows locks the entries first.
  - A subject left "Not placed yet" is audited (`student.group_not_placed`) by `coverClassRows`; an internal "do not touch" answer is `leave`, never `not_placed`.
  - A new class path form uses `useGroupAnswers` (`features/classes/group-answers.tsx`).
  - The demo decimal-switch test runs 0193 before the switch (`LATER_COLUMNS`): a later migration whose functions the results read goes there too.
- Not added from the spec review of the code, with the reason: a lock test of an exemption end against a class transfer (both lock the student's class and group rows through `lockStudents`; the existing same-moment tests of 8.5 cover the order); a close route test refused by "not placed, no lessons" (it is the existing `undecided` item, whose refusal of the close is tested in `closing.test.ts`; the listing is tested in `no-group.database.test.ts`); a coverage test of the import, the cancel and undo of a move and a leaving, and the merge (they pass no answers and keep the smallest group, as before).

## 29 November 2026: links to other pages look like buttons (outside the build plan)

The owner's feedback of 27 November, confirmed 29 November with a screenshot of the Journals page: the links at the top of pages looked like text. Decisions: `docs/decisions.md`, "29 November 2026: links to other pages look like buttons".

- `apps/web/src/components/page-links.tsx`: `PageLink` (a router link drawn as the secondary button, the page's icon before the word, a chevron after it), `RelatedPages` (a "Related pages" navigation row under a title, through `PageHeader`'s new `related`) and `PageMenu` (the links of a menu page). Tested in `page-links.test.tsx`. 42 icons added to `components/icons.tsx`; `layout.relatedPages` in the three languages; two chevron pairs in `tooling/contrast.test.ts`.
- Related pages under the title: Journals (8), Plans (5), Rating (3; Download stays an action), Early warning (2), Classes (Groups), Groups (Classes, Place students), Group placement (Groups).
- Menu pages: Timetable, School setup, People, Reports.
- Standalone links made `PageLink`: the day changes' "Exams of this date" and the exams' "Day changes of this date"; the builder's "Open the teaching load", "Import from Excel" and timetable import; the teaching load's import; a journal's "Journals of <year>"; a plan request's "Open the plan"; an early-warning entry's "Open the journal"; the attendance dialog's "Support view"; a class's "Parent slips"; the tutor form's "Open Staff"; the go-live section's past marks; a person's "Change log" and "Personal data report" (now side by side); an audit entry's "All entries of this record"; the home tiles and cards (no class, no valid phone, early warning, closing checklist, System status); the portal's "Whole week" and "All grades".
- Left as text links on purpose: breadcrumbs; record names (teachers, students, parents, staff, drafts, journals in lists and cells); links inside a sentence or a status line (the import pages' "to the list", the plan windows' Settings, group placement notice, vacancy and load forms, a copied plan); links repeated on every row of a list (reminders, closing checklist rows, attention tiles, home requests counts, moved loads); table cells and the timetable grid's tiles; the setup checklist's items; System status's feedback counts; external links; buttons that act on the page drawn as text; the sign-in page's "Forgot your password?" (the design system names it a link); the assistant's answer links.
- `.claude/rules/web.md` and `docs/design-system.md` ("This app", Links to other pages) carry the rule; `docs/handbook/06-journal.md` describes the row on the Journals page. The assistant's map lost the Master plans' controls on `/plans` (`pnpm assistant:map`).

The next sessions must know:

- A new link that stands alone as the way to another page is a `PageLink` with the page's icon: in `PageHeader`'s `related` when it belongs with the page, in `PageMenu` on a menu page. Children that the role does not see are given as `false`; `RelatedPages` counts the links of a fragment one by one, but a component that returns several links counts as one, so write the links in the page.
- The owner may carry the rule into the shared Buttons section of `docs/design-system.md` and into the procurement app.

## 29 November 2026: a parent's login, surname first (outside the build plan)

- `parentLoginBase` reads the full name as "surname name …": `b.valiyev` for "Valiyev Botir Ali oʻgʻli", never `b.ogli`. Tested in `apps/api/src/modules/people/parent-login.test.ts`.
- Test fixtures and the browser-test seed write relatives surname first ("Usmonov Botir", "Yoqubova Nigora"), as the form asks.

The next sessions must know:

- A test or seed that makes a Parent account writes the relative's full name surname first, or its login comes out the other way round.

## 29 November 2026: the demo tests in CI parts of their own (outside the build plan)

- `.github/workflows/ci.yml`: the six API parts exclude `src/testing/demo`; `api demo 1/2` holds `homework-move` (and `dates`), `api demo 2/2` holds `past-marks`, `decimal-switch` and `quarter-results` (by their times). Logs `api-log-7` and `api-log-8`; `api-split` and `api-parts` count eight.

The next sessions must know:

- A new test that builds the demo school goes under `apps/api/src/testing/demo`, with a long limit of its own; a heavy test elsewhere keeps to the 30 s limit only if no demo build runs beside it, which these parts now ensure.

## 28 November 2026: shorter passwords, no space, the eye (outside the build plan)

The owner's spec change of the day (`docs/spec-changes.md`, shorter passwords). Built on `claude/hopeful-bell-ll2xu7`.

- **Generated passwords**: 8 characters (`SIGN_IN_PASSWORD_LENGTH`), same alphabet. `GeneratedPassword` shows them as one word; `passwordGroups` is gone.
- **Own password**: at least 8 (`PASSWORD_MIN_LENGTH`), no other rule. "At least 8 characters." is shown under every new-password field before typing (`password.rule`). The slips' step text takes the number from the constant.
- **The eye**: `PasswordField` (`apps/web/src/components/field.tsx`) is used by every password field: sign-in, change password, reset, Telegram sign-in. The browser's own reveal button is hidden in `index.css`.

The next sessions must know:

- A new password field is a `PasswordField`, never a `Field` with `type="password"`.
- Slips printed before this change hold 10-character passwords and stay valid until they expire.

## 28 November 2026: task 11.28, the school's subscriptions

- **0192**: `subscriptions`, school-wide with an optional branch; the price in whole minor units with UZS or USD; checks for `03`'s rules (the next renewal, the end date of a cancel, the bounds of `packages/shared`); a record version. A table only.
- **Routes** `/api/setup/subscriptions` (list with today, days left, marks and yearly totals; choices; create; edit; renewed; cancel; restore), area `subscriptions` for the Super Admin alone, `branch: 'request'` for the time zone; audited `subscription.*` in the school log only. On the assistant's lists (switches on), cancel reversed by restore, `accountEmail` in the contact group.
- **Web**: Setup, Subscriptions: the yearly cost per currency, the list (active · cancelled), branch filter, bulk Cancel, the side panel with Renewed, Cancel and Restore; the handbook section in `02-school-setup.md`.

Left out: renewal reminders (`03`, for later) and an export (`docs/spec-changes.md`, 28 November 2026: "an export are for later").

The next sessions must know:

- Money is whole minor units with its currency: `priceMinorOf` reads typed text, `priceTextOf` and `moneyText` write it; never a JS number with decimals.
- A school-wide record of the Super Admin's whose branch readers must not see its changes writes its audit entries with `branchId: null` and no branch in `details`.

## 28 November 2026: CI faster, the same tests (outside the build plan)

Built on `claude/hopeful-bell-ll2xu7` (pull request #403, with the subscriptions spec change). Decisions are in `docs/decisions.md` (28 November, CI faster).

- **Fresh times for the API parts**: the job `api-split` reads the logs of the last two green runs on `main`; `apps/api/test-durations.json` (now all 478 files, from the run of 28 November) is only the fallback.
- **Every file in exactly one part**: the job `api-parts` (in `checks`) checks the logs of the six parts with `scripts/ci/api-parts-check.mjs`; its rules are tested by `scripts/ci/api-parts.test.mjs` (job lint-types).
- **Demo tests**: `studentResultLines` reads 6 students at a time.

The next sessions must know:

- No one refreshes the times by hand any more. `node scripts/test-durations.mjs <logs>` still writes the fallback file.
- A new job that runs API test files must keep its log as `api-log-<n>`, or `api-parts` turns red. If the number of API parts changes, change the 6 in `api-split` and in `api-parts` too.

## 28 November 2026: the owner's feedback of 27 November (outside the build plan)

Built on `claude/period-numbers-migration-qo0m2u`. Decisions are in `docs/decisions.md` (28 November). Spec wording is in `docs/proposals/spec-change-owner-feedback-28-november.md`, for `/spec-change`.

- **Parent slips**: "Print" with parents ticked prints those parents alone (`only`), and leaves out a ticked parent who signed in. With none ticked, the class prints as before.
- **Passwords**:
  - Every generated staff password is valid for 7 days; the reset was 24 hours.
  - Generated passwords for staff and parents are 10 lowercase letters and digits without look-alikes, shown in two groups of five (`GeneratedPassword`).
  - Recovery codes are unchanged.
- **Journal "No."**: counts only the students of the main list. Those who left or moved have none.
- **Journals by teacher and class**: Teacher and Class filters on the Journals page, and a Teachers column. Teacher names on the discipline page and in a journal's header open the list filtered by that teacher.
- **Archived records**: lists with an archive open on Active, with "n active · m archived" switches. Departments and floors sit behind "Show archived (n)".
- **Records in use**: every list whose records end (left, graduated, closed, revoked, ended, withdrawn, voided, restored) opens on the records in use, with "12 current · 3 left" style switches. Staff show active and inactive together. Where templates apply has a new State filter. Ctrl+K "More on the list" shows every status.
- **Assistant chat**: follows new messages, takes pasted files (Ctrl+V), cuts long names, and the input grows.

Left out: the period numbers (proposal in `docs/proposals/spec-change-period-numbers.md`) and the assistant's cost (`docs/proposals/owner-feedback-27-november.md`, item 9). Both are for later, by the owner's choice.

The next sessions must know:

- A list with an archive state gives its filter `...OPENS_ON_ACTIVE`; any other end state gives `...opensOnCurrent(current, ...ended)` (`list-state.ts`), with a combined option where several values are in use. A browser test that reads ended rows opens `everyRow(path)` or calls `showEveryRow` (`e2e/steps.ts`), or presses "Show archived", first.
- A new screen that shows a generated password once draws it with `GeneratedPassword`. Web tests read it with `generatedPasswordsIn`.
- A journal's teachers come from `lesson-counted.ts`. Never decide them from the timetable alone.

## 26 November 2026: task 11.27, codes for topics and works

- **0191**: `subjects.codes_on` (off by default), `topic_code` on plan and master items and `work_code` on their works, each at most 20 characters with no space at either end, `null` for none. Columns and checks only.
- **The switch**: `PUT /api/setup/subjects/:id/codes`, area `subject_codes` (the Super Admin's alone), audited `subject.codes`; on the subject panel read only for everyone else; an action of the assistant (on at the start); not in the subject edit or the import.
- **The rules** (`plans/plan-codes.ts`): `shownCode` answers a code only while its subject's codes are on (`null` otherwise); `codeToWrite`/`newCode` refuse a code sent while off (`409 plan_codes_off`) and leave a code left out, or as read, untouched. The plan item save, the master item save (works named by `id`), the journal's add, topic and rename follow them; every copy carries the stored codes. The Audit log leaves an off subject's codes out on read.
- **Readers**: the plan, plans list, shared-with, parallel view, impact preview, master and "master updated", lesson card, journal grid, support view, results breakdown (and the assistant's `explain_result`), the portal's Grades, Homework and Today, the plan and journal exports ("code · name"), the plan requests report. `plan-codes-readers.test.ts` pins the files that name the columns.
- **Web**: `CodedName` (code first; short form with the name on hover or a tap) in the plan screens, the journal headers, lesson mode, the lesson editor (a code beside the topic and each title), the support view, results and the portal; the code fields show only while the subject's codes are on.

Left out: notifications and the digest show names alone (plan decision 7); works outside the plan take no code (decision 3); the browser test proves the switch on the subject panel only (seeding a branch of its own for codes in the journal was left out; the routes and the web tests prove the rest). Code round 1 added route tests of every copy, of each reader off and on (exports, reports, portal, results, `explain_result`, support view), of the assistant refused at Confirm while off, of a code alone on a held lesson and in a closed quarter, and a web test of the journal header; it fixed the assistant answering "nothing to change" for a change of the topic code alone. The journal topic and rename routes set no "edited after the lesson" mark, for the topic as for a code (decision 15, for the owner).

The next sessions must know:

- A new reader of a plan topic or a plan work's title reads the code through `shownCode` with its subject's switch, and goes into `READERS` of `plan-codes-readers.test.ts`; a new copy of items goes into `COPIES` and carries the stored codes.
- A write that sends a code compares it with the code as read (`codeToWrite`); a write that writes works again (the master save) keeps a hidden code by the work's `id`.

## 26 November 2026: task 11.26, past marks from before go-live

- **0190**: `past_mark_uploads`, `past_attendance`, `past_works` (branch, upload, year; partial unique indexes over standing rows; `title_key` generated; `withdrawn_at` set once with the upload), `portal_past_mark_branches` and `past_mark_students` (SECURITY DEFINER, on the allow-list). Tables and functions only.
- **Import** (`/api/setup/past-marks`, area `past_marks`: Super Admin, Academic Vice Principal): template, upload with a paged preview, confirm all or none (advisory lock, students and branch locked), list, withdrawal with a reason. The go-live save refuses `go_live_past_marks`; a merge carries past marks or refuses `student_merge_past_marks_overlap`; the personal data report lists them; the portal's Grades, Attendance and Homework read them through `portal-past-marks.query.ts` only; the assistant runs the import through its preview.
- A source test (`past-marks-readers.test.ts`) pins the only files that name the tables; the demo school's figures, journal grids and exports are compared before and after an import (`testing/demo/past-marks.test.ts`).

Left out: a branch move is tested with the kit's move, not the route (the route's service names no past-mark table: `past-marks-readers.test.ts`); no Homework week mixes the platform's homework with past homework (the order is by date, and a week of both lies across go-live). No later task named; the owner decides.

The next sessions must know:

- A new reader of past marks goes into `ALLOWED` of `past-marks-readers.test.ts` only when the spec names it as a reader (`edge/developer-rules`, Past marks); every staff screen stays off the tables.
- The branch of a row of an import is the branch of the student's class membership on its date (review correction 1), read through `past_mark_students`, which also locks the students for the confirm.

## 26 November 2026: task 11.25b, decimal scores and totals: the switch

- **0189**: the mirrors and the old integer columns of 0188 are dropped; the twins and their checks take the old names (metadata only). `forced_store_cells`/`forced_store_works` return `work_amount`, `execute` for `sodiq_app` only. Every PL/pgSQL function of `public` is compiled again in every session (`alter function … cost`), or the running version's pooled connections fail their next journal write.
- **`packages/calc` 9**: `workAmount` reads a score or a total from its decimal text as an exact fraction (7.55 is 755/100); more than two decimals is `more_than_two_decimals`; every other refusal keeps its code. A whole number gives the fraction of version 8.
- **Entry**: one parser (`work-amount.ts` of the journal) for the grid, lesson mode and the total field: a point only, at most two decimals, "8." is 8, each refusal with its reason; a **.** key of its own beside the lesson-mode field and the total field. The rating exam stays whole.
- **API**: the score and total schemas take `workAmountSchema`; a number with three decimals reaches the database and is refused `409 score_decimals`, recorded as sent; the support view reads `value_sent` as text. OpenAPI, the client, the integration guide and the assistant's tools follow.
- **Display**: `String` everywhere (a point, no trailing zeros); Excel writes number cells.

Left out: closing the demo school to compare stored records of version 8 (the demo enters no rating exam); the comparison of a quarter closed on version 8 is in `closing.test.ts`.

The next sessions must know:

- From the first decimal saved on production, 11.25b cannot be taken back: the code of 11.25a refuses a decimal. Fix forward.
- A refused value as sent (`journal_save_refusals.value_sent`) is plain `numeric` and may not read back as a JS number: read it as text.

## 26 November 2026: task 11.25a, decimal scores and totals: the exact columns beside the old ones

- 11.25 split (pull request #395, decision 1, Look first) because of the deploy rule: 11.25a now, an owner gate line, then 11.25b.
- **0188**: a domain `work_amount` (`numeric`, 0 to 1000, at most two decimals, refused never rounded); beside each work score and total (cells, works, their history, voids, exemption clears, digest entries) a twin `<name>_exact`, and `journal_save_refusals.value_sent_exact` as plain `numeric`; mirrors `<table>_zz_exact_mirror` (unconditional, last of the `BEFORE` triggers); the fill with user triggers off; twin checks; grants. The API reads `numeric` as an exact JS number (`exactNumeric`), codegen with `--numeric-parser number`.
- Nothing a person sees changes; no calc, route or permission change.

Left out: everything else of 11.25, to 11.25b (its entry in the build plan lists what the reviews added).

The next sessions must know:

- The owner deploys 11.25a to production, then deletes the gate line; 11.25b drops the mirrors and the old columns and renames the twins and their checks (`*_exact_check`) into the old names.
- Until then the old columns are the source: code reads and writes `score` and `total`; never write a twin directly (the mirror overwrites it).

## 26 November 2026: task 11.24, homework graded at the lesson where it was given

- **The column at its own lesson**: a lesson's homework columns are the homeworks of its own plan item and those added at it (`lesson-columns.ts`), under that lesson's lock, unlock and quarter. The check lesson, the carry and its route (`POST :lessonId/works/carry`), "checked today", "will not be graded", "not checked, group closed", the slot-N warning and the portal's due date are gone.
- **The move** (0186, 0187): every homework stored at a later lesson moves to the lesson where it was given; cells follow by cascade (`journal_cells_work_fkey on update cascade`), each with a `homework_move` history line with no author, and one audit entry `journal.homework_move` per work. Numbers and comments of students not expected there are cleared and kept in history. The migration refuses, naming each case, for a closed, reopened or closing quarter, a locked lesson, a cancelled source, or a planned homework with no row at a locked held lesson. `journal_works_at_source` keeps every work at its source lesson.
- Left out: the stale comments of `packages/calc/src/quarter.ts` ("checked at it"), for 11.25, which may change `packages/calc`; no `journal_voids` assertion in the move test (no task named; the move does not touch void rows). A pre-0186 forced-delete store restores its homework at the lesson where it was given while that lesson exists, otherwise at the restored lesson (decision 13).

The next sessions must know:

- The kind `homework_move` exists only in history tables and is written only in the move mode (`journal_homework_move_on()`: the migrator with `app.homework_move` on); no row of cells, works or comments may hold it.
- A reader of cell history keyed by version must prefer the line that wrote the version over a `homework_move` line of the same version, and accept a null author.
- Deploy 0186 to production before the first pilot lessons lock (23:59 on 27 November, Tashkent time, with the 30-day edit period), or it refuses and names the rows.

## 25 November 2026: task 11.23, helpers: the day's briefing, substitutes, a unit of plans, and why a result is what it is

- **Four helpers** (`apps/api/src/modules/assistant/helpers.ts`), tools of the engine that run only the platform's own reads as the person (each stored and counted as a read): `todays_briefing` (Super Admin, Academic Vice Principal: absences today, lessons without a teacher, unlock and plan requests waiting, overdue plans, the early-warning list, each counted and linked), `suggest_substitutes` (the lesson's own substitutes list per lesson of an absence, ranked: language last, group, fewest lessons that day, already in the building), `draft_plan_unit` (Teacher only: the next N empty rows of the own plan) and `explain_result` (the results row, the trace's works and the journal legend's weights).
- **The figure check**: once `explain_result` ran, an answer with a figure not in the breakdown (or the person's words) is sent back once with the figures named, then replaced by the notice `assistant_figures_unchecked`; such an answer is not streamed.
- No migration, no route, no permission, no change of `packages/calc` or `packages/timetable-rules`. `publishedScene` takes `lessonMinutes`.

Left out: the substitutes helper has no eval case (the demo has no absence at its setup moment; it is tested through the routes); the per-journal substitutes route is not used by the helper (plan, Left out). No later task is named; the owner decides.

The next sessions must know:

- A helper is offered by `helpersOf` from the role's switched-on lines; a new kind of digest reads through `HelperContext.read`, never the dispatcher directly, so the read is counted, stored and filtered.
- The figure check compares against the breakdown only (`figuresOutsideBreakdown`), never every read of the question.

## 25 November 2026: task 11.22, files, photos and voice in the conversation; imports and exports through it

- **Files** (0185, `assistant_files`, `assistant_message_files`): `PUT /api/assistant/files` takes an Excel file, a PDF, a photo or a recording (types and limits in `packages/shared/src/assistant-files.ts`) into the photo store under `assistant/<id>`; a question sends up to 5 (14 MB); the model gets PDFs, photos and audio inline and Excel as text; `read_attachment` gives one again.
- **Imports and exports** run as the person through `AssistantDispatcher.run` with a single-use run mark (the guard change approved by the owner): `import_attachment` sends a template through the import's own upload and declares its Confirm to propose; `export_file` runs an export or report, keeps a file in the store linked to the answer, logged "via assistant" (`audit_log.assistant_step_id` = the run, read back through the stored read's `runId`).
- **Voice**: a recorded question is written out by one call without tools, stored as a read `transcribe_voice` and shown as the question's text; the panel has a paperclip, chips kept outside the chat and a phone microphone; files download from the conversation and, for the Super Admin, from every conversation (audited).

Left out: the journal's background export and the files of records (photos, plan files, documents, reasons of absence) have no tool (plan decisions 4 and 7, no later task named; the owner decides); uploads never sent are not removed (decision 9); `.docx`, `.xls` and `.csv` are not taken (decision 5, a `/spec-change` proposed on #42); the browser test proves a photo and an export, the import through its preview is proven by the API test only (the seeded branch has no class a template fits); the eval set gained no file cases (a recording with invented words could not be made here); the API tests do not script a photo into a proposal naming each student, nor the staff import's Confirm switched off at Confirm (11.20's switch tests cover a step switched off after its proposal). No later task is named for these; the owner decides.

The next sessions must know:

- A file route of a new import goes into `IMPORT_UPLOADS` (`assistant/file-tools.ts`) to be run by `import_attachment`; a new export or report is run by `export_file` without a change (`isExportRoute`).
- A request of kind file, download or export through the assistant needs `AssistantCalls.whileRun`; the guard takes the mark on first use.
- An import preview that names relatives goes through `withoutHolders` (`assistant.engine.ts`) when its list key is not `held`.

## 25 November 2026: task 11.21, fewer limits, and answers that are easier to use

- **Limits as settings** (0184): requests per person per day (0 = none), reads and changes in one question (40), changes in one proposal (100), minutes of one question (10) on the Assistant settings page; the model calls follow the reads (+2), the attempts twice that; each question stores the end of its window (`answer_until`); the cap is read again before each call and ends a question with its notice.
- **Continue, choices, tables**: a question cut by a limit (reads, steps or time) answers with `continues` and offers Continue; a step of an earlier part is refused `already_proposed`; `ask_choice` gives buttons; answers may hold pipe tables.
- **Undo**: `POST /api/assistant/proposals/:id/undo` proposes the reverses of a confirmed proposal's done steps, newest first, from `reverses.ts`, with no model call.

Left out: an edit of fields, a one-day move and a room change have no reverse (plan decision 10); the eval set has no Continue case (its replay scores one question; a part is proven by `assistant-continue.test.ts`); files, voice, imports and exports (11.22); the helpers (11.23).

The next sessions must know:

- Every database keeps the daily limit it stored (30 on the test environment); the Super Admin sets 0 on the page (plan decision 3, on #42).
- A new pair of a change and its reverse goes into `ASSISTANT_REVERSES` (`apps/api/src/modules/assistant/reverses.ts`, `recordAt` when a create's answer keeps the id deeper); `assistant-reverses.test.ts` holds the table against the routes and roles.
- A Continue's chain of parts starts at the last question that was not a Continue; done steps of confirmed proposals and steps of declined ones are "taken"; Continue waits while a proposal of the conversation waits.
- The mailer of the browser tests writes `<id>.part` and renames it to `.json`: a test reads `.json` files only (a half-written mail failed `password-reset.spec.ts` in CI).

## 25 November 2026: task 11.20, every action of the role open to the assistant

- **The lists**: each role's list is every `@Requires` route the table gives it (517 for the Super Admin, 421 for the Academic Vice Principal, 100 for the Teacher), derived at start (`AssistantRoutes`); every route has a line in `ROUTE_LINES` (`access/assistant-routes.ts`, `assistant-change-routes.ts`, `assistant/lines/*.ts`) and a name in three languages under `assistant.actions`. The model finds actions with `find_actions` and gets at most 64 declarations per call.
- **The switches**: `/setup/assistant` (the Super Admin): every action of each role by area, saved when pressed and audited (`assistant_switch.change`); the heavy actions of `02` start off; the dispatcher checks the switch for every request; Confirm refuses a step switched off since.
- **The floor and the data**: secrets are marked for the model and stored nowhere; a confirmed step's secret is in Confirm's answer only, shown once. Personal data reaches the model as the six groups allow (all on).

Left out: exports, file uploads and downloads have no tool yet (11.22); the limits, Continue, tables, buttons and Undo (11.21); the helpers (11.23).

The next sessions must know:

- A new route with a permission is on the roles' lists at once: it needs a line (kind as `routeKindOf` decides, a description, a basis for a change), a name under `assistant.actions.<operationId>` in the three locale files, and `pnpm api:client`; `assistant-routes.test.ts` fails until then. A change whose words name a heavy action goes into `HEAVY_ROUTES` or `NOT_HEAVY` with its reason.
- A listed route whose answer holds a key that looks like a secret fails `assistant-routes.test.ts` until `isSecretKey` (`field-filter.ts`) removes it; a route that gives a password or a secret out is named in `SECRET_ROUTES` there.
- A test that scripts the model may call any switched-on action by name; a real model calls only what is declared (`find_actions`, the page's actions, those of earlier proposals).

## 25 November 2026: task 11.19, the assistant knows the platform

- **The map**: `apps/web/tooling/platform-map/` walks the web app with the TypeScript compiler (81 staff pages; 1,505 tabs, panels, buttons, fields and columns), takes labels in three languages from the locale files, roles from the permission table and the API calls of each page, and writes `apps/api/src/modules/assistant/platform-map.generated.ts` (`pnpm assistant:map`). Every node has an English description in `descriptions/`; `tooling/platform-map.test.ts` fails on a stale map, a node without a description or a description of no node.
- **The tools**: `find_in_platform`, `explain_place` and `link_place` (in place of `suggest_page`) for the three roles, reading only the map; they count as model calls, never as reads.
- **The place**: the panel sends the page, its path values and search values with each question; the engine keeps only what the map records for that page, filters free texts, and tells only the newest place as "where the person is now". Answers carry `links` drawn with the router's `Link`.

Left out: the API call of a control is found for 162 of 526 buttons (its `onClick` or form `onSubmit` followed through handlers, mutations and the `*-api.ts` functions); a save through `useRecordForm` and a call through a hook of another file are not followed, and the description says what the control does. A later task may name them in `CALLS` (`controls.ts`). The actions the assistant cannot take yet are 11.20's.

The next sessions must know:

- A new control fails `tooling/platform-map.test.ts` until it has a description in `tooling/platform-map/descriptions/<feature>.ts` and `pnpm assistant:map` has run. A label the walk cannot read goes into `UNREAD_LABELS` with its count and reason; a search key that is a plain text into `SEARCH_KINDS`.
- A list's filter keys and values are read from its `Filter` objects (`key`, `options`); a filter whose options the walk cannot read goes into `UNREAD_FILTERS` with its kind and reason, and `link_place` takes only those keys and values.
- A control's roles are its page's, narrowed by a `permits(...)` in the same component; a check the walk cannot see goes into `SHOWN_WITH` (`controls.ts`).
- The eval set has 256 cases; the 30 of the map are in `eval/how-cases.ts`.
- Never run `prettier --write` from a package folder over `*.generated.ts`: the root `.prettierignore` applies only from the root (`pnpm format`); the map and the tools file are compared as written.

## 24 November 2026: task 11.18, a red asterisk on every required field

- **The mark**: every field a form's schema needs shows a red asterisk after its label (`RequiredMark`, `--destructive` in both themes, hidden from screen readers) and `aria-required`; a group (`CheckboxGroupField`, `OrderedListField`, the new `RequiredGroup` for hand-drawn radios and ticks) says "Required field" through `aria-describedby`. Never the native `required`.
- **From the schema**: `useRecordForm`'s `bind(field).required` and `requiredOf` empty the field and ask the schema; what only a refine or the server needs is a `requiredWhen` map beside the schema in `packages/shared` (15 maps, each tied to its schema by `required-when*.test.ts`), with `known.today` from the current period, never the device's clock.
- **Checks**: `tooling/required-marks.test.ts` walks every control of the web app (from the schema, or named with its reason as not a form field); `test-setup.ts` fails any test that draws a form where emptying a field speaks of a path the form does not draw; the browser test `e2e/required-marks.spec.ts` (sign-in, three languages, light and dark).

Left out: nothing of the task.

The next sessions must know:

- A new form field takes `{...form.bind(name)}` or `required={requiredOf(...)}`; a hand-drawn group a save waits for is a `RequiredGroup`; a new control that is not a form field is named in `NOT_FORM_FIELDS` of the walk with its reason.
- A schema with a refine or a server check that makes a field required only in some states gets a `requiredWhen` map beside it, a case in `required-when*.test.ts` and a line in `MAPS` of the walk.
- A legend's words in a test are read with `wordsOf` (`src/testing/words.ts`): a required group's legend holds the hidden mark.

## 24 November 2026: task 11.17, no lesson score and no daily distribution

- **The journal** (grid, Excel and PDF, support view, legend) shows no lesson score ("Oʻrt / Ср. / Avg"); `packages/calc` lost `lessonScore` and its daily weights only, `Work` moved to `work.ts`, `CALC_VERSION` is 8 (`version.test.ts` pins it).
- **Subjects** have no daily distribution: the form, panel, list and its Excel, the import template and reader (an old template is refused `import_not_template`), `PUT /api/setup/subjects/:id/daily-weights` (removed), the publish check, the setup checklist, the assistant's lists, the demo school and the Monitoring branch.
- **Proof**: `testing/demo/quarter-results.test.ts` reads every quarter-1 result of the demo school, stores the old daily distributions and reads them again: the same; a quarter closed on version 7 compares on version 8 with no difference (`closing.test.ts`). The demo differs from run to run, so a pin of one run fails another (the report of #382).

Left out: nothing of the task. The rows of `subject_daily_weights` stay untouched and unread (no migration); dropping them is the owner's, if ever.

The next sessions must know:

- The audit action `subject_daily_weights.set` and its labels stay for the entries already in the log; nothing writes it.
- The demo seed is not reproducible: its teachers draw from one random source at the same time, and rows are ordered by new ids; a test of the demo compares within one run.

## 24 November 2026: an optional student contract (outside the loop, the owner's request)

- **Spec change** (`04`, Contract; Excel import): the contract is optional, a number may be left empty, and two students may share a number.
- **Migration 0182**: the unique index on the number is dropped; number and date may be empty; a number needs its date. No row changes.
- **API**: create, edit, return and import take no contract (`null`) and a contract with no number; a contract number is never "taken". The personal-data report and the merge preview skip the row of "no contract".
- **Web**: the student form and the return form send no contract when both fields are empty; the Contract tab shows "No contract" and "Without a number, of <date>" (three languages).

The next sessions must know:

- A student's newest `student_contracts` row with no date is "no contract"; read it with `contractOf` (`students.service.ts`). Answer 22 is replaced (`docs/decisions.md`).
- 0182 follows 0181 of task 11.16; the next migration takes 0183.

## 24 November 2026: task 11.16, the assistant's live answers and its page

- **A question is taken at once** (`POST /api/assistant/questions` answers 202 with the conversation); the answer is written after, in the API process (`assistant/assistant-work.ts`), within an answer window of 270 s from the question's stored moment: every write takes the person's lock and checks the window (`assistant.engine.ts` `write`). A second question of the person in any branch while one is answered: 409 `assistant_question_running` (0181, `assistant_question_running`).
- **Live progress** to the asking account's tabs through the notifications' socket (`assistant.progress`: question, read with its group, text pieces, reset, done); Gemini streams (`generateContentStream`). The listener now hears its payloads in order.
- **The page Assistant** (`/assistant`, menu of the three roles while the assistant is on), one chat with the panel (`assistant-chat.tsx`); two steps on a phone; "No answer came" for a cut-off question.

Left out: nothing of the task.

The next sessions must know:

- API tests ask through the kit's `ask` (waits for the work, reads the conversation again) or `send` + `settle`; `held(turn)` holds a fake model turn, `streamed` and `streamsThenFails` script text pieces; `noticeOf` reads the notice a question ended in.
- The local `sodiq_dev` applied a first body of 0181 (`>=`); the merged file compares `>`. Fresh databases and CI get the merged one; re-applying it locally waits for the owner (`.claude/rules/database.md`).

## 24 November 2026: task 11.15, the assistant on the live model

- **Calls of the model** (`assistant/model-caller.ts`): Frankfurt first; 429, 503, 504 or no answer in 30 s tried again after 2 s and 5 s; then once through the worldwide endpoint (`global`) unless the Super Admin switched the fallback off (`assistant_settings.fallback_on`, 0180, on by default). A 4xx is never retried nor sent on; a 500 or a network failure is "cannot reach". At most 16 calls and 240 s a question; the wait is injected (`ASSISTANT_WAIT`).
- **Every call stored** with its place (`assistant_model_calls.processed_in`) and billed at that place's price; one log line per refused call (code, status word, model, region). The panel tells "busy" (`assistant_model_busy`) from "cannot reach"; a failed question stays out of the next question's turns; answers show bold and list lines. Default model `gemini-3.5-flash`, new prices; the Settings show the fallback switch and the month's count.

Left out: nothing of the task. The live answer and the Assistant page are 11.16.

The next sessions must know:

- A test's `assistantScene` records each wait in `scene.waits` and moves the clock; `FakeModel.places` holds the place of each call; `refusedWith(code, status)`, `noAnswer()`, `networkFailure()` script failures.
- The owner runs `pnpm assistant:eval` once (`docs/deploy.md`, step 7); its result goes into `docs/decisions.md` or issue #42.

## 22 November 2026: task 11.14, the assistant for teachers

- **The Teacher's list** (`assistant-routes.ts` `TEACHER_READS`, `assistant-change-routes.ts` `TEACHER_CHANGES`, copy in `testing/assistant-route-list.ts`): 20 reads of own work (timetable, journals with the platform's results, students taught, rating, early warning, plans, windows, requests) and 6 proposals (a plan item created or saved, a lesson or rating-exam unlock, a plan edit request, the send of a prepared one). `assistant` view for the Teacher (owner's approval, stop-list item 5).
- **The base of an item save** is read by the server at the proposal (`serverBase` of the line, through the person's own plan read), never the model's; the route merges per field at Confirm; values equal to the item add no step.
- **`open_lesson_journal`**: the refusal of "mark everyone present" links the lesson's journal column (answer `lessons`), only when the person's own card and journal reads answer. The panel shows the link; texts in three languages. The test set: 12 Teacher intents (48 cases), the Teacher's changes scored by their proposal.

Left out:

- The browser test of a Teacher's proposal with the scripted model (as 11.13 left its own out). The Super Admin's change intents of the test set still score a page link (decision 8).

The next sessions must know:

- A line whose body field must come from the server, not the model, uses `serverBase` (the tool takes its `toolFields` instead, removed before the step is stored).
- A colleague of the same subject and grade reads a Teacher's plan and lesson card on the screen (`edge/lesson-plans`); the Teacher's assistant reads only the own: a read line with `ownJournal` is given only when the person's own read of the journal answers (`assistant/own-journal.ts`).

## 22 November 2026: task 11.13, the assistant: proposals and Confirm, and the Academic Vice Principal

- **Proposals**: the model's `propose_*` tools (the change lines of `access/assistant-change-routes.ts`) only draft steps (`assistant/proposals.ts`): the body checked against the route's schema with the never-fields and warning flags removed, the basis read (a fingerprint of a canonical form) or the route's own version, the preview or check run as the person, one record one step. Stored as one proposal per question (`0179`: `assistant_proposals`, `assistant_proposal_decisions`, `assistant_proposal_steps`), valid 15 minutes.
- **Confirm and Decline** (`POST /api/assistant/proposals/:id/confirm|decline`, `AssistantProposals`): the one decision first, then each step through its route on the server's own address with the step registered in `AssistantCalls`; the basis read and the check run again first (outdated otherwise); the first refusal stops the rest. The guard lets a marked change through only for the running step; the same-site check lets the process's secret through; `audit_log.assistant_step_id` and "via assistant" with the question on the Audit log page. The Academic Vice Principal's list is the Super Admin's narrowed by the table at start. The person's list keeps the branches and roles held now. Previews are tools too (they write nothing).

Left out:

- The Teacher (11.14). The test set's change intents still score a page link (11.14 extends the set). Not built here (report of #376): the browser test of a proposal with the scripted model, an API test of an exam whose check gains a warning before Confirm; the lesson of a group with no class is shown without its name.

The next sessions must know:

- A change opened to the assistant is a line of `assistant-change-routes.ts` with its basis (`own` with `outdatedCodes`, `read` of one record, or `create`), its preview and its `records`, and goes into `testing/assistant-route-list.ts`; a role derived by the table needs no line of its own.
- A route that requires a never-field cannot be listed (`requiredFieldsWithheld`); a warning flag stays out of a tool unless the line re-runs a check (`keepsFlags`).

## 21 November 2026: task 11.12, the assistant: the engine, reading, and the Super Admin

- **The module `assistant`** (API and web feature). The Super Admin, in the Super Admin role chosen in the role switcher, opens the chat panel from the top bar (full screen on a phone) and asks in Uzbek, Russian or English. The engine (`assistant.engine.ts`) gives the model the tools of the chosen role and runs each call as a GET through the platform's own route on the server's own address (`dispatcher.ts`), with the person's cookie, the tab's branch and the process's mark (`X-Assistant-Call`, `X-Assistant-Role`). It changes nothing in the school's data.
- **The guard** (`PermissionGuard`): a marked request is decided before every kind of declaration; the secret is compared in constant time; only a route on the chosen role's list passes (`assistant_route_closed` otherwise); the assignments are narrowed to that role, and `readerPostsOf` keeps to its post. `Access.assistantRole` marks the request.
- **The list fixed in code**: `ASSISTANT_ROUTES` (`modules/access/assistant-routes.ts`, 71 GET routes of a `view` for the Super Admin), an independent copy in `testing/assistant-route-list.ts`, `AssistantRoutes` checks it at start against `NEVER_THROUGH_ASSISTANT` (exports, journal data and corrections, absence reasons, exemptions, closing, recalculation, forced delete, accounts and access, parent slips, keys, appointments of Tutors and acting teachers, publish, withdraw, start year).
- **Tools**: `pnpm api:client` writes `src/modules/assistant/tools.generated.ts` from the OpenAPI document; the engine checks every argument against its parameter's schema before a URL is built.
- **The field filter** (`field-filter.ts`): the keys of the Contact, Identity and Financial groups and the diagnostic score (from the shared schemas), secrets and medical keys, at any depth; phone, JSHSHIR and document-number shapes in free texts and in the person's words only (review correction 1).
- **The model**: `GeminiModel` (Vertex AI, `europe-west3`, the only importer of `@google/genai` 2.32.0), `FakeModel` in the tests, `ScriptedModel` for the browser tests (`ASSISTANT_SCRIPTED_MODEL=1`, refused outside test and development).
- **Migration `0178`**: `assistant_settings` (school-wide), `assistant_conversations`, `assistant_messages`, `assistant_model_calls`, `assistant_conversation_restores` (branch filter, insert-only, no delete), and two `SECURITY DEFINER` counts for the limits.
- **Routes**: `GET /api/assistant/status`, `GET /api/assistant/conversations`, `GET /api/assistant/conversations/:id`, `POST /api/assistant/questions` (`assistant` view); `GET /api/assistant/all-conversations`, `GET /api/assistant/all-conversations/:id`, `POST /api/assistant/all-conversations/:id/restore` (`monitoring`); `GET`/`PUT /api/setup/school-settings/assistant` (`school_settings`). Audit `assistant_settings.change` and `assistant_conversation.restore`.
- **Screens**: the top-bar button and panel; the Assistant section of School setup → Settings; School setup → Assistant conversations (archived filter, Restore). Texts in three languages. Handbook: `01-signing-in-and-roles.md`, The assistant. `docs/deploy.md`: the owner's steps for the model.
- **The test set**: 80 instructions (`modules/assistant/eval/cases.ts`) against the demo school's setup; CI replays them with the fake model (`eval.test.ts`, about a minute); `pnpm assistant:eval` runs them against the real model and prints accuracy and cost per request (the owner only).

Left out:

- Proposals and Confirm, "via assistant" in the audit log, the Academic Vice Principal (11.13); the Teacher (11.14).
- The Super Admin's reads of accounts, keys, the audit log, the personal-data report, monitoring, the demo clock, relatives, parent accounts and the student Contact, Identity, Financial, diagnostic and history routes (decision 4, Look first): a later task may add them.
- The choice of the Gemini model: after the owner's `pnpm assistant:eval`, into `docs/decisions.md`.
- The owner's steps (stop-list item 1): the Google Cloud project, the key on Render, the lawyer's check.

The next sessions must know:

- A route opened to the assistant goes into `ASSISTANT_ROUTES` and the copy of `testing/assistant-route-list.ts`, then `pnpm api:client`; `AssistantRoutes` refuses a change route until 11.13 lifts the "reads only" fault.
- A decision a route reads from the database for the reader passes `access` to `readerPostsOf`, so the assistant's chosen role counts.
- The browser tests' API runs `ScriptedModel`; the API tests pass `assistantModel` and `listen: true` to `createTestApp` (`testing/assistant-kit.ts`).

## 21 November 2026: task 10.11, a person's notifications through an integration key

- Every notice names the roles it was sent for (`notifications.for_roles`, migration `0177`; a check holds the staff roles, an insert trigger refuses a new notice without; old rows stay `null`). `Notifications.send` takes `to: [{ accountId, for }]` at all 52 calls; `notice-roles.test.ts` walks them and holds the list.
- Lessons, journals and plans tell their holder as `teacher`, or by the class's Tutor post (`tutor`, `class_teacher`) for a subject of a Tutors department (`teachingRolesOf`, `notice-roles.ts`); a substitute as `teacher`; deciders by their tier post (`firstTierHolders`); leaders by their role.
- `GET /api/notifications`, `POST /api/notifications/read-all` and `/:id/read` are open to keys (`KEY_OWN_NOTICE_ROUTES`, `@CurrentReader()`): only notices sent for Teacher, Head Teacher or Senior Head Teacher; any other is not listed or counted, 404 to mark, left unread. "Mark all" through a key tells the tabs by ids and a `state`.

Left out: the live connection stays closed to keys; there is no notification settings route yet (the own-account refusal is tested on sessions and language).

The next sessions must know:

- A new call of `notifications.send` names the post that chose each person and is added to `SITES` of `notice-roles.test.ts`.
- A notice about a lesson passes `holderStaffId` to `teachingRolesOf` when the person may be a substitute.

## 21 November 2026: the integration guide, complete and kept up to date (owner, in chat; not a task of the build plan)

- `docs/integration-guide.md` is now the one file for the developers of a department platform: the address (`https://app.sodiqschool.uz`), the rules of a key, how the journal grid is laid out, the attendance marks, every refusal, seven worked examples, and every operation open to keys with its parameters, request body and answer.
- The operations (section 10) are written from `openapi.generated.json` between the markers `<!-- generated by pnpm api:client: start/end -->` by `pnpm api:client` (`apps/api/src/openapi/integration-guide.ts`, called by `cli.ts`). The text above the markers is written by hand.
- `integration-guide.test.ts` fails when the guide is not what `pnpm api:client` writes, and when an operation open to keys has no line in `KEY_OPERATION_TEXTS`: a task that opens a route to keys writes its line there and runs `pnpm api:client`.

## 21 November 2026: task 10.10, integration keys: requests made through a key

- **Key requests** (`X-Integration-Key`, `X-Acting-Staff-Id`, `X-Branch-Id`): `SessionGuard` decides a request with the key header before anything else, the public routes included, and never reads its cookie. It checks HTTPS behind the proxy, then the key (unknown, revoked, ended: 401), counts it against 300 requests a minute in one update on the key row (with `last_used_at`, before the route; 429 with `Retry-After`), checks the route mark, and finds the person (on the key, active, not locked, not left), with only their Teacher, Head Teacher and Senior Head Teacher assignments. `PermissionGuard` decides role, branch and scope from those exactly as for a session (`Access.integrationKeyId` marks the request).
- **The routes open to keys**: `@OpenToKeys()` on 94 routes (journal, unlocks, plans, plan requests and windows, master plans, timetable views, rating, early warning, the reports of these roles), `KEY_ROUTES` in `apps/api/src/testing/key-route-list.ts`, held exact by `key-routes.test.ts`, which also calls every other route with a valid key. `KeyRoutesCheck` stops the app at start for a mark on an export, a never-list area (`students`, `student_*`, `group_transfers`, `classes`, `groups`, `accounts`, `account_access`), a public, portal, own-account or sign-in step route.
- **`GET /api/integration/people`** (`@KeyOnly()`): the key's people with staff ID, name, usable, branches; every session 403 `integration_key_required`.
- **Tutor work** (subjects of the Tutors department): refused through a key on a lesson, journal, plan item, plan file, unlock or plan request (`key-tutor-work.ts`), and left out of the Journals list.
- **Audit**: migration `0176` adds `integration_key_id` to `audit_log` and `audit_log_school` (no foreign key) and the minute counter to `integration_keys`. `Audit.record` names the key from the request context (`http/request-context.ts`, `AsyncLocalStorage`). The Audit log page, the personal-data report and the cell, rating and comment histories show "via <key name>" (`viaKey`), read for history lines from the audit entry of their transaction.
- **Same-site**: a request carrying the key header passes it (`carriesIntegrationKey`, one helper with the guard). No CORS is answered (a test).
- Docs: `docs/integration-guide.md`; handbook `01-signing-in-and-roles.md`; the permission checklist's "Routes open to integration keys".
- Tests: API `integration-key-requests.test.ts` (18), `key-routes.test.ts` (8, with a walk of every open route against a Teacher's session and another branch), `integration-key-requests.database.test.ts`, `key-tutor-work.test.ts`, the route harness and lists; web `audit-page.test.tsx`, `attendance-entry.test.tsx`.

Left out:

- **The person's notifications** (build plan 10.10 names them): closed to keys, decision 5 of the plan, Look first. A notice is sent to an account and does not say for which role. Proposed build-plan wording for a later task: "the person's notifications, once each notice names the role it was sent for".
- Undo, exemptions, the class, group, student and search lists, Head Teacher lists and announcements stay closed (decision 1).
- Tutor work in lists read through a key: the Journals list, the reminders, the plans list and the unlock and plan request lists leave it out (`withoutTutorWorkForKey`). The teacher's timetable view and `lessons-today` keep it: their scope is the branch timetable and journal discipline (code round 1). `decide-event` is checked by the ids of its body, not the requests an event selects.

The next sessions must know:

- A route opened to keys later gets `@OpenToKeys()` and a line in `KEY_ROUTES`; a route that reads `CurrentSession` cannot be opened (it throws on a key request).
- `Access.integrationKeyId` is set only for a key request; a list that holds Tutor work for a Teacher who is also a Tutor leaves it out with `tutorSubjectIds`.

## 21 November 2026: task 10.9, integration keys: the keys and the Super Admin page

- **Integration keys** (School setup → Integration keys, the Super Admin alone, area `integration_keys`): the list (name, people, end date, last use, state), create with the secret shown once and a copy button, the people and the end date changed in the side panel, Revoke (final). Migration `0175`: `integration_keys` and `integration_key_people`, school-wide; only the SHA-256 of the secret is stored; a revoked key is guarded by a trigger.
- A person is put on a key only while active, with an account not locked, holding a current Teacher, Head Teacher or Senior Head Teacher assignment; one who later loses that stays on the key, marked. End date: today to one year ahead in Asia/Tashkent (28 February after a 29 February).
- Audit: `integration_key.create`, `.people_changed`, `.end_date_changed`, `.revoke` (group "Integration keys"). Handbook: `01-signing-in-and-roles.md`, Integration keys.

Left out:

- Requests made with a key (the guard, the routes open to keys, the limit per minute, `last_used_at`, "via <key name>", the integration guide): task 10.10.

The next sessions must know:

- `integrationKeySecretHash` and `INTEGRATION_KEY_ROLES` are what 10.10 uses to find a key and to count the assignments; `last_used_at` is the one column of a revoked key the application may still write.
- The key routes run with every branch in their transaction: `staff` is filtered by membership.

## 20 November 2026: simpler plans and journal

Not a task of the build plan: the owner's request "a lot of the things are overcomplicated" (decisions in `docs/decisions.md`; handbook `06-journal.md`, "Not graded" and "Editing a lesson"; `07-lesson-plans.md`, "Switching plan windows off").

- **Plan windows switch**: Setup → Settings → Lesson plan windows, per branch (migration `0174`, on by default). Off: every plan write passes the gate, no "overdue" or "window not opened", no request asked or prepared, no window reminders; the plan page says "off", the windows page says so with a link to Settings. Stored windows and requests are kept.
- **One lesson editor** in the journal (`lesson-editor.tsx`): topic, classworks and their totals, homework checked today and its totals, homework given today, add, rename and delete, the plan's objectives and materials read only. Opened from the lesson's **Lesson card** button, a work's **…** (its total focused) and **Edit lesson** in lesson mode. The lesson card, the works dialog, the work dialog and the buttons "not held", "not checked", "check at the next lesson", "topic not delivered", "not given" are gone. New route `PUT /api/journal/lessons/:lessonId/topic`; the journal's add, rename and remove take any lesson the reader may enter. A work with numbers is deleted as "not held" underneath, after a question that names the count.
- **"-" is "not graded"**, typed in a cell (or the "-" button in lesson mode); the bulk button is gone. The save of numbers takes `notGraded: true`.
- **Attendance marks above the grid**, in full screen too; **C** on an attendance cell opens its comment and the lesson note, on a work's cell only its own; a new comment is "visible to parents".
- Tests: API `settings.test.ts` (the switch, refusals), `plan-requests.test.ts` (writes before and after the window with the switch off, no flag, no prepared request, back as stored), `closing.test.ts` (no window reminder off), `journal-works.test.ts` ("-" per cell, adds at an item with a topic, rename and remove after the topic, the topic route with its refusals and audit), `scope-refusals.test.ts` and the route lists; web `works-entry.test.tsx` (the editor), `lesson-card.test.tsx` (its read side), `lesson-mode.test.tsx` ("-" typed and the button), `settings-page.test.tsx`, `plans-page.test.tsx`; browser `journal.spec.ts`, `lesson-card-plan.spec.ts`, `lesson-status.spec.ts`, `plans-in-journal.spec.ts`.

Left out:

- The spec still describes windows, requests and the removed buttons: the `/spec-change` wording is in the pull request, for the owner.
- A work deleted with numbers stays listed in its plan row (as a work "not held"); the plan page could hide it later if the owner wants.
- The routes of "not held", "carry", "topic not delivered", "not given" and the bulk "not graded" stay (stored marks are read as before); remove them once the spec changes, if the owner wants.

The next sessions must know:

- `storedWindowOf` and `storedWindowsOf` answer an "off" window when the branch switched windows off; a reader that must show what is stored uses `storedWindowAsKept`.
- The journal's topic, add, rename and remove do not pass the plan gate: the journal's edit period decides them.

## 20 November 2026: today's lesson in the journal, short headers, the journal and the teaching home on a phone

Not a task of the build plan: the owner's four findings on the test site (decisions in `docs/decisions.md`; handbook `06-journal.md`, "Today's lesson and the short headers" and "The journal on a phone"). Web only.

- **Today in the grid**: the orange header "Today, …" and the column in `--today`; before, nothing told it apart.
- **Attendance-only lessons**: a short header "Mon, 16.11" over "lesson 3" with the status as an icon; the whole text in the tooltip and for a screen reader.
- **Lesson mode (phone)**: no sideways scroll; one column at a time (attendance, each classwork, each homework) with "Next: …"; arrows to the lessons before and after; large number fields that are never switched off while another number saves (the cause of "impossible to write the number"), Enter going on to the next student, one save per entry, a refused number kept and marked; attendance buttons and number fields wait only for their own student, until the journal is read again after the save; "keep or clear" questions of marks saved together are asked in turn. The selectors fold under one line on a phone.
- **Teaching home (phone)**: today's lessons as cards with a full-width journal button, the week as a list by day.
- Tests: `lesson-mode.test.tsx` (one column at a time, Enter, a refused number, a number on its way and the next field free, a field kept with its work, the total under an unlock, the arrows, Today), `attendance-entry.test.tsx` (a save in flight, the wait until the read after it, two keep-or-clear questions in turn, "All present"), `journal-page.test.tsx` (the short header, today's lesson, the folded selectors), `teaching-home.test.tsx` (cards and the week list at 390 px); browser: the end of `journal.spec.ts` at 390 px (no sideways scroll on the journal and the home).

The next sessions must know:

- A new column of a lesson in the grid takes `todayFill` in its `cellClass`, or today's column has a gap.
- Lesson mode keeps the chosen column and lesson in its own state; another `date` in the address starts it again (`key`).

## 20 November 2026: System status reads Sentry's whole period and only the school's Grafana rules

Not a task of the build plan: two faults of #363 the owner found on production (pull request #364; decisions in `docs/decisions.md`).

- **Sentry**: `statsPeriod` is the chosen period, so 7 and 14 days list the errors of the whole period (before, only the last 24 hours). Tests: the parameter and the query on 24 hours, 7 and 14 days; on 14 days an error of 4 days before is listed and not counted as attention.
- **Grafana**: only the 20 rules of `ALERT_RULES` are read, in the rows, the history and the instances still firing; `asserts_up` of Grafana's Asserts app is gone from the page and from the attention count. The answer has `schoolRules` (`found`, `of`), and the panel says "Grafana has only N of the school's 20 rules" when one is missing. Tests: `asserts_up` firing (with an instance and history lines) is in no row, line or count; a rule imported twice is found once; the web line.

The next sessions must know:

- After the deploy: System status shows Grafana's 20 rules and no `asserts_up`; 14 days lists Sentry's issues of the last 14 days.
- A rule added to Grafana by hand is not on the page; add it to `alert-rules.ts`.

## 20 November 2026: the System status page's history, and its card on the Super Admin's home

Not a task of the build plan: the owner asked, after #361, for what happened and recovered (the alert emails' content) on the page, over 24 hours, 7 or 14 days, and a home page section (pull request #363; decisions in `docs/decisions.md`).

- **Period switch** on System status (`?period=7d`, `?period=14d`; 24 hours by default): `GET /api/system-status/providers?period=…` (a `strictObject`; another period or field is 400) answers each provider's `history`: UptimeRobot's down periods (from `logs=1`, filtered in code), the Grafana alerts that fired and resolved (`/api/v1/rules/history`, a second call in parallel, paired by rule and instance labels, each with its branch), and Sentry's errors of the period. A history in another shape is "could not be read" and the current rows still show. The ratio of UptimeRobot is the period's.
- **Attention stays "now"**, shared by the page and the card (`attentionOf` in `status-history.ts`).
- **Home card** for the Super Admin (`system-status-card.tsx`, above the branch summary): attention now, the last 24 hours ("2 down periods, 1 alert fired, 1 error", or "… not read"), the new feedback, links to both pages. The Principal neither sees it nor calls the routes.
- Tests: `status-providers.test.ts` (the period's parameters, down periods in and across the period's start, logs missing or of another shape, firings paired per instance, a reason after a state, the history call failing in five ways, the cut list, Sentry's attention on 7 days, the cache per period), `system-status.test.ts` (the query), `system-status-page.test.tsx` (the switch in the address, the lists with branch names, an unreadable history, the summary on two periods, the card, the Principal without calls), browser: `setup.spec.ts` (7 days, the Super Admin's home).

The next sessions must know:

- The providers' answers were read in their code (the comments on #363), not checked against a live answer: check each panel's history once with the keys after the deploy.

## 19 November 2026: the demo data works on any day of the year

Not a task of the build plan: the owner found, preparing the teachers' tutorial, that a demo run on 19 November 2026 opened no plan window (its fixed end, 7 November, was past: `plan_window_dates`, while the summary still said "open until 7 November") and left no locked lesson with an unlock request (the day ten days back was a Sunday). Only the demo seed changed; no application code.

- `apps/api/src/testing/demo/dates.ts` picks the dates from the day of the run: `lockedDayOf` (the last school day of quarter 1, the only quarter the seed plans, whose lock moment with the default 7 edit days is before yesterday afternoon), `planWindowOf` (the quarter of today, or the next one in quarter 1 or a break, from today for 14 days, never past the quarter's end; opened with the confirmation, since quarter lessons may have been held without a plan), `schoolDayOnOrBefore` (the day one teacher forgets, now never a day of a break).
- The run's summary says what it did: the window's quarter and dates per branch or why it was not opened, and the date of the locked lesson or why there is none.
- Tests: `dates.test.ts` (the run of 19 November, a Sunday, the day off, a young year, a quarter's end, and every day the seed accepts).

## 19 November 2026: the Super Admin's Feedback reports and System status pages

Not a task of the build plan: the owner asked for a page with the feedback people send and a status page with the health of the app in one place, "too many emails in my inbox so I might miss alerts" (19 November 2026; pull request #361, decisions in `docs/decisions.md`). The owner approved the area `monitoring` (Super Admin alone) in the session.

- **Feedback reports** (Setup → Feedback reports, `/feedback-reports`): every new report and the newest 1,000 handled ones, newest first, with the sender (staff name through `audit_names`, "No name" without a record), roles, page, sent, state; filters by state and role. The side panel shows the text, the app version and who handled it, and marks it handled or new again (`POST`/`DELETE /api/feedback-reports/:id/handled`), audited in the school-wide log (`feedback.handled`, `feedback.reopened`, never the text). Migration `0173`: `handled_at`, `handled_by`, both or neither; `sodiq_app` may update those two columns only.
- **System status** (Setup → System status, `/system-status`): `GET /api/system-status` answers the own checks at once (background jobs from the last completed `monitoring.counts` run, failed jobs of the last hour, new feedback, and per branch the nightly check, the daily work, failed exports and refused saves), with the limits of the alert rules, the hidden Monitoring branch left out. `GET /api/system-status/providers` reads UptimeRobot, Grafana's alert rules and Sentry's issues of 24 hours on the server with read-only keys (5 s each, kept 60 s); without its key a panel says "Not connected". Refresh reads both again; nothing on a timer.
- Configuration on `sodiq-api` only (`render.production.yaml`): `STATUS_UPTIMEROBOT_KEY`, `STATUS_GRAFANA_URL` + `STATUS_GRAFANA_TOKEN`, `STATUS_SENTRY_TOKEN` with `SENTRY_ORG` (+ `STATUS_SENTRY_URL` for an EU organisation).
- Tests: `feedback.database.test.ts` (column privileges from the catalog, the pair check), `feedback-list.test.ts`, `system-status.test.ts` (limits at exactly 10 minutes and 26 hours and 1 ms after), `status-providers.test.ts` (fake network: connected, not connected, unreachable on 500, refusal, other shape, timeout, no key in answers or logs, the cache), `config.test.ts`, `render-blueprint.test.ts`, the route harness and lists; web: `feedback-reports-page.test.tsx`, `system-status-page.test.tsx`, `feedback-index.test.ts`, the Setup links; browser: both pages in the Super Admin test of `setup.spec.ts`, one report seeded.

Left out:

- The live provider panels wait for the owner's three read-only keys (`docs/monitoring.md`, step 11; stop-list item 1).
- A home tile or banner for the Super Admin when a check needs attention, a reply to a sender, an export of the reports: later, if the owner asks.

The next sessions must know:

- The page and the alert rules share their limits (`DAILY_LATE_MS`, `WORKER_SILENT_MS` in `packages/shared/src/system-status.ts`; `alert-rules.ts` reads `DAILY_LATE_MS`). Change a limit in one place.
- The provider answers' shapes were written without network access to the providers' documentation; the parsers refuse any other shape and the panel then says "Could not read …". Check each panel once the owner sets its key.

## 19 November 2026: the digest names the kind of every score

The owner asked for the kind in the parents' digest too, as in the portal (19 November 2026; the review of pull request #359 noted it).

- A score of a work with its own title reads "Sinf ishi · 10-mashq" / "Uy vazifasi · 10-mashq" in the grades list (`DIGEST_TEXTS.kindTitle` in `packages/shared/src/digest.ts`, the digest's own words in the three languages); a work without a title stays "Sinf ishi 2"; the rating exam is unchanged. The title is escaped like every value.
- Tests: `digest-message.test.ts` (both kinds in uz, ru and en, a work without a title, an escaped title), `digest.database.test.ts` ("Sinf ishi · Fractions quiz" in the Uzbek digest).

## 19 November 2026: every score in the portal names its kind

Not a task of the build plan: the owner asked whether a parent can tell classwork from homework when a work's title is only "10-mashq" (19 November 2026). Before, a work with a title showed the title alone.

- `workTitle` (`portal-today-page.tsx`) puts the kind before a title: "Sinf ishi · 10-mashq", "Uy vazifasi · 10-mashq" (`portal.grades.kinds`, `portal.grades.kindTitle`); a work without a title stays "2-sinf ishi". It is the one name of a score on the daily view, in an opened subject and in Today's latest scores. The kind is the server's.
- Tests: `portal-work-title.test.ts` (both kinds in the three languages, a title with `&` and `<`, a work without a title); the grades tests and `portal.spec.ts` read "Classwork · …".

## 19 November 2026: the portal's Grades page in a daily and a quarter view

Not a task of the build plan: the owner noticed the Grades page was really the quarter's results, and a parent had to open each subject to see the week's marks (19 November 2026). Agreed: one Baholar tab with two views; the homework page stays as it is.

- **Kunlik** (daily, the first view): every classwork and homework score of the quarter chosen, by its lesson date, the newest day first; each with its subject, the work's name, the score with its percent and the comment visible to parents. The scores are the server's; the page only orders them.
- **Choraklik** (quarter): the subject rows of before.
- The view is in the address (`?view=quarter`; the daily view has none), kept when another quarter is chosen; both views read the one grades answer. `portalGradesSearch` in `portal-search.ts`.
- No spec change: `10`, Grades already puts "each score" and the quarter results on one page. No server change.
- Tests: `portal-grades-pages.test.tsx` (the daily view first, newest day first, one read for both views, the view kept with the quarter, no score yet); `portal.spec.ts` reads the score in the daily view and then the quarter view.

## 19 November 2026: the portal's grade rows say what their numbers are

Not a task of the build plan: the owner asked what "0 2" on a Grades row meant (19 November 2026, the test environment in Telegram). The two bare numbers were the result and the grade.

- A row now shows the result out of 100 ("87/100") and the grade in words as its status label ("Baho 5"; `portal.grades.gradeLabel`, visible, not only to a screen reader). The year result in an opened row uses the same label.
- A result counted from attendance alone (the flag `attendance_only`) says so on the row's second line ("faqat davomat boʻyicha"), so a low result from attendance alone is read as such. "Provisional" is not repeated on each row: the line above the list says it while the quarter is open.
- Long subject names wrap instead of being cut ("Tasviriy san'at").
- Nothing is calculated: the number, the grade and the flag are the server's. Tests: `portal-grades-pages.test.tsx` (the row's words, the attendance-only line, none on a closed quarter).

## 19 November 2026: the parent portal redesigned for the phone

Not a task of the build plan: the owner found the portal "quite bad and basic" and asked for a professional, simple one with the best UI and UX (19 November 2026). No route, schema, migration or permission changed; one field was added to an answer (`savedAt` of a portal score, below).

- **Frame** (`portal-shell.tsx`): a white top bar with the child (round avatar with initials, name, class); with two or more children it is a menu that keeps the page open. Below 640 px a navy tab bar (Today, Timetable, Homework, Grades, More: Attendance, Rating, Announcements, Account); from 640 px the navy menu at the left, as the staff app. The six buttons of the old header are gone.
- **Today** (new first page, `/portal/$studentId/today`): today's lessons with the child's mark on each one marked, or the next school day of the week when today has none; the homework still to hand in, nearest first; the five newest scores. Each section links to its full page. `/portal` opens it for the child last opened in the tab (`sodiq.portalChild` in session storage), else the first.
- Review of pull request #356, both remarks fixed in it: Today's homework reads the week before too, so a homework given on Friday for Monday is on Monday's page; and "latest scores" are the last saved first. A portal score carries `savedAt`, the cell's `changed_at`, read by `scoresSaved` in `portal-grades.service.ts` (the staff results reader is unchanged; `null` for a cell the row filter does not show in the child's present branch). API test: a score of the 12th saved again on the 26th carries the 26th.
- **Timetable**: a compact week bar (the week's days, previous and next week as icon buttons, "This week" when another week is open) and a row of day buttons; one day open at a time, today by default, kept in the address (`?date=`). The week is read by its Monday (`weekOf`), so choosing another day of the week reads nothing new.
- **Grades**: one row per subject with its result and the grade as a status label (`GRADE_TINT`, moved to `components/grade-tint.ts` so the portal does not load the journal's grid); a row opens the figures, the staff page's labels, the year result, the rating exam and the scores.
- **Attendance**: the week's count of each mark (present, late, absent always; the others when the week has them: a count of the rows shown, nothing calculated), then the days.
- **Homework**: the newest day first; the due date with its icon ("Due today" in weight); files as buttons.
- **Account**: inside the portal's frame, each part in a panel; the digest frequency is a list of three choices (the select cut the longest one); password and sign-out under "Sign-in and security". The page is drawn even when the list of children fails.
- Texts in the three languages: the tabs, the Today page, short weekdays, "Due …" ("Topshirish: …", "Сдать: …"), the week count with Russian plural forms. Removed: `portal.child`, `portal.childWithClass`, `portal.week`, `parent.portal`; `portal.today` (the word) is `portal.todayWord`.
- Tests: `portal-pages.test.tsx` (frame, Today, day view, child menu, tab bar and More), `portal-grades-pages.test.tsx` (rows that open, the week count), the account and digest tests; browser tests `portal.spec.ts`, `parent-slips.spec.ts` and `announcements.spec.ts` use `openPortalPage`, `openPortalAccount` and `portalChild` of `e2e/steps.ts`.

## 18 November 2026: the parents' digest laid out for reading

Not a task of the build plan: the owner found the digest message hard to read (screenshot, 18 November 2026). The content is unchanged (`10`, What it holds); only its layout and wording.

- The message is sent as Telegram HTML (`parse_mode: HTML`, digest only; announcements and the move notice stay plain text). Each section heading is bold, sections are parted by a blank line, the child's name is bold with the class beside it, and a score is bold. Every value a person typed (a name, a class, a comment) is escaped (`escapeHtml`).
- No school name (owner, 18 November 2026: the message comes from the school's own bot). The first line is the digest and its date in bold ("Xabarnoma, 17-noyabr"); the second says what it covers: "since the previous digest", or "since Telegram was connected" for the first one, so a lesson of an earlier date listed because it was entered late reads as such.
- One sign before each section heading, the same in every language (`SECTION_SIGNS`: 📅 attendance, 📝 grades, 💬 comments; owner, 18 November 2026: "a couple of emoji if necessary"). No other emoji.
- The attendance summary sits under the "Attendance" heading with its absences and late arrivals below it, so there is no separate "Absences and late arrivals" heading. Each list line starts with the date ("• 10-noy, Geografiya — kelmagan"), in the order the list is sorted.
- Comments of the same lesson (date and subject) are grouped under one line, each on its own line in italics; a teacher's line breaks become one space.
- The summary says one lesson in the singular ("Darsga keldi, lekin kechikdi", not "barcha 1 ta darsga"); Russian counts take their plural form (`ruPlural`); Russian statuses are neutral nouns ("отсутствие", "опоздание") in place of "отсутствовал(а)".
- With two or more children, a thin rule stands above every child's name after the first.
- The split at 4096 characters (`splitDigest`, decision 13 of task 11.5) works on the children's parts, not on the text: whole parts first; a part that does not fit one message is cut between its sections, then at line ends, and every message of it opens with the child's name (a section cut at a line end repeats its heading). No message opens with the rule, closes on a name or a heading alone, or cuts a tag or an entity (a line over the limit loses its italics). Found by the review of pull request #355: a name could close one message and its sections open the next.
- Tests: `digest-message.test.ts` (layout, plurals, escaping, the rule; splitting checked at many limits, each line read below its own child's name); `digest.database.test.ts` reads list lines by `listed(date, value)` and checks `parse_mode`.

## 18 November 2026: design review step 2, a record's actions in its side panel's header

Not a task of the build plan: the last building block of step 2 (owner, 17 November 2026; the look approved from screenshots of the student record on 18 November).

- `PanelActions` draws into the header of its `SidePanel`, under the title: the primary action, at most two secondary ones, and the rest and every danger action in a "More actions" menu (`list.moreActions`), the danger ones last. No panel changed its code. A part the menu cannot hold (not a `Button` with an action) stays in the header. Outside a side panel the actions stay where the page draws them.
- After a form opened from "More" closes, the focus goes back to "More" (`data-holds`, `usePanelEditing`).
- `RecordForm`'s Save and Cancel sit in a footer pinned to the bottom of the window; what the browser scrolls into view, a field reached with Tab among them, stops above it (`scroll-padding-bottom`, WCAG 2.2, 2.4.11).
- Found by the browser tests: Escape in the open menu also closed the panel; `SidePanel` now leaves an Escape in a menu to the menu.
- Tests: the side-panel tests of 20 screens read the actions in the header and in "More" (`testing/panel.ts`: `panelAction`, `allActionNames`, `moreActionNames`, `actionsInHeader`; browser tests `panelAction`, `allPanelActions` in `e2e/steps.ts`); `pages.spec.ts` checks every panel has its actions in its header.
- Left: `timetable-absence-substitution.spec.ts` failed once in a local run of all panel browser tests in one worker (the draft had a reason it could not be published, left by an earlier test); it passes alone and touches no panel.

## 18 November 2026: design review step 2, the journal's title and its labels in each language

Not a task of the build plan: the code of the owner's spec change of 18 November (pull request #350), the first pull request of step 2 of the design review.

- The journal is titled by its class or group and subject ("5 Oxford · Ingliz tili"); "Sinf jurnali" names the page in the breadcrumbs (`PageHeader` takes `current`). The breadcrumb links match exactly, so the page above is no longer a second "current page" for a screen reader.
- The short labels of the grid and of the exported journal follow the language (`07`, Layout table): Dav / Пос / Att, SI / Кл/р / CW, UV / Д/з / HW, Oʻrt / Ср. / Avg, "Soni 30" / "из 30" / "of 30". The key `journal.grid.soni` became `total` and `totalUnset`.
- The attendance column is 76 px (92 with "copy"), from 64 (80): "Dav" and "Пос" were cut beside the column menu, measured at 1366 × 768.
- Handbook: a section "The title and the column labels".

## 18 November 2026: task 5.19, a plan window may open from the branch's first timetable version

- **Built**: `coverOf` of `plan-windows.service.ts` (the open route and the windows list): a quarter is published when it has a school day on or after the earliest published version start of the year (`firstPublishedStartOf`, `plan-read.ts`); the list answers `coveredFrom` when the cover starts after the quarter's first school day, and the windows page shows "Timetable from" with it (three languages).
- The plans read their owner on `planDateOf` (the later of the reference date and that start) in every plan reader and writer, so a window opened before the first version starts has owners who are told and can write. The results keep `referenceDateOf`. No migration, no permission change.
- Fixes the production refusal `plan_window_unpublished` of Labzak's quarter 2 (first timetable from 18 November).
- **Left out**: nothing of the plan.

The next sessions must know:

- The spec text came with pull request #348 (merged 18 November). The fix reaches production only with the owner's deploy.
- The owner accepted the plan's owner before the first version starts (pull request #349, 18 November 2026). The permission reviewer had read this as stop-list item 5.

## 17 November 2026: step 1 of the design review, small fixes

Not a task of the build plan: asked for by the owner on 17 November 2026 ("go ahead with step 1"). Each fix is its own pull request from a `claude/` branch, merged by the owner; the decisions are in `docs/decisions.md`, "17 November 2026: the design review".

| Pull request | Fix |
| --- | --- |
| #330 | The Tutor's lessons today name the group, teacher and room ("Ingliz tili" three times before). |
| #331 | Bug: "based on n of N lessons" had its numbers the wrong way round on the support page and in the exported journal (PDF, Excel). |
| #332 | Dialog footers wrap, so the lesson card's Close is visible; the card writes its date once. |
| #333 | The top bar's role switch shows the role alone; branch, year and quarter are never cut from 1024 px. |
| #334 | Ctrl+K matches a page by the start of a word ("Ali" no longer opens "Dars jadvali"); the active line stays in sight. |
| #335 | Escape in a field of a side panel leaves the field; a second Escape closes the panel. |
| #336 | Three wide dialogs are wide on a laptop; two get a Close button (`app.close`). |
| #337 | The journal's cells of lessons still to come are empty, without the closed sign. |
| #338 | Wording: a carried homework is "koʻchirilgan"; both roles named in the "present earlier" hint; two buttons named by their action. |
| #339 | Bug: the demo time is written in the branch's time zone for every role (the period's answer names it). |

The next sessions must know:

- **Look first, spec text:** `07`, line 12 prescribes the journal header "Sinf jurnali"; the review proposes the class and subject as the page title. Proposed `/spec-change` wording: "Header, in this order: Class · Subject as the page title, then Quarter · Month, then 'Teacher: name'; 'Sinf jurnali' in the breadcrumbs."
- **Approved, waiting for a `/spec-change`:** per-language journal labels in place of "CW", "HW", "A", "AVG", "Soni" (`07`, Lessons row).
- **Step 2** (building blocks, with the four rules the owner approved) and **step 3** (the five main screens as clickable mockups first) are described on the review page; nothing of them is built yet.
- The Uzbek wording of #332 and #338 should be checked by a native speaker.

## 18 November 2026: task 5.18, the timetable import pairs a one-sex half with its partner

- **Built**: `importedBlocks` (`packages/timetable-rules/src/pattern-import.ts`) groups a slot in three passes decided by the rows present: whole blocks, except a one-row one-sex mixed half (`oneSexHalf`) whose partner is in the slot; then the pairings, in row-id order; then any one-sex half left over, whole, so that the engine names the clash. A slot of boys PE beside girls Gymnastics (or girls PE beside boys Taekwondo) now imports as one block, as the grid builds it.
- The sex of a group reaches the pattern facts (`PatternUnitData.sex`, optional; `pattern-facts.ts`; `patternFactsDataSchema`, web client regenerated). No migration.
- Fixes the production refusal of 112 of 798 rows of the Labzak timetable file.
- **Left out**: nothing of the plan. A one-sex block of two or more rows (two boys' groups of one subject) is still taken whole: a pairing holds two rows (`pairingOf`), so the grid cannot build that slot either.

The next sessions must know:

- The fix reaches production only with the owner's deploy.

## 17 November 2026: task 5.17, a version may start today in a branch with no lesson today

- **Built**: a publish may start today when the branch has no lesson dated today (cancelled ones included), no published version starting today, and its first lesson slot of today has not begun by the branch clock (`sameDayOpen`, `startChoices(today, year, todayOpen)` in `packages/timetable-rules`; `same-day.ts` in the timetable module), read again under the publish lock at saving. A version from today cannot be withdrawn.
- Availability may start today also while an entry is in force today, when the person has no lesson dated today in the branch (teacher, substitute, or replaced by an open substitution) and the first lesson has not begun. The availability service reads today from the transaction moment now.
- A keep choice for a shortened day may be made for today on an open day; "up to date" compares against the earliest start of the same rule. Vacancy fills, template and calendar changes keep tomorrow at the earliest. No migration.
- The spec text is in pull request #346, for the owner to merge.
- **Left out**: nothing of the plan. A vacancy fill from today is refused by its route (`fill_start`) before the publish code; the `fill` flag of `publishLocked` keeps tomorrow for a fill by its own rule as a second guard, and no route reaches it.

The next sessions must know:

- Tests that assumed an empty branch's today is closed now see it open on the kit's Saturday (no lesson slot); they use yesterday for "before the earliest" and `publish.test.ts`, "a start today (task 5.17)", for the closed cases.

## 17 November 2026: task 5.16, a slot of one-sex mixed halves counts once

- **Built**: `classWeekLessons` (`packages/timetable-rules/src/totals.ts`) counts the one-sex mixed halves of each split (a class, or a pair of classes) by the larger of the boys' and the girls' lessons and of the lessons one teacher has there, so a sport slot counts once; every other row as before. `totalsOf` passes the mixed mark and the groups' sex; the load page, readiness step 2 and publish agree. No migration.
- Fixes the production refusal of Labzak grades 1 to 4 (42 lessons for 40 slots; really 40).
- **Left out**: nothing.

The next sessions must know:

- Mixed halves for everyone still count per subject, and a group outside a split linked to its rows counts beside the split (an over-count by intent, `totals.test.ts`); a future change of either is a reading of `06` step 2 and needs the students of the groups.
- The fix reaches production only with the owner's deploy.

## 17 November 2026: task 5.15, parallel groups linked by a shared class

- **Built**: groups of one subject are one block only when they share a class, directly or through other groups of the subject (`groupsLinked` in `packages/timetable-rules`; `load_block_rows` replaced in `0172_block_link_shared_class.sql`, no row changed). Two pairs of one grade (the Labzak grade 3 English) now take the same two teachers and their own slots, typed by hand, imported, placed in the grid and imported as a timetable.
- A pattern block placed before that holds several whole blocks of one subject in one slot stays valid (`rowsTogether`, pattern mode only).
- The spec text came in by pull request #343, merged by the owner.
- **Left out**: splitting an old pattern block that holds two pairs (handbook: remove it and place each pair again).

The next sessions must know:

- The note of the entry below, "Two groups across classes of the same grade set link into one block", is answered: they no longer do.
- `real-size.ts` keys each pair of a grade as its own block; the small run has one pair per grade, so its times did not change beyond noise.

## 17 November 2026: groups for one sex, and mixed blocks of a pair of classes

Not a task of the build plan: asked for by the owner on 17 November 2026 for the go-live of the Labzak branch with its timetable version 10, whose sport lessons pair a boys' lesson with a girls' lesson of another subject in every sport slot, three pairs of classes together. Spec change approved by the owner in the session.

- **Database** (`0171_groups_for_one_sex.sql`): `groups.sex`; the guards `group_memberships_sex` (insert, carry), `group_memberships_sex_regained` (days taken back), `groups_sex_members`, `students_sex_groups`; `class_row_needs_groups` and `teaching_load_rows_blocks` replaced. No existing row changes.
- **Rule engine**: a split is one class or a pair (`isSplit`, `sameSplit`); `partnersIn` pairs halves of the same classes; `load_one_sex_not_mixed`. The block rule (every student of the block's classes in exactly one lesson) is unchanged.
- **API**: the group's "For" field; every class path, "Place automatically", the placement screen, a leaving taken back and a branch-move accept choose groups by the student's sex; the load's "students not placed" follows it; five new error codes.
- **Web**: the field in the group form and panel, the mixed mark offered on a pair's groups, texts in three languages; handbook section "Sport lessons of the boys and the girls".

Left undone: the group export has no "For" column; the web pickers of a group transfer and the placement board's drop target are not filtered by sex (the server refuses).

The next sessions must know:

- In production, per class or pair: one group per sport subject and sex with "For" set, "Place automatically", one load row per group marked mixed (handbook, "Sport lessons of the boys and the girls").
- Two groups across classes of the same grade set link into one block (`groupsLinked`); two pairs of one grade set doing one sport subject would be one block. The three pairs of Labzak are of different grades.

## 17 November 2026: an emergency override of the production release window

Not a task of the build plan: asked for by the owner on 17 November 2026, who approved the change to the deploy workflow (a file of the loop) in chat.

- **Workflow** (`.github/workflows/deploy-production.yml`): two inputs, `outside_window` (a tick box, off by default) and `outside_window_reason` (text). The window step receives them as environment variables only; no `run` line names an input (`deploy-workflow.test.ts`).
- **Code** (`apps/api/src/deploy/release-window.ts`): `windowDecision(now, { outside, reason })`. Inside the window the override changes nothing; outside it, a deploy goes ahead only when the box is ticked and the reason, spaces folded, has at least 10 characters. The run logs a warning annotation with the Tashkent time and the reason. The approval of the environment `production`, the release check, the migrations and the smoke test are unchanged and still run after it.
- **Docs**: `docs/deploy.md`, Production, "The emergency override".

Look first: `13`, Quality targets, "Releases are made without stopping the service and outside lesson hours" now has an owner-only exception. Proposed `/spec-change` wording: "Releases are made without stopping the service and outside lesson hours, except a deploy the owner starts outside the release window with a reason, in an emergency."

## 15 November 2026: task 5.14, the timetable import

- **Built**: the system's Excel template of a draft's weekly pattern (`GET versions/:id/pattern/import-template`, logged), the upload (`PUT versions/:id/pattern/imports`, file route `PATTERN_IMPORT_ROUTE`), the preview and the confirm (`POST …/imports/:importId/preview|confirm`, the confirm with the ids of the draft's lessons the person agreed to remove), all under `timetable` edit; table `pattern_imports` (0170). Each row is matched to the draft's load row by class or group and subject, its teacher checked; `importedBlocks` (new in `packages/timetable-rules`) groups the lessons into the grid's blocks, pairings and doubles at their lesson numbers; `checkTimetable` checks the whole file; one `pattern.import` audit entry with every block removed and written.
- **Web**: `/timetable/pattern/import` (feature `timetable`), linked from step 7 of the builder; texts in three languages; handbook section "Importing the timetable from Excel".
- **Left out**: a template filled with the draft's current lessons (not asked for).

The next sessions must know:

- The slot number of a file is the lesson number of the day (breaks not counted), read on `statusOn` (decision 2, Look first, with a proposed `/spec-change`).
- A confirm whose `removes` is not exactly the draft's lessons now is `pattern_import_draft_changed`; class, teacher and day locks and pins stay, block locks go with their blocks.
- The full browser run in the cloud once failed `timetable-absence-substitution.spec.ts` on load (it passes alone).

## 15 November 2026: task 5.13, the teaching load import

- **Built**: the system's Excel template of a draft's load (`GET versions/:id/load/import-template`, logged), the upload (`PUT versions/:id/load/imports`, file route `LOAD_IMPORT_ROUTE`), the preview and the confirm (`POST …/imports/:importId/preview|confirm`), all under `timetable` edit; table `load_imports` (0169). Every name is matched among the branch's records of the draft's year, live ones first; every hand rule runs through `LoadFacts`/`loadRowProblems` with the draft's and the file's rows together; `missingBlockGroups` (new in `packages/timetable-rules`) refuses a block given in part; one `teaching_load.import` entry with every row.
- **Web**: `/timetable/load/import` (feature `timetable`), linked from the load page and step 2 of the builder; texts in three languages; handbook section "Importing the teaching load from Excel".
- **Left out**: the timetable import (task 5.14).

The next sessions must know:

- 5.14 reuses the template's sheet of lists and the matching: `recordsOf` of `load-imports.service.ts`, `RecordIndex` and `indexesOf` of `load-import-read.ts`, `writeLoadImportTemplate`; the draft id and the language sit in the hidden column `LOAD_IMPORT_META_COLUMN` of the sheet of lists.
- The Tutor rule of a new row is `newRowTeacher` of `timetable.service.ts`, shared by the hand create and the import.

## 13 November 2026: the journal's full screen button above the grid, and the teacher home opens the journal in full screen

Not a task of the build plan: asked for by the owner on 13 November 2026 while testing the parents' digest on the test site.

- **Web** (feature `journal`): "Full screen" and "Columns" move from the row of selectors to a bar at the top of the grid's own panel, right above the grid; Undo stays with the selectors. The journal's address takes `view=full` (`journalSearch`): the page opens with the grid over the whole window, and leaving full screen (its button, Esc, the browser's own) drops it from the address, so a reload keeps the page as it is. Lesson mode (a phone, or `mode=lesson`) and a quarter with no lessons ignore it.
- **Teacher home** (feature `timetable`): "Open the journal" of today's lessons opens `/journal/<id>?date=<date>&view=full`. The other ways into a journal (Journals list, timetable, reminders, home cards) open it as before.
- **Tests**: `journal-page.test.tsx` (the button in the grid's panel, `view=full` and Esc, lesson mode wins), `teaching-home.test.tsx` (the address), `e2e/journal.spec.ts` (opened from home in full screen, then left).

Decided without the owner: "Columns" moves with "Full screen" (both act on the grid, as in the full screen bar); only the home page's button opens in full screen. No API, database, permission or `packages/calc` change.

## 10 November 2026: rating exams in grades 2–11, no setting and no distribution of grades 0–4

Not a task of the build plan: the owner's spec change of the day (`docs/spec-changes.md`), built at once.

- **Database** (0168): `journal_rating_on` is the subject's switch and every grade of the journal 2 or more (`unit_rating_grades`, `journal_rating_grades`); the setting and the states of 0153 are no longer read. `group_rules` refuses a group of a rating subject that joins grade 0 or 1 with a grade of 2 or more (grades 1 and 2 in the spec; 0 and 2 or 1 and 3 decided the same without the owner) (`groups_rating_grades_span`, also on the rating switch turned on, counted in every branch by `subject_rating_span_groups`, a new SECURITY DEFINER of the allow-list); a group of grades 4 and 5 is allowed. `classes_grade_rating_primary` refuses a class moved across grades 1 and 2 (either way) with a rating entry in an open quarter or a closed quarter in its year. The migration first checks that no stored data reads differently (a rating entry of grades 0 and 1, a closed quarter that closed with the state off over a journal of grades 2–4, a final result of a closing in force stored for a journal of grades 0 and 1 of a rating subject, a group joining grades 0–1 with 2–11) and stops with the counts when some does. No row changes: the tables of 0153 stay; the application loses the write rights on the distribution without the rating exam; the setting and the states keep theirs, as their rows are lock rows (`for share` needs the update right). Every branch's prepared totals are put behind.
- **API**: the routes of the setting (`GET /api/setup/school-settings`, its preview and change) and of the distribution without the rating exam (its write and preview) are gone, with their codes (`rating_primary_refused`, `setting_unchanged`, `primary_weights_no_rating`, the publish check `subject_quarter_primary_weights`); the area `school_settings` stays for the digest. `gridWeights` answers the one distribution; a journal of grades 0 and 1 of a rating subject (`withoutRating`) passes its rating exam to `packages/calc` as "not held" (`ratingEntryForCalc`), so the module leaves it out and scales the other weights up, never provisional for it, and the "left out" marker is not shown for it (`leftOutShown`) in the grid, the results at leaving, the student's results and the closing. No change of `packages/calc`.
- **Web and files**: the section "School settings" and the subject's second row per quarter are gone; the journal's legend, and the legend of the journal's file, of a grade 0 or 1 journal of a rating subject say the rating exam is left out (three languages). The labels of the old audit entries stay.
- **Tests**: `rating-grades.database.test.ts` (the rule, the groups on create, a class added and a restore, the class move), `rating-grades.migration.test.ts` (0168 on data of 0153, refused for each of the four cases and applied), `journal/rating-grades.test.ts` (1 London, 2 and 7 Oxford through the grid, the closing checklist, a close, the student's results, the rating, the file's legend; the group edit, the group restore and the class edit refusals), the results at leaving of grades 1 and 2, the group and subject routes, the publish check, the settings and subject pages, the legend. **Look first**, tests changed because the requirement changed: the publish tests that asked for the distribution without the rating exam now publish without it; the rating tests of the Class teacher run at grade 2 (`RATING_OWN_CLASS_CASES`), since grade 1 has no rating exam; the tests of the setting and the second distribution are removed with them.

The next sessions must know:

- Task 9.5b (rollover): its From line in `docs/build-plan.md` is replaced: nothing of 0153 is copied, and a group that would join grades 0–1 with 2–11 is listed, not created.
- Whether a journal has the rating exam is still `JournalQuarterSwitches.ratingExam` (from `journal_rating_on`); a reader that builds a quarter input takes the rating entry through `ratingEntryForCalc(withoutRating, shown, entry)`, never `shown ? entry : null`.
- The local `sodiq_dev` of this cloud session applied an earlier text of 0168 (with two more revokes); a fresh database applies the merged file.

## 9 November 2026: the production bot's settings (go-live of the parent portal)

Not a task of the build plan: the owner's step after 11.5, asked for on 9 November 2026.

- `render.production.yaml` names `TELEGRAM_BOT_TOKEN` (API and worker), `TELEGRAM_WEBHOOK_SECRET` and `PARENT_BOT_USERNAME` (API), each `sync: false`; no value is in the repository.
- **Look first**, a test changed because the requirement changed: `render-blueprint.test.ts` no longer refuses `TELEGRAM_` in the production Blueprint (it waited for this go-live); it now requires the three keys as `sync: false` on the right services and refuses the webhook secret on the worker.
- `docs/deploy.md`, Production, "The production bot": the owner's steps (the bot, its menu button, the values on Render, the webhook, the first slips).

The next sessions must know: until the owner enters the values on Render, production refuses everything Telegram and the portal works in a browser.

## 7 November 2026: the student import names the groups; the subject import

Not a task of the build plan: the owner's change of the day (`docs/spec-changes.md`), pull request #316.

- **Groups in the student import**: columns `group1`–`group8`; each row names its groups and nothing is placed automatically. `planClassGroups` with `required` refuses `class_group_required`, `class_group_not_offered` and `class_group_chosen_full` per stretch of `class_group_subject_runs`, writes `placement` rows (one row over touching stretches of one group) with a `student.group_joined` entry carrying `importId`; the import also checks `group_unknown`, `group_subject_twice`, `group_not_of_class` and `group_without_class` before the save. A group problem carries its first day (for a full group, the first day without a seat), and the import page shows it with the subject. The hand create keeps automatic placement.
- **Subject import** (migration 0167 `subject_imports`): `GET subjects/import-template`, `PUT subjects/imports`, preview and confirm, guarded by `subjects` create with the service checking `subjects` edit; each row runs `Subjects.createIn` and `writeQuarterWeightsIn` (open quarters of the branch's open years ending today or later, written as first settings: no reason, no notice). Page `/setup/subjects/import`.

Left out: the grades 0–4 distribution and other branches' distributions (set on screen). The staff import still shows the student texts of `import_already_confirmed` and `import_changed` (found while building; untouched).

## 7 November 2026: new tasks paused (owner gate before 11.9)

The owner paused the build plan after 11.7 (11.8 is dropped, #312): an owner gate line now stands before 11.9 in `docs/build-plan.md`, so the start routine starts no new task. The time goes into improving what is already built. The owner deletes the gate line to resume.

## 7 November 2026: staff date of birth, phone and admission date optional; hours in the staff import

Not a task of the build plan: the owner's spec change of the day (`docs/spec-changes.md`), built at once.

- **Database** (0166, numbered after 11.7's 0164 and 0165, which merged first): `staff_person_check` keeps the staff ID, name, sex and no vacancy name, and no longer requires date of birth, phone and admission date (**Look first**); `staff_duplicate_elsewhere` matches the name alone when a date of birth is missing. No row changes.
- **API**: create and edit take `null` for the three fields; without an admission date the staff ID takes the year, and the first status row the date, of the day of the create in the branch's time zone (decided without the owner). The duplicate check matches the name alone when either side has no date of birth, and compares no phone when none is typed. The import reads empty dates of birth, phones and admission dates and six hours columns, Monday to Saturday (`hoursOf` with `availabilityRangeSchema` and `availabilitySetSchema` of the hand route), with the problems `hours_invalid`, `hours_outside_day`, `hours_end_before_start`, `hours_overlap` and `hours_over_limit`; the hours are saved through `StaffAvailability.setIn` (the hand write, now shared) in the import's branch from the admission date or the import's day, the audit entry naming the import.
- **Web**: the staff form sends `null` for an empty date of birth or admission date and for a phone left at its country code; the profile shows "Not set" for each; the import preview names the bad hours cells in three languages.

Left out: Sunday hours are not in the template (the school week is Monday to Saturday; Sunday is typed by hand). The staff duplicate warning texts now say "with the same date of birth or with one missing"; the student texts of 7 November (#305) still say "this name and date of birth" (flagged on issue #42).

## 7 November 2026: task 11.7 Announcements and events

- **Data and rights** (0164, 0165): `announcements` (branch-or-school, a whole-school row has no branch), `announcement_classes`, `announcement_deliveries` (school-wide); areas `announcements` (the three authors) and `announcements_feed` (every staff role); `announcement_recipients` the one audience rule of the bot.
- **API** (module `announcements`): the authors' list and writes (a whole-school one the Super Admin's alone, audience and readers fixed once saved), `GET /api/announcements-feed` (what is addressed to the person: school, branch, the classes of the load in force and of own class, every class for the branch-wide roles), `GET /api/portal/children/:studentId/announcements`; the bot's message per parent through `announcements.fan_out`, `.tick` and `.deliver` (quiet hours and retries of the digest, scope checked again at the send).
- **Web**: `/announcements` (list and calendar of the month, opened from the home page), `/announcements/manage` (the authors' list, form and panel), the portal's Announcements tab; the bot's button opens it through `/portal/telegram?to=announcements`.

Left out: in-app notices to staff (plan decision 10); the parent's own switch for announcements (task 11.8, decision 15).

The next sessions must know:

- `GET /api/announcements` without `archived` answers every announcement; the web filters by status.
- An event's times are clock times as typed, never moments; a test of the feed sets the clock after the scene's version starts (`NOW` of `announcements.test.ts`).

## 7 November 2026: CI faster, the same tests

Not a task of the build plan: the owner asked to speed up CI "without lowering or compromising the quality".

- **API tests in four parts of the same time** (`.github/workflows/ci.yml`): the sequencer `apps/api/src/testing/duration-sequencer.ts` (in `vitest.config.ts`) gives every file, slowest first, to the least loaded worker of all parts, by the seconds of `apps/api/test-durations.json` (from the CI logs of 7 November); a file not listed counts as the median. Three parts of the same number of files took 11 to 12 minutes; four of the same time are modelled at about 7, bounded by `timetable/speed.database.test.ts` (about 7 minutes alone), so more parts would not help. Inside a part the slowest files start first. Every file runs in exactly one part (`duration-sequencer.test.ts`).
- **CI's PostgreSQL skips disk safety** (`fsync`, `synchronous_commit`, `full_page_writes` off) in the test and browser-test jobs only; the test and production databases are untouched.
- **Six parts since #309**: the first runs of four parts took 10 to 10.5 minutes for the slowest part (heavy files on one machine slow each other by 40 to 70 %), so the API tests run in six parts; the times are the mean of two runs.
- **Refreshing the times**: download the logs of the six `tests (api n/6)` jobs of a run (or of several runs) and `node scripts/test-durations.mjs <logs>`; do it when a part runs clearly longer than the others.

## 7 November 2026: date of birth, scholarship and relatives of a student are optional

Not a task of the build plan: the owner's spec change of the day (`docs/spec-changes.md`), built at once.

- **Database** (0163, numbered after 10.8's 0162 and merged after it): `students.birth_date` loses `not null`; `student_relatives_guard` keeps only "exactly one main contact when a student has live links" (**Look first**: "at least one relative" removed because the requirement changed); `student_duplicate_elsewhere` matches the name alone when either side has no date of birth. No row changes.
- **API**: no `student_needs_relative` on the create, the import or the edit; the last relative may be unlinked (no `last_relative`); the duplicate warning matches the name alone when a date of birth is missing; the import reads an empty date of birth, scholarship (None) and relatives. Error codes `student_needs_relative` and `last_relative` and the import problem `needs_relative` are gone.
- **Web**: the new-student form sends no relative when its relative part is left as it opened ("Relative (optional)") and a null date of birth; the scholarship stays None by default; the Relatives tab offers Unlink for the last relative and says "No relatives yet." when there is none; the profile shows "not set" for a missing date of birth.

Left out: nothing of the change. A student with no relative has no parent to give portal access (Release 2 reads the links as they are).

## 7 November 2026: task 10.8 The journal and the plan as one; files of each work

- **Journal into plan**: `POST /api/journal/lessons/:lessonId/works` at a held lesson whose item is missing or has no topic writes a plan work (`added_in_journal_at/by`), making the plan and the item (empty topic) when missing (`PlansService.addFromJournal`; locks: the plan's journals, the item, the lesson's advisory lock); `PUT|DELETE …/plan-works/:planWorkId` rename and remove it while the topic is empty. The takeover skips such works; the limit of 10 counts them with older hand-added works.
- **Lesson card**: answers `plan` (`edit`: open, request or none; the item for the owner); the web edits the item there through the plan's routes (`PlanItemEditor`, shared with the row panel) or sends the edit request for the lesson.
- **Files of a work** (0162): `lesson_plan_files.work_id`, 10 materials and 10 per work, a work kept while it holds a live file; files picked while writing are uploaded after the save; the portal gives a homework's own files only. An item with no topic counts as an empty row everywhere (list, completeness, header, portal topic).

Left out: files attached through the journal's add (decision 9: through the plan or the card); the planned separation of a shared plan on an add (never needed: `placeNew` moves no held item).

The next sessions must know:

- A test that needs a work added by hand before 7 November 2026 writes it as the migrator (`byHand` of `journal-works.test.ts`); the route now writes a plan work.
- Readers of `lesson_plan_items.topic` treat `''` as "no topic" (0162 allows it).

## 7 November 2026: task 10.7 The kind of a work, the journal's default columns, the lesson happening now

- **Web** (feature `journal`): `WorkKindTag` (`work-kind-tag.tsx`), the letter of a work's kind (S/U, К/Д, C/H) on the 15% tint of `subject-blue` or `subject-orange`, the full word on hover and "<kind word>: <title>" as the name (`journal.grid.workLabel`), in the grid's work headers, lesson mode, the lesson card and the works dialog. A browser with no stored choice hides every hideable column but the photo (`JOURNAL_DEFAULT_HIDDEN`, `readHiddenColumns(listId, fallback)`).
- **Teacher home**: `GET /api/timetable/home` answers `now` (the injected clock, the demo clock where on); the row of the lesson happening now gets `bg-today`, semibold and `aria-current="time"`, and its "Open the journal" button `motion-safe:animate-now-pulse` (`index.css`). A 30-second re-render moves it; no API call on a timer.
- No migration, no permission change, `packages/calc` unchanged.

Left out: tags in the plan editor (the kinds are listed under separate headings there); a browser test (the Done when names web tests).

The next sessions must know:

- A web test that reads the UID or a figure column of the journal stores a choice first (`showEveryJournalColumn()` of `src/testing/journal-columns.ts`), and a browser test sets `sodiq.list.journal.hidden` to `[]` with `page.addInitScript` (`e2e/transfers.spec.ts`): a fresh browser hides them.
- Nothing else moves on its own: `tooling/motion.test.ts` holds `now-pulse` to the teacher home and to `motion-safe:`.

## 7 November 2026: task 11.6 Rating in the portal

- **API** (module `portal`): `GET /api/portal/children/:studentId/rating?quarter` (`@PortalChild()`, the child scope first, 404): the child's place, figure and subjects as the staff list "a class, all subjects" and the class average as the class's figure of the list of classes, in the child's present branch, for a started quarter of the current year; "provisional" and "not official" as `listStateOf`. No other student's id, name, figure or place and no count of the students ranked (review correction 1).
- `rating.service.ts`: `classStandingOf` drawn out of the class and classes lists (members on the reference date, `figuresOf`, `ratingPlaces`, `classFigure`), used by both and by `RatingService.familyPosition`; no migration, `packages/calc` unchanged.
- **Web** (feature `portal`): the fifth tab "Rating" (the place in the class, the child's figure, the class average, provisional or final); texts in three languages; `portal.spec.ts` opens it at 390 px.

Left out: the per-subject place (decision 1, on #42 with a proposed `/spec-change`); earlier years and branches; the rating in messages (11.8 does not ask for it).

The next sessions must know:

- A family read of the rating goes through `RatingService.familyPosition`, called only after `portalChild`; the class and its average come from `classStandingOf`, never from a list of their own.

## 7 November 2026: task 11.5 The parents' digest

- **Database** (0161): `digest_settings` (one row: 19:00, quiet 21:00 to 08:00; a time inside the quiet hours refused), `digest_frequencies` (no row: twice a week), `telegram_links.bot_blocked_at`, `digests` (one per Parent account and Tashkent date, the send log), `digest_parts` and `digest_entries` (what a delivered digest named and carried, the value as sent), `digest_children()`; no row changes.
- **API** (module `portal`, `digest/`): `digest.tick` (cron each minute, `CLOCK`) makes the due digests and is the retry and the quiet-hours hold; `digest.send` reads everything at sending, checks the scope again in the send transaction, lists new, "corrected" and "removed" entries by value against the last value sent; routes `GET/PUT /api/setup/school-settings/digest` (Super Admin), `GET /api/digest-log` (`digest_log`), `GET/PUT /api/auth/digest-frequency` (the parent). /start and a launch clear `bot_blocked_at`.
- **Web**: "Parents' digest" on the Settings page (Super Admin), "Digest of the school bot" on the parent's Account page, the send log at `/people/digest-log`.

Left out: instant messages to families (11.8); the rating in the portal (11.6); the production bot (the owner, after this task); no browser test (the Done when names none).

The next sessions must know:

- A message to families is read at sending and checked against `digest_children` (or `portal_children`) in the transaction that sends; nothing is built ahead.
- The digest's retry is the tick (`next_try_at`, 8 attempts), not pg-boss: a `transaction: 'none'` delivery is claimed once.

## 7 November 2026: task 11.4 The Telegram bot and the chat link

- **Database** (0160): `telegram_links` (one open link per account and per chat, unique indexes; a Parent account only; ends with a reason), `sessions.telegram_link_id`, the end reason `telegram_unlinked`; no row changes.
- **API**: the launch on `POST /api/auth/sign-in` (`{ telegramInitData }`: HMAC with the bot token, 24 hours by `REAL_CLOCK`); a password sign-in with launch data links the chat once no step is owed (the forced change sends it again); a move ends the old link and enqueues `telegram.tell_moved`; sign-out in the mini app, a password change, a reset, `DELETE /api/auth/telegram-link` and `POST /api/people/parents/:relativeId/telegram-unlink` end it with its sessions; the webhook `POST /api/telegram/webhook` (secret header) answers /start with the mini app's button; Telegram's script allowed on `/portal` pages only.
- **Web**: `/portal/telegram` (the bot's page), "Unlink Telegram" on the parent's Account page and on the Parent panel. Browser test: a father signs in once from Telegram, opens again without the password, signs out.

Left out: marking a chat that blocked the bot (11.5); messages other than /start and the move notice (11.5, 11.8); the production bot (the owner, after 11.5). Owner steps for the test bot: `docs/deploy.md`, The Telegram bot of the test environment.

The next sessions must know:

- A message to a parent goes to `telegram_links.telegram_user_id` of the open link (`TelegramLinks.openLinkOfAccount`), through `TelegramBot.sendMessage` in a job; the token is never logged.
- Any write of a link takes the account row first, then the chat's open link (`TelegramLinks.link`).

## 6 November 2026: task 11.3 The portal: grades, attendance and comments

- **API** (module `portal`): `GET /api/portal/children/:studentId/grades?quarter` and `…/attendance?date`, `@PortalChild()`, the child scope first (404). Every figure and mark from `StudentResultsService`, which gains a family entry (`familyGrades`, `familyLessons`): the same reads as the profile's tabs with the child's rows read `whole`; the staff routes unchanged. Comments: only `visibility = 'parents'` with a body, joined to the lessons and works answered.
- **Web** (feature `portal`): Grades (quarter chooser, each subject's figures with the staff page's labels, "provisional" until closed, the scores with titles, dates and comments) and Attendance (the week by day, exempt as exempt); four tabs. Texts in three languages.
- **Browser test**: `portal.spec.ts` goes on to Kamron's Grades and Attendance; the e2e seed gains a classwork, a late mark and a parents and a staff comment.

Left out: earlier years and an earlier branch's results on Grades (on #42, decision 3); the rating (11.6); the digest (11.5); the demo seed gains no comments.

The next sessions must know:

- "Final" is per subject (`final`): a subject under an unfinished reopening of a closed quarter is provisional.
- A family read of results goes through `StudentResultsService.familyGrades` / `familyLessons`, called only after `portalChild` or `childWeekScope`; never through `run(access, …)`.
- The digest (11.5) reads marks the same way (`familyLessons`, exemptions worked out on read) and comments with `visibility = 'parents'`.

## 6 November 2026: task 11.2 The portal: frame, child switcher, timetable and homework

- **Database** (0159): `portal_children` (the child scope: an open link, portal access on, relative not archived or merged, student active; the child's branch, names and class) and `portal_child_branches` (the branch of each part of a span), both SECURITY DEFINER and in the allow-list; no row changes.
- **Access**: the `portal` area (`parent`: view; `OWN_FAMILY_AREAS` keeps every staff role out); `@PortalChild()`, a parent session only; the harness walks it as kind `portal`.
- **API** (module `portal`): the switcher, a child's week (through `TimetableViews.childWeekIn`: the child's class and groups on each date, a block kept out for an exam left out, an exam's room by its own classes and groups), the homework of a week (through `journalsColumns`: held lessons, "not given" left out, topic, text, due date, files), and a file of a listed homework. Every route checks the child scope on each request (404).
- **Web** (feature `portal`): `/portal` with the child switcher, Timetable and Homework by week, "Account" to `/parent`; a parent lands on `/portal`. Texts in three languages.
- **Browser test**: `portal.spec.ts` at 390 px: a mother of two children opens both pages and switches child; `parent-slips.spec.ts` now lands on the portal.

Left out: grades, attendance and comments (11.3); the Telegram mini app (11.4); the digest frequency (11.5); the topic of future lessons on the timetable (on issue #42); homework texts in the demo seed (not built in this task; the portal shows whatever homework the demo school holds); the handbook page (the handbook is paused until 3.7). `CLAUDE.md` gets `portal` in its module list from the owner (correction 1).

The next sessions must know:

- A portal route is `@PortalChild()` and calls `portalChild` or `childWeekScope` (`modules/portal/portal-scope.ts`) first; a message to families (11.5, 11.8) uses `portal_children` too.
- A portal answer is a strict schema of `packages/shared/src/portal.ts`: a staff field added to it fails the parse.

## 6 November 2026: task 11.1 Parent accounts: login, slips, reset

- **Database** (0158): the switched-off check of `relative_accounts` dropped (Look first); `relative_accounts.account_id`, written once with `switched_on_at`; guards that keep parent and staff accounts apart (no assignment, no staff link); `parent_slips` (append-only, branch-filtered, no password); the readers `parent_slip_state` (a slip of any branch, its class only for the own branch) and `parent_account_blocked`.
- **API**: `parent_accounts` for the Super Admin and the Academic Vice Principal: the slips of a class (list, print, print again; 30 days), the reset (7 days, sessions end), the account part, the never-used report and its file. A parent signs in like staff (a blocked parent is answered as a wrong password, no trust); the session has `kind` and `fullName`; the guard refuses a parent session everywhere but session, password, language and sign-out. The Parent account is in the personal data report.
- **Web**: Parent slips from the class panel (four to an A4 page, in the language chosen), the account part with the reset on the Parent panel, "Parents never signed in" from the Parents page, the parent's own frame. Demo seed: Parent accounts for every class but the first of each branch.

Left out: the Telegram link and its end (11.4); the portal pages (11.2, 11.3); for the parent, the sessions list, trusted devices and own sign-in history (not approved; on issue #42).

The next sessions must know:

- A parent session reaches only routes marked `@AnySignedIn({ parent: true })`; the route harness walks a Parent account caller (`any_signed_in_parent` in `route-access-list.ts`).
- A page component of a route with a path parameter declares its return type (`React.JSX.Element`), or eslint reads the whole router as `any`.

## 6 November 2026: task 10.6 Name a work added by hand

- **Database** (0157): `journal_works.title` (1 to 60 characters, trimmed; null for a planned work and for one added before 10.6); the insert trigger `journal_works_title_required` refuses a new row added by hand by the application with no title (a forced-delete restore passes); `journal_work_history` keeps `title_before` and `title_after` and writes a line for a rename.
- **API**: the add takes a required `title`; `PUT /api/journal/lessons/:lessonId/works/:workId/title` renames a work added by hand (`journal` `edit`, the entry scope, the edit period or an open unlock; 409 `work_planned`, `work_stale`, `journal_locked`, `quarter_closed`). The takeover by a plan item clears the typed title (kept in history and in the audit entry). The forced-delete store keeps and restores the title. The columns, the lesson card's homework given, lesson mode, the exports and the support view show the typed title.
- **Screens**: "Add classwork" and "Add homework given" ask for the title (with a count to 60); the work's dialog renames a work added by hand; the history lines show "Title of …: old → new".
- **Browser test**: `journal.spec.ts` adds "Fractions dictation" from the lesson card and finds it as the column's title.

Left out: none of the build line. Works added before 10.6 keep no title until someone renames them (no migration fills them, stop-list item 3).

The next sessions must know:

- A test that inserts a work added by hand as the application (`sodiq_app`) gives it a title; the migrator's fixtures need none.

## 6 November 2026: task 10.1c The six reads missed at three times the size, and the load run

- **Two minutes behind** (decision A): a reader reads a prepared unit as it is while its oldest unseen change (or passed `next_change_at`) is at most `PREPARED_BEHIND_MS` old. The 5 to 7 s of the ratings, the early-warning list and the branch summary in 10.1b were their from-source path after the run's own saves.
- **Faster reads and preparation**: decoded `outcomes` and `figures` kept per process (`decoded-cache.ts`); attention lists, plan rows and `daysWithoutTeacher` narrowed; the job prepares a subject's three units together (outcomes worked out once), the longest behind first, 40 s a minute.
- **Speed run 42172306290 on dcc28b2** (triple), alone: every target met. Vice Principal's home 790 / 932 / 790 ms (1113 to 1159 on 2836150, the same code for it: the margin is thin), results page 657 to 764 ms, ratings, early-warning list and branch summary 29 to 208 ms.
- **Look first, from source** (decision 4): 2962 to 3212 ms, over `08`'s 2 s, when a unit is more than two minutes behind.
- **Load, two API processes on the runner's 4 processors with PostgreSQL.** The school's pace (200 staff, 10 to 30 s, asserted): every 95th percentile within target but three, **Look first**: the rating of the classes 20.7 s (4 of 49 from source while the job caught up), search 238 ms (200), the week of a class 1193 ms (1000). The present pace (1,000 users, reported), **Look first**: saturated, medians 23.6 to 38.2 s, 95th percentiles 30.7 to 46.6 s for every action, no failed request (14,003 answers, all 200).
- **Look first, kept**: the use of a session holds its row's lock to the end of its transaction, so a page's reads of one session queue on it. Two changes were tried and reverted: `skip locked` let a request through while the account was being locked; taking the lock last made a request read the account before a concurrent password change or second step (the page walk stuck).

Left out: a preparation fast enough that no report goes to source under steady saves at triple (finer units than a subject).

The next sessions must know:

- A prepared unit within two minutes is read as it is; a test of "from source" checks the figures too (`.claude/rules/database.md`).
- The Speed run prints its tables and "Where the time went" to the job log at the large sizes; `SPEED_BRANCHES=1` builds one triple branch on a session's machine.

## 5 November 2026: the owner's open items, and the order after Phase 10 (no task)

- **Go-live checklist**: sections 1 to 3 ticked by the owner (the security headers not checked by hand, accepted as a known risk on 29 October; encryption at rest from the providers' documentation). Section 4 is not started: no branch is fully set up on production yet; the school starts using production in a few days. The approval lines of `checklist.md` and `pilot.md` stay pending.
- **Confirmed by the owner**: the sign-in-and-save check runs green (10.2b); the test Blueprint was synced in Render (10.5); the decisions of 9.4d to 9.4h and 10.5 on issue #42. The plan's notes of 10.3b and 10.2a were brought up to date (signed on 29 October; restore drill on 1 November).
- **Speed** (`docs/decisions.md`, 5 November 2026, A to C): report totals up to two minutes behind with "updated at" (a `/spec-change` of `edge/system-behaviour`); the load run in two models; task **10.1c** for the six reads missed at triple, next.
- **Order** (`docs/decisions.md`, 5 November 2026, Release 2 before the deferred list): 10.1c, then the Release 2 plan (written with the owner while 10.1c builds), then Release 2; 9.5a to 9.5c start by 1 March 2027; the rest of the deferred list parked with no date. An owner gate line stands before the deferred list until the Release 2 plan is merged.

The next sessions must know:

- Production is 10 merges behind `main` (last deploy 1 November, pull request #269; the rehearsal fixes of pull request #282 since); the owner deploys again before the school starts on it.
- On 1 March 2027 the owner moves 9.5a to 9.5c in front of the first unticked Release 2 task.

## 5 November 2026: fixes found in the tutorial rehearsal on the test site

Not a task of the build plan: five faults the owner met while rehearsing the tutorial videos (tutorial-kit/HANDOFF.md, "App bugs found during the rehearsal").

- **Student absences answered 500** in a week with class members and no mark (the break between quarters): the read named students with `['']` as a uuid. It now answers an empty list (`student-absences.service.ts`, test "lists a week with members and no mark").
- **Calendar preview named classes "0 Genius"**: `namesOf` (`impact.ts`) takes a class's own grade when the caller passes no units (the calendar preview passes none).
- **Exam check said "the reasons listed below" with no list**: the database refusals of an exam (class, teacher and room claims, a shared room, a student twice in a block) have codes of their own: `exam_class_twice`, `exam_invigilator_twice`, `exam_room_taken`, with texts in three languages. Met with a class ticked together with a group of its students.
- **Lesson mode took attendance only**: it now has a number field per classwork and homework for each student (saved as in the grid, on leaving the field or Enter), a button per work for its total, and "Works of the lesson" (`lesson-mode-score.tsx`, `lesson-mode.test.tsx`). `07`, Lesson mode.
- **The lesson status "Not started"** is shown as "Nothing entered" (uz "Hech narsa kiritilmagan", ru "Ничего не внесено") on the journal, Journal discipline and the vice principal's home: a held lesson read as "not started" beside "Held". The spec keeps the name: a Look first with `/spec-change` wording on issue #42.

Left out: `lesson_block_class_out_exam` still answers `exam_blocked` (only a fault of the code reaches it).

## 4 November 2026: task 10.5 Demo clock on the test environment

- **Table** (0156): `demo_clock`, one school-wide row: `offset_ms`, `previous_offset_ms`, `effective_at`, `changed_at`, `changed_by`; no delete for the application; a trigger refuses any offset that goes back, for every user. A missing row is real time.
- **Clocks** (`apps/api/src/clock`): `CLOCK` is the `DemoClock` when `DEMO_CLOCK=1` (real time plus the row's offset, the previous one before `effective_at`), read before the process serves and every 2 seconds; `REAL_CLOCK` is the server's clock then, and the same clock as `CLOCK` when the flag is off (production and every existing test). Sessions, trust, the second step, the throttle, one-time passwords and reset links read `REAL_CLOCK`; roles in force and staff status read the transaction's moment.
- **Config**: `DEMO_CLOCK` (0 or 1); the API and the worker refuse to start with 1 outside `test` or `development` and behind the production address. `render.yaml` sets it on the two test services.
- **Routes** (area `demo_clock`, the Super Admin alone, approved by the owner): `GET /api/setup/demo-clock` and `POST /api/setup/demo-clock/jumps` (`demo_clock_off`, `demo_clock_backwards`, `demo_clock_too_far`); a jump writes the row, the audit entry `demo_clock.jump` and a `schedule.tick` with `startAfter` in one transaction, takes effect 5 seconds later and answers then. `current_period` answers `demoNow` once demo time is ahead.
- **Web**: School setup → Demo time (the link where the clock runs); the top bar's "Demo time: …"; `appNow` for the dates two pages fill in by themselves. Texts in three languages.
- **Browser test**: `demo-clock.spec.ts` is the teardown of `run.setup.ts`, so it runs after every other spec in each part of CI, and signs in to the seed's `superAdmin` again with the key `setup.spec.ts` keeps.

Left out: a way back to real time (decision 5); replaying skipped days (decision 6); the date pickers of other screens keep pre-filling the browser's date.

The next sessions must know:

- A new sign-in or session timing reads `REAL_CLOCK`; a business rule reads `CLOCK` or `transactionMoment` as before.
- After the merge the owner presses **Sync** on the test Blueprint in Render (`docs/deploy.md`, Demo time).
- A browser test that needs a Super Admin after `setup.spec.ts` reads the key with `keptSecondStep`.

## 3 November 2026: task 9.4h Staff import

- **Table** (0155): `staff_imports` keeps each upload (the rows as read, the SHA-256 of the file, who and when) under the branch filter, as `student_imports`; one confirmed import of one file per branch.
- **Reading and save** (`staff-import-read.ts`, `staff-imports.service.ts`): the template's lists in three languages or as codes; division, department and subjects ("Mathematics: 5-7", up to 8) by any of their three names; the role Teacher, Tutor or none, any other role `import_role_not_allowed`. Each row runs the hand steps in a savepoint (`Staff.createIn`, `Staff.teachingIn`, `StaffAccounts.createIn` and `giveIn`, split out of the hand routes) with `set constraints all immediate` at its end, so the one-department trigger refuses as by hand. The confirm makes the first passwords and their hashes before its transaction (`Accounts.create` takes them); the preview uses a placeholder hash and is always rolled back.
- **Routes** (`staff` create plus the Super Admin assignment): template, `PUT /api/people/staff/imports` (a declared file route), preview, confirm; the confirm answers the records and the slips once. **Web**: "Import from Excel" on the staff list opens `/people/staff/import`: the rows with their problems, the warning to confirm, then the slips four to an A4 page with Print; texts in three languages. The browser step runs at the end of the years test (no fourth Super Admin can be seeded).

Left out: availability, weekly and daily lessons, further divisions and branches (by hand, as the spec says); editing a row on the screen (the file is corrected and uploaded again).

The next sessions must know:

- `Staff.createIn`, `Staff.teachingIn`, `StaffAccounts.createIn`, `giveIn` and `suggestIn` run the hand steps on a given transaction; `Accounts.create` takes a prepared first password (`prepareFirstPassword`).
- A Tutor's own subjects are not in the file; they come with the Tutor assignment of a class.

## 3 November 2026: task 9.4g Student import

- **Table** (0154): `student_imports` keeps each upload (the rows as read, the SHA-256 of the file, who and when) under the branch filter; a confirm sets its confirm pair; a unique index allows one confirmed import of one file per branch.
- **Reading** (`student-import-read.ts`): only the system's template (sheet "Students", a hidden first row of column keys); dates as real date cells or `dd.mm.yyyy`; phones from text or a number cell (9.989E+11) through the shared phone schemas; the lists (sex, document, region, scholarship, relationship) in any of the three languages or as codes; every field then through `studentCreateSchema` itself. Across the rows: the same UID, JSHSHIR, document or contract number (both rows), one relative phone under two names (both rows), the same name and date of birth (a warning to confirm, twins pass); siblings with one relative (same phone and name) share one record.
- **Save** (`student-imports.service.ts`): the preview and the confirm run the hand create (`Students.createIn`, split out of `create`) row by row, each in a savepoint, with the hand route's refusal wrappers and the deferred checks run at the end of each row; the preview is always rolled back, the confirm commits only when every row is clean. The duplicate warning is the hand form's check, run per row. A relative phone held under the same name links to that person; under another name it waits for "link" (the `existing` link always carries the row's phone) or a corrected file. Two confirms of one file wait on an advisory lock and the second finds it imported.
- **Routes** (`students` create): `GET /api/people/students/import-template`, `PUT /api/people/students/imports` (a new declared file route, xlsx, 5 MB), `POST .../imports/:id/preview` and `.../confirm` with the decisions; audit `student_import.upload` and `student_import.confirm` (hash and counts, no row data) and one `student.create` per student with the import's id.
- **Web**: "Import from Excel" on the student list (roles that create students) opens `/people/students/import`: template, upload, the rows with their problems in words under the template's headings, the warning and link choices, "Save all"; texts in three languages. A browser test imports two students.

Left out: editing a row on the screen (the file is corrected and uploaded again); "different person, the number has a new owner" in the import (done by hand on the student afterwards).

The next sessions must know:

- The staff import (9.4h) can follow the same shape: a kept upload, the hand create run per row in savepoints with `set constraints all immediate` at the end of each row, the preview rolled back.
- `Students.createIn` is the body of the hand create on a given transaction; the hand route keeps its wrappers outside.

## 2 November 2026: task 9.4f Rating exams in grades 0–4

- **Setting and states** (0153): `school_settings` holds "Rating exams in grades 0–4" (school-wide, one row); each quarter of each branch keeps its own state (`quarter_rating_states`), so a change acts on the quarters without a closing in force and a closed quarter keeps the state it closed with. A new quarter takes the school's value. Starting value: off, or on where an open quarter already had a journal of grades 0–4 of a rating subject (decision 3; off in every fresh database).
- **The rule** in SQL only: `journal_primary` (every grade of the class or group within 0–4) and `journal_rating_on` (replaced: the subject's switch and, for a journal of grades 0–4, the quarter's state). `journalRows` asks it for each rating pair, so the grid, the closing checklist, the reminders, the unlocks, the exports, the comments and the exam link follow; `gridWeights` takes `withoutRating` and answers the distribution without the rating exam (`subject_quarter_primary_weights`, in the quarter's rounds), `null` while it is missing.
- **Refusals in the database**: a turn-off of a quarter while a grade 0–4 journal holds an entry or a group of grades 4 and 5 of a rating subject exists; a state change of a closed quarter; a group of grades 4 and 5 of a rating subject while the setting is off (create, class added, restore) and the rating switch turned on while one exists; a class moved from 5–11 into 0–4 that would hide entries or change a closed quarter's column. Locks: the entry writers hold the state row `for share` first, the state change holds the setting row and the quarter, the group writers the setting row (held-transaction tests for each pair).
- **Routes**: `GET /api/setup/school-settings` (`settings` view), the preview and the change (new area `school_settings`, Super Admin only, school-wide; reason always required, `setting_unchanged`, `rating_primary_refused` with the journals and groups), the distribution without the rating exam and its preview (`subjects` edit), the copy of quarter 1 takes it along, the publish check refuses a missing one (`subject_quarter_primary_weights`).
- **Web**: a "School settings" section on the settings page (Super Admin turns, with the grade preview and the reason; refusals listed); the second row "Grades 0–4 without the rating exam" on the subject's quarterly distributions; texts in three languages. The monitoring branch types the distribution for a rating subject of grades 0–4.
- **Tests that changed because the requirement changed** (**Look first**): `rating-readers.test.ts` and `scope-refusals.test.ts` run their Class teacher case (grade 1) with a rating subject; their scenes now turn the quarter's state on, since a grade 0–4 journal has the rating exam only then.

Left out: rollover (9.5b, From line added); a browser test that opens a grade 1 journal with and without the column (the e2e seed has no rating journal of grades 0–4; the route tests read the grid both ways, the browser test turns the setting on and off).

The next sessions must know:

- Whether a journal has the rating exam is `JournalQuarterSwitches.ratingExam` (from `journal_rating_on`), never the subject's switch alone; `withoutRating` marks a journal that uses the distribution without the rating exam.
- A test that needs a rating exam in a journal of grades 0–4 turns the quarter's state on (`quarter_rating_states`), or the database refuses the exam.

## 2 November 2026: task 9.4e The Class teacher (Sinf rahbari) of grades 0–4

- **Role and rights**: `class_teacher`, the 16th role, has the Tutor's row in every area of the permission table (reading A, approved by the owner on #275); own class is read from the same `class_tutors` rows through `OWN_CLASS_ROLES` / `isOwnClassRole` (guard, class and group scope, journal, absences, rating, early warning, attendance today, timetable views, exports). Her teaching comes from a Teacher role she also holds. The Academic Vice Principal resets and locks Class teachers.
- **Database** (0152): the role in the checks of `assignments` and `feedback_reports`; a class of grades 0–4 takes a Class teacher and one of 5–11 a Tutor; one own class at a time per account (`class_tutors_one_class`); a role end ends her rows; a grade edit across 4 ↔ 5 refused while a row of the other role holds; the department exception for subjects of grades 0–4 only (profile, other branches, department moves). No row changed.
- **Web**: the Tutors part of a class of grades 0–4 reads "Class teacher" and offers its holders; one column "Tutor or Class teacher" in the lists and files; the staff and vacancy subject pickers offer subjects of grades 0–4 from any department; texts in three languages; the demo seed gives each class of grades 0–4 a Class teacher.

- **Tests**: every scope line of the route lists that lets in a Class teacher names a test run as one: the Tutor scope tests run once per own-class role (`OWN_CLASS_CASES` of `testing/own-class-cases.ts`; `publishedScene` takes a grade), and the class and group searches, groups, group members, timetable views, prints and home have Class teacher tests of their own.

Left out: rollover 4 → 5 (9.5b); rating exams in grades 0–4 (9.4f); a browser test of a grade 0 class with its Class teacher (the e2e seed has no class of grades 0–4; the web tests of the class page cover the part).

The next sessions must know:

- Own class is read with `OWN_CLASS_ROLES` or `isOwnClassRole`, never the Tutor role alone; `own-class-roles.test.ts` refuses it, and a table keyed by role that names `tutor` names `class_teacher` too.
- A test that gives a class a Tutor uses grades 5–11; `LoadKit.tutorOf` gives the role of the class's grade. A new Tutor scope test runs with `it.each(OWN_CLASS_CASES)` or gets a Class teacher case, and the scope list names it for both roles.

## 2 November 2026: task 9.4d Grade 0

- **Database** (0151): every grade check takes 0 to 11 (`classes`, `students`, `day_template_assignments` from and to, `calendar_entries`, `timetable_version_days`, `lesson_plan_masters`) and `subject_grades_valid` (the grades of a subject and of a teacher's subject); -1 and 12 stay refused. `calendar_entries_no_overlap` reads a whole-branch entry as grades 0 to 11, so a grade 0 entry beside a whole-branch one of its kind and date is refused (it refuses more, not less). No row changed.
- **One grade range**: `FIRST_GRADE` 0 and `LAST_GRADE` 11 with `GRADES`, `schoolGradeSchema`, `schoolGradeQuerySchema` and `schoolGradeTextSchema` in `packages/shared/src/grades.ts`; every grade schema of the package reads them. The rule engine keeps its own pair (`packages/timetable-rules/src/calendar.ts`), so a date where only grade 0 has lessons is a school day.
- **Web**: every grade picker and filter offers 0 to 11 from the shared lists ("0 London", "Grade 0", "0 класс", "0-sinf" from the existing texts).
- **Found on the way**: `z.coerce.number()` reads an empty `?grade=` as 0, and the router keeps the raw text of the address beside a route's parsed search. The grade query schema now takes a whole number or its text and refuses an empty one; the report and rating pages read the grade through `gradeOf`, which drops an empty one; the forms read a typed grade with `wholeNumber`, so an empty grade stays "required".
- **Demo seed**: 0 London in Demo Yunusobod, a short week of whole-class lessons; every demo subject is taught from grade 0 and every demo teacher has grade 0 among the grades taught (wider than the plan's "the subjects of that curriculum": one list for all, invented data); no Tutor (9.4e gives it a Class teacher). Run on a scratch database: 18 students, placed and published.
- **Tests of the checks**: `grade-range.database.test.ts` runs each check's own expression, read from the catalog, on -1, 0, 11 and 12, since a trigger refuses a wrong grade first on some tables (a master plan's grade must be one its subject teaches); rows of grade 0 are saved through the classes, students, subjects, day template, calendar, membership and load tests.

Left out: the Class teacher (9.4e), rating exams in grades 0–4 (9.4f), the 0 → 1 rollover (9.5b); the test helpers `testing/real-size.ts` and `testing/cells-kit.ts` still build a school of grades 1 to 11 (a size, not a rule).

The next sessions must know:

- A grade is read with the shared constants and schemas, never a hand-written 1 to 11; a list of grades read by place (`grades[4]`) is read by value instead, since grade 0 comes first.
- A number read from a query string or a typed field is never `Number()` or `z.coerce` alone where 0 is valid: `Number('')` is 0.

## 29 October 2026: task 10.1b Every speed target of `12` at three times the size

- **Speed run in two jobs** (`.github/workflows/speed.yml`): `build` builds and fills the school, `measure` restores its dump and prepares, reads, saves, searches and loads, with the preparation running every minute; a partial report after every branch, and a run out of time fails with "not measured". The small run does both phases in one process on every pull request.
- **Faster reads** (local, the school's size, 4 CPUs, one branch, prepared): closing checklist 3.4 → 0.31 s (prepared `closing` units per subject; the plan items without the progress walk; the lesson counts in a column of their own, 0148), attendance today 2.1 → 0.28 s, counts per teacher 1.45 → 0.33 s, plan progress 1.9 → 0.19 s (prepared `plan_progress` units), results page 1.64 → 0.78 s (one student's expected lessons only, 0147), the board 0.28–0.32 → 0.17–0.18 s (`blocksOfRows` groups the load once), the rest 0.04 to 0.3 s; the Vice Principal's home (nine reads at once) 0.81 to 0.96 s. Shared costs removed: the fingerprint of the school-wide tables (school change rows, 0143), JIT, the audit check of a read, freshness per lesson, and the planning of the commit check of lesson history on every request (0149, 0150: 30 to 97 ms → 3 to 5 ms). Indexes of 0144 and 0145 built without a long lock by an index-only migration kind.
- **Triple size** (Speed run 40989986438 on 0a4c3f3, the code of the head; finished 30 October 06:18 UTC). The build job passed, its own targets (opening the board, a saved move and the rest it measures) within target at triple. The measuring job failed with 41 errors, every target measured (no "Not measured" line). Within target alone at triple: the closing checklist, counts per teacher, attendance today, the personal-data report, searches, cell saves, publish. Missed alone (slowest repeat, ms, branch 1 / 2 / 3), each **Look first**:
  - The Academic Vice Principal's home: 2172 / 2168 / 2071, target 1000. Its nine reads include the early-warning list and the closing checklist; which read dominates at triple is not yet found (the run's report artifact, with its "Where the time went" section, cannot be downloaded from a cloud session).
  - Results page of a student (Academic Vice Principal): 1335 / 1419 / 1274, target 1000. 0.78 s locally at the school's size; the cause at triple is not yet found.
  - The rating of the classes: 4963 / 7427 / 6743; the rating list of a class: 4831 / 7372 / 7030; the early-warning list: 5114 / 7836 / 7485; the branch summary: 5155 / 7308 / 7009; target 2000 each. 0.2 to 0.35 s locally at the school's size. The `class_figures` unit planned for the ratings and the branch summary was not built (decision 7); the cause at triple is not yet found.
  - Under the 1,000-person load every read's 95th percentile was about 290 to 300 s (requests hanging to a ceiling of about 300 s) and many failed: search students 305 of 564, save all present 282 of 442, the journals list 301 of 518, open a journal for a quarter 285 of 446, and likewise the published weeks, the homes of every role and the two reports. This is the load gap below.
- **Gap, Look first: the load of `12`.** Under 1,000 users (one action each 5 to 15 s, about 100 requests a second) one API process saturates: at the school's size every action's median was 60 to 95 s, and the reports and the Tutor's home answered "updating" every time, since the saves of the load put their units behind faster than one preparation a minute catches up. The requests alone cost about 13 processor-seconds a second; one process on the runner's 4 processors cannot serve them, whatever a single read costs. Needs the owner: the load run against the shape of production (answer 4: two servers) or a load model of the school's own pace, and whether totals up to two minutes behind may be shown with "updated at" (`edge/system-behaviour`; a `/spec-change` on #42).

Left out: the `class_figures` unit (not needed at the school's size once the shared costs went; 0143 still allows the kind); a personal-data test over two partitions (only an index changed); attendance today's past days on a prepared unit (live at 0.28 s). **Open for the owner:** the six reads missed alone at triple (above) and the load target; the triple numbers come from the failed assertions of the job log of run 40989986438, the full report artifact was not read.

The next sessions must know:

- An index on a large or partitioned table goes in a migration of its own starting `-- migrate: no transaction` (`migrate.ts`), holding only `create index concurrently if not exists`.
- A new school-wide input of the prepared totals gets the triggers of 0143 and its name in `SCHOOL_INPUTS`; a change of a stored value's shape raises `PREPARED_SHAPE`.
- Request transactions run with `jit = off`.

## 29 October 2026: task 10.2b The sign-in-and-save check in a hidden Monitoring branch

- **Monitoring branch** (`branches.purpose`, 0142): built once by the owner's command `node apps/api/dist/monitoring/cli.js monitoring-branch` through the real routes (one class, three invented students, a test teacher, one lesson at 06:30 every day). Only the Super Admin and its own assignments reach it (the guard, `reachingBranch`); left out of the Super Admin notices, prepared totals, counts to Grafana, travel times and releases.
- **The check**: `monitoring/synthetic/sign-in-and-save.js`, a Grafana Synthetic Monitoring k6 script (sign in, today's lesson, switch a cell present/late, sign out), run in a test against the built branch; alert `SignInSaveFailing` (07:00 to 20:00, two failed runs or none).
- **Backup login**: the nightly export must read through Neon's read-only compute (`pg_is_in_recovery()`), else the run fails and nothing is stored.

Left out: running the command and the check on production, the Neon read replica and `sodiq_backup` (the owner, `docs/monitoring.md` steps 6, 9, 10); closing the Monitoring year (9.5a, 9.5b).

The next sessions must know:

- A new reader that lists every branch (a job loop, a target list) decides whether the Monitoring branch belongs (`purpose is null`); a guard that lets a school-wide role in reads `reachingBranch`.
- Until the owner does step 6 of `docs/monitoring.md`, every nightly backup fails on "read-only: no".

## 28 October 2026: task 9.3b-2 The reports of `08`

- **Reports** (Results → Reports): Attendance (counts and percent of the expected cells over held lessons, exempt apart, daily attendance of `edge/journal`; by class, by tutor or by day; date range up to 92 days, grade, class, subject, teacher, start time), Results table, Subject mastery, Journal discipline (with the items behind each count and the rating exam's late entries) and Timetable load (lessons against planned load, the total across branches against the contract; classes against the load; rooms; the engine's free periods; invigilations apart). Each has its Excel file, logged.
- **Permissions** approved by the owner on #260: areas `attendance_report`, `results_reports`, `timetable_load`, `export` on `journal_discipline`; the first two class-scoped for the Tutor.
- **Prepared totals**: a new unit kind `attendance` per journal and quarter (0141); the results reports read the `outcomes` units, the discipline report the `statuses` units. The quarter-progress card shows the school days passed (`schoolDays` on the closing checklist).

- Small speed run: the load report of a week 45 to 78 ms and the plan reports 70 to 207 ms, worked out on read (decisions 9 and 10); the new reports give the same figures prepared as from source; a branch now prepares 352 units in 32 s (228 in 23 to 27 s before the attendance unit).

Left out: the plan reports on prepared totals (decision 10: measured on read, well under 2 s); the triple and full speed runs (by hand on `main`); tests named in the plan but not built, listed in the report of #260.

The next sessions must know:

- A report reading the attendance of a range reads `preparedAttendance` (`results/prepared/read.ts`); a lesson counts once held, decided at preparation with the next lesson start as `next_change_at`.
- "Period of the day" is the lesson's start time in branch time, not a slot number (no stored number exists).
- The load report's room use is of the lesson slots of the week's day templates (`lessonSlotsOf`).

## 28 October 2026: task 9.3b-1 Prepared totals

- 9.3b split (decision 1, Look first): this part prepares the report totals and moves the reads 10.1 found slow onto them; the new reports of `08` are 9.3b-2, which changes the permission table and waits for the owner.
- **Change rows** (0140): statement-level triggers on every branch table the preparation reads write `report_changes` (journal and quarter where the row names them, else the whole branch) in the change's transaction. School-wide inputs (subjects, staff and the rest of `SCHOOL_INPUTS`) are fingerprinted instead.
- **Preparation**: the job `results.prepare_totals` (every minute, worker) prepares per branch the units behind (`outcomes` and `figures` per quarter and subject, `statuses` per quarter and journal) with the same readers as before (`apps/api/src/modules/results/prepared/`). A unit is behind when a change row was not visible in its preparation's snapshot, when `next_change_at` (the next lesson start, the next midnight while the quarter runs) has passed, or when the school-wide inputs differ.
- **Reads**: the rating lists, the early-warning list, the branch summary, attendance today, the lessons of today and the counts per teacher read the fresh units and calculate the behind ones from source; each answer has `prepared: { updatedAt, updating }`, shown by `PreparedStamp` with a Refresh button (no timer).
- Small speed run: the moved reads 55 to 330 ms once prepared; right after a weight change (every unit behind) 1.3 to 2.8 s; a preparation of a small branch (228 units) 23 to 27 s; cell saves unchanged (46 to 78 ms). The triple and full runs are by hand on `main`.

Left out: the reports of `08`, their exports and permission areas, and the plan reports on prepared totals (9.3b-2); the triple and full speed runs (by hand on `main`).

The next sessions must know:

- A reader that the preparation calls (`unitValue` in `units.ts`) and that starts reading a new table fails the inputs check of the speed run: watch the table in a migration (`report_watch` kinds of 0140: lesson, journal, plan, rating entry, branch) or add a school-wide one to `SCHOOL_INPUTS`.
- A figure that changes with the clock is never stored: store its facts and moments and decide on read (`statusOfFacts`), or give the unit a `next_change_at`.
- After a branch-wide change (a weight, a membership, an exemption) every unit of the branch is behind until the next run: the reads are as slow as before for a minute or two and say "updating".

## 28 October 2026: task 10.2a Backups, restore drill and alerts

- 10.2 split (decision 1, Look first): this part is the backups and the alerts; the hidden Monitoring branch and the sign-in-and-save check are 10.2b.
- **The daily export**: `.github/workflows/backup.yml` (every night at 02:30 Tashkent and by hand, environment `backup`, the concurrency group of the production deploy) dumps production, creates the roles the dump names in its own PostgreSQL 18 (`backup-roles`), restores with owners, grants and row filters, compares every table (`backup-compare`), then stores `daily/<date>.dump` in R2 and marks `sodiq_backup_last_success` in Grafana (`apps/api/src/deploy/backup*.ts`). Proved in the session on a new local cluster from a dump of `sodiq_dev` (174 tables, 449 policies, grants restored); not proved against Neon and R2 (the owner's first run).
- **Restore**: `docs/restore.md` (a side copy from Neon's history or from the R2 dump, read as `sodiq_app` with the branch filter, repaired through the app; a full restore; the monthly drill), `docs/go-live/restore-drills.md`. The R2 path (a database `sodiq_restore` owned by `sodiq_migrator`, `pg_restore --no-owner --role`) proved locally.
- **Numbers and logs to Grafana** (`apps/api/src/monitoring/`): per-minute request counts and durations by method, route pattern, status class and branch; a heartbeat of the API and the worker; request log lines and the services' own log lines shipped to Loki; every minute the worker's `monitoring.counts` job pushes per branch the refused saves, failed exports, the newest finished nightly check and its differences, the newest daily work, the first-slot numbers with their four-week baseline, and the failed jobs per name and branch. All off without the five `GRAFANA_*` variables.
- **Alert rules**: `apps/api/src/monitoring/alert-rules.ts`, written to `monitoring/grafana/alert-rules.yaml` by `pnpm --filter @sodiq/api monitoring:rules`; 19 rules, imported by the owner.
- **Export files cleanup**: the daily kind `journal.exports_cleanup` (03:00) removes the files of expired and failed branch exports, sets `file_removed_at` and writes `journal.export_file_removed` (0139).
- **Source maps**: `@sentry/vite-plugin` in the web build when the token is given (a Render Secret File in the image build); maps never served.
- `docs/monitoring.md`: the owner's setup in order and what to do at each alert.

Left out: the Monitoring branch, the check, Telegram, the owner's daily report, a read-only backup login (10.2b's From lines); the first run of the Backup workflow and the first restore drill (the owner); a server rule for the 0.2 s move check (the check runs in the browser).

The next sessions must know:

- A new series is added to `MEASUREMENTS` of `series.ts`; a rule reads only those (`alert-rules.test.ts`). After changing `alert-rules.ts`, build the API and run `pnpm --filter @sodiq/api monitoring:rules`, and tell the owner to import the file again.
- A route named in a rule (the saves, publish, close, the reports) that is renamed fails `alert-rules.test.ts`: change the rule with it.
- `PhotoStore` has `deletePrefix`; a test store implements it.

## 28 October 2026: task 10.1 Speed tests

- `speed.database.test.ts` builds the invented school (`SIZES.triple`: 3 branches of three times a real branch, 240 classes, 6,000 students; doubles in the curriculum), publishes it, fills a year of journals through `Transactions.run` with every trigger on (`speed-data.ts`), adds two exemptions per class, and times every target of `12` through the routes, then 1,000 users for 10 minutes (`load-run.ts`); small on every pull request, `SPEED_SIZE=triple` in the new workflow **Speed** (by hand and Sunday 22:00), `SPEED_SIZE=full` by hand. At triple it fails on a missed target.
- Fixed: the drag check (`candidateChecker`: the neighbours by the engine's keys, indexed once per drag; 67 to 86 ms for 34 slots at full size, was about 0.85 s); the early-warning list answered 500 on a year of lessons (over 65,535 statement parameters); the Teacher's home card judges only the reader's own journals. Browser target and release-checklist lines added.
- Measured at the school's own size on 4 CPUs (28 October): saves 50 to 89 ms, a quarter's journal 375 ms, search, setup, people and the board within target; the publish check 2.1 to 2.6 s (accepted, answer 5); a publish 43 to 47 s (target 60 s); pair locks 794 in a publish at `max_locks_per_transaction` 64: fits.
- **Gaps, with their plan.** (1) The reads worked out on read are 4 to 37 s (early warning, the Vice Principal's and Principal's homes, rating, branch summary, counts per teacher, attendance today): prepared totals, a From line on 9.3b; under 1,000 users they hold the server, so the Speed run stays red until then. (2) Data volume: cells and history do not reach three times the estimate (the filler writes about 2,700 cells a second with the triggers on; one classwork a lesson fits the 5 hours), and dated lessons follow the timetable (about 245,000 against 510,000); re-run with the pilot's real counts. (3) "Open any page" is the server's answer; the download and drawing on Wi-Fi and mobile data are a hand check in the release checklist until the browser tests run on the built app.
- Left out: the run on the test environment (Neon storage and a secret: the owner); prepared totals (9.3b).

The next sessions must know:

- `checkCandidates` and `candidateChecker` check a candidate among the placements that share a key of `NEIGHBOUR_KEYS` with it; a new rule that reads placements together by another key widens that list, or the property test of `check.test.ts` fails.
- A statement takes at most 65,535 parameters: a list that grows with students times lessons goes in one array parameter (`= any($1::uuid[])`).
- The first triple run happens on `main`; read its artifact `speed-report` and fill the Speed numbers into the report of 9.3b.

## 27 October 2026: demo data for the test environment (asked for by the owner, not a build-plan task)

- The owner asked for "full mock data" on the test environment, to try every feature live. `apps/api/src/testing/demo/` builds an invented school through the real application (the routes, with the clock set to each moment a person would act): setup, staff with accounts for the nine givable roles, students with parents, classes with Tutors, groups and halves, the load, a timetable placed by the seed placer of the real-size run and published, the plans of the first quarter, and every school day's attendance and numbers up to yesterday, with a forgotten day, an unlock request, an exemption and the reasons of absence. `docs/deploy.md`, Demo data, lists what it holds.
- The workflow **Demo data on the test environment** (`.github/workflows/demo-data.yml`, by hand on `main`, `REPLACE` typed) builds it in its own PostgreSQL, then replaces the whole test database with the dump (`db/demo/clear-for-restore.sql`, then one transaction) while the test services are suspended. The owner chose the replacement on 27 October: the same seed over the network to Neon makes about 960,000 queries, 3 to 5 hours from a GitHub runner. `demo-workflow.test.ts` keeps the run to the test environment, main and the typed confirmation.
- `real-size.ts`: `asVice`, `gridOf`, `placeDraft` and `confirmSteps` take a `RunKit` (the server and the migrator), so the demo uses them without a test database.
- Proved in the session: the seed on a local database (about 6 minutes), the dump loaded over another database that held older rows, and the API on the result (a demo account signs in). Not proved: a run against Neon and Render (the session has no access to them); the owner's first run is that proof.

The next sessions must know:

- The demo's structure (groups, load rows, availability, pattern blocks) is written by the migrator as the real-size run writes it; people, accounts, plans and journal entries go through the routes and are audited.
- A new migration needs nothing here: the demo is built on the commit's own schema. A route whose body changes may break the seed: run `DEMO_PASSWORD=demo-password-2026 pnpm demo:seed` on a fresh `sodiq_dev` after such a change.

## 27 October 2026: task 10.4 Production and the go-live checklist

- Production is ready to be brought up by the owner: `Dockerfile` (API and worker with Chromium, so Print and PDF work), `render.production.yaml` (`sodiq-api` 2 × Standard, `sodiq-worker`, Frankfurt, `app.sodiqschool.uz`), `.github/workflows/deploy-production.yml` (started by hand on `main`: the job `image` builds the image and makes a PDF in it; the job `deploy` waits for the owner's approval, refuses outside the release window and for a commit that did not pass `checks`, `e2e` and `deploy-test`, then migrates, deploys and smoke-tests). New deploy commands `window`, `release-check`, `pdf-check` (`apps/api/src/deploy/`).
- `docs/deploy.md`, Production: the one-time setup in order (Neon, Sentry, R2, Render, DNS, GitHub environment, the image check, the first deploy, the first Super Admin) and how a release runs and is taken back.
- `docs/go-live/checklist.md` (go-live), `pilot.md` (pilot from 28 October: groups, order of data entry, the Friday comparison of ten students), `release-checklist.md` (the Academic Vice Principal's team on the test environment).
- Not proved in the session: the Docker build itself (no Docker daemon in the cloud VM). The PDF check made a real PDF with the session's Chromium; the image is proved by the owner's run with "Only build the image" before the first deploy.
- Left out: monitoring, the daily export and the restore drill (10.2); speed tests (10.1); email (answer 16); the solver on Render (5.10, 5.11: no automatic generation in the pilot).

The next sessions must know:

- Production is reached only through Deploy production, which the owner starts; no session connects to its database or reads its data or logs.
- A change of `Dockerfile`, `render.production.yaml` or `deploy-production.yml` is checked by `docker-image.test.ts`, `render-blueprint.test.ts` and `deploy-workflow.test.ts`; a new runtime file the API reads outside `dist` (like the letterhead logo) must be copied into the image.
- From the pilot, a migration that changes existing rows, any change to `packages/calc` and any change to permissions stop a task (`CLAUDE.md`).

## 27 October 2026: task 10.3b Permission and security review: records of another branch by id

- `ROUTE_IDS` (`apps/api/src/testing/route-id-list.ts`, one file per module in `route-ids/`) names for each of the 789 ids of the 372 routes that take one (path, query or body, read from the OpenAPI document by `inputIdsOf`, uuid fields included) its record, its kind (`branch`, `school`, `own`, `none`) and the tests that send another branch's id and an unknown one; `route-ids.test.ts` holds it complete. New 404 tests in `other-branch-ids.test.ts` of setup, people and classes and `exemptions-other-branch-ids.test.ts`; many existing ones widened (both ids, every table the route writes, used request keys); kit `id-refusal-kit.ts`.
- Fixed to answer 404: closing decisions (`students`) and recalculation apply (students and subjects, before the key), the staff check (`staffRecordId` of another branch), an unknown subject of a role or a branch-move group, exemption choices (the student never checked; five previews dropped the choices unchecked; the create's key repeat).
- `docs/security/permission-checklist.md`: the rule, its accepted risk and the generated table "Records of another branch by id"; complete for the owner to sign (10.4).
- Left out: nothing of the Build line.

The next sessions must know:

- A new route with an id, or a new id field of an input, needs a line in `apps/api/src/testing/route-ids/<module>.ts` with its 404 tests (and its repeat test for a request key); `route-ids.test.ts` fails otherwise. Then `pnpm security:checklist`.
- Subjects, branches, divisions and departments are `school` records (`SCHOOL_RECORDS`); a `school` line may name a test of an unknown id.

## 27 October 2026: task 10.3a Permission and security review: limits inside the routes, headers, checklist

- `ROUTE_SCOPE` and `route-scopes.test.ts`: every route that lets in a scoped role (130) names each role's limit and the tests that prove the refusal; 40 routes carry `narrower` lines of roles held to less inside the route (145 routes in the list). New refusal tests in `scope-refusals.test.ts` and `narrower-refusals.test.ts` of journal, plans, people, results, timetable and access. `ROUTE_ACCESS`, `STEP_ROUTES` and `PUBLIC_ROUTES` moved to `apps/api/src/testing/route-access-list.ts`.
- Security headers on every answer (`apps/api/src/http/security-headers.ts`). The mail log writes the subject only. `GET /api/plans/windows` shows an extension to its teacher and the whole-branch readers only.
- `docs/security/permission-checklist.md` for the owner to sign: rules with where they are enforced and proved, accepted risks, hand checks, and tables written by `pnpm security:checklist`.
- Left out: the 404 tests of records of another branch by id (10.3b); the hand check of the headers in the four browsers and the providers' encryption at rest (10.4, From line); Sentry's address of another region in `connect-src` (10.2, From line).

The next sessions must know:

- A new route with a Tutor, Teacher, Head Teacher or Senior Head Teacher among its roles needs a line in `apps/api/src/testing/route-scopes/<module>.ts` with its refusal test; `route-scopes.test.ts` fails otherwise. Then run `pnpm security:checklist`: `permission-checklist.test.ts` fails while the checklist's tables differ from the code.
- A new script or style source of the web app (a CDN, a monitoring service) goes into `CONTENT_SECURITY_POLICY` with its test; the browser tests run on Vite's server and never see the policy.

## 26 October 2026: task 9.4c A UID typed in any form

- Migration 0138: `student_uid_valid` (1 to 20 characters, no space or invisible character) replaces the seven-digit checks of `students`, `student_uids` and `student_merges`; generated `uid_key` (`student_uid_key`, upper case with `pg_unicode_fast`) on `students` and `student_uids`, unique (`students_uid_key_idx`, `student_uids_uid_key_idx`); `students_uid_held_fkey` over `uid_key`; `student_merged_uid_holder` by key.
- `studentUidSchema` removes spaces and invisible characters and keeps the case; `studentUidKey`; the grade's sets, `uidOutsideSet`, `confirmUidSet` and `uid_set_mismatch` are gone. The create, the correction (a case-only change allowed), the merge search and Ctrl+K compare by key.
- Web: no set warning; the UID fields take letters with the note `people.students.uidFormat`; `errors.student_merge_not_found` says "check it". Browser test `people.spec.ts` saves "SI9999001" and is refused "si 9999001".
- Left out: nothing of the Build line.

The next sessions must know:

- A typed UID is compared in SQL by `uid_key = student_uid_key(<typed>)` (`uidKeyOf` of `students.service.ts`), never by `uid =`; in code by `studentUidKey`.

## 26 October 2026: task 9.4b Home pages

- `packages/calc` (version 7): `dailyAttendance` (cells marked present or late over marked cells of non-exempt students, unmarked counted apart), `attendanceBelow` and `absentNow`. No migration.
- Areas `attendance_today` (Super Admin, Head Tutor, Spiritual Vice Principal, Tutor, class-scoped) and `branch_summary` (Super Admin, Principal). Routes `GET /api/journal/attendance-today`, `GET /api/journal/lessons-today` (`journal_discipline`), `GET /api/results/branch-summary`, `GET /api/timetable/conflicts-summary` (`timetable`); `GET /api/results/early-warning` narrows with `for=own_journals` or `classId` (an own class of the Tutor, 403 otherwise).
- Web: the first screen of every role of `08` (`home-page.tsx`, `home-cards.tsx`); texts under `home.attendance`, `home.earlyWarning`, `home.requests`, `home.journals`, `home.tutorClass`, `home.vice`, `home.summary`; handbook `08-results.md`, The home pages; browser test `home-pages.spec.ts`.
- Left out: the Free now board on the Academic Vice Principal's home (From line on 5.7c); the speed at the real size (From line on 10.1); the school days passed of the quarter (From line on 9.3b).

The next sessions must know:

- The default answers of the home cards are in `SHELL_ANSWERS` of `apps/web/src/testing/render-app.tsx`; a test that needs another answer gives its own.

## 26 October 2026: task 9.4a Early-warning list

- `packages/calc` (version 6): `currentWorkFigure` (the quarter result without the exam), `ownGradedWorks`, `currentAbsenceRun`, `earlyWarningReasons` with `MIN_GRADED_WORKS` 5. Migration 0137: `early_warning_handled` (append-only, carried by a student merge).
- Area `early_warning` (`view` for nine roles, `edit` for the Teacher, the Tutor and the Super Admin). Routes `GET /api/results/early-warning` and `POST /api/results/early-warning/handled` (audited `early_warning.handled`; 409 `quarter_closed`, `early_warning_not_listed`); worked out on read (`apps/api/src/modules/results/early-warning.service.ts`).
- Web: `/results/early-warning` (Results menu; linked from the rating), the side panel with the trend and "Mark handled"; texts under `results.earlyWarning`; handbook `08-results.md`; browser test `early-warning.spec.ts`.
- Left out: the early-warning parts of the home pages (9.4b, From line); the speed at the real size (From line on 10.1).

The next sessions must know:

- The list of a reader is `listIn` of `early-warning.service.ts`; 9.4b's home pages read the same route (own journals, own class, the branch) rather than judge again.
- The figures are rounded once for the list (`reasonFigure`); `early_warning_handled.figure` stores that rounded figure.

## 26 October 2026: task 9.3a Rating

- `packages/calc` (version 5): `ratingPlaces` (exact order, 1, 1, 3), `oneDecimal`, `subjectsFigure` (the mean of the subjects with a number, their count, "fewer subjects"), `classFigure`. No migration.
- Area `rating` (`view`, `export`, eight staff roles; class-scoped). Routes `GET /api/results/rating/choices`, `/subject`, `/class`, `/classes` and `POST /api/results/rating/export` (Excel stamped "Provisional" or "Final", audited `rating.export`); the scope is decided in the route. A closed quarter is read through `storedRecordsOf` (`apps/api/src/modules/results/stored-records.ts`), shared with the student's Results tab.
- Web: `/results/rating` (the "Results" menu item, `MENU_AREAS.results`), the three lists with year, quarter, grade and language; texts in three languages under `results.ratingList`; handbook `08-results.md`; browser test `rating.spec.ts`.
- Left out: the speed at the real size (From line on 10.1); "Own position" (Release 2).

The next sessions must know:

- The rating's outcome of a student and subject is that of the journal of the last membership in the quarter (`outcomesOf`, `rating.service.ts`); the one-subject list takes the requested journal's own.
- `results.rating` holds the rating exam's texts; the rating page's are under `results.ratingList`.

## 25 October 2026: task 9.2d Outcomes of "not covered" items and the carry at closing

- 0136: `lesson_plan_outcomes` (one each time an item is not covered in a journal and quarter, append-only; `merged` with the row's date, `carried` with the copy, `dropped` with a reason; `automatic` for the close's carry; refused in a closed quarter, and `carried` from the last quarter or into a closed one) and `lesson_plan_tray` (the "carried in" copies, kept by journal and quarter; moved to the copy by a separation); `quarter_next`.
- Routes: `POST /api/plans/journals/:journalId/not-covered/:itemId/merge`, `.../carry`, `.../drop` (`plan_requests` `edit`, the approver of the owner's requests, never the owner) and `POST /api/plans/journals/:journalId/carried/:itemId/place`; the plan answers `carriedIn`, `outcomes`, `canDrop`, `carryClosed`; the queue edit and "Clear" refuse `plan_not_covered_drop` for an item past the last row of any journal of the plan.
- The close and a journal's re-close carry the unresolved items before the closing row (`carryUnresolved`, `closing.service.ts`), audited `plan.not_covered_carried`, the answer's `carried`; the checklist's blocking `plan_not_covered` where no carry is possible (last quarter, or the next one closed), journals that ended inside the quarter left out. The progress report, the checklist and the plan export count the tray. Web: the not-covered list with Merge, Carry and Drop, the "Carried in" tray with Place, the outcomes; texts in three languages; handbook `07-lesson-plans.md` and `08-results.md`.
- Left out: nothing of the Build line.

The next sessions must know:

- "Not covered" is an item past the last row of its journal **or** in its tray (`notCoveredItemIds` / `trayCounts` of `apps/api/src/modules/plans/plan-outcomes.ts`); a writer that takes an item out of a journal's list goes through `leaveNotCovered`, which closes the gap past the last row and clears an item no journal holds.
- A copy of items must also carry the journal's tray when it separates (`separateTray`).

## 25 October 2026: task 9.2c Reopening and the nightly check

- 0135: versions of a quarter's results (`quarter_closings.cause`: `close`, `journal_close`, `recalculation`; the in-force index restricted to `close`), `quarter_reopenings` (whole branch or one journal, 1 to 14 days, `open_until` from the moment), `quarter_is_closed` with a passed reopening, `quarter_journal_open_guard` and `lesson_journal`; the journal guards, the judge, the unlock coverage (decided before a close never covers it) and the decisions follow a reopening; exemptions apply the closed part when every journal reached is reopened (`exemption_quarter_applies`); `result_checks` / `result_check_differences`, `scheduled_runs`, `lesson_lock_notices`, the forced-delete purge, pg-boss's schedule rights.
- Routes: `POST /api/results/closing/:quarterId/reopen`, `POST .../journals/:journalId/close`, `GET .../recalculation`, `POST .../recalculation/apply` (`results_recalculation`, Super Admin); the checklist answers the reopenings, the changed results, the reopened journals with their items and the latest check; the close after a reopening stores the changes. Readers take the record in force (`recordsInForce`) and read a reopened journal live; the day view's `quarterClosed`.
- Daily work (`apps/api/src/modules/results/daily/`): pg-boss cron `schedule.tick` every 15 minutes; per branch at 02:00 the nightly check and the purge, at 07:00 the missed-check alert, the closing reminder, the plan reminders and "about to lock". Web: reopen dialog, reopened-journal panels, changed results, "recalculate and compare" on `/results/closing`; texts in three languages.
- Split (Look first): the outcomes of "not covered" items and their carry at closing are 9.2d.
- Left out, with From lines: the phone alerts of the check (10.2); the closed-year correction (9.5a).

The next sessions must know:

- A closed quarter's figures are the record in force: `recordsInForce` of `closed-quarters.ts` (the highest version in force holding one); `closingOf` / `closedQuarters` read the branch close (`cause = 'close'`); writes ask `quarter_is_closed` / `quarterClosedNow`, a journal's own rows `lockOpenJournalQuarter`.
- A new daily kind is a row of `DAILY_WORK` (`daily-jobs.ts`) and of `scheduled_runs_kind_check` (a migration).
- Test fixtures reopen with `reopenQuarter` and close a journal again with `closeJournalAgain` of `apps/api/src/testing/closing-kit.ts`; `closeQuarter` stores the names of the year's journals.

## 25 October 2026: task 9.2b Closing a quarter

- 0133: `quarter_closings` (the close in force: no `reopened_at`), `quarter_closing_journals` (names as they were), `quarter_final_results` (`FinalQuarterRecord` only, append-only, merge carry); `quarter_open_guard` / `quarter_days_open_guard` and a guard on every table a closed quarter freezes; `journal_lock_moment` capped at the first close; 0134 checks an end set on an open-ended student status to the end of time. Route `POST /api/results/closing/:quarterId/close` (`quarter_closing` `edit`, request key).
- Every From line's refusal (409 `quarter_closed` or its own code) in the services, each with a route test; exemptions apply the open part only (`closedPart` in the preview). Readers: the student results and the journal grid read a closed quarter from its record (`storedQuarterOutcome`) and answer the year once quarter 4 is closed; files of a closed quarter say "Final"; the grid shows "Quarter closed" and takes no entry. Web: the close dialog and the closed state of `/results/closing`; handbook `08-results.md`.
- Left out, with From lines: reopening, per-journal reopening, the carry of "not covered" plan items, the day view's correction kinds (9.2c); the rating's reading of stored results (9.3a); the alert of a failed close (10.2).

The next sessions must know:

- A writer of a row that feeds a quarter's results calls `lockOpenQuarters` / `lockOpenQuarter` (`apps/api/src/modules/setup/closed-quarters.ts`) in a statement before its first row lock, after its 404/403 reads; the 0133 guards refuse the same in the database (`quarters_closed`).
- A closed quarter's figures come from `quarter_final_results`, never from the entries.
- Test fixtures close a quarter with `closeQuarter` of `apps/api/src/testing/closing-kit.ts`; build the rows dated in it before, since the guards refuse them after (the migrator too).

## 25 October 2026: task 9.2a Closing checklist

- 0132: `quarter_result_decisions` (one per student, subject and quarter; cleared is `null`; moment from the transaction; no write in a closed year). Area `quarter_closing`. Routes: `GET /api/results/closing`, `PUT /api/results/closing/:quarterId/decisions`, `POST .../journals/:journalId/decisions`, `POST .../plan-periods/end`, `POST .../remind` (`closing.service.ts`).
- Every reader of a quarter result passes the stored decision to `studentQuarterOutcome` (`quarter-decisions.ts`); `quarter-outcomes.ts` holds the outcomes of a quarter's graded journals (the grade preview is built on it). Web: `/results/closing` (from the Journals page), "Not assessed" and "kept" in the grid and its files, the reminder notice.
- Left out, with From lines: the close, "lock now and close", acknowledged warnings, the result at leaving stored, the closed-quarter refusal of a decision (9.2b); the daily reminder after the last day (9.2c).

The next sessions must know:

- The checklist items are worked out on read (`ClosingService.itemsOf`); a new blocking item goes into `CLOSING_BLOCKING` of `packages/shared/src/closing.ts`.
- A student is listed under the journal of the latest membership of the subject in the quarter (`listedJournalOf`); a student at leaving never.
- The journal figure of a number has `kept`; a fixture of a grid answer sets it.

## 25 October 2026: task 9.1 Quarter results and the student results page

- No migration. Routes: `GET /api/results/students/:id` (Results), `/attendance`, `/lessons` (the lessons behind a figure), `/tabs` (`students` `view`, each subject only to a reader of its journal, `student-row-reading.ts`); `POST .../preview` of a quarter's late and skipped values, of a quarterly distribution and of the copy; the three writes take a `reason` (`reason_required` for a change of stored values) and a weights change tells the subject's teachers (`setup.quarter_weights_changed`).
- `gridWeights` takes only rows of the quarter's switches and rounds; the start quarter's "from <date>" is shown by the grid, its files, the result at leaving and the student results. Web: the Results and Attendance tabs, the lessons dialog, the reason dialog of the weights and values forms; handbook `08-results.md`.
- Left out, with From lines on 9.2b: the year result once the fourth quarter is closed (today once the year is closed), stored results and their `students` reference.

The next sessions must know:

- A reader of a student's figures across journals decides the scope with `studentRowReading` (a Tutor of the student's class reads a group journal's row whole).
- A change that alters results previews by running its write and rolling it back (`PreviewDone`), counting with `quarterGrades`/`compareGrades` of `apps/api/src/modules/results/grade-changes.ts`.
- The year result is answered only to a reader of the subject in every quarter with a result.

## 25 October 2026: task 8.9 Journal exports and the support view

- 0131: `journal_save_refusals` (append-only, by month: the refused saves of attendance, numbers and rating entries, recorded by `SaveRefusals` after the refused transaction) and `journal_exports` (one queued per person and branch; the 24 hours of the link written by the trigger).
- Routes: `POST /api/journal/journals/:journalId/export`, `GET/POST /api/journal/exports`, `GET /api/journal/exports/:exportId/file` (`journal` `export`), `GET /api/journal/support` (`journal_support`). The job `journal.branch_export` runs without a runner transaction (`handleWithoutTransaction`) and reads one snapshot (`Transactions.run(…, { snapshot: true })`). Web: Print/PDF/Excel on the journal, the Export of the branch page, the Support view page (also from a cell's history); handbook `06-journal.md`.
- Left out, with From lines: "Final" stamps of closed quarters (9.2b); cleanup of expired export files and the alerts over refused saves and failed exports (10.2).

The next sessions must know:

- A file of a journal is written from `JournalGridReader.gridIn` with the reader's access and calculates nothing (`journal-export.ts`).
- A job that calls a store defines `transaction: 'none'` and is registered with `handleWithoutTransaction`; it opens its own short transactions and decides from stored state.
- A new route that saves cells naming students wraps its call in `SaveRefusals.recorded`.

## 25 October 2026: task 8.8 Plans in the journal

- 0130: `journal_lesson_deliveries` ("topic not delivered"), `journal_homework_not_given`, their history `journal_delivery_history`, the copy's `lesson_plan_items.not_delivered_from`, `lesson_plan_work_openings` (a work an approved request adds to a held lesson opens its column; the cells and works guards take it with `app.plan_request_id`), `subject_plan_minimums`; "not given" against data is refused both ways in the database.
- Routes: `GET /api/journal/lessons/:lessonId/card`, `PUT .../delivery`, `PUT .../homework-given`, `GET/PUT /api/plans/minimums`, `GET /api/plans/reports/{completeness,progress,requests}`, `POST /api/plans/reports/export` (area `plan_reports`), `POST /api/plans/journals/:journalId/export` (`plans` `export`). The grid answers each lesson's number, topic and "not delivered"; a lesson cancelled after its date loses its marks in the follow. Web: header number and topic, the lesson card (the works dialog opens from it), lesson mode's top lines, the Plan reports page, the minimums on the windows page, the plan's Print/PDF/Excel and its marks.
- Left out, with From lines: the closing checklist's minimum and "not covered" warnings (9.2a); prepared totals of the reports (9.3b).

The next sessions must know:

- A reader of a lesson's work columns goes through `journalsColumns`: it leaves out homeworks marked "not given".
- A write of a planned homework's journal row takes its `lesson_plan_works` row `for no key update` first (`rowOf`), as "not given" does.
- A copy of a plan's items into another plan drops `not_delivered_from`; a separation keeps it (`copyItems`).

## 24 October 2026: task 8.7 Lesson status, reminders and the discipline report

- 0129: `journal_cells.not_graded` (a work cell with no number, kept in the history before and after, ended by a number or a clear), `journal_orphan_assignments` (a teacher named for 1 to 7 days on an orphan lesson; `journal_edit_judge` takes that person's write after the lock as a late entry with `orphan_assignment_id` in the histories).
- The status of a held lesson (`lessonStatusOf`, `packages/shared/src/lesson-status.ts`) from one reader, `lessonStatuses` (`journal/lesson-status.query.ts`, the columns of many journals in one pass, `journalsColumns`), and who a lesson counts for, `lessonsCounted` (`lesson-counted.ts`): on the grid, the teaching home, the timetable views, the reminders, the counts per teacher and the orphan lessons.
- Routes: `POST /api/journal/lessons/:lessonId/not-graded` (undone by the page's undo), `GET /api/journal/reminders` (the grid carries its own `reminders`), `GET /api/journal/discipline` (area `journal_discipline`), `GET /api/journal/orphans`, `POST .../orphans/:lessonId/assign`, `POST .../orphans/assignments/:assignmentId/withdraw` (area `journal_orphans`). An open optional or reopened cell of a locked lesson now takes its mark or number through the routes (From 8.6). Web: the status in the journal header, on the home ("3 of 5 lessons complete") and the timetable; "Not graded" in the lesson's works; the reminders panel; the Journal discipline and Orphan lessons pages; handbook page `06-journal.md`.
- Left out, with From lines: the notice "lesson about to lock" (9.2c), the Academic Vice Principal's home (9.4b), prepared totals, export and the lessons behind each count of the report (9.3b); the closing checklist's statuses (9.2a); plan reports (8.8).

The next sessions must know:

- A reader of the status calls `lessonStatuses`; never decides "complete" or "waited for" on its own.
- A reader of "who a lesson counts for" calls `lessonsCounted` (the substitute, else the owner on the date, `none` for nobody).
- A late entry under an orphan assignment has `unlock_id` null and `orphan_assignment_id` set; the counts per teacher take only lines with the teacher's own unlock.

## 24 October 2026: task 8.6 Transfers and leaving inside the journal

- 0127: `journal_voids` (every value a move, a leaving, a branch-move accept, a return or a merge voided, with its reason, to give back), `journal_optional_cells` (the held lessons a late move, accept or return opens in the new journal until 00:00 after the seventh day; the cells guard takes a person's write there as a late entry), `changed_how` `leaving` (and `transfer` on comments and rating entries), the void's reason in the history line (`app.void_reason`), `lesson_student_member`, `journal_former_member_names` (SECURITY DEFINER, names and UID), the comment trigger takes the memberships `for share`. 0128: the merge carry of cells, comments and rating entries by `student_id` (the triggers split into insert and update parts; `journal_merge_carry`), the kept record's empty cell deleted under a carried value, the forced-delete stores rewritten (`forced_deletes_merge_carry`).
- Writers: class and group moves, their change, cancel and undo, the leaving with its cancel and undo, the return, the branch-move accept and the merge run between `followJournal` and `settle` (`journal/journal-entries.ts`): a move dated today over an entry of today is refused `journal_entries` (not voidable); a late one lists the entries and voids them with `journalEntries` (`seen` and a reason; `changed` when the list moved); a leaving voids absences and zeros by itself; an undo is refused `move_has_entries`; a take-back gives the values back. The merge lists the entries on the days it cuts (`student_merge_journal_cut`) and refuses data of both records on one key (`student_merge_journal_overlap`).
- Grid and results: `subject-quarter-lessons.ts` reads a student's lessons across the class and group journals of the subject in the branch and year; the grid uses it for the students whose rows do not cover the quarter (`carriedIn`, `leftSubjectOn`, `atLeaving`, N per school day); former members of another branch are named folded; optional cells carry their marker. `GET /api/people/students/:id/leaving-results` works the result at leaving out on read.
- Web: the void dialog in the class and group move, leaving, accept and merge forms; the carried-in marker, the folded labels and the optional marker on the grid; "Results at leaving" on the student record.
- Left out, with From lines: the optional cells in lesson status and reminders (8.7), the support view of voids (8.9), the final record at leaving at the close and the "left the subject" decision (9.2a), the early-warning list across journals (9.4a). Typing into an optional cell of a locked lesson in the browser (the server takes it; the grid shows the marker) is left for 8.7, with the status of optional cells.

The next sessions must know:

- A writer that changes a student's class or group rows runs `followJournal` before the write and `settle` (or `giveBack`) after it; never cut rows under data without it.
- A cell, comment or rating entry changes its student only by a merge of the transaction (0128); the histories stay under the old id.
- A student's figures of a quarter come from `subjectQuarterLessons`, never from one journal's lessons alone.

## 24 October 2026: task 8.5 Exemptions

- 0123: `exemptions` (temporary or full, all or chosen subjects, whole days or one time range of a day, category, detail, document; a full one to the year's end), `exemption_subjects`, `exemption_spans` (written by triggers; the overlap is the exclusion `exemption_spans_no_overlap`), `exemption_skips` ("keep as attended"), `exemption_clears` ("exempt and clear", given back), `exemption_reopened_cells` (3 days after a shorten or void of a locked lesson), `exemption_move_offers`, the file of a reason of absence; `lesson_student_expected` takes the exemption and the three kept blocks (bulk cancel keep, exam out, calendar day-off keep); `lesson_student_exemption` gives 4 or 5; the cells guard opens a reopened cell as a late entry. 0124 keeps the readers fast (the real-size quarter journal: 5.6 s before, about 0.2 s after); 0125 lets an End or a leaving cut a full exemption before its start, a merge carry one of a closed year, and clears a decided move offer's reason.
- Routes: `/api/exemptions` (list, one, reason and document openings logged, preview and create with the late-entry choices and a request key, edit before the start, end, void, batch end and void, document, absences with a reason and no exemption, branch-move offers confirm and drop), `/api/journal/exemptions-today`, the file of a reason of absence; area `exemptions`. A leaving ends or voids and its undo gives back; a branch move ends and offers; a merge carries; the three keeps (bulk cancel, exam, day off) tell the teachers of the kept lessons and the Tutors. Notices go to the teachers of the lessons the exemption meets; "reopened" is one per teacher.
- Journal: the grid shows 4/5, hides a mark an exemption hides, passes 4/5 to `packages/calc` ("Exempt", "based on n of N"), the student's exemptions (the category for the Tutor), the folded "Exempt" section, "back from exemption"; the rating exam answers `pending`; the absences page, "present earlier" and copy attendance skip hidden marks.
- Web: the Exemptions page with the form and the preview, the student's Exemptions tab, the teaching-home cards, the file of a reason. Browser test: the vice enters a late exemption over a locked lesson, chooses "Exempt and clear", the teacher sees 4.
- Left out, with From lines: the closed quarter (9.2b), live cells (8.3b), optional cells, reminders and the discipline report (8.7), exports and the support view (8.9), the closing checklist's pending rating entries (9.2a), "to renew" (9.5b), the attendance reports (9.3b).

The next sessions must know:

- Who is expected is `lesson_student_expected` / `lesson_expected_students` (0123); never read exemptions on the side. A stored mark under an exemption is hidden, not cleared: every reader of `journal_cells` that counts marks filters with `lesson_student_expected`.
- A writer of exemptions runs between `lockStudents` and `settle` (`exemption-effects.ts`): the students' cells `for update` in the order of `saveCells`, then the membership rows `for no key update`, then the change, then the comparison of who is expected before and after.
- A read that asks `lesson_student_exemption` per member asks only the members that can be exempt (a live span, or a lesson `lesson_kept_out_possible` names), in a materialized step (`exemption-read.ts`).

## 24 October 2026: task 8.4 Edit period, unlocks and corrections

- 0122: `branch_edit_days` (the log of the edit days and the time zone in force, by the triggers on `branch_settings` and `branches`), `journal_edit_extensions`, `journal_lock_moment` / `journal_lesson_lock` / `journal_rating_lock` (the lock worked out on each request, never stored), `journal_unlocks`, and the guards `journal_*_edit_guard` (through `journal_edit_judge`) on cells, works, comments, rating entries and the rating exam row; the histories keep the correction's reason and the unlock.
- Routes: every journal write judges the edit period (`edit-window.ts`) and takes `correction`; `/api/journal/unlocks` (list, decide, withdraw), `.../lessons/:lessonId/unlocks`, `.../rating/:quarterId/unlocks`, `/api/journal/extensions`; the grid answers `lock` per lesson and the rating exam and a `marker` per cell; four notice kinds of a correction and three of unlocks. The routing moved to `access/request-routing.ts` with the Tutor's lesson.
- Web: the Edit period panel and correction mode on the journal page, the cell markers, the Unlock requests page with the extension. Browser test: request, approve, late entry, correction.
- Left out: the orphan lessons and "Locked incomplete" (8.7), cells reopened after an exemption (8.5), the offline entry attached to a request (8.3c), the closing checklist's unlocks and closed quarters (9.2a, 9.2b); each has a From line.

The next sessions must know:

- A lock is `journal_lesson_lock(lesson)` or `journal_rating_lock(journal, quarter)`; never store it. A new writer of entries writes a person's kind (`entry`) and lets the guard write `late_entry` or `correction`; it sets `app.unlock_id` or `app.correction_reason` through `decideWrite` only.
- Test branches start with `LONG_EDIT_DAYS` (`insertBranch`); a test of the edit period sets its days with `setEditDays`.

## 24 October 2026: task 8.3a Saving and stale saves

- Cell saves of attendance and numbers take `Idempotency-Key` (a repeat answers the first answer from the history lines; the stored answer holds ids and versions); a stale refusal names who changed the cell; keep-or-clear waits for the stale choice. New routes `POST /api/journal/lessons/:lessonId/undo` (grouped by student, at most 1260 cells) and `.../copy-attendance`; the grid answers `copyFrom`. Every write carries `X-App-Version` (`APP_VERSION` of `packages/shared`); an older one than `OLDEST_APP_VERSION` is refused `app_outdated` outside `/api/auth` and `/api/feedback`; 0121 stores the version on a feedback report.
- Web: the typed value shown at once with a sign (saving, saved, not saved), both values on a stale save with "Use mine", Retry with the same key and the unsent store for a save with no answer, Undo (button and Ctrl+Z), "Copy attendance" over the A column, the reload alert. Browser test: two sessions of one teacher on one cell.
- Left out: the stored "not saved" list across a reload, and keys on totals, "not held", rating entries, comments and reasons (8.3c); live updates (8.3b); the edit period and its refusal of an undo (8.4). The browser test was not run locally (the cloud Chromium does not match the pinned Playwright); CI runs it.

The next sessions must know:

- A new write of journal cells goes through `saveCells` with its `CellWrite` (`how`, `action`): one audit entry per call, the action named there.
- A repeat-safe route answers from what it stored; a value in its answer is read back from history, never stored in `request_keys`.
- Raise `APP_VERSION` in `packages/shared` with a release that changes what a write takes.

## 23 October 2026: task 8.2 Rating exam and comments

- 0120: `subject_switches` (the log of a subject's switches and rounds, written by the trigger on `subjects` with `switches_from`), `subject_quarter_switches`, the quarterly weights guard on the quarter's rounds, `journal_rating_exams` and `journal_rating_entries` with their database checks, `journal_comments`, both histories partitioned by month, `subject_switch_blocked` (SECURITY DEFINER, counts only), `lesson_holds_data` and `year_cut_holds` with comments and rating entries.
- Routes: `/api/journal/journals/:journalId/rating/:quarterId` (`date`, `not-held`, `entries`, history), `PUT /api/journal/comments` and its history; the subject edit takes `switchesFrom`; the grid answers the rating exam and the comments; the publish check, the exam save, the works and the plans read the quarter's switches; the reset report and the personal data report list the new lines.
- Web: the rating exam column with its date, the entry and exam dialogs (key E), the comments dialog (key C in every layout) with a corner marker, "Takes effect from" on the subject form. Left out: the edit period, unlock and corrections of entries and comments (8.4), "exempt on exam day, pending" (8.5), the closing check of missing entries (9.2a). The browser test was not run locally (the cloud Chromium does not match the pinned Playwright); CI runs it.

The next sessions must know:

- A quarter's journal type, rating switch and rounds come from `switchesOf` / `switchesIn` (`subject-switches.ts`, `JournalRow.quarters`), never from `subjects`; a change by the application names `switches_from`.
- Every writer of a score of a subject holds the subject row FOR SHARE first (`holdSubjectSwitches`).
- A test fixture that changes a subject's switches as the migrator writes a log row in force for every quarter the newest row reached.

## 23 October 2026: task 8.1 Classwork and homework

- 0119: `journal_works` gains its source lesson, plan link, place, carry and version; the database checks of a number and a total, the limit of 10, the move and the carry; `journal_work_history`; the forced delete keeps the new columns; `year_cut_holds` gains the entries.
- Routes under `/api/journal/lessons/:lessonId`: `works` (add, delete), `works/total`, `works/not-held`, `works/carry`, `scores`; keep or clear on the attendance route; the work lines in the cell history and the two reports. The grid's columns come from `lesson-columns.ts`; the takeover and the separation link from the plan writes.
- Web: work columns with titles and "Soni", numbers typed in the cells, the dialogs of a lesson's works and of a work, keep or clear, the report pages. Left out: the lesson card and "topic not delivered" (8.8), optional cells and the status (8.7), the edit period (8.4), stale saves with both values (8.3a). The browser test was not run locally (the cloud Chromium does not match the pinned Playwright); CI runs it.

The next sessions must know:

- A works write goes through `WorksService`: `sceneOf` (entry as 6.3, then attendance only), `refuseUnknownColumns`, `columnOf` and `rowOf` (the first write inserts, a homework shown elsewhere moves).
- A test fixture that writes a number gives its work a total first; a fixture work names its `source_lesson_id` and a free `position` (`workWithTotal` of `cells-kit.ts`).
- A plan write that changes the works of a started row calls `PlansService.takeOverWorks`.

## 23 October 2026: task 7.3 Master plans

- 0118: `lesson_plan_masters`, `_items`, `_works` (a branch, or none for all branches, under the policy `branch_or_school`; children keyed by `scope_key`), `lesson_plans.master_id`/`master_revision`, `lesson_plan_items.master_item_id`.
- Routes under `/api/plans/masters` (area `plan_masters`, keepers by the posts in force), the copy from a master (`/copy` with `source.masterId`), `master-compare`, `master-take`, `master-keep` and `/api/plans/parallel`; the comparison and the take are pure (`plan-master-compare.ts`).
- Pages: Master plans, a master with its rows, "Copy from a master" and "Master updated" on the plan page, Parallel classes.
- Left out: copying masters into a new year (9.5b); files on masters (decision 7). The browser test was not run locally (the cloud Chromium does not match the pinned Playwright); CI runs it.

The next sessions must know:

- A copy of plan items carries `master_item_id` (`copyItems`, `keepMaster`); a new copy of items does too.
- Every write of a master goes through `writeOf` (`plan-masters.service.ts`): keeper, lock, revision.

## 23 October 2026: task 7.2 The plan window and edit requests

- 0117: `lesson_plan_windows` (one per quarter and branch, stored as moments) and `lesson_plan_window_extensions`; requests widened (Text, Re-plan, extension; prepared, sent, approved, refused, void; `open_until` from school days), `lesson_plan_request_lessons`, the event of each cause, `edited_after_lesson` on places, and a plan record for every journal of a graded subject and quarter (trigger on `journals`, backfill).
- Every plan write passes the gate (`plan-gate.ts`): the writer's window or extension, else an open period covering the row in every journal of the plan. Routes for the windows, the requests (send, decide, decide by event, finish, the window-end request) and the queue edit; routing by the posts in force (`plan-request-routing.ts`); the follow voids the earlier owner's requests and adds `journal_added`.
- Pages: Plan windows, Plan edit requests, and on the plan page the window, the flag, "Ask to edit", the requests and "Extend window".
- Left out: timed reminders (9.2c), the home page lists (9.4b), the closed quarter (9.2a, 9.2b), the journal column of an added work and the minimums (8.8), the device draft (8.3c); a From line each.

The next sessions must know:

- A test that writes plans opens their window first (`openPlanWindows` of `apps/api/src/testing/plan-windows-kit.ts`); every journal has its plan records from its insert, so a fixture reads them, never inserts a plan.
- A new plan write route calls `PlansService.gate` after `lockPlanOf`, with the rows it touches in every journal and the operation (`wording`, `create`, `move`), and puts `gateAudit(pass)` in its audit entry.
- Requests are per plan and journal and follow a journal's link (`on update cascade`); a change of owner voids the sent ones (`PlanFollow.endEarlierOwners`).

## 23 October 2026: task 7.1c Shared plans

- 0116: the row of an item per journal (`lesson_plan_places`, the position and "moved from" moved off the items), `copied_from` on items and files, the link moves by `update` with the snapshot, absorbed shifts and request cascading, and the deferred `lesson_plan_share_check` (one kind, grades and language) on links, classes, groups and group classes.
- Routes `POST /api/plans/journals/:journalId/share`, `/separate`, `/copy` (`plan-sharing.service.ts`); the follow separates a journal whose teacher, language or grade parts it from its shared plan (`PlanFollow.separateShared`, `separations` of `plan-share.ts`); a new item in a shared plan is laid in every journal (`placeNew`).
- The plan page: "Shared with" with where each class stands, Share, Separate, "Copy from a plan" and the link to the plan an item was copied from.
- Left out: joining only inside the window and ending the earlier teacher's periods (7.2), "not checked, group closed" (8.1), masters (7.3); a From line each.

The next sessions must know:

- An item's row is per journal: read and write `lesson_plan_places` (`planItems(transaction, planId, journalId)`, `movePlaces`); `lesson_plan_items` holds the text only.
- Every write of a plan locks every journal of it in the order of the id (`lockJournals`, `PlansService.lockPlanOf`); a write to a shared plan needs the writer to own every journal (`writeSceneOf` for each).
- A journal moves between plans by updating its link's `plan_id`; never delete a link.

## 23 October 2026: task 7.1b Items follow the timetable

- 0115: the snapshot of each plan's rows (`lesson_plan_rows`), the shifts an empty row absorbed (`lesson_plan_absorbed`), the marks of a transaction's touched journals (`lesson_plan_follow_marks`, statement triggers on lessons, quarters, versions, journals, acting teachers and staff links and statuses), prepared requests and their causes, `moved_from` and `laid_at`.
- Before every commit `Transactions.run` runs `PlanFollow.run` (`plan-follow.ts`): `followQueue` (`plan-queue.ts`, pure) keeps started rows' items, moves an item of a lesson cancelled after its date to the front, lays the queue with the empty-row absorption and its undo, prepares requests, audits and tells the owners and Head Teachers. `GET /api/plans/lessons/:lessonId` for a reader or the lesson's substitute; the create names its row's lesson (`plan_row_moved`).
- The previews of calendar entries, templates, quarter dates, exams, bulk cancels and the publish check show per plan what moves; the plan page shows "Not covered", "Moved from" and the prepared request.
- Left out: shared plans, group splits and merges, copying into a new year (7.1c); sending and approving the prepared requests (7.2); "topic not delivered" (8.1); a From line each.

The next sessions must know:

- A plan write that changes which lessons a plan lies on (a copy, a share) marks its journal (`lesson_plan_follow_marks`) so the follow lays it before the commit; the follow is the only writer of `position` outside the create.
- A preview that runs a change and rolls it back calls `PlanFollow.preview(transaction, access)` before the rollback; a check that computes rows passes them as `LaidRows`.
- Tests that need the follow use the whole app (`dayTemplatesKit`); a database test with a bare `Transactions` has no before-commit step, so the marks stay for it to read.

## 22 October 2026: task 7.1a Plans and items

- 0114: `lesson_plans`, `lesson_plan_journals` (one plan per journal and quarter), `lesson_plan_items` (a position in the queue), `lesson_plan_works` (10 of a kind) and `lesson_plan_files` (10 per item, 20 MB, a fixed list of types). Area `plans`; routes under `/api/plans` (list, plan, item create, save, clear, file add, read, remove), only the owner writes, the stale check per field.
- The rows of a plan are the quarter's lessons not cancelled (`planRows`, `plan-read.ts`), item p fills row p, worked out on each read. The web: `/plans` (state per quarter) and `/plans/$journalId` with the row panel ("same topic as the previous lesson", "will be checked today in lesson N", files).
- Left out: re-attachment and "not covered" (7.1b), shared plans and copies (7.1c), the window, lock and requests and a record for every journal (7.2), masters (7.3), the plan in the journal, reports and export (8.8), the closed quarter (9.2b); a From line each.

The next sessions must know:

- A plan's files use the photos' store (`PHOTO_STORE`, `planFileKey`); a route test passes `photoStore: new MemoryPhotoStore()` to the kit.
- Who reads and writes is `planReachOf` (`plan-scope.ts`); `PlansService.itemWriteScene` and `lockItem` are what a new write of an item calls first.
- The browser test has a branch of its own (`plansTeacher` in `seed.ts`) with two lessons after today.

## 22 October 2026: task 6.3 Attendance

- `POST /api/journal/lessons/:lessonId/attendance` (typed marks 0 to 3 through `saveCells`) and `/all-present` (one request, one audit entry, one history line per cell), entered only by the lesson's teacher or the journal's owner on its date or today (`attendance-entry.ts`), from the start of a held lesson; `GET .../students/:studentId/history` within the reader's grid.
- 0113 `student_absence_reasons` and Journal, Student absences (`/journal/student-absences`, area `absence_reasons`): the Tutor of the class and the Academic Vice Principal set or clear a reason; the grid shows its category, never the note. The grid takes 0 to 3 in an A cell, "all present" sits over each A column, lesson mode has the large buttons.
- Left out: the edit period and corrections (8.4), exemptions and the reason's file (8.5), undo and "copy attendance" (8.3a), "keep or clear" (8.1), the reason's lock at the close (9.2b), the attendance figures (9.4a, 9.4b); a From line each.

The next sessions must know:

- Who enters a lesson is `teachesOrOwns` and its state `entryStateOf` (`apps/api/src/modules/journal/attendance-entry.ts`); the grid's `canEnter` reads the same functions, and 8.1 and 8.4 add numbers and the lock there.
- A test that writes a cell or a reason as the migrator sets `app.now` first (`atMoment` of `attendance.test.ts`); the triggers refuse a row with no moment.
- The browser test of attendance has a branch and accounts of its own (`attendanceTeacher`, `attendanceTutor` in `seed.ts`).

## 22 October 2026: task 6.2 Journal grid

- `GET /api/journal/journals` (the Journals page: tabs Classes and Groups, then the subject, by year) and `GET /api/journal/journals/:journalId?quarterId=` (one quarter): the area `journal`, view only, for the nine roles of `07`, with the scope of each decided in `journal-scope.ts` (whole, attendance only, a Tutor's own rows of a group, a substitute's or former owner's lessons). Every figure (percent, AVG, quarter and month figures, bottom row) comes from `packages/calc` on the server; `groupAverage` is new (`CALC_VERSION` 3).
- The web: `/journal` and `/journal/$journalId` with AG Grid Community 36.2.0 (MIT): students and figures pinned left, a column group per lesson (date, weekday, slot; A, CW n and HW n with "Soni" and the total, AVG), cancelled lessons grey and struck through, closed cells with a sign, the folded "Left or moved" section, the bottom row, the month switch, student search and the Filter, lesson mode, the legend with "changed on". The home page opens each of today's lessons' journal (switching branch first when needed); the timetable views link the subject of a lesson to its journal at that date.
- Timed: the real-size run opens a full quarter's journal per branch (small, 40 lessons and 1,440 cells: about 40 ms; full, 48 lessons and 2,400 cells with one work per lesson: 60 to 75 ms), asserted under 1 s; the browser test opens it from the home page (362 ms locally, not asserted).
- Left out: typing anything (6.3, 8.1 to 8.4), exemptions (8.5), results across journals after a transfer (8.6, From line), lesson status and reminders (8.7), plan titles and topic (8.8), export and print (8.9).

The next sessions must know:

- A journal's answer is built in `apps/api/src/modules/journal/journal-grid.service.ts` (reads in `journal-grid.query.ts`); cells are in the order of `lessons`, works in the order of each lesson's `works`. 6.3 and 8.x add entry on top of this answer.
- A test of a graded journal uses `publishedScene(t, load, { graded: true })`; `CellsKit.groupLesson` writes a group's lesson. AG Grid renders in jsdom with column virtualisation off in tests (`suppressColumnVirtualisation` when `MODE === 'test'`): read a cell as `[row-id="<student>"] [col-id="<lesson>:a"]`.

## 22 October 2026: task 6.1c Reports over the cells

- 0112: `password_resets_of_branch` (SECURITY DEFINER, Look first) answers the resets (administrator's, also the second-step reset; by email; the re-hire password) of the accounts of the branch's staff and of any account that wrote a cell line of the branch within 48 hours, from both logs, ids, kinds and moments only, with the email change the email reset's entry names and the action that wrote that email.
- `GET /api/people/accounts/reset-entries` (`account_access` view: Super Admin, Academic Vice Principal, Principal) and People → "Entries after a reset" (`/people/reset-entries`): each reset in the dates chosen, by whom, the mark "the email was changed by …" on an email reset after an edit of the email by somebody else, and the account's cell lines of the branch within 48 hours.
- The student's personal data report gains `journal`: every cell with a value in every branch and the history lines of the student's cells (at most 2,000, with the count of the rest), and the sections "Marks and attendance" and "Journal history" on the page; its export entry counts them.
- Left out: totals, "not held" and comments (From lines on 8.1 and 8.2); the handbook (paused until the release, decisions of 16 October 2026).

The next sessions must know:

- The words of a cell or line on a page are in `apps/web/src/features/people/cell-lines.ts` and the texts under `journal` of the locale files; the reads of lessons, works and writers of cells in `apps/api/src/modules/journal/cell-lines.query.ts`.
- Adding a route to `router.tsx` made `useSearch` of the students page lose its type; the page now types its `search` as `ListSearch`, as the new page types its own.

## 22 October 2026: task 6.1b-2 Cancels and the forced delete over lessons with data

- 0111: the forced delete keeps a lesson's cells and works in its store row and deletes them; the restore puts back exactly those rows (version plus the lines written, `restored`, the restorer), each held by the database to the store row; a cell history line for each; a student whose kept mark can still be restored is not deleted or merged away.
- A cancel of a lesson with data (the correction's cancel, the one-day cancel) is refused `cancel_holds_data` with what it holds until it is sent again with the tick; the cells stay and a restore brings them back. The bulk cancel lists the lessons with data (`withData`) and takes "keep as held" or "cancel" for each (`dataChoices`), one choice for a double, "cancel" for a shared block cancelled whole.
- Build: `storedDayCheck` places the parts of a held block cancelled with a reason alongside it, as it did for "day off".
- Left out: the grid's strike-through (6.2), the closed quarter (9.2b), the exemption of a kept block (8.5), comments as data (8.2); their From lines are in the plan.

The next sessions must know:

- A lesson's data is counted by `dataHeldBy` (`lesson-data.ts`), which picks the lessons with `lesson_holds_data` first; add a new kind of data there and in `heldDataSchema`.
- A test writes a store row holding a student's mark with `markInStore` (`apps/api/src/testing/cells-kit.ts`).
- A member of a class with groups needs the group rows in the same transaction (`class_memberships_need_groups`); a group lesson holds data most simply through `workWithTotal`.

## 22 October 2026: task 6.1b-1 The writers of dated lessons keep lessons with data

- 0110: cause `kept_data`. `writeDatedLessons` and `removeDatedLessons` keep a lesson with data that no wanted lesson pairs, in its block (pinned, under its own version), cancelled `kept_data`; a lesson with data that would have to change block refuses the write, `lessons_hold_data` (`datedKeeps`, `pinnedPairing`).
- `pairDated` pass 2: a rewrite of the same version pairs by pattern entry, pattern date and date across times and cancels, so a lesson moved in time, cancelled for its template or a day off, or given back keeps its id; its block moves in place and its substitution row is recorded again at the new times.
- The publish preview (`keptWithData`, `heldData`), the calendar, template and slot length previews (also `givenBack`) and every audit entry list them; a quarter change cutting off a lesson with data is refused (`dataLessons`). The generated test saves marks and deletes blocks.
- Left out: one-day cancel, bulk cancel and the forced delete over lessons with data (6.1b-2); comments as data (8.2).

The next sessions must know:

- A test writes marks with `markedLesson` and work totals with `workWithTotal` (`apps/api/src/testing/cells-kit.ts`); a group lesson whose students would lose their group needs a work total, not a mark (`split_apart`).
- `lesson-protection-forced.database.test.ts` keeps the stand-in `lesson_holds_data` until 6.1b-2 moves it to real cells.
- A rewrite of the same version keeps lesson and block ids (pass 2): a test that expected a new id after a template or calendar change now expects the same one.

## 22 October 2026: task 6.1a Cells, versions and history

- 0108 and 0109: `journal_works` (the minimum a cell's key needs), `journal_cells` unique on (lesson, student, work) with nulls not distinct, a version the database raises on every change, and an append-only `journal_cell_history` partitioned by month, written by a trigger and tied to an audit entry of its transaction (`lesson_history_unaudited` reads both histories).
- `saveCells` (`apps/api/src/modules/journal/cells.ts`) refuses a stale save with the stored cell (`cell_stale`, `storedCell` in `details`), `cell_closed` for a student not expected, `lesson_cancelled_cell`; one `journal.cells_save` entry per call. `lesson_student_expected` and `lesson_expected_students` answer who is expected; `lesson_holds_data` reads cells and works; empty rows go with their lesson or student.
- Split (Look first): 6.1b (the writers of dated lessons with lessons holding data) and 6.1c (the reports). Left out: routes and screens (6.2, 6.3), totals (8.1), comments (8.2), exemptions (8.5), the carry of cells in a merge (8.6).

The next sessions must know:

- No route writes a cell yet; 6.1b is merged before 6.3. Until then a forced delete or a time move of a lesson with cells would be refused.
- A cell has a value only through `saveCells`; a test fixture writes cells with `CellsKit` (`apps/api/src/testing/cells-kit.ts`), which dates a quarter of the year it is given: give it a branch and year of the test's own where possible.
- A test file that runs `createTestDatabase` while another run uses the server makes the other run's global teardown fail; run the database tests one at a time.

## 22 October 2026: task 5.12d The publish at the real size

- 0107: the commit check of Class in one block takes no lock of its own for a block the current transaction inserted (`lesson_blocks.created_xact`, written by a trigger, never updated); the class and group locks stay. A publish of a branch's year went from about 9,500 advisory locks and "out of shared memory" to under 200, at the default `max_locks_per_transaction` 64.
- The full run (`REAL_SIZE=full`) passes: 3 branches, 80 classes, 2,000 students, 221 teachers (20 in two branches), 81,394 dated lessons published, every board with no blocked result, travel time kept. A publish takes about 22 s.
- Two fixes to the run itself, which had never reached a second branch: the travel probe checks only teachers shared with a branch already published, and each shared row goes to a different class of grade 5 or above (the first class, grade 1, ends its day before a shared teacher arrives at 11:45).
- Left out: the dated double pair's lock (one per pair; From line on 10.1); the missed targets (drag check of every slot 413 to 458 ms against 0.2 s, publish check 1.16 to 1.23 s against 1 s; 10.1); a journal page (6.2); the solver's time (5.11).

The next sessions must know:

- A full run takes about 15 minutes on 4 CPUs; run nothing else on the database meanwhile (the lock table is shared by the whole server).
- Every route runs its work under the request key's savepoint: "inserted by this transaction" is never `xmin`; use a `created_xact` column.
- Tests that copy a whole `lesson_blocks` row (`selectAll`) leave `created_xact` out, as they leave `created_at`.

## 22 October 2026: task 5.12c The real-size run

- `real-size.database.test.ts` builds an invented school (`apps/api/src/testing/real-size.ts`), places each branch's pattern with a seed placer that the rule engine decides, confirms the five builder steps, and publishes branch by branch through the routes, timing the board, the drag check, a saved move, the publish check, the publish and the published weeks; small in CI, the school's size with `REAL_SIZE=full` (report `apps/api/real-size-report-<size>.md`).
- The full run (3 branches, 80 classes, 2,000 students, 221 teachers, 20 in two branches) placed branch 1 whole with no blocked result, then **its publish failed**: "out of shared memory", one advisory lock per dated block (0058, 0060) over about 30,000 blocks at `max_locks_per_transaction` 64. Split: 5.12d (Look first).
- Missed targets at full size: the board's drag check of every slot 406 ms (target 0.2 s), the publish check 1.2 s (target 1 s); the board 100 ms, a saved move 140 ms.
- Left out: the publish at the real size and the rest of the full run (5.12d); a journal page (6.2); 1,000 users and the speed fixes (10.1); doubles (not in the owner's lines).

The next sessions must know:

- The next task is 5.12d. The placer takes about 6 minutes per full branch; the full run needs the PostgreSQL lock table to hold one publish (or fewer locks).
- `dayTemplatesKit({ start })` starts the kit's clock elsewhere than 10 October.

## 22 October 2026: task 5.12b Simultaneous actions and the browser walk

- A room's forced delete at the same moment as each writer that names a room (a room closure, "move all" of a closure, an exam room, a load row, a class's home room, a pattern entry) is tested in both orders with both real routes (`place-forced-deletes.test.ts`, "a room deleted for good while a writer that names it waits"): the delete first, the writer answers 404 `not_found` and writes nothing (five of the six answered 500 before); the writer first, the delete answers `place_referenced`.
- `refusingGoneRoom` (`setup-refusals.ts`) maps the room keys of the writers without the publish lock to 404; an exam reads its rooms again `for key share` behind the publish lock (`holdRooms`).
- A browser walk builds a timetable from no version (draft, load row, placement, room), publishes it from step 8 and reads the class's published week (`apps/web/e2e/timetable-walk.spec.ts`, seed `buildWalk`, `gridScene` option `empty`).
- Left out: the real-size run (5.12c); "lessons with data were not lost" (6.1).

The next sessions must know:

- A new writer that reads a room without a lock and writes its key runs inside `refusingGoneRoom` and adds its key to `ROOM_KEYS`; a writer behind the publish lock reads its rooms again after the lock instead.
- Locally the browser tests need `PLAYWRIGHT_BROWSERS_PATH` pointed at a folder whose `chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell` links to `/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell` (the cloud image has the older build).
- The next task is 5.12c.

## 22 October 2026: task 5.12a Named cases and generated tests

- 5.12 is split in three (5.12a, 5.12b, 5.12c, Look first). Generated tests throw random dated lessons, pattern entries and edits at the database and prove that its constraints refuse exactly the clashes of a written model (teacher, room, class in one block, student twice), by clock time, across two branches (`claims-generated.database.test.ts`, with the index of every timetable layer and named case of `14` at its top).
- Every lesson a publish writes, removes or changes is matched to one line of its preview, and the rest are left alone (`publish.test.ts`, "the preview against the publish").
- A class or group membership that puts a student into two lessons of one block answers 409 `membership_lesson_clash` from every membership route (was a 500).
- Left out: the room forced-delete races and the browser walk (5.12b); the real-size run (5.12c); "lessons with data not lost" (6.1).

The next sessions must know:

- `claimsHarness` exports `quarterOf`; the generated test's model is in `broken`, and a new constraint on lessons or pattern entries that refuses a case the model allows fails it: add the rule to the model in the same task.
- The next task is 5.12b.

## 22 October 2026: task 5.9c-2 Print of a timetable version

- Version history: the side panel of a version prints its weekly pattern for the school, a class, a teacher (or vacancy) or a room as Print, PDF and Excel (`POST /api/timetable/versions/:id/export`, `timetable` `export` for the Super Admin, the Principal and the Academic Vice Principal). Each file stamps the version, "valid from" ("planned from" for a draft), the print time and "one-day changes not included"; a draft is marked DRAFT (grey, every page), an archived version "Archived". One `timetable_version.export` entry per file.
- Lesson numbers count lesson slots only, in the template of the lowest grade of the lesson's classes (the class print: the class's own); 5.9a now numbers a dated lesson the same way.
- Left out: a print from the builder's step 8 (decision 11); busy blocks of other branches on a teacher's pattern print; Chromium on the test environment (issue #42).

The next sessions must know:

- `printHtml` of `views-file.ts` is the one printed document (letterhead, fonts, margin boxes); `pattern-file.ts` builds the pattern print on it.
- `TimetableFileButtons` (`timetable-file-buttons.tsx`) holds Print, PDF and Excel for any file route; `RecordingPdf`, `refusedFile` and `linesOf` live in `apps/api/src/testing/pdf-kit.ts`.
- `staffOfBranch` and `lowestGrade` are exported from `views.service.ts`.
- The next task is 5.12.

## 22 October 2026: task 5.9c-1 Print, PDF and Excel of the timetable views

- Timetable views (`/timetable/views`) has Print, PDF and Excel for the school, a class, a teacher or a room, by day or by week, in the 5.9a scope of the role (`POST /api/timetable/views/export`, area `timetable_views`, action `export`). Each file stamps "as of", the version and "valid from" of each day, "one-day changes not included" on a day read from its pattern, and logs one `timetable_view.export` entry.
- PDFs are made by headless Chromium (`playwright-core`, `ChromiumPdfRenderer`, `http/pdf.ts`) with Golos Text embedded, and U+02BB from Bitter's latin file: the Golos Text files have no glyph for it (decision 16, Look first). Excel is one row per lesson, exam or busy block below a preamble.
- Left out: the print of a version's weekly pattern and the DRAFT print (5.9c-2); Chromium on the test environment (issue #42; there the PDF answers `pdf_unavailable`, Excel works).

The next sessions must know:

- `CHROMIUM_PATH` names the Chromium of the PDFs; unset, the one `playwright-core` installs. The API tests give a fake renderer (`createTestApp({ pdfRenderer })`); the real one runs in the browser test (`e2e/timetable-files.spec.ts`), whose `e2e/pdf-text.ts` reads fonts and page texts of a PDF.
- `TimetableViews` has `branchIn`, `classIn`, `teacherIn`, `roomIn` that read in the caller's transaction; `ReturnsFile({ pdf: true })` declares both file types.
- `publishedScene` takes `secondSubject`: the teacher also teaches the other class a second subject on Monday's second slot.
- The next task is 5.9c-2.

## 21 October 2026: task 5.9b Teacher home page

- The home page of the Teacher, both Head Teachers and the Tutor lists the person's own lessons and invigilated exams of today from every branch in time order, each with its branch once there are two, and the week as a table by clock time (`GET /api/timetable/home`, `TeachingHome`).
- Each branch where a current assignment permits `timetable_views` is read in its own transaction with the 5.9a teacher-view code; a branch with no such role gives busy blocks (time and branch name). No migration: the planned `SECURITY DEFINER` function was not needed (decision 1, Look first).
- Left out: the journal button (6.2, From line); status, reminders, early warning, requests and the Tutor's class timetable of `08` (9.4b, From line; reminders 6.x). No browser test with a lesson today: the e2e servers run on the real clock and publish from next Monday; the route and page tests cover it.

The next sessions must know:

- `publishedScene` takes `startTime`; `teaching-home.test.ts` moves the clock to a Monday and refreshes the session moments (`created_at`, `last_used_at`) of the account it reads with.
- Quiet text is `text-muted-foreground`; the views page of 5.9a drew it `text-muted` (a fill) and was fixed here.
- `SHELL_ANSWERS` of `render-app.tsx` answers `GET /api/timetable/home` with an empty week, since the default session is a Teacher's.
- The next task is 5.9c.

## 21 October 2026: task 5.9a Timetable views

- A read-only page Timetable views (`/timetable/views`) shows the school, a class, a teacher or a room by day or by week, from the dated lessons with every one-day change: the "changed" mark, "Cancelled: <reason>", substitutes and "Replaced by", exams marked "Exam", busy blocks of other branches, the version and its "valid from" on each day.
- The new area `timetable_views` lets nine roles in; the scope of each is decided in `views.service.ts` for every request. The menu item "Timetable" opens the views for the roles that see no draft.
- Left out: the teacher home page across branches (5.9b); print, PDF and Excel (5.9c); the load report with invigilations (9.3b, From line). The browser test reads a changed, cancelled lesson only; an exam on the views and the Tutor's scope are tested on the routes and the page, not in the browser (no seeded exam or Tutor in a published scene).

The next sessions must know:

- `versionOnDate` answers `{ id, number, startsOn }`, not an id.
- `publishedScene` takes `accounts` to link its teacher or spare teacher to a signed-in account.
- A view's lessons are `dayLessonsOf` less the action flags (the parse drops them); 5.9c's prints read the same answer.
- The next task is 5.9b.

## 21 October 2026: task 5.8c Forced delete of a building, floor or room

- The Super Admin deletes a room, a floor or a building (with its empty floors) for good when nothing references it, with a reason, from the Rooms and Buildings panels; it goes into the store of 5.8b and is restored from "Deleted for good" (the page renamed) within 30 days with the same ids and values.
- The database is the guard (0106): a place is deleted only for a store row of its transaction; every key to it, the lesson history, a draft's left rows and blocks and a restorable store row refuse the delete (`place_referenced`). A lesson that leaves its room holds it until its commit (`lessons_hold_room`); 5.8b's lesson forced delete holds its room too. Handbook: "Deleting a building, floor or room for good".
- Left out: the purge of store rows older than 30 days (9.2c); the writers of a room's key outside dated lessons answering 404 when the room was deleted for good while they ran (From line on 5.12).

The next sessions must know:

- A new table that names a room, floor or building without a key is read by `place_referenced` (0106), or the catalog test of `places-forced-delete.database.test.ts` fails.
- The store's `describe` answers `{ lesson }` or `{ place }`; `forcedDeleteSchema` is a union on `recordType`. The reason dialog is `apps/web/src/components/forced-delete-dialog.tsx`.
- The one-day room change reads its rooms again behind the publish lock (`day-changes.service.ts`, `keyed`).
- The next task is 5.9.

## 21 October 2026: task 5.8b Protection of dated lessons and their forced delete

- The database keeps a lesson's class, group and subject (grants) and refuses the delete of a lesson that holds data (`lesson_holds_data`, 0105, answers no until 6.1); every teacher, room, time and cancel change is written to `lesson_history` by triggers, and `Transactions.run` refuses a commit whose lesson change has no audit entry of its transaction in the lesson's branch.
- The Super Admin deletes a lesson for good from the day page and restores it within 30 days from "Deleted lessons" (`forced_deletes`, the store 5.8c reuses); every lesson has "History" on the day page. Handbook: "Deleting a lesson for good, and the history of a lesson".
- Left out: the cells kept by a forced delete and "kept and listed" (6.1); the closed-quarter refusal (9.2b); the purge of stores older than 30 days (9.2c, its nightly job).

The next sessions must know:

- A test transaction that changes a lesson as the application writes an audit entry in the lesson's branch (`heldEntry`, `apps/api/src/testing/held-entry.ts`), or `Transactions.run` throws `lesson_change_unaudited`; a migrator write writes no history.
- A new writer of dated lessons needs nothing more than its audit entry in the lesson's branch: the history comes from the trigger.
- The published scene of the route tests of dated lessons is `apps/api/src/testing/published-scene.ts`.
- The next task is 5.8c.

## 21 October 2026: task 5.8a Version history and restore

- Version history (`/timetable/versions`, `GET /api/timetable/history`): every version of a year by start date with the quarters it is in force on; the side panel compares it with another version (`GET /api/timetable/versions/:id/compare`, `versionDifferences`) and restores it as a new draft.
- Every copy of a version now takes its pattern (`copy-pattern.ts`); what it cannot keep is stored on the draft (`left_blocks`, 0104) and listed in the grid's "To place" with the reason. Handbook: "Version history". Browser test: `timetable-versions.spec.ts`.
- 5.8 is split: 5.8b (protection of dated lessons, forced delete of a lesson) and 5.8c (forced delete of a building, floor or room) are next.

The next sessions must know:

- A test that copies a version and places its lessons itself removes the copied pattern first (`draft` of `publish.test.ts`).
- `writeBlock` lives in `pattern-queries.ts`; `versionOnDate` in `version-on-date.ts` (`exam-check.ts` re-exports it).
- The next task is 5.8b.

## 21 October 2026: task 5.7b-3 Substitution: substitutions kept after a publish

- A publish, a carry, a vacancy fill, a withdraw and a calendar, template or quarter save sort the substitutions in force on the dates they rewrite (`substitutions-kept.ts`): kept when the lesson stays with the teacher replaced and the substitute passes the rules there (the substitute written on the lesson, its row recorded again when the lesson is created again), needs a decision (`drop` when offered, `cancel` with a reason), dropped otherwise. The items join the key of the sorting and every preview (`dayChanges.substitutions`).
- 0103: `substitution_lessons` records the lesson's place when the row is written, and `recorded_again`. Handbook: "Substituting a lesson", After a new timetable is published. Browser test: `timetable-substitution.spec.ts` (the withdraw question lists the substitution).
- Left out: the substitute in the journal, plans and reports (6.3, 7.1b, 8.4, 8.7, 8.8) and the Free now board (5.7c).

The next sessions must know:

- Every writer of dated lessons passes the sorting's substitutions to `planOfRun` (with the decisions sent) and calls `settleSubstitutions` after the write; a new writer does the same, or a kept substitution is dropped by the write.
- `invigilatorsOf` also gives the substitutes in force, so the run's facts know a substitute who teaches no row.
- A test that seeds substitutions with `substitutedIn` (replaced nobody) sees them dropped by a rewrite and sends the preview's `dayChangesKey`.
- The next task is 5.8.

## 21 October 2026: task 5.7b-2 Substitution: from an absence or a vacancy

- From an absence's panel the Academic Vice Principal substitutes one lesson or, per journal, every lesson of the absence in one action (`GET /api/timetable/absences/:id/journals/:journalId/substitutes`, `POST .../absences/:id/journal-substitute`): each date checked on its own, blocked dates listed, the rest saved in one record (source `absence`). A vacancy's journal is substituted the same way over a period from its record (`.../vacancies/:id/...`, source `journal`), its acting teacher chosen first.
- Shortening or withdrawing an absence returns its future substituted lessons in every branch in the same transaction (`absence_substitution_branches`, `Transactions.joinAbsenceBranches`, 0102); a clashing return stays and is listed. The absence's lessons list shows substitutes. Handbook: "Substituting a lesson", From an absence or a vacancy. Browser test: `timetable-absence-substitution.spec.ts`.
- Left out: substitutions sorted by a publish, a withdraw, a fill or a calendar change (5.7b-3); a bulk withdrawal of a per-journal substitution (decision 12, none planned); the substitute in the journal, plans and reports and the Free now board (From lines of 5.7b-1).

The next sessions must know:

- A substitution "made for an absence" is `substitutions.absence_id`; only those are returned by a shortening. `relaxed` is read from `substitution_lessons`, never from the record.
- Every writer that links a substitution to an absence takes `PUBLISH_LOCK` first; the absence edit and withdraw take it before the absence row (decision 13).
- `joinAbsenceBranches` is for the absence's shortening and withdraw only; one join per transaction.
- The next task is 5.7b-3.

## 21 October 2026: task 5.7b-1 Substitution: the substitution of a lesson

- 5.7b split in three (5.7b-1, 5.7b-2, 5.7b-3). The Academic Vice Principal substitutes one upcoming lesson from the class's day page (`GET /api/timetable/lessons/:id/substitutes`, `POST .../substitute`, `POST .../substitution/withdraw`; area `timetable` `edit`): suggestions by subject, department and language, the exception "no teacher of the subject is free" decided on each save, the substitute written into `lessons.teacher_id`, the record in `substitutions` and `substitution_lessons` (0101). The correction of kind `teacher` writes a record too.
- `storedDayCheck` keeps the substitutions in force (`substitutes`, read itself unless named) and checks candidates (`candidates`); the engine's `Placement.relaxed`. Every write of dated lessons ends the rows it takes off (`dropped`). Handbook: "Substituting a lesson". Browser test: `timetable-substitution.spec.ts`.
- Left out: substitution from an absence or a vacancy, an absence giving substituted lessons back (5.7b-2); substitutions sorted by a publish, a withdraw, a fill or a calendar change (5.7b-3); the substitute in the journal, plans and reports and the Free now board (From lines to 6.3, 7.1b, 8.4, 8.7, 8.8, 5.7c).

The next sessions must know:

- A substitution is in force only while its row has no end and the lesson's teacher is its substitute: read it with `substitutionsInForce`, end it with `endSubstitutionRows` (`substitutions-read.ts`), never by hand.
- Any new writer of `lessons.teacher_id` or of the removal of lessons ends the live rows it affects in its transaction and lists them in its audit entry.
- Until 5.7b-3 a publish, a withdraw, a vacancy fill or a calendar change drops a substitution of a lesson it rewrites; a withdrawal therefore never returns a closed vacancy.
- Locally, the browser tests ran with `PLAYWRIGHT_BROWSERS_PATH` pointing at a folder that links `chromium_headless_shell-1243` to the preinstalled 1194 build.
- The next task is 5.7b-2.

## 21 October 2026: task 5.7a-3c Teacher absence: the acting teacher

- The Academic Vice Principal names an acting teacher for a journal of a vacancy for a period from the vacancy's record (`POST /api/timetable/acting-teachers`, its `/check`, `/:id/end`; area `timetable` `edit`), ends it or withdraws a planned one; stored in `journal_acting_teachers` (0100: one per journal on a day, from today, an end passed is final).
- `journalOwnerOn` and `journalsWithoutTeacher` (`timetable/journal-owners.ts`) answer who owns a journal on a day: the row's teacher, the acting teacher (only on days the published row names the vacancy and the person is active in the branch), or nobody. The vacancy's record answers `journals` with their periods and `endsOn` (the fill date). Handbook: "The acting teacher of a vacancy's journal". Browser test: `timetable-acting-teacher.spec.ts`.
- Left out: the acting teacher on the lessons (5.7b); what the owner does in plans and journals (7.1b, 7.2, 8.1, 8.2, 8.4, 8.7) and the checklist's "no teacher" (9.2a), each with a From line.

The next sessions must know:

- A period's `until` is the first day the person no longer owns the journal (half-open); a withdrawn period is an empty range, kept.
- Read the owner of a journal only through `journalOwnerOn`; never from `journal_acting_teachers` alone: a fill ends a period with no write.
- The full browser suite timed out in four unrelated tests with the default workers here; with two workers they passed.
- The next task is 5.7b.

## 21 October 2026: task 5.7a-3b Teacher absence: vacancy fill, the screen

- The vacancy's record has **Fill** (role with `timetable` `edit`, vacancy open with no planned close): a dialog with the person, the date (next Monday by default, quarter and later-version shortcuts, tomorrow at the earliest, from the server's today), all or chosen rows, then the check's rows filled and left, the publish's lists (`publish-check-parts.tsx`, shared with step 8), the later versions with "carry" fixed, the shortened days read only, the one-day changes and the impact preview, the close; Fill after the tick, the decisions and a confirmation; the result says how to take it back.
- The record lists its fills ("Fills") and the list and record show a planned close ("Open, closes on …"); the server answers `units` on the check, `fillUnits` and `closesOn` on the vacancy (`unit-names.ts`). Handbook: "Filling a vacancy" in `05-teaching-load-and-timetable.md`. Browser test: `timetable-vacancy-fill.spec.ts`.
- Left out: the acting teacher (5.7a-3c); substitutes (5.7b).

The next sessions must know:

- The fill's draft is rolled back after its check: nothing of its rows or lessons can be named in the dialog.
- Locally the browser tests need a Playwright browser of the pinned version; the environment's is older, so a scratchpad `PLAYWRIGHT_BROWSERS_PATH` with links to `/opt/pw-browsers/chromium_headless_shell-1194` named as the pinned one ran them.
- The next task is 5.7a-3c.

## 21 October 2026: task 5.7a-3a Teacher absence: vacancy fill, the fill and the close

- A vacancy is filled with a person from a date (`POST /api/timetable/vacancy-fills`, its check `/check`; area `timetable` `edit`): a draft copied from the version in force (rows, pins, pattern, weights, the person on the rows filled) is published from the date with the chain answer "carry" and the fill's changes, or, on a published version's start, the change is carried in place (`TimetablePublish.carryInPlace`, the publish's writes moved into `writeRuns`).
- Rows are checked in memory in every version first (`carryResultOf`): a row the profile does not fit (`profile`) or whose lessons meet a blocked rule with the person (`blocked`, with the dates) stays with the vacancy in every version. The vacancy is closed from the fill date when nothing holds it (0099: `vacancy_close_holders` reads a later start against the close day; `lessons_vacancy_closed`); a withdraw reopens it, the close and reopen by hand handle a planned close. Fills are kept in `vacancy_fills` and `vacancy_fill_rows`, answered as `fills` on the vacancy's record.
- Left out: the fill dialog, the history on the screen and the handbook (5.7a-3b); the acting teacher (5.7a-3c); substitutes (5.7b).

The next sessions must know:

- The fill's draft has a deterministic id (`draftIdOf`, 0099 grants `insert (id)` on `timetable_versions`), so the publish's keys match between the check and the fill.
- A planned close is a `closed` status row from a day after today; read a vacancy's status by date, never "the last row".
- The next task is 5.7a-3b.

## 21 October 2026: task 5.7a-2b Teacher absence: room closure

- A room closure (0098 `room_closures`, branch-filtered; `/timetable/room-closures`) has a first and a last day and a reason; the lessons of the room that start inside it and have not started are "needs a room" (`needsRoomOf`, a flag beside `lessonStateOf`), read on every request with the room's status `under_repair` and `closed` (`rooms-out-read.ts`): no lesson is written, a shortened or withdrawn closure gives them back.
- "Move all to room R for the period" (`POST /api/timetable/room-closures/:id/move`) moves every such lesson as a one-day room change, all or nothing (`room_move_blocked` lists the dates).
- A new blocked rule `room_closed` in `packages/timetable-rules`: a dated call that carries the closed spans (`storedDayCheck` `closures: true` for the room change, move, restore and move all; the exam check) refuses a room closed then or under repair; a pattern call never reads them.
- The home page lists "Lessons that need a room" and "Exams that need a room"; the publish preview and the withdraw check list the closures kept (`dayChanges.closures`). Handbook: `05-teaching-load-and-timetable.md`.
- Left out: the Free now board and settling from it (5.7c, From line written); vacancy fill and acting teacher (5.7a-3); substitutes (5.7b).

The next sessions must know:

- Read "needs a room" only through `rooms-out-read.ts` (`roomsOutLessons`, `roomsOut`) and `needsRoomOf`.
- The calendar save lists no closures in its `dayChanges` (`closures: []`).
- The next task is 5.7a-3.

## 20 October 2026: task 5.7a-2a Teacher absence: status, lock and the invigilator

- A lesson whose teacher is inactive or left on it, or whose account is locked at its start, keeps its teacher and is "needs a teacher", then "unresolved" (`lessonStateOf` `away`), read on every request through `teachers_away` (0097) with absences: no lesson is written, an unlock or a status taken back gives the lessons back.
- 0097: `staff_status_moments` (a status from today starts at the save) and `account_lock_spans`, both written by triggers only; the home page lists one row per person and cause, and "Exams that need an invigilator".
- 5.7a-2 split: room closure is 5.7a-2b. Handbook: `05-teaching-load-and-timetable.md`.
- Left out: room closure and "needs a room" (5.7a-2b); vacancy fill and acting teacher (5.7a-3); substitutes (5.7b); settling an exam from the Free now board (5.7c).

The next sessions must know:

- Read a lesson's state only through `away-read.ts` (`awayLessons`); `absences-read.ts` keeps the absence's own readers and `runAbsences`.
- `AccountLocks.lock` writes `locked_at` from `transactionMoment`; a status or lock write without `app.now` is refused for the application.
- The next task is 5.7a-2b.

## 20 October 2026: task 5.7a-1 Teacher absence: absences

- An absence is entered once for a person and covers every branch (0096 `absences`, membership-filtered; `/timetable/absences`): a lesson of the person that starts inside it is "needs a teacher", then "unresolved", and keeps its teacher (`lessonStateOf` `absent`); recording the same person by the correction makes it held (`lesson_absence_taught`).
- The Academic Vice Principal's home page lists "needs a teacher" and "unresolved" lessons by cause (`GET /api/timetable/attention`), with "consider a permanent change" after 10 school days; one notice to every branch of the person; the publish preview and the withdraw check list the absences kept.
- Screens: the absences page, the two home lists, "absent" on the day page, the absences in the staff personal-data report. Handbook: `05-teaching-load-and-timetable.md`.
- Left out: status, lock, room closure and exams (5.7a-2); vacancy fill and acting teacher (5.7a-3); substitutes (5.7b).

The next sessions must know:

- Read an absence only through `absences-read.ts` (`absences_of_teachers`): the rule compares moments, not days.
- The calendar save lists no absences in its `dayChanges` (`absences: []`).
- The next task is 5.7a-2.

## 20 October 2026: task 5.6c-3b Exams in the timetable: the calendar notices, the rating-exam link

- A calendar or template change that moves an exam or cancels it for a day off tells its invigilators in its own notice (`exams` of `timetable.calendar_changed` / `template_changed`, with the week or alone); the calendar path reads the standing exams' invigilators as teachers of the facts (an invigilator on no row no longer fails the engine).
- An exam of a rating subject can be the quarter's rating exam (`ratingExam`; 0095 `exams.rating_exam`, `exam_rating_journals` linked or not): each save stores the journals reached on the exam's date; `exam_rating_subject`, `exam_rating_taken` (one per journal and quarter) and `quarter_rating_exams` in the quarter save and its preview.
- Screens: the tick and the two journal lists in the exam form and panel; the exams line of the calendar and template notices; the quarter preview line. Handbook: `05-teaching-load-and-timetable.md`.
- Left out: the rating exam date read by the journal and the per-quarter rating switch (8.2, From line); the browser test of the tick: the exam scene would need a graded rating subject with its weights for the publish and students in its classes and group, and changing the scene risks the exam browser test of 5.6c-2; API and page tests cover it.

The next sessions must know:

- Readers of a link read `exams.rating_exam and cancel_cause is null`; a cancelled exam keeps its rows.
- `sendWeekChanges` takes `examsChanged` for the calendar and template kinds; `examsChangedOf` of `calendar-exams.ts` builds it.
- The next task is 5.7a.

## 20 October 2026: task 5.6c-3a Exams in the timetable: the exam kept after a publish and a withdraw

- A publish (its run and each carried run written) and a withdraw keep every standing exam of their dates (`exams-kept.ts`): its classes' new lessons in its slots are cancelled "exam" with the link; the preview and the withdraw check list each exam (`dayChanges.exams`), kept or "needs a decision" for a clash with its invigilators or rooms (`cancel` with a typed reason, or `drop`), a block newly shared (`cancel` / `keep` per block; a stored choice carries to a block of the same lessons), a group whose lesson moved or a date left with no timetable (`drop` only). A `drop` gives lessons back by the rule for a restored lesson; one that cannot come back stays cancelled with the reason.
- `exam-guard.ts` and `publish_over_exam` are gone; a removed block takes its out row with it. Dropped exams ride in the event's own notice (`examsCancelled`); audit `exams` on the publish, carry and withdraw entries.
- Screens: the exam part of the publish preview and the withdraw dialog (`publish-day-changes.tsx`); the notice line. Handbook: `05-teaching-load-and-timetable.md`.
- Left out: the invigilators' notices on the calendar path and the rating-exam link (5.6c-3b); exams on other views and prints (5.9); "needs a room" / "needs an invigilator" (5.7a).

The next sessions must know:

- A run's facts take the standing exams' invigilators as extra teachers (`invigilatorsOf`); exams as context of a check are `fixed` placements, as the stored claims read them.
- A `dayDecisions` entry may carry `reason`, only for an exam's `cancel` or a `drop` that leaves lessons cancelled; `dayDecisionsBodyOf` takes the reasons.
- An open shared block answers `keepOffered`: `keep` is offered only when the kept block does not meet the exam.
- The next task is 5.6c-3b.

## 20 October 2026: task 5.6c-2 Exams in the timetable: the screens

- Exams page `/timetable/exams?date=` (a `ListPage`, the exam in the side panel), the exam form with "Check" (`POST timetable/exams/check`: the save run with its choices and rolled back, listing the lessons cancelled, the shared blocks with their choice, the blocked rules, the warnings and on a change the lessons given back), Save only on a fresh check that can save; the cancel keeps lessons that cannot come back cancelled with a reason.
- The class day page lists the class's standing exams marked "Exam" (`exams` of the day answer); exams answer `started` by the server's moment; the notice `timetable.exam_changed` shows the action and the invigilation.
- Browser test `e2e/exams.spec.ts` on a scene of its own (account `exams`): an exam over a shared block with "keep", then a cancel keeping a lesson cancelled.
- Left out: the exam after a publish, the calendar path's invigilator notices and the rating-exam link (5.6c-3); exams on the other views and prints (5.9); "needs a room" and "needs an invigilator" (5.7a).

The next sessions must know:

- `TimetableExams.check` runs `save` with a `CheckFound` collector: `plan` and `release` fill it instead of throwing `exam_block_choice`, `exam_blocked`, `exam_warnings`, `exam_restore_blocked`, and `CheckDone` ends the run before notices and audit; a new refusal of the save that a person settles in the dialog is collected there too.
- `DayAnswer` has `exams`; a test fixture of the day answer gives `exams: []`.
- The next task is 5.6c-3.

## 20 October 2026: task 5.6c-1 Exams in the timetable: the exam save

- Exams are created, changed and cancelled through `GET`, `POST timetable/exams`, `GET`, `PUT timetable/exams/:id` and `POST timetable/exams/:id/cancel` (`exams.service.ts`, `exam-check.ts`): the rule engine checks the exam against the date's lessons, other exams and other branches' claims; warnings need `confirm`; shared blocks need a choice; the classes' lessons are cancelled "exam" with a link per exam (`lesson_exam_cancels`, 0094); a cancel or change gives back only the linked lessons, each checked as a restored lesson, or keeps them cancelled with a reason.
- The calendar path writes and reads the links; a publish or withdraw that would change a lesson of a standing exam's classes at its time is refused `publish_over_exam` (`exam-guard.ts`) until 5.6c-3.
- Notice `timetable.exam_changed`, one per person (teachers whose week changed, invigilators added, removed or moved); audit `exam.create`, `exam.change`, `exam.cancel`.
- Left out: the screens and the check route (5.6c-2); the exam kept after a publish, the calendar path's invigilator notices and the rating-exam link (5.6c-3); exams on the other views and prints (5.9); "needs a room" and "needs an invigilator" (5.7a); a browser test (no screen).

The next sessions must know:

- A lesson is cancelled "exam" exactly while it has a row in `lesson_exam_cancels` (`lessons_exam_link`, checked at the commit); a test that writes such a lesson writes the link too (`cancelForExam` of the claims harness).
- `examPlacementOf` takes the subject and each room's students as an optional argument; the calendar path passes none.
- The next task is 5.6c-2.

## 20 October 2026: task 5.6b-5b Quarter and year dates after lessons exist: the preview dialog

- The quarters form asks `POST setup/academic-years/:id/quarters/preview` before its save (`useQuartersPreview`, `apps/web/src/features/setup/quarters-preview.tsx`): the refusal lists, the dates whose lessons change quarter and the calendar dialog's parts; Save is off while the server would refuse; the save sends `days`. With nothing to show, no dialog opens.
- Refused saves of the quarters and of the year's dates list their items under the form (`QuarterRefusalLines`); `year_leaves_exam` now names its exams, a cancelled one marked; quarter items name the subject in three languages.
- Handbook: "Changing quarter or year dates after the timetable is published" in `02-school-setup.md`.
- Left out: a browser test (no published version in the browser scene).

The next sessions must know:

- `QuarterItem`'s lesson items carry `subject: { id, names }`, not `subjectId`; the `exam` item has `cancelled`.
- The next task is 5.6c.

## 20 October 2026: task 5.6b-5a Quarter and year dates after lessons exist: the API and the database

- A save of a year's quarters over a published timetable follows its lessons (`apps/api/src/modules/setup/quarter-lessons.ts`): blocks of dates after today that change quarter take the new one in place; dates after today that leave or join every quarter are written again by the calendar save's rewrite (lessons removed, or created from the version in force and checked). Refused, listed: a date of today or earlier with a lesson (`quarter_past_lessons`), a standing exam on a date leaving the quarters (`quarter_leaves_exam`), a stored move split across quarters (`quarter_splits_move`). Preview route `POST setup/academic-years/:id/quarters/preview`; notice `timetable.quarters_changed`.
- The year edit refuses dates past an exam (`year_leaves_exam`) and writes no lesson: lessons follow the last quarter's dates (decision 2).
- Migration 0093: `quarters_lessons`, `academic_years_exams` and the writer-side commit checks `lesson_blocks_quarter_commit`, `exams_year_commit` (each locks the quarter or year row `for share` at its commit).
- Left out: the preview dialog, the choices sent from the quarters form, the refusal lines and the handbook (5.6b-5b); a closed quarter's frozen dates (9.2b); a browser test (no published version in the browser scene).

The next sessions must know:

- The quarter save holds the branch row `for no key update`, then people and classes `for key share` and the year `for no key update` (`QuarterLessons.lock`); it takes `days` like a template change.
- A database test that writes exams as the application cannot (no grant before 5.6c): it writes them through the migrator; a standing exam needs its rooms and classes at the commit (`exam_incomplete`).
- The next task is 5.6b-5b.

## 20 October 2026: task 5.6b-4b Day template and slot length changes after publishing: the preview dialog

- The template preview dialog (`usePreview` of `template-table.tsx`) shows what a change does to the published lessons with the calendar dialog's parts (lessons, blocked dates, exams, shortened dates with ticks, stored changes sorted) and the used lesson slots it removes or reorders; Save is off while the server would refuse; the four saves send the key shown and the choices in `days`.
- Stored one-day changes and bulk cancels on the dates a template change writes follow their lessons by lesson number (`template-retime.ts`): their stored times move first (0092, dated after today, same date), the sorters read the stored lessons' times through the same map, a kept one-lesson cancel is applied on the lesson at its new times, a kept stored block takes its new times; a move into a removed lesson number needs a decision. `template_day_changes` is gone.
- Handbook: "Changing a length or a day template after the timetable is published" in `02-school-setup.md`.
- Left out: a browser test (no published version in the browser scene).

The next sessions must know:

- A template change passes `retime` to `TimetableCalendarLessons.rewrite`; a calendar save and a publish pass none.
- 0092 lets the application update only the time columns of `lesson_day_changes`, `bulk_cancel_spans` and `bulk_cancel_blocks`, on a side dated after today, to that same date; a test fixture that forges a past record disables `lesson_day_changes_times` in its own transaction.
- The next task is 5.6b-5.

## 20 October 2026: task 5.6b-4a Day template and slot length changes after publishing: the lessons

- A slot length, a template version, a setting or a setting ended from a date writes the published lessons of every date after today whose day differs (slots, slot types, times, weekday followed, exam week) again through the calendar save's rewrite (`apps/api/src/modules/setup/template-lessons.ts`): checked with the full rule set, refused `calendar_blocked` by date, exams following their slots, stored changes sorted; future lessons take the new times, earlier ones keep theirs.
- A lesson number a published block uses that the change removes or gives another slot type refuses `template_slot_in_use` (`usedSlotProblems` of `packages/timetable-rules`); special dates follow the shortened-day row. Notice `timetable.template_changed`; the change's own audit entry carries the lesson lists.
- Migration 0091: `timetable_version_days`, the weekly days the publish checked a version against; the expansion and the pattern facts of a published version read them, so its blocks keep their lesson numbers after a template change.
- Left out: the preview dialog, the choices sent with the save and the handbook (5.6b-4b); a browser test (no published version in the browser scene).

The next sessions must know:

- The four saves take `days` like a calendar save; a change over a date with a stored one-day change or bulk cancel is refused `template_day_changes` until 5.6b-4b makes them follow their lessons.
- `DayTemplates.write` holds the branch row `for no key update`; the four changes lock people, classes and years (`TemplateLessons.lock`) before writing.
- The next task is 5.6b-4b.

## 20 October 2026: task 5.6b-3 A calendar entry that leaves school to one grade of a two-grade group

- A day off for a range of grades that leaves one grade of a two-grade group at school lists each block of the group in the calendar preview (`lessons.groupBlocks`); the Academic Vice Principal chooses once per block: cancel "day off", or keep it for the grade at school. Kept lessons take that grade's template; the off grade's students (members on the date) are exempt in the engine (`exemptStudentIds`, `gradesOff` of the placement). A block with no choice refuses the save (`calendar_group_block_choice`, a detail of `calendar_blocked`).
- The choice is stored per date after today in `calendar_group_blocks` and `calendar_group_block_groups` (migration 0090; past rows refused by the database) and read by the dated expansion (`groupChoiceOn` of `datedPattern`), so a later publish, a withdraw and a calendar save apply it again. An edit that only changes a choice writes the entry's dates after today and marks the drafts out of date. A one-day change of a kept lesson reads its excused grade from the expansion of the date (`stored-day.ts`).
- Code review round 1: under "keep", a lesson of the off grade alone in the block is cancelled "day off" and checked alongside the block (`dated-check.ts`, `stored-day.ts`); `wantedOf` of `dated-lessons.ts` writes only a block's cancelled entries.
- Dialog: `calendar-groups-preview.tsx`. Audit: `groupBlocks` on the entry's own entry.
- Left out: the journal exemption of the off grade's students (8.5, From line added); a browser test (no published version under a calendar entry in the browser scene).

The next sessions must know:

- The choice is keyed by entry, date, weekly start and group set (`groupChoiceKey` of `dated-check.ts`, `groupBlockKeyOf` of `packages/shared`); a later version's block at another time has none and is cancelled "day off" until the entry is edited.
- The preview of an edit or a restore of a day off for a range of grades writes its dates after today, so it lists the blocks with their stored choices.
- The next task is 5.6b-4.

## 20 October 2026: task 5.6b-2c-2 Calendar changes: a move between two stretches

- A stored one-day move whose two places lie in two stretches of one calendar save is sorted once (`across` of `sortDayChanges`, `apps/api/src/modules/timetable/day-changes-kept.ts`): kept when its new place takes it among the lessons the save writes there; otherwise "needs a decision" in both halves, the old place's half holding the lesson there, so "drop" holds it and "cancel" cancels it with the change's reason, and the stored lesson at the new place is removed. Never dropped. Settled and audited once, in the stretch of its old place (`SortedDayChange.half`).
- `calendar-lessons.ts` reads each stretch once (state, shortened-day choices, findings) and runs the sorting, the exams and the bulk cancels again while a joined move turns "needs a decision" (a move put back can take another's new place); a key in `decided` stays there, so the loop ends. The key and the lists come from the last pass.
- The refusal `calendar_stored_changes` is gone: the error code, `lessons.stored`, `CALENDAR_STORED_KINDS`, the dialog's list and its texts. No migration, route or new text.
- Also: a flaky test of `day-changes.test.ts` ("tells a lesson moved onto the same weekday a week later") picked either of two lessons on one date; it now picks the entry's own by id.
- Left out: a browser test (no published version under a calendar entry in the browser scene).

The next sessions must know:

- A move lies across two versions only when it was recorded before the second version was published (a new move onto another version's date is refused `move_other_version`); the test "between the stretches of two versions" builds it that way.
- `nextVersion` of `calendar-lessons.test.ts` takes `withKey` to publish with the key of the stored one-day changes.
- The next task is 5.6b-3.

## 20 October 2026: task 5.6b-2c-1 Calendar changes: exams

- 5.6b-2c split in two (5.6b-2c-1 exams, 5.6b-2c-2 the move between two stretches, `docs/build-plan.md`). A calendar save over published dates sorts the exams standing on the dates it writes (`apps/api/src/modules/timetable/calendar-exams.ts`): a grade of the exam off (`day_off`, `not_working_day`) cancels the whole exam `day_off` and tells every Academic Vice Principal of the branch (notice kind `timetable.exam_day_off`); two templates refuse it `calendar_exam_templates`; a day without its slots (or a sitting group without its own lesson at the exam's time) refuses it `calendar_exam_slots`; else it moves with its slots or is kept, and is checked again by the rule engine (`calendar_blocked` by date).
- The write runs inside the deferred span of `writeDatedLessons` (`ExamWrite`: `start`, `beforeBlocksDeleted`, `end`): cancels and new times first; then the lessons under each standing exam cancelled "exam", the lessons no exam covers any longer held again, the out rows moved where their block went, and the exam's claims written again. A shared block newly under an exam takes `examBlocks` (`cancel` or `keep`) in the save and the preview, refused `calendar_exam_block_choice` without one. The sorting of stored one-day changes reads the exams at their times after the save.
- Preview: `lessons.exams` (outcome, times, code, rules met, blocks waiting for a choice); the calendar dialog lists them with the two choices (`calendar-exams-preview.tsx`). Audit: `exams` on the entry's own entry. No migration.
- After the code review: the choice for a shared block is per block (`examBlocks[].start`), both halves of a double go together, a block kept for the other classes is checked against the exam's invigilators and rooms, and a group's lessons cancelled "exam week" count for its rule.
- Left out: the move between two stretches (5.6b-2c-2, still `calendar_stored_changes`); the invigilators' notice (5.6c); plan tests 4b (a stored move sorted against a moved exam: a one-day move recorded before the exam has no place on the template that moves the exam, so the scene cannot be built by the routes), 4c (a lesson held again after a move: on a template that moves the exam the lessons of its class move with it; the same code path is tested by the partial day off) and 11 (a refusal after the exam writes: no refusal of the database is reachable after the engine's check in one transaction); a test of a sitting group whose double has a half outside the exam (the scene has no group double; the rule is in `examLessonsOf` and in 0060); a browser test (no published version and no exam under a calendar entry in the browser scene).

The next sessions must know:

- `first_slot` and `last_slot` are positions of the day's slots, breaks counted, as `pattern_blocks.slot_position`; the template `Later` of `calendar-exams.test.ts` moves every slot an hour.
- A sitting group's exam placement for the engine has no classes: the group holds them through its own block (`examPlacementOf`).
- The next task is 5.6b-2c-2.

## 19 October 2026: task 5.6b-2b Calendar changes: the shortened day's choice over published dates

- A calendar save (create, edit, archive, restore) and its preview take `dayKeeps` (per date and class, the draft's shape): stored for the published version in force on each date in `timetable_day_keeps` before its stretch is checked, so the lessons, the sorting and its key follow them (`TimetableCalendarLessons.storeKeeps`, `keepRefusalOf`). The save refuses a choice with the draft's codes (date first); the preview lists it in `keepRefusals` and leaves it out. An edit of an unchanged entry with a choice writes the choice's dates and marks the drafts.
- Migration 0089: `pattern_rows_draft` lets a published version's choice be written for a date after `branch_today` (unset moment: refused). Answer `lessons.shortenedDays` (with each lesson's class and subject) and `keepRefusals`; archive and restore take `calendarDaysBodySchema`. The calendar dialog shows the shortened days with ticks (`calendar-shortened.tsx`).
- Left out: exams and a move between two stretches (5.6b-2c); the two-grade group (5.6b-3); a template change that shortens published days (5.6b-4); a browser test (no published version under a calendar entry in the browser scene).

The next sessions must know:

- A special day's "follows weekday" applies only on a weekday that is not a working one (`dayOn`, `packages/timetable-rules/src/calendar.ts`): a working Tuesday follows itself, so the two-version test spans the vacation with its weekend days following Monday.
- `storedRowsOf` of `calendar-lessons.test.ts` now holds `timetable_day_keeps`; the scene takes `three` for a class with three Monday lessons.
- The next task is 5.6b-2c.

## 19 October 2026: task 5.6b-2a Calendar changes: stored one-day changes and bulk cancels sorted

- 5.6b-2 split in three (5.6b-2a to 5.6b-2c, `docs/build-plan.md`). A calendar save (create, edit, archive, restore) over published dates sorts the stored one-day changes and bulk cancels of each stretch of its lesson dates as a publish does (`sortDayChanges`, `sortBulkOf`), under one key (`calendarDaysKeyOf`), writes over the findings with the kept changes applied, ends what is not applied in the stretch version's name (`settleDayChanges`) and records the bulk cancels' choices (`recordBulkBlocks`).
- Bodies: create and edit take `calendarSaveSchema` (the record, `dayChangesKey`, `dayDecisions`); archive and restore take `dayDecisionsBodySchema` (`withdrawBodySchema` is now its alias). The day refusals are details of `calendar_blocked`. The preview answers `lessons.dayChanges`; the calendar dialog shows the sorting (`PublishDayChanges`, `dayDecisionsBodyOf`). No migration.
- Review correction 1: a "needs a decision" move onto a written date from a date after today the save does not write goes back to its old place (`movesBack`): "drop" held, checked there with `storedDayCheck`, "cancel" cancelled with the change's reason. A move out of the run leaves no cancelled copy at its old place (`sortDayChanges`, also for a publish).
- Left out: the shortened day's choice (5.6b-2b); exams and a move between two stretches, still `calendar_stored_changes` (5.6b-2c); substitutions, absences, closures (5.7a, 5.7b); a browser test (no published version under a calendar entry in the browser scene).

The next sessions must know:

- A stretch is a run of consecutive dates written: a weekend between two school days parts two stretches, so a move from a Friday to the next Monday of one day off is the refused case of decision 3.
- The tests that make two changes in one test advance `t.clock` a second between them: the changes of one moment and person are one item.
- A test of a past date written through the migrator (code round 1: a move from before today) also writes a day template version, its slots, its assignment and the slot lengths for that date: the kit's start from 11 October, and without them the date is `no_template`, which decides the outcome on its own.
- The next task is 5.6b-2b.

## 19 October 2026: task 5.6b-1 Calendar entries after publishing: the lessons of the changed dates

- 5.6b split in five (5.6b-1 to 5.6b-5, `docs/build-plan.md`). A calendar entry's create, edit, archive and restore now writes the dated lessons of its lesson dates (after today, where a grade's lesson-making part of the day changes) from the published version in force on each date, read as if it started on each stretch's first date, checked by `datedCheck` and written by `writeDatedLessons` (`apps/api/src/modules/timetable/calendar-lessons.ts`).
- Refusals `calendar_blocked` (blocked results by date) and `calendar_stored_changes` (a one-day change, bulk cancel or exam on a changed date, until 5.6b-2). The preview answers `lessons` (removed, created, cancelled, needs a teacher, notified, blocked, stored, names); the dialog shows them and keeps Save off while refused. Notice kind `timetable.calendar_changed`; changed marks as for a publish. Audit: `lessonDates`, `datedLessons`, `notices` on the entry's own actions. No migration.
- Lock order (review correction 1): the calendar save holds its branch row `for no key update` (was `for update`), then, before it writes the entry, the people of the branch and the classes of the years it touches `for key share`, then each year `for no key update`; a publish, withdraw, bulk cancel, one-day change, draft write and `followTutors` meet it at the year (`TimetableCalendarLessons.lock`). A line of `.claude/rules/timetable.md` says so for the later setup parts.
- Left out: the sorting of stored changes and exams, and the shortened day's choice (5.6b-2); the two-grade group choice (5.6b-3); template and slot length changes (5.6b-4); quarter and year dates (5.6b-5); plan items shifting (7.1b); a browser test (the browser scene has no published version under a calendar entry).

The next sessions must know:

- `TimetableCalendarLessons` is exported from `TimetableModule` and imported by `SetupModule`; `lock` runs before the entry write and `rewrite` after it, with the lesson dates of `lessonDatesOf` (`calendar.service.ts`).
- A preview with a blocked conflict writes in a savepoint and falls back to no lesson lines when the database refuses; with a stored record it writes nothing.
- The next task is 5.6b-2.

## 19 October 2026: task 5.6a-5b-2 One-day changes kept after a withdraw

- A withdraw sorts the stored one-day changes and bulk cancels of the withdrawn dates as a publish does, over the version that runs again (read as if it started on the withdrawn start), or over no lessons with the withdrawn version's own facts when none runs again; a move from before the withdrawn start keeps its block under its version.
- New `GET /api/timetable/versions/:id/withdraw-check` (timetable view) answers the sorting and its names; the withdraw takes `{ dayChangesKey, dayDecisions }` (`{}` or no body when nothing is stored) and refuses `day_*` reasons as details of `withdraw_blocked`, with the blocked results in one answer. The withdraw dialog of the load page shows the sorting and waits for each choice.
- Ends name the withdrawn version; a change the withdrawn version's publish ended stays ended. `removeDatedLessons` keeps a kept move's lesson (and writes `cancelStored`). Audit `dayChanges` on `timetable_version.withdraw`. No migration.
- Left out: the blocked results shown before the click (5.5c-2a decision 7 stands); exemption of a kept block's students (8.5); substitutions (5.7b), absences and closures (5.7a), exams (5.6c); a browser test (no stored change under two versions in the browser scene).

The next sessions must know:

- `withdraw.service.ts` `findingsOf` is the one reader for the check and the withdraw, before the archive; `dayRefusalsOf`, `dayDecisionsOf`, `planOfRun` and `refuseUnknownKeys` of `publish.service.ts` serve both.
- The dated check of a withdraw does not read exams yet: an exam under a lesson of the version that runs again is refused by the database (`timetable_busy`), not by `withdraw_blocked` (5.6c).
- The next task is 5.6b.

## 19 October 2026: task 5.6a-5b-1 One-day changes kept after a publish: bulk cancels

- A publish (and each later version it carries a change into) applies the stored bulk cancels of its dates again (`bulk-cancels-kept.ts`): the new version's lessons of the chosen classes in the stored spans are cancelled with the reason when the write creates them; a lesson it keeps keeps its state (a restore stands).
- A block of the new version shared with classes not chosen and with no stored choice is "needs a decision" in step 8, with the bulk cancel's own choices `cancel` or `keep`, sent as `dayDecisions` with `blockId` and `blockDate` (`day_choice_not_offered` for a choice of the other kind); the choice is recorded on the block written (`bulk_cancel_blocks`). A bulk cancel is listed once, never dropped or ended.
- Audit `dayChanges.bulk` on `timetable_version.publish` and `.carry`. Migration 0088: a choice decided again on a block the pairing reuses replaces the stored one.
- Left out: the withdraw (5.6a-5b-2); the exemption of a kept block's students in the journal (8.5); a browser test (no bulk cancel under two versions in the browser scene).

The next sessions must know:

- The bulk sorting runs on 5.6a-5a's findings with the kept changes applied (`DaySorting.findings`, `movedAt`): a lesson moved into a span after the bulk cancel is left as the move has it.
- `DayWritePlan.bulkCancels` is written only on lessons the write creates; `cancels` on kept and created ones.
- A publish over a stored bulk cancel needs the preview's `dayChangesKey`, as one over a one-day change.
- The next task is 5.6a-5b-2.

## 19 October 2026: task 5.6a-5a One-day changes kept after a publish: cancels, room changes and moves

- A publish (and each later version it carries a change into) applies the stored one-day changes of its dates again: one-lesson cancels of cause `reason`, room changes and moves (`lesson_day_changes`, 0085, read as chains by lesson); step 8 lists them as kept, needs a decision and dropped (`impact.dayChanges`), and the publish waits for a choice for each "needs a decision" item: "Drop the change" or "Cancel the lesson that day" (`dayDecisions`, `dayChangesKey`; refusals `day_change_undecided`, `day_decision_unknown`, `day_changes_changed`).
- A kept change is checked by the engine on its date among the new version's lessons, the claims elsewhere and the branch's exams, oldest first; availability of a later entry is a warning. A move to a date before the start stays and the old place is not written; one from before the start keeps its block under its version.
- A change not applied is ended (`lesson_day_change_ends`, 0087); one kept on a lesson created again is recorded again. Audit `dayChanges` on `timetable_version.publish` and `.carry`.
- Left out: bulk cancels after a publish and the withdraw (5.6a-5b); substitutions (5.7b), absences and room closures (5.7a), exams (5.6c) by From lines; a browser test (no stored change under two versions in the browser scene).

The next sessions must know:

- `sortDayChanges` (`day-changes-kept.ts`) gives the items and the findings with the kept changes applied; the preview and the write read those findings. `writePlanOf` and `settleDayChanges` do the decisions and the ends.
- A dated lesson moved keeps its pattern block's date in its block id: name a lesson by `placeKeyOf` / `patternDateOf` (`dated-lessons.ts`), never by entry and date.
- A kept move from before a start leaves a block of the earlier version on a date of the new one; the withdraw does not know it yet (5.6a-5b).
- The next task is 5.6a-5b.

## 19 October 2026: task 5.6a-4 One-day changes: correction of a past lesson

- On "Day changes" a started lesson shows "Held" or "Unresolved" and, for the Academic Vice Principal (and the Super Admin), "Correct": cancel it, restore it, record who taught it, or its room, one lesson at a time with a reason (`POST /api/timetable/lessons/:id/correction`); the people offered are the branch's staff active on the lesson's date (`GET …/correction-teachers`).
- A restore, a teacher and a room run `storedDayCheck` on the date with the stored teacher kept (no Tutor follow) or the person recorded; double booking, travel, a vacancy and a person not active then are refused `correction_blocked`; subject, grades, language and availability come back `correction_needs_confirm` until ticked (`confirm`).
- `lessonStateOf` (`packages/shared`) gives upcoming, needs a teacher, held, unresolved, cancelled; audit `lesson.correct`, notice `timetable.day_changed`, the "changed" mark. No migration.
- Left out: the home page's unresolved list and the absence's state (5.7a), substitution records of a recorded teacher (5.7b), held counts (8.7), all by From lines; a lesson with data and a closed quarter (6.1, 9.2b); a browser test (the browser scene has no past lesson: a publish writes from tomorrow; the route and page tests cover it).

The next sessions must know:

- `storedDayCheck` takes `keepTeacher`, `teacherId` and `relaxed` (one lesson only); `stateOf` of `TimetablePattern` and `LoadFacts.of` take extra teacher ids for a person no row names.
- `BlockedRules` is `apps/web/src/features/timetable/blocked-rules.tsx`; the correction dialog is `correction-dialog.tsx`.
- The next task is 5.6a-5.

## 19 October 2026: task 5.6a-3 One-day changes: bulk cancel

- On "Day changes" the Academic Vice Principal (and the Super Admin) open "Bulk cancel": the classes (or every class of the branch), the lesson numbers of the date and a reason; "Check" (`POST /api/timetable/bulk-cancels/check`) lists the lessons to cancel, the other half of a double brought in, the lessons already cancelled, a started half held, and each block shared with classes not chosen, which needs "cancel the whole lesson" or "keep it, the chosen classes' students exempt"; the save (`POST /api/timetable/bulk-cancels`) sends what the check listed.
- Each class's slots are read from its own day of the date by clock time; today's started lessons and past dates are cancelled too (the calendar's "school closes at 11:00" row); a kept block loses only its parts fed by chosen classes alone and keeps its class claims.
- Cancelled with cause `reason` (each restores alone), marked, one `timetable.day_changed` per teacher, one audit entry `lesson.bulk_cancel`; stored in `bulk_cancels`, `bulk_cancel_classes`, `bulk_cancel_spans`, `bulk_cancel_blocks` (0086).
- Left out: the exempt cells and their notices (8.5), applying it again after a publish (5.6a-5), the exam week after publishing (5.6b), a lesson with data (6.1), all by From lines; the undo of a whole bulk cancel (not in the spec); a browser test of a shared block kept (the route and page tests cover it; the browser scene has no shared block); a route test of today at a clock time (the test clock stands on a Saturday night; the past-date test runs the same started check).

The next sessions must know:

- `scopeOf` (`bulk-cancels.service.ts`) computes what a bulk cancel covers; the save computes it again under the locks and refuses `bulk_scope_changed`, `bulk_choice_missing`, `bulk_choice_unknown` when it differs from the check.
- `classSlotsOn` and `dayLessonsOf` are exported from `day-changes.service.ts`.
- The next task is 5.6a-4.

## 19 October 2026: task 5.6a-2 One-day changes: room change and move of one lesson

- On "Day changes" the Academic Vice Principal (and the Super Admin) change a lesson's room for its date (`POST /api/timetable/lessons/:id/room`) or move it to a lesson slot of a date in its quarter (`/move`), each with a reason; a refused restore is sent again into a room it offered (`/restore` with `{ roomId, reason }`).
- Each runs `storedDayCheck` at the new place, is refused `day_change_blocked` with the rules and the free rooms, marks and notifies (one notice per teacher; a move into another week carries both weeks, `also`), is audited (`lesson.room_change`, `lesson.move`) and is stored in `lesson_day_changes` (0085).
- A move takes the whole block and both halves of a double; a part cancelled with a reason moves along, still cancelled; another cause keeps the block.
- Left out: applying the stored changes after a publish (5.6a-5); bulk cancel (5.6a-3); past correction (5.6a-4); the Free now board's room move (5.7c).

The next sessions must know:

- `storedDayCheck` takes the lessons at their new place, and `alongside` for the cancelled parts that move with them; `slotMomentsOn` gives the times of lesson numbers on a date. `snapshotDates` locks and reads only the dates written.
- A move defers the three claim exclusions while it writes the blocks, then `set constraints all immediate`.
- The next task is 5.6a-3.

## 19 October 2026: task 5.6a-1 One-day changes: cancel and restore of one lesson

- The Academic Vice Principal (and the Super Admin) cancel one stored lesson with a reason and restore it on "Day changes" (`/timetable/day`; `GET /api/timetable/day`, `POST /api/timetable/lessons/:id/cancel` and `/restore`); the Principal views the day.
- A restore runs every rule on the lesson's date (`storedDayCheck`, `stored-day.ts`) and is refused with the free rooms listed; each change marks the lesson and notifies its teachers (`timetable.day_changed`), and is audited (`lesson.cancel`, `lesson.restore`).
- `keyOf` compares the cancel; a publish keeps a one-day cancel on a lesson it creates again in another block.
- A cancel or a restore of a half of a double lesson takes both halves (`pairOf`, `stored-day.ts`); `storedDayCheck` takes the lessons to check together.
- Left out: room change and move (5.6a-2), bulk cancel (5.6a-3), correction of a past lesson (5.6a-4), one-day changes kept after a publish (5.6a-5); a lesson with data (6.1) and a closed quarter (9.2b) by From lines.

The next sessions must know:

- `storedDayCheck` reads the facts of the lesson's version as if it started on the date, places the branch's held lessons of the date, the teacher's claims elsewhere and the branch's exams (from `time_claims`) and gives only the results that name the candidate; 5.6a-2 to 5.6a-4 call it.
- A one-day change takes the publish advisory lock, `lockPublishChain`, then `snapshotWeek` of the date, and reads the lesson again after them.
- The next task is 5.6a-2.

## 18 October 2026: task 5.5c-3b Publish: the notice and the changed mark of a Tutor change

- A change of a class's Tutor that moves its dated Tutor lessons (a give, an end, a role end and its taking back, a status change with `left` and its taking back) marks the lessons whose teacher changed (`lesson_changes`) and sends one notice, kind `timetable.tutor_changed`, to the old and the new teacher of each, per branch per request, with the week before and after (`sendTutorChanges`, `apps/api/src/modules/timetable/tutor-changes.ts`).
- The notice part of a publish is shared (`sendTeacherWeeks`, `week-changes.ts`); the bell shows the new kind's weeks (`WEEK_KINDS`).
- Left out: the mark on the views (5.9, as for 5.5c-3a).

The next sessions must know:

- The follows of one request are merged by `tutorChanges` (first teacher before, last after); a lesson whose teacher ends as it began is neither marked nor notified. A caller that runs several follows collects them and sends once.
- `Assignments.end` takes `notifications` in its input (the access module cannot import notifications); a test app whose route sends a notice needs `jobsDatabaseUrl`.
- The next task is 5.6a.

## 18 October 2026: task 5.5c-3a Publish: notices and the changed mark of a publish and a withdraw

- A publish (with its replace and carries) and a withdraw send one notice to each affected teacher with an account, kinds `timetable.published` and `timetable.withdrawn`, with the teacher's week in the branch before and after, shown under the notice's text in the bell's dialog (`week-change.tsx`).
- The lessons that changed are marked in `lesson_changes` (0084) with the event's moment; `isMarkedChanged` (packages/shared) reads the mark for seven days.
- Left out: the Tutor change (5.5c-3b, split); the mark on the views (5.9, From line).

The next sessions must know:

- `snapshotWeek` must be read after the publish lock and before the first write of lessons, and `sendWeekChanges` after the last; both live in `apps/api/src/modules/timetable/week-changes.ts`, with `storedLessonRows` (`stored-lessons.ts`) as the one reader of stored lessons.
- A week with no stored lesson before the event gets no mark (a first publish), but its teachers are notified.
- `keyOf` (`week-changes.ts`) does not compare the cancel: once 5.6a stores one-day cancels, a lesson cancelled on one side only pairs as unchanged; 5.6a handles it (its From line).
- The next task is 5.5c-3b.

## 18 October 2026: task 5.5c-2b Publish: "Classes taught" and the vacancy kept

- The staff record shows "Classes taught": per year not closed, the classes and groups with their subjects of the person's rows in the published version in force, read by `taughtRows` (`apps/api/src/modules/access/taught-scope.ts`), the query `taughtAt` reads too.
- A vacancy closes once no row of a draft or of a published version that can still run names it and no lesson dated after today is under it (`vacancy_close_holders`, 0083, read by the route and the 0055 trigger); it stays listed. Delete answers `vacancy_in_load` while any load row names it.
- Left out: notices (5.5c-3); when a fill closes the vacancy, and a closed vacancy refused on a lesson's teacher (5.7a, From line).

The next sessions must know:

- A published version stops holding a vacancy only when a later version of its chain has started or its year has passed: one that has not started can still be withdrawn and bring the earlier back.
- `vacancy_close_holders` refuses an application caller a vacancy outside its branches; the owner (the migrator, test fixtures) passes.
- The next task is 5.5c-3.

## 18 October 2026: task 5.5c-2a Publish: withdraw

- `POST /api/timetable/versions/:id/withdraw` (timetable edit, request key) archives a published version before its start; the published version in force before it runs again over its dates, its dated lessons written by `writeDatedLessons` after the full rule set on that run (`withdraw_blocked`), or, with none before it, the dates are left empty (`removeDatedLessons`).
- The journals are synced again, every draft of the branch and year gets a cause `timetable_version.withdraw` (0082), brought up to date as after a publish; the load page has a Withdraw button.
- Left out: "Classes taught" and the vacancy kept (5.5c-2b); notices of a withdraw (5.5c-3).

The next sessions must know:

- A version that runs again is read as if it started on the withdrawn start (`.claude/rules/timetable.md`); its pattern's `teacher_inactive` and Tutor-row results are left to the dated check, which makes them "needs a teacher".
- `lockPublishChain`, `refusingPublish` and `datedAuditOf` (`publish.service.ts`) are shared by the publish and the withdraw.
- The next task is 5.5c-2b.

## 18 October 2026: task 5.5c-1 Publish: journals at publish

- A `journals` table (0081) holds one journal per class or group, subject and year, without cells; its `runs` are the days the published chain's load has it, gaps kept, the last run with no end.
- Every publish brings the journals of its branch and year in line with the whole chain (`syncJournals`, `apps/api/src/modules/timetable/journals.ts`): a new one is opened, a removed one closed, one added again reopened (the same row); audit `journal.open` and `journal.runs`, counted on the publish entry.
- Left out: withdraw and "Classes taught" (5.5c-2); notices and the changed mark (5.5c-3); the per-quarter switches (8.2); cells and the journal page (6.1, 6.2).

The next sessions must know:

- A journal is closed on a day outside its `runs`; never read "closed" from the year's last date (a longer year keeps an open run open).
- The runs read the published versions with `laterVersionsOf`, a tie on a start to the higher number (`runsOf`); withdraw must call `syncJournals` after it archives.
- A journal's lessons are those of its class or group, subject and year: lessons have no journal column.
- The next task is 5.5c-2.

## 18 October 2026: task 5.5b-2 Publish: the preview from the stored lessons

- The impact preview, each carried version's preview and the transition week's dates before the start read the dated lessons stored in the branch (`storedImpactLessons`, `apps/api/src/modules/timetable/stored-lessons.ts`), by branch and dates as the writer reads them; a version with no stored block (published before 0079) is still expanded from its pattern.
- The "after" sides carry the teacher the publish writes (`writtenTeacherOf`, shared with `writeDatedLessons`): needs a teacher is no teacher, a vacancy keeps its own.
- Left out: the lessons holding data that block a removal (6.1); one-day changes, absences and exams sorted into kept, needs a decision and dropped (5.6a, 5.6c); journals, notices and withdraw (5.5c).

The next sessions must know:

- A stored lesson's minutes come from `storedPairOf` with `dayBeginnings` (`dated-check.ts`); read stored moments with them, never a second formula.
- The preview leaves out lessons the expansion created cancelled and keeps a one-day cancel as a lesson held; the transition week counts no cancelled lesson.
- The next task is 5.5c.

## 18 October 2026: task 5.5b-1 Publish: the dated lessons written

- A publish writes the dated lessons of its version over its run (`writeDatedLessons`, `apps/api/src/modules/timetable/dated-lessons.ts`), from the dated check's expansion: an unchanged lesson keeps its row and block, re-pointed; a teacher or room change is made in place; the rest is created or removed; nothing dated today or earlier (0079 refuses a delete or re-point).
- "Replace" gives the archived versions' dates to the new version; "carry" rewrites each carried version's lessons inside its savepoint. The publish answers `timetable_busy` for a clash committed at the same moment.
- Left out: the preview from the stored lessons (5.5b-2); one-day changes and exams kept after a publish (5.6a, 5.6c); lessons with data kept (6.1); journals and notices (5.5c).

The next sessions must know:

- A write that creates or removes dated lessons runs `set constraints all deferred` and ends `immediate` (`writeDatedLessons`); a lesson never changes block.
- Lock order of a publish: the publish lock, the branch, the year, the branch's people and the year's classes `for key share`, the year's versions; `followTutors` takes the versions first too.
- Versions published before 0079 have no dated lessons until a version is published over their dates; 5.5b-2 and 5.9 read the stored lessons and must not take their absence for an empty timetable.
- A class with a lesson dated after today is not archived (0080, `class_has_lessons`); dissolving a class is a version without it, whose publish removes its future lessons.
- The next task is 5.5b-2.

## 18 October 2026: task 5.5a-3b-2 Publish: bringing a draft up to date after a publish

- A draft marked by a publish is compared with the published version in force on the later of its start and tomorrow; `GET .../out-of-date` lists every difference item by item (rows of one subject whose classes meet, or that share a block, with their load fields, lessons in the week and pins), beside the version the draft started from, with who changed it and a default pick.
- `POST .../up-to-date` takes a pick per item, checks the result with the rule engine before writing (`up_to_date_blocked`), writes the picks, clears the causes and makes the draft name the version compared (0078). The builder's panel shows the three sides and the picks.
- Left out: dated lessons, notices and journals (5.5b, 5.5c); a copy that takes the pattern (5.8).

The next sessions must know:

- `writeBlock` (`pattern.service.ts`) writes a block with no audit entry; the grid's `insertBlock` adds `pattern_block.create`. A taken double gets a new `double_pair_id`: 0058 counts a pair across versions.
- 0078 lets `from_version_id` change on a draft only; that the new source is published is the route's rule, under `PUBLISH_LOCK`.
- The next task is 5.5b.

## 18 October 2026: task 5.5a-3b-1 Publish: out-of-date drafts after a change of the setup

- A change of the calendar, the day templates, a teacher's hours or a room's use marks the drafts of its branch in the years it touches out of date, in its transaction, with an audit entry each; the mark is its causes (`timetable_version_out_of_date_causes`, 0077), and `out_of_date_at` is gone. A publish adds its cause to every draft it marks, marked or not.
- `GET /api/timetable/versions/:id/out-of-date` lists the causes with their records and a key; `POST .../up-to-date` with that key deletes them. The builder shows them in a panel, with the check counted.
- Left out: bringing a draft up to date after a publish (5.5a-3b-2).

The next sessions must know:

- A new write that changes what a date of a draft holds calls `markDraftsOutOfDate` (`apps/api/src/modules/timetable/out-of-date.ts`) in its transaction and adds its audit action to `OUT_OF_DATE_ACTIONS` and the check of 0077 (a new migration).
- Version rows are locked `for no key update`, never `for update`: a `for update` lock of a version deadlocks a setup writer that marks it (`out-of-date.test.ts`, at the same moment).
- The next task is 5.5a-3b-2.

## 18 October 2026: task 5.5a-3a Publish: the chain

- A draft can be published to start before a published version of its year with one of three answers, sent with the key of the later versions shown (`laterKey`, `chain_changed` otherwise): "run until" ends it the day before the next start; "replace" archives every later published version (0076 allows published → archived before the start); "carry" makes the draft's teacher and room changes (against the version it was copied from, `carryChanges`) in every later version that still has them, a version where a change meets a blocked conflict left as it is.
- Step 8 asks the question; the check, the dated lists and the impact preview follow the answer, the carried versions' lessons in the preview.
- Left out: out-of-date marks from templates, calendar, availability and rooms and bringing a draft up to date (5.5a-3b); dated lessons, notices and journals of changed or archived versions (5.5b, 5.5c); a copy that takes the pattern (5.8).

The next sessions must know:

- `withRunEnd` (`pattern-facts.ts`) sets the last date of a version's facts; the dated check and the preview read it. `impactOf` reads each date of the "before" side from the published version in force on it.
- 0076 lets a published version that has not started change only `teacher_id`/`room_id` of a load row and `room_id` of a pattern entry (the teacher by the cascade); every other write stays draft-only.
- The next task is 5.5a-3b.

## 18 October 2026: task 5.5a-2c Publish: the readers that follow the published version

- On the run of a published version (its start to the next published start of the branch and year), a class's split and group subjects are those of its group rows whose group is active and draws from the class; before the year's first published version, the active groups as before (`class_group_subject_runs`, 0075). Both class-side commit checks and every class path read it; the automatic placement chooses among the run's groups, and the branch move accept offers and writes by the runs.
- `department_move_loads` leaves out a published version once a later published version of its branch and year starts on or before the move's start date.
- Left out: nothing of the task. Journals at publish (5.5c) and stored dated lessons (5.5b) stay with their tasks.

The next sessions must know:

- `groupSubjectRuns` and `runsWithin` (`apps/api/src/modules/classes/class-groups.ts`) replace `groupSubjectsOf`; `planClassGroups` takes the runs. A new class path reads them the same way.
- A parameter of a SQL function that shares a name with a column of a table it selects from is read as the column: qualify it with the function's name (`class_row_needs_groups.from_day`).
- The next task is 5.5a-3.

## 18 October 2026: task 5.5a-2b-2 Publish: the lessons kept on a shortened day

- On a date whose template has fewer lesson slots than a class has lessons that weekday, step 8 lists the class with its lessons of the day, the default ones ticked; the Academic Vice Principal ticks others and saves, or goes back to the default (`PUT /timetable/versions/:id/day-keeps`, `timetable` `edit`, edit lock). Stored per version, date and class (`timetable_day_keeps`, 0074), copied with a draft.
- `datedPattern` applies the choice: a kept lesson keeps the slot of its number when the date has it, the others fill the free lesson slots in their order; the rest are cancelled "not in the day's template". The dated check, the cancelled list, the preview (its "before" side with the published version's own choices) and the transition week follow, and 5.5b's dated lessons will.
- Left out: stored dated lessons (5.5b); applying a choice to stored lessons after a calendar or template change (with stored lessons); the handbook (paused).

The next sessions must know:

- `DatedPatternInput` now needs `gradeOf` and `keptOn`; `DatedBlock` needs `slotPosition`; the output adds `shortened` and `unusedKeeps`.
- A choice applies only where the day is shortened for the class; elsewhere it is unused, listed with Remove. An empty list always removes a choice.
- An error code must not end in a plural suffix (`_one`, `_few`, `_many`, `_other`): the locale types read it as a plural form (`day_keep_too_many` became `day_keep_over_slots`).
- The next task is 5.5a-2c.

## 18 October 2026: task 5.5a-2b-1 Publish: the impact preview and the transition week

- Step 8 shows what a publish changes: the draft's lessons of every date compared with those the published version in force before the start gives (`publishImpact`, rule engine): created, moved (per class or group, subject and week), removed and changed (teacher or room), grouped into lines with a count and dates; the teachers (notified, no account, vacancy), classes and rooms affected; the lessons per week under each vacancy. No migration.
- The transition week of a start that is not a Monday (`transitionWeek`): every class or group and subject, its lessons before the start (each date from the version in force on it) and from it, against the draft's load. Differences need a tick; the publish carries their key (`transitionKey`) and is refused `transition_unacknowledged` without it or with a stale one. The publish's audit entry keeps the counts and the rows acknowledged.
- 5.5a-2b is split: 5.5a-2b-2 (the lessons kept on a shortened day) follows.
- Left out: the shortened-day choice (5.5a-2b-2); the lessons holding data that block a removal, and the stored lessons as the "before" side (5.5b); sending the notices (5.5c); the handbook (paused).

The next sessions must know:

- `datedLessonsOf` (`dated-check.ts`) expands any version's pattern over a range of dates; the check and the preview use it, and `datedCheck` answers its expansion (`dated`).
- Lessons created as cancelled are in neither side of the preview; a lesson is matched by class or group and subject, never by row or entry id.
- The next task is 5.5a-2b-2.

## 17 October 2026: task 5.5a-2a Publish: the dated check of every date

- Publish checks every date of the version, not only its pattern: `datedPattern` (rule engine) gives the pattern's lessons on each date (calendar, special days, worked Saturdays, exam weeks, vacations, lessons matched by their order in the day), and `dated-check.ts` checks each date with `checkTimetable` in dated mode against the other branches' stored claims (`teacher_claims_elsewhere`). A blocked result only a date shows refuses (`date_blocked`, by date); a later availability entry gives warnings by date (`CheckOptions.availabilityFrom`); lessons the day cannot hold (`cancelledLessons`) and lessons that will need a teacher (`needsTeacher`: no Tutor or a Tutor's clash, a worked weekday off, a teacher out after the start) are listed, never refusing. Step 8 shows them. No migration.
- 5.5a-2 is split: 5.5a-2b (impact preview, transition week) and 5.5a-2c (`class_group_subjects`, `department_move_loads`) follow.
- Left out: the preview and the transition week (5.5a-2b); the two readers (5.5a-2c); own exams and stored one-day changes (5.5b); "needs a room" from a room closed after the start (rooms have no dated status yet; room closures later); the handbook (paused).

The next sessions must know:

- Until 5.5b writes dated lessons, the dated check meets another branch only through stored claims (exams today); the tests write the other branch's lessons as 5.5b will.
- "Needs a teacher" for a teacher not available on the real day is decided per lesson (`DatedLesson.followsWeekday`, review of #140), never for the whole date.
- `datedPublishResults` keys a repeat of a pattern refusal by rule, own entries, other branches and detail without the date; a dated answer names own pattern entries and `detail.branchId` only.
- The next task is 5.5a-2b.

## 17 October 2026: task 5.5a-1 Publish: the route, its checks and one at a time

- Step 8 of the builder publishes a draft: the start date (tomorrow at the earliest, the later of next Monday and the year's first day by default, the coming quarters as shortcuts), every reason it cannot be published and the warnings (`GET …/publish-check`), Publish after a confirmation (`POST …/publish`, with a request key). Refused: a start before tomorrow or outside the year, a published version starting on or after it, a draft out of date, steps 1 to 4 not ready, a load row problem, a blocked result of the pattern, a difference from the load (unless "deliberately short" with a reason, a new field of the load row), a year without four dated quarters, a graded subject without its distributions for the quarters touched. One refusal answer lists them all (`publish_blocked`).
- 0073: the status (draft to published only), `out_of_date_at` (a publish marks the other drafts of the branch and year that do not descend from it; a copy carries the mark), `short_reason`; the edit lock and the mark are frozen on a published version. One school-wide publish lock; the drafts of the year are locked in id order before `lockDraft`. A refused publish changes nothing.
- 5.5a is split: 5.5a-2 (dated checks and the impact preview) and 5.5a-3 (out-of-date drafts and the chain) follow.
- Left out: 5.5a-2, 5.5a-3, dated lessons (5.5b), journals, notices and withdraw (5.5c), the handbook (paused). A repeat that waits for the first request with the same key has no time limit of its own (decision 16; the open line of 0.4b is closed).

The next sessions must know:

- A publish writes the pattern (Tutor rows follow) and then the status in one transaction: `set constraints all immediate` runs the deferred pattern checks while it is still a draft.
- `LoadKit.setVersion` writes `draft` and `archived` past the status trigger, for the states earlier tests stand on.
- Until 5.5a-2 the publish check reads each other branch's version in force on the start date only, and `class_group_subjects` and `department_move_loads` keep their readers.
- The next task is 5.5a-2.

## 17 October 2026: task 5.4c-3b Grid: mixed pairings

- A half of a mixed split is placed in the grid "Paired with" a half of another subject's mixed split of the same class, one block of two lessons (boys' physical education with girls' technology, the reverse in another slot), or as its whole split; from "To place", the Place form, "Suggest a place" and as a double; undo and redo place a pairing again with its partner. No migration.
- The rule engine: `mixedPartners`, `pairingProblem`, `placeRowsOf` and `newBlockOf(model, row, partner)`; `checkBlocks` reports a block that is neither one block of the load nor a pairing (`split_apart` with `rows`); `subject_twice` is counted per student. The place and rearrange routes take `partnerRowId` (404 outside the version, 409 `pattern_mixed_partner`); `pattern_mixed_block` is gone.
- Left out: pins of a pairing (5.11), pairings in the solver (5.10, 5.11), dated pairings (5.5b), the handbook (paused).

The next sessions must know:

- A body that builds a block again names its rows with `placeRowsOf` (both rows of a pairing), never `lessons[0]` alone; `writeOf` of `grid-history.ts` takes the model.
- `EngineLoadRow.block` and `partners` are filled in pattern mode only; dated mode skips the pairing check until 5.5b fills them.
- Phase 5's next task is 5.5a.

## 17 October 2026: task 5.4c-3a Grid: double lessons

- A double lesson is placed in the grid from "To place" or the Place form (a "Double lesson" switch on rows that allow doubles), moved as one by either half (the other half beside it, `pairAt`), re-roomed in both halves and removed as one; each is one step of undo and redo. "Suggest a place" on a half offers the pair's free slots, applied by the move route. No migration: `pattern_blocks.double_pair_id` (0058) is written now.
- The rule engine checks a double per load row (a double of a split was always `double_apart`) and has a new blocked rule `double_not_allowed`.
- 5.4c-3 is split: 5.4c-3b (mixed pairings) is next.
- Left out: mixed pairings (5.4c-3b); joining or splitting a placed double (not planned); pins of doubles and doubles in the solver (5.10, 5.11); dated doubles (5.5b); the handbook (paused).

The next sessions must know:

- `PatternBlock` carries `doublePairId`; `otherHalf` finds the other half; a route that moves a block of a pair moves both (`pairAt`) and defers the clash constraints.
- In a browser test, drag within the first row of the board: the status lines of a drag make the rows below taller and the drop lands off target.
- The next task is 5.4c-3b.

## 17 October 2026: task 5.4c-2 Grid: undo and redo

- Undo and Redo on the grid (buttons that name the step, Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y) over the page's own placements, moves, swaps, room changes, removals and applied suggestions. Each step is what one write changed (`stepOf` of `apps/web/src/features/timetable/grid-history.ts`) and is taken back through the route of its kind (`writeOf`), so the rule engine and the API check it; a refused step is shown and kept; a step whose lessons changed since (the board is read again first) is dropped with a message.
- Routes widened, no migration: place takes `rooms` by load row (`null` = no room); the room route takes `roomId: null`; rearrange takes `remove` (one block, removed in the same transaction, left out of the check of the moved blocks) and `null` rooms; `roomChange` takes `null`.
- The history lives in the builder page per version (`useGridHistory`), at most 50 steps; cleared on reload, another version, and when another account holds the edit lock.
- Left out: steps of double lessons and mixed blocks (5.4c-3, From 5.4c-2 line); Regenerate reading the locks (5.10, 5.11); the handbook (paused). The browser test ran here with the installed Chromium (a scratchpad `PLAYWRIGHT_BROWSERS_PATH` pointing at it).

The next sessions must know:

- A new grid write records its step with `recordedAnswer(kind, before, answer)` in `grid-step.tsx`; a write of several blocks that must go back together is one step and needs a route that takes them back in one transaction.
- The next task is 5.4c-3.

## 17 October 2026: task 5.4c-1 Grid: the edit lock and locks

- One person edits a draft at a time: every draft write takes the edit lock (`lockDraft`, stored as `edit_holder_id` and `edit_seen_at` on `timetable_versions`, 0072), kept by the holder's writes and "still here" calls after a key or pointer; after 5 minutes without activity another account takes over and the earlier holder gets `timetable.draft_taken_over`. Others see a banner with the holder and Take over; the page is read only.
- Locks of a lesson (its block), class, teacher or weekday (`timetable_locks`, 0072; routes `POST/DELETE …/locks`); `lockedBy` of `packages/timetable-rules/src/locks.ts`; "Suggest a place" and the rearrange route (`pattern_locked`) leave locked lessons in place; hand moves are allowed (decision 8).
- 5.4c is split into 5.4c-1, 5.4c-2 (undo and redo) and 5.4c-3 (double lessons and mixed blocks).
- Left out: undo and redo (5.4c-2); doubles and mixed pairing (5.4c-3); Regenerate reading the locks (5.10, 5.11); live updates (8.3b, deferred); the handbook (paused). The browser test was not run here (the installed Chromium does not match Playwright 1.63); CI runs it.

The next sessions must know:

- Every draft write calls `Timetable.lockDraft(transaction, access, id, requestId)`; `lockDraftRow` is the row lock alone (`requireReady`). A test that writes one draft as two accounts calls `LoadKit.freeEditLock` between them.
- A takeover sends a notification: an API test kit whose routes take over a lock needs `dayTemplatesKit({ jobs: true })`.
- The next task is 5.4c-2.

## 17 October 2026: task 5.4b-2b Grid: "Suggest a place"

- A tile of the class board and an entry of "To place" have "Suggest a place": up to five free slots, fewest warnings first (a slot held only by its room is offered with another room, after the others), or, when none is free, up to three rearrangements of two or three blocks. The search is `suggestPlaces` of `packages/timetable-rules/src/suggest.ts`, run in the browser with a budget of 2,000 checks; each trial is the route's own check.
- Route `POST …/pattern/rearrange` (one to three changes, at most one new block, rooms by load row), one transaction, clash constraints deferred; audit `pattern_block.rearrange` per moved block and `pattern_block.create` for a new one, each with `rearrangedWith`. The grid answer gains `pins`. `newBlockOf` moved into the rule engine. No migration.
- Left out: locks and undo of a suggestion (5.4c, From 5.4b-2b line); preference weights in the ranking (the solver, 5.10); the handbook (paused). The browser test was not run here; CI runs it.

The next sessions must know:

- A new block is built only by `newBlockOf` of `packages/timetable-rules`; the web re-exports it from `use-slot-status.ts`.
- The next task is 5.4c.

## 17 October 2026: task 5.4b-2a Grid: "to place", the room picker and the conflict panel

- Step 7 has a "To place" panel (blocks short of their load, dragged or placed with the slot list), a room picker on each lesson and in the place form (rooms free in the slot, best fit first), and a conflict panel with "Show"; the checklist shows step 7's errors and warnings.
- Route `POST …/pattern/:blockId/room` (audit `pattern_entry.room`); the place route takes a `roomId`; `GET …/readiness` adds `grid`; a teacher change of a row with placed lessons is checked by the rule engine. No migration.
- 5.4b-2 is split; 5.4b-2b ("Suggest a place") is the next line.
- Left out: "Suggest a place" (5.4b-2b); locks, undo, the edit lock (5.4c); the "to place" entries of a reopened version (5.8); "deliberately short" (5.5a); the handbook (paused). The browser test was not run here (the installed Chromium does not match Playwright); CI runs it.

The next sessions must know:

- A room of a pattern lesson is checked only through `roomChange` (`packages/timetable-rules/src/rooms-pick.ts`); the picker and the route call it.
- A new block not placed yet is `newBlockOf` (`use-slot-status.ts`); a drop of it is `place`.
- The next task is 5.4b-2b.

## 17 October 2026: task 5.4b-1 Grid: other branches and the views

- Every pattern check (grid moves, the write routes, the pins' check of step 5) counts the teachers' lessons in other branches' published patterns as busy-elsewhere placements (`fixed`) with the travel time around them, and warns `other_draft` for other branches' drafts; 0071 adds `timetable_busy_elsewhere` and `timetable_drafts_elsewhere` (times and branch only).
- The grid has views by class, teacher and room; teacher and room views are on a clock axis, read only, with grey "Busy elsewhere" blocks in the teacher view and a button to the class board. No new route, no new audit kind.
- 5.4b is split; 5.4b-2 has the "to place" panel, the room picker, "Suggest a place", the conflict panel and step 7's mark.
- Left out: those panels (5.4b-2); later versions of other branches by date (5.5a); locks, undo, the edit lock (5.4c); the handbook (paused).

The next sessions must know:

- A check of the pattern takes its placements from `checkedPlacements(model, blocks)`, never `patternPlacements` alone, or busy-elsewhere lessons are missed.
- A result may name a lesson of another branch (`lessonIds`); `facts.branches` gives its name.
- The next task is 5.4b-2.

## 17 October 2026: task 5.4a Grid: board and drag

- Built step 7 of the builder (`/timetable/builder?step=grid`): the board of one class (weekdays across, its lesson slots down), with drag (Pragmatic drag and drop), move, swap, place from an empty slot and remove; while a lesson is moved every slot shows free, warning or blocked with the rule, and the Move button gives the same list by keyboard and touch. Read only for the Principal, a version that is not a draft, and at phone width.
- Routes `GET …/grid`, `POST …/pattern`, `POST …/pattern/:blockId/move`, `POST …/pattern/swap`, `DELETE …/pattern/:blockId` (`timetable` view and edit), audit `pattern_block.create`, `.move`, `.swap`, `.delete`; a blocked rule refuses with `pattern_blocked` and the rules in `details`. No migration.
- The engine has the pattern facts as data (`facts-data.ts`, `patternModel`), the lessons of a block at a slot (`pattern-place.ts`, used by the pins too), `checkCandidates` and `WEEK_COUNT_RULES`; every rule code has its text in three languages.
- Left out: the "to place" panel, the room picker, "Suggest a place", the conflict panel and step 7's mark, the views by teacher and room, busy-elsewhere blocks and the other-draft warning (5.4b); locks, undo, the edit lock, mixed halves and double pairs (5.4c); the handbook (paused).

The next sessions must know:

- The grid answer carries the engine's input as data (`PatternFactsData`); the browser and the server build `Facts` with the one converter `patternModel`. A fact added to `readPatternFacts` reaches the grid with nothing else to change.
- A write of the pattern goes through `TimetablePattern` (`pattern.service.ts`): `lockDraft`, `checkCandidates` on the changed blocks, then the write; a swap defers the clash constraints to the commit (`pattern-queries.ts`).
- The next task is 5.4b.

## 17 October 2026: task 5.3b-2 Draft builder, step 5: pinned lessons

- Built pinned lessons in step 5 of the builder: `timetable_pins` (0070: a load row, a weekday, a slot position; drafts only, no update, removed with the row), routes `POST …/pins` and `DELETE …/pins/:pinId` under `timetable` `edit`, audit `timetable_pin.create` and `.delete`; the panel lists, adds and removes pins and shows their conflicts.
- The engine reads a weekly pattern from the database for the first time (`pattern-facts.ts`); `pinnedPlacements` (`pins.ts` of the rule engine) places each pinned block, `checkTimetable` checks the pins on their own, and step 5 is ready only with no blocked result, no pin problem and the pins confirmed (`rules_confirmed` holds their ids). The load step lists a Tutor of two classes pinned at the same time.
- Left out: busy-elsewhere lessons of other branches in the pins' check (5.4b, decision 1, Look first); pins of a mixed split (5.4c); locks (5.4c); the handbook (paused).

The next sessions must know:

- A pattern check reads its facts from `readPatternFacts` (`apps/api/src/modules/timetable/pattern-facts.ts`); what it does not read yet is written at its top.
- The confirm of step 5 carries `{ weights, pins }`; a new part of step 5 joins `rulesReadiness` and `confirmationOf`.
- The next task is 5.4a.

## 17 October 2026: task 5.3b-1 Draft builder, step 5: rules, weights and the gate

- Built step 5 of the builder (`/timetable/builder?step=rules`): the fixed rules (`FIXED_RULES` of the rule engine, texts `timetable.rule.<code>`), a weight from 0 (not used) to 10 for each of the eight preferences of `06`, and the confirm of the weights shown; routes `PUT …/preferences` and `POST …/rules/confirm`, migration 0069 (eight `weight_*` columns and `rules_confirmed` on `timetable_versions`), audit `timetable_version.preferences` and `.rules_confirm`.
- Readiness has step 5 (`rulesReadiness`); `ready` is `draftReady` over steps 1 to 5. The gate is `requireReady` of the timetable service (409 `draft_not_ready`); a copy takes its source's weights, unconfirmed.
- 5.3b is split: 5.3b-2 (pinned lessons, their check on their own, the Tutor-of-two-classes list) is the next line.
- Left out: pins (5.3b-2); the run route that calls `requireReady` (5.11); the solver's use of the weights (5.10); the names of the other rule codes (5.4a); the handbook (paused).

The next sessions must know:

- A new check of step 5 goes into `rulesReadiness` and into what `rules_confirmed` stores; the confirm carries what the person sees and is refused with `preferences_changed` otherwise.
- The next task is 5.3b-2.

## 17 October 2026: task 5.3a Draft builder, steps 1 to 4

- Built the draft builder (`/timetable/builder`): the checklist of the eight steps of `06`, steps 1 to 4 open, 5 to 8 marked not yet available; the readiness route `GET api/timetable/versions/:id/readiness` and the confirm of step 1's templates table (`POST …/templates/confirm`, migration 0068, audit `timetable_version.templates_confirm`).
- The step checks are pure functions of `packages/timetable-rules/src/readiness.ts`; the service reads the facts once (`template-cells.ts`, `totalsOf`). The quarter shortcuts are on both start date forms.
- Decision 2 (Look first): templates weekday by weekday from the later of the start date and today, availability from the one entry in force on that date; the totals of the load page now read hours that way too.
- 5.3 is split: 5.3b (step 5, pins, the Tutor-of-two-classes list, the gate) is the next line.
- Left out: step 5 and the gate (5.3b); generation (5.11); the grid (5.4a to 5.4c); publish (5.5a to 5.5c); the handbook (paused).

The next sessions must know:

- A new step check goes into `readiness.ts` of the rule engine and into `draftReady`; the page opens a step listed in `BUILDER_STEPS` (`builder-search.ts`).
- The confirmed table is compared on template id and slot kinds and times only, never on dates or names (`templatesReadiness`).
- The next task is 5.3b.

## 17 October 2026: task 3.6c-2 The owner's answers of 15 October: Tutor lessons follow the Tutor

- Built answer 2 of 15 October and answer 1 of 16 October (issue #42): a Tutor row (Maʼnaviyat soati, the Homework slot) holds the class's Tutor, written by the server; the load routes take no teacher for it and the database refuses another (migration 0067, `load_no_tutor`, `load_tutor_row_teacher`).
- `followTutors` (`apps/api/src/modules/timetable/tutor-lessons.ts`): on every change of a class's Tutors, the dated Tutor lessons dated after today take the Tutor in force at their start, or need a teacher on a clash (`checkTeacherTime`, `teacher_claims_elsewhere`); drafts re-point their Tutor rows; each path audits it. `POST api/classes/:id/tutors/preview` shows it on the give form.
- Rule engine: `tutorAt`, `isTutorRow`, `checkTeacherTime`; `tutorStaffIds` is `tutorOnStart` everywhere.
- Left out: notices and the "changed" mark (5.5c), publish (5.5a, 5.5b), one-day changes, absences and substitutions on Tutor lessons (5.6a, 5.7a, 5.7b), each with a "From 3.6c-2" line; the handbook (paused). The browser test was not run here (the installed Chromium does not match Playwright); CI runs it.

The next sessions must know:

- Read a class's Tutor only through `tutorAt` (TypeScript) or `class_tutor_on` (SQL). A new path that changes `class_tutors` calls `followTutors` in its transaction and puts `auditOf` in its entry.
- A test that needs a Tutor row of another teacher writes it with `LoadKit.rowAsBefore`; `LessonsKit.source` takes `rowTeacherId` for a Tutor row.
- The next task is 5.3.

## 16 October 2026: task 3.6c-1 The owner's answers of 15 October: the year result and no extra lessons

- Built L210 and answer 1 of issue #42: `yearResult` means the quarter results as published (each rounded half up), exactly, and rounds once more (50, 50, 49, 50 give 49.75, shown 50, grade 3); `CALC_VERSION` 2; reference journal `year-50-50-49-50.json`.
- No extra lessons: `countsForAttendance` gone from `packages/calc` (stored-record format 1 refuses it), `Placement.extra` gone from `packages/timetable-rules` (the exam-week rule reports every lesson); migration 0066 drops `lesson_blocks.kind` and makes a block's version and pattern block and a lesson's load row and pattern entry `not null`.
- 3.6c is split: 3.6c-2 (Tutor lessons follow the Tutor) is the next line. 5.6a no longer names an extra lesson.
- Left out: the Tutor lessons (3.6c-2); the handbook (paused until the release).

The next sessions must know:

- A database test that writes a dated block takes its version, pattern block, load rows and entries from `LessonsKit.source` (the claims harness and `lessons.database.test.ts` do it for you); it widens the subject's grades to the unit's.
- The year result takes the exact quarter results and does the rounding itself; never pass it shown figures.
- The next task is 3.6c-2.

## 16 October 2026: task 3.6b-3 The owner's answers of 15 October: the department move on its start date

- Built L195 of issue #42. Migration 0065: `department_before` and `department_before_since` on `subjects` and `staff_divisions` (the department in force until `department_since`), with a check and a foreign key each; `department_id` keeps meaning the department after the move, which every rule reads (decision 1).
- One rule in one place: `departmentChangeKind` (`packages/shared`) tells a move, a change of a plan, a cancel and no change, for the server and both forms; `departmentInForce` (`department-moves.ts`) gives what a record shows today in branch time, for the staff and subject answers, the exports and the personal-data report. A cancel runs the load check from today; the locked read must agree with the unlocked one on the kind and the stored plan (`staff_changed`, `subject_changed`).
- Screens: "Moves to <department> on <date>" on the staff and subject panels; the forms start on the planned department and date and say "Cancels the move to …" for the department in force; the subject pickers (teacher, vacancy) offer the department after the move. The browser step of `e2e/department-move.ts` checks the panel line and the list.
- Left out: the routing of open requests (7.2 and 8.4, their "From 3.6b-3" lines, decision 2); the handbook pages (3.7, its "From 3.6b-3" line). A move saved by 3.4c before 0065 with a start date after today keeps no department before it and shows the new one at once.

The next sessions must know:

- Read what a record shows of its department only through `departmentInForce`; a rule keeps reading `department_id`. A new writer of a department move goes through `departmentChangeOf` and `departmentColumnsAfter`.
- The lists filter and sort by department in the browser over the answer's `departmentId`, the department in force; no server query filters by department.
- The next task is 3.6c.

## 16 October 2026: task 3.6b-2 The owner's answers of 15 October: the year's dates and the return in August

- Built L128 and L170 of issue #42. Migration 0064: `year_cut_holds` (one function for the trigger and the route), `academic_years_dates_guard` and `academic_years_dates_follow` in place of 0045's `academic_years_has_members`, and the shrink rule of class and group rows (0062) with one path added: a row may move its own end only in the exact shape of the follow (depth 2, a transaction-local mark `app.year_follow`, the year's old and new end).
- The year edit reads the year, locks the rows that run to its last day (`lockFollowingRows`), then the branch row, then the year row (code round 1: a withdraw holds its row and then takes the branch FOR KEY SHARE for its audit entry); refuses `year_cut_holds` with at most 50 stays as fields (`stay`, worded by the screen) and the count of the rest (`more`); the audit entry carries `rowsFollowed`.
- A return and the Super Admin's restore may be dated the first day of the branch's next planned year; `POST /api/people/students/:id/return/cancel` takes it back until its date (the cancel of a restore needs the Super Admin); the planners read a row and its `cancel` row as one stay; the History tab joins them.
- Screens: the refusal list under the year form; "First day of next year (<date>)" in the return and restore forms; "Cancel the return" on the record. Browser test `e2e/return-august.spec.ts` (seeded "August return browser test branch").
- Left out: lessons, exams, marks and attendance in the days cut off (5.6b, 8.1 lines); the handbook pages (3.7, its "From 3.6b-2" line). A cancelled return gives the grade back and keeps the contract row (no delete right); the next return with the same contract number adds none. A row emptied by a leaving or a move counts in `year_cut_holds` with the days a cancel gives back (code round 1).

The next sessions must know:

- A new writer of a class or group row's `own_until` goes through the follow of 0064 or is refused by the shrink rule; a change of a row that only updates it (a withdraw) meets the year edit on the rows, so the edit takes the rows before the branch and the year (`.claude/rules/database.md`).
- Read the last stay of a student's status rows through `lastStay` in `student-status.ts`, not `live.at(-1)`, when a cancelled return can precede it.
- The next task is 3.6b-3.

## 16 October 2026: task 3.6b-1 The owner's answers of 15 October: the same-person mark by phone

- Built L81 of issue #42 and the answer of 16 October: the mark "same person" is read from the phones (migration 0063: `same_person_staff`, `same_person_relative`, the stored `relatives.staff_id` dropped with an entry for each hand mark the phones do not give); staff phones are unique (`staff_phone_idx`, left and archived included); every phone write takes `phone_owner_lock` and writes the mark's change in its entry and in `relative.same_person` / `relative.same_person_removed` with a cause.
- A new relative with a staff phone of the branch takes the staff name and email; a new staff member with a parent's phone takes the email; `staff_phone_taken` and `phone_is_staff` refuse; the two hand-mark routes and the Parent panel's mark buttons are gone.
- The browser test found that a new parent with a staff phone of the branch was refused "Fill in this field." in both forms: the locked name and email are now what the form checks and sends (`newRelativeDetails`).
- 3.6b is split: 3.6b-2 (L128, L170) and 3.6b-3 (L195) are the next lines. Left out: the handbook pages (3.7, its "From 3.6b-1" line).

The next sessions must know:

- Read a mark only through `same-person.ts` (`staffOfRelatives`, `relativesOfStaff`, `marksOf`); a new writer of a relative's main phone or a staff phone calls `lockPhones` for the old and the new phone before the write, reads `marksOf` before and after, and records `changesBetween` with `recordMarkChanges`.
- A test fixture that writes staff gives each record a phone of its own: `staff_phone_idx` refuses a second one.
- The next task is 3.6b-2.

## 16 October 2026: task 3.6a The owner's answers of 15 October: who sees what

- Built L32, L48, L50, L59, L136, L147 of issue #42 (L157 was built by 3.5b): a Teacher reads the students taught in the published load in force, Basic only; the diagnostic score has its own area `student_diagnostic`; the Head Tutor reads and exports every group; the Head Teachers export Basic; a Tutor exports Contact and the score of own class, per row; groups on every row; the Head Teachers list names every holder in full through `audit_names`; the Principal searches the Parents list by phone.
- No migration. The browser test `e2e/who-sees-what.spec.ts` (seeded "Who sees what browser test branch") runs in CI; the cloud session has no matching browser.
- Left out: the handbook pages (3.7, its "From 3.6a" line); the journal side of a Teacher's students (8.1, its "From 3.6a" line); "Classes taught" (5.5c).

The next sessions must know:

- A student's scope is `StudentPlaces` (classes and groups, in force or planned): `studentPlaces`, `placesOfStudent`, and `studentReaderOf(access, area, places)` in `class-scope.ts`; a Teacher fits by `taughtAt` (`taught-scope.ts`), filled by the guard into `classIds` and `groupIds`.
- `readsAsTeacherOnly` decides the Basic-only answer, `listsBranchStudents` whether the list is the branch's or the taught students only.
- The groups of a student file are per role (`EXPORT_GROUPS_OF_ROLE`, `student-export.ts`) and per row (`rowWrites`, `ExportInput.rowAllows`).
- Until 5.5 publishes, a Teacher's Students list is empty; tests write a published version as the migrator.
- The next task is 3.6b.

## 16 October 2026: task 3.5c Hand test of Phase 3: one stay in a class, and the History tab

- Built issue #105, Part D (H34 to H36): a cancel or an undo of a leaving or of a move grows the row it cut back (migration 0062: the grow-back and join paths of the shrink triggers, the days given back checked at the commit, `class_memberships_one_stay` and `group_memberships_one_stay`, the end `joined`, `student_moves.replaces_move_id`); the merge joins the stays it brings together; the migration joined the rows already split and linked the changed moves.
- History: one line per stay in a class and a group ("until now", "from <date>", the last day), a changed move as one line with its changes, "moved" only of a move that happened.
- Left out: the handbook pages (3.7, its "From 3.5c" line); the journal side of a stay (8.6).

The next sessions must know:

- A take-back updates the cut row (`applyMembershipPlan` `grows`, `CoverRow.growId`); never write a continuation row of the same class or group: the database refuses two adjoining rows at the commit (`stay_continues` on a route).
- The student's `version` is `studentVersion` (`class-membership-rows.ts`): status rows, class rows and the class moves taken back.
- `joinAdjoiningRows` joins two adjoining rows; a join takes the later row's end and changes no day.
- The next task is 3.6a.

## 15 October 2026: task 3.5b Hand test of Phase 3: forms, refusals and messages

- Built every item H22 to H33 of issue #105 (Part C): Give Tutor says who gives roles and links to Staff; Archive off while a class or group holds students; a full class marked in the Add student choice and named with its first full day in every seat refusal (the class move now checks seats before its write); one phone parser (`storedPhone`, `PHONE_FORMAT`) for every phone field and schema; Save waits for the relative lookup; the language question once per move; the panel stays on History; the merge preview lists the values that differ; the reasons no teacher can take a load row; the vacancy Subjects field with its line; a branch switch closes the old branch's record; Parents and children by phone in Ctrl+K.
- A browser test (`e2e/hand-test-3-5b.spec.ts`) adds a student with a pasted phone and a full class, switches branch with an edited class open, and finds a parent and the child by phone.
- Left out: Part D (H34 to H36), task 3.5c; the handbook pages, task 3.7 (its "From 3.5b" line); the Parents list's phone search for the Principal (a known gap, on 3.6a's "From 3.5b" line).

The next sessions must know:

- `PhoneField` (`components/field.tsx`) is the phone field of every form; the schemas read phones through `storedPhone`: an Uzbek number is "+998" and exactly nine digits.
- `class_full` from a check before the write carries `classId`, `fullFrom` and `students`; `useClassFullText` names it on the screen. `fullFrom` reads `class_members_peak` on the candidate days of the stay.
- `usePhoneLookup` and `linkingFound` (`relative-form.tsx`) are the lookup a Save waits for.
- The next task is 3.5c.

## 15 October 2026: task 3.5a Hand test of Phase 3: wording and small screen fixes

- Built every item H1 to H21 and H11b of issue #105 (Parts A and B): the list counts in words; the branch name written once; a scheduled leaving in the future tense; the duplicate class or group name, the language question of a move and a return, and the department move refusal naming the class with its grade; surname-first headers in the lists and exports; the Russian and Uzbek words; the role switch as a menu button with its hint; the incoming moves hidden when empty; "From <date>" for a later start (list, record, Ctrl+K, merge preview, export); "Change log"; scrollbar-free tabs with a faded cut edge; short phone tab labels; folded filters; every class in the Class filter; primary empty-state buttons; the teaching load and its totals as cards at phone width.
- H20: nothing in the source hides the refusal list; the browser test shows that only the modal "Leave without saving?" (opened by the version link) hides it while open, as it must, and that it is readable before and after.
- A browser test (`e2e/hand-test-3-5a.spec.ts`) opens the Students list, a student panel, Classes, Parents and the teaching load at 375 and 1440 px in Uzbek and Russian; screenshots in `docs/screens/3.5a`.
- Left out: Part C (3.5b) and Part D (3.5c); parents typed first name first on the test site keep that order (one field stored as typed, decision 2); the wording is the builder's proposal, the owner corrects it later.

The next sessions must know:

- `startsLater` (`packages/shared`) decides "From <date>"; the search answer of students and each side of the merge preview carry `startsOn` and `today`.
- `RecordForm` and `FailureAlert` take a `failureText`/`text` for a refusal said more exactly than its code; `useTakenRecord` finds the record named by `already_exists`.
- A list row of tabs takes the class `scroll-row` and `useScrollRow`; a menu page needs a `shortKey` for the phone tab bar.
- The next task is 3.5b.

## 15 October 2026: task 5.2 Rule engine

- Built in `packages/timetable-rules` (`rules.ts`, `placement.ts`, `check.ts`): `checkTimetable` and `checkCandidate` give every blocked rule and warning of the `06` Rules table for lessons and exams by clock time, each result with its rule code and the placements involved; `slotStatus` for the grid. 61 engine tests, one a fast-check property test of the clash sweep against all pairs.
- The class's most lessons per day as a branch setting (0061, `PUT /api/setup/settings/class-daily-lessons`, the settings page in three languages).
- Left out: calling the engine from routes, the grid, publish, one-day changes, exams, substitution and the solver (5.4a, 5.5a, 5.6a, 5.6c, 5.7b, 5.10, each with a "From 5.2" line); storing "deliberately short" (5.5a); the texts `timetable.rule.<code>` (5.4a).

The next sessions must know:

- A caller builds `Facts` as `placement.ts` documents (which date each fact is read on); the engine throws on a placement whose teacher, unit, subject or room is missing from the facts, and leaves out what the caller does not pass (cancelled lessons, exempt students).
- `noSubjectTeacherFree` relaxes only a substitute's own lesson in a dated call.
- The next task is 3.5a (the hand-test fixes of issue #105 come first), then 3.5b to 3.6c, then 5.3.

## 15 October 2026: the owner's answers on issue #42

- The owner answered every Look first decision of tasks 2.2b to 4.2 (211 items): 198 confirmed, 12 changed, and two more answers (no extra lessons; Tutor lessons follow the Tutor). The comment of 15 October 2026 on issue #42 lists them.
- Tasks 3.6a, 3.6b and 3.6c build the changes, after 3.5a to 3.5c.

The next sessions must know:
- Until 3.6c is merged and `/spec-change` updates the spec, the owner's answers on #42 rule where the spec or an earlier decision says otherwise: no extra lessons or make-up lessons for one class; Maʼnaviyat soati and the Homework slot are held by the class Tutor in force; the year result is the mean of the quarter results as shown; one phone number belongs to one adult.

## 15 October 2026: task 5.1b Exams and later changes against the claims

- Built in migration 0060: `exams`, `exam_rooms`, `exam_room_classes`, `exam_invigilators` and `lesson_block_class_outs`; exam claims in `time_claims` (a new kind `exam_group_class` for a group that sits, holder its own block), so lessons and exams meet one rule; completeness, a final cancel, a group only in its own lesson's slots.
- The re-check of future claims: a class added to or removed from a group, a membership or a merge that puts a student in two lessons of a block, a room's switch, number at once or capacity; a stale copy of a room's switch refused (`room_shared_stale`). 54 database tests as `sodiq_app`.
- Left out: exam routes, the lesson-to-exam link and restore, the checks of routes and engine (5.6c, 5.2); a day off, a special template and year dates against exams (5.6b): each with a "From 5.1b" line.

The next sessions must know:

- A writer of an exam's rows meets others on the exam row (`FOR UPDATE` in `exam_claims`); a group lesson's block takes the group's advisory lock; a block's student check takes the units' locks, then the block's.
- A block that has started keeps its class claims; a re-check reaches only blocks and exams that start after `app.now`, and a room's claims that have not ended.
- The next task is 5.2.

## 15 October 2026: task 5.1a Lessons, pattern and time claims

- Built in migrations 0058 and 0059: pattern blocks, entries and block classes with the teacher, room and class rules per version and weekday; dated lesson blocks and lessons with their own start and end; `time_claims` with the teacher, room and class exclusion constraints across all branches.
- The shared-room trigger (lessons at once and students against capacity), the student-in-one-lesson-of-a-block trigger, the double-pair checks; claims written only by triggers. 62 database tests as `sodiq_app`.
- Left out: exams and the re-check of claims on group classes, memberships and a room's switch (5.1b); deletes, version re-pointing and every route (5.4a, 5.5b, 5.5c, 5.6b, 5.8), each with a "From 5.1a" line.

The next sessions must know:

- No route writes lessons yet: a route maps the constraint names, never the detail of an exclusion error, and maps `40P01` and `40001` to `timetable_busy`.
- A swap of blocks defers `time_claims_teacher_excl`, `time_claims_room_excl`, `time_claims_class_excl` in its transaction.
- The next task is 5.1b.

## 15 October 2026: task 4.3 Exemptions, flags and special outcomes

- Built in `packages/calc`: `studentQuarterOutcome` (a number, "Exempt", "Not assessed", "No result"; the few-lessons, attendance-only and "left the subject" flags with one decision per student; stale decisions reported, never thrown; "from <date>", "left the subject on", the result at leaving), `outcomeForYear`, `CALC_VERSION` with a pinned source hash per version.
- `finalQuarterRecord` (format 1, kinds `closing` and `at_leaving`, the six stored items of `edge/developer-rules`) and `recalculateAndCompare` (shape check, differences, a refused record listed); `spec-rows.test.ts` pins every row of `edge/exemptions` and `edge/calculation` with its test or owning task.
- Left out: every caller and stored table (8.6, 9.1, 9.2a to 9.2c), the exemption records (8.5), the month figures (6.2), ranking and the all-subject figure (9.3a): each has a "From 4.3" line.

The next sessions must know:

- Any change under `packages/calc/src` outside tests raises `CALC_VERSION` and appends its hash in `version.test.ts`.
- A spec change to a row of `edge/exemptions` or `edge/calculation` fails `spec-rows.test.ts` until the row is placed again (a Look first change).
- The next task is 5.1.

## 15 October 2026: task 4.2 Quarter and year results

- Built in `packages/calc`: `quarterResult` (attendance, classwork and homework averages with each work once, the rating exam, the result over the parts with data, `leftOut`, `provisional`), `quarterAttendanceAverage` for attendance-only subjects, `GRADE_BANDS` and `gradeOf`, `yearResult` (mean of four exact quarter results, "based on n of 4").
- `packages/calc/reference-journals/`: the JSON format (README) and three samples from the spec, run by `reference-journals.test.ts` with exact comparison. The Settings page draws the grade bands from `GRADE_BANDS`.
- Left out: the "Exempt" and "Not assessed" outcomes, the few-lessons and attendance-only flags, start-quarter counting, the stored inputs and module version (4.3); the month and "current work" figures (8.x, 9.4a); class averages and ranking (8.x, 9.x); every caller (8.x, 9.x).

The next sessions must know:

- `quarterResult` takes the lessons with their works, never ready averages; the caller passes the held, not cancelled lessons of every journal of the quarter on dates the student was a member, and `quarterClosed`.
- All lessons exempt gives a non-number today (`no_result`); 4.3 turns it into "Exempt", and the test asserts only "not a number".
- The next task is 4.3.

## 15 October 2026: task 4.1 Exact fractions and daily results

- Built in `packages/calc`: `Fraction` (BigInt, reduced, immutable, `roundHalfUp` once at the end), `workPercent` and `shownPercent`, `attendanceValue` with the quarter's late and skipped values, `lessonScore` (the AVG of `07` rule 3) with empty parts left out and the weights scaled; `CalcInputError` with a code for every refused input.
- Tests: the worked examples (49.5 with 10 · 50 · 40; totals of 3, 7 and 30 on 49.5, 66.5, 83.5; 13 of 30 shows 43; the 100/50/60 lesson gives 70), fast-check properties against a BigInt reference, and `no-float.test.ts` over the source.
- Left out: quarter averages and results, grade bands, provisional and year results, the reference journals (4.2); the Exempt and Not assessed outcomes, the flags and the module version (4.3); every caller (8.x).

The next sessions must know:

- The lesson score is for display only: 4.2 averages each work once (`07` rule 6), never the lesson's `parts`.
- Every input is a safe whole `number` turned into `bigint` in `input.ts`; nothing in the module computes on `number`.
- The next task is 4.2.

## 15 October 2026: task 3.4c The department move against the load

- Built: migration 0057 (`subjects.department_since`, `staff_divisions.department_since`, `department_move_loads`, SECURITY DEFINER); the move check in `PUT /api/people/staff/:id` and `PUT /api/setup/subjects/:id` (`apps/api/src/modules/people/department-moves.ts`): the start date (`departmentStartsOn`), the lock of department moves, `department_move_loads` with the rows of the branch and the count of the others, `staff_changed` and `subject_changed`; the load create, the teacher edit of a row and the copy lock the row's subject FOR KEY SHARE.
- The web app: the start date field of the subject and staff forms on a move, "since <date>" beside the department, the list "Teaching loads to reassign first" with a link to each row's version (`features/people/move-loads.tsx`).
- Left out: the open requests that move to the new Head Teacher (row 15), line added to 8.4; a published version's own end in the count, line added to 5.5a; the vacancy's department change, which is not a move (decision 4).

The next sessions must know:

- `department_move_loads` is the one place of the rule "a teacher outside the subject's department" for a move; it joins the Tutor exception as the row trigger of 0055 does, but reads the Tutor on the later of the version's start, the move's start and today, where the trigger of 0055 reads the version's start only: for a draft whose start has passed the two differ, which 5.3 (readiness) should settle.
- The department changes on the record when the move is saved; the profile is not part of the move, so the old subjects leave the profile first (`staff_subject_department` at the commit).
- A move takes `DEPARTMENT_MOVE_LOCK` before any row lock, decided from a read without a lock; the locked read must agree, or the edit answers `staff_changed` or `subject_changed`.
- The next task is 4.1.

## 15 October 2026: task 3.4b Splits, groups and weekly totals

- Built: migration 0056 (`teaching_load_rows.mixed_block`, the commit check of the block rules and the split-or-whole rule under an advisory lock of the version, `load_block_rows`, `teacher_load_elsewhere`); `blocks.ts` and `totals.ts` of `packages/timetable-rules` and six new load problems; a lessons or mixed-mark edit written to every part; the copy leaves broken blocks; `GET api/timetable/versions/:id/totals`; the teacher of a group's load row on `GET api/groups`.
- The web app: the block column, students not placed with their count, the mixed switch, the group switch as the default of the row form, "Weekly totals" below the rows, the teacher on the group card and panel.
- Left out: the readiness of steps 2 and 3 (5.3), publish blocking on the problems and `class_group_subjects` from the published load (5.5a), the pairing of a mixed block (5.4c): lines added; the department move (3.4c).

The next sessions must know:

- A block is every group row of one subject in a version linked by a shared class or by groups across classes of one grade set (`groupsLinked`); the database (`load_block_rows`) and the engine read it the same way.
- Writes that bypass the API are checked at the commit one after the other (an advisory lock of the version); a lock taken in a before-row trigger deadlocks two updaters, because PostgreSQL locks the row first.
- `openFirstRecord` of `e2e/pages.spec.ts` skips the tables marked `data-totals`.
- The next task is 3.4c.

## 15 October 2026: task 3.4a Draft versions and load rows

- Built: migration 0055 (`departments.tutors`, `timetable_versions`, `teaching_load_rows` with the trigger of the blocked rules of one row, `vacancy_load_rows`, the vacancy close and delete refused while a row names it); `loadRowProblems` of `packages/timetable-rules`; the area `timetable` and eight routes (versions, the copy, the load, the teachers a row may take, the rows).
- The web app: Timetable in the menu (Super Admin, Principal, Academic Vice Principal), the Teaching load page with the version picker, New draft (empty or a copy), the rows not copied, the rows with their problems, the row form and panel; the checklist item "Teaching load".
- Left out: splits, groups and weekly totals (3.4b), the department move (3.4c), the rest of step 1 and the readiness of the load (5.3), publish (5.5a to 5.5c): lines added.

The next sessions must know:

- `timetable_versions` exists: 5.1 extends it. Only drafts are written; `status` has no grant, a test sets it through the migrator (`LoadKit.setVersion`).
- Every rule of one row is in `loadRowProblems`; the API's create, the teacher list, the copy and the problems shown all call it, and `LOAD_PROBLEMS` of `packages/shared` equals its order (a test).
- A test of the load uses `LoadKit` (`apps/api/src/testing/load-kit.ts`).
- The menu item "Timetable" follows the area `timetable`: a role gets it back with its views of lessons (5.9).
- The next task is 3.4b.

## 15 October 2026: task 3.3d Merge of two student records

- Built: migration 0054 (`student_merges` with the merged record and the rows not carried archived on it, `student_merge_here`, the merge paths of the status, membership, move, branch-move, contract, branch, start and delete guards, the end `merge`, `student_merged_uid_holder`); the preview and the merge (`student_merges` `edit`, the Super Admin), all or none, with the joined life, the cuts, the carries, the relatives, the fields, the chain and an entry in every branch whose rows change.
- A merged UID leads to the kept record: "Also UID" on the record and the list (`mergedUids`), the History line, Ctrl+K and the list's UID search, the UID check of the create and the correction (`uid_merged`), the personal data report (the archived values).
- The web app: "Merge with another record" in the student panel, the preview, the confirmation, the panel moving to the kept record or saying it left the branch.
- Left out: the journal and exemptions of a merged record (8.5, 8.6: lines added); an undo of a merge (the spec names none, decision 13).

The next sessions must know:

- A table that references `students` is named in `MERGE_DOES` of `student-merges.database.test.ts` and carried by the merge (`student-merges.service.ts`, `WHOLE_TABLES` and the carries), besides the lists of `student-branch-moves.database.test.ts`.
- A class or group row can end with `merge` (final, like `branch_move`); a change of `student_id` passes only with a merge of that pair in the transaction.
- The browser seed has a "Merges browser test branch"; the divisions test's Super Admin merges its two records at the end of its session (no fourth Super Admin).
- The next task is 3.4.

## 15 October 2026: task 3.3c Move to another branch

- Built: migration 0053 (`student_branch_moves`, the guarded `students.branch_id`, the end `branch_move` of class and group rows, the status guard, three readers past the filter); the release and its cancel in the sending branch, the incoming list, the groups offered, the accept and the decline in the receiving one (`branch_moves`), each checked against the branch of the request.
- The accept joins the sending branch to its transaction (`Transactions.joinSendingBranch`), cuts the old rows at the date, changes the branch (the keys carry the record) and places the class and groups; the History tab reads the old branch's lines (`student_rows_elsewhere`).
- The web app: "Move to another branch" and its badge and cancel on the student panel, "Released to this branch" above the student list with Accept and Decline, the History and Academic lines.
- Left out: the exemptions on a branch move (8.5), the journal side (8.6), the closed quarter (9.2b), the merge (3.3d): lines added.

The next sessions must know:

- A test that moves a student to another branch uses `moveStudentBranch` of `members-kit.ts`; a bare update of `students.branch_id` is refused (`students_branch_move`).
- A table that references `students` is named in `CARRIED` or `KEPT` of `student-branch-moves.database.test.ts`.
- The browser seed has a `branchMoves` account (Academic Vice Principal of a sending and a receiving branch).
- The next task is 3.3d.

## 15 October 2026: task 3.3b Return and graduate restore into a class

- Built: migration 0052 (the class row causes `return` and `restore`); a return names its class (`classId`) and is placed from the return date, a graduate restore names its class and takes its grade; the class rules are checked again by `planPlacement` under the student, class and group locks, all or none; the groups by `coverClassRows`, with the group the leaving cut offered first on a return into the class left (`preferred`).
- A class left in another language asks a confirmation (`return_language_differs`); a date outside the class's year is `return_outside_year`; the refusals answer at `classId` or `from`. The record names `classLeft` for the return form.
- The return and restore forms: a class select of the year of the date (the class left first, its fewest free seats under it, switched off with a line when no class fits); the panel says how many groups were placed for review.
- Left out: the journal side of a return (8.6, a line added); a cancel or undo of a return or a restore (the spec names none).
- Plan tests not written (unreachable, `docs/decisions.md`, 3.3b): a cut group no longer drawing from the class, the guard's `class_memberships_full` by a race, a restore refused by `students_grade_class`.

The next sessions must know:

- `planClassGroups` takes `preferredOf` (a group to try first per student and subject); every choice still goes through the seat book and the offered groups.
- The browser seed has a `returns` account (Academic Vice Principal of a branch with 7 Oxford in Uzbek, 7 Yale in Russian and a student in 7 Oxford).
- The next task is 3.3c.

## 14 October 2026: task 3.3a Class and group transfers, History tab

- Built: migrations 0050 (`student_moves`, the move links of both membership tables, the replaced checks and triggers) and 0051 (the ends a move writes); class transfers (`classes` `edit`) and group transfers (`group_transfers`, the Head Teachers for own subjects) with an effective date, scheduled moves with change and cancel, the undo of a move begun; a leaving cancels the scheduled moves it comes before.
- The student panel: "Move to another class", "Move to another group", the badge of a scheduled move with its change and cancel, the latest class move in the Academic block, the History tab (`student_history`) with "Undo the move".
- Task 3.3 split: 3.3b (return and graduate restore into a class), 3.3c (move to another branch), 3.3d (merge of two student records).
- Left out: the journal side of a move (8.6), the closed quarter (9.2b), a move from the group panel's member rows (the student's record holds the form).

The next sessions must know:

- Every row a move writes or cuts names it (`written_by_move_id`, `ended_by_move_id`); a path that ends a class row ends the group rows too, and a path that cancels a move takes its rows back (`takeBackClass`, `takeBackGroup`).
- The browser seed has a `moves` account (Academic Vice Principal of a branch with 7 Oxford, 7 Yale and a student in 7 Oxford).
- The next task is 3.3b.

## 14 October 2026: task 3.2d Search over records

- Built: four read routes `GET api/search/{students,staff,classes,groups}?q=`, each under its record route's `@Requires` and scope (a Tutor: own classes' students, own classes, the groups drawing from them; a Head Teacher: groups of own subjects), at most 8 a kind with `more`, the scope applied before the limit; no audit entry.
- Names by `spellingKey` words, classes and groups also by `classNameKey`, the UID from 3 digits, the staff ID from its letter and 3 digits; the Super Admin and the Academic Vice Principal also by document number, JSHSHIR and phone. `searchWords` moved to `packages/shared`.
- Ctrl+K lists the records of the kinds the active role views under a heading each, from the second character after a 100 ms pause; Enter opens the record in its list's side panel; "More on the list" opens the list searched; a failed kind has a retry.
- Left out: relatives (the Relatives list searches them); other branches' records (the branch switcher); recent searches.

The next sessions must know:

- A new record kind for Ctrl+K is a route under its record route's rule plus an entry of `RECORD_KINDS` (`apps/web/src/components/search/search-api.ts`).
- The browser seed has a `recordSearch` account (Academic Vice Principal of a branch with 7 Oxford and 7 Yale).
- The next task is 3.3.

## 14 October 2026: task 3.2c Groups on every class membership path

- Built: migration 0049 (`class_group_subjects`, `class_row_gaps`, `group_placement_gaps`, the commit check `class_memberships_need_groups` on every insert of a class row, the causes `cancel` and `undo` of group rows with their review tag); `class-groups.ts` (`coverClassRows`, `smallestGroup` shared with "Place automatically", `groupPlacementGaps` for 3.4).
- "Put into a class", the create with a class, the cancel, the undo and the replace of a scheduled leaving place the student into a group of every split or group subject of the class over every day of the row, giving back first the rows a leaving cut; no seat refuses the whole change (`class_group_no_seat`, the subject named). The class panel and the student list say how many were placed and link the placement screen.
- Left out: transfers, a return and a graduate restore into a class (3.3, a line added; the database refuses them until they place groups); a screen of the gaps (3.4 shows them at the load step); Ctrl+K over records (3.2d).

The next sessions must know:

- A test that needs an unplaced student writes the class row before the group is linked, in another transaction; a class row written after its group needs the group rows in the same transaction.
- Lock order of a class path: students, classes, then every group it may touch in one `lockClassGroups` call, then the writes.
- The next task is 3.2d.

## 14 October 2026: task 3.2b Group membership

- Built: migration 0048 (`group_memberships`: one group per student per subject per date by exclusion, the size on every date, rows inside a class row of the group's classes checked at the commit from both sides, the group's archive, maximum and classes against its members); routes `api/groups/:id/members` (tab, place, withdraw, reviewed), `api/groups/placement` and `placement/automatic`; a leaving and a class withdraw end the group rows (`cutGroupRows`, `withdrawGroupRows`).
- The group panel's Students tab, the placement screen `/groups/placement` (a ListPage of the students not yet placed, the groups beside it, "Place automatically"), the student list's groups column, filter, export column and bulk action, the Academic block's groups, the group count on the list and card.
- Left out: giving back group rows on a cancel, an undo or a later scheduled leaving, the group rule on class membership paths and `group_placement_gaps` (3.2c); group transfers and the end of group rows on a branch move (3.3); the graduation's end of group rows (9.5a); Ctrl+K over records (3.2d).

The next sessions must know:

- Lock order: students FOR UPDATE by id, then groups FOR UPDATE by id (`lockGroups`), then writes; a leaving and a class withdraw take the student, its classes, then its groups.
- Every path that ends a class row ends the group rows of those dates (`group-membership-rows.ts`), or the commit fails on `group_memberships_in_class`.
- `MembersKit.groupMember` writes group rows in tests; the browser seed has a `groupMembers` account and an unplaced student of 7 Harvard in the pages branch.
- The next task is 3.2c.

## 14 October 2026: task 3.2a Groups

- Built: migrations 0046 (`groups`, `group_classes`, the deferred guard, the class's and the subject's side) and 0047 (`subject_groups_elsewhere`); the area `groups` with the Head Teachers' subject scope and the Tutor's class scope (`group-scope.ts`); routes `api/groups` (list, record, create, edit, archive, restore, export, slot check); `sharedLessonSlots` and `twoGradeSlots` in `packages/timetable-rules`.
- The Groups page (from the Classes page), its form with the shared slots and the mixed-language confirmation, the panel, cards at phone width; the class edit's confirmation for groups it makes mixed; the checklist item; Ctrl+K lists Groups.
- Left out: membership, placement, the unplaced list and the student list's groups (3.2b); the group rule on class membership paths and `group_placement_gaps` (3.2c); Ctrl+K over records (3.2d); the teacher of a group and the load step's refusals (3.4); group transfers (3.3).

The next sessions must know:

- A write of a group takes its classes FOR SHARE by id before the group row; a write that touches groups from a class takes the class FOR UPDATE first (`followClassLanguage`).
- `ClassesKit.subject` and `ClassesKit.group` write subjects and groups; the browser seed has a `groups` account and a group in the pages branch.
- The next task is 3.2b.

## 14 October 2026: task 3.1c Class scope for Tutors

- Built: the class scope of Tutors (`apps/api/src/modules/access/class-scope.ts`): the permission guard puts on every Tutor assignment of the request's branch the classes of its Tutor and acting rows in force; the table gives the Tutor `classes` `view`, `student_contact` `view` and `students` `export`, each limited to own classes in the route.
- A Tutor lists and reads own classes and their members, opens the profiles of own class (Contact, Relatives tab), and exports own class's students (Basic columns; other rows left out and counted, `X-Export-Rows-Left-Out`); the student list keeps the whole branch with `opens` per row; the menu has Classes.
- Left out: the Tutor's timetable, attendance, absence reasons and own lessons (timetable and journal tasks, with `class-scope.ts`); the scope in groups (3.2) and transfers (3.3); Ctrl+K over class records (3.2); whether a Tutor reads a closed year of a class they held (results and journal tasks).

The next sessions must know:

- A route with class scope calls `inClassScope(access.permitting, classIds)`, or `studentReaderOf(access, area, classes)` for a group of a student's fields; `classIds` is filled only by the guard. A route that writes on the strength of the class scope reads the Tutor row again in its own transaction.
- `exportList` takes `inScope` for a list with a row scope; `ListPage` takes `rowOpens`.
- `ClassesKit.person` takes `accountId` to give a signed-in account a staff record.
- The next task is 3.2.

## 14 October 2026: task 3.1b Class membership

- Built: migration 0045 (`class_memberships`: one class per student per date across branches, the size on every date of a row with scheduled joins and leaves, the class inside the active time at the commit, the archive, grade, size and year dates against members, rows that only shrink with their own end); routes `GET`/`POST api/classes/:id/members` and the withdraw of a planned placement; the create of a student with a class; a leaving, its cancel, undo and replace moving the class rows.
- The class panel's Students section, "Put into a class" from the class and from ticked rows of the student list, the class, Tutor and language of the list and its filters, the class field of a new student, the Academic block, the student count of the class list and cards, the Tutor in the student file.
- Left out: groups and the group rule on every membership path (3.2, a line added there); transfers, the language confirmation, a return or restore into a class, the move to another branch and its old rows (3.3, lines added); the Tutor's class scope (3.1c); the journal effects of a backdated join (8.6); a graduation ending class rows (9.5a, a line added); rollover (9.5b).

The next sessions must know:

- `MembersKit` (`apps/api/src/testing/members-kit.ts`) writes students, leavings and class rows; `postStudent` of `day-templates-kit.ts` gives a created student a class unless the test names `classId`.
- The student's `version` counts status rows and class rows.
- The next task is 3.1c.

## 14 October 2026: task 3.1a Classes and their Tutors

- Built: migration 0042 (`classes`, `class_tutors`, the folded name key, the closed-year and closed-room guards, one Tutor and one acting Tutor at a moment, the Tutor language rule checked from the Tutor's, the class's and the staff record's side across branches, the mirror of a role end); routes under `api/classes` (list, record, create, edit, archive, restore, export, Tutor candidates, give, end) in the new area `classes`.
- The Classes page (menu item "Classes and subjects"): rows, cards at phone width, a "No Tutor" mark and filter, the side panel with the record, its dated Tutors and their forms; the setup checklist item `classes`.
- A role end, a `left` and its taking back name the Tutor rows they move; the staff record refuses to drop a language a tutored class needs (`tutor_language_held`).
- Left out: membership, the size limit and the student list's class columns (3.1b); the Tutor's class scope, menu and export (3.1c); Ctrl+K search of class records (with groups, 3.2); Tutor subjects (3.4); rollover of Tutors and rooms (the rollover task).

The next sessions must know:

- `ClassesKit` (`apps/api/src/testing/classes-kit.ts`) writes years, rooms, people with languages, roles and Tutor rows through the migrator.
- `fast-check` is a dev dependency of `apps/api` from this task.
- The next task is 3.1b.

## 14 October 2026: task 2.7d The Super Admin's own staff record

- Built: `POST /api/people/staff/:id/account/own` (Super Admin, `accounts` `create`) links a record of the branch to the account of the session, once, with the audit entry `account.linked`; it refuses a record with an account (`account_exists`), an account with a record (`own_record_exists`), and an inactive or left status in force or planned or an employment that begins later (`own_link_status`).
- The account section answers `canLinkOwn` from the same rule and offers "Link to my account" after a confirmation; the menu, "Given by" and "Locked by" then show the name (by the branch rule). The Account page tells a Super Admin without a record, in one line, where to make one.
- Browser test at the end of the years test; screenshots in `docs/screens/2.7d/`.
- Left out: an unlink or a move of a link (none asked; `staff_account_link_guard` keeps a link fixed); a same-moment test of a link against another Super Admin's status change that would leave none (the count lock serialises them; `own_status` is tested).

The next sessions must know:

- `whileHeld` in `staff-accounts.test.ts` waits for a lock of this database only and fails when the route never waited.
- Phase 2 is done; the next task is 3.1.

## 14 October 2026: task 2.7c-3 Rooms "By floor", the Branches list and the category of every role

- Built: the Branches list for the Super Admin (`GET /api/setup/branches`, `/setup/branches`): name, address, weekdays, buildings, rooms; opening a branch switches to it; "New branch" moved there from the Branch page.
- Rooms "By floor" (`/setup/rooms?view=floors`): buildings with counts, floor tabs, room cards with type colour, status dot and "shared"; a card opens the room's side panel.
- The category shows every role held in the branch for every reader, with a category filter on the teacher list; `ListPage` gained `onOpenRow` and `view`; screenshots in `docs/screens/2.7c-3/` (from CI).
- Left out: live state of the cards and "free rooms in slot N" (phase 5), a drawn floorplan (Release 2), the Super Admin's own record (2.7d), forced delete of an unused room (5.8).

The next sessions must know:

- A list whose rows open elsewhere gives `ListPage` `onOpenRow`; another view of its rows gives `view` and draws the loading and failure of any second query itself.
- `SETUP_PAGES` may carry `area` and `action`; the search and the setup page filter on them.
- The next task is 2.7d.

## 14 October 2026: task 2.7c-2b-2b Record actions at the bottom of the student and parent panels

- Built: the student panel reads first, with Edit, "Correct the UID", the status actions (Cancel the leaving, Undo, Return, Restore; Leave school and Delete as danger) at the bottom under every tab; the record and status forms take the place of the tabs; the relative rows' "Change the link" and "Unlink", and "Add relative", open through the panel.
- The parent panel has Edit at the bottom; the phone choices keep its Save as the one primary (Merge danger, "Give the number" secondary, "Close the choices"); the same-person picker opens through the panel.
- `usePanelEditing` gained `point(key)` (the focus with no form open) and focuses the first field of a `data-slot="panel-form"`; `PANEL_ACTIONS_LATER` and `checkPage`'s `panelActionsLater` are gone; screenshots in `docs/screens/2.7c-2b-2b/`.
- Left out: Rooms "By floor" and the Branches list (2.7c-3); the Super Admin's own record (2.7d).

The next sessions must know:

- Every side panel is now held by `checkPage` to one primary and its actions last; there is no exemption list.
- A form of a panel that is not a `RecordForm` carries `data-slot="panel-form"` so it takes the focus as it opens; an action done with no form open that takes its own button away calls `panel.point(key)`.
- The next task is 2.7c-3.

## 14 October 2026: task 2.7c-2b-2a Record actions at the bottom of the staff and vacancy panels

- Built: the staff panel reads first (the overview now shows every field of the record), with Edit and "Change status" at the bottom; the subjects, availability, branches and account forms open behind their section's button; the vacancy panel has Edit, Close or Reopen and Delete at the bottom.
- `usePanelEditing().stop` takes `focus` for a save that takes its own button away; `AvailabilitySection` and `AccountSection` take the panel's `panel`; `tooling/design-parts.test.ts` reads them as `SECTION_FILES`, with a wrapper rule; screenshots in `docs/screens/2.7c-2b-2a/`.
- Left out: the student and parent panels (2.7c-2b-2b); Rooms "By floor" and the Branches list (2.7c-3); the Super Admin's own record (2.7d).

The next sessions must know:

- `PANEL_ACTIONS_LATER` of `e2e/pages.spec.ts` holds `people-students` and `people-parents`; 2.7c-2b-2b empties it.
- A part whose actions act at once (photo, sign-in access) takes `quiet` and gives way while a form of the panel is open; the openers of the other sections stay, as the floor rows of 2.7c-2b-1.
- The next task is 2.7c-2b-2b.

## 13 October 2026: task 2.7c-2b-1 Record actions at the bottom of the School setup panels

- Built: `PanelActions` (primary, secondary, danger; a note, a failure and "Saved." inside it), `usePanelEditing` (one form open per panel, focus to the first field and back to the opener), Cancel in `RecordForm` (`onCancel`), `data-variant` on the Button part.
- The panels of buildings, rooms, divisions, years, slot types, day templates, calendar, subjects, template settings and the sample read first, with their actions at the bottom and their forms behind Edit or a section's button; `checkPage` holds every side panel to one primary and its actions last; screenshots in `docs/screens/2.7c-2b-1/`.
- Left out: the People panels (2.7c-2b-2); Rooms "By floor" and the Branches list (2.7c-3); the Super Admin's own record (2.7d).

The next sessions must know:

- A side panel reads first: its record actions go in `PanelActions` last, every form opens behind a button through `usePanelEditing` (`editing === '…'`), and its save calls `panel.stop({ saved: true })`; `tooling/design-parts.test.ts` reads the panel files.
- `PANEL_ACTIONS_LATER` of `e2e/pages.spec.ts` pins the People lists; 2.7c-2b-2 empties it.
- The next task is 2.7c-2b-2.

## 13 October 2026: spec change, the Branches list, Category shows every role, #42 texts

- The owner's decisions on #39 and the texts proposed on #42 for tasks 2.2d to 2.7a are in the spec and the design system (`docs/spec-changes.md`, 13 October 2026). 2.7c-3 now builds the Branches list and the category of every role; 5.8 the forced delete of an unused building, floor or room. The procurement copy of `docs/design-system.md` needs the same lines. The next task is still 2.7c-2b.

## 13 October 2026: task 2.7c-2a New records in the side panel and checkboxes at phone width

- Built: `ListPage` shows a new record in its side panel (`creating`, `NewRecordActions`, `useNewRecord`); the eleven list pages and the bulk "Leave school" of Students use it, and the saved record then opens in the panel through the list's address.
- Every checkbox sits in a label with `CHECKBOX_TARGET`, 44 × 44 at phone width; `checkPage` measures it; screenshots in `docs/screens/2.7c-2a/`.
- Left out: the side panels' actions at the bottom and the staff panel's five Save buttons (2.7c-2b); Rooms "By floor" and the Branches list (2.7c-3); the Super Admin's own record (2.7d).

The next sessions must know:

- A new record of a list goes into `creating` of `ListPage` with `useNewRecord`; its form calls `saved(id)` after the list's query holds the record (await the invalidation), never `navigate` to `open`.
- A new checkbox sits in a `label` with `CHECKBOX_TARGET` (`tooling/design-parts.test.ts`).
- The next task is 2.7c-2b.

## 13 October 2026: task 2.7c-1 The page sweep, the text rule and the "New branch" side panel

- Built: `SECTION_TITLE`/`SUBSECTION_TITLE` on every heading; button sizes and kinds (large only on the sign-in frame, small only in tables and the selection bar); 24 gaps and panel padding; content in white panels; the template table marker without orange; the text rule on School setup, People, Home (empty page per kind) and Account; "New branch" in the side panel; the "More" avatar; a not-found page inside the layout.
- Browser test `e2e/pages.spec.ts` with `checkPage` (`e2e/steps.ts`): every page in light, dark and at 390 px, screenshots in `docs/screens/2.7c-1/`; the e2e account `pages`.
- Left out: new records and record actions in the side panel, checkboxes at phone width (2.7c-2); Rooms "By floor" and the Branches list (2.7c-3); the Super Admin's own record (2.7d).

The next sessions must know:

- A heading under the page title is `SECTION_TITLE` (h2, h3) or `SUBSECTION_TITLE` (h4); `size="lg"` is for the sign-in frame only. `tooling/design-parts.test.ts` refuses both, and orange borders.
- A new page or list joins `e2e/pages.spec.ts`; `checkPage` names what sticks out when a page scrolls sideways.
- The next task is 2.7c-2.

## 13 October 2026: task 2.7b-2 Smaller UX

- Built: `useRecordForm` options `checkedOnSave` (a checkbox group says what is missing on Save only) and `followInitial` (a form follows what it shows instead of a remounting key); `SavedSign`; `Column.narrow` with `useMinWidth` (`lib/use-min-width.ts`); `AttentionAlerts` for the phone; the e2e account `topBar` with three rooms.
- Screens: no selection bar until a row is ticked; Rooms leaves out Building and Floor below 1280 px; one-row top bar from 1024 px with icon-only search and feedback below 1280 px; "Done"/"Missing" in the checklist; "Saved." stays on travel time, subjects and weights, teaching, UID correction, availability, vacancy close/reopen; "Choose at least one grade/subject." on Save; the new photo text; "Keep the leaving"; Cancel in the phone-taken choices; no "Leave school" form while a leaving is scheduled; the alerts line on phones; "Send feedback" with its word in More.
- Left out: narrow columns of other lists and the page sweep (2.7c); the Super Admin's own record (2.7d); the alerts line in a browser test (the seed holds the three Super Admins allowed, so the unit tests prove it).

The next sessions must know:

- A form whose own save changes what defines its `key` loses "Saved.": key it by the record and pass `followInitial`. A checkbox group that must hold one choice is `checkedOnSave`.
- A list column that matters less is `narrow: true`; a test sets the window with `setWindowWidth` (`testing/window-width.ts`), without it the window counts as wide.
- The selection count is read from `[data-slot="selection-status"]` or the bar's `[data-slot="selection-count"]`, never by its words.
- The next task is 2.7c.

## 13 October 2026: task 2.7b-1 Formats

- Built: `phoneText`, `gradeRanges`, `listName`, `uidYearOf`/`uidSetFor` in `packages/shared`; migration 0041 (branch phones rewritten with audit entries, then `branches_phone_format`); `quarterCount` on the subjects list; `expected` on the `uid_set_mismatch` detail; the rooms export's Shared split into Yes/No and a number column.
- Screens: phones grouped and grades as ranges on every screen and export; "4 of 4 not set"; "00:15 (next day)" and the midnight message at once in the day-template form; browser names ("Edge on Windows"); the UID set named in its warning; surname first in lists, pickers and exports (`ListPage` takes `panelName` for the panel title).
- Left out: findings 13, 14, 17, 18, 21, 22, 26, 28–31 (2.7b-2); relatives' names are not reordered (one "Full name" field).

The next sessions must know:

- A phone on a screen or in an export goes through `phoneText`, grades through `gradeRanges`, a person in a list or export through `listName`; panel titles and sentences keep "First name Surname".
- A branch phone is "+998" and nine digits (`branchPhoneSchema`, `branches_phone_format`).
- The next task is 2.7b-2.

## 13 October 2026: task 2.7a "Fix first" findings, dates in the app, accessibility and wording

- Built: findings 1–10, 23 and 32–36 of the hand test of 13 October 2026 (issue #39); `apps/web/src/lib/dates.ts` with a lint rule; English day-first and 24-hour (answer 38).
- Screens: the full-page "no access" from the route (`guarded` in `router.tsx`), the student panel's tabs, one history line after a leaving taken back (API), the sign-in panel within the window, the People tabs scrolling on a phone.
- Left out: findings 11, 13–22, 24–31 and #39 item 3 (2.7b); the page sweep, #39 items 2, 4, 5, finding 12 and the screenshots (2.7c); the Branches list (2.7c, waiting for its spec change); #39 item 6 (5.8, waiting for its spec change); question 37 (2.7d).

The next sessions must know:

- A date or a time on a screen comes from `lib/dates.ts`; `Intl.DateTimeFormat` and `toLocale…String` fail lint elsewhere.
- A new page of one area is wrapped in `guarded(area, Page)` in `router.tsx`; a refused part says `problems.noAccessPart`.
- The next task is 2.7b.

## 13 October 2026: task 2.6b The personal data report per person

- Built: migration 0040 (`personal_data_relatives`, security definer); `POST people/{students,staff,relatives}/:id/report` (area `personal_data_report`, Super Admin `export`), each one `*.personal_data_report` entry; `readPersonEntries` with the pinned `ENTRY_ABOUT` map and `VALUE_MATCHES`.
- Screens: the report page `/people/report/$kind/$id` (letterhead in a repeated table header, print mode `report`), "Personal data report" on the student, staff and parent panels; the browser test runs in the first setup test's session.
- Left out: marks and attendance in the report (6.1); the own report of a relative with no live link (not asked; their data is in the students' reports); medical data (Release 3).

The next sessions must know:

- A new people audit action goes into `ENTRY_ABOUT` (`personal-data.query.ts`) with what puts it into a report; an action that names a person only inside its values also gets a line of `VALUE_MATCHES`. A test compares both with `AUDIT_ACTIONS`.
- A new field of a student, staff or relative record goes into the report schema of `packages/shared/src/personal-data.ts` and its page.
- The next task is 2.7.

## 13 October 2026: task 2.6a Audit log screen, reading rights and the own sign-in history

- Built: migration 0039 (search indexes, `own_sign_in_history` and `audit_names`, both security definer); `GET /audit/entries`, `POST /audit/entries/:id/show`, `GET /auth/sign-in-history`; the area `audit_log`; `AUDIT_ACTIONS` typing every action the API writes; `hideIdentity`, fail closed.
- Screens: the Audit log page (menu item, server paging through `more` of `ListPage`, filters of its own, entry panel with form labels and a logged Show); History links on the staff, student and parent panels; "Sign-in history" on the account page; browser test `audit.spec.ts`.
- Left out: the personal data report per person (2.6b); the report of entries within 48 hours of a reset (6.1); an export of the log (not asked).

The next sessions must know:

- Every new audit action goes into `AUDIT_ACTION_GROUPS` with a name under `audit.actions` in the three locales: `AuditEntry.action` does not compile otherwise. A new event of the own history goes into both `SIGN_IN_HISTORY_ACTIONS` and `own_sign_in_history` (a test compares them).
- A school-wide entry that a branch must read carries `details.branchId`; a new key of a people entry that is not Identity goes into `NOT_IDENTITY_KEYS`, or the Principal sees it hidden.
- The next task is 2.6b.

## 13 October 2026: task 2.5b-2 Extra phones, the same person and relatives in the export

- Built: migration 0038 (`relatives.extra_phones` with `relative_extra_phones_valid`, `relatives.staff_id` with `relatives_staff_idx`, `relatives_merged_empty_check`, the trigger `relatives_same_person_check`); `PUT` and `DELETE people/relatives/:id/same-person`; extra phones on the create, link, new owner and edit; the merge of extra phones and marks; `sameAsRelative` on the staff detail; five Contact columns of relatives in the student file.
- Screens: extra phones on the relative form, the Parent panel and the Relatives tab; the "Same person" section of the Parent panel with the staff picker; "Also a parent" on the staff panel; browser test in `people.spec.ts`.
- Left out: the report of marks a staff member enters for their own child (with the journal); sign-in by phone (Release 2); who reads `audit_log_school` (2.6); the Tutor's export of the class (3.1).

The next sessions must know:

- A mark of a staff member not of the branch is shown and changed only by the Super Admin, whose mark routes run with every branch; `samePersonElsewhere` tells the Super Admin it exists.
- A route that answers a relative from an every-branch transaction counts the students of other branches against the branch of the request (`markAnswer`, the merge).
- The next task is 2.6.

## 13 October 2026: task 2.5b-1 Phone owners, merge and the notice to the other branch

- Built: migration 0037 (`phone_invalid_since`, `merged_into`, the triggers `relatives_phone_and_merge`, `relatives_merged_archived`, `student_relatives_not_merged`; the definer functions `relative_release_phone` and `relative_notice_accounts`); the link kind `new_owner` on the create and the link, `newOwner` on the edit, `POST people/relatives/:id/merge`, `GET people/relatives/no-valid-phone` and `filter=no_valid_phone`; the notification kinds `relative.renamed`, `relative.phone_changed`, `relative.merged`.
- Screens: "Who is …?" on a phone match (same person or a new owner), the merge and new-owner choices on a refused phone change in the Parent panel, the "No valid phone" filter of People → Parents, the tile "Parents with no valid phone" on the Academic Vice Principal's home; browser test in `people.spec.ts`.
- Tests: `relative-owners.database.test.ts`, `relative-owners.test.ts`, `no-valid-phone-tile.test.tsx`, `parents-page.test.tsx`, `student-relatives.test.tsx`.
- Left out: extra phones, the same person, relatives in the export (2.5b-2); who reads `audit_log_school` (2.6); the parent portal and SMS (Release 2).

The next sessions must know:

- A notice to another branch goes through `RelativeWrites.tell`: labelled with the branch of the request, the actor left out; the accounts come from `relative_notice_accounts` (or `relative_release_phone`), compared with the branch of the request.
- A merged relative is never linked again (`student_relatives_not_merged` locks it first); a route that links maps `relative_merged`, `relative_phone_changed` and a deadlock through `refusingRelativeRaces`.
- A test whose routes send a notice needs `dayTemplatesKit({ jobs: true })`.
- The next task is 2.5b-2.

## 13 October 2026: task 2.5a Relative record, links and the Parents list

- Built: migration 0036 (`relatives`, `student_relatives`, `relative_accounts`; the phone unique across the school; the membership policy `relative_membership`; the guards of one main contact and at least one relative, the unlink once, the archive that follows the links, a relative committed whole; `relative_by_phone`, `relative_links_elsewhere`); the area `relatives`; nine routes of `RelativesController` and the create of a student with its relatives.
- Screens: People → Parents (list and panel with the edit and the Principal's show), the Relatives tab of a student (add with the phone first, link switches, unlink naming the next main contact), the relative step of a new student; browser test in `people.spec.ts`.
- Tests: `relatives.database.test.ts`, `relatives.test.ts`, `relatives.test.ts` of shared, `parents-page.test.tsx`, `student-relatives.test.tsx`; every student create of the earlier tests carries a relative.
- Left out: the new owner of a phone, merge, the notice to the other branch, extra phones, the same person, relatives in the export (2.5b); who reads `audit_log_school` (2.6); the Tutor's class scope on the tab (3.1); the parent portal and SMS (Release 2).

The next sessions must know:

- A relative is visible in a branch only through a live link of that branch; a write that may leave a relative with no live link locks the relative first (`RelativeWrites.lockRelative`) and counts with `liveLinks`.
- Every student written by hand in a test needs a relative in the same transaction (`linkRelative` of `apps/api/src/testing/relatives-kit.ts`), or the commit is refused.
- The name helpers (`spellingKey`, `storedStudentName`, `validName`) live in `packages/shared/src/names.ts`.
- The next task is 2.5b.

## 13 October 2026: task 2.4b-2 Export, photos, consent list and the "No class" counter

- Built: migration 0035 (`students.photo_id`, `photo_type`); `POST people/students/export` (`StudentExports`, groups decided by `exportGroupsOf` in `student-export.ts`), `GET people/students/no-class`, the `consent=missing` query of the list (403 without `student_financial`), the photo routes of `StudentPhotos` (the third `FILE_ROUTES` entry); `students` `export` for the Super Admin, the Academic Vice Principal and the Principal.
- Screens: the photo column and the panel photo, Export with "Also export" groups (`exportExtras` of `ListPage`), the "Active, no consent" filter for the Financial readers, the "Students with no class" tile on the Academic Vice Principal's home; browser test in `people.spec.ts`.
- Tests: `student-exports.test.ts` (the done-when), `student-photos.test.ts`, `students.test.ts`, `students.database.test.ts`, `students-page.test.tsx`, `no-class-tile.test.tsx`, `export-texts.test.ts`, `exports.test.ts` of shared.
- Left out: Tutors' export of their own class, the `groups` and `tutor` columns and the class-based counter (3.1, 3.2); the attendance column (with the journal); relatives in the export (2.5).

The next sessions must know:

- A student file is the list's exported columns (`STUDENT_LIST_EXPORT_COLUMNS`) then export-only columns by group (`STUDENT_EXPORT_GROUPS`); a new field goes into one group and `EXPORT_TEXTS.students`, and `export-texts.test.ts` ties its heading to the screen.
- Contact and Identity are exported only through a Super Admin or Academic Vice Principal assignment that counts in the branch of the request, ticked rows included; the audit entry names the assignment of the narrowest group written.
- `ApiCall` of the web tests records the `query` of the address.
- The next task is 2.5.

## 13 October 2026: the repository is public (process change, no task)

- Owner: the loop trusts only `abbosc` and this repository's branches; the bridge wakes the builder only on a comment by `abbosc` and fires nothing for a fork's pull request, `review-pr`, `next-task` and `finish-task` count only `[review]` comments by `abbosc`, and the reviewer never reviews, comments on or merges a fork's pull request (`docs/decisions.md`, 13 October 2026: the repository is public).

## 13 October 2026: no silent stalls (process change, no task)

- Owner: after every push the builder checks that CI started and, when GitHub fired no event, calls the owner at once (`@abbosc`, `needs-owner`); a builder may re-run a CI failure outside the code once, and the reviewer then reviews the head whose checks passed, which the start routine treats as waiting for the reviewer; after pull requests #63 and #68 (`docs/decisions.md`, 13 October 2026).

## 12 October 2026: task 2.4b-1 Leaving, return and delete

- Built: migrations 0033 and 0034 (`cause` and `reason` of `student_statuses`, `student_statuses_closed_year_guard`, `students_delete_guard`, the children `on delete cascade`, `student_uids.released_at` with `student_uids_release`, `student_uids_insert_guard`); six routes in `StudentStatusesController` (leaving, cancel, undo, return, restore, delete) planned by the pure `student-status.ts`; `archive` on `students` and the area `student_graduates`; `version`, `planned`, `canArchive`, `canRestoreGraduated`, `deletable` in the answers.
- Screens: the Status section of the student panel (history, leave, cancel, undo, return, restore, delete), the "Inactive from" badge and the bulk "Leave school" of the list, "Restore this student" on a document match; browser test in `people.spec.ts` (screenshots in `docs/screens/2.4b-1/`).
- Tests: `student-status.test.ts`, `student-leaving.database.test.ts`, `student-statuses.test.ts` (every route, role, 404, refusal and race), `students-page.test.tsx`.
- Left out: export, photos, consent list, "No class" counter (2.4b-2); classes on leaving and return, scheduled moves (3.3); exemptions (8.5); closed quarters (9.2b); journals after the last day (8.6); graduation (9.5a).

The next sessions must know:

- Every status change locks the student row first and is refused `student_changed` when the `version` sent (the number of status rows) is not the one read after the lock; every change writes at least one status row.
- A new table of student data references `students` with no action (never cascade): its key refuses the delete; map `23503` to `student_has_data` in `StudentStatuses.delete`.
- A status row dated in a closed year is refused by the database (`date_in_closed_year`); a graduation must write its rows before its year is closed.
- The next task is 2.4b-2.

## 12 October 2026: task 2.4a Student record, UID and readers

- Built: migration 0032 (`students`, `student_uids` reserved for good, `student_contracts`, `student_statuses`, `student_accounts` switched off, `student_duplicate_elsewhere`); seven routes under `people/students` in `Students` with the areas `students`, `student_contact`, `student_identity`, `student_financial`; `spellingKey`, `uidSetOf` and the student schemas in `packages/shared/src/students.ts`; the error codes `uid_set_mismatch`, `no_academic_year`, `student_value_taken`.
- Screens: People → Students (`/people/students`), the profile panel (Overview, Contract and scholarship, the Principal's show), the student form with the duplicate and UID set warnings, the UID correction; every list search folds Cyrillic and apostrophes (`searchKey` = `spellingKey`); browser test in `people.spec.ts` (screenshots in `docs/screens/2.4a/`).
- Tests: `students.database.test.ts`, `students.test.ts` (readers, refusals of every role, 404s, taken values here and elsewhere, races), `students.test.ts` of shared, `students-page.test.tsx`.
- Left out: statuses, delete, bulk actions, export, photos, consent list and the "No class" counter (2.4b); relatives (2.5); class, groups, tutor, language and the Tutor's profiles (3.1, 3.2); leaving inside classes, branch moves and the merge (3.3).

The next sessions must know:

- A UID is reserved in `student_uids` in the transaction that gives it; `students.uid` must be a row of it for that student (deferred key `students_uid_held_fkey`).
- The groups of fields are decided by `readerOf(access, area)` from every current assignment; a new field goes into one group's schema and answer.
- A refusal of a taken value is 409 `student_value_taken`; `details[].recordId` names a holder of the branch only, `held_elsewhere` says nothing more.
- The next task is 2.4b.

## 12 October 2026: task 2.3c-2 Password reset by email and the own photo

- Built: migration 0031 (`password_reset_links`, set once by a trigger; `password_reset_allowed`, `password_reset_address`, `own_staff_record`, `last_email_change`); the public `POST auth/password-reset` and `.../confirm` in `PasswordResetEmailModule`, the job `auth.password_reset_mail`, the log-only `LogMailer` (`apps/api/src/mail/`); `PUT/DELETE/GET auth/photo`; the email edit limited by `reachingAssignment` (`account-reach.ts`, shared with `AccountAccess`).
- Screens: "Forgot your password?" under the sign-in button, `/forgot-password`, `/reset-password`, the "Photo" section of the account page, the email of the staff form off where `rights.email` is false; browser test `password-reset.spec.ts` (screenshots in `docs/screens/2.3c-2/`).
- Tests: `password-reset-email.test.ts` (every rule with the clock, races both ways), `password-reset-links.database.test.ts`, `own-photo.test.ts`, `staff-email.test.ts`, `mailer.test.ts`, the config, list and web tests.
- Left out: sending real mail (Resend, a provider account; go-live tasks): **`LogMailer` must be replaced before any real staff email is loaded on a server** (correction 3 of #66); the live `WEB_ORIGIN` (go-live); the reset by email in the sign-in history and the 48-hour report (2.6, 6.1); the own photo in the menu avatar.

The next sessions must know:

- Every password write calls `closeOpenResetLinks` in its transaction; so does an email change. A new password write must too.
- An email opens its account only when `last_email_change` names a writer who may reset it (a Super Admin then, or an Academic Vice Principal of a branch of its roles now); an email written by hand in the database opens nothing, and a seed that sets an email writes the Super Admin's `staff.create` entry too.
- A module that needs the job queue or the mailer stays out of `AuthModule`: the first-account command and the e2e seed build `AuthModule` without them.
- The next task is 2.4.

## 12 October 2026: task 2.3c-1 Locks and resets by an administrator

- Built: area `account_access` and six routes (`people/staff/:id/account/access`, `lock`, `unlock`, `password-reset`, `second-step-reset`, `people/accounts/never-used`) in `AccountAccess`; the last active Super Admin refusal; the Academic Vice Principal limited to Teachers, Tutors, Head Teachers and the Head Tutor of the branch and kept from undoing a Super Admin's lock; migration 0030 `staff_period_start` for "never used".
- Screens: the "Sign-in access" section of the staff panel (lock with reason, unlock, reset slips) and People → "Accounts never used" (`/people/never-used`); the browser test in `people.spec.ts` (screenshots in `docs/screens/2.3c-1/`).
- Tests: `account-access.test.ts` (every route allowed and refused, 404s, own account, races both ways, trust ended, audit branch), the period-start pin in `staff-accounts.test.ts`, the web section and page tests.
- Left out: password reset by email, "Forgot your password?", the own photo and the Academic Vice Principal's email edit (2.3c-2); a locked teacher's lessons to "needs a teacher" (5.7a); entries within 48 hours of a reset (6.1); export of the never-used report and the audit screen (2.6).

The next sessions must know:

- "Never used" and any person-wide moment come from `staff_period_start` / `staff-account-records.ts`; never read the main branch's zone through `staff_branches`.
- A change of roles or status invalidates `accountAccessKey(id)` and `neverUsedKey()` with `staffAccountKey`.
- The next task is 2.3c-2.

## 12 October 2026: task 2.3b-2 Head Teachers list and the Academic Vice Principal alert

- Built: migration 0029 (`branches_without_vice_principal(at)`, `SECURITY DEFINER`, ids and names only); `GET access/branches-without-vice-principal` for the Super Admin; the banner `BranchesWithoutViceBanner` beside the Super Admin banner, each name opening that branch's staff list; the "Head Teachers" section of People (`/people/head-teachers`) on the route of 2.3b-1, with tabs per section the role views and "People" in the menu for Head Teachers and Senior Head Teachers.
- Tests: `branches-without-vice.database.test.ts` (inactive, left, locked, ended, planned, both ends of the period, main branch's time zone, grants, the archive pin), the route block in `staff-accounts.test.ts` (clock-driven both ways, refusals), `vice-principal-banner.test.tsx`, `head-teachers-page.test.tsx`; the browser test is the fourth step of the divisions test in `setup.spec.ts` (screenshots in `docs/screens/2.3b-2/` with `SCREENSHOTS=1`).
- Left out: the archived-branch case of the alert (branches cannot be archived yet; a test fails when they can); ended appointments in the list (history in the audit log, 2.6); requests and their passing to the next holder (journal and plans tasks).

The next sessions must know:

- "Can this Academic Vice Principal act now" is `branches_without_vice_principal` / `staff_account_blocked`; a lock (2.3c) refreshes `invalidateBranchesWithoutVice` and `invalidateHeadTeachers` as the status change does.
- A new section of People is an entry of `SECTIONS` in `people-tabs.tsx`, a link in `people-page.tsx` and, when its area is new, an area of the "People" item in `menu-pages.ts`.
- The next task is 2.3c.

## 12 October 2026: task 2.3b-1 Head Teacher appointments and subject scope

- Built: Head Teacher (branch) and Senior Head Teacher (no branch) appointments with subjects, given and changed from a date on the account section; migration 0028 (`assignment_subjects` with the assignment's dates mirrored, one holder per subject per branch and one Senior per subject held by exclusion constraints, `assignments.written_xact`); subject scope (`Access.permitting`, `inSubjectScope`, `subjectsInScope`); `GET access/head-teachers`, area `head_teachers`.
- Tests: `assignment-subjects.database.test.ts`, `subject-scope.test.ts`, `subject-scope.guard.test.ts`, `head-teachers.test.ts` (gives, changes, races held both ways, take-backs, list scope), the web account section; the browser test is the third step of the divisions test in `setup.spec.ts` (screenshots in `docs/screens/2.3b-1/`).
- Left out: the Head Teachers section of People and the Academic Vice Principal alert (2.3b-2); requests, approvals and their passing to the next holder (journal and plans tasks); locks, resets and the own account (2.3c).

The next sessions must know:

- A route with subject scope takes `inSubjectScope(access, subjectId)` and names that assignment in its audit entry; a list takes `subjectsInScope(access)`. Nothing fits by default; the branch-wide roles are pinned in `subject-scope.test.ts`.
- The subjects of an appointment are fixed: a change ends it and gives the next one at the same moment (`assignment.subjects_changed` ties them). Insert subject rows only with `insertAppointmentSubjects` in the transaction that gave the assignment.
- `signInKit.giveRole` makes a subject for a Head Teacher or Senior Head Teacher given without one (`assignments_subjects_needed` at commit).
- The next task is 2.3b-2.

## 12 October 2026: task 2.3a Accounts and roles

- Built: the account section of a staff record (create with the login suggestion of answer 14, the first-password slip, give and end roles from a date), the last active Super Admin rule on role ends and status changes with its banner, the re-hire password and slip, the person's name in the menu, "More" and `passwordResetBy`; migration 0027 (login forms, `assignments_end_guard` on `app.now`, three name and count functions).
- Tests: `staff-accounts.test.ts` (routes, refusals, 404s, race and lock-order tests), the end guard in `assignments.database.test.ts`, the functions in `staff.database.test.ts`, login forms, `account-section.test.tsx`, the menu name and banner; the browser test is the second half of the divisions test in `setup.spec.ts` (screenshots in `docs/screens/2.3a/`).
- Left out: Head Teacher appointments and subject scope (2.3b); locks, resets, email reset, never-used report, own photo (2.3c); the 48-hour report after a reset (6.1); several slips on one page (a staff import, later).

The next sessions must know:

- `Transactions.run` sets `app.now` from the injected clock; a rule the database compares with it reads `transactionMoment(transaction)` in code, never a later `clock.now()`. A test that writes `assignments.valid_until` as the application goes through `Transactions.run`; set-up through the migrator.
- `assignments` has no row policy: a read for someone other than the Super Admin keeps to `access.branchIds` and the roles without a branch in code. A role give checks the `left` rows (`leaveAfter`) and ends at a planned `left` through `Staff.endRoles`.
- Every change that can remove a Super Admin takes `lockSuperAdmins` first, then counts with `activeSuperAdmins` before and after (`keepingASuperAdmin`); 2.3c's lock uses the same.
- A first password lives only in the slip dialog's state (`.claude/rules/web.md`, the new secret rule).
- The next task is 2.3b.

## 12 October 2026: task 2.2d-2 Layout shell and brand moments

- Built: the navy menu (on-dark logo, Material icons, the current item orange, the rail under `sodiq.menu`, the person and sign-out at its foot with the theme and language in the person menu), the phone tab bar (four items and "More"), the 64-high top bar (branch, year and quarter, search with Ctrl+K, notifications, feedback, role); the sign-in frame with the slogan panel for sign-in and its steps; empty pages (`EmptyState` with a title) and full-page errors as brand moments with Bitter and the hexagon drawing; two pending outlines; the print letterhead (`components/print/letterhead.tsx`).
- Tests: `app-menu.test.tsx`, `pages.test.tsx`, `states.test.tsx`, `letterhead.test.tsx`, new source checks (Bitter, hand-written svg, orange text, `sodiq.theme`/`sodiq.menu`) and contrast pairs; the browser test `brand.spec.ts` (seed account `brand`) with the Bitter letter check and the screenshots of `docs/screens/2.2d-2/`.
- Left out: the person's name in the menu and "Forgot your password?" (2.3, written there); year and quarter selects (with the feature that opens another year); single screens and the duplicate primary button of a list page that is empty (2.7).

The next sessions must know:

- A page that is empty is `EmptyState` with a `title` (a list gives `empty.title`); without a title it is a quiet line for a part of a page.
- A new menu item gets its icon from `MENU_ICONS` (`features/access/menu-pages.ts`); the person's own entries live in the person menu and in "More", not in the item list.
- Bitter is the class `font-brand`, allowed only in `states.tsx` and `auth-page.tsx` (`design-parts.test.ts`); hand-written `<svg>` only in `components/brand/`.
- The next task is 2.3.

## 12 October 2026: task 2.2d-1 Tokens, type, icons and controls

- Built: the colour tokens of `docs/design-system.md` for both themes in `index.css` (new: `primary-hover`, `secondary-hover`, the state colours and tints, `today`, `top-bar`, `link`, `checkbox`), every pair in `contrast.test.ts`; Golos Text from our own files; Material Symbols Rounded filled (weight 500) through `components/icons.tsx`, `lucide-react` and Geist removed; `button.tsx` with three sizes and four kinds; `control.ts` (`FIELD`, `CHECKBOX`, `FOCUS_RING`, `PANEL`), `Select` and `Segmented`; the list in a white panel with the selection bar in `--today`; the notifications count as a plain number; the icons in `index.html`.
- Tests: `design-parts.test.ts` reads every source for removed kinds and sizes, other icon sets, stripes and pills; the browser test `design.spec.ts` (own account `design`) checks the font and the canvas in both themes and saves the screenshots of `docs/screens/2.2d-1/`. 2.2d split in two; plan approved on pull request #60 with six corrections.
- Left out: the shell, the sign-in page, empty pages and errors as brand moments, the letterhead and the menu icons (2.2d-2); single screens redesigned (2.7).

The next sessions must know:

- Every icon is a named component of `apps/web/src/components/icons.tsx` (add a file of `@material-symbols/svg-500/rounded/<name>-fill.svg?react` there); "expand_more" is the package's `keyboard_arrow_down`.
- A field, a select and a checkbox take `FIELD`, `Select` and `CHECKBOX` of `components/ui/`; page content sits in `PANEL`; a record form on a page gets its panel from `index.css`.
- Bitter (`@fontsource-variable/bitter`) is installed but not imported yet: 2.2d-2 imports it for the brand moments.
- The next task is 2.2d-2.

## 12 October 2026: task 2.2c-2 Photos

- Built: migration 0026 (`staff.photo_id`, `photo_type`; `staff_vacancy_check` with `photo_id is null`); `PUT`, `DELETE`, `GET /api/people/staff/:id/photo` under `staff` edit and view; the declared file route of `json-only.ts` (`FILE_ROUTES`, `fileBodyMiddleware`, `ValidFile`), the photo store (R2 through `@aws-sdk/client-s3` 3.1141.0, memory, none) chosen from `R2_*` or `PHOTOS_IN_MEMORY`; no store call inside a transaction.
- Pages: the photo column of the staff list (not exported) and the photo section of the staff panel (add, change, remove; the browser shrinks to 800 pixels and sends a JPEG); initials whenever there is no photo to show; texts in uz, ru, en. Plan approved on pull request #59 with three corrections.
- Left out: the own photo on the own account page (2.3, written there); student photos (2.4); thumbnails and removing old objects (decisions 7 and 8).

The next sessions must know:

- A route that takes a file is an entry of `FILE_ROUTES` (`apps/api/src/http/file-routes.ts`) read with `@ValidFile(entry)`; `file-routes.test.ts` pins the list against the handlers. A photo answer is `@ReturnsPhoto()` with a `PhotoFile`.
- `PersonPhoto` (`apps/web/src/components/person-photo.tsx`) shows a photo query as a `data:` address with the initials underneath; 2.4 uses it for students.
- The R2 values are the owner's to enter in Render; until then the photo routes answer `photos_not_configured`. The browser tests run with `PHOTOS_IN_MEMORY=1`.
- The next task is 2.2d.

## 12 October 2026: task 2.2c-1 Exports

- Built: `export` in five areas for the Super Admin, Principal and Academic Vice Principal; six `POST …/export` routes (staff, vacancies, buildings, rooms, divisions, subjects) that read the list's own rows in one transaction, answer 404 for an id the list does not hold, leave the phone out of the Principal's staff file and write one audit entry with search, filters, columns and the row count; ExcelJS 4.4.0 with a uuid override (`pnpm audit --prod` clean); `@ReturnsFile`, `XlsxFile` and `exportList`.
- Pages: the Export button of the six lists sends the ticked rows (or every matching row), the columns shown and the search and filters, saves the file, and names the columns the server left out; the file's headings come from `EXPORT_TEXTS` of `packages/shared` in uz, ru, en, tied to the screen by tests. 2.2c split in two; plan approved on pull request #58 with five corrections.
- Left out: photos and the vacancy photo refusal (2.2c-2); the student list export (2.4); journal, timetable and PDF exports (later tasks); the audit log page that reads export entries (2.6).

The next sessions must know:

- A new list export is a route beside its list route that calls `exportList` (`apps/api/src/modules/audit/export-list.ts`) with the list's own read, a column map and the texts of `EXPORT_TEXTS`; the page passes `useExport` to `ListPage`.
- Browser tests in the cloud still need the 1243-named links to the 1194 headless shell (`PLAYWRIGHT_BROWSERS_PATH`; the report of pull request #25).
- The next task is 2.2c-2.

## 12 October 2026: task 2.2b Availability and vacancies

- Built: migration 0025 (`staff_availability` entries from a date and their ranges, both branch tables; an exclusion on person, weekday, minutes and dates across every branch; `staff_record_kind`, `staff_availability_elsewhere`, `vacancy_delete` SECURITY DEFINER; `staff_main_branch_check` skips a deleted record; one branch per vacancy); two availability routes under `staff_teaching` and seven vacancy routes in the new area `vacancies`; a branch removed from a person ends its hours from tomorrow.
- Pages: the Availability section in the staff panel and the vacancy panel (own branch editable, other branches read only); Vacancies as the second section of the teacher list (`/people/vacancies`) with add, edit, close, reopen and delete; open vacancies named in the subject refusal; texts in uz, ru, en. Plan approved on pull request #57 with five corrections.
- Left out: filling a vacancy and its history of fills (5.7a); the close refusal while a load row names a vacancy and "delete only when it never held a load" (3.4, written there); the vacancy photo refusal (2.2c, written there); exports with vacancies on request (2.2c); lessons flagged outside a new entry and the availability rule of the rule engine (5.x).

The next sessions must know:

- Availability ranges compare wall-clock minutes because every branch is in one time zone; the task that makes `branches.time_zone` writable converts to real clock time in the exclusion of 0025 first.
- An open entry ends at `'infinity'` in the database (so the ranges' foreign key covers the end); the API answers `null`.
- A vacancy is a `staff` row of kind `vacancy`; the person routes filter `kind = 'person'`, the vacancy routes `kind = 'vacancy'`, and the cross-branch functions of 0024 count both.
- The next task is 2.2c (split into 2.2c-1 and 2.2c-2).

## 12 October 2026: the loop does not wait for decisions until go-live (process change, no task)

- Owner: only two things stop a task (secrets, provider accounts, money and production; a task pull request that changes the loop's rules); the weightiest decisions are marked Look first and come first on #42; a too-large task is split by the builder; the gates before Phases 3 to 9 are gone, the one before Phase 10 stays; a merge conflict with `main` now wakes the builder (`docs/decisions.md`, 12 October 2026).

## 12 October 2026: task 2.2a Staff record and status

- Built: migration 0024 (`staff` one record per person filtered by membership, `staff_branches` a branch table, the person's divisions, subjects, languages and dated statuses; the staff ID counter; the role ends a "left" wrote; five SECURITY DEFINER functions answering with a boolean or a count); nine routes under `/api/people/staff` (areas `staff`, `staff_teaching`); sign-in and every request refused for an inactive or left person; division and department archives refused while somebody who has not left is in them; a subject's department or grades kept while a teacher has them.
- Pages: People and Staff (list, filters, panel with the record, subjects and languages, branches, status and history, the duplicate warning), the staff counts of Divisions; a sticky table header and a panel that keeps typed text when its row leaves the list; texts in uz, ru, en. 2.2 split in three by the owner; plan approved on pull request #53 with ten corrections.
- Left out: availability and vacancies (2.2b); exports and photos, with the photo column (2.2c); account creation and its link, the last-Super-Admin refusal, the forced password change of a re-hire (2.3); classes taught and the load check of a department move (3.4); lessons listed on a status change (phase 5); the quarter average column (phase 8).

The next sessions must know:

- A staff table is read only through a link in `staff_branches` to a branch of the transaction; a create inserts the record, then its main link, then reads it back. A new child table of a person takes the `staff_membership` policy and an entry in `MEMBERSHIP_FILTERED_TABLES`.
- Only the Super Admin's reads and its branches and status routes run with every branch (`readingBranches` in `staff.service.ts`); everything else keeps `access.branchIds`.
- The next task is 2.2b.

## 12 October 2026: one design for both apps (process change, no task)

- Owner: `docs/design-system.md` is now the text shared word for word with the procurement app above its last section, "This app"; the bottom tab bar at phone width is added to 2.2d; one sign-in for both apps is planned after both are live (`docs/decisions.md`, 12 October 2026).

## 12 October 2026: the design system and the brand files (process change, no task)

- Owner: the design system is `docs/design-system.md` (approved from the design board "Sodiq Platform design directions"); the logo, the browser-tab icon and the app icons are in `apps/web/public/brand/`; tasks 2.2d (design system and brand, after 2.2) and 2.7 (polish of Phases 1 and 2, before the Phase 3 gate) are in the build plan with their answers in `docs/decisions.md` ("Decided ahead for tasks 2.2d and 2.7"); the builder and the reviewer check every screen against the design system. The next task is 2.2 (its split into 2.2a, 2.2b and 2.2c is proposed on pull request #53), then 2.2d.

## 11 October 2026: task 2.1 Subjects

- Built: migrations 0020 (`subjects` school-wide; `subject_daily_weights` and `subject_quarter_weights` per branch, each distribution 1–100 per part and total 100 in the database; department and closed-year guards), 0021 (`weights_round`), 0022 (round guards, the closed-year lock) and 0023 (`rating_round` and its guards); nine routes under `/api/setup/subjects` (area `subjects`); the department archive refused while an active subject is in it; checklist item "Subjects and weights".
- Pages: Subjects under School setup (list, filters, bulk archive and restore, side panel with the record, the daily distribution and the quarterly ones per year with "Copy quarter 1"); 12 subject colours; texts in uz, ru, en. Plan approved on pull request #52 with four corrections; decisions flagged on issue #42.
- Left out: per-quarter switches (5.5c); refusal of a switch change while scores exist (8.2); preview, reason and notice of a weights change (9.1); closed-quarter refusal (9.2b); publish check (5.5a); rollover of weights (9.5b); start date and load check of a department move (3.4); export of the list (2.2).

The next sessions must know:

- A weight row counts only in its subject's current `weights_round` and, for a quarter, in its current `rating_round` and when its rating part fits the switch (`withWeights` in `apps/api/src/modules/setup/subjects.service.ts`); every reader must apply both.
- A subject is moved to another department by the Super Admin only, decided from every current assignment (`access.assignments`), never from `access.role`; the subject list and pickers come from `GET /api/setup/subjects` (area `subjects`, three roles); other roles will need their own reader.
- The next task is 2.2.

## 12 October 2026: decided ahead for Phase 2, gate lifted, one reviewer per event (process change, no task)

- Owner: the answers for tasks 2.1 to 2.6 are in `docs/decisions.md` ("Decided ahead for tasks 2.1 to 2.6"), the gate before Phase 2 is lifted, the routines run on their API trigger and an hourly schedule only (no GitHub triggers), and the reviewer counts rounds by distinct sha and reads the comments again before it posts or merges; the next task is 2.1.

## 11 October 2026: task 1.6 Settings and the setup checklist

- Built: migration 0019 (`branch_settings` one row per branch with edit days and the four early-warning thresholds; `late_value` and `skipped_value` on `quarters`; school-wide `travel_times`, one row per unordered pair); `Transactions.enterCreatedBranch` so the branch create writes its settings row; eight routes under `/api/setup` (area `settings`; travel time under `branches`) and the checklist of the eight Phase 1 items.
- Pages: Settings (edit days, thresholds, late and skipped per quarter, languages and grade bands read only), Travel time, the checklist at the top of School setup; texts in uz, ru, en. Plan approved on pull request #49 with three corrections, all applied; decisions flagged on issue #42.
- Left out: the re-stored lock moments after an edit-days change (8.4); the preview of changed results and the closed-quarter refusal for late and skipped (9.1, 9.2b); what the rules do with an unset travel time (5.2); grade bands from `packages/calc` (4.2); the daily maximum of lessons (5.2); adding a language of instruction.

The next sessions must know:

- A new checklist item is a key of `CHECKLIST_ITEMS` (`packages/shared/src/settings.ts`), a line in `Settings.checklist` and a page in `PAGES` of `setup-checklist.tsx`.
- A test that inserts a branch through the migrator uses `insertBranch`, which also writes the settings row; the links of School setup are the list named "School setup", the checklist items above them may share a name.
- The next task is 2.1, after the owner gate of Phase 2.

## 11 October 2026: task 1.4 Calendar

- Built: migration 0018 (`calendar_entries`, `calendar_entries_no_overlap` over active rows, a whole-branch entry holding grades 1 to 11); `dayOn` and `isSchoolDay` in `packages/timetable-rules`; seven routes under `/api/setup` in the area `calendar` (list, create, edit, archive, restore, preview, `calendar-day`); go-live a school day in both directions (go-live save, calendar saves, working weekdays); year edits keep entries inside; a special day from today on keeps its template in use.
- Pages: Calendar (list, panel, form, preview before every save that moves a date, "Check a date"); texts in uz, ru, en. Plan approved on pull request #47 with two corrections, both applied; decisions flagged on issue #42.
- Left out: the lessons of a changed date, the bulk cancel of "no regular lessons" and of today (5.5b, 5.6a, 5.6b, which read `dayOn`); a go-live date in a vacation between dated quarters (4.2 and 5.5b: the start quarter needs it); the checklist item "calendar" (1.6).

The next sessions must know:

- What a grade has on a date is `dayOn` (`packages/timetable-rules/src/calendar.ts`); publishing also skips the dates outside the quarters, which `dayOn` does not read.
- A calendar write takes the branch row `for update` first (`Calendar`), as the years and templates do; `losesGoLive` (`calendar-state.ts`) guards the go-live date on every write that changes what a date has.
- The next task is 1.6.

## 11 October 2026: task 1.5 Slot types and day templates

- Built: migration 0017 (six tables, dated rows `[valid_from, valid_until)` with exclusion constraints, `dated_rows_only_shrink`, the slot checks); the first rules of `packages/timetable-rules` (`dayTimes`, `templateFor`, `inForceOn`, `lessonSlotProblem`); 18 routes under `/api/setup` in the area `day_templates`, with the preview run as the save and rolled back.
- Pages: Slot types, Day templates (slots ordered with up and down, times calculated), Where templates apply (the table of weekdays and grades, the settings, the preview dialog before every save that can change a cell); texts in uz, ru, en.
- Plan approved on pull request #46 with three corrections, all applied; decisions flagged on issue #42.
- Left out: special dates and the calendar (1.4, noted there); the recheck of lessons and the published-slot lock (5.6b, noted there); lesson writes calling `lessonSlotProblem` (5.2, noted there); the checklist items (1.6); drag and drop of slots (answer 10).

The next sessions must know:

- Every write of the area takes the branch row `for update` first (`DayTemplates.write`); keep it in any new route there.
- A change from a date goes through `scheduleFrom` / `endFrom` (`dated-rows.ts`); the database refuses overlap and any growth of a dated row.
- The lists answer `today` in branch time: the web never reads the device's clock. A cancelled preview throws `SaveCancelled`, shown as `form.notSaved`.
- The next task is 1.4.

## 11 October 2026: task 1.3 Academic year and quarters

- Built: migration 0016 (`academic_years`, `quarters`, `branches.go_live_date`, the constraints and triggers of `docs/decisions.md`, 11 October 2026, task 1.3); `packages/shared/src/academic-year.ts` (schemas, `periodOn`, `schoolDateOf`), eight error codes, the areas `academic_years`, `quarters`, `current_period`; seven routes under `/api/setup` with audit entries; the Academic years page with its panel, the go-live section of the branch page, the year and quarter in the top bar; texts in uz, ru, en.
- Plan approved on pull request #44 with three corrections, all applied; decisions flagged on issue #42.
- Left out: "Close the year" (9.5a) and the rest of "Start year" (9.5c); closing a quarter and its frozen dates (9.2b); boundaries only over future dates and year changes with lessons (5.6b); the checklist item "four dated quarters" (1.6); the go-live date as a school day (1.4, noted on its Build line); go-live editable only until the first timetable version (phase 5); past years read only (the first page with year data).

The next sessions must know:

- A year write takes the branch row `for update` first (`AcademicYears`, lock order in its doc comment); keep that order in any new route that changes years.
- Deferred checks raise at the commit: wrap the whole `transactions.run` in `refusingConstraints`, and map a new constraint name in `CONSTRAINT_REFUSALS`.
- Today's school date is `schoolDateOf(clock.now(), branch.time_zone)`; `periodOn` gives the current quarter; the web shows dates with `schoolDateText`.
- `working_weekdays` still has no SQL constraint on repeats: 1.4 reads it in SQL.

The next task is 1.5.

## 11 October 2026: the loop runs without the owner (process change, no task)

- Decided by the owner: when the spec is silent, a session decides, writes the reading under "Decided without the owner" and flags it on issue #42; only the five things under "Stop and wait for the owner" in `CLAUDE.md` stop a task. The reviewer confirms or changes every decision in its approval, merges at `[review] ready to merge` with green checks, and stops a task after three rounds (`needs-owner`). The ten decisions and the owner's 24 answers for tasks 1.3 to 1.6 are in `docs/decisions.md`, 11 October 2026.
- Changed: `CLAUDE.md`; the skills `next-task`, `finish-task` and `review-pr`; `.claude/agents/spec-reviewer.md` (four checks from the 1.2 review); `.claude/rules/web.md` (the text rule of issue #39); `docs/cloud-loop.md` (the review routine and the start routine with their full prompts); `docs/build-plan.md` (1.5 before 1.4, an owner gate before every phase from Phase 2 on, the fix-task convention); `docs/recipes/record-type.md` (the recipe for a new record type, from the code of 1.1 and 1.2).
- New: `pnpm test:changed` (the tests touched by the files changed since `origin/main`, with a build of the shared packages first; a session runs it instead of the full suite, which CI runs on the pull request) and the PostToolUse hook `scripts/hooks/format-written-file.mjs`, which runs Prettier on every file a session writes.
- A report now has "What to look at", "What the browser test proved" and "Decided without the owner"; the owner hand-tests on the test environment after the merge and answers issue #42 each morning.
- From the review of pull request #43 (the owner's second audit of the method): the reviewer merges only the sha it reviewed and never auto-merges, one start per task, three red CI runs stop a task, a task pull request may not change the loop's own rules, a stalled task is resumed by the start routine, the routines run hourly, `@abbosc` on every comment that needs the owner, `pnpm format` first, `forceRerunTriggers` for the shared sources, CI checks merged migrations and audits the dependencies, progress entries of at most 15 lines, "Texts to read" on every pull request that changes a locale file.
- Later the same day (owner): `.github/workflows/routines.yml` fires the review routine on every pull request event and the start routine on a merged task and on each `[review] approved` or `changes needed`, through their API triggers, because GitHub events did not reach the routines (`docs/cloud-loop.md`, section 7). The owner pastes the new start routine prompt of section 6 into the routine after the merge.
- The next task is 1.3; the order is 1.3, 1.5, 1.4, 1.6. The owner gate before Phase 2 stops the start routine after 1.6.

## 10 October 2026: task 1.2 Divisions and departments

Plan approved by the owner on pull request #40 (`[review] approved`, with the answers to the eight questions: the active-staff refusal moves to 2.2; the missing Russian and Uzbek names as proposed, Academic's Russian name `Учебный отдел`; two school-wide tables; departments archived and restored with their division, never moved; the permission area `divisions` with the view of the Principal and the Academic Vice Principal; names unique per language among active records; Tutors is plain data; the trigger; and one correction: an explicit `position` column for the order of both lists). The decisions are in `docs/decisions.md`, 10 October 2026 (task 1.2). Nothing under `docs/spec/` was touched.

Built:

- `db/migrations/0015_divisions_departments.sql`: `divisions` (three names, `built_in`, `position`, `archived_at`) and `departments` (`division_id`, three names, `position`, `archived_at`), both school-wide; three partial unique indexes per table on the lowered trimmed names of active rows and one on the position; the trigger `divisions_built_in_guard` (`before update`, refuses a change of Academic's names or `archived_at` for every user with `restrict_violation`); grants `select`, `insert` of the names and the position, `update` of the names and `archived_at`, no delete; the seed of the eight divisions and fourteen departments of `03`, one insert each in the spec's order. Types regenerated.
- `packages/shared`: `namesSchema`, `divisionRecordSchema`, `departmentRecordSchema`, `divisionSchema`, `departmentSchema`, `divisionListSchema`, `DIVISION_NAME_MAX_LENGTH` in `setup.ts`; the error code `built_in`; the area `divisions` of `PERMISSIONS`.
- API (`modules/setup/`): `divisions.service.ts` and `divisions.controller.ts` with nine routes (`GET /api/setup/divisions` bound to the branch of the request; `POST /divisions`, `PUT /divisions/:id`, `POST /divisions/:id/archive|restore|departments`, `PUT /departments/:id`, `POST /departments/:id/archive|restore` as school-wide work with entries in `audit_log_school`); `ApiException` carries optional `details`, which `sendError` answers; `refusingDuplicates` maps the violated unique index to the field in `details`. `ROUTE_ACCESS`, the OpenAPI path list, the public-routes list and `SCHOOL_WIDE_TABLES` extended; the web client regenerated.
- Web (`features/setup/`): `divisions-page.tsx` (the list with the name in the chosen language, active departments and status; filter by status; bulk Archive and Restore naming the refused rows; "Add division" above the list), `division-panel.tsx` (`NamesForm` with the three name fields and the taken name shown beside its field; `DivisionPanel` with Academic's names read-only and the built-in line, archive and restore, the departments table with rename, archive, restore and "Add department"), `setup-api.ts` (`divisionsQuery`, `divisionsKey`, `invalidateDivisions` over every branch's list, `nameOf`); `ApiFailure.details`; the link on the setup page, the route, the page in the Ctrl+K index. Texts `setup.divisions.*`, `setup.divisionsLink*` and `errors.built_in` in uz, ru, en.
- Browser test in `e2e/setup.spec.ts` with a seeded `divisions` Super Admin account: Academic shown as built in without a rename form or an archive button; a division added with a department; the department renamed; the division archived with its department.
- Tests: shared `setup.test.ts` and `permissions.test.ts`; API `setup.database.test.ts` (the seed in the spec's order, the trigger for the application and the migrator, no write of `built_in`, no delete, no move or reorder, the unique names per language with a Cyrillic duplicate that differs in case only, the foreign key, the checks, the unique position), `divisions.test.ts` (the list and its readers, every route for the Super Admin with the audit entries naming the assignment and the request, `built_in`, `archived_record`, `already_exists` with the language in `details`, the cascade archive and restore, the refusals of the Principal, the Academic Vice Principal and a Teacher on every writing route, validation), `route-permissions`, `openapi`, `public-routes`, `catalog`; web `divisions-page.test.tsx` (14, including the Russian names and the invalidation of every branch's list), `setup-page.test.tsx`.

Left out, with the task that brings it:

- The refusal of an archive while an active staff member is in the division (409 `archive_refused`), and the staff counts per division: 2.2, noted on its Build line in the build plan. This is the second half of 1.2's "done when".
- Subjects grouped by departments and the refusal of an archive while a subject is in a department: 2.1. The division and department columns and filters of the staff list: 2.2. Export of the list: 2.2. Forced delete: 2.6.
- The setup checklist of `edge/academic-year` lists "departments" per branch while the list is school-wide: 1.6 decides what the per-branch item means.
- A reordering control for divisions and departments: none asked for.

Open, for the owner:

- The Russian division names and the Uzbek and Russian department names are the owner's starting values from the plan; nobody else reviewed them. Academic's cannot be changed in the app (a migration that disables the trigger for its statement can).
- The Uzbek and Russian wording of `setup.divisions.*` and `errors.built_in` was not reviewed by anybody.

The next sessions must know:

- `divisions` and `departments` have no branch: a service reads and writes them in `transactions.run([], ...)` or in any branch's transaction alike; their audit entries go to `audit_log_school` (`branchId: null`).
- Academic is the row with `built_in`; `sodiq_app` cannot write that column, and the trigger refuses a change of its names or `archived_at` for the migrator too (`alter table divisions disable trigger divisions_built_in_guard` for one statement when a migration must).
- A new division or department takes `max(position) + 1` over every row, archived ones included; the divisions rows are read `for update` first, and the division row for a department.
- `ApiException(code, status, retryAfterSeconds?, details?)`: a refusal about one field names it in `details` as a validation failure does; `refusingDuplicates(work, { <unique index>: '<path>' })` fills them from the constraint name. In the web app `ApiFailure.details` carries them; `takenNameOf` in `division-panel.tsx` reads the language.
- A record with names in three languages is one `NamesForm` with the fields `uz`, `ru`, `en` and `namesSchema` as the form's schema (the form hook reads issues by the first path element, so the schema of a form is flat); the route body is `{ names }`.
- A query of a list that is the same in every branch keeps the branch in its key (the call carries the header) and is invalidated by its prefix (`invalidateDivisions`).

The next task is 1.3.

## 10 October 2026: task 1.1 Branches, buildings, floors and rooms

Plan approved by the owner on pull request #37 (`[review] approved`, with the answers to the nine questions: contacts are one phone and one email; Monday to Friday by default; the time zone fixed to Asia/Tashkent; no archiving of a branch; the Academic Vice Principal views both areas; room names unique per branch; buildings and floors archived only when every room on them is closed, rooms never archived; a bulk "Change status" on the room list; the typed bounds as proposed). The decisions are in `docs/decisions.md`, 10 October 2026. Nothing under `docs/spec/` was touched.

Built:

- `packages/shared/src/setup.ts`: the schemas and constants of the branch record (`branchRecordSchema`, `workingWeekdaysSchema`, `WEEKDAYS`, `DEFAULT_WORKING_WEEKDAYS`, `DEFAULT_TIME_ZONE`), of buildings, floors and rooms (`ROOM_TYPES`, `ROOM_STATUSES`, the capacity and shared-room bounds, `roomRecordSchema` with the shared rule), the answer schemas and `setupIdParamsSchema`. Four error codes: `already_exists`, `archive_refused`, `floor_archived`, `archived_record`. The first two areas of `PERMISSIONS`: `branches` and `rooms`.
- `db/migrations/0014_branches_buildings_floors_rooms.sql`: `branches` gets `address`, `phone`, `email`, `working_weekdays` (default Monday to Friday), `time_zone` (default Asia/Tashkent, not updatable by `sodiq_app`), a name check and a unique index on the lowered trimmed name; `buildings`, `floors`, `rooms` as branch tables with the `branch_filter` policy, the composite foreign keys `(building_id, branch_id)` and `(floor_id, branch_id)`, the checks of the lists (equal to the constants, compared by a test), the partial unique indexes on active names (rooms: over every room of the branch), `archived_at` on buildings and floors, grants without delete. Types regenerated.
- API (`modules/setup/`): `Branches` (create as school-wide work with an entry in `audit_log_school`; read and edit of the branch of the request), `Buildings` (list with floors and room counts; create, rename, archive, restore of buildings and floors; archive refused while a room is in use or under repair; a building's archive takes its active floors and its restore brings back exactly those; no rename of an archived record; a floor not restored while its building is archived), `Rooms` (list with floor and building names; create and edit, the floor share-locked and required active; a room on an archived floor can only be moved), `setup-refusals.ts` (`refusingDuplicates`: 409 `already_exists` from the unique index; `changesOf` for the audit entries). Fifteen routes under `/api/setup` (`POST /branches` with `branch: 'none'`; `GET`/`PUT /branch`; `GET`/`POST /buildings`, `PUT /buildings/:id`, `POST /buildings/:id/archive|restore|floors`, `PUT /floors/:id`, `POST /floors/:id/archive|restore`; `GET`/`POST /rooms`, `PUT /rooms/:id`), every change audited with the assignment and the changed fields old and new. OpenAPI and the web client regenerated; `ROUTE_ACCESS`, the OpenAPI path list and the public-routes list extended; `SAMPLE_PERMISSIONS` now includes the real table.
- Web (`features/setup/`): `setup-page.tsx` (the entry of the menu item, links per area the role may view), `branch-page.tsx` (`BranchForm` with `CheckboxGroupField` for the weekdays named by `Intl`; read-only details for the Principal and the Academic Vice Principal; "New branch" with the switch of the tab to the new branch), `buildings-page.tsx` and `building-panel.tsx` (the list; the panel with rename, floors, add floor, archive and restore; bulk archive and restore that name the refused ones), `rooms-page.tsx` and `room-form.tsx` (the room list with filters by building, floor, type and status; the form with building then floor, the shared switch showing the number of lessons; "Add room" switched off without an active floor; bulk status changes that name the rooms on archived floors), `setup-api.ts` (queries keyed by branch, `activeFloorsOf`, `weekdayName`). `CheckboxField` and `CheckboxGroupField` in `components/field.tsx`; `branchHeader()` in `api/client.ts`; `SETUP_PAGES` and `indexedPages` in `page-index.ts` for the Ctrl+K search; `BUILT_PAGES.setup`; the four routes. Texts `setup.*` and the four `errors.*` in uz, ru, en.
- Browser test `e2e/setup.spec.ts` with the seeded `superAdmin` account (the test sets up the second step): the branch's Saturday saved, a building, a floor and a room created, the floor's archive refused while the room is in use and done once it is closed.
- Tests: shared `setup.test.ts` and the table rows in `permissions.test.ts`; API `setup.database.test.ts` (filter, composite keys, checks, unique indexes, rights), `branches.test.ts`, `buildings.test.ts`, `rooms.test.ts` (the rules above, the refusals of the Principal, the Academic Vice Principal and a Teacher on every writing route and in another branch, the audit entries with the assignment, the two lock tests); web `setup-page.test.tsx`, `branch-page.test.tsx`, `buildings-page.test.tsx`, `rooms-page.test.tsx`. Full run here: lint, typecheck, `pnpm test` (API 65 files, 1323 tests; web 26 files, 388 tests; shared 93), and `pnpm test:e2e` (14 browser tests) since `apps/web/e2e/` changed.

Reviewed by the spec reviewer (`not ready`, one must-fix and four should-fix, all applied) and the permission reviewer (`ready`, four notes, three applied). Fixed from the reviews: the floor of a room is read with a share lock, so a save of a room and the archive of its floor or building wait for each other (two tests hold the lock and show the other call waits); 409 `floor_archived` instead of "not found" for an archived floor, and the bulk status change names the rooms it could not change; 409 `archived_record` for a rename of an archived building or floor (the partial unique indexes cover active names only) and for a floor restored while its building is archived, and the panel shows no rename form for an archived building; the `branch: 'none'` question left by 0.7b is decided (such a route only for an action whose row names school-wide roles; the harness proves it per route); explicit refusals of the Academic Vice Principal on every writing route of buildings and floors, other-branch ids on the four routes that lacked them, the assignment asserted on every audit action. Earlier, from the database test: the check of a shared room said nothing about `null` and passed one; it says `is not null` now.

Left out, with the task that brings it:

- The setup checklist per branch in a fixed order, and "an action whose prerequisite is missing is switched off" beyond "Add room" (`edge/academic-year`): with the academic year (1.3).
- The go-live start date of a branch: 1.3 or 10.4, as the owner names it.
- Dated room closures, "needs a room", "move all to room R", the main classroom of a class, travel time between branches, the capacity of a shared room checked against all its lessons: the timetable tasks (3.1, 5.x). The status `under_repair` is the room's state as typed, not a dated closure.
- The export of the room and building lists: 2.2. Forced delete: 2.6. Record search in Ctrl+K: the task that adds it. Undo of an edit: the first action that offers it (restore is the undo of an archive).
- A field for the time zone of a branch: the first task that needs another value.

Open, for the owner:

- Migration 0014 changed after it was applied to `sodiq_dev` (the check `rooms_shared_check` says `is not null` now). The tests build their databases from the files and are unaffected; `sodiq_dev` keeps the first version of the check until the owner re-applies it (drop and add the constraint, or reset the database); nothing in it depends on the difference.
- The Uzbek and Russian wording of `setup.*` and the four error texts was not reviewed by anybody.
- Whether `Intl.DateTimeFormat('uz')` names the weekdays in Latin script in the school's browsers (ICU's default for `uz` is Latin; the tests check Russian and English names).

The next sessions must know:

- `working_weekdays` can hold a repeated day at the database level (the check keeps the range and the count only); the shared schema refuses repeats and the reads dedupe. The first task that reads the column in SQL (the calendar, 1.3) adds the constraint or stores seven booleans.
- A room on an archived floor can only be moved (decided by the owner at the code review of 1.1): `PUT /api/setup/rooms/:id` answers `floor_archived` unless the new floor is active; a floor added to an archived building, a rename of an archived building or floor and a restore of a floor in an archived building answer `archived_record`.
- A route bound to a branch is called from the web with `params: { header: branchHeader() }` (`api/client.ts`), which the generated client requires; the middleware sets the same header. The queries of a feature carry `branchId` of `useView()` in their keys.
- A record form that is not yet in a list (a new branch, building or room) lives in a section above the page or the list, opened by the header's button, with a Cancel that asks through `useLeave().leave()`; the side panel of `ListPage` opens existing rows only.
- `CheckboxField` holds `CHECKED` (`'on'`) or empty; `CheckboxGroupField` holds the ticked values joined by commas (`listValue`, `listValues`); the form reads them in `read`.
- A new error code needs its line in `apps/api/src/http/error-response.ts` as well as the three locale files; the API build fails otherwise.
- A test that signs in a Super Admin or an Academic Vice Principal and moves the clock keeps within the 15-minute idle limit.
- A `POST` that is not a creation says `@HttpCode(200)`; NestJS answers 201 otherwise.
- `SAMPLE_PERMISSIONS` of the test controllers spreads `PERMISSIONS`: the application's routes answer as in the application beside the sample routes.

The next task is 1.2.

## 10 October 2026: task 0.10, follow-up from the first run of `docs/deploy.md`

- `db/setup/server.sql` asks the passwords with `\prompt` and `create role … password` again: Neon refuses psql's `\password` ("Neon only supports being given plaintext passwords"); the header and step 1.3 of `docs/deploy.md` say so, that the typed password shows (close the terminal), and that it is letters and digits only because it goes into an address.
- `render.yaml` runs the pinned pnpm through `npx -y pnpm@<version>` in every command of both builds: Render's build machine has a read-only global npm folder, so `npm install -g` fails with EROFS; `render-blueprint.test.ts` keeps the version equal to `packageManager` in the npx form, and step 3.3 of `docs/deploy.md` describes it.

## 9 October 2026: task 0.10 Test environment and deploy pipeline

Plan approved by the owner on pull request #35 (`[review] approved`, with the answers to the six questions and six corrections). The decisions are in `docs/decisions.md`, 9 October 2026. Answer 1 is a spec change: the API serves the web app's built files on its own origin (no Render static site, which cannot carry the WebSocket of 0.9); the owner corrects `13` (Web app row, Hosting bullet, the cost table) with `/spec-change` after this merge. Nothing under `docs/spec/` was touched here.

Built:

- Configuration (`config.ts`): `TRUST_PROXY` (`0`/`1`), `WEB_FILES` (a directory, or none), `SENTRY_DSN` (or none), `SENTRY_ENVIRONMENT` (default `development`), `RENDER_GIT_COMMIT` as the release; in `.env.example` (commented, server only), `apps/api/turbo.json` (`dev`, `dev:worker`) and `apps/web/turbo.json` (`build`: `VITE_SENTRY_DSN`, `VITE_SENTRY_ENVIRONMENT`, `RENDER_GIT_COMMIT`). `createTestApp({ config })` overrides them in a test.
- One origin behind a proxy: `ownOriginOf(request, trustProxy)` in `same-site.ts` serves the cross-site middleware (`sameSiteMiddleware(trustProxy)`) and the Socket.IO handshake; `configureApp` sets Express's `trust proxy` to the same. Without trust a forged `X-Forwarded-Proto` is ignored.
- The web app served by the API (`http/web-files.ts`): every GET/HEAD outside `/api` is the web app (a file, or `index.html`); `/assets/*` immutable for a year, the rest `no-cache`; a climbing path gets `index.html`; other methods fall to the API's 404; nothing is served when `WEB_FILES` is unset. The API's answers keep `no-store`.
- Graceful stop: `main.ts` calls `enableShutdownHooks()`; the listener, the sockets (closed without `session.ended`), the queue and the pool close in order; `ReportingModule` (last of `SHARED_MODULES`) closes Sentry with a 2 s limit at the end.
- Error reports (`apps/api/src/reporting/`, `apps/web/src/reporting/`): `@sentry/node` and `@sentry/browser` 11.5.0 (11.6.0 was a day old; pnpm's release-age protection stays on, as decided in 0.1). `startReporting` in both entry points before the application, every default integration off, no tracing or breadcrumbs, `beforeSend` as an allow-list (`reportedEvent`: id, timestamp, platform, level, environment, release, SDK, the exception without frame variables, the tags `request_id`/`job`/`part`; the web app also the page's path without query and hash). `reportFault(error, tags)` beside every logged fault: the 500, a failed job, the queue's errors, the listener, the socket server; it never awaits. An uncaught exception or an unhandled rejection is reported and ends the process within the limit (`shutdownTimeout`). The web app's root reports render faults through React 19's root options (`rootOptions`); `vite.config.ts` defines `VITE_RELEASE` from `RENDER_GIT_COMMIT`.
- Deploy commands (`apps/api/src/deploy/`, compiled with the API): `render.ts` (`deployServices`: one deploy per service at the commit through Render's API, a look every 15 s, at most 80 looks, no clock read; a failed status names the service and the deploy), `smoke.ts` (`smokeTest`: health with `no-store` and no `x-powered-by`; the web page with `no-cache` and the root element; `GET /api/auth/session` 401 in the error shape with a request id; a form body 415; a WebSocket upgrade of `/api/socket` without a cookie refused `not_signed_in`, read from the Socket.IO packets with Node's own `WebSocket`), `cli.ts` (`deploy --commit <sha> <services>`, `smoke <url>`; `RENDER_API_KEY` from the environment, never printed).
- `.github/workflows/ci.yml`: the job `deploy-test` (push to `main` only, `needs: [checks, e2e]`, GitHub environment `test`, concurrency `deploy-test` without cancelling, job-level `DATABASE_MIGRATION_URL` from the secret with the two local values emptied): `pnpm db:migrate`, `deploy` with `RENDER_API_KEY` and the two service ids, `smoke` against `TEST_URL`.
- `render.yaml`: `sodiq-test-api` (web, Frankfurt, 2 × `0.5c-512mb`, build with the pinned pnpm then API and web, `node --enable-source-maps apps/api/dist/main.js`, `healthCheckPath /api/health`, `autoDeployTrigger: off`, `maxShutdownDelaySeconds 30`, the domain `app-test.sodiqschool.uz`, `HOST`, `TRUST_PROXY`, `WEB_FILES`, the environments) and `sodiq-test-worker` (worker, same size); `DATABASE_URL`, `SECOND_STEP_KEY`, `SENTRY_DSN`, `VITE_SENTRY_DSN` as `sync: false` per service. `render-blueprint.test.ts` keeps the pnpm version equal to `packageManager` and the secrets as `sync: false`.
- `db/setup/server.sql`: the two roles of a server database with SQL (`\prompt` for the passwords; `sodiq_migrator` without `createdb`; `revoke connect from public`), run once by the owner against Neon. The headers of `local.sql` and `.env.example` and the 0.2 line of `docs/decisions.md` no longer say "in the provider's dashboard".
- `docs/deploy.md`: how a deploy runs, the two rules of a release (migrations work with the running version; fix forward), the queue of deploys, taking a release back, what to read when a run fails, the owner's one-time steps in order (Neon, Sentry, Render with the Blueprint and the DNS record, R2, GitHub environment `test`, Resend, the first deploy and the first account), the rare cases (damaged oldest second-step row, lost key, migrations 0006/0008, an uncaught exception, Sentry unreachable). `README.md` points to it.
- Tests: `config.test.ts` (the new variables), `proxy.test.ts` (an HTTPS origin behind a trusted hop for a POST and the handshake, the wrong protocol and another site refused, a forged header ignored without trust, the first value of an appended header), `live.test.ts` (a forged header while no proxy is trusted), `web-files.test.ts` (12), `shutdown.test.ts` (the listener's connection gone, the socket closed with `transport close` and no `session.ended`, the session kept), `reporting.test.ts` (the allow-list keys exactly, the frames without variables, the tags, nothing of a person or a request, the 500 with its request id and without the row's values, nothing for a refused request, a failed job with its name, a listener fault as `live`, a network that never answers delays no answer and no caller, the stop within the limit, the exit after an uncaught exception within the limit), `deploy/render.test.ts` (success, the five failing statuses, the poll limit, a refusal and a non-deploy answer, the key never printed), `deploy/smoke.test.ts` (every check against the test app with web files, the failures named, nothing answering), `render-blueprint.test.ts`; web `reporting.test.ts` (the allow-list, the page without query and hash, the frames, nothing of a person or a browser, `pageOf`, the root options). Full run here: lint, typecheck, `pnpm test` (API 61 files, 1249 tests; web 22 files, 348 tests; shared 65). `apps/web/e2e/` unchanged, so the browser tests were left to CI.

Reviewed by the spec reviewer (no new route: no permission review) and by the owner's reviewer at the code review (`[review] changes needed`, nine items, all applied: the Blueprint test walks the lines by index and covers `VITE_SENTRY_DSN`; `server.sql` asks the passwords with psql's `\password` and the guide uses the console role's address without its password; `WEB_FILES` is checked at start (`checkWebFiles`: no `index.html`, no start), so a broken web build never takes traffic; `waitForDeploy` judges the last look too; `rootOptions` prints the fault beside the report; `immutable` is decided from the resolved file, the API prefix is matched without case, files go through `pipeline`; the deploy job passes its values through `env`; the Blueprint's Auto-Sync is turned off after creation; a download the browser abandons mid-transfer is neither logged nor reported). Fixed from the spec review: `docs/deploy.md` says the first start after the Blueprint's creation fails until the migrations of step 7 (the job queue's schema is missing) and that only the build must succeed there; `shutdownTimeout: STOP_LIMIT_MS` on `Sentry.init` with the exit-path test; `shutdown.test.ts`; the comment on an appended `X-Forwarded-Proto` (Render sets the header itself; the first value is read as Express does, and a wrong claim only fails the check); `ReportingModule` last in `SHARED_MODULES`, so its shutdown hook runs after the pool's; the key of a rollback read with `read -s`; `\prompt` echoes, so the terminal is cleared.

Left out, with the task that brings it:

- Production, its Neon project, its GitHub environment with the owner's approval (releases outside lesson hours), the go-live checklist: 10.4.
- Grafana Cloud, UptimeRobot, alerts to Telegram, the sign-in-and-save check, the daily export to R2, the restore drill, request logging: 10.2. Sentry source maps of the web app: 10.2 (the API's stack traces already name TypeScript lines with `--enable-source-maps`).
- The mail service and `RESEND_API_KEY`: 2.3 (the owner creates the Resend account now, EU region, no domain). The R2 token: the first task that stores a file (the bucket `sodiq-test-files` is created now).
- The invented data of the test environment (`13`, "a copy of real structure with invented data"): the owner names the task.
- The solver service on Render: 5.x. The application version on every request: 8.3a.

Open, for the owner:

- The one-time setup of `docs/deploy.md` (Neon, Sentry, Render, R2, GitHub, Resend, the DNS record) must be done before the first merge after this one proves the pipeline; the task's "done when" is met at that first green `deploy-test` run. Render's build image (pnpm pick-up), Neon's right to create `btree_gist`, and the custom domain are the three things only that run can prove; a failure there is a small follow-up on `render.yaml` or the guide.
- The `/spec-change` of `13` (Web app row, Hosting bullet, the cost lines: no static site; Neon Launch for the test environment; a test worker).
- Render's `X-Forwarded-Proto` is assumed to be set by Render itself (one value). If Render appended to a client's value, the first value would be the client's claim; the check would still only fail, never pass wrongly.

The next sessions must know:

- A server variable goes into `config.ts`, `.env.example`, `apps/api/turbo.json` (and `apps/web/turbo.json` for a build-time `VITE_*`), `render.yaml` and, if it is a secret, `docs/deploy.md`; `ci.yml` only for the deploy job's secrets.
- `createTestApp({ config: { trustProxy, webFiles } })` overrides the configuration of a test app. The web files are served before every API middleware; a test of a page path needs `webFiles` set.
- A fault that is logged is also reported: call `reportFault(error, { requestId | job | part })` beside the log line; nothing else calls Sentry. A report holds only what `reportedEvent` keeps; a new tag needs the allow-list and its test. Tests that need reports start them with `startReporting(config, { transport, processHandlers: false })`; closing a test app stops them (`ReportingModule`).
- `ownOriginOf(request, trustProxy)` is the one reading of the own origin; nothing else reads `request.protocol` or `socket.encrypted`.
- The deploy commands are `node apps/api/dist/deploy/cli.js deploy|smoke`; `pnpm db:migrate` builds them. The smoke test's checks are the list in `smoke.ts`; a new public behaviour worth proving after a deploy is one more entry there and in `smoke.test.ts`.
- The worker on Render starts with `node --enable-source-maps apps/api/dist/worker.js` (the Blueprint), not through pnpm.

The next task is 1.1.

## 8 October 2026: task 0.9 Notifications to staff in the app

Plan approved by the owner on pull request #32 (`[review] approved`, with the answers to the ten questions). Answer 10: the owner's `/spec-change` adds reading and marking his own notifications to the Principal's own-account changes in a pull request of its own, which merges before this one; at the end of this task it was not on `main` yet. The decisions are in `docs/decisions.md`, 8 October 2026.

Built:

- `packages/shared/src/notifications.ts`: `NOTIFICATION_KINDS` (the registry of kinds with the schema of their data; `sample.message` only), the kind format, `notificationSchema`, `notificationListSchema`, `notificationParamsSchema`, `NOTIFICATION_LIST_LIMIT` (50), the socket path `/api/socket`, the names of the messages (`notification.state`, `.new`, `.read`, `.read_all`, `session.ended`) and their schemas.
- `db/migrations/0013_notifications.sql`: `notifications` (school-wide with a `branch_id` label, in both lists of `catalog.test.ts`), with the kind format check, `read_at >= created_at`, the three indexes, `select, insert` and `update (read_at)`. Types regenerated.
- API (`modules/notifications/`): `Notifications.send` (the helper later tasks call), `list`, `markRead`, `markAllRead`; the job `notifications.deliver` (`deliver.job.ts`, the first entry of `JOB_DEFINITIONS`; its handler issues NOTIFY in chunks of 100 ids); `live/live-payload.ts` (the channel `sodiq_notifications`, the payload schema, `notifyLive`); `live/socket-server.ts` (`LiveSockets`: the Socket.IO server, the handshake, the state at connection, `tell` with the session check before every push); `live/listener.ts` (`LiveListener`: the `pg` client that listens and pushes); the three routes `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all` (`@AnySignedIn()`). `Sessions.peek` (by token or by session ids; refuses what `resolve` refuses, writes nothing) and `owedStepOf`; `fromOwnSite` of `same-site.ts` shared with the handshake; `readSessionToken` takes any request with a `Cookie` header. `main.ts` attaches the sockets and starts the listener; `createTestApp` attaches the sockets and takes `jobsPollingIntervalSeconds`. Dependencies: `socket.io` (API), `socket.io-client` (web; devDependency of the API). OpenAPI and the web client regenerated.
- Web (`features/notifications/`): `notifications-api.ts` (the query and the cache changes), `live.ts` (`connectWithSocketIo`, `liveFollower`, kept by `createShell`, which takes a `LiveConnector`), `notifications-button.tsx` (the bell with the badge and the dialog); the Vite proxy forwards WebSockets. Texts `notifications.*` with `kinds.unknown` and `kinds.sample.message` in uz, ru, en.
- Browser tests: the API of the tests also runs the worker (`testing/e2e/server.ts`), the command `testing/e2e/notify.ts`, the seeded account `notifications`, `e2e/notifications.spec.ts` (a notification sent before sign-in, one arriving live, "Mark all as read", one marked by a click).
- Tests: shared `notifications.test.ts`; API `notifications.database.test.ts` (checks, keys, rights), `notifications.test.ts` (the helper, the rollback, the refusals, the chunked NOTIFY with 250 accounts, the second delivery, the list with the branch name and the limit, the read marks, 401 and the owed steps, no audit entry), `live.test.ts` (the state, no use of the session, the refusals of the handshake, the push to the right person and nobody else, the read marks across tabs, the state at a reconnection, the ended session told and closed, no action on a client message); `route-permissions`, `public-routes`, `catalog`, `openapi`, `worker.test.ts` (the job list beside the sample job) updated. Web `notifications.test.tsx` (15), `live.test.ts` (15), `locales.test.ts` (a text for every kind). Full run here: lint, typecheck, `pnpm test` (API 54 files, 1185 tests; web 21 files, 337 tests; shared 65), and `pnpm test:e2e` (13 browser tests, the new one included) since `apps/web/e2e/` changed.

Reviewed by the spec reviewer and the permission reviewer (the routes: ready). Fixed from the reviews: a fault while the session is read during a handshake refuses with `internal_error` instead of hanging and ending the process; after such a refusal, or a close by the server without `session.ended`, the tab opens the connection again after a wait that doubles from 5 s to 60 s (socket.io-client does not try again by itself after a refused handshake); the three owed steps are tried on every route; a locked account is tried with its session row left open; a session that newly owes a step at a push is told the step and closed; the data of a kind fills the `{{names}}` only (`replace`); the listener reads the rows once with their account; a test compared an audit count with itself.

Left out, with the task that brings it:

- Notification settings: the first task that adds a kind that may be turned off (a section of the account page of 0.8d and the rule which kinds are required); Release 2 adds the channels (owner's answer 6).
- The real kinds (timetable change, substitution, lock, unlock request, plan window, mark correction, forced delete): each with the task that raises the event, which adds the kind, its data schema and its three texts, and computes the recipients.
- A link from a notification to its record: with the first kind that has a page to open.
- A page `/notifications` with paging: a small follow-up when the owner asks (answer 9). Retention: nothing is removed (answer 8).
- SMS, Telegram, night hours, parents and students, announcements: Release 2.
- Long polling as a second transport: the owner may ask for it with sticky sessions in 0.10.

Open, for the owner:

- The spec change of answer 10 (the Principal reads and marks his own notifications) merges before this pull request; until then the three routes are ahead of the spec for the Principal.
- The Uzbek and Russian wording of `notifications.*` was not reviewed by anybody.
- Whether the school's browsers send `Sec-Fetch-Site` on a WebSocket upgrade was not checked by a person; the browser test's Chromium connects through the Vite proxy, and without the header the handshake falls back to the `Origin` rule, which browsers always send on a WebSocket upgrade, so both paths admit the own site.
- A tab whose connection the server closed without `session.ended`, or refused for a reason that is not about the session, tries again after 5 s, 10 s, … 60 s; the listener of the API reconnects after a second when its database connection drops. Neither is tested against a real outage.

The next sessions must know:

- To notify: `notifications.send(transaction, { kind, data, branchId, accountIds })` in the transaction of the change (`.claude/rules/api.md`). A new kind: `NOTIFICATION_KINDS` plus `notifications.kinds.<kind>` in the three locale files (the key path follows the dots of the kind); `locales.test.ts` fails otherwise.
- `createTestApp` attaches the sockets; a test of pushes starts `app.get(JobRunner).start()` (with `jobsPollingIntervalSeconds`) and `app.get(LiveListener).start(database.appUrl)`, as `live.test.ts`. A test that overrides `JOB_DEFINITIONS_LIST` must keep `JOB_DEFINITIONS` in the list: `NotificationsModule` names its handler at start.
- In the web tests `renderApp(path, language, theme, live)` takes a `LiveConnector`; without one no connection is opened. The bell is hidden from role queries while a dialog is open (`hidden: true`).
- The web app does not import zod: a schema of `packages/shared` is used through its `safeParse` (`MessageSchema` in `live.ts`).
- `pnpm test:e2e` builds `dist-e2e` with `notify.js`; the browser-test API runs the worker too, so a browser test may send a notification with the command.
- For 0.10: the listener's `LISTEN` needs a direct connection to the database; a pooler in transaction mode (Neon's `-pooler` host) does not carry it, so the listener gets the direct address (`LiveListener.start(connectionString)`) or a `DATABASE_URL` of its own. And `ownOriginOf` in `socket-server.ts` reads `socket.encrypted`, as the Express middleware reads `request.protocol`: behind a load balancer that ends TLS, a browser's `Origin: https://…` matches neither until `trust proxy` is set, so 0.10 sets it for both at once.

The next task is 0.10.

## 7 October 2026: task 0.8d Own account page

Plan approved by the owner on pull request #30 (`[review] approved`, with the answer to the plan's question: a language chosen in the tab before sign-in was complete is saved to the account at the first complete answer).

Built:

- `packages/shared`: `language.ts` (`LANGUAGES`, `Language`, `DEFAULT_LANGUAGE`, `languageSchema`, `isLanguage`, moved from the web, which re-exports them); `sessionResponseSchema.language`; `setLanguageSchema`.
- `db/migrations/0012_account_language.sql`: `accounts.language` (`not null default 'uz'`, `accounts_language_check`), `grant update (language)`. Types regenerated.
- API (`auth`): `PUT /api/auth/language` (`@AnySignedIn()`, refused while a step is owed; `Sessions.setLanguage` writes the change and `account.language_changed` under a lock of the account row, nothing for the same language); `ActiveSession.language` and `language` in every session answer; `Accounts.create` writes `uz`. `POST /api/auth/sign-out-everywhere` keeps the asking session, ends its trust (`auth.trust_ended`, reason `sign_out_everywhere`, cookie without `Expires`), checks after the lock that its own session is still open, and writes its entry at every call. `Sessions.endTrust` is shared with the password change. OpenAPI and the web client regenerated.
- Web: the account's language follows the session answers (`features/auth/account-language.ts`, called from `createShell(i18n, history?)`); the mark of a choice before sign-in (`language-mark.ts`, `sodiq.languageChosen` per tab); `LanguageChooser` takes `onChange`; the layout's chooser and the account page's field save to the account (`useAccountLanguage`). Routes `/account` and `/account/password` inside the layout; `/password` is the forced change and redirects a complete session. `PasswordPage` has two frames. The menu entry every role has is "Account"; the top-bar account menu has Account, Change password, Sign out; `COMMON_PAGES` has both pages. The account page (`features/auth/account-page.tsx`, `account/*`): language, password link, the sessions table with "Sign out everywhere" (asks, naming the count of other sessions and the end of this device's trust), the trusted devices with Remove (asks; the current device leads to the sign-in page), the second step (on through the stages of `SecondStepSetUp`, taken out of `SetUpPage`; off with a code; required: no button). The trust note closes for good once the device is trusted. Texts `account.*` in uz, ru, en.
- Tests: API `language.test.ts` (default, stored and said at sign-in and before the code, audit entry, no entry for the same language, validation, the three owed steps refused, 401, a lock or an end of the session after the guard), `accounts.database.test.ts` (default, the list equals `LANGUAGES`, refusals, the updatable columns), the "sign out everywhere" tests of `idle-sessions`, `trusted-devices` and `session-life` changed to the new rule (the asking session stays, its trust ends, the idle limit afterwards, the race after the guard, the entry at every call), `route-permissions` and the OpenAPI snapshot. Web `account-page.test.tsx` (19), `account-language.test.tsx` (10), the menu, search, shell and password tests updated. Browser `e2e/account.spec.ts` with the accounts `account` (three browsers: trust, the language across browsers, a device removed, sign out everywhere) and `accountSecondStep` (on and off from the page); `shell-tools.spec.ts` follows the search to `/account/password`.

Reviewed by the spec reviewer and the permission reviewer (the route: ready). Fixed from the reviews: `setLanguage` checks after its lock that the account is not locked and the session still open (as the password change does), with two tests; the mark of a choice before sign-in survives a reload of the sign-in page and goes only when a session ends; `intro` of `SecondStepSetUp` is a text property the lint rule sees; the question of "sign out everywhere" counts from a fresh list; the tests of the wait on "Turn off" and of the error states of the devices and the second step; Uzbek quotation marks and two wordings.

Left out, with the task that brings it:

- Notification settings (0.9), photo, phone, email and name (2.x), the own sign-in history on the page (2.6), the theme on the account (owner: stays in the browser), a sign-out button per session (owner).
- A readable device name from the `User-Agent` text (a parsing library; ask the owner if wanted).

Open, for the owner:

- The Uzbek and Russian wording of `account.*` was not reviewed by anybody.
- Whether `Intl.DateTimeFormat('uz')` shows Latin script in the school's browsers (ICU's default for `uz` is Latin; the tests do not pin it).

The next sessions must know:

- `createShell(i18n, history?)`: the language of the tab is passed in; `renderApp(path, language)` of the tests builds both, and `sessionOf()` answers the language of the last `renderApp`. A test of the language switch gives `language` to `sessionOf` itself.
- A session answer with a language other than the tab's switches the tab only once no step is owed; a tab that used the chooser before sign-in saves that language to the account at the first complete answer (`language-mark.ts`). `PUT /api/auth/language` is refused while a step is owed.
- "Sign out everywhere" keeps the asking session: a test that needs every session of an account gone must also sign the asking one out.
- The pages of the account are in `features/auth/account/`; a new section is an `AccountSection` with its own heading. The set-up stages are `SecondStepSetUp` with a `stage` render prop for the frame.
- The password change by choice is at `/account/password`; `/password` redirects a complete session there. `STEP_PATH.password` is still `/password`.
- Seeded browser-test accounts: `account` and `accountSecondStep` (`apps/api/src/testing/e2e/seed.ts`, `apps/web/e2e/accounts.ts`).

The next task is 0.9.

## 7 October 2026: task 0.8c Web shell: menus and home pages per role

Plan approved by the owner on pull request #27 (two `[review] approved` comments: the answers to seven questions and the menu table).

Built:

- `packages/shared`: `menu.ts` (`MENU`: the approved menu per role, at most 10 items; `visibleMenu`; `HOME_KIND` from `08`), and `assignments` and `branches` in `sessionResponseSchema`.
- API: `branchChoices` (`access/current-assignments.ts`), `ActiveSession.branches`, and `answerOf` listing assignments and branches, empty while a step is owed. OpenAPI and the generated web client regenerated. No new route.
- Web (`apps/web/src/features/access/`): `resolveView` (pure), `ViewStore` (per tab, `sessionStorage`), `useView`, the left menu and the phone menu (shared dialog), `RoleSwitcher`, `BranchSwitcher`, the home page of each kind, `menu-pages.ts` (the built pages: Home only). The top bar and layout use them; `X-Branch-Id` goes with every call; `PAGE_INDEX` became `COMMON_PAGES` plus the menu pages; sign-out and an ended session clear the choice. Texts `roles.*`, `menu.*`, `switcher.*`, `home.<kind>` in uz, ru, en.
- Tests: shared `menu.test.ts`; API `session-choices.test.ts` (11 tests: 401, none/one/several, order, ended and future, other accounts, school-wide roles, mixed accounts, owed password change, owed second step, set-up owed), the exact-answer tests of sign-in, reset and second step updated for the two new fields; web `view.test.ts`, `access.test.tsx` (15 roles with the whole table built, switchers, stale stored choice, sign-out, ended session, phone menu), the contrast pair of the menu links; browser test `e2e/access.spec.ts` with the seeded account `switchers` (Tutor and Teacher, two branches). Full run: lint, typecheck, `pnpm test` and the 10 browser tests pass here.
- Reviewed by the spec reviewer and the permission reviewer (route: ready). From the owner's reviewer (`changes needed`): the choice is also cleared when the session is read as ended and at the next sign-in (with tests); the branches are read where an answer is made, not on every request; `home.branch_summary` says "by grade" in uz and ru (sinf raqamlari, параллелям); the roles are sorted by the table of `02` on the web side too; the notes above.

Left out, with the task that brings it:

- Menu items other than Home: each task adds its page to `BUILT_PAGES`; the table is complete. The Head Tutor's Timetable item awaits the owner's `/spec-change`.
- Data on the home pages: each later task. Year and quarter in the top bar: school setup. The account page: 0.8d.
- A branch label for an account with one branch: `12`, Context, says the branch in use is always shown in the top bar, but the switcher appears only with two or more branches (as the plan said), so a one-branch account sees no branch anywhere. The owner's call for a later task (the school setup may show it with the year and quarter).

Open, for the owner:

- Uzbek and Russian wording of `roles.*`, `menu.*`, `switcher.*` and `home.*` was not reviewed by anybody (role names are my translations).
- A stored role or branch that the account does not hold is ignored but not erased, so it counts again if the account gets it back within the tab. Display only; erase it if you prefer.

The next sessions must know:

- `X-Branch-Id` is a module variable (`api/branch-in-use.ts`) set in a layout effect of `AppLayout`. Two consequences for the first branch-bound page: a route `loader` or `beforeLoad` runs before the layout mounts, so a branch-bound call made there goes without the header and is refused (make the call in a component, or change the client to read the branch from the store at request time); and the branch is in no query key, so a branch switch leaves the cached data on screen until it is fetched again (put the branch in the query keys of such pages).
- The role and the branch of the tab are cleared at sign-out, when the session is read as ended (`readSession` gives `null`), when a call is refused as `not_signed_in`, and when somebody signs in after that (`createShell` watches the session in the query cache).
- The branches of the session answer are read by `Sessions.answerOf` where an answer is made (sign-in, code, `GET /api/auth/session`), not with every request.
- A new page of the menu: add it to `BUILT_PAGES` (`menu-pages.ts`) and the route; when the task adds the permission area with the same name as the item (`setup`, `people`, `classes`, `timetable`, `journal`, `results`, `plans`, `requests`), the menu follows the table. If the area has another name, change `visibleMenu` or the item name in that task.
- Tests that need roles: `sessionOf({ assignments, branches })`, `NORTH` and `SOUTH` of `testing/render-app.tsx`; the default session holds Teacher in North.
- Browser tests in the cloud environment: the symlink trick of the 0.8b-3 entry works with the chromium directory `chrome-linux64` and the headless shell `chrome-headless-shell-linux64` built from the 1194 files (`headless_shell` linked as `chrome-headless-shell`).

The next task is 0.8d.

## 6 October 2026: task 0.8b-3 Web shell: shell tools

Decided at the plan: the Principal may send a feedback report (the owner changed the spec on 6 October, pull request #26: edge cases, "Who can act", and `docs/spec-changes.md`); "at most 20 reports a day" is the last 24 hours; the feedback dialog has a Send button of its own and is not a record form.

Built:

- Feedback reports: `db/migrations/0011_feedback_reports.sql` (school-wide, insert-only for the application, checks on the roles, the page and the text), the module `apps/api/src/modules/feedback/` with `POST /api/feedback` (`@AnySignedIn()`; the roles of the session each once in the order of `ROLES`, the page without the query, the trimmed text, the moment of the injected clock and the request id; at most 20 in the last 24 hours per account under a lock on the account row, the 21st `429 too_many_attempts` with `Retry-After` rounded up; no audit entry), `feedbackReportSchema` and its constants in `packages/shared/src/feedback.ts`. The dialog in the top bar (`apps/web/src/features/feedback/feedback-button.tsx`) on `useRecordForm` and the new `TextAreaField`; a text typed and not sent is kept while the dialog is closed; after a send the form is new and a status sign says so.
- The Ctrl+K search over the pages of the app (`apps/web/src/app/page-index.ts`, `apps/web/src/components/search/command-search.tsx`): Ctrl+K, Cmd+K and a button in the top bar open it; a combobox over a listbox, matched like the lists (`searchWords` of `list-state.ts` is exported now); the arrows, Enter and Escape; Escape leaves an open side panel open.
- The theme (`apps/web/src/theme/theme.ts`, `apps/web/src/components/theme-switch.tsx`): light, dark or as the device, as the device by default, kept in the browser under `sodiq.theme`, applied before the first render (`startTheme` in `main.tsx`; `App` takes the store); the switch beside the language chooser in the layout and on the pages before sign-in; `color-scheme` in `index.css`.
- The contrast review: `apps/web/src/theme/contrast.ts` and `apps/web/tooling/contrast.test.ts` check every text and control pair the components draw, with the alpha of the class list, to WCAG 2.1 AA in both themes. Changed to pass: light `--muted-foreground` 0.556 to 0.54, `--input` 0.922 to 0.65, `--ring` and `--sidebar-ring` 0.708 to 0.556, `--destructive` 0.577 to 0.53; dark `--destructive` 0.704/0.191 to 0.8/0.17, `--muted-foreground` 0.708 to 0.74; `alert.tsx` draws the destructive description at full strength; `button.tsx` hovers the default button at 90% instead of 80%, keeps the dark destructive tint at 10% with a border on hover, and leaves the focus border of every variant to the shared `border-ring`. The look was looked at in the environment's Chromium in both themes, at laptop and phone width (screenshots of the sign-in page, the home page, the sample list with its panel, the confirmation, the search and the feedback dialog).
- shadcn `dialog` and `textarea` (`apps/web/src/components/ui/`) written by hand after `alert-dialog.tsx` and `input.tsx`: the registry is not reachable from the cloud environment.
- Texts `theme.*`, `search.*`, `feedback.*` in the three languages.
- Tests: API `feedback.test.ts` (the stored row, the roles of the session, the refusals of the schema, the limit with the clock, two sends at once, the owed steps, no audit entry) and `feedback.database.test.ts` (the constraints and the rights); the route in `ROUTE_ACCESS`, the table in `catalog.test.ts`, the module and the OpenAPI path. Web `theme.test.tsx`, `command-search.test.tsx`, `feedback.test.tsx`, `tooling/contrast.test.ts`. The browser test `e2e/shell-tools.spec.ts` with the account `shellTools` (the theme before and after sign-in, Ctrl+K and Enter, the search button at phone width, a report sent); the browser tests name the language chooser (`languageChooser` in `e2e/steps.ts`), which is no longer the only select.
- Reviewed by the spec reviewer and the permission reviewer (the route: ready). Fixed from the reviews: the hover of the default button (3.91:1 in the light theme) and the focus border of the destructive button (a red border at 40%, 1.49:1) were not in the contrast test and failed AA; both are checked now and pass (hover at 90%, the shared `border-ring`), with the hovers of the other variants and `--sidebar-ring`; Ctrl+K also answers to the K key of a Cyrillic layout (`event.code`); the search dialog has a Close button for touch; the text of the limit has plural forms; a body that names another account is ignored (test); the decisions table was repaired (a replacement pattern of a script had copied the file's header into a row).

Left out, with the task that brings it:

- Search over students, staff, classes and groups: each with the task that builds the records (2.x, 3.x), with the rights of the role.
- The page index by the menu of the role: 0.8c. Every signed-in account may send a report, so the feedback button needs no hiding.
- A screen for the feedback reports: none in the plan; the owner reads the table (`select * from feedback_reports order by created_at`).
- An audit entry (owner), the application version on the report (8.3a), the UI language and the browser on the report (not asked for).
- Brand colour and logo: a small task when the owner provides them. The theme on the account: 0.8d decides the language on the account and may take the theme with it.

Decided by the owner at the plan (`[review] approved` of pull request #25): see `docs/decisions.md`, 6 October 2026.

Open, for the owner:

- The Uzbek and Russian wording of `theme.*`, `search.*` and `feedback.*` was not reviewed by anybody yet.
- The page Change password (`/password`) stands outside the layout: a signed-in person who opens it has no feedback button and no search there, while `14` puts the button on every page; the owner's "inside the layout only" was decided against the sign-in pages. Decide whether that page counts, or 0.8d moves it inside the layout.
- The light theme looks different: the border of every text field and the focus border are darker (3.2:1 and 4.7:1 where they were 1.3:1 and 2.6:1), the destructive red is deeper, muted text a little darker. The dark destructive button hovers with a border, not a stronger tint. All of it follows from WCAG 2.1 AA; say if the brand colours should settle any of it differently.

Not done from the review:

- The lock query of the limit does not check that the row of the account was found: accounts are never deleted, and the foreign key would answer with a fault. The comment of migration 0011 says the roles are written "each once": the application does that (`rolesOfReport`); the constraint checks the names, not the count, and the comment is not changed because migrations are checksummed and this one is applied here (`docs/decisions.md` says it). The permission reviewer's remark: when 0.8c brings the role switcher, the owner may want the displayed role on a report as well as the roles of the session.

The next sessions must know:

- A new page: add it to `PAGE_INDEX` (`apps/web/src/app/page-index.ts`) with the key of its title; 0.8c filters the index by the menu of the role.
- A new dialog: the shadcn `Dialog` (`components/ui/dialog.tsx`) has no close cross; name a Cancel or Close button with a translated text (`DialogClose`). Escape in a dialog does not close a side panel behind it (Base UI marks the key as handled).
- A new token or a component that draws text on a tint: add its pair to `tooling/contrast.test.ts`; the test names the ratio that fails.
- The theme: `useTheme()` and `ThemeSwitch`; `renderApp(path, language, new ThemeStore())` in a test, `fakeDevice()` of `theme.test.tsx` for the device's preference (jsdom has no `matchMedia`).
- A one-shot dialog with a form: `useRecordForm` without `RecordForm`, as `feedback-button.tsx`; keep the draft in the parent and remount the form with a `key` after a send.
- Browser tests in the cloud environment: Playwright 1.63 looks for the browser build 1243 and the environment has 1194. A directory with the 1243 names linked to the installed binaries, given as `PLAYWRIGHT_BROWSERS_PATH`, runs them: see the report of pull request #25. CI installs its own Chromium.
- A web test may take 15 s (`testTimeout` in `apps/web/vite.config.ts`): the first test of a file pays the cold start of its worker, and on a CI runner the first test of the sample list ran to 5.26 s. The 2 workers stay.
- The full run in the cloud environment: API tests 49 files, 1097 tests; web tests 15 files, 242 tests; shared 47; `pnpm test` about 1m20s with the two caches warm; browser tests 9, about 45 s.

The next task is 0.8c.

## 6 October 2026: the working loop (tooling, no task)

Changed: `/next-task` now brings `main` up to date itself, has the `spec-reviewer` check the plan, opens a draft pull request with the plan and stops for a `[review]` comment; `/finish-task` may be run by the session itself, pushes without asking, marks the pull request ready and posts the report with hand-test steps; a new `/review-pr` skill holds the reviewer's checklist and posts `[review]` verdicts. `pnpm sync` for the laptop. `scripts/cloud-setup.sh` and `scripts/cloud-session-start.sh` prepare a Claude Code cloud environment (Node 24, PostgreSQL 18 in a container, public `.env`). The standing decisions are a section at the top of `docs/decisions.md`; the loop, the cloud environment, the review routine and auto-fix are described in `docs/cloud-loop.md`. `feedback` is a module name in `CLAUDE.md`.

Next session must know: `.claude/settings.json` still has to be changed by hand on the laptop (`docs/cloud-loop.md`, setup step 1) before the hook and the new `gh` commands work without prompts; until the review routine exists, the owner's reviewer posts the `[review]` comments. Next task: 0.8b-3 Shell tools, as the trial in the cloud (setup step 3).

## 5 October 2026: task 0.8b-2 Web shell: forms

Split by the owner at the plan: 0.8b-2 is the form pattern, the confirmation dialog, the leave warning, the unsent-changes sign and the sample form; the new task 0.8b-3 has Ctrl+K, the feedback button with its table and route, the theme switch and the contrast review. Where an older entry below names 0.8b-2 for one of those four, read 0.8b-3.

Built:

- The record form (`apps/web/src/components/form/`): `useRecordForm` (schema of `packages/shared`, the typed texts, `read`, `save`) and `RecordForm` (the fields, the refusal of a save, the Save button, the sign "Saved"). A field says what to fix once it was typed into, every field after Save; Save puts the focus into the first wrong field. The texts for the kinds of issue are `form.*`; `wholeNumber` reads a number field.
- Fields (`components/field.tsx`): `Field` as before, `NumberField`, `SelectField`; the message of a field is in a live region.
- The confirmation dialog (`components/confirm-dialog.tsx`): `ConfirmProvider` in `App`, `useConfirm()`; the first 10 names and "and N more". shadcn component added: `alert-dialog`. A bulk action of a list asks when it has `confirm`.
- Unsaved changes (`components/unsent/unsent-changes.tsx`): the store of the tab, `UnsentGuard` and `UnsentBanner` in the layout, `useLeave()`. The list asks before another record is opened or the panel is closed; sign-out asks; the browser asks at reload and tab close.
- The sample: the side panel of `/dev/patterns` is a form of the row (`features/sample/sample-form.tsx`, schema `sampleRecordSchema` in `packages/shared/src/sample.ts`); `?demo=save-fails` refuses the save; "Archive" asks first.
- Tests: `record-form.test.tsx` (a save on its way, the question asked once, a refused save, Uzbek messages), `sample-form.test.tsx` (the whole app: fields, Save, the sign, leaving, sign-out, the confirmation of a bulk action), `form-messages.test.ts`, and the browser test `e2e/forms.spec.ts` with the account `forms` (keyboard entry, the Back button, the question of the browser).
- Reviewed by the spec reviewer. No route was added or changed, so no permission review. Fixed from the review: "Saved." stood beside text typed while the save was on its way; the question about leaving said "will be lost" while a save landed anyway (it now waits for the answer); saving a changed name threw the focus to the heading of the panel; the focus after "Stay" at sign-out; one question for the tab; a refused save stayed "failed" after the old values were typed back; an open question could outlive its page; field messages were not read out while typing; the Russian archive question; missing tests added.

Left out, with the task that brings it:

- Ctrl+K, the feedback button, the theme switch, the contrast review, a text-area field: 0.8b-3.
- Undo: with the first action that offers it (decided by the owner).
- Other kinds of field (date, checkbox, a choice with search): with the first form that needs them.

Decided by the owner at the plan:

- A record with typed changes: another row, closing the panel and Escape ask; a search, a filter or an order behind it does not.
- When the session ends while something is typed, the text is lost without a question. The sign-in box over the page of 8.3c may later serve record forms too.
- For 0.8b-3: the feedback code is a new module `feedback` (the owner adds the name to `CLAUDE.md`); at most 20 reports a day per account, refused with `too_many_attempts`; no audit entry; the owner reads the table until a screen exists; the button inside the layout only; the page is the path without the query; the theme is light, dark or as the device, "as the device" by default; contrast to WCAG 2.1 AA.

Open, for the owner:

- The Uzbek and Russian wording of the new texts (`form.*`, `confirm.*`, `unsent.*`, the additions to `sample.*`) was not reviewed by anybody yet.
- `.claude/rules/web.md` gained two lines (forms; confirmations and `useLeave`).
- The web tests run at most 2 files at once (`apps/web/vite.config.ts`); they take about 115 s inside `pnpm test`. The first test of the sample list is the one that ran past 5 seconds under load; it draws 100 rows in jsdom and takes 2 s alone.

Not done from the review:

- If the open row leaves the list while its form has typed changes (archived by somebody else, a reload of the rows), the panel shows "record not in the list" and the text is gone without a question. Not reachable in the sample; settle it with the first real list that edits in the panel (2.2).
- When sign-out fails after "Leave without saving", the person is still on the page and the typed text is gone; they had agreed to lose it.
- A field message that appears moves the fields below it. `12` says "never jumps" of loading; left as it is.
- The button of the unsaved-changes sign is named by its state ("Changes not saved"), not by what it does.
- A number of 16 digits or more gets the message "enter a whole number".
- Not looked at in a real browser by a person: the dialog and the form in the dark theme, the top bar with the sign at phone width. 0.8b-3 reviews the look.

The next sessions must know:

- A new form: `const form = useRecordForm({ schema, initial, read, save })`, then `<RecordForm form={form} label={name of the record}>` with `<Field label={...} {...form.bind('field')} />`. `initial` is texts; `read` turns them into what the schema checks (`wholeNumber(text)` for a number, `?? null` for an empty one). `save` throws the refusal (`answerOf`). A form for another record gets `key={id}`. Copy `sample-form.tsx`.
- The web app does not import `zod`: a schema comes from `packages/shared`, and `FormSchema` in `form-messages.ts` is what the form reads of it. A kind of issue without a text of its own gets `form.invalid`; a feature gives its own with `message`.
- Asking before an action: `if (await confirm({ title, text, names, action })) ...`. Whatever takes a form away without a change of page: `const { unsent, leave } = useLeave()`, then `if (await leave()) ...`. A navigation that must not ask passes `ignoreBlocker: true`.
- `SidePanel` needs `recordKey`. The top bar has a `role="status"` of its own: a test looks for the status of a page inside `main`, and for the top bar's in the first `header`.
- The history of the unit tests does not ask at Back and has no `beforeunload`: such a rule is tested in `e2e/`.
- A test of a save on its way: `heldSave()` in `record-form.test.tsx`.
- Page tests are faster on a narrowed list (`?q=abdullayev` draws 20 rows).
- 8.3c: the journal queue joins the store with entries of its own (`useUnsentEntry`: `label`, `state`, `discard`, `focus`, `settled`); "leave" calls `discard`, which a queue that must survive must not treat as "delete".
- The full run: API tests 47 files, 1056 tests, about 5m15s; web tests 11 files, 196 tests; browser tests 8, about 1m20s.

The next task is 0.8b-3.

## 5 October 2026: task 0.8b-1 Web shell: lists and page states

Split by the owner at the plan: 0.8b-1 is the table, the list pattern and the page states; 0.8b-2 is the form pattern, the confirmation dialog, Ctrl+K, the feedback button with its table and route, the unsent-changes banner, the theme switch and the review of the look. Where an older entry below names 0.8b, read the one of the two that has the piece.

Built:

- The list pattern (`apps/web/src/components/list/`): `ListPage` with search, filters, column chooser, sorting, checkboxes with bulk actions, an Export button and the side panel. The whole list is loaded; searching, sorting and filtering happen in the browser (`matchingRows` in `list-state.ts`). The state of a list (`ListSearch`: search, order, filters, open record) lives in the address.
- `DataTable` and its loading outline (`data-table.tsx`), `SidePanel`, `PageHeader` with breadcrumbs, `EmptyState`, `LoadingOutline`, `ErrorState` (`components/states.tsx`). `FailureAlert` moved from `features/auth` to `components/failure-alert.tsx`; the error page uses `ErrorState`.
- The sample list `/dev/patterns` (`apps/web/src/features/sample/`), with invented rows that live in the page; `?demo=empty`, `loading`, `error`, `many` show the states. The address answers "page not found" in the built app, and the rows are not in the built bundle (checked once by hand: `pnpm --filter @sodiq/web build`, then a search for a sample name in `dist`).
- Texts `list.*`, `sample.*` and `layout.breadcrumbs` in the three languages. shadcn components added: `table`, `skeleton`.
- Tests: `list-state.test.ts` (search, filters, order, the address, hidden columns), `list-page.test.tsx` (rows that change under the list, what export and a bulk action are handed, a failed load), `sample-list.test.tsx` (the whole app at `/dev/patterns`), and the browser test `e2e/patterns.spec.ts` with an account of its own (`patterns`). The steps of sign-in shared by the browser tests moved to `e2e/steps.ts`.
- Reviewed by the spec reviewer. No route was added or changed, so no permission review. Fixed from the review: the panel laid over the page on a narrow screen left the hidden list in the Tab order (now the record takes the place of the list, and the top bar stays); buttons that removed themselves dropped the keyboard focus; the page jumped when rows arrived with an open record and at the first tick; the open row was marked by colour alone; two races between the search box and the address; "Show more" was not reset by a search that came back; numbers were not written in the chosen language; an error hid rows already loaded; Escape in the search box also closed the panel; the count and "nothing matches" are now read out; missing tests added and the browser test now walks the controls with the Tab key.

Left out, with the task that brings it:

- Forms, the confirmation dialog, Ctrl+K, the feedback button, the unsent-changes banner, the theme switch, the review of contrast: 0.8b-2. `components/field.tsx` is still the small field of 0.8a.
- A real export file and its route: each list, from 2.2. Server paging with the same `ListSearch`: 2.6.
- A sticky table header: the table scrolls sideways in its own box. Decide with the first long list (2.2).
- Undo: with the first action that offers it (decided by the owner).

Decided by the owner at the plan:

- Lists load a whole branch and search, sort and filter in the browser. "Tick all" means every row that matches the search and filters. Hidden columns and (0.8b-2) the theme are kept in the browser, not on the account.
- 0.8b-2: the feedback reports go to a school-wide table through a route (roles from the session, never the body); a Save button on record forms with a warning before leaving; no `cmdk`; contrast only, brand colour and logo later.

Decided by the owner at the end (the spec is silent on each; they stay as built):

- A ticked row that a new search hides stays ticked, and the bar says "N of them are not shown by the current search and filters".
- The search also finds text of a hidden column, and a list stays sorted by a column after it is hidden.
- Closing the panel adds an entry to the history, so the Back button opens it again.

Open, for the owner:

- The Uzbek and Russian wording of the new texts was not reviewed by anybody yet.

Not done from the review:

- The lint rule for hard-coded text does not see a text inside an object (`header` of a column, `label` of a filter, a bulk action or a breadcrumb, `empty.text`). Written into `docs/decisions.md` and the comment of the rule; closing it would need a rule of our own.
- The browser test puts the focus on a row and on an item of the column menu directly, and chooses a filter value directly; its comment says so. The rest is reached with the Tab key.
- Not looked at in a real browser by a person: the height of the outline rows against real rows, the touch size of the checkboxes on a tablet, what a screen reader really says. 0.8b-2 reviews the look.

The next sessions must know:

- A new list: a route with `validateSearch: listSearch`, and a page that gives `ListPage` the rows (`undefined` while loading), `columns` and `filters` (the same arrays between renders: `useMemo`), `rowId`, `rowName`, `search` and `onSearchChange` (`navigate({ to, search: next, replace: how === 'replace' })`), `empty`, and where it has them `bulkActions`, `onExport`, `panel`. One column has `opens: true`. Copy `sample-list-page.tsx`.
- `ListPage` with `rows` and `error` together keeps the rows and shows the failure above them: hand it `query.data` and `query.error` as they are.
- A text with a number in a list: `t('key', { count, n: number.format(count) })` and `{{n}}` in the three files; `count` only chooses the plural form.
- `caption` is now a text attribute of the lint rule. A text inside an object is not seen by it: take it from `t()`.
- Tests of a page with a long table read the rows from the table (`document.querySelectorAll('tbody tr')`) and the headers from `thead th`: a query by role over hundreds of rows takes seconds in jsdom and ran into the 5-second limit of a test here. The address follows a click a moment later: wait for it. The search is written into the address 0.3 seconds after the last key.
- The top bar has a chooser named "Language": a test that looks for a filter of that name looks inside `main`.
- 0.8b-2: the sample form goes onto `/dev/patterns` (the button of the page header, or the side panel). The bar of bulk actions is where the confirmation dialog is needed first ("Archive").
- 0.8c: `PageHeader` takes the breadcrumbs; the left menu is still the empty `<nav>`.
- 2.2: the Export button hands `onExport(rows, columnKeys)`; the route gets the search, the filters and the column keys (or the ids), and the server decides what the role may see.
- `prettier --write` over `apps/web/src` rewrites `schema.generated.ts`, and `tooling/api-types.test.ts` then fails: format single folders, or use `pnpm format`.
- Browser tests: in one full run the first test stopped at the sign-in page (the language chooser was not found in time), right after lint, type-check and a build had run; the next two runs passed. A cold Vite fits (it compiles a module when a browser first asks, and prepares the libraries with a reload), though the failed run itself was not taken apart. By the owner's order the global setup (`apps/web/e2e/global-setup.ts`) now opens the sign-in page once in a browser, with up to 2 minutes, before any test runs; no check was removed. One run with Vite's cache deleted (`apps/web/node_modules/.vite`) passed 7 of 7 afterwards.
- The owner decided the three open points of this task: ticked rows stay ticked when a search hides them, hidden columns are still searched and sorted by, and closing the panel adds an entry to the history. They stay as built.
- The full run: API tests 47 files, 1056 tests, about 4m45s for everything; web tests 8 files, 163 tests, about 45 s; browser tests 7, about 1 minute.

The next task is 0.8b-2.

## 5 October 2026: task 0.8a Web shell: sign-in, layout and languages

Split by the owner at the plan: 0.8a is the sign-in flow, the layout and the languages; the new task 0.8d "Own account page" (after 0.8c, before 0.9) has the session list, the trusted devices, the optional second step and the language on the account. Where an older entry below names 0.8a for one of those, read 0.8d.

Built:

- Languages (`apps/web/src/i18n`): `i18next` with one typed file per language (`locales/uz.ts`, `ru.ts`, `en.ts`; Uzbek in Latin script). A key missing in one language fails the type-check and the build of the web app; `translationProblems` (`check.ts`, run by `locales.test.ts`) also checks empty texts, `{{names}}`, plural forms and a text for every error code. A lint rule refuses text written into a component. The choice is kept in the browser; a first visit takes the browser language if it is one of the three, else Uzbek. `<html lang>` and the title follow.
- API calls (`apps/web/src/api`): `answerOf(api.POST(...))` gives the body or throws `ApiFailure(code, retryAfterSeconds)`; `failureText(t, error)` is what a person reads. Every error code of `packages/shared` has a text in the three languages, `unsupported_media_type`, `permission_denied`, `own_request` and `account_locked` included.
- Router and session (`apps/web/src/app`, `features/auth/session.ts`): TanStack Router with routes in code, TanStack Query for the session. Pages: `/sign-in`, `/sign-in/code`, `/password`, `/second-step/set-up`, `/` inside the layout. A page opens only for the step its session stands at, in the order of the server. A call refused because the session ended or owes a step sends the tab to that step (`createShell`).
- Screens (`apps/web/src/features/auth`): sign-in with "Trust this device" (off, with its note) and the wait of `too_many_attempts`; the code page (app code or recovery code); the password page, forced and by choice, with "your password was reset by X"; the set-up of a required second step with QR picture (`qrcode.react`), key and the recovery codes.
- Layout: top bar with the language chooser and the account menu (change password, sign out), an empty left menu, an empty home page, loading outline, error page with "Try again", page for an unknown address.
- Browser tests: `pnpm test:e2e` builds an API of its own and runs it with Vite on ports 3001 and 5174 on the database `sodiq_e2e`, dropped and built from the migrations at every run (`apps/api/src/testing/e2e`, compiled into `apps/api/dist-e2e`). Playwright signs in and out in each language, sets up the required second step and signs in with a recovery code, checks the refusal of a wrong password, the session cookie and a trusted device.
- The placeholder page of 0.1 and its three tests are gone (approved by the owner). The web app no longer calls the health route.
- Reviewed by the spec reviewer. No route was added or changed, so no permission review. Fixed from the review: the recovery codes could be lost with the Back button after a minute on the page (now every move away is refused until "I have saved the codes"); the forced password page had no sign-out; a set-up refused with `second_step_already_on` left the person stuck; the note "not trusted" named the wrong reason after a password change by choice on a trusted device, and that page now says the trust ends; the lint rule let chosen and joined texts and further attributes through; an error of the app itself was shown as a lost connection; the server of the browser tests did not check that the application address is local; tests added (how often the session is asked, the three step refusals, a failed sign-out, the fourth Russian plural form, the letters of the Uzbek texts, a trusted device in the browser).

Left out, with the task that brings it:

- Session list, "sign out everywhere", trusted devices, the optional second step, the language on the account: 0.8d.
- Menus per role, role and branch switchers, branch, year and quarter in the top bar, home pages: 0.8c and phase 1. The session answer has no roles yet.
- The shared list, form, table, empty, loading and error patterns, Ctrl+K, the theme switch, the review of the look: 0.8b. `components/field.tsx` is a small labelled field for 0.8b to replace or grow.
- Password reset by email: 2.3. The application version on requests: 8.3a.
- No date is shown yet, so there is no date and number helper. The first screen that shows a moment (0.8d, the device list) builds it on `Intl` with the chosen language and Monday as the first day, and must decide between branch time and the time of the browser: no branch is known on the own account page.
- No unit test opens the account menu (the browser tests sign out through it in every test).

Not done from the review, for the owner:

- The translation check cannot see a text left in English in the Uzbek or Russian file. The owner reads the two files in the pull request.
- A key that ends in `_one`, `_other`, `_few`, `_many`, `_zero` or `_two` is read as a plural form by i18next, by `Shape` and by the check. An error code that ends so (for example `reason_other`) would need another name or a change of the check. None exists.
- The wait text ("try again in 30 seconds") does not count down; the button turns on again by itself.
- The Playwright traces of a failed run hold the typed first passwords of the seeded accounts. They belong to a database that is dropped at the next run; in CI the traces are kept 7 days.
- A reload on the recovery codes that the person confirms loses the codes: the server shows them once.
- The Uzbek and Russian wording, contrast, keyboard use and the dark theme were not reviewed by anybody yet (0.8b reviews the look).
- CI: the `e2e` job still runs `pnpm db:migrate` on `sodiq_dev` before the browser tests. They do not need it any more; it was left as it is.

Decided by the owner at the plan:

- `qrcode.react` is added. The browser tests get `sodiq_e2e`; `sodiq_dev` collects no test accounts.
- The owner reviews the Uzbek and Russian texts in the pull request.

Open, for the owner:

- The password page asks for the new password twice. The spec does not; a typing mistake would lock a person out until a reset, which has no route before 2.3.
- `.claude/rules/web.md` was extended with how to add texts, pages and tests.

The next sessions must know:

- A new text: the same key in `en.ts`, `uz.ts` and `ru.ts`; the type-check names a missing one. A text with a number: `key_one`, `key_other`, and in Russian also `key_few`, `key_many`; call `t('key', { count })`. Uzbek letters oʻ and gʻ with U+02BB, never an apostrophe (a test refuses it).
- A new error code in `packages/shared` fails the type-check of the web app until `errors.<code>` exists in the three files.
- A new page: a route in `apps/web/src/app/router.tsx`, inside `appRoute` when it needs a complete session; the component lives in its feature folder. Calls go through `answerOf` inside `useQuery` or `useMutation`; show a failure with `FailureAlert` or `failureText`.
- Nothing may call the API by itself (interval, focus, reconnect, retry): the defaults of the query client are off and a test pins them. 0.9 (unread count) and 8.3b must decide how a call on a timer avoids keeping an idle session alive (note of 0.6b) before turning any of this on.
- Page tests render the whole app: `fakeApi({ 'POST /api/auth/sign-in': () => json(...) })`, then `renderApp('/address', 'en')`; `sessionOf({...})` builds a session, `refusal(code, status, retryAfter?)` a refused call. A route that is not named fails like a lost connection. Texts are looked up in `en`, `ru`, `uz`, never typed again in the test.
- A component that takes a text under a new property name adds the name to `textAttribute` in `eslint.config.js`.
- shadcn components come from the CLI (`pnpm dlx shadcn@latest add <name> -c apps/web`, then `pnpm format`). On Base UI a trigger takes `render={<Button />}`, not `asChild`, and a `DropdownMenuLabel` must sit inside a `DropdownMenuGroup`.
- Browser tests: a test that signs in needs an account of its own in `apps/api/src/testing/e2e/seed.ts` (key, invented name) and in `AccountKey` of `apps/web/e2e/accounts.ts`; the first password is in use, so the test changes it first (`changeFirstPassword`). An account with a role that needs a branch: see `vicePrincipal` in the seed. Files run side by side: two files must not share an account. A code of the authenticator app counts once: a second sign-in in the same test uses a recovery code or waits 30 seconds.
- `pnpm test:e2e` at the root builds the API and `dist-e2e` first; `pnpm --filter @sodiq/web test:e2e` alone uses the last build. It fails at once when the ports 3001 or 5174 are taken, for example by a run that was interrupted: stop that process. `pnpm dev` may stay open.
- 0.8c: the roles and branches must come into the session answer (a change of `sessionResponseSchema` and `GET /api/auth/session`); the role and branch on display are kept per tab (edge cases), so in `sessionStorage` like the trust note, not in `localStorage`. The left menu is the empty `<nav>` of `app-layout.tsx`.
- 0.8d: the language on the account is set at sign-in from the server when the browser has no choice of its own, or always; decide there. `startI18n` is the one place that reads and stores it. The set-up page (`set-up-page.tsx`) serves the required set-up only: its route opens for the step `set_up`.
- 0.10: `apps/api/dist-e2e` must not reach a server. The web build is `pnpm --filter @sodiq/web build`; `vite.config.ts` reads `API_PROXY_TARGET` for the development proxy only.
- The full run: API tests 47 files, about 190 s; web tests 104, about 40 s; browser tests 6, about 55 s.
- In Git Bash here a heredoc also breaks on an apostrophe inside a quoted script (three times in this task): write a script file with the editor tools and run it.

The next task is 0.8b.

## 5 October 2026: task 0.7c Request hygiene

The owner added the leftovers of 0.7b to this task at the plan: the frozen table, the `@All()` route in the harness, three small guard tests.

Built:

- JSON bodies only: `apps/api/src/http/json-only.ts`, a middleware before the body parser. A request with a body whose `Content-Type` is not `application/json`, or that names no type, gets 415 `unsupported_media_type` (new error code, also for the body parser's own 415). A request without a body passes, also with `Content-Length: 0`.
- `Cache-Control: no-store` on every answer: `apps/api/src/http/no-store.ts`, the second middleware of `configureApp`. The harness checks the header on the answer of every route for every caller.
- The request key per account: `db/migrations/0010_request_key_account.sql` adds `request_keys.account_id` (references `accounts`) and the check "no account exactly when the scope begins with `job:`". `KeyedRequest.accountId` is required; the same key from another account is 409 `request_key_reused` and the work does not run. Jobs use `RequestKeys.runJobOnce`; `runOnce` refuses a scope that begins with `job:`.
- A key the database refuses is rolled back to the savepoint of `runOnce`, so the caller's transaction stays usable.
- Lint (`eslint.config.js`, tests in `route-input-imports.test.ts`): `createParamDecorator`, `assignMetadata`, `REQUEST` of `@nestjs/core` and the text `'REQUEST'` are refused outside `apps/api/src/http/`, `session.guard.ts` and `permission.guard.ts`; imports from `apps/api/src/testing/` and of `requiresInTable` are refused outside tests and `src/testing`. The two rules are built per group of files by `apiImportRule` and `apiSyntaxRule`.
- From 0.7b: `freezeTable` in `packages/shared` (`PERMISSIONS` is frozen, and the guard freezes the table it is given); the harness names an `@All()` route in `declarationProblems` and in `accessProblems` and does not call it; tests for a repeated `X-Branch-Id` header (400), HEAD on a permission route, and a Super Admin with an unknown branch (403).
- `.claude/rules/api.md` and `docs/decisions.md` have the rules and decisions of this task. No route of the application was added or changed; `ROUTE_ACCESS` is as it was.
- Reviewed by the spec reviewer and the permission reviewer. Neither found a must-fix. Fixed from the reviews: `@Inject('REQUEST')` and `assignMetadata` passed the lint rule; a route could name its scope `job:...` and store a key without an account (now two entry points); tests added for a chunked body, for the guard freezing its table, and `accessProblems` alone no longer passes over an `@All()` route.

Left out, with the task that brings it:

- The exception of JSON-only for file uploads (a short list of method and path in `apps/api/src/http/`, pinned by a test against the declaration of the route): the upload task, 7.1a. `FileInterceptor` of `@nestjs/platform-express` is not refused by lint; decide there.
- Retention and cleanup of request keys: 8.3c. The foreign key `request_keys.account_id` has no `on delete`, and the application user cannot delete keys: a forced delete of an account (Super Admin) is blocked by its keys until that cleanup exists.
- The translation of `unsupported_media_type`: 0.8a.

Not done from the reviews, for the owner:

- Known limits of the lint rules, written in `docs/decisions.md`: a dynamic `import()` or `createRequire`, `context.switchToHttp().getRequest()` in a guard, pipe or interceptor of a module, and `Requires('x' as never, ...)` are not refused. The task named two imports; closing the whole class would need a rule of our own. An area that is not in the table is refused by the guard anyway.
- A request with no body and a form content type passes the JSON-only check (there is nothing to read). A route that needs no body (sign-out) is protected from a form of another site by the cross-site check and the `SameSite=Strict` cookie, as before.
- No test proves that the harness reports a missing `no-store`: there is no application without the middleware to run it against.
- Migration 0010 carries no line about its assumption (no key of a route exists yet); it was already applied to `sodiq_dev` when the review found this, and an applied file is not edited without asking. The assumption is in `docs/decisions.md`.
- Still open from 0.7b: `{ branch: 'none' }` for any role the table permits (decide with 1.1).

The next sessions must know:

- A keyed route passes `accountId: access.accountId` (or the account of the session) to `runOnce`; the type requires it. A scope never begins with `job:`.
- A test of `runOnce` needs a real account (`request_keys.account_id` references `accounts`): see `insertAccount` in `request-keys.test.ts`.
- Tests that send a body with supertest: an object is sent as JSON. A text sent with `.send('...')` is form-encoded by supertest and is now answered 415; set `Content-Type: application/json` for a JSON text.
- A new `no-restricted-syntax` or `no-restricted-imports` rule for `apps/api/src` goes into `apiSyntaxRule` or `apiImportRule`, never into a block of its own: a later block replaces the whole rule of an earlier one.
- A route declares one method; `@All()` fails the harness.
- 0.8a: the web client must send `Content-Type: application/json` with every body (the generated client does). Answers are never cached by the browser, so TanStack Query is the only cache.
- 0.9: a Socket.IO handshake does not pass these middlewares in the same way; check `no-store` and the session there.
- 0.10: a proxy or CDN in front of the API must not add its own `Cache-Control`.
- The full run: API tests 47 files, about 180 s with `maxWorkers: 4`.

The next task is 0.8a.

## 4 October 2026: task 0.7b Permission table and guard

Task 0.7b was split by the owner at the plan: 0.7b is the table, the guard, the declarations, the own-request helper and the harness; 0.7c is JSON bodies only, `Cache-Control: no-store`, the request key per account and the lint rule for `createParamDecorator` and `REQUEST`.

Built:

- `packages/shared/src/permissions.ts`: `ACTIONS` (view, create, edit, archive, export), `PERMISSIONS` (area, role, actions; no area yet), `permits`, and `checkTable` with three fixed rules: a row for each of the 15 roles, the Principal has view and export only, the Super Admin has every action any other role has. `BRANCH_HEADER` (`X-Branch-Id`) in `branches.ts`. Error codes `permission_denied` and `own_request`.
- `apps/api/src/modules/access/`: `@AnySignedIn()`, `@Requires(area, action[, { branch: 'none' }])` (`access.decorators.ts`); the pure `decide` (`permission-check.ts`); `PermissionGuard` and `@CurrentAccess()` (`permission.guard.ts`), a second global guard after `SessionGuard`; `refuseOwnRequest` (`own-request.ts`); the token `PERMISSION_TABLE`.
- The guard: exactly one declaration per route, else 500 and the route never runs; a `@Requires` route names its branch in `X-Branch-Id` (missing or malformed: 400 `validation_failed`); no permitting assignment in that branch, or a branch that does not exist: 403 `permission_denied`, the same answer; `Access` holds the account, the assignment that allowed the action (the first by id), the role and the branch.
- The 12 own sign-in routes carry `@AnySignedIn()`; health and sign-in stay `@Public()`.
- The harness: `src/testing/routes.ts` (`routesOf`, moved out of `public-routes.test.ts`, and `expressRoutesOf`), `src/testing/route-harness.ts`, and `modules/access/route-permissions.test.ts` with the hand-written `ROUTE_ACCESS` and `STEP_ROUTES`. It runs on the application as it is and on sample routes with a sample table (`src/testing/permission-sample.controller.ts`).
- `KeyedSampleController` is now `POST /api/sample-notebooks/:notebookId/notes` with a declared permission and the branch from the guard; `request-key.test.ts` kept every check.
- `.claude/rules/api.md` says how a route declares access; `docs/decisions.md` has the section of this task.
- Reviewed by the spec reviewer and the permission reviewer. Neither found a way to a handler past the guard. Fixed from the reviews: the hand-written list now states the branch mode of a route (before, a branch route wrongly declared `branch: 'none'` would have passed the harness); a route with a permission that is also open to a session owing a step of sign-in is refused by the guard, named by the harness, and the routes with such a mark are pinned; `decide` names the two school-wide roles instead of relying on "no branch"; tests added (first by id through a request, the sample table against `checkTable`); the 403 is in OpenAPI for routes without a branch too.

Left out, with the task that brings it:

- JSON bodies only, `Cache-Control: no-store`, the request key per account (migration 0010), the lint rule for `createParamDecorator` and `REQUEST`: 0.7c.
- Rows of real areas: each task from 1.1 on. Subject scope, Head Teacher appointments, routes to give roles, who may reset or lock whom: 2.3. Class scope: 3.1. Own-lesson scope: 5.x and 6.x.
- A list of all branches for one request (the Super Admin reading every branch's log, the teacher home page): 2.6 and 5.9.
- Roles and branches in the session answer, the switchers, menus from the table, the translations of the two new codes: 0.8a and 0.8c.
- Who decides a request in place of its author: 7.2 and 8.4. No route calls `refuseOwnRequest` yet and nothing forces a deciding route to call it.
- No route passes `access.assignmentId` to `audit.record` yet: the first `@Requires` route that changes something (1.1) does.

Not done from the reviews, for the owner:

- The Principal and the spec text: settled by a spec change at the end of this task (`docs/spec-changes.md`). The edge case now names the changes to his own account as the exceptions to "changes nothing": password, language, notification settings and photo, his sessions and sign-out, his second step and his trusted devices. No code changed.
- The quality plan asks for the owner's sign-off on a written checklist for a change to permissions; that checklist is task 10.3.
- `{ branch: 'none' }` lets any role the table permits act without a branch (the sample table does it for a Head Teacher); `checkTable` has no rule that limits school-wide areas to the Super Admin and the Senior Head Teacher. Decide with the first such area (1.1).
- `PERMISSIONS` is not frozen at run time. A route with `@All()` would crash the harness instead of being named. Small tests not written: a repeated `X-Branch-Id` header (read from the code: Node joins it and it fails the uuid check), HEAD on a `@Requires` route, a Super Admin naming an unknown branch (the Senior Head Teacher is tested).

The next sessions must know:

- A new route: one declaration on the handler, then a line in `ROUTE_ACCESS` (`route-permissions.test.ts`): `'public'`, `'any_signed_in'` or `{ roles, branch: 'request' | 'none' }`, the roles written by hand. A new area: an entry in `PERMISSIONS` with a row for each of the 15 roles; `checkTable` fails otherwise. Changing the table needs the owner.
- A `@Requires` route takes `@CurrentAccess() access: Access`, runs `transactions.run(access.branchIds, ...)` and gives `access.assignmentId` to `audit.record`. Tests send `.set(BRANCH_HEADER, branchId)`.
- Test controllers with a permission: `requiresInTable('sample', action)` and `createTestApp({ permissionTable: SAMPLE_PERMISSIONS })`; `permissionRows({...})` builds a row set. In the sample table a Head Teacher may view, create and edit, a Teacher may view. A test controller without a declaration answers 500 to a signed-in caller.
- The harness callers are 15 accounts with one role each in one branch, one account without a role, and nobody. `accessProblems` needs the application made with `handlerStop: new StopBeforeHandler()`; the stop is on only while the harness runs, so no handler runs and no route needs a valid body. Scope by subject, class and own lessons is outside the harness: each route tests its own.
- `route-permissions.test.ts` takes about 46 s alone (two applications, 17 sign-ins each). The full run was 188 s for the API tests with `maxWorkers: 4`.
- 0.7c: the JSON-only middleware must leave room for a declared exception per route, because the lesson-plan file uploads of 9.x send multipart. The exception itself is not built in 0.7c (note of the owner).
- 0.7c: the lint work could also stop business code from importing `src/testing/**` and `requiresInTable` (advice of the permission reviewer; `tsconfig.build.json` leaves `src/testing` out, but an import would pull a file into `dist`).
- 2.3 and 3.1: `decide` names the first permitting assignment by role and branch. With scope, that can be the Teacher assignment when only the Head Teacher assignment covers the subject: the scope check needs every permitting assignment, and the audit entry the one whose scope fits.
- 2.2 or the profile screen, whichever builds the own photo, language and notification settings: these are routes of the own account (`@AnySignedIn()`, acting on the account of the session), not an edit in the people area. As a people-area edit the Principal could not have them: `checkTable` gives the Principal view and export only. Phone, email and name stay with the Super Admin and the Academic Vice Principal, for the Principal too.
- 2.5 (Release 2): when Parent becomes a role without a branch, it does not get every branch: `decide` names `SCHOOL_WIDE_ROLES`.
- 0.9: `APP_GUARD` also runs for Socket.IO gateways, and both guards assume an HTTP request; the gateway needs its own check at the handshake.
- The harness reads controllers and the routes of the Express router. Something mounted with `app.use(path, router)` (static files, Swagger UI) or only in `main.ts` is not seen by it: nothing of the kind exists, and nothing that serves data may be added that way.
- Fixed on this branch after CI failed: the two tests "at the same moment as a sign-in" in `account-locks.test.ts` started the held transaction and the other side together. When the other side took the row of the account first, it finished at once and nothing ever waited, so the poll saw 0 for 20 seconds (the timeout seen once in 0.7a was the same race, not load). Now `gate()` in that file lets the other side start only after the held transaction has its lock. A new test that holds a transaction and waits for the other side does the same.
- A `MaxListenersExceededWarning` in the API test output is older than this task (it shows on `main` in the auth suites).

The next task is 0.7c.

## 4 October 2026: task 0.7a Roles and assignments

Task 0.7 was split by the owner: 0.7a is the roles, the assignments and the sign-in rules that follow the roles; 0.7b is the permission table, the guard and the harness. The entry below this one is about the load of the API tests and belongs to this task.

Built:

- `packages/shared/src/roles.ts`: `ROLES` (15), `roleSchema`, `Role`, `SCHOOL_WIDE_ROLES` (Super Admin, Senior Head Teacher), `STRICT_SIGN_IN_ROLES` (Super Admin, Academic Vice Principal), `MAX_SUPER_ADMINS`.
- `db/migrations/0009_assignments.sql`: the school-wide table `assignments` (account, role, branch, `valid_from`, `valid_until`, `created_at`, `given_by`, `ended_by`). Checks: one of the 15 roles; no branch for exactly the two school-wide roles; the end not before the start. Exclusion constraint: one account holds one role in one branch once at any moment. The application user may insert, and update only `valid_until` and `ended_by`.
- `apps/api/src/modules/access/`: `Assignments.give` and `end` (service, no route) with the audit entries `assignment.given` and `assignment.ended`; `currentAssignments(transaction, accountId, now)`, `rolesOf`, `notEnded(now)`.
- `give` refuses a role without its branch or with a branch it must not have, an unknown account or branch, a role the account holds in that branch already, and a fourth Super Admin. `end` refuses an unknown or ended assignment and the own Super Admin role.
- The first-account command creates the account and its Super Admin assignment in one transaction and refuses while a Super Admin assignment that has not ended exists.
- `Sessions`: `ActiveSession.assignments`; the idle limit is 30 minutes, 15 with a strict role, by the roles read at the request (`resolve`, `list`, `writeEndsByTime`). `SecondStepRule.required(roles)`: the second step is required with a strict role only.
- `catalog.test.ts`: the list `SCHOOL_WIDE_WITH_BRANCH` (only `assignments`), decided by the owner; `.claude/rules/database.md` describes it.
- Reviewed by the spec reviewer. No route was added or changed, so no permission review. Fixed from the review: an assignment that was taken back before it began no longer holds one of the 3 Super Admin places, no longer blocks the first-account command and cannot be ended a second time; a refused `give` leaves the caller's transaction usable; the test of the wrong branch names the refusal of the row filter; tests added (the list of sessions and "sign out everywhere" with the 15-minute limit, `end` in the wrong branch and of an end that is still to come, both sides of the 30 minutes for an account without a role and a Principal).

Left out, with the task that brings it:

- Permission table, guard, the branch of a request, `assignmentId` in the audit entries of routes, the own-request helper, the harness, JSON bodies only, `Cache-Control: no-store`, the request key per account, permission declarations of the existing routes: 0.7b.
- Routes and screens to give and end roles, who may give which role, the last active Super Admin rule, subject scope and Head Teacher appointments: 2.3. Class scope: 3.1.
- Roles in the session answer for the role and branch switchers: 0.8c. The alert "branch with no active Academic Vice Principal" and the banner "fewer than two Super Admins": 0.8c and 9.4b.
- The hand test of the command against `sodiq_dev` was not run: it would leave a Super Admin whose password only the session saw. The owner runs it.

Decided by the owner:

- Release 2 (task 2.5): Parent becomes a role without a branch, by a spec change and a migration that relaxes the branch check on `assignments`; what a parent sees is decided by the children, and the branch of a request comes from the child.
- 2.3: a typed date becomes 00:00 of that day in the time zone of the branch, or of the school for the two roles without a branch; screens show dates.
- An account without a current assignment can sign in (30 minutes, no required second step); blocking sign-in is the Inactive and Left status of 2.2.

Decided by the owner after the review:

- The end of an assignment: an end that has passed is final, and a new assignment is given instead; an end that is still ahead may be moved while it is still ahead. The database does not hold this yet (`update (valid_until, ended_by)` has no condition, and only `Assignments.end` writes an end today): the trigger comes with the routes in 2.3, where the rest is decided.
- The service accepts a start in the past (`validFrom`); 2.3 decides what the screen offers.
- The idle limit is that of the roles at the request, accepted as it is. A session of an Academic Vice Principal that was idle for 20 minutes and not seen since is in force again if the role ends before its next request. A session that was idle for 20 minutes when a strict role is given ends at its next request with the moment "last use plus 15 minutes", which lies before the role began.
- A sign-in with "Trust this device" by an account that owes the set-up of a required second step, whose strict role then ends before the set-up: the session needs no second step any more and is not trusted. Accepted as it is: the person signs in again with the switch.
- The first-account tests of 0.6a used the name of a real public person; replaced by an invented one in a commit of this task.

The next sessions must know:

- A test account holds no role. `kit.giveRole(accountId, { role, branchId?, validFrom? })` gives one, `kit.endRole(assignmentId, endedBy, branchId?)` ends one, `signInKit(app, { newAccountsHold: { role, branchId } })` gives every new account one. With the Academic Vice Principal of a branch the strict sign-in holds (second step required, 15 minutes); a branch comes from `insertBranch(database.migrator, name)`. At most 3 accounts can be Super Admin, so a suite with many strict accounts uses the Academic Vice Principal.
- `OptionalSecondStep` and the `secondStepRule` option of `createTestApp` are gone.
- `Assignments.give` and `end` for a role with a branch must run in `Transactions.run([branchId], ...)`: the audit entry belongs to the branch's log, and the row filter refuses it elsewhere (code 42501).
- "Has not ended" is `notEnded(now)`, never `valid_until is null or valid_until > now` alone: an assignment that was taken back before it began has its start as its end.
- 0.7b: the guard reads `session.assignments` (`id`, `role`, `branchId`; `branchId` is `null` for the two school-wide roles) and never the table again for the same request. `TwoStep.turnOff` and `overview` already use them. `assignments` is not filtered by branch: a query on it must filter by hand.
- 0.7b: the count of Super Admins relies on read committed (`Transactions.run`); under a stricter isolation the advisory lock would not be enough.
- 2.3: the errors of `Assignments` (`AssignmentBranchError`, `AssignmentOverlapError`, `TooManySuperAdminsError`, `UnknownAssignmentError`, `AssignmentAlreadyEndedError`, `OwnSuperAdminRemovalError`, `UnknownAccountError`) become coded refusals in the route; the "last active Super Admin" check runs in the same transaction, under the lock `give` takes.
- 2.6: `assignment.given` and `assignment.ended` of the two school-wide roles are in `audit_log_school`; those of a branch role are in the branch's `audit_log`.
- A new role needs `ROLES` and a migration for `assignments_role_check`; a test compares the two.

The next task is 0.7b.

## 4 October 2026: task 0.7a, the load of the API tests (written before `/finish-task`)

The full `pnpm test` was not stable on the owner's machine (8 processors, 6 GB of memory): in each of two full runs a different test hit the 30-second limit, each one a test that creates a database inside its body. Almost every API test file creates a database of its own, starts the application and hashes passwords, and vitest ran one file per processor.

Changed:

- `apps/api/vitest.config.ts`: `maxWorkers: 4`, at most four test files at once. With the other programs open it was not faster (about 233 s for the API tests with the cap, 206 to 222 s without it); with memory free the API tests took 186 s.
- Database creation moved out of test bodies into hooks, which have 60 s: the two tests "does not start on ..." in `jobs.test.ts` and "uses the test database it is given" in `test-database.test.ts`. No check was removed and no limit raised.

Measured with the cap, full runs without the cache: four in a row passed (4m12s, 3m58s, 4m00s, 4m01s). The fifth lost three test files (40 of 43, 932 of 941 tests) with no failed test in the output, and the three runs after it did not start: Node stopped with a fatal error within seconds, in every package. At that moment the machine had about 0.2 GB of memory free and 1 GB of 21 GB virtual memory, held by other programs. The fifth run was not looked into further; lost workers for lack of memory would fit, but that is not confirmed.

After the owner closed the other programs (about 1.1 GB of memory and 9 GB of virtual memory free): lint and type-check pass, and one full run without the cache passed in 3m10s (API tests 186 s, 941 of 941). The owner decided that one clean run is enough; CI runs the suite again on the pull request.

0.7b must know:

- The cap is 4 and its reason is in the config. 0.7b adds the route-by-role harness, the heaviest suite so far: watch the time and the memory of the full run, and lower the cap before raising a time limit.
- A test that needs a database of its own creates and drops it in `beforeAll` and `afterAll`, never in the test body.
- This machine has 6 GB of memory. The full `pnpm test` needs the other programs closed (other Claude sessions, OneDrive sync, VS Code windows, the browser): without free memory test files are lost or Node does not start at all, and that is not a fault of a test. Check the free memory before looking for a cause in the code.
- Three full runs in a row were not seen on this machine; the longest row was two, twice, with the other programs open.

## 4 October 2026: task 0.6d Trusted devices and account lock

Spec change at the start, by the owner (`docs/spec-changes.md`): the sign-in that starts the trust still asks for the second step where the account has one; removing a trusted device ends its session at once.

Built:

- `db/migrations/0008_trusted_devices_account_lock.sql`: `sessions.trust_requested`, `trusted_from`, `trust_ended_at` with two checks; three new end reasons (`expired`, `account_locked`, `trusted_device_removed`); `accounts.locked_at`, `locked_by`, `lock_reason` with three checks. No new table.
- The longest life (`session-life.ts`): a session is over 7 days after `created_at`, trusted or not, worked out on each request; the end is written as `expired` with the moment it was over (`auth.session_expired`). Of the idle end and the 7 days the earlier one counts.
- Trust: `trustDevice` in the body of `POST /api/auth/sign-in` (off when left out). A trusted session has no idle sign-out. Trust begins when the session owes no step: at sign-in without a second step, at the code, or at the end of a required set-up (`Sessions.beginTrust`); never with a first or reset password. The session cookie of a trusted device carries `Expires` (7 days after the sign-in); every other one ends with the browser.
- Trust ends with the session on sign-out, sign out everywhere, a password reset, an account lock and the removal of the device. The own password change keeps the session and ends its trust (`auth.trust_ended`); it still needs the current password.
- Routes: `GET /api/auth/trusted-devices`, `DELETE /api/auth/trusted-devices/:id` (own devices only; anything else is 404 `not_found`; removing the device that asks clears the cookie). The session answers gained `trustedUntil`, the rows of `GET /api/auth/sessions` gained `trusted`.
- `AccountLocks.lock` and `unlock` (service, no route): a lock needs a reason, ends all sessions (`account_locked`) and writes `account.locked`; a locked account gets 403 `account_locked` after the right password only (`auth.sign_in_locked`); `Sessions.resolve` refuses a locked account. Lock and sign-in both take the row of the account with `select ... for update`.
- Audit actions: `auth.device_trusted`, `auth.trust_ended`, `auth.trusted_device_removed`, `auth.session_expired`, `auth.sign_in_locked`, `account.locked`, `account.unlocked`; `auth.sign_in` carries `details.trustRequested` when the switch was on.
- Reviewed by the spec reviewer and the permission reviewer. Neither found a way to another account's devices or sessions, past the 7 days, or to trust before the second step. Fixed from the reviews: the cookie of a trusted device had no end and was gone when the browser closed; a password change now checks inside its transaction that its own session is still open; `TwoStep.remove` locks the sessions in the order of `writeEndsByTime`; tests added (cookie attributes, exact keys of the device list, a device whose 7 days are over, the code and a lock at the same moment, a password change after its session ended or its account was locked, a locked account with an expired password).

Left out, with the task that brings it:

- Routes for lock and unlock, who may lock whom, the last active Super Admin rule, a shared schema for the reason, who may read `lock_reason`: 2.3.
- "The teacher's future lessons go to needs a teacher": 5.7a. Inactive and Left status that block sign-in: 2.2.
- The idle limit and the second-step rule by real roles: 0.7.
- The switch with its note "do not use on a shared computer", the device list, translations (also of `account_locked`): 0.8a.
- Own sign-in history: 2.6.

Decided by the owner after the reviews:

- A trusted session whose second step is removed keeps its trust; no spec change. Turning off where optional needs a right code. The reset by an administrator comes with a password reset at 2.3, which ends every session and so the trust. An unreadable secret is the rare single row left after the start check, and that session proved a code once already.

Open, for the owner:

- A sign-in to a locked account with the right password is not limited: each one writes an `auth.sign_in_locked` entry. Low risk; decide in 10.3.
- A code that arrives after the idle limit while a second request of the same session is in flight can end the session as idle just after its trust began. It fails on the safe side.

The next sessions must know:

- `Sessions.writeIdleEnds` is now `Sessions.writeEndsByTime`. Whatever ends all sessions of an account calls it first; it locks the open sessions of the account ordered by id.
- An `ActiveSession` has `trustedUntil`. `SignInOrigin` needs `trustDevice`; `kit.signIn(login, password, cookies, true)` signs in with the switch.
- `Sessions.changePassword` answers `{ trustEnded }`; `TwoStep.confirm` answers `{ recoveryCodes, trustedUntil }` and `TwoStep.pass` the moment a trusted session ends or `null`. A route that begins or ends trust calls `cookie.keep(until)` (`SessionCookieJar`).
- A test that holds a transaction open and waits for the other side: `waitingForALock` in `account-locks.test.ts` reads `pg_locks`; `pg_stat_activity` hides the wait of another database user. Release the held transaction in a `finally`, or a failure hangs the suite.
- 0.7: the two new routes need their permission declaration (any signed-in account, own data) and a wrong-account case in the harness. The Principal's "changes nothing" rule must decide about `DELETE /api/auth/trusted-devices/:id`: it works like sign-out; ask the owner. `SecondStepRule.required()` by roles changes when trust begins at sign-in (`Sessions.signIn`). A role that requires the second step, given to a person with a trusted session, turns that session into "set up required" while it stays trusted. Load the roles in `Sessions.resolve` beside the account, where `locked_at` is read on every request.
- 2.3: `AccountLocks.lock(transaction, { accountId, lockedBy, reason, requestId })` and `unlock(transaction, { accountId, unlockedBy, requestId })` check no roles and throw `OwnAccountLockError`, `UnknownAccountError`, `AccountAlreadyLockedError`, `AccountNotLockedError`, `LockReasonError`; the route turns them into coded refusals and takes `lockedBy` from the session. The last-Super-Admin check must run in the same transaction, after the row of the account is locked. `account.locked` and `account.unlocked` are school-wide entries: a reader of one branch's log does not see them. A second-step reset must come with a password reset: alone it ends no session and no trust. The question of trust after a second-step reset is settled by that password reset, which ends every session of the account.
- 2.6: the support account ("locked by default, opened for at most 24 hours") does not fit the lock as built: a lock needs a `locked_by` other than the account and a reason, and there is no stored moment for the 24 hours.
- 0.8a: after the password, `trustedUntil` of the answer says whether the device is trusted and until when; with a second step it is `null` until the code. The browser keeps the cookie by itself (`HttpOnly`). After a forced password change the screen says to sign in again to trust the device.
- 0.10: migration 0008 on a database with open sessions: a session older than 7 days ends at its next request. Nothing is deployed yet.
- A new end reason of a session needs a migration (`sessions_end_reason_check`), as before.

The next task is 0.7.

## 4 October 2026: task 0.6c Two-step sign-in

Task 0.6c was split by the owner: 0.6c is the second step, 0.6d is trusted devices, the longest life of a session and the account lock. Where an older entry below names 0.6c for one of those three, read 0.6d.

Spec change at the start, by the owner (`docs/spec-changes.md`): the password change always needs the current password, also on a trusted device; every session ends 7 days after sign-in at the latest.

Built:

- `db/migrations/0007_two_step.sql`: the school-wide tables `account_second_steps` (encrypted secret, moment of confirmation, last used step, count of wrong codes) and `second_step_recovery_codes` (hashes), and `sessions.second_step_passed_at`.
- `totp.ts`: the code of an authenticator app (RFC 6238) with `node:crypto`, base32 and the `otpauth://` address. A code counts for its own 30 seconds and the step before and after, once.
- `SecondStepSecrets`: the secret at rest, AES-256-GCM with `SECOND_STEP_KEY`, stored as `v1:...` with the account bound in. `SECOND_STEP_KEY` (32 bytes, base64) is checked at start; `.env.example`, `ci.yml`, `apps/api/turbo.json` and `apps/api/vitest.config.ts` hold the public local value.
- `SecondStepKeyCheck.run()`, called by `main.ts` and `worker.ts`: the start is refused when the oldest stored secret does not decrypt. Not run by `pnpm api:client`.
- `TwoStep`: set-up, confirmation with ten recovery codes, the code at sign-in, turning off where optional, the count of wrong codes per account, reset by an administrator (no route).
- `SecondStepRule`: required for every account until 0.7; `secondStepRequired(roles)` holds the rule of the spec.
- `SessionGuard`: one owed step at a time, in the order second step, forced password change, set-up of a required second step.
- Routes: `POST /api/auth/second-step`, `GET /api/auth/second-step`, `POST /api/auth/second-step/set-up`, `.../confirm`, `.../turn-off`. The answers of `POST /api/auth/sign-in` and `GET /api/auth/session` gained `secondStep` (`not_needed`, `pending`, `set_up_required`, `passed`).
- Error codes: `second_step_required`, `second_step_set_up_required`, `second_step_code_wrong`, `second_step_already_on`, `second_step_not_on`, `second_step_cannot_turn_off`.
- Audit actions: `account.second_step_started`, `account.second_step_on`, `account.second_step_off`, `account.second_step_reset`, `account.second_step_unreadable`, `auth.second_step_passed`, `auth.second_step_failed`, `auth.recovery_code_used`; `auth.sign_in` carries `details.secondStep`.
- Reviewed by the spec reviewer and the permission reviewer. Neither found a way past the second step or a stored or logged secret. Fixed from the reviews: tests of attempts at the same moment (they fail without the row lock; tried), of the 24 hours and the 15-minute cap of the count, of every route in the states "owes the code" and "passed with a reset password"; a set-up can no longer overwrite a second step in force; removing a second step empties the passed moment of every session; an unreadable started set-up leaves an audit entry; weak tests made exact.

Left out, with the task that brings it:

- Trusted devices, the longest life of a session (7 days), account lock and unlock: 0.6d.
- "Required" from real roles: 0.7. Routes for the second-step reset, who may reset whom: 2.3 (now in its build-plan line).
- Screens, the QR picture, translations: 0.8a.
- New recovery codes without a new set-up, and moving to a new phone while the old one works: the spec names neither. Today: turn off and set up again where optional, or a reset by a Super Admin.
- `Cache-Control: no-store` (already a 0.7 item from 0.6a) matters more now: the answers of set-up and confirm hold the secret and the recovery codes.

Decided by the owner after the reviews:

- 0.6d begins with a `/spec-change` for the "Trust this device" row, which still says "with no idle sign-out and no second step": the sign-in that starts the trust asks the code, and removing a device ends its session. Both are in the 0.6d line of the build plan, not yet in the spec.
- 2.3: a second-step reset by an administrator always goes with a password reset, so the one-time password handed to the person is the proof; the exact wording is decided there. Reason: after a reset of the second step alone, anybody who has the password could set up the new one, from a new sign-in or from a session that was waiting for the code.
- `Cache-Control: no-store` stays at 0.7.

Open, for the owner:

- 0.10: if the oldest stored secret is itself damaged, the API and the worker do not start until that row is removed by hand; the deploy notes should say how. The real `SECOND_STEP_KEY` is a secret of the server (`openssl rand -base64 32`), the same for API and worker, and must be kept with the backups in mind: without it no stored second step can be read.

The next sessions must know:

- Every developer machine needs the `SECOND_STEP_KEY` line of `.env.example` in `.env`; without it `pnpm dev`, `pnpm api:client` and the first-account command stop at start. The tests do not need it.
- Route tests whose accounts should sign in with a password alone: `createTestApp({ ..., secondStepRule: new OptionalSecondStep() })` (`sign-in-kit.ts`). Under the rule of the application a session of `kit.fullSession` reaches only the set-up; `kit.completeSession` also sets up a second step and returns `secret` and `recoveryCodes`. `kit.codeOf(secret)` is the code of the clock's present step; a code counts once, so advance the clock by 30 seconds before the next one.
- A new route is refused in the states "owes the code", "must change the password" and "must set up" unless it carries `@AllowedBeforeSecondStep()`, `@AllowedBeforePasswordChange()` or `@AllowedBeforeSecondStepSetUp()`. Almost no route should.
- 0.6d: trust must not start before `second_step_passed_at` is set, and nothing may be built on `known_devices`: a right password alone writes a row there. A trusted session of an account with a second step still passes it once. New end reasons need a migration (`sessions_end_reason_check`).
- 0.7: `SecondStepRule.required()` must answer `secondStepRequired(roles)` with the roles of the account; `second-step-key-check.test.ts` ("the rule of the second step in the application as it runs") and the strict expectations of `two-step.test.ts` change with it; the four suites with `OptionalSecondStep` can then drop it for accounts without the two roles. `SECOND_STEP_ROLES` is `SHORT_IDLE_ROLES`: rename both in one place. The five new routes need their permission declaration (any signed-in account, own data).
- 0.7, a role given to a person who has no second step: their open sessions fall into "set up required" at the next request, by themselves.
- 2.3: `TwoStep.resetByAdministrator(transaction, { accountId, resetBy, requestId })` throws `OwnSecondStepResetError` and `UnknownAccountError`; it ends no session. The entry `account.second_step_reset` is school-wide.
- 2.6: second-step events for the own sign-in history are found by actor (the account); `auth.second_step_failed` has the session as record.
- 0.8a: after the password, read `secondStep` of the answer: `pending` shows the code field (a recovery code goes into the same field; spaces and hyphens are ignored), `set_up_required` the set-up. `too_many_attempts` comes with `Retry-After` here too. After a forced password change the screen says to sign in again to trust the device (decided by the owner for 0.6d).
- A key change later: the new key becomes version 2 with a variable of its own in `config.ts` and `SecondStepSecrets`; version 1 stays readable until no stored secret has it. No migration.

The next task is 0.6d.

## 4 October 2026: task 0.6b Limits, resets and idle sign-out

Changed by the owner at the start: password reset by email and the mail service moved to 2.3 (`docs/build-plan.md`); an account has no email address before 2.2.

Built:

- `db/migrations/0006_sign_in_limits_idle_resets.sql`: `sessions.last_used_at` and `user_agent`, three new end reasons (`idle`, `sign_out_everywhere`, `password_reset`); `accounts.password_reset_by` and `password_reset_at`; the school-wide tables `known_devices` and `sign_in_throttle`.
- Attempt limit (`sign-in-throttle.service.ts`): per login and device; five failures, then a wait of 30 seconds that doubles up to 15 minutes; 429 `too_many_attempts` with `Retry-After`; unknown logins counted alike; forgotten after 24 hours or a right password; each attempt removes up to 50 forgotten rows. It also covers the current password of `POST /api/auth/password`.
- Device cookie `__Host-sodiq_device` (`apps/api/src/http/device-cookie.ts`), set at every successful sign-in.
- Idle sign-out in `Sessions.resolve`, from `last_used_at` and the injected clock; `idle-limit.ts` holds the rule per role.
- Routes: `GET /api/auth/sessions` and `POST /api/auth/sign-out-everywhere` (own session only). `GET /api/auth/session` and the sign-in answer gained `passwordResetBy`.
- `PasswordResets.byAdministrator` (service, no route): one-time password for 24 hours, forced change, all sessions ended, the count of failed sign-ins of the login cleared, audit entry.
- Audit actions: `auth.sign_in_failed`, `auth.password_change_failed`, `auth.session_idle`, `auth.sign_out_everywhere`, `account.password_reset`.
- Reviewed by the spec reviewer and the permission reviewer. Fixed from the reviews: the count of an attempt no longer ends as a fault when its row is removed at the same moment; sessions already over by time keep their own end when all sessions are ended; a wrong current password leaves an audit entry; the last use never moves backwards; missing tests added.
- `apps/api/src/testing/sign-in-kit.ts`: `signInKit(app)` with `newAccount`, `signIn`, `firstSession`, `fullSession`, `probe` for route tests that need a signed-in caller.

Left out, with the task that brings it:

- Password reset by email, the mail service, the route of the reset by an administrator and who may reset whom: 2.3.
- The idle limit by real roles: 0.7 (see below). Trusted devices (no idle sign-out) and the second step: 0.6c.
- The report "entries made within 48 hours of a reset" (edge cases, "Accounts and sign-in") is in no task: it belongs to 2.6 or 8.9, whichever builds audit reports. The data is there: `account.password_reset` entries in `audit_log_school`.
- A screen for the session list, the text "your password was reset by X", translations: 0.8a. Own sign-in history: 2.6.
- Ending one other session from the list: the spec names only the list and "sign out everywhere".

Decided by the owner after the reviews (nothing changed in code):

- 10.3: open risk, accepted for the pilot. All browsers that never signed in to an account share one count of failed sign-ins per login. Somebody who knows a login (they are guessable) and sends one wrong password each time the wait ends keeps every new browser out of that account, also on the first day, when no browser is known yet; a reset clears the count only until the next guess. 10.3 decides between the two candidate answers: count unknown devices per login and network address (needs a spec change, the spec says "not per network address": `/spec-change`), or a human check for unknown devices after repeated failures.
- 0.6c: a session has no longest life: used every 14 minutes it lives until a password change, a reset or "sign out everywhere". Consider a longest life of 7 days for every session, matching trusted devices.
- 10.2: `known_devices` has no cleanup: each sign-in without a device cookie adds a row. The cleanup job of 10.2 should cover it together with `sign_in_throttle`; the application user has no delete right on `known_devices` today, so that needs a migration.
- 2.3: `PasswordResets.byAdministrator` hashes the new password inside the caller's transaction, as `Accounts.create` does since 0.6a. The route should keep that transaction short.
- 0.10: migration 0006 on a database with open sessions: a session older than 15 minutes ends as idle at its next request. Nothing is deployed yet.
- The audit entry `auth.password_change_failed` stays.

The next sessions must know:

- Whatever ends all sessions of an account calls `Sessions.writeEndsByTime(transaction, accountId)` first (named `writeIdleEnds` before 0.6d) (0.6c: account lock; 2.3: lock and unlock).
- 0.7: the Principal's "changes nothing" rule must exempt `POST /api/auth/password`, sign-out and sign-out-everywhere. Load the roles in `Sessions.resolve` beside the account, so the idle limit follows a role change at once.
- 2.3: the reset entry `account.password_reset` is school-wide (`branchId: null`), so a reader of one branch's log does not see it. A `resetBy` that is no account ends as a foreign-key fault: the route passes the session's account.
- 2.6: the own sign-in history finds `auth.sign_in_failed` by its record (the account); its actor is empty. The 48-hour report can only come from the `account.password_reset` entries: `accounts.password_reset_at` is emptied by the password change.
- 0.8a: the browser name in the session list is text a caller chose: show it as plain text.
- 0.7: today every session gets the 15-minute idle limit (`Sessions.idleLimitMs`). 0.7 must make it call `idleLimitMs(roles)` with the roles of the account: 30 minutes, 15 with Super Admin or Academic Vice Principal. The test "0.7: today every session gets the 15-minute limit" in `idle-sessions.test.ts` must be changed then (29:59 and 30:00 for the other roles), and `SHORT_IDLE_ROLES` in `idle-limit.ts` must use the role names of 0.7.
- 0.7: the two new routes need their permission declaration (any signed-in account, own data). `GET /api/auth/sessions` must stay limited to the caller's account.
- 10.2: `sign_in_throttle` is cleaned only by sign-in attempts, 50 rows each. A cleanup job should take this over (rows whose `last_failure_at` is older than 24 hours).
- A test whose session must survive more than 15 minutes of clock time has to use it on the way (`advanceInUse` in `auth.test.ts`), or the session is over.
- A route that the web app calls by itself on a timer (0.9 unread count, 8.3b) is a use and would keep a session alive for ever: such a route must not go through `Sessions.resolve` as it is, or resolve needs a way to read without refreshing. Decide in 0.9.
- 0.6c: a trusted device has no idle sign-out: `Sessions.resolve` and `Sessions.list` both apply the limit. Trust is not the device cookie: `known_devices` only separates the counts of failed sign-ins and opens nothing. New end reasons need a migration again.
- 2.3: `PasswordResets.byAdministrator(transaction, { accountId, resetBy, requestId })` throws `OwnPasswordResetError` and `UnknownAccountError`; the route turns them into coded refusals and checks who may reset whom before calling. A reset clears the count of failed sign-ins of that login on every device (`SignInThrottle.forget`), in the same transaction.
- 2.2: `passwordResetBy` in the session answer is a login; with staff records it should become a name.
- 0.8a: `too_many_attempts` comes with `Retry-After` in seconds; the sign-in page should show the wait. The browser must keep the device cookie (it is `HttpOnly`; nothing to do in code).
- A new coded refusal with a wait: `new ApiException(code, 429, seconds)`.

The next task is 0.6c.

## 4 October 2026: task 0.6a Accounts and sessions

Built:

- `db/migrations/0005_accounts_sessions.sql`: `accounts` (login, Argon2id hash, forced change, expiry of the first password; no name) and `sessions` (hash of the token, start, end with reason). Both school-wide. The application user cannot delete an account, change a login, or delete or alter a session; it can only end one. A check constraint refuses a forced password change without an expiry.
- `apps/api/src/modules/auth/`: `Accounts.create` (generated login, random first password valid 7 days, shown once), `Sessions` (sign-in, resolve, sign-out, password change), `SessionGuard` (global), `AuthController`, `FirstAccount` and the command `pnpm auth:first-account -- --first-name <name> --last-name <name>`.
- Routes: `POST /api/auth/sign-in` (public), `GET /api/auth/session`, `POST /api/auth/password`, `POST /api/auth/sign-out`. `GET /api/health` is declared public on its handler.
- `apps/api/src/http/`: `ApiException(code, status)` and eight new error codes; the session cookie (`__Host-sodiq_session`, read by hand); the cross-site check for changing requests; `@RequestId()`; `@ReturnsNothing()` (204).
- Password hashing with Node's own `crypto.argon2` (no library); `engines.node` is `>=24.7 <25`.
- Spec change, by the owner: a short list of routes works without sign-in (`docs/spec-changes.md`). `public-routes.test.ts` holds the exact list.
- Reviewed by the spec reviewer and the permission reviewer. Fixed from the reviews: the public-routes test now sees inherited handlers; a first password older than 7 days is refused as the current password inside an open session; a login that cannot be a login (zero byte) no longer reaches the database; missing tests added (cross-site check with a real session, other parameters of a stored hash, two password changes at once, HEAD and other spellings of a path).
- Hand test against `sodiq_dev`: command, sign-in, forced change, sign-out. The two accounts it made were removed afterwards by the owner's order; their audit entries remain in `audit_log_school`.

Left out, with the task that brings it:

- A route and screens to create accounts, lock and unlock, the last Super Admin rule: 2.3. The Super Admin assignment written by the command, `assignmentId` in audit entries, role, branch and scope checks, the route-by-role harness: 0.7.
- Attempt limit, reset by an administrator and by email, idle sign-out, session list, "sign out everywhere", failed sign-ins as records: 0.6b. Second step and trusted devices: 0.6c.
- Link from an account to a person or staff record, "inactive cannot sign in", re-hiring: 2.2. Printed slips and the "accounts never used" report: with the staff screens.
- A request key tied to the account that sent it (noted for 0.6a in the 0.4b entry): moved to 0.7, where the guard supplies the account.
- Screens and translations: 0.8a.
- From the reviews, moved to 0.7 by the owner: accept JSON bodies only (a form-encoded body is accepted today; the cookie and the cross-site check still stand in front of it), and `Cache-Control: no-store` on API answers.
- No test reaches the re-check of the password hash inside sign-in (a password change between the check and the session); the code was read by both reviewers.

The next sessions must know:

- Every route is refused without a session unless its handler has `@Public()` (`session.guard.ts`). A new public route is a decision for the owner and must be added to `PUBLIC_ROUTES` in `public-routes.test.ts` with a reason. `@Public()` works on a handler only.
- A route gets the caller with `@CurrentSession() session: ActiveSession` (session id, account id, login). Never take an account id from the path or the body for "own" actions.
- Route tests that need a signed-in caller: see `firstSession` and `fullSession` in `auth.test.ts` (create an account through `Accounts`, sign in, send the `Cookie` header by hand). Test-only controllers need `@Public()` on each handler or a session.
- A coded refusal: add the code to `ERROR_CODES` (`packages/shared`), its text to `error-response.ts`, and throw `new ApiException(code, status)`.
- A route without a body in its answer: `@ReturnsNothing()`. Audit entries of a route carry `@RequestId()`.
- 0.6b: the attempt limit must also cover the current password of `POST /api/auth/password`. Idle sign-out goes into `Sessions.resolve`; public routes do not call it, so they do not refresh the last use. A reset must set `must_change_password` and `password_expires_at` together (24 hours). A session with an expired first password can only be read and signed out: it needs the reset. Signing in again leaves the old session of that browser open until it ends by time. `end_reason` has a check constraint: new reasons need a migration.
- 0.6b, password reset by email: its routes are public and go into `PUBLIC_ROUTES`.
- 0.7, two items from the 0.6a reviews: (1) accept only JSON bodies on the API (today a form-encoded body is parsed too, so a plain HTML form of another site can build a valid body; refuse other content types before the routes); (2) send `Cache-Control: no-store` on every API answer, so a shared classroom computer keeps no answer of a GET route.
- 0.7: the permission guard builds on `SessionGuard`; `POST /api/auth/password` must stay allowed for every role, also the Principal. `Sessions.resolve` must refuse locked accounts once that state exists. The command must also write the Super Admin assignment and then refuse by "a Super Admin exists". The harness must list routes the way `routesOf` in `public-routes.test.ts` does (inherited handlers included) and should also look at the Express router for what is not a controller.
- 0.9: a Socket.IO gateway is not behind `APP_GUARD` nor behind the cross-site check; it needs its own session check at the handshake.
- 0.8a: the web client sends JSON and needs no CSRF token. The first Playwright sign-in shows whether Chromium accepts the `__Host-` cookie with `Secure` on `http://localhost`; if not, name and `Secure` become configuration (`docs/decisions.md`). The sign-in field should switch off auto-capitalisation: a login is compared exactly.
- 0.10: Node 24.7 or later on Render. `trust proxy` must be set, or the `Origin` fallback of the cross-site check refuses HTTPS requests of browsers that send no `Sec-Fetch-Site`. The first-account command runs on the server as `node dist/modules/auth/cli.js first-account --first-name ... --last-name ...` with `DATABASE_URL` of `sodiq_app`.
- In Git Bash here a heredoc also loses backslashes (`\\u`, `\\.` arrive as `\u`, `\.`): use the editor tools for anything with a backslash.

The next task is 0.6b.

## 4 October 2026: spec change, routes that work without sign-in

Made at the start of task 0.6a (`docs/spec-changes.md`). The next sessions must know:

- 8.3a: the health check must be exempt from the rule "every request carries the application version" (`edge/system-behaviour`): the uptime monitor cannot send a version.

## 4 October 2026: task 0.5b Jobs

Built:

- `db/migrations/0004_job_queue.sql`: schema `pgboss` of pg-boss 12.36.0 (schema version 44), owned by `sodiq_migrator`, with the rights of `sodiq_app` table by table. pg-boss is pinned exactly and starts with `migrate: false, createSchema: false`; `@opentelemetry/api` 1.9.1 is declared because pg-boss cannot load without it (approved by the owner).
- `apps/api/src/jobs/`: `defineJob` and the list `job-list.ts` (empty); `Jobs.enqueue(transaction, definition, { branchIds, data })`, which writes the job in the caller's transaction; `JobRunner`, which runs a handler inside `Transactions.run(branchIds, ...)` and `RequestKeys.runOnce` with the job id as key; `JobQueue`, the one pg-boss instance, not exported.
- The worker: `apps/api/src/worker.ts` and `worker.module.ts`, the same modules as the API without HTTP. `pnpm dev` now runs web, API and worker (`dev:worker`, its own watch build in `apps/api/dist-worker`); `start:worker` for the server.
- Tests: no job after a rollback (the done-when), change, audit entry and job committed together, no job after a failed keyed work, the refusals of `enqueue`, the handler sees only the job's branches, a run that fails half-way is undone and tried again, a job delivered twice changes the data once, the stored failure holds no other field of the error, the worker entry point, and the rights of the application user in schema `pgboss`.
- `catalog.test.ts`: the schemas are exactly `public` and `pgboss`; in `pgboss` every object belongs to `sodiq_migrator`, the tables are those of pg-boss 12.36.0, the effective rights of `sodiq_app` are the listed ones, and there is no view and no `SECURITY DEFINER` function.
- Reviewed by the spec reviewer. Its must-fix is fixed: a job may only name branches of the transaction that enqueues it. No route was added, so no permission review.
- Test stability, found by repeated full runs: `destroy` of a test database waits until no session is left before the drop; the hook timeout of the API tests is 60 s; `apps/web/tooling/api-types.test.ts` has a limit of 30 s (it starts a Node process and came close to 5 s when builds ran beside the tests).

Left out, with the task that brings it:

- Any real job and handler: 0.9 (delivery of notifications) is the first.
- Scheduled jobs (`schedule: true`): 9.2c with the nightly check.
- Alerts on failed jobs, a dead-letter queue, how long failed jobs are kept: 10.2. The Render worker service: 0.10.
- Not done from the review, by choice, for the owner to confirm: the message of a failure is stored in the job row and logged as thrown (the same rule as for a 500; some PostgreSQL messages repeat a value); `sodiq_app` may update all of `pgboss.version`, not only its timestamp columns (narrowing it means editing the migration and applying it again in `sodiq_dev`); no test ties the migration file to the output of `pg-boss plans create`.

The next sessions must know:

- A new job: `defineJob({ name, data, options })` beside the code that enqueues it, add it to `JOB_DEFINITIONS` in `job-list.ts`, and name its handler with `jobRunner.handle(definition, handler)` in a provider's `onModuleInit`. The worker refuses to start while a definition has no handler. `data` holds ids only: it is readable from a transaction of any branch.
- Enqueue inside the `Transactions.run` of the change, next to `audit.record`. The job's `branchIds` must be among the branches of that transaction; a school-wide transaction (`[]`) cannot enqueue for a branch. Ask the owner before loosening this.
- A handler decides from stored moments and the injected clock, never from the fact that it was triggered: a job can run late or twice (`.claude/rules/api.md`).
- 0.9: the runner's repeat safety covers database changes only. A handler that sends something outside the database (Telegram, email) must send after its transaction commits and must be safe when the send is repeated.
- A route test whose route enqueues a job: `createTestApp({ database: database.app, jobsDatabaseUrl: database.appUrl })`. Tests of a handler: build `JobQueue`, `Jobs` and `JobRunner` as in `jobs.test.ts`, with `pollingIntervalSeconds: 0.5` and the helpers of `src/testing/sample-job.ts`.
- 10.2: a job in state `failed` does not prove that its work was not done (worker died after the commit; a run longer than 15 minutes). The request key with the job id and scope `job:<name>` is the proof. pg-boss has one retention for completed and failed jobs (`deleteAfterSeconds`, 7 days): "failed jobs for 30 days" needs every finished job kept for 30 days or a dead-letter queue.
- 0.10: the worker on Render runs `pnpm --filter @sodiq/api start:worker` from the same build as the API, with `DATABASE_URL` of `sodiq_app`. API and worker stop at start when schema `pgboss` is missing or of another version, so migrations run first.
- An upgrade of pg-boss: the new exact version and a new migration made from `pg-boss plans migrate` in one pull request; update `JOB_TABLE_RIGHTS` in `catalog.test.ts` if tables change. With `persistQueueStats` or `registerInstance` turned on, pg-boss needs rights it does not have; ask first.
- pg-boss logs a failed run as an error line; in the tests these lines (`sample.note ...: The run failed.`) are expected.
- In Git Bash here a heredoc breaks on apostrophes (again in this task): write a script file with the editor tools and run it.

The next task is 0.6a.

## 4 October 2026: task 0.5a Audit log

Task 0.5 was split by the owner: 0.5a is the audit log, 0.5b is jobs (pg-boss, the worker).

Built:

- `db/migrations/0003_audit_log.sql`: `audit_log` (belongs to a branch, standard branch filter) and `audit_log_school` (events without a branch), with the same columns: id, occurred_at, actor_id, person_id, assignment_id, action, record_type, record_id, old_value, new_value, reason, details, request_id. Both are partitioned by month (UTC borders) from October 2026 to December 2029, with a default partition each.
- Append-only: `sodiq_app` has select and insert on the two parents and no right on any partition. Tests prove that update, delete and truncate are refused, that a partition cannot be reached directly, and read the rights of every partition from the catalog.
- `Audit.record(transaction, entry)` (`apps/api/src/modules/audit/audit.service.ts`), in a global `AuditModule`: writes in the caller's transaction with the moment from the injected clock. `branchId: null` writes to `audit_log_school`.
- `catalog.test.ts`: `audit_log_school` and its partitions are listed as school-wide (names generated for the range of the migration).
- Reviewed by the spec reviewer: no must-fix finding; the weak tests it found are fixed. No route was added, so no permission review.

Left out, with the task that brings it:

- pg-boss, the worker entry point, jobs in the transaction, `pnpm dev` and CI wiring, the catalog checks for schema `pgboss`: 0.5b.
- Journal cell history (also append-only and partitioned): 6.1.
- Reading routes, rights per role, the screen, exports: 2.6.
- Foreign keys of `actor_id` and `person_id`, and a column for the system actor: 0.6a. Foreign key of `assignment_id`: 0.7. A flag for the support account: 2.6.
- No speed test at the spec's data volume: 10.1.

The next sessions must know:

- Every change to timetable, journal, results, people and settings: `await audit.record(transaction, { branchId, actorId, action, record, oldValue, newValue, ... })` inside the `Transactions.run` of the change. An entry for a branch the transaction does not work for is refused by the row filter. Left out and `null` values are stored alike; a cleared field is `{ field: null }`.
- A query on the audit log should carry a date range, or PostgreSQL opens every partition.
- A migration whose code needs the new types: `pnpm db:migrate` builds the API first and fails until the types are regenerated. Way out used here: in `apps/api`, `pnpm exec tsc -p tsconfig.build.json` (it emits despite the type errors), `node dist/database/cli.js migrate`, then `pnpm db:codegen`. Or write and apply the migration before the code that uses it.
- Adding months (before mid-2029; a test fails from 1 July 2029): a new migration that creates the partitions before those months begin and while the default partitions are empty. Creating a partition locks the parent and scans the default partition; if the default partition holds a row of the new month the migration fails. Each new `audit_log` partition needs row security and the `branch_filter` policy and no grant; extend the range in `auditSchoolPartitions()` of `catalog.test.ts`.
- 0.5b, found while planning: pg-boss is 12.36.0 (Node 22.12 or later). Its schema SQL comes from `pg-boss plans create --schema pgboss` and goes into a numbered migration (remove `begin` and `commit`: the runner refuses them); the application starts it with `migrate: false, createSchema: false`. Pin the exact version; an upgrade means a new migration from `plans migrate`. A job is sent in our transaction with `boss.send(name, data, { db: fromKysely(transaction) })` (`fromKysely` is part of pg-boss). Check first whether `createQueue` (default `partition: false`) needs more than insert rights; otherwise queues are created in the migration. Jobs carry `branchIds` and the handler opens `Transactions.run(branchIds, ...)`; payloads hold ids only. The catalog test "keep everything in schema public" must be extended. The notes of 0.2, 0.3 and 0.4b for 0.5 below still hold.
- 0.6a: sign-ins and the first Super Admin command are school-wide entries (`branchId: null`, and for the command `actorId: null` with the command named in `details`).
- 0.7: the guard supplies `assignmentId` and `requestId` for audit entries.
- 2.6: the audit screen must apply the field-group rules of people-roles-accounts ("Personal data and the audit log") to `old_value` and `new_value`, so a role that sees identity or financial fields hidden does not read them through the audit log. 2.6 also decides who reads `audit_log_school` entries (sign-ins, settings): the spec gives the Principal and Academic Vice Principal "their branch" only, and at database level any transaction can read that table. Entries about a branch's person that are school-wide (sign-ins, relatives) are not in that branch's `audit_log`.
- 0.10: `sodiq_migrator` owns the audit tables and could change them, so its password exists only in the deploy secret and is never used by the running application.

The next task is 0.5b.

## 4 October 2026: task 0.4b API foundations, database side

Built:

- `db/migrations/0002_branches_branch_filter_request_keys.sql`: the minimal `branches` table (id, name), the function `app_branch_ids()`, the `request_keys` table, and the policy pattern `branch_filter` as a comment for every later branch table.
- Branch filter: the transaction setting `app.branch_ids`, a list of branch ids. Nothing set shows no rows; a value that is not a list of uuids is an error. Rows of another branch cannot be read, written, moved or deleted.
- `Transactions.run(branchIds, work)` (`apps/api/src/database/transactions.ts`): the one place a transaction with the filter is opened. It refuses a database user that is not subject to row security.
- Repeat-safe requests: `@RequestKey()` (header `Idempotency-Key`, a uuid) and `RequestKeys.runOnce(transaction, { key, scope, input }, work)`. A repeat does not run the work and gets the stored answer; the same key for another action, other input or other branches is a 409; work that fails leaves no key.
- `ValidParams` for path parameters, described in OpenAPI like body and query.
- Lint rules, each with a test: raw request decorators of `@nestjs/common` only inside `apps/api/src/http/`; the name `app.branch_ids` only in `transactions.ts`.
- Catalog test (`apps/api/src/database/catalog.test.ts`): every table is branch-filtered in the standard way or named with a reason as school-wide; every view has `security_invoker = true`; no materialized view; no `SECURITY DEFINER` function outside the allow-list; `sodiq_app` is subject to row security; `public` is the only schema.
- The sample route of the build plan exists only in tests: `apps/api/src/testing/keyed-sample.controller.ts`. No route was added to the running application.
- Reviewed by the spec reviewer and the permission reviewer; their findings are fixed or listed below.

Left out, with the task that brings it:

- The branch list from the signed-in user: 0.6a (session) and 0.7 (guard). Today the caller of `Transactions.run` passes it.
- A request key tied to the account that sent it, and an error code of its own for the 409: 0.6a.
- Jobs that carry the branch, audit in the transaction: 0.5.
- The full branch record and the right to create and edit branches: 1.1. The application user can only read `branches`.
- How long request keys are kept, and the cleanup job: 8.3c. The application user has no delete right on `request_keys`.
- A time limit for a repeat that waits for the first request with the same key (it waits until that one commits or rolls back): decide with publish, 5.5a. Decided in 5.5a-1 (decision 16): none of its own.
- A lint rule that stops business code from importing `src/testing` (still open from 0.4a).
- Not fixed from the review, by choice: the application user may rewrite the stored answer of a key (a database rule against it would need a trigger); `request-key.test.ts` has tests that build on the row of the first test; `import x = require(...)` and an inline `eslint-disable` are not refused by the import rule.

Open, for the owner:

- 0.10: the database user of the application on Neon must not be a superuser, must not have BYPASSRLS and must not own the tables. Confirmed by the owner from Neon's documentation (neon.com/docs/manage/roles): roles created in the Neon Console, CLI or API are members of `neon_superuser`, which has BYPASSRLS; roles created with SQL are not. So `sodiq_app` and `sodiq_migrator` are created with SQL (`CREATE ROLE ... LOGIN PASSWORD`) from the SQL editor or psql, never in the console. With a wrong user the API refuses every transaction instead of showing all branches.
- 0.7: whether `createParamDecorator` and `REQUEST` of `@nestjs/core` are also kept inside `apps/api/src/http/`.

The next sessions must know:

- A new branch table: `branch_id uuid not null references branches (id)`, then the two statements of the policy pattern in migration 0002, exactly. The cast `::uuid[]` in the policy is needed. `catalog.test.ts` fails until the table is right. A school-wide table goes into `SCHOOL_WIDE_TABLES` in that test, with a reason, after asking the owner.
- Foreign keys and unique constraints are not filtered: a unique constraint on a branch table includes `branch_id`; an id from a request is checked against the branch first, or the error would tell whether the id exists in another branch (`.claude/rules/database.md`).
- A query outside `Transactions.run` sees no branch rows. Tests of branch tables: `new Transactions(database.app)`; helpers in `apps/api/src/testing/branch-filter-sql.ts` (`addBranchFilter`, `insertBranch`). The migrator sees everything and is refused by `Transactions`.
- A changing route that must be repeat-safe: `@RequestKey() key`, then `requestKeys.runOnce` inside `transactions.run`. `input` holds every path parameter and the body; the result is small JSON with ids and status, never personal data. Permission and scope checks come before `runOnce`.
- `runOnce` uses a savepoint named `request_key`; work that throws is undone even when the caller catches the error.
- 0.5: pg-boss brings its own schema: the catalog test "keep everything in schema public" will fail and the checks must be extended to that schema. Each monthly audit partition is a table of its own for the catalog test, and a partition read directly is not covered by the policy of its parent.
- 0.7: the guard is the only source of the branch list; a branch id in a path is compared with the person's assignments first. The filter knows branches only: subject, class and own-lesson scope are the guard's work. A Super Admin gets the list of every branch id; there is no "all" value. `branchIdSchema` accepts upper-case letters: compare ids in lower case. The raw `DATABASE` connection is still injectable; it sees school-wide tables without any filter. The harness must also put the guard on test controllers.
- 0.10: the API and the worker must never connect as `sodiq_migrator`.
- To re-apply an unmerged migration locally, ask the owner before changing anything in `sodiq_dev` (`.claude/rules/database.md`).
- In Git Bash here a heredoc breaks on apostrophes (again in this task): write a script file with the editor tools and run it.

The next task is 0.5.

## 4 October 2026: task 0.4a API foundations, HTTP side

Task 0.4 was split by the owner: 0.4a is the HTTP side, 0.4b the database side.

Built:

- Configuration (`apps/api/src/config`): `HOST` (default `127.0.0.1`), `PORT`, `DATABASE_URL`, checked at start, injected as `CONFIG`. A wrong variable stops the API with its name, never its value.
- One error shape (`apiErrorSchema` in `packages/shared`): `{ error: { code, message, requestId, details? } }`, also for unknown paths inside and outside `/api`, a body that is not JSON and a body over 100 kB. The text is always ours.
- Request ids: `X-Request-Id` made by the server on every answer and repeated in every error body.
- Validation (`apps/api/src/http`): `@ValidBody`, `@ValidQuery`, `@Returns` with zod schemas. The same schema checks and documents. `@Returns` also drops fields the schema does not know before the answer is sent. Validation details never repeat a submitted value.
- Clock: `Clock` type in `packages/shared`; `CLOCK`, `SystemClock`, `ClockModule` in the API; `FixedClock` for tests; the lint rule against reading the system clock in `apps/api/src` and `packages/*/src`.
- OpenAPI: `pnpm api:client` writes `apps/api/openapi.generated.json` and `apps/web/src/api/schema.generated.ts`; the placeholder page calls the health route through `apps/web/src/api/client.ts`. Two tests fail when a generated file is out of date.
- The sample route of the build plan exists only in tests: `apps/api/src/testing/sample.controller.ts`.
- Reviewed by the spec reviewer and the permission reviewer; their findings are fixed or listed below.

Left out, with the task that brings it:

- Branches table, branch filter, row policies, transaction helper, repeat-safe request keys: 0.4b.
- Error codes of their own for 401, 403, 409, 429 and the way to throw them: 0.6a (first use).
- Application version on every request: 8.3a. TanStack Query and Router: 0.8a. Request logging, Sentry: 0.10.
- `NODE_ENV` in the configuration: nothing reads it yet.
- The clock lint rule for `apps/web`: with its first code that has a time rule (8.3c).
- A lint rule that stops business code from importing `src/testing` (advice of the permission reviewer; today only tests import it and the build leaves the folder out).

Open, for the owner:

- A 500 is logged with the message and stack of the error. PostgreSQL puts a typed value into the message of a few errors (for example "invalid input syntax for type date"). Input validation stops such values before a query, but the log rule itself allows it. Decide in 0.10 with Sentry whether messages of database errors are cut.

The next sessions must know:

- A new route: `@ValidBody(schema)` / `@ValidQuery(schema)` on the parameter, `@Returns(schema)` on the method, schemas in `packages/shared`. Then `pnpm api:client` and commit both generated files. `sample.controller.ts` is the example.
- Route tests: `createTestApp({ clock: new FixedClock('2026-10-05T23:59:00+05:00'), controllers: [...] })`. `FixedClock` refuses a text without an offset.
- Query schemas: `z.coerce.number()` also accepts `0x50` and `1e3`, and reads an empty value as 0. Real query schemas (first in the lists of 0.8b) should use a strict whole-number text instead of copying the sample.
- An input schema must not use a record whose keys the caller chooses and that look like field names; such a key would appear in `details[].path` (`docs/decisions.md`).
- Errors that Node answers before Express (malformed HTTP, headers too large, request timeout) cannot have the error shape.
- NestJS turns every `SyntaxError` and `URIError` that reaches its Express error handler into a 400. 0.6a: middleware that parses stored data (sessions) must catch its own parse errors, or a server fault would be answered as `malformed_request` without a log line.
- 0.6a: cookie sessions need the SameSite setting and CSRF protection decided there. CORS is off and must stay off (`docs/decisions.md`).
- 0.7: 0.4a added no route to the running application. The guard must decide how test-only controllers passed to `createTestApp({ controllers })` declare access, without letting undeclared routes through. The two Express fallbacks (`initApp`) run outside NestJS, where no guard runs: nothing that serves data may be mounted there. The harness should also require `@Returns` on every route.
- 0.4b: decided already: the branch filter is a list of branch ids, normally one; nothing set shows no rows. Moments that rules compare come from the clock, not SQL `now()` (`.claude/rules/database.md`).
- 0.10: `HOST=0.0.0.0` on Render; a new variable goes into `config.ts`, `.env.example`, `apps/api/turbo.json` and `ci.yml`. Sentry must not send more of an error than the log does.
- `pnpm peers check` shows one known warning: `openapi-typescript` wants TypeScript 5. The install script of `@scarf/scarf` is refused on purpose (`pnpm-workspace.yaml`).
- In Git Bash on this machine a heredoc breaks on apostrophes and can lose backslashes: write files with the editor tools, not with shell text.

The next task is 0.4b.

## 4 October 2026: task 0.3 Continuous integration

Built:

- `.github/workflows/ci.yml`, on every pull request and every push to `main`. Job `checks`: install, `pnpm lint`, `pnpm typecheck`, `pnpm test`. Job `e2e`: `pnpm db:migrate`, Chromium, `pnpm test:e2e`; Playwright traces are kept 7 days when it fails. Each job has its own PostgreSQL 18 service, set up with `db/setup/local.sql` and the values of `.env.example`.
- Proof on a throwaway pull request (number 3, closed without merging, branch deleted): both jobs green, then `checks` red at "Unit and API tests" with a deliberately failing test.
- `apps/api/turbo.json`: the `dev` task names `DATABASE_URL` and `PORT`. Without this the API did not start under `pnpm dev` in CI.
- `apps/web/playwright.config.ts`: in CI the output of the servers is printed.
- `README.md` (Continuous integration) and `docs/decisions.md`.

Left out, with the task that brings it:

- Required checks for `main`: the owner turns them on in GitHub after the merge (`checks` and `e2e`).
- Deploy, migrations before a deploy, smoke test: 0.10. Solver build and tests: 5.10. Nightly simulation: 9.5c. Speed tests: 10.1.
- Turborepo remote cache: not needed yet.

The next sessions must know:

- Turborepo passes a task only the environment variables that the package's `turbo.json` names for it. A new variable read by the API, the worker or a test (0.4 configuration loading, 0.5 worker, 0.6 mail, 0.10) must be added there for `dev` and `test`, or it is missing wherever there is no `.env`. CI is where this shows first.
- A new environment variable that the tests or `pnpm dev` need also goes into the `env` block of `ci.yml` and into `.env.example`.
- The names of the jobs (`checks`, `e2e`) are what the branch protection requires. Renaming a job means changing the protection in GitHub too, or no pull request can be merged.
- Actions are pinned to a commit. To update one: new commit and new version in the comment.
- The review fixes of this task (concurrency group per commit on `main`, the superuser password only on the `psql` step, the 10-minute limit on the browser tests) ran for the first time on the task's own pull request, not on the throwaway one.
- 0.5: the worker joins `pnpm dev`; the `e2e` job then starts it too and it needs its variables (first note).
- 0.8a: more Playwright tests make `e2e` longer; the limits are 10 minutes for the step and 15 for the job.
- 0.10: the deploy can depend on the run of `ci.yml` on `main`; each commit on `main` has its own run that a later merge does not cancel.

The next task is 0.4.

## 4 October 2026: task 0.2 Database, migrations and typed queries

Built:

- `db/setup/local.sql` (run once per machine as `postgres`): the users `sodiq_migrator` and `sodiq_app` and the database `sodiq_dev`. `.env.example` with `DATABASE_URL` (application user) and `DATABASE_MIGRATION_URL` (migration user). Both files are for local machines and CI only and say so.
- `db/migrations/0001_foundations.sql`: extension `btree_gist`; only the migration user may create objects; `sodiq_app` may read `schema_migrations`.
- The migration runner `apps/api/src/database/migrate.ts` and `pnpm db:migrate`: files `NNNN_short_name.sql` in number order, each in its own transaction, one runner at a time. It refuses an applied file that was edited (line endings do not count), renamed or removed, a duplicate number, a lower number than the last applied, a bad name, and a file with its own `begin`, `commit` or `rollback`.
- Kysely: `createDatabase` and the global `DatabaseModule` (token `DATABASE`), connecting as `sodiq_app`. `pnpm db:codegen` writes `apps/api/src/database/types.generated.ts`. A `date` column is the text `YYYY-MM-DD` in TypeScript.
- Test helper `apps/api/src/testing/test-database.ts`: `createTestDatabase()` gives a test file its own copy of a template built from the real migrations, with an `app` connection (as `sodiq_app`) and a `migrator` connection (owner). 54 API tests pass.
- Outside the task, asked for by the owner: `/next-task` first checks that `main` is up to date; `README.md` says how to stop `pnpm dev` on Windows (Ctrl+C twice).

Left out, with the task that brings it:

- Branch filter per transaction, row-filter policies, a transaction helper, configuration loading: 0.4. Today two environment variables are read in `apps/api/src/database/config.ts`.
- CI: 0.3. Users and databases on Neon, migrations before a deploy: 0.10.
- Migrations outside a transaction (`create index concurrently`): the runner cannot run them yet. Change the runner with the first migration that needs one.
- How `bigint` and `numeric` columns arrive in TypeScript: decide with the first table that has one (phase 4 or 9).
- The health route does not query the database.

The next sessions must know:

- The API does not start without `DATABASE_URL`. `pnpm dev` and `pnpm test` need the local PostgreSQL 18 and `.env` (README, Setup).
- Every migration grants `sodiq_app` its rights table by table (`.claude/rules/database.md`). After a migration: `pnpm db:migrate`, `pnpm db:codegen`, commit the generated file; `codegen.test.ts` fails otherwise.
- Tests that reach the database: `const database = await createTestDatabase()` in `beforeAll`, `await database.destroy()` in `afterAll`. Use `database.app` for the code under test, so a missing grant fails the test. Route tests: `createTestApp({ database: database.app })`; without it every query fails on purpose. Closing the application closes that connection.
- `sodiq_migrator` owns the tables, so row filters do not apply to it: row-filter tests (0.4) must use `database.app`.
- A test needs a scratch table? Create it in the test database as `database.migrator` and grant it; never add a sample table to `db/migrations`.
- 0.3: CI runs `db/setup/local.sql` against a PostgreSQL 18 service on localhost (`psql -U postgres -f db/setup/local.sql`) and sets the two variables of `.env.example`. The tests refuse a database host other than localhost. `pnpm db:codegen` reads `../../.env`, which CI does not have; CI does not need to run it, the verify test covers it. Turborepo: `apps/api/turbo.json` makes `db/migrations`, `.env` and the two variables part of the test cache key.
- 0.5: pg-boss creates its own schema when it starts, and `sodiq_app` cannot create anything. The schema must be installed by the migration user and granted. The same holds for the monthly audit partitions: the application user cannot create them.
- 0.5 and 0.4: `sodiq_app` still has PostgreSQL's default right to create temporary tables and to connect to any database on the server. Harmless for the append-only rule; decide in 0.10 whether to revoke it on Neon.
- 0.10: `sodiq_migrator` and `sodiq_app` must exist on Neon before the first migration (`0001` names `sodiq_app`). The runner holds a session lock, so `DATABASE_MIGRATION_URL` must be Neon's direct connection, not the pooled one. The compiled runner is `apps/api/dist/database/cli.js migrate`; it looks for `db/migrations` four folders above itself, check that this holds in the deployed layout. A second runner waits for the first without a time limit.
- The runner talks to PostgreSQL through `pg` directly, an exception to "Kysely only" that is written in `docs/decisions.md`.
- On Windows `pnpm dev` stops with Ctrl+C twice. Do not build shell commands with a quoted heredoc that contains an apostrophe in Git Bash here; write a script file instead.

The next task is 0.3.

## 4 October 2026: task 0.1 Repository skeleton

Built:

- pnpm workspace with Turborepo: `apps/web`, `apps/api`, `packages/calc`, `packages/timetable-rules`, `packages/shared`.
- `apps/api`: NestJS 12 with the eleven empty modules in `src/modules` and the public route `GET /api/health`.
- `apps/web`: Vite, React, Tailwind CSS, shadcn/ui (Button only). One placeholder page calls the health route and shows "reachable" or "not reachable".
- ESLint, Prettier and Vitest in every package; Playwright with one smoke test; the root scripts named in `CLAUDE.md`. 36 unit and API tests and 1 browser test pass.
- Setup steps in `README.md`; the technical choices in `docs/decisions.md`.

Left out, with the task that brings it:

- Jobs worker in `pnpm dev`: 0.5. `pnpm db:migrate` and `pnpm db:codegen`: 0.2. `pnpm api:client`: 0.4. Until then the three scripts stop with a message.
- Continuous integration: 0.3. `apps/solver`: 5.10. Web feature folders: created with each feature.
- TanStack Router and Query, i18next, AG Grid, Pragmatic drag and drop, Dexie, Socket.IO, Kysely, pg-boss and fast-check are not installed; each comes with the first task that uses it.
- The placeholder page has hard-coded English text and a plain `fetch`. No permission tests and no translations yet (allowed before 0.8c).

The next sessions must know:

- Node 24 is pinned (`.node-version`, `engines`); `pnpm install` refuses another major version. TypeScript stays on 6.0.x. pnpm refuses package versions younger than 24 hours: take the previous version, do not add an exception.
- New shadcn/ui components: `pnpm dlx shadcn@latest add <name> -c apps/web`, then `pnpm format`.
- Do not write files with PowerShell `Set-Content`: it adds CRLF and a byte-order mark. Line endings are LF.
- 0.2: replace the two database stubs in the root `package.json`.
- 0.3: use `.node-version` and `pnpm install --frozen-lockfile`. The browser test needs `playwright install chromium`; the build plan does not say whether CI runs `pnpm test:e2e`, ask the owner. Tests are slow when all packages run at once (timeouts were raised in `apps/api/vitest.config.ts` and `apps/web/src/test-setup.ts`); watch this in CI.
- 0.4: replace `parseHealthResponse` (`packages/shared`) and the `fetch` in `apps/web/src/App.tsx` with the shared schemas and the generated client. Configuration loading replaces the read of `PORT` in `apps/api/src/main.ts` and should also set the host: today the API listens on all network interfaces. Unknown paths give three different error shapes today (NestJS JSON under `/api`, an Express HTML page outside it, the body parser's own errors). Add the lint rule against reading the system clock. If the OpenAPI document is served over HTTP, that is a new route.
- 0.4 to 0.6c add routes before the permission harness of 0.7 exists. Each must be listed for 0.7.
- 0.7: declare `GET /api/health` public on the handler, not by a list of paths (Express also matches `HEAD`, `/API/HEALTH` and `/api/health/`). The harness must find routes from the running application: the health controller is in `src/health/`, outside `modules/`. Requests to unknown paths never reach a guard. The reviewer also advises that public routes do not refresh a session's last-use time.
- Before 0.7 the owner decides one point: `docs/spec/02-roles-and-access.md` says "Every request passes one permission check on the server" and names no public route. If the health route stays public, the spec may need a line (`/spec-change`).
- 0.8a: i18n replaces the placeholder texts, the `lang` and title in `apps/web/index.html`, and the tests that look for English strings. 0.8a and 0.8b review the look (the `nova` preset and the Geist font came from the shadcn CLI).
- Turborepo's `AGENTS.md` generation is off (`agentGuidance: false` in `turbo.json`). Its anonymous telemetry is on by default on each machine; `pnpm exec turbo telemetry disable` turns it off.

The next task is 0.2.

## 3 October 2026

Repository created from the starter pack. Nothing is built yet. The next task is 0.1 in `docs/build-plan.md`.
