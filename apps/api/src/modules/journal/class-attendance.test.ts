import {
  REQUEST_KEY_HEADER,
  classAttendanceSchema,
  exemptionCreatedSchema,
  type ClassAttendance,
  type ClassAttendanceCell,
  type ExemptionCreate,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Transactions } from '../../database/transactions.js';
import { closeQuarter } from '../../testing/closing-kit.js';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { LessonsKit, at } from '../../testing/lessons-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import {
  OWN_CLASS_CASES,
  endTestSuperAdmins,
  gradeOf,
  ownRoleOf,
} from '../../testing/own-class-cases.js';
import { publishedScene } from '../../testing/published-scene.js';
import { Audit } from '../audit/audit.service.js';
import { saveCells } from './cells.js';

/**
 * Monday 26 October 2026, 10:00 in Tashkent. The day of three slots from 08:00 (45 minutes,
 * breaks of 10): soat 1 at 08:00, soat 2 at 08:55, soat 3 at 09:50.
 */
const DAY = '2026-10-26';
const MOMENT = '2026-10-26T10:00:00+05:00';
const PAGE = '/api/journal/class-attendance';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ??
  `status ${String(response.status)}`;

// All names are invented. Task 11.50: the Class attendance page (the proposed `07` text, Class
// attendance; the owner, 5 December 2026).
describe('the Class attendance page', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let lessonsKit: LessonsKit;
  let names = 0;

  const account = async () => {
    names += 1;
    return t.kit.completeSession('Sevara', `Ismoilova${'a'.repeat(names % 7)}`);
  };

  type Held = Parameters<DayTemplatesKit['kit']['giveRole']>[1];
  type Browser = { cookie: string; account: { id: string } };
  interface Calls {
    get: (path: string) => Promise<Response>;
    put: (path: string, body: object) => Promise<Response>;
    post: (path: string, body: object) => Promise<Response>;
  }

  async function as<T>(
    branch: string,
    browser: Browser,
    roles: readonly Omit<Held, 'validFrom'>[],
    work: (calls: Calls) => Promise<T>,
    moment = MOMENT,
  ): Promise<T> {
    for (const held of roles) {
      await t.kit.giveRole(browser.account.id, {
        ...held,
        validFrom: new Date('2026-09-01T00:00:00+05:00'),
      });
    }
    t.clock.set(moment);
    try {
      await t.database.migrator
        .updateTable('sessions')
        .set({ created_at: new Date(moment), last_used_at: new Date(moment) })
        .where('account_id', '=', browser.account.id)
        .execute();
      return await work({
        get: (path) => t.get(path, branch, browser.cookie),
        put: (path, body) => t.put(path, branch, body, browser.cookie),
        post: (path, body) =>
          t.post(path, branch, body, browser.cookie).set(REQUEST_KEY_HEADER, randomUUID()),
      });
    } finally {
      t.clock.set(START);
    }
  }

  const read = (response: Response): ClassAttendance => {
    expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(200);
    return classAttendanceSchema.parse(response.body);
  };

  const student = async (branch: string, classId: string, last: string): Promise<string> => {
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const id = await members.student(branch, {
      startsOn: '2026-09-01',
      grade: await gradeOf(t.database.migrator, classId),
    });
    await t.database.migrator
      .updateTable('students')
      .set({ first_name: 'Olim', last_name: last })
      .where('id', '=', id)
      .execute();
    await members.member({ branch, classId, studentId: id, from: '2026-09-01' });
    return id;
  };

  /** The Tutor (or Class teacher) of the class: a Tutor row from 1 September unless said. */
  async function tutorOf(
    branch: string,
    classId: string,
    input: {
      kind?: 'tutor' | 'acting';
      from?: Date;
      until?: Date;
      first?: string;
      last?: string;
    } = {},
  ): Promise<Browser & { assignment: string }> {
    const browser = await account();
    const assignment = await t.kit.giveRole(browser.account.id, {
      role: ownRoleOf(await gradeOf(t.database.migrator, classId)),
      branchId: branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    await load.classes.person(branch, ['uz'], {
      accountId: browser.account.id,
      ...(input.first === undefined ? {} : { first: input.first }),
      ...(input.last === undefined ? {} : { last: input.last }),
    });
    await load.classes.tutorRow(branch, classId, assignment.id, {
      ...(input.kind === undefined ? {} : { kind: input.kind }),
      ...(input.from === undefined ? {} : { from: input.from }),
      ...(input.until === undefined ? {} : { until: input.until }),
    });
    return { ...browser, assignment: assignment.id };
  }

  const saveAt = async (
    branch: string,
    moment: string,
    cells: { lessonId: string; studentId: string; value: number }[],
  ) => {
    t.clock.set(moment);
    try {
      const writer = await load.classes.account();
      await t.app.get(Transactions).run([branch], (transaction) =>
        saveCells(
          transaction,
          t.app.get(Audit),
          { accountId: writer },
          cells.map((cell) => ({ ...cell, workId: null, version: null })),
        ),
      );
    } finally {
      t.clock.set(START);
    }
  };

  const exemption = (
    studentId: string,
    choices: ExemptionCreate['choices'],
    kind: 'full' | 'temporary' = 'full',
  ): ExemptionCreate => ({
    kind,
    subjectIds: null,
    startDate: DAY,
    endDate: kind === 'full' ? null : DAY,
    slots: null,
    category: 'illness',
    detail: 'A certificate from the clinic',
    studentIds: [studentId],
    choices,
  });

  const cellAt = (answer: ClassAttendance, studentId: string, column: number) =>
    answer.students.find((one) => one.id === studentId)?.cells[column];

  /** The column of a soat (or, with none, of a start in minutes). */
  const columnOf = (answer: ClassAttendance, soat: number | null, start?: number) =>
    answer.columns.findIndex((one) =>
      soat === null ? one.soat === null && one.start === start : one.soat === soat,
    );

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
    lessonsKit = await LessonsKit.create(t.database.migrator);
  });

  afterEach(async () => {
    await endTestSuperAdmins(t.database.migrator, t.adminAssignment);
  });

  afterAll(async () => {
    await t.close();
  });

  /**
   * The content scene, class A (grade 7) on Monday 26 October at 10:00:
   * - soat 1 (08:00) maths of the class, held: Anvar 0, Botir 1, Charos 3, Dilnoza not entered,
   *   Erkin 0 stored then a full exemption from the 26th ("exempt" chosen for the maths: 5);
   * - soat 2 (08:55) a class lesson with no teacher recorded: started, not held, Anvar 0 stored
   *   before the teacher was taken off;
   * - soat 3 (09:50) three English groups in parallel, held: G1 of classes A and B (Anvar, Botir
   *   and Gulnora of class B), G2 (Charos), G3 (Dilnoza); Erkin in none: Anvar 3, Botir 2,
   *   Charos 1, Dilnoza 0, Gulnora 1;
   * - 11:00 (no soat of the day) a class lesson not yet started;
   * - 12:00 a class lesson cancelled.
   */
  async function content(input: { markEnglish3?: boolean; english2Teacher?: boolean } = {}) {
    const s = await publishedScene(t, load, { graded: true, secondSubject: true });
    const quarter = await t.database.migrator
      .selectFrom('quarters')
      .select('id')
      .where('academic_year_id', '=', s.year)
      .where('number', '=', 1)
      .executeTakeFirstOrThrow();
    const maths = await t.database.migrator
      .selectFrom('lessons')
      .select('id')
      .where('class_id', '=', s.classId)
      .where('lesson_date', '=', DAY)
      .executeTakeFirstOrThrow();
    const a = {
      anvar: await student(s.branch, s.classId, 'Abdullayev'),
      botir: await student(s.branch, s.classId, 'Boboyev'),
      charos: await student(s.branch, s.classId, 'Bozorova'),
      dilnoza: await student(s.branch, s.classId, 'Davronova'),
      erkin: await student(s.branch, s.classId, 'Ergashev'),
    };
    const gulnora = await student(s.branch, s.otherClass, 'Gulomova');
    const english = await load.classes.subject({ grades: [7] });
    const g1 = await load.classes.group(s.branch, s.year, english, [s.classId, s.otherClass], {
      name: 'English 1',
    });
    const g2 = await load.classes.group(s.branch, s.year, english, [s.classId], {
      name: 'English 2',
    });
    const g3 = await load.classes.group(s.branch, s.year, english, [s.classId], {
      name: 'English 3',
    });
    for (const [group, ids] of [
      [g1, [a.anvar, a.botir, gulnora]],
      [g2, [a.charos]],
      [g3, [a.dilnoza]],
    ] as const) {
      for (const id of ids) await lessonsKit.inGroup(s.branch, group, english, id);
    }

    /** A block at `start`–`end` with one lesson per unit, its teacher the row's fixture teacher. */
    const dated = async (
      units: readonly { classId: string | null; groupId: string | null }[],
      start: string,
      end: string,
      input: { teacher?: boolean; cancelled?: boolean } = {},
    ): Promise<string[]> => {
      const source = await lessonsKit.source(
        s.branch,
        s.year,
        units.map((one) => ({ ...one, subjectId: english })),
        '2026-10-12',
      );
      const block = await t.database.migrator
        .insertInto('lesson_blocks')
        .values({
          branch_id: s.branch,
          academic_year_id: s.year,
          quarter_id: quarter.id,
          lesson_date: DAY,
          starts_at: at(DAY, start),
          ends_at: at(DAY, end),
          version_id: source.versionId,
          pattern_block_id: source.patternBlockId,
        })
        .returning(['id', 'lesson_date', 'starts_at', 'ends_at'])
        .executeTakeFirstOrThrow();
      const ids: string[] = [];
      for (const [index, unit] of units.entries()) {
        const from = source.lessons[index];
        const row = await t.database.migrator
          .selectFrom('teaching_load_rows')
          .select('teacher_id')
          .where('id', '=', from?.loadRowId ?? '')
          .executeTakeFirstOrThrow();
        const lesson = await t.database.migrator
          .insertInto('lessons')
          .values({
            branch_id: s.branch,
            block_id: block.id,
            lesson_date: block.lesson_date,
            starts_at: block.starts_at,
            ends_at: block.ends_at,
            class_id: unit.classId,
            group_id: unit.groupId,
            subject_id: english,
            load_row_id: from?.loadRowId ?? '',
            pattern_entry_id: from?.patternEntryId ?? '',
            teacher_id: input.teacher === false ? null : row.teacher_id,
            ...(input.cancelled === true
              ? { cancel_cause: 'reason', cancel_reason: 'Excursion' }
              : {}),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        ids.push(lesson.id);
      }
      return ids;
    };
    const [notHeld] = await dated([{ classId: s.classId, groupId: null }], '08:55', '09:40');
    const groups = await dated(
      [
        { classId: null, groupId: g1 },
        { classId: null, groupId: g2 },
        { classId: null, groupId: g3 },
      ],
      '09:50',
      '10:35',
    );
    const [later] = await dated([{ classId: s.classId, groupId: null }], '11:00', '11:45');
    const [cancelled] = await dated([{ classId: s.classId, groupId: null }], '12:00', '12:45', {
      cancelled: true,
    });
    const [e1, e2, e3] = groups;
    if (notHeld === undefined || e1 === undefined || e2 === undefined || e3 === undefined) {
      throw new Error('The lessons of the scene.');
    }
    if (later === undefined || cancelled === undefined) throw new Error('The later lessons.');
    await saveAt(s.branch, '2026-10-26T10:20:00+05:00', [
      { lessonId: maths.id, studentId: a.anvar, value: 0 },
      { lessonId: maths.id, studentId: a.botir, value: 1 },
      { lessonId: maths.id, studentId: a.charos, value: 3 },
      { lessonId: maths.id, studentId: a.erkin, value: 0 },
      { lessonId: notHeld, studentId: a.anvar, value: 0 },
      { lessonId: e1, studentId: a.anvar, value: 3 },
      { lessonId: e1, studentId: a.botir, value: 2 },
      { lessonId: e1, studentId: gulnora, value: 1 },
      { lessonId: e2, studentId: a.charos, value: 1 },
      ...(input.markEnglish3 === false ? [] : [{ lessonId: e3, studentId: a.dilnoza, value: 0 }]),
    ]);
    // The soat-2 lesson loses its teacher after the mark was stored: started, not held.
    await t.database.migrator
      .updateTable('lessons')
      .set({ teacher_id: null })
      .where('id', '=', notHeld)
      .execute();
    // The mixed soat (spec review of the code, 3): English 2 loses its teacher too.
    if (input.english2Teacher === false) {
      await t.database.migrator
        .updateTable('lessons')
        .set({ teacher_id: null })
        .where('id', '=', e2)
        .execute();
    }
    const vice = await account();
    await as(
      s.branch,
      vice,
      [{ role: 'academic_vice_principal', branchId: s.branch }],
      async ({ post }) => {
        const created = await post(
          '/api/exemptions',
          // A 0 needs no choice: the lesson is exempt, its stored mark kept under it.
          exemption(a.erkin, []),
        );
        expect(created.status, JSON.stringify(created.body).slice(0, 600)).toBe(200);
        exemptionCreatedSchema.parse(created.body);
        // Botir exempt from 10:50 to 12:00 today: the lesson at 11:00, not yet started, shows 4.
        const temporary = await post('/api/exemptions', {
          ...exemption(a.botir, [], 'temporary'),
          slots: { start: '10:50', end: '12:00' },
        });
        expect(temporary.status, JSON.stringify(temporary.body).slice(0, 600)).toBe(200);
      },
      '2026-10-26T10:30:00+05:00',
    );
    return { s, a, gulnora, maths: maths.id, notHeld, english: [e1, e2, e3], later, cancelled };
  }

  describe('what a class’s day shows (the proposed 07 text, Class attendance)', () => {
    let c: Awaited<ReturnType<typeof content>>;
    let answer: ClassAttendance;

    beforeAll(async () => {
      c = await content();
      const admin = await account();
      answer = await as(c.s.branch, admin, [{ role: 'super_admin' }], async ({ get }) =>
        read(await get(`${PAGE}?classId=${c.s.classId}&date=${DAY}`)),
      );
    });

    it('has the class’s students on the date in the journal’s order, numbered from 1', () => {
      expect(answer.students.map((one) => [one.number, one.id])).toEqual([
        [1, c.a.anvar],
        [2, c.a.botir],
        [3, c.a.charos],
        [4, c.a.dilnoza],
        [5, c.a.erkin],
      ]);
      // Gulnora of the other class shares a group, never a row.
      expect(answer.students.some((one) => one.id === c.gulnora)).toBe(false);
    });

    it('makes one column per soat, a soat of three English groups one column; the cancelled lesson is none', () => {
      expect(answer.columns.map((one) => [one.soat, one.state])).toEqual([
        [1, 'held'],
        [2, 'not_held'],
        [3, 'held'],
        [null, 'not_started'],
      ]);
      const english = answer.columns[columnOf(answer, 3)];
      expect(english?.lessons.map((one) => [one.id, one.group])).toEqual([
        [c.english[0], 'English 1'],
        [c.english[1], 'English 2'],
        [c.english[2], 'English 3'],
      ]);
      expect(answer.columns.flatMap((one) => one.lessons.map((lesson) => lesson.id))).not.toContain(
        c.cancelled,
      );
      expect(answer.columns[columnOf(answer, null, 660)]?.lessons.map((one) => one.id)).toEqual([
        c.later,
      ]);
    });

    it('gives each student the cell of their own group, and an empty cell in no lesson of a soat', () => {
      const soat3 = columnOf(answer, 3);
      expect(cellAt(answer, c.a.anvar, soat3)).toEqual({
        kind: 'mark',
        lessonId: c.english[0],
        mark: 3,
        counted: true,
      });
      expect(cellAt(answer, c.a.charos, soat3)).toMatchObject({ lessonId: c.english[1], mark: 1 });
      expect(cellAt(answer, c.a.dilnoza, soat3)).toMatchObject({ lessonId: c.english[2], mark: 0 });
      expect(cellAt(answer, c.a.erkin, soat3)).toEqual({ kind: 'none' });
    });

    it('shows an exempt lesson as 5 over a stored 0 and leaves it out of the day, the footer and "covers"', () => {
      const soat1 = columnOf(answer, 1);
      expect(cellAt(answer, c.a.erkin, soat1)).toEqual<ClassAttendanceCell>({
        kind: 'exempt',
        lessonId: c.maths,
        exemption: 'full',
      });
      const erkin = answer.students.find((one) => one.id === c.a.erkin);
      expect(erkin?.day).toMatchObject({ attended: 0, marked: 0, exempt: 1 });
      expect(erkin?.covers).toEqual([]);
    });

    it('counts a not-entered held lesson as unmarked, and a lesson not yet started as neither', () => {
      const dilnoza = answer.students.find((one) => one.id === c.a.dilnoza);
      expect(dilnoza?.cells[columnOf(answer, 1)]).toEqual({
        kind: 'not_entered',
        lessonId: c.maths,
        counted: true,
      });
      expect(dilnoza?.cells[columnOf(answer, null, 660)]).toEqual({
        kind: 'not_started',
        lessonId: c.later,
      });
      // Maths unmarked, English 0: marked 1, attended 0, unmarked 1.
      expect(dilnoza?.day).toMatchObject({ attended: 0, marked: 1, unmarked: 1, exempt: 0 });
    });

    it('draws a 0 of a started lesson with no teacher, never counts it, and leaves it out of "covers"', () => {
      const anvar = answer.students.find((one) => one.id === c.a.anvar);
      expect(anvar?.cells[columnOf(answer, 2)]).toEqual({
        kind: 'mark',
        lessonId: c.notHeld,
        mark: 0,
        counted: false,
      });
      // Maths 0, English 3: the held lessons only.
      expect(anvar?.day).toMatchObject({ attended: 0, marked: 2, unmarked: 0 });
      // The columns of soats 1 and 3.
      expect(anvar?.covers).toEqual([columnOf(answer, 1), columnOf(answer, 3)]);
      expect(answer.columns[columnOf(answer, 2)]?.figure).toBeNull();
    });

    it('gives the class’s day under Kun from `dailyAttendance` over every student’s counted cells (task 11.51)', () => {
      // Soat 1: Anvar 0, Botir 1, Charos 3, Dilnoza not entered, Erkin exempt; soat 3: Anvar 3,
      // Botir 2, Charos 1, Dilnoza 0. The not-held soat 2 and the lesson not started count nothing.
      expect(answer.dayFigure).toMatchObject({ attended: 3, marked: 7, unmarked: 1, exempt: 1 });
    });

    it('lists in "covers" the columns of the day’s 0 and 3 cells', () => {
      const covers = Object.fromEntries(answer.students.map((one) => [one.id, one.covers]));
      const [one, three] = [columnOf(answer, 1), columnOf(answer, 3)];
      expect(covers).toEqual({
        [c.a.anvar]: [one, three],
        [c.a.botir]: [],
        [c.a.charos]: [one],
        [c.a.dilnoza]: [three],
        [c.a.erkin]: [],
      });
    });

    it('shows a temporary exemption as 4, on a lesson not yet started too', () => {
      expect(cellAt(answer, c.a.botir, columnOf(answer, null, 660))).toEqual<ClassAttendanceCell>({
        kind: 'exempt',
        lessonId: c.later,
        exemption: 'temporary',
      });
    });

    it('sums each held column in the footer: attended of marked, and "Not entered" for none', () => {
      const maths = answer.columns[columnOf(answer, 1)];
      // Botir 1 of Anvar 0, Botir 1, Charos 3; Dilnoza unmarked; Erkin exempt.
      expect(maths?.figure).toMatchObject({ attended: 1, marked: 3, unmarked: 1, exempt: 1 });
      expect(maths?.notEntered).toEqual([]);
      expect(answer.columns[columnOf(answer, 3)]?.notEntered).toEqual([]);
      // The class's students only: Anvar 3, Botir 2, Charos 1, Dilnoza 0 (Gulnora left out).
      expect(answer.columns[columnOf(answer, 3)]?.figure).toMatchObject({
        attended: 2,
        marked: 4,
      });
      expect(answer.columns[columnOf(answer, 3)]?.now).toBe(true);
    });
  });

  it('says "Not entered" for a held lesson with no mark at all', async () => {
    const s = await publishedScene(t, load, { graded: true });
    await student(s.branch, s.classId, 'Nazarov');
    const admin = await account();
    const answer = await as(s.branch, admin, [{ role: 'super_admin' }], async ({ get }) =>
      read(await get(`${PAGE}?classId=${s.classId}&date=${DAY}`)),
    );
    const lessonId = answer.columns[0]?.lessons[0]?.id;
    expect(answer.columns.map((one) => [one.soat, one.notEntered])).toEqual([[1, [lessonId]]]);
    expect(answer.columns[0]?.figure).toMatchObject({ attended: 0, marked: 0, unmarked: 1 });
  });

  it('decides a soat of parallel lessons lesson by lesson: one not held, one held with no mark', async () => {
    const c = await content({ markEnglish3: false, english2Teacher: false });
    const admin = await account();
    const answer = await as(c.s.branch, admin, [{ role: 'super_admin' }], async ({ get }) =>
      read(await get(`${PAGE}?classId=${c.s.classId}&date=${DAY}`)),
    );
    const place = columnOf(answer, 3);
    const english = answer.columns[place];
    // Held while one of its lessons is held, whichever lesson comes first.
    expect(english?.state).toBe('held');
    expect(english?.lessons.map((one) => one.state)).toEqual(['held', 'not_held', 'held']);
    // English 3 is held and has no mark: "Not entered", though English 1 is marked.
    expect(english?.notEntered).toEqual([c.english[2]]);
    expect(cellAt(answer, c.a.dilnoza, place)).toEqual({
      kind: 'not_entered',
      lessonId: c.english[2],
      counted: true,
    });
    // Charos's English 2 has no teacher: drawn, not counted; the footer counts English 1 only.
    expect(cellAt(answer, c.a.charos, place)).toEqual({
      kind: 'mark',
      lessonId: c.english[1],
      mark: 1,
      counted: false,
    });
    expect(english?.figure).toMatchObject({ attended: 1, marked: 2, unmarked: 1 });
  });

  it('leaves out a student who joined after the date and one who left before it', async () => {
    const s = await publishedScene(t, load, { graded: true });
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const stays = await student(s.branch, s.classId, 'Rahimov');
    const joins = await members.student(s.branch, { startsOn: '2026-09-01', grade: 7 });
    await members.member({
      branch: s.branch,
      classId: s.classId,
      studentId: joins,
      from: '2026-10-27',
    });
    const left = await members.student(s.branch, { startsOn: '2026-09-01', grade: 7 });
    await members.member({
      branch: s.branch,
      classId: s.classId,
      studentId: left,
      from: '2026-09-01',
      until: '2026-10-26',
      ownUntil: '2026-10-26',
    });
    const admin = await account();
    const answer = await as(s.branch, admin, [{ role: 'super_admin' }], async ({ get }) =>
      read(await get(`${PAGE}?classId=${s.classId}&date=${DAY}`)),
    );
    expect(answer.students.map((one) => one.id)).toEqual([stays]);
  });

  describe.each(OWN_CLASS_CASES)('who reads which class, with a %s', (_who, grade) => {
    it('gives a Tutor own classes, and refuses another class of the branch, a former one and another branch’s', async () => {
      const s = await publishedScene(t, load, { graded: true, grade });
      const elsewhere = await publishedScene(t, load, { graded: true, grade });
      // Own from 5 October; a former class until then (a Class teacher has one class at a time).
      const tutor = await tutorOf(s.branch, s.classId, {
        from: new Date('2026-10-05T00:00:00+05:00'),
      });
      const former = await load.classes.schoolClass(s.branch, s.year, { grade });
      await load.classes.tutorRow(s.branch, former, tutor.assignment, {
        until: new Date('2026-10-05T00:00:00+05:00'),
      });
      await as(s.branch, tutor, [], async ({ get }) => {
        const own = read(await get(PAGE));
        expect(own.classes.map((one) => one.id)).toEqual([s.classId]);
        expect(own.classId).toBe(s.classId);
        expect(own.date).toBe(DAY);
        // Any date of an own class, also one before the Tutor row began (plan decision 13).
        expect(read(await get(`${PAGE}?date=2026-09-28`)).classId).toBe(s.classId);
        const other = await get(`${PAGE}?classId=${s.otherClass}`);
        expect(other.status).toBe(403);
        expect(codeOf(other)).toBe('class_attendance_scope');
        const past = await get(`${PAGE}?classId=${former}`);
        expect(codeOf(past)).toBe('class_attendance_scope');
        for (const id of [elsewhere.classId, randomUUID()]) {
          const missing = await get(`${PAGE}?classId=${id}`);
          expect(missing.status, id).toBe(404);
        }
        // A misspelled field is refused, never dropped (`.claude/rules/api.md`).
        expect((await get(`${PAGE}?class=${s.otherClass}`)).status).toBe(400);
      });
    });

    it('lets an acting Tutor read the acting class only while acting', async () => {
      const s = await publishedScene(t, load, { graded: true, grade });
      const acting = await tutorOf(s.branch, s.otherClass, {
        kind: 'acting',
        until: new Date('2026-10-28T00:00:00+05:00'),
      });
      await as(s.branch, acting, [], async ({ get }) => {
        expect(read(await get(`${PAGE}?classId=${s.otherClass}`)).classId).toBe(s.otherClass);
      });
      await as(
        s.branch,
        acting,
        [],
        async ({ get }) => {
          expect(codeOf(await get(`${PAGE}?classId=${s.otherClass}`))).toBe(
            'class_attendance_scope',
          );
        },
        '2026-10-29T10:00:00+05:00',
      );
    });

    it('refuses another class to a Tutor who also teaches or is a Head Teacher', async () => {
      const s = await publishedScene(t, load, { graded: true, grade });
      for (const role of ['teacher', 'head_teacher'] as const) {
        // A class of its own for each, since a class has one Tutor at a time.
        const own = await load.classes.schoolClass(s.branch, s.year, { grade });
        const tutor = await tutorOf(s.branch, own);
        await as(s.branch, tutor, [{ role, branchId: s.branch }], async ({ get }) => {
          const refused = await get(`${PAGE}?classId=${s.otherClass}`);
          expect(refused.status, role).toBe(403);
          expect(codeOf(refused), role).toBe('class_attendance_scope');
        });
      }
    });
  });

  it('gives the Head Tutor, the Academic Vice Principal, the Principal and the Super Admin every class of the branch, never another branch’s or an unknown one', async () => {
    const s = await publishedScene(t, load, { graded: true });
    const elsewhere = await publishedScene(t, load, { graded: true });
    for (const role of [
      'head_tutor',
      'academic_vice_principal',
      'principal',
      'super_admin',
    ] as const) {
      const browser = await account();
      const held = role === 'super_admin' ? { role } : { role, branchId: s.branch };
      await as(s.branch, browser, [held], async ({ get }) => {
        const answer = read(await get(PAGE));
        expect(answer.classes.map((one) => one.id).sort(), role).toEqual(
          [s.classId, s.otherClass].sort(),
        );
        expect(read(await get(`${PAGE}?classId=${s.otherClass}`)).classId, role).toBe(s.otherClass);
        for (const id of [elsewhere.classId, randomUUID()]) {
          expect((await get(`${PAGE}?classId=${id}`)).status, role).toBe(404);
        }
      });
      await endTestSuperAdmins(t.database.migrator, t.adminAssignment);
    }
  });

  it('refuses the Teacher, the Head Teachers and the Spiritual Vice Principal', async () => {
    const s = await publishedScene(t, load, { graded: true });
    for (const role of [
      'teacher',
      'head_teacher',
      'senior_head_teacher',
      'spiritual_vice_principal',
    ] as const) {
      const browser = await account();
      const held = role === 'senior_head_teacher' ? { role } : { role, branchId: s.branch };
      await as(s.branch, browser, [held], async ({ get }) => {
        expect((await get(`${PAGE}?classId=${s.classId}`)).status, role).toBe(403);
      });
    }
  });

  it('lists only own classes with own=true, for a Head Tutor who tutors a class too', async () => {
    const s = await publishedScene(t, load, { graded: true });
    const tutor = await tutorOf(s.branch, s.classId);
    await as(s.branch, tutor, [{ role: 'head_tutor', branchId: s.branch }], async ({ get }) => {
      expect(read(await get(PAGE)).classes).toHaveLength(2);
      const own = read(await get(`${PAGE}?own=true`));
      expect(own.classes.map((one) => one.id)).toEqual([s.classId]);
      expect(codeOf(await get(`${PAGE}?own=true&classId=${s.otherClass}`))).toBe(
        'class_attendance_scope',
      );
    });
    // A whole reader with no own class: no class with own=true, a named class refused.
    const head = await account();
    await as(s.branch, head, [{ role: 'head_tutor', branchId: s.branch }], async ({ get }) => {
      const own = read(await get(`${PAGE}?own=true`));
      expect([own.classes, own.classId]).toEqual([[], null]);
      expect(codeOf(await get(`${PAGE}?own=true&classId=${s.classId}`))).toBe(
        'class_attendance_scope',
      );
    });
  });

  describe('the reasons on the page', () => {
    it('sends the reason with its note, and lets only its writers edit it, never in a closed quarter', async () => {
      const s = await publishedScene(t, load, { graded: true });
      const pupil = await student(s.branch, s.classId, 'Hasanov');
      const tutor = await tutorOf(s.branch, s.classId);
      await as(s.branch, tutor, [], async ({ get, put }) => {
        expect(read(await get(`${PAGE}?date=${DAY}`)).editsReasons).toBe(true);
        const saved = await put(`/api/journal/student-absences/${pupil}/${DAY}`, {
          category: 'illness',
          note: 'Fever since Sunday',
        });
        expect(saved.status, JSON.stringify(saved.body)).toBe(200);
        const answer = read(await get(`${PAGE}?date=${DAY}`));
        expect(answer.students[0]?.reason).toMatchObject({
          category: 'illness',
          note: 'Fever since Sunday',
          changedBy: { accountId: tutor.account.id },
        });
      });
      // One record of the day, audited once.
      const rows = await t.database.migrator
        .selectFrom('student_absence_reasons')
        .select('id')
        .where('student_id', '=', pupil)
        .where('absence_date', '=', DAY)
        .execute();
      expect(rows).toHaveLength(1);
      expect(
        (await t.entries('absence_reason.set')).filter((one) => one.record_id === pupil),
      ).toHaveLength(1);
      for (const [role, edits] of [
        ['academic_vice_principal', true],
        ['super_admin', true],
        ['head_tutor', false],
        ['principal', false],
      ] as const) {
        const browser = await account();
        const held = role === 'super_admin' ? { role } : { role, branchId: s.branch };
        await as(s.branch, browser, [held], async ({ get }) => {
          const answer = read(await get(`${PAGE}?classId=${s.classId}&date=${DAY}`));
          expect(answer.editsReasons, role).toBe(edits);
          expect(answer.students[0]?.reason?.note, role).toBe('Fever since Sunday');
        });
      }
      // A Head Tutor who tutors the other class writes that one only.
      const both = await tutorOf(s.branch, s.otherClass);
      await as(s.branch, both, [{ role: 'head_tutor', branchId: s.branch }], async ({ get }) => {
        expect(read(await get(`${PAGE}?classId=${s.classId}&date=${DAY}`)).editsReasons).toBe(
          false,
        );
        expect(read(await get(`${PAGE}?classId=${s.otherClass}&date=${DAY}`)).editsReasons).toBe(
          true,
        );
      });
      // Closed quarter: read only (`edge/journal`, "until the quarter closes").
      const quarter = await t.database.migrator
        .selectFrom('quarters')
        .select('id')
        .where('academic_year_id', '=', s.year)
        .where('number', '=', 1)
        .executeTakeFirstOrThrow();
      await closeQuarter(t.database, {
        branchId: s.branch,
        quarterId: quarter.id,
        accountId: tutor.account.id,
        at: '2026-11-02T10:00:00+05:00',
      });
      await as(
        s.branch,
        tutor,
        [],
        async ({ get }) => {
          expect(read(await get(`${PAGE}?date=${DAY}`)).editsReasons).toBe(false);
        },
        '2026-11-10T10:00:00+05:00',
      );
    });
  });

  // Task 11.51: the Tutor named in the header, and the exemption beside the name.
  describe('the Tutor of the date and the marks beside the names (task 11.51)', () => {
    const headTutor = async (branch: string) => {
      const browser = await account();
      await t.kit.giveRole(browser.account.id, {
        role: 'head_tutor',
        branchId: branch,
        validFrom: new Date('2026-09-01T00:00:00+05:00'),
      });
      return browser;
    };

    it('names the Tutor row in force at the clock for today and at the end of another date, the acting one first', async () => {
      const s = await publishedScene(t, load, { graded: true, grade: 7 });
      // A handover in the middle of today at 09:00; the clock reads 10:00.
      const handover = new Date('2026-10-26T09:00:00+05:00');
      const earlier = await tutorOf(s.branch, s.classId, {
        until: handover,
        first: 'Aziza',
        last: 'Oldingi',
      });
      const next = await tutorOf(s.branch, s.classId, {
        from: handover,
        first: 'Bahrom',
        last: 'Keyingi',
      });
      const head = await headTutor(s.branch);
      await as(s.branch, head, [], async ({ get }) => {
        const today = read(await get(`${PAGE}?classId=${s.classId}`));
        expect(today.grade).toBe(7);
        expect(today.tutor).toEqual({ firstName: 'Bahrom', lastName: 'Keyingi', kind: 'tutor' });
        expect(today.readerIsTutor).toBe(false);
        const before = read(await get(`${PAGE}?classId=${s.classId}&date=2026-10-25`));
        expect(before.tutor).toEqual({ firstName: 'Aziza', lastName: 'Oldingi', kind: 'tutor' });
        // A class with no Tutor row.
        expect(read(await get(`${PAGE}?classId=${s.otherClass}`)).tutor).toBeNull();
      });
      // Before the handover on the same day, the earlier Tutor.
      await as(
        s.branch,
        head,
        [],
        async ({ get }) => {
          expect(read(await get(`${PAGE}?classId=${s.classId}`)).tutor?.lastName).toBe('Oldingi');
        },
        '2026-10-26T08:30:00+05:00',
      );
      // The Tutor reads own class today: no name; a date before the row began: the Tutor of then.
      await as(s.branch, next, [], async ({ get }) => {
        expect(read(await get(PAGE)).readerIsTutor).toBe(true);
        const earlier = read(await get(`${PAGE}?date=2026-10-25`));
        expect(earlier.readerIsTutor).toBe(false);
        expect(earlier.tutor?.lastName).toBe('Oldingi');
      });
      // An acting Tutor from today: named first, with the kind; both row holders are its Tutor.
      const acting = await tutorOf(s.branch, s.classId, {
        kind: 'acting',
        from: new Date('2026-10-26T00:00:00+05:00'),
        until: new Date('2026-10-28T00:00:00+05:00'),
        first: 'Dilfuza',
        last: 'Vaqtincha',
      });
      await as(s.branch, head, [], async ({ get }) => {
        const answer = read(await get(`${PAGE}?classId=${s.classId}`));
        expect(answer.tutor).toEqual({
          firstName: 'Dilfuza',
          lastName: 'Vaqtincha',
          kind: 'acting',
        });
        expect(answer.readerIsTutor).toBe(false);
      });
      // A Tutor who is the Head Tutor too is its Tutor through the Tutor assignment; the Tutor whose
      // row ended at 09:00 today, reading as Head Tutor with the Tutor assignment still current, is not.
      await as(s.branch, next, [{ role: 'head_tutor', branchId: s.branch }], async ({ get }) => {
        expect(read(await get(`${PAGE}?classId=${s.classId}`)).readerIsTutor).toBe(true);
      });
      await as(s.branch, earlier, [{ role: 'head_tutor', branchId: s.branch }], async ({ get }) => {
        expect(read(await get(`${PAGE}?classId=${s.classId}`)).readerIsTutor).toBe(false);
        expect(read(await get(`${PAGE}?classId=${s.classId}&date=2026-10-25`)).readerIsTutor).toBe(
          true,
        );
      });
      for (const holder of [acting, next]) {
        await as(s.branch, holder, [], async ({ get }) => {
          expect(read(await get(`${PAGE}?classId=${s.classId}`)).readerIsTutor).toBe(true);
        });
      }
    });

    it('counts the Class teacher of a grade 0–4 class as its Tutor', async () => {
      const s = await publishedScene(t, load, { graded: true, grade: 3 });
      const teacher = await tutorOf(s.branch, s.classId, { first: 'Gulnora', last: 'Sinfiy' });
      await as(s.branch, teacher, [], async ({ get }) => {
        const own = read(await get(PAGE));
        expect(own.readerIsTutor).toBe(true);
        expect(own.grade).toBe(3);
      });
      await as(s.branch, await headTutor(s.branch), [], async ({ get }) => {
        const answer = read(await get(`${PAGE}?classId=${s.classId}`));
        expect(answer.readerIsTutor).toBe(false);
        expect(answer.tutor).toEqual({ firstName: 'Gulnora', lastName: 'Sinfiy', kind: 'tutor' });
      });
    });

    it('marks a student exempt that day (any exemption covering it) or back from one that ended the day before', async () => {
      const s = await publishedScene(t, load, { graded: true, grade: 7 });
      const elsewhere = await publishedScene(t, load, { graded: true, grade: 7 });
      const ids: Record<string, string> = {};
      for (const name of [
        'Full',
        'Subject',
        'Slot',
        'Back',
        'Both',
        'Voided',
        'Earlier',
        'Elsewhere',
        'None',
      ]) {
        ids[name] = await student(s.branch, s.classId, name);
      }
      const granter = await load.classes.account();
      type Row = {
        student: string;
        from: string;
        to: string;
        kind?: 'full' | 'temporary';
        subject?: string;
        slot?: boolean;
        voided?: boolean;
        branch?: string;
        year?: string;
      };
      const rows: Row[] = [
        { student: ids.Full ?? '', from: '2026-10-20', to: '2026-10-30' },
        { student: ids.Subject ?? '', from: DAY, to: DAY, subject: s.subject },
        { student: ids.Slot ?? '', from: DAY, to: DAY, kind: 'temporary', slot: true },
        { student: ids.Back ?? '', from: '2026-10-19', to: '2026-10-25' },
        { student: ids.Both ?? '', from: '2026-10-19', to: '2026-10-25' },
        { student: ids.Both ?? '', from: DAY, to: '2026-10-27' },
        { student: ids.Voided ?? '', from: '2026-10-20', to: '2026-10-30', voided: true },
        { student: ids.Earlier ?? '', from: '2026-10-19', to: '2026-10-24' },
        {
          student: ids.Elsewhere ?? '',
          from: '2026-10-20',
          to: '2026-10-30',
          branch: elsewhere.branch,
          year: elsewhere.year,
        },
      ];
      await t.database.migrator.transaction().execute(async (transaction) => {
        // The exemption trigger reads the moment of the transaction (`class_tutors_moment`).
        await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
        for (const row of rows) {
          const branch = row.branch ?? s.branch;
          await transaction
            .insertInto('audit_log')
            .values({ occurred_at: new Date(MOMENT), branch_id: branch, action: 'test.exemptions' })
            .execute();
          const made = await transaction
            .insertInto('exemptions')
            .values({
              branch_id: branch,
              student_id: row.student,
              year_id: row.year ?? s.year,
              batch_id: randomUUID(),
              kind: row.kind ?? 'temporary',
              all_subjects: row.subject === undefined,
              start_date: row.from,
              end_date: row.to,
              ...(row.slot === true ? { start_time: '08:00', end_time: '08:45' } : {}),
              category: 'illness',
              detail: 'A certificate from the clinic',
              granted_by: granter,
              granted_at: new Date(0),
              ...(row.voided === true
                ? {
                    voided_at: new Date(0),
                    voided_by: granter,
                    void_cause: 'error',
                    void_reason: 'Given by mistake',
                  }
                : {}),
              version: 0,
              changed_at: new Date(0),
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          if (row.subject !== undefined) {
            await transaction
              .insertInto('exemption_subjects')
              .values({ exemption_id: made.id, branch_id: branch, subject_id: row.subject })
              .execute();
          }
        }
      });
      await as(s.branch, await headTutor(s.branch), [], async ({ get }) => {
        const answer = read(await get(`${PAGE}?classId=${s.classId}&date=${DAY}`));
        const markOf = (name: string) =>
          answer.students.find((one) => one.id === ids[name])?.exemption;
        expect(markOf('Full')).toBe('exempt');
        expect(markOf('Subject')).toBe('exempt');
        expect(markOf('Slot')).toBe('exempt');
        expect(markOf('Back')).toBe('back');
        expect(markOf('Both')).toBe('exempt');
        expect(markOf('Voided')).toBeNull();
        expect(markOf('Earlier')).toBeNull();
        expect(markOf('Elsewhere')).toBeNull();
        expect(markOf('None')).toBeNull();
      });
      // Every reader of the route reads the same marks and the Tutor's name (`.claude/rules/api.md`:
      // a value read in a new way is tested at every reader); the Super Admin, across branches,
      // still gets no other branch's exemption.
      const tutor = await tutorOf(s.branch, s.classId, { first: 'Ozoda', last: 'Ismoilova' });
      const readers: [string, Browser, Omit<Held, 'validFrom'>[]][] = [
        ['tutor', tutor, []],
        ['principal', await account(), [{ role: 'principal', branchId: s.branch }]],
        [
          'academic_vice_principal',
          await account(),
          [{ role: 'academic_vice_principal', branchId: s.branch }],
        ],
        ['super_admin', await account(), [{ role: 'super_admin' }]],
      ];
      for (const [who, browser, roles] of readers) {
        await as(s.branch, browser, roles, async ({ get }) => {
          const answer = read(await get(`${PAGE}?classId=${s.classId}&date=${DAY}`));
          const markOf = (name: string) =>
            answer.students.find((one) => one.id === ids[name])?.exemption;
          expect(markOf('Full'), who).toBe('exempt');
          expect(markOf('Back'), who).toBe('back');
          expect(markOf('Elsewhere'), who).toBeNull();
          expect(answer.tutor?.lastName, who).toBe('Ismoilova');
          expect(answer.readerIsTutor, who).toBe(who === 'tutor');
        });
      }
    });

    it('gives each lesson the colour of its subject', async () => {
      const s = await publishedScene(t, load, { graded: true, grade: 7 });
      await t.database.migrator
        .updateTable('subjects')
        .set({ colour: 'violet' })
        .where('id', '=', s.subject)
        .execute();
      await student(s.branch, s.classId, 'Rangli');
      await as(s.branch, await headTutor(s.branch), [], async ({ get }) => {
        const answer = read(await get(`${PAGE}?classId=${s.classId}&date=${DAY}`));
        const lessons = answer.columns.flatMap((one) => one.lessons);
        expect(lessons.length).toBeGreaterThan(0);
        expect(lessons.every((one) => one.colour === 'violet')).toBe(true);
        // The class's day under Kun: `dailyAttendance` over every student's counted cells.
        expect(answer.dayFigure).not.toBeNull();
      });
    });
  });

  // Task 11.52 (`07`, Class attendance, Week; the owner, 6 December 2026: "marks only", the days
  // the branch works).
  describe('the week of a date', () => {
    let c: Awaited<ReturnType<typeof content>>;
    let day: ClassAttendance;
    let wednesday: ClassAttendance;
    let week: NonNullable<ClassAttendance['week']>;
    let joins: string;

    /** A copy of a lesson on another date, in a block of its own, cancelled if said. */
    const copyLesson = async (lessonId: string, date: string, cancelled = false) => {
      const lesson = await t.database.migrator
        .selectFrom('lessons')
        .selectAll()
        .where('id', '=', lessonId)
        .executeTakeFirstOrThrow();
      const block = await t.database.migrator
        .selectFrom('lesson_blocks')
        .selectAll()
        .where('id', '=', lesson.block_id)
        .executeTakeFirstOrThrow();
      const copied = await t.database.migrator
        .insertInto('lesson_blocks')
        .values({
          branch_id: block.branch_id,
          academic_year_id: block.academic_year_id,
          quarter_id: block.quarter_id,
          lesson_date: date,
          starts_at: at(date, '09:50'),
          ends_at: at(date, '10:35'),
          version_id: block.version_id,
          pattern_block_id: block.pattern_block_id,
        })
        .returning(['id', 'lesson_date', 'starts_at', 'ends_at'])
        .executeTakeFirstOrThrow();
      await t.database.migrator
        .insertInto('lessons')
        .values({
          branch_id: lesson.branch_id,
          block_id: copied.id,
          lesson_date: copied.lesson_date,
          starts_at: copied.starts_at,
          ends_at: copied.ends_at,
          class_id: lesson.class_id,
          group_id: lesson.group_id,
          subject_id: lesson.subject_id,
          load_row_id: lesson.load_row_id,
          pattern_entry_id: lesson.pattern_entry_id,
          teacher_id: lesson.teacher_id,
          ...(cancelled ? { cancel_cause: 'reason', cancel_reason: 'Excursion' } : {}),
        })
        .execute();
    };

    beforeAll(async () => {
      c = await content();
      // A student who joins the class on Wednesday: in the week, nothing before.
      const members = new MembersKit(t.database.migrator, await load.classes.account());
      joins = await members.student(c.s.branch, { startsOn: '2026-09-01', grade: 7 });
      await members.member({
        branch: c.s.branch,
        classId: c.s.classId,
        studentId: joins,
        from: '2026-10-28',
      });
      const admin = await account();
      [day, week] = await as(c.s.branch, admin, [{ role: 'super_admin' }], async ({ get }) => {
        const one = read(await get(`${PAGE}?classId=${c.s.classId}&date=${DAY}`));
        wednesday = read(await get(`${PAGE}?classId=${c.s.classId}&date=2026-10-28`));
        // Any date of the week answers the whole week.
        const answer = read(await get(`${PAGE}?classId=${c.s.classId}&date=2026-10-28&span=week`));
        if (answer.week === undefined) throw new Error('No week in the answer.');
        return [one, answer.week] as const;
      });
    });

    it('answers Monday to Sunday, the days the branch works, and no day columns of its own', async () => {
      expect([week.from, week.to]).toEqual(['2026-10-26', '2026-11-01']);
      expect(week.days.map((one) => one.date)).toEqual([
        '2026-10-26',
        '2026-10-27',
        '2026-10-28',
        '2026-10-29',
        '2026-10-30',
      ]);
      // The day answer has no week; the week answer no day columns.
      expect(day.week).toBeUndefined();
      const admin = await account();
      await as(c.s.branch, admin, [{ role: 'super_admin' }], async ({ get }) => {
        const answer = read(await get(`${PAGE}?classId=${c.s.classId}&date=2026-10-28&span=week`));
        expect(answer.columns).toEqual([]);
        expect(answer.students).toEqual([]);
      });
    });

    it('reads each day by the day’s own rules: Monday’s columns and cells as the day answer has them', () => {
      expect(week.days[0]?.columns).toEqual(day.columns);
      expect(week.days[0]?.dayFigure).toEqual(day.dayFigure);
      for (const one of day.students) {
        expect(week.students.find((row) => row.id === one.id)?.days[0]).toEqual(one.cells);
      }
    });

    it('lists the students of any day of the week once, in the list’s order, with nothing on a day before they joined', () => {
      const ids = week.students.map((one) => one.id);
      expect(ids.slice(0, day.students.length)).toEqual(day.students.map((one) => one.id));
      expect(ids).toContain(joins);
      expect(new Set(ids).size).toBe(ids.length);
      expect(week.students.map((one) => one.number)).toEqual(ids.map((_, index) => index + 1));
      const joined = week.students.find((one) => one.id === joins);
      expect(joined?.days[0]?.every((cell) => cell.kind === 'none')).toBe(true);
      expect(joined?.days[0]).toHaveLength(week.days[0]?.columns.length ?? -1);
      // From Wednesday her own cells, as Wednesday's day answer has them (review, 7).
      expect(joined?.days[2]).toEqual(wednesday.students.find((one) => one.id === joins)?.cells);
      const others = week.students.filter((one) => one.id !== joins);
      expect(others.every((one) => one.days[2]?.length === week.days[2]?.columns.length)).toBe(
        true,
      );
    });

    it('gives each student’s week and the class’s week from `dailyAttendance` over the counted cells', () => {
      // At 10:00 on Monday only Monday's lessons have started: the week is Monday.
      for (const one of day.students) {
        expect(week.students.find((row) => row.id === one.id)?.week).toEqual(one.day);
      }
      expect(week.weekFigure).toEqual(day.dayFigure);
    });

    it('adds a day the branch does not work when the class has a lesson on it, and not otherwise', async () => {
      const admin = await account();
      try {
        // A branch working Tuesday to Saturday: Monday still has the class's lessons.
        await t.database.migrator
          .updateTable('branches')
          .set({ working_weekdays: [2, 3, 4, 5, 6] })
          .where('id', '=', c.s.branch)
          .execute();
        await as(c.s.branch, admin, [{ role: 'super_admin' }], async ({ get }) => {
          const answer = read(await get(`${PAGE}?classId=${c.s.classId}&date=${DAY}&span=week`));
          expect(answer.week?.days.map((one) => one.date)).toEqual([
            '2026-10-26',
            '2026-10-27',
            '2026-10-28',
            '2026-10-29',
            '2026-10-30',
            '2026-10-31',
          ]);
        });
        // A branch working Tuesday only: Monday by its lessons, no Sunday without one.
        await t.database.migrator
          .updateTable('branches')
          .set({ working_weekdays: [2] })
          .where('id', '=', c.s.branch)
          .execute();
        await as(c.s.branch, admin, [], async ({ get }) => {
          const answer = read(await get(`${PAGE}?classId=${c.s.classId}&date=${DAY}&span=week`));
          const dates = answer.week?.days.map((one) => one.date) ?? [];
          expect(dates).toContain('2026-10-26');
          expect(dates).toContain('2026-10-27');
          expect(dates).not.toContain('2026-11-01');
        });
      } finally {
        await t.database.migrator
          .updateTable('branches')
          .set({ working_weekdays: [1, 2, 3, 4, 5] })
          .where('id', '=', c.s.branch)
          .execute();
      }
    });

    // Review must-fix 1: each way a day the branch does not work comes in, or stays out.
    it('adds a day the branch does not work for a group lesson of the class’s students, and never for a cancelled lesson', async () => {
      // A branch working Monday to Wednesday. Thursday holds only English 1 (a group with Anvar of
      // the class); Friday only a cancelled lesson of the class. Both are in the first quarter.
      await copyLesson(c.english[0] ?? '', '2026-10-29');
      await copyLesson(c.later, '2026-10-30', true);
      const admin = await account();
      try {
        await t.database.migrator
          .updateTable('branches')
          .set({ working_weekdays: [1, 2, 3] })
          .where('id', '=', c.s.branch)
          .execute();
        await as(c.s.branch, admin, [{ role: 'super_admin' }], async ({ get }) => {
          const answer = read(await get(`${PAGE}?classId=${c.s.classId}&date=${DAY}&span=week`));
          expect(answer.week?.days.map((one) => one.date)).toEqual([
            '2026-10-26',
            '2026-10-27',
            '2026-10-28',
            '2026-10-29',
          ]);
          const thursday = answer.week?.days.find((one) => one.date === '2026-10-29');
          expect(
            thursday?.columns.flatMap((one) => one.lessons.map((lesson) => lesson.group)),
          ).toEqual(['English 1']);
        });
      } finally {
        await t.database.migrator
          .updateTable('branches')
          .set({ working_weekdays: [1, 2, 3, 4, 5] })
          .where('id', '=', c.s.branch)
          .execute();
      }
    });

    it('keeps the class scope: a Tutor of another class is refused the week', async () => {
      const elsewhere = await publishedScene(t, load, { graded: true, grade: 7 });
      const tutor = await tutorOf(elsewhere.branch, elsewhere.classId);
      await as(elsewhere.branch, tutor, [], async ({ get }) => {
        const refused = await get(`${PAGE}?classId=${c.s.classId}&date=${DAY}&span=week`);
        expect([refused.status, codeOf(refused)]).toEqual([404, 'not_found']);
        const other = await get(`${PAGE}?classId=${elsewhere.otherClass}&date=${DAY}&span=week`);
        expect(codeOf(other)).toBe('class_attendance_scope');
        const own = read(await get(`${PAGE}?classId=${elsewhere.classId}&date=${DAY}&span=week`));
        expect(own.week?.days.length).toBeGreaterThan(0);
      });
    });

    it('refuses an unknown span', async () => {
      const admin = await account();
      await as(c.s.branch, admin, [{ role: 'super_admin' }], async ({ get }) => {
        const refused = await get(`${PAGE}?classId=${c.s.classId}&span=month`);
        expect(refused.status).toBe(400);
      });
    });
  });
});
