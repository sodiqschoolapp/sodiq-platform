import {
  apiErrorSchema,
  studentDetailSchema,
  studentListSchema,
  uidSetListSchema,
  type StudentDetail,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { dayTemplatesKit, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { relativesInput } from '../../testing/relatives-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';

/**
 * Task 11.10, pull request #479: UIDs given by the system (docs/spec/04-people.md, UID sets;
 * `edge/students-classes-groups`, the UID rows; `edge/developer-rules`, Identifiers). "A
 * student gets a UID when the record holds both a class and a contract with its number and
 * date, in the same save that completes them. The number is the next one of the set of the
 * grade of the student's first class at the school ... skipping a number another student
 * holds. ... There is one count per set for the whole school."
 */
describe('UIDs given by the system (task 11.10)', () => {
  let t: DayTemplatesKit;
  let count = 0;

  function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    count += 1;
    return {
      firstName: 'Dilnoza',
      lastName: `Qurbonova${'a'.repeat(count % 9)}${String.fromCharCode(97 + (count % 26))}`,
      paternalName: '',
      sex: 'female',
      birthDate: `2014-05-${String((count % 28) + 1).padStart(2, '0')}`,
      grade: 7,
      startsOn: '2026-09-02',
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
      contract: { number: `UG-2026/${String(count)}`, signedOn: '2026-08-20' },
      relatives: relativesInput(),
      ...overrides,
    };
  }

  async function create(
    overrides: Record<string, unknown> = {},
    branch = '',
  ): Promise<StudentDetail> {
    const response = await t.postStudent(branch || t.north, body(overrides));
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return studentDetailSchema.parse(response.body);
  }

  const detail = async (id: string, branch = '') => {
    const response = await t.get(`/api/people/students/${id}`, branch || t.north);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return studentDetailSchema.parse(response.body);
  };

  /** The edit of the Super Admin with the contract given, every other field as created. */
  const editContract = async (student: StudentDetail, contract: unknown, branch = '') => {
    const fields = body();
    return t.put(`/api/people/students/${student.id}`, branch || t.north, {
      ...fields,
      firstName: student.firstName,
      lastName: student.lastName,
      grade: student.grade,
      startsOn: undefined,
      relatives: undefined,
      contract,
    });
  };

  const correct = (id: string, uid: string, branch = '') =>
    t.put(`/api/people/students/${id}/uid`, branch || t.north, {
      uid,
      reason: 'Typed by hand.',
    });

  /** The set of a grade as stored. */
  const setOf = (grade: number) =>
    t.database.migrator
      .selectFrom('uid_sets')
      .selectAll()
      .where('grade', '=', grade)
      .executeTakeFirstOrThrow();

  /** The UID of number `n` of a grade's set. */
  const numbered = async (grade: number, n: number) => {
    const set = await setOf(grade);
    return `${set.prefix}${set.separator}${String(n).padStart(3, '0')}`;
  };

  /** Moves a set's count, as if the system had given every number up to `last`. */
  const setLast = (grade: number, last: number) =>
    t.database.migrator
      .updateTable('uid_sets')
      .set({ last_number: last, low_told_at: null })
      .where('grade', '=', grade)
      .execute();

  const refusedWith = (
    response: { status: number; body: unknown },
    status: number,
    code: string,
  ) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response as never)).toBe(code);
  };

  /** Whether a connection of the test database is blocked by the backend `pid`. */
  async function blockedBy(pid: number): Promise<boolean> {
    const found = await sql<{ n: number }>`
      select count(*)::int as n from pg_stat_activity a
      where a.datname = current_database() and ${pid}::int = any (pg_blocking_pids(a.pid))
    `.execute(t.database.migrator);
    return (found.rows[0]?.n ?? 0) > 0;
  }

  /** Runs `work` in a transaction of the application held open until released; answers its pid. */
  async function holdOpen(branches: string[], work: (transaction: Transaction) => Promise<void>) {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let ready: (pid: number) => void = () => undefined;
    const isReady = new Promise<number>((resolve) => {
      ready = resolve;
    });
    const done = t.app.get(Transactions).run(branches, async (transaction) => {
      const found = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction);
      await work(transaction);
      ready(found.rows[0]?.pid ?? 0);
      await released;
    });
    const pid = await Promise.race([isReady, done.then(() => 0)]);
    return { release, done, pid };
  }

  /** Starts a request now (supertest sends only once awaited). */
  const started = <T>(run: () => PromiseLike<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      run().then(resolve, reject);
    });

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    for (const [branch, start, end] of [
      [t.north, '2026-09-01', '2027-05-31'],
      [t.south, '2026-09-01', '2027-05-31'],
    ] as const) {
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
  });

  afterAll(async () => {
    await t.close();
  });

  describe('the create', () => {
    it('gives the next number of the set of the class’s grade in the save, with its audit entry', async () => {
      const before = await setOf(7);
      const student = await create();
      expect(student.uid).toBe(await numbered(7, before.last_number + 1));
      expect(student.uidWaiting).toBeNull();
      expect((await setOf(7)).last_number).toBe(before.last_number + 1);
      const held = await t.database.migrator
        .selectFrom('student_uids')
        .select(['uid', 'branch_id'])
        .where('student_id', '=', student.id)
        .execute();
      expect(held).toEqual([{ uid: student.uid, branch_id: t.north }]);
      const [entry] = await t.entries('student.uid_given', student.id);
      expect(entry).toMatchObject({
        branch_id: t.north,
        old_value: { uid: null },
        new_value: { uid: student.uid, grade: 7 },
      });
      // The next student of the grade, in the other branch: one count for the school.
      const southern = await create({}, t.south);
      expect(southern.uid).toBe(await numbered(7, before.last_number + 2));
    });

    it('gives none without a contract: "—" in the list, the record waits for the contract', async () => {
      const before = await setOf(7);
      const student = await create({ contract: null });
      expect(student.uid).toBeNull();
      expect(student.uidWaiting).toBe('contract');
      expect((await setOf(7)).last_number).toBe(before.last_number);
      expect(await t.entries('student.uid_given', student.id)).toEqual([]);
      const list = studentListSchema.parse((await t.get('/api/people/students', t.north)).body);
      expect(list.students.find((row) => row.id === student.id)?.uid).toBeNull();
      // A contract with a date and no number is not complete either (`04`, Contract).
      const dated = await create({ contract: { number: null, signedOn: '2026-08-20' } });
      expect(dated.uid).toBeNull();
      expect(dated.uidWaiting).toBe('contract');
    });

    it('refuses a contract number without its date: no student, no number taken', async () => {
      const before = await setOf(7);
      refusedWith(
        await t.postStudent(t.north, body({ contract: { number: 'UG-NODATE', signedOn: null } })),
        400,
        'validation_failed',
      );
      expect((await setOf(7)).last_number).toBe(before.last_number);
    });

    it('waits for the class of a later start, and gives it at the putting into a class', async () => {
      const student = await create({ startsOn: '2026-11-02', classId: null });
      expect(student.uid).toBeNull();
      expect(student.uidWaiting).toBe('class');
      const before = await setOf(6);
      const sixth = await t.classOf(t.north, 6, '2026-11-02');
      const edited = await t.put(`/api/people/students/${student.id}`, t.north, {
        ...body(),
        firstName: student.firstName,
        lastName: student.lastName,
        grade: 6,
        startsOn: undefined,
        relatives: undefined,
        contract: { number: 'UG-LATER', signedOn: '2026-08-20' },
      });
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
      expect(studentDetailSchema.parse(edited.body).uid).toBeNull();
      const placed = await t.post(`/api/classes/${String(sixth)}/members`, t.north, {
        students: [{ id: student.id, version: (await detail(student.id)).version }],
        from: '2026-11-02',
      });
      expect(placed.status, JSON.stringify(placed.body)).toBe(201);
      expect((await detail(student.id)).uid).toBe(await numbered(6, before.last_number + 1));
    });

    it('refuses a typed UID with nothing written (`04`: typed by hand only to correct one)', async () => {
      const before = await setOf(7);
      refusedWith(await t.postStudent(t.north, body({ uid: '2607999' })), 400, 'validation_failed');
      expect((await setOf(7)).last_number).toBe(before.last_number);
    });
  });

  describe('the edit', () => {
    it('gives the UID when the contract is entered, and keeps it when the contract changes or goes', async () => {
      const student = await create({ contract: null });
      const before = await setOf(7);
      const added = await editContract(student, { number: 'UG-ADDED', signedOn: '2026-10-01' });
      expect(added.status, JSON.stringify(added.body)).toBe(200);
      const uid = await numbered(7, before.last_number + 1);
      expect(studentDetailSchema.parse(added.body).uid).toBe(uid);
      // `04`: "A UID once given stays when the contract is changed or removed."
      const removed = await editContract(student, null);
      expect(removed.status, JSON.stringify(removed.body)).toBe(200);
      expect(studentDetailSchema.parse(removed.body).uid).toBe(uid);
      expect((await setOf(7)).last_number).toBe(before.last_number + 1);
    });

    it('gives none to a student who left before the contract (edge: keeps no UID)', async () => {
      const student = await create({ contract: null });
      const left = await t.post(`/api/people/students/${student.id}/leaving`, t.north, {
        lastDay: '2026-10-05',
        reason: 'The family moved to another city.',
        version: student.version,
      });
      expect(left.status, JSON.stringify(left.body)).toBe(200);
      const before = await setOf(7);
      const edited = await editContract(await detail(student.id), {
        number: 'UG-LEFT',
        signedOn: '2026-10-01',
      });
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
      const read = studentDetailSchema.parse(edited.body);
      expect(read.uid).toBeNull();
      expect(read.uidWaiting).toBe('not_active');
      expect((await setOf(7)).last_number).toBe(before.last_number);
      // The undo of the leaving makes the student active again: the UID is given then.
      const undone = await t.post(`/api/people/students/${student.id}/leaving/undo`, t.north, {
        reason: 'Left by mistake.',
        version: read.version,
      });
      expect(undone.status, JSON.stringify(undone.body)).toBe(200);
      expect(studentDetailSchema.parse(undone.body).uid).toBe(
        await numbered(7, before.last_number + 1),
      );
    });

    it('gives it to a student whose leaving is set for a later date, and keeps it when the leaving comes', async () => {
      const student = await create({ contract: null });
      const scheduled = await t.post(`/api/people/students/${student.id}/leaving`, t.north, {
        lastDay: '2026-11-30',
        reason: 'The family moves to another city.',
        version: student.version,
      });
      expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
      const before = await setOf(7);
      const edited = await editContract(await detail(student.id), {
        number: 'UG-LEAVING',
        signedOn: '2026-10-01',
      });
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
      const uid = await numbered(7, before.last_number + 1);
      expect(studentDetailSchema.parse(edited.body).uid).toBe(uid);
      const cancelled = await t.post(`/api/people/students/${student.id}/leaving/cancel`, t.north, {
        version: (await detail(student.id)).version,
      });
      expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
      expect(studentDetailSchema.parse(cancelled.body).uid).toBe(uid);
    });
  });

  describe('the first class decides', () => {
    it('gives a student who returns into grade 8 a number of the set of the first class, grade 7', async () => {
      const student = await create({ contract: null });
      const left = await t.post(`/api/people/students/${student.id}/leaving`, t.north, {
        lastDay: '2026-10-05',
        reason: 'The family moved to another city.',
        version: student.version,
      });
      expect(left.status, JSON.stringify(left.body)).toBe(200);
      const seventh = await setOf(7);
      const eighth = await setOf(8);
      const back = await t.post(`/api/people/students/${student.id}/return`, t.north, {
        from: '2026-10-08',
        grade: 8,
        classId: await t.classOf(t.north, 8, '2026-10-08'),
        contract: { number: 'UG-RETURN', signedOn: '2026-10-07' },
        reason: null,
        version: (await detail(student.id)).version,
      });
      expect(back.status, JSON.stringify(back.body)).toBe(200);
      expect(studentDetailSchema.parse(back.body).uid).toBe(
        await numbered(7, seventh.last_number + 1),
      );
      expect((await setOf(8)).last_number).toBe(eighth.last_number);
    });
  });

  describe('numbers held and full sets', () => {
    it('skips a number another student holds, in any case and spacing', async () => {
      const holder = await create({ grade: 9 });
      const before = await setOf(9);
      const next = await numbered(9, before.last_number + 1);
      expect((await correct(holder.id, ` ${next.slice(0, 3)} ${next.slice(3)} `)).status).toBe(200);
      const student = await create({ grade: 9 });
      expect(student.uid).toBe(await numbered(9, before.last_number + 2));
      expect((await setOf(9)).last_number).toBe(before.last_number + 2);
    });

    it('gives no UID from a full set; the correction gives one, and is refused for a student waiting for a contract', async () => {
      await setLast(10, 999);
      const student = await create({ grade: 10 });
      expect(student.uid).toBeNull();
      expect(student.uidWaiting).toBe('set_full');
      const sets = uidSetListSchema.parse((await t.get('/api/setup/uid-sets', '')).body);
      expect(sets.sets.find((set) => set.grade === 10)).toMatchObject({
        left: 0,
        full: true,
        low: true,
      });
      const typed = await correct(student.id, 'SQ-10-001');
      expect(typed.status, JSON.stringify(typed.body)).toBe(200);
      expect(studentDetailSchema.parse(typed.body).uid).toBe('SQ-10-001');
      const [entry] = await t.entries('student.uid_corrected', student.id);
      expect(entry).toMatchObject({ old_value: { uid: null }, new_value: { uid: 'SQ-10-001' } });
      // A student who waits for a contract gets the system's UID: no typing.
      const waiting = await create({ grade: 10, contract: null });
      const refused = await correct(waiting.id, 'SQ-10-002');
      refusedWith(refused, 422, 'uid_not_given');
      expect(apiErrorSchema.parse(refused.body).error.details?.[0]?.path).toBe('uid');
      expect((await detail(waiting.id)).uid).toBeNull();
    });

    it('tells every Super Admin once when a set falls under 50 numbers left', async () => {
      await setLast(11, 948);
      const admins = await t.database.migrator
        .selectFrom('assignments')
        .select('account_id')
        .where('role', '=', 'super_admin')
        .where('valid_until', 'is', null)
        .execute();
      const noticesOf = () =>
        t.database.migrator
          .selectFrom('notifications')
          .select(['account_id', 'branch_id', 'data'])
          .where('kind', '=', 'people.uid_set_low')
          .execute();
      const first = await create({ grade: 11 });
      expect(first.uid).toBe(await numbered(11, 949));
      // 50 left: not yet under 50.
      expect(await noticesOf()).toEqual([]);
      const second = await create({ grade: 11 });
      expect(second.uid).toBe(await numbered(11, 950));
      const told = await noticesOf();
      expect(told.map((row) => row.account_id).sort()).toEqual(
        [...new Set(admins.map((row) => row.account_id))].sort(),
      );
      expect(told[0]).toMatchObject({
        branch_id: null,
        data: { grade: '11', set: '2308XXX', left: '49' },
      });
      expect((await setOf(11)).low_told_at).not.toBeNull();
      await create({ grade: 11 });
      expect(await noticesOf()).toHaveLength(told.length);
      const sets = uidSetListSchema.parse((await t.get('/api/setup/uid-sets', '')).body);
      expect(sets.sets.find((set) => set.grade === 11)).toMatchObject({
        set: '2308XXX',
        lastGiven: '2308951',
        left: 48,
        low: true,
        full: false,
      });
    });
  });

  describe('at the same moment', () => {
    it('gives two saves of one set in two branches two numbers in a row, the second waiting for the first', async () => {
      const before = await setOf(5);
      const southern = await create({ grade: 5, contract: null }, t.south);
      // What the edit of the south does: the contract, then the giving, held open.
      const held = await holdOpen([t.south], async (transaction) => {
        await transaction
          .updateTable('student_contracts')
          .set({ number: 'UG-HELD', signed_on: '2026-10-01' })
          .where('student_id', '=', southern.id)
          .execute();
        await sql`select * from student_uid_give(${[southern.id]}::uuid[])`.execute(transaction);
      });
      const save = started(() => t.postStudent(t.north, body({ grade: 5 })));
      await expect.poll(() => blockedBy(held.pid), { timeout: 20_000, interval: 50 }).toBe(true);
      held.release();
      await held.done;
      const response = await save;
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      expect((await detail(southern.id, t.south)).uid).toBe(
        await numbered(5, before.last_number + 1),
      );
      expect(studentDetailSchema.parse(response.body).uid).toBe(
        await numbered(5, before.last_number + 2),
      );
    });

    it('gives the numbers in the other order: the north held, the south waiting', async () => {
      const before = await setOf(5);
      const northern = await create({ grade: 5, contract: null });
      const held = await holdOpen([t.north], async (transaction) => {
        await transaction
          .updateTable('student_contracts')
          .set({ number: 'UG-HELD-N', signed_on: '2026-10-01' })
          .where('student_id', '=', northern.id)
          .execute();
        await sql`select * from student_uid_give(${[northern.id]}::uuid[])`.execute(transaction);
      });
      const save = started(() => t.postStudent(t.south, body({ grade: 5 })));
      await expect.poll(() => blockedBy(held.pid), { timeout: 20_000, interval: 50 }).toBe(true);
      held.release();
      await held.done;
      const response = await save;
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      expect((await detail(northern.id)).uid).toBe(await numbered(5, before.last_number + 1));
      expect(studentDetailSchema.parse(response.body).uid).toBe(
        await numbered(5, before.last_number + 2),
      );
    });

    it('takes the number after one a correction of the same moment took', async () => {
      const other = await create({ grade: 4 }, t.south);
      const before = await setOf(4);
      const next = await numbered(4, before.last_number + 1);
      // What the correction does, in its order: the current UID, then its reservation.
      const held = await holdOpen([t.south], async (transaction) => {
        await transaction
          .updateTable('students')
          .set({ uid: next })
          .where('id', '=', other.id)
          .execute();
        await transaction
          .insertInto('student_uids')
          .values({
            uid: next,
            student_id: other.id,
            branch_id: t.south,
            held_from: new Date('2026-10-10T18:55:00Z'),
          })
          .execute();
      });
      const save = started(() => t.postStudent(t.north, body({ grade: 4 })));
      await expect.poll(() => blockedBy(held.pid), { timeout: 20_000, interval: 50 }).toBe(true);
      held.release();
      await held.done;
      const response = await save;
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      expect(studentDetailSchema.parse(response.body).uid).toBe(
        await numbered(4, before.last_number + 2),
      );
    });

    /**
     * Review correction 2: an edit that enters the contract and a placement into a first class
     * of one student, in both orders: both commit, one UID is given, the count moves by one.
     */
    it.each(['edit first', 'placement first'] as const)(
      'gives one UID to a student whose contract and first class are saved at the same moment (%s)',
      async (order) => {
        const student = await create({
          grade: 3,
          startsOn: '2026-11-02',
          classId: null,
          contract: null,
        });
        const third = await t.classOf(t.north, 3, '2026-11-02');
        const before = await setOf(3);
        const version = (await detail(student.id)).version;
        // A third transaction holds the student; the two routes queue behind it in order.
        const gate = await holdOpen([t.north], async (transaction) => {
          await transaction
            .selectFrom('students')
            .select('id')
            .where('id', '=', student.id)
            .forUpdate()
            .execute();
        });
        const edit = () =>
          started(() =>
            editContract(student, { number: `UG-RACE-${order}`, signedOn: '2026-10-01' }),
          );
        const place = () =>
          started(() =>
            t.post(`/api/classes/${String(third)}/members`, t.north, {
              students: [{ id: student.id, version }],
              from: '2026-11-02',
            }),
          );
        // The first route waits for the gate, the second for the gate or the first route.
        const waiting = async (n: number) =>
          expect
            .poll(
              async () => {
                const found = await sql<{ n: number }>`
                  select count(*)::int as n from pg_stat_activity a
                  where a.datname = current_database()
                    and cardinality(pg_blocking_pids(a.pid)) > 0
                    and a.pid <> ${gate.pid}::int
                `.execute(t.database.migrator);
                return found.rows[0]?.n ?? 0;
              },
              { timeout: 20_000, interval: 50 },
            )
            .toBeGreaterThanOrEqual(n);
        const first = order === 'edit first' ? edit() : place();
        await waiting(1);
        const second = order === 'edit first' ? place() : edit();
        await waiting(2);
        gate.release();
        await gate.done;
        const [a, b] = await Promise.all([first, second]);
        expect([a.status, b.status].sort(), JSON.stringify([a.body, b.body])).toEqual(
          [200, 201].sort(),
        );
        expect((await detail(student.id)).uid).toBe(await numbered(3, before.last_number + 1));
        expect((await setOf(3)).last_number).toBe(before.last_number + 1);
        expect(await t.entries('student.uid_given', student.id)).toHaveLength(1);
      },
    );
  });

  describe('the other saves that complete a record (plan decision 5)', () => {
    it('gives the UID at the restore of a graduate who has a contract and no class', async () => {
      const student = await create({ contract: null });
      // A graduate of the year close (as `student-statuses.test.ts` writes one): no class row, and
      // a contract entered before (by the migrator, so that no save gave a UID).
      await t.database.migrator
        .deleteFrom('class_memberships')
        .where('student_id', '=', student.id)
        .execute();
      await t.database.migrator
        .updateTable('student_contracts')
        .set({ number: 'UG-GRADUATE', signed_on: '2026-08-20' })
        .where('student_id', '=', student.id)
        .execute();
      await t.database.migrator
        .updateTable('student_statuses')
        .set({ valid_until: '2026-10-01' })
        .where('student_id', '=', student.id)
        .execute();
      await t.database.migrator
        .insertInto('student_statuses')
        .values({
          student_id: student.id,
          branch_id: t.north,
          status: 'graduated',
          valid_from: '2026-10-01',
          cause: 'graduation',
        })
        .execute();
      expect((await detail(student.id)).uid).toBeNull();
      const before = await setOf(7);
      const restored = await t.post(`/api/people/students/${student.id}/restore`, t.north, {
        from: '2026-10-05',
        classId: await t.classOf(t.north, 7, '2026-10-05'),
        reason: 'Graduated by mistake.',
        version: (await detail(student.id)).version,
      });
      expect(restored.status, JSON.stringify(restored.body)).toBe(200);
      expect(studentDetailSchema.parse(restored.body).uid).toBe(
        await numbered(7, before.last_number + 1),
      );
    });

    it('gives the UID at the acceptance of a branch move into a class', async () => {
      // A student of the south with no class row and a contract, written by the migrator so that
      // no save gave a UID (the shape of a record whose class rows a merge left behind).
      const created = await create({ contract: null }, t.south);
      await t.database.migrator
        .deleteFrom('class_memberships')
        .where('student_id', '=', created.id)
        .execute();
      await t.database.migrator
        .updateTable('student_contracts')
        .set({ number: 'UG-MOVE', signed_on: '2026-08-20' })
        .where('student_id', '=', created.id)
        .execute();
      const student = await detail(created.id, t.south);
      expect(student.uidWaiting).toBe('class');
      const released = await t.post(`/api/people/students/${student.id}/branch-move`, t.south, {
        toBranchId: t.north,
        // Today: a release is accepted from its date on.
        from: '2026-10-10',
        version: student.version,
      });
      expect(released.status, JSON.stringify(released.body)).toBe(200);
      const moveId = studentDetailSchema.parse(released.body).branchMove?.id;
      expect(moveId).toBeDefined();
      const before = await setOf(7);
      const accepted = await t.post(`/api/people/branch-moves/${String(moveId)}/accept`, t.north, {
        classId: await t.classOf(t.north, 7, '2026-10-10'),
        groups: [],
      });
      expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
      expect(studentDetailSchema.parse(accepted.body).uid).toBe(
        await numbered(7, before.last_number + 1),
      );
      const [entry] = await t.entries('student.uid_given', student.id);
      expect(entry).toMatchObject({ branch_id: t.north });
    });
  });

  describe('who reads what the record waits for (task 11.10, plan decision 14)', () => {
    it('answers it to the readers of the contract and null to the other readers of the record', async () => {
      const student = await create({ contract: null });
      const signedIn = async (role: string, last: string) => {
        const browser = await t.kit.fullSession('Shahnoza', last);
        await t.kit.giveRole(browser.account.id, { role: role as never, branchId: t.north });
        return browser.cookie;
      };
      const read = async (cookie: string) => {
        const response = await t.get(`/api/people/students/${student.id}`, t.north, cookie);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        return studentDetailSchema.parse(response.body).uidWaiting;
      };
      expect(await read(t.admin)).toBe('contract');
      expect(await read(t.vicePrincipal)).toBe('contract');
      expect(await read(t.principal)).toBe('contract');
      // Readers of the record without the Financial group (`edge/people-roles-accounts`).
      expect(await read(await signedIn('spiritual_vice_principal', 'Rahmonova'))).toBeNull();
      expect(await read(await signedIn('head_teacher', 'Sodiqova'))).toBeNull();
    });
  });

  describe('the table of the sets', () => {
    it('answers the twelve sets of `04` to the Super Admin', async () => {
      const response = await t.get('/api/setup/uid-sets', '');
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const sets = uidSetListSchema.parse(response.body).sets;
      expect(sets.map((set) => [set.grade, set.set])).toEqual([
        [0, '26-XXX'],
        [1, '2601XXX'],
        [2, '2602XXX'],
        [3, '2603XXX'],
        [4, '2604XXX'],
        [5, '2605XXX'],
        [6, '2606XXX'],
        [7, '2607XXX'],
        [8, '2507XXX'],
        [9, '2407XXX'],
        [10, '2307XXX'],
        [11, '2308XXX'],
      ]);
      expect(sets.find((set) => set.grade === 0)).toMatchObject({ lastGiven: '26-070', left: 929 });
    });
  });
});
