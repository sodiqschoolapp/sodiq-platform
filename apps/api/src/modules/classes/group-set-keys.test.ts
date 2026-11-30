import { randomBytes, randomUUID } from 'node:crypto';
import {
  ACTING_STAFF_ID_HEADER,
  APP_VERSION,
  APP_VERSION_HEADER,
  BRANCH_HEADER,
  INTEGRATION_KEY_HEADER,
  REQUEST_KEY_HEADER,
  automaticPlacementResultSchema,
  groupMembersSchema,
  groupMoveResultSchema,
  groupSetBoardSchema,
  groupSetListSchema,
  groupTakeOutResultSchema,
  studentDetailSchema,
  type GroupMoveResult,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response, type Test } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CellsKit } from '../../testing/cells-kit.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import {
  dayTemplatesKit,
  TODAY,
  TOMORROW,
  UNKNOWN,
  type DayTemplatesKit,
} from '../../testing/day-templates-kit.js';
import { relativesInput } from '../../testing/relatives-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';
import { integrationKeySecretHash } from '../access/integration-keys.service.js';

const refusedWith = (response: Response, status: number, code: string, what = '') => {
  expect(response.status, `${what} ${JSON.stringify(response.body)}`).toBe(status);
  expect(errorCode(response), what).toBe(code);
};

const ok = (response: Response, status = 200): unknown => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return response.body;
};

/**
 * The fields of a student's record (`04`, Student record) and of an exemption (`07`) that an
 * answer to a key never holds (`02`, Integration keys: "Never through a key: … a student's
 * record"; the sets "by name, with the exemption's kind and dates but never its reason").
 */
const RECORD_FIELDS = [
  'birthDate',
  'paternalName',
  'contract',
  'phone',
  'email',
  'address',
  'region',
  'jshshir',
  'documentNumber',
  'diagnosticScore',
  'scholarship',
  'relatives',
  'previousSchool',
  'category',
  'detail',
  'reason',
  'document',
];

function holdsNoRecordField(body: unknown, what: string) {
  const text = JSON.stringify(body);
  for (const field of RECORD_FIELDS) {
    expect(text.includes(`"${field}"`), `${what} holds ${field}`).toBe(false);
  }
}

// All names are invented. Task 11.30: docs/spec/02-roles-and-access.md, Integration keys ("A
// Head Teacher or Senior Head Teacher may, through a key, read the group sets of own subjects
// …, place students not yet in a group, move students between the groups of a set, take a
// student out of a group, and withdraw a planned placement or move, with the same dates, seats
// and checks as on the screen. Groups are never created, edited or archived through a key, and
// exemptions are never made through one"; "Their other roles do not count through a key");
// 05, Group sets; edge/students-classes-groups ("Through a key, a Head Teacher of English
// places a student into a mathematics group, or into a group of another branch. Refused, as on
// the screen"). The clock stands at 23:55 on Saturday 10 October 2026 in Tashkent.
describe('group sets and group moves through an integration key', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let year: string;
  let southYear: string;
  let english: string;
  let cells: CellsKit;
  let maths: string;
  let yale: string;
  /** 7 Oxford, with English C and D of its own, for "Place automatically". */
  let oxford: string;
  let groupC: string;
  let groupD: string;
  let grade8: string;
  let southClass: string;
  /** English A and B draw from 7 Yale; E8 is an English group of another set (grade 8). */
  let groupA: string;
  let groupB: string;
  let groupE8: string;
  let mathsOne: string;
  let mathsTwo: string;
  let southA: string;
  let southB: string;
  let key: { id: string; secret: string; name: string };
  /** A Head Teacher of English who is also the branch's Academic Vice Principal. */
  let head: { accountId: string; staffId: string };
  let senior: { accountId: string; staffId: string };
  let teacher: { accountId: string; staffId: string };
  let count = 0;

  type Who = { staffId: string };

  function via(method: 'get' | 'post' | 'put', path: string, who: Who, branch = t.north): Test {
    let test = request(t.kit.server)
      [method](path)
      .set(INTEGRATION_KEY_HEADER, key.secret)
      .set(APP_VERSION_HEADER, String(APP_VERSION))
      .set(ACTING_STAFF_ID_HEADER, who.staffId)
      .set(BRANCH_HEADER, branch);
    if (method !== 'get') test = test.set(REQUEST_KEY_HEADER, randomUUID());
    return test;
  }

  const keyGet = (path: string, who: Who = head, branch = t.north) => via('get', path, who, branch);
  const keyPost = (path: string, body: object = {}, who: Who = head, branch = t.north) =>
    via('post', path, who, branch).send(body);

  function studentBody(classId: string, grade: number): Record<string, unknown> {
    count += 1;
    return {
      uid: String(2611300 + count),
      firstName: 'Shahnoza',
      lastName: `Qodirova${'k'.repeat(count % 9)}${String.fromCharCode(97 + (count % 26))}`,
      paternalName: null,
      sex: 'female',
      birthDate: `2013-04-${String((count % 28) + 1).padStart(2, '0')}`,
      grade,
      startsOn: '2026-09-02',
      documentType: null,
      documentNumber: null,
      jshshir: null,
      phone: null,
      email: null,
      address: 'A street of an invented town',
      region: null,
      previousSchool: null,
      diagnosticScore: 71,
      scholarship: { type: 'none', coverage: null, amount: null },
      consentSignedOn: null,
      contract: { number: `GK-2026/${String(count)}`, signedOn: '2026-08-20' },
      relatives: relativesInput(),
      classId,
    };
  }

  /**
   * The students of each class, made before any group (a student made later is placed
   * automatically): each test takes its own, in no group of any subject.
   */
  const pools = new Map<string, string[]>();

  function pupil(classId = yale): Promise<string> {
    const next = pools.get(classId)?.shift();
    if (next === undefined) return Promise.reject(new Error('The pool of the class is empty.'));
    return Promise.resolve(next);
  }

  /** A student of the class from 2 September. */
  async function made(classId: string, branch = t.north, grade = 7): Promise<string> {
    const response = await t.post(
      '/api/people/students',
      branch,
      studentBody(classId, grade),
      t.admin,
    );
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return studentDetailSchema.parse(response.body).id;
  }

  const rowOf = async (groupId: string, studentId: string) =>
    (
      await t.database.migrator
        .selectFrom('group_memberships')
        .select('id')
        .where('group_id', '=', groupId)
        .where('student_id', '=', studentId)
        .whereRef('valid_from', '<', 'valid_until')
        .orderBy('valid_from', 'desc')
        .executeTakeFirstOrThrow()
    ).id;

  /** A placement made by the Academic Vice Principal in a session. */
  async function placedBySession(groupId: string, studentId: string, from = TOMORROW) {
    ok(
      await t.post(
        `/api/groups/${groupId}/members`,
        t.north,
        { students: [{ id: studentId }], from },
        t.vicePrincipal,
      ),
      201,
    );
    return rowOf(groupId, studentId);
  }

  const rowsOf = () =>
    Promise.all([
      t.database.migrator.selectFrom('student_moves').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('group_memberships').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('journal_voids').selectAll().orderBy('id').execute(),
      t.auditCount(),
    ]);

  /** The audit entries written through the key, with the person who made them. */
  const keyEntries = () =>
    t.database.migrator
      .selectFrom('audit_log')
      .select(['action', 'actor_id', 'integration_key_id', 'record_id'])
      .where('integration_key_id', '=', key.id)
      .orderBy('occurred_at')
      .orderBy('id')
      .execute();

  async function adminAccount(): Promise<string> {
    const row = await t.database.migrator
      .selectFrom('assignments')
      .select('account_id')
      .where('id', '=', t.adminAssignment)
      .executeTakeFirstOrThrow();
    return row.account_id;
  }

  async function person(
    first: string,
    last: string,
    roles: readonly { role: string; branch: boolean; subjectIds?: readonly string[] }[],
  ) {
    const browser = await t.kit.completeSession(first, last);
    await classes.person(t.north, ['uz'], { accountId: browser.account.id, first, last });
    for (const one of roles) {
      await t.kit.giveRole(browser.account.id, {
        role: one.role as never,
        ...(one.branch ? { branchId: t.north } : {}),
        ...(one.subjectIds === undefined ? {} : { subjectIds: one.subjectIds }),
      });
    }
    const staff = await t.database.migrator
      .selectFrom('staff')
      .select(['id', 'staff_id'])
      .where('account_id', '=', browser.account.id)
      .executeTakeFirstOrThrow();
    if (staff.staff_id === null) throw new Error('A person of the kit has a staff ID.');
    return { accountId: browser.account.id, staffId: staff.staff_id, staffRecord: staff.id };
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    classes = new ClassesKit(t.database.migrator);
    year = await classes.year(t.north);
    southYear = await classes.year(t.south);
    cells = await CellsKit.create(t.database.migrator);
    english = cells.subject;
    maths = await classes.subject({ grades: [7, 8] });
    yale = await classes.schoolClass(t.north, year, { grade: 7 });
    grade8 = await classes.schoolClass(t.north, year, { grade: 8 });
    oxford = await classes.schoolClass(t.north, year, { grade: 7 });
    southClass = await classes.schoolClass(t.south, southYear, { grade: 7 });
    for (const [classId, branch, size] of [
      [yale, t.north, 14],
      [oxford, t.north, 4],
      [southClass, t.south, 4],
    ] as const) {
      const pool: string[] = [];
      for (let index = 0; index < size; index += 1) pool.push(await made(classId, branch));
      pools.set(classId, pool);
    }
    const madeHead = await person('Javohir', 'Ismoilov', [
      { role: 'head_teacher', branch: true, subjectIds: [english] },
      { role: 'academic_vice_principal', branch: true },
    ]);
    const madeSenior = await person('Kamola', 'Rasulova', [
      { role: 'senior_head_teacher', branch: false, subjectIds: [english] },
    ]);
    const madeTeacher = await person('Otabek', 'Sobirov', [{ role: 'teacher', branch: true }]);
    head = madeHead;
    senior = madeSenior;
    teacher = madeTeacher;
    const secret = `sodiq_ik_${randomBytes(32).toString('base64url')}`;
    const admin = await adminAccount();
    const stored = await t.database.migrator
      .insertInto('integration_keys')
      .values({
        name: 'English platform',
        secret_hash: integrationKeySecretHash(secret),
        ends_on: '2027-06-30',
        ends_at: sql<Date>`(('2027-06-30'::date + 1)::timestamp at time zone 'Asia/Tashkent')`,
        created_at: new Date('2026-09-01T09:00:00+05:00'),
        created_by: admin,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    for (const staffId of [madeHead.staffRecord, madeSenior.staffRecord, madeTeacher.staffRecord]) {
      await t.database.migrator
        .insertInto('integration_key_people')
        .values({
          key_id: stored.id,
          staff_id: staffId,
          added_at: new Date('2026-09-01T09:00:00+05:00'),
          added_by: admin,
        })
        .execute();
    }
    key = { id: stored.id, secret, name: 'English platform' };
    groupA = await classes.group(t.north, year, english, [yale], { size: 20, name: 'English A' });
    groupB = await classes.group(t.north, year, english, [yale], { size: 20, name: 'English B' });
    groupE8 = await classes.group(t.north, year, english, [grade8], {
      size: 20,
      name: 'English 8',
    });
    groupC = await classes.group(t.north, year, english, [oxford], { size: 20, name: 'English C' });
    groupD = await classes.group(t.north, year, english, [oxford], { size: 20, name: 'English D' });
    mathsOne = await classes.group(t.north, year, maths, [yale], { size: 20, name: 'Maths 1' });
    mathsTwo = await classes.group(t.north, year, maths, [yale], { size: 20, name: 'Maths 2' });
    southA = await classes.group(t.south, southYear, english, [southClass], {
      size: 20,
      name: 'English South A',
    });
    southB = await classes.group(t.south, southYear, english, [southClass], {
      size: 20,
      name: 'English South B',
    });
  });

  afterAll(async () => {
    await t.close();
  });

  it('lets a Head Teacher of English read the English sets, a set and its members, and no mathematics set, by names only', async () => {
    const student = await pupil();
    const sets = groupSetListSchema.parse(ok(await keyGet('/api/groups/sets')));
    expect(sets.sets.map((one) => one.subject.id)).toContain(english);
    expect(sets.sets.some((one) => one.subject.id === maths)).toBe(false);
    holdsNoRecordField(sets, 'the sets');
    const english7 = sets.sets.find((one) => one.groups.some((group) => group.id === groupA));
    expect(english7?.groups.map((group) => group.id).sort()).toEqual([groupA, groupB].sort());
    const board = groupSetBoardSchema.parse(ok(await keyGet(`/api/groups/${groupA}/set`)));
    expect(board.notPlaced.map((one) => one.id)).toContain(student);
    holdsNoRecordField(board, 'the board');
    await placedBySession(groupA, student);
    const members = groupMembersSchema.parse(ok(await keyGet(`/api/groups/${groupA}/members`)));
    expect(members.members.find((one) => one.studentId === student)).toMatchObject({
      moveId: null,
      state: 'planned',
    });
    holdsNoRecordField(members, 'the members');
  });

  it('lists an exempt student in no group with the kind and dates, never the reason', async () => {
    const student = await pupil();
    const exempted = await t
      .post(
        '/api/exemptions',
        t.north,
        {
          studentIds: [student],
          kind: 'full',
          subjectIds: [english],
          startDate: TODAY,
          endDate: null,
          slots: null,
          category: 'competition',
          detail: 'An invented olympiad',
          choices: [],
        },
        t.vicePrincipal,
      )
      .set('Idempotency-Key', randomUUID());
    ok(exempted);
    const board = groupSetBoardSchema.parse(ok(await keyGet(`/api/groups/${groupA}/set`)));
    expect(board.exemptNoGroup.find((one) => one.id === student)?.exemption).toMatchObject({
      kind: 'full',
      from: TODAY,
    });
    expect(board.notPlaced.some((one) => one.id === student)).toBe(false);
    holdsNoRecordField(board, 'the board');
    expect(JSON.stringify(board)).not.toContain('An invented olympiad');
  });

  it('places, places automatically, moves, changes, cancels and undoes a move, takes out and withdraws, each audited as the person via the key', async () => {
    const [one, two, three, four] = [
      await pupil(oxford),
      await pupil(oxford),
      await pupil(oxford),
      await pupil(oxford),
    ];
    const before = (await keyEntries()).length;
    // Place two students not placed, from today.
    const placed = groupMembersSchema.parse(
      ok(
        await keyPost(`/api/groups/${groupC}/members`, {
          students: [{ id: one }, { id: two }],
          from: TODAY,
        }),
        201,
      ),
    );
    holdsNoRecordField(placed, 'the placement');
    // "Place automatically" from tomorrow: the others of 7 Oxford (exempt students skipped).
    const automatic = automaticPlacementResultSchema.parse(
      ok(await keyPost(`/api/groups/${groupC}/set/automatic`, { from: TOMORROW }), 201),
    );
    expect(automatic.placed.map((row) => row.studentId)).toEqual(
      expect.arrayContaining([three, four]),
    );
    // Move a member to the other group of the set from a later date.
    const moved = groupMoveResultSchema.parse(
      ok(
        await keyPost(`/api/groups/${groupC}/members/${await rowOf(groupC, one)}/move`, {
          toGroupId: groupD,
          from: '2026-10-19',
        }),
      ),
    );
    expect(moved).toMatchObject({
      studentId: one,
      fromGroupId: groupC,
      toGroupId: groupD,
      from: '2026-10-19',
      state: 'moved',
    });
    holdsNoRecordField(moved, 'the move');
    const inB = groupMembersSchema.parse(ok(await keyGet(`/api/groups/${groupD}/members`)));
    expect(inB.members.find((member) => member.studentId === one)?.moveId).toBe(moved.moveId);
    const changed = groupMoveResultSchema.parse(
      ok(
        await keyPost(`/api/groups/moves/${moved.moveId}/change`, {
          toGroupId: groupD,
          from: '2026-10-26',
        }),
      ),
    );
    expect(changed).toMatchObject({ studentId: one, from: '2026-10-26', state: 'moved' });
    expect(changed.moveId).not.toBe(moved.moveId);
    const cancelled: GroupMoveResult = groupMoveResultSchema.parse(
      ok(await keyPost(`/api/groups/moves/${changed.moveId}/cancel`, {})),
    );
    expect(cancelled).toMatchObject({ moveId: changed.moveId, state: 'cancelled' });
    // A move begun today is undone with a reason.
    const begun = groupMoveResultSchema.parse(
      ok(
        await keyPost(`/api/groups/${groupC}/members/${await rowOf(groupC, two)}/move`, {
          toGroupId: groupD,
          from: TODAY,
        }),
      ),
    );
    refusedWith(
      await keyPost(`/api/groups/moves/${begun.moveId}/cancel`, {}),
      409,
      'move_not_scheduled',
    );
    expect(
      groupMoveResultSchema.parse(
        ok(await keyPost(`/api/groups/moves/${begun.moveId}/undo`, { reason: 'Wrong group.' })),
      ),
    ).toMatchObject({ moveId: begun.moveId, state: 'undone' });
    // The group "Place automatically" chose for a student.
    const placedIn = (studentId: string) => {
      const found = automatic.placed.find((row) => row.studentId === studentId);
      if (found === undefined) throw new Error('Not placed automatically.');
      return found.groupId;
    };
    // Take out a placement in force with nothing entered: removed as if it never was.
    expect(
      groupTakeOutResultSchema.parse(
        ok(await keyPost(`/api/groups/${groupC}/members/${await rowOf(groupC, two)}/take-out`)),
      ).result,
    ).toBe('removed');
    expect(placedIn(three)).toMatch(/./);
    // Withdraw a planned placement (from tomorrow).
    const fourIn = placedIn(four);
    holdsNoRecordField(
      ok(await keyPost(`/api/groups/${fourIn}/members/${await rowOf(fourIn, four)}/withdraw`)),
      'the withdraw',
    );
    // Spec review of the code, should-fix 1: each change's own entry, by the student it names.
    const entries = (await keyEntries()).slice(before);
    const of = (action: string, studentId: string) =>
      entries.filter((entry) => entry.action === action && entry.record_id === studentId).length;
    expect(of('student.group_joined', one)).toBe(1);
    expect(of('student.group_joined', two)).toBe(1);
    expect(of('student.group_joined', three)).toBe(1);
    expect(of('student.group_joined', four)).toBe(1);
    expect(of('student.group_transferred', one)).toBe(1);
    expect(of('student.group_transfer_changed', one)).toBe(1);
    expect(of('student.group_transfer_cancelled', one)).toBe(1);
    expect(of('student.group_transferred', two)).toBe(1);
    expect(of('student.group_transfer_undone', two)).toBe(1);
    expect(of('student.group_removed', two)).toBe(1);
    expect(of('student.group_withdrawn', four)).toBe(1);
    for (const entry of entries) {
      expect(entry.actor_id, entry.action).toBe(head.accountId);
      expect(entry.integration_key_id, entry.action).toBe(key.id);
    }
  });

  it('refuses a Head Teacher of English every route in a mathematics set', async () => {
    const student = await pupil();
    const waiting = await pupil();
    const member = await placedBySession(mathsOne, student);
    const sessionMove = await t.post(
      '/api/groups/transfers',
      t.north,
      { studentId: student, memberId: member, toGroupId: mathsTwo, from: '2026-10-19' },
      t.vicePrincipal,
    );
    ok(sessionMove);
    const moveId = (
      await t.database.migrator
        .selectFrom('student_moves')
        .select('id')
        .where('student_id', '=', student)
        .executeTakeFirstOrThrow()
    ).id;
    const twoRow = await rowOf(mathsTwo, student);
    const before = await rowsOf();
    const sets = groupSetListSchema.parse(ok(await keyGet('/api/groups/sets')));
    expect(sets.sets.some((one) => one.subject.id === maths)).toBe(false);
    const refusals: [string, () => PromiseLike<Response>][] = [
      ['set', () => keyGet(`/api/groups/${mathsOne}/set`)],
      ['members', () => keyGet(`/api/groups/${mathsOne}/members`)],
      [
        'place',
        () =>
          keyPost(`/api/groups/${mathsOne}/members`, {
            students: [{ id: waiting }],
            from: TOMORROW,
          }),
      ],
      ['automatic', () => keyPost(`/api/groups/${mathsOne}/set/automatic`, { from: TOMORROW })],
      [
        'move',
        () =>
          keyPost(`/api/groups/${mathsTwo}/members/${twoRow}/move`, {
            toGroupId: mathsOne,
            from: '2026-10-27',
          }),
      ],
      [
        'change',
        () =>
          keyPost(`/api/groups/moves/${moveId}/change`, {
            toGroupId: mathsTwo,
            from: '2026-10-26',
          }),
      ],
      ['cancel', () => keyPost(`/api/groups/moves/${moveId}/cancel`, {})],
      ['undo', () => keyPost(`/api/groups/moves/${moveId}/undo`, { reason: 'Wrong group.' })],
      ['take out', () => keyPost(`/api/groups/${mathsOne}/members/${member}/take-out`)],
      ['withdraw', () => keyPost(`/api/groups/${mathsTwo}/members/${twoRow}/withdraw`)],
    ];
    for (const [what, response] of refusals) {
      refusedWith(await response(), 403, 'permission_denied', what);
    }
    expect(await rowsOf()).toEqual(before);
  });

  it('refuses another branch: its header 403, its group, member or move id with the own header 404, changing nothing', async () => {
    const own = await pupil();
    const ownRow = await placedBySession(groupA, own);
    const southStudent = await pupil(southClass);
    ok(
      await t.post(
        `/api/groups/${southA}/members`,
        t.south,
        { students: [{ id: southStudent }], from: TOMORROW },
        t.admin,
      ),
      201,
    );
    const southRow = await rowOf(southA, southStudent);
    ok(
      await t.post(
        '/api/groups/transfers',
        t.south,
        { studentId: southStudent, memberId: southRow, toGroupId: southB, from: '2026-10-19' },
        t.admin,
      ),
    );
    const southMove = (
      await t.database.migrator
        .selectFrom('student_moves')
        .select('id')
        .where('student_id', '=', southStudent)
        .executeTakeFirstOrThrow()
    ).id;
    const other = await pupil();
    const ownMove = groupMoveResultSchema.parse(
      ok(
        await keyPost(`/api/groups/${groupA}/members/${ownRow}/move`, {
          toGroupId: groupB,
          from: '2026-10-19',
        }),
      ),
    );
    const before = await rowsOf();
    // The Head Teacher holds no role in South: the guard refuses the branch.
    refusedWith(await keyGet('/api/groups/sets', head, t.south), 403, 'permission_denied');
    refusedWith(
      await keyPost(
        `/api/groups/${southA}/members`,
        { students: [{ id: southStudent }], from: TOMORROW },
        head,
        t.south,
      ),
      403,
      'permission_denied',
    );
    // With the own branch's header, South's ids are unknown.
    const unknowns: [string, () => PromiseLike<Response>][] = [
      ['set', () => keyGet(`/api/groups/${southA}/set`)],
      ['members', () => keyGet(`/api/groups/${southA}/members`)],
      [
        'place',
        () =>
          keyPost(`/api/groups/${southA}/members`, { students: [{ id: other }], from: TOMORROW }),
      ],
      ['automatic', () => keyPost(`/api/groups/${southA}/set/automatic`, { from: TOMORROW })],
      [
        'move to',
        () =>
          keyPost(`/api/groups/${groupA}/members/${ownRow}/move`, {
            toGroupId: southB,
            from: '2026-10-19',
          }),
      ],
      [
        'move of',
        () =>
          keyPost(`/api/groups/${southA}/members/${southRow}/move`, {
            toGroupId: groupB,
            from: '2026-10-19',
          }),
      ],
      [
        'member',
        () =>
          keyPost(`/api/groups/${groupA}/members/${southRow}/move`, {
            toGroupId: groupB,
            from: '2026-10-19',
          }),
      ],
      [
        'change',
        () =>
          keyPost(`/api/groups/moves/${southMove}/change`, {
            toGroupId: groupB,
            from: '2026-10-26',
          }),
      ],
      ['cancel', () => keyPost(`/api/groups/moves/${southMove}/cancel`, {})],
      ['undo', () => keyPost(`/api/groups/moves/${southMove}/undo`, { reason: 'Wrong group.' })],
      ['take out', () => keyPost(`/api/groups/${southA}/members/${southRow}/take-out`)],
      ['withdraw', () => keyPost(`/api/groups/${southA}/members/${southRow}/withdraw`)],
      // Permission review of the code, should-fix 2: South's group in a change's body, and ids
      // nobody has.
      [
        'change to',
        () =>
          keyPost(`/api/groups/moves/${ownMove.moveId}/change`, {
            toGroupId: southB,
            from: '2026-10-26',
          }),
      ],
      ['unknown set', () => keyGet(`/api/groups/${UNKNOWN}/set`)],
      ['unknown members', () => keyGet(`/api/groups/${UNKNOWN}/members`)],
      [
        'unknown place',
        () =>
          keyPost(`/api/groups/${UNKNOWN}/members`, { students: [{ id: other }], from: TOMORROW }),
      ],
      [
        'unknown student',
        () =>
          keyPost(`/api/groups/${groupA}/members`, { students: [{ id: UNKNOWN }], from: TOMORROW }),
      ],
      [
        'unknown member',
        () =>
          keyPost(`/api/groups/${groupA}/members/${UNKNOWN}/move`, {
            toGroupId: groupB,
            from: '2026-10-19',
          }),
      ],
      [
        'unknown target',
        () =>
          keyPost(`/api/groups/${groupA}/members/${ownRow}/move`, {
            toGroupId: UNKNOWN,
            from: '2026-10-20',
          }),
      ],
      [
        'unknown change to',
        () =>
          keyPost(`/api/groups/moves/${ownMove.moveId}/change`, {
            toGroupId: UNKNOWN,
            from: '2026-10-26',
          }),
      ],
      ['unknown move', () => keyPost(`/api/groups/moves/${UNKNOWN}/cancel`, {})],
      ['unknown take-out', () => keyPost(`/api/groups/${groupA}/members/${UNKNOWN}/take-out`)],
    ];
    for (const [what, response] of unknowns) {
      refusedWith(await response(), 404, 'not_found', what);
    }
    expect(await rowsOf()).toEqual(before);
  });

  it('refuses a move into a group of another set, as on the screen', async () => {
    const student = await pupil();
    const row = await placedBySession(groupA, student);
    const before = await rowsOf();
    refusedWith(
      await keyPost(`/api/groups/${groupA}/members/${row}/move`, {
        toGroupId: groupE8,
        from: '2026-10-19',
      }),
      409,
      'student_not_in_group_class',
    );
    expect(await rowsOf()).toEqual(before);
  });

  it('never lets the Academic Vice Principal post of the key person count: no past date, no take-out of an exempt student', async () => {
    const student = await pupil();
    // Placed by the Academic Vice Principal in a session from a past date, with an entry of
    // 6 October in the group's journal: a take-out is then from a date, never a removal.
    const row = await placedBySession(groupA, student, '2026-10-01');
    const lesson = await cells.groupLesson(t.north, year, groupA, '2026-10-06');
    await cells.cell(t.north, {
      lessonId: lesson,
      studentId: student,
      mark: 1,
      by: await classes.account(),
      at: '2026-10-06T10:00:00+05:00',
    });
    refusedWith(
      await keyPost(`/api/groups/${groupA}/members/${row}/move`, {
        toGroupId: groupB,
        from: '2026-10-09',
      }),
      403,
      'move_in_past',
      'a move from a past date',
    );
    const scheduled = groupMoveResultSchema.parse(
      ok(
        await keyPost(`/api/groups/${groupA}/members/${row}/move`, {
          toGroupId: groupB,
          from: '2026-10-19',
        }),
      ),
    );
    refusedWith(
      await keyPost(`/api/groups/moves/${scheduled.moveId}/change`, {
        toGroupId: groupB,
        from: '2026-10-09',
      }),
      403,
      'move_in_past',
      'a change to a past date',
    );
    ok(await keyPost(`/api/groups/moves/${scheduled.moveId}/cancel`, {}));
    refusedWith(
      await keyPost(`/api/groups/${groupA}/members/${row}/take-out`, { from: '2026-10-09' }),
      403,
      'group_take_out_past_date',
      'a take-out from a past date',
    );
    ok(
      await t
        .post(
          '/api/exemptions',
          t.north,
          {
            studentIds: [student],
            kind: 'full',
            subjectIds: [english],
            startDate: TODAY,
            endDate: null,
            slots: null,
            category: 'competition',
            detail: 'An invented contest',
            choices: [],
          },
          t.vicePrincipal,
        )
        .set('Idempotency-Key', randomUUID()),
    );
    const before = await rowsOf();
    refusedWith(
      await keyPost(`/api/groups/${groupA}/members/${row}/take-out`, { from: TOMORROW }),
      409,
      'group_take_out_exempt',
      'the take-out of an exempt student',
    );
    expect(await rowsOf()).toEqual(before);
  });

  it('keeps groups, their lists, exports, Mark reviewed, the record’s group transfer and exemptions closed to keys', async () => {
    const student = await pupil();
    const row = await placedBySession(groupA, student);
    const before = await rowsOf();
    const closed: [string, () => PromiseLike<Response>][] = [
      ['the group list', () => keyGet('/api/groups')],
      ['a group', () => keyGet(`/api/groups/${groupA}`)],
      ['a group create', () => keyPost('/api/groups', { name: 'English C' })],
      ['a group edit', () => via('put', `/api/groups/${groupA}`, head).send({ name: 'English D' })],
      ['a group export', () => keyPost('/api/groups/export', {})],
      ['a group archive', () => keyPost(`/api/groups/${groupA}/archive`)],
      ['Mark reviewed', () => keyPost(`/api/groups/${groupA}/members/${row}/reviewed`)],
      [
        'the record’s group transfer',
        () =>
          keyPost('/api/groups/transfers', {
            studentId: student,
            memberId: row,
            toGroupId: groupB,
            from: '2026-10-19',
          }),
      ],
      [
        'an exemption',
        () =>
          keyPost('/api/exemptions', {
            studentIds: [student],
            kind: 'full',
            subjectIds: [english],
            startDate: TODAY,
            endDate: null,
            slots: null,
            category: 'competition',
            detail: 'An invented contest',
            choices: [],
          }),
      ],
    ];
    for (const [what, response] of closed) {
      refusedWith(await response(), 403, 'integration_key_route_closed', what);
    }
    expect(await rowsOf()).toEqual(before);
  });

  it('lets a Senior Head Teacher of English place, move, take out and withdraw in every branch, and refuses mathematics', async () => {
    const north = await pupil();
    const south = await pupil(southClass);
    ok(
      await keyPost(
        `/api/groups/${groupB}/members`,
        { students: [{ id: north }], from: TOMORROW },
        senior,
      ),
      201,
    );
    ok(
      await keyPost(
        `/api/groups/${southB}/members`,
        { students: [{ id: south }], from: TOMORROW },
        senior,
        t.south,
      ),
      201,
    );
    const sets = groupSetListSchema.parse(ok(await keyGet('/api/groups/sets', senior, t.south)));
    expect(sets.sets.some((one) => one.groups.some((group) => group.id === southA))).toBe(true);
    // Permission review of the code, should-fix 1: every change route in South, a branch of no
    // assignment of the Senior Head Teacher's.
    const inSouth = (path: string, body: object = {}) => keyPost(path, body, senior, t.south);
    const third = await pupil(southClass);
    ok(
      await inSouth(`/api/groups/${southA}/members`, { students: [{ id: third }], from: TODAY }),
      201,
    );
    const row3 = await rowOf(southA, third);
    const later = groupMoveResultSchema.parse(
      ok(
        await inSouth(`/api/groups/${southA}/members/${row3}/move`, {
          toGroupId: southB,
          from: '2026-10-19',
        }),
      ),
    );
    const changedSouth = groupMoveResultSchema.parse(
      ok(
        await inSouth(`/api/groups/moves/${later.moveId}/change`, {
          toGroupId: southB,
          from: '2026-10-26',
        }),
      ),
    );
    ok(await inSouth(`/api/groups/moves/${changedSouth.moveId}/cancel`));
    const now = groupMoveResultSchema.parse(
      ok(
        await inSouth(`/api/groups/${southA}/members/${row3}/move`, {
          toGroupId: southB,
          from: TODAY,
        }),
      ),
    );
    ok(await inSouth(`/api/groups/moves/${now.moveId}/undo`, { reason: 'Wrong group.' }));
    expect(
      groupTakeOutResultSchema.parse(
        ok(await inSouth(`/api/groups/${southA}/members/${await rowOf(southA, third)}/take-out`)),
      ).result,
    ).toBe('removed');
    ok(await inSouth(`/api/groups/${southB}/members/${await rowOf(southB, south)}/withdraw`));
    const auto = automaticPlacementResultSchema.parse(
      ok(await inSouth(`/api/groups/${southA}/set/automatic`, { from: TOMORROW }), 201),
    );
    expect(auto.placed.map((one) => one.studentId)).toEqual(expect.arrayContaining([third, south]));
    refusedWith(
      await keyGet(`/api/groups/${mathsOne}/set`, senior),
      403,
      'permission_denied',
      'mathematics',
    );
    // Moves in mathematics are refused to the Senior Head Teacher of English too.
    const inMaths = await pupil();
    const row = await placedBySession(mathsOne, inMaths);
    ok(
      await t.post(
        '/api/groups/transfers',
        t.north,
        { studentId: inMaths, memberId: row, toGroupId: mathsTwo, from: '2026-10-19' },
        t.vicePrincipal,
      ),
    );
    const moveId = (
      await t.database.migrator
        .selectFrom('student_moves')
        .select('id')
        .where('student_id', '=', inMaths)
        .executeTakeFirstOrThrow()
    ).id;
    const before = await rowsOf();
    const refusals: [string, () => PromiseLike<Response>][] = [
      [
        'move',
        () =>
          keyPost(
            `/api/groups/${mathsOne}/members/${row}/move`,
            { toGroupId: mathsTwo, from: '2026-10-12' },
            senior,
          ),
      ],
      [
        'change',
        () =>
          keyPost(
            `/api/groups/moves/${moveId}/change`,
            { toGroupId: mathsTwo, from: '2026-10-26' },
            senior,
          ),
      ],
      ['cancel', () => keyPost(`/api/groups/moves/${moveId}/cancel`, {}, senior)],
      [
        'undo',
        () => keyPost(`/api/groups/moves/${moveId}/undo`, { reason: 'Wrong group.' }, senior),
      ],
    ];
    for (const [what, response] of refusals) {
      refusedWith(await response(), 403, 'permission_denied', what);
    }
    expect(await rowsOf()).toEqual(before);
  });

  it('refuses a person whose key roles hold no Head Teacher post (a Teacher) on every route', async () => {
    const student = await pupil();
    const row = await placedBySession(groupA, student);
    const move = groupMoveResultSchema.parse(
      ok(
        await keyPost(`/api/groups/${groupA}/members/${row}/move`, {
          toGroupId: groupB,
          from: '2026-10-19',
        }),
      ),
    );
    const waiting = await pupil();
    const before = await rowsOf();
    const refusals: [string, () => PromiseLike<Response>][] = [
      ['sets', () => keyGet('/api/groups/sets', teacher)],
      ['set', () => keyGet(`/api/groups/${groupA}/set`, teacher)],
      ['members', () => keyGet(`/api/groups/${groupA}/members`, teacher)],
      [
        'place',
        () =>
          keyPost(
            `/api/groups/${groupA}/members`,
            { students: [{ id: waiting }], from: TOMORROW },
            teacher,
          ),
      ],
      [
        'automatic',
        () => keyPost(`/api/groups/${groupA}/set/automatic`, { from: TOMORROW }, teacher),
      ],
      [
        'move',
        () =>
          keyPost(
            `/api/groups/${groupA}/members/${row}/move`,
            { toGroupId: groupB, from: '2026-10-20' },
            teacher,
          ),
      ],
      [
        'change',
        () =>
          keyPost(
            `/api/groups/moves/${move.moveId}/change`,
            { toGroupId: groupB, from: '2026-10-26' },
            teacher,
          ),
      ],
      ['cancel', () => keyPost(`/api/groups/moves/${move.moveId}/cancel`, {}, teacher)],
      [
        'undo',
        () => keyPost(`/api/groups/moves/${move.moveId}/undo`, { reason: 'Wrong group.' }, teacher),
      ],
      ['take out', () => keyPost(`/api/groups/${groupA}/members/${row}/take-out`, {}, teacher)],
      ['withdraw', () => keyPost(`/api/groups/${groupA}/members/${row}/withdraw`, {}, teacher)],
    ];
    for (const [what, response] of refusals) {
      refusedWith(await response(), 403, 'permission_denied', what);
    }
    expect(await rowsOf()).toEqual(before);
  });
});
