import { ROLES, type Role } from './roles.js';

/**
 * docs/spec/02-roles-and-access.md, Rules: "Permissions are a table: rows are
 * roles, columns are actions (view, create, edit, archive, export) per area."
 */
export const ACTIONS = ['view', 'create', 'edit', 'archive', 'export'] as const;

export type Action = (typeof ACTIONS)[number];

/** One area of the table: for each of the 16 roles, the actions it may take. */
export type PermissionRows = Readonly<Record<Role, readonly Action[]>>;

export type PermissionTable = Readonly<Record<string, PermissionRows>>;

/**
 * Makes a table unchangeable while the program runs: its areas, the rows of
 * each area and the list of actions of each row. Code that tries to add an
 * action or an area afterwards fails instead of widening what a role may do.
 */
export function freezeTable<Table extends PermissionTable>(table: Table): Table {
  for (const rows of Object.values(table)) {
    for (const actions of Object.values(rows)) {
      Object.freeze(actions);
    }
    Object.freeze(rows);
  }
  return Object.freeze(table);
}

/**
 * A row for each of the 16 roles: nothing, unless named. The Class teacher
 * (Sinf rahbari) takes the Tutor's row in every area and is never named on
 * its own (task 9.4e, decision 2 of pull request #275, approved by the owner:
 * `02`, Class teacher, "everything the Tutor sees and does for own class";
 * her Teacher work comes from a Teacher assignment she also holds).
 * `permissions.test.ts` pins that the two rows are the same in every area.
 */
function rows(
  named: Partial<Record<Exclude<Role, 'class_teacher'>, readonly Action[]>>,
): PermissionRows {
  return Object.fromEntries(
    ROLES.map((role) => [role, (role === 'class_teacher' ? named.tutor : named[role]) ?? []]),
  ) as PermissionRows;
}

/**
 * The table of the application, fixed in code for the 16 roles. Each task adds
 * the rows of its area with its first route, and writes out an empty list for
 * a role that may do nothing there. The server guard reads it for every
 * request; the menus read the same table.
 *
 * - `branches` (`03`, Branch; task 1.1): the Super Admin creates and edits a
 *   branch ("Only this role creates branches", `02`). The Principal views
 *   everything in the branch and changes nothing (`02`). The Academic Vice
 *   Principal reads the record: the working weekdays are an input of the
 *   timetable (`06`, Building a timetable, step 1; approved knowingly by the
 *   owner, pull request #37, answer 5).
 * - `rooms` (`03`, Building, floor, room; task 1.1): the same three roles; the
 *   Super Admin alone creates, edits and archives buildings, floors and rooms,
 *   and the rooms are an input of the timetable (`06`, step 4). The three
 *   export the lists of buildings and rooms (task 2.2c-1).
 * - `divisions` (`03`, Division and Department; task 1.2): the Super Admin
 *   alone adds, renames and archives divisions and their departments ("Only
 *   this role creates ... divisions", `02`). The Principal views everything;
 *   the Academic Vice Principal reads the list because the department is a
 *   column of the teacher list (`04`) and a filter of the timetable board
 *   (`06`); approved by the owner, pull request #40, answer 5. The three
 *   export the list (task 2.2c-1).
 * - `academic_years` (`03`, Academic year; task 1.3): the Super Admin creates
 *   a year, edits its dates and runs "Start year" (`edge/academic-year`); the
 *   Principal and the Academic Vice Principal view (owner's answer 3,
 *   docs/decisions.md, "Decided ahead for tasks 1.3 to 1.6").
 * - `quarters` (`03`, Quarters, owner: Academic Vice Principal; task 1.3):
 *   the Super Admin and the Academic Vice Principal view and date them; the
 *   Principal views (owner's answer 3).
 * - `current_period` (`03` and `12`, Context: "The branch, academic year
 *   and quarter in use are always shown in the top bar"; task 1.3): every role
 *   reads the year and quarter of its branch for the top bar. The answer holds
 *   the year's name and status and the quarter's dates, nothing personal.
 *   Decided without the owner on pull request #44 (decision 8), flagged on
 *   issue #42.
 * - `day_templates` (`03`, Slot types and day templates, owner: Academic
 *   Vice Principal; task 1.5): slot types and day templates together. The
 *   Super Admin and the Academic Vice Principal view, create, edit and
 *   archive; the Principal views (owner's answer 14).
 * - `calendar` (`03`, Academic calendar, owner: Academic Vice Principal;
 *   task 1.4): days off and special days. The Super Admin and the Academic
 *   Vice Principal view, create, edit and archive; the Principal views
 *   (owner's answer 18).
 * - `settings` (`07`, Editing rules and locks: the edit days are "a setting of
 *   the Academic Vice Principal"; `08`, Early-warning list; `edge/calculation`,
 *   late and skipped per quarter; task 1.6): the settings of a branch and its
 *   setup checklist. The Super Admin and the Academic Vice Principal view and
 *   edit; the Principal views (owner's answers 23 and 24). Travel time between
 *   branches is under `branches` (answer 24).
 * - `subjects` (`05`, Subject and "Grading weights on a subject"; task 2.1):
 *   the school-wide subject list and the weights of the branch. The Super
 *   Admin and every Academic Vice Principal view, create, edit and archive
 *   subjects (owner's answer 4; `02`: the Academic Vice Principal has "Full
 *   edit of ... subjects and their weights"); the Principal views. The three
 *   export the list (task 2.2c-1). A new area for
 *   new routes, decided without the owner on pull request #52 (decision 1),
 *   flagged on issue #42.
 * - `staff` (`04`, Teacher and staff record; task 2.2a): the staff records
 *   of the branch. The Super Admin creates and edits them ("the Super Admin
 *   creates staff accounts", `04`; `edge/people-roles-accounts`, Who can
 *   act); the Academic Vice Principal "sees the teacher list" (`04`) and
 *   edits name, phone and email ("Phone, email and name are changed by the
 *   Super Admin or Academic Vice Principal", Accounts and sign-in), which the
 *   server decides from every current assignment; the Principal views. The
 *   three export the list; the Principal's file leaves out the phone (task
 *   2.2c-1, decision 4 of pull request #58). A new area
 *   for new routes, decided without the owner on pull request #53
 *   (decision 2), confirmed at its review and flagged on issue #42. Its
 *   `edit` covers more than one role may do: the branches and the status
 *   of a person, and every field but name, phone and email, are the Super
 *   Admin's; the server decides that part from every current assignment and
 *   refuses the Academic Vice Principal with 403.
 * - `staff_teaching` (`04`, Academic: subjects with grades, languages of
 *   instruction; task 2.2a): the Super Admin and the Academic Vice Principal,
 *   who "edits a teacher's availability, subjects and grades" (Who can act),
 *   view and edit; the Principal views. Decision 2 of pull request #53. Task
 *   2.2b puts the availability routes here with the same rows (pull request
 *   #57, decision 1).
 * - `vacancies` (`04`, Vacancy; task 2.2b): the Academic Vice Principal
 *   "creates, edits, fills and closes" vacancies (`02`; Who can act) and the
 *   Super Admin does everything every other role can do (`02`): both view,
 *   create, edit and archive (close, reopen and the delete of a vacancy that
 *   never held a load); the Principal views. A new area for new routes,
 *   decided without the owner on pull request #57 (decision 1), confirmed at
 *   its review and flagged on issue #42. The three export the list.
 * - `export` in `rooms`, `divisions`, `subjects`, `staff` and `vacancies`
 *   (task 2.2c-1): `02`, Rules ("columns are actions (view, create, edit,
 *   archive, export)"); `12`, Lists ("Every list ... export"); edge cases,
 *   Who can act: the Principal's "Exports are allowed ... and are logged".
 *   Only the three roles that view these areas gain it. Widening existing
 *   roles, decided without the owner on pull request #58 (decision 2),
 *   confirmed at its review and flagged Look first on issue #42.
 * - `accounts` (`edge/people-roles-accounts`, Who can act: "The Super Admin
 *   creates staff accounts and gives all roles"; `02`: "Only this role
 *   creates ... roles"; task 2.3a): the account section of a staff record.
 *   The Super Admin views, creates an account (`create`) and gives and ends
 *   roles (`edit`); the Principal, who "views everything in the branch"
 *   (`02`), views the section of a record of the branch. The count of
 *   active Super Admins asks `create`, so only the Super Admin reads it. A
 *   new area for new routes, decided without the owner on pull request #62
 *   (decision 4), confirmed at its review and flagged on issue #42.
 * - `head_teachers` (`02`, Head Teachers and Senior Head Teachers; task
 *   2.3b-1): the Head Teacher and Senior Head Teacher appointments of a
 *   branch, view only. The Principal "views everything in the branch"; the
 *   Academic Vice Principal needs the approver of a subject ("Who
 *   approves"); a Senior Head Teacher "Sees the Head Teachers of those
 *   subjects", and a Head Teacher the holders of their own subjects, both
 *   limited to their subjects on the server (`subject-scope.ts`).
 *   Appointing stays in `accounts` `edit`. A new area for new routes,
 *   decided without the owner on pull request #63 (decision 8), confirmed at
 *   its review and flagged on issue #42.
 * - `account_access` (`edge/people-roles-accounts`, Who can act: the
 *   Academic Vice Principal "may reset passwords and lock accounts only for
 *   Teachers, Tutors, Head Teachers and the Head Tutor of his branch";
 *   Accounts and sign-in; task 2.3c-1): the sign-in access of an account of
 *   the branch (lock, unlock, password reset, second-step reset) and the
 *   report of accounts never used. The Super Admin and the Academic Vice
 *   Principal view and edit; the Principal, who "views everything in the
 *   branch" (`02`), views. The server keeps the Academic Vice Principal to
 *   accounts whose every role not ended is one of those four with one in the
 *   branch, and the second-step reset to the Super Admin, decided from every
 *   current assignment. A new area for new routes that widens what the
 *   Academic Vice Principal does, decided without the owner on pull request
 *   #65 (decision 2, Look first), confirmed at its review and flagged on
 *   issue #42.
 * - `students`, `student_contact`, `student_identity`, `student_financial`
 *   (`04`, Student record; `edge/people-roles-accounts`, Personal data and
 *   the audit log; task 2.4a): the student list with the Basic group (name,
 *   UID, class, photo, and sex, grade and start date), its create and edit,
 *   and the three groups of readers. `students`: the Super Admin and the
 *   Academic Vice Principal view, create and edit ("Full edit of students",
 *   `02`); the Principal, the Vice Principal for Spiritual and Moral
 *   Education, the Head Tutor, the Tutor, the Head Teacher and the Senior Head
 *   Teacher view (`02`: each "Sees the student list of the branch" or the
 *   "Full student list across classes and groups"; a Senior Head Teacher in
 *   each branch of a request). The Teacher views the students the teacher
 *   teaches (the members of the classes and groups of the published teaching
 *   load in force), the Basic group only, and no other student; the rows and
 *   the scope are decided in the route (`taught-scope.ts`; task 3.6a, owner's
 *   answer L48 on issue #42, decisions 4, 12 and 14 of pull request #118,
 *   Look first). The Tutor opens the profiles of own classes only (`02`:
 *   "the profiles of own class"; the class scope of task 3.1c,
 *   `class-scope.ts`).
 *   `student_contact`: the Super Admin, the Principal, the Academic Vice
 *   Principal, the Vice Principal for Spiritual and Moral Education, the
 *   Head Tutor and the class Tutor, for the students of own classes only
 *   (task 3.1c, decision 2 of pull request #90, Look first: a widening of an
 *   existing role). `student_identity`: the Super Admin, the Academic Vice
 *   Principal and the Head Tutor; the Principal sees it hidden with a logged
 *   show under `students` `view`. `student_financial`: the Super Admin, the
 *   Academic Vice Principal, the Principal and the Head Tutor, who "reads
 *   every group of every student of the branch" (task 3.6a, owner's answer
 *   L59, decision 5 of pull request #118, Look first). Four new areas
 *   for new routes, decided without the owner on pull request #67 (decision
 *   2, Look first: the Senior Head Teacher reads students of every branch),
 *   confirmed at its review and flagged on issue #42.
 * - `students` `archive` and `student_graduates` (`04`, Movements;
 *   `edge/students-classes-groups`; task 2.4b-1): the Super Admin and the
 *   Academic Vice Principal record a leaving, cancel or undo it, bring a
 *   student back and delete a student created twice ("The Academic Vice
 *   Principal may delete a student only if there is no ... data"); the
 *   Super Admin alone restores a graduated student ("The Super Admin
 *   restores the student to active with a class and a reason"). Decided
 *   without the owner on pull request #68 (decision 2, Look first),
 *   confirmed at its review and flagged on issue #42.
 * - `students` `export` (`edge/people-roles-accounts`, Personal data and
 *   the audit log: "An export contains only what the role may see ... Every
 *   export is logged"; task 2.4b-2): the Super Admin, the Academic Vice
 *   Principal and the Principal ("Exports are allowed, without identity
 *   documents"); the Head Tutor, who "exports every field group of the
 *   branch's students", and the Head Teacher and the Senior Head Teacher, who
 *   "export the Basic fields" (task 3.6a, owner's answer L59); the Tutor, the
 *   students of own classes with every field the Tutor reads (task 3.1c,
 *   decision 3 of pull request #90; task 3.6a, owner's answer L136). The
 *   Spiritual VP is "view only" in `02`; teachers export their own journals
 *   only. Which groups a file holds is decided by the route, per role and per
 *   row (`student-export.ts`; decisions 9, 10, 11 and 15 of pull request
 *   #118, Look first). Decided without the owner on pull request #70
 *   (decision 1, Look first), confirmed at its review and flagged on issue
 *   #42.
 * - `student_diagnostic` (`edge/people-roles-accounts`, Personal data and the
 *   audit log: "The diagnostic test score: the readers of Financial, the Head
 *   Teachers, and the Tutor of the student's class"; task 3.6a, owner's
 *   answer L50): the entrance diagnostic score, read on the record and
 *   written in an export. The Super Admin, the Principal, the Academic Vice
 *   Principal, the Head Tutor, the Head Teacher and the Senior Head Teacher
 *   view it for every student they read; the Tutor for the students of own
 *   classes, decided in the route (`studentReaderOf`). No route declares it.
 *   A new area for an existing field, decided on pull request #118 (decision
 *   6, Look first) and flagged on issue #42.
 * - `relatives` (`04`, Close relatives; `edge/close-relatives`; task 2.5a): the
 *   Parents list and page, the relative record and the phone typed first.
 *   The Super Admin and the Academic Vice Principal view, create and edit
 *   (`edge/people-roles-accounts`: "The Academic Vice Principal creates
 *   student and relative records"; `04`: "The Academic Vice Principal has a
 *   Relatives list"); the Principal views (`02`: "Views everything in the
 *   branch"). The links of a student are written under `students` `edit`
 *   and read on the Relatives tab under `student_contact` `view`. A new area
 *   for new routes, decided without the owner on pull request #72 (decision
 *   4, Look first), confirmed at its review and flagged on issue #42.
 * - `audit_log` (`edge/people-roles-accounts`, Personal data and the audit
 *   log: "The Super Admin reads all; the Principal and Academic Vice
 *   Principal read their branch"; task 2.6a): the Audit log page and the
 *   logged show of its hidden fields. Which entries each reads, and the
 *   scopes of the Super Admin, are decided in the route from every current
 *   assignment. A new area for new routes, decided without the owner on pull
 *   request #75 (decision 2), confirmed at its review and flagged on issue #42.
 * - `classes` (`05`, Class; `edge/students-classes-groups`; task 3.1a): the
 *   Super Admin and the Academic Vice Principal view, create, edit, archive
 *   and export (`02`: "Full edit of students, classes, groups"), the Tutors
 *   of a class included (decision 8); the Principal views and exports (`02`:
 *   "Views everything in the branch"; edge: "Exports are allowed"); the
 *   Vice Principal for Spiritual and Moral Education, the Head Tutor, the
 *   Head Teacher and the Senior Head Teacher view (`02`). The Tutor views
 *   own classes only (`02`: "Own class or classes"; task 3.1c, decision 1 of
 *   pull request #90, Look first: a widening of an existing role); the
 *   Teacher none. A new
 *   area for new routes, decided without the owner on pull request #88
 *   (decision 5, Look first), confirmed at its review and flagged on issue #42.
 * - `groups` (`05`, Group; task 3.2a): the Super Admin and the Academic Vice
 *   Principal view, create, edit, archive and export (`02`: "Full edit of
 *   students, classes, groups"); the Principal views and exports; the Vice
 *   Principal for Spiritual and Moral Education and the Head Tutor view (`02`:
 *   "Views attendance for all classes", "Views all classes"); the Head
 *   Teacher views the groups of own subjects in own branch and the Senior
 *   Head Teacher of own subjects in every branch (`02`, Scope: "For own
 *   subjects in own branch: … groups"); the Tutor views the groups that draw
 *   from own classes (`02`: "Own class or classes"); the Teacher none until
 *   the journal. The scopes are decided in the route (`group-scope.ts`). A
 *   new area for new routes, decided without the owner on pull request #91
 *   (decision 2, Look first), confirmed at its review and flagged on issue #42.
 * - `group_transfers` (`04`, Movements: "Head Teachers move students between
 *   groups of their subjects"; `02`, Head Teacher: "Moves students between
 *   groups of those subjects"; task 3.3a): the Super Admin and the Academic
 *   Vice Principal ("Full edit of students, classes, groups"), the Head
 *   Teacher for own subjects in own branch and the Senior Head Teacher for
 *   own subjects in every branch, decided in the route (`inGroupScope`).
 *   `groups` `edit` would also let them create, place and withdraw. Class
 *   transfers are `classes` `edit`. A new area for new routes, decided
 *   without the owner on pull request #95 (decision 2, Look first),
 *   confirmed at its review and flagged on issue #42.
 * - `class_transfers` (`04`, Movements: "class transfers are done by the Academic Vice
 *   Principal, and by the Head Tutor under the rules below"; `02`, Head Tutor: "Moves students
 *   between classes of the same grade on the branch's transfer dates, at most twice per student
 *   in a year"; task 11.62): `edit` (a class transfer, its change and its cancel) for the Super
 *   Admin, the Academic Vice Principal and the Head Tutor, whose rules (a transfer date, the
 *   same grade, two moves a year, own Head Tutor moves only) are decided in the route from
 *   every current assignment. The undo of a move stays `classes` `edit`. A new area for the
 *   three routes, which were `classes` `edit`; approved by the owner in chat on 12 December
 *   2026 (build plan 11.62, point 2; plan decision 1, Look first).
 * - `transfer_dates` (`03`, Transfer dates: "The Academic Vice Principal and the Super Admin
 *   add and remove them ... The list is shown to the Head Tutor in the move dialog"; task
 *   11.62): `view` for the Super Admin, the Academic Vice Principal and the Head Tutor, `edit`
 *   for the first two. A new area for new routes; approved by the owner in chat on 12 December
 *   2026 (build plan 11.62, point 2; plan decision 2, Look first).
 * - `uid_sets` (`04`, UID sets, The table: "The Super Admin sees the table: each grade's set,
 *   the last number given and the numbers left"; task 11.10): `view` for the Super Admin only.
 *   A new area for a new route; approved by the owner in chat on 13 December 2026 (build plan
 *   11.10; plan decision 13).
 * - `student_cards` (`04`, Student cards: "The Super Admin and the Academic Vice Principal tick
 *   students in the student list and choose Card links"; `02`, Academic Vice Principal: "Makes,
 *   replaces and switches off the card links of the branch's students and downloads their QR
 *   codes"; task 11.64): `view` (the profile's link), `create` (make links), `edit` (replace,
 *   switch off), `export` (the zip and the list) for the Super Admin and the Academic Vice
 *   Principal; a new area for new routes, approved by the owner in chat on 14 December 2026
 *   (build plan 11.64; plan decision 12).
 * - `student_history` (`04`, Profile tabs: History; task 3.3a): the History
 *   tab of a student, for the Super Admin, the Principal, the Academic Vice
 *   Principal, the Tutor (own classes, decided in the route), the Head
 *   Teacher and the Senior Head Teacher; not the Vice Principal for Spiritual
 *   and Moral Education and the Head Tutor, whose tabs `02` lists without
 *   History. A new area for new routes, decided on pull request #95
 *   (decision 9 as changed by correction 3, Look first) and flagged on
 *   issue #42.
 * - `branch_moves` (`edge/students-classes-groups`, "A student moves to
 *   another branch": "The sending Academic Vice Principal releases the
 *   student and the receiving one accepts ... the Super Admin can do both";
 *   task 3.3c): `edit` (release, cancel, accept, decline) for the Super
 *   Admin and the Academic Vice Principal, `view` (the incoming list, the
 *   release on the record) for them and the Principal ("Views everything in
 *   the branch", `02`). A new area for new routes, decided on pull request
 *   #97 (decision 8 as changed by correction 3) and flagged on issue #42.
 * - `student_merges` (`edge/students-classes-groups`, "A student who left
 *   in 2025 is created again as new": "The Super Admin can merge two
 *   records; the older UID survives"; task 3.3d): `edit` (the preview and
 *   the merge) for the Super Admin alone. A new area for new routes, decided
 *   on pull request #98 (decision 10); no role is widened.
 * - `timetable` (`06`, Model, Building a timetable; `edge/timetable`,
 *   Versions and drafts; task 3.4a): the draft versions and their teaching
 *   load. The Super Admin and the Academic Vice Principal view, create, edit
 *   and archive (`02`: "Full edit of ... timetable"; a draft row is deleted
 *   under `archive`); the Principal views (`02`: "Views everything ...
 *   timetables, changes nothing"). The scoped timetable views of the Tutor,
 *   the Head Tutor and the Head Teachers are views of lessons and come with
 *   task 5.9. A new area for new routes, decided on pull request #99
 *   (decision 4) and flagged on issue #42. `export` (task 5.9c-2, pull
 *   request #200, decision 1): Print, PDF and Excel of a version's weekly
 *   pattern, a draft included, for the three roles that view the versions;
 *   `permissions.test.ts` keeps `export` with `view`.
 */
export const PERMISSIONS = freezeTable({
  branches: rows({
    super_admin: ['view', 'create', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view'],
  }),
  rooms: rows({
    super_admin: ['view', 'create', 'edit', 'archive', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
  }),
  divisions: rows({
    super_admin: ['view', 'create', 'edit', 'archive', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
  }),
  academic_years: rows({
    super_admin: ['view', 'create', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view'],
  }),
  quarters: rows({
    super_admin: ['view', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'edit'],
  }),
  day_templates: rows({
    super_admin: ['view', 'create', 'edit', 'archive'],
    principal: ['view'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive'],
  }),
  /**
   * `bell_schedules` (task 11.41; `03`, Bell schedule, owner: Academic Vice Principal; approved
   * by the owner with the spec change of 2 December 2026, stop-list item 5): the soats of the
   * branch in versions from a date. Viewed by the readers of `day_templates`; a version is
   * created by the Super Admin and the Academic Vice Principal, as day templates are. A version
   * is never edited or archived: a later one replaces it.
   */
  bell_schedules: rows({
    super_admin: ['view', 'create'],
    principal: ['view'],
    academic_vice_principal: ['view', 'create'],
  }),
  calendar: rows({
    super_admin: ['view', 'create', 'edit', 'archive'],
    principal: ['view'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive'],
  }),
  settings: rows({
    super_admin: ['view', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'edit'],
  }),
  /**
   * `school_settings` (task 9.4f, pull request #276): the settings of the whole school, for the
   * Super Admin alone. A new area for new routes, approved by the owner (answer A on the pull
   * request); no role is widened. Today it holds the parents' digest (task 11.5); the setting
   * "Rating exams in grades 0–4" and its routes were removed by the owner's spec change of
   * 10 November 2026 (rating exams in grades 2–11, no setting), with no right changed.
   */
  school_settings: rows({
    super_admin: ['view', 'edit'],
  }),
  /**
   * `demo_clock` (task 10.5, pull request #280): the demo time of the test environment, read
   * and moved forward by the Super Admin alone. A new area for new routes, approved by the owner
   * in chat on 4 November 2026 (stop-list item 5); no role is widened. The routes answer
   * `demo_clock_off` wherever `DEMO_CLOCK` is not 1, which is everywhere but the test
   * environment.
   */
  demo_clock: rows({
    super_admin: ['view', 'edit'],
  }),
  /**
   * `monitoring` (pull request #361): the Feedback reports page and its handled mark, and the
   * System status page, school-wide, for the Super Admin alone. A new area for new routes,
   * approved by the owner in the session of 19 November 2026 (stop-list item 5; `docs/decisions.md`);
   * no role is widened.
   */
  monitoring: rows({
    super_admin: ['view', 'edit'],
  }),
  /**
   * `integration_keys` (task 10.9, pull request #368): the Integration keys page of the Super
   * Admin, school-wide. `02`, Integration keys: "Only the Super Admin creates keys, changes their
   * people and end date, and revokes them"; revoke is an edit. A new area for new routes,
   * approved by the owner in chat on 21 November 2026 (stop-list item 5, build plan 10.9); no
   * role gains a right.
   */
  integration_keys: rows({
    super_admin: ['view', 'create', 'edit'],
  }),
  /**
   * `assistant` (task 11.12, pull request #374): opening the chat panel of the assistant (`02`,
   * Assistant). A new area for new routes, approved by the owner in chat on 21 November 2026
   * (stop-list item 5, build plan 11.12): `view` for the Super Admin; the Academic Vice
   * Principal (11.13) and the Teacher (11.14) came with their tasks. No role gains any other
   * right: through the assistant a person does only what their chosen role already allows, on
   * the actions of the list fixed in code (`assistant-routes.ts`).
   */
  assistant: rows({
    super_admin: ['view'],
    // Task 11.13: approved by the owner in chat on 21 November 2026 (stop-list item 5).
    academic_vice_principal: ['view'],
    // Task 11.14: approved by the owner in chat on 21 November 2026 (stop-list item 5).
    teacher: ['view'],
  }),
  /**
   * `past_marks` (task 11.26; `10`, Past marks from before go-live: "By the Super Admin, and by
   * the Academic Vice Principal for their own branch"; `02`, Academic Vice Principal). A new area
   * for new routes, approved by the owner in chat on 25 November 2026 (stop-list item 5, build
   * plan 11.26), that area only: `view` (the list of uploads and the template), `create` (upload,
   * preview, confirm), `archive` (withdrawal). No other role reads past marks (`10`, Where they
   * never appear).
   */
  past_marks: rows({
    super_admin: ['view', 'create', 'archive'],
    academic_vice_principal: ['view', 'create', 'archive'],
  }),
  /**
   * `subject_codes` (task 11.27; `09`, Codes: "The Super Admin switches codes on for chosen
   * subjects"; `02`, Super Admin "switches codes on or off for a subject" and Academic Vice
   * Principal "subjects (except the codes switch)"). A new area for one new route, approved by
   * the owner in chat on 25 November 2026 (stop-list item 5, build plan 11.27), that switch only.
   * The switch is read with the subject (`subjects` `view`).
   */
  subject_codes: rows({
    super_admin: ['edit'],
  }),
  /**
   * `subscriptions` (task 11.28; `03`, Subscriptions: "The Super Admin keeps one list of what the
   * school pays for regularly. … No other role sees it"; `02`, Super Admin "keeps the list of the
   * school's subscriptions"). A new area for new routes, approved by the owner in chat on 28
   * November 2026 (stop-list item 5, build plan 11.28): view, create, edit (edit and "Renewed") and
   * archive (cancel and restore) for the Super Admin alone. No role gains a right.
   */
  subscriptions: rows({
    super_admin: ['view', 'create', 'edit', 'archive'],
  }),
  subjects: rows({
    super_admin: ['view', 'create', 'edit', 'archive', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive', 'export'],
  }),
  staff: rows({
    super_admin: ['view', 'create', 'edit', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'edit', 'export'],
  }),
  /**
   * `tutor_contacts` (task 11.47; owner, 3 December 2026, approved in chat, stop-list item 5):
   * the name and phone of the Tutor (the Class teacher in grades 0–4, an acting one while acting)
   * of the classes of a journal or a lesson. `view` for every role that opens a journal or a
   * lesson as a teacher of it (Teacher, Tutor and so Class teacher, Head Teacher, Senior Head
   * Teacher), the route deciding for the person, whatever role is chosen, the classes they teach
   * on the year's day or substitute in today; and for the readers of `staff` (Super Admin,
   * Principal, Academic Vice Principal), every class of the branch, as they read every staff
   * phone today. No other field of the record, no staff list.
   */
  tutor_contacts: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    tutor: ['view'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
    teacher: ['view'],
  }),
  staff_teaching: rows({
    super_admin: ['view', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'edit'],
  }),
  vacancies: rows({
    super_admin: ['view', 'create', 'edit', 'archive', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive', 'export'],
  }),
  accounts: rows({
    super_admin: ['view', 'create', 'edit'],
    principal: ['view'],
  }),
  account_access: rows({
    super_admin: ['view', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'edit'],
  }),
  head_teachers: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
  }),
  students: rows({
    super_admin: ['view', 'create', 'edit', 'archive', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive', 'export'],
    spiritual_vice_principal: ['view'],
    head_tutor: ['view', 'export'],
    tutor: ['view', 'export'],
    senior_head_teacher: ['view', 'export'],
    head_teacher: ['view', 'export'],
    teacher: ['view'],
  }),
  student_contact: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    spiritual_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view'],
  }),
  student_identity: rows({
    super_admin: ['view'],
    academic_vice_principal: ['view'],
    head_tutor: ['view'],
  }),
  student_financial: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    head_tutor: ['view'],
  }),
  student_diagnostic: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
  }),
  student_graduates: rows({
    super_admin: ['edit'],
  }),
  student_history: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    tutor: ['view'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
  }),
  classes: rows({
    super_admin: ['view', 'create', 'edit', 'archive', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive', 'export'],
    spiritual_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
  }),
  groups: rows({
    super_admin: ['view', 'create', 'edit', 'archive', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive', 'export'],
    spiritual_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
  }),
  group_transfers: rows({
    super_admin: ['edit'],
    academic_vice_principal: ['edit'],
    senior_head_teacher: ['edit'],
    head_teacher: ['edit'],
  }),
  class_transfers: rows({
    super_admin: ['edit'],
    academic_vice_principal: ['edit'],
    head_tutor: ['edit'],
  }),
  transfer_dates: rows({
    super_admin: ['view', 'edit'],
    academic_vice_principal: ['view', 'edit'],
    head_tutor: ['view'],
  }),
  uid_sets: rows({
    super_admin: ['view'],
  }),
  student_cards: rows({
    super_admin: ['view', 'create', 'edit', 'export'],
    academic_vice_principal: ['view', 'create', 'edit', 'export'],
  }),
  branch_moves: rows({
    super_admin: ['view', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'edit'],
  }),
  student_merges: rows({
    super_admin: ['edit'],
  }),
  timetable: rows({
    super_admin: ['view', 'create', 'edit', 'archive', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive', 'export'],
  }),
  /**
   * The read-only timetable views by class, teacher, room and the whole branch
   * (task 5.9a, pull request #197, decisions 2 and 3): 06, Views and outputs.
   * The route decides the scope of each role for every request: the whole
   * branch for the Super Admin, the Principal and both Vice Principals; the
   * school and every class for the Head Tutor; own classes, not the school,
   * for the Tutor and the Class teacher (task 11.48); the teachers of their subjects, in those subjects, for the Head
   * Teachers; and everyone's own teacher view. `export` (task 5.9c-1, pull
   * request #199, decision 2): Print, PDF and Excel of the same views, in the
   * same scope; `permissions.test.ts` keeps the two rows equal.
   */
  timetable_views: rows({
    super_admin: ['view', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
    spiritual_vice_principal: ['view', 'export'],
    head_tutor: ['view', 'export'],
    tutor: ['view', 'export'],
    senior_head_teacher: ['view', 'export'],
    head_teacher: ['view', 'export'],
    teacher: ['view', 'export'],
  }),
  /**
   * The journals (task 6.2, pull request #210, decision 2, Look first): 07, Who
   * can do what. View only until entry comes (6.3, 8.1 to 8.4). The route
   * decides the scope of each role for every request (`journal-scope.ts`):
   * every journal of the branch for the Super Admin, the Principal and the
   * Academic Vice Principal; every journal of the branch, the attendance
   * columns and average only, for the Vice Principal for Spiritual and Moral
   * Education and the Head Tutor ("the last two see attendance"); own subjects
   * for the Head Teachers; the journals of own classes and of the groups that
   * draw from them, own rows only, for the Tutor; and for the Teacher the
   * journals they own on a quarter's reference date, whole, and the lessons
   * they owned or substituted elsewhere (decision 3 with review correction 1).
   *
   * `edit` (task 6.3, pull request #211, decision 1 as changed by review
   * correction 1, Look first): the Teacher ("Enters and edits in own
   * journals"; a substitute is a teacher, 06), the Tutor ("Enters attendance
   * in own Ma'naviyat soati and Homework slot journals"), the Academic Vice
   * Principal ("corrects with a reason", 8.4) and the Super Admin. The route
   * decides the lesson for every request (`attendance-entry.ts`): only the
   * lessons the person teaches or owns, whatever the role.
   *
   * `export` (task 8.9, pull request #227, decision 1, Look first): the nine
   * readers (07: "Export to Excel and PDF, and print, for a month or a
   * quarter"); a file is written from the reader's own grid answer, and a
   * substitute's or orphan lesson's reading exports nothing ("teachers export
   * their own journals"). The branch export is for the Super Admin, the
   * Principal and the Academic Vice Principal (decision 3), in the route.
   */
  journal: rows({
    super_admin: ['view', 'edit', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'edit', 'export'],
    spiritual_vice_principal: ['view', 'export'],
    head_tutor: ['view', 'export'],
    tutor: ['view', 'edit', 'export'],
    senior_head_teacher: ['view', 'export'],
    head_teacher: ['view', 'export'],
    teacher: ['view', 'edit', 'export'],
  }),
  /**
   * The writes of a journal's rating exam: its date, total, "not held" and entries (the owner,
   * 26 December 2026). The roles of `journal` edit and the Head Teacher and Senior Head Teacher,
   * who oversee the exam of their subjects' journals as the Academic Vice Principal does (the
   * date, the total, a correction with a reason); "exempt" and "not held" stay the Academic Vice
   * Principal's, and every scope is decided in the route.
   */
  journal_rating: rows({
    super_admin: ['edit'],
    academic_vice_principal: ['edit'],
    tutor: ['edit'],
    senior_head_teacher: ['edit'],
    head_teacher: ['edit'],
    teacher: ['edit'],
  }),
  /**
   * The support view of one student, journal and date (task 8.9, pull
   * request #227, decision 2, Look first): edge/journal, "My grade
   * disappeared". It shows refusals and values an exemption hides; the
   * Academic Vice Principal corrects, unlocks and grants exemptions.
   */
  journal_support: rows({
    super_admin: ['view'],
    academic_vice_principal: ['view'],
  }),
  /**
   * The reasons of a student's absence (task 6.3, pull request #211, decision
   * 6, Look first): edge/journal, "A Tutor records why a student was absent":
   * "The class Tutor and the Academic Vice Principal can edit it until the
   * quarter closes. Teachers see the category only." Read by the roles who
   * see attendance (07: the Principal, the Vice Principal for Spiritual and
   * Moral Education, the Head Tutor) and the Tutor (own classes, decided in
   * the route); Teachers and Head Teachers see the category in the journal.
   */
  absence_reasons: rows({
    super_admin: ['view', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'edit'],
    spiritual_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view', 'edit'],
  }),
  /**
   * Exemptions (task 8.5, pull request #223, decision 1, Look first): `07`,
   * Granted by: "The Academic Vice Principal of the branch, and the Super
   * Admin ... No other role can create, change or request an exemption";
   * `edge/exemptions`: the detail and the document "are for the Academic Vice
   * Principal, Principal and Super Admin". Teachers and Tutors read kind,
   * dates and scope through the journal and the teaching home.
   */
  exemptions: rows({
    super_admin: ['view', 'create', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'create', 'edit'],
  }),
  /**
   * Lesson plans (task 7.1a, pull request #212, decision 2, Look first):
   * edge/lesson-plans, "Who may read a plan?": "The owner; teachers with the
   * same subject and grade in their profile; the subject's Head Teacher and
   * Senior Head Teacher; the Academic Vice Principal, Principal and Super
   * Admin ... Only the owner edits." The owner, 5 December 2026: a teacher
   * reads own plans only, no colleague's by the profile. The route decides the
   * scope for every request (`plan-scope.ts`); `edit` is the Teacher's, the plan's owner in
   * the route, and the Super Admin's as the table holds for every area
   * (`checkTable`), which the route refuses with `plan_scope` as it owns no
   * plan. The Tutor reads topic and homework through the journal (8.8);
   * a substitute's reading of one item is 7.1b's. Task 8.8 (decision 2, Look
   * first): `export` for the six readers: `edge/lesson-plans`: "Plans export
   * to PDF and Excel with their marks"; a reader exports only the plans the
   * route lets them read.
   */
  plans: rows({
    super_admin: ['view', 'edit', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
    senior_head_teacher: ['view', 'export'],
    head_teacher: ['view', 'export'],
    teacher: ['view', 'edit', 'export'],
  }),
  /**
   * The plan reports (task 8.8, pull request #226, decision 1, Look first):
   * `09`, Reports: "Completeness. For each teacher, department and branch";
   * "Progress"; "Edit requests". `02`: the Academic Vice Principal
   * "Analytics", the Head Teacher "Oversees the subjects given to them", the
   * Principal views. The route decides the scope: the branch, or own subjects.
   */
  plan_reports: rows({
    super_admin: ['view', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
    senior_head_teacher: ['view', 'export'],
    head_teacher: ['view', 'export'],
  }),
  /**
   * The plan window (task 7.2, pull request #215, decision 1, Look first):
   * `02`: the Academic Vice Principal "Opens the lesson plan window"; `09`:
   * "can extend the window for one teacher". Every reader of plans sees the
   * windows; the Principal changes nothing.
   */
  plan_windows: rows({
    super_admin: ['view', 'create', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'create', 'edit'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
    teacher: ['view'],
  }),
  /**
   * Plan edit requests (task 7.2, decision 1, Look first): `create` sends a
   * request of an own plan (the Teacher; the Super Admin by `checkTable`,
   * refused `plan_scope` as it owns no plan); `edit` decides one: `02`, the
   * Head Teacher "Approves ... requests to edit a lesson plan after the
   * window, for those subjects", the Senior Head Teacher "Everything a Head
   * Teacher can do", the Academic Vice Principal "can approve any plan edit
   * request"; the Super Admin decides an Academic Vice Principal's own. The
   * route routes and refuses the own (`access/request-routing.ts`).
   */
  plan_requests: rows({
    super_admin: ['view', 'create', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'edit'],
    senior_head_teacher: ['view', 'edit'],
    head_teacher: ['view', 'edit'],
    teacher: ['view', 'create'],
  }),
  /**
   * Master plans (task 7.3, pull request #216, decision 2, Look first): `02`,
   * the Head Teacher "Keeps master plans", the Senior Head Teacher "Can keep a
   * master plan for all branches"; `09`: "For subjects with no Head Teacher,
   * the Academic Vice Principal can keep it". Every reader of plans reads
   * them (a teacher copies one). The route decides the keeper from the posts
   * in force (decision 3).
   */
  plan_masters: rows({
    super_admin: ['view', 'create', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'create', 'edit'],
    senior_head_teacher: ['view', 'create', 'edit'],
    head_teacher: ['view', 'create', 'edit'],
    teacher: ['view'],
  }),
  /**
   * Unlock requests of the journal (task 8.4, pull request #222, decision 5,
   * Look first): `07`, Editing rules and locks: "To change a locked lesson the
   * teacher sends an unlock request"; `02`, Head Teachers: "Approves unlock
   * requests", "Own requests" (an Academic Vice Principal's own go to the Super
   * Admin); `edge/journal`: a Tutor's lesson is unlocked by the Academic Vice
   * Principal. The Principal reads, as for plan requests. The route routes,
   * scopes and refuses the own.
   */
  journal_unlocks: rows({
    super_admin: ['view', 'create', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'create', 'edit'],
    senior_head_teacher: ['view', 'create', 'edit'],
    head_teacher: ['view', 'create', 'edit'],
    teacher: ['view', 'create'],
    tutor: ['view', 'create'],
  }),
  /**
   * The branch-wide extension of the edit period (task 8.4, decision 5, Look
   * first): `edge/system-behaviour`: "The Academic Vice Principal extends the
   * edit period for a date range for the whole branch in one logged action";
   * `02`, Super Admin: every other action of the Academic Vice Principal.
   */
  journal_extensions: rows({
    super_admin: ['view', 'create'],
    principal: ['view'],
    academic_vice_principal: ['view', 'create'],
  }),
  /**
   * The counts per teacher of the lesson status (task 8.7, pull request #225,
   * decision 1, Look first): `07`, Lesson status: "Head Teachers and the
   * Academic Vice Principal see the same counts per teacher; they feed the
   * journal discipline report"; `02`: the Principal views the analytics, the
   * Senior Head Teacher does what a Head Teacher does; `edge/journal`: "The
   * Head Tutor sees the Tutors' journal discipline, read only". The route
   * decides the scope: the branch, own subjects, the Tutor subjects. `export` (task 9.3b-2,
   * decision 1, approved by the owner on pull request #260): 8.7 decision 6, the report "gets its
   * export", for the six readers.
   */
  journal_discipline: rows({
    super_admin: ['view', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
    senior_head_teacher: ['view', 'export'],
    head_teacher: ['view', 'export'],
    head_tutor: ['view', 'export'],
  }),
  /**
   * Orphan lessons (task 8.7, decision 1, Look first): `edge/journal`, "A
   * teacher leaves the school with incomplete lessons. They go to an 'orphan
   * lessons' list. The Academic Vice Principal assigns a teacher to complete
   * them, with a reason." The Principal reads, as for unlocks.
   */
  journal_orphans: rows({
    super_admin: ['view', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'edit'],
  }),
  /**
   * The closing checklist of a quarter (task 9.2a, pull request #229, decision
   * 2, Look first): `07`, Editing rules and locks: "The Academic Vice
   * Principal closes a quarter, using the checklist"; `02`: the Super Admin
   * does everything every other role can, the Principal views everything in
   * the branch and changes nothing. `edit`: the decisions on flagged
   * results, "end them all" of the open plan periods and "remind". A new area
   * for new routes; no role is widened.
   */
  quarter_closing: rows({
    super_admin: ['view', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'edit'],
  }),
  /**
   * "Apply with a reason" of the "recalculate and compare" tool (task 9.2c, pull request #231,
   * decision 10, Look first): `edge/calculation`, "A bug is found after results were closed and
   * exported": "Applying them is a separate action with a reason"; `edge/system-behaviour`: a
   * change to the calculation needs the owner's sign-off, and the Super Admin is the owner's
   * post. The list itself is `quarter_closing` `view`. A new area for a new route.
   */
  results_recalculation: rows({
    super_admin: ['edit'],
  }),
  /**
   * The rating (task 9.3a, plan decision 1, Look first): `08`, Rating, "Who sees it": "Teacher
   * of the subject, Head Teacher, Tutor of the class, management"; "Tutor, Head Tutor,
   * management"; "Management"; `02`, Teacher: "Rating". Management is the Super Admin, the
   * Principal and the Academic Vice Principal; the Vice Principal for Spiritual and Moral
   * Education is given attendance only (`02`). `export`: the Excel file of a list, with the
   * role's own rows. The route decides which lists: own subjects, own journals, own classes. A
   * new area for new routes; no role is widened.
   */
  rating: rows({
    super_admin: ['view', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
    head_tutor: ['view', 'export'],
    tutor: ['view', 'export'],
    senior_head_teacher: ['view', 'export'],
    head_teacher: ['view', 'export'],
    teacher: ['view', 'export'],
  }),
  /**
   * The early-warning list (task 9.4a, plan decision 1, Look first): `08`, Early-warning list,
   * "Who sees it": "A teacher for own journals; a Tutor for own class in all subjects; a Head
   * Teacher for own subjects; a Senior Head Teacher for own subjects in every branch; the Head
   * Tutor and the Vice Principal for Spiritual and Moral Education for attendance; the Academic
   * Vice Principal and Principal for the branch"; `02`, Head Teacher, Scope: "the early-warning
   * list". `edit`: "A Tutor or teacher can add a staff-only note ... and mark the entry as
   * handled", and the Super Admin, who can do everything every other role can (`02`). The route
   * decides the scope and the reasons shown. A new area for new routes; no role is widened.
   */
  early_warning: rows({
    super_admin: ['view', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    spiritual_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view', 'edit'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
    teacher: ['view', 'edit'],
  }),
  /**
   * The attendance of classes today on the home pages (task 9.4b, plan decision 1, Look first):
   * `08`, Home pages by role: the Tutor's "Own class: ... who is absent now, attendance percent
   * for the day and week"; the Head Tutor's and the Spiritual Vice Principal's "Attendance of all
   * classes today, classes below a set percent"; the Super Admin, who can do everything (`02`).
   * The Tutor reads own classes (class-scoped); the route answers the names of "absent now" only
   * for own classes and the Super Admin (review correction 3). A new area for a new route.
   */
  attendance_today: rows({
    super_admin: ['view'],
    spiritual_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view'],
  }),
  /**
   * The Class attendance page (task 11.50; the proposed `07` text, Class attendance: "Who opens
   * it: the Tutor and the Class teacher, own classes only; the Head Tutor, the Academic Vice
   * Principal, the Principal and the Super Admin, every class of the branch"). Approved by the
   * owner in chat on 5 December 2026 (stop item 5): the attendance marks each of them reads through
   * the journal and the reasons they read through `absence_reasons`; no role reads or edits
   * more. The Spiritual Vice Principal was not named (plan decision 3, Look first). The Tutor
   * reads own classes (class-scoped, decided in the route). A new area for a new route.
   */
  class_attendance: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view'],
  }),
  /**
   * The comments on a student and the notes not tied to a lesson (task 11.53; `04`, Comments
   * tab and the Student comments page, Notes on a student; approved by the owner in chat on 6
   * December 2026, stop-list item 5). Read by the Super Admin, the Principal, the Academic Vice
   * Principal and the Head Tutor for every student of the branch, and by the Tutor (and so the
   * Class teacher) for the students of own class (class-scoped, decided in the route). The
   * first four write notes (`create`), edit their own (`edit`, the author only, decided in the
   * route) and archive and restore (`archive`: the author; the Academic Vice Principal and the
   * Super Admin any note, decided in the route). The Principal's write is the one named in
   * `PRINCIPAL_WRITE_AREAS`. A new area for new routes.
   */
  student_comments: rows({
    super_admin: ['view', 'create', 'edit', 'archive'],
    principal: ['view', 'create', 'edit', 'archive'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive'],
    head_tutor: ['view', 'create', 'edit', 'archive'],
    tutor: ['view'],
  }),
  /**
   * Comments for the tutor (task 11.59; `07`, Entering data, Comments; `08`, the Tutor row;
   * approved by the owner in chat on 10 December 2026, stop-list item 5). `view`: the open ones of
   * the Tutor's (and so the Class teacher's) own classes on the home; `edit`: their resolution, by
   * the Tutor or Class teacher of the student's class today only (class-scoped, decided in the
   * route). The Super Admin has both by the table's rule ("Everything every other role can do"),
   * and the route resolves for an own-class assignment only, so the Super Admin, like the Head
   * Tutor, the Academic Vice Principal and the Principal, reads them on the Comments tab and the
   * Student comments page (`student_comments`) and resolves none. A new area for new routes.
   */
  tutor_comments: rows({
    super_admin: ['view', 'edit'],
    tutor: ['view', 'edit'],
  }),
  /**
   * Reports that a student is not in a group or class (task 11.56; `07`, Entering data: Not in
   * this group; `05`, Roster reports; approved by the owner in chat on 7 December 2026, stop-list
   * item 5). `create`: whoever may enter the lesson sends one (the Teacher, the Tutor and so the
   * Class teacher, and the Academic Vice Principal and the Super Admin of a lesson they teach;
   * the lesson's scope decided in the route). `view` and `edit` (the handled mark): the Super
   * Admin and the Academic Vice Principal every report of the branch, the Head Teacher and the
   * Senior Head Teacher those of own subjects (decided in the route). A new area for new routes.
   */
  roster_reports: rows({
    super_admin: ['view', 'create', 'edit'],
    academic_vice_principal: ['view', 'create', 'edit'],
    senior_head_teacher: ['view', 'edit'],
    head_teacher: ['view', 'edit'],
    teacher: ['create'],
    tutor: ['create'],
  }),
  /**
   * The branch summary of the Principal's and the Super Admin's home (task 9.4b, plan decision
   * 1, Look first): `08`, Home pages by role, "Branch summary: students, staff, attendance today,
   * results by grade". Counts and means only, no names. A new area for a new route.
   */
  branch_summary: rows({
    super_admin: ['view'],
    principal: ['view'],
  }),
  /**
   * The attendance report of `08`, Analytics (task 9.3b-2, decision 1, Look first, approved by
   * the owner on pull request #260): `02`, the Academic Vice Principal "Analytics", the Principal
   * "analytics", the Spiritual Vice Principal "attendance analytics", the Head Tutor "attendance by
   * class and by tutor", the Tutor "attendance per lesson and daily attendance in percent" (own
   * classes, class-scoped). `export` follows `view`. A new area for new routes.
   */
  attendance_report: rows({
    super_admin: ['view', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
    spiritual_vice_principal: ['view', 'export'],
    head_tutor: ['view', 'export'],
    tutor: ['view', 'export'],
  }),
  /**
   * The results table and subject mastery of `08`, Analytics (task 9.3b-2, decision 1, Look
   * first, approved by the owner): management; the Head Teachers for own subjects; `08`, Rating,
   * the class across subjects for the "Tutor, Head Tutor, management". The route decides the
   * scope: own-subject columns for the Head Teachers, own classes for the Tutor (class-scoped),
   * and subject mastery is refused to the Head Tutor (9.3a decision 4). A new area for new routes.
   */
  results_reports: rows({
    super_admin: ['view', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
    senior_head_teacher: ['view', 'export'],
    head_teacher: ['view', 'export'],
    head_tutor: ['view', 'export'],
    tutor: ['view', 'export'],
  }),
  /**
   * The timetable load report (task 9.3b-2, decision 1, Look first, approved by the owner): `06`,
   * Views and outputs, "Load report"; `08`, Analytics, "Timetable load"; management of the
   * branch. A new area for a new route.
   */
  timetable_load: rows({
    super_admin: ['view', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'export'],
  }),
  relatives: rows({
    super_admin: ['view', 'create', 'edit'],
    principal: ['view'],
    academic_vice_principal: ['view', 'create', 'edit'],
  }),
  /**
   * The Parent accounts of relatives (task 11.1, pull request #292): the slips of a class, the
   * reset of a parent's password, the account part of the Parent page (`view`, `create`), and
   * the report of Parent accounts never used (`export`). Task 11.39 (the owner's spec change of 2
   * December 2026, build plan 11.39, item 5) removes the report: `view` also reads the family
   * account's state and Telegram on the Parents list, with its filters, and `export` is the
   * Parents list's Excel file; no row changes. Approved by the owner on 6 November
   * 2026 with the spec change (build plan 11.1, stop-list item 5): the Super Admin, and the
   * Academic Vice Principal for relatives linked to a student of the branch of the request,
   * which each route checks. `10`, Signing in: "The Academic Vice Principal (own branch) and the
   * Super Admin print first-password slips". The `parent` row is empty: a parent session is
   * refused by the guard on every route but its own account's.
   */
  parent_accounts: rows({
    super_admin: ['view', 'create', 'export'],
    academic_vice_principal: ['view', 'create', 'export'],
  }),
  /**
   * The Parent logins made again (task 11.31, pull request #419; `edge/people-roles-accounts`,
   * the attempt limit: "made again once by the Super Admin, from a preview of old and new
   * logins"): the preview (`view`) and the confirm that renames them (`edit`). A new area for
   * new routes, approved by the owner with the spec change of 30 November 2026 (build plan 11.31,
   * stop-list item 5: "the action for the Super Admin only"); `parent_accounts` also lets the
   * Academic Vice Principal in. No role is widened.
   */
  parent_logins: rows({
    super_admin: ['view', 'edit'],
  }),
  /**
   * Brothers and sisters under one responsible relative (task 11.33, pull request #421;
   * `edge/close-relatives`, "Brothers and sisters have different responsible relatives"): the
   * list of families whose main contacts differ (`view`) and the confirm that makes the chosen
   * relative the main contact of every child (`edit`). A new area for new routes, approved by
   * the owner with the spec change of 30 November 2026 (build plan 11.33, item 5: "the page for
   * the Super Admin and the Academic Vice Principal (own branch) only"); the Academic Vice
   * Principal fixes one family of the branch at a time, which the route checks.
   */
  families: rows({
    super_admin: ['view', 'edit'],
    academic_vice_principal: ['view', 'edit'],
  }),
  /**
   * The switch to family accounts (task 11.34, pull request #422; `edge/close-relatives`, last
   * row): the preview (`view`) and the one confirm that switches off the accounts of relatives
   * responsible for no active student (`edit`). A new area for new routes, approved by the owner
   * with the spec change of 30 November 2026 (build plan 11.34, item 5: "the switch for the Super
   * Admin only"); `parent_accounts` and `families` also let the Academic Vice Principal in.
   */
  family_accounts: rows({
    super_admin: ['view', 'edit'],
  }),
  /**
   * The parent portal (task 11.2, pull request #294): the pages of the own children of a
   * Parent account, read only (`10`, What parents see). Approved by the owner on 6 November
   * 2026 with the spec change (build plan 11.2, stop-list item 5): "the permission area
   * `portal` (view only) for the `parent` role, limited to the child scope ...; no staff
   * role has it". A route of the area is declared `@PortalChild()`: the guard lets in a parent
   * session only, and the route checks the child scope on every request. Not given to the
   * Super Admin (`OWN_FAMILY_AREAS`): `edge/close-relatives`, "the staff account does not
   * show the parent view".
   */
  portal: rows({
    parent: ['view'],
  }),
  /**
   * The send log of the parents' digest (task 11.5, pull request #299; `10`, The parents' digest,
   * Sending: "Every digest is kept in a send log (to whom, for which children, when, delivered or
   * not) that the Super Admin can read"). A new area for a new route, approved by the owner on
   * 6 November 2026 (build plan 11.5, stop-list item 5): "a new area `digest_log`, view" for the
   * Super Admin only. No role is widened.
   */
  digest_log: rows({
    super_admin: ['view'],
  }),
  /**
   * Announcements and events (task 11.7, pull request #306; `11`, Announcements and events:
   * "News and events for chosen audiences, with a calendar"). Approved by the owner on
   * 7 November 2026 (build plan 11.7, stop-list item 5): written (create, edit, archive) by the
   * Super Admin for any audience and by the Academic Vice Principal and the Vice Principal for
   * Spiritual and Moral Education for audiences of the branch of the request (`02`, Spiritual
   * VP: "Events in Release 2"), which each route checks; `view` is the authors' list. The
   * Principal changes nothing (`edge/people-roles-accounts`) and reads through the feed only.
   */
  announcements: rows({
    super_admin: ['view', 'create', 'edit', 'archive'],
    academic_vice_principal: ['view', 'create', 'edit', 'archive'],
    spiritual_vice_principal: ['view', 'create', 'edit', 'archive'],
  }),
  /**
   * What is addressed to a staff member (task 11.7, plan decisions 3 and 4, Look first): the
   * approval's "every other role, the Principal included, only reads what is addressed to it",
   * a second area so that reading one's own does not read all. Every staff role; the route
   * decides what is addressed to the account. A parent reads through the portal; a student has
   * no sign-in.
   */
  announcements_feed: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    spiritual_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
    teacher: ['view'],
    hr: ['view'],
    nurse: ['view'],
    psychologist: ['view'],
    librarian: ['view'],
  }),
  /**
   * The Super Admin's forced delete of a dated lesson and its restore within
   * 30 days, and the store of forced deletes (task 5.8b, pull request #195,
   * decision 10): 06, Protection: "Forced delete is for Super Admin only, with
   * a typed reason." 5.8c adds buildings, floors and rooms.
   */
  forced_deletes: rows({
    super_admin: ['view', 'edit'],
  }),
  audit_log: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
  }),
  /**
   * The personal data report of a student, a relative or a staff member
   * (task 2.6b, pull request #76, decision 3): edge-cases/people-roles-accounts,
   * Personal data and the audit log: "The Super Admin can produce a personal
   * data report per person". Producing one is an export and is logged.
   */
  personal_data_report: rows({
    super_admin: ['export'],
  }),
  current_period: rows({
    super_admin: ['view'],
    principal: ['view'],
    academic_vice_principal: ['view'],
    spiritual_vice_principal: ['view'],
    head_tutor: ['view'],
    tutor: ['view'],
    senior_head_teacher: ['view'],
    head_teacher: ['view'],
    teacher: ['view'],
    student: ['view'],
    parent: ['view'],
    hr: ['view'],
    nurse: ['view'],
    psychologist: ['view'],
    librarian: ['view'],
  }),
} as const satisfies PermissionTable);

export type Area = keyof typeof PERMISSIONS;

/** Whether the table gives the role this action in this area. An unknown area gives nothing. */
export function permits(table: PermissionTable, role: Role, area: string, action: Action): boolean {
  if (!Object.hasOwn(table, area)) {
    return false;
  }
  const rows: Partial<PermissionRows> | undefined = table[area];
  return rows !== undefined && Object.hasOwn(rows, role) && (rows[role]?.includes(action) ?? false);
}

/**
 * Areas of the own family of a Parent account (task 11.2, decision 15 of pull request #294,
 * Look first): what the `parent` role reads there is its own children, so the rule "the Super
 * Admin has every action that any other role has" does not reach them. `edge/close-relatives`:
 * "a parent session never carries staff rights, and the staff account does not show the parent
 * view"; build plan 11.2: "no staff role has it". No staff role may have an action here.
 */
export const OWN_FAMILY_AREAS: readonly string[] = ['portal'];

/** The Principal "views everything in the branch ... changes nothing"; exports are allowed. */
const PRINCIPAL_ACTIONS: readonly Action[] = ['view', 'export'];

/**
 * The areas where the Principal also writes, each an exception the spec names (`02`, Principal:
 * "Changes nothing, except the notes on students"; `edge/people-roles-accounts`, Who can act;
 * owner, 6 December 2026, build plan 11.53). `permissions.test.ts` pins the list.
 */
export const PRINCIPAL_WRITE_AREAS: readonly string[] = ['student_comments'];

/**
 * The rules no table may break, each named with its area when it is broken; an
 * empty list means the table is sound.
 *
 * - Every area has a row for each of the 15 roles and names only known roles
 *   and actions.
 * - The Principal has no action but view and export (edge cases, "Who can
 *   act" and the last row of "Personal data and the audit log": "the Principal
 *   has no edit rights"), except in an area of `PRINCIPAL_WRITE_AREAS`.
 * - The Super Admin has every action that any other role has: "Everything
 *   every other role can do", except in an area of the own family
 *   (`OWN_FAMILY_AREAS`), where no role but the parent has any action.
 */
export function checkTable(table: PermissionTable): string[] {
  const problems: string[] = [];
  const known = new Set<string>(ROLES);
  const actions = new Set<string>(ACTIONS);
  for (const [area, rows] of Object.entries(table)) {
    const written: Partial<Record<string, readonly string[]>> = rows;
    for (const role of ROLES) {
      if (!Object.hasOwn(written, role)) {
        problems.push(`${area}: no row for ${role}`);
      }
    }
    for (const [role, allowed] of Object.entries(written)) {
      if (!known.has(role)) {
        problems.push(`${area}: ${role} is not a role`);
      }
      for (const action of allowed ?? []) {
        if (!actions.has(action)) {
          problems.push(`${area}: ${role} has ${action}, which is not an action`);
        }
      }
    }
    for (const action of written.principal ?? []) {
      if (
        !PRINCIPAL_ACTIONS.some((allowed) => allowed === action) &&
        !PRINCIPAL_WRITE_AREAS.includes(area)
      ) {
        problems.push(`${area}: the Principal has ${action}`);
      }
    }
    if (OWN_FAMILY_AREAS.includes(area)) {
      for (const role of ROLES) {
        if (role !== 'parent' && (written[role] ?? []).length > 0) {
          problems.push(`${area}: ${role} has an action in an area of the own family`);
        }
      }
      continue;
    }
    const superAdmin = new Set(written.super_admin ?? []);
    for (const role of ROLES) {
      for (const action of written[role] ?? []) {
        if (!superAdmin.has(action)) {
          problems.push(`${area}: ${role} has ${action} and the Super Admin does not`);
        }
      }
    }
  }
  return problems;
}
