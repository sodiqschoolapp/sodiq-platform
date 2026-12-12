import {
  BRANCH_HEADER,
  REQUEST_KEY_HEADER,
  journalGridSchema,
  subjectListSchema,
  workAddedSchema,
  workSavedSchema,
  type JournalGrid,
  type Subject,
} from '@sodiq/shared';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import { publishedScene } from '../../testing/published-scene.js';

/** Tuesday 27 October 2026, noon in Tashkent: the Mondays 12, 19 and 26 October are held. */
const MOMENT = '2026-10-27T12:00:00+05:00';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ?? `status ${response.status}`;

const ok = (response: Response, status = 200): unknown => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return response.body;
};

interface Detail {
  readonly code: string;
  readonly quarter?: number;
  readonly count?: number;
  readonly mayDelete?: boolean;
}

const detailsOf = (response: Response): Detail[] =>
  (response.body as { error?: { details?: Detail[] } }).error?.details ?? [];

// All names are invented. Task 11.61, pull request #476: comments-only journals
// (docs/spec/05-classes-groups-subjects.md, Subject; docs/spec/07-journal.md, Comments-only
// journals; docs/spec/edge-cases/journal.md, Comments-only journals: "A subject with entries
// becomes comments only in week 5"), with the plan's decisions and the review's corrections.
describe('a change to comments only', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let names = 0;

  const account = async () => {
    names += 1;
    return t.kit.completeSession('Malika', `Qodirova${'a'.repeat(names % 7)}`);
  };

  type Held = Parameters<DayTemplatesKit['kit']['giveRole']>[1];
  type Browser = { cookie: string; account: { id: string } };
  interface Calls {
    get: (path: string) => Promise<Response>;
    post: (path: string, body?: object) => Promise<Response>;
    put: (path: string, body: object) => Promise<Response>;
  }

  const given = new Set<string>();

  async function as<T>(
    browser: Browser,
    branch: string,
    roles: readonly Omit<Held, 'validFrom'>[],
    work: (calls: Calls) => Promise<T>,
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
    t.clock.set(MOMENT);
    try {
      await t.database.migrator
        .updateTable('sessions')
        .set({ created_at: new Date(MOMENT), last_used_at: new Date(MOMENT) })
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

  const student = async (branch: string, classId: string, last: string) => {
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

  /** The graded scene of 6.2 (Mondays at 08:00), with its journal, lessons and two students. */
  async function scene(accounts: { teacher?: string } = {}, subject?: string) {
    const s = await publishedScene(t, load, {
      graded: true,
      accounts,
      ...(subject === undefined ? {} : { subject }),
    });
    const journal = (
      await t.database.migrator
        .selectFrom('journals')
        .select('id')
        .where('class_id', '=', s.classId)
        .executeTakeFirstOrThrow()
    ).id;
    const lessons = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('lesson_date', '>=', '2026-10-12')
        .where('lesson_date', '<=', '2026-10-26')
        .orderBy('starts_at')
        .execute()
    ).map((one) => one.id);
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
      journal,
      lessons,
      q1: quarters[0] ?? '',
      first: lessons[0] ?? '',
      ahmedov: await student(s.branch, s.classId, 'Ahmedov'),
      boboyev: await student(s.branch, s.classId, 'Boboyev'),
    };
  }

  type Scene = Awaited<ReturnType<typeof scene>>;

  const teacherIn = (s: Scene) => [{ role: 'teacher' as const, branchId: s.branch }];
  const viceIn = (s: Scene) => [{ role: 'academic_vice_principal' as const, branchId: s.branch }];
  const superAdmin = [{ role: 'super_admin' as const }];

  /** The teacher's entries of the first lesson: two marks, a classwork 5 of 10, two comments. */
  async function entries(s: Scene, teacher: Browser): Promise<{ classwork: string }> {
    return as(teacher, s.branch, teacherIn(s), async (calls) => {
      ok(
        await calls.post(`/api/journal/lessons/${s.first}/attendance`, {
          saves: [
            { studentId: s.ahmedov, mark: 1, version: null },
            { studentId: s.boboyev, mark: 0, version: null },
          ],
        }),
      );
      const added = workAddedSchema.parse(
        ok(
          await calls.post(`/api/journal/lessons/${s.first}/works`, {
            kind: 'classwork',
            title: 'Dictation',
          }),
        ),
      );
      const total = workSavedSchema.parse(
        ok(
          await calls.put(`/api/journal/lessons/${s.first}/works/total`, {
            column: { planWorkId: added.planWorkId, sourceLessonId: s.first },
            total: 10,
            version: null,
          }),
        ),
      );
      ok(
        await calls.post(`/api/journal/lessons/${s.first}/scores`, {
          saves: [{ studentId: s.ahmedov, column: { workId: total.id }, score: 5, version: null }],
        }),
      );
      ok(
        await calls.put('/api/journal/comments', {
          on: { target: 'mark', lessonId: s.first, studentId: s.ahmedov },
          body: 'Came on time',
          visibility: 'parents',
          version: null,
        }),
      );
      ok(
        await calls.put('/api/journal/comments', {
          on: { target: 'note', lessonId: s.first, studentId: s.boboyev },
          body: 'Helped a classmate',
          visibility: 'parents',
          version: null,
        }),
      );
      return { classwork: total.id };
    });
  }

  async function edit(calls: Calls, s: Scene, overrides: Record<string, unknown>) {
    const listed = subjectListSchema.parse(ok(await calls.get('/api/setup/subjects')));
    const subject = listed.subjects.find((one) => one.id === s.subject) as Subject;
    return calls.put(`/api/setup/subjects/${s.subject}`, {
      names: subject.names,
      departmentId: subject.departmentId,
      grades: subject.grades,
      colour: subject.colour,
      journalType: subject.journalType,
      ratingExam: subject.ratingExam,
      groupSubject: subject.groupSubject,
      languageRule: subject.languageRule,
      demanding: subject.demanding,
      ...overrides,
    });
  }

  const toCommentsOnly = { journalType: 'comments_only', ratingExam: false, switchesFrom: 1 };

  /** Every entry row of the subject, in every branch, as stored. */
  const stored = async (subject: string) => {
    const lessons = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('subject_id', '=', subject)
        .execute()
    ).map((one) => one.id);
    if (lessons.length === 0) return { cells: [], works: [], comments: [] };
    return {
      cells: await t.database.migrator
        .selectFrom('journal_cells')
        .selectAll()
        .where('lesson_id', 'in', lessons)
        .orderBy('id')
        .execute(),
      works: await t.database.migrator
        .selectFrom('journal_works')
        .selectAll()
        .where('lesson_id', 'in', lessons)
        .orderBy('id')
        .execute(),
      comments: await t.database.migrator
        .selectFrom('journal_comments')
        .selectAll()
        .where('lesson_id', 'in', lessons)
        .orderBy('id')
        .execute(),
    };
  };

  const auditOf = (action: string) =>
    t.database.migrator
      .selectFrom('audit_log')
      .selectAll()
      .where('action', '=', action)
      .orderBy('id')
      .execute();

  const schoolAuditOf = (action: string) =>
    t.database.migrator
      .selectFrom('audit_log_school')
      .selectAll()
      .where('action', '=', action)
      .orderBy('id')
      .execute();

  const gridOf = async (calls: Calls, s: Scene): Promise<JournalGrid> =>
    journalGridSchema.parse(
      ok(await calls.get(`/api/journal/journals/${s.journal}?quarterId=${s.q1}`)),
    );

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
  });

  afterAll(async () => {
    await t.close();
  });

  it('shows the entries per quarter and kind, then keeps them stored and hidden (Keep)', async () => {
    const owner = await account();
    const vice = await account();
    const s = await scene({ teacher: owner.account.id });
    await entries(s, owner);
    const before = await stored(s.subject);
    await as(vice, s.branch, viceIn(s), async (calls) => {
      const asked = await edit(calls, s, toCommentsOnly);
      expect(codeOf(asked)).toBe('subject_comments_only_entries');
      expect(
        detailsOf(asked).map((one) => [one.quarter, one.code, one.count, one.mayDelete]),
      ).toEqual([
        [1, 'attendance', 2, false],
        [1, 'classwork', 2, false],
      ]);
      // A number other than the one shown asks again (decision 7).
      expect(
        codeOf(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 3 } })),
      ).toBe('subject_comments_only_entries');
      ok(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 4 } }));
    });
    // Keep stores them unchanged (`edge/journal`).
    expect(await stored(s.subject)).toEqual(before);
    const [entry] = (await schoolAuditOf('subject.edit')).filter(
      (one) => one.record_id === s.subject,
    );
    expect(entry?.details).toMatchObject({
      switchesFrom: 1,
      commentsOnly: {
        choice: 'keep',
        counts: [
          { quarter: 1, kind: 'attendance', entries: 2 },
          { quarter: 1, kind: 'classwork', entries: 2 },
        ],
      },
    });
    await as(owner, s.branch, teacherIn(s), async (calls) => {
      const grid = await gridOf(calls, s);
      expect(grid.journal.commentsOnly).toBe(true);
      // No mark, no work, no figure; the note stays and the comment on a hidden mark is hidden.
      expect(grid.students.every((one) => one.cells.every((cell) => cell.mark === null))).toBe(
        true,
      );
      expect(grid.lessons.every((lesson) => lesson.works.length === 0)).toBe(true);
      expect(grid.lessons.every((lesson) => lesson.status === null)).toBe(true);
      expect(grid.students.every((one) => one.quarter?.attendance == null)).toBe(true);
      expect(
        grid.students.flatMap((one) => one.comments).map((one) => [one.target, one.body]),
      ).toEqual([['note', 'Helped a classmate']]);
      // A mark is refused; a note is written.
      expect(
        codeOf(
          await calls.post(`/api/journal/lessons/${s.lessons[1] ?? ''}/attendance`, {
            saves: [{ studentId: s.ahmedov, mark: 1, version: null }],
          }),
        ),
      ).toBe('journal_comments_only');
      expect(
        codeOf(
          await calls.post(`/api/journal/lessons/${s.lessons[1] ?? ''}/works`, {
            kind: 'classwork',
            title: 'Essay',
          }),
        ),
      ).toBe('journal_comments_only');
      ok(
        await calls.put('/api/journal/comments', {
          on: { target: 'note', lessonId: s.lessons[1] ?? '', studentId: s.ahmedov },
          body: 'Asked good questions',
          visibility: 'tutor',
          version: null,
        }),
      );
    });
  });

  it('refuses Delete to the Academic Vice Principal, with nothing written', async () => {
    const owner = await account();
    const vice = await account();
    const s = await scene({ teacher: owner.account.id });
    await entries(s, owner);
    const before = await stored(s.subject);
    const edits = (await schoolAuditOf('subject.edit')).length;
    await as(vice, s.branch, viceIn(s), async (calls) => {
      const refused = await edit(calls, s, {
        ...toCommentsOnly,
        entries: { choice: 'delete', seen: 4, reason: 'Moved to comments' },
      });
      expect(refused.status).toBe(403);
      expect(codeOf(refused)).toBe('subject_entries_delete_super_admin');
    });
    expect(await stored(s.subject)).toEqual(before);
    expect(await schoolAuditOf('subject.edit')).toHaveLength(edits);
    const subject = await t.database.migrator
      .selectFrom('subjects')
      .select('journal_type')
      .where('id', '=', s.subject)
      .executeTakeFirstOrThrow();
    expect(subject.journal_type).toBe('graded');
  });

  it('deletes the entries in every branch for the Super Admin, with a reason, keeping the notes', async () => {
    const owner = await account();
    const otherOwner = await account();
    const admin = await account();
    const s = await scene({ teacher: owner.account.id });
    // The same subject in a second branch, with entries there too (the counts of every branch).
    const other = await scene({ teacher: otherOwner.account.id }, s.subject);
    await entries(s, owner);
    await entries(other, otherOwner);
    await as(admin, s.branch, superAdmin, async (calls) => {
      const asked = await edit(calls, s, toCommentsOnly);
      expect(codeOf(asked)).toBe('subject_comments_only_entries');
      expect(detailsOf(asked).map((one) => [one.code, one.count, one.mayDelete])).toEqual([
        ['attendance', 4, true],
        ['classwork', 4, true],
      ]);
      // The reason is required (the schema).
      expect(
        codeOf(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'delete', seen: 8 } })),
      ).toBe('validation_failed');
      ok(
        await edit(calls, s, {
          ...toCommentsOnly,
          entries: { choice: 'delete', seen: 8, reason: 'The subject is assessed by comments now' },
        }),
      );
    });
    for (const one of [s, other]) {
      const after = await stored(one.subject);
      expect(after.cells.filter((cell) => cell.mark !== null || cell.score !== null)).toEqual([]);
      expect(after.works).toEqual([]);
      // The comment on the mark went with it; the note stays.
      expect(after.comments.map((comment) => [comment.target, comment.body])).toEqual([
        ['note', 'Helped a classmate'],
        ['note', 'Helped a classmate'],
      ]);
    }
    const stores = await t.database.migrator
      .selectFrom('forced_deletes')
      .select(['branch_id', 'record_type', 'reason', 'deleted_by'])
      .where('record_type', '=', 'journal_entries')
      .where('reason', '=', 'The subject is assessed by comments now')
      .execute();
    expect(stores.map((one) => one.branch_id).sort()).toEqual([s.branch, other.branch].sort());
    expect(stores.every((one) => one.deleted_by === admin.account.id)).toBe(true);
    const deletes = (await auditOf('journal.entries_delete')).filter(
      (one) => one.record_id === s.subject,
    );
    expect(deletes.map((one) => one.branch_id).sort()).toEqual([s.branch, other.branch].sort());
    expect(deletes[0]?.details).toMatchObject({
      counts: [
        { quarter: 1, kind: 'attendance', entries: 2 },
        { quarter: 1, kind: 'classwork', entries: 2 },
      ],
      stores: 1,
    });
    // History records the forced delete of each mark.
    const lines = await t.database.migrator
      .selectFrom('journal_cell_history')
      .select(['changed_how', 'changed_by'])
      .where('lesson_id', '=', s.first)
      .where('changed_how', '=', 'forced_delete')
      .execute();
    expect(lines.length).toBe(3);
    expect(lines.every((one) => one.changed_by === admin.account.id)).toBe(true);
  });

  it('brings kept entries back on a change back, which is free, with the weights in force', async () => {
    const owner = await account();
    const vice = await account();
    const s = await scene({ teacher: owner.account.id });
    await entries(s, owner);
    const round = async () =>
      (
        await t.database.migrator
          .selectFrom('subjects')
          .select('weights_round')
          .where('id', '=', s.subject)
          .executeTakeFirstOrThrow()
      ).weights_round;
    const roundBefore = await round();
    await as(vice, s.branch, viceIn(s), async (calls) => {
      ok(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 4 } }));
      // The change back reaches kept scores and is not refused (`edge/journal`).
      ok(await edit(calls, s, { journalType: 'graded', ratingExam: false, switchesFrom: 1 }));
    });
    // Graded just before: the round is kept (decision 8).
    expect(await round()).toBe(roundBefore);
    await as(owner, s.branch, teacherIn(s), async (calls) => {
      const grid = await gridOf(calls, s);
      expect(grid.journal.commentsOnly).toBe(false);
      const ahmedov = grid.students.find((one) => one.id === s.ahmedov);
      expect(ahmedov?.cells[0]?.mark).toBe(1);
      expect(ahmedov?.cells[0]?.works[0]?.score).toBe(5);
      expect(ahmedov?.quarter?.result).not.toBeNull();
      expect(
        grid.students
          .flatMap((one) => one.comments)
          .map((one) => one.target)
          .sort(),
      ).toEqual(['mark', 'note']);
      // A lesson held meanwhile has nothing entered and is listed like any such lesson.
      expect(grid.lessons[1]?.status).toBe('not_started');
    });
  });

  it('lets a change from comments only to attendance only through, and a later change to graded is refused while scores exist', async () => {
    const owner = await account();
    const vice = await account();
    const s = await scene({ teacher: owner.account.id });
    await entries(s, owner);
    await as(vice, s.branch, viceIn(s), async (calls) => {
      ok(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 4 } }));
      ok(
        await edit(calls, s, {
          journalType: 'attendance_only',
          ratingExam: false,
          switchesFrom: 1,
        }),
      );
      // Every other change of the switches in a started quarter stays refused while scores exist.
      expect(
        codeOf(await edit(calls, s, { journalType: 'graded', ratingExam: false, switchesFrom: 1 })),
      ).toBe('subject_switch_scores');
    });
    await as(owner, s.branch, teacherIn(s), async (calls) => {
      const grid = await gridOf(calls, s);
      // Kept marks are back; the kept scores of an attendance-only quarter are not shown.
      expect(grid.students.find((one) => one.id === s.ahmedov)?.cells[0]?.mark).toBe(1);
      expect(grid.lessons[0]?.works).toEqual([]);
    });
  });

  it('still refuses a graded to attendance-only change while scores exist, and a choice sent with it', async () => {
    const owner = await account();
    const vice = await account();
    const s = await scene({ teacher: owner.account.id });
    await entries(s, owner);
    await as(vice, s.branch, viceIn(s), async (calls) => {
      expect(
        codeOf(
          await edit(calls, s, {
            journalType: 'attendance_only',
            ratingExam: false,
            switchesFrom: 1,
          }),
        ),
      ).toBe('subject_switch_scores');
      expect(
        codeOf(
          await edit(calls, s, {
            journalType: 'attendance_only',
            ratingExam: false,
            switchesFrom: 1,
            entries: { choice: 'keep', seen: 4 },
          }),
        ),
      ).toBe('subject_entries_unexpected');
    });
  });

  it('changes a subject with no entries to comments only with nothing to choose', async () => {
    const vice = await account();
    const s = await scene();
    await as(vice, s.branch, viceIn(s), async (calls) => {
      ok(await edit(calls, s, toCommentsOnly));
    });
    const subject = await t.database.migrator
      .selectFrom('subjects')
      .select('journal_type')
      .where('id', '=', s.subject)
      .executeTakeFirstOrThrow();
    expect(subject.journal_type).toBe('comments_only');
  });
});
