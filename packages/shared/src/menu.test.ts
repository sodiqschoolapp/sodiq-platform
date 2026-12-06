import { describe, expect, it } from 'vitest';
import {
  freezeTable,
  permits,
  PERMISSIONS,
  type PermissionRows,
  type PermissionTable,
} from './permissions.js';
import {
  HOME_KIND,
  MENU,
  MENU_AREAS,
  MENU_ITEMS,
  MENU_MAX_ITEMS,
  visibleMenu,
  type MenuItem,
} from './menu.js';
import { ROLES, type Role } from './roles.js';

/**
 * Written out by hand from the approved table of pull request #27, with the
 * Audit log of task 2.6a (decision 9 of pull request #75).
 */
const EXPECTED: Record<Role, MenuItem[]> = {
  super_admin: [
    'home',
    'setup',
    'people',
    'classes',
    'timetable',
    'journal',
    'class_attendance',
    'results',
    'plans',
    'requests',
    'audit_log',
    // Task 11.16 (plan decision 1, Look first): the Assistant page.
    'assistant',
  ],
  principal: [
    'home',
    'setup',
    'people',
    'classes',
    'timetable',
    'journal',
    'class_attendance',
    'results',
    'plans',
    'audit_log',
  ],
  academic_vice_principal: [
    'home',
    'setup',
    'people',
    'classes',
    'timetable',
    'journal',
    'class_attendance',
    'results',
    'plans',
    'requests',
    'audit_log',
    'assistant',
  ],
  spiritual_vice_principal: ['home', 'people', 'classes', 'timetable', 'journal', 'results'],
  // Task 11.50: Class attendance.
  head_tutor: ['home', 'people', 'classes', 'timetable', 'journal', 'class_attendance', 'results'],
  // Task 3.1c, decision 4 of pull request #90 (Look first): own classes.
  tutor: ['home', 'people', 'classes', 'timetable', 'journal', 'class_attendance', 'results'],
  // Task 9.4e: the Tutor's menu.
  class_teacher: [
    'home',
    'people',
    'classes',
    'timetable',
    'journal',
    'class_attendance',
    'results',
  ],
  senior_head_teacher: [
    'home',
    'people',
    'classes',
    'timetable',
    'journal',
    'results',
    'plans',
    'requests',
  ],
  head_teacher: [
    'home',
    'people',
    'classes',
    'timetable',
    'journal',
    'results',
    'plans',
    'requests',
  ],
  teacher: ['home', 'timetable', 'journal', 'plans', 'results', 'assistant'],
  student: ['home'],
  parent: ['home'],
  hr: ['home'],
  nurse: ['home'],
  psychologist: ['home'],
  librarian: ['home'],
};

const EVERYTHING = new Set<MenuItem>(MENU_ITEMS);

describe('the menu per role', () => {
  it('is the approved table for each of the 16 roles', () => {
    for (const role of ROLES) {
      expect(MENU[role], role).toEqual(EXPECTED[role]);
    }
  });

  it('has no more than about ten items (twelve since 11.50), each once, home first', () => {
    // Task 11.50, plan decision 2 (Look first): the Class attendance item.
    expect(MENU_MAX_ITEMS).toBe(12);
    for (const role of ROLES) {
      const items = MENU[role];
      expect(items.length, role).toBeLessThanOrEqual(MENU_MAX_ITEMS);
      expect(new Set(items).size, role).toBe(items.length);
      expect(items[0], role).toBe('home');
    }
  });

  it('gives the Super Admin every item of every other role', () => {
    for (const role of ROLES) {
      for (const item of MENU[role]) {
        expect(MENU.super_admin, `${role} ${item}`).toContain(item);
      }
    }
  });

  it('has a kind of home page for each role', () => {
    expect(HOME_KIND.teacher).toBe('teaching');
    expect(HOME_KIND.head_teacher).toBe('teaching');
    expect(HOME_KIND.senior_head_teacher).toBe('teaching');
    expect(HOME_KIND.tutor).toBe('tutor');
    expect(HOME_KIND.head_tutor).toBe('attendance_overview');
    expect(HOME_KIND.spiritual_vice_principal).toBe('attendance_overview');
    expect(HOME_KIND.academic_vice_principal).toBe('academic_vice_principal');
    expect(HOME_KIND.principal).toBe('branch_summary');
    expect(HOME_KIND.super_admin).toBe('branch_summary');
    for (const role of ['student', 'parent', 'hr', 'nurse', 'psychologist', 'librarian'] as const) {
      expect(HOME_KIND[role]).toBe('later_release');
    }
  });
});

describe('the menu a role sees', () => {
  const rowsWith = (allowed: readonly Role[]): PermissionRows =>
    ({
      ...Object.fromEntries(ROLES.map((role) => [role, []])),
      ...Object.fromEntries(allowed.map((role) => [role, ['view']])),
    }) as unknown as PermissionRows;

  it('is home alone while no page is built', () => {
    for (const role of ROLES) {
      expect(visibleMenu(role, new Set(), {}), role).toEqual(['home']);
    }
  });

  it('lists the built items of the row, in the order of the row', () => {
    expect(visibleMenu('teacher', new Set(['journal', 'timetable']), {})).toEqual([
      'home',
      'timetable',
      'journal',
    ]);
  });

  it('never adds an item the row does not have', () => {
    expect(visibleMenu('teacher', EVERYTHING, {})).toEqual(EXPECTED.teacher);
  });

  it('drops an item whose area the permission table does not give the role to view', () => {
    const table = freezeTable({
      journal: rowsWith(['teacher']),
    } as const satisfies PermissionTable);

    expect(visibleMenu('teacher', EVERYTHING, table)).toContain('journal');
    expect(visibleMenu('tutor', EVERYTHING, table)).not.toContain('journal');
    expect(visibleMenu('tutor', EVERYTHING, table)).toContain('timetable');
  });

  // Task 5.9a, decision 2 of pull request #197: the views of lessons open
  // "Timetable" for the roles that see no draft.
  it('shows an item to a role that views one of its areas only', () => {
    const table = freezeTable({
      timetable: rowsWith(['principal']),
      timetable_views: rowsWith(['teacher']),
    } as const satisfies PermissionTable);

    expect(visibleMenu('teacher', EVERYTHING, table)).toContain('timetable');
    expect(visibleMenu('principal', EVERYTHING, table)).toContain('timetable');
    expect(visibleMenu('tutor', EVERYTHING, table)).not.toContain('timetable');
  });

  // Task 9.3a: "Results" opens for a reader of the rating or of the closing checklist; the
  // Vice Principal for Spiritual and Moral Education views neither and does not see it.
  // Task 9.3b-2: the reports of `08`, Analytics, are pages of Results too.
  it('shows Results to the readers of the rating, the closing checklist, the early-warning list or a report', () => {
    const areas = [
      'rating',
      'quarter_closing',
      'early_warning',
      'attendance_report',
      'results_reports',
      'timetable_load',
      'journal_discipline',
    ];
    expect(MENU_AREAS.results).toEqual(areas);
    for (const role of ROLES) {
      const reads = areas.some((area) => permits(PERMISSIONS, role, area, 'view'));
      expect(visibleMenu(role, EVERYTHING, PERMISSIONS).includes('results'), role).toBe(
        reads && MENU[role].includes('results'),
      );
    }
    // Task 9.4a: the Vice Principal for Spiritual and Moral Education reads the early-warning list
    // for attendance.
    expect(
      visibleMenu('spiritual_vice_principal', EVERYTHING, PERMISSIONS).includes('results'),
    ).toBe(MENU.spiritual_vice_principal.includes('results'));
    expect(visibleMenu('teacher', EVERYTHING, PERMISSIONS)).toContain('results');
  });
});
