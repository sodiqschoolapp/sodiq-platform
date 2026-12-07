import type { RouteScopes, ScopeLine } from '../route-scope-check.js';

// Task 10.3a: the limits of the scoped roles inside the routes of setup, people, results,
// access, classes, search, groups and timetable. Paths of the tests are under apps/api.

const WHO = 'src/modules/people/who-sees-what.test.ts';
const TUTOR_SCOPE = 'src/modules/classes/tutor-scope.test.ts';
const STUDENTS = 'src/modules/people/students.test.ts';
const PEOPLE = 'src/modules/people/scope-refusals.test.ts';
const PEOPLE_SEARCH = 'src/modules/people/search.test.ts';
const HEADS = 'src/modules/people/head-teachers.test.ts';
const GROUP_TRANSFERS = 'src/modules/people/group-transfers.test.ts';
const LEAVING = 'src/modules/journal/leaving-results.test.ts';
const RESULTS = 'src/modules/results/student-results.test.ts';
const RATING = 'src/modules/results/rating.test.ts';
const WARNING = 'src/modules/results/early-warning.test.ts';
const RESULTS_OWN = 'src/modules/results/scope-refusals.test.ts';
const CLASS_SEARCH = 'src/modules/classes/search.test.ts';
const GROUPS = 'src/modules/classes/groups.test.ts';
const GROUP_MEMBERS = 'src/modules/classes/group-members.test.ts';
const GROUP_SETS = 'src/modules/classes/group-sets.test.ts';
const VIEWS = 'src/modules/timetable/views.test.ts';
const VIEWS_EXPORT = 'src/modules/timetable/views-export.test.ts';
const HOME = 'src/modules/timetable/teaching-home.test.ts';
const TIMETABLE_OWN = 'src/modules/timetable/scope-refusals.test.ts';
const ASSISTANT_TEACHER = 'src/modules/assistant/assistant-teacher.test.ts';
const STUDENT_COMMENTS = 'src/modules/people/student-comments.test.ts';

/**
 * Task 11.14: the assistant's panel in the Teacher role. What it reads and proposes passes each
 * route's own limits (the Teacher's list, `assistant-routes.ts`); the person's conversations and
 * proposals are their own.
 */
const ASSISTANT_PANEL: ScopeLine = {
  roles: ['teacher'],
  scope: 'branch',
  rule: '02, Assistant: "with the person\'s session and chosen role: the same branch, subjects, own classes and own lessons … as the screens" (each read and step meets its own route\'s limit)',
  refusedIn: [],
};
/** Task 11.21: an Undo of another person's proposal is refused as Confirm is. */
const ASSISTANT_UNDO_OWN: ScopeLine = {
  roles: ['teacher'],
  scope: 'own_record',
  rule: '02, Assistant: "The person sees their own conversations"; Reading and proposing: "A confirmed proposal can be undone"',
  refusedIn: [
    'src/modules/assistant/assistant-undo.test.ts > answers 404 for an unknown proposal, another person’s and the own one in another branch, with every row unchanged',
    'src/modules/assistant/assistant-teacher.test.ts > sends an unlock of an own locked lesson at Confirm, and refuses one of another teacher’s lesson; the Teacher’s Undo of it answers, another Teacher’s is 404 (task 11.21)',
  ],
};

const ASSISTANT_OWN: ScopeLine = {
  roles: ['teacher'],
  scope: 'own_record',
  rule: '02, Assistant: "The person sees their own conversations; the Super Admin sees all of them"',
  refusedIn: [
    `${ASSISTANT_TEACHER} > refuses the Teacher another person’s conversation and proposal (404), and lists only the Teacher’s own`,
  ],
};

/**
 * `02`, Tutor: "Views the student list of own class or classes" (task 11.48, spec change of
 * 3 December 2026; was "the full student list of the branch").
 */
const TUTOR_STUDENT_LIST: ScopeLine = {
  roles: ['tutor', 'class_teacher'],
  scope: 'class',
  rule: '02, Tutor: "Views the student list of own class or classes ... no other student of the branch" (task 11.48)',
  refusedIn: [
    `${WHO} > lists own class only: no other class of the branch, no other branch, nothing for an ended row`,
    `${WHO} > lists the acting class only while acting`,
    `${WHO} > lists a Class teacher own class only`,
  ],
};

/** `02`, Head Teacher (and the Senior Head Teacher, "everything a Head Teacher can do"). */
const HEADS_STUDENT_LIST: ScopeLine = {
  roles: ['head_teacher', 'senior_head_teacher'],
  scope: 'branch',
  rule: '02, Head Teacher: "Full student list across classes and groups" (class-wide, decision 11 of #90)',
  refusedIn: [],
};

/** The Basic group, the photo included, is read by every member of staff of the branch. */
const BASIC_OF_BRANCH = (roles: ScopeLine['roles']): ScopeLine => ({
  roles,
  scope: 'branch',
  rule: 'edge/people-roles-accounts, Personal data: "Basic (name, class, photo, UID): all staff of the branch"; 02, the full student list',
  refusedIn: [],
});

const TEACHER_TAUGHT = (...tests: string[]): ScopeLine => ({
  roles: ['teacher'],
  scope: 'taught_students',
  rule: '02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48)',
  refusedIn: tests,
});

const TUTOR_OWN_CLASS = (rule: string, ...tests: string[]): ScopeLine => ({
  roles: ['tutor', 'class_teacher'],
  scope: 'class',
  rule,
  refusedIn: tests,
});

const HEADS_OWN_CLASSES: ScopeLine = {
  roles: ['head_teacher', 'senior_head_teacher'],
  scope: 'branch',
  rule: '02, Head Teacher: "Full student list across classes and groups": every class of the branch (CLASS_WIDE_ROLES, decision 11 of #90)',
  refusedIn: [],
};

// Results: the record's reader, then each subject only to a reader of its journal (task 9.1,
// decision 4, Look first).
const RESULTS_RULE_TUTOR =
  '02, Tutor: "the profiles of own class"; 07: "Views journals of own class" (task 9.1, decision 4)';
const RESULTS_RULE_HEADS =
  '02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4)';
const RESULTS_TUTOR_TESTS = [
  `${RESULTS_OWN} > refuses the Tutor of another class the results, tabs, attendance and lessons of the student`,
];
const RESULTS_HEAD_TESTS = [
  `${RESULTS} > answers each subject only to a reader of its journal, and refuses the readers outside the record`,
];
const RESULTS_SENIOR_TESTS = [
  `${RESULTS_OWN} > leaves every subject out for a Senior Head Teacher of another subject, and refuses its lessons`,
];

const studentResultLines = (head: string[], teacher: ScopeLine): ScopeLine[] => [
  TUTOR_OWN_CLASS(RESULTS_RULE_TUTOR, ...RESULTS_TUTOR_TESTS),
  { roles: ['head_teacher'], scope: 'subjects', rule: RESULTS_RULE_HEADS, refusedIn: head },
  {
    roles: ['senior_head_teacher'],
    scope: 'subjects',
    rule: RESULTS_RULE_HEADS,
    refusedIn: RESULTS_SENIOR_TESTS,
  },
  teacher,
];

// The rating: the readers table of `rating.service.ts` (task 9.3a, decisions 1 and 4, review
// correction 2): one subject to the subject heads (own subjects), the Teacher (own journal) and
// the Tutor (own classes); a class across subjects to the Tutor (own classes); the classes of the
// branch to management only.
const RATING_BIG = `${RATING} > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s`;
const RATING_EXPORT = `${RESULTS_OWN} > refuses an export outside the scope of the Tutor, the Teacher and both Head Teachers, logging nothing`;
const RATING_SENIOR = `${RESULTS_OWN} > refuses a Senior Head Teacher of another subject the subject list, and every Senior Head Teacher the class list`;
const RATING_CHOICES_HEADS = `${RESULTS_OWN} > leaves the journals of another subject out of the choices of a Head Teacher and a Senior Head Teacher`;
const RATING_RULE = '08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4)';
const ratingLines = (tests: {
  tutor: string[];
  head: string[];
  senior: string[];
  teacher: string[];
}): ScopeLine[] => [
  {
    roles: ['tutor', 'class_teacher'],
    scope: 'class',
    rule: `${RATING_RULE}: Tutor, own classes`,
    refusedIn: tests.tutor,
  },
  {
    roles: ['head_teacher'],
    scope: 'subjects',
    rule: `${RATING_RULE}: Head Teacher, own subjects, one subject at a time`,
    refusedIn: tests.head,
  },
  {
    roles: ['senior_head_teacher'],
    scope: 'subjects',
    rule: `${RATING_RULE}: Senior Head Teacher, own subjects, one subject at a time`,
    refusedIn: tests.senior,
  },
  {
    roles: ['teacher'],
    scope: 'own_lessons',
    rule: `${RATING_RULE}: Teacher, the owner of the journal on the reference date`,
    refusedIn: tests.teacher,
  },
];

// The timetable views (task 5.9a, decisions 3 and 4; `06`, Views and outputs).
const VIEWS_TUTOR = `${VIEWS} > gives the Tutor own class only, not the school by day or by week, no room`;
// Task 9.4e: the same as a Class teacher of a class of grade 1.
const VIEWS_CLASS_TEACHER = `${VIEWS} > gives a Class teacher own class only, not the school, no room, and lists them as her choices`;
// Task 11.48: a Tutor who is also a Head Teacher is refused the school by the route's own check.
const VIEWS_TUTOR_HEAD = `${VIEWS} > refuses the school to a Tutor who is also a Head Teacher, and gives it to one who is also Head Tutor`;
const VIEWS_ACTING = `${VIEWS} > gives an acting Tutor the acting class only while acting`;
const VIEWS_HEAD = `${VIEWS} > gives a Head Teacher the teachers of own subjects, in those subjects only`;
const VIEWS_SENIOR = `${VIEWS} > gives a Senior Head Teacher the teachers of own subjects in every branch, nothing else`;
const VIEWS_TEACHER = `${VIEWS} > gives a teacher their own timetable and nobody else’s`;
const VIEWS_RULE_HEADS =
  '06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4)';
const VIEWS_RULE_TEACHER = '02, Teacher: "Own timetable" (5.9a decision 3)';
const headViewLines = (tutor: ScopeLine): ScopeLine[] => [
  tutor,
  { roles: ['head_teacher'], scope: 'subjects', rule: VIEWS_RULE_HEADS, refusedIn: [VIEWS_HEAD] },
  {
    roles: ['senior_head_teacher'],
    scope: 'subjects',
    rule: VIEWS_RULE_HEADS,
    refusedIn: [VIEWS_SENIOR],
  },
  {
    roles: ['teacher'],
    scope: 'own_lessons',
    rule: VIEWS_RULE_TEACHER,
    refusedIn: [VIEWS_TEACHER],
  },
];

// The reports of `08` over the journal (task 9.3b-2, decision 1, approved by the owner): the
// readers table of `reports.service.ts`.
const REPORTS = 'src/modules/results/reports.test.ts';
const REPORT_TUTOR = `${REPORTS} > gives the %s own classes only, refuses another class (403), and answers 404 for a class, subject or teacher unknown or of another branch`;
const REPORT_READERS = `${REPORTS} > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor`;
const REPORT_EXPORT_SCOPE = `${REPORTS} > refuses an export outside the scope of the %s and both Head Teachers, logging nothing`;
const REPORTS_RULE =
  '08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1)';
const reportLines = (tests: { tutor: string; heads: string }): ScopeLine[] => [
  {
    roles: ['tutor', 'class_teacher'],
    scope: 'class',
    rule: `${REPORTS_RULE}: Tutor, own classes; subject mastery of own class journals and groups wholly of own classes`,
    refusedIn: [tests.tutor],
  },
  {
    roles: ['head_teacher'],
    scope: 'subjects',
    rule: `${REPORTS_RULE}: Head Teacher, own-subject columns and own subjects`,
    refusedIn: [tests.heads],
  },
  {
    roles: ['senior_head_teacher'],
    scope: 'subjects',
    rule: `${REPORTS_RULE}: Senior Head Teacher, own-subject columns and own subjects`,
    refusedIn: [tests.heads],
  },
];

/** Task 11.22: a file of the person's own conversation only. */
const ASSISTANT_OWN_FILE: ScopeLine = {
  roles: ['teacher'],
  scope: 'own_record',
  rule: '02, Assistant: "The person sees their own conversations"; Files, photos and voice (task 11.22)',
  refusedIn: [
    'src/modules/assistant/assistant-file-routes.test.ts > answers 404 for a file of another account, another branch, an unknown id, a role given up and an archived conversation',
  ],
};

export const OTHER_SCOPES: RouteScopes = {
  // Task 11.47 (owner, 3 December 2026, approved in chat): the Tutor and their phone, only for
  // the classes the person teaches on the year's day or substitutes in today, whatever role.
  'GET /api/classes/tutor-contacts': [
    {
      roles: ['tutor', 'class_teacher', 'senior_head_teacher', 'head_teacher', 'teacher'],
      scope: 'own_lessons',
      rule: 'build plan 11.47, Who sees it: "only for the classes they teach (the classes of their journals in the teaching load in force …), and a substitute for the class of their substitution on its date"',
      refusedIn: [
        'src/modules/classes/tutor-contacts.test.ts > 2. refuses a class the teacher does not teach, and answers 404 for another branch and an unknown id',
        'src/modules/classes/tutor-contacts.test.ts > 3. refuses a class taught before a change of the teaching load, its earlier lesson included',
        'src/modules/classes/tutor-contacts.test.ts > 6. gives a substitute the class of the substitution on its date only, and nothing once the lesson is cancelled',
        'src/modules/classes/tutor-contacts.test.ts > 9. reads every class for the readers of staff records, for the person whatever role is chosen, and refuses the others',
      ],
    },
  ],
  // --- The assistant (task 11.14) -----------------------------------------------------------
  'GET /api/assistant/status': [ASSISTANT_PANEL],
  'POST /api/assistant/questions': [ASSISTANT_PANEL],
  'GET /api/assistant/conversations': [ASSISTANT_OWN],
  'GET /api/assistant/conversations/:id': [ASSISTANT_OWN],
  'POST /api/assistant/proposals/:id/confirm': [ASSISTANT_OWN],
  'POST /api/assistant/proposals/:id/decline': [ASSISTANT_OWN],
  'POST /api/assistant/proposals/:id/undo': [ASSISTANT_UNDO_OWN],
  'PUT /api/assistant/files': [ASSISTANT_PANEL],
  'GET /api/assistant/files/:id': [ASSISTANT_OWN_FILE],

  'GET /api/setup/current-period': [
    {
      roles: ['tutor', 'class_teacher', 'senior_head_teacher', 'head_teacher', 'teacher'],
      scope: 'branch',
      rule: '12, Context: "The branch, academic year and quarter in use are always shown in the top bar" (every role)',
      refusedIn: [],
    },
  ],

  // --- Students -----------------------------------------------------------------------------
  'GET /api/people/students': [
    TUTOR_STUDENT_LIST,
    HEADS_STUDENT_LIST,
    TEACHER_TAUGHT(
      `${WHO} > lists the taught students only: a taught class, a taught group, a planned move into it`,
    ),
  ],
  'GET /api/people/students/no-class': [
    {
      ...TUTOR_STUDENT_LIST,
      rule: `${TUTOR_STUDENT_LIST.rule}: the counter of the whole branch is not theirs`,
      refusedIn: [`${WHO} > refuses the counter of the branch and the photo of another class`],
    },
    HEADS_STUDENT_LIST,
    TEACHER_TAUGHT(
      `${WHO} > refuses the History and Relatives tabs, the export, the counter and the show`,
    ),
  ],
  'GET /api/people/students/:id': [
    TUTOR_OWN_CLASS(
      '02, Tutor: "the profiles of own class" (task 3.1c)',
      `${TUTOR_SCOPE} > refuses another class, a former member and a student with no class`,
    ),
    BASIC_OF_BRANCH(['head_teacher', 'senior_head_teacher']),
    TEACHER_TAUGHT(`${WHO} > refuses another student on the record, the photo and Ctrl+K`),
  ],
  'GET /api/people/students/:id/photo': [
    BASIC_OF_BRANCH(['head_teacher', 'senior_head_teacher']),
    // Task 11.48: the photo (a Basic field) of own classes and of the students taught only.
    TUTOR_OWN_CLASS(
      '02, Tutor: "no other student of the branch, except the students the Tutor teaches" (task 11.48)',
      `${WHO} > refuses the counter of the branch and the photo of another class`,
      `${WHO} > opens the photo of own class and of a taught student, refuses any other`,
    ),
    TEACHER_TAUGHT(`${WHO} > refuses another student on the record, the photo and Ctrl+K`),
  ],
  // The show is for the Principal alone; every scoped role is refused it, in its scope too.
  'POST /api/people/students/:id/identity': [
    TUTOR_OWN_CLASS(
      'edge/people-roles-accounts, Identity: Super Admin, Academic Vice Principal, Head Tutor; the Principal by a logged show; not the Tutor',
      `${TUTOR_SCOPE} > refuses the identity show to a Tutor`,
      `${STUDENTS} > refuses the show to a reader who sees the identity or may not see it`,
    ),
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: 'edge/people-roles-accounts, Identity: not a reader; the show is the Principal’s',
      refusedIn: [
        `${STUDENTS} > refuses the show to a reader who sees the identity or may not see it`,
      ],
    },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: 'edge/people-roles-accounts, Identity: not a reader; the show is the Principal’s',
      refusedIn: [
        `${PEOPLE} > refuses the identity show to a Senior Head Teacher who reads the record, writing nothing`,
      ],
    },
    TEACHER_TAUGHT(
      `${WHO} > refuses the History and Relatives tabs, the export, the counter and the show`,
    ),
  ],
  'POST /api/people/students/export': [
    TUTOR_OWN_CLASS(
      'edge/people-roles-accounts: "A Tutor exports the students of own class with every field the Tutor reads about them, and no other class"',
      `${TUTOR_SCOPE} > refuses a file with no row of the own class, and the consent filter`,
      `${TUTOR_SCOPE} > writes the own class only, with every group the Tutor reads, and counts the rows left out`,
      // Task 11.48 (review correction 2): the export reads every row of the branch; a Tutor
      // who also teaches never writes a taught student.
      `${WHO} > exports own class only, all rows or ticked, never a taught student`,
      `${WHO} > exports own class only, all rows or ticked`,
    ),
    {
      ...HEADS_STUDENT_LIST,
      rule: '02, Head Teacher: "Full student list across classes and groups; exports it with the Basic fields"',
    },
  ],
  'GET /api/people/students/:id/relatives': [
    TUTOR_OWN_CLASS(
      '02, Tutor: "the profiles of own class"; Contact: "the class Tutor" (task 3.1c, decision 2)',
      `${TUTOR_SCOPE} > is refused for another class and a former member, 404 for another branch and unknown`,
    ),
  ],
  // Task 11.53 (`02`, Tutor: "Reads the comments on the students of own class, read only").
  'GET /api/people/student-comments': [
    TUTOR_OWN_CLASS(
      '02, Tutor: "Reads the comments on the students of own class, read only" (task 11.53)',
      `${STUDENT_COMMENTS} > gives a Tutor and a Class teacher the students of own class, read only, and refuses another class’s`,
    ),
  ],
  'GET /api/people/students/:id/comments': [
    TUTOR_OWN_CLASS(
      '02, Tutor: "Reads the comments on the students of own class, read only" (task 11.53)',
      `${STUDENT_COMMENTS} > gives a Tutor and a Class teacher the students of own class, read only, and refuses another class’s`,
      `${STUDENT_COMMENTS} > refuses another student to a Tutor who also teaches`,
    ),
  ],
  'GET /api/people/students/:id/history': [
    TUTOR_OWN_CLASS(
      '04, Profile tabs (History); the Tutor reads own classes (task 3.3a, decision 9 as changed by correction 3)',
      `${GROUP_TRANSFERS} > lets the %s of the class read it and refuses one of another class`,
    ),
    {
      ...HEADS_OWN_CLASSES,
      rule: '02, Head Teacher: "Full student list across classes and groups"; 04, Movements: Head Teachers move students between groups (task 3.3a, decision 9: class-wide)',
    },
  ],
  'GET /api/people/students/:id/leaving-results': [
    TUTOR_OWN_CLASS(
      '02, Tutor: "the profiles of own class"; a student who left is of no class now',
      `${LEAVING} > refuses the %s of the class alone, a student who left being of no class now, and answers one who also reads the record`,
    ),
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: RESULTS_RULE_HEADS,
      refusedIn: [
        `${LEAVING} > answers each subject only to a reader who reads its journal whole, and refuses the readers outside the record`,
      ],
    },
    TEACHER_TAUGHT(
      `${LEAVING} > answers each subject only to a reader who reads its journal whole, and refuses the readers outside the record`,
    ),
  ],
  'GET /api/search/students': [
    TUTOR_OWN_CLASS(
      'edge/people-roles-accounts: "Search returns only records the person may open" (the Tutor: own class)',
      `${PEOPLE_SEARCH} > lists for the Tutor the students of own class, in force and planned, and no other`,
      `${PEOPLE_SEARCH} > lists for a Class teacher the students of own class and no other`,
    ),
    HEADS_STUDENT_LIST,
    TEACHER_TAUGHT(`${WHO} > refuses another student on the record, the photo and Ctrl+K`),
  ],

  // --- Student results ----------------------------------------------------------------------
  'GET /api/results/students/:id': [
    TUTOR_OWN_CLASS(
      RESULTS_RULE_TUTOR,
      `${RESULTS} > answers a Teacher who teaches the student another subject only that subject, and the class %s every subject of the class`,
      ...RESULTS_TUTOR_TESTS,
    ),
    ...studentResultLines(RESULTS_HEAD_TESTS, TEACHER_TAUGHT(...RESULTS_HEAD_TESTS)).slice(1),
  ],
  'GET /api/results/students/:id/tabs': studentResultLines(
    RESULTS_HEAD_TESTS,
    TEACHER_TAUGHT(...RESULTS_HEAD_TESTS),
  ),
  'GET /api/results/students/:id/attendance': studentResultLines(
    RESULTS_HEAD_TESTS,
    TEACHER_TAUGHT(...RESULTS_HEAD_TESTS),
  ),
  'GET /api/results/students/:id/lessons': studentResultLines(
    [
      `${RESULTS} > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id`,
    ],
    {
      roles: ['teacher'],
      scope: 'own_lessons',
      rule: '02, Teacher: journals of own classes and groups (task 9.1, decision 4)',
      refusedIn: [
        `${RESULTS} > answers a Teacher who teaches the student another subject only that subject, and the class %s every subject of the class`,
      ],
    },
  ),

  // --- Rating -------------------------------------------------------------------------------
  'GET /api/results/rating/choices': ratingLines({
    tutor: [RATING_BIG],
    head: [RATING_CHOICES_HEADS],
    senior: [RATING_CHOICES_HEADS],
    teacher: [RATING_BIG],
  }),
  'GET /api/results/rating/subject': ratingLines({
    tutor: [RATING_BIG],
    head: [RATING_BIG],
    senior: [RATING_SENIOR],
    teacher: [RATING_BIG],
  }),
  'GET /api/results/rating/class': ratingLines({
    tutor: [RATING_BIG],
    head: [RATING_BIG],
    senior: [RATING_SENIOR],
    teacher: [RATING_BIG],
  }),
  'GET /api/results/rating/classes': ratingLines({
    tutor: [RATING_BIG],
    head: [RATING_BIG],
    senior: [RATING_BIG],
    teacher: [RATING_BIG],
  }),
  'POST /api/results/rating/export': ratingLines({
    tutor: [RATING_BIG, RATING_EXPORT],
    head: [RATING_EXPORT],
    senior: [RATING_EXPORT],
    teacher: [RATING_EXPORT],
  }),

  // --- Early-warning list (task 9.4a, decisions 1 and 7) ------------------------------------
  'GET /api/results/early-warning': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: '08, Early-warning list: the Tutor, the students of own classes on the reference date (task 9.4a, decision 1)',
      refusedIn: [
        `${WARNING} > shows each reader their own scope, the attendance reasons only to the Head Tutor and the Spiritual Vice Principal, with a %s`,
      ],
    },
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: '02, Scope: "For own subjects in own branch: ... the early-warning list"',
      refusedIn: [
        `${WARNING} > shows each reader their own scope, the attendance reasons only to the Head Tutor and the Spiritual Vice Principal, with a %s`,
      ],
    },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: '02, Scope: "For own subjects in own branch: ... the early-warning list"; Senior Head Teacher in every branch',
      refusedIn: [
        `${RESULTS_OWN} > leaves every entry out for a Senior Head Teacher of another subject`,
      ],
    },
    {
      roles: ['teacher'],
      scope: 'own_lessons',
      rule: '08, Early-warning list: the Teacher, own journals (task 9.4a, decision 1)',
      refusedIn: [
        `${WARNING} > shows each reader their own scope, the attendance reasons only to the Head Tutor and the Spiritual Vice Principal, with a %s`,
      ],
    },
  ],
  'POST /api/results/early-warning/handled': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: 'Task 9.4a: the Tutor marks the students of own classes handled (permission review, must-fix 1)',
      refusedIn: [
        `${RESULTS_OWN} > refuses the Tutor of another class the mark handled, writing nothing`,
      ],
    },
    {
      roles: ['teacher'],
      scope: 'own_lessons',
      rule: 'Task 9.4a: the Teacher marks the entries of own journals handled',
      refusedIn: [
        `${WARNING} > marks a reason handled with a note, audited, hides it, and refuses in order: 404 for each body id, 403 out of scope, 409 not listed`,
      ],
    },
  ],

  // --- Appointments -------------------------------------------------------------------------
  'GET /api/access/head-teachers': [
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: '02, Scope: own subjects; the list shows the appointments of the reader’s subjects (task 2.3b-1)',
      refusedIn: [
        `${HEADS} > shows a Head Teacher alone neither another subject nor its Senior Head Teacher`,
      ],
    },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: '02, Senior Head Teacher: "Sees the Head Teachers of those subjects"',
      refusedIn: [
        `${HEADS} > shows a Senior Head Teacher alone the holders of their subjects in a branch of no own role`,
      ],
    },
  ],

  // --- Classes ------------------------------------------------------------------------------
  'GET /api/classes': [
    TUTOR_OWN_CLASS(
      '02, Tutor: "Own class or classes" (task 3.1c, decisions 1 and 9)',
      `${TUTOR_SCOPE} > lists the own classes only and reads them with their members`,
    ),
    HEADS_OWN_CLASSES,
  ],
  'GET /api/classes/:id': [
    TUTOR_OWN_CLASS(
      '02, Tutor: "Own class or classes" (task 3.1c, decisions 1 and 9)',
      `${TUTOR_SCOPE} > refuses another class 403 and another branch's or an unknown one 404`,
    ),
    HEADS_OWN_CLASSES,
  ],
  'GET /api/classes/:id/members': [
    TUTOR_OWN_CLASS(
      '02, Tutor: "Own class or classes" (task 3.1c, decisions 1 and 9)',
      `${TUTOR_SCOPE} > refuses another class 403 and another branch's or an unknown one 404`,
    ),
    HEADS_OWN_CLASSES,
  ],
  'GET /api/search/classes': [
    TUTOR_OWN_CLASS(
      'edge/people-roles-accounts: "Search returns only records the person may open" (the Tutor: own class)',
      `${CLASS_SEARCH} > finds own class and no other, by name and by a Cyrillic look-alike spelling`,
      `${CLASS_SEARCH} > finds for a Class teacher own class and the groups drawing from it, and no other`,
    ),
    HEADS_OWN_CLASSES,
  ],

  // --- Groups (task 3.2a, decisions 2 and 11 of #91) ----------------------------------------
  'GET /api/search/groups': [
    TUTOR_OWN_CLASS(
      'Task 3.2a, decision 11 (Look first): the groups that draw from own classes',
      `${CLASS_SEARCH} > finds the groups drawing from own class, and not one drawing from another class only`,
      `${CLASS_SEARCH} > finds for a Class teacher own class and the groups drawing from it, and no other`,
    ),
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: '02, Scope: "For own subjects in own branch: ... groups"',
      refusedIn: [
        `${CLASS_SEARCH} > a Head Teacher and the Senior Head Teacher find the groups of own subjects only`,
      ],
    },
  ],
  'GET /api/groups': groupLines(
    `${GROUPS} > lets the readers of 02 read every group, the Head Teachers own subjects, the Tutor own classes`,
    `${GROUPS} > lets a Class teacher read the groups of own class only`,
  ),
  'GET /api/groups/:id': groupLines(
    `${GROUPS} > lets the readers of 02 read every group, the Head Teachers own subjects, the Tutor own classes`,
    `${GROUPS} > lets a Class teacher read the groups of own class only`,
  ),
  'GET /api/groups/:id/members': [
    TUTOR_OWN_CLASS(
      'Task 3.2a, decision 11 (Look first): the groups that draw from own classes, the own class’s members',
      `${GROUP_MEMBERS} > lets a Tutor read the members of own class only, with a count of the others`,
      `${GROUP_MEMBERS} > lets a Class teacher read the members of own class only, with a count of the others`,
    ),
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: '02, Scope: "For own subjects in own branch: ... groups"',
      refusedIn: [
        `${GROUP_MEMBERS} > lets a Head Teacher read a group of own subjects, not another`,
      ],
    },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: '02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch',
      refusedIn: [
        `${GROUP_MEMBERS} > lets a Senior Head Teacher read a group of own subjects in a branch of no assignment of theirs`,
      ],
    },
  ],
  // Task 11.29: the Groups page by set and the set's page (`05`, Group sets, "Who"); the
  // Head Teachers place, take out and withdraw in own subjects (decision 7).
  'GET /api/groups/sets': setReadLines(),
  'GET /api/groups/:id/set': setReadLines(),
  'POST /api/groups/:id/members': setChangeLines(),
  'POST /api/groups/:id/members/:memberId/withdraw': setChangeLines(),
  'POST /api/groups/:id/members/:memberId/take-out': setChangeLines(),
  'POST /api/groups/:id/set/automatic': setChangeLines(),
  'POST /api/groups/transfers': [
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: '02, Head Teacher: "Moves students between groups of those subjects" (task 3.3a, decision 2)',
      refusedIn: [
        `${PEOPLE} > is refused to a Head Teacher and a Senior Head Teacher of another subject, writing nothing`,
        `${GROUP_TRANSFERS} > refuses a Head Teacher another subject, and a date in the past`,
        `${GROUP_TRANSFERS} > lets a Senior Head Teacher move own subjects in a second branch and refuses another subject`,
      ],
    },
  ],
  'POST /api/groups/transfers/:id/change': transferLines(),
  'POST /api/groups/transfers/:id/cancel': transferLines(),
  'POST /api/groups/transfers/:id/undo': transferLines(),
  // Task 11.30: the same moves on a group set, by ids; a session and a key.
  'POST /api/groups/:id/members/:memberId/move': setMoveLines(),
  'POST /api/groups/moves/:moveId/change': setMoveLines(),
  'POST /api/groups/moves/:moveId/cancel': setMoveLines(),
  'POST /api/groups/moves/:moveId/undo': setMoveLines(),

  // --- Timetable views ----------------------------------------------------------------------
  'GET /api/timetable/views/choices': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: '02, Tutor: "Sees the timetable of own class, not the whole school\'s" (task 11.48)',
      refusedIn: [
        `${VIEWS} > lists what each role may open`,
        VIEWS_CLASS_TEACHER,
        VIEWS_TUTOR_HEAD,
      ],
    },
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: VIEWS_RULE_HEADS,
      refusedIn: [
        `${TIMETABLE_OWN} > leaves the teachers of another subject, the school, the classes and the rooms out of the choices of a Head Teacher and a Senior Head Teacher`,
      ],
    },
    {
      roles: ['teacher'],
      scope: 'own_lessons',
      rule: VIEWS_RULE_TEACHER,
      refusedIn: [`${VIEWS} > lists what each role may open`, VIEWS_CLASS_TEACHER],
    },
  ],
  'GET /api/timetable/views/branch': headViewLines(
    TUTOR_OWN_CLASS(
      '06: "Tutors and Class teachers see the timetable of their own class, not the whole school" (task 11.48)',
      VIEWS_TUTOR,
      VIEWS_CLASS_TEACHER,
      VIEWS_TUTOR_HEAD,
      VIEWS_ACTING,
    ),
  ),
  'GET /api/timetable/views/class': headViewLines(
    TUTOR_OWN_CLASS(
      '02, Tutor: "the timetable of own class" (5.9a decision 3)',
      VIEWS_TUTOR,
      VIEWS_CLASS_TEACHER,
      VIEWS_ACTING,
    ),
  ),
  'GET /api/timetable/views/room': headViewLines(
    TUTOR_OWN_CLASS(
      '06, Views and outputs: the Tutor own class, no room (5.9a decision 3; task 11.48)',
      VIEWS_TUTOR,
      VIEWS_CLASS_TEACHER,
    ),
  ),
  'GET /api/timetable/views/teacher': headViewLines({
    roles: ['tutor', 'class_teacher'],
    scope: 'own_lessons',
    rule: '5.9a decision 3: the Tutor reads the own teacher view only',
    refusedIn: [VIEWS_TUTOR, VIEWS_CLASS_TEACHER],
  }),
  'POST /api/timetable/views/export': [
    TUTOR_OWN_CLASS(
      '06, Views and outputs, with the 5.9a scope: the Tutor prints own class, never the school (task 11.48)',
      `${VIEWS_EXPORT} > lets the Tutor print own class only, never the school, writing nothing for a refusal`,
      `${VIEWS_EXPORT} > lets a Class teacher print own class only, never the school, writing nothing for a refusal`,
      `${VIEWS_EXPORT} > writes none for a refusal or a PDF that could not be made, and sends no file`,
    ),
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: VIEWS_RULE_HEADS,
      refusedIn: [
        `${VIEWS_EXPORT} > refuses a Head Teacher of another subject the teachers of this one`,
        `${VIEWS_EXPORT} > writes none for a refusal or a PDF that could not be made, and sends no file`,
      ],
    },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: VIEWS_RULE_HEADS,
      refusedIn: [
        `${VIEWS_EXPORT} > lets a Senior Head Teacher print a teacher of own subject in the branch, nothing else`,
        `${TIMETABLE_OWN} > refuses a Senior Head Teacher of another subject and a Teacher the file of another teacher, logging nothing`,
      ],
    },
    {
      roles: ['teacher'],
      scope: 'own_lessons',
      rule: VIEWS_RULE_TEACHER,
      refusedIn: [
        `${VIEWS_EXPORT} > lets a teacher print their own timetable and nobody else’s`,
        `${TIMETABLE_OWN} > refuses a Senior Head Teacher of another subject and a Teacher the file of another teacher, logging nothing`,
      ],
    },
  ],
  // Task 11.7, plan decision 4 (Look first): what is addressed to the account.
  'GET /api/announcements-feed': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: 'Task 11.7, plan decision 4: the classes and grades of the own class, besides the school and the branch',
      refusedIn: [
        'src/modules/announcements/announcements.test.ts > shows the Tutor the own class',
      ],
    },
    {
      roles: ['teacher', 'head_teacher', 'senior_head_teacher'],
      scope: 'own_lessons',
      rule: 'Task 11.7, plan decision 4: the classes and grades of the teaching load in force, besides the school and the branch',
      refusedIn: [
        'src/modules/announcements/announcements.test.ts > shows a Teacher the classes of the load in force and their grades, not another class',
        'src/modules/announcements/announcements.test.ts > shows a Head Teacher and a Senior Head Teacher without load of the class, and a Nurse, the school and branch items only',
      ],
    },
  ],
  'GET /api/timetable/home': [
    {
      roles: ['tutor', 'class_teacher', 'head_teacher', 'senior_head_teacher'],
      scope: 'own_lessons',
      rule: 'Task 5.9b: the caller’s own lessons and exams of the week; the query takes no field',
      refusedIn: [
        `${TIMETABLE_OWN} > lists only the own lessons on the home page of a Tutor, a Class teacher, a Head Teacher and a Senior Head Teacher`,
      ],
    },
    {
      roles: ['teacher'],
      scope: 'own_lessons',
      rule: 'Task 5.9b: the caller’s own lessons and exams of the week; the query takes no field',
      refusedIn: [`${HOME} > refuses a query that names a person (spec review should-fix 4)`],
    },
  ],

  // --- The reports of `08` over the journal (task 9.3b-2, decision 1) ---------------------------
  'GET /api/results/reports/attendance': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: `${REPORTS_RULE}: Tutor, the students of own classes`,
      refusedIn: [REPORT_TUTOR],
    },
  ],
  'POST /api/results/reports/attendance/export': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: `${REPORTS_RULE}: Tutor, the students of own classes`,
      refusedIn: [REPORT_EXPORT_SCOPE],
    },
  ],
  'GET /api/results/reports/choices': reportLines({ tutor: REPORT_READERS, heads: REPORT_READERS }),
  'GET /api/results/reports/results-table': reportLines({
    tutor: REPORT_READERS,
    heads: REPORT_READERS,
  }),
  'GET /api/results/reports/subject-mastery': reportLines({
    tutor: REPORT_READERS,
    heads: REPORT_READERS,
  }),
  'POST /api/results/reports/export': reportLines({
    tutor: REPORT_EXPORT_SCOPE,
    heads: REPORT_EXPORT_SCOPE,
  }),
};

function groupLines(test: string, classTeacher?: string): ScopeLine[] {
  return [
    TUTOR_OWN_CLASS(
      'Task 3.2a, decision 11 (Look first): the groups that draw from own classes',
      test,
      ...(classTeacher === undefined ? [] : [classTeacher]),
    ),
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: '02, Scope: "For own subjects in own branch: ... groups"',
      refusedIn: [test],
    },
  ];
}

function setReadLines(): ScopeLine[] {
  return [
    TUTOR_OWN_CLASS(
      '05, Group sets, Who: "A Tutor reads the sets that draw from own classes"',
      `${GROUP_SETS} > lets a Tutor read the sets of own classes only, and names only own students`,
    ),
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: '05, Group sets, Who: "The Head Teacher: the sets of own subjects in own branch. The Senior Head Teacher: own subjects in every branch"',
      refusedIn: [
        `${GROUP_SETS} > lets a Head Teacher of English read only English sets, and refuses a maths set, its withdraw and take-out`,
        `${GROUP_SETS} > lets the Senior Head Teacher read, place automatically, take out and withdraw in own subjects in another branch, and refuses mathematics there`,
      ],
    },
  ];
}

function setChangeLines(): ScopeLine[] {
  return [
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: '05, Group sets, Who: the Head Teacher places, moves, takes out and withdraws in the sets of own subjects (task 11.29, decision 7)',
      refusedIn: [
        `${GROUP_SETS} > lets a Head Teacher of English place, withdraw and take out in an English set, and refuses mathematics`,
        `${GROUP_SETS} > lets a Head Teacher of English read only English sets, and refuses a maths set, its withdraw and take-out`,
      ],
    },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: '05, Group sets, Who: the Senior Head Teacher, own subjects in every branch',
      refusedIn: [
        `${GROUP_SETS} > lets the Senior Head Teacher place in own subjects in another branch, and refuses another subject`,
        `${GROUP_SETS} > lets the Senior Head Teacher read, place automatically, take out and withdraw in own subjects in another branch, and refuses mathematics there`,
      ],
    },
  ];
}

function setMoveLines(): ScopeLine[] {
  return [
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: '05, Group sets, Who: the Head Teacher moves in the sets of own subjects; 02, Integration keys (task 11.30)',
      refusedIn: [
        `${GROUP_TRANSFERS} > refuses as the record’s group transfer: another subject, a group not of the class, a full group, a past date for a Head Teacher`,
        'src/modules/classes/group-set-keys.test.ts > refuses a Head Teacher of English every route in a mathematics set',
      ],
    },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: '02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch',
      refusedIn: [
        'src/modules/classes/group-set-keys.test.ts > lets a Senior Head Teacher of English place, move, take out and withdraw in every branch, and refuses mathematics',
      ],
    },
  ];
}

function transferLines(): ScopeLine[] {
  return [
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: '02, Head Teacher: "Moves students between groups of those subjects" (task 3.3a, decision 2)',
      refusedIn: [
        `${GROUP_TRANSFERS} > lets a Head Teacher change, cancel and undo moves of own subjects only, naming the assignment`,
      ],
    },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: '02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch',
      refusedIn: [
        `${PEOPLE} > is refused to a Senior Head Teacher of another subject on change, cancel and undo, writing nothing`,
      ],
    },
  ];
}
