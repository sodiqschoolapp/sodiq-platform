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
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { JOURNAL_EXPORT_TEXTS } from '@sodiq/shared';
import { journalSheet } from '../journal/journal-export.js';
import { DailyWork } from '../results/daily/daily.service.js';
import { journalEntriesOf } from '../portal/digest/digest-read.js';
import { setEditDays } from '../../testing/branch-filter-sql.js';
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

  // The readers (`07`, Comments-only journals: "Its lessons have no lesson status ... They are not
  // columns of Class attendance and do not count in any attendance figure"; `edge/journal`: kept
  // entries "are not shown and not counted anywhere"; `10`: the notes visible to parents still
  // reach the digest): each read before and after the change, so that each can fail.
  it('leaves the lessons and the kept entries out of reminders, Class attendance, reasons, comments and the digest', async () => {
    const owner = await account();
    const vice = await account();
    const s = await scene({ teacher: owner.account.id });
    await entries(s, owner);
    const second = s.lessons[1] ?? '';
    const read = async () => {
      const reminders = await as(owner, s.branch, teacherIn(s), async (calls) =>
        (
          ok(await calls.get('/api/journal/reminders')) as {
            reminders: { lesson?: { id: string } }[];
          }
        ).reminders.flatMap((one) => (one.lesson === undefined ? [] : [one.lesson.id])),
      );
      return as(vice, s.branch, viceIn(s), async (calls) => {
        const day = ok(
          await calls.get(`/api/journal/class-attendance?classId=${s.classId}&date=2026-10-12`),
        ) as { columns: unknown[] };
        const absences = ok(
          await calls.get(
            `/api/journal/student-absences?classId=${s.classId}&from=2026-10-12&to=2026-10-12`,
          ),
        ) as { days: unknown[] };
        const commentsOf = async (studentId: string) =>
          (
            ok(await calls.get(`/api/people/students/${studentId}/comments`)) as {
              journal: { target: string; body: string }[];
            }
          ).journal.map((one) => one.target);
        const digest = await t.app.get(Transactions).run([s.branch], async (transaction) => [
          ...(await journalEntriesOf(transaction, {
            branchId: s.branch,
            studentId: s.ahmedov,
            from: new Date('2026-10-01T00:00:00+05:00'),
            until: new Date('2026-11-01T00:00:00+05:00'),
            sent: new Map(),
          })),
          ...(await journalEntriesOf(transaction, {
            branchId: s.branch,
            studentId: s.boboyev,
            from: new Date('2026-10-01T00:00:00+05:00'),
            until: new Date('2026-11-01T00:00:00+05:00'),
            sent: new Map(),
          })),
        ]);
        const results = ok(await calls.get(`/api/results/students/${s.ahmedov}`)) as {
          subjects: { subject: { id: string }; quarters: unknown[] }[];
        };
        const attendance = JSON.stringify(
          ok(await calls.get(`/api/results/students/${s.ahmedov}/attendance`)),
        );
        const week = JSON.stringify(
          ok(
            await calls.get(
              `/api/journal/class-attendance?classId=${s.classId}&date=2026-10-12&span=week`,
            ),
          ),
        );
        return {
          resultQuarters: results.subjects
            .filter((one) => one.subject.id === s.subject)
            .flatMap((one) => one.quarters).length,
          attendanceRead: attendance.includes(s.subject),
          weekHolds: week.includes(s.first),
          reminded: reminders.filter((id) => s.lessons.includes(id)).length > 0,
          columns: day.columns.length,
          absences: absences.days.length,
          ahmedov: await commentsOf(s.ahmedov),
          boboyev: await commentsOf(s.boboyev),
          digest: digest
            .filter((one) => one.value !== null)
            .map((one) => one.kind)
            .sort(),
        };
      });
    };
    expect(await read()).toEqual({
      resultQuarters: 1,
      attendanceRead: true,
      weekHolds: true,
      reminded: true,
      columns: 1,
      absences: 1,
      ahmedov: ['mark'],
      boboyev: ['note'],
      digest: ['attendance', 'attendance', 'comment', 'comment', 'score'],
    });
    await as(vice, s.branch, viceIn(s), async (calls) => {
      ok(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 4 } }));
    });
    expect(await read()).toEqual({
      resultQuarters: 0,
      attendanceRead: false,
      weekHolds: false,
      reminded: false,
      columns: 0,
      absences: 0,
      ahmedov: [],
      boboyev: ['note'],
      digest: ['comment'],
    });
    expect(second).not.toBe('');
  });

  // The reviews of the code (pull request #476): the assignment a Delete names, a Delete with other
  // changes, the counts of every branch for the Academic Vice Principal, a closed quarter, the
  // rounds of both paths back to graded, the rating switch on a change back, a Delete of rating
  // entries and of comments on works, the support view and the lesson listed after a change back.
  describe('what the reviews of the code asked', () => {
    const assignmentOf = async (accountId: string, role: string) =>
      (
        await t.database.migrator
          .selectFrom('assignments')
          .select('id')
          .where('account_id', '=', accountId)
          .where('role', '=', role)
          .executeTakeFirstOrThrow()
      ).id;

    it('names the Super Admin assignment in the entries of a Delete by an account that holds another role first', async () => {
      const owner = await account();
      const both = await account();
      const s = await scene({ teacher: owner.account.id });
      await entries(s, owner);
      // The Academic Vice Principal assignment is given first, so it comes first by id.
      await as(both, s.branch, viceIn(s), () => Promise.resolve(undefined));
      await as(both, s.branch, superAdmin, async (calls) => {
        ok(
          await edit(calls, s, {
            ...toCommentsOnly,
            entries: { choice: 'delete', seen: 4, reason: 'Assessed by comments now' },
          }),
        );
      });
      const superAssignment = await assignmentOf(both.account.id, 'super_admin');
      const [edited] = (await schoolAuditOf('subject.edit')).filter(
        (one) => one.record_id === s.subject,
      );
      expect(edited?.assignment_id).toBe(superAssignment);
      const deleted = (await auditOf('journal.entries_delete')).filter(
        (one) => one.record_id === s.subject,
      );
      expect(deleted.map((one) => one.assignment_id)).toEqual([superAssignment]);
    });

    it('refuses a Delete sent with a removed grade, with nothing written', async () => {
      const owner = await account();
      const admin = await account();
      const s = await scene({ teacher: owner.account.id });
      await entries(s, owner);
      const before = await stored(s.subject);
      await as(admin, s.branch, superAdmin, async (calls) => {
        // Grade 7 removed, grade 8 added: the checks of a grade read the branch of the request.
        const refused = await edit(calls, s, {
          ...toCommentsOnly,
          grades: [8],
          entries: { choice: 'delete', seen: 4, reason: 'Assessed by comments now' },
        });
        expect(codeOf(refused)).toBe('subject_entries_delete_alone');
      });
      expect(await stored(s.subject)).toEqual(before);
      const subject = await t.database.migrator
        .selectFrom('subjects')
        .select(['journal_type', 'grades'])
        .where('id', '=', s.subject)
        .executeTakeFirstOrThrow();
      expect(subject).toEqual({ journal_type: 'graded', grades: [7] });
    });

    it('shows the Academic Vice Principal the entries of every branch, counts only', async () => {
      const owner = await account();
      const otherOwner = await account();
      const vice = await account();
      const s = await scene({ teacher: owner.account.id });
      const other = await scene({ teacher: otherOwner.account.id }, s.subject);
      await entries(s, owner);
      await entries(other, otherOwner);
      await as(vice, s.branch, viceIn(s), async (calls) => {
        const asked = await edit(calls, s, toCommentsOnly);
        expect(codeOf(asked)).toBe('subject_comments_only_entries');
        expect(detailsOf(asked)).toEqual([
          {
            path: 'entries',
            code: 'attendance',
            message: 'Entries of the quarter the change reaches.',
            quarter: 1,
            count: 4,
            mayDelete: false,
          },
          {
            path: 'entries',
            code: 'classwork',
            message: 'Entries of the quarter the change reaches.',
            quarter: 1,
            count: 4,
            mayDelete: false,
          },
        ]);
        // Keep needs the number of every branch.
        expect(
          codeOf(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 4 } })),
        ).toBe('subject_comments_only_entries');
        ok(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 8 } }));
      });
    });

    it('reaches no closed quarter: entries of a closed quarter ask nothing', async () => {
      const owner = await account();
      const vice = await account();
      const s = await scene({ teacher: owner.account.id });
      await entries(s, owner);
      t.clock.set(MOMENT);
      try {
        await t.app.get(Transactions).run([s.branch], async (transaction) => {
          await transaction
            .insertInto('quarter_closings')
            .values({
              branch_id: s.branch,
              quarter_id: s.q1,
              version: 1,
              closed_at: new Date(MOMENT),
              closed_by: owner.account.id,
              lock_now: false,
              warnings: JSON.stringify([]),
            })
            .execute();
          await transaction
            .insertInto('audit_log')
            .values({ occurred_at: new Date(MOMENT), branch_id: s.branch, action: 'test.close' })
            .execute();
        });
      } finally {
        t.clock.set(START);
      }
      await as(vice, s.branch, viceIn(s), async (calls) => {
        ok(await edit(calls, s, toCommentsOnly));
      });
    });

    it('starts a new weights round back to graded when the subject was attendance only before', async () => {
      const vice = await account();
      const s = await scene();
      const round = async () =>
        (
          await t.database.migrator
            .selectFrom('subjects')
            .select('weights_round')
            .where('id', '=', s.subject)
            .executeTakeFirstOrThrow()
        ).weights_round;
      const start = await round();
      await as(vice, s.branch, viceIn(s), async (calls) => {
        ok(
          await edit(calls, s, {
            journalType: 'attendance_only',
            ratingExam: false,
            switchesFrom: 1,
          }),
        );
        ok(await edit(calls, s, toCommentsOnly));
        ok(await edit(calls, s, { journalType: 'graded', ratingExam: false, switchesFrom: 1 }));
      });
      expect(await round()).toBe(start + 1);
    });

    /** A rating subject with a rating entry of Ahmedov and a classwork comment of his. */
    async function ratingScene() {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await t.database.migrator
        .updateTable('subjects')
        .set({ rating_exam: true })
        .where('id', '=', s.subject)
        .execute();
      await t.database.migrator
        .updateTable('subject_quarter_weights')
        .set({ attendance: 20, classwork: 20, homework: 20, rating_exam: 40 })
        .where('subject_id', '=', s.subject)
        .execute();
      const { classwork } = await entries(s, owner);
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const base = `/api/journal/journals/${s.journal}/rating/${s.q1}`;
        ok(await calls.put(`${base}/date`, { date: '2026-10-26', version: null }));
        ok(
          await calls.post(`${base}/entries`, {
            studentId: s.ahmedov,
            entry: { kind: 'score', score: 70 },
            reason: null,
            version: null,
          }),
        );
        ok(
          await calls.put('/api/journal/comments', {
            on: { target: 'work', lessonId: s.first, workId: classwork, studentId: s.ahmedov },
            body: 'Neat handwriting',
            visibility: 'staff',
            version: null,
          }),
        );
      });
      return s;
    }

    it('refuses the rating switch raised on a change back while kept scores exist', async () => {
      const vice = await account();
      const s = await ratingScene();
      await as(vice, s.branch, viceIn(s), async (calls) => {
        ok(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 5 } }));
        expect(
          codeOf(
            await edit(calls, s, { journalType: 'graded', ratingExam: true, switchesFrom: 1 }),
          ),
        ).toBe('subject_switch_scores');
        ok(await edit(calls, s, { journalType: 'graded', ratingExam: false, switchesFrom: 1 }));
      });
    });

    it('deletes rating entries and the comments on works with the marks', async () => {
      const admin = await account();
      const s = await ratingScene();
      await as(admin, s.branch, superAdmin, async (calls) => {
        const asked = await edit(calls, s, toCommentsOnly);
        expect(detailsOf(asked).map((one) => [one.code, one.count])).toEqual([
          ['attendance', 2],
          ['classwork', 2],
          ['rating', 1],
        ]);
        ok(
          await edit(calls, s, {
            ...toCommentsOnly,
            entries: { choice: 'delete', seen: 5, reason: 'Assessed by comments now' },
          }),
        );
      });
      const rating = await t.database.migrator
        .selectFrom('journal_rating_entries')
        .innerJoin(
          'journal_rating_exams',
          'journal_rating_exams.id',
          'journal_rating_entries.rating_exam_id',
        )
        .select('journal_rating_entries.id')
        .where('journal_rating_exams.journal_id', '=', s.journal)
        .execute();
      expect(rating).toEqual([]);
      const lines = await t.database.migrator
        .selectFrom('journal_rating_history')
        .select('changed_how')
        .where('student_id', '=', s.ahmedov)
        .where('changed_how', '=', 'forced_delete')
        .execute();
      expect(lines).toHaveLength(1);
      expect((await stored(s.subject)).comments.map((one) => one.target)).toEqual(['note']);
    });

    it('names the switch to comments only in the support view, and lists a lesson held meanwhile after a change back', async () => {
      const owner = await account();
      const vice = await account();
      const s = await scene({ teacher: owner.account.id });
      await entries(s, owner);
      await as(vice, s.branch, viceIn(s), async (calls) => {
        ok(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 4 } }));
        const support = ok(
          await calls.get(
            `/api/journal/support?studentId=${s.ahmedov}&journalId=${s.journal}&date=2026-10-12`,
          ),
        ) as {
          lessons: {
            hiddenByCommentsOnly: { quarter: number } | null;
            stored: { mark: number | null };
          }[];
        };
        expect(support.lessons.map((one) => [one.stored.mark, one.hiddenByCommentsOnly])).toEqual([
          [1, { quarter: 1 }],
        ]);
        ok(await edit(calls, s, { journalType: 'graded', ratingExam: false, switchesFrom: 1 }));
      });
      // The lesson of 19 October, held while the subject was comments only, has nothing entered.
      await as(owner, s.branch, teacherIn(s), async (calls) => {
        const reminders = (
          ok(await calls.get('/api/journal/reminders')) as {
            reminders: { kind: string; lesson?: { id: string } }[];
          }
        ).reminders;
        expect(
          reminders.some((one) => one.lesson?.id === s.lessons[1] && one.kind === 'no_attendance'),
        ).toBe(true);
      });
    });
  });

  // Code round 1 of pull request #476, finding 1: a test at each reader this pull request changed,
  // read before and after the change on a fixture where the lessons and entries count, so that
  // each fails without its condition.
  it('leaves the lessons out of lessons today, the daily percent, discipline, the attendance report, closing, plan minimums, comments for the tutor and the journal file', async () => {
    const owner = await account();
    const vice = await account();
    const tutor = await account();
    const s = await scene({ teacher: owner.account.id });
    await entries(s, owner);
    const tutorAssignment = await t.kit.giveRole(tutor.account.id, {
      role: 'tutor',
      branchId: s.branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    given.add(`${tutor.account.id}|tutor|${s.branch}`);
    await load.classes.person(s.branch, ['uz'], { accountId: tutor.account.id });
    await load.classes.tutorRow(s.branch, s.classId, tutorAssignment.id, {});
    const monday = '2026-10-26T12:00:00+05:00';
    // Monday 26 October: Boboyev absent; a comment for the tutor on his mark, and a note for the
    // tutor on Ahmedov.
    await as(
      owner,
      s.branch,
      teacherIn(s),
      async (calls) => {
        ok(
          await calls.post(`/api/journal/lessons/${s.lessons[2] ?? ''}/attendance`, {
            saves: [
              { studentId: s.ahmedov, mark: 1, version: null },
              { studentId: s.boboyev, mark: 0, version: null },
            ],
          }),
        );
        for (const [target, studentId, body] of [
          ['mark', s.boboyev, 'Missed the lesson again'],
          ['note', s.ahmedov, 'Ask about the trip'],
        ] as const) {
          ok(
            await calls.put('/api/journal/comments', {
              on: { target, lessonId: s.lessons[2] ?? '', studentId },
              body,
              visibility: 'tutor',
              version: null,
            }),
          );
        }
      },
      monday,
    );
    const got = async (calls: Calls, path: string): Promise<unknown> => {
      const answer = await calls.get(path);
      expect(answer.status, `${path} ${JSON.stringify(answer.body)}`).toBe(200);
      return answer.body;
    };
    const read = async () => {
      const { tutorBodies, percent } = await as(
        tutor,
        s.branch,
        [{ role: 'tutor' as const, branchId: s.branch }],
        async (calls) => ({
          tutorBodies: (
            (await got(calls, '/api/journal/tutor-comments')) as { comments: { body: string }[] }
          ).comments
            .map((one) => one.body)
            .sort(),
          // The Tutor's attendance today: the daily percent of own classes (`cellsOf`).
          percent: JSON.stringify(await got(calls, '/api/journal/attendance-today')),
        }),
        monday,
      );
      // Lessons today before 08:00: the lessons of the subject still to start (`ahead`).
      const ahead = await as(
        vice,
        s.branch,
        viceIn(s),
        async (calls) =>
          ((await got(calls, '/api/journal/lessons-today')) as { ahead: number }).ahead,
        '2026-10-26T06:00:00+05:00',
      );
      return as(
        vice,
        s.branch,
        viceIn(s),
        async (calls) => {
          const today = (await got(calls, '/api/journal/lessons-today')) as { held: number };
          const discipline = (await got(
            calls,
            '/api/journal/discipline?from=2026-10-12&to=2026-10-26',
          )) as { totals: unknown };
          const report = JSON.stringify(
            await got(
              calls,
              `/api/results/reports/attendance?from=2026-10-12&to=2026-10-26&classId=${s.classId}`,
            ),
          );
          const closing = JSON.stringify(
            await got(calls, `/api/results/closing?quarterId=${s.q1}`),
          );
          const minimums = JSON.stringify(await got(calls, '/api/plans/minimums'));
          const grid = await gridOf(calls, s);
          const { sheet } = journalSheet(
            {
              grid,
              month: null,
              language: 'en',
              timeZone: 'Asia/Tashkent',
              asOf: new Date(monday),
            },
            JOURNAL_EXPORT_TEXTS.en,
            'Journal',
          );
          const view = (await got(
            calls,
            `/api/timetable/views/class?date=2026-10-12&span=day&classId=${s.classId}`,
          )) as { lessons: { id: string; status: string | null }[] };
          return {
            viewStatus: view.lessons.find((one) => one.id === s.first)?.status ?? null,
            held: today.held,
            ahead,
            percent,
            discipline: JSON.stringify(discipline.totals),
            report,
            closingNamesLesson: closing.includes(s.lessons[1] ?? '-'),
            minimumsNameSubject: minimums.includes(s.subject),
            tutorBodies,
            fileColumns: sheet.headings.length,
          };
        },
        monday,
      );
    };
    const before = await read();
    // The plan minimum of the subject is saved while it is graded.
    const minimum = (calls: Calls) =>
      calls.put('/api/plans/minimums', {
        subjectId: s.subject,
        classworks: 2,
        homeworks: 1,
        version: null,
      });
    await as(vice, s.branch, viceIn(s), async (calls) => {
      ok(await minimum(calls));
      ok(await edit(calls, s, { ...toCommentsOnly, entries: { choice: 'keep', seen: 6 } }));
      // A comments-only subject has no plan: its minimum is refused (`09`, What a plan contains).
      expect(codeOf(await minimum(calls))).toBe('plan_attendance_only');
    });
    const after = await read();
    const parsed = (value: string) => JSON.parse(value) as { total: Record<string, unknown> };
    // The timetable view: the lesson's status, then none (`views.service.ts`).
    expect(before.viewStatus).not.toBeNull();
    expect(after.viewStatus).toBeNull();
    // Lessons today: two classes of the subject held this Monday, then none.
    expect([before.held, after.held]).toEqual([2, 0]);
    // Lessons today ahead of 08:00: two, then none (`lesson-status.service.ts`, `later`).
    expect([before.ahead, after.ahead]).toEqual([2, 0]);
    // The daily percent of the Tutor's class: one of two attended, then nothing counted.
    expect(parsed(before.percent).total).toMatchObject({ attended: 1, marked: 2, percent: 50 });
    expect(parsed(after.percent).total).toMatchObject({ attended: 0, marked: 0, percent: null });
    // Journal discipline: four held lessons, then none.
    expect(JSON.parse(before.discipline)).toMatchObject({ filled: { held: 4 } });
    expect(JSON.parse(after.discipline)).toMatchObject({ filled: { held: 0 } });
    // The attendance report: six expected, then none.
    expect(parsed(before.report).total).toMatchObject({ counts: { expected: 6 } });
    expect(parsed(after.report).total).toMatchObject({ counts: { expected: 0 } });
    // The closing checklist names the lesson of 19 October with nothing entered, then not.
    expect([before.closingNamesLesson, after.closingNamesLesson]).toEqual([true, false]);
    // Plan minimums list graded subjects only.
    expect([before.minimumsNameSubject, after.minimumsNameSubject]).toEqual([true, false]);
    // Comments for the tutor: the comment on the hidden mark leaves, the note stays.
    expect(before.tutorBodies).toEqual(['Ask about the trip', 'Missed the lesson again']);
    expect(after.tutorBodies).toEqual(['Ask about the trip']);
    // The journal file: the list of students, no lesson column (decision 11).
    expect(after.fileColumns).toBeLessThan(before.fileColumns);
    expect(after.fileColumns).toBe(3);
  });

  // Code round 1, finding 1: the daily job "about to lock" (`daily.service.ts`, `aboutToLock`): the
  // lesson of 26 October with nothing entered locks on 3 November; 48 hours before, the graded
  // subject's teacher is told, the comments-only subject's teacher is not.
  it('sends no "about to lock" for a comments-only lesson', async () => {
    const vice = await account();
    const notices = async (comments: boolean) => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      // Seven edit days: the lesson of 26 October locks at 00:00 on 3 November.
      await setEditDays(t.database.migrator, s.branch, 7);
      if (comments) {
        await as(vice, s.branch, viceIn(s), async (calls) => {
          ok(await edit(calls, s, toCommentsOnly));
        });
      }
      const moment = '2026-11-01T07:00:00+05:00';
      t.clock.set(moment);
      try {
        await t.app
          .get(Transactions)
          .run([s.branch], (transaction) =>
            t.app.get(DailyWork).aboutToLock(transaction, s.branch),
          );
      } finally {
        t.clock.set(START);
      }
      return (
        await t.database.migrator
          .selectFrom('lesson_lock_notices')
          .select('id')
          .where('branch_id', '=', s.branch)
          .execute()
      ).length;
    };
    expect(await notices(false)).toBeGreaterThan(0);
    expect(await notices(true)).toBe(0);
  });

  // The database guards (0218): the type checks, the refusal of a person's entry on a
  // comments-only lesson (each on insert and on update, inside the edit period and unlocked, so
  // nothing else refuses first), the note allowed, the system paths and clearing let through, the
  // reader of the switch log and the counts of every branch.
  describe('in the database', () => {
    /** The error a promise was refused with, or a failure when it was not refused. */
    async function refusal(work: Promise<unknown>): Promise<{ constraint?: string }> {
      try {
        await work;
      } catch (error) {
        return error as { constraint?: string };
      }
      throw new Error('The database did not refuse it.');
    }

    /** As the application, in the branch, at the moment of the test. */
    const asApp = async <T>(branch: string, work: (transaction: Transaction) => Promise<T>) => {
      t.clock.set(MOMENT);
      try {
        return await t.app.get(Transactions).run([branch], async (transaction) => {
          const result = await work(transaction);
          await transaction
            .insertInto('audit_log')
            .values({ occurred_at: new Date(MOMENT), branch_id: branch, action: 'test.cells' })
            .execute();
          return result;
        });
      } finally {
        t.clock.set(START);
      }
    };

    /** Switches the subject from the quarter named, as the edit route does. */
    const switchTo = (s: Scene, journalType: string, from: number) =>
      asApp(s.branch, (transaction) =>
        transaction
          .updateTable('subjects')
          .set({ journal_type: journalType, rating_exam: false, switches_from: from })
          .where('id', '=', s.subject)
          .execute(),
      );

    it('takes the third type and refuses a rating exam on it', async () => {
      const s = await scene();
      expect(
        (
          await refusal(
            t.database.migrator
              .updateTable('subjects')
              .set({ journal_type: 'notes' })
              .where('id', '=', s.subject)
              .execute(),
          )
        ).constraint,
      ).toBe('subjects_journal_type_check');
      expect(
        (
          await refusal(
            t.database.migrator
              .updateTable('subjects')
              .set({ journal_type: 'comments_only', rating_exam: true })
              .where('id', '=', s.subject)
              .execute(),
          )
        ).constraint,
      ).toBe('subjects_rating_needs_graded_check');
    });

    it("refuses a person's mark, score, work and comment on a kept entry, and lets a note, a clear and a give-back through", async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      const { classwork } = await entries(s, owner);
      await switchTo(s, 'comments_only', 1);
      const second = s.lessons[1] ?? '';
      const cell = (studentId: string, work: string | null) => ({
        branch_id: s.branch,
        lesson_id: second,
        student_id: studentId,
        work_id: work,
        version: 1,
        changed_by: owner.account.id,
        changed_how: 'entry',
        changed_at: new Date(MOMENT),
      });
      const refused = async (work: (transaction: Transaction) => Promise<unknown>) =>
        (await refusal(asApp(s.branch, work))).constraint;
      // journal_cells: a mark on insert and on update; a score on update (a kept work's cell).
      expect(
        await refused((x) =>
          x
            .insertInto('journal_cells')
            .values({ ...cell(s.ahmedov, null), mark: 1 })
            .execute(),
        ),
      ).toBe('journal_comments_only');
      const updateCell =
        (studentId: string, work: string | null, set: object) => (x: Transaction) =>
          x
            .updateTable('journal_cells')
            .set({ ...set, changed_by: owner.account.id, changed_how: 'entry' })
            .where('lesson_id', '=', s.first)
            .where('student_id', '=', studentId)
            .where('work_id', work === null ? 'is' : '=', work)
            .execute();
      expect(await refused(updateCell(s.ahmedov, null, { mark: 2 }))).toBe('journal_comments_only');
      expect(await refused(updateCell(s.ahmedov, classwork, { score: 6 }))).toBe(
        'journal_comments_only',
      );
      expect(
        await refused((x) =>
          x
            .insertInto('journal_cells')
            .values({ ...cell(s.ahmedov, classwork), lesson_id: s.first, score: 4 })
            .execute(),
        ),
      ).toBe('journal_comments_only');
      // journal_works: an insert, a total and "not held".
      expect(
        await refused((x) =>
          x
            .insertInto('journal_works')
            .values({ branch_id: s.branch, lesson_id: second, kind: 'classwork', title: 'Essay' })
            .execute(),
        ),
      ).toBe('journal_comments_only');
      const updateWork = (set: object) => (x: Transaction) =>
        x
          .updateTable('journal_works')
          .set({ ...set, changed_by: owner.account.id, changed_how: 'entry' })
          .where('id', '=', classwork)
          .execute();
      expect(await refused(updateWork({ total: 20 }))).toBe('journal_comments_only');
      expect(await refused(updateWork({ total: null, not_held: true }))).toBe(
        'journal_comments_only',
      );
      // Comments: on a mark and on a work, on insert and on update; a note with each choice.
      const comment = (target: string, studentId: string, extra: object = {}) => ({
        branch_id: s.branch,
        student_id: studentId,
        target,
        lesson_id: s.first,
        body: 'Kind words',
        visibility: 'staff',
        version: 1,
        changed_by: owner.account.id,
        changed_how: 'entry',
        changed_at: new Date(MOMENT),
        ...extra,
      });
      expect(
        await refused((x) =>
          x.insertInto('journal_comments').values(comment('mark', s.boboyev)).execute(),
        ),
      ).toBe('journal_comments_only');
      expect(
        await refused((x) =>
          x
            .insertInto('journal_comments')
            .values(comment('work', s.ahmedov, { work_id: classwork }))
            .execute(),
        ),
      ).toBe('journal_comments_only');
      expect(
        await refused((x) =>
          x
            .updateTable('journal_comments')
            .set({ body: 'Changed', changed_by: owner.account.id, changed_how: 'entry' })
            .where('target', '=', 'mark')
            .where('lesson_id', '=', s.first)
            .execute(),
        ),
      ).toBe('journal_comments_only');
      for (const [visibility, studentId] of [
        ['staff', s.ahmedov],
        ['parents', s.boboyev],
      ] as const) {
        await asApp(s.branch, (x) =>
          x
            .insertInto('journal_comments')
            .values(comment('note', studentId, { lesson_id: second, visibility }))
            .execute(),
        );
      }
      await asApp(s.branch, (x) =>
        x
          .updateTable('journal_comments')
          .set({ visibility: 'tutor', changed_by: owner.account.id, changed_how: 'entry' })
          .where('target', '=', 'note')
          .where('lesson_id', '=', second)
          .where('student_id', '=', s.ahmedov)
          .execute(),
      );
      // The exemption's give-back writes a kept value back (its own way, not a person's entry),
      // and a person's clear goes through.
      await asApp(s.branch, (x) =>
        x
          .updateTable('journal_cells')
          .set({ mark: 3, changed_by: owner.account.id, changed_how: 'exemption' })
          .where('lesson_id', '=', s.first)
          .where('student_id', '=', s.boboyev)
          .where('work_id', 'is', null)
          .execute(),
      );
      await asApp(s.branch, updateCell(s.ahmedov, null, { mark: null }));
      const marks = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['student_id', 'mark'])
        .where('lesson_id', '=', s.first)
        .where('work_id', 'is', null)
        .execute();
      expect(new Map(marks.map((one) => [one.student_id, one.mark]))).toEqual(
        new Map([
          [s.ahmedov, null],
          [s.boboyev, 3],
        ]),
      );
    });

    it('refuses a rating entry and "not held" of a comments-only quarter', async () => {
      const owner = await account();
      const s = await scene({ teacher: owner.account.id });
      await t.database.migrator
        .updateTable('subjects')
        .set({ rating_exam: true })
        .where('id', '=', s.subject)
        .execute();
      const exam = await asApp(
        s.branch,
        async (x) =>
          (
            await x
              .insertInto('journal_rating_exams')
              .values({
                branch_id: s.branch,
                journal_id: s.journal,
                quarter_id: s.q1,
                exam_date: '2026-10-26',
                version: 1,
                changed_by: owner.account.id,
                changed_at: new Date(MOMENT),
              })
              .returning('id')
              .executeTakeFirstOrThrow()
          ).id,
      );
      const entry = (studentId: string) => ({
        branch_id: s.branch,
        rating_exam_id: exam,
        student_id: studentId,
        kind: 'score',
        score: 60,
        version: 1,
        changed_by: owner.account.id,
        changed_how: 'entry',
        changed_at: new Date(MOMENT),
      });
      await asApp(s.branch, (x) =>
        x.insertInto('journal_rating_entries').values(entry(s.ahmedov)).execute(),
      );
      await switchTo(s, 'comments_only', 1);
      const refused = async (work: (transaction: Transaction) => Promise<unknown>) =>
        (await refusal(asApp(s.branch, work))).constraint;
      expect(
        await refused((x) =>
          x.insertInto('journal_rating_entries').values(entry(s.boboyev)).execute(),
        ),
      ).toBe('journal_comments_only');
      expect(
        await refused((x) =>
          x
            .updateTable('journal_rating_entries')
            .set({
              kind: 'did_not_sit',
              score: null,
              changed_by: owner.account.id,
              changed_how: 'entry',
            })
            .where('rating_exam_id', '=', exam)
            .execute(),
        ),
      ).toBe('journal_comments_only');
      expect(
        await refused((x) =>
          x
            .updateTable('journal_rating_exams')
            .set({ not_held: true, changed_by: owner.account.id })
            .where('id', '=', exam)
            .execute(),
        ),
      ).toBe('journal_comments_only');
      expect(
        await refused((x) =>
          x
            .insertInto('journal_comments')
            .values({
              branch_id: s.branch,
              student_id: s.ahmedov,
              target: 'rating',
              rating_exam_id: exam,
              body: 'Well done',
              visibility: 'staff',
              version: 1,
              changed_by: owner.account.id,
              changed_how: 'entry',
              changed_at: new Date(MOMENT),
            })
            .execute(),
        ),
      ).toBe('journal_comments_only');
      // A rating entry leaves only through the store of a Delete (0218).
      expect(
        await refused((x) =>
          x.deleteFrom('journal_rating_entries').where('rating_exam_id', '=', exam).execute(),
        ),
      ).toBe('journal_cell_delete');
    });

    it("reads the switch log for the quarter of the date, in each branch's own quarters", async () => {
      const s = await scene();
      // A branch whose second quarter starts a week later.
      const other = await publishedScene(t, load, {
        graded: true,
        subject: s.subject,
        quarters: [
          ['2026-09-01', '2026-11-07'],
          ['2026-11-16', '2026-12-28'],
          ['2027-01-11', '2027-03-20'],
          ['2027-03-30', '2027-05-31'],
        ],
      });
      await switchTo(s, 'comments_only', 2);
      const read = async (branch: string, day: string) =>
        (
          await sql<{ on: boolean }>`
            select lesson_comments_only(${s.subject}::uuid, ${branch}::uuid, ${day}::date) as on
          `.execute(t.database.migrator)
        ).rows[0]?.on;
      expect(await read(s.branch, '2026-10-31')).toBe(false);
      expect(await read(s.branch, '2026-11-09')).toBe(true);
      expect(await read(other.branch, '2026-11-09')).toBe(false);
      expect(await read(other.branch, '2026-11-16')).toBe(true);
      // A day in no quarter is not comments only.
      expect(await read(s.branch, '2026-11-03')).toBe(false);
    });

    it('counts the entries of every branch, and none of a closed quarter', async () => {
      const owner = await account();
      const otherOwner = await account();
      const s = await scene({ teacher: owner.account.id });
      const other = await scene({ teacher: otherOwner.account.id }, s.subject);
      await entries(s, owner);
      await entries(other, otherOwner);
      const counts = async () =>
        (
          await sql<{ quarter_number: number; kind: string; entries: number }>`
            select * from subject_comments_only_entries(
              ${s.subject}::uuid, 1::smallint, ${MOMENT}::timestamptz
            )
          `.execute(t.database.migrator)
        ).rows;
      expect(await counts()).toEqual([
        { quarter_number: 1, kind: 'attendance', entries: 4 },
        { quarter_number: 1, kind: 'classwork', entries: 4 },
      ]);
      // The other branch closes its first quarter: it is never reached.
      await asApp(other.branch, (x) =>
        x
          .insertInto('quarter_closings')
          .values({
            branch_id: other.branch,
            quarter_id: other.q1,
            version: 1,
            closed_at: new Date(MOMENT),
            closed_by: otherOwner.account.id,
            lock_now: false,
            warnings: JSON.stringify([]),
          })
          .execute(),
      );
      expect(await counts()).toEqual([
        { quarter_number: 1, kind: 'attendance', entries: 2 },
        { quarter_number: 1, kind: 'classwork', entries: 2 },
      ]);
    });
  });
});
