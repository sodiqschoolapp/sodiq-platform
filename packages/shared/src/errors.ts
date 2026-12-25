import { z } from 'zod';
import { workAmountSchema, workTotalAmountSchema } from './work-amount.js';
import { quarterItemSchema } from './academic-year.js';
import { heldDataSchema } from './held-data.js';
import { journalEntryDetailSchema } from './journal-entries.js';

/**
 * What an error answer can say. The web app translates the code; a new kind of
 * refusal adds its code here in the task that builds it.
 */
export const ERROR_CODES = [
  /** The input does not match the route's schema; `details` names the fields. */
  'validation_failed',
  /** The request could not be read at all, for example a body that is not JSON. */
  'malformed_request',
  'not_found',
  'payload_too_large',
  /** The request has a body that is not JSON. The API reads JSON bodies only. */
  'unsupported_media_type',
  /** No session: none was sent, or it is unknown or has ended. */
  'not_signed_in',
  /** Unknown login or wrong password; the answer does not say which. */
  'sign_in_failed',
  /**
   * After five failures each further attempt waits: the password was not
   * looked at. `Retry-After` of the answer says how many seconds are left.
   */
  'too_many_attempts',
  /**
   * The password was right, but it is a first or reset password past its moment: 7 days for
   * staff (owner, 28 November 2026), 30 days for a parent's first password, 7 for a reset.
   */
  'password_expired',
  /** The password was right, but the account is locked. A wrong password is answered as for any account. */
  'account_locked',
  /** A first password is in use: only the password change, the session and sign-out answer. */
  'password_change_required',
  /** The current password given with a password change is wrong. */
  'current_password_wrong',
  /** The new password is the same as the current one. */
  'password_unchanged',
  /** The account has a second step and this session has not given a code yet. */
  'second_step_required',
  /** The second step is required for the account and none is set up: only the set-up answers. */
  'second_step_set_up_required',
  /** The code of the second step is wrong, was used before or cannot be a code. */
  'second_step_code_wrong',
  /** A set-up was asked for while a second step is in force. */
  'second_step_already_on',
  /** There is no second step to turn off, or no started set-up to confirm. */
  'second_step_not_on',
  /** The second step is required for the account and cannot be turned off. */
  'second_step_cannot_turn_off',
  /**
   * No current assignment of the account permits the action in the branch of
   * the request, or that branch does not exist; the answer does not say which.
   */
  'permission_denied',
  /** Nobody approves their own request. */
  'own_request',
  /** A changing request that came from another site. */
  'cross_site_request',
  /** The request key was already used for another action, other input or other branches, or by another account. */
  'request_key_reused',
  /** A record of this name already exists where it would be created or restored (task 1.1). */
  'already_exists',
  /** A building or a floor cannot be archived while a room on it is in use or under repair (task 1.1). */
  'archive_refused',
  /** The floor of the room is archived: a room is put on an active floor, and only a closed room stays on an archived one (task 1.1). */
  'floor_archived',
  /** The record, or the building it is in, is archived: nothing changes until it is restored (task 1.1). */
  'archived_record',
  /** Academic is built in: it is neither renamed nor archived (`03`, Divisions; task 1.2). */
  'built_in',
  /** The dates overlap another academic year of the branch (task 1.3). */
  'dates_overlap',
  /** A quarter would lie outside the dates of its academic year (task 1.3). */
  'outside_year',
  /** The four quarters must follow each other in order without overlapping (task 1.3). */
  'quarters_out_of_order',
  /** The academic year is closed: nothing in it changes (task 1.3). */
  'year_closed',
  /** The branch already has a current academic year (`edge/developer-rules`, One current year; task 1.3). */
  'current_year_exists',
  /** An earlier academic year of the branch is not closed yet: "Start year" waits for "Close the year" (task 1.3). */
  'earlier_year_not_closed',
  /** A year cannot sit before a year that has already started (task 1.3). */
  'year_out_of_order',
  /** The go-live date must lie inside a planned or current academic year of the branch (task 1.3). */
  'go_live_outside_year',
  /** A change of the slot types or day templates takes effect from tomorrow at the earliest, in branch time (task 1.5). */
  'date_not_in_future',
  /** The grades overlap another range set at the same level on that date (`03`: "Grade ranges set at one level may not overlap"; task 1.5). */
  'grade_ranges_overlap',
  /** A day of a template would end after midnight (task 1.5). */
  'day_past_midnight',
  /** A day template has at least one lesson slot (answer 10; task 1.5). */
  'no_lesson_slot',
  /** The setting already ends on or before that date (task 1.5). */
  'already_ended',
  /** The default template can be replaced from a date but not ended (`03`: "A branch has a default template"; task 1.5). */
  'default_template_required',
  /** A slot type cannot be archived while a template in use from today on has it (answer 9; task 1.5). */
  'slot_type_in_use',
  /** A day template cannot be archived while it is set at a level from today on (task 1.5). */
  'template_in_use',
  /** An archived slot type is chosen for a template (task 1.5). */
  'slot_type_archived',
  /** A template being restored uses an archived slot type from today on (task 1.5). */
  'template_uses_archived_slot_type',
  /** An archived day template is chosen, or the template changed is archived (task 1.5). */
  'template_archived',
  /** Only calendar dates from tomorrow on, in branch time, can be added, changed or removed (answer 16; task 1.4). */
  'calendar_date_not_in_future',
  /** A calendar entry wholly in the past is read-only (answer 16; task 1.4). */
  'calendar_entry_past',
  /** The calendar entry is archived: nothing changes until it is restored (task 1.4). */
  'calendar_entry_archived',
  /** A calendar entry lies inside one planned or current academic year of the branch (answer 16; task 1.4). */
  'calendar_outside_year',
  /** Another entry of the same kind covers one of these dates for one of these grades (answer 17; task 1.4). */
  'calendar_overlap',
  /** A special day with a date on a non-working weekday names the weekday it follows (answer 15; task 1.4). */
  'follows_weekday_required',
  /** The weekday a special day follows is a working weekday of the branch (task 1.4). */
  'follows_weekday_not_working',
  /** An entry whose first date is today or earlier is not restored (answer 16; task 1.4). */
  'calendar_restore_started',
  /** An entry being restored overlaps an active entry of its kind (answer 17; task 1.4). */
  'calendar_restore_overlap',
  /** An entry being restored no longer lies inside one planned or current year (task 1.4). */
  'calendar_restore_outside_year',
  /** An entry being restored no longer fits the working weekdays with its followed weekday (task 1.4). */
  'calendar_restore_follows_weekday',
  /** The day template of an entry being restored is archived (task 1.4). */
  'calendar_restore_template_archived',
  /** A started entry is not archived; its last date is moved instead (decision 3 of task 1.4). */
  'calendar_archive_started',
  /** A year edit would leave an active calendar entry outside the year (decision 5 of task 1.4). */
  'year_leaves_calendar_entry',
  /** A calendar save or a working-weekday edit would leave the go-live date without lessons (task 1.4). */
  'go_live_school_day_taken',
  /** A calendar save over published dates meets a blocked conflict on a date it changes; `details` lists each by date (task 5.6b-1). */
  'calendar_blocked',
  /** Task 5.6b-2c-1: the day after a calendar save has no lesson slot of the exam, or its group no lesson at the exam's time; a detail of `calendar_blocked`. */
  'calendar_exam_slots',
  /** Task 5.6b-2c-1: the classes of an exam are on two day templates after a calendar save; a detail of `calendar_blocked`. */
  'calendar_exam_templates',
  /** Task 5.6b-2c-1: a shared block newly under an exam has no choice in the save; a detail of `calendar_blocked`. */
  'calendar_exam_block_choice',
  /** Task 5.6b-3: a block of a two-grade group that a day off leaves with one grade at school has no choice in the save; a detail of `calendar_blocked`. */
  'calendar_group_block_choice',
  /** Task 5.6b-4a: a template change removes or reorders a lesson slot the published timetable uses (`edge/time-dates-calendar`, mid-year row). */
  'template_slot_in_use',
  /** Task 5.6b-5a: a quarter change would move a lesson of today or earlier to another quarter, or out of every quarter (`edge/time-dates-calendar`, "A boundary can move only over future dates"). */
  'quarter_past_lessons',
  /** Task 5.6b-5a (decision 5): a standing exam lies on a date a quarter change would take out of every quarter. */
  'quarter_leaves_exam',
  /** Task 5.6b-5a (decision 6): a stored one-day move would have its two dates in two quarters ("A one-day move stays inside the same quarter"). */
  'quarter_splits_move',
  /** Task 5.6c-3b (decision 2): the new quarter dates would bring two standing rating exams linked to one journal into one quarter. */
  'quarter_rating_exams',
  /** The new dates leave a hand-set rating exam date outside its quarter; the details list the journals (task 8.2, decision 13). */
  'quarter_rating_dates',
  /** Task 5.6b-5a: a lesson would lie outside its quarter's dates (`quarters_lessons`, 0093). */
  'quarter_leaves_lesson',
  /** Task 5.6b-5a: an exam of the year would lie outside the year's new dates (the From line of 5.1b). */
  'year_leaves_exam',
  /** Task 5.6c-1: the exam's date lies in no academic year of the branch, or a change moves it into another year. */
  'exam_year',
  /** Task 5.6c-1 (decision 16): no published timetable is in force on the exam's date. */
  'exam_no_timetable',
  /** Task 5.6c-1: the exam, or a lesson it would cancel or restore (or the earlier half of its double), has started; exams are made and changed from today on, in slots that have not started. */
  'exam_started',
  /** Task 5.6c-1: the exam is cancelled; a cancel is final. */
  'exam_cancelled',
  /** Task 5.6c-1: the classes of the exam are on two day templates on its date; two exams are made. */
  'exam_templates',
  /** Task 5.6c-1: the first or last lesson of the exam is not a lesson slot of the classes' day. */
  'exam_slots',
  /** Task 5.6c-1: a sitting class shares a block with classes that do not sit and the save has no choice for it; `details` lists each block (`classId`, `recordId` the block). */
  'exam_block_choice',
  /** Task 5.6c-1: a sitting group has no lesson, or more than one, at exactly the exam's time. */
  'exam_group_slots',
  /** Task 5.6c-1: a sitting group's subject is not the exam's. */
  'exam_group_subject',
  /** Task 5.6c-1: a sitting class or group is of another academic year than the exam. */
  'exam_unit_year',
  /** Task 5.6c-1: the exam meets a blocked rule (an invigilator or a room in a lesson or another exam, a vacancy or an inactive invigilator, a day off); `details` lists each. */
  'exam_blocked',
  /** A class, or students of it, would be in two places at the exam's time: a class with a group of its students, or in another exam (`time_claims_class_excl`, `lesson_block_student_twice`; test site, 5 November 2026). */
  'exam_class_twice',
  /** An invigilator would be in two places at the exam's time (`time_claims_teacher_excl`). */
  'exam_invigilator_twice',
  /** A room of the exam is taken at that time or would hold more than it may (`time_claims_room_excl`, `room_shared_full`, `room_shared_capacity`). */
  'exam_room_taken',
  /** Task 5.6c-1 (decision 8): the exam meets warnings that need a tick; `details` lists each, and the save is sent again with `confirm`. */
  'exam_warnings',
  /** Task 5.6c-1 (decision 3): a lesson the exam no longer covers cannot be restored; `details` lists each with the free rooms of its time, and the save is sent again with the lesson in `keepCancelled`. */
  'exam_restore_blocked',
  /** Task 5.6c-3b (decision 5): the exam's subject has no rating exam, so the exam cannot be its rating exam. */
  'exam_rating_subject',
  /** Task 5.6c-3b (decision 2): a journal the exam would link is linked to another standing exam of the same quarter; `details` lists each (`recordId` the journal, `day` the other exam's date). */
  'exam_rating_taken',
  /** Task 5.6c-3b: a journal of a rating exam is of another subject or year than the exam (`exam_rating_journal`, 0095). */
  'exam_rating_journal',
  /** The go-live date must be a school day: some grade has lessons on it (`edge/academic-year`; task 1.4). */
  'go_live_not_school_day',
  /** Travel time is set between two different branches (task 1.6). */
  'travel_time_same_branch',
  /** The subject is archived: restore it first, then change it or its weights (task 2.1). */
  'subject_archived',
  /** A subject belongs to a department of the Academic division (`03`, Department; task 2.1, decision 6). */
  'department_not_academic',
  /** The department of the subject is archived (task 2.1, decision 9). */
  'department_archived',
  /** A department cannot be archived while an active subject is in it (task 2.1, decision 9). */
  'department_has_subjects',
  /** An attendance-only subject has no weights (`edge/calculation`; task 2.1). */
  'attendance_only_no_weights',
  /** A subject is not restored while its department is archived (task 2.1, decision 9). */
  'subject_department_archived',
  /** Only the Super Admin moves a subject to another department (`edge/people-roles-accounts`; task 2.1, decision 17). */
  'subject_move_super_admin',
  /** A quarterly distribution has a rating exam part exactly when the subject has a rating exam (`05`; task 2.1, decision 3). */
  'weights_shape_mismatch',
  /** Quarter 1 has no distribution that fits the subject, so there is nothing to copy (answer 6; task 2.1). */
  'quarter_one_not_set',
  /** A change of stored weights or late and skipped values in an open quarter needs a reason (`edge/calculation`, week 7: "asks for a reason"; task 9.1, decision 5). */
  'reason_required',
  /** Task 10.5: the demo clock runs on the test environment only (`DEMO_CLOCK=1`). */
  'demo_clock_off',
  /** Task 10.5 (decision 5): a jump goes forward only, past the demo time when it takes effect. */
  'demo_clock_backwards',
  /** Task 10.5 (decision 7): a jump is at most 400 days. */
  'demo_clock_too_far',
  /** Task 10.5: the last jump takes effect in a few seconds; a new one waits for it. */
  'demo_clock_pending',
  /** A group of a rating subject joining grade 0 or 1 with grades 2–11 (`05`, Group; the owner's spec change of 10 November 2026). */
  'groups_rating_grades_span',
  /** Task 9.4f, 0168: a class moved across grades 1 and 2 would hide rating exam entries or change a closed quarter's rating column. */
  'class_grade_rating_primary',
  /** The 9,999 staff IDs of the year of first hire are all given (`edge/people-roles-accounts`: "A 10,000th hire in one year is refused"; task 2.2a). */
  'staff_id_exhausted',
  /** A staff member in the Academic division has a department there (`04`; task 2.2a). */
  'staff_department_required',
  /** A teacher's subjects come from their Academic department (`04`; task 2.2a). */
  'subject_outside_department',
  /** A grade taught is one of the grades of the subject (task 2.2a). */
  'grade_not_in_subject',
  /** A teacher with a subject has a language of instruction (task 2.2a). */
  'languages_required',
  /** The division is archived: a staff record names active divisions (task 2.2a). */
  'division_archived',
  /** A status change is dated today or later (`edge/people-roles-accounts`, Staff over time; task 2.2a, decision 4). */
  'status_from_past',
  /** A status change is dated on or after the first status of the record, its admission (task 2.2a). */
  'status_before_admission',
  /** The status asked for is already in force from that date and nothing is planned after it (task 2.2a). */
  'status_unchanged',
  /** Nobody sets their own staff record to inactive or left (task 2.2a, correction 5). */
  'own_status',
  /** The password was right, but the staff member is inactive or has left (`edge/people-roles-accounts`, Staff over time; task 2.2a). */
  'account_inactive',
  /** A subject keeps its department and grades while a teacher who has not left has them (task 2.2a, decision 13). */
  'subject_has_teachers',
  /**
   * A department move of a teacher or a subject would leave teaching load rows
   * with a teacher outside the subject's department; `details` lists the rows
   * of the branch (`load.<id>`) and counts the others (`elsewhere`)
   * (`edge/people-roles-accounts`, row 15; task 3.4c).
   */
  'department_move_loads',
  /** The start date of a department move is before today or after the branch's latest year (task 3.4c, decision 2). */
  'department_move_start_outside',
  /** The staff record's department changed since it was read: read it again (task 3.4c, decision 9). */
  'staff_changed',
  /** The subject's department changed since it was read: read it again (task 3.4c, decision 9). */
  'subject_changed',
  /** A department cannot be archived while a staff member who has not left is in it (task 2.2a, decision 20). */
  'department_has_staff',
  /** Hours of a staff record overlap its hours in another branch on a date (`06`, Teachers who work in several branches; task 2.2b). `details` names the weekdays when the service finds them. */
  'availability_overlap',
  /** The file is not a JPEG or PNG photo of at most 800 pixels a side (answer 2; task 2.2c-2). */
  'photo_invalid',
  /** The photo is larger than 5 MB (answer 2; task 2.2c-2). */
  'photo_too_large',
  /** The import file is larger than 5 MB (task 9.4g, plan decision 10). */
  'import_file_too_large',
  /** The file is not the system's template of the import (edge/students-classes-groups: "Only the system's template is accepted"; task 9.4g). */
  'import_not_template',
  /** The import file holds no row of data (task 9.4g). */
  'import_empty',
  /** The import file holds more than 1000 rows (task 9.4g, plan decision 10). */
  'import_too_many_rows',
  /** This import was confirmed already (task 9.4g). */
  'import_already_confirmed',
  /** The same file was already imported into the branch: nothing is created again (edge: "Uploading the same file again creates nothing"; task 9.4g). */
  'import_already_done',
  /** A decision names a row, a relative position or a person the preview did not offer (task 9.4g). */
  'import_decision_unknown',
  /** A change made at the same moment met the import; nothing was saved, try again (task 9.4g). */
  'import_changed',
  /** This subject import was confirmed already (#316): its own code, the text of `import_already_confirmed` names the student list. */
  'subject_import_already_confirmed',
  /** A change of subjects or quarters made at the same moment met the subject import; nothing was saved (#316). */
  'subject_import_changed',
  /** This load import was confirmed already (task 5.13): its own code, the text of `import_already_confirmed` names the student list. */
  'load_import_already_confirmed',
  /** A change of the draft or its records made at the same moment met the load import; nothing was saved (task 5.13). */
  'load_import_changed',
  /** The file is the template of another draft: its lists are of that draft (task 5.13, decision 3). */
  'load_import_other_draft',
  /** This timetable import was confirmed already (task 5.14): its own code, the text of `import_already_confirmed` names the student list. */
  'pattern_import_already_confirmed',
  /** A change of the draft or its records made at the same moment met the timetable import; nothing was saved (task 5.14). */
  'pattern_import_changed',
  /** The file is the timetable template of another draft: its lists are of that draft (task 5.14). */
  'pattern_import_other_draft',
  /** The draft's lessons changed since the preview: the replacement the person confirmed is not the one now (task 5.14, decision 3). */
  'pattern_import_draft_changed',
  /** No photo store is configured on this server: photos cannot be added or shown yet (answer 2; task 2.2c-2). */
  'photos_not_configured',
  /** The photo store did not answer in time or refused; only photos fail (`edge/system-behaviour`; task 2.2c-2). */
  'photos_unavailable',
  /** The link to choose a new password is unknown, used, closed by a newer link or a password change, or its account may not use it now (task 2.3c-2, decision 19). */
  'reset_link_invalid',
  /** The link to choose a new password is older than its hour (task 2.3c-2, decisions 9 and 19). */
  'reset_link_expired',
  /** The staff record has an account already; an account is linked once (task 2.3a). */
  'account_exists',
  /** The account of the session has a staff record already: one record per account (task 2.7d). */
  'own_record_exists',
  /** A record linked to the own account has no inactive or left status in force or planned, and its employment has begun (task 2.7d, decisions 3 and 9). */
  'own_link_status',
  /** The login is given to another account; logins are never reused (`edge/people-roles-accounts`, Accounts and sign-in; task 2.3a). `details` names `login`. */
  'login_taken',
  /** The staff record has no account yet: roles are given to an account (task 2.3a). */
  'no_account',
  /** A parent who chose a password is never printed again (task 11.1; `edge/close-relatives`: "A relative who already chose a password is listed as signed in"). */
  'parent_signed_in',
  /** A parent's password is reset only once the account exists, printed on a first slip (task 11.1). */
  'parent_no_account',
  /** The logins to make again changed since the preview (task 11.31): read the preview again. */
  'parent_logins_changed',
  /** A family of the confirm changed since it was read (task 11.33): its children, its main contacts, or the chosen relative no longer linked to every child. Read the list again. */
  'families_changed',
  /** The school already switched to family accounts (task 11.34): the switch is made once. */
  'family_switch_done',
  /** Brothers and sisters still have different responsible relatives (task 11.34; edge/close-relatives, last row: "after the brothers and sisters are put under one responsible relative"). */
  'families_split',
  /** The accounts to switch off changed since the preview (task 11.34): read the preview again. */
  'family_switch_changed',
  /** The relative is not the responsible relative (main contact) of an active student of the class or branch with portal access on: no slip, and no reset once the school switched to family accounts (task 11.34). */
  'parent_not_responsible',
  /** The family account filters and file of the Parents list are for the readers of `parent_accounts` (task 11.39; `04`, Finding relatives). */
  'parent_accounts_only',
  /** The Account filter and the Last slip of the Staff list are for the readers of `account_access` (task 11.40; `04`, Teacher and staff record). */
  'account_access_only',
  /** The Academic Vice Principal confirms one family at a time (task 11.33; edge/close-relatives: "fixes the families with a child in their branch one at a time"). */
  'families_one_at_a_time',
  /** A family with a child of another branch is fixed by the Super Admin (task 11.33, build plan: "families across branches left to the Super Admin"). */
  'family_across_branches',
  /** A relative whose links to the class all have portal access off gets no slip (task 11.1; `edge/close-relatives`: "linked to a student of the class with portal access on"). */
  'parent_portal_off',
  /** The person has left: no account and no role is given (`edge/people-roles-accounts`, Staff over time: "Left: all roles ended"; task 2.3a). */
  'staff_left',
  /** A role is given in one of the branches of the person (task 2.3a, decision 10). */
  'role_branch_not_person',
  /** The account holds this role in this branch already at some moment from that date (db/migrations/0009; task 2.3a). */
  'role_overlap',
  /** At most 10 accounts are Super Admin (`02`, Super Admin; task 2.3a). */
  'too_many_super_admins',
  /** Nobody removes their own Super Admin role (`edge/people-roles-accounts`, Accounts and sign-in; task 2.3a). */
  'own_super_admin_role',
  /** The change would leave no active Super Admin (`edge/people-roles-accounts`, Accounts and sign-in; task 2.3a, decision 5). */
  'last_super_admin',
  /** The role has already ended; an end that has passed is final (0.7a; task 2.3a). */
  'assignment_ended',
  /** A role is given or ended from today or later (task 2.3a, decision 10). */
  'role_from_past',
  /** A subject of the appointment has another Head Teacher in that branch, or another Senior Head Teacher, at some moment of it (`02`, One per subject per branch; task 2.3b-1). `details` name the subjects when they are known. */
  'head_teacher_taken',
  /** A subject of an appointment does not exist or is archived (task 2.3b-1, decision 12). */
  'subject_unknown',
  /** Only the subjects of a Head Teacher or Senior Head Teacher appointment are changed (task 2.3b-1). */
  'role_not_appointment',
  /** The appointment ends on or before the date of a change of its subjects; its end is not moved later by the change (task 2.3b-1). */
  'appointment_ends_by_then',
  /** Nobody locks, unlocks or resets their own account or second step (0.6b, 0.6d; task 2.3c-1, decision 11). */
  'own_account',
  /** The account is locked already (task 2.3c-1). */
  'account_already_locked',
  /** The account is not locked, so there is nothing to unlock (task 2.3c-1). */
  'account_not_locked',
  /** The account has no confirmed second step to reset (task 2.3c-1, decision 6). */
  'second_step_off',
  /** The staff record has no account yet, so there is nothing to lock or reset (task 2.3c-1). */
  'account_missing',
  /** A UID, JSHSHIR or document number is already given to another student (a contract number may repeat since 24 November 2026), in any branch, inactive and graduated ones too (edge/students-classes-groups; task 2.4a). `details` names the field, and the holder when the reader may open it. */
  'student_value_taken',
  /** The start date is in no academic year of the branch and no year begins after it (task 2.4a, decision 5). */
  'no_academic_year',
  /** The student is not active on the last day asked for, or a leaving or graduation is in force after it (`04`, Movements; task 2.4b-1). */
  'student_not_active',
  /** The last day of a leaving is before the student's current active time began, a return included (task 2.4b-1, decision 5). */
  'leaving_before_start',
  /** No leaving is scheduled after today, so there is nothing to cancel (task 2.4b-1). */
  'leaving_not_planned',
  /** The leaving has taken effect: it is undone with a reason, not cancelled (edge/students-classes-groups; task 2.4b-1). */
  'leaving_in_force',
  /** The student is not inactive today, or has a later status, so there is nothing to undo or to return from (task 2.4b-1). */
  'student_not_inactive',
  /** The inactive status was not written by a leaving, so it is not undone (task 2.4b-1, decision 8). */
  'undo_not_leaving',
  /** A return is dated on or before the first inactive day; on that day it would be an undo (task 2.4b-1, decision 5). */
  'return_too_early',
  /** No return or restore is scheduled after today, so there is nothing to cancel (task 3.6b-2, L170). */
  'return_not_planned',
  /** The return or restore has taken effect; it can no longer be cancelled (task 3.6b-2, L170). */
  'return_in_force',
  /** A return or a restore is dated after today; both are dated today or earlier (task 2.4b-1, decision 5). */
  'status_date_future',
  /** The student is not graduated today, or has a later status (task 2.4b-1). */
  'student_not_graduated',
  /** A restore is dated before the first day of the graduation (task 2.4b-1). */
  'restore_before_graduation',
  /** The date falls in a closed academic year of the branch (edge/students-classes-groups; db/migrations/0033; task 2.4b-1). */
  'date_in_closed_year',
  /** The student holds data (a scholarship, a leaving, a graduation, a second contract, from task 6.1a a journal cell): leave or merge instead of deleting (edge/students-classes-groups; task 2.4b-1). */
  'student_has_data',
  /** The student's status changed since the page was read (edge/students-classes-groups: "student changed, reload"; task 2.4b-1). */
  'student_changed',
  /** A journal cell was saved from an old version: someone saved it first; both values are shown (edge/journal, Saving and working together; task 6.1a). */
  'cell_stale',
  /** The page is of an application version older than the oldest accepted: reload it (`edge/system-behaviour`; task 8.3a, decision 4). */
  'app_outdated',
  /** "Copy attendance" is for the second lesson of a double (`edge/timetable`, Double lessons; task 8.3a). */
  'lesson_not_double',
  /** The first lesson of the double is cancelled: there is no attendance to copy (task 8.3a). */
  'lesson_copy_cancelled',
  /** The student is not expected in the lesson on its date, so the cell is closed (07, Editing rules and locks; task 6.1a). */
  'cell_closed',
  /** The lesson is cancelled: its cells take no new value (task 6.1a, decision 8). */
  'lesson_cancelled_cell',
  /** The merged record has journal entries, which a merge does not carry yet (task 6.1a, decision 9). */
  'student_merge_has_cells',
  /** The new main phone of a relative belongs to another relative (`04`, Changing a phone; task 2.5a). `details` names the holder. */
  'relative_phone_taken',
  /** A new relative is given a main phone that a relative already has: link that person instead (`04`, Adding a relative; task 2.5a). `details` names the holder. */
  'relative_phone_exists',
  /** The relative chosen by phone no longer has that phone (task 2.5a, decision 18). */
  'relative_phone_changed',
  /** A student keeps exactly one main contact: unlinking or clearing it names another (`edge/close-relatives`; task 2.5a). */
  'main_contact_needed',
  /** A merge of relatives linked in another branch is for the Super Admin (`edge/close-relatives`: "Across branches, only the Super Admin merges"; task 2.5b-1). */
  'merge_needs_super_admin',
  /** A relative changed (a phone, a link, a merge) between the read and the change: read again (task 2.5b-1). */
  'relative_changed',
  /** The relative was merged into another record and is not linked again (task 2.5b-1, decision 9). */
  'relative_merged',
  /** "Change responsible" for a student with no relative: the add form is the way (task 11.32, review correction 2). */
  'responsible_none',
  /** "Change responsible" to the relative who is already the main contact (task 11.32, review correction 2). */
  'responsible_same',
  /** The brothers and sisters "for them too" would move changed since the preview: read it again (task 11.32). */
  'relatives_changed',
  /** The phone is another staff record's, archived and left included (`edge/people-roles-accounts`, re-hire row; task 3.6b-1). `details` names the record when it is of the branch of the request. */
  'staff_phone_taken',
  /** The relative's phone is a staff member's current phone and is not given to another person: the staff phone is corrected first (the owner's answer of 16 October 2026; task 3.6b-1, decision 5). */
  'phone_is_staff',
  /** The academic year of the class is closed: a class of a closed year and its Tutors stay as they were (`edge/academic-year`; task 3.1a, decision 18). */
  'class_year_closed',
  /** The branch has no planned or current academic year to create a class in (task 3.1a, decision 6). */
  'class_needs_year',
  /** The class changed since it was read: read it again (task 3.1a). */
  'class_changed',
  /** The announcement changed since it was read: read it again (task 11.7). */
  'announcement_changed',
  /** The subscription changed since it was read: read it again (task 11.28; `03`, "Renewed" pressed twice). */
  'subscription_changed',
  /** "Renewed" on a one-time purchase, which has no renewal (task 11.28). */
  'subscription_one_time',
  /** The subscription is cancelled: restore it before an edit, "Renewed" or a cancel (task 11.28). */
  'subscription_cancelled',
  /** A restore of a subscription that is not cancelled (task 11.28). */
  'subscription_active',
  /** A newly chosen responsible person is not an active staff member (task 11.28; `03`). */
  'subscription_staff_not_active',
  /** A whole-school announcement is written, changed and archived by the Super Admin only (task 11.7). */
  'announcement_school_only',
  /** The announcement is archived: restore it first (task 11.7). */
  'announcement_archived',
  /** A class of the audience is archived or of a closed year (task 11.7). */
  'announcement_class_unavailable',
  /** The class is archived: restore it first (task 3.1a, decision 10). */
  'class_archived',
  /** The room chosen as the main classroom is closed (task 3.1a, decision 7). */
  'room_closed',
  /** The person does not teach in the class's language (`05`, Language of instruction: "The same holds when a Tutor is given a class"; task 3.1a). */
  'tutor_language',
  /** A language is removed from a person who tutors a class of that language, now or planned (task 3.1a, decision 16). `details` names the class when it is of the branch. */
  'tutor_language_held',
  /** The class has another Tutor, or another acting Tutor, at some moment of that time (task 3.1a, decision 15). */
  'class_tutor_taken',
  /** The assignment chosen is not a Tutor role of the branch (task 3.1a, decision 8). */
  'tutor_not_tutor',
  /** A class of grades 0–4 takes a Class teacher, not a Tutor (`edge/people-roles-accounts`; task 9.4e, decision 3). */
  'class_needs_class_teacher',
  /** A class of grades 5–11 takes a Tutor, not a Class teacher (task 9.4e, decision 3). */
  'class_needs_tutor',
  /** A Class teacher has one own class at a time; another class only as acting (`02`, Class teacher; task 9.4e, decision 4). */
  'class_teacher_one_class',
  /** A grade edit moves the class between grades 0–4 and 5–11 while its Tutor or Class teacher is in force or planned (task 9.4e, decision 5). */
  'class_grade_tutor_role',
  /** The Tutor role of the person does not cover those dates: a class is held within the role (task 3.1a, decision 9). */
  'tutor_outside_role',
  /** A Tutor row begins and ends today or later (task 3.1a, decision 9). */
  'tutor_date_past',
  /** The Tutor row has already ended, or was withdrawn (task 3.1a). */
  'tutor_ended',
  /** The Tutor row already ends on or before that date (task 3.1a). */
  'tutor_ends_by_then',
  /** A class's language is changed while its Tutor, now or planned, does not teach in the new one (task 3.1a). */
  'class_language_tutor',
  /** A role end moved later or taken back would bring back a Tutor of a class that has another Tutor of that kind at that time (task 3.1a). */
  'role_tutor_taken',
  /** A role end moved later or taken back would bring back a Tutor of a class whose language the person no longer teaches (task 3.1a). */
  'role_tutor_language',
  /** The student is in a class on or after that date: a move between classes is a transfer (task 3.1b, decision 5; task 3.3). */
  'student_has_class',
  /** The student is not active on every day from that date to the end of the class's year or of a scheduled leaving (task 3.1b). */
  'student_not_active_on',
  /** The class is of another grade than the student (task 3.1b, decision 4). */
  'class_grade_differs',
  /** The class would hold more students than its maximum size on some date, scheduled joins and leaves counted (`edge/students-classes-groups`, "A class is full"; task 3.1b). `details` names the fewest free seats. */
  'class_full',
  /** The date lies outside the academic year of the class (task 3.1b, decision 7). */
  'membership_outside_year',
  /** The date is before the student's start date (task 3.1b, decision 6). */
  'membership_before_start',
  /** A placement in force is not withdrawn: a transfer moves the student (task 3.1b, decision 10; task 3.3). */
  'membership_in_force',
  /** The placement has ended: there is nothing to withdraw (task 3.1b). */
  'membership_not_planned',
  /** A student who starts today or earlier is created with a class (`edge/students-classes-groups`, "An active student with no class is allowed only before their start date"; task 3.1b, decision 2). */
  'student_needs_class',
  // Task 11.10: a correction of a student who waits for the system's UID (not a full set).
  'uid_not_given',
  /** The grade of a student in a class, now or planned, cannot change away from the class's grade (task 3.1b, decision 4). */
  'student_grade_class',
  /** A class with members in force or planned is not archived (task 3.1b). */
  'class_has_members',
  /** A class with a lesson dated after today is not archived (`edge/timetable`, After publishing: "A class cannot be archived while it has future lessons or members"; task 5.5b-1). */
  'class_has_lessons',
  /** The grade of a class with members is not changed (task 3.1b, decision 4). */
  'class_grade_members',
  /** The maximum size cannot drop below the members of a date from today on (task 3.1b, decision 11). */
  'class_size_below_members',
  /** The new dates of an academic year cut days that class or group stays stand in (task 3.6b-2, L128). */
  'year_cut_holds',
  /** The academic year of the group is closed: a group of a closed year stays as it was (task 3.2a). */
  'group_year_closed',
  /** The branch has no planned or current academic year to create a group in (task 3.2a, decision 5). */
  'group_needs_year',
  /** The group changed since it was read: read it again (task 3.2a). */
  'group_changed',
  /** The group is archived (task 3.2a, decision 10). */
  'group_archived',
  /** A class of the group is archived or of another academic year (task 3.2a). */
  'group_class_year',
  /** The classes of a group are of one grade or two (`05`, Group; task 3.2a). */
  'group_grades',
  /** The subject is not taught in a grade of the group (`edge/timetable`, Structure; task 3.2a, decision 16). */
  'group_subject_grade',
  /** The subject of the group is archived (`05`: "Inactive subjects do not appear in pickers"; task 3.2a). */
  'group_subject_archived',
  /** The classes of the group share a language, and the group takes it (`05`, Groups; task 3.2a, decision 8). */
  'group_language',
  /** The classes of the group differ in language: a language is chosen for it (`05`, Groups; task 3.2a, decision 8). */
  'group_language_needed',
  /** The group mixes Uzbek and Russian classes for a subject under the language rule: the warning is confirmed first (`05`, Groups; task 3.2a, decision 8). */
  'group_mixed_language',
  /** The grade of a class that feeds an active group is not changed (task 3.2a, decision 16). */
  'class_grade_groups',
  /** A class that feeds an active group is not archived (task 3.2a, decision 16). */
  'class_in_groups',
  /** A class language change makes a group of a subject under the language rule mix languages: confirmed first (task 3.2a, decision 8). `details` names the groups. */
  'class_language_mixes_groups',
  /** A grade leaves a subject while an active group of that grade needs it, in any branch (task 3.2a, decision 16). `details` names the groups of the branch and counts the others. */
  'subject_grade_groups',
  /** A subject with active groups, in any branch, is not archived (task 3.2a, decision 16). `details` names the groups of the branch and counts the others. */
  'subject_has_groups',
  /** A class of the group is archived or of another academic year, so the group is not restored (task 3.2a, spec review of the build). */
  'group_restore_class',
  /** The subject of the group is archived or no longer taught in a grade of its classes, so the group is not restored (task 3.2a, spec review of the build). */
  'group_restore_subject',
  /** The student is in a group of the subject on or after that date: a move between groups is a transfer (task 3.2b, decision 10; task 3.3). */
  'student_has_group',
  /** No class row of the student in a class of the group holds the date (task 3.2b, decision 7). */
  'student_not_in_group_class',
  /** The membership would put the student into two lessons of one block at once (`06`, Rules: no student in two lessons at once; the trigger `lesson_block_student_twice`, 0060; task 5.12a, decision 7). */
  'membership_lesson_clash',
  /** The group would hold more students than its maximum size on some date, scheduled joins and leaves counted (`edge/students-classes-groups`: "Groups work the same way"; task 3.2b). `details` names the fewest free seats. */
  'group_full',
  /** The date lies outside the academic year of the group (task 3.2b). */
  'group_membership_outside_year',
  /** A group placement in force is not withdrawn: a transfer moves the student (task 3.2b; task 3.3). */
  'group_membership_in_force',
  /** The group placement has ended: there is nothing to withdraw (task 3.2b). */
  'group_membership_not_planned',
  /** A group placement that is not in force today is not taken out (task 11.29). */
  'group_membership_not_in_force',
  /** A planned group placement is withdrawn, never taken out (task 11.29). */
  'group_membership_planned',
  /** A Head Teacher or Senior Head Teacher does not take out a student under a full exemption of the subject in force (task 11.29; `07`, Exemptions). */
  'group_take_out_exempt',
  /** The date of a take-out lies after the first day of the placement and before its end (task 11.29). */
  'group_take_out_date',
  /** A past date of a take-out is for the Super Admin and the Academic Vice Principal, in an open quarter (task 11.29; `05`, Group sets). */
  'group_take_out_past_date',
  /** "Today" is allowed only if nothing is entered for the student today in the group's journal (task 11.29; `05`, Group sets). */
  'group_take_out_has_entries_today',
  /** A removal "as if it never was" met an entry saved meanwhile (`group_memberships_removed_empty`, 0193): taken out again, the row ends from a date (task 11.29). */
  'group_take_out_has_entries',
  /** The end, void or edit of a full exemption that freed a student in no group asks for each subject it freed: a group, the smallest suitable one, or "Not placed yet" (task 11.29; `07`, Exemptions). */
  'exemption_needs_group_answer',
  /** A group with members in force or planned is not archived (task 3.2b, decision 16). */
  'group_has_members',
  /** The maximum size of a group cannot drop below its members of a date from today on (task 3.2b, decision 16). */
  'group_size_below_members',
  /** A class whose students the group holds or held is not taken out of the group (task 3.2b, decision 16). */
  'group_class_has_members',
  /** A change would leave a group row outside the class rows of its group's classes (task 3.2b, decision 8): a fault of the path, never a choice of the person. */
  'group_membership_in_class',
  /** "Place automatically" found no group of the screen with a free seat on every day for some students; nothing was placed (task 3.2b, decision 13). `details` names them. */
  'placement_no_seat',
  /** A class row needs a group of every split or group subject of its class, and no group of a subject that draws from it has a free seat on every day of the row; nothing was saved (task 3.2c, decision 3). `details` names each student, with `subjectId`. */
  'class_group_no_seat',
  /** A class row would be saved without a group of a split or group subject of its class (task 3.2c, decision 1): a fault of the path, never a choice of the person. */
  'class_group_missing',
  /** The student import names no group for a split or group subject of the class (owner's change of 7 November 2026). `details` names the subject (`subjectId`) and its first day (`day`). */
  'class_group_required',
  /** A group the student import names does not take students from the class on some day of the class row (`recordId` the group, `day` the first such day). */
  'class_group_not_offered',
  /** A group the student import names has no free seat on some day of the class row (`recordId` the group, `day` the first such day). */
  'class_group_chosen_full',
  /** The change would put the student in the same class or group on the day after a stay there ends, which is one stay (task 3.5c, decision 11: `*_one_stay`); the earlier change is cancelled or undone instead. */
  'stay_continues',
  /** A move dated before today is for the Super Admin and the Academic Vice Principal (`edge/students-classes-groups`: "Backdating is for the Academic Vice Principal"; task 3.3a, decision 4). */
  'move_in_past',
  /** The move has begun, or was cancelled or undone: only a scheduled move is changed or cancelled (edge: "It can be changed or cancelled until the date"; task 3.3a). */
  'move_not_scheduled',
  /** The Head Tutor moves a student only on one of the branch's transfer dates, today or later, that is still a school day (`04`, Movements; edge/students-classes-groups: "Refused: the Head Tutor chooses one of the branch's transfer dates"; task 11.62). */
  'transfer_date_not_open',
  /** The student was already moved twice by the Head Tutor in the academic year (`04`, Movements; edge: "Refused, naming the two earlier moves with their dates"; task 11.62). `details` names each move (`recordId`) with its date (`day`). */
  'head_tutor_moves_used',
  /** The Head Tutor changes or cancels only a scheduled Head Tutor move (`04`, Movements; task 11.62, decision 8). */
  'move_not_head_tutors',
  /** A transfer date on which a Head Tutor move is scheduled is not removed (`03`, Transfer dates; task 11.62). `details` names each move (`recordId`) and its student (`studentId`). */
  'transfer_date_has_moves',
  /** A transfer date is today or later (`03`, Transfer dates; task 11.62). */
  'transfer_date_past',
  /** A transfer date lies inside its academic year (`03`, Transfer dates; task 11.62). */
  'transfer_date_outside_year',
  /** A transfer date is a school day of the year's calendar (`03`, Transfer dates; task 11.62, decision 6). */
  'transfer_date_not_school_day',
  /** The move cannot be undone: it has not begun, was cancelled or undone, its year is closed, or something cut what it wrote since (a later move, a leaving); a transfer back is made instead (edge: "A transfer was a mistake"; task 3.3a, decision 10). */
  'move_not_undoable',
  /** Another move of the student of the same kind (and subject) is scheduled: it is changed or cancelled first (task 3.3a). */
  'move_scheduled',
  /** A later move of the student (of the same kind and subject) has begun: a move is not dated before it (task 3.3a, spec review of the build). */
  'move_before_later',
  /** The student is in no class (or no group of the subject) on the date of the move (task 3.3a). */
  'move_no_membership',
  /** The student is already in that class or group on the date (task 3.3a). */
  'move_same_target',
  /** The two classes differ in language of instruction: the move is confirmed first (`05`, Language of instruction, Students; task 3.3a). */
  'class_language_differs',
  /** The class the returning student left differs in language from the class of the return: confirmed first (`05`, Language of instruction; task 3.3b, decision 2). */
  'return_language_differs',
  /** The date of a return or a graduate restore is not in the academic year of the class named (task 3.3b, decision 10). */
  'return_outside_year',
  /** A release to the branch the student is in (task 3.3c). */
  'branch_move_same_branch',
  /** The student has an open release to another branch: it is cancelled, declined or accepted first; a class or group move waits for it (task 3.3c, decision 11). */
  'branch_move_open',
  /** The release was cancelled, declined or accepted meanwhile (task 3.3c). */
  'branch_move_closed',
  /** The release is accepted from its date on, in the receiving branch's time zone (task 3.3c, decision 6). */
  'branch_move_not_yet',
  /** The class left in the old branch and the class chosen differ in language: confirmed first (`05`, Language of instruction; task 3.3c, decision 15). */
  'branch_move_language_differs',
  /** The group chosen for a subject is not a group of that subject offered to the class (task 3.3c, decision 13). */
  'branch_move_group',
  /** The date of a release is in no academic year of the sending branch (task 3.3c). */
  'branch_move_outside_year',
  /** The date of a release is in a closed academic year of the sending branch (task 3.3c). */
  'branch_move_year_closed',
  /** A leaving or graduation of the student is scheduled after the date of the move: it is changed first (task 3.3c, decision 11). */
  'status_scheduled',
  /** The date is before the student's move to this branch: the old branch's rows are not changed from here (task 3.3c, decision 12). */
  'before_branch_move',
  /** A record cannot be merged with itself (task 3.3d). */
  'student_merge_same',
  /** No student holds the UID named for a merge: unknown, or merged already (task 3.3d). */
  'student_merge_not_found',
  /** A row of the two records would lose days at its start or in its middle; `details` names the first such day (task 3.3d, decision 4). */
  'student_merge_overlap',
  /** One of the two records has an open release to another branch: it is cancelled, declined or accepted first (task 3.3d, decision 11). */
  'student_merge_release_open',
  /** One of the two records has a class or group move scheduled or begun after today: it is cancelled first (task 3.3d, decision 11). */
  'student_merge_move_scheduled',
  /** A row the merge would cut ends in a closed academic year (task 3.3d, decision 4). */
  'student_merge_year_closed',
  /** A class row in force after today is of another grade than the grade the merged student would have (task 3.3d). */
  'student_merge_grade',
  /** The group is of another subject than the group the student leaves (task 3.3a). */
  'group_transfer_subject',
  /** The version is not a draft: its load and start date no longer change (task 3.4a). */
  'version_not_draft',
  /** The picks of bringing a draft up to date bring a blocked result or a load problem; the details list them (task 5.5a-3b-2, decision 8). */
  'up_to_date_blocked',
  /** Bringing a draft up to date after a publish needs one pick for every difference listed (task 5.5a-3b-2, decision 7). */
  'up_to_date_pick_missing',
  /** The causes of the mark, the published version compared or the differences are not the ones shown (tasks 5.5a-3b-1 and 5.5a-3b-2). */
  'out_of_date_changed',
  /** The academic year of the version is closed (task 3.4a). */
  'timetable_year_closed',
  /** The intended start date of a draft is before today (task 3.4a, decision 5). */
  'version_start_past',
  /** The intended start date of a draft is outside its academic year (task 3.4a, decision 5). */
  'version_start_outside_year',
  /** The version copied is of another academic year (task 3.4a, decision 10). */
  'version_copy_year',
  /** The two versions compared are of different academic years (task 5.8a, decision 4). */
  'version_compare_year',
  /** The weights confirmed are not the weights stored now (task 5.3b-1, decision 9). */
  'preferences_changed',
  /** The pins confirmed are not the pins stored now (task 5.3b-2, decision 7). */
  'pins_changed',
  /** The load row is already pinned to that weekday and slot (task 5.3b-2). */
  'pin_taken',
  /** The block of the row already has as many pinned slots as lessons per week (task 5.3b-2, decision 5). */
  'pin_over_load',
  /** A row of a split marked mixed block cannot be pinned (task 5.3b-2, decision 4). */
  'pin_mixed_block',
  /** The date of a choice of the lessons kept is today or earlier (task 5.5a-2b-2, decision 10). */
  'day_keep_date_passed',
  /** The date is not a shortened day for the class: every lesson of the class fits, or the class has no lessons then (task 5.5a-2b-2, decision 6). */
  'day_keep_not_short',
  /** A slot position chosen is not a lesson of the class on that date (task 5.5a-2b-2, decision 6). */
  'day_keep_lessons',
  /** More lessons are chosen than the day has lesson slots (task 5.5a-2b-2, decision 6). */
  'day_keep_over_slots',
  /** A blocked rule of the timetable refuses the lesson at that slot; the rules are in the details (task 5.4a, decision 4). */
  'pattern_blocked',
  /** The weekday has no slot at that position for the grades of the lesson (task 5.4a). */
  'pattern_no_slot',
  /** The partner named is not a half of another subject's mixed split of the same class (task 5.4c-3b, decision 7). */
  'pattern_mixed_partner',
  /** The database refused a clash of the weekly pattern that the rule engine let through (task 5.4a, decision 17). */
  'pattern_clash',
  /** A lock holds a lesson that the applied suggestion moves, or keeps it out of a locked day (task 5.4c-1, decision 8). */
  'pattern_locked',
  /** Another account holds the draft's edit lock and was active in the last 5 minutes (task 5.4c-1, edge/timetable, Generator and editing). */
  'draft_edit_locked',
  /** The draft already has that lock (task 5.4c-1). */
  'lock_taken',
  /** Another change of the timetable held what this one needed; it can be sent again (task 5.4a, decision 17). */
  'timetable_busy',
  /** A step of the draft builder is not ready, so the draft cannot move to generation (task 5.3b-1, decision 6). */
  'draft_not_ready',
  /** A publish is refused; `details` lists every reason, each with its code of `PUBLISH_REFUSALS` (task 5.5a-1, decision 12). */
  'publish_blocked',
  /** The version is not published: only a published version can be withdrawn (task 5.5c-2a). */
  'version_not_published',
  /** The version has started: a published version can be withdrawn only before its start date (task 5.5c-2a). */
  'withdraw_started',
  /** A withdraw is refused: the version that would run again meets a blocked conflict; `details` lists each (task 5.5c-2a). */
  'withdraw_blocked',
  /** The lesson has started: a one-day change is for a lesson that has not started; a past lesson is corrected (task 5.6a-1, decision 3). */
  'lesson_started',
  /** The lesson is already cancelled (task 5.6a-1). */
  'lesson_cancelled',
  /** Only a lesson cancelled with a reason is restored by a one-day restore; an exam's cancel is restored by cancelling the exam (task 5.6a-1, decision 5). */
  'lesson_not_restorable',
  /** A restore meets a blocked rule on its date; `details` lists each, and the free rooms of its time (task 5.6a-1, edge/timetable, After publishing). */
  'restore_blocked',
  /** A one-day room change or move meets a blocked rule at the lesson's new place; `details` lists each, and the free rooms of its time when a room rule blocks (task 5.6a-2). */
  'day_change_blocked',
  /** The lesson already has that room (task 5.6a-2). */
  'room_unchanged',
  /** The lesson has not started: a correction is for a past lesson; a lesson still to come takes a one-day change (task 5.6a-4, decision 5). */
  'lesson_not_started',
  /** The person is already the lesson's teacher (task 5.6a-4). */
  'teacher_unchanged',
  /** A correction meets a blocked rule on the lesson's date; `details` lists each, and the free rooms of its time when a room rule blocks (task 5.6a-4). */
  'correction_blocked',
  /** A correction meets warnings that need a tick; `details` lists each, and the correction is sent again with `confirm` (task 5.6a-4, decisions 2 and 13). */
  'correction_needs_confirm',
  /** The lesson, or the other half of its double, holds data: `details` lists what each holds, and the cancel is sent again with `confirm` (task 6.1b-2, decision 2; edge/timetable, After publishing). */
  'cancel_holds_data',
  /** The lesson's teacher no longer works in the branch, so a restore or a room correction cannot check them; the person who taught it is recorded first (task 5.6a-4). */
  'teacher_left_branch',
  /** The new place of a one-day move has started: a move targets a lesson slot that has not started (task 5.6a-2, decision 5). */
  'move_target_started',
  /** A one-day move stays inside the lesson's quarter (task 5.6a-2; edge/time-dates-calendar). */
  'move_other_quarter',
  /** Another published version is in force on the date of a one-day move (task 5.6a-2, decision 1). */
  'move_other_version',
  /** The date has no lesson slot of that number, or none after it for a double lesson (task 5.6a-2). */
  'move_no_slot',
  /**
   * A soat typed for a class holds two of its lesson slots (a day template whose lessons drift
   * against the bells): `details` give each class or group and the starts, and the request names
   * the lesson by its start (task 11.41, decision 1; `03`, Bell schedule: "the person is asked
   * which lesson is meant").
   */
  'soat_two_lessons',
  /** A one-day move to the place the lesson already has (task 5.6a-2). */
  'move_unchanged',
  /** A room for a one-day move is taken only for a lesson of one part (task 5.6a-2, decision 9). */
  'move_room_parts',
  /** No lesson of the chosen classes in the chosen slots of the date is left to cancel (task 5.6a-3). */
  'bulk_cancel_empty',
  /** The date of a bulk cancel is in no academic year of the branch (task 5.6a-3). */
  'bulk_cancel_out_of_year',
  /** A class of a bulk cancel is archived or of another academic year than the date (task 5.6a-3, decision 14). */
  'class_not_active',
  /** A block shared with classes not chosen has no choice; `details` lists each (task 5.6a-3, decision 7). */
  'bulk_choice_missing',
  /** A choice names a block that is not shared in the bulk cancel; `details` lists each (task 5.6a-3). */
  'bulk_choice_unknown',
  /** The lessons a bulk cancel would cancel changed since its check; `details` lists the differences (task 5.6a-3, decision 12). */
  'bulk_scope_changed',
  /** A lesson of a bulk cancel that holds data has no choice of "keep as held" or "cancel"; `details` lists each (task 6.1b-2, decision 4; edge/time-dates-calendar). */
  'bulk_data_choice_missing',
  /** A data choice names a lesson the bulk cancel does not cancel with data; `details` lists each (task 6.1b-2). */
  'bulk_data_choice_unknown',
  /** The two halves of a double lesson are given different data choices; `details` lists them (task 6.1b-2, decision 4). */
  'bulk_data_choice_split',
  /** A lesson with data is kept as held in a shared block chosen "cancel", which cancels the whole block; `details` lists each (task 6.1b-2, decision 4). */
  'bulk_data_choice_conflict',
  /** The class or group of a load row is of another academic year than the version (task 3.4a). */
  'load_unit_year',
  /** The class or group of a load row is archived (task 3.4a). */
  'load_unit_archived',
  /** A group load row names another subject than the group's (task 3.4a). */
  'load_group_subject',
  /** The subject of a load row is archived (task 3.4a). */
  'load_subject_archived',
  /** The subject is not taught in every grade of the class or group (task 3.4a). */
  'load_subject_grade',
  /** The teacher or vacancy is not linked to the branch (task 3.4a). */
  'load_teacher_branch',
  /** The teacher is inactive or has left, or the vacancy is closed, on the start date (06, Rules; task 3.4a). */
  'load_teacher_status',
  /** The profile of the teacher or vacancy does not have the subject (05, Teaching load; task 3.4a). */
  'load_teacher_subject',
  /** The profile has the subject but not every grade of the class or group (05, Teaching load; task 3.4a). */
  'load_teacher_grade',
  /** The teacher or vacancy does not teach in the language of the class or group, under the language rule (05; task 3.4a). */
  'load_teacher_language',
  /** The room named is closed (06, Rules; task 3.4a). */
  'load_room_closed',
  /** A Tutor row's class has no Tutor on the version's start date, or today when it has passed (task 3.6c-2). */
  'load_no_tutor',
  /** A teacher was named for a Tutor row, whose teacher is always the class's Tutor (task 3.6c-2, decision 1). */
  'load_tutor_row_teacher',
  /** A row that is not a Tutor row was sent without a teacher (task 3.6c-2). */
  'load_teacher_needed',
  /** A load row names a room or a room type, not both (task 3.4a, decision 13). */
  'load_room_choice',
  /** The version already has a row for this class and subject, or this group; `details` names them (task 3.4a). */
  'load_row_exists',
  /** A group of two grades has no school weekday with a lesson slot of the same start and end in both grades (edge/timetable, Structure; task 3.4a, decision 8). */
  'load_group_no_shared_slot',
  /** The version already holds a whole-class row and a group row for one class and the subject (05, Group; task 3.4b). */
  'load_split_and_whole',
  /** A class row, or a group of three classes or more, is marked as part of a mixed block: only the halves of a split (one class or a pair) are (task 3.4b, decision 12; spec change of 17 November 2026). */
  'load_mixed_not_split',
  /** The halves of one split disagree on the mixed-block mark (task 3.4b, decision 12). */
  'load_block_mixed',
  /** A part of a split or of parallel groups has other lessons per week than the rest of its block (edge/timetable, Structure; task 3.4b). */
  'load_block_lessons',
  /** Two parts of one block name the same teacher or vacancy (edge/timetable, Structure; task 3.4b). */
  'load_block_teacher',
  /** Students of the classes of a group row are not placed in one of the block's groups; listed, never a refusal (task 3.4b, decision 4). */
  'load_group_gaps',
  /** Every group of the block is for one sex and the row is not marked as part of a mixed block (05, Teaching load; spec change of 17 November 2026); listed, never a refusal by hand. */
  'load_one_sex_not_mixed',
  /** The group is for one sex and the student is of the other (05, Group; spec change of 17 November 2026). */
  'group_member_sex',
  /** The group is set to one sex while it holds a student of the other on a day from today (spec change of 17 November 2026). */
  'group_sex_members',
  /** The student's sex is changed while they are in a group for the other sex on a day from today (spec change of 17 November 2026). */
  'student_sex_groups',
  /** A merge would put the kept record in a group for the other sex (spec change of 17 November 2026). */
  'student_merge_sex',
  /**
   * A load row of a draft or of a published version that can still run, or a
   * lesson dated after today, names the vacancy: it cannot be closed yet (04,
   * Vacancy; task 3.4a, narrowed by task 5.5c-2b).
   */
  'vacancy_has_load',
  /** A load row of any version names the vacancy: it cannot be deleted, only closed and kept (04, Vacancy; task 5.5c-2b). */
  'vacancy_in_load',
  /** Task 5.7a-1: the absence would overlap another live absence of the person; `details` names it (`recordId`, `day` its first day). */
  'absence_overlap',
  /** Task 5.7a-1 (decision 5): the change would act on a day before today, on a lesson that has started, or on an absence that has started or ended (set the end instead). */
  'absence_past',
  /** Task 5.7a-1: the absence is withdrawn; a withdraw is final. */
  'absence_withdrawn',
  /** Task 5.7a-1 (decision 11): a vacancy cannot be absent; its lessons need a teacher already. */
  'absence_person',
  /** Task 5.7a-2b: the closure would overlap another live closure of the room; `details` names it (`recordId`, `day` its first day). */
  'room_closure_overlap',
  /** Task 5.7a-2b (decision 4): the change would act on a day before today or on a closure that has started (set the end instead). */
  'room_closure_past',
  /** Task 5.7a-2b: the closure has ended; a new one is entered. */
  'room_closure_ended',
  /** Task 5.7a-2b: the closure is withdrawn; a withdraw is final. */
  'room_closure_withdrawn',
  /** Task 5.7a-2b: a room whose status is `closed` is not closed again, and "move all" goes to another room. */
  'room_closure_room',
  /** Task 5.7a-2b: no lesson of the closure is left to move. */
  'room_closure_nothing',
  /** Task 5.7a-2b: the last day of a closure is before its first (a change of a closure that has not started today). */
  'room_closure_days',
  /** Task 5.7a-2b: "move all" to the closure's own room. */
  'room_move_same',
  /** Task 5.7a-2b (decision 6): a lesson of "move all" meets a blocked rule in the room; `details` lists each, nothing is moved. */
  'room_move_blocked',
  /** Task 5.7a-3a: the vacancy to fill is not open (closed, or closed from a later day). */
  'fill_vacancy',
  /** Task 5.7a-3a: the person is a vacancy, or is not active on the fill date. */
  'fill_person',
  /** Task 5.7a-3a: the fill date is today or earlier, or outside the year of a published version. */
  'fill_start',
  /** Task 5.7a-3a: a row named is not a row of the vacancy in a version that runs on or after the fill date, or the vacancy has none. */
  'fill_rows',
  /** Task 5.7a-3a (decision 3): every row stays with the vacancy; `details` lists them. */
  'fill_nothing',
  /** Task 5.7a-3a (plan step 4): the fill would leave a later published version naming the vacancy unchanged; nothing is filled. */
  'fill_blocked',
  /** Task 5.7a-3a: the rows the fill would fill or leave differ from those the check showed (`rowsKey`). */
  'fill_rows_changed',
  /** Task 5.7a-3a: a row of the version in force cannot be copied on the fill date (a teacher out, a class with no Tutor); `details` names the rows. */
  'fill_version_rows',
  /** Task 5.7a-3c: the journal's row in the published version in force on the start day does not name the vacancy (filled, another teacher, no run), or the record is not a vacancy of the branch. */
  'acting_not_vacancy',
  /** Task 5.7a-3c (decision 5): the person is a vacancy, not linked to the branch, or not active on the start day. */
  'acting_person',
  /** Task 5.7a-3c (decision 5): the person's profile lacks the subject for the grades of the class or group. */
  'acting_profile',
  /** Task 5.7a-3c (decision 5): the person does not teach in the class's language; send `confirmLanguage`. */
  'acting_language',
  /** Task 5.7a-3c (decision 4): the period would start before today. */
  'acting_start_past',
  /** Task 5.7a-3c (decision 6): the journal has another acting teacher on a day of the period; `details` names it. */
  'acting_overlap',
  /** Task 5.7a-3c: the end is before today. */
  'acting_end_past',
  /** Task 5.7a-3c: the end is after the period's own end; a new period is named instead. */
  'acting_end_later',
  /** Task 5.7a-3c: the period has ended or is withdrawn. */
  'acting_ended',
  /** Task 5.7a-3c: a period that has started is ended, not withdrawn. */
  'acting_started',
  /** Task 5.7b-1 (decision 4): the substitute cannot teach at the lesson's start (absent, inactive, left or locked). */
  'substitute_away',
  /** Task 5.7b-1 (decision 5): the teacher replaced by the substitution in force takes the lesson back by its withdrawal. */
  'substitute_is_replaced',
  /** Task 5.7b-1: a substitution meets a blocked rule on the lesson's date; `details` lists each. */
  'substitution_blocked',
  /** Task 5.7b-1: a substitution meets warnings that need a tick; `details` lists each, and it is sent again with `confirm`. */
  'substitution_needs_confirm',
  /** Task 5.7b-1: the lesson has no substitution in force to withdraw. */
  'substitution_not_in_force',
  /** Task 5.7b-1 (decision 12): the teacher returned by a withdrawal has another lesson or exam at that time; `details` lists each. */
  'substitution_return_blocked',
  /** Task 5.7b-2 (decision 6): no lesson of the journal in the run can take the substitute; `details` lists the dates blocked. */
  'journal_substitute_none',
  /** A lesson holds data (attendance, marks, a comment) and is never deleted; only the Super Admin's forced delete removes it (06, Protection; task 5.8b). */
  'lesson_holds_data',
  /** Task 6.1b-1 (decision 3): the change would move a lesson that holds data to another block, or cut off the days of one (decision 7); `details` lists each. */
  'lessons_hold_data',
  /** The forced delete can no longer be restored: its 30 days have passed (06, Protection; task 5.8b). */
  'forced_delete_expired',
  /** The forced delete was restored already (task 5.8b). */
  'forced_delete_restored',
  /** A later timetable is in force on the lesson's date, so the deleted lesson cannot come back (task 5.8b, decision 7). */
  'forced_delete_version',
  /** A record the deleted lesson was tied to changed since (an exam cancelled), so it cannot come back as it was (task 5.8b, decision 9). */
  'forced_delete_parent_changed',
  /** The block the deleted lesson stayed in is gone since (its other lessons went too), so the lesson has nothing to come back into (task 5.8b, spec review of the code). */
  'forced_delete_block_gone',
  /** The restored lesson would break a timetable rule (its room or teacher is taken); the details list why (edge/timetable, After publishing; task 5.8b). */
  'forced_delete_restore_blocked',
  /** A building, floor or room is referenced (a room on it, a lesson, a timetable entry, a closure, the lesson history), so it is archived or closed, never deleted for good (03, Building, floor, room; task 5.8c). */
  'place_referenced',
  /** The building or floor a deleted place belonged to was archived or deleted for good since, so it has nothing to come back into; the details name which (task 5.8c, spec review of the code). */
  'forced_delete_place_parent',
  /** The class, teacher or room is of the branch but outside what the role may see of the timetable (06, Views and outputs; task 5.9a, decision 4). */
  'timetable_view_scope',
  /** A PDF cannot be made on this server now: no Chromium, or too many waiting (task 5.9c-1, decision 4). Excel still works. */
  'pdf_unavailable',
  /** The journal is of the branch but outside what the role may read of it (07, Who can do what; task 6.2, decision 19). */
  'journal_scope',
  /** The person teaches none of the classes of the journal or lesson today, so its Tutor and phone are not theirs to read (task 11.47). */
  'tutor_contacts_scope',
  /** The journal's year has no quarter with dates yet, so no quarter can be shown (task 6.2). */
  'journal_no_quarter',
  /** The person may not enter this lesson: it is not theirs to teach or own (07, Who can do what; task 6.3, decision 3). */
  'journal_entry_scope',
  /** The lesson has not started: attendance is entered from its start time (07, Editing rules and locks; task 6.3, decision 15). */
  'entry_not_started',
  /** The lesson needs a teacher or is unresolved, so it is not held and takes no entry (edge/00-definitions, Held lesson; task 6.3, decision 15). */
  'lesson_not_held',
  /** The class is outside the Tutor's own classes (edge/journal, "A Tutor records why a student was absent"; task 6.3, decision 8). */
  'absence_scope',
  /** The class is outside the reader's classes on the Class attendance page (task 11.50). */
  'class_attendance_scope',
  /** The student is outside the reader's students on the Comments tab or the Student comments page: a Tutor reads own class only (task 11.53; `04`, Comments tab and the Student comments page). */
  'student_comments_scope',
  /** The person may not enter this lesson, so they cannot report on its students (task 11.56; `07`, Not in this group). */
  'roster_report_scope',
  /** The student is not in the lesson's class or group on its date (task 11.56). */
  'roster_report_not_member',
  /** A report on this student and journal is open already (task 11.56; `07`: "the item cannot be sent again"). */
  'roster_report_open',
  /** The report is handled already, or open already (task 11.56; `05`, Roster reports). */
  'roster_report_state',
  /** The report is of a subject outside the reader's subjects (task 11.56; `05`, Roster reports: Who). */
  'roster_report_subject',
  /** Only the note's author edits it; the author, the Academic Vice Principal and the Super Admin archive and restore it (task 11.53; `04`, Notes on a student). */
  'student_note_not_author',
  /** The note changed since it was read: another person or tab saved, archived or restored it (task 11.53). */
  'student_note_changed',
  /** The note is archived: it is restored before it is edited, or it was archived already (task 11.53). */
  'student_note_archived',
  /** Only the Tutor or Class teacher of the student's class today resolves a comment for the tutor (task 11.59; `07`, Entering data, Comments). */
  'tutor_comment_scope',
  /** The comment is not open for the tutor at the version read: its writer changed its text or choice, cleared it, or never wrote it for the tutor (task 11.59). */
  'tutor_comment_changed',
  /** The comment is resolved already at this version (task 11.59: "A resolution cannot be taken back"). */
  'tutor_comment_resolved',
  /** The student was in no class of the branch on that date (task 6.3, decision 8). */
  'absence_not_member',
  /** Both records have a reason of absence for the same date in one branch (task 6.3, correction 2). */
  'student_merge_absence_reasons',
  /** The plan is of the branch but outside what the role may read of it, or the reader may not write it: only the owner edits (edge/lesson-plans, "Who may read a plan?"; task 7.1a). */
  'plan_scope',
  /** The row chosen for a merge changed since it was read: it was emptied, or its item was edited (task 9.2d, code review must-fix 2). */
  'plan_merge_stale',
  /** The item is 'not covered' in a journal of the plan: only the approver drops it, with a reason (09: "never dropped silently"; task 9.2d). */
  'plan_not_covered_drop',
  /** No carry: the quarter is the last of the year, or the next quarter is closed (edge/lesson-plans: "In quarter 4 only merge or drop exist"; task 9.2d). */
  'plan_carry_refused',
  /** In a shared plan the item still stands at a row of another class: merging it into an item would show it twice there (task 9.2d, decision 8). */
  'plan_merge_shared',
  /** The merged topic, objectives or links would pass their limits (300, 2000 characters, 10 links; task 9.2d). */
  'plan_merge_too_long',
  /** The item is no longer 'not covered' in this journal: it stands at a row now, or it has its outcome (task 9.2d). */
  'plan_item_covered',
  /** The row already holds an item; the details name it (task 7.1a). */
  'plan_row_taken',
  /** The quarter has no row with that number: rows are the lessons of the quarter not cancelled (task 7.1a, decision 5). */
  'plan_row_unknown',
  /** Another lesson stands at the row now: a change of the timetable shifted the plan since it was read (edge/lesson-plans, "A plan is open in two tabs while a cancellation shifts it"; task 7.1b, decision 12). */
  'plan_row_moved',
  /** The journal has no lesson on or after today: the plan is closed with it (09, "A subject is removed from a class"; task 7.1b, decision 9). */
  'plan_closed',
  /** A field the save changes was changed by somebody else since it was read; the details hold the stored value of each (edge/lesson-plans, "A plan is open in two tabs"; task 7.1a, decision 9). */
  'plan_item_stale',
  /** The lesson of the row is held, so the row cannot be cleared (edge/lesson-plans: "'Clear' empties only rows of lessons not yet held"; task 7.1a). */
  'plan_row_held',
  /** The file is larger than 20 MB (edge/lesson-plans, "Limits"; task 7.1a). */
  'plan_file_too_large',
  /** The item's materials, or the work, hold 10 files already (edge/lesson-plans, "Limits"; tasks 7.1a and 10.8). */
  'plan_files_full',
  /** The work a file is added to is not a work of the item, or no longer exists (task 10.8). */
  'plan_work_not_found',
  /** The item would hold more than 10 classworks or 10 homeworks: another save added some meanwhile (build plan 7.1a; task 7.1a). */
  'plan_works_full',
  /** The file is not of a type on the list, or its content is not of the type it says (task 7.1a, decision 3). */
  'plan_file_type',
  /** The subject is attendance only and has no plan (09: "This is not a setting"; task 7.1a). */
  'plan_attendance_only',
  /** The year is closed: nothing in its plans changes (edge/lesson-plans: "Nothing is possible in a closed quarter"; task 7.1a). */
  'plan_year_closed',
  /** The plan window of the quarter has ended for the plan's owner and no approved request opens the row (09: "When the window ends, every plan is locked"; task 7.2). */
  'plan_window_closed',
  /** No window of the quarter is open yet and no approved request opens the row (09: "Inside the window teachers create and edit their plans freely"; task 7.2, review decision 8). */
  'plan_window_not_open',
  /** The published timetable does not cover every school day of the quarter (09: "It can be opened only when the timetable covering that quarter is published"; task 7.2). */
  'plan_window_unpublished',
  /** The end of a window or an extension is before today (edge/lesson-plans: "The end can move to any date from today on"; task 7.2). */
  'plan_window_end_past',
  /** The window or the extension would end after the quarter's last day (edge/lesson-plans: "It ends no later than the quarter's last day"; task 7.2). */
  'plan_window_after_quarter',
  /** The window starts before the quarter, or its start is after its end (task 7.2). */
  'plan_window_dates',
  /** The window has started: its start date no longer moves (task 7.2). */
  'plan_window_started',
  /** The window ends after the quarter's first lesson: the lessons held without a plan are in the details; send again with the confirmation (edge/lesson-plans; task 7.2). */
  'plan_window_confirm',
  /** The window of the quarter is not open yet: there is nothing to extend (task 7.2). */
  'plan_window_none',
  /** The extension does not end later than the end in force for the person (edge/lesson-plans: "simply a later end date"; task 7.2). */
  'plan_extension_not_later',
  /** The person owns no plan of the quarter in the branch (task 7.2). */
  'plan_extension_owner',
  /** The window is open for the plan's owner: plans are written freely, there is nothing to ask (task 7.2, review decision 13). */
  'plan_request_window_open',
  /** A Re-plan starts at a lesson already held (edge/lesson-plans: "Lessons already held take only Text"; task 7.2). */
  'plan_request_held_replan',
  /** A lesson named is not a row of the plan's journal in the quarter (task 7.2). */
  'plan_request_lesson_unknown',
  /** The request is not waiting for a decision any more, or not open (task 7.2). */
  'plan_request_decided',
  /** The plan needs nothing at the window's end: no request is prepared (task 7.2). */
  'plan_request_nothing',
  /** The queue sent is not the plan's queue as it is now (edge/lesson-plans: "A save made on an older state ... is refused"; task 7.2). */
  'plan_queue_stale',
  /** The queue names an item twice, or one not in the queue (task 7.2). */
  'plan_queue_items',
  /** The classes or groups have different languages of instruction: a shared plan joins only one language (05, Language of instruction; task 7.1c, decision 3). */
  'plan_share_language',
  /** The classes are of different grades, or the groups of different grades (09, What a plan contains; task 7.1c, decision 3). */
  'plan_share_grade',
  /** A class journal and a group journal do not share a plan (task 7.1c, decision 3). */
  'plan_share_kind',
  /** The journals are of different subjects (task 7.1c). */
  'plan_share_subject',
  /** The journal already shares this plan (task 7.1c). */
  'plan_share_same',
  /** A class or group of the share gets another teacher, or nobody, on a lesson not yet held of the quarter: the follow would part it at once (code review of 7.1c, should-fix 5). */
  'plan_share_owner',
  /** The joining journal’s own plan of the quarter has items: nothing written is dropped (task 7.1c, decision 4). */
  'plan_share_has_items',
  /** The plan serves one journal only, so there is nothing to separate (task 7.1c). */
  'plan_not_shared',
  /** The plan has an item on a lesson not yet held, or one not covered: a copy never mixes with written items (task 7.1c, decision 9). */
  'plan_not_empty',
  /** The plan copied from is of another subject (09: "from another teacher of the same subject and grade"; task 7.1c). */
  'plan_copy_subject',
  /** The plan copied from has no grade in common (09: "of the same subject and grade"; task 7.1c). */
  'plan_copy_grade',
  /** The plan would be copied into itself (task 7.1c). */
  'plan_copy_same',
  /** The master is of another language of instruction than the class or group (09: a master is kept per "language of instruction"; task 7.3). */
  'plan_copy_language',
  /** The master is of another academic year or quarter than the plan (task 7.3, decision 4). */
  'plan_copy_quarter',
  /** The master was changed since the page read it: read it again (task 7.3, decision 9). */
  'plan_master_stale',
  /** The master is archived: it is not copied and not changed until it is restored (task 7.3). */
  'plan_master_archived',
  /** The reader does not keep the masters of this subject in this scope (02, Head Teachers and Senior Head Teachers; task 7.3, decision 3). */
  'plan_master_scope',
  /** The subject is not taught in that grade, or is attendance-only (09: "A plan is required for every graded subject"; task 7.3). */
  'plan_master_subject',
  /** The order does not name every item of the master once (task 7.3). */
  'plan_master_items',
  /** The plan was not copied from a master (task 7.3). */
  'plan_master_none',
  /** No file store is configured on this server: plan files cannot be added or opened yet (task 7.1a, decision 1). */
  'files_not_configured',
  /** The file store did not answer in time or refused (task 7.1a, decision 1). */
  'files_unavailable',
  /** The subject is attendance only, or the journal has no teacher that day, so the lesson takes attendance only: no works and no numbers (edge/calculation; edge/timetable, "A vacancy lasts a quarter"; task 8.1). */
  'lesson_attendance_only',
  /** The work named is not a column of this lesson now (task 8.1). */
  'work_not_in_lesson',
  /** The lesson's row has a plan item: works come from the plan, and only a lesson with no plan item takes works added by hand (edge/journal, "A lesson is held with no plan item"; task 8.1). */
  'lesson_has_plan_item',
  /** A lesson has at most 10 classworks and at most 10 homeworks given (edge/journal; task 8.1). */
  'journal_works_limit',
  /** The work holds a total, a "not held" mark or a number, or comes from the plan, so it is not removed (task 8.1, decision 1). */
  'work_holds_data',
  /** A number typed is above the new total; the details list those students (07, The total; task 8.1). */
  'total_below_numbers',
  /** Numbers exist: the details show each student's percent before and after, and the change is sent again with `confirm` (edge/journal, "A total of 3000 is typed"; task 8.1, decision 10). */
  'total_confirm',
  /** Numbers exist: the detail names their count, and the mark is sent again with `confirm` (edge/journal, "A work is marked 'not held' after 18 numbers were typed"; task 8.1, decision 10). */
  'not_held_confirm',
  /** The work was changed since it was read; the detail holds the stored work (task 8.1). */
  'work_stale',
  /** A work from the plan takes its title from the plan, so it is not renamed in the journal (task 10.6, decision 5). */
  'work_planned',
  /** A work added by hand is named: the title is required, at most 100 characters (task 11.43; was 60) (07, Entering data; task 10.6). */
  'journal_work_title_required',
  /** A classwork number or "not graded" for a student marked absent (0) or skipped (3) in the lesson, or such a mark for a student with one; also `keep` of classwork numbers on a mark change (the owner, 2 December 2026; task 11.43, `journal_cell_classwork_absent`, 0208). */
  'classwork_on_absent',
  /** A work of the lesson plan is marked "not held", never deleted in the journal (the owner, 2 December 2026; task 11.43). */
  'work_planned_delete',
  /** A work added in the journal is deleted while empty, never marked "not held" (the owner, 2 December 2026; task 11.43). */
  'work_added_in_journal',
  /** A number is typed before the work's total is set (07: "Numbers cannot be typed for a work until its total is set"; task 8.1). */
  'work_total_missing',
  /** A number above the work's total (07: "A number above the total is refused"; task 8.1). */
  'score_above_total',
  /** A number with more than two digits after the point (07, The total: "up to two digits after the decimal point"; the domain `work_amount`, 0188; task 11.25b). */
  'score_decimals',
  /** The work is marked "not held": its numbers are out of the averages and no number is typed (task 8.1). */
  'work_not_held',
  /** A change from present or late to absent or skipped for students with numbers: the details list them, and the save is sent again with `numbers` "keep" or "clear" (edge/journal, "An attendance mark is changed after numbers were typed"; task 8.1, decision 15). */
  'numbers_keep_or_clear',
  /** A plan work that a journal work names is not removed: mark it "not held" in the journal (edge/lesson-plans, Plans and the journal; task 8.1, decision 11). */
  'plan_work_has_data',
  /** Task 8.8: the lesson's row has no plan item: no topic or homework to mark (edge/lesson-plans, "A substitute supervises the class"). */
  'no_plan_item',
  /** Task 8.8: "topic not delivered" was changed since the lesson card was read. */
  'delivery_stale',
  /** Task 8.8 (decision 7): the copy in "not covered" was edited or placed; the mark is not undone. */
  'not_delivered_copy_used',
  /** Task 8.8: a homework named is not one of the lesson's plan item. */
  'homework_not_in_lesson',
  /** Task 8.8 (decision 4): the homework's column holds a total, "not held", a carry or a number. */
  'homework_has_entries',
  /** Task 8.8 (decision 4): a planned homework marked "not given" takes no entry. */
  'journal_work_not_given',
  /** Task 8.8: the minimum of the subject was changed since it was read. */
  'plan_minimum_stale',
  /** A restored lesson's work added by hand finds every one of the 10 places of its lesson taken meanwhile (task 8.1, code review round 1). */
  'restore_works_full',
  /** A change of the journal type or the rating exam switch names the quarter it takes effect from, and only such a change names one (task 8.2, decision 16). */
  'subject_switches_from',
  /** A started quarter the change reaches holds scores of the subject; the detail counts them, in every branch (edge/calculation: "In a started quarter the change is refused while scores exist"; task 8.2). */
  'subject_switch_scores',
  /** A change to comments only reaches entries and names no choice, or another number than now (task 11.61); the details count them per quarter and kind. */
  'subject_comments_only_entries',
  /** Delete of the entries of a change to comments only is the Super Admin's only (task 11.61). */
  'subject_entries_delete_super_admin',
  /** A choice for entries is sent with a change to comments only only (task 11.61). */
  'subject_entries_unexpected',
  /** A Delete of entries goes with the change of the journal type only: no grade removed, no department move (task 11.61). */
  'subject_entries_delete_alone',
  /** An entry (a mark, a work, a score, a rating entry, a comment on one) on a lesson or quarter whose journal is comments only (task 11.61, 0218). */
  'journal_comments_only',
  /** A standing rating exam links journals of the subject in a quarter the change reaches; the detail counts the quarters (task 8.2, review should-fix 1). */
  'subject_switch_exams',
  /** The subject has no rating exam in that quarter (07: "only in rating subjects"; task 8.2). */
  'rating_exam_off',
  /** The reader may not do this on the rating exam: scores and "did not sit" are the journal teacher's, "exempt" and "not held" the Academic Vice Principal's (edge/calculation, "The rating exam"; task 8.2). */
  'rating_exam_scope',
  /** A linked exam gives the rating exam date; it is changed on the exam (edge/timetable, Exams; task 8.2, decision 5). */
  'rating_exam_linked',
  /** The rating exam has no date yet: scores are entered from the date (task 8.2, decision 5). */
  'rating_exam_no_date',
  /** Scores are entered from the exam date, in branch time (edge/calculation: "enters scores from that date"; task 8.2). */
  'rating_exam_not_yet',
  /** The rating exam is marked "not held" for this journal and quarter (task 8.2). */
  'rating_exam_not_held',
  /** Entries exist: the detail names their count, and the mark is sent again with `confirm` (task 8.2, decision 7). */
  'rating_exam_entries',
  /** An entry that replaces or clears another needs a reason (edge/calculation: "A late sitting or a retake replaces the score with a required reason"; task 8.2, decision 9). */
  'rating_exam_reason',
  /** The student is not in the journal on any day from the exam date to the quarter's end (task 8.2, decision 8). */
  'rating_exam_not_member',
  /** The rating exam date lies outside its quarter (task 8.2). */
  'rating_exam_date_quarter',
  /** The entry was changed since it was read; the detail holds the stored one (task 8.2). */
  'rating_exam_stale',
  /** A score above the exam's total (the owner's spec change of 25 December 2026; `journal_rating_above_total`, 0227). */
  'rating_exam_above_total',
  /** Scores exist: the details show each student's percent before and after, and the total is sent again with `confirm` (the owner's spec change of 25 December 2026). */
  'rating_exam_total_confirm',
  /** The reader may not comment on that cell: whoever may enter it may comment on it (task 8.2, decision 10). */
  'comment_scope',
  /** A comment is on an attendance mark or a number that exists (07: "attached to any attendance mark or score"; task 8.2). */
  'comment_no_value',
  /** The comment was changed since it was read (task 8.2). */
  'comment_stale',
  /** The lesson or rating exam is locked: its edit period has passed and no open unlock of the person covers it (07, Editing rules and locks; task 8.4). */
  'journal_locked',
  /** Only the Academic Vice Principal of the branch or the Super Admin corrects a mark (edge/journal, Locks, unlocks and corrections; task 8.4). */
  'journal_correction_role',
  /** The lesson or rating exam is still open for the person: nothing to unlock (task 8.4). */
  'journal_not_locked',
  /** The person already has a waiting request for it (task 8.4). */
  'journal_unlock_waiting',
  /** The reader may not decide this request: it is not routed to their post (02, Who approves; task 8.4). */
  'journal_unlock_scope',
  /** The request was decided or withdrawn meanwhile (task 8.4). */
  'journal_unlock_decided',
  /** The request's person is no longer active in the branch, so it is cancelled (edge/people-roles-accounts, row 25; task 8.4, decision 7). */
  'journal_unlock_cancelled',
  /** The request was changed since it was read (task 8.4). */
  'journal_unlock_stale',
  /** An extension reaches a day after today (task 8.4, decision 13). */
  'journal_extension_future',
  /** An extension's dates lie outside the branch's open academic year (task 8.4, decision 13). */
  'journal_extension_dates',
  /** Another exemption of the student covers the same time for all subjects or a subject named in both (07, Problem cases; task 8.5). */
  'exemption_overlap',
  /** A lesson in the range holds a "present" or "late" mark or a number and the call gives no choice for it (07, Problem cases; task 8.5). */
  'exemption_choice_missing',
  /** A choice names a lesson that needs none (task 8.5). */
  'exemption_choice_unknown',
  /** The exemption has started: only its end date changes (edge/exemptions, row 4; task 8.5). */
  'exemption_started',
  /** The new end comes before the start: void it instead (task 8.5). */
  'exemption_end_before_start',
  /** The dates are not inside one academic year of the branch (edge/exemptions, row 7; task 8.5). */
  'exemption_outside_year',
  /** The academic year is closed (task 8.5). */
  'exemption_closed_year',
  /** The exemption is voided: nothing changes it (task 8.5). */
  'exemption_voided',
  /** The exemption was changed since it was read (task 8.5). */
  'exemption_stale',
  /** The document is larger than 10 MB (task 8.5, decision 17). */
  'exemption_file_too_large',
  /** The file is not a PDF, JPEG or PNG, or its content does not match its type (task 8.5, decision 17). */
  'exemption_file_type',
  /** The branch-move offer was decided meanwhile (task 8.5). */
  'exemption_offer_decided',
  /** The batch has no live exemption left (task 8.5). */
  'exemption_batch_empty',
  /** A chosen subject is archived (`05`, Subject: "Inactive subjects do not appear in pickers"; bug found on production, 17 December 2026). */
  'exemption_subject_archived',
  /** A merge would leave two overlapping exemptions on the kept record (task 8.5, From 3.3d). */
  'student_merge_exemption_overlap',
  'student_status_exemption_overlap',
  /** The change meets journal entries of the student on or after its date: the details name them (`journalEntry`); a voidable list is voided with a reason in `journalEntries`, or the date is moved past it (edge/students-classes-groups; task 8.6). */
  'journal_entries',
  /** A move dated today meets entries of the student today in the journals it leaves: it is dated tomorrow (edge: "'Today' is allowed only if the student has no entries today in the old journals"; task 8.6). The details name them. */
  'move_entries_today',
  /** The journals the move wrote rows for hold entries of the student on or after its date: a transfer back is made instead (edge: "A transfer was a mistake"; task 8.6). */
  'move_has_entries',
  /** Both records hold journal data on one key (the same lesson and work, rating exam or comment target): the details name the lessons (From 3.3d; task 8.6). */
  'student_merge_journal_overlap',
  /** Both records hold a decision on a flagged result of the same subject and quarter (task 9.2a). */
  'student_merge_decision_overlap',
  /** Both records hold a final result of the same subject in the same close (task 9.2b). */
  'student_merge_result_overlap',
  /** The merged record holds journal entries on days the merge cuts: they are voided with a reason first (From 3.3d; task 8.6). */
  'student_merge_journal_cut',
  /** The lesson is no orphan lesson now: it is complete, not held, or the teacher it counts for is in the school (edge/journal; task 8.7). */
  'orphan_not_orphan',
  /** The teacher named is not a person active in the branch today (task 8.7). */
  'orphan_teacher_inactive',
  /** The orphan lesson's assignment is already withdrawn (task 8.7). */
  'orphan_assignment_withdrawn',
  /** The counts per teacher read at most 92 days inside one academic year (task 8.7, decision 14). */
  'discipline_range',
  /** A substitute's or an orphan lesson's reading of a journal exports nothing: teachers export their own journals (task 8.9, decision 1); the branch export is for a reader of every journal of the branch (decision 3). */
  'journal_export_scope',
  /** The month holds no day of the quarter (task 8.9). */
  'journal_month_outside',
  /** An export of the branch asked for earlier is still being made: one at a time (task 8.9, decision 6). */
  'journal_export_running',
  /** The export is still being made (task 8.9). */
  'journal_export_not_ready',
  /** The export could not be made; it can be asked for again (task 8.9). */
  'journal_export_failed',
  /** The export was not finished in time; it can be asked for again (task 8.9, decision 6). */
  'journal_export_stale',
  /** The link of the export works for 24 hours (task 8.9, decision 4). */
  'journal_export_expired',
  /** The closing checklist of the quarter is not open yet: it opens two weeks before the last day (`07`; task 9.2a). */
  'closing_not_open',
  /** The result is not flagged, or is a result at leaving: there is nothing to decide (task 9.2a). */
  'closing_not_flagged',
  /** The decision does not fit the result: "Exempt" only when few lessons is the one flag and an exemption explains it (task 9.2a). */
  'closing_decision_not_allowed',
  /** The decision was changed by someone else since it was read (task 9.2a). */
  'closing_decision_changed',
  /** There is no stored decision to clear on this result (task 9.2a). */
  'closing_nothing_to_clear',
  /** A student flagged under the journal now was not in the list sent: decide again from the list as it is (task 9.2a). */
  'closing_list_changed',
  /** The quarter is closed: nothing that would change its results is written (task 9.2b). */
  'quarter_closed',
  /** The early-warning list does not list this reason for the student and subject now: read the list again (task 9.4a). */
  'early_warning_not_listed',
  /** A quarter cannot be closed before its last day (`07`; task 9.2b). */
  'closing_before_last_day',
  /** An earlier quarter of the year is still open: quarters are closed in order (task 9.2b). */
  'closing_earlier_open',
  /** A blocking item of the checklist is left (task 9.2b). */
  'closing_blocked',
  /** Lessons are still inside the edit period or unlocked: choose "lock now and close" (task 9.2b). */
  'closing_lock_now_needed',
  /** A warning is listed now that was not acknowledged: look at the list again (task 9.2b). */
  'closing_warnings_changed',
  /** The start quarter needs "keep" or "not official" (task 9.2b). */
  'closing_start_quarter_needed',
  /** "Keep" or "not official" is only for the start quarter (task 9.2b). */
  'closing_not_start_quarter',
  /** The move is dated in a closed quarter (task 9.2b). */
  'class_quarter_closed',
  /** The group move is dated in a closed quarter (task 9.2b). */
  'group_quarter_closed',
  /** The move to another branch is dated in a closed quarter (task 9.2b). */
  'branch_move_quarter_closed',
  /** The date is in a closed quarter (task 9.2b). */
  'date_in_closed_quarter',
  /** The plan's quarter is closed (task 9.2b). */
  'plan_quarter_closed',
  /** The change of an exemption would touch days of a closed quarter (task 9.2b). */
  'exemption_closed_quarter',
  /** The quarter is not closed: there is nothing to reopen or close again (task 9.2c). */
  'quarter_not_closed',
  /** The quarter or the journal is already reopened (task 9.2c). */
  'quarter_reopened',
  /** A journal of the quarter is reopened: close it again before reopening the whole branch (task 9.2c). */
  'quarter_journal_reopened',
  /** The journal was not closed with the quarter: it has nothing to reopen (task 9.2c). */
  'closing_journal_not_closed',
  /** The journal is not reopened: there is nothing to close again (task 9.2c). */
  'closing_journal_not_reopened',
  /** The differences listed now are not the ones sent: look at the list again (task 9.2c). */
  'recalculation_changed',
  /** No result to apply: the stored results match the current calculation (task 9.2c). */
  'recalculation_nothing',
  /**
   * Task 11.4: the mini app's launch did not sign in (no open link of the chat, a launch not
   * signed by the bot or older than 24 hours, the account can no longer sign in, or Telegram is
   * not set up): the page asks for the login and password.
   */
  'telegram_sign_in_needed',
  /** Task 11.4: this Telegram chat is linked to another Parent account (one chat, one account). */
  'telegram_chat_linked',
  /** Task 11.4: the account has no open Telegram link to end; task 11.35: that chat's link already ended. */
  'no_telegram_link',
  /** Task 11.35: the account already has five open Telegram links (`10`, Telegram). */
  'telegram_chats_full',
  /** Task 11.36: the bot's one-time key is unknown, used, past its 15 minutes or of another Telegram user (`10`, Signing up through the bot, step 7). */
  'claim_key_invalid',
  /** Task 11.36: the family account already has a password of its own; it is never taken over through the bot (`edge/close-relatives`). */
  'account_has_password',
  /** Task 11.36: the account is locked, or its relative is no longer responsible for the student with portal access on, or the student left (`10`, Which accounts). */
  'claim_not_allowed',
  /** Task 10.9: a person put on an integration key is not active, has no account, has a locked account or holds no current Teacher, Head Teacher or Senior Head Teacher assignment (`02`, Integration keys). `details` names each one by `recordId`, its staff record. */
  'integration_key_person_refused',
  /** Task 10.9: the end date of an integration key is before today or more than a year ahead, in Asia/Tashkent (`02`, Integration keys). */
  'integration_key_end_refused',
  /** Task 10.9: the integration key is revoked; nothing of it changes and it cannot be restored. */
  'integration_key_revoked',
  /** Task 10.10: the `X-Integration-Key` of the request is not a key of the school. */
  'integration_key_invalid',
  /** Task 10.10: the integration key is past its end date. */
  'integration_key_ended',
  /** Task 10.10: the key made more requests in this minute than the limit; `Retry-After` says when to try again. */
  'integration_key_rate_limited',
  /** Task 10.10: the route is not open to integration keys (`02`, Integration keys: "a list fixed in code"). */
  'integration_key_route_closed',
  /** Task 10.10: the route answers only a request made with an integration key. */
  'integration_key_required',
  /** Task 10.10: a key is sent only over HTTPS (`13`, Security). */
  'integration_key_https_required',
  /** Task 10.10: Tutor work (Ma'naviyat soati, the Homework slot) is done in this platform, never through a key. */
  'integration_key_tutor_lesson',
  /** Task 11.12: the assistant is switched off for the school or for the chosen role (`02`, Assistant: "it is off until switched on"). */
  'assistant_off',
  /** Task 11.12: the person asked as many questions today as the daily limit allows (`02`, Limits). */
  'assistant_daily_limit',
  /** Task 11.12: the school's monthly spending cap of the assistant is reached (`02`, Limits). */
  'assistant_cap_reached',
  /** Task 11.12: the language model cannot be reached, or the server has none set up (`02`, Limits). */
  'assistant_model_unavailable',
  /** Task 11.15: the language model is busy or did not answer in time, after its retries and the fallback (`02`, Where the model runs). */
  'assistant_model_busy',
  /** Task 11.16: a question of the same person is still being answered (`02`, While it works; `edge/people-roles-accounts`, "… or in two tabs"). */
  'assistant_question_running',
  'assistant_nothing_to_continue',
  'assistant_continue_waiting',
  'assistant_undo_not_open',
  'assistant_undo_exists',
  /** Task 11.12: the role sent is not one the person holds now in this branch, or not one the assistant is given to. */
  'assistant_role_not_held',
  /** Task 11.12: the conversation was started in another role; a new conversation is asked in this one. */
  'assistant_conversation_other_role',
  /** Task 11.12: the conversation is not archived, so there is nothing to restore. */
  'assistant_not_archived',
  /** Task 11.12: a request marked as the assistant's does not carry the server's own mark. */
  'assistant_call_invalid',
  /** Task 11.12: the route is not on the assistant's list for the chosen role (`02`: "a list fixed in code for each of the three roles"). */
  'assistant_route_closed',
  /** Task 11.20: the Super Admin switched this action of the assistant off (`02`, Switches: "refused at Confirm"). */
  'assistant_action_off',
  /** Task 11.20: a switch names an area or action that is not on that role's list. */
  'assistant_action_unknown',
  /** Task 11.13: the proposal was not confirmed within 15 minutes (`02`, Reading and proposing). */
  'assistant_proposal_expired',
  /** Task 11.13: the proposal was already confirmed or declined. */
  'assistant_proposal_decided',
  /** Task 11.13: a newer proposal of the same conversation took its place. */
  'assistant_proposal_superseded',
  /** Task 11.13: the record a step was proposed on has changed since (`02`: "refused as outdated"). */
  'assistant_step_outdated',
  /** Task 11.13: a proposal may hold one step per record. */
  'assistant_step_same_record',
  /** Task 11.13: a change marked as the assistant's names no step that is running now. */
  'assistant_step_invalid',
  /** Task 11.22: no store for files is configured on this server; the assistant takes no file. */
  'assistant_files_not_configured',
  /** Task 11.22: the store of files failed or did not answer in time. */
  'assistant_files_unavailable',
  /** Task 11.22: a file is larger than its type allows (Excel and voice 5 MB, PDF and photo 10 MB). */
  'assistant_file_too_large',
  /** Task 11.22: the files of one question are more than 14 MB together. */
  'assistant_files_too_large',
  /** Task 11.22: the file is not the person’s own upload of that kind, unsent, of this branch and the last 24 hours. */
  'assistant_file_not_found',
  /** Task 11.26: the go-live date would put a standing past mark on or after it, or is cleared while one stands (`edge/academic-year`, Past marks); `details` name each upload to withdraw first (`recordId` the upload, `message` its file name). */
  'go_live_past_marks',
  /** Task 11.26 (plan decision 3, Look first): the merge would give the kept record two standing past marks of one lesson or one work; `details` name each upload (`recordId`, `message` its file name). */
  'student_merge_past_marks_overlap',
  /** Task 11.26: the upload is not confirmed, or already withdrawn. */
  'past_marks_not_standing',
  /** Task 11.26: another import of past marks was saved at the same moment; nothing was saved, run the preview again. */
  'past_marks_changed',
  /** Task 11.27: a code was sent for a subject whose codes for topics and works are off (`09`, Codes: "While a subject's codes are off, no code can be set in it"); `path` names the field. */
  'plan_codes_off',
  /** Task 11.64: the student card key does not work (unknown, switched off, replaced, or the student inactive or graduated): one answer for all (`04`, Student cards). */
  'card_not_valid',
  /** Task 11.64 (decision 11): Replace link or Switch off named a link that is no longer the student's live one; read the profile again. */
  'card_link_changed',
  /** Any other refusal that has no code of its own yet. */
  'request_refused',
  /** A fault on the server. The answer says nothing about it; the log does. */
  'internal_error',
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);

export type ErrorCode = z.infer<typeof errorCodeSchema>;

/**
 * One field that failed validation. It names where and what kind, never the
 * value that was sent.
 */
export const errorDetailSchema = z.object({
  /** Dotted path of the field, for example `students.0.score`; empty for the whole input. */
  path: z.string(),
  code: z.string(),
  message: z.string(),
  /**
   * The record that holds a value refused as taken, when the reader may open
   * it (task 2.4a, decision 3: a student of the branch of the request).
   */
  recordId: z.uuid().optional(),
  /** On a `soat_two_lessons` (task 11.41): the soat and the starts of the lessons it holds, `HH:MM`. */
  soat: z.int().optional(),
  lessonStarts: z.array(z.string()).optional(),
  /**
   * The relative that holds a phone refused as taken (task 2.5a, decision 3):
   * the name and the number of students linked in every branch.
   */
  holder: z.object({ fullName: z.string(), students: z.int().min(0) }).optional(),
  /**
   * For a refused phone change: whether the two records may be merged by this
   * reader (task 2.5b-1, decision 8: the holder live and visible in the
   * branch, or in any branch for the Super Admin).
   */
  mergeable: z.boolean().optional(),
  /**
   * The staff record that holds a phone, on a `staff_phone_taken` or a
   * `phone_is_staff` (task 3.6b-1), when it is of the branch of the request;
   * `recordId` is its id.
   */
  staffName: z.string().optional(),
  /**
   * On a `transfer_date_has_moves` (task 11.62; `03`, Transfer dates: "the refusal lists those
   * moves"): the student of the scheduled Head Tutor move and the class it goes to.
   */
  transferMove: z
    .object({ studentId: z.uuid(), studentName: z.string(), toClass: z.string() })
    .optional(),
  /** The first day a row would lose on a `student_merge_overlap` (task 3.3d, decision 4). */
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** The fewest free seats of a class or group on any date of the placement, on a `class_full` (task 3.1b) or a `group_full` (task 3.2b). */
  freeSeats: z.int().optional(),
  /**
   * On a `class_full` from a check before the write (task 3.5b, H24 of issue
   * #105): the class, the first day it has fewer free seats than the students
   * placed, and how many students were placed.
   */
  classId: z.uuid().optional(),
  fullFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  students: z.int().min(1).optional(),
  /** The subject without a group with a free seat, on a `class_group_no_seat` (task 3.2c). */
  subjectId: z.uuid().optional(),
  /**
   * A teaching load row of the branch of the request that a department move
   * would leave with a teacher outside the subject's department, on a
   * `department_move_loads` (task 3.4c, correction 2 of pull request #101):
   * what its line shows and the version its link opens.
   */
  load: z
    .object({
      versionId: z.uuid(),
      versionNumber: z.int().min(1),
      versionStartsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      /**
       * `grade` is the class's grade, shown as "7 Oxford" (issue #105, H8);
       * `null` for a group, whose name carries its grade.
       */
      unit: z.object({
        kind: z.enum(['class', 'group']),
        id: z.uuid(),
        name: z.string(),
        grade: z.int().nullable(),
      }),
      subjectId: z.uuid(),
      /** `name` is `null` for a teacher this branch no longer sees. */
      teacher: z.object({ id: z.uuid(), name: z.string().nullable(), vacancy: z.boolean() }),
    })
    .optional(),
  /**
   * A class or group stay in the days a change of the year's dates would cut
   * off, on a `year_cut_holds` (task 3.6b-2, decision 9): the student's name,
   * `null` for a student the branch does not hold now ("a student of another
   * branch"); the class (with its grade) or the group; the stay's first and
   * last day.
   */
  stay: z
    .object({
      studentName: z.string().nullable(),
      unit: z.object({
        kind: z.enum(['class', 'group']),
        name: z.string(),
        grade: z.int().nullable(),
      }),
      firstDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      lastDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      /** A journal entry (a mark or a number) of the student on `firstDay`, not a stay (task 8.1, decision 16). */
      entry: z.boolean().optional(),
    })
    .optional(),
  /**
   * A blocked result of the rule engine on a `pattern_blocked` (task 5.4a):
   * `code` is the rule (`timetable.rule.<code>`); its weekday, `null` when it
   * names the week; the lessons involved, a lesson not saved yet named `new:<load row>`.
   */
  rule: z
    .object({ weekday: z.int().min(1).max(7).nullable(), lessonIds: z.array(z.string()) })
    .optional(),
  /** A room free at the time of a refused restore, room change or move, on a `restore_blocked` or `day_change_blocked` (tasks 5.6a-1 and 5.6a-2). */
  room: z.object({ id: z.uuid(), name: z.string() }).optional(),
  /** What stands in the way of a save of the quarters, on a `quarter_past_lessons`, `quarter_leaves_exam` or `quarter_splits_move` (task 5.6b-5a) or a `quarter_rating_exams` (task 5.6c-3b), or a lesson with data on a `lessons_hold_data` of the quarters (task 6.1b-1), or an exam left out by new year dates, on a `year_leaves_exam` (task 5.6b-5b). */
  quarterItem: quarterItemSchema.optional(),
  /**
   * The stored journal cell a save was refused against, on a `cell_stale`
   * (task 6.1a; edge/journal: "the stored value is kept, and both values are
   * shown for the user to choose"): its value (the mark or the number, `null`
   * when empty), its version and who saved it when. `recordId` is the cell.
   */
  storedCell: z
    .object({
      /** A mark, or a work's number with up to two decimals (task 11.25b). */
      value: workAmountSchema.nullable(),
      version: z.int().min(1),
      changedBy: z.uuid(),
      /** Who saved it, by login and name, as the cell history names them (task 8.3a, decision 5). */
      changedByLogin: z.string().nullable().optional(),
      changedByName: z.string().nullable().optional(),
      changedAt: z.iso.datetime(),
    })
    .optional(),
  /**
   * The value stored now of a field a plan save was refused for, on a
   * `plan_item_stale` (task 7.1a, decision 9): the topic or the objectives
   * as text, the links as a list, a work as its title and description, or
   * `null` for a work removed since. `path` names the field.
   */
  storedPlanValue: z
    .union([
      z.string(),
      z.array(z.string()),
      // Task 11.27: a work's code as shown (`null` when none or off; never a hidden code).
      z.object({
        title: z.string(),
        description: z.string(),
        code: z.string().nullable().optional(),
      }),
      z.null(),
    ])
    .optional(),
  /**
   * What a lesson holds, on a `cancel_holds_data` (task 6.1b-2, decision 2):
   * `recordId` is the lesson.
   */
  heldData: heldDataSchema.optional(),
  /** The number of items a list of details leaves out, on its detail `more` (`year_cut_holds`, task 3.6b-2). */
  more: z.int().min(1).optional(),
  /** The lessons that will be held without a plan, on a `plan_window_confirm` (task 7.2, review decision 10). */
  lessonsWithoutPlan: z.int().min(0).optional(),
  /**
   * A student's number of a work, on a `total_below_numbers` or a
   * `total_confirm` (task 8.1): the number typed and its percent shown with
   * the total before and after (`null` when it has none). `recordId` is the
   * student.
   */
  workScore: z
    .object({
      score: workAmountSchema,
      percentBefore: z.int().min(0).max(100).nullable(),
      percentAfter: z.int().min(0).max(100).nullable(),
    })
    .optional(),
  /** The numbers a "not held" mark takes out of the averages, on a `not_held_confirm` (task 8.1). */
  count: z.int().min(0).optional(),
  /** The quarter number of a count, on a `subject_comments_only_entries` (task 11.61). */
  quarter: z.int().min(1).max(4).optional(),
  /** Whether the reader may choose Delete, on a `subject_comments_only_entries` (task 11.61). */
  mayDelete: z.boolean().optional(),
  /** The stored entry, on a `rating_exam_stale` (task 8.2): its value (`null` when cleared) and version. `recordId` is the student. */
  storedRating: z
    .object({
      entry: z
        .discriminatedUnion('kind', [
          z.object({ kind: z.literal('score'), score: workAmountSchema }),
          z.object({ kind: z.literal('did_not_sit') }),
          z.object({ kind: z.literal('exempt') }),
        ])
        .nullable(),
      version: z.int().min(1),
    })
    .optional(),
  /** The stored work, on a `work_stale` (task 8.1): its total, "not held" mark and version. `recordId` is the work. */
  storedWork: z
    .object({
      total: workTotalAmountSchema.nullable(),
      notHeld: z.boolean(),
      version: z.int().min(1),
    })
    .optional(),
  /** The lock moment of the lesson or rating exam, on a `journal_locked` (task 8.4). */
  locksAt: z.string().optional(),
  /**
   * The exemption met, on an `exemption_overlap` (task 8.5): named only when the
   * branch of the request holds it, so the screen can offer to extend it. `recordId` is the student.
   */
  exemption: z
    .object({
      id: z.uuid(),
      startDate: z.string(),
      endDate: z.string(),
      version: z.int().min(1),
    })
    .optional(),
  /** A journal entry met by a move, a return, a leaving or a merge (task 8.6). `recordId` is the entry. */
  journalEntry: journalEntryDetailSchema.optional(),
  /** The entries sent in `journalEntries.seen` are not the list now, on a `journal_entries` (task 8.6). */
  changed: z.boolean().optional(),
});

export type ErrorDetail = z.infer<typeof errorDetailSchema>;

/**
 * The one shape of every error answer of the API. `message` is English text for
 * the developer and is never shown to a user; users see the translation of `code`.
 */
export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    /** The same id as the `X-Request-Id` header of the answer. */
    requestId: z.string(),
    details: z.array(errorDetailSchema).optional(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;
