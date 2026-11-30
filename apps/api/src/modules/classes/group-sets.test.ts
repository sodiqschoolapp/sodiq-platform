import {
  automaticPlacementResultSchema,
  groupSetBoardSchema,
  groupSetListSchema,
  groupTakeOutResultSchema,
  studentDetailSchema,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CellsKit } from '../../testing/cells-kit.js';
import { closeQuarter } from '../../testing/closing-kit.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { relativesInput } from '../../testing/relatives-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';

const refusedWith = (response: Response, status: number, code: string) => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  expect(errorCode(response)).toBe(code);
};

// All names are invented. Task 11.29, pull request #415: docs/spec/05-classes-groups-subjects.md,
// Group sets ("The groups of one subject in one academic year that share a class … form a group
// set"; "Take out of the group"; "Who"); 07, Exemptions ("A full exemption that covers a subject
// … frees the student from being in a group of that subject while it is in force"; "A temporary
// exemption frees no one from a group"); edge/students-classes-groups, the rows of 29 November
// 2026. The clock stands at 23:55 on Saturday 10 October 2026 in Tashkent.
describe('group sets', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let cells: CellsKit;
  let year: string;
  let southYear: string;
  let maths: string;
  let english: string;
  let englishHead: string;
  let mathsHead: string;
  let senior: string;
  let tutor: string;
  let tutorClass: string;
  let count = 0;

  const FROM = new Date('2026-09-01T00:00:00+05:00');

  const get = (path: string, cookie = t.vicePrincipal, branch = t.north) =>
    t.get(path, branch, cookie);
  const post = (path: string, body: object = {}, cookie = t.vicePrincipal, branch = t.north) =>
    t.post(path, branch, body, cookie);

  function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    count += 1;
    return {
      uid: String(2607900 + count),
      firstName: 'Madina',
      lastName: `Rahimova${'c'.repeat(count % 9)}${String.fromCharCode(97 + (count % 26))}`,
      paternalName: null,
      sex: 'female',
      birthDate: `2013-05-${String((count % 28) + 1).padStart(2, '0')}`,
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
      contract: { number: `GS-2026/${String(count)}`, signedOn: '2026-08-20' },
      relatives: relativesInput(),
      ...overrides,
    };
  }

  /** A student of the class from 2 September, created before any group of the class: not placed. */
  async function pupil(classId: string, branch = t.north) {
    const response = await t.post('/api/people/students', branch, body({ classId }), t.admin);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return studentDetailSchema.parse(response.body);
  }

  const schoolClass = (branch = t.north, yearId = year) =>
    classes.schoolClass(branch, yearId, { grade: 7 });

  const group = (
    classIds: readonly string[],
    subject: string,
    input: { name?: string; branch?: string; year?: string } = {},
  ) =>
    classes.group(input.branch ?? t.north, input.year ?? year, subject, classIds, {
      size: 20,
      ...(input.name === undefined ? {} : { name: input.name }),
    });

  const place = (
    groupId: string,
    students: readonly { id: string }[],
    from = '2026-10-12',
    cookie = t.vicePrincipal,
    branch = t.north,
  ) =>
    post(
      `/api/groups/${groupId}/members`,
      { students: students.map((one) => ({ id: one.id })), from },
      cookie,
      branch,
    );

  const memberOf = async (groupId: string, studentId: string) => {
    const row = await t.database.migrator
      .selectFrom('group_memberships')
      .select('id')
      .where('group_id', '=', groupId)
      .where('student_id', '=', studentId)
      .executeTakeFirstOrThrow();
    return row.id;
  };

  const takeOut = (
    groupId: string,
    memberId: string,
    input: { from?: string; journalEntries?: { reason: string; seen: object[] } } = {},
    cookie = t.vicePrincipal,
  ) => post(`/api/groups/${groupId}/members/${memberId}/take-out`, input, cookie);

  const rowOf = (memberId: string) =>
    t.database.migrator
      .selectFrom('group_memberships')
      .select(['valid_from', 'valid_until', 'ended_by'])
      .where('id', '=', memberId)
      .executeTakeFirstOrThrow();

  const setsOf = async (query = '', cookie = t.vicePrincipal) => {
    const response = await get(`/api/groups/sets${query}`, cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return groupSetListSchema.parse(response.body);
  };

  const boardOf = async (groupId: string, on = '2026-10-12', cookie = t.vicePrincipal) => {
    const response = await get(`/api/groups/${groupId}/set?on=${on}`, cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return groupSetBoardSchema.parse(response.body);
  };

  /** A full (or temporary) exemption from the subject, made by the route. */
  async function exempt(studentId: string, subjectId: string, kind: 'full' | 'temporary' = 'full') {
    const response = await post('/api/exemptions', {
      studentIds: [studentId],
      kind,
      subjectIds: [subjectId],
      startDate: '2026-10-10',
      endDate: kind === 'full' ? null : '2026-12-25',
      slots: null,
      category: 'competition',
      detail: 'A regional olympiad',
      choices: [],
    }).set('Idempotency-Key', randomUUID());
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  }

  async function signedIn(role: string, subjectIds?: readonly string[]) {
    count += 1;
    const browser = await t.kit.completeSession(
      'Sardor',
      `Nazarov${'abcdefghij'.charAt(count % 10)}${'klmnopqrst'.charAt(Math.floor(count / 10) % 10)}`,
    );
    const given = await t.kit.giveRole(browser.account.id, {
      role: role as never,
      ...(role === 'senior_head_teacher' ? {} : { branchId: t.north }),
      ...(role === 'tutor' ? { validFrom: FROM } : {}),
      ...(subjectIds === undefined ? {} : { subjectIds }),
    });
    return { cookie: browser.cookie, assignment: given.id, accountId: browser.account.id };
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    classes = new ClassesKit(t.database.migrator);
    cells = await CellsKit.create(t.database.migrator);
    year = await classes.year(t.north);
    southYear = await classes.year(t.south);
    maths = await classes.subject({ grades: [7, 8] });
    english = cells.subject;
    englishHead = (await signedIn('head_teacher', [english])).cookie;
    mathsHead = (await signedIn('head_teacher', [maths])).cookie;
    senior = (await signedIn('senior_head_teacher', [english])).cookie;
    const tutoring = await signedIn('tutor');
    tutor = tutoring.cookie;
    await classes.person(t.north, ['uz'], { accountId: tutoring.accountId });
    tutorClass = await schoolClass();
    await classes.tutorRow(t.north, tutorClass, tutoring.assignment, { from: FROM });
  });

  afterAll(async () => {
    await t.close();
  });

  // Done when: "three English groups across 7 Yale, 7 Oxford and 7 Princeton show as one set with
  // its counts, and a class split for mathematics as another".
  describe('the Groups page by set', () => {
    it('shows the three English groups of 7 Yale, 7 Oxford and 7 Princeton as one set, a maths split as another', async () => {
      const yale = await schoolClass();
      const oxford = await schoolClass();
      const princeton = await schoolClass();
      const harvard = await schoolClass();
      const placed = await pupil(yale);
      const waiting = await pupil(oxford);
      const exempted = await pupil(princeton);
      await pupil(harvard);
      const e1 = await group([yale, oxford], english, { name: 'E-Set-1' });
      const e2 = await group([oxford, princeton], english, { name: 'E-Set-2' });
      const e3 = await group([princeton], english, { name: 'E-Set-3' });
      const m1 = await group([harvard], maths, { name: 'M-Split-1' });
      const m2 = await group([harvard], maths, { name: 'M-Split-2' });
      expect((await place(e1, [placed], '2026-10-10')).status).toBe(201);
      await exempt(exempted.id, english);
      const list = await setsOf();
      const englishSet = list.sets.find((one) => one.groups.some((g) => g.id === e1));
      expect(englishSet?.groups.map((g) => g.id).sort()).toEqual([e1, e2, e3].sort());
      expect(englishSet?.classes.map((one) => one.id).sort()).toEqual(
        [yale, oxford, princeton].sort(),
      );
      // A full exemption leaves a student in no English group, not counted as not placed.
      expect(englishSet).toMatchObject({ placed: 1, notPlaced: 1, exemptNoGroup: 1 });
      const mathsSet = list.sets.find((one) => one.groups.some((g) => g.id === m1));
      expect(mathsSet?.groups.map((g) => g.id).sort()).toEqual([m1, m2].sort());
      expect(mathsSet).toMatchObject({ placed: 0, notPlaced: 1, exemptNoGroup: 0 });
      // The filters: subject, and "with students not placed".
      const onlyEnglish = await setsOf(`?subjectId=${english}`);
      expect(onlyEnglish.sets.every((one) => one.subject.id === english)).toBe(true);
      expect(waiting).toBeTruthy();
    });

    it('lists the exempt students in no group apart, with kind and dates, and skips them when placing automatically', async () => {
      const oxford = await schoolClass();
      const full = await pupil(oxford);
      const temporary = await pupil(oxford);
      const plain = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Auto-1' });
      await exempt(full.id, english);
      // A temporary exemption frees no one from a group.
      await exempt(temporary.id, english, 'temporary');
      const board = await boardOf(e1);
      expect(board.notPlaced.map((one) => one.id).sort()).toEqual([temporary.id, plain.id].sort());
      expect(board.exemptNoGroup).toEqual([
        expect.objectContaining({
          id: full.id,
          exemption: { kind: 'full', from: '2026-10-10', until: '2027-05-31' },
        }),
      ]);
      const run = await post(`/api/groups/${e1}/set/automatic`, { from: '2026-10-12' });
      expect(run.status, JSON.stringify(run.body)).toBe(201);
      expect(
        automaticPlacementResultSchema
          .parse(run.body)
          .placed.map((one) => one.studentId)
          .sort(),
      ).toEqual([temporary.id, plain.id].sort());
    });

    it('lets a Tutor read the sets of own classes only, and names only own students', async () => {
      const other = await schoolClass();
      const own = await pupil(tutorClass);
      const stranger = await pupil(other);
      const shared = await group([tutorClass, other], maths, { name: 'M-Tutor' });
      const apart = await group([other], english, { name: 'E-Apart' });
      const list = await setsOf('', tutor);
      expect(list.sets.some((one) => one.groups.some((g) => g.id === shared))).toBe(true);
      expect(list.sets.some((one) => one.groups.some((g) => g.id === apart))).toBe(false);
      const board = await boardOf(shared, '2026-10-12', tutor);
      expect(board.notPlaced.map((one) => one.id)).toContain(own.id);
      expect(board.notPlaced.map((one) => one.id)).not.toContain(stranger.id);
      expect(board.othersCount).toBeGreaterThan(0);
      refusedWith(await get(`/api/groups/${apart}/set`, tutor), 403, 'permission_denied');
    });

    it("answers 404 for a set of an unknown group or another branch's", async () => {
      const southClass = await schoolClass(t.south, southYear);
      const southGroup = await group([southClass], english, { branch: t.south, year: southYear });
      refusedWith(await get(`/api/groups/${UNKNOWN}/set`), 404, 'not_found');
      refusedWith(await get(`/api/groups/${southGroup}/set`), 404, 'not_found');
    });
  });

  // Done when: "a Head Teacher of English places in an English set and is refused in mathematics
  // and in another branch, and cannot exempt, create or archive".
  describe('the Head Teachers place, take out and withdraw in own subjects', () => {
    it('lets a Head Teacher of English place, withdraw and take out in an English set, and refuses mathematics', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const two = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Head-1' });
      const m1 = await group([oxford], maths, { name: 'M-Head-1' });
      const planned = await place(e1, [one], '2026-10-20', englishHead);
      expect(planned.status, JSON.stringify(planned.body)).toBe(201);
      const plannedRow = await memberOf(e1, one.id);
      const withdrawn = await post(
        `/api/groups/${e1}/members/${plannedRow}/withdraw`,
        {},
        englishHead,
      );
      expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
      expect((await place(e1, [two], '2026-10-10', englishHead)).status).toBe(201);
      const taken = await takeOut(e1, await memberOf(e1, two.id), {}, englishHead);
      expect(taken.status, JSON.stringify(taken.body)).toBe(200);
      refusedWith(await place(m1, [one], '2026-10-12', englishHead), 403, 'permission_denied');
      refusedWith(
        await post(`/api/groups/${m1}/set/automatic`, { from: '2026-10-12' }, englishHead),
        403,
        'permission_denied',
      );
      // The Head Teacher of mathematics is refused the English set.
      refusedWith(await place(e1, [one], '2026-10-12', mathsHead), 403, 'permission_denied');
    });

    // Permission review of the code of task 11.29, must-fix 1 and 2: each route of the set,
    // called as the Head Teacher of English on a mathematics set and member.
    it('lets a Head Teacher of English read only English sets, and refuses a maths set, its withdraw and take-out', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const two = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Head-Read' });
      const m1 = await group([oxford], maths, { name: 'M-Head-Read' });
      const list = await setsOf('', englishHead);
      expect(list.sets.some((set) => set.groups.some((g) => g.id === e1))).toBe(true);
      expect(list.sets.some((set) => set.groups.some((g) => g.id === m1))).toBe(false);
      expect(list.sets.every((set) => set.subject.id === english)).toBe(true);
      expect((await boardOf(e1, '2026-10-12', englishHead)).notPlaced.map((s) => s.id)).toContain(
        one.id,
      );
      refusedWith(await get(`/api/groups/${m1}/set`, englishHead), 403, 'permission_denied');
      expect((await place(m1, [one], '2026-10-05')).status).toBe(201);
      expect((await place(m1, [two], '2026-10-20')).status).toBe(201);
      const inForce = await memberOf(m1, one.id);
      const planned = await memberOf(m1, two.id);
      const before = await t.auditCount();
      const stored = [await rowOf(inForce), await rowOf(planned)];
      refusedWith(await takeOut(m1, inForce, {}, englishHead), 403, 'permission_denied');
      refusedWith(
        await post(`/api/groups/${m1}/members/${planned}/withdraw`, {}, englishHead),
        403,
        'permission_denied',
      );
      expect(await t.auditCount()).toBe(before);
      expect([await rowOf(inForce), await rowOf(planned)]).toEqual(stored);
    });

    it('lets the Senior Head Teacher read, place automatically, take out and withdraw in own subjects in another branch, and refuses mathematics there', async () => {
      const southClass = await schoolClass(t.south, southYear);
      const one = await pupil(southClass, t.south);
      const two = await pupil(southClass, t.south);
      const three = await pupil(southClass, t.south);
      const four = await pupil(southClass, t.south);
      const e1 = await group([southClass], english, { branch: t.south, year: southYear });
      const m1 = await group([southClass], maths, { branch: t.south, year: southYear });
      const listed = await get('/api/groups/sets', senior, t.south);
      expect(listed.status, JSON.stringify(listed.body)).toBe(200);
      const sets = groupSetListSchema.parse(listed.body).sets;
      expect(sets.some((set) => set.groups.some((g) => g.id === e1))).toBe(true);
      expect(sets.some((set) => set.groups.some((g) => g.id === m1))).toBe(false);
      expect((await get(`/api/groups/${e1}/set?on=2026-10-12`, senior, t.south)).status).toBe(200);
      refusedWith(await get(`/api/groups/${m1}/set`, senior, t.south), 403, 'permission_denied');
      refusedWith(
        await post(`/api/groups/${m1}/set/automatic`, { from: '2026-10-12' }, senior, t.south),
        403,
        'permission_denied',
      );
      expect((await place(m1, [one], '2026-10-05', t.admin, t.south)).status).toBe(201);
      expect((await place(m1, [two], '2026-10-20', t.admin, t.south)).status).toBe(201);
      const mathsInForce = await memberOf(m1, one.id);
      const mathsPlanned = await memberOf(m1, two.id);
      const stored = [await rowOf(mathsInForce), await rowOf(mathsPlanned)];
      refusedWith(
        await post(`/api/groups/${m1}/members/${mathsInForce}/take-out`, {}, senior, t.south),
        403,
        'permission_denied',
      );
      refusedWith(
        await post(`/api/groups/${m1}/members/${mathsPlanned}/withdraw`, {}, senior, t.south),
        403,
        'permission_denied',
      );
      expect([await rowOf(mathsInForce), await rowOf(mathsPlanned)]).toEqual(stored);
      // In English: a placement in force taken out, the rest placed automatically and one of
      // those planned placements withdrawn.
      expect((await place(e1, [four], '2026-10-05', senior, t.south)).status).toBe(201);
      const run = await post(
        `/api/groups/${e1}/set/automatic`,
        { from: '2026-10-20' },
        senior,
        t.south,
      );
      expect(run.status, JSON.stringify(run.body)).toBe(201);
      expect(
        automaticPlacementResultSchema
          .parse(run.body)
          .placed.map((placed) => placed.studentId)
          .sort(),
      ).toEqual([one.id, two.id, three.id].sort());
      const taken = await post(
        `/api/groups/${e1}/members/${await memberOf(e1, four.id)}/take-out`,
        {},
        senior,
        t.south,
      );
      expect(taken.status, JSON.stringify(taken.body)).toBe(200);
      const withdrawn = await post(
        `/api/groups/${e1}/members/${await memberOf(e1, two.id)}/withdraw`,
        {},
        senior,
        t.south,
      );
      expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
    });

    it('refuses a Head Teacher an exemption, a group create, an edit and an archive', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Head-2' });
      refusedWith(
        await post(
          '/api/exemptions',
          {
            studentIds: [one.id],
            kind: 'full',
            subjectIds: [english],
            startDate: '2026-10-12',
            endDate: null,
            slots: null,
            category: 'illness',
            detail: 'A certificate',
            choices: [],
          },
          englishHead,
        ),
        403,
        'permission_denied',
      );
      refusedWith(
        await post(
          '/api/groups',
          {
            academicYearId: year,
            subjectId: english,
            name: 'E-Head-New',
            classIds: [oxford],
            language: 'uz',
            maxSize: 20,
            sex: null,
            confirmLanguage: false,
          },
          englishHead,
        ),
        403,
        'permission_denied',
      );
      refusedWith(
        await post(`/api/groups/${e1}/archive`, { version: 0 }, englishHead),
        403,
        'permission_denied',
      );
      // Nor an edit of the group (`02`, Head Teacher; spec review of the code, must-fix 8).
      refusedWith(
        await t.put(`/api/groups/${e1}`, t.north, { name: 'E-Head-2b', version: 0 }, englishHead),
        403,
        'permission_denied',
      );
    });

    it('lets the Senior Head Teacher place in own subjects in another branch, and refuses another subject', async () => {
      const southClass = await schoolClass(t.south, southYear);
      const one = await pupil(southClass, t.south);
      const e1 = await group([southClass], english, { branch: t.south, year: southYear });
      const m1 = await group([southClass], maths, { branch: t.south, year: southYear });
      const response = await place(e1, [one], '2026-10-12', senior, t.south);
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      refusedWith(await place(m1, [one], '2026-10-12', senior, t.south), 403, 'permission_denied');
      // A Head Teacher has no assignment in the South branch.
      refusedWith(
        await place(e1, [one], '2026-10-12', englishHead, t.south),
        403,
        'permission_denied',
      );
    });

    it('lets the Principal read a set and refuses the Principal and a Teacher placing', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Read' });
      await boardOf(e1, '2026-10-12', t.principal);
      refusedWith(await place(e1, [one], '2026-10-12', t.principal), 403, 'permission_denied');
      refusedWith(await get(`/api/groups/${e1}/set`, t.teacher), 403, 'permission_denied');
      refusedWith(await place(e1, [one], '2026-10-12', t.teacher), 403, 'permission_denied');
    });
  });

  // Done when: "a placement taken out with nothing entered leaves no trace in the group's journal,
  // and one with entries keeps them there".
  describe('"Take out of the group"', () => {
    it('removes a placement with nothing entered as if it never was, and the student is back under not placed', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-1' });
      expect((await place(e1, [one], '2026-10-05')).status).toBe(201);
      const member = await memberOf(e1, one.id);
      const response = await takeOut(e1, member);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(groupTakeOutResultSchema.parse(response.body)).toEqual({
        result: 'removed',
        from: '2026-10-05',
      });
      expect(await rowOf(member)).toEqual({
        valid_from: '2026-10-05',
        valid_until: '2026-10-05',
        ended_by: 'removed',
      });
      const [entry] = await t.entries('student.group_removed', one.id);
      expect(entry).toMatchObject({
        assignment_id: t.viceAssignment,
        new_value: { endedBy: 'removed' },
      });
      expect((await boardOf(e1)).notPlaced.map((s) => s.id)).toContain(one.id);
    });

    it('takes a placement with entries out from tomorrow, keeping the entries, and refuses today', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-2' });
      expect((await place(e1, [one], '2026-10-05')).status).toBe(201);
      const member = await memberOf(e1, one.id);
      const lesson = await cells.groupLesson(t.north, year, e1, '2026-10-10');
      await cells.cell(t.north, {
        lessonId: lesson,
        studentId: one.id,
        mark: 1,
        by: await classes.account(),
        at: '2026-10-10T10:00:00+05:00',
      });
      refusedWith(
        await takeOut(e1, member, { from: '2026-10-10' }),
        409,
        'group_take_out_has_entries_today',
      );
      const response = await takeOut(e1, member);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(groupTakeOutResultSchema.parse(response.body)).toEqual({
        result: 'taken_out',
        from: '2026-10-11',
      });
      expect(await rowOf(member)).toEqual({
        valid_from: '2026-10-05',
        valid_until: '2026-10-11',
        ended_by: 'taken_out',
      });
      const kept = await t.database.migrator
        .selectFrom('journal_cells')
        .select('mark')
        .where('lesson_id', '=', lesson)
        .where('student_id', '=', one.id)
        .execute();
      expect(kept).toEqual([{ mark: 1 }]);
      const [entry] = await t.entries('student.group_taken_out', one.id);
      expect(entry).toMatchObject({ new_value: { until: '2026-10-11', endedBy: 'taken_out' } });
    });

    it('refuses a Head Teacher a past date, and a planned placement to anyone', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const two = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-3' });
      expect((await place(e1, [one], '2026-10-05')).status).toBe(201);
      const member = await memberOf(e1, one.id);
      const lesson = await cells.groupLesson(t.north, year, e1, '2026-10-06');
      await cells.cell(t.north, {
        lessonId: lesson,
        studentId: one.id,
        mark: 1,
        by: await classes.account(),
        at: '2026-10-06T10:00:00+05:00',
      });
      refusedWith(
        await takeOut(e1, member, { from: '2026-10-08' }, englishHead),
        403,
        'group_take_out_past_date',
      );
      // The Academic Vice Principal may, after the entries.
      const past = await takeOut(e1, member, { from: '2026-10-08' });
      expect(past.status, JSON.stringify(past.body)).toBe(200);
      expect((await place(e1, [two], '2026-10-20')).status).toBe(201);
      refusedWith(await takeOut(e1, await memberOf(e1, two.id)), 409, 'group_membership_planned');
    });

    // Spec review of the code, must-fix 1 (`05`, Group sets: "with the entries on or after the
    // date handled as for a backdated transfer"; edge/students-classes-groups row 12).
    it('lists the entries on or after a past date, and voids them with a reason for the Academic Vice Principal', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-Void' });
      expect((await place(e1, [one], '2026-10-01')).status).toBe(201);
      const member = await memberOf(e1, one.id);
      const lesson = await cells.groupLesson(t.north, year, e1, '2026-10-06');
      const cell = await cells.cell(t.north, {
        lessonId: lesson,
        studentId: one.id,
        mark: 1,
        by: await classes.account(),
        at: '2026-10-06T10:00:00+05:00',
      });
      const stored = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['id', 'version'])
        .where('lesson_id', '=', lesson)
        .where('student_id', '=', one.id)
        .executeTakeFirstOrThrow();
      expect(cell).toBeDefined();
      const asked = await takeOut(e1, member, { from: '2026-10-04' });
      refusedWith(asked, 409, 'journal_entries');
      expect(
        (asked.body as { error: { details: { recordId?: string; voidable?: boolean }[] } }).error
          .details,
      ).toEqual([
        expect.objectContaining({
          recordId: stored.id,
          journalEntry: expect.objectContaining({ voidable: true }) as unknown,
        }),
      ]);
      expect(await rowOf(member)).toMatchObject({ ended_by: null });
      const response = await takeOut(e1, member, {
        from: '2026-10-04',
        journalEntries: {
          reason: 'Placed in the wrong group',
          seen: [{ id: stored.id, version: stored.version }],
        },
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(groupTakeOutResultSchema.parse(response.body)).toEqual({
        result: 'taken_out',
        from: '2026-10-04',
      });
      const after = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['mark', 'changed_how'])
        .where('id', '=', stored.id)
        .executeTakeFirstOrThrow();
      expect(after).toEqual({ mark: null, changed_how: 'transfer' });
      const voids = await t.database.migrator
        .selectFrom('journal_voids')
        .select(['group_membership_id', 'mark', 'reason'])
        .where('cell_id', '=', stored.id)
        .execute();
      expect(voids).toEqual([
        { group_membership_id: member, mark: 1, reason: 'Placed in the wrong group' },
      ]);
      const [entry] = await t.entries('student.group_taken_out', one.id);
      expect(entry).toMatchObject({
        assignment_id: t.viceAssignment,
        new_value: {
          until: '2026-10-04',
          journalVoids: [{ kind: 'cell', entryId: stored.id, reason: 'Placed in the wrong group' }],
        },
      });
    });

    // .claude/rules/api.md: one 404 per body id, the rows of both branches unchanged.
    it('answers 404 for a seen entry of another branch or an unknown one on a take-out, changing nothing', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-Seen' });
      expect((await place(e1, [one], '2026-10-01')).status).toBe(201);
      const member = await memberOf(e1, one.id);
      const lesson = await cells.groupLesson(t.north, year, e1, '2026-10-06');
      await cells.cell(t.north, {
        lessonId: lesson,
        studentId: one.id,
        mark: 1,
        by: await classes.account(),
        at: '2026-10-06T10:00:00+05:00',
      });
      const southClass = await schoolClass(t.south, southYear);
      const southPupil = await pupil(southClass, t.south);
      const southGroup = await group([southClass], english, { branch: t.south, year: southYear });
      expect((await place(southGroup, [southPupil], '2026-10-01', t.admin, t.south)).status).toBe(
        201,
      );
      const southLesson = await cells.groupLesson(t.south, southYear, southGroup, '2026-10-06');
      await cells.cell(t.south, {
        lessonId: southLesson,
        studentId: southPupil.id,
        mark: 1,
        by: await classes.account(),
        at: '2026-10-06T10:00:00+05:00',
      });
      const southCell = await t.database.migrator
        .selectFrom('journal_cells')
        .select('id')
        .where('lesson_id', '=', southLesson)
        .executeTakeFirstOrThrow();
      const tables = async () => ({
        memberships: await t.database.migrator
          .selectFrom('group_memberships')
          .selectAll()
          .where('branch_id', 'in', [t.north, t.south])
          .orderBy('id')
          .execute(),
        cells: await t.database.migrator
          .selectFrom('journal_cells')
          .selectAll()
          .where('branch_id', 'in', [t.north, t.south])
          .orderBy('id')
          .execute(),
        voids: await t.database.migrator
          .selectFrom('journal_voids')
          .selectAll()
          .orderBy('id')
          .execute(),
        audit: await t.auditCount(),
      });
      const before = await tables();
      for (const id of [southCell.id, UNKNOWN]) {
        refusedWith(
          await takeOut(e1, member, {
            from: '2026-10-04',
            journalEntries: { reason: 'Placed in the wrong group', seen: [{ id, version: 1 }] },
          }),
          404,
          'not_found',
        );
      }
      expect(await tables()).toEqual(before);
    });

    // The review of the code, round 1, finding 5 (`.claude/rules/api.md`: each refusal reached
    // through the route with every earlier check passing).
    it('refuses a take-out of a row no longer in force, and a date outside the row', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const two = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-Refusals' });
      expect((await place(e1, [one, two], '2026-10-05')).status).toBe(201);
      const removed = await memberOf(e1, one.id);
      expect((await takeOut(e1, removed)).status).toBe(200);
      refusedWith(await takeOut(e1, removed), 409, 'group_membership_not_in_force');
      const member = await memberOf(e1, two.id);
      const lesson = await cells.groupLesson(t.north, year, e1, '2026-10-06');
      await cells.cell(t.north, {
        lessonId: lesson,
        studentId: two.id,
        mark: 1,
        by: await classes.account(),
        at: '2026-10-06T10:00:00+05:00',
      });
      // With an entry the row is not removed; a date on its first day is outside it.
      refusedWith(await takeOut(e1, member, { from: '2026-10-05' }), 409, 'group_take_out_date');
      refusedWith(await takeOut(e1, member, { from: '2027-07-01' }), 409, 'group_take_out_date');
      expect(await rowOf(member)).toMatchObject({ ended_by: null });
    });

    // Finding 4 and 5: the take-out locks the student's entries before it reads them, so a cell
    // saved at the same moment commits first and the row is taken out from tomorrow, never
    // "removed" and never refused (`group_take_out_has_entries`, the guard's mapping, is then
    // reached by no route: `group_memberships_removed_empty` is tested in cells.database.test.ts).
    it('waits for a cell saved at the same moment, then takes the row out from tomorrow', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-Race' });
      expect((await place(e1, [one], '2026-10-05')).status).toBe(201);
      const member = await memberOf(e1, one.id);
      const lesson = await cells.groupLesson(t.north, year, e1, '2026-10-08');
      const by = await classes.account();
      let release = (): void => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let heldPid = 0;
      let saved = (): void => undefined;
      const written = new Promise<void>((resolve) => {
        saved = resolve;
      });
      const held = t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', '2026-10-08T10:00:00+05:00', true)`.execute(
          transaction,
        );
        heldPid =
          (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)).rows[0]
            ?.pid ?? 0;
        await transaction
          .insertInto('journal_cells')
          .values({
            branch_id: t.north,
            lesson_id: lesson,
            student_id: one.id,
            mark: 1,
            version: 1,
            changed_by: by,
            changed_how: 'entry',
            changed_at: new Date('2026-10-08T10:00:00+05:00'),
          })
          .execute();
        saved();
        await gate;
      });
      await written;
      const taking = new Promise<Response>((resolve, reject) => {
        takeOut(e1, member).then(resolve, reject);
      });
      for (;;) {
        const waiting = await sql<{ n: number }>`
          select count(*)::int as n from pg_stat_activity
          where ${heldPid}::int = any(pg_blocking_pids(pid))
        `.execute(t.database.migrator);
        if ((waiting.rows[0]?.n ?? 0) > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      release();
      await held;
      const response = await taking;
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(groupTakeOutResultSchema.parse(response.body)).toEqual({
        result: 'taken_out',
        from: '2026-10-11',
      });
    });

    // The review of the code, round 1, finding 3 (`05`, Group sets; 0193: a taken-out row never
    // grows back): a leaving or a class move dated before the take-out, then taken back, gives the
    // row back to the take-out's date and no further.
    it('keeps the take-out when an earlier leaving or class move is taken back', async () => {
      const versionOf = async (id: string) =>
        studentDetailSchema.parse((await get(`/api/people/students/${id}`)).body).version;
      const groupEnd = async (memberId: string) => (await rowOf(memberId)).valid_until;
      const oxford = await schoolClass();
      const yale = await schoolClass();
      const one = await pupil(oxford);
      const two = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-Kept' });
      expect((await place(e1, [one, two], '2026-10-05')).status).toBe(201);
      // An entry for each, so the take-out ends the row from its date instead of removing it.
      const lesson = await cells.groupLesson(t.north, year, e1, '2026-10-06');
      const by = await classes.account();
      for (const student of [one, two]) {
        await cells.cell(t.north, {
          lessonId: lesson,
          studentId: student.id,
          mark: 1,
          by,
          at: '2026-10-06T10:00:00+05:00',
        });
      }
      for (const student of [one, two]) {
        const taken = await takeOut(e1, await memberOf(e1, student.id), { from: '2026-11-10' });
        expect(taken.status, JSON.stringify(taken.body)).toBe(200);
      }
      const first = await memberOf(e1, one.id);
      const second = await memberOf(e1, two.id);
      // A leaving with its last day on 4 November, then cancelled.
      const leaving = await post(`/api/people/students/${one.id}/leaving`, {
        lastDay: '2026-11-04',
        reason: 'Moved abroad',
        version: await versionOf(one.id),
      });
      expect(leaving.status, JSON.stringify(leaving.body)).toBe(200);
      expect(await groupEnd(first)).toBe('2026-11-05');
      const cancelled = await post(`/api/people/students/${one.id}/leaving/cancel`, {
        version: await versionOf(one.id),
      });
      expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
      expect(await rowOf(first)).toMatchObject({
        valid_until: '2026-11-10',
        ended_by: 'taken_out',
      });
      // A class move from 5 November, then cancelled.
      const moved = await post('/api/classes/transfers', {
        studentId: two.id,
        version: await versionOf(two.id),
        toClassId: yale,
        from: '2026-11-05',
      });
      expect(moved.status, JSON.stringify(moved.body)).toBe(200);
      const move = studentDetailSchema.parse(moved.body).scheduledMoves[0];
      if (move === undefined) throw new Error('No scheduled move.');
      expect(await groupEnd(second)).toBe('2026-11-05');
      const back = await post(`/api/classes/transfers/${move.id}/cancel`, {
        version: await versionOf(two.id),
      });
      expect(back.status, JSON.stringify(back.body)).toBe(200);
      expect(await rowOf(second)).toMatchObject({
        valid_until: '2026-11-10',
        ended_by: 'taken_out',
      });
    });

    it('refuses a Head Teacher the take-out of a student under a full exemption, and lets the Academic Vice Principal', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-4' });
      expect((await place(e1, [one], '2026-10-05')).status).toBe(201);
      await exempt(one.id, english);
      const member = await memberOf(e1, one.id);
      refusedWith(await takeOut(e1, member, {}, englishHead), 409, 'group_take_out_exempt');
      const response = await takeOut(e1, member);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      // Exempt and in no group: listed apart, not as not placed.
      const board = await boardOf(e1);
      expect(board.exemptNoGroup.map((s) => s.id)).toContain(one.id);
      expect(board.notPlaced.map((s) => s.id)).not.toContain(one.id);
    });

    // Permission review of the code of task 11.29, should-fix 1: the exemption is the part only
    // the Academic Vice Principal may do, so the entry names that assignment, not the first.
    it('names the Academic Vice Principal assignment in the entry of an exempt take-out by an account that is also a Head Teacher', async () => {
      // A Head Teacher of another subject: English has its holder already.
      const both = await signedIn('head_teacher', [await classes.subject({ grades: [7, 8] })]);
      const vice = await t.kit.giveRole(both.accountId, {
        role: 'academic_vice_principal',
        branchId: t.north,
      });
      expect(both.assignment < vice.id).toBe(true);
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-Both' });
      expect((await place(e1, [one], '2026-10-05')).status).toBe(201);
      await exempt(one.id, english);
      const response = await takeOut(e1, await memberOf(e1, one.id), {}, both.cookie);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const [entry] = await t.entries('student.group_removed', one.id);
      expect(entry).toMatchObject({ assignment_id: vice.id });
    });

    it('answers 404 for a member of another group, of another branch or unknown, changing nothing', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Out-5' });
      const e2 = await group([oxford], english, { name: 'E-Out-6' });
      expect((await place(e1, [one], '2026-10-05')).status).toBe(201);
      const member = await memberOf(e1, one.id);
      const southClass = await schoolClass(t.south, southYear);
      const southPupil = await pupil(southClass, t.south);
      const southGroup = await group([southClass], english, { branch: t.south, year: southYear });
      expect((await place(southGroup, [southPupil], '2026-10-05', t.admin, t.south)).status).toBe(
        201,
      );
      const southMember = await memberOf(southGroup, southPupil.id);
      const memberships = async () =>
        t.database.migrator
          .selectFrom('group_memberships')
          .selectAll()
          .where('branch_id', 'in', [t.north, t.south])
          .orderBy('id')
          .execute();
      const rows = async () => ({
        north: await t.rowsOf(t.north),
        south: await t.rowsOf(t.south),
        memberships: await memberships(),
      });
      const before = await t.auditCount();
      const stored = await rows();
      refusedWith(await takeOut(e2, member), 404, 'not_found');
      refusedWith(await takeOut(e1, UNKNOWN), 404, 'not_found');
      refusedWith(await takeOut(UNKNOWN, member), 404, 'not_found');
      // Another branch's group and member row, sent with the branch of the request.
      refusedWith(await takeOut(southGroup, southMember), 404, 'not_found');
      refusedWith(await takeOut(e1, southMember), 404, 'not_found');
      refusedWith(await takeOut(southGroup, member), 404, 'not_found');
      // The Super Admin, whose transaction holds every branch, too.
      refusedWith(await takeOut(southGroup, southMember, {}, t.admin), 404, 'not_found');
      expect(await t.auditCount()).toBe(before);
      expect(await rows()).toEqual(stored);
      expect(await rowOf(member)).toMatchObject({ ended_by: null });
      expect(await rowOf(southMember)).toMatchObject({ ended_by: null });
    });
  });

  // Spec review of the code, must-fix 8: a closed quarter. Last, as it closes the first quarter
  // of the year the other tests use.
  describe('a closed quarter', () => {
    it('refuses a past date in it, and takes out from tomorrow a placement that began in it', async () => {
      const oxford = await schoolClass();
      const one = await pupil(oxford);
      const e1 = await group([oxford], english, { name: 'E-Closed' });
      expect((await place(e1, [one], '2026-10-05')).status).toBe(201);
      const member = await memberOf(e1, one.id);
      const quarter = await t.database.migrator
        .selectFrom('quarters')
        .select(['id', 'end_date'])
        .where('academic_year_id', '=', year)
        .where('start_date', '<=', '2026-10-05')
        .where('end_date', '>=', '2026-10-05')
        .executeTakeFirstOrThrow();
      await closeQuarter(t.database, {
        branchId: t.north,
        quarterId: quarter.id,
        accountId: await classes.account(),
      });
      // The quarter closes after its last day: today is the second day after it, and the Super
      // Admin signs in then (the sessions of the kit would have idled out).
      const after = new Date(`${String(quarter.end_date)}T10:00:00+05:00`);
      after.setUTCDate(after.getUTCDate() + 2);
      t.clock.set(after);
      const browser = await t.kit.completeSession('Sardor', 'Closedquarter');
      await t.kit.giveRole(browser.account.id, { role: 'super_admin', validFrom: FROM });
      const admin = browser.cookie;
      const before = await t.auditCount();
      refusedWith(
        await takeOut(e1, member, { from: '2026-10-06' }, admin),
        409,
        'group_quarter_closed',
      );
      expect(await t.auditCount()).toBe(before);
      // Nothing entered, but the placement began in a closed quarter: not removed, ended.
      const response = await takeOut(e1, member, {}, admin);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(groupTakeOutResultSchema.parse(response.body).result).toBe('taken_out');
      expect(await rowOf(member)).toMatchObject({
        valid_from: '2026-10-05',
        ended_by: 'taken_out',
      });
    });
  });
});
