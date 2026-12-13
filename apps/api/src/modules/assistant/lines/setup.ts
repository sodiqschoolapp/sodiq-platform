import type { AssistantRouteLine } from '../../access/assistant-routes.js';
import type { ChangeBasis, StepValue } from '../../access/assistant-change-routes.js';

const id: StepValue = 'path:id';

/** The record of a list whose `id` is the step's `path:id`. */
function readById(route: string, clockKeys?: readonly string[]): ChangeBasis {
  return {
    kind: 'read',
    route,
    args: {},
    pick: { value: id },
    ...(clockKeys === undefined ? {} : { clockKeys }),
  };
}

const SUBSCRIPTION_OUTDATED = ['subscription_changed'] as const;

/** The keys of `GET /api/setup/settings` (`branchSettingsSchema`). */
const SETTINGS_KEYS = [
  'editDays',
  'lowResult',
  'resultDrop',
  'attendancePercent',
  'absencesInRow',
  'classDailyLessons',
  'planWindows',
] as const;

/**
 * A save of some of the branch settings rests on those settings alone: the other keys of the
 * read are left out of the fingerprint (as the keys that change with the clock are), so that two
 * saves of different settings in one proposal do not make the second outdated.
 */
function settingsBasis(keys: readonly (typeof SETTINGS_KEYS)[number][]): ChangeBasis {
  return {
    kind: 'read',
    route: 'GET /api/setup/settings',
    args: {},
    clockKeys: SETTINGS_KEYS.filter((key) => !keys.includes(key)),
  };
}

/** Task 11.20: the lines of setup, feedback, portal and monitoring (`02`, Assistant, What it can do). */
export const SETUP_LINES: Readonly<Record<string, AssistantRouteLine>> = {
  // Branches and travel times.
  'GET /api/setup/branches': {
    group: 'setup',
    description:
      'Every branch of the school: name, address, working weekdays and the number of buildings and rooms.',
  },
  'POST /api/setup/branches': {
    kind: 'change',
    group: 'setup',
    description: 'Adds a branch of the school: name, address, phone, email and working weekdays.',
    basis: { kind: 'create' },
    records: [],
  },
  'PUT /api/setup/branch': {
    kind: 'change',
    group: 'setup',
    description:
      'Changes the branch of the request: give the full name, address, phone, email and working weekdays.',
    basis: { kind: 'read', route: 'GET /api/setup/branch', args: {}, clockKeys: ['goLiveDate'] },
  },
  'PUT /api/setup/branch/go-live': {
    kind: 'change',
    group: 'setup',
    description:
      'Sets the go-live date of the branch (a school day inside a planned or current academic year), or clears it with null.',
    basis: {
      kind: 'read',
      route: 'GET /api/setup/branch',
      args: {},
      clockKeys: ['name', 'address', 'phone', 'email'],
    },
  },
  'PUT /api/setup/travel-times': {
    kind: 'change',
    group: 'setup',
    description:
      'Sets the travel time in minutes (0 to 180) between the branch of the request and another branch, given by otherBranchId.',
    basis: {
      kind: 'read',
      route: 'GET /api/setup/travel-times',
      args: {},
      pick: { value: 'body:otherBranchId', key: 'branchId' },
    },
    records: ['body:otherBranchId'],
  },

  // Buildings, floors and rooms.
  'POST /api/setup/buildings/export': {
    kind: 'download',
    group: 'setup',
    description: 'An Excel file of the chosen buildings: give their ids and the columns.',
  },
  'POST /api/setup/rooms/export': {
    kind: 'download',
    group: 'setup',
    description: 'An Excel file of the chosen rooms: give their ids and the columns.',
  },
  'POST /api/setup/buildings/:id/forced-delete': {
    kind: 'change',
    group: 'setup',
    description:
      'Deletes for good a building that no lesson, timetable entry or other record references, with the reason; it can be restored for 30 days under Deleted for good.',
    basis: readById('GET /api/setup/buildings'),
  },
  'POST /api/setup/floors/:id/forced-delete': {
    kind: 'change',
    group: 'setup',
    description:
      'Deletes for good a floor that no lesson, timetable entry or other record references, with the reason; it can be restored for 30 days under Deleted for good.',
    basis: readById('GET /api/setup/buildings'),
  },
  'POST /api/setup/rooms/:id/forced-delete': {
    kind: 'change',
    group: 'setup',
    description:
      'Deletes for good a room that no lesson, timetable entry or other record references, with the reason; it can be restored for 30 days under Deleted for good.',
    basis: readById('GET /api/setup/rooms'),
  },

  // Divisions and departments (school-wide).
  'POST /api/setup/divisions/export': {
    kind: 'download',
    group: 'setup',
    description: 'An Excel file of the chosen divisions: give their ids and the columns.',
  },
  'POST /api/setup/divisions': {
    kind: 'change',
    group: 'setup',
    description: 'Adds a division of the school, with its name in Uzbek, Russian and English.',
    basis: { kind: 'create' },
    records: [],
  },
  'PUT /api/setup/divisions/:id': {
    kind: 'change',
    group: 'setup',
    description: 'Renames a division: give its names in Uzbek, Russian and English.',
    basis: readById('GET /api/setup/divisions'),
  },
  'POST /api/setup/divisions/:id/archive': {
    kind: 'change',
    group: 'setup',
    description:
      'Archives a division; refused for a built-in division or one whose departments still hold subjects or staff.',
    basis: readById('GET /api/setup/divisions'),
  },
  'POST /api/setup/divisions/:id/restore': {
    kind: 'change',
    group: 'setup',
    description: 'Restores an archived division.',
    basis: readById('GET /api/setup/divisions'),
  },
  'POST /api/setup/divisions/:id/departments': {
    kind: 'change',
    group: 'setup',
    description: 'Adds a department to a division, with its name in Uzbek, Russian and English.',
    basis: { kind: 'create' },
    records: [],
  },
  'PUT /api/setup/departments/:id': {
    kind: 'change',
    group: 'setup',
    description: 'Renames a department: give its names in Uzbek, Russian and English.',
    basis: readById('GET /api/setup/divisions'),
  },
  'POST /api/setup/departments/:id/archive': {
    kind: 'change',
    group: 'setup',
    description: 'Archives a department; refused while it still has subjects or staff.',
    basis: readById('GET /api/setup/divisions'),
  },
  'POST /api/setup/departments/:id/restore': {
    kind: 'change',
    group: 'setup',
    description: 'Restores an archived department.',
    basis: readById('GET /api/setup/divisions'),
  },

  // Academic years and day templates.
  'POST /api/setup/academic-years/:id/start': {
    kind: 'change',
    group: 'calendar',
    description:
      'Starts a planned academic year: it becomes the current year. Refused while the branch has a current year or an earlier year is not closed.',
    basis: readById('GET /api/setup/academic-years'),
  },
  // Task 11.41: the bell schedule.
  'GET /api/setup/bell-schedule': {
    group: 'calendar',
    description:
      'The bell schedule of the branch: its soats (numbered periods) with their start and end, its versions, and the day templates and dated lessons whose start falls in no soat or shares one: give the date, today by default. Every number of a lesson is its soat.',
  },
  'POST /api/setup/bell-schedule/versions': {
    kind: 'change',
    group: 'calendar',
    description:
      'Saves a new bell schedule from a date, tomorrow at the earliest: the soats in order, each with its start and end (HH:MM). It moves no lesson; only the numbers shown change from the date.',
    basis: { kind: 'create' },
    records: [],
  },
  // Task 11.62: the transfer dates of the branch's current year.
  'GET /api/setup/transfer-dates': {
    group: 'calendar',
    description:
      'The transfer dates of the branch for the current year (or the year given): the only dates on which the Head Tutor moves students between classes, each with its scheduled Head Tutor moves.',
  },
  'POST /api/setup/transfer-dates': {
    kind: 'change',
    group: 'calendar',
    description:
      'Adds a transfer date to a year of the branch: a school day of its calendar, today or later; give academicYearId and date.',
    basis: { kind: 'create' },
    records: ['body:academicYearId'],
  },
  'POST /api/setup/transfer-dates/:id/remove': {
    kind: 'change',
    group: 'calendar',
    description:
      'Removes a transfer date; refused while a Head Tutor move is scheduled on it, listing the moves. The body is empty.',
    basis: { kind: 'own' },
  },
  'GET /api/setup/day-template-table': {
    group: 'calendar',
    description:
      'The day template that applies to every working weekday and grade on a date: give the date.',
  },
  'GET /api/setup/day-templates/:id': {
    group: 'calendar',
    description:
      'One day template with its slots and their clock times as they stand on a date: give the template id and the date.',
  },

  // Settings of the branch.
  'GET /api/setup/attendance-values': {
    group: 'setup',
    description:
      'The late and skipped attendance values, in percent of a present lesson, of every quarter of the planned and current years.',
  },
  'POST /api/setup/quarters/:id/attendance-values/preview': {
    kind: 'preview',
    group: 'setup',
    description:
      'Preview of new attendance values of a quarter: the grades the change would alter in each journal. Changes nothing.',
  },
  'PUT /api/setup/quarters/:id/attendance-values': {
    kind: 'change',
    group: 'setup',
    description:
      'Sets the late and skipped values (0 to 100 percent) of a quarter, given by its id. In an open quarter give a reason; run the preview first, it shows the grades that change.',
    basis: {
      kind: 'read',
      route: 'GET /api/setup/attendance-values',
      args: {},
      pick: { value: id },
    },
    preview: { route: 'POST /api/setup/quarters/:id/attendance-values/preview' },
  },
  'PUT /api/setup/settings/edit-days': {
    kind: 'change',
    group: 'setup',
    description:
      'Sets the edit days of the branch: how many calendar days (1 to 30) after a lesson it stays open. Applies to lessons dated after the change.',
    basis: settingsBasis(['editDays']),
    records: [],
  },
  'PUT /api/setup/settings/early-warning': {
    kind: 'change',
    group: 'setup',
    description:
      'Sets the four thresholds of the early-warning list: lowResult, resultDrop, attendancePercent and absencesInRow, all four given.',
    basis: settingsBasis(['lowResult', 'resultDrop', 'attendancePercent', 'absencesInRow']),
    records: [],
  },
  'PUT /api/setup/settings/class-daily-lessons': {
    kind: 'change',
    group: 'setup',
    description:
      'Sets the most lessons a class has in a day (1 to 12), or null for no limit; a class with more is marked in the timetable.',
    basis: settingsBasis(['classDailyLessons']),
    records: [],
  },
  'PUT /api/setup/settings/plan-windows': {
    kind: 'change',
    group: 'setup',
    description:
      'Switches the lesson plan windows on or off. Off, teachers change their plans at any time, with no window, edit request or "overdue"; stored windows are kept.',
    basis: settingsBasis(['planWindows']),
    records: [],
  },

  // Subjects: exports and the Excel import.
  'POST /api/setup/subjects/export': {
    kind: 'download',
    group: 'setup',
    description: 'An Excel file of the chosen subjects: give their ids and the columns.',
  },
  'GET /api/setup/subjects/import-template': {
    kind: 'download',
    group: 'setup',
    description: 'The Excel template of the subject import, in the language given.',
  },
  'PUT /api/setup/subjects/imports': {
    kind: 'file',
    group: 'setup',
    description:
      'Uploads a filled subject import template; the rows are kept and their preview answered, nothing is saved yet.',
  },
  'POST /api/setup/subjects/imports/:id/preview': {
    kind: 'preview',
    group: 'setup',
    description:
      'Preview of a kept subject import: each row and its problems, and whether every row is clean. Saves nothing.',
  },
  'POST /api/setup/subjects/imports/:id/confirm': {
    kind: 'change',
    group: 'setup',
    description:
      'Saves every row of a kept subject import, or nothing while a row has a problem; the body is empty. Run the preview first.',
    basis: { kind: 'own' },
    outdatedCodes: [
      'subject_import_changed',
      'subject_import_already_confirmed',
      'import_already_done',
    ],
    preview: { route: 'POST /api/setup/subjects/imports/:id/preview' },
  },

  // Task 11.26: the import of past marks from before go-live, for parents only (`10`, Past marks
  // from before go-live): run through its preview, as every import.
  'GET /api/setup/past-marks/import-template': {
    kind: 'download',
    group: 'setup',
    description:
      'The Excel template of the import of past marks from before go-live (attendance, classwork and homework of the lessons before the branch went live, for parents only), in the language given.',
  },
  'GET /api/setup/past-marks/imports': {
    group: 'setup',
    description:
      'The saved uploads of past marks of the branch: file name, who and when, the number of rows, and whether each stands or was withdrawn (with the reason). The marks themselves are for parents only and are never read here.',
  },
  'PUT /api/setup/past-marks/imports': {
    kind: 'file',
    group: 'setup',
    description:
      'Uploads a filled template of past marks; the rows are kept and the first page of their preview answered, nothing is saved yet.',
  },
  'POST /api/setup/past-marks/imports/:id/preview': {
    kind: 'preview',
    group: 'setup',
    description:
      'A page of the preview of a kept upload of past marks (body: page, from 1): the counts, each row and its problems, rows with problems first. Saves nothing.',
  },
  'POST /api/setup/past-marks/imports/:id/confirm': {
    kind: 'change',
    group: 'setup',
    description:
      'Saves every row of a kept upload of past marks, or nothing while a row has a problem; the body is empty. Run the preview first.',
    basis: { kind: 'own' },
    outdatedCodes: ['past_marks_changed', 'import_already_done'],
    preview: { route: 'POST /api/setup/past-marks/imports/:id/preview' },
  },
  'POST /api/setup/past-marks/imports/:id/withdraw': {
    kind: 'change',
    group: 'setup',
    description:
      'Withdraws a whole saved upload of past marks, with a reason: its marks are kept and no longer shown to parents; the same file may then be imported again.',
    basis: readById('GET /api/setup/past-marks/imports'),
    outdatedCodes: ['past_marks_not_standing'],
  },

  // The school's subscriptions (task 11.28; `03`, Subscriptions): the Super Admin's alone.
  'GET /api/setup/subscriptions': {
    group: 'setup',
    description:
      'The school’s subscriptions (software, services, hosting, licences): name, provider, branch or the whole school, plan and seats, the price per period (priceMinor in so’m or cents, and price as text), billing, start date, next renewal with the days left and the due-soon or overdue mark, auto-renews, the responsible person, the account email, notes, active or cancelled with the end date, the version; and the yearly totals per currency (minor units). A record only: nothing is paid.',
  },
  'GET /api/setup/subscriptions/choices': {
    group: 'setup',
    description: 'The branches and the active staff of every branch that a subscription may name.',
  },
  'POST /api/setup/subscriptions': {
    kind: 'change',
    group: 'setup',
    description:
      'Adds a subscription: name, provider, website, purpose, branchId (null for the whole school), planName, seats, currency (UZS whole so’m or USD with at most two decimals after a point), price as text, billing (monthly, yearly, one_time), startsOn, nextRenewalOn (after the start; null for one_time), autoRenews, responsibleStaffId, accountEmail, notes. Never a password, key or card number.',
    basis: { kind: 'create' },
    records: [],
  },
  'PUT /api/setup/subscriptions/:id': {
    kind: 'change',
    group: 'setup',
    description:
      'Changes a subscription that is not cancelled: every field as for an add, and its version as the list gave it. Made one-time, its next renewal is cleared.',
    basis: { kind: 'own' },
    outdatedCodes: [...SUBSCRIPTION_OUTDATED, 'subscription_cancelled'],
  },
  'POST /api/setup/subscriptions/:id/renewed': {
    kind: 'change',
    group: 'setup',
    description:
      'Marks a monthly or yearly subscription renewed: its next renewal moves one billing period forward (a day past the end of the month becomes its last day). Send its version.',
    basis: { kind: 'own' },
    outdatedCodes: [...SUBSCRIPTION_OUTDATED, 'subscription_cancelled'],
  },
  'POST /api/setup/subscriptions/:id/cancel': {
    kind: 'change',
    group: 'setup',
    description:
      'Cancels a subscription with an end date (endedOn, not before its start): it leaves the yearly totals and the renewal marks and can be restored. Send its version.',
    basis: { kind: 'own' },
    outdatedCodes: [...SUBSCRIPTION_OUTDATED, 'subscription_cancelled'],
  },
  'POST /api/setup/subscriptions/:id/restore': {
    kind: 'change',
    group: 'setup',
    description: 'Restores a cancelled subscription. Send its version.',
    basis: { kind: 'own' },
    outdatedCodes: [...SUBSCRIPTION_OUTDATED, 'subscription_active'],
  },

  // The parents' digest and the demo time (school-wide, the Super Admin).
  'GET /api/setup/school-settings/digest': {
    group: 'setup',
    description:
      "The parents' digest settings: the time it is sent and the quiet hours, Tashkent time.",
  },
  'PUT /api/setup/school-settings/digest': {
    kind: 'change',
    group: 'setup',
    description:
      "Sets the parents' digest time and quiet hours (HH:MM, Tashkent time): sendAt, quietFrom and quietUntil; the time must lie outside the quiet hours.",
    basis: { kind: 'read', route: 'GET /api/setup/school-settings/digest', args: {} },
    records: [],
  },
  'GET /api/digest-log': {
    group: 'announcements',
    description:
      'The send log of the parents’ digests: per digest its date, status and parts. Filter by from and to dates and status; 500 rows a page.',
  },
  'GET /api/setup/demo-clock': {
    group: 'setup',
    description:
      'The demo time of the test environment: whether it is on, real time, demo time and the offset.',
  },
  'POST /api/setup/demo-clock/jumps': {
    kind: 'change',
    group: 'setup',
    description:
      'Moves demo time forward to the moment given (at most 400 days ahead); it never moves back and cannot be undone. Works on the test environment only.',
    basis: {
      kind: 'read',
      route: 'GET /api/setup/demo-clock',
      args: {},
      clockKeys: ['realNow', 'demoNow'],
    },
    records: [],
  },

  // Task 11.10: the UID sets of the school (`04`, UID sets, The table), the Super Admin's.
  'GET /api/setup/uid-sets': {
    group: 'setup',
    description:
      'The UID sets of the school, one per grade: the set as written (2601XXX, 26-XXX), the last UID the system gave, the numbers left, and whether the set is under 50 or full.',
  },

  // Feedback reports and the system status (school-wide, the Super Admin).
  'GET /api/feedback-reports': {
    group: 'setup',
    description:
      'The feedback reports of the whole school, newest first: the sender, roles, page, text and whether it was marked handled.',
  },
  'POST /api/feedback-reports/:id/handled': {
    kind: 'change',
    group: 'setup',
    description: 'Marks a feedback report handled.',
    basis: readById('GET /api/feedback-reports'),
  },
  'DELETE /api/feedback-reports/:id/handled': {
    kind: 'change',
    group: 'setup',
    description: 'Marks a handled feedback report as new again.',
    basis: readById('GET /api/feedback-reports'),
  },
  'GET /api/system-status': {
    group: 'setup',
    description:
      'The platform’s own checks: the worker, failed jobs, new feedback reports and each branch’s nightly check.',
  },
  'GET /api/system-status/providers': {
    group: 'setup',
    description:
      'Uptime, metrics and errors from the outside services, with their history: period 24h (default), 7d or 14d.',
  },
};
