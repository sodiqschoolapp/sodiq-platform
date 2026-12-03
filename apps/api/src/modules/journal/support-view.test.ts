import { notHeldBefore } from '../../testing/cells-kit.js';
import { randomUUID } from 'node:crypto';
import {
  BRANCH_HEADER,
  REQUEST_KEY_HEADER,
  attendanceSavedSchema,
  journalGridSchema,
  journalSupportSchema,
  type JournalSupport,
  type SupportLine,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Transaction } from '../../database/transactions.js';
import { setEditDays } from '../../testing/branch-filter-sql.js';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { expectNotFound } from '../../testing/id-refusal-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit, moveStudentBranch } from '../../testing/members-kit.js';
import { publishedScene } from '../../testing/published-scene.js';
import { handWork } from '../../testing/hand-works.js';
import { ratingEntryAndNote } from '../../testing/rating-kit.js';
import { SaveRefusals } from './save-refusals.js';

/** Tuesday 27 October 2026, noon in Tashkent: the Mondays 12, 19 and 26 October are held. */
const MOMENT = '2026-10-27T12:00:00+05:00';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ?? `status ${response.status}`;

// All names are invented. Task 8.9, pull request #227: the refusals of saves and the support
// view of one student, journal and date (docs/spec/edge-cases/journal.md, "My grade
// disappeared": "History records who changed a value and how (teacher, late entry,
// correction, exemption, transfer, cancellation, 'not held', offline entry), and also what hid
// it. A support view for one student, journal and date shows every save, every refusal and
// every such event in order, with how the result was calculated").
describe('the support view', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let names = 0;

  const account = async () => {
    names += 1;
    return t.kit.completeSession('Gulnora', `Nazarova${'a'.repeat(names % 7)}`);
  };

  type Held = Parameters<DayTemplatesKit['kit']['giveRole']>[1];
  type Browser = { cookie: string; account: { id: string } };

  const give = async (browser: Browser, roles: readonly Omit<Held, 'validFrom'>[]) => {
    for (const held of roles) {
      await t.kit.giveRole(browser.account.id, {
        ...held,
        validFrom: new Date('2026-09-01T00:00:00+05:00'),
      });
    }
  };

  const at = async (browser: Browser, moment: string) => {
    t.clock.set(moment);
    await t.database.migrator
      .updateTable('sessions')
      .set({ created_at: new Date(moment), last_used_at: new Date(moment) })
      .where('account_id', '=', browser.account.id)
      .execute();
  };

  const post = (browser: Browser, branch: string, path: string, body: object) =>
    t.post(path, branch, body, browser.cookie).set(REQUEST_KEY_HEADER, randomUUID());

  const student = async (branch: string, classId: string, last: string): Promise<string> => {
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const id = await members.student(branch, { startsOn: '2026-09-01', grade: 7 });
    await t.database.migrator
      .updateTable('students')
      .set({ first_name: 'Ali', last_name: last })
      .where('id', '=', id)
      .execute();
    await members.member({ branch, classId, studentId: id, from: '2026-09-01' });
    return id;
  };

  /** Writes as the migrator with the moment the triggers read. */
  const atMoment = <T>(moment: string, work: (transaction: Transaction) => Promise<T>) =>
    t.database.migrator.transaction().execute(async (transaction) => {
      await sql`select set_config('app.now', ${moment}, true)`.execute(transaction);
      return work(transaction);
    });

  async function scene(teacher: string) {
    const s = await publishedScene(t, load, { graded: true, accounts: { teacher } });
    // The 12th locks at 23:59 on the 19th (07: "A teacher can change a lesson for 7 days").
    await setEditDays(t.database.migrator, s.branch, 7);
    const lessons = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('lesson_date', '<=', '2026-10-31')
        .orderBy('starts_at')
        .execute()
    ).map((row) => row.id);
    const [first, second, third] = lessons;
    if (first === undefined || second === undefined || third === undefined) {
      throw new Error('The scene has three lessons in October.');
    }
    const journal = (
      await t.database.migrator
        .selectFrom('journals')
        .select('id')
        .where('class_id', '=', s.classId)
        .executeTakeFirstOrThrow()
    ).id;
    return {
      ...s,
      journal,
      first,
      second,
      third,
      ahmedov: await student(s.branch, s.classId, 'Ahmedov'),
      boboyev: await student(s.branch, s.classId, 'Boboyev'),
    };
  }

  const refusalsOf = (studentId: string) =>
    t.database.migrator
      .selectFrom('journal_save_refusals')
      .selectAll()
      .where('student_id', '=', studentId)
      .orderBy('refused_at')
      .execute();

  const supportOf = async (
    browser: Browser,
    branch: string,
    query: { studentId: string; journalId: string; date: string },
  ): Promise<JournalSupport> => {
    const answer = await t.get(
      `/api/journal/support?studentId=${query.studentId}&journalId=${query.journalId}&date=${query.date}`,
      branch,
      browser.cookie,
    );
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    return journalSupportSchema.parse(answer.body);
  };

  const ofKind = <Kind extends SupportLine['kind']>(view: JournalSupport, kind: Kind) =>
    view.lines.filter((line): line is Extract<SupportLine, { kind: Kind }> => line.kind === kind);

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
  });

  afterEach(() => {
    t.clock.set(START);
  });

  afterAll(async () => {
    await t.close();
  });

  describe('records a refused save', () => {
    it('one row per student, in a transaction of its own, with the code; the cells stay as they were', async () => {
      const owner = await account();
      const s = await scene(owner.account.id);
      await give(owner, [{ role: 'teacher', branchId: s.branch }]);
      await at(owner, MOMENT);
      const saved = attendanceSavedSchema.parse(
        (
          await post(owner, s.branch, `/api/journal/lessons/${s.third}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 1, version: null }],
          })
        ).body,
      );
      expect(saved.cells[0]?.version).toBe(1);
      // A stale save: the version it was typed on is gone.
      const stale = await post(owner, s.branch, `/api/journal/lessons/${s.third}/attendance`, {
        saves: [
          { studentId: s.ahmedov, mark: 0, version: null },
          { studentId: s.boboyev, mark: 2, version: null },
        ],
      });
      expect(stale.status).toBe(409);
      // A locked lesson: the 12th locked at 23:59 on the 19th.
      const locked = await post(owner, s.branch, `/api/journal/lessons/${s.first}/attendance`, {
        saves: [{ studentId: s.boboyev, mark: 1, version: null }],
      });
      expect(codeOf(locked)).toBe('journal_locked');
      const ahmedov = await refusalsOf(s.ahmedov);
      expect(ahmedov.map((one) => [one.lesson_id, one.kind, one.value_sent, one.code])).toEqual([
        [s.third, 'attendance', 0, codeOf(stale)],
      ]);
      expect(ahmedov[0]).toMatchObject({
        account_id: owner.account.id,
        journal_id: s.journal,
        version_sent: null,
      });
      expect(ahmedov[0]?.refused_at.toISOString()).toBe(new Date(MOMENT).toISOString());
      const boboyev = await refusalsOf(s.boboyev);
      expect(boboyev.map((one) => [one.lesson_id, one.code])).toEqual([
        [s.third, codeOf(stale)],
        [s.first, 'journal_locked'],
      ]);
      // The refused saves changed no cell.
      const cells = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['student_id', 'mark'])
        .where('lesson_id', 'in', [s.first, s.third])
        .execute();
      expect(cells).toEqual([{ student_id: s.ahmedov, mark: 1 }]);
    });

    it("writes nothing for an unknown lesson, another branch's lesson or journal on each of the three routes, or a save that passes, and drops a student of another branch from a refusal", async () => {
      const owner = await account();
      const s = await scene(owner.account.id);
      const elsewhere = await scene((await account()).account.id);
      await give(owner, [{ role: 'teacher', branchId: s.branch }]);
      await at(owner, MOMENT);
      const before = await t.database.migrator
        .selectFrom('journal_save_refusals')
        .select('id')
        .execute();
      expect(
        codeOf(
          await post(owner, s.branch, `/api/journal/lessons/${randomUUID()}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 1, version: null }],
          }),
        ),
      ).toBe('not_found');
      expect(
        codeOf(
          await post(owner, s.branch, `/api/journal/lessons/${elsewhere.third}/attendance`, {
            saves: [{ studentId: elsewhere.ahmedov, mark: 1, version: null }],
          }),
        ),
      ).toBe('not_found');
      expect(
        codeOf(
          await post(owner, s.branch, `/api/journal/lessons/${elsewhere.first}/scores`, {
            saves: [
              {
                studentId: elsewhere.ahmedov,
                column: { workId: randomUUID() },
                score: 1,
                version: null,
              },
            ],
          }),
        ),
      ).toBe('not_found');
      const elsewhereQuarter = (
        await t.database.migrator
          .selectFrom('quarters')
          .select('id')
          .where('academic_year_id', '=', elsewhere.year)
          .where('number', '=', 1)
          .executeTakeFirstOrThrow()
      ).id;
      expect(
        codeOf(
          await post(
            owner,
            s.branch,
            `/api/journal/journals/${elsewhere.journal}/rating/${elsewhereQuarter}/entries`,
            { studentId: elsewhere.ahmedov, entry: null, reason: null, version: null },
          ),
        ),
      ).toBe('not_found');
      expect(
        (
          await post(owner, s.branch, `/api/journal/lessons/${s.third}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 1, version: null }],
          })
        ).status,
      ).toBe(200);
      const after = await t.database.migrator
        .selectFrom('journal_save_refusals')
        .select('id')
        .execute();
      expect(after).toHaveLength(before.length);
      // A refused save (the 12th is locked) naming a student of another branch: only the
      // branch's student is recorded.
      const locked = await post(owner, s.branch, `/api/journal/lessons/${s.first}/attendance`, {
        saves: [
          { studentId: s.boboyev, mark: 1, version: null },
          { studentId: elsewhere.boboyev, mark: 1, version: null },
        ],
      });
      expect(codeOf(locked)).toBe('journal_locked');
      const recorded = await t.database.migrator
        .selectFrom('journal_save_refusals')
        .select('student_id')
        .where('student_id', 'in', [s.boboyev, elsewhere.boboyev])
        .execute();
      expect(recorded.map((one) => one.student_id)).toEqual([s.boboyev]);
    });

    it('records a refused number and a refused rating entry, and a failure to record changes no answer', async () => {
      const owner = await account();
      const s = await scene(owner.account.id);
      await give(owner, [{ role: 'teacher', branchId: s.branch }]);
      const work = (
        await t.database.migrator
          .insertInto('journal_works')
          .values({ branch_id: s.branch, lesson_id: s.first, kind: 'classwork', total: 20 })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
      await at(owner, MOMENT);
      const number = await post(owner, s.branch, `/api/journal/lessons/${s.first}/scores`, {
        saves: [{ studentId: s.ahmedov, column: { workId: work }, score: 15, version: null }],
      });
      expect(codeOf(number)).toBe('journal_locked');
      const quarter = (
        await t.database.migrator
          .selectFrom('quarters')
          .select('id')
          .where('academic_year_id', '=', s.year)
          .where('number', '=', 1)
          .executeTakeFirstOrThrow()
      ).id;
      const rating = await post(
        owner,
        s.branch,
        `/api/journal/journals/${s.journal}/rating/${quarter}/entries`,
        { studentId: s.ahmedov, entry: { kind: 'score', score: 77 }, reason: null, version: null },
      );
      expect(rating.status).toBeGreaterThanOrEqual(400);
      const rows = await refusalsOf(s.ahmedov);
      expect(rows.map((one) => [one.kind, one.work_id, one.value_sent, one.quarter_id])).toEqual([
        ['score', work, 15, null],
        ['rating', null, 77, quarter],
      ]);
      expect(rows[1]).toMatchObject({ entry_kind: 'score', lesson_id: null, code: codeOf(rating) });
      // A recorder that fails is logged; the refusal is answered as it came.
      // `record` is private: the test reaches it as the object it is at run time.
      const recorder = t.app.get<unknown, { record: (...args: unknown[]) => Promise<void> }>(
        SaveRefusals,
      );
      const original = recorder.record.bind(recorder);
      recorder.record = () => Promise.reject(new Error('The database is away.'));
      try {
        const again = await post(owner, s.branch, `/api/journal/lessons/${s.first}/scores`, {
          saves: [{ studentId: s.ahmedov, column: { workId: work }, score: 16, version: null }],
        });
        expect(codeOf(again)).toBe('journal_locked');
      } finally {
        recorder.record = original;
      }
      expect(await refusalsOf(s.ahmedov)).toHaveLength(2);
    });
  });

  describe('of a student, journal and date', () => {
    // Task 11.25b, decision 5 and 12; `edge/journal`, "My grade disappeared." ("shows every save,
    // every refusal"); the build line: "A refused 7.555 is still recorded as sent". A number with
    // more than two digits after the point passes the body's schema and is refused by the domain
    // of the score (0188) inside the recording of refusals; the support view reads it as text,
    // also one that does not read back as a JS number (0.0000001).
    it('records a number with three decimals as sent, refused score_decimals, and the support view shows it', async () => {
      const owner = await account();
      const vice = await account();
      const s = await scene(owner.account.id);
      await give(owner, [{ role: 'teacher', branchId: s.branch }]);
      await give(vice, [{ role: 'academic_vice_principal', branchId: s.branch }]);
      const work = (
        await t.database.migrator
          .insertInto('journal_works')
          .values({ branch_id: s.branch, lesson_id: s.third, kind: 'classwork', total: 10 })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
      await at(owner, MOMENT);
      for (const score of [7.555, 0.0000001]) {
        const refused = await post(owner, s.branch, `/api/journal/lessons/${s.third}/scores`, {
          saves: [{ studentId: s.ahmedov, column: { workId: work }, score, version: null }],
        });
        expect(codeOf(refused)).toBe('score_decimals');
      }
      const rows = await t.database.migrator
        .selectFrom('journal_save_refusals')
        .select([sql<string>`value_sent::text`.as('sent'), 'code', 'work_id'])
        .where('student_id', '=', s.ahmedov)
        .orderBy('refused_at')
        .orderBy('id')
        .execute();
      expect(rows.map((one) => [one.sent, one.code, one.work_id]).sort()).toEqual(
        [
          ['0.0000001', 'score_decimals', work],
          ['7.555', 'score_decimals', work],
        ].sort(),
      );
      // Nothing was saved.
      const cells = await t.database.migrator
        .selectFrom('journal_cells')
        .select('id')
        .where('work_id', '=', work)
        .execute();
      expect(cells).toEqual([]);
      await at(vice, MOMENT);
      const view = await supportOf(vice, s.branch, {
        studentId: s.ahmedov,
        journalId: s.journal,
        date: '2026-10-26',
      });
      expect(
        ofKind(view, 'refusal')
          .map((one) => [one.field, one.valueSent, one.code])
          .sort(),
      ).toEqual(
        [
          ['score', '0.0000001', 'score_decimals'],
          ['score', '7.555', 'score_decimals'],
        ].sort(),
      );
    });

    it("lists every save, refusal, correction, offline entry, undo, clear and give-back in time order, with the grid's figures, and writes one audit entry", async () => {
      const owner = await account();
      const vice = await account();
      const s = await scene(owner.account.id);
      await give(owner, [{ role: 'teacher', branchId: s.branch }]);
      await give(vice, [{ role: 'academic_vice_principal', branchId: s.branch }]);
      // The 26th: an entry, a refused stale save, an undo of the person's own last action.
      await at(owner, '2026-10-26T09:00:00+05:00');
      const typed = attendanceSavedSchema.parse(
        (
          await post(owner, s.branch, `/api/journal/lessons/${s.third}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 2, version: null }],
          })
        ).body,
      );
      await at(owner, '2026-10-26T09:01:00+05:00');
      expect(
        (
          await post(owner, s.branch, `/api/journal/lessons/${s.third}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 0, version: null }],
          })
        ).status,
      ).toBe(409);
      await at(owner, '2026-10-26T09:02:00+05:00');
      const undone = await post(owner, s.branch, `/api/journal/lessons/${s.third}/undo`, {
        students: [
          {
            studentId: s.ahmedov,
            cells: [{ workId: null, version: typed.cells[0]?.version ?? 1 }],
          },
        ],
      });
      expect(undone.status, JSON.stringify(undone.body)).toBe(200);
      // An offline entry (`changed_how` of 0108), written as the writer writes it.
      await atMoment('2026-10-26T09:03:00+05:00', (transaction) =>
        transaction
          .updateTable('journal_cells')
          .set({ mark: 1, changed_how: 'offline_entry', changed_by: owner.account.id })
          .where('lesson_id', '=', s.third)
          .where('student_id', '=', s.ahmedov)
          .execute(),
      );
      // A correction by the Academic Vice Principal, with a reason.
      await at(vice, '2026-10-27T10:00:00+05:00');
      const cell = await t.database.migrator
        .selectFrom('journal_cells')
        .select('version')
        .where('lesson_id', '=', s.third)
        .where('student_id', '=', s.ahmedov)
        .executeTakeFirstOrThrow();
      const corrected = await post(vice, s.branch, `/api/journal/lessons/${s.third}/attendance`, {
        saves: [{ studentId: s.ahmedov, mark: 3, version: cell.version }],
        correction: { reason: 'Seen in the corridor' },
      });
      expect(corrected.status, JSON.stringify(corrected.body)).toBe(200);
      // A refusal on another date of the journal is not this date's.
      await at(owner, MOMENT);
      expect(
        (
          await post(owner, s.branch, `/api/journal/lessons/${s.first}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 1, version: null }],
          })
        ).status,
      ).toBe(409);
      await at(vice, MOMENT);
      const view = await supportOf(vice, s.branch, {
        studentId: s.ahmedov,
        journalId: s.journal,
        date: '2026-10-26',
      });
      expect(view.lessons.map((one) => one.lesson.id)).toEqual([s.third]);
      const cells = ofKind(view, 'cell');
      expect(cells.map((one) => [one.how, one.before, one.after])).toEqual([
        ['entry', null, 2],
        ['undo', 2, null],
        ['offline_entry', null, 1],
        ['correction', 1, 3],
      ]);
      expect(cells[3]?.reason).toBe('Seen in the corridor');
      expect(cells[3]?.by?.accountId).toBe(vice.account.id);
      const refusals = ofKind(view, 'refusal');
      expect(refusals).toHaveLength(1);
      expect(refusals[0]).toMatchObject({ lessonId: s.third, valueSent: '0', field: 'attendance' });
      // In time order: the refusal between the entry and the undo.
      expect(view.lines.slice(0, 3).map((line) => line.kind)).toEqual(['cell', 'refusal', 'cell']);
      // "with how the result was calculated": the grid's figures, from packages/calc.
      const grid = journalGridSchema.parse(
        (await t.get(`/api/journal/journals/${s.journal}`, s.branch, vice.cookie)).body,
      );
      const row = grid.students.find((one) => one.id === s.ahmedov);
      expect(view.figures).toEqual(row?.quarter);
      expect(view.lessons[0]?.cell).toEqual(
        row?.cells[grid.lessons.findIndex((one) => one.id === s.third)],
      );
      expect(view.lessons[0]?.stored.mark).toBe(3);
      expect(view.legend).toEqual(grid.legend);
      const entries = await t.entries('journal.support_view', s.journal);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        actor_id: vice.account.id,
        details: { studentId: s.ahmedov, date: '2026-10-26' },
      });
    });

    it('shows what hid a value: a clear by an exemption and its give-back, a mark the exemption hides, and a void with its give-back', async () => {
      const owner = await account();
      const vice = await account();
      const s = await scene(owner.account.id);
      await give(vice, [{ role: 'academic_vice_principal', branchId: s.branch }]);
      // Present on the 19th, absent on the 26th, typed by the teacher's account.
      for (const [lesson, studentId, mark, moment] of [
        [s.second, s.ahmedov, 1, '2026-10-19T09:00:00+05:00'],
        [s.third, s.boboyev, 0, '2026-10-26T09:00:00+05:00'],
      ] as const) {
        await atMoment(moment, (transaction) =>
          transaction
            .insertInto('journal_cells')
            .values({
              branch_id: s.branch,
              lesson_id: lesson,
              student_id: studentId,
              mark,
              version: 1,
              changed_by: owner.account.id,
              changed_how: 'entry',
              changed_at: new Date(0),
            })
            .execute(),
        );
      }
      await at(vice, MOMENT);
      const exemption = (from: string, until: string, studentId: string, lesson: string) =>
        post(vice, s.branch, '/api/exemptions', {
          studentIds: [studentId],
          kind: 'temporary',
          subjectIds: null,
          startDate: from,
          endDate: until,
          slots: null,
          category: 'illness',
          detail: 'A certificate from the clinic',
          choices:
            studentId === s.ahmedov ? [{ studentId, lessonId: lesson, choice: 'exempt' }] : [],
        });
      const cleared = await exemption('2026-10-19', '2026-10-19', s.ahmedov, s.second);
      expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
      const created = cleared.body as { exemptions: { id: string; version: number }[] };
      const hidden = await exemption('2026-10-26', '2026-10-26', s.boboyev, s.third);
      expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
      t.clock.set('2026-10-27T12:30:00+05:00');
      await at(vice, '2026-10-27T12:30:00+05:00');
      const voided = await post(
        vice,
        s.branch,
        `/api/exemptions/${created.exemptions[0]?.id ?? ''}/void`,
        {
          reason: 'Entered for the wrong student',
          version: created.exemptions[0]?.version ?? 1,
        },
      );
      expect(voided.status, JSON.stringify(voided.body)).toBe(200);
      const clear = ofKind(
        await supportOf(vice, s.branch, {
          studentId: s.ahmedov,
          journalId: s.journal,
          date: '2026-10-19',
        }),
        'exemption_clear',
      );
      expect(clear.map((one) => [one.lessonId, one.value, one.exemption.kind])).toEqual([
        [s.second, 1, 'temporary'],
      ]);
      const back = ofKind(
        await supportOf(vice, s.branch, {
          studentId: s.ahmedov,
          journalId: s.journal,
          date: '2026-10-19',
        }),
        'exemption_give_back',
      );
      expect(back.map((one) => [one.lessonId, one.value, one.at])).toEqual([
        [s.second, 1, new Date('2026-10-27T12:30:00+05:00').toISOString()],
      ]);
      // The 0 typed on the 26th, stored and hidden by the exemption: "also what hid it".
      const boboyev = await supportOf(vice, s.branch, {
        studentId: s.boboyev,
        journalId: s.journal,
        date: '2026-10-26',
      });
      const lesson = boboyev.lessons[0];
      expect(lesson?.cell.exempt).toBe('temporary');
      expect(lesson?.cell.mark).toBeNull();
      expect(lesson?.stored.mark).toBe(0);
      expect(lesson?.hiddenBy).toEqual({
        kind: 'temporary',
        startDate: '2026-10-26',
        endDate: '2026-10-26',
      });
      // A void of a leaving and its give-back (journal_voids, 0127).
      const cell = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['id', 'version'])
        .where('lesson_id', '=', s.second)
        .where('student_id', '=', s.ahmedov)
        .executeTakeFirstOrThrow();
      const status = await t.database.migrator
        .selectFrom('student_statuses')
        .select('id')
        .where('student_id', '=', s.ahmedov)
        .executeTakeFirstOrThrow();
      await t.database.migrator
        .insertInto('journal_voids')
        .values({
          branch_id: s.branch,
          student_id: s.ahmedov,
          leaving_id: status.id,
          cell_id: cell.id,
          mark: 1,
          version: cell.version,
          reason: 'Left for another school',
          voided_by: vice.account.id,
          voided_at: new Date('2026-10-27T12:40:00+05:00'),
          given_back_at: new Date('2026-10-27T12:50:00+05:00'),
          given_back_by: vice.account.id,
        })
        .execute();
      const view = await supportOf(vice, s.branch, {
        studentId: s.ahmedov,
        journalId: s.journal,
        date: '2026-10-19',
      });
      expect(
        ofKind(view, 'void').map((one) => [one.source, one.reason, one.value, one.lessonId]),
      ).toEqual([['leaving', 'Left for another school', 1, s.second]]);
      expect(ofKind(view, 'void_give_back').map((one) => one.at)).toEqual([
        new Date('2026-10-27T12:50:00+05:00').toISOString(),
      ]);
      const times = view.lines.map((line) => line.at);
      expect([...times].sort()).toEqual(times);
    });

    it('names a late entry with its approver, a refusal outside the scope and a leaving line, and finds a student now in another branch', async () => {
      const owner = await account();
      const vice = await account();
      const stranger = await account();
      const s = await scene(owner.account.id);
      const elsewhere = await t.newBranch();
      await give(owner, [{ role: 'teacher', branchId: s.branch }]);
      await give(vice, [{ role: 'academic_vice_principal', branchId: s.branch }]);
      await give(stranger, [{ role: 'teacher', branchId: s.branch }]);
      // The 12th is locked: the teacher asks for an unlock, the vice approves it.
      await at(owner, MOMENT);
      const asked = await post(owner, s.branch, `/api/journal/lessons/${s.first}/unlocks`, {
        reason: 'Marks of the paper register',
      });
      expect(asked.status, JSON.stringify(asked.body)).toBe(201);
      const unlock = asked.body as { id: string; version: number };
      await at(vice, '2026-10-27T12:05:00+05:00');
      const decided = await post(vice, s.branch, `/api/journal/unlocks/${unlock.id}/decide`, {
        decision: 'approve',
        days: 1,
        version: unlock.version,
      });
      expect(decided.status, JSON.stringify(decided.body)).toBe(200);
      await at(owner, '2026-10-27T12:10:00+05:00');
      const late = await post(owner, s.branch, `/api/journal/lessons/${s.first}/attendance`, {
        saves: [{ studentId: s.ahmedov, mark: 1, version: null }],
      });
      expect(late.status, JSON.stringify(late.body)).toBe(200);
      // A teacher of no lesson of the journal: refused outside the scope, and recorded.
      await at(stranger, '2026-10-27T12:15:00+05:00');
      const outside = await post(stranger, s.branch, `/api/journal/lessons/${s.first}/attendance`, {
        saves: [{ studentId: s.ahmedov, mark: 0, version: null }],
      });
      expect(codeOf(outside)).toBe('journal_entry_scope');
      // A leaving's void of the mark, as 0127 writes its history line (`changed_how` leaving).
      await atMoment('2026-10-27T12:20:00+05:00', async (transaction) => {
        await sql`select set_config('app.void_reason', 'Left for another school', true)`.execute(
          transaction,
        );
        await transaction
          .updateTable('journal_cells')
          .set({ mark: null, changed_how: 'leaving', changed_by: vice.account.id })
          .where('lesson_id', '=', s.first)
          .where('student_id', '=', s.ahmedov)
          .execute();
      });
      // "My grade disappeared" after the student moved to another branch: still found.
      await moveStudentBranch(t.database.migrator, s.ahmedov, s.branch, elsewhere);
      await at(vice, '2026-10-27T12:30:00+05:00');
      const view = await supportOf(vice, s.branch, {
        studentId: s.ahmedov,
        journalId: s.journal,
        date: '2026-10-12',
      });
      expect(view.student.id).toBe(s.ahmedov);
      const cells = ofKind(view, 'cell');
      expect(cells.map((one) => one.how)).toEqual(['late_entry', 'leaving']);
      expect(cells[0]?.approvedBy?.accountId).toBe(vice.account.id);
      expect(cells[1]?.reason).toBe('Left for another school');
      expect(ofKind(view, 'refusal').map((one) => [one.code, one.by.accountId])).toEqual([
        ['journal_entry_scope', stranger.account.id],
      ]);
    });

    it('names the lines of a removed work, a transfer and a cancellation, and the rating exam on its date with its refusal', async () => {
      const owner = await account();
      const vice = await account();
      const stranger = await account();
      const s = await scene(owner.account.id);
      await give(owner, [{ role: 'teacher', branchId: s.branch }]);
      await give(vice, [{ role: 'academic_vice_principal', branchId: s.branch }]);
      await give(stranger, [{ role: 'teacher', branchId: s.branch }]);
      // A work added by hand on the 26th, a number typed, then the work removed.
      await at(owner, '2026-10-26T09:00:00+05:00');
      // Task 10.8: added by hand before 7 November 2026 (the add now writes a plan work).
      const work = await handWork(t.database.migrator, {
        branchId: s.branch,
        lessonId: s.third,
        kind: 'homework',
        title: 'Exercises',
        at: '2026-10-26T09:00:00+05:00',
      });
      // Task 10.6: renamed before it is removed; its lines keep the title from the history.
      const renamed = await request(t.kit.server)
        .put(`/api/journal/lessons/${s.third}/works/${work.id}/title`)
        .set('Cookie', owner.cookie)
        .set(BRANCH_HEADER, s.branch)
        .send({ title: 'Exercises 4 to 9', version: work.version });
      expect(renamed.status, JSON.stringify(renamed.body)).toBe(200);
      const removed = await request(t.kit.server)
        .delete(`/api/journal/lessons/${s.third}/works/${work.id}`)
        .set('Cookie', owner.cookie)
        .set(BRANCH_HEADER, s.branch);
      expect(removed.status, JSON.stringify(removed.body)).toBe(204);
      // A transfer's void and a cancellation, as 0127 and 0108 write their history lines.
      for (const [how, moment] of [
        ['transfer', '2026-10-26T10:00:00+05:00'],
        ['cancellation', '2026-10-26T10:05:00+05:00'],
      ] as const) {
        await atMoment(moment, async (transaction) => {
          await sql`select set_config('app.void_reason', 'Moved to 7 Cambridge', true)`.execute(
            transaction,
          );
          await transaction
            .insertInto('journal_cells')
            .values({
              branch_id: s.branch,
              lesson_id: s.third,
              student_id: s.boboyev,
              mark: 1,
              version: 1,
              changed_by: owner.account.id,
              changed_how: 'entry',
              changed_at: new Date(0),
            })
            .onConflict((conflict) => conflict.doNothing())
            .execute();
          await transaction
            .updateTable('journal_cells')
            .set({ mark: null, changed_how: how, changed_by: owner.account.id })
            .where('lesson_id', '=', s.third)
            .where('student_id', '=', s.boboyev)
            .execute();
        });
      }
      await at(vice, MOMENT);
      const boboyev = await supportOf(vice, s.branch, {
        studentId: s.boboyev,
        journalId: s.journal,
        date: '2026-10-26',
      });
      expect(ofKind(boboyev, 'cell').map((one) => one.how)).toEqual(
        expect.arrayContaining(['transfer', 'cancellation']),
      );
      const ahmedov = await supportOf(vice, s.branch, {
        studentId: s.ahmedov,
        journalId: s.journal,
        date: '2026-10-26',
      });
      const workLines = ofKind(ahmedov, 'work');
      expect(workLines.map((one) => one.how)).toContain('deleted');
      expect(
        workLines.every((one) => one.work.id === work.id && one.work.kind === 'homework'),
      ).toBe(true);
      expect(
        workLines.map((one) => [one.how, one.titleBefore, one.titleAfter, one.work.title]),
      ).toEqual([
        ['entry', 'Exercises', 'Exercises 4 to 9', 'Exercises 4 to 9'],
        ['deleted', 'Exercises 4 to 9', null, 'Exercises 4 to 9'],
      ]);
      // The rating exam of a subject of its own on the 20th, with an entry, and a refusal of it.
      await ratingEntryAndNote(t, load, {
        branch: s.branch,
        year: s.year,
        classId: s.classId,
        lessonId: s.second,
        studentId: s.ahmedov,
        accountId: vice.account.id,
        at: '2026-10-20T12:00:00+05:00',
        examDate: '2026-10-20',
      });
      const rated = await t.database.migrator
        .selectFrom('journal_rating_exams')
        .select(['journal_id', 'quarter_id'])
        .where('branch_id', '=', s.branch)
        .executeTakeFirstOrThrow();
      await at(stranger, MOMENT);
      const refusal = await post(
        stranger,
        s.branch,
        `/api/journal/journals/${rated.journal_id}/rating/${rated.quarter_id}/entries`,
        { studentId: s.ahmedov, entry: { kind: 'score', score: 90 }, reason: 'Retake', version: 1 },
      );
      expect(refusal.status).toBe(403);
      await at(vice, MOMENT);
      const exam = await supportOf(vice, s.branch, {
        studentId: s.ahmedov,
        journalId: rated.journal_id,
        date: '2026-10-20',
      });
      expect(exam.ratingDate).toBe('2026-10-20');
      expect(ofKind(exam, 'rating').map((one) => one.after)).toEqual([
        { kind: 'score', score: 77 },
      ]);
      expect(
        ofKind(exam, 'refusal').map((one) => [one.field, one.valueSent, one.lessonId]),
      ).toEqual([['rating', '90', null]]);
      // On another date the exam's lines are not this view's.
      const other = await supportOf(vice, s.branch, {
        studentId: s.ahmedov,
        journalId: rated.journal_id,
        date: '2026-10-19',
      });
      expect(ofKind(other, 'rating')).toEqual([]);
      expect(ofKind(other, 'refusal')).toEqual([]);
    });

    it('lists a total and "not held" of the date’s works, and refuses another branch’s journal, a student with no membership and a date outside the year', async () => {
      const owner = await account();
      const vice = await account();
      const s = await scene(owner.account.id);
      const elsewhere = await scene((await account()).account.id);
      await give(vice, [{ role: 'academic_vice_principal', branchId: s.branch }]);
      // A work added by hand, its total set, then marked "not held", through the routes.
      await give(owner, [{ role: 'teacher', branchId: s.branch }]);
      await at(owner, '2026-10-26T09:00:00+05:00');
      // Task 10.8: added by hand before 7 November 2026 (the add now writes a plan work).
      const work = await handWork(t.database.migrator, {
        branchId: s.branch,
        lessonId: s.third,
        kind: 'classwork',
        at: '2026-10-26T09:00:00+05:00',
      });
      await at(owner, '2026-10-26T09:01:00+05:00');
      const total = await t.put(
        `/api/journal/lessons/${s.third}/works/total`,
        s.branch,
        { column: { workId: work.id }, total: 25, version: work.version },
        owner.cookie,
      );
      expect(total.status, JSON.stringify(total.body)).toBe(200);
      await at(owner, '2026-10-26T09:02:00+05:00');
      // Task 11.43: a work added by hand is no longer marked "not held" through the route
      // (`work_added_in_journal`); its mark as stored before 2 December 2026.
      await notHeldBefore(t.database.migrator, {
        workId: work.id,
        by: owner.account.id,
        at: '2026-10-26T09:02:00+05:00',
      });
      await at(vice, MOMENT);
      const view = await supportOf(vice, s.branch, {
        studentId: s.ahmedov,
        journalId: s.journal,
        date: '2026-10-26',
      });
      const lines = ofKind(view, 'work');
      expect(lines.every((one) => one.work.id === work.id)).toBe(true);
      expect(lines.map((one) => [one.totalAfter, one.notHeldAfter]).slice(-2)).toEqual([
        [25, false],
        [25, true],
      ]);
      const refused = (query: string) =>
        t.get(`/api/journal/support?${query}`, s.branch, vice.cookie).then(codeOf);
      expect(
        await refused(`studentId=${s.ahmedov}&journalId=${elsewhere.journal}&date=2026-10-26`),
      ).toBe('not_found');
      expect(
        await refused(`studentId=${elsewhere.ahmedov}&journalId=${s.journal}&date=2026-10-26`),
      ).toBe('not_found');
      expect(
        await refused(`studentId=${randomUUID()}&journalId=${s.journal}&date=2026-10-26`),
      ).toBe('not_found');
      expect(
        await refused(`studentId=${s.ahmedov}&journalId=${randomUUID()}&date=2026-10-26`),
      ).toBe('not_found');
      // Task 10.3b: each of those ids is answered 404 in the one error shape.
      for (const query of [
        `studentId=${s.ahmedov}&journalId=${elsewhere.journal}`,
        `studentId=${s.ahmedov}&journalId=${randomUUID()}`,
        `studentId=${elsewhere.ahmedov}&journalId=${s.journal}`,
        `studentId=${randomUUID()}&journalId=${s.journal}`,
      ]) {
        expectNotFound(
          await t.get(`/api/journal/support?${query}&date=2026-10-26`, s.branch, vice.cookie),
        );
      }
      // A student of the branch who is not a member of this journal (the other class).
      const outsider = await student(s.branch, s.otherClass, 'Karimov');
      expect(await refused(`studentId=${outsider}&journalId=${s.journal}&date=2026-10-26`)).toBe(
        'not_found',
      );
      expect(await refused(`studentId=${s.ahmedov}&journalId=${s.journal}&date=2026-11-02`)).toBe(
        'journal_no_quarter',
      );
      expect(await t.entries('journal.support_view', s.journal)).toHaveLength(1);
    });
  });
});
