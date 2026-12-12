import { transferDateListSchema, transferDateSchema, type TransferDateList } from '@sodiq/shared';
import { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ClassesKit } from '../../testing/classes-kit.js';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { relativesInput } from '../../testing/relatives-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';

const refusedWith = (response: Response, status: number, code: string) => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  expect(errorCode(response)).toBe(code);
};

const listOf = (response: Response): TransferDateList => {
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return transferDateListSchema.parse(response.body);
};

// The kit's clock: 23:55 on Saturday 10 October 2026 in Tashkent; Sunday is a day off.
const MONDAY = '2026-10-12';
const TUESDAY = '2026-10-13';

// All names are invented. docs/spec/03-school-setup.md, Transfer dates (owner, 12 December
// 2026): "Each branch has, for each academic year, a list of transfer dates ... The Academic
// Vice Principal and the Super Admin add and remove them; each is a school day of the year's
// calendar, today or later. A date on which a Head Tutor move is scheduled cannot be removed:
// the refusal lists those moves. The list is shown to the Head Tutor in the move dialog. Every
// change is audited." edge/students-classes-groups: "A transfer date is removed while Head Tutor
// moves are scheduled on it. Refused, listing the moves". Task 11.62, pull request #477.
describe('transfer dates', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let year: string;
  let southYear: string;
  let headTutor: string;

  const get = (path: string, cookie = t.vicePrincipal) => t.get(path, t.north, cookie);
  const post = (path: string, body: object = {}, cookie = t.vicePrincipal) =>
    t.post(path, t.north, body, cookie);

  const add = (date: string, cookie = t.vicePrincipal, academicYearId = year) =>
    post('/api/setup/transfer-dates', { academicYearId, date }, cookie);

  const added = async (date: string): Promise<string> => {
    const response = await add(date);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return transferDateSchema.parse(response.body).id;
  };

  const rowsOf = () =>
    Promise.all([
      t.database.migrator.selectFrom('transfer_dates').selectAll().orderBy('id').execute(),
      t.auditCount(),
    ]);

  beforeAll(async () => {
    t = await dayTemplatesKit();
    classes = new ClassesKit(t.database.migrator);
    year = await classes.year(t.north);
    southYear = await classes.year(t.south);
    const browser = await t.kit.fullSession('Malika', 'Yusupova');
    await t.kit.giveRole(browser.account.id, { role: 'head_tutor', branchId: t.north });
    headTutor = browser.cookie;
  });

  afterAll(async () => {
    await t.close();
  });

  it('lets the Academic Vice Principal add a date, lists it to the Head Tutor, and audits the change', async () => {
    const response = await add(MONDAY);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const date = transferDateSchema.parse(response.body);
    expect(date).toMatchObject({ academicYearId: year, date: MONDAY, scheduledMoves: 0 });
    const [entry] = await t.entries('transfer_date.add', date.id);
    expect(entry).toMatchObject({
      assignment_id: t.viceAssignment,
      request_id: response.headers['x-request-id'],
      new_value: { academicYearId: year, date: MONDAY },
    });
    const list = listOf(await get('/api/setup/transfer-dates', headTutor));
    expect(list).toMatchObject({ academicYearId: year, canEdit: false, today: '2026-10-10' });
    expect(list.dates.map((one) => one.date)).toContain(MONDAY);
    expect(listOf(await get(`/api/setup/transfer-dates?academicYearId=${year}`)).canEdit).toBe(
      true,
    );
    // The Super Admin adds one too.
    expect((await add(TUESDAY, t.admin)).status).toBe(201);
  });

  it('refuses a date that is not a school day, a past date, one outside the year and one already there, writing nothing', async () => {
    await added('2026-10-14');
    const before = await rowsOf();
    refusedWith(await add('2026-10-11'), 409, 'transfer_date_not_school_day');
    refusedWith(await add('2026-10-09'), 409, 'transfer_date_past');
    refusedWith(await add('2026-06-15'), 409, 'transfer_date_outside_year');
    const twice = await add('2026-10-14');
    refusedWith(twice, 409, 'already_exists');
    expect(await rowsOf()).toEqual(before);
  });

  it('refuses the Head Tutor and a Teacher the add and the removal, writing nothing', async () => {
    const id = await added('2026-10-15');
    const before = await rowsOf();
    refusedWith(await add('2026-10-16', headTutor), 403, 'permission_denied');
    refusedWith(
      await post(`/api/setup/transfer-dates/${id}/remove`, {}, headTutor),
      403,
      'permission_denied',
    );
    refusedWith(await add('2026-10-16', t.teacher), 403, 'permission_denied');
    refusedWith(await get('/api/setup/transfer-dates', t.teacher), 403, 'permission_denied');
    expect(await rowsOf()).toEqual(before);
  });

  it('answers 404 for a year or a date of another branch and an unknown one, writing nothing', async () => {
    const southDate = await t.post(
      '/api/setup/transfer-dates',
      t.south,
      { academicYearId: southYear, date: MONDAY },
      t.admin,
    );
    expect(southDate.status, JSON.stringify(southDate.body)).toBe(201);
    const southId = transferDateSchema.parse(southDate.body).id;
    const before = await rowsOf();
    for (const academicYearId of [southYear, UNKNOWN]) {
      refusedWith(await add('2026-10-19', t.vicePrincipal, academicYearId), 404, 'not_found');
      refusedWith(
        await get(`/api/setup/transfer-dates?academicYearId=${academicYearId}`),
        404,
        'not_found',
      );
    }
    for (const id of [southId, UNKNOWN]) {
      refusedWith(await post(`/api/setup/transfer-dates/${id}/remove`), 404, 'not_found');
      // The Super Admin, whose transaction may see every branch, too.
      refusedWith(
        await post(`/api/setup/transfer-dates/${id}/remove`, {}, t.admin),
        404,
        'not_found',
      );
    }
    refusedWith(await add('2026-10-19', t.admin, southYear), 404, 'not_found');
    expect(await rowsOf()).toEqual(before);
    // A misspelled query field is refused, never dropped.
    refusedWith(await get(`/api/setup/transfer-dates?yearId=${year}`), 400, 'validation_failed');
  });

  it('refuses the removal of a date with a scheduled Head Tutor move, listing it, and removes it once the move is cancelled', async () => {
    const id = await added('2026-10-20');
    const oxford = await classes.schoolClass(t.north, year, { grade: 7 });
    const yale = await classes.schoolClass(t.north, year, { grade: 7 });
    const created = await post('/api/people/students', {
      uid: '2607801',
      firstName: 'Gulchehra',
      lastName: 'Toshpulatova',
      paternalName: null,
      sex: 'female',
      birthDate: '2013-03-03',
      grade: 7,
      startsOn: '2026-09-02',
      documentType: null,
      documentNumber: null,
      jshshir: null,
      phone: null,
      email: null,
      address: null,
      region: null,
      previousSchool: null,
      diagnosticScore: null,
      scholarship: { type: 'none', coverage: null, amount: null },
      consentSignedOn: null,
      contract: { number: 'TD-2026/1', signedOn: '2026-08-20' },
      relatives: relativesInput(),
      classId: oxford,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const student = created.body as { id: string; version: number };
    const moved = await post(
      '/api/classes/transfers',
      { studentId: student.id, version: student.version, toClassId: yale, from: '2026-10-20' },
      headTutor,
    );
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    const move = await t.database.migrator
      .selectFrom('student_moves')
      .select('id')
      .where('student_id', '=', student.id)
      .executeTakeFirstOrThrow();
    expect(
      listOf(await get('/api/setup/transfer-dates')).dates.find((one) => one.id === id),
    ).toMatchObject({ scheduledMoves: 1 });
    const before = await rowsOf();
    const refused = await post(`/api/setup/transfer-dates/${id}/remove`);
    refusedWith(refused, 409, 'transfer_date_has_moves');
    expect((refused.body as { error: { details: unknown[] } }).error.details).toMatchObject([
      {
        recordId: move.id,
        transferMove: { studentId: student.id, studentName: 'Toshpulatova Gulchehra' },
      },
    ]);
    expect(await rowsOf()).toEqual(before);
    const fresh = (await get(`/api/people/students/${student.id}`)).body as { version: number };
    expect(
      (
        await post(
          `/api/classes/transfers/${move.id}/cancel`,
          { version: fresh.version },
          headTutor,
        )
      ).status,
    ).toBe(200);
    const removed = await post(`/api/setup/transfer-dates/${id}/remove`);
    expect(listOf(removed).dates.map((one) => one.id)).not.toContain(id);
    const [entry] = await t.entries('transfer_date.remove', id);
    expect(entry).toMatchObject({
      assignment_id: t.viceAssignment,
      request_id: removed.headers['x-request-id'],
      old_value: { academicYearId: year, date: '2026-10-20' },
    });
    // A removed date answers 404, and can be added again.
    refusedWith(await post(`/api/setup/transfer-dates/${id}/remove`), 404, 'not_found');
    expect((await add('2026-10-20')).status).toBe(201);
  });

  it('removes a date whose Head Tutor move has already begun, and lists the change in the setup group of the audit log', async () => {
    // A school that works on Saturdays, so that today (a Saturday) can be a transfer date.
    await t.database.migrator
      .updateTable('branches')
      .set({ working_weekdays: [1, 2, 3, 4, 5, 6] })
      .where('id', '=', t.north)
      .execute();
    const id = await added('2026-10-10');
    const oxford = await classes.schoolClass(t.north, year, { grade: 7 });
    const yale = await classes.schoolClass(t.north, year, { grade: 7 });
    const created = await post('/api/people/students', {
      uid: '2607802',
      firstName: 'Dildora',
      lastName: 'Mahmudova',
      paternalName: null,
      sex: 'female',
      birthDate: '2013-04-04',
      grade: 7,
      startsOn: '2026-09-02',
      documentType: null,
      documentNumber: null,
      jshshir: null,
      phone: null,
      email: null,
      address: null,
      region: null,
      previousSchool: null,
      diagnosticScore: null,
      scholarship: { type: 'none', coverage: null, amount: null },
      consentSignedOn: null,
      contract: { number: 'TD-2026/2', signedOn: '2026-08-20' },
      relatives: relativesInput(),
      classId: oxford,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const student = created.body as { id: string; version: number };
    const moved = await post(
      '/api/classes/transfers',
      { studentId: student.id, version: student.version, toClassId: yale, from: '2026-10-10' },
      headTutor,
    );
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    // A move of today has begun: it is not counted on the date and does not hold it.
    expect(
      listOf(await get('/api/setup/transfer-dates')).dates.find((one) => one.id === id),
    ).toMatchObject({ scheduledMoves: 0 });
    expect(
      listOf(await post(`/api/setup/transfer-dates/${id}/remove`)).dates.map((one) => one.id),
    ).not.toContain(id);
    const log = await get('/api/audit/entries?group=setup');
    expect(log.status, JSON.stringify(log.body)).toBe(200);
    const actions = (
      log.body as { entries: { action: string; record: { id: string } | null }[] }
    ).entries
      .filter((entry) => entry.record?.id === id)
      .map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['transfer_date.add', 'transfer_date.remove']));
  });
});
