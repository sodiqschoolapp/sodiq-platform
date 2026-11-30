import { exemptionCreatedSchema, groupSetBoardSchema, studentDetailSchema } from '@sodiq/shared';
import { randomUUID } from 'node:crypto';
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

// All names are invented. Task 11.29, pull request #415: docs/spec/04-people.md, Movements ("For
// each other split or group subject of the new class that binds the student, the person chooses
// a group, leaves it to the platform … or chooses "Not placed yet""); 07, Exemptions ("When such
// an exemption ends early, is cancelled or is voided while the student is in no group of the
// subject, the same step asks …"); edge/students-classes-groups, the rows of 29 November 2026.
// The clock stands at 23:55 on Saturday 10 October 2026 in Tashkent.
describe('the group answers of the class paths and of an exemption change', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let year: string;
  let southYear: string;
  let maths: string;
  let english: string;
  let count = 0;

  const post = (path: string, body: object = {}, branch = t.north) =>
    t.post(path, branch, body, t.vicePrincipal).set('Idempotency-Key', randomUUID());
  const patch = (path: string, body: object) =>
    t.patch(path, t.north, body, t.vicePrincipal).set('Idempotency-Key', randomUUID());

  function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    count += 1;
    return {
      uid: String(2607950 + count),
      firstName: 'Shahzoda',
      lastName: `Ergasheva${'d'.repeat(count % 9)}${String.fromCharCode(97 + (count % 26))}`,
      paternalName: null,
      sex: 'female',
      birthDate: `2013-06-${String((count % 28) + 1).padStart(2, '0')}`,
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
      contract: { number: `GA-2026/${String(count)}`, signedOn: '2026-08-20' },
      relatives: relativesInput(),
      ...overrides,
    };
  }

  async function pupil(classId: string) {
    const response = await t.post('/api/people/students', t.north, body({ classId }), t.admin);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return studentDetailSchema.parse(response.body);
  }

  const schoolClass = (branch = t.north, yearId = year) =>
    classes.schoolClass(branch, yearId, { grade: 7 });
  const group = (classIds: readonly string[], subject: string, branch = t.north, yearId = year) =>
    classes.group(branch, yearId, subject, classIds, { size: 20 });

  const groupRows = (studentId: string, subjectId: string) =>
    t.database.migrator
      .selectFrom('group_memberships')
      .select(['group_id', 'valid_from', 'valid_until', 'cause'])
      .where('student_id', '=', studentId)
      .where('subject_id', '=', subjectId)
      .whereRef('valid_from', '<', 'valid_until')
      .orderBy('valid_from')
      .execute();

  const versionOf = async (studentId: string) =>
    studentDetailSchema.parse(
      (await t.get(`/api/people/students/${studentId}`, t.north, t.admin)).body,
    ).version;

  const transfer = async (studentId: string, toClassId: string, extra: object = {}) =>
    post('/api/classes/transfers', {
      studentId,
      version: await versionOf(studentId),
      toClassId,
      from: '2026-10-12',
      ...extra,
    });

  async function exempt(studentId: string, subjectId: string, startDate = '2026-10-10') {
    const response = await post('/api/exemptions', {
      studentIds: [studentId],
      kind: 'full',
      subjectIds: [subjectId],
      startDate,
      endDate: null,
      slots: null,
      category: 'illness',
      detail: 'A certificate from the clinic',
      choices: [],
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const made = exemptionCreatedSchema.parse(response.body);
    const [one] = made.exemptions;
    return { id: one?.id ?? '', version: one?.version ?? 1, batchId: made.batchId };
  }

  /** Every row the paths write, and the log: what a refused request leaves as it was. */
  const rowsOf = () =>
    Promise.all([
      t.database.migrator.selectFrom('group_memberships').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('class_memberships').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('exemptions').selectAll().orderBy('id').execute(),
      t.auditCount(),
    ]);

  beforeAll(async () => {
    t = await dayTemplatesKit();
    classes = new ClassesKit(t.database.migrator);
    year = await classes.year(t.north);
    southYear = await classes.year(t.south);
    maths = await classes.subject({ grades: [7, 8] });
    english = await classes.subject({ grades: [7, 8], languageRule: false });
  });

  afterAll(async () => {
    await t.close();
  });

  describe('a class move', () => {
    // edge: "7 Yale and 7 Oxford share an English set, and a student in English group A, which
    // draws from both, moves from 7 Yale to 7 Oxford. The student stays in group A."
    it('keeps an English group that draws from both classes, and leaves mathematics "Not placed yet"', async () => {
      const yale = await schoolClass();
      const oxford = await schoolClass();
      const one = await pupil(yale);
      const englishA = await group([yale, oxford], english);
      await group([oxford], maths);
      const placed = await post(`/api/groups/${englishA}/members`, {
        students: [{ id: one.id }],
        from: '2026-10-10',
      });
      expect(placed.status, JSON.stringify(placed.body)).toBe(201);
      const response = await transfer(one.id, oxford, { notPlaced: [maths] });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await groupRows(one.id, english)).toEqual([
        expect.objectContaining({ group_id: englishA, valid_until: '2027-06-01' }),
      ]);
      expect(await groupRows(one.id, maths)).toEqual([]);
      // Spec review of the code, must-fix 5: the answer is audited, with its first day in no group.
      const [entry] = await t.entries('student.group_not_placed', one.id);
      expect(entry).toMatchObject({
        new_value: { notPlaced: [{ subjectId: maths, from: '2026-10-12' }] },
      });
    });

    // edge: "A student moves from 7 Yale to 7 Harvard … The move offers "Not placed yet" for
    // mathematics. From the move's date the student is listed under "not placed" on 7 Harvard's
    // mathematics set; the other subjects are placed as chosen or automatically."
    it('lists a student moved with "Not placed yet" under not placed on the new class\'s set, the other subjects placed', async () => {
      const yale = await schoolClass();
      const harvard = await schoolClass();
      const one = await pupil(yale);
      const m1 = await group([harvard], maths);
      const m2 = await group([harvard], maths);
      const e1 = await group([harvard], english);
      const response = await transfer(one.id, harvard, { notPlaced: [maths] });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await groupRows(one.id, maths)).toEqual([]);
      expect(await groupRows(one.id, english)).toEqual([
        expect.objectContaining({ group_id: e1, valid_from: '2026-10-12', cause: 'automatic' }),
      ]);
      const board = groupSetBoardSchema.parse(
        (await t.get(`/api/groups/${m1}/set?on=2026-10-12`, t.north, t.vicePrincipal)).body,
      );
      expect(board.notPlaced.map((s) => s.id)).toContain(one.id);
      expect(m2).toBeTruthy();
    });

    it('takes a group chosen for a subject, as a placement', async () => {
      const yale = await schoolClass();
      const harvard = await schoolClass();
      const one = await pupil(yale);
      await group([harvard], maths);
      const chosen = await group([harvard], maths);
      const response = await transfer(one.id, harvard, {
        groups: [{ subjectId: maths, groupId: chosen }],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await groupRows(one.id, maths)).toEqual([
        expect.objectContaining({ group_id: chosen, cause: 'placement' }),
      ]);
    });

    // Spec review of the code, must-fix 8: the mapping of a chosen group of another subject on a
    // class path (`groupAnswersOf`), all or none.
    it('refuses a chosen group of another subject, naming it, and writes nothing', async () => {
      const oxford = await schoolClass();
      const yale = await schoolClass();
      const one = await pupil(oxford);
      const englishGroup = await group([yale], english);
      await group([yale], maths);
      const before = await rowsOf();
      const response = await transfer(one.id, yale, {
        groups: [{ subjectId: maths, groupId: englishGroup }],
      });
      refusedWith(response, 409, 'class_group_not_offered');
      expect(JSON.stringify(response.body)).toContain(englishGroup);
      expect(await rowsOf()).toEqual(before);
    });

    // edge: "A student exempt from English and in no English group moves to 7 Yale. The transfer
    // needs no English group while the exemption covers the student."
    it('needs no English group for a student under a full English exemption', async () => {
      const oxford = await schoolClass();
      const yale = await schoolClass();
      const one = await pupil(oxford);
      await exempt(one.id, english);
      await group([yale], english);
      const response = await transfer(one.id, yale);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await groupRows(one.id, english)).toEqual([]);
    });
  });

  // 07, Exemptions; edge: "A full English exemption of a student who is in no English group is
  // cancelled on 10 February. The cancel answers English from 11 February".
  describe('the end of a full exemption of a student in no group', () => {
    it('is refused without an answer, naming the subject, and answers "Not placed yet" or the smallest group', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const two = await pupil(oxford);
      const e1 = await group([oxford], english);
      const first = await exempt(one.id, english);
      const second = await exempt(two.id, english);
      const end = (made: { id: string; version: number }, extra: object = {}) =>
        post(`/api/exemptions/${made.id}/end`, {
          endDate: '2026-10-20',
          version: made.version,
          choices: [],
          ...extra,
        });
      const before = await rowsOf();
      const refused = await end(first);
      refusedWith(refused, 409, 'exemption_needs_group_answer');
      expect(JSON.stringify(refused.body)).toContain(english);
      expect(await rowsOf()).toEqual(before);
      const notPlaced = await end(first, { groupAnswers: { notPlaced: [english] } });
      expect(notPlaced.status, JSON.stringify(notPlaced.body)).toBe(200);
      expect(await groupRows(one.id, english)).toEqual([]);
      const placed = await end(second, { groupAnswers: {} });
      expect(placed.status, JSON.stringify(placed.body)).toBe(200);
      expect(await groupRows(two.id, english)).toEqual([
        expect.objectContaining({ group_id: e1, valid_from: '2026-10-21', cause: 'automatic' }),
      ]);
    });

    // Spec review of the code, must-fix 3: "from the first day the exemption no longer covers",
    // also a day before today.
    it('places from the first day a void frees, also a day before today', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english);
      const made = await exempt(one.id, english, '2026-10-05');
      const response = await post(`/api/exemptions/${made.id}/void`, {
        reason: 'Entered for the wrong student',
        version: made.version,
        groupAnswers: {},
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await groupRows(one.id, english)).toEqual([
        expect.objectContaining({ group_id: e1, valid_from: '2026-10-05', cause: 'automatic' }),
      ]);
    });

    it('asks nothing when the student is in a group of the subject', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      await group([oxford], english);
      const created = await t.post(
        '/api/people/students',
        t.north,
        body({ classId: oxford }),
        t.admin,
      );
      const placed = studentDetailSchema.parse(created.body);
      const made = await exempt(placed.id, english);
      const response = await post(`/api/exemptions/${made.id}/end`, {
        endDate: '2026-10-20',
        version: made.version,
        choices: [],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(one).toBeTruthy();
    });
  });

  // .claude/rules/api.md: one 404 per body id, the rows of both branches and the log unchanged.
  describe('a chosen group of another branch or unknown', () => {
    it('answers 404 on every path that takes a chosen group or a subject, changing nothing', async () => {
      const oxford = await schoolClass();
      const harvard = await schoolClass();
      const one = await pupil(oxford);
      const northGroup = await group([harvard], maths);
      const southClass = await schoolClass(t.south, southYear);
      const southGroup = await group([southClass], maths, t.south, southYear);
      const made = await exempt(one.id, english);
      const scheduled = await post('/api/classes/transfers', {
        studentId: one.id,
        version: await versionOf(one.id),
        toClassId: harvard,
        from: '2026-11-02',
        groups: [{ subjectId: maths, groupId: northGroup }],
      });
      expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
      const move = await t.database.migrator
        .selectFrom('student_moves')
        .select('id')
        .where('student_id', '=', one.id)
        .executeTakeFirstOrThrow();
      const version = await versionOf(one.id);
      // A case is a group of another branch or an unknown one, or an unknown subject given a
      // group or left "Not placed yet" (permission review of the code, should-fix 2).
      type Answer = { groups?: { subjectId: string; groupId: string }[]; notPlaced?: string[] };
      const answer = (given: Answer): Answer => given;
      const fields = {
        kind: 'full',
        subjectIds: [english],
        startDate: '2026-10-10',
        endDate: null,
        slots: null,
        category: 'illness',
        detail: 'A certificate from the clinic',
      };
      const paths: [string, (given: Answer) => Promise<Response>][] = [
        [
          'POST /api/classes/:id/members',
          (given) =>
            post(`/api/classes/${harvard}/members`, {
              students: [{ id: one.id, version }],
              from: '2026-10-12',
              ...answer(given),
            }),
        ],
        [
          'POST /api/people/students',
          (given) => post('/api/people/students', body({ classId: harvard, ...answer(given) })),
        ],
        [
          'POST /api/classes/transfers',
          (given) =>
            post('/api/classes/transfers', {
              studentId: one.id,
              version,
              toClassId: harvard,
              from: '2026-10-12',
              ...answer(given),
            }),
        ],
        [
          'POST /api/classes/transfers/:id/change',
          (given) =>
            post(`/api/classes/transfers/${move.id}/change`, {
              version,
              toClassId: harvard,
              from: '2026-11-09',
              ...answer(given),
            }),
        ],
        [
          'POST /api/people/students/:id/return',
          (given) =>
            post(`/api/people/students/${one.id}/return`, {
              from: '2026-10-12',
              grade: 7,
              classId: harvard,
              contract: { number: 'GA-RET/1', signedOn: '2026-10-01' },
              reason: null,
              version,
              ...answer(given),
            }),
        ],
        [
          'POST /api/people/students/:id/restore',
          (given) =>
            t
              .post(
                `/api/people/students/${one.id}/restore`,
                t.north,
                {
                  from: '2026-10-12',
                  classId: harvard,
                  reason: 'Graduated by mistake',
                  version,
                  ...answer(given),
                },
                t.admin,
              )
              .set('Idempotency-Key', randomUUID()),
        ],
        [
          'POST /api/exemptions/:id/end',
          (given) =>
            post(`/api/exemptions/${made.id}/end`, {
              endDate: '2026-10-20',
              version: made.version,
              choices: [],
              groupAnswers: answer(given),
            }),
        ],
        [
          'POST /api/exemptions/:id/void',
          (given) =>
            post(`/api/exemptions/${made.id}/void`, {
              reason: 'Entered for the wrong student',
              version: made.version,
              groupAnswers: answer(given),
            }),
        ],
        [
          'PATCH /api/exemptions/:id',
          (given) =>
            patch(`/api/exemptions/${made.id}`, {
              ...fields,
              version: made.version,
              choices: [],
              groupAnswers: answer(given),
            }),
        ],
        [
          'POST /api/exemptions/batches/:batchId/end',
          (given) =>
            post(`/api/exemptions/batches/${made.batchId}/end`, {
              endDate: '2026-10-20',
              choices: [],
              groupAnswers: answer(given),
            }),
        ],
        [
          'POST /api/exemptions/batches/:batchId/void',
          (given) =>
            post(`/api/exemptions/batches/${made.batchId}/void`, {
              reason: 'Entered for the wrong student',
              groupAnswers: answer(given),
            }),
        ],
      ];
      for (const [name, send] of paths) {
        const before = await rowsOf();
        for (const given of [
          { groups: [{ subjectId: maths, groupId: southGroup }] },
          { groups: [{ subjectId: maths, groupId: UNKNOWN }] },
          { groups: [{ subjectId: UNKNOWN, groupId: northGroup }] },
          { notPlaced: [UNKNOWN] },
        ]) {
          const response = await send(given);
          expect(response.status, `${name} ${JSON.stringify(response.body)}`).toBe(404);
          expect(errorCode(response)).toBe('not_found');
        }
        expect(await rowsOf(), name).toEqual(before);
      }
    });
  });
});
