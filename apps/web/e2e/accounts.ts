export const ACCOUNTS_VARIABLE = 'SODIQ_E2E_ACCOUNTS';

/** A seeded account that nobody signed in to yet: its first password is still valid. */
export interface Credentials {
  login: string;
  password: string;
}

/** The keys of apps/api/src/testing/e2e/seed.ts. Each test has an account of its own. */
export type AccountKey =
  | 'uz'
  | 'ru'
  | 'en'
  | 'wrongPassword'
  | 'trust'
  | 'patterns'
  | 'forms'
  | 'vicePrincipal'
  | 'superAdmin'
  | 'divisions'
  | 'years'
  | 'templates'
  | 'calendar'
  | 'settings'
  | 'subjects'
  | 'staff'
  | 'staffExport'
  | 'staffPhoto'
  | 'accountAccess'
  | 'design'
  | 'brand'
  | 'shellTools'
  | 'switchers'
  | 'account'
  | 'accountSecondStep'
  | 'notifications'
  | 'phoneSignIn'
  | 'emailReset'
  | 'students'
  | 'leaving'
  | 'studentExport'
  | 'auditVice'
  | 'auditPrincipal'
  | 'relatives'
  | 'responsible'
  | 'families'
  // Task 11.34: the Super Admin of the switch to family accounts (the preview only).
  | 'familySwitch'
  | 'phoneOwners'
  | 'phoneOwnersOther'
  | 'samePerson'
  | 'peopleTabs'
  | 'pages'
  | 'handTestUz'
  | 'handTestRu'
  | 'handTest35bForms'
  | 'handTest35bSwitch'
  | 'handTest35bSearch'
  | 'handTest35cStays'
  | 'classes'
  | 'groups'
  | 'groupMembers'
  | 'members'
  | 'topBar'
  | 'tutorScope'
  | 'recordSearch'
  | 'moves'
  | 'returns'
  | 'returnAugust'
  | 'branchMoves'
  | 'teachingLoad'
  | 'teachingBlocks'
  | 'draftBuilder'
  | 'draftGrid'
  | 'draftGridPanels'
  | 'draftGridSuggest'
  | 'draftLockHolder'
  | 'draftLockTaker'
  | 'draftGridUndo'
  | 'draftGridDouble'
  | 'draftGridMixed'
  | 'draftGridPair'
  | 'draftPublish'
  | 'unplacedPublish'
  | 'buildWalk'
  | 'dayChanges'
  | 'exams'
  | 'absences'
  | 'roomClosures'
  | 'vacancyFill'
  | 'actingTeacher'
  | 'substitution'
  | 'absenceSubstitution'
  | 'versionHistory'
  | 'timetableViews'
  | 'timetableFiles'
  | 'versionFiles'
  | 'whoTeacher'
  | 'journalTeacher'
  | 'phoneJournalTeacher'
  // Task 11.41: the Academic Vice Principal who saves a bell schedule.
  | 'bellScheduleVice'
  // Task 11.42: the teacher, the Tutor and the Academic Vice Principal of the timetable screens.
  | 'screensTeacher'
  | 'screensTutor'
  | 'screensHeadTutor'
  | 'screensVice'
  | 'screensDeskTeacher'
  | 'screensSchoolVice'
  // Task 11.47: the teacher of Singing to 5 Cambridge, whose Tutor has a phone.
  | 'contactTeacher'
  | 'statusTeacher'
  // Task 11.45: the teachers of the teacher home as design D.
  | 'homeTeacher'
  | 'homePhoneTeacher'
  | 'homeQuietTeacher'
  | 'homeTwoBranchTeacher'
  | 'deliveryTeacher'
  | 'cardPlanTeacher'
  | 'exportsPrincipal'
  | 'resultsPrincipal'
  | 'closingVice'
  | 'ratingPrincipal'
  | 'earlyTutor'
  | 'homeLeader'
  | 'closeVice'
  | 'reopenVice'
  | 'attendanceTeacher'
  | 'attendanceTutor'
  // Task 11.49: the Head Tutor of the attendance branch (All classes).
  | 'attendanceHeadTutor'
  // Task 11.53: a Head Tutor of the attendance branch who writes a note on a student.
  | 'commentsHeadTutor'
  // Task 11.50: the Tutor and the Head Tutor of the Class attendance branch.
  | 'classAttendanceTutor'
  | 'classAttendanceHeadTutor'
  // Task 11.60: the Academic Vice Principal of the Class attendance branch (school accommodation).
  | 'accommodationVice'
  | 'notesTeacher'
  | 'notesVice'
  // Task 11.62: the Academic Vice Principal and the Head Tutor of the Transfer dates branch.
  | 'transferVice'
  | 'transferHeadTutor'
  // Task 11.10: the Academic Vice Principal and a Super Admin of the UID sets branch.
  | 'uidVice'
  | 'uidAdmin'
  // Task 11.64: the Academic Vice Principal of the Student cards branch.
  | 'cardsVice'
  // Task 11.59: the Tutor of the Tutor comments branch's 7 Oxford.
  | 'tutorCommentsTutor'
  | 'plansTeacher'
  | 'outcomesTeacher'
  | 'mastersTeacher'
  | 'mastersHead'
  | 'requestsTeacher'
  | 'requestsHead'
  | 'locksTeacher'
  | 'locksHead'
  | 'locksVice'
  | 'exemptionsTeacher'
  | 'exemptionsVice'
  | 'transfersTeacher'
  | 'transfersVice'
  | 'whoHeadTutor'
  | 'whoHeadTeacher'
  | 'importVice'
  | 'loadImportVice'
  | 'patternImportVice'
  | 'parentSlips'
  | 'portal'
  | 'telegramParent'
  | 'announcementsAuthor'
  | 'announcementsParent'
  // Task 11.12: the Teacher of assistant.spec.ts.
  | 'assistantTeacher'
  // Task 11.26: the importer and the parent of past-marks.spec.ts.
  | 'pastMarksVice'
  | 'pastMarksParent'
  // Task 11.63: the parent of comments-only.spec.ts.
  | 'notesParent';

/** Invented for the tests. */
export const NEW_PASSWORD = 'a-new-password-73';

export function accountOf(key: AccountKey): Credentials {
  const seeded: unknown = JSON.parse(process.env[ACCOUNTS_VARIABLE] ?? '{}');
  const account =
    typeof seeded === 'object' && seeded !== null
      ? (seeded as Record<string, Partial<Credentials> | undefined>)[key]
      : undefined;
  if (typeof account?.login !== 'string' || typeof account.password !== 'string') {
    throw new Error(`The seed command created no account "${key}".`);
  }
  return { login: account.login, password: account.password };
}
