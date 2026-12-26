import type { RouteScopes, ScopeLine } from '../route-scope-check.js';

// Task 10.3a: the limit inside each journal route for the scoped roles it lets in, and the
// tests that call the route outside that limit and see it refused.

const SCOPE = 'src/modules/journal/scope-refusals.test.ts';
const GRID = 'src/modules/journal/journals.test.ts';
const READERS = 'src/modules/journal/rating-readers.test.ts';
const ATTENDANCE = 'src/modules/journal/attendance.test.ts';
const EXPORTS = 'src/modules/journal/journal-exports.test.ts';
const STATUS = 'src/modules/journal/lesson-status.test.ts';
const HOME = 'src/modules/results/home-pages.test.ts';
const CLASS_ATTENDANCE = 'src/modules/journal/class-attendance.test.ts';
const DELIVERY = 'src/modules/plans/plan-delivery.test.ts';
const EXEMPTIONS = 'src/modules/journal/exemptions.test.ts';
const EXEMPTIONS_ACCESS = 'src/modules/journal/exemptions-access.test.ts';
const ABSENCES = 'src/modules/journal/student-absences.test.ts';
const ABSENCE_FILES = 'src/modules/journal/exemption-files.test.ts';
const ROSTER = 'src/modules/journal/roster-reports.test.ts';

const at = (file: string, title: string) => `${file} > ${title}`;

// Task 11.59: the comments for the tutor.
const TUTOR_COMMENTS = 'src/modules/journal/tutor-comments.test.ts';
const TUTOR_COMMENTS_RULE =
  '07, Entering data, Comments: "open until the Tutor or Class teacher of the class the student is in today (an acting one while set) resolves it"; 08, the Tutor row: "the open comments for the tutor on the students of own classes"';

// The rules.
const TEACHER_READS =
  '02, Teacher: "Journals of own classes and groups"; 07, Who can do what (a substitute: the substituted lesson only; task 6.2, decision 19)';
const HEAD_READS =
  '02, Head Teacher: "Views journals and lesson plans of those subjects"; 07, Who can do what: "View all journals of their subjects, a Head Teacher in own branch"';
const SENIOR_READS =
  '02, Senior Head Teacher: everything a Head Teacher can do, for the subjects given to them, in every branch; 07, Who can do what';
const TUTOR_READS =
  '07, Who can do what, Tutor: "Views journals of own class" (task 6.2, decision 2)';
const TEACHER_ENTERS =
  '07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only"';
const TUTOR_ENTERS =
  '07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class';
const OWN_UNLOCK =
  '02, Head Teacher / Senior Head Teacher: "Also works as a Teacher"; an unlock is asked for a lesson or rating exam the person enters (task 8.4, decision 8)';
const OWN_REQUESTS =
  '02, Own requests; task 8.4: the requests the person sent; "deciding" lists only those the reader may decide; "branch" is the whole-branch readers\'';
const DECIDES =
  '02, Head Teachers and Senior Head Teachers, Who approves: "A teacher\'s unlock ... goes to the Head Teacher of the subject"; the Senior Head Teacher of the subject sees it too';
const OWN_REMINDERS =
  "07, Reminders: the caller's own lessons (task 8.7, decisions 12 and 13), for every role";
const BRANCH_EXPORT =
  "task 8.9, decision 3: the branch export is the whole-branch readers' (Super Admin, Principal, Academic Vice Principal); others export their own journals";
const OWN_EXPORTS =
  "task 8.9, decision 12: the person's own branch exports, access checked again at download";
const EXEMPTION_CARDS =
  "edge/exemptions, row 11; 07, Problem cases: \"The student's Tutor and teachers see 'back from exemption'\": own classes for a Tutor, own lessons today for everyone (task 8.5, permission review 11)";
const ABSENCE_REASONS =
  '02, Tutor: "Records the reason for an absence, without changing the mark" (own class; task 8.6)';

// The tests.
const GRID_TEACHER = at(
  GRID,
  'refuses a teacher of another journal, and reads a teacher who is also Head Tutor whole',
);
const GRID_HEAD = at(
  GRID,
  'gives a Head Teacher the journals of own subjects and refuses the others',
);
const GRID_SENIOR = at(
  GRID,
  'gives a Senior Head Teacher the journals of own subjects in the branch of the request only',
);
const GRID_TUTOR = at(
  GRID,
  "gives a %s the journals of own class whole and refuses another class's",
);
const WRITES_TUTOR = at(
  SCOPE,
  'refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing',
);
const WRITES_TEACHER = at(
  SCOPE,
  'refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing',
);
const UNLOCK_HEADS = at(
  SCOPE,
  'refuses a Head Teacher and a Senior Head Teacher of the subject an unlock of a lesson and of a rating exam they do not teach, writing nothing',
);
const UNLOCKS = at(
  SCOPE,
  'lists, decides and withdraws only own requests and those of own subjects, refusing the rest and writing nothing, with a %s',
);
const REMINDERS = at(
  SCOPE,
  "gives every role its own reminders only, never the lessons of the journal's teacher, with a %s",
);
const HISTORIES = at(
  SCOPE,
  'refuses a Senior Head Teacher of another subject the history of a cell, of a rating entry and of a comment, and a teacher of another journal the history of a comment',
);
const CARD = at(
  SCOPE,
  'refuses the lesson card to a %s of another class and a Senior Head Teacher of another subject',
);
const CARDS_TODAY = at(
  SCOPE,
  'shows a Head Teacher and a Senior Head Teacher of the subject none of the exemption cards of lessons they do not teach',
);
const BRANCH_EXPORTS = at(
  SCOPE,
  'keeps the branch export to its readers: a scoped role asks for none, lists none of another and gets no file of it, writing nothing, with a %s',
);
const READERS_TUTOR = at(
  READERS,
  'gives the %s of one class of the group the rows of own class only, also in both histories',
);
const READERS_HEAD = at(
  READERS,
  'lets a Head Teacher of the subject read both histories, and refuses one of another subject and a Teacher with no lesson',
);
const CELL_TEACHER = at(
  ATTENDANCE,
  'answers the lines of the cells the reader’s grid shows, attendance only for a Head Tutor, and refuses a substitute outside their lesson',
);
const CELL_READERS = at(
  ATTENDANCE,
  'answers every reader whose grid shows the cell, and refuses a %s of another class and a Head Teacher of another subject',
);

/**
 * The owner, 26 December 2026: the Head Teacher (own branch) and the Senior Head Teacher of the
 * journal's subject oversee its rating exam (the date, the total, corrections), "exempt" and "not
 * held" excepted.
 */
const HEAD_RATING =
  '07, Entering data, Rating exam: "The Head Teacher of the subject in the branch and its Senior Head Teacher oversee the exam as the Academic Vice Principal does"';
const RATING_HEAD_REFUSED = at(
  'src/modules/journal/journal-locks.test.ts',
  "lets the subject's Head Teacher and Senior Head Teacher set the date and total and correct entries after the lock, and refuses a Head Teacher of another subject or branch",
);

/** The same limits for the Tutor and the Teacher on a write of a lesson, its rating exam or its comments. */
const entryLines: readonly ScopeLine[] = [
  {
    roles: ['tutor', 'class_teacher'],
    scope: 'own_lessons',
    rule: TUTOR_ENTERS,
    refusedIn: [WRITES_TUTOR],
  },
  { roles: ['teacher'], scope: 'own_lessons', rule: TEACHER_ENTERS, refusedIn: [WRITES_TEACHER] },
];

/** A write of the rating exam: the entry lines and the subject's Head Teachers. */
const ratingLines: readonly ScopeLine[] = [
  ...entryLines,
  {
    roles: ['head_teacher', 'senior_head_teacher'],
    scope: 'subjects',
    rule: HEAD_RATING,
    refusedIn: [RATING_HEAD_REFUSED],
  },
];

/** The four readers of a journal, as the grid decides them. */
const gridLines: readonly ScopeLine[] = [
  { roles: ['teacher'], scope: 'own_lessons', rule: TEACHER_READS, refusedIn: [GRID_TEACHER] },
  { roles: ['head_teacher'], scope: 'subjects', rule: HEAD_READS, refusedIn: [GRID_HEAD] },
  {
    roles: ['senior_head_teacher'],
    scope: 'subjects',
    rule: SENIOR_READS,
    refusedIn: [GRID_SENIOR],
  },
  { roles: ['tutor', 'class_teacher'], scope: 'class', rule: TUTOR_READS, refusedIn: [GRID_TUTOR] },
];

const unlockRequestLines: readonly ScopeLine[] = [
  ...entryLines,
  {
    roles: ['head_teacher', 'senior_head_teacher'],
    scope: 'own_lessons',
    rule: OWN_UNLOCK,
    refusedIn: [UNLOCK_HEADS],
  },
];

const ownExportLines: readonly ScopeLine[] = [
  {
    roles: ['tutor', 'class_teacher', 'teacher', 'head_teacher', 'senior_head_teacher'],
    scope: 'own_requests',
    rule: OWN_EXPORTS,
    refusedIn: [BRANCH_EXPORTS],
  },
];

const ROSTER_SENDS =
  '07, Entering data, Not in this group: "Whoever may enter the lesson may send it, also after the edit period" (task 11.56)';
const ROSTER_READS =
  '05, Roster reports: the people who place students; a Head Teacher and a Senior Head Teacher those of own subjects (task 11.56)';
const ROSTER_REFUSED = at(
  ROSTER,
  'refuses a teacher of another journal, the Tutor of the class and a Head Teacher of the subject who do not teach the lesson, a student not in it and a lesson not held, writing nothing',
);
const ROSTER_READERS = at(
  ROSTER,
  'lists the reports for the Academic Vice Principal and the Head Teachers of the subject, open first, with the state filter, and refuses another subject’s',
);
const rosterReaderLines: readonly ScopeLine[] = [
  {
    roles: ['head_teacher', 'senior_head_teacher'],
    scope: 'subjects',
    rule: ROSTER_READS,
    refusedIn: [ROSTER_READERS],
  },
];

export const JOURNAL_SCOPES: RouteScopes = {
  'GET /api/journal/journals': gridLines,
  'GET /api/journal/journals/:journalId': gridLines,

  'POST /api/journal/lessons/:lessonId/attendance': entryLines,
  'POST /api/journal/lessons/:lessonId/all-present': entryLines,
  'POST /api/journal/lessons/:lessonId/undo': entryLines,
  'POST /api/journal/lessons/:lessonId/copy-attendance': entryLines,
  'POST /api/journal/lessons/:lessonId/works': entryLines,
  'DELETE /api/journal/lessons/:lessonId/works/:workId': entryLines,
  'PUT /api/journal/lessons/:lessonId/works/total': entryLines,
  'PUT /api/journal/lessons/:lessonId/works/:workId/title': entryLines,
  'PUT /api/journal/lessons/:lessonId/topic': entryLines,
  'PUT /api/journal/lessons/:lessonId/plan-works/:planWorkId/title': entryLines,
  'DELETE /api/journal/lessons/:lessonId/plan-works/:planWorkId': entryLines,
  'PUT /api/journal/lessons/:lessonId/works/not-held': entryLines,
  'POST /api/journal/lessons/:lessonId/scores': entryLines,
  'POST /api/journal/lessons/:lessonId/not-graded': entryLines,
  'PUT /api/journal/lessons/:lessonId/delivery': entryLines,
  'PUT /api/journal/lessons/:lessonId/homework-given': entryLines,
  'PUT /api/journal/journals/:journalId/rating/:quarterId/date': ratingLines,
  // "Not held" is the Academic Vice Principal's (decision 7 of the rating exam, rating.service.ts): the journal's own
  // teacher is refused too; the test proves the refusal outside the own journal.
  'PUT /api/journal/journals/:journalId/rating/:quarterId/not-held': ratingLines,
  'POST /api/journal/journals/:journalId/rating/:quarterId/entries': ratingLines,
  // The owner's spec change of 25 December 2026: the total is set as the hand date is.
  'PUT /api/journal/journals/:journalId/rating/:quarterId/total': ratingLines,
  'PUT /api/journal/comments': entryLines,

  'POST /api/journal/lessons/:lessonId/unlocks': unlockRequestLines,
  'POST /api/journal/journals/:journalId/rating/:quarterId/unlocks': unlockRequestLines,
  'GET /api/journal/unlocks': [
    {
      roles: ['tutor', 'class_teacher', 'teacher'],
      scope: 'own_requests',
      rule: OWN_REQUESTS,
      refusedIn: [UNLOCKS],
    },
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: `${DECIDES}; ${OWN_REQUESTS}`,
      refusedIn: [UNLOCKS],
    },
  ],
  'POST /api/journal/unlocks/:unlockId/decide': [
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: DECIDES,
      refusedIn: [UNLOCKS],
    },
  ],
  'POST /api/journal/unlocks/:unlockId/withdraw': [
    {
      roles: ['tutor', 'class_teacher', 'teacher', 'head_teacher', 'senior_head_teacher'],
      scope: 'own_requests',
      rule: '02, Own requests; task 8.4: only the person who sent a request withdraws it',
      refusedIn: [UNLOCKS],
    },
  ],

  'GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history': [
    { roles: ['teacher'], scope: 'own_lessons', rule: TEACHER_READS, refusedIn: [READERS_HEAD] },
    { roles: ['head_teacher'], scope: 'subjects', rule: HEAD_READS, refusedIn: [READERS_HEAD] },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: SENIOR_READS,
      refusedIn: [HISTORIES],
    },
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: TUTOR_READS,
      refusedIn: [READERS_TUTOR],
    },
  ],
  'GET /api/journal/comments/history': [
    { roles: ['teacher'], scope: 'own_lessons', rule: TEACHER_READS, refusedIn: [HISTORIES] },
    { roles: ['head_teacher'], scope: 'subjects', rule: HEAD_READS, refusedIn: [READERS_HEAD] },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: SENIOR_READS,
      refusedIn: [HISTORIES],
    },
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: TUTOR_READS,
      refusedIn: [READERS_TUTOR],
    },
  ],
  'GET /api/journal/lessons/:lessonId/students/:studentId/history': [
    { roles: ['teacher'], scope: 'own_lessons', rule: TEACHER_READS, refusedIn: [CELL_TEACHER] },
    { roles: ['head_teacher'], scope: 'subjects', rule: HEAD_READS, refusedIn: [CELL_READERS] },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: SENIOR_READS,
      refusedIn: [HISTORIES],
    },
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: TUTOR_READS,
      refusedIn: [CELL_READERS],
    },
  ],
  'GET /api/journal/lessons/:lessonId/card': [
    {
      roles: ['teacher'],
      scope: 'own_lessons',
      rule: `${TEACHER_READS}; 09, In the journal: "Clicking it opens the lesson card"`,
      refusedIn: [
        at(
          DELIVERY,
          'refuses a teacher who reads neither the journal nor the plan, and 404s another branch or an unknown lesson',
        ),
      ],
    },
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: HEAD_READS,
      refusedIn: [
        at(
          DELIVERY,
          'refuses the Academic Vice Principal both marks, and gives the card whole to the Head Teacher of the subject, the Senior Head Teacher and the vice; a Head Teacher of another subject is refused',
        ),
      ],
    },
    { roles: ['senior_head_teacher'], scope: 'subjects', rule: SENIOR_READS, refusedIn: [CARD] },
    { roles: ['tutor', 'class_teacher'], scope: 'class', rule: TUTOR_READS, refusedIn: [CARD] },
  ],

  'GET /api/journal/reminders': [
    {
      roles: ['tutor', 'class_teacher', 'teacher', 'head_teacher', 'senior_head_teacher'],
      scope: 'own_lessons',
      rule: OWN_REMINDERS,
      refusedIn: [REMINDERS],
    },
  ],
  'GET /api/journal/attendance-today': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: '08, Home pages by role, Tutor; 02, Tutor: "attendance per lesson and daily attendance in percent" of own class (task 9.4b)',
      refusedIn: [
        at(
          HOME,
          'gives a Tutor the own class: the day, the week, below the threshold and who is absent now',
        ),
      ],
    },
  ],
  'GET /api/journal/class-attendance': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: 'the proposed 07 text, Class attendance: "the Tutor and the Class teacher, own classes only" (task 11.50)',
      refusedIn: [
        at(
          CLASS_ATTENDANCE,
          'gives a Tutor own classes, and refuses another class of the branch, a former one and another branch’s',
        ),
      ],
    },
  ],
  'GET /api/journal/discipline': [
    {
      roles: ['head_teacher'],
      scope: 'subjects',
      rule: '08, Journal discipline: own subjects for a Head Teacher (task 8.7, decision 6)',
      refusedIn: [
        at(
          STATUS,
          'refuses a range of more than 92 days or outside one year, and an unknown department; a Head Teacher of another subject sees nobody',
        ),
      ],
    },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: '08, Journal discipline: own subjects for a Senior Head Teacher, in every branch (task 8.7, decision 6)',
      refusedIn: [
        at(
          STATUS,
          'gives the Senior Head Teacher the teachers of own subjects in a branch without an appointment there, not those of another subject',
        ),
      ],
    },
  ],
  'GET /api/journal/lessons-today': [
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: '08, Home pages by role: lessons today, the same scope as the counts per teacher (task 9.4b; task 8.7, decision 6)',
      refusedIn: [
        at(
          HOME,
          'counts the held lessons by status as the counts per teacher do, the lessons ahead apart, and keeps the Head Teacher to own subjects',
        ),
      ],
    },
  ],

  'POST /api/journal/journals/:journalId/export': [
    {
      roles: ['teacher'],
      scope: 'own_lessons',
      rule: '07: "Export to Excel and PDF"; task 8.9, decision 1: "teachers export their own journals"',
      refusedIn: [
        at(
          EXPORTS,
          'writes attendance only for a reader of attendance, and refuses a month outside the quarter, a lesson reader, another branch and an unknown quarter',
        ),
      ],
    },
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: 'task 8.9: the export follows the scope of the grid (subjects for a Head Teacher and a Senior Head Teacher)',
      refusedIn: [
        at(
          EXPORTS,
          'follows the scope of the grid: a Head Teacher of the subject, a Senior Head Teacher in another branch and the %s of the class are let in; the same roles outside their scope are refused',
        ),
      ],
    },
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: 'task 8.9: the export follows the scope of the grid (own class for a Tutor)',
      refusedIn: [
        at(
          EXPORTS,
          'follows the scope of the grid: a Head Teacher of the subject, a Senior Head Teacher in another branch and the %s of the class are let in; the same roles outside their scope are refused',
        ),
      ],
    },
  ],
  'POST /api/journal/exports': [
    { roles: ['teacher'], scope: 'own_lessons', rule: BRANCH_EXPORT, refusedIn: [BRANCH_EXPORTS] },
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: BRANCH_EXPORT,
      refusedIn: [BRANCH_EXPORTS],
    },
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: BRANCH_EXPORT,
      refusedIn: [BRANCH_EXPORTS],
    },
  ],
  'GET /api/journal/exports': ownExportLines,
  'GET /api/journal/exports/:exportId/file': ownExportLines,

  'GET /api/journal/exemptions-today': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: EXEMPTION_CARDS,
      refusedIn: [
        at(
          EXEMPTIONS,
          'shows the %s "exempt today" with the category and "back from exemption" the day after the end',
        ),
      ],
    },
    {
      roles: ['teacher'],
      scope: 'own_lessons',
      rule: EXEMPTION_CARDS,
      refusedIn: [
        at(
          EXEMPTIONS_ACCESS,
          "shows 'back' for the students of the teacher's own lessons today, of their subject only",
        ),
      ],
    },
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'own_lessons',
      rule: EXEMPTION_CARDS,
      refusedIn: [CARDS_TODAY],
    },
  ],

  'GET /api/journal/student-absences': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: ABSENCE_REASONS,
      refusedIn: [
        at(
          ABSENCES,
          'lists the days with a 0 or 3 or a reason, marks a 0 after being at school, and limits a %s to own classes',
        ),
        // Task 11.49: All classes, own classes only (several: a Tutor; one: a Tutor and a Class teacher).
        at(ABSENCES, 'gives a %s of one class that class, as before'),
        at(
          ABSENCES,
          'gives a %s of two classes both, and never another class, another branch, an ended row or an archived class',
        ),
        at(
          ABSENCES,
          'puts each day under the class of that date, and leaves out a day in a class the %s does not tutor',
        ),
      ],
    },
  ],
  'PUT /api/journal/student-absences/:studentId/:date': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: ABSENCE_REASONS,
      refusedIn: [
        at(
          ABSENCES,
          'lets the Academic Vice Principal and the Super Admin write any class, and refuses a %s of another class and every other role',
        ),
      ],
    },
  ],
  'PUT /api/journal/student-absences/:studentId/:date/file': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: ABSENCE_REASONS,
      refusedIn: [at(ABSENCE_FILES, 'refuses a %s of another class, a Teacher and a Principal')],
    },
  ],
  'DELETE /api/journal/student-absences/:studentId/:date/file': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: ABSENCE_REASONS,
      refusedIn: [at(ABSENCE_FILES, 'refuses a %s of another class, a Teacher and a Principal')],
    },
  ],
  'GET /api/journal/student-absences/:studentId/:date/file': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: ABSENCE_REASONS,
      refusedIn: [at(ABSENCE_FILES, 'refuses a %s of another class, a Teacher and a Principal')],
    },
  ],
  // Task 9.3b-2: the items behind a count and the file of the counts, in the counts' scope.
  'GET /api/journal/discipline/items': [
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: '08, Journal discipline: own subjects for the Head Teachers (task 8.7, decision 6; task 9.3b-2)',
      refusedIn: [
        at(
          'src/modules/journal/discipline-report.test.ts',
          'answers 404 for a teacher outside the counts, unknown or of another branch, and for the teacher of another subject to a Head Teacher',
        ),
      ],
    },
  ],
  'POST /api/journal/discipline/export': [
    {
      roles: ['head_teacher', 'senior_head_teacher'],
      scope: 'subjects',
      rule: '08, Journal discipline: own subjects for the Head Teachers (task 8.7, decision 6; task 9.3b-2)',
      refusedIn: [
        at(
          'src/modules/journal/discipline-report.test.ts',
          'exports the counts per teacher as Excel with the range and the moment, one audit entry, only the reader’s teachers, and refuses a range over 92 days',
        ),
      ],
    },
  ],
  // Task 11.56: "Not in this group". Whoever may enter the lesson sends; the journal's readers see
  // "Reported"; the Head Teachers read and mark the reports of own subjects.
  'POST /api/journal/roster-reports': [
    {
      roles: ['tutor', 'class_teacher', 'teacher'],
      scope: 'own_lessons',
      rule: ROSTER_SENDS,
      refusedIn: [ROSTER_REFUSED],
    },
  ],
  'GET /api/journal/journals/:journalId/roster-reports': [
    { roles: ['teacher'], scope: 'own_lessons', rule: TEACHER_READS, refusedIn: [ROSTER_REFUSED] },
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: TUTOR_READS,
      refusedIn: [ROSTER_REFUSED],
    },
    { roles: ['head_teacher'], scope: 'subjects', rule: HEAD_READS, refusedIn: [ROSTER_READERS] },
    {
      roles: ['senior_head_teacher'],
      scope: 'subjects',
      rule: SENIOR_READS,
      refusedIn: [ROSTER_READERS],
    },
  ],
  'GET /api/journal/roster-reports': rosterReaderLines,
  'GET /api/journal/roster-reports/:id': rosterReaderLines,
  'POST /api/journal/roster-reports/:id/handled': rosterReaderLines,
  'GET /api/journal/tutor-comments': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: TUTOR_COMMENTS_RULE,
      refusedIn: [
        at(
          TUTOR_COMMENTS,
          'lists the open comments for the tutor of own classes only, oldest first',
        ),
      ],
    },
  ],
  'POST /api/journal/tutor-comments/:id/resolve': [
    {
      roles: ['tutor', 'class_teacher'],
      scope: 'class',
      rule: TUTOR_COMMENTS_RULE,
      refusedIn: [
        at(
          TUTOR_COMMENTS,
          'resolves for the Tutor or Class teacher of the student’s class today only',
        ),
      ],
    },
  ],
};
