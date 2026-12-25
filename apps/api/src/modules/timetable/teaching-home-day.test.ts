import {
  BRANCH_HEADER,
  REQUEST_KEY_HEADER,
  journalUnlockSchema,
  remindersSchema,
  teachingHomeSchema,
  type HomeUnfinished,
  type TeachingHome,
} from '@sodiq/shared';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions } from '../../database/transactions.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { setEditDays } from '../../testing/branch-filter-sql.js';
import { closeQuarter } from '../../testing/closing-kit.js';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import { publishedScene } from '../../testing/published-scene.js';
import { lessonStatuses } from '../journal/lesson-status.query.js';
import { mayAskLesson } from '../journal/unlocks.service.js';

/** Monday 26 October 2026, noon in Tashkent: the Mondays 12, 19 and 26 October are held. */
const MONDAY = '2026-10-26T12:00:00+05:00';
/** Tuesday 27 October 2026, noon: the 12th and the 19th are locked (7 edit days), the 26th open. */
const TUESDAY = '2026-10-27T12:00:00+05:00';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ?? `status ${response.status}`;

const ok = (response: Response, status = 200): unknown => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return response.body;
};

const lessonRows = (home: TeachingHome) =>
  home.unfinished.flatMap((one) => (one.kind === 'lesson' ? [one] : []));

const rowOf = (home: TeachingHome, lessonId: string) =>
  lessonRows(home).find((one) => one.lessonId === lessonId);

// All names are invented. Task 11.45: the home answer of design D (docs/build-plan.md 11.45;
// docs/spec/07-journal.md, Lesson status, Reminders, Editing rules and locks;
// edge-cases/journal.md, Locks, unlocks and corrections; edge-cases/00-definitions.md, Lock
// moment): today and tomorrow, the missing facts and lock moments of the status reader,
// Unfinished lessons, the caller's own requests, "Ask to edit" where the route takes a
// request, and the quarter's school days left.
describe('the teaching home of design D', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let names = 0;

  const account = async () => {
    names += 1;
    return t.kit.completeSession('Dilnoza', `Yusupova${'a'.repeat(names % 7)}`);
  };

  type Held = Parameters<DayTemplatesKit['kit']['giveRole']>[1];
  type Browser = { cookie: string; account: { id: string } };
  interface Calls {
    get: (path: string) => Promise<Response>;
    post: (path: string, body?: object) => Promise<Response>;
    put: (path: string, body: object) => Promise<Response>;
  }

  /** Runs `work` as the browser in `branch` with the clock at `moment`. */
  async function as<T>(
    browser: Browser,
    branch: string,
    work: (calls: Calls) => Promise<T>,
    moment = TUESDAY,
  ): Promise<T> {
    t.clock.set(moment);
    try {
      await t.database.migrator
        .updateTable('sessions')
        .set({ created_at: new Date(moment), last_used_at: new Date(moment) })
        .where('account_id', '=', browser.account.id)
        .execute();
      const at = (method: 'get' | 'post' | 'put', path: string) =>
        request(t.kit.server)
          [method](path)
          .set('Cookie', browser.cookie)
          .set(BRANCH_HEADER, branch);
      return await work({
        get: (path) => at('get', path),
        post: (path, body = {}) =>
          at('post', path).set(REQUEST_KEY_HEADER, randomUUID()).send(body),
        put: (path, body) => at('put', path).send(body),
      });
    } finally {
      t.clock.set(START);
    }
  }

  const homeAt = (browser: Browser, branch: string, moment = TUESDAY) =>
    as(
      browser,
      branch,
      async (calls) => teachingHomeSchema.parse(ok(await calls.get('/api/timetable/home'))),
      moment,
    );

  const give = (browser: Browser, held: Omit<Held, 'validFrom'>) =>
    t.kit.giveRole(browser.account.id, {
      ...held,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });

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

  /**
   * The graded scene of 6.2 with `editDays` edit days: maths of 7th grade on the Mondays at
   * 08:00 from 12 October, owned by its teacher (the owner, a Teacher of the branch unless
   * `role` says otherwise); a spare teacher and the branch's Academic Vice Principal.
   */
  async function scene(
    options: {
      editDays?: number;
      rating?: boolean;
      role?: 'teacher' | 'principal' | 'head_tutor';
      startTime?: string;
    } = {},
  ) {
    const owner = await account();
    const spare = await account();
    const vice = await account();
    const s = await publishedScene(t, load, {
      graded: true,
      accounts: { teacher: owner.account.id, spare: spare.account.id },
      ...(options.startTime === undefined ? {} : { startTime: options.startTime }),
    });
    await setEditDays(t.database.migrator, s.branch, options.editDays ?? 7);
    if (options.rating === true) {
      await t.database.migrator
        .updateTable('subjects')
        .set({ rating_exam: true })
        .where('id', '=', s.subject)
        .execute();
      await t.database.migrator
        .updateTable('subject_quarter_weights')
        .set({ attendance: 20, classwork: 20, homework: 20, rating_exam: 40 })
        .where('subject_id', '=', s.subject)
        .where('branch_id', '=', s.branch)
        .execute();
    }
    const ownerRole = await give(owner, { role: options.role ?? 'teacher', branchId: s.branch });
    await give(spare, { role: 'teacher', branchId: s.branch });
    await give(vice, { role: 'academic_vice_principal', branchId: s.branch });
    const lessons = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('subject_id', '=', s.subject)
        .orderBy('starts_at')
        .execute()
    ).map((row) => row.id);
    const [first, second, third] = lessons;
    if (first === undefined || second === undefined || third === undefined) {
      throw new Error('The scene has lessons from 12 October on.');
    }
    const journal = (
      await t.database.migrator
        .selectFrom('journals')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('subject_id', '=', s.subject)
        .executeTakeFirstOrThrow()
    ).id;
    const q1 = (
      await t.database.migrator
        .selectFrom('quarters')
        .select('id')
        .where('academic_year_id', '=', s.year)
        .where('number', '=', 1)
        .executeTakeFirstOrThrow()
    ).id;
    return {
      ...s,
      owner,
      ownerRole,
      spare,
      vice,
      first,
      second,
      third,
      journal,
      q1,
      ahmedov: await student(s.branch, s.classId, 'Ahmedov'),
    };
  }

  type Scene = Awaited<ReturnType<typeof scene>>;

  const mark = (calls: Calls, lessonId: string, studentId: string, value = 1) =>
    calls.post(`/api/journal/lessons/${lessonId}/attendance`, {
      saves: [{ studentId, mark: value, version: null }],
    });

  /** The owner's request on a locked lesson, sent at `moment`. */
  const requested = async (x: Scene, lessonId: string, moment = TUESDAY) =>
    journalUnlockSchema.parse(
      ok(
        await as(
          x.owner,
          x.branch,
          (calls) =>
            calls.post(`/api/journal/lessons/${lessonId}/unlocks`, {
              reason: 'I was ill that week',
            }),
          moment,
        ),
        201,
      ),
    );

  const decide = (x: Scene, unlockId: string, body: object, moment = TUESDAY) =>
    as(
      x.vice,
      x.branch,
      (calls) => calls.post(`/api/journal/unlocks/${unlockId}/decide`, body),
      moment,
    );

  /** The status reader's own row of a lesson at `moment` (`lessonStatuses`). */
  const statusRow = async (branch: string, lessonId: string, moment: string) => {
    const transactions = new Transactions(t.database.app, new FixedClock(new Date(moment)));
    const rows = await transactions.run([branch], (transaction) =>
      lessonStatuses(transaction, branch, [lessonId], new Date(moment)),
    );
    const row = rows.get(lessonId);
    if (row === undefined) throw new Error('No status row.');
    return row;
  };

  /** A substitution in force on one lesson (0101), as the substitution route writes it. */
  async function substitute(
    branch: string,
    lessonId: string,
    substituteId: string,
    replacedId: string,
    by: Browser,
  ): Promise<void> {
    await t.database.migrator
      .updateTable('lessons')
      .set({ teacher_id: substituteId })
      .where('id', '=', lessonId)
      .execute();
    const lesson = await t.database.migrator
      .selectFrom('lessons')
      .selectAll()
      .where('id', '=', lessonId)
      .executeTakeFirstOrThrow();
    const record = await t.database.migrator
      .insertInto('substitutions')
      .values({
        branch_id: branch,
        source: 'lesson',
        replaced_id: replacedId,
        substitute_id: substituteId,
        relaxed: false,
        reason: 'The teacher was ill',
        made_at: new Date('2026-10-20T12:00:00+05:00'),
        made_by: by.account.id,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await t.database.migrator
      .insertInto('substitution_lessons')
      .values({
        substitution_id: record.id,
        branch_id: branch,
        lesson_id: lessonId,
        lesson_date: lesson.lesson_date,
        relaxed: false,
        class_id: lesson.class_id,
        group_id: lesson.group_id,
        subject_id: lesson.subject_id,
        load_row_id: lesson.load_row_id,
        pattern_entry_id: lesson.pattern_entry_id,
        pattern_date: lesson.lesson_date,
        starts_at: lesson.starts_at,
        ends_at: lesson.ends_at,
      })
      .execute();
  }

  /** `mayAskLesson` at TUESDAY, in the branch's own transaction. */
  const mayAsk = (branch: string, accountId: string, lessonId: string) =>
    new Transactions(t.database.app, new FixedClock(new Date(TUESDAY))).run(
      [branch],
      (transaction) => mayAskLesson(transaction, branch, accountId, lessonId),
    );

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
  });

  afterAll(async () => {
    await t.close();
  });

  it("gives today's held lesson the status reader's missing facts and lock moment, and a future lesson none", async () => {
    const x = await scene();
    const home = await homeAt(x.owner, x.branch, MONDAY);
    expect(home.today).toBe('2026-10-26');
    expect(home.tomorrow).toBe('2026-10-27');
    const today = home.lessons.filter((one) => one.today);
    // The other class's lesson of the same slot is another teacher's.
    expect(today.map((one) => one.id)).toEqual([x.third]);
    const row = await statusRow(x.branch, x.third, MONDAY);
    expect(today[0]).toMatchObject({
      missing: {
        unmarked: row.answer?.unmarked,
        worksMissing: row.answer?.worksMissing,
      },
      locksAt: row.locksAt?.toISOString(),
      aboutToLock: false,
    });
    // It has no topic too: the home does not tell it.
    expect(row.noTopic).toBe(true);
    expect(today[0]?.missing).toEqual({ unmarked: 1, worksMissing: 0 });
    // 7 edit days: the 26th locks at 00:00 on 3 November.
    expect(today[0]?.locksAt).toBe(new Date('2026-11-03T00:00:00+05:00').toISOString());

    // Before its start the same lesson is not held: no facts.
    const early = await homeAt(x.owner, x.branch, '2026-10-26T07:00:00+05:00');
    expect(early.lessons.find((one) => one.id === x.third)).toMatchObject({
      missing: null,
      locksAt: null,
      aboutToLock: false,
    });

    // Marked and still without a topic, the lesson is complete: nothing missing, out of Unfinished.
    await as(
      x.owner,
      x.branch,
      async (calls) => {
        ok(await mark(calls, x.third, x.ahmedov));
      },
      MONDAY,
    );
    const done = await homeAt(x.owner, x.branch, MONDAY);
    expect((await statusRow(x.branch, x.third, MONDAY)).noTopic).toBe(true);
    expect(done.lessons.find((one) => one.id === x.third)).toMatchObject({
      status: 'complete',
      missing: null,
    });
    expect(rowOf(done, x.third)).toBeUndefined();
  });

  it('lists own unfinished lessons in lock order, a locked one last, and leaves out a complete lesson without a topic', async () => {
    const x = await scene();
    // The 19th: marked, no topic: complete, so not listed; the journal's reminders still name it.
    await as(
      x.owner,
      x.branch,
      async (calls) => {
        ok(await mark(calls, x.second, x.ahmedov));
      },
      '2026-10-20T12:00:00+05:00',
    );
    const home = await homeAt(x.owner, x.branch, MONDAY);
    // Not locked by lock moment (the 26th locks on 3 November), then the
    // locked 12th (it locked on the 20th).
    expect(lessonRows(home).map((one) => [one.lessonId, one.status, one.locked])).toEqual([
      [x.third, 'not_started', false],
      [x.first, 'locked_incomplete', true],
    ]);
    expect(rowOf(home, x.first)?.locksAt).toBe(new Date('2026-10-20T00:00:00+05:00').toISOString());
    // The reminders name the same lessons, and the 19th for its topic.
    const reminders = await as(
      x.owner,
      x.branch,
      async (calls) => remindersSchema.parse(ok(await calls.get('/api/journal/reminders'))),
      MONDAY,
    );
    expect(
      [
        ...new Set(
          reminders.reminders.flatMap((one) =>
            one.kind === 'rating_missing' ? [] : [one.lesson.id],
          ),
        ),
      ].sort(),
    ).toEqual([x.first, x.second, x.third].sort());
    expect(
      reminders.reminders.flatMap((one) =>
        one.kind !== 'rating_missing' && one.lesson.id === x.second ? [one.kind] : [],
      ),
    ).toEqual(['no_topic']);
    // Another teacher (the other class's) sees none of them.
    const other = await homeAt(x.spare, x.branch, MONDAY);
    expect(lessonRows(other).map((one) => one.lessonId)).not.toContain(x.first);
    expect(lessonRows(other).map((one) => one.lessonId)).not.toContain(x.third);
  });

  it('leaves a cancelled lesson out, and counts a substituted lesson for the substitute, not the teacher replaced', async () => {
    const x = await scene();
    await t.database.migrator
      .updateTable('lessons')
      .set({ cancel_cause: 'reason', cancel_reason: 'A school trip' })
      .where('id', '=', x.first)
      .execute();
    await substitute(x.branch, x.third, x.spareTeacher.staffId, x.teacher.staffId, x.vice);
    const owner = await homeAt(x.owner, x.branch, MONDAY);
    expect(lessonRows(owner).map((one) => one.lessonId)).toEqual([x.second]);
    const spare = await homeAt(x.spare, x.branch, MONDAY);
    expect(lessonRows(spare).map((one) => one.lessonId)).toContain(x.third);
    // On today's list of the teacher replaced the lesson stays, with no facts of the substitute.
    expect(owner.lessons.find((one) => one.id === x.third)?.missing).toBeNull();
    expect(spare.lessons.find((one) => one.id === x.third)?.missing).not.toBeNull();
  });

  it('says a lesson is about to lock exactly 48 hours before its lock, not a moment earlier', async () => {
    const x = await scene();
    // The 26th locks at 00:00 on 3 November.
    const at = async (moment: string) =>
      rowOf(await homeAt(x.owner, x.branch, moment), x.third)?.aboutToLock;
    expect(await at('2026-11-01T00:00:00+05:00')).toBe(true);
    expect(await at('2026-10-31T23:59:59.999+05:00')).toBe(false);
    // Today's list says the same (the reminders' rule).
    const monday = await homeAt(x.owner, x.branch, '2026-10-26T12:00:00+05:00');
    expect(monday.lessons.find((one) => one.id === x.third)?.aboutToLock).toBe(false);
  });

  it("follows each branch's own edit period for a teacher of two branches", async () => {
    const x = await scene({ editDays: 7 });
    // Its day starts at 10:00: the teacher's lessons there never meet the 08:00 ones here.
    const y = await scene({ editDays: 3, startTime: '10:00' });
    await t.database.migrator
      .insertInto('staff_branches')
      .values({ staff_id: x.teacher.staffId, branch_id: y.branch, is_main: false })
      .execute();
    // The teacher substitutes there on the 26th: the lesson counts for them (`lessonsCounted`).
    await substitute(y.branch, y.third, x.teacher.staffId, y.teacher.staffId, y.vice);
    await give(x.owner, { role: 'teacher', branchId: y.branch });
    const home = await homeAt(x.owner, x.branch, MONDAY);
    const here = rowOf(home, x.third);
    const there = rowOf(home, y.third);
    expect(here?.branch.id).toBe(x.branch);
    expect(there?.branch.id).toBe(y.branch);
    // 7 edit days here, 3 there.
    expect(here?.locksAt).toBe(new Date('2026-11-03T00:00:00+05:00').toISOString());
    expect(there?.locksAt).toBe(new Date('2026-10-30T00:00:00+05:00').toISOString());
    // Within 48 hours of the lock there, not here.
    const thursday = await homeAt(x.owner, x.branch, '2026-10-28T00:00:00+05:00');
    expect(rowOf(thursday, y.third)?.aboutToLock).toBe(true);
    expect(rowOf(thursday, x.third)?.aboutToLock).toBe(false);
  });

  it('offers "Ask to edit" only where the request route takes a request, and the route agrees', async () => {
    const x = await scene();
    const home = await homeAt(x.owner, x.branch);
    // The 12th and the 19th are locked; the 26th is open.
    expect(rowOf(home, x.first)).toMatchObject({ locked: true, canAsk: true, unlock: null });
    expect(rowOf(home, x.second)).toMatchObject({ locked: true, canAsk: true, unlock: null });
    expect(rowOf(home, x.third)).toMatchObject({ locked: false, canAsk: false });
    // A request on a canAsk lesson is taken; then it waits: no second one.
    const sent = await requested(x, x.second);
    const waiting = await homeAt(x.owner, x.branch);
    expect(rowOf(waiting, x.second)).toMatchObject({
      canAsk: false,
      unlock: { status: 'sent', openUntil: null },
    });
    await as(x.owner, x.branch, async (calls) => {
      expect(
        codeOf(await calls.post(`/api/journal/lessons/${x.second}/unlocks`, { reason: 'Again' })),
      ).toBe('journal_unlock_waiting');
      // The open lesson is refused by the route as well.
      expect(
        codeOf(await calls.post(`/api/journal/lessons/${x.third}/unlocks`, { reason: 'Open' })),
      ).toBe('journal_not_locked');
    });
    // Approved for 2 days: open, no second request.
    ok(await decide(x, sent.id, { decision: 'approve', days: 2, version: 1 }));
    const open = await homeAt(x.owner, x.branch);
    expect(rowOf(open, x.second)).toMatchObject({
      canAsk: false,
      unlock: {
        status: 'approved',
        openUntil: new Date('2026-10-30T00:00:00+05:00').toISOString(),
      },
    });
    await as(x.owner, x.branch, async (calls) => {
      expect(
        codeOf(await calls.post(`/api/journal/lessons/${x.second}/unlocks`, { reason: 'Again' })),
      ).toBe('journal_not_locked');
    });
    // Read at its end, the approved edit is over: no unlock, and a request may be sent again.
    const ended = await homeAt(x.owner, x.branch, '2026-10-30T00:00:00+05:00');
    expect(rowOf(ended, x.second)).toMatchObject({ unlock: null, canAsk: true });
    expect(ended.unlocks.map((one) => one.id)).not.toContain(sent.id);
  });

  it('gives no "Ask to edit" in a closed quarter, to a person out today, or to a role that sends no request', async () => {
    const closed = await scene();
    await closeQuarter(t.database, {
      branchId: closed.branch,
      quarterId: closed.q1,
      accountId: closed.vice.account.id,
    });
    const afterClose = await homeAt(closed.owner, closed.branch, '2026-11-10T12:00:00+05:00');
    expect(rowOf(afterClose, closed.first)).toMatchObject({ locked: true, canAsk: false });
    await as(
      closed.owner,
      closed.branch,
      async (calls) => {
        expect(
          codeOf(
            await calls.post(`/api/journal/lessons/${closed.first}/unlocks`, { reason: 'Late' }),
          ),
        ).toBe('quarter_closed');
      },
      '2026-11-10T12:00:00+05:00',
    );

    const out = await scene();
    expect(await mayAsk(out.branch, out.owner.account.id, out.first)).toBe(true);
    // Inactive from today: the active row ends where the inactive one begins.
    await t.database.migrator
      .updateTable('staff_statuses')
      .set({ valid_until: '2026-10-27' })
      .where('staff_id', '=', out.teacher.staffId)
      .where('valid_until', 'is', null)
      .execute();
    await t.database.migrator
      .insertInto('staff_statuses')
      .values({ staff_id: out.teacher.staffId, status: 'inactive', valid_from: '2026-10-27' })
      .execute();
    // An inactive person is signed out, so the rule is read through the function the home
    // calls (`.claude/rules/api.md`: a refusal reached through the service).
    expect(await mayAsk(out.branch, out.owner.account.id, out.first)).toBe(false);

    // The Principal reads requests but sends none (`journal_unlocks` view, not create).
    const principal = await scene({ role: 'principal' });
    const read = await homeAt(principal.owner, principal.branch);
    expect(rowOf(read, principal.first)).toMatchObject({ locked: true, canAsk: false });
  });

  it("lists the caller's own waiting and open requests, never a refused, withdrawn or ended one, or another person's", async () => {
    const x = await scene();
    const waiting = await requested(x, x.first);
    const approved = await requested(x, x.second);
    ok(await decide(x, approved.id, { decision: 'approve', days: 2, version: 1 }));
    const home = await homeAt(x.owner, x.branch);
    const byId = (a: readonly unknown[], b: readonly unknown[]) =>
      String(a[0]).localeCompare(String(b[0]));
    expect(
      home.unlocks.map((one) => [one.id, one.status, one.target, one.lessonId]).sort(byId),
    ).toEqual(
      [
        [approved.id, 'approved', 'lesson', x.second],
        [waiting.id, 'sent', 'lesson', x.first],
      ].sort(byId),
    );
    expect(home.unlocks.find((one) => one.id === approved.id)?.openUntil).toBe(
      new Date('2026-10-30T00:00:00+05:00').toISOString(),
    );
    expect(home.unlocks.every((one) => one.branch.id === x.branch)).toBe(true);
    // Another teacher of the branch reads none of them.
    expect((await homeAt(x.spare, x.branch)).unlocks).toEqual([]);

    // Refused and withdrawn requests leave the list.
    ok(await decide(x, waiting.id, { decision: 'refuse', reason: null, version: 1 }));
    const y = await scene();
    const withdrawn = await requested(y, y.first);
    ok(
      await as(y.owner, y.branch, (calls) =>
        calls.post(`/api/journal/unlocks/${withdrawn.id}/withdraw`, { version: 1 }),
      ),
    );
    expect((await homeAt(x.owner, x.branch)).unlocks.map((one) => one.id)).toEqual([approved.id]);
    expect((await homeAt(y.owner, y.branch)).unlocks).toEqual([]);
    expect(rowOf(await homeAt(x.owner, x.branch), x.first)?.unlock).toBeNull();
    // At its end the approved one leaves too.
    expect((await homeAt(x.owner, x.branch, '2026-10-30T00:00:00+05:00')).unlocks).toEqual([]);
  });

  it('reads no request where the role does not read them, and still lists the lessons (the Head Tutor)', async () => {
    // A Teacher until Tuesday noon, who sent a request then; the Head Tutor from then on.
    const x = await scene();
    const sent = await requested(x, x.first);
    // As a Teacher the request is read.
    expect((await homeAt(x.owner, x.branch)).unlocks.map((one) => one.id)).toEqual([sent.id]);
    await as(x.owner, x.branch, async () => {
      await t.kit.endRole(x.ownerRole.id, x.vice.account.id, x.branch);
    });
    await give(x.owner, { role: 'head_tutor', branchId: x.branch });
    const home = await homeAt(x.owner, x.branch, '2026-10-27T13:00:00+05:00');
    expect(home.unlocks).toEqual([]);
    // The journal is read: the lessons are listed, with no request and no "Ask to edit".
    expect(rowOf(home, x.first)).toMatchObject({ unlock: null, canAsk: false });
  });

  it('leaves out the unfinished lessons, requests and time zone of a branch where the caller holds no role', async () => {
    const x = await scene();
    // Its day starts at 10:00: the teacher's lessons there never meet the 08:00 ones here.
    const y = await scene({ startTime: '10:00' });
    await t.database.migrator
      .insertInto('staff_branches')
      .values({ staff_id: x.teacher.staffId, branch_id: y.branch, is_main: false })
      .execute();
    // The caller substituted there on the 12th: a held lesson that counts for them, locked
    // (7 edit days) and unfinished, with a request of theirs waiting, sent while a Teacher there.
    await substitute(y.branch, y.first, x.teacher.staffId, y.teacher.staffId, y.vice);
    const yRole = await give(x.owner, { role: 'teacher', branchId: y.branch });
    const there = journalUnlockSchema.parse(
      ok(
        await as(x.owner, y.branch, (calls) =>
          calls.post(`/api/journal/lessons/${y.first}/unlocks`, { reason: 'I was ill that week' }),
        ),
        201,
      ),
    );
    const here = await requested(x, x.first);
    // From Tuesday noon the caller holds no role in y.
    await as(x.owner, y.branch, async () => {
      await t.kit.endRole(yRole.id, y.vice.account.id, y.branch);
    });

    const home = await homeAt(x.owner, x.branch, '2026-10-27T13:00:00+05:00');
    // This branch's rows are read (the test can fail).
    expect(rowOf(home, x.first)).toMatchObject({ locked: true, branch: { id: x.branch } });
    expect(home.unlocks.map((one) => one.id)).toEqual([here.id]);
    expect(Object.keys(home.timeZones)).toEqual([x.branch]);
    // Nothing of y: no row, no request, no time zone.
    expect(rowOf(home, y.first)).toBeUndefined();
    expect(home.unfinished.some((one) => one.branch.id === y.branch)).toBe(false);
    expect(home.unlocks.map((one) => one.id)).not.toContain(there.id);

    // The same rows come in once a role there reads them: only the role kept them out.
    await t.kit.giveRole(x.owner.account.id, {
      role: 'teacher',
      branchId: y.branch,
      validFrom: new Date('2026-10-27T13:30:00+05:00'),
    });
    const again = await homeAt(x.owner, x.branch, '2026-10-27T14:00:00+05:00');
    expect(rowOf(again, y.first)).toMatchObject({ locked: true, branch: { id: y.branch } });
    expect(again.unlocks.map((one) => one.id)).toContain(there.id);
    expect(Object.keys(again.timeZones).sort()).toEqual([x.branch, y.branch].sort());
  });

  it('offers "Ask to edit" by the role of each branch: a Teacher here, a Principal there', async () => {
    const x = await scene();
    const y = await scene({ startTime: '10:00' });
    await t.database.migrator
      .insertInto('staff_branches')
      .values({ staff_id: x.teacher.staffId, branch_id: y.branch, is_main: false })
      .execute();
    // A locked, unfinished lesson that counts for the caller in each branch.
    await substitute(y.branch, y.first, x.teacher.staffId, y.teacher.staffId, y.vice);
    // The Principal reads the journal and requests there, and sends none (`journal_unlocks`
    // view, not create).
    await give(x.owner, { role: 'principal', branchId: y.branch });
    const home = await homeAt(x.owner, x.branch);
    expect(rowOf(home, x.first)).toMatchObject({ locked: true, canAsk: true });
    expect(rowOf(home, y.first)).toMatchObject({
      locked: true,
      canAsk: false,
      branch: { id: y.branch },
    });
    // The request route agrees: the lesson is the caller's, the role sends none there.
    await as(x.owner, y.branch, async (calls) => {
      expect(
        (await calls.post(`/api/journal/lessons/${y.first}/unlocks`, { reason: 'Ill' })).status,
      ).toBe(403);
    });
  });

  it("lists the acting teacher's lesson of a vacancy's journal, and not a lesson outside the period", async () => {
    const x = await scene();
    // From the 19th the class's maths is a vacancy's; the spare teacher acts for it on the 19th.
    const vacancy = await load.vacancy(x.branch, {
      subjects: [{ subject: x.subject, grades: [7] }],
    });
    const version = await load.version(x.branch, x.year, { startsOn: '2026-10-19' });
    await load.row({
      branch_id: x.branch,
      version_id: version,
      class_id: x.classId,
      subject_id: x.subject,
      teacher_id: vacancy,
      lessons_per_week: 1,
    });
    await load.row({
      branch_id: x.branch,
      version_id: version,
      class_id: x.otherClass,
      subject_id: x.subject,
      teacher_id: x.otherTeacher.staffId,
      lessons_per_week: 1,
    });
    await load.setVersion(version, 'published');
    expect(rowOf(await homeAt(x.spare, x.branch), x.second)).toBeUndefined();
    await t.database.migrator
      .insertInto('journal_acting_teachers')
      .values({
        branch_id: x.branch,
        journal_id: x.journal,
        vacancy_id: vacancy,
        person_id: x.spareTeacher.staffId,
        valid_from: '2026-10-19',
        valid_until: '2026-10-20',
        given_by: x.vice.account.id,
      })
      .execute();
    const home = await homeAt(x.spare, x.branch);
    expect(rowOf(home, x.second)).toMatchObject({ journalId: x.journal, locked: true });
    // The 12th stays its teacher's; the 26th is outside the period.
    expect(rowOf(home, x.first)).toBeUndefined();
    expect(rowOf(home, x.third)).toBeUndefined();
  });

  it('leaves out a complete lesson of an ungraded subject that has no topic (topics of graded subjects only)', async () => {
    const owner = await account();
    const s = await publishedScene(t, load, { accounts: { teacher: owner.account.id } });
    await setEditDays(t.database.migrator, s.branch, 7);
    await give(owner, { role: 'teacher', branchId: s.branch });
    const [first, , third] = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('subject_id', '=', s.subject)
        .orderBy('starts_at')
        .execute()
    ).map((row) => row.id);
    if (first === undefined || third === undefined) throw new Error('No lessons.');
    const ali = await student(s.branch, s.classId, 'Karimov');
    await as(owner, s.branch, async (calls) => {
      ok(await mark(calls, third, ali));
    });
    const home = await homeAt(owner, s.branch);
    // Marked, no topic, an attendance-only journal: complete and not unfinished.
    expect(rowOf(home, third)).toBeUndefined();
    // The 12th lacks its attendance: listed (the test can fail).
    expect(rowOf(home, first)).toMatchObject({ missing: { unmarked: 1 } });
  });

  it('lists a cancelled lesson of tomorrow with its cause', async () => {
    const x = await scene();
    const SUNDAY = '2026-10-25T12:00:00+05:00';
    ok(
      await as(
        x.vice,
        x.branch,
        (calls) =>
          calls.post(`/api/timetable/lessons/${x.third}/cancel`, { reason: 'School trip' }),
        SUNDAY,
      ),
    );
    const home = await homeAt(x.owner, x.branch, SUNDAY);
    expect(home.tomorrow).toBe('2026-10-26');
    expect(home.lessons.find((one) => one.id === x.third)).toMatchObject({
      today: false,
      cancelCause: 'reason',
      cancelReason: 'School trip',
    });
  });

  it("names the journal of a lesson's request and of a rating exam's request, with its quarter", async () => {
    const x = await scene({ rating: true });
    const ratingBase = `/api/journal/journals/${x.journal}/rating/${x.q1}`;
    // The rating exam on the 19th: locked from the 27th (7 edit days).
    await as(
      x.owner,
      x.branch,
      async (calls) => {
        ok(await calls.put(`${ratingBase}/date`, { date: '2026-10-19', version: null }));
      },
      '2026-10-26T23:59:00+05:00',
    );
    const rating = journalUnlockSchema.parse(
      ok(
        await as(x.owner, x.branch, (calls) =>
          calls.post(`${ratingBase}/unlocks`, { reason: 'Retake day' }),
        ),
        201,
      ),
    );
    const lesson = await requested(x, x.first);
    const home = await homeAt(x.owner, x.branch);
    expect(home.unlocks.find((one) => one.id === rating.id)).toMatchObject({
      target: 'rating',
      lessonId: null,
      journalId: x.journal,
      quarterId: x.q1,
      date: '2026-10-19',
      status: 'sent',
    });
    expect(home.unlocks.find((one) => one.id === lesson.id)).toMatchObject({
      target: 'lesson',
      lessonId: x.first,
      journalId: x.journal,
    });
    expect(rowOf(home, x.first)?.journalId).toBe(x.journal);
  });

  it('reads the rating exam row in the last 14 days of the quarter, not before, ordered by its end', async () => {
    const x = await scene({ rating: true });
    const ratings = (home: TeachingHome) =>
      home.unfinished.flatMap((one: HomeUnfinished) => (one.kind === 'rating' ? [one] : []));
    expect(ratings(await homeAt(x.owner, x.branch, '2026-10-17T12:00:00+05:00'))).toEqual([]);
    const home = await homeAt(x.owner, x.branch, '2026-10-18T12:00:00+05:00');
    expect(ratings(home)).toMatchObject([
      { journalId: x.journal, quarterId: x.q1, quarterEnd: '2026-10-31', count: 1 },
    ]);
    // The 12th (not locked until the 20th) before the quarter's end on the 31st.
    expect(home.unfinished.map((one) => (one.kind === 'rating' ? 'rating' : one.lessonId))).toEqual(
      [x.first, 'rating'],
    );
  });

  it("reads tomorrow's lessons, and on a Sunday the Monday of the next week", async () => {
    const x = await scene();
    const sunday = await homeAt(x.owner, x.branch, '2026-10-25T12:00:00+05:00');
    expect(sunday.tomorrow).toBe('2026-10-26');
    expect(sunday.lessons.map((one) => [one.id, one.today, one.date])).toEqual([
      [x.third, false, '2026-10-26'],
    ]);
    // On the Saturday the Sunday has no lessons.
    const saturday = await homeAt(x.owner, x.branch, '2026-10-24T12:00:00+05:00');
    expect(saturday.lessons).toEqual([]);
  });

  it('counts the school days left in the quarter from today, without a day off or the weekend, and none in the holidays', async () => {
    const x = await scene();
    // Tuesday 27 to Saturday 31 October: Tuesday to Friday are school days (4).
    expect((await homeAt(x.owner, x.branch)).quarter).toEqual({
      number: 1,
      endDate: '2026-10-31',
      schoolDaysLeft: 4,
    });
    await t.database.migrator
      .insertInto('calendar_entries')
      .values({
        branch_id: x.branch,
        kind: 'day_off',
        name: 'Founders’ Day',
        first_date: '2026-10-29',
        last_date: '2026-10-29',
      })
      .execute();
    expect((await homeAt(x.owner, x.branch)).quarter?.schoolDaysLeft).toBe(3);
    // The last school day counts itself.
    expect(
      (await homeAt(x.owner, x.branch, '2026-10-30T12:00:00+05:00')).quarter?.schoolDaysLeft,
    ).toBe(1);
    // Between quarter 1 (to 31 October) and quarter 2 (from 9 November).
    expect((await homeAt(x.owner, x.branch, '2026-11-03T12:00:00+05:00')).quarter).toBeNull();
  });
});
