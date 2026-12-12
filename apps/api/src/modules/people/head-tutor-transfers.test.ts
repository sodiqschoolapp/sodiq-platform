import { studentDetailSchema, studentHistorySchema, type StudentDetail } from '@sodiq/shared';
import { sql } from 'kysely';
import { type Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { relativesInput } from '../../testing/relatives-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';

const refusedWith = (response: Response, status: number, code: string) => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  expect(errorCode(response)).toBe(code);
};

const ok = (response: Response): StudentDetail => {
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return studentDetailSchema.parse(response.body);
};

// The clock of the kit: 23:55 on Saturday 10 October 2026 in Tashkent.
const NOW = '2026-10-10T23:55:00+05:00';
const TODAY = '2026-10-10';
const MONDAY = '2026-10-12';
const TUESDAY = '2026-10-13';
const WEDNESDAY = '2026-10-14';
const THURSDAY = '2026-10-15';

// All names are invented. docs/spec/04-people.md, Movements, Class transfers by the Head Tutor
// (owner, 12 December 2026): "The Head Tutor moves an active student of the branch from the
// student's class to another class of the same grade of the branch ... The effective date must
// be one of the branch's transfer dates that is today or later ... at most twice in an academic
// year ... a scheduled move counts, a cancelled or undone one does not, and the moves of the
// Academic Vice Principal and the Super Admin neither count nor are limited. The Head Tutor
// changes or cancels a scheduled Head Tutor move until its date; backdating, an undo after the
// date, a move to another grade and a first placement stay with the Academic Vice Principal. The
// profile's History tab names who made each move." edge/students-classes-groups, the four Head
// Tutor rows. Task 11.62, pull request #477, with corrections 1 to 5 of the plan review.
describe('class transfers by the Head Tutor', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let year: string;
  let southYear: string;
  let headTutor: string;
  let headTutorAccount: string;
  let headTutorAssignment: string;
  let secondHeadTutor: string;
  let count = 0;

  const get = (path: string, cookie = t.vicePrincipal) => t.get(path, t.north, cookie);
  const post = (path: string, body: object = {}, cookie = t.vicePrincipal) =>
    t.post(path, t.north, body, cookie);

  async function signedIn(first: string, last: string) {
    const browser = await t.kit.fullSession(first, last);
    await t.kit.giveRole(browser.account.id, { role: 'head_tutor', branchId: t.north });
    return browser;
  }

  /** A new student of the grade in the class from 2 September (or with no class, from a date). */
  async function pupil(
    classId: string | null,
    grade = 7,
    startsOn = '2026-09-02',
    branch = t.north,
  ): Promise<StudentDetail> {
    count += 1;
    const response = await t.post(
      '/api/people/students',
      branch,
      {
        uid: String(2607700 + count),
        firstName: 'Shahnoza',
        lastName: `Qodirova${'h'.repeat(count % 9)}${String.fromCharCode(97 + (count % 26))}`,
        paternalName: null,
        sex: 'female',
        birthDate: `2013-05-${String((count % 28) + 1).padStart(2, '0')}`,
        grade,
        startsOn,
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
        contract: { number: `HT-2026/${String(count)}`, signedOn: '2026-08-20' },
        relatives: relativesInput(),
        ...(classId === null ? {} : { classId }),
      },
      branch === t.north ? t.vicePrincipal : t.admin,
    );
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return studentDetailSchema.parse(response.body);
  }

  const fresh = async (id: string, cookie = t.vicePrincipal): Promise<StudentDetail> =>
    ok(await get(`/api/people/students/${id}`, cookie));

  const schoolClass = (grade = 7) => classes.schoolClass(t.north, year, { grade });

  const transfer = async (
    student: string,
    toClassId: string,
    from: string,
    cookie = headTutor,
    branch = t.north,
  ) =>
    t.post(
      '/api/classes/transfers',
      branch,
      { studentId: student, version: (await fresh(student)).version, toClassId, from },
      cookie,
    );

  const change = async (
    student: string,
    move: string,
    toClassId: string,
    from: string,
    cookie = headTutor,
  ) =>
    post(
      `/api/classes/transfers/${move}/change`,
      { version: (await fresh(student)).version, toClassId, from },
      cookie,
    );

  const cancel = async (student: string, move: string, cookie = headTutor) =>
    post(
      `/api/classes/transfers/${move}/cancel`,
      { version: (await fresh(student)).version },
      cookie,
    );

  /** A transfer date of the branch, added by the Academic Vice Principal. */
  async function transferDate(date: string, branch = t.north, yearId = year): Promise<string> {
    const response = await t.post(
      '/api/setup/transfer-dates',
      branch,
      { academicYearId: yearId, date },
      branch === t.north ? t.vicePrincipal : t.admin,
    );
    if (response.status === 409 && errorCode(response) === 'already_exists') {
      const found = await t.database.migrator
        .selectFrom('transfer_dates')
        .select('id')
        .where('branch_id', '=', branch)
        .where('on_date', '=', date)
        .where('removed_at', 'is', null)
        .executeTakeFirstOrThrow();
      return found.id;
    }
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return (response.body as { id: string }).id;
  }

  const movesOf = (student: string) =>
    t.database.migrator
      .selectFrom('student_moves')
      .selectAll()
      .where('student_id', '=', student)
      .orderBy('made_at')
      .orderBy('id')
      .execute();

  /** Every row of the tables a move writes, in both branches, and the log. */
  const rowsOf = () =>
    Promise.all([
      t.database.migrator.selectFrom('student_moves').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('class_memberships').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('group_memberships').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('transfer_dates').selectAll().orderBy('id').execute(),
      t.auditCount(),
    ]);

  /**
   * A Head Tutor move that has begun: dated today, a transfer date ("today" under the rule for a
   * transfer saved the same day: the student has no entries today).
   */
  async function doneMove(student: string, toClassId: string): Promise<string> {
    await transferDate(TODAY);
    ok(await transfer(student, toClassId, TODAY));
    const last = (await movesOf(student)).at(-1);
    if (last === undefined) throw new Error('No move.');
    return last.id;
  }

  /** How many backends of the test database the held transaction `pid` blocks right now. */
  async function blockedBy(pid: number): Promise<number> {
    const found = await sql<{ waiting: number }>`
      select count(*)::int as waiting from pg_stat_activity
      where datname = current_database() and ${pid}::int = any(pg_blocking_pids(pid))
    `.execute(t.database.migrator);
    return found.rows[0]?.waiting ?? 0;
  }

  /** How many backends wait behind the held transaction `pid`, directly or behind one it blocks. */
  async function queuedBehind(pid: number): Promise<number> {
    const found = await sql<{ waiting: number }>`
      with first as (
        select pid from pg_stat_activity
        where datname = current_database() and ${pid}::int = any(pg_blocking_pids(pid))
      )
      select count(*)::int as waiting from pg_stat_activity
      where datname = current_database()
        and pg_blocking_pids(pid) && (array[${pid}::int] || array(select pid from first))
    `.execute(t.database.migrator);
    return found.rows[0]?.waiting ?? 0;
  }

  /** Starts a request at once (a supertest request runs only once awaited). */
  const started = (request: () => Promise<Response>) =>
    new Promise<Response>((resolve, reject) => {
      request().then(resolve, reject);
    });

  /** A Head Tutor move as the route writes it, in a held transaction (the student locked first). */
  const writeHeadTutorMove = async (
    transaction: Transaction,
    student: string,
    fromClassId: string,
    toClassId: string,
    from: string,
  ) => {
    await transaction
      .selectFrom('students')
      .select('id')
      .where('id', '=', student)
      .forUpdate()
      .execute();
    await transaction
      .insertInto('student_moves')
      .values({
        branch_id: t.north,
        student_id: student,
        kind: 'class',
        from_class_id: fromClassId,
        to_class_id: toClassId,
        effective_on: from,
        made_at: new Date(NOW),
        made_by: headTutorAccount,
        head_tutor_assignment_id: headTutorAssignment,
      })
      .execute();
  };

  /** Runs `work` in a transaction of the application that stays open until released. */
  async function holdOpen(work: (transaction: Transaction) => Promise<void>) {
    let pid = 0;
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let ready: () => void = () => undefined;
    const isReady = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const done = t.app
      .get(Transactions)
      .run([t.north], async (transaction) => {
        await work(transaction);
        pid =
          (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)).rows[0]
            ?.pid ?? 0;
        ready();
        await released;
      })
      .catch((error: unknown) => error);
    await Promise.race([isReady, done]);
    return { release, done, pid: () => pid };
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    classes = new ClassesKit(t.database.migrator);
    year = await classes.year(t.north);
    southYear = await classes.year(t.south);
    // A school that works on Saturdays, so that today (a Saturday) can be a transfer date.
    await t.database.migrator
      .updateTable('branches')
      .set({ working_weekdays: [1, 2, 3, 4, 5, 6] })
      .where('id', '=', t.north)
      .execute();
    const one = await signedIn('Malika', 'Yusupova');
    headTutor = one.cookie;
    headTutorAccount = one.account.id;
    headTutorAssignment = (
      await t.database.migrator
        .selectFrom('assignments')
        .select('id')
        .where('account_id', '=', headTutorAccount)
        .where('role', '=', 'head_tutor')
        .executeTakeFirstOrThrow()
    ).id;
    secondHeadTutor = (await signedIn('Feruza', 'Nazarova')).cookie;
  });

  afterEach(() => {
    t.clock.set(NOW);
  });

  afterAll(async () => {
    await t.close();
  });

  it('lets the Head Tutor move a student on a transfer date, and names who moved', async () => {
    await transferDate(MONDAY);
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const one = await pupil(oxford);
    const before = await fresh(one.id, headTutor);
    expect(before).toMatchObject({
      canMoveClass: true,
      classMoveRule: 'head_tutor',
      headTutorMovesLeft: 2,
      canMoveInPast: false,
    });
    expect(before.transferDates).toContain(MONDAY);
    const response = await transfer(one.id, yale, MONDAY);
    const detail = ok(response);
    expect(detail.scheduledMoves).toMatchObject([
      {
        from: MONDAY,
        toClass: { id: yale },
        byHeadTutor: true,
        madeBy: { name: 'm.yusupova' },
      },
    ]);
    expect(detail.headTutorMovesLeft).toBe(1);
    const [move] = await movesOf(one.id);
    expect(move).toMatchObject({
      made_by: headTutorAccount,
      head_tutor_assignment_id: headTutorAssignment,
      effective_on: MONDAY,
    });
    const [entry] = await t.entries('student.class_transferred', one.id);
    expect(entry).toMatchObject({
      assignment_id: headTutorAssignment,
      request_id: response.headers['x-request-id'],
    });
    // The Academic Vice Principal's record: any rule, and the History names who moved (an
    // account without a staff record by its login, as the audit log names it).
    expect(await fresh(one.id)).toMatchObject({
      classMoveRule: 'any',
      headTutorMovesLeft: null,
      transferDates: [],
    });
    const history = studentHistorySchema.parse(
      (await get(`/api/people/students/${one.id}/history`)).body,
    );
    const line = history.lines.find((one) => one.kind === 'move' && one.move.id === move?.id);
    expect(line).toMatchObject({
      kind: 'move',
      move: { madeBy: { name: 'm.yusupova' }, byHeadTutor: true },
    });
  });

  it('refuses the Head Tutor a date that is not a transfer date, a removed one, one of another branch and a past date, writing nothing', async () => {
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const one = await pupil(oxford);
    const removed = await transferDate(THURSDAY);
    expect((await post(`/api/setup/transfer-dates/${removed}/remove`, {})).status).toBe(200);
    await transferDate(WEDNESDAY, t.south, southYear);
    const before = await rowsOf();
    refusedWith(await transfer(one.id, yale, '2026-10-16'), 409, 'transfer_date_not_open');
    refusedWith(await transfer(one.id, yale, THURSDAY), 409, 'transfer_date_not_open');
    refusedWith(await transfer(one.id, yale, WEDNESDAY), 409, 'transfer_date_not_open');
    // Backdating stays with the Academic Vice Principal.
    refusedWith(await transfer(one.id, yale, '2026-10-09'), 403, 'move_in_past');
    expect(await rowsOf()).toEqual(before);
    // The Academic Vice Principal moves on any date, past ones included.
    ok(await transfer(one.id, yale, '2026-10-09', t.vicePrincipal));
  });

  it('refuses the Head Tutor a class of another grade, a student with no class and one who left', async () => {
    await transferDate(MONDAY);
    const oxford = await schoolClass();
    const eighth = await schoolClass(8);
    const one = await pupil(oxford);
    const before = await rowsOf();
    refusedWith(await transfer(one.id, eighth, MONDAY), 409, 'class_grade_differs');
    expect(await rowsOf()).toEqual(before);
    // A first placement stays with the Academic Vice Principal.
    const unplaced = await pupil(null, 7, '2026-10-20');
    refusedWith(await transfer(unplaced.id, oxford, MONDAY), 409, 'move_no_membership');
    refusedWith(
      await post(
        `/api/classes/${oxford}/members`,
        { students: [{ id: unplaced.id, version: unplaced.version }], from: '2026-10-20' },
        headTutor,
      ),
      403,
      'permission_denied',
    );
    // A student who left on Friday is in no class on Monday.
    const yale = await schoolClass();
    const gone = await pupil(oxford);
    ok(
      await post(`/api/people/students/${gone.id}/leaving`, {
        lastDay: '2026-10-09',
        reason: 'The family moved.',
        version: (await fresh(gone.id)).version,
      }),
    );
    const beforeGone = await rowsOf();
    // Taken out of the class from the day after the last day: no class row holds Monday.
    refusedWith(await transfer(gone.id, yale, MONDAY), 409, 'move_no_membership');
    expect(await rowsOf()).toEqual(beforeGone);
  });

  it('refuses a third move in the year naming both earlier moves, counts no cancelled move and lets a Head Tutor change a move at the limit', async () => {
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const harvard = await schoolClass();
    const one = await pupil(oxford);
    // A Head Tutor move cancelled before its date does not count.
    await transferDate(TUESDAY);
    ok(await transfer(one.id, yale, TUESDAY));
    const [cancelled] = await movesOf(one.id);
    expect(ok(await cancel(one.id, cancelled?.id ?? UNKNOWN)).headTutorMovesLeft).toBe(2);
    // The first move has begun on Monday, the second is scheduled for Tuesday.
    const first = await doneMove(one.id, yale);
    ok(await transfer(one.id, harvard, TUESDAY));
    const second = (await movesOf(one.id)).at(-1)?.id;
    expect((await fresh(one.id, headTutor)).headTutorMovesLeft).toBe(0);
    // Another Head Tutor changes the scheduled one at the limit: the cancel runs before the count.
    await transferDate(WEDNESDAY);
    const changed = ok(await change(one.id, second ?? UNKNOWN, oxford, WEDNESDAY, secondHeadTutor));
    expect(changed.scheduledMoves).toMatchObject([{ from: WEDNESDAY, byHeadTutor: true }]);
    const live = changed.scheduledMoves[0]?.id;
    // A third move is refused, naming the two live moves with their dates.
    await transferDate(THURSDAY);
    const counted = await rowsOf();
    const third = await transfer(one.id, harvard, THURSDAY);
    refusedWith(third, 409, 'head_tutor_moves_used');
    expect((third.body as { error: { details: unknown[] } }).error.details).toMatchObject([
      { recordId: first, day: TODAY },
      { recordId: live, day: WEDNESDAY },
    ]);
    expect(await rowsOf()).toEqual(counted);
    // The Academic Vice Principal's change of it writes a move of no limit, not counted.
    const avp = ok(await change(one.id, live ?? UNKNOWN, harvard, '2026-10-16', t.vicePrincipal));
    expect(avp.scheduledMoves).toMatchObject([{ from: '2026-10-16', byHeadTutor: false }]);
    expect((await fresh(one.id, headTutor)).headTutorMovesLeft).toBe(1);
  });

  it('refuses the Head Tutor the change, the cancel and the undo of a move the Academic Vice Principal made', async () => {
    await transferDate(MONDAY);
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const one = await pupil(oxford);
    ok(await transfer(one.id, yale, '2026-10-16', t.vicePrincipal));
    const [move] = await movesOf(one.id);
    if (move === undefined) throw new Error('No move.');
    expect(move.head_tutor_assignment_id).toBeNull();
    expect(move.made_by).not.toBeNull();
    const before = await rowsOf();
    refusedWith(await change(one.id, move.id, oxford, MONDAY), 403, 'move_not_head_tutors');
    refusedWith(await cancel(one.id, move.id), 403, 'move_not_head_tutors');
    expect(await rowsOf()).toEqual(before);
    // The undo of a move that has begun stays with the Academic Vice Principal.
    const two = await pupil(oxford);
    const begun = await doneMove(two.id, yale);
    refusedWith(
      await post(
        `/api/classes/transfers/${begun}/undo`,
        { version: (await fresh(two.id)).version, reason: 'By mistake.' },
        headTutor,
      ),
      403,
      'permission_denied',
    );
  });

  it("lets the Academic Vice Principal change a Head Tutor's move to any date, the new move not counted", async () => {
    await transferDate(MONDAY);
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const one = await pupil(oxford);
    ok(await transfer(one.id, yale, MONDAY));
    const [move] = await movesOf(one.id);
    const changed = ok(
      await change(one.id, move?.id ?? UNKNOWN, yale, '2026-10-20', t.vicePrincipal),
    );
    expect(changed.scheduledMoves).toMatchObject([{ from: '2026-10-20', byHeadTutor: false }]);
    expect((await fresh(one.id, headTutor)).headTutorMovesLeft).toBe(2);
  });

  it('answers 404 to the Head Tutor for a student, a class and a move of another branch or unknown, writing nothing', async () => {
    await transferDate(MONDAY);
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const one = await pupil(oxford);
    const southClass = await classes.schoolClass(t.south, southYear, { grade: 7 });
    const southStudent = await pupil(southClass, 7, '2026-09-02', t.south);
    ok(await transfer(one.id, yale, MONDAY));
    const [move] = await movesOf(one.id);
    // A scheduled move of the South branch, made by the Super Admin there.
    const southYale = await classes.schoolClass(t.south, southYear, { grade: 7 });
    ok(
      await t.post(
        '/api/classes/transfers',
        t.south,
        {
          studentId: southStudent.id,
          version: southStudent.version,
          toClassId: southYale,
          from: '2026-10-16',
        },
        t.admin,
      ),
    );
    const southMove = (await movesOf(southStudent.id))[0]?.id ?? UNKNOWN;
    const before = await rowsOf();
    const version = (await fresh(one.id)).version;
    for (const body of [
      { studentId: one.id, version, toClassId: southClass, from: MONDAY },
      { studentId: one.id, version, toClassId: UNKNOWN, from: MONDAY },
      { studentId: southStudent.id, version: 0, toClassId: yale, from: MONDAY },
      { studentId: UNKNOWN, version: 0, toClassId: yale, from: MONDAY },
    ]) {
      refusedWith(await post('/api/classes/transfers', body, headTutor), 404, 'not_found');
    }
    for (const id of [southMove, UNKNOWN]) {
      refusedWith(
        await post(
          `/api/classes/transfers/${id}/change`,
          { version, toClassId: oxford, from: MONDAY },
          headTutor,
        ),
        404,
        'not_found',
      );
      refusedWith(
        await post(`/api/classes/transfers/${id}/cancel`, { version }, headTutor),
        404,
        'not_found',
      );
    }
    refusedWith(
      await post(
        `/api/classes/transfers/${move?.id ?? UNKNOWN}/change`,
        { version, toClassId: southClass, from: MONDAY },
        headTutor,
      ),
      404,
      'not_found',
    );
    expect(await rowsOf()).toEqual(before);
  });

  it('gives the second of two Head Tutors moving one student at the same moment "student changed, reload"', async () => {
    await transferDate(MONDAY);
    await transferDate(TUESDAY);
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const one = await pupil(oxford);
    const version = (await fresh(one.id)).version;
    const gate = await holdOpen(async (transaction) => {
      await transaction
        .selectFrom('students')
        .select('id')
        .where('id', '=', one.id)
        .forUpdate()
        .execute();
    });
    const send = (from: string, cookie: string) =>
      started(() =>
        post(
          '/api/classes/transfers',
          { studentId: one.id, version, toClassId: yale, from },
          cookie,
        ),
      );
    const first = send(MONDAY, headTutor);
    await expect.poll(() => blockedBy(gate.pid()), { timeout: 20_000, interval: 50 }).toBe(1);
    const second = send(TUESDAY, secondHeadTutor);
    await expect.poll(() => queuedBehind(gate.pid()), { timeout: 20_000, interval: 50 }).toBe(2);
    gate.release();
    expect(await gate.done).toBeUndefined();
    ok(await first);
    refusedWith(await second, 409, 'student_changed');
  });

  it('refuses the limit to a Head Tutor move that waits for another one being written for the student', async () => {
    await transferDate(TUESDAY);
    await transferDate(WEDNESDAY);
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const harvard = await schoolClass();
    const one = await pupil(oxford);
    await doneMove(one.id, yale);
    const version = (await fresh(one.id)).version;
    // The held side writes the second Head Tutor move of the year, as the route does.
    const held = await holdOpen((transaction) =>
      writeHeadTutorMove(transaction, one.id, yale, harvard, TUESDAY),
    );
    const request = started(() =>
      post(
        '/api/classes/transfers',
        { studentId: one.id, version, toClassId: oxford, from: WEDNESDAY },
        headTutor,
      ),
    );
    await expect.poll(() => blockedBy(held.pid()), { timeout: 20_000, interval: 50 }).toBe(1);
    held.release();
    expect(await held.done).toBeUndefined();
    refusedWith(await request, 409, 'head_tutor_moves_used');
  });

  it('makes a removal of a date and a Head Tutor move on it meet on the date, in both orders', async () => {
    const oxford = await schoolClass();
    const yale = await schoolClass();
    // The removal first: the move waits on the date and is refused by the database.
    const first = await transferDate('2026-10-22');
    const one = await pupil(oxford);
    const version = (await fresh(one.id)).version;
    const removing = await holdOpen(async (transaction) => {
      await transaction
        .updateTable('transfer_dates')
        .set({ removed_by: headTutorAccount, removed_at: new Date(NOW) })
        .where('id', '=', first)
        .execute();
    });
    const move = started(() =>
      post(
        '/api/classes/transfers',
        { studentId: one.id, version, toClassId: yale, from: '2026-10-22' },
        headTutor,
      ),
    );
    await expect.poll(() => blockedBy(removing.pid()), { timeout: 20_000, interval: 50 }).toBe(1);
    removing.release();
    expect(await removing.done).toBeUndefined();
    refusedWith(await move, 409, 'transfer_date_not_open');
    expect(await movesOf(one.id)).toEqual([]);
    // The move first: the removal waits on the date and is refused, listing the move.
    const second = await transferDate('2026-10-23');
    const two = await pupil(oxford);
    const moving = await holdOpen((transaction) =>
      writeHeadTutorMove(transaction, two.id, oxford, yale, '2026-10-23'),
    );
    const removal = started(() => post(`/api/setup/transfer-dates/${second}/remove`));
    await expect.poll(() => blockedBy(moving.pid()), { timeout: 20_000, interval: 50 }).toBe(1);
    moving.release();
    expect(await moving.done).toBeUndefined();
    const refused = await removal;
    refusedWith(refused, 409, 'transfer_date_has_moves');
    expect((refused.body as { error: { details: unknown[] } }).error.details).toMatchObject([
      { transferMove: { studentId: two.id } },
    ]);
  });

  it("lets another Head Tutor cancel a Head Tutor's move", async () => {
    await transferDate(MONDAY);
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const one = await pupil(oxford);
    ok(await transfer(one.id, yale, MONDAY));
    const [move] = await movesOf(one.id);
    const answer = ok(await cancel(one.id, move?.id ?? UNKNOWN, secondHeadTutor));
    expect(answer.scheduledMoves).toEqual([]);
    expect(answer.headTutorMovesLeft).toBe(2);
  });

  it('lets the Super Admin move on any date at the limit, the move not counted', async () => {
    await transferDate(TUESDAY);
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const harvard = await schoolClass();
    const one = await pupil(oxford);
    await doneMove(one.id, yale);
    ok(await transfer(one.id, harvard, TUESDAY));
    const live = (await movesOf(one.id)).at(-1)?.id ?? UNKNOWN;
    expect((await fresh(one.id, headTutor)).headTutorMovesLeft).toBe(0);
    // At the limit, a change to a date that is no transfer date, then a move dated in the past.
    const changed = ok(await change(one.id, live, oxford, '2026-10-17', t.admin));
    expect(changed.scheduledMoves).toMatchObject([{ from: '2026-10-17', byHeadTutor: false }]);
    const two = await pupil(oxford);
    ok(await transfer(two.id, yale, '2026-10-05', t.admin));
    expect((await movesOf(two.id))[0]).toMatchObject({ head_tutor_assignment_id: null });
    expect((await fresh(two.id, headTutor)).headTutorMovesLeft).toBe(2);
  });

  it('decides the rule from every assignment: a Head Tutor who is also the Academic Vice Principal of another branch stays limited, one who is also the Super Admin is not', async () => {
    const oxford = await schoolClass();
    const yale = await schoolClass();
    const both = await t.kit.completeSession('Zuhra', 'Abdullayeva');
    await t.kit.giveRole(both.account.id, { role: 'head_tutor', branchId: t.north });
    await t.kit.giveRole(both.account.id, { role: 'academic_vice_principal', branchId: t.south });
    const one = await pupil(oxford);
    expect((await fresh(one.id, both.cookie)).classMoveRule).toBe('head_tutor');
    refusedWith(
      await transfer(one.id, yale, '2026-10-16', both.cookie),
      409,
      'transfer_date_not_open',
    );
    const admin = await t.kit.completeSession('Kamola', 'Yoqubova');
    await t.kit.giveRole(admin.account.id, { role: 'head_tutor', branchId: t.north });
    await t.kit.giveRole(admin.account.id, { role: 'super_admin' });
    expect((await fresh(one.id, admin.cookie)).classMoveRule).toBe('any');
    ok(await transfer(one.id, yale, '2026-10-16', admin.cookie));
    expect((await movesOf(one.id))[0]).toMatchObject({ head_tutor_assignment_id: null });
  });

  it('answers no class move rule to a role without one', async () => {
    const oxford = await schoolClass();
    const one = await pupil(oxford);
    expect(await fresh(one.id, t.principal)).toMatchObject({
      canMoveClass: false,
      classMoveRule: null,
      headTutorMovesLeft: null,
      transferDates: [],
    });
  });
});
