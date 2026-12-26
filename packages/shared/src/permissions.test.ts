import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  checkTable,
  OWN_FAMILY_AREAS,
  PRINCIPAL_WRITE_AREAS,
  freezeTable,
  PERMISSIONS,
  permits,
  type Action,
  type PermissionRows,
  type PermissionTable,
} from './permissions.js';
import { ROLES, type Role } from './roles.js';

/**
 * A row for each of the 16 roles: nothing, unless named. The Class teacher has
 * the row written for the Tutor unless written out (task 9.4e, decision 2 of
 * pull request #275; the test "gives the Class teacher the row of the Tutor"
 * pins the table itself).
 */
function rows(named: Partial<Record<Role, readonly Action[]>>): PermissionRows {
  return Object.fromEntries(
    ROLES.map((role) => [
      role,
      (role === 'class_teacher' ? (named.class_teacher ?? named.tutor) : named[role]) ?? [],
    ]),
  ) as PermissionRows;
}

const SOUND: PermissionTable = {
  rooms: rows({
    super_admin: ['view', 'create', 'edit', 'archive', 'export'],
    principal: ['view', 'export'],
    academic_vice_principal: ['view', 'edit'],
    teacher: ['view'],
  }),
};

// docs/spec/02-roles-and-access.md, Rules: "Permissions are a table: rows are
// roles, columns are actions (view, create, edit, archive, export) per area."
describe('the permission table', () => {
  // Task 9.4e, decision 2 of pull request #275 (approved by the owner): the Class
  // teacher has the Tutor's row in every area, so a later change of the Tutor's
  // row that leaves her out fails here.
  it('gives the Class teacher the row of the Tutor in every area', () => {
    expect(Object.keys(PERMISSIONS).length).toBeGreaterThan(40);
    for (const [area, table] of Object.entries(PERMISSIONS)) {
      expect([area, table.class_teacher]).toEqual([area, table.tutor]);
    }
  });

  it('has the five actions of the spec', () => {
    expect(ACTIONS).toEqual(['view', 'create', 'edit', 'archive', 'export']);
  });

  it('gives a role the actions of its row and no other', () => {
    expect(permits(SOUND, 'academic_vice_principal', 'rooms', 'edit')).toBe(true);
    expect(permits(SOUND, 'academic_vice_principal', 'rooms', 'archive')).toBe(false);
    expect(permits(SOUND, 'teacher', 'rooms', 'view')).toBe(true);
    expect(permits(SOUND, 'teacher', 'rooms', 'edit')).toBe(false);
    expect(permits(SOUND, 'student', 'rooms', 'view')).toBe(false);
  });

  it.each(['journal', 'constructor', 'toString', '__proto__', ''])(
    'gives nothing in the area "%s", which it does not have',
    (area) => {
      for (const role of ROLES) {
        for (const action of ACTIONS) {
          expect(permits(SOUND, role, area, action)).toBe(false);
        }
      }
    },
  );

  it('gives nothing to a role whose row is missing', () => {
    const broken = { rooms: { teacher: ['view'] } } as unknown as PermissionTable;

    expect(permits(broken, 'tutor', 'rooms', 'view')).toBe(false);
    expect(permits(broken, 'teacher', 'rooms', 'view')).toBe(true);
  });
});

// Left open by task 0.7b: the table must not change while the program runs.
describe('a frozen permission table', () => {
  const frozen = freezeTable({
    rooms: rows({ super_admin: ['view'], teacher: ['view'] }),
  });

  it('is the table it was given', () => {
    expect(permits(frozen, 'teacher', 'rooms', 'view')).toBe(true);
    expect(permits(frozen, 'teacher', 'rooms', 'edit')).toBe(false);
  });

  it('refuses a new action for a role, another row and a new area', () => {
    const open = frozen as unknown as Record<string, Record<string, string[]>>;

    expect(() => open.rooms?.teacher?.push('edit')).toThrow(TypeError);
    expect(() => {
      // The test proves `rooms` exists; the assertion keeps the assignment a plain one.
      (open.rooms as Record<string, string[]>).teacher = ['view', 'edit'];
    }).toThrow(TypeError);
    expect(() => {
      open.journal = { teacher: ['edit'] };
    }).toThrow(TypeError);
    expect(permits(frozen, 'teacher', 'rooms', 'edit')).toBe(false);
    expect(permits(frozen, 'teacher', 'journal', 'edit')).toBe(false);
  });

  // Task 1.1: the first two areas (docs/spec/02-roles-and-access.md, Super
  // Admin: "Only this role creates branches, buildings, floors and rooms";
  // Principal: "Changes nothing"; the Academic Vice Principal's view was
  // approved by the owner, pull request #37, answer 5).
  // Task 1.2: `divisions` ("Only this role creates ... divisions"; the view
  // of the Principal and the Academic Vice Principal approved by the owner,
  // pull request #40, answer 5).
  // Task 2.2c-1, decision 2 of pull request #58: `export` in `rooms` and
  // `divisions` for the three roles that view them (`02`, Rules; `12`,
  // Lists: every list has export), and none in `branches`.
  // Task 2.3b-1, decision 8 of pull request #63: view only, for the roles that oversee or need the approver of a subject.
  it('lets five roles view the Head Teacher appointments and nobody change them there', () => {
    const viewers = [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'senior_head_teacher',
      'head_teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.head_teachers[role], role).toEqual(viewers.includes(role) ? ['view'] : []);
    }
  });

  // Task 2.4a, decision 2 of pull request #67: the student list and the
  // three groups of readers of edge/people-roles-accounts (Personal data and
  // the audit log).
  it('gives the student list to the roles of 02 and each group of fields to its readers', () => {
    const editors = ['super_admin', 'academic_vice_principal'];
    // The roles that view and export the list; the Spiritual VP views only.
    const viewers = [
      'principal',
      'head_tutor',
      'tutor',
      'class_teacher',
      'senior_head_teacher',
      'head_teacher',
    ];
    const groups: Record<string, string[]> = {
      student_contact: [
        'super_admin',
        'principal',
        'academic_vice_principal',
        'spiritual_vice_principal',
        'head_tutor',
        // Task 3.1c, decision 2 of pull request #90 (Look first): the class
        // Tutor, for the students of own classes (the route decides the scope).
        'tutor',
        'class_teacher',
      ],
      // Task 3.6a (L59, Look first): the Head Tutor reads every group.
      student_identity: ['super_admin', 'academic_vice_principal', 'head_tutor'],
      student_financial: ['super_admin', 'principal', 'academic_vice_principal', 'head_tutor'],
      // Task 3.6a (L50, decision 6, Look first): the readers of Financial, the
      // Head Teachers and the class Tutor (the route decides the class).
      student_diagnostic: [
        'super_admin',
        'principal',
        'academic_vice_principal',
        'head_tutor',
        'tutor',
        'class_teacher',
        'senior_head_teacher',
        'head_teacher',
      ],
    };
    for (const role of ROLES) {
      // Task 2.4b-2 (decision 1): `export` for the editors and the Principal;
      // task 3.1c (decision 3 of pull request #90): the Tutor, own classes only;
      // task 3.6a (L59, decision 5): the Head Tutor and the Head Teachers.
      // Task 3.6a (L48): the Teacher reads the students taught (the route).
      const students = editors.includes(role)
        ? ['view', 'create', 'edit', 'archive', 'export']
        : viewers.includes(role)
          ? ['view', 'export']
          : role === 'teacher'
            ? ['view']
            : [];
      expect(PERMISSIONS.students[role], role).toEqual(
        role === 'spiritual_vice_principal' ? ['view'] : students,
      );
      for (const [area, readers] of Object.entries(groups)) {
        const rowsOfArea = PERMISSIONS[area as keyof typeof PERMISSIONS];
        expect(rowsOfArea[role], `${area} ${role}`).toEqual(readers.includes(role) ? ['view'] : []);
      }
      // Task 2.5a, decision 4 of pull request #72: the Parents list and record.
      expect(PERMISSIONS.relatives[role], `relatives ${role}`).toEqual(
        editors.includes(role) ? ['view', 'create', 'edit'] : role === 'principal' ? ['view'] : [],
      );
      // Task 2.4b-1: the Super Admin alone restores a graduated student.
      expect(PERMISSIONS.student_graduates[role], role).toEqual(
        role === 'super_admin' ? ['edit'] : [],
      );
    }
  });

  // Task 3.1a, decision 5 of pull request #88 (Look first); the Tutor with
  // the class scope of task 3.1c (decision 1 of pull request #90, Look first).
  it('gives the classes to the editors of 02, their exports to the Principal, and the list to its readers', () => {
    const editors = ['super_admin', 'academic_vice_principal'];
    const viewers = [
      'spiritual_vice_principal',
      'head_tutor',
      'tutor',
      'class_teacher',
      'senior_head_teacher',
      'head_teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.classes[role], role).toEqual(
        editors.includes(role)
          ? ['view', 'create', 'edit', 'archive', 'export']
          : role === 'principal'
            ? ['view', 'export']
            : viewers.includes(role)
              ? ['view']
              : [],
      );
    }
  });

  // Task 3.2a, decision 2 of pull request #91 (Look first): the readers of
  // classes read groups too, each within the scope its route decides.
  it('gives the groups to the editors of 02, their exports to the Principal, and the list to its readers', () => {
    const editors = ['super_admin', 'academic_vice_principal'];
    const viewers = [
      'spiritual_vice_principal',
      'head_tutor',
      'tutor',
      'class_teacher',
      'senior_head_teacher',
      'head_teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.groups[role], role).toEqual(
        editors.includes(role)
          ? ['view', 'create', 'edit', 'archive', 'export']
          : role === 'principal'
            ? ['view', 'export']
            : viewers.includes(role)
              ? ['view']
              : [],
      );
    }
  });

  // Task 3.2c, decision 11 of pull request #93: every path that writes a
  // class row places the student into groups automatically, so a role that
  // may write a class row (put into a class, create a student, take a
  // leaving back) must also edit groups; no role does more than before.
  it('gives every writer of class rows the edit of groups', () => {
    for (const role of ROLES) {
      const writesClassRows =
        permits(PERMISSIONS, role, 'classes', 'edit') ||
        permits(PERMISSIONS, role, 'students', 'create') ||
        permits(PERMISSIONS, role, 'students', 'archive');
      if (writesClassRows) {
        expect(permits(PERMISSIONS, role, 'groups', 'edit'), role).toBe(true);
      }
    }
  });

  // Task 3.3b, decision 7 of pull request #96: a return (`students`
  // `archive`) and a graduate restore (`student_graduates` `edit`) write a
  // class row and its groups, and the restore writes the grade; no role does
  // more than before.
  it('gives the returners and the restorers the edit of classes and groups, and the restorers the edit of students', () => {
    // The pin never passes empty: 02 names who returns and who restores.
    expect(ROLES.filter((role) => permits(PERMISSIONS, role, 'students', 'archive'))).toEqual(
      expect.arrayContaining(['super_admin', 'academic_vice_principal']),
    );
    expect(permits(PERMISSIONS, 'super_admin', 'student_graduates', 'edit')).toBe(true);
    for (const role of ROLES) {
      const returns = permits(PERMISSIONS, role, 'students', 'archive');
      const restores = permits(PERMISSIONS, role, 'student_graduates', 'edit');
      if (returns || restores) {
        expect(permits(PERMISSIONS, role, 'classes', 'edit'), role).toBe(true);
        expect(permits(PERMISSIONS, role, 'groups', 'edit'), role).toBe(true);
      }
      if (restores) {
        expect(permits(PERMISSIONS, role, 'students', 'edit'), role).toBe(true);
      }
    }
  });

  // Task 3.3a, decision 2 of pull request #95 (Look first): 02, Head Teacher:
  // "Moves students between groups of those subjects"; the Senior Head Teacher
  // does everything a Head Teacher does in every branch. Their scope (own
  // subjects) is decided in the route.
  it('gives the group transfers to the editors of 02 and the Head Teachers, edit only', () => {
    const movers = [
      'super_admin',
      'academic_vice_principal',
      'senior_head_teacher',
      'head_teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.group_transfers[role], role).toEqual(
        movers.includes(role) ? ['edit'] : [],
      );
    }
  });

  // Task 3.3a, decision 9 as changed by correction 3 of pull request #95
  // (Look first): 02 lists the tabs of the Spiritual Vice Principal and the
  // Head Tutor without History; the Tutor reads own classes (the route).
  it('gives the History tab to the readers of the student record but the Spiritual VP and the Head Tutor', () => {
    const readers = [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'tutor',
      'class_teacher',
      'senior_head_teacher',
      'head_teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.student_history[role], role).toEqual(
        readers.includes(role) ? ['view'] : [],
      );
    }
  });

  // Task 3.3c, decision 8 as changed by correction 3 of pull request #97:
  // edge/students-classes-groups, "the sending Academic Vice Principal
  // releases ... the receiving one accepts ... the Super Admin can do both";
  // 02, Principal: "Views everything in the branch ... Changes nothing".
  it('gives the branch moves to the Super Admin and the Academic Vice Principal, and view to the Principal', () => {
    for (const role of ROLES) {
      const expected =
        role === 'super_admin' || role === 'academic_vice_principal'
          ? ['view', 'edit']
          : role === 'principal'
            ? ['view']
            : [];
      expect(PERMISSIONS.branch_moves[role], role).toEqual(expected);
    }
  });

  // Task 11.62, point 2 approved by the owner in chat on 12 December 2026 (plan decisions 1
  // and 2, Look first): 04, Movements, "class transfers are done by the Academic Vice
  // Principal, and by the Head Tutor under the rules below"; 03, Transfer dates, "The Academic
  // Vice Principal and the Super Admin add and remove them ... shown to the Head Tutor".
  it('gives the class transfers to the Super Admin, the Academic Vice Principal and the Head Tutor, edit only', () => {
    const movers = ['super_admin', 'academic_vice_principal', 'head_tutor'];
    for (const role of ROLES) {
      expect(PERMISSIONS.class_transfers[role], role).toEqual(
        movers.includes(role) ? ['edit'] : [],
      );
    }
  });

  it('gives the transfer dates to the Super Admin and the Academic Vice Principal, view to the Head Tutor', () => {
    for (const role of ROLES) {
      const expected =
        role === 'super_admin' || role === 'academic_vice_principal'
          ? ['view', 'edit']
          : role === 'head_tutor'
            ? ['view']
            : [];
      expect(PERMISSIONS.transfer_dates[role], role).toEqual(expected);
    }
  });

  // Task 11.10 (`04`, UID sets, The table: "The Super Admin sees the table"), approved by the
  // owner in chat on 13 December 2026.
  it('gives the UID sets to the Super Admin alone, to view', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.uid_sets[role], role).toEqual(role === 'super_admin' ? ['view'] : []);
    }
  });

  // Task 11.64 (`04`, Student cards; `02`, Academic Vice Principal), approved by the owner in chat
  // on 14 December 2026.
  it('gives the student cards to the Super Admin and the Academic Vice Principal alone', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.student_cards[role], role).toEqual(
        role === 'super_admin' || role === 'academic_vice_principal'
          ? ['view', 'create', 'edit', 'export']
          : [],
      );
    }
  });

  // Task 3.3d, decision 10 of pull request #98: edge/students-classes-groups,
  // "The Super Admin can merge two records; the older UID survives".
  it('gives the merge of two student records to the Super Admin alone', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.student_merges[role], role).toEqual(
        role === 'super_admin' ? ['edit'] : [],
      );
    }
  });

  // Task 3.4a, decision 4 of pull request #99: 02, the Academic Vice
  // Principal has "Full edit of ... timetable", the Principal "views
  // everything ... changes nothing"; no other role reads the load. Task
  // 5.9c-2, decision 1 of pull request #200: 06, step 8 "Print and export";
  // the print of a version goes to the roles that view drafts, and no other.
  it('gives the draft versions and their load to the Super Admin and the Academic Vice Principal, view and export to the Principal', () => {
    const editors = ['super_admin', 'academic_vice_principal'];
    for (const role of ROLES) {
      expect(PERMISSIONS.timetable[role], role).toEqual(
        editors.includes(role)
          ? ['view', 'create', 'edit', 'archive', 'export']
          : role === 'principal'
            ? ['view', 'export']
            : [],
      );
    }
  });

  it('lets every role that views the versions print them, and no other (task 5.9c-2, decision 1)', () => {
    for (const role of ROLES) {
      const actions = PERMISSIONS.timetable[role];
      expect(actions.includes('export'), role).toBe(actions.includes('view'));
    }
  });

  // Task 2.6a, decision 2 of pull request #75: edge/people-roles-accounts,
  // "The Super Admin reads all; the Principal and Academic Vice Principal
  // read their branch".
  it('gives the audit log to its three readers, view only', () => {
    const readers = ['super_admin', 'principal', 'academic_vice_principal'];
    for (const role of ROLES) {
      expect(PERMISSIONS.audit_log[role], role).toEqual(readers.includes(role) ? ['view'] : []);
    }
  });

  // Task 5.8b, decision 10 of pull request #195: 06, Protection, "Forced
  // delete is for Super Admin only".
  it('gives the forced delete and its store to the Super Admin alone', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.forced_deletes[role], role).toEqual(
        role === 'super_admin' ? ['view', 'edit'] : [],
      );
    }
  });

  // Task 5.9a, decisions 2 and 3 of pull request #197: 06, Views and outputs,
  // "Tutors and Class teachers see the timetable of their own class, not the whole school
  // (spec change of 3 December 2026, task 11.48); Head Tutors the school timetable and every
  // class of the branch; Head Teachers and Senior Head
  // Teachers the teachers of their subjects; Principal and Vice Principals the
  // whole branch"; 02, Teacher: "Own timetable". The scope inside is the route's.
  it('gives the timetable views to the nine roles that see lessons, to view and export', () => {
    const readers = [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'spiritual_vice_principal',
      'head_tutor',
      'tutor',
      'class_teacher',
      'senior_head_teacher',
      'head_teacher',
      'teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.timetable_views[role], role).toEqual(
        readers.includes(role) ? ['view', 'export'] : [],
      );
    }
  });

  it('lets every role that sees a timetable view export it, and no other (task 5.9c-1, decision 2)', () => {
    for (const role of ROLES) {
      const actions = PERMISSIONS.timetable_views[role];
      expect(actions.includes('export'), role).toBe(actions.includes('view'));
    }
  });

  it('gives the journals to the nine roles of 07, Who can do what (task 6.2, decision 2), entry to four (task 6.3, correction 1) and the export to the nine (task 8.9, decision 1)', () => {
    const writers = ['super_admin', 'academic_vice_principal', 'tutor', 'class_teacher', 'teacher'];
    const readers = [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'spiritual_vice_principal',
      'head_tutor',
      'tutor',
      'class_teacher',
      'senior_head_teacher',
      'head_teacher',
      'teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.journal[role], role).toEqual(
        writers.includes(role)
          ? ['view', 'edit', 'export']
          : readers.includes(role)
            ? ['view', 'export']
            : [],
      );
    }
  });

  it('gives the reasons of absences to the attendance readers and their writing to the Tutor, the Academic Vice Principal and the Super Admin (task 6.3, decision 6)', () => {
    const readers = [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'spiritual_vice_principal',
      'head_tutor',
      'tutor',
      'class_teacher',
    ];
    const writers = ['super_admin', 'academic_vice_principal', 'tutor', 'class_teacher'];
    for (const role of ROLES) {
      expect(PERMISSIONS.absence_reasons[role], role).toEqual(
        writers.includes(role) ? ['view', 'edit'] : readers.includes(role) ? ['view'] : [],
      );
    }
  });

  it('gives the plans to their readers and their writing to the Teacher, the owner in the route (task 7.1a, decision 2), and their export to the readers (task 8.8, decision 2)', () => {
    const readers = ['principal', 'academic_vice_principal', 'senior_head_teacher', 'head_teacher'];
    for (const role of ROLES) {
      expect(PERMISSIONS.plans[role], role).toEqual(
        role === 'teacher' || role === 'super_admin'
          ? ['view', 'edit', 'export']
          : readers.includes(role)
            ? ['view', 'export']
            : [],
      );
    }
  });

  it('gives the plan reports to management and the Head Teachers (task 8.8, decision 1)', () => {
    const readers = [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'senior_head_teacher',
      'head_teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.plan_reports[role], role).toEqual(
        readers.includes(role) ? ['view', 'export'] : [],
      );
    }
  });

  it('gives the plan window to the Academic Vice Principal and every plan reader its view (task 7.2, decision 1)', () => {
    const readers = ['principal', 'senior_head_teacher', 'head_teacher', 'teacher'];
    for (const role of ROLES) {
      expect(PERMISSIONS.plan_windows[role], role).toEqual(
        role === 'academic_vice_principal' || role === 'super_admin'
          ? ['view', 'create', 'edit']
          : readers.includes(role)
            ? ['view']
            : [],
      );
    }
  });

  it('lets the Teacher send plan requests and the Head Teachers and the Academic Vice Principal decide them (task 7.2, decision 1)', () => {
    const expected: Record<string, readonly string[]> = {
      super_admin: ['view', 'create', 'edit'],
      principal: ['view'],
      academic_vice_principal: ['view', 'edit'],
      senior_head_teacher: ['view', 'edit'],
      head_teacher: ['view', 'edit'],
      teacher: ['view', 'create'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.plan_requests[role], role).toEqual(expected[role] ?? []);
    }
  });

  it('lets the Head Teachers and the Academic Vice Principal keep master plans and every reader of plans read them (task 7.3, decision 2)', () => {
    const expected: Record<string, readonly string[]> = {
      super_admin: ['view', 'create', 'edit'],
      principal: ['view'],
      academic_vice_principal: ['view', 'create', 'edit'],
      senior_head_teacher: ['view', 'create', 'edit'],
      head_teacher: ['view', 'create', 'edit'],
      teacher: ['view'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.plan_masters[role], role).toEqual(expected[role] ?? []);
    }
  });

  it('lets the teachers and Tutors request unlocks, the Head Teachers and the Academic Vice Principal decide them, and the Academic Vice Principal extend the edit period (task 8.4, decision 5)', () => {
    const unlocks: Record<string, readonly string[]> = {
      super_admin: ['view', 'create', 'edit'],
      principal: ['view'],
      academic_vice_principal: ['view', 'create', 'edit'],
      senior_head_teacher: ['view', 'create', 'edit'],
      head_teacher: ['view', 'create', 'edit'],
      teacher: ['view', 'create'],
      tutor: ['view', 'create'],
      class_teacher: ['view', 'create'],
    };
    const extensions: Record<string, readonly string[]> = {
      super_admin: ['view', 'create'],
      principal: ['view'],
      academic_vice_principal: ['view', 'create'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.journal_unlocks[role], role).toEqual(unlocks[role] ?? []);
      expect(PERMISSIONS.journal_extensions[role], role).toEqual(extensions[role] ?? []);
    }
  });

  it('gives the counts per teacher to the Head Teachers, the Head Tutor and management, and the orphan lessons to the Academic Vice Principal (task 8.7, decision 1)', () => {
    // Task 9.3b-2, decision 1 (approved by the owner on pull request #260): the report's export.
    const discipline: Record<string, readonly string[]> = {
      super_admin: ['view', 'export'],
      principal: ['view', 'export'],
      academic_vice_principal: ['view', 'export'],
      senior_head_teacher: ['view', 'export'],
      head_teacher: ['view', 'export'],
      head_tutor: ['view', 'export'],
    };
    const orphans: Record<string, readonly string[]> = {
      super_admin: ['view', 'edit'],
      principal: ['view'],
      academic_vice_principal: ['view', 'edit'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.journal_discipline[role], role).toEqual(discipline[role] ?? []);
      expect(PERMISSIONS.journal_orphans[role], role).toEqual(orphans[role] ?? []);
    }
  });

  it('gives the reports of `08` to the roles the owner approved, view and export (task 9.3b-2, decision 1)', () => {
    const attendance = [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'spiritual_vice_principal',
      'head_tutor',
      'tutor',
      'class_teacher',
    ];
    const results = [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'senior_head_teacher',
      'head_teacher',
      'head_tutor',
      'tutor',
      'class_teacher',
    ];
    const load = ['super_admin', 'principal', 'academic_vice_principal'];
    for (const role of ROLES) {
      expect(PERMISSIONS.attendance_report[role], role).toEqual(
        attendance.includes(role) ? ['view', 'export'] : [],
      );
      expect(PERMISSIONS.results_reports[role], role).toEqual(
        results.includes(role) ? ['view', 'export'] : [],
      );
      expect(PERMISSIONS.timetable_load[role], role).toEqual(
        load.includes(role) ? ['view', 'export'] : [],
      );
    }
  });

  it('gives the closing checklist to the Super Admin and the Academic Vice Principal, read to the Principal (task 9.2a, decision 2)', () => {
    const closing: Record<string, readonly string[]> = {
      super_admin: ['view', 'edit'],
      principal: ['view'],
      academic_vice_principal: ['view', 'edit'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.quarter_closing[role], role).toEqual(closing[role] ?? []);
    }
  });

  it('gives the rating to the eight staff roles of `08`, view and export (task 9.3a, decision 1)', () => {
    const staff = [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'head_tutor',
      'tutor',
      'class_teacher',
      'senior_head_teacher',
      'head_teacher',
      'teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.rating[role], role).toEqual(
        staff.includes(role) ? ['view', 'export'] : [],
      );
    }
  });

  it('gives the early-warning list to the nine readers of `08`, edit to the Tutor and Teacher (task 9.4a, decision 1)', () => {
    const rows: Partial<Record<Role, readonly string[]>> = {
      super_admin: ['view', 'edit'],
      principal: ['view'],
      academic_vice_principal: ['view'],
      spiritual_vice_principal: ['view'],
      head_tutor: ['view'],
      tutor: ['view', 'edit'],
      class_teacher: ['view', 'edit'],
      senior_head_teacher: ['view'],
      head_teacher: ['view'],
      teacher: ['view', 'edit'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.early_warning[role], role).toEqual(rows[role] ?? []);
    }
  });

  it('gives the attendance today to the readers of the home pages of `08` (task 9.4b, decision 1)', () => {
    const rows: Partial<Record<Role, readonly string[]>> = {
      super_admin: ['view'],
      spiritual_vice_principal: ['view'],
      head_tutor: ['view'],
      tutor: ['view'],
      class_teacher: ['view'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.attendance_today[role], role).toEqual(rows[role] ?? []);
    }
  });

  it('gives the Class attendance page to the six roles the owner named (task 11.50)', () => {
    const rows: Partial<Record<Role, readonly string[]>> = {
      super_admin: ['view'],
      principal: ['view'],
      academic_vice_principal: ['view'],
      head_tutor: ['view'],
      tutor: ['view'],
      class_teacher: ['view'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.class_attendance[role], role).toEqual(rows[role] ?? []);
    }
  });

  it('gives the comments on students to the roles the owner named on 6 December 2026 (task 11.53)', () => {
    const writer = ['view', 'create', 'edit', 'archive'];
    const rows: Partial<Record<Role, readonly string[]>> = {
      super_admin: writer,
      principal: writer,
      academic_vice_principal: writer,
      head_tutor: writer,
      tutor: ['view'],
      class_teacher: ['view'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.student_comments[role], role).toEqual(rows[role] ?? []);
    }
  });

  it('gives the roster reports to the roles the owner approved on 7 December 2026 (task 11.56)', () => {
    const rows: Partial<Record<Role, readonly string[]>> = {
      super_admin: ['view', 'create', 'edit'],
      academic_vice_principal: ['view', 'create', 'edit'],
      senior_head_teacher: ['view', 'edit'],
      head_teacher: ['view', 'edit'],
      teacher: ['create'],
      tutor: ['create'],
      class_teacher: ['create'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.roster_reports[role], role).toEqual(rows[role] ?? []);
    }
  });

  it('gives the comments for the tutor to the roles the owner approved on 10 December 2026 (task 11.59)', () => {
    const rows: Partial<Record<Role, readonly string[]>> = {
      super_admin: ['view', 'edit'],
      tutor: ['view', 'edit'],
      class_teacher: ['view', 'edit'],
    };
    for (const role of ROLES) {
      expect(PERMISSIONS.tutor_comments[role], role).toEqual(rows[role] ?? []);
    }
  });

  it('lets the Principal write in the notes on students only (task 11.53)', () => {
    expect(PRINCIPAL_WRITE_AREAS).toEqual(['student_comments']);
    for (const [area, table] of Object.entries(PERMISSIONS)) {
      const writes = table.principal.filter((action) => action !== 'view' && action !== 'export');
      expect(writes, area).toEqual(
        area === 'student_comments' ? ['create', 'edit', 'archive'] : [],
      );
    }
    expect(
      checkTable({
        student_comments: rows({ super_admin: ['view', 'edit'], principal: ['view', 'edit'] }),
      }),
    ).toEqual([]);
    expect(
      checkTable({ rooms: rows({ super_admin: ['view', 'edit'], principal: ['view', 'edit'] }) }),
    ).toEqual(['rooms: the Principal has edit']);
  });

  it('lets every reader of the Class attendance page read the reasons of absence (task 11.50, decision 7)', () => {
    // The page sends the reason's note and file to every reader: each must read `absence_reasons`.
    for (const role of ROLES) {
      if (permits(PERMISSIONS, role, 'class_attendance', 'view')) {
        expect(permits(PERMISSIONS, role, 'absence_reasons', 'view'), role).toBe(true);
      }
    }
  });

  it('gives the branch summary to the Principal and the Super Admin (task 9.4b, decision 1)', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.branch_summary[role], role).toEqual(
        role === 'super_admin' || role === 'principal' ? ['view'] : [],
      );
    }
  });

  it('gives the apply of a recalculation to the Super Admin alone (task 9.2c, decision 10)', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.results_recalculation[role], role).toEqual(
        role === 'super_admin' ? ['edit'] : [],
      );
    }
  });

  // The owner, 26 December 2026: the rating exam's writes, for the journal's editors and the
  // subject's Head Teachers.
  it('gives the rating exam writes to the journal editors and the Head Teachers', () => {
    const editors: readonly string[] = [
      'super_admin',
      'academic_vice_principal',
      'tutor',
      // The Class Teacher takes the Tutor's rows (`rows` of permissions.ts).
      'class_teacher',
      'senior_head_teacher',
      'head_teacher',
      'teacher',
    ];
    for (const role of ROLES) {
      expect(PERMISSIONS.journal_rating[role], role).toEqual(
        editors.includes(role) ? ['edit'] : [],
      );
    }
  });

  it('gives the support view to the Super Admin and the Academic Vice Principal (task 8.9, decision 2)', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.journal_support[role], role).toEqual(
        role === 'super_admin' || role === 'academic_vice_principal' ? ['view'] : [],
      );
    }
  });

  it('gives the personal data report to the Super Admin alone, as an export (task 2.6b)', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.personal_data_report[role], role).toEqual(
        role === 'super_admin' ? ['export'] : [],
      );
    }
  });

  it("gives the Super Admin alone the school settings (task 9.4f, the owner's answer A on pull request #276)", () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.school_settings[role], role).toEqual(
        role === 'super_admin' ? ['view', 'edit'] : [],
      );
    }
  });

  it('gives announcements to the three authors and the feed to every staff role (task 11.7, the owner on 7 November 2026)', () => {
    const authors = ['super_admin', 'academic_vice_principal', 'spiritual_vice_principal'];
    for (const role of ROLES) {
      expect(PERMISSIONS.announcements[role], role).toEqual(
        authors.includes(role) ? ['view', 'create', 'edit', 'archive'] : [],
      );
      expect(PERMISSIONS.announcements_feed[role], role).toEqual(
        role === 'student' || role === 'parent' ? [] : ['view'],
      );
    }
    // `edge/people-roles-accounts`: the Principal changes nothing.
    expect(PERMISSIONS.announcements.principal).toEqual([]);
  });

  it('gives the Super Admin alone the demo time of the test environment (task 10.5, the owner on 4 November 2026)', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.demo_clock[role], role).toEqual(
        role === 'super_admin' ? ['view', 'edit'] : [],
      );
    }
  });

  it('gives the Super Admin alone the feedback reports and the system status (pull request #361, the owner on 19 November 2026)', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.monitoring[role], role).toEqual(
        role === 'super_admin' ? ['view', 'edit'] : [],
      );
    }
  });

  it('gives the Super Admin alone the integration keys: view, create, edit (task 10.9, the owner on 21 November 2026)', () => {
    // `02`, Integration keys: "Only the Super Admin creates keys, changes their people and end
    // date, and revokes them."
    for (const role of ROLES) {
      expect(PERMISSIONS.integration_keys[role], role).toEqual(
        role === 'super_admin' ? ['view', 'create', 'edit'] : [],
      );
    }
  });

  it('gives the Super Admin, the Academic Vice Principal and the Teacher the assistant panel, view only (tasks 11.12, 11.13 and 11.14, the owner on 21 November 2026)', () => {
    // Build plans 11.12, 11.13 and 11.14, approved by the owner: "a new area `assistant` (view:
    // opening the chat panel) for the Super Admin", "for the Academic Vice Principal" and "for
    // the Teacher; no role gains any other right". The requirement changed with 11.13 and 11.14:
    // the second and the third role are added (`02`: "The Super Admin, the Academic Vice
    // Principal and the Teacher").
    for (const role of ROLES) {
      expect(PERMISSIONS.assistant[role], role).toEqual(
        role === 'super_admin' || role === 'academic_vice_principal' || role === 'teacher'
          ? ['view']
          : [],
      );
    }
  });

  it('gives the Super Admin alone the changes of branches, buildings, floors, rooms, divisions and departments', () => {
    expect(Object.keys(PERMISSIONS).sort()).toEqual([
      'absence_reasons',
      'academic_years',
      'account_access',
      'accounts',
      'announcements',
      'announcements_feed',
      'assistant',
      'attendance_report',
      'attendance_today',
      'audit_log',
      'bell_schedules',
      'branch_moves',
      'branch_summary',
      'branches',
      'calendar',
      'class_attendance',
      'class_transfers',
      'classes',
      'current_period',
      'day_templates',
      'demo_clock',
      'digest_log',
      'divisions',
      'early_warning',
      'exemptions',
      'families',
      'family_accounts',
      'forced_deletes',
      'group_transfers',
      'groups',
      'head_teachers',
      'integration_keys',
      'journal',
      'journal_discipline',
      'journal_extensions',
      'journal_orphans',
      'journal_rating',
      'journal_support',
      'journal_unlocks',
      'monitoring',
      'parent_accounts',
      'parent_logins',
      'past_marks',
      'personal_data_report',
      'plan_masters',
      'plan_reports',
      'plan_requests',
      'plan_windows',
      'plans',
      'portal',
      'quarter_closing',
      'quarters',
      'rating',
      'relatives',
      'results_recalculation',
      'results_reports',
      'rooms',
      'roster_reports',
      'school_settings',
      'settings',
      'staff',
      'staff_teaching',
      'student_cards',
      'student_comments',
      'student_contact',
      'student_diagnostic',
      'student_financial',
      'student_graduates',
      'student_history',
      'student_identity',
      'student_merges',
      'students',
      'subject_codes',
      'subjects',
      'subscriptions',
      'timetable',
      'timetable_load',
      'timetable_views',
      'transfer_dates',
      'tutor_comments',
      'tutor_contacts',
      'uid_sets',
      'vacancies',
    ]);
    expect(PERMISSIONS.branches.super_admin).toEqual(['view', 'create', 'edit']);
    // Task 11.47 (owner, 3 December 2026, approved in chat): the roles that open a journal or a
    // lesson as a teacher of it, and the three readers of staff records; the route decides the
    // classes. The Head Tutor and the Vice Principal for Spiritual and Moral Education read nothing.
    expect(
      Object.entries(PERMISSIONS.tutor_contacts).filter(([, actions]) => actions.length > 0),
    ).toEqual([
      ['super_admin', ['view']],
      ['principal', ['view']],
      ['academic_vice_principal', ['view']],
      ['tutor', ['view']],
      ['class_teacher', ['view']],
      ['senior_head_teacher', ['view']],
      ['head_teacher', ['view']],
      ['teacher', ['view']],
    ]);
    // Task 11.28: the Super Admin alone, as the owner approved; every other role has nothing.
    expect(
      Object.entries(PERMISSIONS.subscriptions).filter(([, actions]) => actions.length > 0),
    ).toEqual([['super_admin', ['view', 'create', 'edit', 'archive']]]);
    // Task 11.2: the portal for the parent only, view only, as the owner approved; no staff role.
    expect(Object.entries(PERMISSIONS.portal).filter(([, actions]) => actions.length > 0)).toEqual([
      ['parent', ['view']],
    ]);
    // Task 11.1: as the owner approved, and no other role (the `parent` row empty).
    expect(
      Object.entries(PERMISSIONS.parent_accounts).filter(([, actions]) => actions.length > 0),
    ).toEqual([
      ['super_admin', ['view', 'create', 'export']],
      ['academic_vice_principal', ['view', 'create', 'export']],
    ]);
    // Task 11.31: the logins made again, the Super Admin only, as the owner approved (item 5).
    expect(
      Object.entries(PERMISSIONS.parent_logins).filter(([, actions]) => actions.length > 0),
    ).toEqual([['super_admin', ['view', 'edit']]]);
    // Task 11.33: the Super Admin and the Academic Vice Principal only, as the owner approved (item 5).
    expect(
      Object.entries(PERMISSIONS.families).filter(([, actions]) => actions.length > 0),
    ).toEqual([
      ['super_admin', ['view', 'edit']],
      ['academic_vice_principal', ['view', 'edit']],
    ]);
    // Task 11.34: the switch to family accounts, the Super Admin only, as the owner approved (item 5).
    expect(
      Object.entries(PERMISSIONS.family_accounts).filter(([, actions]) => actions.length > 0),
    ).toEqual([['super_admin', ['view', 'edit']]]);
    expect(PERMISSIONS.rooms.super_admin).toEqual(['view', 'create', 'edit', 'archive', 'export']);
    expect(PERMISSIONS.divisions.super_admin).toEqual([
      'view',
      'create',
      'edit',
      'archive',
      'export',
    ]);
    expect(PERMISSIONS.branches.principal).toEqual(['view']);
    expect(PERMISSIONS.branches.academic_vice_principal).toEqual(['view']);
    for (const area of ['rooms', 'divisions'] as const) {
      expect(PERMISSIONS[area].principal).toEqual(['view', 'export']);
      expect(PERMISSIONS[area].academic_vice_principal).toEqual(['view', 'export']);
    }
    for (const area of ['branches', 'rooms', 'divisions'] as const) {
      for (const role of ROLES) {
        if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
          expect(PERMISSIONS[area][role], `${area}: ${role}`).toEqual([]);
        }
        expect(permits(PERMISSIONS, role, area, 'create')).toBe(role === 'super_admin');
        expect(permits(PERMISSIONS, role, area, 'export')).toBe(
          area !== 'branches' &&
            ['super_admin', 'principal', 'academic_vice_principal'].includes(role),
        );
      }
    }
  });

  // Task 1.3: the owner's answer 3 (docs/decisions.md, "Decided ahead for
  // tasks 1.3 to 1.6"): `academic_years` — Super Admin view, create, edit;
  // Principal and Academic Vice Principal view. `quarters` — Super Admin and
  // Academic Vice Principal view, edit; Principal view.
  it('gives the years to the Super Admin and the quarters to the Super Admin and the Academic Vice Principal', () => {
    expect(PERMISSIONS.academic_years.super_admin).toEqual(['view', 'create', 'edit']);
    expect(PERMISSIONS.academic_years.principal).toEqual(['view']);
    expect(PERMISSIONS.academic_years.academic_vice_principal).toEqual(['view']);
    expect(PERMISSIONS.quarters.super_admin).toEqual(['view', 'edit']);
    expect(PERMISSIONS.quarters.principal).toEqual(['view']);
    expect(PERMISSIONS.quarters.academic_vice_principal).toEqual(['view', 'edit']);
    for (const area of ['academic_years', 'quarters'] as const) {
      for (const role of ROLES) {
        if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
          expect(PERMISSIONS[area][role], `${area}: ${role}`).toEqual([]);
        }
        expect(permits(PERMISSIONS, role, area, 'archive')).toBe(false);
        expect(permits(PERMISSIONS, role, area, 'export')).toBe(false);
      }
    }
  });

  // Task 1.5: the owner's answer 14: `day_templates` (slot types and
  // templates together) — Super Admin and Academic Vice Principal view,
  // create, edit, archive; Principal view.
  it('gives the slot types and day templates to the Super Admin and the Academic Vice Principal', () => {
    const all = ['view', 'create', 'edit', 'archive'];
    expect(PERMISSIONS.day_templates.super_admin).toEqual(all);
    expect(PERMISSIONS.day_templates.academic_vice_principal).toEqual(all);
    expect(PERMISSIONS.day_templates.principal).toEqual(['view']);
    for (const role of ROLES) {
      if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
        expect(PERMISSIONS.day_templates[role], role).toEqual([]);
      }
      expect(permits(PERMISSIONS, role, 'day_templates', 'export')).toBe(false);
    }
  });

  // Task 11.41 (approved by the owner with the spec change of 2 December 2026, stop-list
  // item 5): `bell_schedules` — viewed by the readers of day templates, created by the
  // Academic Vice Principal and the Super Admin; nothing else, and no role gains another right.
  it('gives the bell schedule to the readers and writers of day templates', () => {
    expect(PERMISSIONS.bell_schedules.super_admin).toEqual(['view', 'create']);
    expect(PERMISSIONS.bell_schedules.academic_vice_principal).toEqual(['view', 'create']);
    expect(PERMISSIONS.bell_schedules.principal).toEqual(['view']);
    for (const role of ROLES) {
      if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
        expect(PERMISSIONS.bell_schedules[role], role).toEqual([]);
      }
      for (const action of ['edit', 'archive', 'export'] as const) {
        expect(permits(PERMISSIONS, role, 'bell_schedules', action)).toBe(false);
      }
      // The readers are the readers of day templates.
      expect(permits(PERMISSIONS, role, 'bell_schedules', 'view')).toBe(
        permits(PERMISSIONS, role, 'day_templates', 'view'),
      );
    }
  });

  // Task 1.4: the owner's answer 18: `calendar` — Super Admin and Academic
  // Vice Principal view, create, edit, archive; Principal view.
  it('gives the calendar to the Super Admin and the Academic Vice Principal', () => {
    const all = ['view', 'create', 'edit', 'archive'];
    expect(PERMISSIONS.calendar.super_admin).toEqual(all);
    expect(PERMISSIONS.calendar.academic_vice_principal).toEqual(all);
    expect(PERMISSIONS.calendar.principal).toEqual(['view']);
    for (const role of ROLES) {
      if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
        expect(PERMISSIONS.calendar[role], role).toEqual([]);
      }
      expect(permits(PERMISSIONS, role, 'calendar', 'export')).toBe(false);
    }
  });

  // Task 2.1: the owner's answer 4 and decision 1 of pull request #52:
  // `subjects` — Super Admin and Academic Vice Principal view, create, edit,
  // archive; Principal view; nobody else. Task 2.2c-1, decision 2 of pull
  // request #58: `export` for the three.
  it('gives the subjects to the Super Admin and the Academic Vice Principal', () => {
    const all = ['view', 'create', 'edit', 'archive', 'export'];
    expect(PERMISSIONS.subjects.super_admin).toEqual(all);
    expect(PERMISSIONS.subjects.academic_vice_principal).toEqual(all);
    expect(PERMISSIONS.subjects.principal).toEqual(['view', 'export']);
    for (const role of ROLES) {
      if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
        expect(PERMISSIONS.subjects[role], role).toEqual([]);
      }
      expect(permits(PERMISSIONS, role, 'subjects', 'export')).toBe(
        ['super_admin', 'principal', 'academic_vice_principal'].includes(role),
      );
    }
  });

  // Task 2.2a, decision 2 of pull request #53 (confirmed at its review):
  // `staff` — the Super Admin views, creates and edits; the Academic Vice
  // Principal views and edits (the server keeps that edit to name, phone and
  // email); the Principal views. `staff_teaching` — subjects, grades and
  // languages: the Super Admin and the Academic Vice Principal view and edit;
  // the Principal views. Nobody else. Task 2.2c-1, decision 2 of pull request
  // #58: `export` in `staff` for the three; none in `staff_teaching`, which
  // has no list.
  it('gives the staff records to the Super Admin, the Academic Vice Principal and the Principal', () => {
    expect(PERMISSIONS.staff.super_admin).toEqual(['view', 'create', 'edit', 'export']);
    expect(PERMISSIONS.staff.academic_vice_principal).toEqual(['view', 'edit', 'export']);
    expect(PERMISSIONS.staff.principal).toEqual(['view', 'export']);
    expect(PERMISSIONS.staff_teaching.super_admin).toEqual(['view', 'edit']);
    expect(PERMISSIONS.staff_teaching.academic_vice_principal).toEqual(['view', 'edit']);
    expect(PERMISSIONS.staff_teaching.principal).toEqual(['view']);
    for (const role of ROLES) {
      for (const area of ['staff', 'staff_teaching'] as const) {
        if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
          expect(PERMISSIONS[area][role], role).toEqual([]);
        }
        expect(permits(PERMISSIONS, role, area, 'export')).toBe(
          area === 'staff' &&
            ['super_admin', 'principal', 'academic_vice_principal'].includes(role),
        );
        expect(permits(PERMISSIONS, role, area, 'archive')).toBe(false);
      }
    }
  });

  // Task 2.3a, decision 4 of pull request #62: `accounts` — the Super Admin
  // views, creates accounts and gives and ends roles ("The Super Admin creates
  // staff accounts and gives all roles", Who can act); the Principal views.
  // Nobody else, the Academic Vice Principal included.
  it('gives the accounts to the Super Admin, and their view to the Principal', () => {
    expect(PERMISSIONS.accounts.super_admin).toEqual(['view', 'create', 'edit']);
    expect(PERMISSIONS.accounts.principal).toEqual(['view']);
    for (const role of ROLES) {
      if (!['super_admin', 'principal'].includes(role)) {
        expect(PERMISSIONS.accounts[role], role).toEqual([]);
      }
      for (const action of ['create', 'edit'] as const) {
        expect(permits(PERMISSIONS, role, 'accounts', action)).toBe(role === 'super_admin');
      }
    }
  });

  // Task 2.3c-1, decision 2 of pull request #65 (Look first): `account_access` —
  // the Super Admin and the Academic Vice Principal view the sign-in access of
  // an account and lock, unlock and reset it (`edit`; Who can act: "He may
  // reset passwords and lock accounts only for Teachers, Tutors, Head Teachers
  // and the Head Tutor of his branch", decided further on the server); the
  // Principal views. Nobody else.
  it('gives the sign-in access to the Super Admin and the Academic Vice Principal, its view to the Principal', () => {
    expect(PERMISSIONS.account_access.super_admin).toEqual(['view', 'edit']);
    expect(PERMISSIONS.account_access.academic_vice_principal).toEqual(['view', 'edit']);
    expect(PERMISSIONS.account_access.principal).toEqual(['view']);
    for (const role of ROLES) {
      if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
        expect(PERMISSIONS.account_access[role], role).toEqual([]);
      }
      expect(permits(PERMISSIONS, role, 'account_access', 'edit')).toBe(
        role === 'super_admin' || role === 'academic_vice_principal',
      );
    }
  });

  // Task 2.2b, decision 1 of pull request #57: `vacancies` — the Super Admin
  // and the Academic Vice Principal view, create, edit and archive (close,
  // reopen, delete); the Principal views. Nobody else. Task 2.2c-1, decision
  // 2 of pull request #58: `export` for the three.
  it('gives the vacancies to the Super Admin, the Academic Vice Principal and the Principal', () => {
    const all = ['view', 'create', 'edit', 'archive', 'export'];
    expect(PERMISSIONS.vacancies.super_admin).toEqual(all);
    expect(PERMISSIONS.vacancies.academic_vice_principal).toEqual(all);
    expect(PERMISSIONS.vacancies.principal).toEqual(['view', 'export']);
    for (const role of ROLES) {
      if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
        expect(PERMISSIONS.vacancies[role], role).toEqual([]);
      }
      expect(permits(PERMISSIONS, role, 'vacancies', 'export')).toBe(
        ['super_admin', 'principal', 'academic_vice_principal'].includes(role),
      );
    }
  });

  // Task 1.6: the owner's answer 24: `settings` — Super Admin and Academic
  // Vice Principal view, edit; Principal view. Travel time stays under
  // `branches`, whose rows do not change.
  it('gives the settings to the Super Admin and the Academic Vice Principal', () => {
    expect(PERMISSIONS.settings.super_admin).toEqual(['view', 'edit']);
    expect(PERMISSIONS.settings.academic_vice_principal).toEqual(['view', 'edit']);
    expect(PERMISSIONS.settings.principal).toEqual(['view']);
    for (const role of ROLES) {
      if (!['super_admin', 'principal', 'academic_vice_principal'].includes(role)) {
        expect(PERMISSIONS.settings[role], role).toEqual([]);
      }
      for (const action of ['create', 'archive', 'export'] as const) {
        expect(permits(PERMISSIONS, role, 'settings', action)).toBe(false);
      }
    }
    expect(PERMISSIONS.branches.super_admin).toEqual(['view', 'create', 'edit']);
    expect(PERMISSIONS.branches.principal).toEqual(['view']);
    expect(PERMISSIONS.branches.academic_vice_principal).toEqual(['view']);
  });

  // Task 1.3, decision 8 of pull request #44: the year and quarter of the top
  // bar for every role (`03`; `12`, Context), and nothing else.
  it('lets every role read the year and quarter of the top bar and change nothing there', () => {
    for (const role of ROLES) {
      expect(PERMISSIONS.current_period[role], role).toEqual(['view']);
    }
  });

  it('is what the application reads', () => {
    expect(Object.isFrozen(PERMISSIONS)).toBe(true);
    for (const areaRows of Object.values<PermissionRows>(PERMISSIONS)) {
      expect(Object.isFrozen(areaRows)).toBe(true);
      for (const actions of Object.values(areaRows)) {
        expect(Object.isFrozen(actions)).toBe(true);
      }
    }
  });
});

describe('the rules no permission table may break', () => {
  it('are kept by a sound table', () => {
    expect(checkTable(SOUND)).toEqual([]);
  });

  it('are kept by the table of the application', () => {
    expect(checkTable(PERMISSIONS)).toEqual([]);
  });

  it('name a role without a row: an empty list is written out', () => {
    const others = Object.fromEntries(
      Object.entries(rows({})).filter(([role]) => role !== 'librarian'),
    );
    const table = { rooms: others } as unknown as PermissionTable;

    expect(checkTable(table)).toEqual(['rooms: no row for librarian']);
  });

  it('name a role and an action that do not exist', () => {
    const table = {
      rooms: { ...rows({ super_admin: ['view'] }), accountant: [], teacher: ['delete'] },
    } as unknown as PermissionTable;

    expect(checkTable(table)).toEqual([
      'rooms: teacher has delete, which is not an action',
      'rooms: accountant is not a role',
      'rooms: teacher has delete and the Super Admin does not',
    ]);
  });

  // Roles table: the Principal "changes nothing". Edge cases, "Who can act":
  // "Exports are allowed"; "Personal data and the audit log", last row: "the
  // Principal has no edit rights".
  it.each(['create', 'edit', 'archive'] as const)('name a Principal who may %s', (action) => {
    const table: PermissionTable = {
      rooms: rows({ super_admin: [...ACTIONS], principal: ['view', 'export', action] }),
    };

    expect(checkTable(table)).toEqual([`rooms: the Principal has ${action}`]);
  });

  // Roles table, Super Admin: "Everything every other role can do".
  it('name an action that another role has and the Super Admin has not', () => {
    const table: PermissionTable = {
      rooms: rows({ super_admin: ['view'], teacher: ['view'] }),
      plans: rows({ super_admin: ['view', 'edit'], head_teacher: ['view', 'edit', 'export'] }),
    };

    expect(checkTable(table)).toEqual([
      'plans: head_teacher has export and the Super Admin does not',
    ]);
  });

  // Task 11.2 (decision 15 of #294): the own family's areas are the parent's alone.
  it('keep every staff role out of an area of the own family, the Super Admin too', () => {
    expect(OWN_FAMILY_AREAS).toEqual(['portal']);
    expect(checkTable({ portal: rows({ parent: ['view'] }) })).toEqual([]);
    expect(checkTable({ portal: rows({ super_admin: ['view'], parent: ['view'] }) })).toEqual([
      'portal: super_admin has an action in an area of the own family',
    ]);
    expect(checkTable({ portal: rows({ teacher: ['view'] }) })).toEqual([
      'portal: teacher has an action in an area of the own family',
    ]);
  });
});
