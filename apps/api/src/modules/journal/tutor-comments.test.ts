import {
  BRANCH_HEADER,
  TUTOR_COMMENT_NOTE_MAX,
  journalCommentSchema,
  studentCommentsClassSchema,
  studentCommentsSchema,
  tutorCommentSchema,
  tutorCommentsSchema,
  type TutorComment,
  type TutorComments,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import {
  OWN_CLASS_CASES,
  endTestSuperAdmins,
  gradeOf,
  ownRoleOf,
} from '../../testing/own-class-cases.js';
import { closeQuarter } from '../../testing/closing-kit.js';
import { publishedScene } from '../../testing/published-scene.js';

/** Monday 26 October 2026, 10:00 in Tashkent. */
const MOMENT = '2026-10-26T10:00:00+05:00';
const LIST = '/api/journal/tutor-comments';
const resolvePath = (id: string) => `${LIST}/${id}/resolve`;

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const INSUFFICIENT_PRIVILEGE = '42501';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ??
  `status ${String(response.status)}`;

async function refusal(work: Promise<unknown>): Promise<{ code?: string; constraint?: string }> {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; constraint?: string };
  }
  throw new Error('The database did not refuse it.');
}

// All names are invented. Task 11.59: the comments for the tutor (`07`, Entering data, Comments;
// `08`, the Tutor row; the owner, 10 December 2026): a teacher's comment "for the tutor" is open
// until the Tutor or Class teacher of the student's class today resolves it with a note.
describe('the comments for the tutor', () => {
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
    post: (path: string, body: object) => Promise<Response>;
    put: (path: string, body: object) => Promise<Response>;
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
        post: (path, body) => t.post(path, branch, body, browser.cookie),
        put: (path, body) => t.put(path, branch, body, browser.cookie),
      });
    } finally {
      t.clock.set(START);
    }
  }

  const readList = (response: Response): TutorComments => {
    expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(200);
    return tutorCommentsSchema.parse(response.body);
  };
  const readResolved = (response: Response): TutorComment => {
    expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(200);
    return tutorCommentSchema.parse(response.body);
  };

  const student = async (branch: string, classId: string, last: string): Promise<string> => {
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const id = await members.student(branch, {
      startsOn: '2026-09-01',
      grade: await gradeOf(t.database.migrator, classId),
    });
    await t.database.migrator
      .updateTable('students')
      .set({ first_name: 'Sardor', last_name: last })
      .where('id', '=', id)
      .execute();
    await members.member({ branch, classId, studentId: id, from: '2026-09-01' });
    return id;
  };

  /** The Tutor (or Class teacher) of the class from 1 September, or an acting one for October. */
  async function tutorOf(
    branch: string,
    classId: string,
    kind: 'tutor' | 'acting' = 'tutor',
  ): Promise<Browser> {
    const browser = await account();
    const assignment = await t.kit.giveRole(browser.account.id, {
      role: ownRoleOf(await gradeOf(t.database.migrator, classId)),
      branchId: branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    await load.classes.person(branch, ['uz'], { accountId: browser.account.id });
    await load.classes.tutorRow(
      branch,
      classId,
      assignment.id,
      kind === 'acting'
        ? {
            kind,
            from: new Date('2026-10-01T00:00:00+05:00'),
            until: new Date('2026-11-01T00:00:00+05:00'),
          }
        : {},
    );
    return browser;
  }

  /** A comment written past the routes at `at` (the journal's triggers take `app.now`). */
  const comment = (
    s: { branch: string },
    input: {
      studentId: string;
      lessonId: string;
      target?: 'note' | 'mark';
      body?: string | null;
      visibility?: 'staff' | 'parents' | 'tutor';
      at: string;
      by: string;
    },
  ) =>
    t.database.migrator.transaction().execute(async (transaction) => {
      await sql`select set_config('app.now', ${input.at}, true)`.execute(transaction);
      const row = await transaction
        .insertInto('journal_comments')
        .values({
          branch_id: s.branch,
          student_id: input.studentId,
          target: input.target ?? 'note',
          lesson_id: input.lessonId,
          body: input.body === undefined ? 'Sleeps in class' : input.body,
          visibility: input.visibility ?? 'tutor',
          version: 1,
          changed_by: input.by,
          changed_how: 'entry',
          changed_at: new Date(input.at),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return row.id;
    });

  /**
   * A branch with a published timetable (maths of class A and of class B on Mondays), Anvar and
   * Botir in class A, Gulnora in class B, and a teacher with a signed-in account who teaches
   * class A. Comments for the tutor: on Anvar on 12 October (the oldest) and 19 October, on Botir at
   * the lesson of 12 October (written on the 19th), on Gulnora on 12 October; a staff-only one on
   * Anvar and a cleared one on Botir.
   */
  async function scene(input: { grade?: number } = {}) {
    const writer = await account();
    const s = await publishedScene(t, load, {
      graded: true,
      grade: input.grade ?? 7,
      accounts: { teacher: writer.account.id },
    });
    const anvar = await student(s.branch, s.classId, 'Abdullayev');
    const botir = await student(s.branch, s.classId, 'Boboyev');
    const gulnora = await student(s.branch, s.otherClass, 'Gulomova');
    const lessonsOf = async (classId: string) => {
      const found = await t.database.migrator
        .selectFrom('lessons')
        .select(['id', 'lesson_date'])
        .where('class_id', '=', classId)
        .where('lesson_date', 'in', ['2026-10-12', '2026-10-19'])
        .orderBy('lesson_date')
        .execute();
      const [first, second] = found;
      if (first === undefined || second === undefined) throw new Error('No lessons.');
      return [first.id, second.id] as const;
    };
    const [first, second] = await lessonsOf(s.classId);
    const [otherFirst] = await lessonsOf(s.otherClass);
    const by = writer.account.id;
    const oldest = await comment(s, {
      studentId: anvar,
      lessonId: first,
      body: 'Did not bring the textbook again',
      at: '2026-10-12T09:00:00+05:00',
      by,
    });
    const anvarLater = await comment(s, {
      studentId: anvar,
      lessonId: second,
      body: 'Sleeps in class',
      at: '2026-10-19T09:00:00+05:00',
      by,
    });
    const botirs = await comment(s, {
      studentId: botir,
      lessonId: first,
      body: 'Was rude to a classmate',
      at: '2026-10-19T09:10:00+05:00',
      by,
    });
    const gulnoras = await comment(s, {
      studentId: gulnora,
      lessonId: otherFirst,
      body: 'Often late',
      at: '2026-10-12T10:00:00+05:00',
      by,
    });
    const staffOnly = await comment(s, {
      studentId: anvar,
      lessonId: first,
      target: 'mark',
      visibility: 'staff',
      body: 'Late by ten minutes',
      at: '2026-10-12T09:05:00+05:00',
      by,
    });
    const cleared = await comment(s, {
      studentId: botir,
      lessonId: first,
      target: 'mark',
      body: null,
      at: '2026-10-12T09:06:00+05:00',
      by,
    });
    return {
      ...s,
      writer,
      anvar,
      botir,
      gulnora,
      first,
      second,
      oldest,
      anvarLater,
      botirs,
      gulnoras,
      staffOnly,
      cleared,
    };
  }

  /** Every resolution and every audit entry of the school, to compare before and after. */
  const written = async () => ({
    resolutions: await t.database.migrator
      .selectFrom('journal_comment_resolutions')
      .selectAll()
      .orderBy('id')
      .execute(),
    comments: await t.database.migrator
      .selectFrom('journal_comments')
      .selectAll()
      .orderBy('id')
      .execute(),
    audit: await t.database.migrator.selectFrom('audit_log').select('id').orderBy('id').execute(),
  });

  /** A Super Admin whose role is given first (a role given writes an audit entry). */
  async function superAdminOf(branch: string): Promise<Browser> {
    const browser = await account();
    await as(branch, browser, [{ role: 'super_admin' }], () => Promise.resolve());
    return browser;
  }

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
  });

  afterEach(async () => {
    await endTestSuperAdmins(t.database.migrator, t.adminAssignment);
  });

  afterAll(async () => {
    await t.close();
  });

  describe.each(OWN_CLASS_CASES)('with a %s', (_who, grade) => {
    it('lists the open comments for the tutor of own classes only, oldest first', async () => {
      const s = await scene({ grade });
      const tutor = await tutorOf(s.branch, s.classId);
      const otherTutor = await tutorOf(s.branch, s.otherClass);
      const className = await t.database.migrator
        .selectFrom('classes')
        .select(['grade', 'name'])
        .where('id', '=', s.classId)
        .executeTakeFirstOrThrow();
      await as(s.branch, tutor, [], async ({ get }) => {
        const list = readList(await get(LIST));
        // Never the staff-only one, the cleared one or another class's.
        expect(list.comments.map((one) => one.id)).toEqual([s.oldest, s.anvarLater, s.botirs]);
        const [oldest] = list.comments;
        expect(oldest).toMatchObject({
          id: s.oldest,
          version: 1,
          target: 'note',
          body: 'Did not bring the textbook again',
          visibility: 'tutor',
          resolution: null,
          date: '2026-10-12',
          student: { id: s.anvar, firstName: 'Sardor', lastName: 'Abdullayev' },
          class: { id: s.classId },
          changedBy: { accountId: s.writer.account.id },
        });
        expect(oldest?.class.name).toContain(className.name);
      });
      await as(s.branch, otherTutor, [], async ({ get }) => {
        expect(readList(await get(LIST)).comments.map((one) => one.id)).toEqual([s.gulnoras]);
      });
      // The Super Admin has the area by the table's rule and no own class: nothing to list.
      await as(s.branch, await superAdminOf(s.branch), [], async ({ get }) => {
        expect(readList(await get(LIST)).comments).toEqual([]);
      });
    });

    it('resolves for the Tutor or Class teacher of the student’s class today only', async () => {
      const s = await scene({ grade });
      const tutor = await tutorOf(s.branch, s.classId);
      const otherTutor = await tutorOf(s.branch, s.otherClass);
      const admin = await superAdminOf(s.branch);
      // The roles outside the area, given before the count (a role given writes an audit entry).
      const outside: Browser[] = [];
      for (const role of ['teacher', 'head_tutor', 'academic_vice_principal'] as const) {
        const browser = await account();
        await as(s.branch, browser, [{ role, branchId: s.branch }], () => Promise.resolve());
        outside.push(browser);
      }
      const before = await written();
      // Another class's Tutor, and the Super Admin, whom the guard lets in: the route refuses.
      for (const browser of [otherTutor, admin]) {
        await as(s.branch, browser, [], async ({ post }) => {
          const refused = await post(resolvePath(s.oldest), { version: 1, note: 'Spoke to him' });
          expect([refused.status, codeOf(refused)]).toEqual([403, 'tutor_comment_scope']);
        });
      }
      // The roles outside the area: the guard refuses.
      for (const browser of outside) {
        await as(s.branch, browser, [], async ({ post }) => {
          expect((await post(resolvePath(s.oldest), { version: 1, note: 'x' })).status).toBe(403);
        });
      }
      expect(await written()).toEqual(before);

      const resolved = await as(s.branch, tutor, [], async ({ post, get }) => {
        const answer = readResolved(
          await post(resolvePath(s.oldest), { version: 1, note: '  Spoke to his parents  ' }),
        );
        expect(readList(await get(LIST)).comments.map((one) => one.id)).toEqual([
          s.anvarLater,
          s.botirs,
        ]);
        const again = await post(resolvePath(s.oldest), { version: 1, note: 'Twice' });
        expect([again.status, codeOf(again)]).toEqual([409, 'tutor_comment_resolved']);
        return answer;
      });
      expect(resolved).toMatchObject({
        id: s.oldest,
        visibility: 'tutor',
        resolution: { note: 'Spoke to his parents', resolvedAt: new Date(MOMENT).toISOString() },
      });
      expect(resolved.resolution?.resolvedBy).not.toBeNull();
      const entries = await t.entries('journal.comment_resolve', s.oldest);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        actor_id: tutor.account.id,
        branch_id: s.branch,
        record_type: 'journal_comment',
        new_value: { note: 'Spoke to his parents', version: 1 },
      });
    });
  });

  it('answers the scope refusal before any refusal that tells the comment’s state', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    const otherTutor = await tutorOf(s.branch, s.otherClass);
    const admin = await superAdminOf(s.branch);
    await as(s.branch, tutor, [], async ({ post }) => {
      readResolved(await post(resolvePath(s.botirs), { version: 1, note: 'Talked it over' }));
    });
    const before = await written();
    for (const browser of [otherTutor, admin]) {
      await as(s.branch, browser, [], async ({ post }) => {
        for (const [id, version] of [
          [s.staffOnly, 1],
          [s.cleared, 1],
          [s.oldest, 2],
          [s.botirs, 1],
        ] as const) {
          const refused = await post(resolvePath(id), { version, note: 'Done' });
          expect([refused.status, codeOf(refused)], id).toEqual([403, 'tutor_comment_scope']);
        }
      });
    }
    expect(await written()).toEqual(before);
  });

  it('refuses a second resolution sent at the same moment as resolved already', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    const response = await as(s.branch, tutor, [], async ({ post }) => {
      let pending: Promise<Response> | undefined;
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
        await transaction
          .insertInto('journal_comment_resolutions')
          .values({
            branch_id: s.branch,
            comment_id: s.oldest,
            comment_version: 1,
            note: 'Resolved in another tab',
            resolved_by: tutor.account.id,
            resolved_at: new Date(0),
          })
          .execute();
        const pid = (
          await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)
        ).rows[0]?.pid;
        // Started now, not when awaited (`.claude/rules/api.md`).
        pending = new Promise<Response>((resolve, reject) => {
          post(resolvePath(s.oldest), { version: 1, note: 'Spoke to him' }).then(resolve, reject);
        });
        for (let tries = 0; ; tries += 1) {
          const waiting = await sql<{ pid: number }>`
            select a.pid from pg_stat_activity a
            where a.datname = current_database() and ${pid}::int = any(pg_blocking_pids(a.pid))
          `.execute(t.database.migrator);
          if (waiting.rows.length > 0) break;
          if (tries > 400) throw new Error('The route never waited for the held resolution.');
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
      });
      if (pending === undefined) throw new Error('The route was not called.');
      return pending;
    });
    expect([response.status, codeOf(response)]).toEqual([409, 'tutor_comment_resolved']);
    expect(await t.entries('journal.comment_resolve', s.oldest)).toEqual([]);
  });

  it('waits for a change of the comment by its writer, then refuses the version read as changed', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    const response = await as(s.branch, tutor, [], async ({ post }) => {
      let pending: Promise<Response> | undefined;
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
        // The writer's change of the text, held open: a new version (0120).
        await transaction
          .updateTable('journal_comments')
          .set({
            body: 'Did not bring the textbook, twice',
            changed_by: s.writer.account.id,
            changed_how: 'entry',
          })
          .where('id', '=', s.oldest)
          .execute();
        const pid = (
          await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)
        ).rows[0]?.pid;
        pending = new Promise<Response>((resolve, reject) => {
          post(resolvePath(s.oldest), { version: 1, note: 'Spoke to him' }).then(resolve, reject);
        });
        for (let tries = 0; ; tries += 1) {
          const waiting = await sql<{ pid: number }>`
            select a.pid from pg_stat_activity a
            where a.datname = current_database() and ${pid}::int = any(pg_blocking_pids(a.pid))
          `.execute(t.database.migrator);
          if (waiting.rows.length > 0) break;
          if (tries > 400) throw new Error('The route never waited for the held change.');
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
      });
      if (pending === undefined) throw new Error('The route was not called.');
      return pending;
    });
    expect([response.status, codeOf(response)]).toEqual([409, 'tutor_comment_changed']);
    expect(
      await t.database.migrator
        .selectFrom('journal_comment_resolutions')
        .select('id')
        .where('comment_id', '=', s.oldest)
        .execute(),
    ).toEqual([]);
  });

  it('gives the comment to the Tutor of the class the student is in today, and to none once the student left', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    const otherTutor = await tutorOf(s.branch, s.otherClass);
    // Dilshod: in class A until 20 October, in class B from then; a comment for the tutor at
    // class A's lesson of 12 October. Elyor: in class A until 20 October, then out of the school.
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const pupil = async (last: string) => {
      const id = await members.student(s.branch, { startsOn: '2026-09-01', grade: 7 });
      await t.database.migrator
        .updateTable('students')
        .set({ first_name: 'Sardor', last_name: last })
        .where('id', '=', id)
        .execute();
      await members.member({
        branch: s.branch,
        classId: s.classId,
        studentId: id,
        from: '2026-09-01',
        until: '2026-10-20',
        ownUntil: '2026-10-20',
      });
      return id;
    };
    const dilshod = await pupil('Davletov');
    const elyor = await pupil('Ergashev');
    await members.member({
      branch: s.branch,
      classId: s.otherClass,
      studentId: dilshod,
      from: '2026-10-20',
    });
    const moved = await comment(s, {
      studentId: dilshod,
      lessonId: s.first,
      at: '2026-10-12T09:20:00+05:00',
      by: s.writer.account.id,
    });
    const left = await comment(s, {
      studentId: elyor,
      lessonId: s.first,
      at: '2026-10-12T09:21:00+05:00',
      by: s.writer.account.id,
    });
    await as(s.branch, tutor, [], async ({ get, post }) => {
      const ids = readList(await get(LIST)).comments.map((one) => one.id);
      expect(ids).not.toContain(moved);
      expect(ids).not.toContain(left);
      for (const id of [moved, left]) {
        const refused = await post(resolvePath(id), { version: 1, note: 'Spoke to him' });
        expect([refused.status, codeOf(refused)], id).toEqual([403, 'tutor_comment_scope']);
      }
    });
    await as(s.branch, otherTutor, [], async ({ get, post }) => {
      const listed = readList(await get(LIST)).comments;
      expect(listed.map((one) => one.id)).toEqual([moved, s.gulnoras]);
      expect(listed.find((one) => one.id === moved)?.class.id).toBe(s.otherClass);
      readResolved(await post(resolvePath(moved), { version: 1, note: 'Welcomed him' }));
    });
  });

  it('lets an acting Tutor resolve while the row lasts', async () => {
    const s = await scene();
    const acting = await tutorOf(s.branch, s.classId, 'acting');
    await as(s.branch, acting, [], async ({ post, get }) => {
      expect(readList(await get(LIST)).comments.map((one) => one.id)).toEqual([
        s.oldest,
        s.anvarLater,
        s.botirs,
      ]);
      readResolved(await post(resolvePath(s.botirs), { version: 1, note: 'Talked it over' }));
    });
    // After the acting row ends (1 November), nothing is the acting Tutor's.
    await as(
      s.branch,
      acting,
      [],
      async ({ post }) => {
        const refused = await post(resolvePath(s.oldest), { version: 1, note: 'Late' });
        expect([refused.status, codeOf(refused)]).toEqual([403, 'tutor_comment_scope']);
      },
      '2026-11-02T10:00:00+05:00',
    );
  });

  it('refuses a comment changed since, cleared or not for the tutor, and an empty or long note, writing nothing', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    const before = await written();
    await as(s.branch, tutor, [], async ({ post }) => {
      for (const [id, version] of [
        [s.oldest, 2],
        [s.staffOnly, 1],
        [s.cleared, 1],
      ] as const) {
        const refused = await post(resolvePath(id), { version, note: 'Done' });
        expect([refused.status, codeOf(refused)], id).toEqual([409, 'tutor_comment_changed']);
      }
      for (const note of ['', '   ', 'x'.repeat(TUTOR_COMMENT_NOTE_MAX + 1)]) {
        expect((await post(resolvePath(s.oldest), { version: 1, note })).status).toBe(400);
      }
      expect((await post(resolvePath(s.oldest), { version: 1 })).status).toBe(400);
    });
    expect(await written()).toEqual(before);
    await as(s.branch, tutor, [], async ({ post }) => {
      readResolved(
        await post(resolvePath(s.oldest), { version: 1, note: 'x'.repeat(TUTOR_COMMENT_NOTE_MAX) }),
      );
    });
  });

  it('answers 404 for another branch’s or an unknown comment, writing nothing', async () => {
    const s = await scene();
    const elsewhere = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    const admin = await superAdminOf(s.branch);
    const before = await written();
    for (const browser of [tutor, admin]) {
      await as(s.branch, browser, [], async ({ post }) => {
        for (const id of [elsewhere.oldest, randomUUID()]) {
          const refused = await post(resolvePath(id), { version: 1, note: 'Spoke to him' });
          expect([refused.status, codeOf(refused)], id).toEqual([404, 'not_found']);
        }
      });
    }
    expect(await written()).toEqual(before);
  });

  it('writes the comment for the tutor through the journal, shows its resolution to the writer and the readers, and opens it again when the writer changes it', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    const save = (put: Calls['put'], body: string, visibility: string, version: number | null) =>
      put('/api/journal/comments', {
        on: { target: 'note', lessonId: s.second, studentId: s.botir },
        body,
        visibility,
        version,
      });
    // The teacher writes a new one at the lesson of 19 October, the day of the lesson.
    const written19 = await as(
      s.branch,
      s.writer,
      [{ role: 'teacher', branchId: s.branch }],
      async ({ put }) => {
        const saved = await save(put, 'Copied the homework', 'tutor', null);
        expect(saved.status, JSON.stringify(saved.body)).toBe(200);
        return journalCommentSchema.parse(saved.body);
      },
      '2026-10-19T12:00:00+05:00',
    );
    expect(written19).toMatchObject({ visibility: 'tutor', resolution: null });
    await as(s.branch, tutor, [], async ({ post }) => {
      readResolved(
        await post(resolvePath(written19.id), { version: written19.version, note: 'Called home' }),
      );
    });
    // The Head Tutor (every class) and the Tutor (own class) read the resolution and the counts.
    for (const [reader, roles] of [
      [await account(), [{ role: 'head_tutor' as const, branchId: s.branch }]],
      [tutor, []],
    ] as const) {
      await as(s.branch, reader, roles, async ({ get }) => {
        const tab = studentCommentsSchema.parse(
          (await get(`/api/people/students/${s.botir}/comments`)).body,
        );
        expect(tab.journal.find((one) => one.id === written19.id)?.resolution).toMatchObject({
          note: 'Called home',
        });
        const page = studentCommentsClassSchema.parse(
          (await get(`/api/people/student-comments?classId=${s.classId}`)).body,
        );
        // Botir: the scene's comment of 19 October is open, the one written here resolved.
        expect(page.students.find((one) => one.id === s.botir)?.openForTutor).toBe(1);
        expect(page.students.find((one) => one.id === s.anvar)?.openForTutor).toBe(2);
      });
    }
    // The writer reads the resolution in the journal's history route's answer of a save, and a
    // change of the text opens the comment again (`07`: "A change of the text or of the choice
    // ends the resolution").
    const changed = await as(
      s.branch,
      s.writer,
      [],
      async ({ put }) => {
        const unchanged = await save(put, 'Copied the homework', 'tutor', written19.version);
        expect(journalCommentSchema.parse(unchanged.body).resolution).toMatchObject({
          note: 'Called home',
        });
        const saved = await save(put, 'Copied the homework twice', 'tutor', written19.version);
        expect(saved.status).toBe(200);
        return journalCommentSchema.parse(saved.body);
      },
      '2026-10-19T12:10:00+05:00',
    );
    expect(changed).toMatchObject({ version: written19.version + 1, resolution: null });
    await as(s.branch, tutor, [], async ({ get }) => {
      expect(readList(await get(LIST)).comments.map((one) => one.id)).toContain(written19.id);
    });
    // Changed to staff only, it leaves the list; back to "for the tutor", it is open again.
    await as(
      s.branch,
      s.writer,
      [],
      async ({ put }) => {
        expect(
          (await save(put, 'Copied the homework twice', 'staff', changed.version)).status,
        ).toBe(200);
      },
      '2026-10-19T12:20:00+05:00',
    );
    await as(s.branch, tutor, [], async ({ get }) => {
      expect(readList(await get(LIST)).comments.map((one) => one.id)).not.toContain(written19.id);
    });
    await as(
      s.branch,
      s.writer,
      [],
      async ({ put }) => {
        expect(
          (await save(put, 'Copied the homework twice', 'tutor', changed.version + 1)).status,
        ).toBe(200);
      },
      '2026-10-19T12:30:00+05:00',
    );
    await as(s.branch, tutor, [], async ({ get }) => {
      const back = readList(await get(LIST)).comments.find((one) => one.id === written19.id);
      expect(back).toMatchObject({ version: changed.version + 2, resolution: null });
    });
  });

  it('resolves long after the lesson, in a closed quarter, whatever its edit period', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    // The quarter of the lesson closed: every entry of its journals is read only (`07`).
    const quarter = await t.database.migrator
      .selectFrom('quarters')
      .select('id')
      .where('branch_id', '=', s.branch)
      .where('start_date', '<=', '2026-10-12')
      .where('end_date', '>=', '2026-10-12')
      .executeTakeFirstOrThrow();
    await closeQuarter(t.database, {
      branchId: s.branch,
      quarterId: quarter.id,
      accountId: tutor.account.id,
      at: '2026-11-05T18:00:00+05:00',
    });
    await as(
      s.branch,
      s.writer,
      [{ role: 'teacher', branchId: s.branch }],
      async ({ put }) => {
        // The writer can no longer change the comment: the quarter is closed.
        const refused = await put('/api/journal/comments', {
          on: { target: 'note', lessonId: s.first, studentId: s.anvar },
          body: 'Changed',
          visibility: 'tutor',
          version: 1,
        });
        expect(refused.status).toBe(409);
      },
      '2027-03-01T10:00:00+05:00',
    );
    await as(
      s.branch,
      tutor,
      [],
      async ({ post }) => {
        readResolved(await post(resolvePath(s.oldest), { version: 1, note: 'Spoke to him' }));
      },
      '2027-03-01T10:00:00+05:00',
    );
  });

  describe('in the database', () => {
    const inBranch = <T>(branch: string, work: (transaction: Transaction) => Promise<T>) =>
      new Transactions(t.database.app, t.clock).run([branch], work);

    const values = (branch: string, commentId: string, by: string, version = 1, note = 'Done') => ({
      branch_id: branch,
      comment_id: commentId,
      comment_version: version,
      note,
      resolved_by: by,
      resolved_at: new Date(0),
    });

    it('takes the moment from the clock and refuses a comment not for the tutor, cleared, of another version or another branch', async () => {
      const s = await scene();
      const elsewhere = await scene();
      const by = s.writer.account.id;
      t.clock.set(MOMENT);
      try {
        const row = await inBranch(s.branch, (transaction) =>
          transaction
            .insertInto('journal_comment_resolutions')
            .values(values(s.branch, s.oldest, by))
            .returning(['resolved_at'])
            .executeTakeFirstOrThrow(),
        );
        expect(row.resolved_at).toEqual(new Date(MOMENT));
        for (const [branch, id, version] of [
          [s.branch, s.staffOnly, 1],
          [s.branch, s.cleared, 1],
          [s.branch, s.anvarLater, 2],
          [s.branch, elsewhere.oldest, 1],
        ] as const) {
          const failed = await refusal(
            inBranch(branch, (transaction) =>
              transaction
                .insertInto('journal_comment_resolutions')
                .values(values(branch, id, by, version))
                .execute(),
            ),
          );
          expect([failed.code, failed.constraint], id).toEqual([
            CHECK_VIOLATION,
            'journal_comment_resolutions_comment',
          ]);
        }
        const twice = await refusal(
          inBranch(s.branch, (transaction) =>
            transaction
              .insertInto('journal_comment_resolutions')
              .values(values(s.branch, s.oldest, by))
              .execute(),
          ),
        );
        expect([twice.code, twice.constraint]).toEqual([
          UNIQUE_VIOLATION,
          'journal_comment_resolutions_key',
        ]);
        for (const note of ['', '  ', 'x'.repeat(TUTOR_COMMENT_NOTE_MAX + 1)]) {
          const failed = await refusal(
            inBranch(s.branch, (transaction) =>
              transaction
                .insertInto('journal_comment_resolutions')
                .values(values(s.branch, s.botirs, by, 1, note))
                .execute(),
            ),
          );
          expect(failed.constraint).toBe('journal_comment_resolutions_note_check');
        }
        // Without the moment of the transaction.
        const unmoved = await refusal(
          t.database.migrator
            .insertInto('journal_comment_resolutions')
            .values(values(s.branch, s.botirs, by))
            .execute(),
        );
        expect(unmoved.constraint).toBe('journal_comment_resolutions_moment');
      } finally {
        t.clock.set(START);
      }
    });

    it('shows a branch its own resolutions only, grants no change and no delete, and goes into a forced delete’s store and back with its comment', async () => {
      const s = await scene();
      const elsewhere = await scene();
      const by = s.writer.account.id;
      t.clock.set(MOMENT);
      const row = await inBranch(s.branch, (transaction) =>
        transaction
          .insertInto('journal_comment_resolutions')
          .values(values(s.branch, s.oldest, by))
          .returning('id')
          .executeTakeFirstOrThrow(),
      );
      try {
        const seen = await inBranch(elsewhere.branch, (transaction) =>
          transaction
            .selectFrom('journal_comment_resolutions')
            .select('id')
            .where('id', '=', row.id)
            .execute(),
        );
        expect(seen).toEqual([]);
        const changed = await refusal(
          inBranch(s.branch, (transaction) =>
            transaction
              .updateTable('journal_comment_resolutions')
              .set({ note: 'Changed' })
              .where('id', '=', row.id)
              .execute(),
          ),
        );
        expect(changed.code).toBe(INSUFFICIENT_PRIVILEGE);
        const deleted = await refusal(
          inBranch(s.branch, (transaction) =>
            transaction
              .deleteFrom('journal_comment_resolutions')
              .where('id', '=', row.id)
              .execute(),
          ),
        );
        expect(deleted.code).toBe(INSUFFICIENT_PRIVILEGE);
      } finally {
        t.clock.set(START);
      }
      // Code review round 1 of #472: the resolutions of earlier versions come back too. Botir's
      // comment is resolved and then cleared; Anvar's is changed after its resolution (version 2,
      // open again) and resolved again at version 2.
      const LATER = '2026-10-26T11:00:00+05:00';
      const resolveAt = (moment: string, commentId: string, version: number, note: string) => {
        t.clock.set(moment);
        return inBranch(s.branch, (transaction) =>
          transaction
            .insertInto('journal_comment_resolutions')
            .values(values(s.branch, commentId, by, version, note))
            .returning('id')
            .executeTakeFirstOrThrow(),
        ).finally(() => {
          t.clock.set(START);
        });
      };
      const cleared = await resolveAt(MOMENT, s.botirs, 1, 'Talked it over');
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${LATER}, true)`.execute(transaction);
        await transaction
          .updateTable('journal_comments')
          .set({ body: 'Did not bring the textbook, twice', changed_by: by, changed_how: 'entry' })
          .where('id', '=', s.oldest)
          .execute();
        await transaction
          .updateTable('journal_comments')
          .set({ body: null, changed_by: by, changed_how: 'entry' })
          .where('id', '=', s.botirs)
          .execute();
      });
      const again = await resolveAt('2026-10-26T11:30:00+05:00', s.oldest, 2, 'Called home');
      // The Super Admin's forced delete of the lesson removes the comments, and their resolutions
      // with them, into the store (`06`, Protection); the restore puts all back, each resolution with
      // the moment it was written (`07`: "A resolution cannot be taken back"; 0215, 0216).
      const admin = await superAdminOf(s.branch);
      const send = (path: string, body: object) =>
        request(t.kit.server)
          .post(path)
          .set('Cookie', admin.cookie)
          .set(BRANCH_HEADER, s.branch)
          .set('Idempotency-Key', randomUUID())
          .send(body);
      const storeId = await as(s.branch, admin, [], async () => {
        const removed = await send(`/api/timetable/lessons/${s.first}/forced-delete`, {
          reason: 'Entered twice',
        });
        expect(removed.status, JSON.stringify(removed.body)).toBe(200);
        return (removed.body as { id: string }).id;
      });
      const resolutionsNow = () =>
        t.database.migrator
          .selectFrom('journal_comment_resolutions')
          .select(['id', 'comment_id', 'comment_version', 'note', 'resolved_at'])
          .where('id', 'in', [row.id, cleared.id, again.id])
          .orderBy('resolved_at')
          .orderBy('comment_id')
          .execute();
      expect(await resolutionsNow()).toEqual([]);
      await as(
        s.branch,
        admin,
        [],
        async () => {
          const restored = await send(`/api/forced-deletes/${storeId}/restore`, {});
          expect(restored.status, JSON.stringify(restored.body)).toBe(200);
        },
        '2026-10-27T10:00:00+05:00',
      );
      const expected = [
        {
          id: row.id,
          comment_id: s.oldest,
          comment_version: 1,
          note: 'Done',
          resolved_at: new Date(MOMENT),
        },
        {
          id: cleared.id,
          comment_id: s.botirs,
          comment_version: 1,
          note: 'Talked it over',
          resolved_at: new Date(MOMENT),
        },
        {
          id: again.id,
          comment_id: s.oldest,
          comment_version: 2,
          note: 'Called home',
          resolved_at: new Date('2026-10-26T11:30:00+05:00'),
        },
      ].sort(
        (one, other) =>
          one.resolved_at.getTime() - other.resolved_at.getTime() ||
          one.comment_id.localeCompare(other.comment_id),
      );
      expect(await resolutionsNow()).toEqual(expected);
    });
  });
});
