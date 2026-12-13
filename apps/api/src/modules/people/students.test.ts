import { givenUid } from '../../testing/uids.js';
import {
  apiErrorSchema,
  auditPageSchema,
  studentCheckResultSchema,
  studentDetailSchema,
  studentIdentitySchema,
  studentListSchema,
  studentNameKey,
  type StudentDetail,
} from '@sodiq/shared';
import { sql } from 'kysely';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { linkRelative, relativesInput } from '../../testing/relatives-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';

const MOMENT = new Date('2026-10-10T23:55:00+05:00');

// All names are invented. docs/spec/04-people.md, Student record, UID sets;
// docs/spec/edge-cases/students-classes-groups.md; docs/spec/edge-cases/
// people-roles-accounts.md (Personal data and the audit log); the plan
// approved on pull request #67 with its corrections. The clock stands at
// 23:55 on 10 October 2026 in Tashkent; north has the years 2026–2027 and
// 2027–2028, south the year 2026–2027, all planned (a year of any status
// gives the set, correction 2).
describe('student records', () => {
  let t: DayTemplatesKit;
  let spiritual: string;
  let headTutor: string;
  let tutor: string;
  let headTeacher: string;
  let seniorHeadTeacher: string;
  let principalAssignment: string;
  let count = 0;

  /** A new student's body with a UID, a contract and a name of its own. */
  function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    count += 1;
    return {
      firstName: 'Oʻtkir',
      lastName: `Saidov${'a'.repeat(count % 7)}`,
      paternalName: 'Anvarovich',
      sex: 'male',
      birthDate: `2014-03-${String((count % 28) + 1).padStart(2, '0')}`,
      grade: 7,
      startsOn: '2026-09-02',
      documentType: 'birth_certificate',
      documentNumber: `I-TN${String(1000000 + count)}`,
      jshshir: String(31403140000000 + count),
      phone: `+99890${String(2000000 + count)}`,
      email: `student${String(count)}@example.com`,
      address: 'Navoiy koʻchasi 5',
      region: 'tashkent_city',
      previousSchool: '12-maktab',
      diagnosticScore: 74,
      scholarship: { type: 'merit', coverage: 'partial', amount: 1500000 },
      consentSignedOn: '2026-08-20',
      contract: { number: `SQ-2026/${String(count)}`, signedOn: '2026-08-20' },
      relatives: relativesInput(),
      ...overrides,
    };
  }

  /** What an edit sends: the record of the answer of a Super Admin. */
  const editBody = (student: StudentDetail, overrides: Record<string, unknown> = {}) => {
    if (student.identity === null || student.contact === null || student.financial === null) {
      throw new Error('An edit body is made from the answer of a reader of every group.');
    }
    const contract = student.financial.contracts[0];
    if (contract === undefined) {
      throw new Error('A student has a contract.');
    }
    return {
      firstName: student.firstName,
      lastName: student.lastName,
      paternalName: student.paternalName ?? '',
      sex: student.sex,
      birthDate: student.identity.birthDate,
      grade: student.grade,
      documentType: student.identity.documentType,
      documentNumber: student.identity.documentNumber ?? '',
      jshshir: student.identity.jshshir ?? '',
      phone: student.contact.phone ?? '',
      email: student.contact.email ?? '',
      address: student.identity.address ?? '',
      region: student.identity.region,
      previousSchool: student.financial.previousSchool ?? '',
      diagnosticScore: student.diagnosticScore,
      scholarship: student.financial.scholarship,
      consentSignedOn: student.financial.consentSignedOn,
      // The row of "no contract" has no date (0182).
      contract:
        contract.signedOn === null
          ? null
          : { number: contract.number, signedOn: contract.signedOn },
      ...overrides,
    };
  };

  /** The UID correction of a student by the Super Admin (`edge`, the UID rows). */
  const correct = (id: string, uid: string, branch = '', reason = 'Typed wrongly at enrolment.') =>
    t.put(`/api/people/students/${id}/uid`, branch || t.north, { uid, reason });

  /**
   * A new student in a class of the grade with a contract: the system gives its UID (task
   * 11.10). With `uid` among the overrides, that UID is then typed by a correction, the only
   * way a UID is typed (`04`, UID sets).
   */
  async function create(
    overrides: Record<string, unknown> = {},
    branch = '',
    cookie?: string,
  ): Promise<StudentDetail> {
    const { uid, ...rest } = overrides;
    const response = await t.postStudent(branch || t.north, body(rest), cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const created = studentDetailSchema.parse(response.body);
    if (typeof uid !== 'string') {
      return created;
    }
    const typed = await correct(created.id, uid, branch);
    expect(typed.status, JSON.stringify(typed.body)).toBe(200);
    return studentDetailSchema.parse(typed.body);
  }

  const detail = async (id: string, cookie = t.admin, branch = '') => {
    const response = await t.get(`/api/people/students/${id}`, branch || t.north, cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return studentDetailSchema.parse(response.body);
  };

  const refusedWith = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response)).toBe(code);
  };

  const detailsOf = (response: Response) => apiErrorSchema.parse(response.body).error.details ?? [];

  /** Every row of the student tables and the audit count: what a refused change leaves as it was. */
  async function snapshot(): Promise<Record<string, unknown>> {
    const rows: Record<string, unknown> = { audit: await t.auditCount() };
    for (const table of [
      'students',
      'student_uids',
      'student_contracts',
      'student_statuses',
      'student_accounts',
    ] as const) {
      rows[table] = await sql`select * from ${sql.table(table)} as r order by r::text`.execute(
        t.database.migrator,
      );
    }
    return rows;
  }

  /** How many connections to the test database wait for a lock right now. */
  async function waitingForALock(): Promise<number> {
    const found = await sql<{ waiting: number }>`
      select count(distinct l.pid)::int as waiting
      from pg_locks l join pg_stat_activity a on a.pid = l.pid
      where a.datname = current_database() and not l.granted
    `.execute(t.database.migrator);
    return found.rows[0]?.waiting ?? 0;
  }

  async function signedIn(first: string, last: string, role: string, branchId: string | null) {
    const browser = await t.kit.fullSession(first, last);
    await t.kit.giveRole(browser.account.id, {
      role: role as never,
      ...(branchId === null ? {} : { branchId }),
    });
    return browser.cookie;
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    for (const [branch, start, end] of [
      [t.north, '2026-09-01', '2027-05-31'],
      [t.north, '2027-09-01', '2028-05-31'],
      [t.south, '2026-09-01', '2027-05-31'],
    ] as const) {
      // A year is written with its four quarters, undated (db/migrations/0016).
      await t.database.migrator.transaction().execute(async (transaction) => {
        const year = await transaction
          .insertInto('academic_years')
          .values({ branch_id: branch, start_date: start, end_date: end })
          .returning('id')
          .executeTakeFirstOrThrow();
        for (const number of [1, 2, 3, 4]) {
          await transaction
            .insertInto('quarters')
            .values({ branch_id: branch, academic_year_id: year.id, number })
            .execute();
        }
      });
    }
    spiritual = await signedIn('Gulnora', 'Tosheva', 'spiritual_vice_principal', t.north);
    headTutor = await signedIn('Malika', 'Yusupova', 'head_tutor', t.north);
    tutor = await signedIn('Sardor', 'Rahimov', 'tutor', t.north);
    headTeacher = await signedIn('Feruza', 'Nazarova', 'head_teacher', t.north);
    seniorHeadTeacher = await signedIn('Nodir', 'Usmonov', 'senior_head_teacher', null);
    principalAssignment = (
      await t.database.migrator
        .selectFrom('assignments')
        .select('id')
        .where('role', '=', 'principal')
        .executeTakeFirstOrThrow()
    ).id;
  });

  afterAll(async () => {
    await t.close();
  });

  describe('create', () => {
    it('writes the record, the UID given by the system, contract, first status and switched-off account', async () => {
      const input = body();
      const response = await t.postStudent(t.north, input, t.vicePrincipal);
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      const student = studentDetailSchema.parse(response.body);
      // Task 11.10: a class (the kit names one) and a contract with its number and date: the next
      // number of the set of grade 7 (`04`, UID sets).
      expect(student.uid).toMatch(/^2607[0-9]{3}$/);
      expect(student).toMatchObject({
        uidWaiting: null,
        firstName: 'Oʻtkir',
        grade: 7,
        startsOn: '2026-09-02',
        status: 'active',
        statuses: [
          { status: 'active', from: '2026-09-02', until: null, cause: 'start', reason: null },
        ],
        canEdit: true,
      });
      const uid = await t.database.migrator
        .selectFrom('student_uids')
        .selectAll()
        .where('student_id', '=', student.id)
        .execute();
      expect(uid).toEqual([
        {
          uid: student.uid,
          student_id: student.id,
          branch_id: t.north,
          held_from: MOMENT,
          released_at: null,
          uid_key: student.uid,
        },
      ]);
      const account = await t.database.migrator
        .selectFrom('student_accounts')
        .selectAll()
        .where('student_id', '=', student.id)
        .executeTakeFirstOrThrow();
      expect(account).toMatchObject({ created_at: MOMENT, switched_on_at: null });
      const stored = await t.database.migrator
        .selectFrom('students')
        .select(['name_key', 'created_by'])
        .where('id', '=', student.id)
        .executeTakeFirstOrThrow();
      expect(stored.name_key).toBe(studentNameKey(student.lastName, 'Otkir'));
      const [entry] = await t.entries('student.create', student.id);
      expect(entry).toMatchObject({
        branch_id: t.north,
        assignment_id: t.viceAssignment,
        request_id: response.headers['x-request-id'],
      });
      expect((entry?.new_value as Record<string, unknown>).uid).toBeUndefined();
      const [given] = await t.entries('student.uid_given', student.id);
      expect(given).toMatchObject({
        branch_id: t.north,
        assignment_id: t.viceAssignment,
        old_value: { uid: null },
        new_value: { uid: student.uid, grade: 7 },
      });
    });

    it('stores a student with only the required fields', async () => {
      const student = await create({
        paternalName: '',
        documentType: null,
        documentNumber: '',
        jshshir: '',
        phone: '',
        email: '',
        address: '',
        region: null,
        previousSchool: '',
        diagnosticScore: null,
        scholarship: { type: 'none', coverage: null, amount: null },
        consentSignedOn: null,
      });
      const read = await detail(student.id);
      expect(read.identity).toMatchObject({ documentType: null, jshshir: null, address: null });
      expect(read.financial?.scholarship).toEqual({ type: 'none', coverage: null, amount: null });
    });

    // Task 9.4d: grade 0 to 11 (05, Class: "Grade (0–11)"; answer 17).
    it('stores a student of grade 0 and refuses grades -1 and 12 with nothing written', async () => {
      const student = await create({ grade: 0 });
      const read = await detail(student.id);
      expect(read.grade).toBe(0);
      // Placed through the route in a class of grade 0 (the kit names one of the grade).
      expect(read.class?.grade).toBe(0);
      const zeroClass = read.class?.id;
      const before = await snapshot();
      for (const grade of [-1, 12]) {
        // The schema refuses the grade before the class is read: a class of grade 0 is named.
        refusedWith(
          await t.post('/api/people/students', t.north, body({ grade, classId: zeroClass })),
          400,
          'validation_failed',
        );
      }
      expect(await snapshot()).toEqual(before);
    });

    it('shows a student whose start date is after today as active (edge: enrolled in August)', async () => {
      const student = await create({ startsOn: '2026-11-02' });
      expect(student.status).toBe('active');
      const list = studentListSchema.parse((await t.get('/api/people/students', t.north)).body);
      expect(list.students.find((row) => row.id === student.id)?.status).toBe('active');
    });
  });

  describe('a UID typed in a correction, in any form (04, UID sets; tasks 9.4c and 11.10)', () => {
    /** A UID with letters of its own: "SI" and a number no other test uses. */
    const letters = () => `SI${String(5600000 + count)}`;

    it('takes no UID on the create: a typed one is refused with nothing written', async () => {
      const before = await snapshot();
      refusedWith(
        await t.postStudent(t.north, body({ uid: letters() })),
        400,
        'validation_failed',
      );
      expect(await snapshot()).toEqual(before);
    });

    it('saves "SI2607001"-like and "A15" UIDs as typed', async () => {
      const uid = letters();
      const student = await create({ uid });
      expect(student.uid).toBe(uid);
      expect((await create({ uid: 'A15' })).uid).toBe('A15');
      const stored = await t.database.migrator
        .selectFrom('student_uids')
        .select('uid')
        .where('student_id', '=', student.id)
        .where('uid', '=', uid)
        .execute();
      expect(stored).toEqual([{ uid }]);
    });

    it('saves a UID without its spaces and invisible characters, never a 500 (decision 4)', async () => {
      const uid = letters();
      const typed = ` ${uid.slice(0, 2)} ${uid.slice(2, 4)}\u0085${uid.slice(4)}﻿ `;
      expect((await create({ uid: typed })).uid).toBe(uid);
    });

    it('refuses an empty UID and one longer than 20 characters', async () => {
      const student = await create();
      const before = await snapshot();
      for (const uid of ['', '  ', 'A'.repeat(21)]) {
        refusedWith(await correct(student.id, uid), 400, 'validation_failed');
      }
      expect(await snapshot()).toEqual(before);
      expect((await create({ uid: `B${String(count)}`.padEnd(20, 'Z') })).uid).toHaveLength(20);
    });

    it('refuses "si 2607001" while "SI2607001" is held here, naming the holder', async () => {
      const uid = letters();
      const holder = await create({ uid });
      const student = await create();
      const before = await snapshot();
      const typed = `${uid.slice(0, 2).toLowerCase()} ${uid.slice(2)}`;
      const response = await correct(student.id, typed);
      refusedWith(response, 409, 'student_value_taken');
      expect(detailsOf(response)).toEqual([
        expect.objectContaining({ path: 'uid', code: 'already_exists', recordId: holder.id }),
      ]);
      expect(await snapshot()).toEqual(before);
    });

    it('refuses it in another case when another branch holds it, naming nobody', async () => {
      const held = await create({ uid: letters() }, t.south);
      const student = await create();
      const before = await snapshot();
      const response = await correct(student.id, givenUid(held.uid).toLowerCase());
      refusedWith(response, 409, 'student_value_taken');
      expect(detailsOf(response)).toEqual([
        { path: 'uid', code: 'held_elsewhere', message: 'A student of another branch holds it.' },
      ]);
      expect(await snapshot()).toEqual(before);
    });

    it('refuses it in another case when an archived student holds it', async () => {
      const uid = letters();
      const holder = await create({ uid });
      // The student left (the leaving route, task 2.4b-1).
      const left = await t.post(`/api/people/students/${holder.id}/leaving`, t.north, {
        lastDay: '2026-10-05',
        reason: 'The family moved to another city.',
        version: holder.version,
      });
      expect(left.status, JSON.stringify(left.body)).toBe(200);
      expect((await detail(holder.id)).status).toBe('inactive');
      const student = await create();
      const response = await correct(student.id, uid.toLowerCase());
      refusedWith(response, 409, 'student_value_taken');
      expect(detailsOf(response)[0]).toMatchObject({
        path: 'uid',
        code: 'already_exists',
        recordId: holder.id,
      });
    });

    it('refuses it in another case when it was corrected away', async () => {
      const uid = letters();
      const holder = await create({ uid });
      expect((await correct(holder.id, letters())).status).toBe(200);
      const student = await create({}, t.south);
      const response = await correct(student.id, ` ${uid.toLowerCase()}`, t.south);
      refusedWith(response, 409, 'student_value_taken');
      expect(detailsOf(response)[0]).toMatchObject({ path: 'uid', code: 'held_elsewhere' });
    });

    it('takes a UID outside the set of the grade: no route warns of a set', async () => {
      // Docs/spec-changes.md, 26 October 2026: the set warning is gone; a correction is typed
      // in any form (04, UID sets, Correction).
      const student = await create({ uid: '2606901', grade: 7 });
      expect(student.uid).toBe('2606901');
      expect((await correct(student.id, '2308901')).status).toBe(200);
      // Its confirmation is no longer a field: the strict schema refuses it.
      refusedWith(
        await t.postStudent(t.north, { ...body(), confirmUidSet: true }),
        400,
        'validation_failed',
      );
      refusedWith(
        await t.put(`/api/people/students/${student.id}/uid`, t.north, {
          uid: '2308902',
          reason: 'Typo.',
          confirmUidSet: false,
        }),
        400,
        'validation_failed',
      );
    });

    it('refuses a start date in no year of the branch and before none (decision 2)', async () => {
      refusedWith(
        await t.postStudent(t.south, body({ startsOn: '2027-07-01' })),
        409,
        'no_academic_year',
      );
    });
  });

  describe('values taken across the school', () => {
    it('refuses a UID of this branch and names its holder', async () => {
      const holder = await create();
      const student = await create();
      const before = await snapshot();
      const response = await correct(student.id, givenUid(holder.uid));
      refusedWith(response, 409, 'student_value_taken');
      expect(detailsOf(response)).toEqual([
        expect.objectContaining({ path: 'uid', code: 'already_exists', recordId: holder.id }),
      ]);
      expect(await snapshot()).toEqual(before);
    });

    it.each([
      ['jshshir', (holder: Record<string, unknown>) => ({ jshshir: holder.jshshir })],
      [
        'documentNumber',
        (holder: Record<string, unknown>) => ({
          documentType: 'passport',
          documentNumber: holder.documentNumber,
        }),
      ],
    ])('refuses a %s held in another branch without naming the holder', async (path, of) => {
      const held = body();
      expect((await t.postStudent(t.south, held)).status).toBe(201);
      const before = await snapshot();
      const response = await t.postStudent(t.north, body(of(held)));
      refusedWith(response, 409, 'student_value_taken');
      const details = detailsOf(response);
      expect(details).toEqual([
        { path, code: 'held_elsewhere', message: 'A student of another branch holds it.' },
      ]);
      expect(JSON.stringify(response.body)).not.toContain(String(held.lastName));
      expect(await snapshot()).toEqual(before);
    });

    it('refuses a JSHSHIR or document of this branch with the holder', async () => {
      const held = body();
      const holder = studentDetailSchema.parse((await t.postStudent(t.north, held)).body);
      for (const [path, overrides] of [
        ['jshshir', { jshshir: held.jshshir }],
        ['documentNumber', { documentNumber: held.documentNumber }],
      ] as const) {
        const response = await t.postStudent(t.north, body(overrides));
        refusedWith(response, 409, 'student_value_taken');
        expect(detailsOf(response), path).toEqual([
          expect.objectContaining({ path, recordId: holder.id }),
        ]);
      }
    });
  });

  describe('at the same moment (edge: "the second is refused")', () => {
    /** Runs `work` in a transaction of the application that stays open until released. */
    async function holdOpen(branch: string, work: (transaction: Transaction) => Promise<void>) {
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let ready: () => void = () => undefined;
      const isReady = new Promise<void>((resolve) => {
        ready = resolve;
      });
      const done = t.app.get(Transactions).run([branch], async (transaction) => {
        await work(transaction);
        ready();
        await released;
      });
      await Promise.race([isReady, done]);
      return { release, done };
    }

    /**
     * The writes of a student that holds a UID (one who held it before the platform, or a
     * correction), with the values given.
     */
    async function writeStudent(
      transaction: Transaction,
      branch: string,
      values: { uid: string; jshshir?: string; contract?: string },
    ): Promise<void> {
      const found = await sql<{ id: string }>`select uuidv7() as id`.execute(transaction);
      const id = found.rows[0]?.id ?? '';
      const admin = await transaction
        .selectFrom('accounts')
        .select('id')
        .orderBy('id')
        .executeTakeFirstOrThrow();
      await transaction
        .insertInto('students')
        .values({
          id,
          branch_id: branch,
          uid: values.uid,
          first_name: 'Ziyoda',
          last_name: 'Holmatova',
          name_key: studentNameKey('Holmatova', 'Ziyoda'),
          sex: 'female',
          birth_date: '2013-05-05',
          grade: 7,
          starts_on: '2026-09-02',
          jshshir: values.jshshir ?? null,
          created_by: admin.id,
        })
        .execute();
      await transaction
        .insertInto('student_uids')
        .values({ uid: values.uid, student_id: id, branch_id: branch, held_from: MOMENT })
        .execute();
      await transaction
        .insertInto('student_contracts')
        .values({
          student_id: id,
          branch_id: branch,
          number: values.contract ?? `RACE-${values.uid}`,
          signed_on: '2026-08-20',
        })
        .execute();
      await linkRelative(transaction, id, branch, MOMENT);
    }

    it('answers 409 to the save that waited for another with the same jshshir', async () => {
      const input = body();
      const held = await holdOpen(t.south, (transaction) =>
        writeStudent(transaction, t.south, {
          uid: String(2600000 + count + 500),
          jshshir: String(input.jshshir),
        }),
      );
      const save = t.postStudent(t.north, input).then((response) => response);
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      held.release();
      await held.done;
      const response = await save;
      refusedWith(response, 409, 'student_value_taken');
      expect(detailsOf(response)[0]?.path).toBe('jshshir');
    });

    it('answers 409 to a UID correction that waited for another correction to the same UID', async () => {
      const other = await create({}, t.south);
      const student = await create();
      // Task 9.4c: the two corrections spell the UID differently.
      const uid = `si${String(5800000 + count)}`;
      // What the correction does, in its order: the current UID, then its reservation.
      const held = await holdOpen(t.south, async (transaction) => {
        await transaction.updateTable('students').set({ uid }).where('id', '=', other.id).execute();
        await transaction
          .insertInto('student_uids')
          .values({ uid, student_id: other.id, branch_id: t.south, held_from: MOMENT })
          .execute();
      });
      const correction = correct(student.id, uid.toUpperCase()).then((response) => response);
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      held.release();
      await held.done;
      const response = await correction;
      refusedWith(response, 409, 'student_value_taken');
      expect(detailsOf(response)[0]).toMatchObject({ path: 'uid', code: 'held_elsewhere' });
      expect((await detail(student.id)).uid).toBe(student.uid);
    });

    it('answers 409 to a UID correction that waited for a save of the same UID', async () => {
      const student = await create();
      // Task 9.4c: the save and the correction spell the UID differently.
      const uid = `si${String(5900000 + count)}`;
      const held = await holdOpen(t.south, (transaction) =>
        writeStudent(transaction, t.south, { uid }),
      );
      const correction = correct(student.id, uid.toUpperCase()).then((response) => response);
      await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBe(1);
      held.release();
      await held.done;
      const response = await correction;
      refusedWith(response, 409, 'student_value_taken');
      expect(detailsOf(response)[0]).toMatchObject({ path: 'uid', code: 'held_elsewhere' });
      expect((await detail(student.id)).uid).toBe(student.uid);
    });
  });

  describe('the duplicate warning (edge: a matching name and date of birth)', () => {
    it('answers 404 for a record of another branch or an unknown one in the body', async () => {
      const south = studentDetailSchema.parse((await t.postStudent(t.south, body())).body);
      for (const studentId of [south.id, UNKNOWN]) {
        refusedWith(
          await t.post('/api/people/students/check', t.north, {
            firstName: 'Ali',
            lastName: 'Valiyev',
            birthDate: '2014-01-01',
            studentId,
          }),
          404,
          'not_found',
        );
      }
    });

    it('finds a look-alike spelling here and says only whether one exists elsewhere', async () => {
      const here = await create({
        firstName: 'Ўткир',
        lastName: 'Раҳимов',
        birthDate: '2014-06-06',
      });
      expect(
        (
          await t.postStudent(
            t.south,
            body({ firstName: 'Otkir', lastName: 'Rahimov', birthDate: '2014-06-07' }),
          )
        ).status,
      ).toBe(201);
      const check = async (birthDate: string, studentId: string | null = null) =>
        studentCheckResultSchema.parse(
          (
            await t.post('/api/people/students/check', t.north, {
              firstName: "O'tkir",
              lastName: 'Rahimov',
              birthDate,
              studentId,
            })
          ).body,
        );
      expect(await check('2014-06-06')).toEqual({
        sameNameAndBirth: [
          {
            id: here.id,
            uid: here.uid,
            firstName: 'Ўткир',
            lastName: 'Раҳимов',
            status: 'active',
          },
        ],
        elsewhere: false,
      });
      expect(await check('2014-06-07')).toEqual({ sameNameAndBirth: [], elsewhere: true });
      expect(await check('2014-06-06', here.id)).toEqual({
        sameNameAndBirth: [],
        elsewhere: false,
      });
    });

    it('lets twins pass: the same surname and birth date with another first name', async () => {
      await create({ firstName: 'Hasan', lastName: 'Egizakov', birthDate: '2015-01-01' });
      const result = studentCheckResultSchema.parse(
        (
          await t.post('/api/people/students/check', t.north, {
            firstName: 'Husan',
            lastName: 'Egizakov',
            birthDate: '2015-01-01',
            studentId: null,
          })
        ).body,
      );
      expect(result.sameNameAndBirth).toEqual([]);
      await create({ firstName: 'Husan', lastName: 'Egizakov', birthDate: '2015-01-01' });
    });

    // Owner, 7 November 2026 (edge/students-classes-groups): with no date of birth on either
    // side, the same name alone gives the warning, here and in another branch.
    it('warns on the same name alone when either record has no date of birth', async () => {
      const here = await create({ firstName: 'Nodira', lastName: 'Sanasizova', birthDate: null });
      await create({ firstName: 'Laziz', lastName: 'Sanasizov', birthDate: '2013-05-05' });
      expect(
        (
          await t.postStudent(
            t.south,
            body({ firstName: 'Laziz', lastName: 'Sanasizov', birthDate: null }),
          )
        ).status,
      ).toBe(201);
      const check = async (firstName: string, lastName: string, birthDate: string | null) =>
        studentCheckResultSchema.parse(
          (
            await t.post('/api/people/students/check', t.north, {
              firstName,
              lastName,
              birthDate,
              studentId: null,
            })
          ).body,
        );
      // A typed date matches the record with none.
      expect((await check('Nodira', 'Sanasizova', '2014-02-02')).sameNameAndBirth).toMatchObject([
        { id: here.id },
      ]);
      // No typed date matches the record with one, and says the one elsewhere.
      const laziz = await check('Laziz', 'Sanasizov', null);
      expect(laziz.sameNameAndBirth).toHaveLength(1);
      expect(laziz.elsewhere).toBe(true);
      // Two dates that differ still pass (twins of another day, a namesake).
      expect(await check('Laziz', 'Sanasizov', '2013-05-06')).toEqual({
        sameNameAndBirth: [],
        elsewhere: true,
      });
    });
  });

  describe('readers (edge: Personal data and the audit log; decisions 2 and 4)', () => {
    let student: StudentDetail;

    beforeAll(async () => {
      student = await create();
    });

    it('answers every group to the Super Admin and the Academic Vice Principal', async () => {
      for (const cookie of [t.admin, t.vicePrincipal]) {
        const read = await detail(student.id, cookie);
        expect(read.contact).not.toBeNull();
        expect(read.identity).not.toBeNull();
        expect(read.financial).not.toBeNull();
        expect(read.consentMissing).toBe(false);
        expect(read.identityHidden).toBe(false);
        expect(read.canEdit).toBe(true);
        // Task 3.6a (L50): the score is read on its own.
        expect(read).toMatchObject({ diagnosticScore: 74, readsDiagnostic: true });
      }
    });

    it('hides the identity from the Principal, with a show', async () => {
      const read = await detail(student.id, t.principal);
      expect(read.identity).toBeNull();
      expect(read.identityHidden).toBe(true);
      expect(read.contact).not.toBeNull();
      expect(read.financial).not.toBeNull();
      expect(read.consentMissing).toBe(false);
      expect(read.canEdit).toBe(false);
      // Task 3.6a (L50): a reader of Financial reads the score.
      expect(read).toMatchObject({ diagnosticScore: 74, readsDiagnostic: true });
      expect(JSON.stringify(read)).not.toContain(student.identity?.birthDate ?? 'missing');
      expect(JSON.stringify(read)).not.toContain(student.identity?.jshshir ?? 'missing');
    });

    it('answers Basic and Contact to the Spiritual VP, no birth date, address or score', async () => {
      const read = await detail(student.id, spiritual);
      expect(read.contact).not.toBeNull();
      expect(read.identity).toBeNull();
      expect(read.identityHidden).toBe(false);
      expect(read.financial).toBeNull();
      // Task 2.4b-2: the consent is Financial too.
      expect(read.consentMissing).toBeNull();
      // Task 3.6a (L50): the Spiritual VP is no reader of the score.
      expect(read).toMatchObject({ diagnosticScore: null, readsDiagnostic: false });
      expect(JSON.stringify(read)).not.toContain('birthDate');
      expect(JSON.stringify(read)).not.toContain('Navoiy');
    });

    // Task 3.6a, owner's answer L59 (was Basic and Contact): the Head Tutor
    // reads every group of every student of the branch, unhidden, with the
    // consent and the reasons of the status rows.
    it('answers every group to the Head Tutor, Identity unhidden', async () => {
      const read = await detail(student.id, headTutor);
      expect(read.contact).not.toBeNull();
      expect(read.identity).toMatchObject({ address: 'Navoiy koʻchasi 5' });
      expect(read.identityHidden).toBe(false);
      expect(read.financial).not.toBeNull();
      expect(read.consentMissing).toBe(false);
      expect(read).toMatchObject({ diagnosticScore: 74, readsDiagnostic: true });
      expect(read.canEdit).toBe(false);
    });

    // Task 3.6a, owner's answer L50: the Head Teachers read the score of every
    // student they read; nothing else beyond Basic.
    it('answers Basic and the diagnostic score to a Head Teacher and a Senior Head Teacher', async () => {
      for (const cookie of [headTeacher, seniorHeadTeacher]) {
        const read = await detail(student.id, cookie);
        expect(read.contact).toBeNull();
        expect(read.identity).toBeNull();
        expect(read.financial).toBeNull();
        expect(read.consentMissing).toBeNull();
        expect(read.identityHidden).toBe(false);
        expect(read).toMatchObject({ diagnosticScore: 74, readsDiagnostic: true });
      }
    });

    // Task 3.1c replaced the 2.4a rule "no profile until the class scope"
    // (correction 3 of the review of #90, Look first): a Tutor opens own
    // classes only (classes/tutor-scope.test.ts); this Tutor holds no class.
    it('refuses the record to a Tutor of no class', async () => {
      refusedWith(
        await t.get(`/api/people/students/${student.id}`, t.north, tutor),
        403,
        'permission_denied',
      );
    });

    it('logs every show of the Principal', async () => {
      const show = () =>
        t.post(`/api/people/students/${student.id}/identity`, t.north, {}, t.principal);
      const first = await show();
      expect(first.status).toBe(200);
      expect(studentIdentitySchema.parse(first.body)).toMatchObject({
        address: 'Navoiy koʻchasi 5',
      });
      expect((await show()).status).toBe(200);
      const entries = await t.entries('student.identity_shown', student.id);
      expect(entries).toHaveLength(2);
      expect(entries[0]).toMatchObject({ assignment_id: principalAssignment, branch_id: t.north });
    });

    it('refuses the show to a reader who sees the identity or may not see it', async () => {
      const before = await t.auditCount();
      for (const cookie of [t.admin, t.vicePrincipal, headTutor, spiritual, headTeacher, tutor]) {
        refusedWith(
          await t.post(`/api/people/students/${student.id}/identity`, t.north, {}, cookie),
          403,
          'permission_denied',
        );
      }
      expect(await t.auditCount()).toBe(before);
      // The Tutor is refused here because no Principal assignment exists, not by
      // the Tutor-only refusal of the record; the class scope of 3.1 changes
      // neither.
    });
  });

  // .claude/rules/api.md: a part allowed to one role only is decided from
  // every current assignment, and the audit entry names the assignment that
  // allowed it (permission review of the build).
  describe('accounts with several roles', () => {
    let student: StudentDetail;

    async function holding(
      first: string,
      last: string,
      held: readonly { role: string; branchId: string }[],
    ): Promise<{ cookie: string; assignments: string[] }> {
      // The Academic Vice Principal must have a second step (0.6c).
      const browser = held.some((one) => one.role === 'academic_vice_principal')
        ? await t.kit.completeSession(first, last)
        : await t.kit.fullSession(first, last);
      const assignments: string[] = [];
      for (const one of held) {
        assignments.push(
          (
            await t.kit.giveRole(browser.account.id, {
              role: one.role as never,
              branchId: one.branchId,
            })
          ).id,
        );
      }
      return { cookie: browser.cookie, assignments };
    }

    beforeAll(async () => {
      student = await create();
    });

    it('opens the record with Contact to a Tutor who is also the Head Tutor', async () => {
      const { cookie } = await holding('Kamola', 'Ergasheva', [
        { role: 'tutor', branchId: t.north },
        { role: 'head_tutor', branchId: t.north },
      ]);
      const read = await detail(student.id, cookie);
      expect(read.contact).not.toBeNull();
      // Task 3.6a (L59): the Head Tutor reads Identity too.
      expect(read.identity).not.toBeNull();
    });

    it('names the Principal assignment on a show by a Head Teacher who is also the Principal', async () => {
      const { cookie, assignments } = await holding('Rustam', 'Karimov', [
        { role: 'head_teacher', branchId: t.north },
        { role: 'principal', branchId: t.north },
      ]);
      const response = await t.post(
        `/api/people/students/${student.id}/identity`,
        t.north,
        {},
        cookie,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const entries = await t.entries('student.identity_shown', student.id);
      expect(entries.at(-1)).toMatchObject({ assignment_id: assignments[1] });
    });

    it('reads another branch with only the roles held there', async () => {
      const { cookie } = await holding('Shahlo', 'Mirzayeva', [
        { role: 'principal', branchId: t.south },
        { role: 'head_teacher', branchId: t.north },
      ]);
      const read = await detail(student.id, cookie);
      expect(read).toMatchObject({
        contact: null,
        identity: null,
        financial: null,
        consentMissing: null,
        identityHidden: false,
        canEdit: false,
      });
      refusedWith(
        await t.post(`/api/people/students/${student.id}/identity`, t.north, {}, cookie),
        403,
        'permission_denied',
      );
    });

    it('shows the identity, and refuses the show, to a Principal who is also the Academic VP', async () => {
      const { cookie } = await holding('Bahodir', 'Sobirov', [
        { role: 'principal', branchId: t.north },
        { role: 'academic_vice_principal', branchId: t.north },
      ]);
      const read = await detail(student.id, cookie);
      expect(read.identity).not.toBeNull();
      expect(read.identityHidden).toBe(false);
      refusedWith(
        await t.post(`/api/people/students/${student.id}/identity`, t.north, {}, cookie),
        403,
        'permission_denied',
      );
    });

    it('opens a student of either branch to a Senior Head Teacher, each in its own branch', async () => {
      const south = studentDetailSchema.parse((await t.postStudent(t.south, body())).body);
      const read = await detail(south.id, seniorHeadTeacher, t.south);
      expect(read).toMatchObject({
        contact: null,
        identity: null,
        financial: null,
        consentMissing: null,
      });
      refusedWith(
        await t.get(`/api/people/students/${south.id}`, t.north, seniorHeadTeacher),
        404,
        'not_found',
      );
    });
  });

  describe('the list', () => {
    it('answers the Basic group of the branch to every viewer', async () => {
      const student = await create({ lastName: 'Listov' });
      for (const cookie of [
        t.admin,
        t.principal,
        t.vicePrincipal,
        spiritual,
        headTutor,
        headTeacher,
        seniorHeadTeacher,
      ]) {
        const response = await t.get('/api/people/students', t.north, cookie);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        const list = studentListSchema.parse(response.body);
        expect(list.today).toBe('2026-10-10');
        expect(list.listScope).toBe('branch');
        const row = list.students.find((item) => item.id === student.id);
        expect(row).toEqual({
          id: student.id,
          uid: student.uid,
          mergedUids: [],
          firstName: student.firstName,
          lastName: 'Listov',
          paternalName: 'Anvarovich',
          sex: 'male',
          grade: 7,
          startsOn: '2026-09-02',
          photoId: null,
          // Task 11.60: Basic, for every viewer.
          schoolAccommodation: false,
          // The consent is with the Financial readers (task 2.4b-2).
          // Task 3.6a (L59): the Head Tutor reads Financial.
          consentMissing: [t.admin, t.principal, t.vicePrincipal, headTutor].includes(cookie)
            ? false
            : null,
          status: 'active',
          planned: null,
          // Task 3.1b: the class of the create, its Tutors, and its row in the version.
          class: {
            id: expect.any(String) as string,
            grade: 7,
            name: expect.any(String) as string,
            language: 'uz',
            from: '2026-09-02',
            until: '2027-06-01',
          },
          plannedClass: null,
          tutor: null,
          actingTutor: null,
          // Task 3.2b: the groups of the student, none here.
          groups: [],
          version: 2,
          opens: true,
        });
        expect(JSON.stringify(response.body)).not.toContain('+99890');
      }
      // Task 11.48 (spec change of 3 December 2026, 02 Tutor: "no other student of the
      // branch"): was the branch's row with `opens: false`; a Tutor of no class lists nobody.
      const response = await t.get('/api/people/students', t.north, tutor);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(studentListSchema.parse(response.body)).toMatchObject({
        students: [],
        listScope: 'own_classes',
      });
    });

    it('shows each branch its own students; a Senior Head Teacher reads both', async () => {
      const south = studentDetailSchema.parse((await t.postStudent(t.south, body())).body);
      const ids = async (branch: string, cookie: string) =>
        studentListSchema
          .parse((await t.get('/api/people/students', branch, cookie)).body)
          .students.map((item) => item.id);
      expect(await ids(t.north, t.admin)).not.toContain(south.id);
      expect(await ids(t.south, t.admin)).toContain(south.id);
      expect(await ids(t.south, seniorHeadTeacher)).toContain(south.id);
      expect(await ids(t.north, seniorHeadTeacher)).not.toContain(south.id);
    });

    // Task 3.6a (L48; was refused): a Teacher lists the students taught,
    // here none (no published load; people/who-sees-what.test.ts).
    it('lists no student to a Teacher with no load, and refuses a Head Teacher in another branch', async () => {
      const taught = await t.get('/api/people/students', t.north, t.teacher);
      expect(taught.status, JSON.stringify(taught.body)).toBe(200);
      expect(studentListSchema.parse(taught.body)).toMatchObject({
        students: [],
        exportGroups: [],
      });
      refusedWith(
        await t.get('/api/people/students', t.south, headTeacher),
        403,
        'permission_denied',
      );
      refusedWith(
        await t.get('/api/people/students', t.south, t.principal),
        403,
        'permission_denied',
      );
    });
  });

  describe('refusals of the writing routes', () => {
    it('refuses every writing route to every role but the Super Admin and the Academic VP', async () => {
      const student = await create();
      const before = await snapshot();
      for (const cookie of [
        t.principal,
        spiritual,
        headTutor,
        tutor,
        headTeacher,
        seniorHeadTeacher,
        t.teacher,
      ]) {
        refusedWith(await t.postStudent(t.north, body(), cookie), 403, 'permission_denied');
        refusedWith(
          await t.post(
            '/api/people/students/check',
            t.north,
            { firstName: 'Ali', lastName: 'Valiyev', birthDate: '2014-01-01', studentId: null },
            cookie,
          ),
          403,
          'permission_denied',
        );
        refusedWith(
          await t.put(`/api/people/students/${student.id}`, t.north, editBody(student), cookie),
          403,
          'permission_denied',
        );
        refusedWith(
          await t.put(
            `/api/people/students/${student.id}/uid`,
            t.north,
            { uid: '2607990', reason: 'Typo.' },
            cookie,
          ),
          403,
          'permission_denied',
        );
      }
      expect(await snapshot()).toEqual(before);
    });

    it('answers 404 for a student of another branch or an unknown id on every record route', async () => {
      const south = studentDetailSchema.parse((await t.postStudent(t.south, body())).body);
      const before = await snapshot();
      for (const id of [south.id, UNKNOWN]) {
        refusedWith(await t.get(`/api/people/students/${id}`, t.north), 404, 'not_found');
        refusedWith(
          await t.put(`/api/people/students/${id}`, t.north, editBody(south)),
          404,
          'not_found',
        );
        refusedWith(
          await t.put(`/api/people/students/${id}/uid`, t.north, {
            uid: '2607991',
            reason: 'Typo.',
          }),
          404,
          'not_found',
        );
        refusedWith(
          await t.post(`/api/people/students/${id}/identity`, t.north, {}, t.principal),
          404,
          'not_found',
        );
      }
      expect(await snapshot()).toEqual(before);
    });
  });

  // Task 11.60: `04` (Personal: "off, meaning no, by default"); edge/people-roles-accounts
  // L49 (Basic: "name, class, photo, UID, school accommodation"); plan decision 1.
  describe('school accommodation', () => {
    const stored = async (id: string) =>
      (
        await t.database.migrator
          .selectFrom('students')
          .select('school_accommodation')
          .where('id', '=', id)
          .executeTakeFirstOrThrow()
      ).school_accommodation;

    it('stores "no" for a create without it, and "yes" when sent, in the audit entry of the create', async () => {
      const without = await create();
      expect(without.schoolAccommodation).toBe(false);
      expect(await stored(without.id)).toBe(false);
      const [plain] = await t.entries('student.create', without.id);
      expect((plain?.new_value as Record<string, unknown>).schoolAccommodation).toBe(false);
      const staying = await create({ schoolAccommodation: true });
      expect(staying.schoolAccommodation).toBe(true);
      expect(await stored(staying.id)).toBe(true);
      const [entry] = await t.entries('student.create', staying.id);
      expect((entry?.new_value as Record<string, unknown>).schoolAccommodation).toBe(true);
    });

    it('refuses a value that is not yes or no, with nothing written', async () => {
      const before = await snapshot();
      const response = await t.postStudent(t.north, body({ schoolAccommodation: 'yes' }));
      refusedWith(response, 400, 'validation_failed');
      expect(await snapshot()).toEqual(before);
    });

    it('turns it on and off by an edit, each change in the audit log with the old and new value', async () => {
      const student = await create({ startsOn: '2026-11-02', classId: null });
      for (const [from, to] of [
        [false, true],
        [true, false],
      ] as const) {
        const response = await t.put(
          `/api/people/students/${student.id}`,
          t.north,
          editBody(student, { schoolAccommodation: to }),
          t.vicePrincipal,
        );
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        expect(studentDetailSchema.parse(response.body).schoolAccommodation).toBe(to);
        expect(await stored(student.id)).toBe(to);
        const entries = await t.entries('student.edit', student.id);
        const entry = entries[entries.length - 1];
        expect(entry).toMatchObject({
          assignment_id: t.viceAssignment,
          old_value: { schoolAccommodation: from },
          new_value: { schoolAccommodation: to },
        });
      }
    });

    it('keeps a "yes" when an edit leaves the field out, and writes no change of it', async () => {
      const student = await create({
        startsOn: '2026-11-02',
        classId: null,
        schoolAccommodation: true,
      });
      const auditBefore = await t.auditCount();
      const same = await t.put(`/api/people/students/${student.id}`, t.north, editBody(student));
      expect(same.status, JSON.stringify(same.body)).toBe(200);
      expect(studentDetailSchema.parse(same.body).schoolAccommodation).toBe(true);
      expect(await t.auditCount()).toBe(auditBefore);
      const renamed = await t.put(
        `/api/people/students/${student.id}`,
        t.north,
        editBody(student, { firstName: 'Jasur' }),
      );
      expect(renamed.status, JSON.stringify(renamed.body)).toBe(200);
      expect(await stored(student.id)).toBe(true);
      const [entry] = await t.entries('student.edit', student.id);
      expect(Object.keys(entry?.new_value as object)).toEqual(['firstName']);
    });

    it('answers it to every reader of the record and shows it to the Principal in the audit log, never hidden', async () => {
      const student = await create({ startsOn: '2026-11-02', classId: null });
      const edited = await t.put(
        `/api/people/students/${student.id}`,
        t.north,
        editBody(student, { schoolAccommodation: true }),
      );
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
      for (const cookie of [
        t.admin,
        t.principal,
        t.vicePrincipal,
        spiritual,
        headTutor,
        headTeacher,
        seniorHeadTeacher,
      ]) {
        expect((await detail(student.id, cookie)).schoolAccommodation).toBe(true);
        // The list answers the stored value too, not a default (the filter reads it).
        const listed = await t.get('/api/people/students', t.north, cookie);
        expect(listed.status, JSON.stringify(listed.body)).toBe(200);
        const row = studentListSchema
          .parse(listed.body)
          .students.find((item) => item.id === student.id);
        expect(row?.schoolAccommodation).toBe(true);
      }
      const response = await t.get(
        `/api/audit/entries?recordType=student&recordId=${student.id}`,
        t.north,
        t.principal,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const entry = auditPageSchema
        .parse(response.body)
        .entries.find((one) => one.action === 'student.edit');
      expect(entry).toMatchObject({
        oldValue: { schoolAccommodation: false },
        newValue: { schoolAccommodation: true },
      });
      expect(entry?.hidden).toEqual([]);
    });
  });

  describe('edit', () => {
    it('changes the fields and corrects the newest contract, with the old and new values', async () => {
      // A student with no class yet: the grade of one in a class is held (task 3.1b, decision 4).
      const student = await create({ startsOn: '2026-11-02', classId: null });
      const response = await t.put(
        `/api/people/students/${student.id}`,
        t.north,
        editBody(student, {
          firstName: 'Otabek',
          grade: 8,
          contract: { number: `${student.uid}-B`, signedOn: '2026-08-25' },
        }),
        t.vicePrincipal,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const read = studentDetailSchema.parse(response.body);
      expect(read).toMatchObject({ firstName: 'Otabek', grade: 8 });
      expect(read.financial?.contracts).toHaveLength(1);
      expect(read.financial?.contracts[0]).toMatchObject({
        number: `${student.uid}-B`,
        signedOn: '2026-08-25',
      });
      const [entry] = await t.entries('student.edit', student.id);
      expect(entry).toMatchObject({ assignment_id: t.viceAssignment });
      expect(entry?.old_value).toEqual({
        firstName: 'Oʻtkir',
        grade: 7,
        contract: {
          number: String(student.financial?.contracts[0]?.number),
          signedOn: '2026-08-20',
        },
      });
      const key = await t.database.migrator
        .selectFrom('students')
        .select('name_key')
        .where('id', '=', student.id)
        .executeTakeFirstOrThrow();
      expect(key.name_key).toBe(studentNameKey(student.lastName, 'Otabek'));
    });

    it('takes a student with no contract, one with no number, and one number for two students (owner, 24 November 2026)', async () => {
      const none = await create({ contract: null });
      expect(none.financial?.contracts).toEqual([
        { id: expect.any(String) as string, number: null, signedOn: null },
      ]);
      const dated = await create({ contract: { number: '  ', signedOn: '2026-08-21' } });
      expect(dated.financial?.contracts).toEqual([
        { id: expect.any(String) as string, number: null, signedOn: '2026-08-21' },
      ]);
      // The same number in this branch, in another case, and in another branch.
      const first = await create({ contract: { number: 'SHARED-2026/1', signedOn: '2026-08-20' } });
      const second = await create({
        contract: { number: 'shared-2026/1', signedOn: '2026-08-22' },
      });
      const elsewhere = await create(
        { contract: { number: 'SHARED-2026/1', signedOn: '2026-08-23' } },
        t.south,
      );
      for (const student of [first, second, elsewhere]) {
        expect(student.financial?.contracts).toHaveLength(1);
      }
      expect(second.financial?.contracts[0]?.number).toBe('shared-2026/1');
      // A number without its date is refused by the schema, before any write.
      const before = await snapshot();
      refusedWith(
        await t.postStudent(t.north, body({ contract: { number: 'NO-DATE-1', signedOn: '' } })),
        400,
        'validation_failed',
      );
      expect(await snapshot()).toEqual(before);
    });

    it('adds a contract by an edit, clears its number and takes it out, each in the audit log', async () => {
      const student = await create({ startsOn: '2026-11-02', classId: null, contract: null });
      const put = async (contract: unknown) => {
        const current = studentDetailSchema.parse(
          (await t.get(`/api/people/students/${student.id}`, t.north)).body,
        );
        const response = await t.put(
          `/api/people/students/${student.id}`,
          t.north,
          editBody(current, { contract }),
          t.vicePrincipal,
        );
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        return studentDetailSchema.parse(response.body).financial?.contracts;
      };
      expect(await put({ number: 'ADDED-1', signedOn: '2026-11-01' })).toEqual([
        { id: expect.any(String) as string, number: 'ADDED-1', signedOn: '2026-11-01' },
      ]);
      expect(await put({ number: '', signedOn: '2026-11-01' })).toEqual([
        { id: expect.any(String) as string, number: null, signedOn: '2026-11-01' },
      ]);
      expect(await put(null)).toEqual([
        { id: expect.any(String) as string, number: null, signedOn: null },
      ]);
      const entries = await t.entries('student.edit', student.id);
      expect(entries.map((entry) => [entry.old_value, entry.new_value])).toEqual(
        expect.arrayContaining([
          [{ contract: null }, { contract: { number: 'ADDED-1', signedOn: '2026-11-01' } }],
          [
            { contract: { number: 'ADDED-1', signedOn: '2026-11-01' } },
            { contract: { number: null, signedOn: '2026-11-01' } },
          ],
          [{ contract: { number: null, signedOn: '2026-11-01' } }, { contract: null }],
        ]),
      );
    });

    it('writes nothing for an edit that changes nothing', async () => {
      const student = await create();
      const before = await snapshot();
      expect(
        (await t.put(`/api/people/students/${student.id}`, t.north, editBody(student))).status,
      ).toBe(200);
      expect(await snapshot()).toEqual(before);
    });

    it('refuses a UID or a start date in the edit', async () => {
      const student = await create();
      for (const overrides of [{ uid: '2607992' }, { startsOn: '2026-09-03' }]) {
        refusedWith(
          await t.put(`/api/people/students/${student.id}`, t.north, editBody(student, overrides)),
          400,
          'validation_failed',
        );
      }
    });

    it('refuses a JSHSHIR held by another student', async () => {
      const holder = await create();
      const student = await create();
      const response = await t.put(
        `/api/people/students/${student.id}`,
        t.north,
        editBody(student, { jshshir: holder.identity?.jshshir }),
      );
      refusedWith(response, 409, 'student_value_taken');
      expect(detailsOf(response)).toEqual([
        expect.objectContaining({ path: 'jshshir', recordId: holder.id }),
      ]);
    });
  });

  describe('the UID correction (edge: "A mistyped UID can be corrected ... with a reason")', () => {
    it('gives the new UID, keeps the old one reserved to the student and logs the reason', async () => {
      const student = await create();
      const uid = String(2607000 + count + 800);
      const response = await t.put(
        `/api/people/students/${student.id}/uid`,
        t.north,
        { uid, reason: 'Typed wrongly at enrolment.' },
        t.vicePrincipal,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(studentDetailSchema.parse(response.body).uid).toBe(uid);
      const [entry] = await t.entries('student.uid_corrected', student.id);
      expect(entry).toMatchObject({
        old_value: { uid: student.uid },
        new_value: { uid },
        reason: 'Typed wrongly at enrolment.',
        assignment_id: t.viceAssignment,
      });
      const southern = await create({}, t.south);
      const taken = await correct(southern.id, givenUid(student.uid), t.south);
      refusedWith(taken, 409, 'student_value_taken');
      // The old UID is the student's for good; it can be taken back.
      const back = await t.put(`/api/people/students/${student.id}/uid`, t.north, {
        uid: student.uid,
        reason: 'The first one was right.',
      });
      expect(back.status, JSON.stringify(back.body)).toBe(200);
      expect(studentDetailSchema.parse(back.body).uid).toBe(student.uid);
    });

    it('wants a reason and refuses a UID held here or elsewhere, in any spelling', async () => {
      const student = await create();
      const holder = await create();
      const elsewhere = await create({}, t.south);
      const before = await snapshot();
      const correctThis = (uid: string, reason = 'Typo.') =>
        t.put(`/api/people/students/${student.id}/uid`, t.north, { uid, reason });
      refusedWith(await correctThis('2607993', ''), 400, 'validation_failed');
      refusedWith(await correctThis('A'.repeat(21)), 400, 'validation_failed');
      const here = await correctThis(givenUid(holder.uid));
      refusedWith(here, 409, 'student_value_taken');
      expect(detailsOf(here)[0]).toMatchObject({ path: 'uid', recordId: holder.id });
      const there = await correctThis(givenUid(elsewhere.uid));
      refusedWith(there, 409, 'student_value_taken');
      expect(detailsOf(there)[0]).toMatchObject({ path: 'uid', code: 'held_elsewhere' });
      expect(await snapshot()).toEqual(before);
      expect((await correctThis('2606994', 'Repeated grade 6.')).status).toBe(200);
    });

    it('corrects the case of a UID, keeps the first spelling reserved and logs both (decision 3)', async () => {
      const uid = `si${String(6000000 + count)}`;
      // The UID typed by a first correction (task 11.10: no UID is typed at the create).
      const student = await create({ uid });
      const correctThis = (typed: string) =>
        t.put(`/api/people/students/${student.id}/uid`, t.north, {
          uid: typed,
          reason: 'Typed in small letters.',
        });
      const earlier = (await t.entries('student.uid_corrected', student.id)).length;
      // The same spelling once spaces are removed: nothing changes.
      const same = await correctThis(`${uid.slice(0, 2)} ${uid.slice(2)}`);
      expect(same.status, JSON.stringify(same.body)).toBe(200);
      expect(await t.entries('student.uid_corrected', student.id)).toHaveLength(earlier);
      const response = await correctThis(uid.toUpperCase());
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(studentDetailSchema.parse(response.body).uid).toBe(uid.toUpperCase());
      const entry = (await t.entries('student.uid_corrected', student.id)).find(
        (one) => (one.new_value as { uid?: string }).uid === uid.toUpperCase(),
      );
      expect(entry).toMatchObject({
        old_value: { uid },
        new_value: { uid: uid.toUpperCase() },
        reason: 'Typed in small letters.',
      });
      const reserved = await t.database.migrator
        .selectFrom('student_uids')
        .select('uid')
        .where('student_id', '=', student.id)
        .where('uid_key', '=', uid.toUpperCase())
        .execute();
      expect(reserved).toEqual([{ uid }]);
      // Still the student's in every spelling.
      const other = await create();
      const taken = await correct(other.id, `Si${uid.slice(2)}`);
      refusedWith(taken, 409, 'student_value_taken');
      expect(detailsOf(taken)[0]).toMatchObject({ path: 'uid', recordId: student.id });
    });
  });
});
