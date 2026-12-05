import {
  remindersSchema,
  type Reminder,
  REQUEST_KEY_HEADER,
  BRANCH_HEADER,
  attendanceSavedSchema,
  cellHistorySchema,
  journalSupportSchema,
  studentResultLessonsSchema,
  journalGridSchema,
  lessonCardSchema,
  planItemFileSchema,
  planItemSchema,
  planListSchema,
  planParallelSchema,
  planSchema,
  scoresSavedSchema,
  workAddedSchema,
  lessonTopicSavedSchema,
  workSavedSchema,
  type JournalGrid,
  type JournalLesson,
  type WorkColumn,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { Audit } from '../audit/audit.service.js';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ActingKit } from '../../testing/acting-kit.js';
import { CellsKit, notHeldBefore, workWithTotal } from '../../testing/cells-kit.js';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import { openPlanWindows } from '../../testing/plan-windows-kit.js';
import { publishedScene } from '../../testing/published-scene.js';
import { MemoryPhotoStore } from '../people/photo-store.js';

/** Tuesday 27 October 2026, noon in Tashkent: the Mondays 12, 19 and 26 October are held. */
const MOMENT = '2026-10-27T12:00:00+05:00';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ?? `status ${response.status}`;

const ok = (response: Response, status = 200): unknown => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return response.body;
};

// All names are invented. Task 8.1, pull request #217: classwork and homework in the
// journal (docs/spec/07-journal.md, Entering data, The total; docs/spec/09-lesson-plans.md,
// In the journal; docs/spec/edge-cases/journal.md, Entering; edge-cases/lesson-plans.md,
// Plans and the journal).
describe('classwork and homework', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let names = 0;

  const account = async () => {
    names += 1;
    return t.kit.completeSession('Dilnoza', `Karimova${'a'.repeat(names % 7)}`);
  };

  type Held = Parameters<DayTemplatesKit['kit']['giveRole']>[1];
  type Browser = { cookie: string; account: { id: string } };
  interface Calls {
    get: (path: string) => Promise<Response>;
    post: (path: string, body?: object) => Promise<Response>;
    put: (path: string, body: object) => Promise<Response>;
    del: (path: string) => Promise<Response>;
    /** A post with the request key given (task 10.3b: a repeat of a used key). */
    keyed: (path: string, body: object, key: string) => Promise<Response>;
    /** Task 10.8: a file sent as its bytes (the plan's file routes). */
    upload: (path: string, type: string, bytes: Buffer) => Promise<Response>;
  }

  const given = new Set<string>();

  /** Runs `work` in `branch` with the clock at `moment` and the roles held from 1 September. */
  async function as<T>(
    browser: Browser,
    branch: string,
    roles: readonly Omit<Held, 'validFrom'>[],
    work: (calls: Calls) => Promise<T>,
    moment = MOMENT,
  ): Promise<T> {
    for (const held of roles) {
      const key = `${browser.account.id}|${held.role}|${'branchId' in held ? String(held.branchId) : ''}`;
      if (given.has(key)) continue;
      given.add(key);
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
      const at = (method: 'get' | 'post' | 'put' | 'delete', path: string) =>
        request(t.kit.server)
          [method](path)
          .set('Cookie', browser.cookie)
          .set(BRANCH_HEADER, branch);
      return await work({
        get: (path) => at('get', path),
        post: (path, body = {}) =>
          at('post', path).set(REQUEST_KEY_HEADER, randomUUID()).send(body),
        put: (path, body) => at('put', path).send(body),
        del: (path) => at('delete', path),
        keyed: (path, body, key) => at('post', path).set(REQUEST_KEY_HEADER, key).send(body),
        upload: (path, type, bytes) => at('put', path).set('Content-Type', type).send(bytes),
      });
    } finally {
      t.clock.set(START);
    }
  }

  /**
   * Task 10.8: a work added by hand before 7 November 2026, as the add of 8.1 to 10.7 wrote it (a
   * journal row with no plan work, stored where it is given, at the next free place of its kind),
   * written as the migrator: since 10.8 the add writes a plan work (`edge/journal`, "Works added
   * by hand before 7 November 2026 are not in the plan").
   */
  const byHand = async (
    branchId: string,
    lessonId: string,
    kind: 'classwork' | 'homework',
    title: string | null = 'Dictation',
  ): Promise<{ id: string; version: number }> => {
    const taken = await t.database.migrator
      .selectFrom('journal_works')
      .select('position')
      .where('source_lesson_id', '=', lessonId)
      .where('kind', '=', kind)
      .where('plan_work_id', 'is', null)
      .execute();
    const used = new Set(taken.map((one) => one.position));
    let position = 1;
    while (used.has(position)) position += 1;
    return t.database.migrator.transaction().execute(async (transaction) => {
      await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
      return transaction
        .insertInto('journal_works')
        .values({
          branch_id: branchId,
          lesson_id: lessonId,
          source_lesson_id: lessonId,
          kind,
          position,
          title,
          changed_how: 'entry',
        })
        .returning(['id', 'version'])
        .executeTakeFirstOrThrow();
    });
  };

  /** A student of the class from `from`. */
  const student = async (
    branch: string,
    classId: string,
    last: string,
    from = '2026-09-01',
  ): Promise<string> => {
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const id = await members.student(branch, { startsOn: '2026-09-01', grade: 7 });
    await t.database.migrator
      .updateTable('students')
      .set({ first_name: 'Ali', last_name: last })
      .where('id', '=', id)
      .execute();
    await members.member({ branch, classId, studentId: id, from });
    return id;
  };

  const journalOf = async (classId: string) =>
    (
      await t.database.migrator
        .selectFrom('journals')
        .select('id')
        .where('class_id', '=', classId)
        .executeTakeFirstOrThrow()
    ).id;

  /**
   * The graded scene of 6.2: maths of 7th grade on the Mondays of the year at 08:00,
   * owned by the scene's teacher. `first`, `second`, `third` are 12, 19, 26 October
   * (held at MOMENT), `fourth` 9 November, the first lesson of quarter 2.
   */
  async function scene(accounts: { teacher?: string; spare?: string } = {}, shared = false) {
    const s = await publishedScene(t, load, { graded: true, accounts, shared });
    const lessons = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('lesson_date', '>=', '2026-10-12')
        .orderBy('starts_at')
        .execute()
    ).map((row) => row.id);
    const [first, second, third, fourth] = lessons;
    if (
      first === undefined ||
      second === undefined ||
      third === undefined ||
      fourth === undefined
    ) {
      throw new Error('The scene has lessons from 12 October on.');
    }
    const quarters = (
      await t.database.migrator
        .selectFrom('quarters')
        .select('id')
        .where('academic_year_id', '=', s.year)
        .orderBy('number')
        .execute()
    ).map((one) => one.id);
    return {
      ...s,
      first,
      second,
      third,
      fourth,
      journal: await journalOf(s.classId),
      q1: quarters[0] ?? '',
      q2: quarters[1] ?? '',
      ahmedov: await student(s.branch, s.classId, 'Ahmedov'),
      boboyev: await student(s.branch, s.classId, 'Boboyev'),
    };
  }

  type Scene = Awaited<ReturnType<typeof scene>>;

  /** The row of a lesson in its quarter: its place among the quarter's lessons not cancelled. */
  const rowOf = async (s: Scene, lessonId: string): Promise<number> => {
    const rows = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('lesson_date', '>=', '2026-09-01')
        .where('lesson_date', '<=', '2026-10-31')
        .where('cancel_cause', 'is', null)
        .orderBy('starts_at')
        .execute()
    ).map((row) => row.id);
    return rows.indexOf(lessonId) + 1;
  };

  /**
   * A plan item of quarter 1 at the row of `lessonId`, with its works, written as
   * the migrator (the plan routes are 7.1a's; this file tests the journal).
   */
  async function itemAt(
    s: Scene,
    lessonId: string,
    works: { classworks?: string[]; homeworks?: string[] } = {},
  ): Promise<{ itemId: string; classworks: string[]; homeworks: string[] }> {
    const plan = await t.database.migrator
      .selectFrom('lesson_plan_journals')
      .select('plan_id')
      .where('journal_id', '=', s.journal)
      .where('quarter_id', '=', s.q1)
      .executeTakeFirstOrThrow();
    const item = await t.database.migrator
      .insertInto('lesson_plan_items')
      .values({ branch_id: s.branch, plan_id: plan.plan_id, topic: 'Fractions' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const made = { itemId: item.id, classworks: [] as string[], homeworks: [] as string[] };
    for (const kind of ['classwork', 'homework'] as const) {
      const titles = (kind === 'classwork' ? works.classworks : works.homeworks) ?? [];
      for (const [index, title] of titles.entries()) {
        const work = await t.database.migrator
          .insertInto('lesson_plan_works')
          .values({ branch_id: s.branch, item_id: item.id, kind, position: index + 1, title })
          .returning('id')
          .executeTakeFirstOrThrow();
        made[kind === 'classwork' ? 'classworks' : 'homeworks'].push(work.id);
      }
    }
    await t.database.migrator
      .insertInto('lesson_plan_places')
      .values({
        branch_id: s.branch,
        plan_id: plan.plan_id,
        journal_id: s.journal,
        item_id: item.id,
        position: await rowOf(s, lessonId),
      })
      .execute();
    return made;
  }

  const gridOf = async (calls: Calls, s: Scene, quarter?: string): Promise<JournalGrid> =>
    journalGridSchema.parse(
      ok(
        await calls.get(
          `/api/journal/journals/${s.journal}${quarter === undefined ? '' : `?quarterId=${quarter}`}`,
        ),
      ),
    );

  const lessonIn = (grid: JournalGrid, id: string): JournalLesson => {
    const found = grid.lessons.find((one) => one.id === id);
    if (found === undefined) throw new Error('The grid shows the lesson.');
    return found;
  };

  const planned = (planWorkId: string, sourceLessonId: string): WorkColumn => ({
    planWorkId,
    sourceLessonId,
  });

  const teacherIn = (s: Scene) => [{ role: 'teacher' as const, branchId: s.branch }];

  /**
   * Every row the works routes write in a branch: works, cells and both histories; task 10.8 (plan
   * review 8): the plans, items, places and works the add, rename and remove of a work added in
   * the journal write, and the files its remove takes off.
   */
  const rowsOf = (branch: string) =>
    Promise.all(
      (
        [
          'journal_works',
          'journal_cells',
          'journal_cell_history',
          'journal_work_history',
          'lesson_plans',
          'lesson_plan_journals',
          'lesson_plan_items',
          'lesson_plan_places',
          'lesson_plan_works',
          'lesson_plan_files',
        ] as const
      ).map(async (table) =>
        // Some of the plan's tables have no id: the rows in the order of their text.
        (
          await t.database.migrator
            .selectFrom(table)
            .selectAll()
            .where('branch_id', '=', branch)
            .execute()
        )
          .map((row) => JSON.stringify(row))
          .sort(),
      ),
    );

  const journalEntries = async () =>
    Number(
      (
        await t.database.migrator
          .selectFrom('audit_log')
          .select((select) => select.fn.countAll().as('count'))
          .where('action', 'like', 'journal.%')
          .executeTakeFirstOrThrow()
      ).count,
    );

  /** Task 10.3b: every audit entry but those of the roles a test gives. */
  const entriesBesidesRoles = async () =>
    (
      await t.database.migrator
        .selectFrom('audit_log')
        .select('id')
        .where('action', '<>', 'assignment.given')
        .execute()
    )
      .map((row) => row.id)
      .sort();

  beforeAll(async () => {
    // Task 10.8: a file store for the files of a work.
    t = await dayTemplatesKit({ jobs: true, photoStore: new MemoryPhotoStore() });
    load = new LoadKit(t.database.migrator);
  });

  afterAll(async () => {
    await t.close();
  });

  describe('the columns', () => {
    // Task 11.24: "a homework of Monday's item is a column of Monday's lesson and of no other
    // lesson" (Done when); the first lesson of the journal has its homework columns too.
    it('gives each lesson the homework columns of its own item and no other lesson any (the Done when)', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      // The version is published from 12 October: the first lesson of the journal.
      await itemAt(s, s.first, {
        classworks: ['Test', 'Quiz'],
        homeworks: ['Read', 'Write', 'Draw'],
      });
      await itemAt(s, s.second);
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const grid = await gridOf(calls, s);
        const kinds = (lesson: JournalLesson) =>
          lesson.works.map((one) => [one.kind, one.title, one.position]);
        expect(grid.lessons[0]?.id).toBe(s.first);
        // Two classworks and three homeworks given on the 12th: all five are its columns.
        expect(kinds(lessonIn(grid, s.first))).toEqual([
          ['classwork', 'Test', 1],
          ['classwork', 'Quiz', 2],
          ['homework', 'Read', 1],
          ['homework', 'Write', 2],
          ['homework', 'Draw', 3],
        ]);
        // The 19th has an empty item: no column, and nothing of the 12th's homework.
        expect(lessonIn(grid, s.second).works).toEqual([]);
        expect(lessonIn(grid, s.second).planItem).toBe(true);
        expect(lessonIn(grid, s.third).works).toEqual([]);
        expect(lessonIn(grid, s.third).planItem).toBe(false);
        expect(lessonIn(grid, s.first).given.map((one) => [one.title, one.notGiven])).toEqual([
          ['Read', false],
          ['Write', false],
          ['Draw', false],
        ]);
        expect(lessonIn(grid, s.first).canEnterWorks).toBe(true);
      });
    });

    // Task 11.24 (`07`, Closing a quarter): "Homework given at the last lesson of the quarter
    // belongs to that quarter, like every work of that lesson".
    it('shows the homework of the last lesson of a quarter at that lesson, in that quarter', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.third, { homeworks: ['Holiday reading'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const quarters = await t.database.migrator
          .selectFrom('quarters')
          .select('id')
          .where('academic_year_id', '=', s.year)
          .where('number', '=', 2)
          .executeTakeFirstOrThrow();
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.third).works.map((one) => one.title)).toEqual(['Holiday reading']);
        const next = await gridOf(calls, s, quarters.id);
        expect(lessonIn(next, s.fourth).works).toEqual([]);
        // Spec review of the code, must-fix 4 (c): its missing numbers are a reminder of that
        // lesson, the quarter's last (07, Reminders: "planned works whose numbers are missing").
        ok(
          await calls.post(`/api/journal/lessons/${s.third}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 1, version: null }],
          }),
        );
        ok(
          await calls.put(`/api/journal/lessons/${s.third}/works/total`, {
            column: planned(item.homeworks[0] ?? '', s.third),
            total: 5,
            version: null,
          }),
        );
        const reminders = (
          remindersSchema.parse(ok(await calls.get('/api/journal/reminders')))
            .reminders as Reminder[]
        ).flatMap((one) =>
          one.kind === 'numbers_missing' && one.lesson.id !== undefined ? [one.lesson.id] : [],
        );
        expect(reminders).toContain(s.third);
        expect(reminders).not.toContain(s.fourth);
      });
    });
  });

  describe('the total and the numbers', () => {
    it('sets a total on a planned column, types numbers and shows the percent from packages/calc', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'] });
      const column = planned(item.classworks[0] ?? '', s.first);
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const early = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [{ studentId: s.ahmedov, column, score: 12, version: null }],
        });
        expect(codeOf(early)).toBe('work_total_missing');
        const total = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column,
              total: 30,
              version: null,
            }),
          ),
        );
        expect(total).toMatchObject({ kind: 'classwork', total: 30, notHeld: false, version: 2 });
        const typed = scoresSavedSchema.parse(
          ok(
            await calls.post(`/api/journal/lessons/${s.first}/scores`, {
              saves: [
                { studentId: s.ahmedov, column: { workId: total.id }, score: 12, version: null },
                { studentId: s.boboyev, column: { workId: total.id }, score: 13, version: null },
              ],
            }),
          ),
        );
        expect(typed.cells.map((one) => [one.score, one.percent])).toEqual([
          [12, 40],
          [13, 43],
        ]);
        const above = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [{ studentId: s.ahmedov, column: { workId: total.id }, score: 31, version: 1 }],
        });
        expect(codeOf(above)).toBe('score_above_total');
        const grid = await gridOf(calls, s);
        const work = lessonIn(grid, s.first).works[0];
        expect(work).toMatchObject({ id: total.id, title: 'Test', total: 30, unplanned: false });
        const ahmedov = grid.students.find((one) => one.id === s.ahmedov);
        const at = grid.lessons.findIndex((one) => one.id === s.first);
        expect(ahmedov?.cells[at]?.works).toEqual([
          { score: 12, percent: 40, version: 1, onAbsent: false, marker: null, notGraded: false },
        ]);
        expect(grid.lastTotal).toBe(30);
      });
      const lines = await t.database.migrator
        .selectFrom('journal_work_history')
        .select(['total_before', 'total_after', 'changed_by', 'changed_how'])
        .where('lesson_id', '=', s.first)
        .execute();
      expect(lines).toEqual([
        { total_before: null, total_after: 30, changed_by: owner.account.id, changed_how: 'entry' },
      ]);
      expect((await t.entries('journal.work_total', s.first)).length).toBe(1);
    });

    // Task 11.25b; `07`, The total ("Give half points | 10 | 7.5 | 75%"; "A total is a number of 1
    // or more, with up to two digits after the decimal point"); `edge/calculation`, the decimals
    // row ("8.25 ÷ 11 is exactly 75%"); `14`, Rule tests. The Done when of 11.25b: "7.5 out of 10
    // shows 75%; a score of 6 out of a total of 7.5 shows 80%".
    it('takes scores and totals with up to two decimals: 7.5 of 10 is 75%, 6 of 7.5 is 80%, 8.25 of 11 is 75%', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Halves', 'Short', 'Quarters'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const totals = [10, 7.5, 11];
        const ids: string[] = [];
        for (const [index, total] of totals.entries()) {
          const saved = workSavedSchema.parse(
            ok(
              await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
                column: planned(item.classworks[index] ?? '', s.first),
                total,
                version: null,
              }),
            ),
          );
          expect(saved.total).toBe(total);
          ids.push(saved.id);
        }
        const [halves = '', short = '', quarters = ''] = ids;
        const typed = scoresSavedSchema.parse(
          ok(
            await calls.post(`/api/journal/lessons/${s.first}/scores`, {
              saves: [
                { studentId: s.ahmedov, column: { workId: halves }, score: 7.5, version: null },
                { studentId: s.ahmedov, column: { workId: short }, score: 6, version: null },
                { studentId: s.ahmedov, column: { workId: quarters }, score: 8.25, version: null },
                { studentId: s.boboyev, column: { workId: halves }, score: 9.75, version: null },
              ],
            }),
          ),
        );
        expect(typed.cells.map((one) => [one.workId, one.score, one.percent]).sort()).toEqual(
          [
            [halves, 7.5, 75],
            [short, 6, 80],
            [quarters, 8.25, 75],
            [halves, 9.75, 98],
          ].sort(),
        );
        // The grid and the stored rows hold each number exactly as typed.
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.first).works.map((one) => one.total)).toEqual([10, 7.5, 11]);
        const at = grid.lessons.findIndex((one) => one.id === s.first);
        const ahmedov = grid.students.find((one) => one.id === s.ahmedov);
        expect(ahmedov?.cells[at]?.works.map((one) => [one.score, one.percent])).toEqual([
          [7.5, 75],
          [6, 80],
          [8.25, 75],
        ]);
        expect(grid.lastTotal).toBe(11);
      });
      const history = await t.database.migrator
        .selectFrom('journal_cell_history')
        .select(['score_after', sql<string>`score_after::text`.as('stored')])
        .where('lesson_id', '=', s.first)
        .where('student_id', '=', s.ahmedov)
        .where('work_id', 'is not', null)
        .execute();
      expect(history.map((one) => one.stored).sort()).toEqual(['6', '7.5', '8.25']);
      const totals = await t.database.migrator
        .selectFrom('journal_work_history')
        .select(sql<string>`total_after::text`.as('stored'))
        .where('lesson_id', '=', s.first)
        .execute();
      expect(totals.map((one) => one.stored).sort()).toEqual(['10', '11', '7.5']);
      // Every reader of the numbers answers them exactly (`.claude/rules/api.md`: a value read in a
      // new way has a test at every reader): the cell history, the support view (its lines and
      // the stored values) and the lessons a result is based on.
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const history = cellHistorySchema.parse(
          ok(await calls.get(`/api/journal/lessons/${s.first}/students/${s.ahmedov}/history`)),
        );
        expect(
          history.lines.flatMap((line) => (line.work === null ? [] : [line.after])).sort(),
        ).toEqual([6, 7.5, 8.25]);
      });
      const date = (
        await t.database.migrator
          .selectFrom('lessons')
          .select('lesson_date')
          .where('id', '=', s.first)
          .executeTakeFirstOrThrow()
      ).lesson_date;
      const vice = await account();
      await as(
        vice,
        s.branch,
        [{ role: 'academic_vice_principal', branchId: s.branch }],
        async (calls) => {
          const view = journalSupportSchema.parse(
            ok(
              await calls.get(
                `/api/journal/support?studentId=${s.ahmedov}&journalId=${s.journal}&date=${date}`,
              ),
            ),
          );
          expect(
            view.lines
              .flatMap((line) => (line.kind === 'cell' && line.work !== null ? [line.after] : []))
              .sort(),
          ).toEqual([6, 7.5, 8.25]);
          expect(
            view.lessons.flatMap((one) => one.stored.works.map((work) => work.score)).sort(),
          ).toEqual([6, 7.5, 8.25]);
          const trace = studentResultLessonsSchema.parse(
            ok(
              await calls.get(
                `/api/results/students/${s.ahmedov}/lessons?subjectId=${s.subject}&quarterId=${s.q1}`,
              ),
            ),
          );
          const traced = trace.lessons.find((one) => one.lessonId === s.first);
          expect(traced?.classworks.map((work) => [work.score, work.total, work.percent])).toEqual([
            [7.5, 10, 75],
            [6, 7.5, 80],
            [8.25, 11, 75],
          ]);
        },
      );
    });

    // Task 11.25b (0189): the readers of a forced-delete store return `work_amount`, and the delete
    // guards of the cells and works compare the score and the total with the stored rows; a lesson
    // holding 7.5 is deleted and restored with its numbers exactly as typed.
    // Task 11.43 (0208): a classwork number stored beside a 0 before 2 December 2026 is left out of
    // the restore of a forced delete (named in its audit entry); the mark and the rest come back.
    it('leaves a classwork number of an absent student out of a restore, names it, and restores the rest', async () => {
      const owner = await account();
      const admin = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'], homeworks: ['Exercise'] });
      const { classwork, homework } = await as(owner, s.branch, teacherIn(s), async (calls) => {
        const total = async (planWorkId: string) =>
          workSavedSchema.parse(
            ok(
              await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
                column: planned(planWorkId, s.first),
                total: 10,
                version: null,
              }),
            ),
          ).id;
        const ids = {
          classwork: await total(item.classworks[0] ?? ''),
          homework: await total(item.homeworks[0] ?? ''),
        };
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 0, version: null }],
          }),
        );
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [
              { studentId: s.ahmedov, column: { workId: ids.homework }, score: 4, version: null },
              { studentId: s.boboyev, column: { workId: ids.classwork }, score: 9, version: null },
            ],
          }),
        );
        return ids;
      });
      // The pair as stored before 0208: the guard is switched off for the fixture only.
      const old = await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`alter table journal_cells disable trigger journal_cells_classwork_absent_insert`.execute(
          transaction,
        );
        await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
        const row = await transaction
          .insertInto('journal_cells')
          .values({
            branch_id: s.branch,
            lesson_id: s.first,
            student_id: s.ahmedov,
            work_id: classwork,
            score: 6,
            version: 1,
            changed_by: owner.account.id,
            changed_how: 'entry',
            changed_at: new Date(MOMENT),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await sql`alter table journal_cells enable trigger journal_cells_classwork_absent_insert`.execute(
          transaction,
        );
        return row.id;
      });
      await as(admin, s.branch, [{ role: 'super_admin' }], async (calls) => {
        ok(
          await calls.post(`/api/timetable/lessons/${s.first}/forced-delete`, {
            reason: 'Entered for the wrong class',
          }),
        );
        const found = await t.database.migrator
          .selectFrom('forced_deletes')
          .select('id')
          .where('record_id', '=', s.first)
          .executeTakeFirstOrThrow();
        ok(await calls.post(`/api/forced-deletes/${found.id}/restore`));
      });
      const restored = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['id', 'student_id', 'work_id', 'mark', 'score'])
        .where('lesson_id', '=', s.first)
        .orderBy('student_id')
        .execute();
      expect(restored.find((one) => one.id === old)).toBeUndefined();
      expect(restored.map((one) => [one.student_id, one.work_id, one.mark, one.score])).toEqual(
        expect.arrayContaining([
          [s.ahmedov, null, 0, null],
          [s.ahmedov, homework, null, 4],
          [s.boboyev, classwork, null, 9],
        ]),
      );
      const entry = await t.database.migrator
        .selectFrom('audit_log')
        .select('new_value')
        .where('action', '=', 'forced_delete.restore')
        .where('record_id', '=', s.first)
        .executeTakeFirstOrThrow();
      expect(entry.new_value).toMatchObject({ leftOut: [old] });
    });

    it('keeps a score of 7.5 and a total of 7.5 through a forced delete of the lesson and its restore', async () => {
      const owner = await account();
      const admin = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'] });
      const workId = await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column: planned(item.classworks[0] ?? '', s.first),
              total: 7.5,
              version: null,
            }),
          ),
        );
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [
              { studentId: s.ahmedov, column: { workId: work.id }, score: 7.5, version: null },
              { studentId: s.boboyev, column: { workId: work.id }, score: 6.25, version: null },
            ],
          }),
        );
        return work.id;
      });
      await as(admin, s.branch, [{ role: 'super_admin' }], async (calls) => {
        ok(
          await calls.post(`/api/timetable/lessons/${s.first}/forced-delete`, {
            reason: 'Entered for the wrong class',
          }),
        );
        const found = await t.database.migrator
          .selectFrom('forced_deletes')
          .select('id')
          .where('record_id', '=', s.first)
          .executeTakeFirstOrThrow();
        const kept = await sql<{ score: number | null }>`
          select c.score from forced_deletes f cross join lateral forced_store_cells(f) c
          where f.id = ${found.id} and c.work_id = ${workId}
        `.execute(t.database.migrator);
        expect(kept.rows.map((one) => one.score).sort()).toEqual([6.25, 7.5]);
        const keptWorks = await sql<{ total: number | null }>`
          select w.total from forced_deletes f cross join lateral forced_store_works(f) w
          where f.id = ${found.id} and w.id = ${workId}
        `.execute(t.database.migrator);
        expect(keptWorks.rows).toEqual([{ total: 7.5 }]);
        ok(await calls.post(`/api/forced-deletes/${found.id}/restore`));
      });
      const cells = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['student_id', 'score'])
        .where('work_id', '=', workId)
        .execute();
      expect(cells.map((one) => one.score).sort()).toEqual([6.25, 7.5]);
      const work = await t.database.migrator
        .selectFrom('journal_works')
        .select('total')
        .where('id', '=', workId)
        .executeTakeFirstOrThrow();
      expect(work.total).toBe(7.5);
    });

    // Task 11.25b, decision 5: a total with three decimals is refused by its schema; `07`, The
    // total: "If a number already typed is above the new total, the change is refused and those
    // students are listed" (9.5 with a new total of 9).
    it('refuses a total with three decimals, and a new total of 9 below a typed 9.5 with the student listed', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const column = planned(item.classworks[0] ?? '', s.first);
        for (const total of [7.555, 0.5, 1000.01]) {
          const refused = await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
            column,
            total,
            version: null,
          });
          expect(codeOf(refused)).toBe('validation_failed');
        }
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column,
              total: 10,
              version: null,
            }),
          ),
        );
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [
              { studentId: s.ahmedov, column: { workId: work.id }, score: 9.5, version: null },
              { studentId: s.boboyev, column: { workId: work.id }, score: 9, version: null },
            ],
          }),
        );
        const above = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [{ studentId: s.boboyev, column: { workId: work.id }, score: 10.01, version: 1 }],
        });
        expect(codeOf(above)).toBe('score_above_total');
        const below = await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
          column: { workId: work.id },
          total: 9,
          version: work.version,
          confirm: true,
        });
        expect(codeOf(below)).toBe('total_below_numbers');
        const listed = (below.body as { error: { details: { recordId: string }[] } }).error.details;
        expect(listed.map((one) => one.recordId)).toEqual([s.ahmedov]);
        ok(
          await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
            column: { workId: work.id },
            total: 9.5,
            version: work.version,
            confirm: true,
          }),
        );
      });
    });

    it('refuses a total below a number with the students listed, and asks to confirm a change with numbers', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column: planned(item.classworks[0] ?? '', s.first),
              total: 30,
              version: null,
            }),
          ),
        );
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [
              { studentId: s.ahmedov, column: { workId: work.id }, score: 12, version: null },
              { studentId: s.boboyev, column: { workId: work.id }, score: 25, version: null },
            ],
          }),
        );
        const below = await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
          column: { workId: work.id },
          total: 20,
          version: work.version,
          confirm: true,
        });
        expect(codeOf(below)).toBe('total_below_numbers');
        const listed = (below.body as { error: { details: { recordId: string }[] } }).error.details;
        expect(listed.map((one) => one.recordId)).toEqual([s.boboyev]);
        const ask = await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
          column: { workId: work.id },
          total: 100,
          version: work.version,
        });
        expect(codeOf(ask)).toBe('total_confirm');
        const figures = (
          ask.body as {
            error: { details: { recordId: string; workScore: Record<string, number> }[] };
          }
        ).error.details;
        expect(figures.find((one) => one.recordId === s.ahmedov)?.workScore).toEqual({
          score: 12,
          percentBefore: 40,
          percentAfter: 12,
        });
        const stale = await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
          column: { workId: work.id },
          total: 100,
          version: 1,
          confirm: true,
        });
        expect(codeOf(stale)).toBe('work_stale');
        const confirmed = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column: { workId: work.id },
              total: 100,
              version: work.version,
              confirm: true,
            }),
          ),
        );
        expect(confirmed.total).toBe(100);
        // Task 11.25b (decision 1, Look first): 2.5 was refused here until then; a total now takes
        // two decimals, so three decimals stand in its place.
        for (const total of [0, 1001, 2.555]) {
          const refused = await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
            column: { workId: work.id },
            total,
            version: confirmed.version,
          });
          expect(codeOf(refused)).toBe('validation_failed');
        }
      });
    });

    it('marks a work "not held" after numbers with the count, takes it out of the columns, refuses numbers on it and restores it on undo', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test', 'Quiz'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column: planned(item.classworks[0] ?? '', s.first),
              total: 10,
              version: null,
            }),
          ),
        );
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [
              { studentId: s.ahmedov, column: { workId: work.id }, score: 7, version: null },
              { studentId: s.boboyev, column: { workId: work.id }, score: 9, version: null },
            ],
          }),
        );
        const ask = await calls.put(`/api/journal/lessons/${s.first}/works/not-held`, {
          column: { workId: work.id },
          notHeld: true,
          version: work.version,
        });
        expect(codeOf(ask)).toBe('not_held_confirm');
        expect(
          (ask.body as { error: { details: { count: number }[] } }).error.details[0]?.count,
        ).toBe(2);
        const marked = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/not-held`, {
              column: { workId: work.id },
              notHeld: true,
              version: work.version,
              confirm: true,
            }),
          ),
        );
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.first).works.map((one) => one.title)).toEqual(['Quiz']);
        expect(lessonIn(grid, s.first).notHeldWorks.map((one) => one.id)).toEqual([work.id]);
        const typed = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [{ studentId: s.ahmedov, column: { workId: work.id }, score: 8, version: 1 }],
        });
        expect(codeOf(typed)).toBe('work_not_held');
        ok(
          await calls.put(`/api/journal/lessons/${s.first}/works/not-held`, {
            column: { workId: work.id },
            notHeld: false,
            version: marked.version,
          }),
        );
        const back = await gridOf(calls, s);
        expect(lessonIn(back, s.first).works.map((one) => [one.title, one.total])).toEqual([
          ['Test', 10],
          ['Quiz', null],
        ]);
        const at = back.lessons.findIndex((one) => one.id === s.first);
        expect(back.students.find((one) => one.id === s.boboyev)?.cells[at]?.works[0]?.score).toBe(
          9,
        );
      });
    });

    // Task 11.43 (the owner, 2 December 2026; Look first 0, the test of the old rule rewritten):
    // a classwork number or "-" on a student marked 0 or 3 is refused, a homework is open to all
    // with no sign; a number typed while attendance is empty is taken as before.
    it('refuses a classwork number or "-" on an absent or skipped student, takes a homework number there unflagged', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'], homeworks: ['Exercise'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const total = async (column: ReturnType<typeof planned>) =>
          workSavedSchema.parse(
            ok(
              await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
                column,
                total: 10,
                version: null,
              }),
            ),
          );
        const work = await total(planned(item.classworks[0] ?? '', s.first));
        const homework = await total(planned(item.homeworks[0] ?? '', s.first));
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
            saves: [{ studentId: s.boboyev, mark: 0, version: null }],
          }),
        );
        const refused = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [
            { studentId: s.ahmedov, column: { workId: work.id }, score: 5, version: null },
            { studentId: s.boboyev, column: { workId: work.id }, score: 6, version: null },
          ],
        });
        expect(refused.status).toBe(409);
        expect(codeOf(refused)).toBe('classwork_on_absent');
        expect(
          (refused.body as { error?: { details?: { recordId?: string }[] } }).error?.details?.map(
            (one) => one.recordId,
          ),
        ).toEqual([s.boboyev]);
        const dash = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [
            {
              studentId: s.boboyev,
              column: { workId: work.id },
              score: null,
              notGraded: true,
              version: null,
            },
          ],
        });
        expect(codeOf(dash)).toBe('classwork_on_absent');
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 3, version: null }],
          }),
        );
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [
              { studentId: s.ahmedov, column: { workId: homework.id }, score: 7, version: null },
              { studentId: s.boboyev, column: { workId: homework.id }, score: 6, version: null },
            ],
          }),
        );
        const grid = await gridOf(calls, s);
        const at = grid.lessons.findIndex((one) => one.id === s.first);
        const cellOf = (id: string) => grid.students.find((one) => one.id === id)?.cells[at];
        // Nothing of the refused save was kept; the homework numbers carry no sign.
        expect(cellOf(s.ahmedov)?.works[0]).toMatchObject({ score: null, onAbsent: false });
        expect(cellOf(s.boboyev)?.works[0]).toMatchObject({ score: null, onAbsent: false });
        expect(cellOf(s.ahmedov)?.works[1]).toMatchObject({ score: 7, onAbsent: false });
        expect(cellOf(s.boboyev)?.works[1]).toMatchObject({ score: 6, onAbsent: false });
      });
    });

    it('takes a classwork number typed while attendance is empty', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column: planned(item.classworks[0] ?? '', s.first),
              total: 10,
              version: null,
            }),
          ),
        );
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [{ studentId: s.ahmedov, column: { workId: work.id }, score: 5, version: null }],
          }),
        );
        const grid = await gridOf(calls, s);
        const at = grid.lessons.findIndex((one) => one.id === s.first);
        expect(
          grid.students.find((one) => one.id === s.ahmedov)?.cells[at]?.works[0],
        ).toMatchObject({ score: 5, onAbsent: false });
      });
    });

    // The owner, 20 November 2026: a "-" typed in a cell is "not graded", one cell at a time.
    it('saves a typed "-" as "not graded" for one cell, ends it with a number or a clear, and refuses it with a number or before the total', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const column = planned(item.classworks[0] ?? '', s.first);
        const early = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [{ studentId: s.ahmedov, column, score: null, notGraded: true, version: null }],
        });
        expect(codeOf(early)).toBe('work_total_missing');
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column,
              total: 10,
              version: null,
            }),
          ),
        );
        const both = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [
            {
              studentId: s.ahmedov,
              column: { workId: work.id },
              score: 4,
              notGraded: true,
              version: null,
            },
          ],
        });
        expect(both.status).toBe(400);
        const dash = scoresSavedSchema.parse(
          ok(
            await calls.post(`/api/journal/lessons/${s.first}/scores`, {
              saves: [
                {
                  studentId: s.ahmedov,
                  column: { workId: work.id },
                  score: null,
                  notGraded: true,
                  version: null,
                },
              ],
            }),
          ),
        );
        expect(dash.cells).toEqual([
          {
            studentId: s.ahmedov,
            workId: work.id,
            score: null,
            percent: null,
            notGraded: true,
            version: 1,
          },
        ]);
        const cellOf = async () => {
          const grid = await gridOf(calls, s);
          const at = grid.lessons.findIndex((one) => one.id === s.first);
          return grid.students.find((one) => one.id === s.ahmedov)?.cells[at]?.works[0];
        };
        expect(await cellOf()).toMatchObject({ score: null, notGraded: true });
        // A number ends it; a "-" again; a clear ends it.
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [{ studentId: s.ahmedov, column: { workId: work.id }, score: 7, version: 1 }],
          }),
        );
        expect(await cellOf()).toMatchObject({ score: 7, notGraded: false });
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [
              {
                studentId: s.ahmedov,
                column: { workId: work.id },
                score: null,
                notGraded: true,
                version: 2,
              },
            ],
          }),
        );
        expect(await cellOf()).toMatchObject({ score: null, notGraded: true });
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [{ studentId: s.ahmedov, column: { workId: work.id }, score: null, version: 3 }],
          }),
        );
        expect(await cellOf()).toMatchObject({ score: null, notGraded: false });
      });
      // Each change is a line of the cell's history.
      const lines = await t.database.migrator
        .selectFrom('journal_cell_history')
        .select(['score_after', 'not_graded_after'])
        .where('lesson_id', '=', s.first)
        .where('student_id', '=', s.ahmedov)
        .where('work_id', 'is not', null)
        .orderBy('version')
        .execute();
      expect(lines.map((one) => [one.score_after, one.not_graded_after])).toEqual([
        [null, true],
        [7, false],
        [null, true],
        [null, false],
      ]);
    });

    // Task 11.24 (`edge/journal`, "A student was exempt, or not yet in the group, at the lesson
    // where the homework was given"): "their cell is closed like every cell of that lesson".
    it('closes the homework cell of a student who joined after the lesson where it was given', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const late = await student(s.branch, s.classId, 'Davronov', '2026-10-15');
      const item = await itemAt(s, s.first, { homeworks: ['Read'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const column = planned(item.homeworks[0] ?? '', s.first);
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column,
              total: 5,
              version: null,
            }),
          ),
        );
        const refused = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [{ studentId: late, column: { workId: work.id }, score: 5, version: null }],
        });
        expect(codeOf(refused)).toBe('cell_closed');
        // On the 19th the column is not the homework's: it is a column of the 12th only.
        const wrong = await calls.put(`/api/journal/lessons/${s.second}/works/total`, {
          column,
          total: 5,
          version: null,
        });
        expect(codeOf(wrong)).toBe('work_not_in_lesson');
        expect(
          await t.database.migrator
            .selectFrom('journal_cells')
            .select('id')
            .where('work_id', '=', work.id)
            .where('score', 'is not', null)
            .execute(),
        ).toEqual([]);
      });
    });
  });

  // Task 11.24 (spec review of the code, must-fix 4 (b); `edge/journal`: "A student was exempt
  // ... at the lesson where the homework was given ... their cell is closed like every cell of
  // that lesson"): an exemption on the 12th closes the homework cell of the 12th, never another.
  describe('a student exempt at the lesson where the homework was given', () => {
    it('closes the homework cell of the exempt student and takes the number of the others', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { homeworks: ['Read'] });
      const exemptOne = await student(s.branch, s.classId, 'Yoqubov', '2026-09-01');
      const writer = owner.account.id;
      await t.app.get(Transactions).run([s.branch], async (transaction) => {
        await sql`select set_config('app.now', ${new Date(MOMENT).toISOString()}, true)`.execute(
          transaction,
        );
        await t.app.get(Audit).record(transaction, {
          branchId: s.branch,
          actorId: writer,
          action: 'exemption.create',
        });
        await transaction
          .insertInto('exemptions')
          .values({
            branch_id: s.branch,
            student_id: exemptOne,
            year_id: s.year,
            batch_id: randomUUID(),
            kind: 'temporary',
            all_subjects: true,
            start_date: '2026-10-12',
            end_date: '2026-10-12',
            category: 'illness',
            detail: 'A certificate from the clinic',
            granted_by: writer,
            granted_at: new Date(0),
            version: 0,
            changed_at: new Date(0),
          })
          .execute();
      });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column: planned(item.homeworks[0] ?? '', s.first),
              total: 5,
              version: null,
            }),
          ),
        );
        const refused = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [{ studentId: exemptOne, column: { workId: work.id }, score: 4, version: null }],
        });
        expect(codeOf(refused)).toBe('cell_closed');
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [{ studentId: s.ahmedov, column: { workId: work.id }, score: 4, version: null }],
          }),
        );
        expect(
          (
            await t.database.migrator
              .selectFrom('journal_cells')
              .select(['student_id', 'score'])
              .where('work_id', '=', work.id)
              .where('score', 'is not', null)
              .execute()
          ).map((one) => [one.student_id, one.score]),
        ).toEqual([[s.ahmedov, 4]]);
      });
    });
  });

  describe('works added by hand', () => {
    // The owner, 20 November 2026: at a lesson with a plan item too (task 10.8 refused it).
    it('adds classworks and homeworks at a lesson into its plan item, also one with an item, at most 10 of each', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await itemAt(s, s.first, { classworks: ['Test'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const withItem = workAddedSchema.parse(
          ok(
            await calls.post(`/api/journal/lessons/${s.first}/works`, {
              kind: 'classwork',
              title: 'Dictation',
            }),
          ),
        );
        expect(lessonIn(await gridOf(calls, s), s.first).works.map((one) => one.title)).toEqual([
          'Test',
          'Dictation',
        ]);
        expect(
          (
            await t.database.migrator
              .selectFrom('lesson_plan_works')
              .select('title')
              .where('id', '=', withItem.planWorkId)
              .executeTakeFirstOrThrow()
          ).title,
        ).toBe('Dictation');
        const added: string[] = [];
        for (let index = 0; index < 10; index += 1) {
          added.push(
            workAddedSchema.parse(
              ok(
                await calls.post(`/api/journal/lessons/${s.second}/works`, {
                  kind: 'classwork',
                  title: `Dictation ${String(index + 1)}`,
                }),
              ),
            ).planWorkId,
          );
        }
        const eleventh = await calls.post(`/api/journal/lessons/${s.second}/works`, {
          kind: 'classwork',
          title: 'Dictation',
        });
        expect(codeOf(eleventh)).toBe('journal_works_limit');
        const homework = workAddedSchema.parse(
          ok(
            await calls.post(`/api/journal/lessons/${s.second}/works`, {
              kind: 'homework',
              title: 'Exercises',
            }),
          ),
        );
        const grid = await gridOf(calls, s);
        // Task 10.8: planned columns of the item the add wrote, with the plan's titles.
        expect(
          lessonIn(grid, s.second)
            .works.filter((one) => one.kind === 'classwork')
            .map((one) => [one.planWorkId, one.unplanned, one.title]),
        ).toEqual(added.map((id, index) => [id, false, `Dictation ${String(index + 1)}`]));
        // The lesson still has no plan item: no topic yet ("No plan").
        expect(lessonIn(grid, s.second).planItem).toBe(false);
        // Task 11.24: the homework given on the 19th is a column of the 19th, not of the 26th.
        expect(
          lessonIn(grid, s.second)
            .works.filter((one) => one.kind === 'homework')
            .map((one) => one.planWorkId),
        ).toEqual([homework.planWorkId]);
        expect(lessonIn(grid, s.third).works).toEqual([]);
        // An empty one is removed; since task 11.43 (the owner, 2 December 2026; Look first 0, the
        // test of the old rule changed) one with a total is removed too, while it holds no entry.
        ok(await calls.del(`/api/journal/lessons/${s.second}/plan-works/${added[9] ?? ''}`), 204);
        ok(
          await calls.put(`/api/journal/lessons/${s.second}/works/total`, {
            column: planned(added[0] ?? '', s.second),
            total: 5,
            version: null,
          }),
        );
        ok(await calls.del(`/api/journal/lessons/${s.second}/plan-works/${added[0] ?? ''}`), 204);
      });
      expect((await t.entries('journal.work_add', s.second)).length).toBe(11);
      expect((await t.entries('journal.work_add', s.first)).length).toBe(1);
      expect((await t.entries('journal.work_delete', s.second)).length).toBe(2);
    });

    // Task 11.24: a homework given by hand is a column of the lesson that gave it, and of no other.
    it('removes an empty homework added by hand at its own lesson, and refuses it through the next', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const given = await byHand(s.branch, s.second, 'homework', 'Exercises');
        const elsewhere = await calls.del(`/api/journal/lessons/${s.third}/works/${given.id}`);
        expect(codeOf(elsewhere)).toBe('work_not_in_lesson');
        ok(await calls.del(`/api/journal/lessons/${s.second}/works/${given.id}`), 204);
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.second).works).toEqual([]);
        expect(lessonIn(grid, s.second).given).toEqual([]);
      });
      expect((await t.entries('journal.work_delete', s.second)).length).toBe(1);
      expect((await t.entries('journal.work_delete', s.third)).length).toBe(0);
    });

    it('grades a homework added by hand at its own lesson, and refuses its total through the next', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const homework = await as(owner, s.branch, teacherIn(s), async (calls) => {
        const given = await byHand(s.branch, s.second, 'homework', 'Exercises');
        const elsewhere = await calls.put(`/api/journal/lessons/${s.third}/works/total`, {
          column: { workId: given.id },
          total: 5,
          version: given.version,
        });
        expect(codeOf(elsewhere)).toBe('work_not_in_lesson');
        // "Not held" through a lesson of the same journal that does not show it: refused, nothing
        // written (permission review of the branch, should-fix 1).
        const rows = await rowsOf(s.branch);
        const entries = await journalEntries();
        const notHeld = await calls.put(`/api/journal/lessons/${s.third}/works/not-held`, {
          column: { workId: given.id },
          notHeld: true,
          version: given.version,
          confirm: false,
        });
        expect(codeOf(notHeld)).toBe('work_not_in_lesson');
        expect(await rowsOf(s.branch)).toEqual(rows);
        expect(await journalEntries()).toEqual(entries);
        ok(
          await calls.put(`/api/journal/lessons/${s.second}/works/total`, {
            column: { workId: given.id },
            total: 5,
            version: given.version,
          }),
        );
        // Decision 9 of the plan: numbers queued on a device against the next lesson (the check
        // lesson before 0186) are refused there, nothing saved, and stay "not saved" on the device.
        const queued = await calls.post(`/api/journal/lessons/${s.third}/scores`, {
          saves: [{ studentId: s.ahmedov, column: { workId: given.id }, score: 4, version: null }],
        });
        expect(codeOf(queued)).toBe('work_not_in_lesson');
        expect(
          await t.database.migrator
            .selectFrom('journal_cells')
            .select('id')
            .where('work_id', '=', given.id)
            .execute(),
        ).toEqual([]);
        return given;
      });
      const row = await t.database.migrator
        .selectFrom('journal_works')
        .select(['lesson_id', 'source_lesson_id', 'total'])
        .where('id', '=', homework.id)
        .executeTakeFirstOrThrow();
      expect(row).toEqual({ lesson_id: s.second, source_lesson_id: s.second, total: 5 });
      const lines = await t.database.migrator
        .selectFrom('journal_work_history')
        .select(['changed_how', 'lesson_before', 'total_after'])
        .where('work_id', '=', homework.id)
        .orderBy('version')
        .execute();
      expect(lines).toEqual([{ changed_how: 'entry', lesson_before: null, total_after: 5 }]);
    });
  });

  // Task 11.24: everything about a later lesson goes (the check lesson, the carry, the move of
  // columns when a lesson is cancelled, "will not be graded", "not checked, group closed").
  describe('homework at the lesson where it was given', () => {
    it('keeps a homework with a total at its lesson when a later lesson is cancelled, and moves nothing', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { homeworks: ['Read', 'Write'] });
      await itemAt(s, s.second, { homeworks: ['Draw'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        ok(
          await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
            column: planned(item.homeworks[1] ?? '', s.first),
            total: 4,
            version: null,
          }),
        );
      });
      await t.database.migrator
        .updateTable('lessons')
        .set({ cancel_cause: 'reason', cancel_reason: 'School trip' })
        .where('id', '=', s.second)
        .execute();
      await as(owner, s.branch, [], async (calls) => {
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.first).works.map((one) => [one.title, one.total])).toEqual([
          ['Read', null],
          ['Write', 4],
        ]);
        // `09`, When something else changes: the cancelled lesson's item moves to the next lesson
        // with its homework; no column of the 12th moves.
        expect(lessonIn(grid, s.third).works.map((one) => [one.title, one.total])).toEqual([
          ['Draw', null],
        ]);
        const write = lessonIn(grid, s.first).works.find((one) => one.title === 'Write');
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [
              {
                studentId: s.ahmedov,
                column: { workId: write?.id ?? '' },
                score: 3,
                version: null,
              },
            ],
          }),
        );
      });
      const stays = await t.database.migrator
        .selectFrom('journal_works')
        .select('lesson_id')
        .where('total', '=', 4)
        .executeTakeFirstOrThrow();
      expect(stays.lesson_id).toBe(s.first);
    });

    it('answers 404 for the carry route, which is gone', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { homeworks: ['Read'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const gone = await calls.post(`/api/journal/lessons/${s.first}/works/carry`, {
          column: planned(item.homeworks[0] ?? '', s.first),
          version: null,
        });
        expect(gone.status).toBe(404);
      });
    });

    it('gives the homework of the last lesson, and of a closed journal, a column at that lesson', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await itemAt(s, s.third, { homeworks: ['Revise'] });
      await t.database.migrator
        .updateTable('lessons')
        .set({ cancel_cause: 'reason', cancel_reason: 'Quarantine' })
        .where('class_id', '=', s.classId)
        .where('lesson_date', '>', '2026-10-26')
        .execute();
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.third).works.map((one) => one.title)).toEqual(['Revise']);
        expect(lessonIn(grid, s.third).given).toEqual([
          expect.objectContaining({ title: 'Revise', notGiven: false }),
        ]);
      });
      // The journal runs no day after the 26th (7.1b decision 9): the column stays.
      await t.database.migrator
        .updateTable('journals')
        .set({ runs: '{[2026-09-01,2026-10-27)}' })
        .where('id', '=', s.journal)
        .execute();
      await as(owner, s.branch, [], async (calls) => {
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.third).works.map((one) => one.title)).toEqual(['Revise']);
      });
    });

    it('keeps a homework added by hand at its lesson when a later lesson is removed by a version change', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      // Task 10.8: a homework added by hand before 7 November 2026.
      const given = await byHand(s.branch, s.third, 'homework', 'Exercises');
      // The 9 November lesson goes as a version change removes a lesson with no data.
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
        await transaction.deleteFrom('lessons').where('id', '=', s.fourth).execute();
      });
      const row = await t.database.migrator
        .selectFrom('journal_works')
        .select(['lesson_id', 'source_lesson_id'])
        .where('id', '=', given.id)
        .executeTakeFirst();
      expect(row).toEqual({ lesson_id: s.third, source_lesson_id: s.third });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.third).works.map((one) => one.id)).toEqual([given.id]);
        expect(lessonIn(grid, s.third).given).toHaveLength(1);
      });
    });
  });

  describe('keep or clear (From 6.3, decision 14)', () => {
    // Task 11.43 (the owner, 2 December 2026; Look first 0, the test of the old rule rewritten):
    // a mark of 0 or 3 for a student with classwork numbers asks to clear them, refuses "keep",
    // and never asks about or touches homework numbers.
    it('asks to clear classwork numbers when a student becomes absent or skipped, refuses keep, leaves homework, and refuses the field elsewhere', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'], homeworks: ['Exercise'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const marks = attendanceSavedSchema.parse(
          ok(
            await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
              saves: [
                { studentId: s.ahmedov, mark: 1, version: null },
                { studentId: s.boboyev, mark: 2, version: null },
              ],
            }),
          ),
        );
        const total = async (column: ReturnType<typeof planned>) =>
          workSavedSchema.parse(
            ok(
              await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
                column,
                total: 10,
                version: null,
              }),
            ),
          );
        const work = await total(planned(item.classworks[0] ?? '', s.first));
        const homework = await total(planned(item.homeworks[0] ?? '', s.first));
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [
              { studentId: s.ahmedov, column: { workId: work.id }, score: 7, version: null },
              { studentId: s.ahmedov, column: { workId: homework.id }, score: 6, version: null },
              { studentId: s.boboyev, column: { workId: work.id }, score: 8, version: null },
              { studentId: s.boboyev, column: { workId: homework.id }, score: 5, version: null },
            ],
          }),
        );
        const version = (id: string) =>
          marks.cells.find((one) => one.studentId === id)?.version ?? 0;
        const asked = await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
          saves: [{ studentId: s.ahmedov, mark: 0, version: version(s.ahmedov) }],
        });
        expect(codeOf(asked)).toBe('numbers_keep_or_clear');
        const kept = await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
          saves: [{ studentId: s.ahmedov, mark: 0, version: version(s.ahmedov), numbers: 'keep' }],
        });
        expect(kept.status).toBe(409);
        expect(codeOf(kept)).toBe('classwork_on_absent');
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
            saves: [
              { studentId: s.ahmedov, mark: 0, version: version(s.ahmedov), numbers: 'clear' },
              { studentId: s.boboyev, mark: 3, version: version(s.boboyev), numbers: 'clear' },
            ],
          }),
        );
        const grid = await gridOf(calls, s);
        const at = grid.lessons.findIndex((one) => one.id === s.first);
        const scoresOf = (id: string) =>
          grid.students.find((one) => one.id === id)?.cells[at]?.works.map((one) => one.score);
        expect(scoresOf(s.ahmedov)).toEqual([null, 6]);
        expect(scoresOf(s.boboyev)).toEqual([null, 5]);
        // From 0 to 3 with no classwork number left: nothing is asked.
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 3, version: version(s.ahmedov) + 1 }],
          }),
        );
        const stray = await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
          saves: [
            { studentId: s.ahmedov, mark: 1, version: version(s.ahmedov) + 2, numbers: 'clear' },
          ],
        });
        expect(codeOf(stray)).toBe('validation_failed');
        const history = cellHistorySchema.parse(
          ok(await calls.get(`/api/journal/lessons/${s.first}/students/${s.boboyev}/history`)),
        );
        expect(
          history.lines
            .filter((one) => one.work?.id === work.id)
            .map((one) => [one.before, one.after]),
        ).toEqual([
          [null, 8],
          [8, null],
        ]);
        expect(
          history.lines
            .filter((one) => one.work?.id === homework.id)
            .map((one) => [one.before, one.after]),
        ).toEqual([[null, 5]]);
      });
    });

    it('asks to clear a classwork number of a student not marked yet who is marked absent', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column: planned(item.classworks[0] ?? '', s.first),
              total: 10,
              version: null,
            }),
          ),
        );
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [{ studentId: s.ahmedov, column: { workId: work.id }, score: 4, version: null }],
          }),
        );
        const asked = await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
          saves: [{ studentId: s.ahmedov, mark: 0, version: null }],
        });
        expect(codeOf(asked)).toBe('numbers_keep_or_clear');
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 0, version: null, numbers: 'clear' }],
          }),
        );
      });
    });
  });

  describe('who enters and what is refused', () => {
    it('refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were', async () => {
      const owner = await account();
      const other = await account();
      const s = await scene({ teacher: owner.account.id, spare: other.account.id });
      const elsewhere = await scene();
      const item = await itemAt(s, s.first, { classworks: ['Test'] });
      const foreign = await itemAt(elsewhere, elsewhere.first, { classworks: ['Test'] });
      const foreignWork = await t.database.migrator
        .insertInto('journal_works')
        .values({
          branch_id: elsewhere.branch,
          lesson_id: elsewhere.second,
          source_lesson_id: elsewhere.second,
          kind: 'classwork',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      // An empty work added by hand of the own branch, for the refusals of its delete.
      const ownWork = await t.database.migrator
        .insertInto('journal_works')
        .values({
          branch_id: s.branch,
          lesson_id: s.second,
          source_lesson_id: s.second,
          kind: 'classwork',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const column = planned(item.classworks[0] ?? '', s.first);
      // Task 10.3b: a save of numbers whose key is repeated below with the ids of another branch.
      const key = randomUUID();
      let saved: object = {};
      // Task 10.8: a work added in the journal at the 26th (no plan item), for its rename and
      // remove, and one of the other branch.
      const ownAdded = await as(owner, s.branch, teacherIn(s), async (calls) =>
        workAddedSchema.parse(
          ok(
            await calls.post(`/api/journal/lessons/${s.third}/works`, {
              kind: 'classwork',
              title: 'Dictation',
            }),
          ),
        ),
      );
      // A plan work of the other branch (404 before any check of its mark).
      const foreignAdded = foreign.classworks[0] ?? '';
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const total = await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
          column,
          total: 5,
          version: null,
        });
        expect(total.status, JSON.stringify(total.body)).toBe(200);
        const work = workSavedSchema.parse(total.body).id;
        saved = {
          saves: [{ studentId: s.ahmedov, column: { workId: work }, score: 1, version: null }],
        };
        const first = await calls.keyed(`/api/journal/lessons/${s.first}/scores`, saved, key);
        expect(first.status, JSON.stringify(first.body)).toBe(200);
      });
      const auditBefore = await journalEntries();
      // Every entry but the roles the test gives below.
      const logged = await entriesBesidesRoles();
      const before = [await rowsOf(s.branch), await rowsOf(elsewhere.branch)];
      const bodies: [string, string, object][] = [
        ['put', 'works/total', { column, total: 5, version: null }],
        ['put', 'works/not-held', { column, notHeld: true, version: null }],
        ['post', 'scores', { saves: [{ studentId: s.ahmedov, column, score: 1, version: null }] }],
        ['post', 'works', { kind: 'classwork', title: 'Dictation' }],
        ['delete', `works/${ownWork.id}`, {}],
        // Task 10.6: the rename of a work added by hand.
        ['put', `works/${ownWork.id}/title`, { title: 'Quiz', version: 1 }],
        // Task 10.8: the rename and the remove of a work added in the journal.
        [
          'put',
          `plan-works/${ownAdded.planWorkId}/title`,
          { title: 'Quiz', baseTitle: 'Dictation' },
        ],
        ['delete', `plan-works/${ownAdded.planWorkId}`, {}],
        // The owner, 20 November 2026: the topic written in the journal.
        ['put', 'topic', { topic: 'Fractions', baseTopic: '' }],
      ];
      const send = (calls: Calls, method: string, path: string, body: object) =>
        method === 'put'
          ? calls.put(path, body)
          : method === 'delete'
            ? calls.del(path)
            : calls.post(path, body);
      await as(other, s.branch, teacherIn(s), async (calls) => {
        for (const [method, path, body] of bodies) {
          const refused = await send(
            calls,
            method,
            `/api/journal/lessons/${s.first}/${path}`,
            body,
          );
          expect(codeOf(refused)).toBe('journal_entry_scope');
        }
      });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        for (const lesson of [elsewhere.first, randomUUID()]) {
          for (const [method, path, body] of bodies) {
            const missing = await send(
              calls,
              method,
              `/api/journal/lessons/${lesson}/${path}`,
              body,
            );
            expect(missing.status).toBe(404);
          }
        }
        // Ids in the body: another branch's and unknown ones.
        const columns: WorkColumn[] = [
          { workId: foreignWork.id },
          { workId: randomUUID() },
          planned(foreign.classworks[0] ?? '', s.first),
          planned(randomUUID(), s.first),
          planned(item.classworks[0] ?? '', elsewhere.first),
          planned(item.classworks[0] ?? '', randomUUID()),
        ];
        for (const other of columns) {
          for (const [path, body] of [
            ['works/total', { column: other, total: 5, version: null }],
            ['works/not-held', { column: other, notHeld: true, version: null }],
          ] as const) {
            expect((await calls.put(`/api/journal/lessons/${s.first}/${path}`, body)).status).toBe(
              404,
            );
          }
          expect(
            (
              await calls.post(`/api/journal/lessons/${s.first}/scores`, {
                saves: [{ studentId: s.ahmedov, column: other, score: 1, version: null }],
              })
            ).status,
          ).toBe(404);
        }
        expect(
          (await calls.del(`/api/journal/lessons/${s.second}/works/${foreignWork.id}`)).status,
        ).toBe(404);
        expect(
          (await calls.del(`/api/journal/lessons/${s.second}/works/${randomUUID()}`)).status,
        ).toBe(404);
        // Task 10.8: the rename and the remove of another branch's plan work and an unknown one.
        for (const planWorkId of [foreignAdded, randomUUID()]) {
          expect(
            (
              await calls.put(`/api/journal/lessons/${s.third}/plan-works/${planWorkId}/title`, {
                title: 'Quiz',
                baseTitle: 'Test',
              })
            ).status,
          ).toBe(404);
          expect(
            (await calls.del(`/api/journal/lessons/${s.third}/plan-works/${planWorkId}`)).status,
          ).toBe(404);
        }
        // Task 10.6: the rename of another branch's work and an unknown one.
        for (const workId of [foreignWork.id, randomUUID()]) {
          expect(
            (
              await calls.put(`/api/journal/lessons/${s.second}/works/${workId}/title`, {
                title: 'Quiz',
                version: 1,
              })
            ).status,
          ).toBe(404);
        }
        for (const studentId of [elsewhere.ahmedov, randomUUID()]) {
          const stranger = await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [{ studentId, column, score: 1, version: null }],
          });
          expect(stranger.status).toBe(404);
        }
        // Task 10.3b: the used key repeated with each id of another branch or unknown: 404,
        // never the stored answer.
        for (const lesson of [elsewhere.first, randomUUID()]) {
          expect(
            (await calls.keyed(`/api/journal/lessons/${lesson}/scores`, saved, key)).status,
          ).toBe(404);
        }
        for (const studentId of [elsewhere.ahmedov, randomUUID()]) {
          const again = await calls.keyed(
            `/api/journal/lessons/${s.first}/scores`,
            { saves: [{ studentId, column, score: 1, version: null }] },
            key,
          );
          expect(again.status).toBe(404);
        }
        for (const other of columns) {
          const again = await calls.keyed(
            `/api/journal/lessons/${s.first}/scores`,
            { saves: [{ studentId: s.ahmedov, column: other, score: 1, version: null }] },
            key,
          );
          expect(again.status, JSON.stringify(other)).toBe(404);
        }
      });
      expect(await journalEntries()).toBe(auditBefore);
      expect(await entriesBesidesRoles()).toEqual(logged);
      expect([await rowsOf(s.branch), await rowsOf(elsewhere.branch)]).toEqual(before);
    });

    it('refuses works on an attendance-only subject', async () => {
      const owner = await account();
      const s = await publishedScene(t, load, { accounts: { teacher: owner.account.id } });
      const lesson = (
        await t.database.migrator
          .selectFrom('lessons')
          .select('id')
          .where('class_id', '=', s.classId)
          .where('lesson_date', '=', '2026-10-19')
          .executeTakeFirstOrThrow()
      ).id;
      await as(owner, s.branch, [{ role: 'teacher', branchId: s.branch }], async (calls) => {
        const refused = await calls.post(`/api/journal/lessons/${lesson}/works`, {
          kind: 'classwork',
          title: 'Dictation',
        });
        expect(codeOf(refused)).toBe('lesson_attendance_only');
      });
    });
  });

  // The owner, 20 November 2026: the topic of a lesson written in the journal.
  describe('the topic in the journal', () => {
    const topicOf = (calls: Calls, lessonId: string, topic: string, baseTopic: string) =>
      calls.put(`/api/journal/lessons/${lessonId}/topic`, { topic, baseTopic });

    it('writes the topic into a new item and plan, changes it on the topic read, refuses a stale one, and audits both sides', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const first = lessonTopicSavedSchema.parse(
          ok(await topicOf(calls, s.second, '  Fractions ', '')),
        );
        expect(first.topic).toBe('Fractions');
        expect(lessonIn(await gridOf(calls, s), s.second)).toMatchObject({
          planItem: true,
          topic: 'Fractions',
        });
        const stale = await topicOf(calls, s.second, 'Decimals', '');
        expect(codeOf(stale)).toBe('plan_item_stale');
        const second = lessonTopicSavedSchema.parse(
          ok(await topicOf(calls, s.second, 'Decimals', 'Fractions')),
        );
        expect(second).toEqual({ itemId: first.itemId, topic: 'Decimals', topicCode: null });
        // The same topic again writes nothing.
        ok(await topicOf(calls, s.second, 'Decimals', 'Decimals'));
        // A work added after it joins the same item.
        const work = workAddedSchema.parse(
          ok(
            await calls.post(`/api/journal/lessons/${s.second}/works`, {
              kind: 'classwork',
              title: 'Quiz',
            }),
          ),
        );
        expect(work.itemId).toBe(first.itemId);
      });
      expect((await t.entries('journal.topic', s.second)).length).toBe(2);
      const edits = await t.database.migrator
        .selectFrom('audit_log')
        .select(['old_value', 'new_value', 'details'])
        .where('action', '=', 'plan.item_edit')
        .where('details', '@>', sql<string>`${JSON.stringify({ lessonId: s.second })}::jsonb`)
        .orderBy('id')
        .execute();
      expect(edits.map((one) => [one.old_value, one.new_value])).toEqual([
        [{ topic: '' }, { topic: 'Fractions' }],
        [{ topic: 'Fractions' }, { topic: 'Decimals' }],
      ]);
      expect(edits[0]?.details).toMatchObject({ inJournal: true, createdItem: true });
    });

    it('refuses a lesson not started yet (the lock is the same check as every entry, journal-locks.test.ts)', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const future = await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('lesson_date', '>', '2026-10-27')
        .orderBy('lesson_date')
        .executeTakeFirstOrThrow();
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const ahead = await topicOf(calls, future.id, 'Ahead', '');
        expect(ahead.status).toBe(409);
      });
      expect(await t.entries('journal.topic', future.id)).toEqual([]);
    });
  });

  describe('who enters (permission review of the code, should-fix 3)', () => {
    const addOne = (calls: Calls, lessonId: string) =>
      calls.post(`/api/journal/lessons/${lessonId}/works`, {
        kind: 'classwork',
        title: 'Dictation',
      });

    it('lets a substitute add works at the substituted lesson only', async () => {
      const owner = await account();
      const substitute = await account();
      const s = await scene({ teacher: owner.account.id, spare: substitute.account.id });
      await t.database.migrator
        .updateTable('lessons')
        .set({ teacher_id: s.spareTeacher.staffId })
        .where('id', '=', s.second)
        .execute();
      await as(substitute, s.branch, teacherIn(s), async (calls) => {
        ok(await addOne(calls, s.second));
        expect(codeOf(await addOne(calls, s.third))).toBe('journal_entry_scope');
      });
    });

    it('refuses the class Tutor on a graded lesson, and the Academic Vice Principal and the Super Admin with no lesson of theirs', async () => {
      const s = await scene();
      const tutor = await account();
      const assignment = await t.kit.giveRole(tutor.account.id, {
        role: 'tutor',
        branchId: s.branch,
        validFrom: new Date('2026-09-01T00:00:00+05:00'),
      });
      await load.classes.person(s.branch, ['uz'], { accountId: tutor.account.id });
      await load.classes.tutorRow(s.branch, s.classId, assignment.id);
      const before = await rowsOf(s.branch);
      await as(tutor, s.branch, [], async (calls) => {
        expect(codeOf(await addOne(calls, s.third))).toBe('journal_entry_scope');
      });
      const vice = await account();
      await as(
        vice,
        s.branch,
        [{ role: 'academic_vice_principal', branchId: s.branch }],
        async (calls) => {
          expect(codeOf(await addOne(calls, s.third))).toBe('journal_entry_scope');
        },
      );
      const admin = await account();
      await as(admin, s.branch, [{ role: 'super_admin' }], async (calls) => {
        expect(codeOf(await addOne(calls, s.third))).toBe('journal_entry_scope');
      });
      expect(await rowsOf(s.branch)).toEqual(before);
    });
  });

  describe('a reader of attendance only (permission review of the code, should-fix 4)', () => {
    it('shows the Head Tutor no works, no works "not held", no homeworks of the lesson and no work lines', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test', 'Quiz'], homeworks: ['Read'] });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column: planned(item.classworks[0] ?? '', s.first),
              total: 10,
              version: null,
            }),
          ),
        );
        ok(
          await calls.put(`/api/journal/lessons/${s.first}/works/not-held`, {
            column: planned(item.classworks[1] ?? '', s.first),
            notHeld: true,
            version: null,
          }),
        );
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/scores`, {
            saves: [{ studentId: s.ahmedov, column: { workId: work.id }, score: 4, version: null }],
          }),
        );
      });
      const headTutor = await account();
      await as(headTutor, s.branch, [{ role: 'head_tutor', branchId: s.branch }], async (calls) => {
        const grid = await gridOf(calls, s);
        expect(grid.shape).toBe('attendance');
        const first = lessonIn(grid, s.first);
        expect([first.works, first.notHeldWorks, first.given]).toEqual([[], [], []]);
        const history = cellHistorySchema.parse(
          ok(await calls.get(`/api/journal/lessons/${s.first}/students/${s.ahmedov}/history`)),
        );
        expect(history.workLines).toEqual([]);
        expect(history.lines.every((line) => line.work === null)).toBe(true);
      });
    });
  });

  describe('the journal teacher of the day (From 5.7a-3c)', () => {
    /** A vacancy's journal of the kit's graded subject with a lesson on 26 October held by a substitute. */
    async function vacancyScene() {
      const cells = await CellsKit.create(t.database.migrator);
      const acting = new ActingKit(t.database.migrator);
      const branch = await t.newBranch();
      const { year } = await cells.lessons.year(branch);
      const classId = await load.classes.schoolClass(branch, year, { grade: 7 });
      const vacancy = await load.vacancy(branch, {
        languages: ['uz'],
        subjects: [{ subject: cells.subject, grades: [7] }],
      });
      const substituteBrowser = await account();
      const substitute = await load.teacher(branch, {
        subjects: [{ subject: cells.subject, grades: [7] }],
        accountId: substituteBrowser.account.id,
      });
      const lesson = await cells.lesson(branch, year, classId, '2026-10-26');
      const scene = { branch, year, classId, subject: cells.subject };
      await acting.published(scene, '2026-10-19', vacancy);
      const journal = await acting.journal(branch, year, classId, cells.subject);
      await t.database.migrator
        .updateTable('lessons')
        .set({ teacher_id: substitute.staffId })
        .where('id', '=', lesson)
        .execute();
      const pupil = await student(branch, classId, 'Ahmedov');
      return {
        acting,
        branch,
        year,
        classId,
        vacancy,
        journal,
        lesson,
        pupil,
        substituteBrowser,
        scene,
      };
    }

    it('lets the acting teacher of a vacancy add a work and type a number', async () => {
      const v = await vacancyScene();
      const actingBrowser = await account();
      const person = await load.teacher(v.branch, {
        subjects: [{ subject: v.scene.subject, grades: [7] }],
        accountId: actingBrowser.account.id,
      });
      await v.acting.period(
        {
          ...v.scene,
          vacancy: v.vacancy,
          person: person.staffId,
          personAccount: actingBrowser.account.id,
          version: '',
          journal: v.journal,
        },
        '2026-10-19',
      );
      await as(
        actingBrowser,
        v.branch,
        [{ role: 'teacher', branchId: v.branch }],
        async (calls) => {
          // Task 10.8: written into the lesson's plan item; its column is planned.
          const added = workAddedSchema.parse(
            ok(
              await calls.post(`/api/journal/lessons/${v.lesson}/works`, {
                kind: 'classwork',
                title: 'Dictation',
              }),
            ),
          );
          const totalled = workSavedSchema.parse(
            ok(
              await calls.put(`/api/journal/lessons/${v.lesson}/works/total`, {
                column: planned(added.planWorkId, v.lesson),
                total: 5,
                version: null,
              }),
            ),
          );
          ok(
            await calls.post(`/api/journal/lessons/${v.lesson}/scores`, {
              saves: [
                { studentId: v.pupil, column: { workId: totalled.id }, score: 4, version: null },
              ],
            }),
          );
        },
      );
    });

    it('takes attendance only on a day the journal has no teacher: the substitute marks attendance, no work', async () => {
      const v = await vacancyScene();
      await as(
        v.substituteBrowser,
        v.branch,
        [{ role: 'teacher', branchId: v.branch }],
        async (calls) => {
          const refused = await calls.post(`/api/journal/lessons/${v.lesson}/works`, {
            kind: 'classwork',
            title: 'Dictation',
          });
          expect(codeOf(refused)).toBe('lesson_attendance_only');
          ok(
            await calls.post(`/api/journal/lessons/${v.lesson}/attendance`, {
              saves: [{ studentId: v.pupil, mark: 1, version: null }],
            }),
          );
        },
      );
    });
  });

  // Task 10.8: the journal and the plan as one (`09`, In the journal; `edge/journal`, "A lesson is
  // held with no plan item"; plan review of pull request #304).
  describe('works added in the journal go into the plan (task 10.8)', () => {
    const planOf = (s: Scene) =>
      t.database.migrator
        .selectFrom('lesson_plan_journals')
        .select('plan_id')
        .where('journal_id', '=', s.journal)
        .where('quarter_id', '=', s.q1)
        .executeTakeFirstOrThrow();

    const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 0x20)]);

    const addAt = (calls: Calls, lessonId: string, kind: 'classwork' | 'homework', title: string) =>
      calls.post(`/api/journal/lessons/${lessonId}/works`, { kind, title });

    const added = async (
      calls: Calls,
      lessonId: string,
      kind: 'classwork' | 'homework',
      title: string,
    ) => workAddedSchema.parse(ok(await addAt(calls, lessonId, kind, title)));

    const planWork = (id: string) =>
      t.database.migrator
        .selectFrom('lesson_plan_works')
        .select(['id', 'item_id', 'kind', 'title', 'added_in_journal_at', 'added_in_journal_by'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow();

    /** The owner's save of the item's topic through the plan's route, on the item as stored. */
    const writeTopic = async (calls: Calls, itemId: string, topic: string) => {
      const works = await t.database.migrator
        .selectFrom('lesson_plan_works')
        .select(['id', 'kind', 'title', 'description'])
        .where('item_id', '=', itemId)
        .orderBy('kind')
        .orderBy('position')
        .execute();
      const list = (kind: string) =>
        works
          .filter((one) => one.kind === kind)
          .map((one) => ({ id: one.id, title: one.title, description: one.description }));
      const base = {
        topic: '',
        objectives: '',
        links: [],
        classworks: list('classwork'),
        homeworks: list('homework'),
      };
      return calls.put(`/api/plans/items/${itemId}`, { base, values: { ...base, topic } });
    };

    it('writes the work into the lesson’s plan item, creating the plan and the item with no topic, marked as added in the journal; a second add uses the same item', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      // The quarter's plan record is removed: "with the plan, when there is none".
      await t.database.migrator.transaction().execute(async (transaction) => {
        const link = await transaction
          .selectFrom('lesson_plan_journals')
          .select('plan_id')
          .where('journal_id', '=', s.journal)
          .where('quarter_id', '=', s.q1)
          .executeTakeFirstOrThrow();
        await transaction
          .deleteFrom('lesson_plan_follow_marks')
          .where('journal_id', '=', s.journal)
          .execute();
        // The plan's laying of its rows (7.1b) goes with it.
        for (const table of ['lesson_plan_rows', 'lesson_plan_absorbed'] as const) {
          await transaction.deleteFrom(table).where('plan_id', '=', link.plan_id).execute();
        }
        await transaction
          .deleteFrom('lesson_plan_journals')
          .where('plan_id', '=', link.plan_id)
          .execute();
        await transaction.deleteFrom('lesson_plans').where('id', '=', link.plan_id).execute();
      });
      const [classwork, homework] = await as(owner, s.branch, teacherIn(s), async (calls) => [
        await added(calls, s.second, 'classwork', 'Dictation'),
        await added(calls, s.second, 'homework', 'Exercises 4 to 9'),
      ]);
      if (classwork === undefined || homework === undefined) throw new Error('Two works added.');
      expect(homework.itemId).toBe(classwork.itemId);
      const item = await t.database.migrator
        .selectFrom('lesson_plan_items')
        .innerJoin(
          'lesson_plan_journals',
          'lesson_plan_journals.plan_id',
          'lesson_plan_items.plan_id',
        )
        .innerJoin('lesson_plan_places', 'lesson_plan_places.item_id', 'lesson_plan_items.id')
        .select([
          'lesson_plan_items.topic',
          'lesson_plan_journals.journal_id',
          'lesson_plan_journals.quarter_id',
          'lesson_plan_places.position',
        ])
        .where('lesson_plan_items.id', '=', classwork.itemId)
        .executeTakeFirstOrThrow();
      expect(item).toEqual({
        topic: '',
        journal_id: s.journal,
        quarter_id: s.q1,
        position: await rowOf(s, s.second),
      });
      const work = await planWork(classwork.planWorkId);
      expect(work).toMatchObject({ kind: 'classwork', title: 'Dictation' });
      expect(work.added_in_journal_at).not.toBeNull();
      expect(work.added_in_journal_by).toBe(owner.account.id);
      // The plan's history: the plan made, then one line per work, the first creating the item.
      const lines = await t.database.migrator
        .selectFrom('audit_log')
        .select(['action', 'new_value', 'details'])
        .where('record_type', '=', 'lesson_plan')
        .where('record_id', '=', (await planOf(s)).plan_id)
        .orderBy('id')
        .execute();
      expect(lines.map((line) => line.action)).toEqual([
        'plan.create',
        'plan.work_journal_add',
        'plan.work_journal_add',
      ]);
      expect(lines[1]?.details).toEqual({ createdPlan: true, createdItem: true });
      expect(lines[2]?.details).toEqual({ createdPlan: false, createdItem: false });
      expect(lines[2]?.new_value).toMatchObject({ kind: 'homework', title: 'Exercises 4 to 9' });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        // The plan's editor shows them like any work, marked, with the row still without a topic.
        const plan = planSchema.parse(
          ok(await calls.get(`/api/plans/journals/${s.journal}?quarterId=${s.q1}`)),
        );
        const row = plan.rows.find((one) => one.lessonId === s.second);
        expect(row?.item?.topic).toBe('');
        expect(row?.item?.classworks.map((one) => one.title)).toEqual(['Dictation']);
        expect(row?.item?.homeworks.map((one) => one.title)).toEqual(['Exercises 4 to 9']);
        expect(row?.item?.addedInJournal.sort()).toEqual(
          [classwork.planWorkId, homework.planWorkId].sort(),
        );
        // The journal still says "No plan" and the topic is shown as none.
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.second)).toMatchObject({ planItem: false, topic: null });
        // Task 11.24: the homework is a planned column of its own lesson, not of the next.
        expect(
          lessonIn(grid, s.second)
            .works.filter((one) => one.kind === 'homework')
            .map((one) => [one.planWorkId, one.unplanned]),
        ).toEqual([[homework.planWorkId, false]]);
        expect(lessonIn(grid, s.third).works).toEqual([]);
      });
    });

    // Review correction 1: the parallel classes show a row the add made with no topic.
    it('shows no topic for the reached row of the parallel classes when the add made its item', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        await added(calls, s.third, 'classwork', 'Dictation');
      });
      const head = await account();
      const headIn = [
        { role: 'head_teacher' as const, branchId: s.branch, subjectIds: [s.subject] },
      ];
      await as(head, s.branch, headIn, async (calls) => {
        const grade = (
          await t.database.migrator
            .selectFrom('classes')
            .select('grade')
            .where('id', '=', s.classId)
            .executeTakeFirstOrThrow()
        ).grade;
        const parallel = planParallelSchema.parse(
          ok(
            await calls.get(
              `/api/plans/parallel?subjectId=${s.subject}&grade=${String(grade)}&quarterId=${s.q1}`,
            ),
          ),
        );
        const unit = parallel.units.find((one) => one.journalId === s.journal);
        expect(unit?.reached).toMatchObject({ number: await rowOf(s, s.third), topic: null });
      });
    });

    it('counts a row with no topic as incomplete and exports such a plan', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const work = await as(owner, s.branch, teacherIn(s), async (calls) =>
        added(calls, s.second, 'classwork', 'Dictation'),
      );
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const plan = planSchema.parse(
          ok(await calls.get(`/api/plans/journals/${s.journal}?quarterId=${s.q1}`)),
        );
        expect(plan.rows.find((one) => one.item?.id === work.itemId)).toBeDefined();
        // Review correction 1: the row the add made has no topic, so it counts as empty.
        const list = planListSchema.parse(ok(await calls.get('/api/plans')));
        const quarter = list.plans
          .find((one) => one.journalId === s.journal)
          ?.quarters.find((one) => one?.quarterId === s.q1);
        expect(quarter?.state).not.toBe('complete');
        expect(quarter?.empty).toBe(quarter?.rows);
        // The export of such a plan is answered (the PDF needs a browser; the workbook does not).
        const file = await calls.post(`/api/plans/journals/${s.journal}/export`, {
          quarterId: s.q1,
          format: 'xlsx',
        });
        expect(file.status).toBe(200);
      });
    });

    // The owner, 20 November 2026: the journal adds, renames and removes the works of an item
    // with a topic too (task 10.8 refused them once the owner wrote the topic).
    it('adds, renames and removes in the journal also after the owner wrote the topic', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await openPlanWindows(t.database.migrator, s.branch, s.year);
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = await added(calls, s.second, 'classwork', 'Dictation');
        // Renamed in the journal while the item has no topic, on the title read.
        const stale = await calls.put(
          `/api/journal/lessons/${s.second}/plan-works/${work.planWorkId}/title`,
          { title: 'Quiz', baseTitle: 'Spelling' },
        );
        expect(codeOf(stale)).toBe('work_stale');
        ok(
          await calls.put(`/api/journal/lessons/${s.second}/plan-works/${work.planWorkId}/title`, {
            title: 'Quiz',
            baseTitle: 'Dictation',
          }),
        );
        expect((await planWork(work.planWorkId)).title).toBe('Quiz');
        ok(await writeTopic(calls, work.itemId, 'Fractions'));
        ok(await addAt(calls, s.second, 'classwork', 'Essay'));
        ok(
          await calls.put(`/api/journal/lessons/${s.second}/plan-works/${work.planWorkId}/title`, {
            title: 'Spelling',
            baseTitle: 'Quiz',
          }),
        );
        expect((await planWork(work.planWorkId)).title).toBe('Spelling');
        ok(await calls.del(`/api/journal/lessons/${s.second}/plan-works/${work.planWorkId}`), 204);
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.second)).toMatchObject({ planItem: true, topic: 'Fractions' });
        expect(lessonIn(grid, s.second).works.map((one) => one.title)).toEqual(['Essay']);
      });
      // The rename is a line of the plan's history too.
      const plan = await planOf(s);
      const edits = await t.database.migrator
        .selectFrom('audit_log')
        .select(['old_value', 'new_value', 'details'])
        .where('record_type', '=', 'lesson_plan')
        .where('record_id', '=', plan.plan_id)
        .where('action', '=', 'plan.item_edit')
        .orderBy('id')
        .execute();
      expect(edits[0]).toMatchObject({
        old_value: { workTitle: { title: 'Dictation' } },
        new_value: { workTitle: { title: 'Quiz' } },
        details: { inJournal: true },
      });
    });

    // Plan review 3 and decision 16 (`09`, When something else changes: "The items of lessons
    // already held never move"): in a shared plan the new item goes to the other class after its
    // started rows (`placeNew`), so no item of a held lesson there moves and no separation is
    // needed.
    it('places the item an add makes in the other class of a shared plan after its started rows, moving no held item', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id }, true);
      const other = await journalOf(s.otherClass);
      const plan = (await planOf(s)).plan_id;
      await t.database.migrator
        .updateTable('lesson_plan_journals')
        .set({ plan_id: plan })
        .where('journal_id', '=', other)
        .where('quarter_id', '=', s.q1)
        .execute();
      const held = await itemAt(s, s.first, { classworks: ['Test'] });
      const otherRows = async () =>
        (
          await t.database.migrator
            .selectFrom('lessons')
            .select(['id', 'starts_at'])
            .where('class_id', '=', s.otherClass)
            .where('lesson_date', '>=', '2026-09-01')
            .where('lesson_date', '<=', '2026-10-31')
            .where('cancel_cause', 'is', null)
            .orderBy('starts_at')
            .execute()
        ).map((row) => row.starts_at);
      const rows = await otherRows();
      // On Monday 19 October after the first lesson: the other class's lesson of that day (slot
      // 3) has not started yet, so the new item lands on a row not started there.
      const AT = '2026-10-19T08:50:00+05:00';
      const started = rows.filter((at) => at.getTime() <= new Date(AT).getTime()).length;
      await t.database.migrator
        .insertInto('lesson_plan_places')
        .values({
          branch_id: s.branch,
          plan_id: plan,
          journal_id: other,
          item_id: held.itemId,
          position: 1,
        })
        .execute();
      const work = await as(
        owner,
        s.branch,
        teacherIn(s),
        async (calls) => added(calls, s.second, 'homework', 'Exercises'),
        AT,
      );
      const places = await t.database.migrator
        .selectFrom('lesson_plan_places')
        .select(['item_id', 'position'])
        .where('journal_id', '=', other)
        .execute();
      expect(places.find((one) => one.item_id === held.itemId)?.position).toBe(1);
      expect(places.find((one) => one.item_id === work.itemId)?.position).toBe(started + 1);
      // No separation: both classes keep the one plan.
      expect(await t.entries('plan.separated')).toEqual([]);
      // Review correction 1: where the other class stands, its next row's item has no topic yet
      // and shows none.
      await as(
        owner,
        s.branch,
        teacherIn(s),
        async (calls) => {
          const answer = planSchema.parse(
            ok(await calls.get(`/api/plans/journals/${s.journal}?quarterId=${s.q1}`)),
          );
          expect(answer.sharedWith[0]?.next).toMatchObject({ number: started + 1, topic: null });
        },
        AT,
      );
    });

    // Review correction 2 (`09`, Master plans: "Teachers may start from the master, from a copy,
    // or from an empty plan"): an item the add made sits on a held row and blocks no copy.
    it('lets the owner still start from a copy after an add made the plan, keeping the added item at its held row', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await openPlanWindows(t.database.migrator, s.branch, s.year);
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = await added(calls, s.second, 'classwork', 'Dictation');
        // The source: the second quarter's plan of the same journal, with one item.
        const firstOfQ2 = await t.database.migrator
          .selectFrom('lessons')
          .select('id')
          .where('class_id', '=', s.classId)
          .where('lesson_date', '>=', '2026-11-09')
          .where('cancel_cause', 'is', null)
          .orderBy('starts_at')
          .executeTakeFirstOrThrow();
        ok(
          await calls.post(`/api/plans/journals/${s.journal}/items`, {
            quarterId: s.q2,
            position: 1,
            lessonId: firstOfQ2.id,
            values: {
              topic: 'Decimals',
              objectives: '',
              links: [],
              classworks: [],
              homeworks: [],
            },
          }),
          201,
        );
        const copied = planSchema.parse(
          ok(
            await calls.post(`/api/plans/journals/${s.journal}/copy`, {
              quarterId: s.q1,
              source: { journalId: s.journal, quarterId: s.q2 },
              part: 'all',
            }),
          ),
        );
        const row = copied.rows.find((one) => one.lessonId === s.second);
        expect(row?.item?.id).toBe(work.itemId);
        expect(row?.item?.classworks.map((one) => one.title)).toEqual(['Dictation']);
      });
    });

    // Code review 1 (`.claude/rules/journal.md`: "a test sends the action through the lesson
    // that shows it"). Task 11.24: a homework added in the journal is a column of the lesson that
    // gave it only, so it is renamed and removed there; the lesson before and the lesson after are
    // refused.
    it('renames and removes a homework added in the journal at its own lesson, and refuses a lesson that does not show it', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = await added(calls, s.second, 'homework', 'Exercises');
        const elsewhere = await calls.put(
          `/api/journal/lessons/${s.first}/plan-works/${work.planWorkId}/title`,
          { title: 'Reading', baseTitle: 'Exercises' },
        );
        expect(codeOf(elsewhere)).toBe('work_not_in_lesson');
        expect(
          codeOf(await calls.del(`/api/journal/lessons/${s.first}/plan-works/${work.planWorkId}`)),
        ).toBe('work_not_in_lesson');
        const after = await calls.put(
          `/api/journal/lessons/${s.third}/plan-works/${work.planWorkId}/title`,
          { title: 'Reading', baseTitle: 'Exercises' },
        );
        expect(codeOf(after)).toBe('work_not_in_lesson');
        expect(
          codeOf(await calls.del(`/api/journal/lessons/${s.third}/plan-works/${work.planWorkId}`)),
        ).toBe('work_not_in_lesson');
        ok(
          await calls.put(`/api/journal/lessons/${s.second}/plan-works/${work.planWorkId}/title`, {
            title: 'Reading',
            baseTitle: 'Exercises',
          }),
        );
        expect((await planWork(work.planWorkId)).title).toBe('Reading');
        ok(await calls.del(`/api/journal/lessons/${s.second}/plan-works/${work.planWorkId}`), 204);
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.second).works).toEqual([]);
      });
      expect((await t.entries('journal.work_rename', s.second)).length).toBe(1);
      expect((await t.entries('journal.work_delete', s.second)).length).toBe(1);
      expect((await t.entries('journal.work_rename', s.third)).length).toBe(0);
    });

    it('lets the substitute add a work into the plan, and not change the item', async () => {
      const owner = await account();
      const substitute = await account();
      const s = await scene({ teacher: owner.account.id, spare: substitute.account.id });
      await openPlanWindows(t.database.migrator, s.branch, s.year);
      await t.database.migrator
        .updateTable('lessons')
        .set({ teacher_id: s.spareTeacher.staffId })
        .where('id', '=', s.second)
        .execute();
      await as(substitute, s.branch, teacherIn(s), async (calls) => {
        const work = await added(calls, s.second, 'homework', 'Exercises');
        expect((await planWork(work.planWorkId)).added_in_journal_by).toBe(substitute.account.id);
        expect(codeOf(await writeTopic(calls, work.itemId, 'Fractions'))).toBe('plan_scope');
      });
    });

    it('counts the works added by hand before toward the limit of 10, and never lets the new work take one over', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await openPlanWindows(t.database.migrator, s.branch, s.year);
      for (let index = 0; index < 10; index += 1) {
        await byHand(s.branch, s.second, 'homework', `Old ${String(index + 1)}`);
      }
      const old = await byHand(s.branch, s.second, 'classwork', 'Old classwork');
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        expect(codeOf(await addAt(calls, s.second, 'homework', 'Exercises'))).toBe(
          'journal_works_limit',
        );
        const work = await added(calls, s.second, 'classwork', 'New classwork');
        let grid = await gridOf(calls, s);
        // Task 11.24: the ten old homeworks are columns of this lesson too; the classworks:
        expect(
          lessonIn(grid, s.second)
            .works.filter((one) => one.kind === 'classwork')
            .map((one) => [one.title, one.unplanned, one.id]),
        ).toEqual([
          ['New classwork', false, null],
          ['Old classwork', true, old.id],
        ]);
        // The owner's item save adds a planned classwork: it, not the journal's, takes the old one.
        const base = {
          topic: '',
          objectives: '',
          links: [],
          classworks: [{ id: work.planWorkId, title: 'New classwork', description: '' }],
          homeworks: [],
        };
        ok(
          await calls.put(`/api/plans/items/${work.itemId}`, {
            base,
            values: {
              ...base,
              topic: 'Fractions',
              classworks: [...base.classworks, { title: 'Planned', description: '' }],
            },
          }),
        );
        grid = await gridOf(calls, s);
        // Task 11.24: the ten old homeworks are columns of this lesson too; the classworks:
        expect(
          lessonIn(grid, s.second)
            .works.filter((one) => one.kind === 'classwork')
            .map((one) => [one.title, one.unplanned, one.id]),
        ).toEqual([
          ['New classwork', false, null],
          ['Planned', false, old.id],
        ]);
      });
    });

    // Code review of the task (spec 7, permission 1): a file the owner gave the work through the
    // plan and a "not given" mark are data; the journal's remove refuses them.
    // The owner, 20 November 2026: the work's files go with it (removed, named in the entry); a
    // "not given" mark still keeps it.
    it('refuses to remove a work that holds a "not given" mark, removes it with its file once the mark is gone, and keeps the empty item for the next add', async () => {
      let fileId = '';
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await openPlanWindows(t.database.migrator, s.branch, s.year);
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const work = await added(calls, s.third, 'homework', 'Exercises');
        const file = planItemFileSchema.parse(
          ok(
            await calls.upload(
              `/api/plans/items/${work.itemId}/files?name=Sheet.pdf&workId=${work.planWorkId}`,
              'application/pdf',
              PDF,
            ),
          ),
        );
        expect(file.workId).toBe(work.planWorkId);
        fileId = file.id;
        const path = `/api/journal/lessons/${s.third}/plan-works/${work.planWorkId}`;
        const mark = await t.database.migrator
          .insertInto('journal_homework_not_given')
          .values({
            branch_id: s.branch,
            journal_id: s.journal,
            lesson_id: s.third,
            plan_work_id: work.planWorkId,
            changed_by: owner.account.id,
            changed_how: 'entry',
            set_at: new Date(MOMENT),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        expect(codeOf(await calls.del(path))).toBe('work_holds_data');
        await t.database.migrator
          .deleteFrom('journal_homework_not_given')
          .where('id', '=', mark.id)
          .execute();
        ok(await calls.del(path), 204);
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.third)).toMatchObject({ planItem: false, given: [] });
        // The empty item stays at the row: the next add and the card use it.
        const again = await added(calls, s.third, 'classwork', 'Dictation');
        expect(again.itemId).toBe(work.itemId);
        const card = lessonCardSchema.parse(
          ok(await calls.get(`/api/journal/lessons/${s.third}/card`)),
        );
        expect(card.plan.item?.id).toBe(work.itemId);
        expect(card.plan.edit).toBe('open');
      });
      const removal = await t.database.migrator
        .selectFrom('audit_log')
        .select('details')
        .where('action', '=', 'plan.item_edit')
        .where('record_id', '=', (await planOf(s)).plan_id)
        .executeTakeFirstOrThrow();
      expect(removal.details).toMatchObject({ inJournal: true, removedFiles: [fileId] });
      // The file's row stays, removed.
      const stored = await t.database.migrator
        .selectFrom('lesson_plan_files')
        .select('removed_at')
        .where('id', '=', fileId)
        .executeTakeFirstOrThrow();
      expect(stored.removed_at).not.toBeNull();
    });

    // Task 11.43 (the owner, 2 December 2026): Delete for a work made in the journal while no
    // student has a number, a "-" or a comment in it, with its total; never for a work of the plan,
    // which keeps "not held"; "not held" refused for a work made in the journal.
    describe('Delete and "not held" (task 11.43)', () => {
      const totalOf = async (calls: Calls, lessonId: string, planWorkId: string) =>
        workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${lessonId}/works/total`, {
              column: planned(planWorkId, lessonId),
              total: 10,
              version: null,
            }),
          ),
        );

      it('deletes a work added in the journal with its total, and names the total in the audit entry', async () => {
        const owner = await account();
        const s = await scene({ teacher: owner.account.id });
        await openPlanWindows(t.database.migrator, s.branch, s.year);
        const journalWork = await as(owner, s.branch, teacherIn(s), async (calls) => {
          const work = await added(calls, s.third, 'classwork', 'Quiz');
          const saved = await totalOf(calls, s.third, work.planWorkId);
          ok(await calls.del(`/api/journal/lessons/${s.third}/plan-works/${work.planWorkId}`), 204);
          const grid = await gridOf(calls, s);
          expect(lessonIn(grid, s.third)?.works).toEqual([]);
          return saved.id;
        });
        const entry = await t.database.migrator
          .selectFrom('audit_log')
          .select('old_value')
          .where('action', '=', 'journal.work_delete')
          .where('record_id', '=', s.third)
          .executeTakeFirstOrThrow();
        expect(entry.old_value).toMatchObject({
          journalWorks: [{ id: journalWork, total: 10, notHeld: false }],
        });
        const gone = await t.database.migrator
          .selectFrom('journal_works')
          .select('id')
          .where('id', '=', journalWork)
          .executeTakeFirst();
        expect(gone).toBeUndefined();
      });

      it('refuses to delete a work added in the journal while a student has a number, a "-" or a comment in it', async () => {
        const owner = await account();
        const s = await scene({ teacher: owner.account.id });
        await openPlanWindows(t.database.migrator, s.branch, s.year);
        await as(owner, s.branch, teacherIn(s), async (calls) => {
          const work = await added(calls, s.third, 'homework', 'Exercises');
          const saved = await totalOf(calls, s.third, work.planWorkId);
          const path = `/api/journal/lessons/${s.third}/plan-works/${work.planWorkId}`;
          const scores = `/api/journal/lessons/${s.third}/scores`;
          const number = scoresSavedSchema.parse(
            ok(
              await calls.post(scores, {
                saves: [
                  { studentId: s.ahmedov, column: { workId: saved.id }, score: 4, version: null },
                ],
              }),
            ),
          );
          expect(codeOf(await calls.del(path))).toBe('work_holds_data');
          const version = number.cells[0]?.version ?? 0;
          const dash = scoresSavedSchema.parse(
            ok(
              await calls.post(scores, {
                saves: [
                  {
                    studentId: s.ahmedov,
                    column: { workId: saved.id },
                    score: null,
                    notGraded: true,
                    version,
                  },
                ],
              }),
            ),
          );
          expect(codeOf(await calls.del(path))).toBe('work_holds_data');
          ok(
            await calls.post(scores, {
              saves: [
                {
                  studentId: s.ahmedov,
                  column: { workId: saved.id },
                  score: null,
                  version: dash.cells[0]?.version ?? 0,
                },
              ],
            }),
          );
          // A comment on a cell of the work is data too (`edge/00-definitions`, Data on a lesson).
          await t.database.migrator.transaction().execute(async (transaction) => {
            await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
            await transaction
              .insertInto('journal_comments')
              .values({
                branch_id: s.branch,
                student_id: s.boboyev,
                target: 'work',
                lesson_id: s.third,
                work_id: saved.id,
                body: 'Handed in late',
                visibility: 'staff',
                version: 1,
                changed_by: owner.account.id,
                changed_how: 'entry',
                changed_at: new Date(MOMENT),
              })
              .execute();
          });
          expect(codeOf(await calls.del(path))).toBe('work_holds_data');
        });
      });

      // The permission review of the code of task 11.43: a row of another journal of a shared plan
      // goes only while empty; its total is that journal's, past the reader's scope on this lesson.
      it('refuses to delete a work added in the journal while its row in another class holds a total, changing nothing', async () => {
        const owner = await account();
        const s = await scene({ teacher: owner.account.id }, true);
        await openPlanWindows(t.database.migrator, s.branch, s.year);
        const otherLesson = (
          await t.database.migrator
            .selectFrom('lessons')
            .select('id')
            .where('class_id', '=', s.otherClass)
            .where('lesson_date', '<=', '2026-10-26')
            .orderBy('starts_at', 'desc')
            .executeTakeFirstOrThrow()
        ).id;
        await as(owner, s.branch, teacherIn(s), async (calls) => {
          const work = await added(calls, s.third, 'classwork', 'Quiz');
          await t.database.migrator
            .insertInto('journal_works')
            .values({
              branch_id: s.branch,
              lesson_id: otherLesson,
              source_lesson_id: otherLesson,
              kind: 'classwork',
              position: 1,
              plan_work_id: work.planWorkId,
              total: 10,
            })
            .execute();
          const rows = () =>
            t.database.migrator
              .selectFrom('journal_works')
              .select(['id', 'lesson_id', 'total'])
              .where('plan_work_id', '=', work.planWorkId)
              .orderBy('id')
              .execute();
          const before = await rows();
          const refused = await calls.del(
            `/api/journal/lessons/${s.third}/plan-works/${work.planWorkId}`,
          );
          expect(codeOf(refused)).toBe('work_holds_data');
          expect(await rows()).toEqual(before);
          expect(await t.entries('journal.work_delete', s.third)).toEqual([]);
        });
      });

      it('refuses the delete of a work added in the journal through a lesson that does not show it', async () => {
        const owner = await account();
        const s = await scene({ teacher: owner.account.id });
        await openPlanWindows(t.database.migrator, s.branch, s.year);
        await as(owner, s.branch, teacherIn(s), async (calls) => {
          const work = await added(calls, s.third, 'classwork', 'Quiz');
          await totalOf(calls, s.third, work.planWorkId);
          const elsewhere = await calls.del(
            `/api/journal/lessons/${s.second}/plan-works/${work.planWorkId}`,
          );
          expect(codeOf(elsewhere)).toBe('work_not_in_lesson');
        });
      });

      it('refuses to delete a work of the plan, which is marked "not held" instead', async () => {
        const owner = await account();
        const s = await scene({ teacher: owner.account.id });
        const item = await itemAt(s, s.first, { classworks: ['Test'] });
        const planWorkId = item.classworks[0] ?? '';
        await as(owner, s.branch, teacherIn(s), async (calls) => {
          const saved = await totalOf(calls, s.first, planWorkId);
          const removed = await calls.del(
            `/api/journal/lessons/${s.first}/plan-works/${planWorkId}`,
          );
          expect(removed.status).toBe(409);
          expect(codeOf(removed)).toBe('work_planned_delete');
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/not-held`, {
              column: { workId: saved.id },
              notHeld: true,
              version: saved.version,
              confirm: true,
            }),
          );
        });
      });

      it('refuses "not held" for a work added in the journal and for one added by hand, and takes back an old mark', async () => {
        const owner = await account();
        const s = await scene({ teacher: owner.account.id });
        await openPlanWindows(t.database.migrator, s.branch, s.year);
        const byHand = await workWithTotal(t.database.migrator, {
          branchId: s.branch,
          lessonId: s.second,
          total: 10,
        });
        await as(owner, s.branch, teacherIn(s), async (calls) => {
          const work = await added(calls, s.third, 'classwork', 'Quiz');
          const saved = await totalOf(calls, s.third, work.planWorkId);
          const refused = await calls.put(`/api/journal/lessons/${s.third}/works/not-held`, {
            column: { workId: saved.id },
            notHeld: true,
            version: saved.version,
            confirm: true,
          });
          expect(refused.status).toBe(409);
          expect(codeOf(refused)).toBe('work_added_in_journal');
          const versionOf = async (id: string) =>
            (
              await t.database.migrator
                .selectFrom('journal_works')
                .select('version')
                .where('id', '=', id)
                .executeTakeFirstOrThrow()
            ).version;
          const hand = await calls.put(`/api/journal/lessons/${s.second}/works/not-held`, {
            column: { workId: byHand },
            notHeld: true,
            version: await versionOf(byHand),
            confirm: true,
          });
          expect(codeOf(hand)).toBe('work_added_in_journal');
          // A mark stored before 2 December 2026 is taken back.
          await notHeldBefore(t.database.migrator, {
            workId: byHand,
            by: owner.account.id,
            at: MOMENT,
          });
          ok(
            await calls.put(`/api/journal/lessons/${s.second}/works/not-held`, {
              column: { workId: byHand },
              notHeld: false,
              version: await versionOf(byHand),
              confirm: true,
            }),
          );
          // A work added by hand is deleted with its total while empty.
          ok(await calls.del(`/api/journal/lessons/${s.second}/works/${byHand}`), 204);
        });
      });

      it("marks the rest not graded: an absent student's homework, never their classwork", async () => {
        const owner = await account();
        const s = await scene({ teacher: owner.account.id });
        const item = await itemAt(s, s.first, { classworks: ['Test'], homeworks: ['Exercise'] });
        await as(owner, s.branch, teacherIn(s), async (calls) => {
          const classwork = await totalOf(calls, s.first, item.classworks[0] ?? '');
          const homework = await totalOf(calls, s.first, item.homeworks[0] ?? '');
          ok(
            await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
              saves: [
                { studentId: s.ahmedov, mark: 1, version: null },
                { studentId: s.boboyev, mark: 0, version: null },
              ],
            }),
          );
          const grid = async () => {
            const read = await gridOf(calls, s);
            const at = read.lessons.findIndex((one) => one.id === s.first);
            return { read, at };
          };
          const before = await grid();
          // An absent student's empty homework keeps the lesson in progress.
          expect(lessonIn(before.read, s.first)?.status).toBe('in_progress');
          ok(await calls.post(`/api/journal/lessons/${s.first}/not-graded`, {}));
          const after = await grid();
          const worksOf = (id: string) =>
            after.read.students
              .find((one) => one.id === id)
              ?.cells[after.at]?.works.map((one) => one.notGraded);
          expect(worksOf(s.ahmedov)).toEqual([true, true]);
          expect(worksOf(s.boboyev)).toEqual([false, true]);
          expect(lessonIn(after.read, s.first)?.status).toBe('complete');
          expect([classwork.kind, homework.kind]).toEqual(['classwork', 'homework']);
        });
      });

      it('takes the clearing of a classwork number stored on an absent student before 2 December 2026', async () => {
        const owner = await account();
        const s = await scene({ teacher: owner.account.id });
        const item = await itemAt(s, s.first, { classworks: ['Test'] });
        await as(owner, s.branch, teacherIn(s), async (calls) => {
          const classwork = await totalOf(calls, s.first, item.classworks[0] ?? '');
          ok(
            await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
              saves: [{ studentId: s.ahmedov, mark: 0, version: null }],
            }),
          );
          // The pair as stored before 0208: the guard is switched off for the fixture only.
          await t.database.migrator.transaction().execute(async (transaction) => {
            await sql`alter table journal_cells disable trigger journal_cells_classwork_absent_insert`.execute(
              transaction,
            );
            await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
            await transaction
              .insertInto('journal_cells')
              .values({
                branch_id: s.branch,
                lesson_id: s.first,
                student_id: s.ahmedov,
                work_id: classwork.id,
                score: 6,
                version: 1,
                changed_by: owner.account.id,
                changed_how: 'entry',
                changed_at: new Date(MOMENT),
              })
              .execute();
            await sql`alter table journal_cells enable trigger journal_cells_classwork_absent_insert`.execute(
              transaction,
            );
          });
          const read = await gridOf(calls, s);
          const at = read.lessons.findIndex((one) => one.id === s.first);
          const cell = read.students.find((one) => one.id === s.ahmedov)?.cells[at]?.works[0];
          expect(cell).toMatchObject({ score: 6, onAbsent: true });
          const scores = `/api/journal/lessons/${s.first}/scores`;
          const again = await calls.post(scores, {
            saves: [
              {
                studentId: s.ahmedov,
                column: { workId: classwork.id },
                score: 7,
                version: cell?.version ?? 0,
              },
            ],
          });
          expect(codeOf(again)).toBe('classwork_on_absent');
          ok(
            await calls.post(scores, {
              saves: [
                {
                  studentId: s.ahmedov,
                  column: { workId: classwork.id },
                  score: null,
                  version: cell?.version ?? 0,
                },
              ],
            }),
          );
        });
      });
    });

    // The owner, 20 November 2026: an add after the topic is taken, so the add waits and is taken.
    it('makes an add wait for the owner’s save of the topic and then takes it (and the other order)', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await openPlanWindows(t.database.migrator, s.branch, s.year);
      const work = await as(owner, s.branch, teacherIn(s), async (calls) =>
        added(calls, s.second, 'classwork', 'Dictation'),
      );
      // The held side does what the owner's save does: the item locked, then its topic written.
      const hold = async (write: (transaction: Transaction) => Promise<void>) => {
        let release: () => void = () => undefined;
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        let ready: () => void = () => undefined;
        const isReady = new Promise<void>((resolve) => {
          ready = resolve;
        });
        let pid = 0;
        const held = t.database.migrator
          .transaction()
          .execute(async (transaction) => {
            pid =
              (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction))
                .rows[0]?.pid ?? 0;
            await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
            await transaction
              .selectFrom('lesson_plan_items')
              .select('id')
              .where('id', '=', work.itemId)
              .forNoKeyUpdate()
              .execute();
            await write(transaction);
            ready();
            await released;
          })
          .catch((error: unknown) => error);
        await isReady;
        return { held, release, pid };
      };
      // The request waits on the held transaction itself (`.claude/rules/api.md`: asserted
      // with `pg_blocking_pids`; code review 6).
      const waitForLock = async (heldPid: number) => {
        for (let attempt = 0; attempt < 100; attempt += 1) {
          const waiting = await sql<{ waiting: number }>`
            select count(*)::int as waiting from pg_stat_activity a
            where a.datname = current_database()
              and ${heldPid}::int = any(pg_blocking_pids(a.pid))
          `.execute(t.database.migrator);
          if ((waiting.rows[0]?.waiting ?? 0) >= 1) return;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw new Error('Nothing waited.');
      };
      const first = await hold(async (transaction) => {
        await transaction
          .updateTable('lesson_plan_items')
          .set({ topic: 'Fractions' })
          .where('id', '=', work.itemId)
          .execute();
      });
      await as(owner, s.branch, [], async (calls) => {
        const started = new Promise<Response>((resolve, reject) => {
          addAt(calls, s.second, 'classwork', 'Essay').then(resolve, reject);
        });
        await waitForLock(first.pid);
        first.release();
        expect(await first.held).toBeUndefined();
        ok(await started);
      });
      // The other order: an add held at the item (its work written), then the owner's save.
      await t.database.migrator
        .updateTable('lesson_plan_items')
        .set({ topic: '' })
        .where('id', '=', work.itemId)
        .execute();
      const second = await hold(async (transaction) => {
        await transaction
          .insertInto('lesson_plan_works')
          .values({
            branch_id: s.branch,
            item_id: work.itemId,
            kind: 'homework',
            position: 1,
            title: 'Exercises',
            description: '',
            added_in_journal_at: new Date(MOMENT),
            added_in_journal_by: owner.account.id,
          })
          .execute();
      });
      await as(owner, s.branch, [], async (calls) => {
        const started = new Promise<Response>((resolve, reject) => {
          writeTopic(calls, work.itemId, 'Fractions').then(resolve, reject);
        });
        await waitForLock(second.pid);
        second.release();
        expect(await second.held).toBeUndefined();
        // The save read its base before the add committed: the works it did not name are kept.
        ok(await started);
      });
      const works = await t.database.migrator
        .selectFrom('lesson_plan_works')
        .select('title')
        .where('item_id', '=', work.itemId)
        .orderBy('title')
        .execute();
      expect(works.map((one) => one.title)).toEqual(['Dictation', 'Essay', 'Exercises']);
    });
  });

  describe('at the same moment', () => {
    it('makes an add by hand wait for another add of the lesson, and refuses it past the tenth', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        for (let index = 0; index < 9; index += 1) {
          ok(
            await calls.post(`/api/journal/lessons/${s.second}/works`, {
              kind: 'classwork',
              title: 'Dictation',
            }),
          );
        }
      });
      // The held side writes what the route writes: the lock of the limit, then the tenth work.
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let ready: () => void = () => undefined;
      const isReady = new Promise<void>((resolve) => {
        ready = resolve;
      });
      const held = t.database.migrator
        .transaction()
        .execute(async (transaction) => {
          await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
          await sql`select pg_advisory_xact_lock(hashtextextended(${`journal_works_limit:${s.second}`}, 0))`.execute(
            transaction,
          );
          await transaction
            .insertInto('journal_works')
            .values({
              branch_id: s.branch,
              lesson_id: s.second,
              source_lesson_id: s.second,
              kind: 'classwork',
              position: 10,
            })
            .execute();
          ready();
          await released;
        })
        .catch((error: unknown) => error);
      await isReady;
      await as(owner, s.branch, [], async (calls) => {
        const started = new Promise<Response>((resolve, reject) => {
          calls
            .post(`/api/journal/lessons/${s.second}/works`, {
              kind: 'classwork',
              title: 'Dictation',
            })
            .then(resolve, reject);
        });
        for (let attempt = 0; attempt < 100; attempt += 1) {
          const waiting = await sql<{ waiting: number }>`
            select count(*)::int as waiting from pg_locks l
            join pg_stat_activity a on a.pid = l.pid
            where a.datname = current_database() and not l.granted and l.locktype = 'advisory'
          `.execute(t.database.migrator);
          if ((waiting.rows[0]?.waiting ?? 0) >= 1) break;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        release();
        expect(await held).toBeUndefined();
        expect(codeOf(await started)).toBe('journal_works_limit');
      });
    });
  });

  describe('the separation of a shared plan (decision 17)', () => {
    it('keeps the column, the total and the numbers of the separated journal', async () => {
      const owner = await account();
      const s = await publishedScene(t, load, {
        graded: true,
        shared: true,
        accounts: { teacher: owner.account.id },
      });
      await openPlanWindows(t.database.migrator, s.branch, s.year);
      const journal = await journalOf(s.classId);
      const other = await journalOf(s.otherClass);
      const q1 = (
        await t.database.migrator
          .selectFrom('quarters')
          .select('id')
          .where('academic_year_id', '=', s.year)
          .where('number', '=', 1)
          .executeTakeFirstOrThrow()
      ).id;
      const pupil = await student(s.branch, s.otherClass, 'Ergashev');
      const otherLesson = (
        await t.database.migrator
          .selectFrom('lessons')
          .select('id')
          .where('class_id', '=', s.otherClass)
          .where('lesson_date', '=', '2026-10-12')
          .executeTakeFirstOrThrow()
      ).id;
      await as(owner, s.branch, [{ role: 'teacher', branchId: s.branch }], async (calls) => {
        ok(
          await calls.post(`/api/plans/journals/${journal}/share`, {
            quarterId: q1,
            journalId: other,
          }),
        );
        const created = planItemSchema.parse(
          ok(
            // Written at the separated journal's own first row (the other journal lays it after its started rows).
            await calls.post(`/api/plans/journals/${other}/items`, {
              quarterId: q1,
              position: 1,
              lessonId: otherLesson,
              values: {
                topic: 'Fractions',
                objectives: '',
                links: [],
                classworks: [{ title: 'Test', description: '' }],
                homeworks: [],
              },
            }),
            201,
          ),
        );
        const planWork = created.classworks[0]?.id ?? '';
        const work = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${otherLesson}/works/total`, {
              column: { planWorkId: planWork, sourceLessonId: otherLesson },
              total: 20,
              version: null,
            }),
          ),
        );
        ok(
          await calls.post(`/api/journal/lessons/${otherLesson}/scores`, {
            saves: [{ studentId: pupil, column: { workId: work.id }, score: 15, version: null }],
          }),
        );
        ok(await calls.post(`/api/plans/journals/${other}/separate`, { quarterId: q1 }));
        const grid = journalGridSchema.parse(ok(await calls.get(`/api/journal/journals/${other}`)));
        const lesson = lessonIn(grid, otherLesson);
        expect(lesson.works.map((one) => [one.id, one.title, one.total])).toEqual([
          [work.id, 'Test', 20],
        ]);
        const at = grid.lessons.findIndex((one) => one.id === otherLesson);
        expect(grid.students.find((one) => one.id === pupil)?.cells[at]?.works[0]?.score).toBe(15);
        expect(lesson.works[0]?.planWorkId).not.toBe(planWork);
      });
      const row = await t.database.migrator
        .selectFrom('journal_works')
        .innerJoin('lesson_plan_works', 'lesson_plan_works.id', 'journal_works.plan_work_id')
        .innerJoin('lesson_plan_items', 'lesson_plan_items.id', 'lesson_plan_works.item_id')
        .innerJoin(
          'lesson_plan_journals',
          'lesson_plan_journals.plan_id',
          'lesson_plan_items.plan_id',
        )
        .select('lesson_plan_journals.journal_id')
        .where('journal_works.lesson_id', '=', otherLesson)
        .executeTakeFirstOrThrow();
      expect(row.journal_id).toBe(other);
    });
  });

  describe('the plan save', () => {
    it('lets a plan item take over the works added by hand in order, keeps the numbers under their titles after a reorder, and refuses removing a work with data', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await openPlanWindows(t.database.migrator, s.branch, s.year);
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const first = await byHand(s.branch, s.second, 'classwork', 'Dictation');
        const second = await byHand(s.branch, s.second, 'classwork', 'Dictation');
        for (const [work, score] of [
          [first, 4],
          [second, 9],
        ] as const) {
          const totalled = workSavedSchema.parse(
            ok(
              await calls.put(`/api/journal/lessons/${s.second}/works/total`, {
                column: { workId: work.id },
                total: 10,
                version: work.version,
              }),
            ),
          );
          ok(
            await calls.post(`/api/journal/lessons/${s.second}/scores`, {
              saves: [
                { studentId: s.ahmedov, column: { workId: totalled.id }, score, version: null },
              ],
            }),
          );
        }
        const created = planItemSchema.parse(
          ok(
            await calls.post(`/api/plans/journals/${s.journal}/items`, {
              quarterId: s.q1,
              position: await rowOf(s, s.second),
              lessonId: s.second,
              values: {
                topic: 'Fractions',
                objectives: '',
                links: [],
                classworks: [
                  { title: 'Dictation', description: '' },
                  { title: 'Quiz', description: '' },
                ],
                homeworks: [],
              },
            }),
            201,
          ),
        );
        const titled = async () => {
          const grid = await gridOf(calls, s);
          const at = grid.lessons.findIndex((one) => one.id === s.second);
          const ahmedov = grid.students.find((one) => one.id === s.ahmedov);
          return lessonIn(grid, s.second).works.map((one, index) => [
            one.title,
            one.unplanned,
            ahmedov?.cells[at]?.works[index]?.score,
          ]);
        };
        expect(await titled()).toEqual([
          ['Dictation', false, 4],
          ['Quiz', false, 9],
        ]);
        // A save that reorders the classworks keeps each number under its title.
        const reordered = planItemSchema.parse(
          ok(
            await calls.put(`/api/plans/items/${created.id}`, {
              base: {
                topic: created.topic,
                objectives: created.objectives,
                links: created.links,
                classworks: created.classworks,
                homeworks: created.homeworks,
              },
              values: {
                topic: created.topic,
                objectives: created.objectives,
                links: created.links,
                classworks: [...created.classworks].reverse(),
                homeworks: [],
              },
            }),
          ),
        );
        expect(reordered.classworks.map((one) => one.title)).toEqual(['Quiz', 'Dictation']);
        expect(await titled()).toEqual([
          ['Quiz', false, 9],
          ['Dictation', false, 4],
        ]);
        const removed = await calls.put(`/api/plans/items/${created.id}`, {
          base: {
            topic: reordered.topic,
            objectives: reordered.objectives,
            links: reordered.links,
            classworks: reordered.classworks,
            homeworks: reordered.homeworks,
          },
          values: {
            topic: reordered.topic,
            objectives: reordered.objectives,
            links: reordered.links,
            classworks: reordered.classworks.slice(0, 1),
            homeworks: [],
          },
        });
        expect(codeOf(removed)).toBe('plan_work_has_data');
      });
      expect((await t.entries('journal.work_takeover')).length).toBeGreaterThanOrEqual(1);
    });
  });

  // Task 10.6 (the owner's `/spec-change` of 5 November 2026): a work added by hand is named.
  describe('the title of a work added by hand', () => {
    it('refuses an add with no title, an empty or blank one and one of 101 characters, and keeps a title of 100 trimmed (task 11.43; was 60)', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const before = await rowsOf(s.branch);
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        for (const body of [
          { kind: 'classwork' },
          { kind: 'classwork', title: '' },
          { kind: 'homework', title: '  \t ' },
          { kind: 'classwork', title: 'x'.repeat(101) },
          { kind: 'classwork', title: '😀'.repeat(101) },
        ]) {
          const refused = await calls.post(`/api/journal/lessons/${s.second}/works`, body);
          expect(refused.status, JSON.stringify(body)).toBe(400);
        }
        expect(await rowsOf(s.branch)).toEqual(before);
        // Sixty characters, counted as PostgreSQL counts them: one emoji is one character.
        for (const title of ['x'.repeat(100), '😀'.repeat(100), 'Oʻqish va yozish']) {
          const added = workAddedSchema.parse(
            ok(
              await calls.post(`/api/journal/lessons/${s.second}/works`, {
                kind: 'classwork',
                title: `  ${title} `,
              }),
            ),
          );
          expect(added.title).toBe(title);
        }
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.second).works.map((one) => one.title)).toEqual([
          'x'.repeat(100),
          '😀'.repeat(100),
          'Oʻqish va yozish',
        ]);
      });
      const [entry] = await t.entries('journal.work_add', s.second);
      expect(entry?.new_value).toMatchObject({ title: 'x'.repeat(100) });
    });

    // Task 11.24: a homework given by hand is a column of the lesson that gave it, and of no other.
    it('shows the typed title as the column title, and a homework added by hand at its own lesson only', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const classwork = await byHand(s.branch, s.second, 'classwork', 'Dictation');
        const homework = await byHand(s.branch, s.second, 'homework', 'Exercises 4 to 9');
        const grid = await gridOf(calls, s);
        expect(
          lessonIn(grid, s.second).works.map((one) => [one.id, one.title, one.unplanned]),
        ).toEqual([
          [classwork.id, 'Dictation', true],
          [homework.id, 'Exercises 4 to 9', true],
        ]);
        expect(lessonIn(grid, s.second).given.map((one) => one.title)).toEqual([
          'Exercises 4 to 9',
        ]);
        expect(lessonIn(grid, s.third).works).toEqual([]);
      });
    });

    it('renames a work added by hand through the lesson that shows it, refuses a stale version and a planned work, and renames a work added before 10.6', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const item = await itemAt(s, s.first, { classworks: ['Test'] });
      // A work added by hand before 10.6: no title, shown as "CW 1".
      const old = await t.database.migrator
        .insertInto('journal_works')
        .values({
          branch_id: s.branch,
          lesson_id: s.third,
          source_lesson_id: s.third,
          kind: 'classwork',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const before = await gridOf(calls, s);
        expect(lessonIn(before, s.third).works.map((one) => [one.title, one.position])).toEqual([
          [null, 1],
        ]);
        const renamedOld = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.third}/works/${old.id}/title`, {
              title: ' Reading ',
              version: 1,
            }),
          ),
        );
        expect(renamedOld).toMatchObject({ title: 'Reading', version: 2 });
        // A stale version is refused with the stored work.
        const stale = await calls.put(`/api/journal/lessons/${s.third}/works/${old.id}/title`, {
          title: 'Writing',
          version: 1,
        });
        expect(codeOf(stale)).toBe('work_stale');
        // The same title writes nothing.
        expect(
          workSavedSchema.parse(
            ok(
              await calls.put(`/api/journal/lessons/${s.third}/works/${old.id}/title`, {
                title: 'Reading',
                version: 2,
              }),
            ),
          ).version,
        ).toBe(2);
        // Task 11.24: a homework given by hand is renamed at the lesson that gave it; the next
        // lesson does not show it.
        const given = await byHand(s.branch, s.second, 'homework', 'Exercises');
        expect(
          codeOf(
            await calls.put(`/api/journal/lessons/${s.third}/works/${given.id}/title`, {
              title: 'Exercises 4 to 9',
              version: given.version,
            }),
          ),
        ).toBe('work_not_in_lesson');
        ok(
          await calls.put(`/api/journal/lessons/${s.second}/works/${given.id}/title`, {
            title: 'Exercises 4 to 9',
            version: given.version,
          }),
        );
        // Permission review, should-fix 3: a work that is not a column of the lesson named is
        // refused there, nothing written.
        const elsewhere = await byHand(s.branch, s.second, 'classwork', 'Essay');
        const rows = await rowsOf(s.branch);
        const entries = await journalEntries();
        const notHere = await calls.put(
          `/api/journal/lessons/${s.first}/works/${elsewhere.id}/title`,
          { title: 'Quiz', version: elsewhere.version },
        );
        expect(codeOf(notHere)).toBe('work_not_in_lesson');
        expect(await rowsOf(s.branch)).toEqual(rows);
        expect(await journalEntries()).toBe(entries);
        // A planned work takes its title from the plan.
        const planned = workSavedSchema.parse(
          ok(
            await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
              column: { planWorkId: item.classworks[0] ?? '', sourceLessonId: s.first },
              total: 5,
              version: null,
            }),
          ),
        );
        const refused = await calls.put(
          `/api/journal/lessons/${s.first}/works/${planned.id}/title`,
          { title: 'Quiz', version: planned.version },
        );
        expect(codeOf(refused)).toBe('work_planned');
        // A body with no title, a blank one or one too long: 400.
        for (const body of [
          { version: 2 },
          { title: ' ', version: 2 },
          { title: 'x'.repeat(101), version: 2 },
        ]) {
          expect(
            (await calls.put(`/api/journal/lessons/${s.third}/works/${old.id}/title`, body)).status,
          ).toBe(400);
        }
        const grid = await gridOf(calls, s);
        expect(lessonIn(grid, s.third).works.map((one) => one.title)).toEqual(['Reading']);
        expect(
          lessonIn(grid, s.second)
            .works.filter((one) => one.kind === 'homework')
            .map((one) => one.title),
        ).toEqual(['Exercises 4 to 9']);
        expect(lessonIn(grid, s.second).given.map((one) => one.title)).toEqual([
          'Exercises 4 to 9',
        ]);
      });
      const lines = await t.database.migrator
        .selectFrom('journal_work_history')
        .select(['title_before', 'title_after', 'changed_how', 'changed_by'])
        .where('work_id', '=', old.id)
        .orderBy('version')
        .execute();
      expect(lines).toEqual([
        {
          title_before: null,
          title_after: 'Reading',
          changed_how: 'entry',
          changed_by: owner.account.id,
        },
      ]);
      const renames = await t.entries('journal.work_rename', s.third);
      expect(renames.map((one) => [one.old_value, one.new_value])).toEqual(
        expect.arrayContaining([
          [
            { workId: old.id, kind: 'classwork', title: null },
            { workId: old.id, kind: 'classwork', title: 'Reading', version: 2 },
          ],
        ]),
      );
      // Task 11.24: the homework given by hand was renamed at its own lesson, the 19th.
      expect(renames).toHaveLength(1);
      expect(await t.entries('journal.work_rename', s.second)).toHaveLength(1);
    });

    it('lets a plan item written later replace the typed titles in order, keeps them in history, and leaves a work without a match its own title', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await openPlanWindows(t.database.migrator, s.branch, s.year);
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const added: string[] = [];
        // Task 10.8: works added by hand before 7 November 2026.
        for (const title of ['Dictation', 'Quiz', 'Essay']) {
          added.push((await byHand(s.branch, s.second, 'classwork', title)).id);
        }
        ok(
          await calls.post(`/api/plans/journals/${s.journal}/items`, {
            quarterId: s.q1,
            position: await rowOf(s, s.second),
            lessonId: s.second,
            values: {
              topic: 'Fractions',
              objectives: '',
              links: [],
              classworks: [
                { title: 'Spelling', description: '' },
                { title: 'Reading aloud', description: '' },
              ],
              homeworks: [],
            },
          }),
          201,
        );
        const grid = await gridOf(calls, s);
        expect(
          lessonIn(grid, s.second).works.map((one) => [one.id, one.title, one.unplanned]),
        ).toEqual([
          [added[0], 'Spelling', false],
          [added[1], 'Reading aloud', false],
          [added[2], 'Essay', true],
        ]);
        // A work the plan took is renamed through the plan only.
        const refused = await calls.put(
          `/api/journal/lessons/${s.second}/works/${added[0] ?? ''}/title`,
          { title: 'Dictation', version: 2 },
        );
        expect(codeOf(refused)).toBe('work_planned');
      });
      const stored = await t.database.migrator
        .selectFrom('journal_works')
        .select(['id', 'title'])
        .where('source_lesson_id', '=', s.second)
        .where('kind', '=', 'classwork')
        .orderBy('position')
        .execute();
      expect(stored.map((one) => one.title)).toEqual([null, null, 'Essay']);
      const lines = await t.database.migrator
        .selectFrom('journal_work_history')
        .select(['title_before', 'title_after'])
        .where('lesson_id', '=', s.second)
        .where('changed_how', '=', 'takeover')
        .orderBy('title_before')
        .execute();
      expect(lines).toEqual([
        { title_before: 'Dictation', title_after: null },
        { title_before: 'Quiz', title_after: null },
      ]);
      const takeovers = (await t.entries('journal.work_takeover')).map((one) =>
        JSON.stringify(one.new_value),
      );
      expect(
        takeovers.some(
          (one) =>
            one.includes('"replacedTitle":"Dictation"') && one.includes('"replacedTitle":"Quiz"'),
        ),
      ).toBe(true);
    });
  });
});
