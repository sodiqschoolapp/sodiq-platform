import {
  apiErrorSchema,
  BRANCH_HEADER,
  divisionListSchema,
  staffCheckResultSchema,
  staffDetailSchema,
  staffIdentitySchema,
  staffListSchema,
  type Role,
  type StaffDetail,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { errorCode, NEW_PASSWORD } from '../../testing/sign-in-kit.js';

// All names are invented. docs/spec/04-people.md, Teacher and staff record;
// docs/spec/edge-cases/people-roles-accounts.md (Who can act, Staff over time,
// Accounts and sign-in); the plan approved on pull request #53 with its
// corrections. The clock stands at 23:55 on 10 October 2026 in Tashkent.
describe('staff records', () => {
  let t: DayTemplatesKit;
  let academic: string;
  let management: string;
  let steam: string;
  let languages: string;
  let mathematics: string;
  let count = 0;

  const put = (path: string, branch: string, body: object, cookie = t.admin) =>
    request(t.kit.server).put(path).set('Cookie', cookie).set(BRANCH_HEADER, branch).send(body);

  /** A count as Latin letters, so that a name stays short and of letters only. */
  const lettersOf = (n: number): string =>
    n < 26
      ? String.fromCharCode(97 + n)
      : lettersOf(Math.floor(n / 26) - 1) + String.fromCharCode(97 + (n % 26));

  /** A new person's body with a name and phone of its own. */
  function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    count += 1;
    return {
      firstName: 'Akmal',
      lastName: `Karimov${lettersOf(count)}`,
      fatherName: '',
      sex: 'male',
      birthDate: '1990-01-01',
      educationLevel: 'master',
      phone: `+99890${String(1000000 + count)}`,
      email: '',
      jshshir: '',
      admissionDate: '2026-09-01',
      contractType: 'full_time',
      contractDate: '2026-09-01',
      weeklyLessons: 18,
      dailyLessons: 5,
      divisions: [{ divisionId: academic, departmentId: steam, main: true }],
      ...overrides,
    };
  }

  /** What an edit sends: the fields of the answer. */
  const editBody = (staff: StaffDetail, overrides: Record<string, unknown> = {}) => ({
    firstName: staff.firstName,
    lastName: staff.lastName,
    fatherName: staff.fatherName ?? '',
    sex: staff.sex,
    birthDate: staff.birthDate,
    educationLevel: staff.educationLevel,
    phone: staff.phone,
    email: staff.email ?? '',
    jshshir: staff.jshshir ?? '',
    admissionDate: staff.admissionDate,
    contractType: staff.contractType,
    contractDate: staff.contractDate,
    weeklyLessons: staff.weeklyLessons,
    dailyLessons: staff.dailyLessons,
    divisions: staff.divisions,
    ...overrides,
  });

  async function create(overrides: Record<string, unknown> = {}, branch = t.north) {
    const response = await t.post('/api/people/staff', branch, body(overrides));
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return staffDetailSchema.parse(response.body);
  }

  const detail = async (id: string, branch = t.north, cookie = t.admin) => {
    const response = await t.get(`/api/people/staff/${id}`, branch, cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return staffDetailSchema.parse(response.body);
  };

  /** Every row of the staff tables and the audit count: what a refused change leaves as it was. */
  async function snapshot(): Promise<Record<string, unknown>> {
    const rows: Record<string, unknown> = { audit: await t.auditCount() };
    for (const table of [
      'staff',
      'staff_branches',
      'staff_divisions',
      'staff_subjects',
      'staff_languages',
      'staff_statuses',
      // Task 5.7a-2a: the moments its trigger writes (0097).
      'staff_status_moments',
      'assignments',
      'staff_status_role_ends',
      'staff_id_counters',
      // Task 5.5a-3b-1: the hours a removed branch ends, the drafts that marks, and the marks.
      'staff_availability',
      'timetable_versions',
      'timetable_version_out_of_date_causes',
    ] as const) {
      rows[table] = await sql`select * from ${sql.table(table)} as r order by r::text`.execute(
        t.database.migrator,
      );
    }
    return rows;
  }

  const refusedWith = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response)).toBe(code);
  };

  /** How many connections to the test database wait for a lock right now. */
  async function waitingForALock(): Promise<number> {
    const found = await sql<{ waiting: number }>`
      select count(distinct l.pid)::int as waiting
      from pg_locks l join pg_stat_activity a on a.pid = l.pid
      where a.datname = current_database() and not l.granted
    `.execute(t.database.migrator);
    return found.rows[0]?.waiting ?? 0;
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    const id = async (table: 'divisions' | 'departments', en: string) =>
      (
        await t.database.migrator
          .selectFrom(table)
          .select('id')
          .where('name_en', '=', en)
          .executeTakeFirstOrThrow()
      ).id;
    academic = await id('divisions', 'Academic');
    management = await id('divisions', 'Management');
    steam = await id('departments', 'STEAM');
    languages = await id('departments', 'Foreign languages');
    mathematics = (
      await t.database.migrator
        .insertInto('subjects')
        .values({
          name_uz: 'Matematika',
          name_ru: 'Математика',
          name_en: 'Mathematics',
          department_id: steam,
          grades: [5, 6, 7, 8],
          colour: 'blue',
          journal_type: 'graded',
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  });

  afterAll(async () => {
    await t.close();
  });

  describe('create', () => {
    it('gives the staff ID of the admission year and the first status from the admission date', async () => {
      const first = await create({ admissionDate: '2015-08-25' });
      const second = await create({ admissionDate: '2015-09-01' });
      expect(first.staffId).toBe('S-150001');
      expect(second.staffId).toBe('S-150002');
      expect(first.statuses).toEqual([
        { id: expect.any(String) as unknown, status: 'active', from: '2015-08-25', until: null },
      ]);
      expect(first.status).toBe('active');
      expect(first.branches).toEqual([{ branchId: t.north, name: 'North', main: true }]);
      expect(first.rights).toEqual({
        all: true,
        contact: true,
        teaching: true,
        accounts: true,
        accountAccess: true,
        email: true,
      });
      const [entry] = await t.entries('staff.create', first.id);
      expect(entry).toMatchObject({
        branch_id: t.north,
        assignment_id: t.adminAssignment,
        person_id: first.id,
        request_id: expect.any(String) as unknown,
      });
    });

    // Owner, 7 November 2026: date of birth, phone and admission date are optional.
    it('takes a record without date of birth, phone and admission date, and answers them as not set', async () => {
      const created = await create({ birthDate: null, phone: null, admissionDate: null });
      expect([created.birthDate, created.phone, created.admissionDate]).toEqual([null, null, null]);
      // Without an admission date: the year and the day the record is created, in
      // the branch's time zone (10 October 2026 in Tashkent).
      expect(created.today).toBe('2026-10-10');
      expect(created.staffId).toMatch(/^S-26[0-9]{4}$/);
      expect(created.statuses).toEqual([
        { id: expect.any(String) as unknown, status: 'active', from: '2026-10-10', until: null },
      ]);
      expect(created.status).toBe('active');
      const list = staffListSchema.parse((await t.get('/api/people/staff', t.north)).body);
      expect(list.staff.find((one) => one.id === created.id)?.phone).toBeNull();
      const [entry] = await t.entries('staff.create', created.id);
      expect(entry?.new_value).toMatchObject({ birthDate: null, phone: null, admissionDate: null });
    });

    it('takes an empty phone as none', async () => {
      const created = await create({ phone: '' });
      expect(created.phone).toBeNull();
    });

    it('stores a typed name in its one form', async () => {
      const created = await create({ firstName: "O'tkir", lastName: 'G’ofurov' });
      expect([created.firstName, created.lastName]).toEqual(['Oʻtkir', 'Gʻofurov']);
    });

    it('is seen only in the branch it is linked to', async () => {
      const created = await create();
      refusedWith(await t.get(`/api/people/staff/${created.id}`, t.south), 404, 'not_found');
      const south = staffListSchema.parse((await t.get('/api/people/staff', t.south)).body);
      expect(south.staff.map((person) => person.id)).not.toContain(created.id);
      const north = staffListSchema.parse((await t.get('/api/people/staff', t.north)).body);
      expect(north.staff.map((person) => person.id)).toContain(created.id);
      expect(north.today).toBe('2026-10-10');
    });

    it('is refused to the Academic Vice Principal, the Principal and a Teacher', async () => {
      const before = await snapshot();
      for (const cookie of [t.vicePrincipal, t.principal, t.teacher]) {
        refusedWith(
          await t.post('/api/people/staff', t.north, body(), cookie),
          403,
          'permission_denied',
        );
      }
      expect(await snapshot()).toEqual(before);
    });

    it('refuses a taken JSHSHIR by its field, also from another branch', async () => {
      await create({ jshshir: '41234567890123' });
      const before = await snapshot();
      const response = await t.post(
        '/api/people/staff',
        t.south,
        body({ jshshir: '41234567890123' }),
      );
      refusedWith(response, 409, 'already_exists');
      expect(apiErrorSchema.parse(response.body).error.details?.map((d) => d.path)).toEqual([
        'jshshir',
      ]);
      expect(await snapshot()).toEqual(before);
    });

    it('refuses a record without a department in Academic, and unknown divisions', async () => {
      refusedWith(
        await t.post(
          '/api/people/staff',
          t.north,
          body({ divisions: [{ divisionId: academic, departmentId: null, main: true }] }),
        ),
        409,
        'staff_department_required',
      );
      refusedWith(
        await t.post(
          '/api/people/staff',
          t.north,
          body({ divisions: [{ divisionId: UNKNOWN, departmentId: null, main: true }] }),
        ),
        404,
        'not_found',
      );
      refusedWith(
        await t.post(
          '/api/people/staff',
          t.north,
          body({ divisions: [{ divisionId: management, departmentId: steam, main: true }] }),
        ),
        404,
        'not_found',
      );
      expect(
        (
          await t.post(
            '/api/people/staff',
            t.north,
            body({ divisions: [{ divisionId: management, departmentId: null, main: true }] }),
          )
        ).status,
      ).toBe(201);
    });

    it('refuses what the shared schema refuses', async () => {
      const response = await t.post('/api/people/staff', t.north, body({ firstName: 'Ўткир' }));
      refusedWith(response, 400, 'validation_failed');
    });
  });

  describe('edit', () => {
    it('lets the Academic Vice Principal change name, phone and email, and names that assignment', async () => {
      const created = await create();
      const response = await put(
        `/api/people/staff/${created.id}`,
        t.north,
        editBody(created, { phone: '+998 91 000 00 01', email: 'teacher@school.uz' }),
        t.vicePrincipal,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const changed = staffDetailSchema.parse(response.body);
      expect([changed.phone, changed.email]).toEqual(['+998910000001', 'teacher@school.uz']);
      expect(changed.rights).toEqual({
        all: false,
        contact: true,
        teaching: true,
        accounts: false,
        // Task 2.3c-1, decision 13: the Academic Vice Principal reads the sign-in access.
        accountAccess: true,
        email: true,
      });
      const [entry] = await t.entries('staff.edit', created.id);
      expect(entry).toMatchObject({
        assignment_id: t.viceAssignment,
        old_value: { phone: created.phone, email: null },
      });
    });

    it('keeps every other field to the Super Admin', async () => {
      const created = await create();
      const before = await snapshot();
      for (const overrides of [
        { sex: 'female' },
        { weeklyLessons: 20 },
        { divisions: [{ divisionId: management, departmentId: null, main: true }] },
      ]) {
        refusedWith(
          await put(
            `/api/people/staff/${created.id}`,
            t.north,
            editBody(created, overrides),
            t.vicePrincipal,
          ),
          403,
          'permission_denied',
        );
      }
      refusedWith(
        await put(`/api/people/staff/${created.id}`, t.north, editBody(created), t.principal),
        403,
        'permission_denied',
      );
      expect(await snapshot()).toEqual(before);
    });

    // `.claude/rules/api.md`: a part allowed to one role only is decided from
    // every current assignment. An account whose first assignment is the
    // Academic Vice Principal's and which also holds the Super Admin's.
    it("decides the Super Admin's part from every assignment and names that one", async () => {
      const browser = await t.kit.completeSession('Lola', 'Rasulova');
      const vice = await t.kit.giveRole(browser.account.id, {
        role: 'academic_vice_principal',
        branchId: t.north,
      });
      const admin = await t.kit.giveRole(browser.account.id, { role: 'super_admin' });
      expect(vice.id < admin.id).toBe(true);
      const created = await create();
      const response = await put(
        `/api/people/staff/${created.id}`,
        t.north,
        editBody(created, { weeklyLessons: 22 }),
        browser.cookie,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const [entry] = await t.entries('staff.edit', created.id);
      expect(entry).toMatchObject({ assignment_id: admin.id });
      const status = await t.post(
        `/api/people/staff/${created.id}/status`,
        t.north,
        { status: 'inactive', from: '2026-10-20' },
        browser.cookie,
      );
      expect(status.status).toBe(200);
      const [statusEntry] = await t.entries('staff.status', created.id);
      expect(statusEntry).toMatchObject({ assignment_id: admin.id });
    });

    it('clears date of birth, phone and admission date, keeping the staff ID and the statuses', async () => {
      const created = await create({ admissionDate: '2019-09-02' });
      const response = await put(
        `/api/people/staff/${created.id}`,
        t.north,
        editBody(created, { birthDate: null, phone: null, admissionDate: null }),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const edited = staffDetailSchema.parse(response.body);
      expect([edited.birthDate, edited.phone, edited.admissionDate]).toEqual([null, null, null]);
      expect(edited.staffId).toBe(created.staffId);
      expect(edited.statuses).toEqual(created.statuses);
      const [entry] = await t.entries('staff.edit', created.id);
      expect(entry?.new_value).toMatchObject({ birthDate: null, phone: null, admissionDate: null });
    });

    it('keeps the staff ID through a correction of the admission date (decision 7)', async () => {
      const created = await create({ admissionDate: '2026-09-01' });
      const response = await put(
        `/api/people/staff/${created.id}`,
        t.north,
        editBody(created, { admissionDate: '2025-09-01' }),
      );
      expect(response.status).toBe(200);
      const changed = staffDetailSchema.parse(response.body);
      expect(changed.staffId).toBe(created.staffId);
      expect(changed.admissionDate).toBe('2025-09-01');
      expect(changed.statuses).toEqual(created.statuses);
    });

    it('answers 404 for a record of another branch and for an unknown one, and changes nothing', async () => {
      const created = await create();
      // Task 5.5a-3b-1: a further branch with hours and a draft, which a
      // removal of that branch would end and mark; a draft in each branch.
      const further = await t.newBranch();
      await t.database.migrator
        .insertInto('staff_branches')
        .values({ staff_id: created.id, branch_id: further, is_main: false })
        .execute();
      await t.database.migrator
        .insertInto('staff_availability')
        .values({ branch_id: further, staff_id: created.id, valid_from: '2026-09-01' })
        .execute();
      for (const branch of [t.north, t.south, further]) {
        await t.draftIn(branch);
      }
      const before = await snapshot();
      for (const [id, branch] of [
        [created.id, t.south],
        [UNKNOWN, t.north],
      ] as const) {
        refusedWith(
          await put(`/api/people/staff/${id}`, branch, editBody(created)),
          404,
          'not_found',
        );
        refusedWith(
          await put(`/api/people/staff/${id}/teaching`, branch, { subjects: [], languages: [] }),
          404,
          'not_found',
        );
        refusedWith(
          await put(`/api/people/staff/${id}/branches`, branch, {
            mainBranchId: t.north,
            furtherBranchIds: [],
          }),
          404,
          'not_found',
        );
        refusedWith(
          await t.post(`/api/people/staff/${id}/status`, branch, {
            status: 'inactive',
            from: '2026-10-20',
          }),
          404,
          'not_found',
        );
        // As the Super Admin, whom the guard lets into every branch: the
        // handler runs and the membership filter answers 404, with no entry.
        refusedWith(await t.post(`/api/people/staff/${id}/identity`, branch, {}), 404, 'not_found');
        refusedWith(await t.get(`/api/people/staff/${id}`, branch), 404, 'not_found');
      }
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('teaching', () => {
    it('takes subjects of the Academic department with their grades, and languages', async () => {
      const created = await create();
      const response = await put(
        `/api/people/staff/${created.id}/teaching`,
        t.north,
        { subjects: [{ subjectId: mathematics, grades: [7, 8] }], languages: ['uz', 'ru'] },
        t.vicePrincipal,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const changed = staffDetailSchema.parse(response.body);
      expect(changed.subjects).toEqual([{ subjectId: mathematics, grades: [7, 8] }]);
      expect(changed.languages).toEqual(['ru', 'uz']);
      const [entry] = await t.entries('staff.teaching', created.id);
      expect(entry).toMatchObject({ assignment_id: t.viceAssignment });
    });

    // Task 9.4d: a teacher's grades taught run from 0 (05, Class: "Grade (0–11)").
    it('takes grade 0 of a subject taught in it, and refuses grade -1 and 12', async () => {
      const reading = (
        await t.database.migrator
          .insertInto('subjects')
          .values({
            name_uz: 'Oʻqish',
            name_ru: 'Чтение',
            name_en: 'Reading',
            department_id: steam,
            grades: [0, 1, 2, 3, 4],
            colour: 'green',
            journal_type: 'graded',
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
      const created = await create();
      const response = await put(`/api/people/staff/${created.id}/teaching`, t.north, {
        subjects: [{ subjectId: reading, grades: [0, 1] }],
        languages: ['uz'],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(staffDetailSchema.parse(response.body).subjects).toEqual([
        { subjectId: reading, grades: [0, 1] },
      ]);
      const before = await snapshot();
      for (const grades of [
        [-1, 0],
        [0, 12],
      ]) {
        refusedWith(
          await put(`/api/people/staff/${created.id}/teaching`, t.north, {
            subjects: [{ subjectId: reading, grades }],
            languages: ['uz'],
          }),
          400,
          'validation_failed',
        );
      }
      expect(await snapshot()).toEqual(before);
    });

    // Task 9.4e, decision 1 (Look first): Malika (invented), Class teacher of 1 London, teaches
    // Mathematics, Native language and Reading of grade 1 from three departments (04, Academic).
    it('takes subjects of grades 0–4 from other departments, and refuses one that reaches grade 5', async () => {
      const subject = async (en: string, department: string, grades: number[]) =>
        (
          await t.database.migrator
            .insertInto('subjects')
            .values({
              name_uz: en,
              name_ru: en,
              name_en: en,
              department_id: department,
              grades,
              colour: 'green',
              journal_type: 'graded',
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      const national = (
        await t.database.migrator
          .selectFrom('departments')
          .select('id')
          .where('name_en', '=', 'National')
          .executeTakeFirstOrThrow()
      ).id;
      const native = await subject('Native language 9.4e', national, [0, 1, 2, 3, 4, 5]);
      const reading = await subject('Reading 9.4e', languages, [0, 1, 2, 3, 4]);
      const malika = await create({
        divisions: [{ divisionId: academic, departmentId: steam, main: true }],
      });
      const primaryMaths = await subject('Mathematics 9.4e', steam, [0, 1, 2, 3, 4, 5]);
      const response = await put(`/api/people/staff/${malika.id}/teaching`, t.north, {
        subjects: [
          { subjectId: primaryMaths, grades: [1] },
          { subjectId: native, grades: [1] },
          { subjectId: reading, grades: [1] },
        ],
        languages: ['uz'],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(staffDetailSchema.parse(response.body).subjects).toHaveLength(3);
      const before = await snapshot();
      refusedWith(
        await put(`/api/people/staff/${malika.id}/teaching`, t.north, {
          subjects: [{ subjectId: native, grades: [1, 5] }],
          languages: ['uz'],
        }),
        409,
        'subject_outside_department',
      );
      expect(await snapshot()).toEqual(before);
    });

    it('refuses a subject of another department, a grade the subject lacks and an unknown subject', async () => {
      const created = await create({
        divisions: [{ divisionId: academic, departmentId: languages, main: true }],
      });
      const before = await snapshot();
      const teach = (subjects: object[]) =>
        put(`/api/people/staff/${created.id}/teaching`, t.north, { subjects, languages: ['uz'] });
      refusedWith(
        await teach([{ subjectId: mathematics, grades: [7] }]),
        409,
        'subject_outside_department',
      );
      const own = await create();
      refusedWith(
        await put(`/api/people/staff/${own.id}/teaching`, t.north, {
          subjects: [{ subjectId: mathematics, grades: [9] }],
          languages: ['uz'],
        }),
        409,
        'grade_not_in_subject',
      );
      refusedWith(await teach([{ subjectId: UNKNOWN, grades: [7] }]), 404, 'not_found');
      refusedWith(
        await put(
          `/api/people/staff/${created.id}/teaching`,
          t.north,
          { subjects: [], languages: [] },
          t.principal,
        ),
        403,
        'permission_denied',
      );
      const after = await snapshot();
      // The second create is the only change.
      expect((after.staff as { rows: unknown[] }).rows.length).toBe(
        (before.staff as { rows: unknown[] }).rows.length + 1,
      );
    });
  });

  describe('branches', () => {
    it('lets the Super Admin add and move branches; the record is then seen there too', async () => {
      const created = await create();
      const response = await put(`/api/people/staff/${created.id}/branches`, t.north, {
        mainBranchId: t.south,
        furtherBranchIds: [t.north],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(staffDetailSchema.parse(response.body).branches).toEqual([
        { branchId: t.south, name: 'South', main: true },
        { branchId: t.north, name: 'North', main: false },
      ]);
      expect((await t.get(`/api/people/staff/${created.id}`, t.south)).status).toBe(200);
      const [entry] = await t.entries('staff.branches', created.id);
      expect(entry).toMatchObject({ assignment_id: t.adminAssignment });
    });

    it('keeps them to the Super Admin and refuses an unknown branch', async () => {
      const created = await create();
      const before = await snapshot();
      refusedWith(
        await put(
          `/api/people/staff/${created.id}/branches`,
          t.north,
          { mainBranchId: t.north, furtherBranchIds: [t.south] },
          t.vicePrincipal,
        ),
        403,
        'permission_denied',
      );
      refusedWith(
        await put(`/api/people/staff/${created.id}/branches`, t.north, {
          mainBranchId: t.north,
          furtherBranchIds: [UNKNOWN],
        }),
        404,
        'not_found',
      );
      expect(await snapshot()).toEqual(before);
    });

    // The permission review of pull request #53: the Super Admin removes the
    // branch of the request; the answer is the record as it now is.
    it('lets the Super Admin remove the branch it works in from a person', async () => {
      const created = await create();
      await put(`/api/people/staff/${created.id}/branches`, t.north, {
        mainBranchId: t.north,
        furtherBranchIds: [t.south],
      });
      const response = await put(`/api/people/staff/${created.id}/branches`, t.north, {
        mainBranchId: t.south,
        furtherBranchIds: [],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(staffDetailSchema.parse(response.body).branches).toEqual([
        { branchId: t.south, name: 'South', main: true },
      ]);
      refusedWith(await t.get(`/api/people/staff/${created.id}`, t.north), 404, 'not_found');
    });

    it('shows a reader who is not the Super Admin only the branch it works in', async () => {
      const created = await create();
      await put(`/api/people/staff/${created.id}/branches`, t.north, {
        mainBranchId: t.south,
        furtherBranchIds: [t.north],
      });
      expect((await detail(created.id, t.north, t.vicePrincipal)).branches).toEqual([
        { branchId: t.north, name: 'North', main: false },
      ]);
    });
  });

  describe('status', () => {
    const statusOf = (id: string, status: string, from: string, cookie = t.admin) =>
      t.post(`/api/people/staff/${id}/status`, t.north, { status, from }, cookie);

    const rowsOf = async (id: string) =>
      (
        await t.database.migrator
          .selectFrom('staff_statuses')
          .select(['status', 'valid_from', 'valid_until'])
          .where('staff_id', '=', id)
          .orderBy('valid_from')
          .orderBy('created_at')
          .execute()
      ).map((row) => [row.status, row.valid_from, row.valid_until]);

    it('changes from a date today or later and keeps the history', async () => {
      const created = await create();
      const response = await statusOf(created.id, 'inactive', '2026-10-10');
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const changed = staffDetailSchema.parse(response.body);
      expect(changed.status).toBe('inactive');
      expect(changed.statuses.map((row) => [row.status, row.from, row.until])).toEqual([
        ['active', '2026-09-01', '2026-10-10'],
        ['inactive', '2026-10-10', null],
      ]);
      const [entry] = await t.entries('staff.status', created.id);
      expect(entry).toMatchObject({ assignment_id: t.adminAssignment });
      refusedWith(await statusOf(created.id, 'active', '2026-10-09'), 409, 'status_from_past');
      refusedWith(await statusOf(created.id, 'inactive', '2026-10-12'), 409, 'status_unchanged');
    });

    it("is the Super Admin's only", async () => {
      const created = await create();
      const before = await snapshot();
      refusedWith(
        await statusOf(created.id, 'left', '2026-10-20', t.vicePrincipal),
        403,
        'permission_denied',
      );
      refusedWith(
        await statusOf(created.id, 'left', '2026-10-20', t.principal),
        403,
        'permission_denied',
      );
      expect(await snapshot()).toEqual(before);
    });

    // Correction 6: a planned change is taken back, never grown or deleted.
    it('replaces a planned change with one dated before it', async () => {
      const created = await create();
      expect((await statusOf(created.id, 'left', '2026-10-20')).status).toBe(200);
      const response = await statusOf(created.id, 'inactive', '2026-10-15');
      expect(response.status).toBe(200);
      expect(await rowsOf(created.id)).toEqual([
        ['active', '2026-09-01', '2026-10-15'],
        ['inactive', '2026-10-15', null],
        ['left', '2026-10-20', '2026-10-20'],
      ]);
      expect(staffDetailSchema.parse(response.body).planned).toEqual({
        status: 'inactive',
        from: '2026-10-15',
      });
    });

    it('replaces a planned change with one dated after it', async () => {
      const created = await create();
      expect((await statusOf(created.id, 'inactive', '2026-10-15')).status).toBe(200);
      expect((await statusOf(created.id, 'left', '2026-10-25')).status).toBe(200);
      expect(await rowsOf(created.id)).toEqual([
        ['active', '2026-09-01', '2026-10-15'],
        ['inactive', '2026-10-15', '2026-10-15'],
        ['active', '2026-10-15', '2026-10-25'],
        ['left', '2026-10-25', null],
      ]);
    });

    it('re-hires on the same record with the same staff ID (done-when)', async () => {
      const created = await create();
      expect((await statusOf(created.id, 'left', '2026-10-10')).status).toBe(200);
      t.clock.set('2026-10-10T23:56:00+05:00');
      const response = await statusOf(created.id, 'active', '2026-10-12');
      expect(response.status).toBe(200);
      const hired = staffDetailSchema.parse(response.body);
      expect(hired.staffId).toBe(created.staffId);
      expect(hired.statuses.map((row) => row.status)).toEqual(['active', 'left', 'active']);
      t.clock.set('2026-10-10T23:55:00+05:00');
    });

    describe('of a record with an account', () => {
      async function linked() {
        const browser = await t.kit.fullSession('Sardor', `Qodirov${lettersOf((count += 1))}`);
        const created = await create();
        await t.database.migrator
          .updateTable('staff')
          .set({ account_id: browser.account.id })
          .where('id', '=', created.id)
          .execute();
        return { browser, created };
      }

      // Correction 4: each role ends at 00:00 of the date, or at its own later start.
      it('ends the roles on the date of left, and puts them back when left is taken back', async () => {
        const { browser, created } = await linked();
        const now = await t.kit.giveRole(browser.account.id, {
          role: 'teacher',
          branchId: t.north,
        });
        const later = await t.database.migrator
          .insertInto('assignments')
          .values({
            account_id: browser.account.id,
            role: 'tutor',
            branch_id: t.north,
            valid_from: new Date('2026-10-25T00:00:00+05:00'),
            created_at: new Date('2026-10-10T23:00:00+05:00'),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        expect((await statusOf(created.id, 'left', '2026-10-20')).status).toBe(200);
        const ends = async () =>
          (
            await t.database.migrator
              .selectFrom('assignments')
              .select(['id', 'valid_until', 'ended_by'])
              .where('id', 'in', [now.id, later.id])
              .orderBy('valid_from')
              .execute()
          ).map((row) => row.valid_until?.toISOString() ?? null);
        expect(await ends()).toEqual([
          new Date('2026-10-20T00:00:00+05:00').toISOString(),
          new Date('2026-10-25T00:00:00+05:00').toISOString(),
        ]);
        expect(await t.entries('assignment.end', now.id)).toHaveLength(1);
        // Taken back by a change dated before it: the roles get their ends back.
        expect((await statusOf(created.id, 'inactive', '2026-10-15')).status).toBe(200);
        expect(await ends()).toEqual([null, null]);
        expect(await t.entries('assignment.end_withdrawn', now.id)).toHaveLength(1);
      });

      // Correction 3: refused only after the password matched; in the sign-in history.
      it('refuses the sign-in of an inactive person and every request from the date', async () => {
        const { browser, created } = await linked();
        expect((await t.kit.get('/api/auth/session', browser.cookie)).status).toBe(200);
        expect((await statusOf(created.id, 'inactive', '2026-10-10')).status).toBe(200);
        expect((await t.kit.get('/api/auth/session', browser.cookie)).status).toBe(401);
        const wrong = await t.kit.signIn(browser.account.login, 'a-wrong-password-11');
        refusedWith(wrong, 401, 'sign_in_failed');
        const right = await t.kit.signIn(browser.account.login, NEW_PASSWORD);
        refusedWith(right, 403, 'account_inactive');
        const entries = await t.database.migrator
          .selectFrom('audit_log_school')
          .select('action')
          .where('record_id', '=', browser.account.id)
          .where('action', '=', 'auth.sign_in_inactive')
          .execute();
        expect(entries).toHaveLength(1);
      });

      it('takes effect on its date, not before', async () => {
        const { browser, created } = await linked();
        expect((await statusOf(created.id, 'inactive', '2026-10-11')).status).toBe(200);
        expect((await t.kit.get('/api/auth/session', browser.cookie)).status).toBe(200);
        // 00:00 on 11 October in Tashkent: within the idle limit of the session.
        t.clock.set('2026-10-11T00:01:00+05:00');
        expect((await t.kit.get('/api/auth/session', browser.cookie)).status).toBe(401);
        t.clock.set('2026-10-10T23:55:00+05:00');
      });

      // Correction 5.
      it('refuses the Super Admin setting their own record to inactive or left', async () => {
        const created = await create();
        const admin = await t.database.migrator
          .selectFrom('assignments')
          .select('account_id')
          .where('id', '=', t.adminAssignment)
          .executeTakeFirstOrThrow();
        await t.database.migrator
          .updateTable('staff')
          .set({ account_id: admin.account_id })
          .where('id', '=', created.id)
          .execute();
        const before = await snapshot();
        refusedWith(await statusOf(created.id, 'left', '2026-10-20'), 409, 'own_status');
        refusedWith(await statusOf(created.id, 'inactive', '2026-10-20'), 409, 'own_status');
        expect(await snapshot()).toEqual(before);
      });
    });
  });

  describe('identity and the duplicate warning', () => {
    it('hides birth date and JSHSHIR from the Principal, with a logged show', async () => {
      const created = await create({ jshshir: '51234567890123', birthDate: '1988-03-04' });
      const seen = await detail(created.id, t.north, t.principal);
      expect([seen.birthDate, seen.jshshir, seen.identityHidden]).toEqual([null, null, true]);
      const shown = await t.post(
        `/api/people/staff/${created.id}/identity`,
        t.north,
        {},
        t.principal,
      );
      expect(shown.status).toBe(200);
      expect(staffIdentitySchema.parse(shown.body)).toEqual({
        birthDate: '1988-03-04',
        jshshir: '51234567890123',
      });
      expect(await t.entries('staff.identity_shown', created.id)).toHaveLength(1);
      const vice = await detail(created.id, t.north, t.vicePrincipal);
      expect([vice.birthDate, vice.identityHidden]).toEqual(['1988-03-04', false]);
    });

    it('names the matches of the branch and says only whether another branch has one', async () => {
      const north = await create({
        firstName: 'Ravshan',
        lastName: 'Umarov',
        birthDate: '1979-07-07',
      });
      const ask = (branch: string) =>
        t.post('/api/people/staff/check', branch, {
          firstName: 'ravshan',
          lastName: 'UMAROV',
          birthDate: '1979-07-07',
          phone: '+998 99 999 99 99',
          staffRecordId: null,
        });
      const here = staffCheckResultSchema.parse((await ask(t.north)).body);
      expect(here.sameNameAndBirth.map((match) => match.id)).toEqual([north.id]);
      expect(here.elsewhere).toBe(false);
      const there = staffCheckResultSchema.parse((await ask(t.south)).body);
      // The phone is no longer a warning: a taken one is refused on Save
      // (task 3.6b-1; same-person.test.ts).
      expect(there).toEqual({
        sameNameAndBirth: [],
        elsewhere: true,
        phoneTaken: null,
        relative: null,
        relativeElsewhere: false,
      });
    });

    // Owner, 7 November 2026: with no date of birth on either side, the name alone.
    it('matches the name alone when either side has no date of birth, in the branch and elsewhere', async () => {
      const without = await create({ firstName: 'Sherzod', lastName: 'Nazarov', birthDate: null });
      const withDate = await create({
        firstName: 'Sherzod',
        lastName: 'Nazarov',
        birthDate: '1985-05-05',
      });
      const ask = (branch: string, birthDate: string | null) =>
        t.post('/api/people/staff/check', branch, {
          firstName: 'Sherzod',
          lastName: 'Nazarov',
          birthDate,
          phone: null,
          staffRecordId: null,
        });
      const ids = async (birthDate: string | null) =>
        staffCheckResultSchema
          .parse((await ask(t.north, birthDate)).body)
          .sameNameAndBirth.map((match) => match.id)
          .sort();
      // No date typed: both. Another date: only the record without one. The same date: both.
      expect(await ids(null)).toEqual([without.id, withDate.id].sort());
      expect(await ids('1970-01-01')).toEqual([without.id]);
      expect(await ids('1985-05-05')).toEqual([without.id, withDate.id].sort());
      const there = staffCheckResultSchema.parse((await ask(t.south, '1970-01-01')).body);
      expect(there.elsewhere).toBe(true);
      // No date typed, against another branch's record that has one (and no record without).
      await create({ firstName: 'Timur', lastName: 'Sanaqulov', birthDate: '1980-01-01' });
      const dated = await t.post('/api/people/staff/check', t.south, {
        firstName: 'Timur',
        lastName: 'Sanaqulov',
        birthDate: null,
        phone: null,
        staffRecordId: null,
      });
      expect(staffCheckResultSchema.parse(dated.body).elsewhere).toBe(true);
      // No phone typed: no phone is compared.
      expect([there.phoneTaken, there.relative, there.relativeElsewhere]).toEqual([
        null,
        null,
        false,
      ]);
      // A name nobody has: no match anywhere.
      const nobody = await t.post('/api/people/staff/check', t.south, {
        firstName: 'Sherzod',
        lastName: 'Nobodyov',
        birthDate: null,
        phone: null,
        staffRecordId: null,
      });
      expect(staffCheckResultSchema.parse(nobody.body).elsewhere).toBe(false);
    });

    it('shows a birth date that is not set as null to the Principal after a show', async () => {
      const created = await create({ birthDate: null, jshshir: '51234567890999' });
      const shown = await t.post(
        `/api/people/staff/${created.id}/identity`,
        t.north,
        {},
        t.principal,
      );
      expect(staffIdentitySchema.parse(shown.body)).toEqual({
        birthDate: null,
        jshshir: '51234567890999',
      });
    });
  });

  describe('divisions, departments and subjects', () => {
    it('refuses the archive of a division or department while somebody who has not left is in it', async () => {
      const division = await t.database.migrator
        .insertInto('divisions')
        .values({ name_uz: 'Xavfsizlik', name_ru: 'Охрана', name_en: 'Guarding', position: 90 })
        .returning('id')
        .executeTakeFirstOrThrow();
      const department = await t.database.migrator
        .insertInto('departments')
        .values({
          division_id: division.id,
          name_uz: 'Kecha',
          name_ru: 'Ночь',
          name_en: 'Night',
          position: 1,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const created = await create({
        divisions: [{ divisionId: division.id, departmentId: department.id, main: true }],
      });
      const archive = (path: string) =>
        request(t.kit.server).post(path).set('Cookie', t.admin).send({});
      refusedWith(
        await archive(`/api/setup/departments/${department.id}/archive`),
        409,
        'department_has_staff',
      );
      refusedWith(
        await archive(`/api/setup/divisions/${division.id}/archive`),
        409,
        'archive_refused',
      );
      const counts = divisionListSchema.parse(
        (await t.get('/api/setup/divisions', t.north)).body,
      ).staffCounts;
      expect(counts.find((row) => row.divisionId === division.id)?.people).toBe(1);
      // Inactive is still employed; left is out (decision 6).
      expect(
        (
          await t.post(`/api/people/staff/${created.id}/status`, t.north, {
            status: 'left',
            from: '2026-10-10',
          })
        ).status,
      ).toBe(200);
      expect((await archive(`/api/setup/departments/${department.id}/archive`)).status).toBe(200);
      expect((await archive(`/api/setup/divisions/${division.id}/archive`)).status).toBe(200);
    });

    it('makes a staff save wait for a division archive at the same moment, then refuses it', async () => {
      const division = await t.database.migrator
        .insertInto('divisions')
        .values({ name_uz: 'Oshxona', name_ru: 'Кухня', name_en: 'Kitchen', position: 91 })
        .returning('id')
        .executeTakeFirstOrThrow();
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let locked: () => void = () => undefined;
      const isLocked = new Promise<void>((resolve) => {
        locked = resolve;
      });
      const archive = t.database.migrator.transaction().execute(async (transaction) => {
        await transaction
          .selectFrom('divisions')
          .select('id')
          .where('id', '=', division.id)
          .forUpdate()
          .execute();
        await transaction
          .updateTable('divisions')
          .set({ archived_at: new Date('2026-10-10T23:55:00+05:00') })
          .where('id', '=', division.id)
          .execute();
        locked();
        await held;
      });
      await isLocked;
      const save = t
        .post(
          '/api/people/staff',
          t.north,
          body({ divisions: [{ divisionId: division.id, departmentId: null, main: true }] }),
        )
        .then((response) => response);
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      release();
      await archive;
      refusedWith(await save, 409, 'division_archived');
    });

    // Task 9.4e, decision 1 (Look first): a move of a subject's department leaves in a teacher
    // whose grades taught of it are all within 0–4, here and in another branch, and still
    // names one with grade 5 (teachersOutside, staff_subject_in_use).
    it('leaves in a teacher of grades 0–4 only when a subject moves department, and names one of grade 5', async () => {
      const fields = {
        names: { uz: 'Oʻqish (koʻchish)', ru: 'Чтение (перенос)', en: 'Reading moved' },
        departmentId: steam,
        grades: [1, 2, 5],
        colour: 'green',
        journalType: 'graded',
        ratingExam: false,
        groupSubject: false,
        languageRule: true,
        demanding: false,
      };
      const created = await t.post('/api/setup/subjects', t.north, {
        ...fields,
        daily: { attendance: 10, classwork: 50, homework: 40 },
      });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const subject = (created.body as { id: string }).id;
      const teach = async (grades: number[]) => {
        const teacher = await create();
        const saved = await put(`/api/people/staff/${teacher.id}/teaching`, t.north, {
          subjects: [{ subjectId: subject, grades }],
          languages: ['uz'],
        });
        expect(saved.status, JSON.stringify(saved.body)).toBe(200);
        return teacher;
      };
      await teach([1, 2]);
      const upper = await teach([2, 5]);
      const move = (branch: string) =>
        put(`/api/setup/subjects/${subject}`, branch, {
          ...fields,
          daily: null,
          departmentId: languages,
          departmentStartsOn: '2026-11-02',
        });
      const here = await move(t.north);
      refusedWith(here, 409, 'subject_has_teachers');
      expect(apiErrorSchema.parse(here.body).error.details).toEqual([
        expect.objectContaining({ path: `staff.${upper.id}`, code: 'teaches' }),
      ]);
      const elsewhere = await move(t.south);
      refusedWith(elsewhere, 409, 'subject_has_teachers');
      expect(apiErrorSchema.parse(elsewhere.body).error.details).toEqual([
        expect.objectContaining({ path: 'elsewhere', code: '1' }),
      ]);
      // Without the teacher of grade 5, the move passes: the one of grades 1 and 2 stays.
      const cleared = await put(`/api/people/staff/${upper.id}/teaching`, t.north, {
        subjects: [],
        languages: ['uz'],
      });
      expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
      const moved = await move(t.north);
      expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    });

    it('refuses a subject change that would leave a teacher outside it, naming those of the branch', async () => {
      const subject = (
        await t.post('/api/setup/subjects', t.north, {
          names: { uz: 'Fizika', ru: 'Физика', en: 'Physics' },
          departmentId: steam,
          grades: [7, 8, 9],
          colour: 'red',
          journalType: 'graded',
          ratingExam: false,
          groupSubject: false,
          languageRule: true,
          demanding: false,
          daily: { attendance: 10, classwork: 50, homework: 40 },
        })
      ).body as { id: string; names: object };
      const teacher = await create();
      expect(
        (
          await put(`/api/people/staff/${teacher.id}/teaching`, t.north, {
            subjects: [{ subjectId: subject.id, grades: [9] }],
            languages: ['uz'],
          })
        ).status,
      ).toBe(200);
      const edit = (branch: string, overrides: Record<string, unknown>) =>
        put(`/api/setup/subjects/${subject.id}`, branch, {
          names: { uz: 'Fizika', ru: 'Физика', en: 'Physics' },
          departmentId: steam,
          grades: [7, 8, 9],
          colour: 'red',
          journalType: 'graded',
          ratingExam: false,
          groupSubject: false,
          languageRule: true,
          demanding: false,
          daily: null,
          ...overrides,
        });
      const subjectRow = () =>
        t.database.migrator
          .selectFrom('subjects')
          .selectAll()
          .where('id', '=', subject.id)
          .executeTakeFirstOrThrow();
      const before = { subject: await subjectRow(), audit: await t.auditCount() };
      const inBranch = await edit(t.north, { grades: [7, 8] });
      refusedWith(inBranch, 409, 'subject_has_teachers');
      expect(apiErrorSchema.parse(inBranch.body).error.details).toEqual([
        expect.objectContaining({ path: `staff.${teacher.id}`, code: 'teaches' }),
      ]);
      const elsewhere = await edit(t.south, {
        departmentId: languages,
        // A move carries a start date (task 3.4c, decision 2).
        departmentStartsOn: '2026-11-02',
      });
      refusedWith(elsewhere, 409, 'subject_has_teachers');
      expect(apiErrorSchema.parse(elsewhere.body).error.details).toEqual([
        expect.objectContaining({ path: 'elsewhere', code: '1' }),
      ]);
      expect({ subject: await subjectRow(), audit: await t.auditCount() }).toEqual(before);
      expect((await edit(t.north, { grades: [8, 9] })).status).toBe(200);
    });
  });

  // The plan's Locks section and the spec review of the build (must-fix 5):
  // each pair of changes that meet on a row, run at the same moment. One side
  // is held open in a transaction that does what its route does; the real
  // route of the other side is sent, waits for the lock, and then sees the
  // result of the first.
  describe('at the same moment', () => {
    /** Runs `work` in a transaction of the application that stays open until released. */
    async function holdOpen(branches: string[], work: (transaction: Transaction) => Promise<void>) {
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let ready: () => void = () => undefined;
      const isReady = new Promise<void>((resolve) => {
        ready = resolve;
      });
      const done = t.app.get(Transactions).run(branches, async (transaction) => {
        await work(transaction);
        ready();
        await released;
      });
      await Promise.race([isReady, done]);
      return { release, done };
    }

    /** What a staff save does for a new person in a division: the division FOR SHARE, then the rows. */
    async function saveInto(
      transaction: Transaction,
      division: string,
      department: string | null,
    ): Promise<void> {
      await transaction
        .selectFrom('divisions')
        .select('id')
        .where('id', '=', division)
        .forShare()
        .execute();
      if (department !== null) {
        await transaction
          .selectFrom('departments')
          .select('id')
          .where('id', '=', department)
          .forShare()
          .execute();
      }
      count += 1;
      const found = await sql<{ id: string }>`select uuidv7() as id`.execute(transaction);
      const id = found.rows[0]?.id ?? '';
      await transaction
        .insertInto('staff')
        .values({
          id,
          kind: 'person',
          staff_id: `S-26${String(7000 + count)}`,
          first_name: 'Bahrom',
          last_name: `Tursunov${lettersOf(count)}`,
          sex: 'male',
          birth_date: '1980-01-01',
          phone: `+99891${String(1000000 + count)}`,
          admission_date: '2026-09-01',
        })
        .execute();
      await transaction
        .insertInto('staff_branches')
        .values({ staff_id: id, branch_id: t.north, is_main: true })
        .execute();
      await transaction
        .insertInto('staff_divisions')
        .values({ staff_id: id, division_id: division, department_id: department, is_main: true })
        .execute();
      await transaction
        .insertInto('staff_statuses')
        .values({ staff_id: id, status: 'active', valid_from: '2026-09-01' })
        .execute();
    }

    async function newDivision(): Promise<{ division: string; department: string }> {
      count += 1;
      const division = await t.database.migrator
        .insertInto('divisions')
        .values({
          name_uz: `Boʻlim ${String(count)}`,
          name_ru: `Отдел ${String(count)}`,
          name_en: `Unit ${String(count)}`,
          position: 100 + count,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const department = await t.database.migrator
        .insertInto('departments')
        .values({
          division_id: division.id,
          name_uz: `Guruh ${String(count)}`,
          name_ru: `Группа ${String(count)}`,
          name_en: `Group ${String(count)}`,
          position: 1,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return { division: division.id, department: department.id };
    }

    const archive = (path: string) =>
      request(t.kit.server)
        .post(path)
        .set('Cookie', t.admin)
        .send({})
        .then((answer) => answer);

    it('the division archive waits for a staff save into it, then is refused', async () => {
      const { division } = await newDivision();
      const held = await holdOpen([t.north], (transaction) =>
        saveInto(transaction, division, null),
      );
      const answer = archive(`/api/setup/divisions/${division}/archive`);
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      held.release();
      await held.done;
      refusedWith(await answer, 409, 'archive_refused');
    });

    it('the department archive waits for a staff save into it, then is refused', async () => {
      const { division, department } = await newDivision();
      const held = await holdOpen([t.north], (transaction) =>
        saveInto(transaction, division, department),
      );
      const answer = archive(`/api/setup/departments/${department}/archive`);
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      held.release();
      await held.done;
      refusedWith(await answer, 409, 'department_has_staff');
    });

    const subjectBody = (grades: number[]) => ({
      names: {
        uz: `Fan ${String(count)}`,
        ru: `Предмет ${String(count)}`,
        en: `Course ${String(count)}`,
      },
      departmentId: steam,
      grades,
      colour: 'teal',
      journalType: 'attendance_only',
      ratingExam: false,
      groupSubject: false,
      languageRule: true,
      demanding: false,
      daily: null,
    });

    async function newSubject(): Promise<string> {
      count += 1;
      const created = await t.post('/api/setup/subjects', t.north, subjectBody([8, 9]));
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      return (created.body as { id: string }).id;
    }

    it('the subject edit waits for a teaching save with the grade it removes, then is refused', async () => {
      const subject = await newSubject();
      const teacher = await create();
      const held = await holdOpen([t.north], async (transaction) => {
        await transaction
          .selectFrom('subjects')
          .select('id')
          .where('id', '=', subject)
          .forShare()
          .execute();
        await transaction
          .insertInto('staff_languages')
          .values({ staff_id: teacher.id, language: 'uz' })
          .execute();
        await transaction
          .insertInto('staff_subjects')
          .values({ staff_id: teacher.id, subject_id: subject, grades: [9] })
          .execute();
      });
      const answer = put(`/api/setup/subjects/${subject}`, t.north, subjectBody([8])).then(
        (response) => response,
      );
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      held.release();
      await held.done;
      refusedWith(await answer, 409, 'subject_has_teachers');
    });

    it('the teaching save waits for a subject edit that removes its grade, then is refused', async () => {
      const subject = await newSubject();
      const teacher = await create();
      const held = await holdOpen([t.north], async (transaction) => {
        await transaction
          .selectFrom('subjects')
          .select('id')
          .where('id', '=', subject)
          .forUpdate()
          .execute();
        await transaction
          .updateTable('subjects')
          .set({ grades: [8] })
          .where('id', '=', subject)
          .execute();
      });
      const answer = put(`/api/people/staff/${teacher.id}/teaching`, t.north, {
        subjects: [{ subjectId: subject, grades: [9] }],
        languages: ['uz'],
      }).then((response) => response);
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      held.release();
      await held.done;
      refusedWith(await answer, 409, 'grade_not_in_subject');
    });

    // Must-fix 1 of the spec review: the subject edit does not count people
    // who left; their re-hire checks the subjects as they now are.
    it('refuses to re-hire a teacher whose subject lost the grade while the teacher had left', async () => {
      const subject = await newSubject();
      const teacher = await create();
      expect(
        (
          await put(`/api/people/staff/${teacher.id}/teaching`, t.north, {
            subjects: [{ subjectId: subject, grades: [9] }],
            languages: ['uz'],
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await t.post(`/api/people/staff/${teacher.id}/status`, t.north, {
            status: 'left',
            from: '2026-10-10',
          })
        ).status,
      ).toBe(200);
      expect((await put(`/api/setup/subjects/${subject}`, t.north, subjectBody([8]))).status).toBe(
        200,
      );
      const before = await snapshot();
      refusedWith(
        await t.post(`/api/people/staff/${teacher.id}/status`, t.north, {
          status: 'active',
          from: '2026-10-12',
        }),
        409,
        'grade_not_in_subject',
      );
      expect(await snapshot()).toEqual(before);
    });

    // Code round 1 of the review of pull request #53. Finding 1: a re-hire
    // checks the person's divisions and departments as they now are.
    const status = (id: string, change: { status: string; from: string }) =>
      t.post(`/api/people/staff/${id}/status`, t.north, change).then((answer) => answer);

    async function leaverIn(division: string, department: string | null) {
      const person = await create({
        divisions: [{ divisionId: division, departmentId: department, main: true }],
      });
      expect((await status(person.id, { status: 'left', from: '2026-10-10' })).status).toBe(200);
      return person;
    }

    it('refuses to re-hire a person whose department was archived while they had left', async () => {
      const { division, department } = await newDivision();
      const person = await leaverIn(division, department);
      expect((await archive(`/api/setup/departments/${department}/archive`)).status).toBe(200);
      const before = await snapshot();
      refusedWith(
        await status(person.id, { status: 'active', from: '2026-10-12' }),
        409,
        'department_archived',
      );
      expect(await snapshot()).toEqual(before);
    });

    it('refuses to re-hire a person whose division was archived while they had left', async () => {
      const { division } = await newDivision();
      const person = await leaverIn(division, null);
      expect((await archive(`/api/setup/divisions/${division}/archive`)).status).toBe(200);
      const before = await snapshot();
      refusedWith(
        await status(person.id, { status: 'active', from: '2026-10-12' }),
        409,
        'division_archived',
      );
      expect(await snapshot()).toEqual(before);
    });

    it('the re-hire waits for a division archive at the same moment, then is refused', async () => {
      const { division } = await newDivision();
      const person = await leaverIn(division, null);
      const held = await holdOpen([], async (transaction) => {
        await transaction
          .selectFrom('divisions')
          .select('id')
          .where('id', '=', division)
          .forUpdate()
          .execute();
        await transaction
          .updateTable('divisions')
          .set({ archived_at: new Date('2026-10-10T23:55:00+05:00') })
          .where('id', '=', division)
          .execute();
      });
      const answer = status(person.id, { status: 'active', from: '2026-10-12' });
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      held.release();
      await held.done;
      refusedWith(await answer, 409, 'division_archived');
    });

    it('the division archive waits for a re-hire planned at the same moment, then is refused', async () => {
      const { division } = await newDivision();
      const person = await leaverIn(division, null);
      const held = await holdOpen([t.north], async (transaction) => {
        await transaction
          .selectFrom('divisions')
          .select('id')
          .where('id', '=', division)
          .forShare()
          .execute();
        await transaction
          .updateTable('staff_statuses')
          .set({ valid_until: '2026-10-12' })
          .where('staff_id', '=', person.id)
          .where('status', '=', 'left')
          .execute();
        await transaction
          .insertInto('staff_statuses')
          .values({ staff_id: person.id, status: 'active', valid_from: '2026-10-12' })
          .execute();
      });
      const answer = archive(`/api/setup/divisions/${division}/archive`);
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      held.release();
      await held.done;
      refusedWith(await answer, 409, 'archive_refused');
    });

    // Finding 2: a re-hire planned after today counts as in for the checks
    // made before its date.
    it('refuses to archive a division or a department of a leaver whose re-hire is planned', async () => {
      const { division, department } = await newDivision();
      const person = await leaverIn(division, department);
      expect((await status(person.id, { status: 'active', from: '2026-10-12' })).status).toBe(200);
      refusedWith(
        await archive(`/api/setup/departments/${department}/archive`),
        409,
        'department_has_staff',
      );
      refusedWith(
        await archive(`/api/setup/divisions/${division}/archive`),
        409,
        'archive_refused',
      );
    });

    it('refuses a subject edit that removes the grade of a leaver whose re-hire is planned', async () => {
      const subject = await newSubject();
      const teacher = await create();
      expect(
        (
          await put(`/api/people/staff/${teacher.id}/teaching`, t.north, {
            subjects: [{ subjectId: subject, grades: [9] }],
            languages: ['uz'],
          })
        ).status,
      ).toBe(200);
      expect((await status(teacher.id, { status: 'left', from: '2026-10-10' })).status).toBe(200);
      expect((await status(teacher.id, { status: 'active', from: '2026-10-12' })).status).toBe(200);
      refusedWith(
        await put(`/api/setup/subjects/${subject}`, t.north, subjectBody([8])),
        409,
        'subject_has_teachers',
      );
    });

    // Finding 3: a leaver whose main branch is another branch is not counted
    // by the branch side of the subject refusal.
    it('lets a subject edit pass a leaver of the branch whose main branch is another', async () => {
      const subject = await newSubject();
      const teacher = await create();
      expect(
        (
          await put(`/api/people/staff/${teacher.id}/teaching`, t.north, {
            subjects: [{ subjectId: subject, grades: [9] }],
            languages: ['uz'],
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await put(`/api/people/staff/${teacher.id}/branches`, t.north, {
            mainBranchId: t.south,
            furtherBranchIds: [t.north],
          })
        ).status,
      ).toBe(200);
      expect((await status(teacher.id, { status: 'left', from: '2026-10-10' })).status).toBe(200);
      const response = await put(`/api/setup/subjects/${subject}`, t.north, subjectBody([8]));
      expect(response.status, JSON.stringify(response.body)).toBe(200);
    });
  });

  describe('more of the roles of a leaver (correction 4)', () => {
    async function linkedWithRole(validUntil: Date | null) {
      count += 1;
      const browser = await t.kit.fullSession('Jahongir', `Sobirov${lettersOf(count)}`);
      const created = await create();
      await t.database.migrator
        .updateTable('staff')
        .set({ account_id: browser.account.id })
        .where('id', '=', created.id)
        .execute();
      const role = await t.database.migrator
        .insertInto('assignments')
        .values({
          account_id: browser.account.id,
          role: 'teacher',
          branch_id: t.north,
          valid_from: new Date('2026-09-01T00:00:00+05:00'),
          valid_until: validUntil,
          created_at: new Date('2026-09-01T00:00:00+05:00'),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const endOf = async () =>
        (
          await t.database.migrator
            .selectFrom('assignments')
            .select('valid_until')
            .where('id', '=', role.id)
            .executeTakeFirstOrThrow()
        ).valid_until?.toISOString() ?? null;
      return { created, role, endOf };
    }

    it('keeps the end of a role that already ends before the date of left', async () => {
      const early = new Date('2026-10-15T00:00:00+05:00');
      const { created, endOf } = await linkedWithRole(early);
      expect(
        (
          await t.post(`/api/people/staff/${created.id}/status`, t.north, {
            status: 'left',
            from: '2026-10-20',
          })
        ).status,
      ).toBe(200);
      expect(await endOf()).toBe(early.toISOString());
    });

    it('does not put back an end that was changed after left wrote it', async () => {
      const { created, role, endOf } = await linkedWithRole(null);
      expect(
        (
          await t.post(`/api/people/staff/${created.id}/status`, t.north, {
            status: 'left',
            from: '2026-10-20',
          })
        ).status,
      ).toBe(200);
      const changed = new Date('2026-10-18T00:00:00+05:00');
      await t.database.migrator
        .updateTable('assignments')
        .set({ valid_until: changed })
        .where('id', '=', role.id)
        .execute();
      expect(
        (
          await t.post(`/api/people/staff/${created.id}/status`, t.north, {
            status: 'active',
            from: '2026-10-12',
          })
        ).status,
      ).toBe(200);
      expect(await endOf()).toBe(changed.toISOString());
    });
  });

  // Correction 9: the duplicate warning compares the stored form of a name.
  it('warns about a name typed with another apostrophe', async () => {
    const stored = await create({
      firstName: 'Oʻtkir',
      lastName: 'Gʻaniyev',
      birthDate: '1983-08-08',
    });
    const answer = await t.post('/api/people/staff/check', t.north, {
      firstName: 'O’tkir',
      lastName: "G'aniyev",
      birthDate: '1983-08-08',
      phone: '+998 99 000 00 00',
      staffRecordId: null,
    });
    expect(
      staffCheckResultSchema.parse(answer.body).sameNameAndBirth.map((match) => match.id),
    ).toEqual([stored.id]);
  });
  // 04, Teacher and staff record, Personal (spec change of 13 October 2026,
  // item A2; task 2.7c-3, decision 5): the category is the person's current
  // roles in the branch of the request, of every role, for every reader; a
  // role whose assignment has no branch counts in each branch.
  describe('the category', () => {
    async function person() {
      count += 1;
      const browser = await t.kit.fullSession('Rustam', `Nazarov${lettersOf(count)}`);
      const created = await create();
      await t.database.migrator
        .updateTable('staff')
        .set({ account_id: browser.account.id })
        .where('id', '=', created.id)
        .execute();
      expect(
        (
          await put(`/api/people/staff/${created.id}/branches`, t.north, {
            mainBranchId: t.north,
            furtherBranchIds: [t.south],
          })
        ).status,
      ).toBe(200);
      return { accountId: browser.account.id, id: created.id };
    }

    const give = (
      accountId: string,
      role: Role,
      branchId: string | null,
      from = '2026-09-01T00:00:00+05:00',
      until: string | null = null,
    ) =>
      t.database.migrator
        .insertInto('assignments')
        .values({
          account_id: accountId,
          role,
          branch_id: branchId,
          valid_from: new Date(from),
          valid_until: until === null ? null : new Date(until),
          created_at: new Date('2026-09-01T00:00:00+05:00'),
        })
        .execute();

    const listed = async (id: string, branch: string, cookie = t.admin) => {
      const response = await t.get('/api/people/staff', branch, cookie);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return staffListSchema.parse(response.body).staff.find((row) => row.id === id)?.categories;
    };

    it('shows every role held in the branch, in the order of 04, whoever reads', async () => {
      const { accountId, id } = await person();
      // Given in the opposite order of 04, so the order of the ids is not the answer.
      const hold = (role: Role, branchId?: string) =>
        t.kit.giveRole(accountId, { role, ...(branchId === undefined ? {} : { branchId }) });
      await hold('teacher', t.north);
      await hold('head_tutor', t.south);
      await hold('senior_head_teacher');
      await hold('principal', t.north);
      await hold('super_admin');
      // Not current: one that ended, and one that begins later.
      await give(
        accountId,
        'tutor',
        t.north,
        '2026-09-01T00:00:00+05:00',
        '2026-10-01T00:00:00+05:00',
      );
      await t.kit.giveRole(accountId, {
        role: 'head_teacher',
        branchId: t.north,
        validFrom: new Date('2026-10-20T00:00:00+05:00'),
      });
      const north = ['super_admin', 'principal', 'senior_head_teacher', 'teacher'];
      const south = ['super_admin', 'head_tutor', 'senior_head_teacher'];
      expect(await listed(id, t.north)).toEqual(north);
      expect(await listed(id, t.south)).toEqual(south);
      expect(await listed(id, t.north, t.principal)).toEqual(north);
      expect(await listed(id, t.north, t.vicePrincipal)).toEqual(north);
      expect((await detail(id, t.north)).categories).toEqual(north);
      expect((await detail(id, t.south)).categories).toEqual(south);
    });

    it('counts a Principal of one branch in that branch only', async () => {
      const { accountId, id } = await person();
      await t.kit.giveRole(accountId, { role: 'principal', branchId: t.south });
      expect(await listed(id, t.north)).toEqual([]);
      expect(await listed(id, t.south)).toEqual(['principal']);
    });

    it('is empty for a record with no account', async () => {
      const created = await create();
      expect(await listed(created.id, t.north)).toEqual([]);
    });
  });
});
