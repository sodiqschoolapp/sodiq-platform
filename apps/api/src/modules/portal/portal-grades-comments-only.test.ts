import {
  BRANCH_HEADER,
  REQUEST_KEY_HEADER,
  portalGradesSchema,
  subjectListSchema,
  workAddedSchema,
  workSavedSchema,
  type PortalGrades,
  type PortalSubjectGrades,
  type Subject,
} from '@sodiq/shared';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions } from '../../database/transactions.js';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { ParentsKit } from '../../testing/parents-kit.js';
import { publishedScene, type PublishedScene } from '../../testing/published-scene.js';
import { Audit } from '../audit/audit.service.js';

/** Tuesday 15 December 2026, noon in Tashkent: every Monday of the second quarter so far is held. */
const MOMENT = '2026-12-15T12:00:00+05:00';

const ok = (response: Response): unknown => {
  expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(200);
  return response.body;
};

// All names are invented. Task 11.63: the comments-only notes on the portal's Grades page
// (docs/spec/10-portal-notifications-release-2.md, Grades: "the comments marked visible to
// parents"; What parents see: "A parent never sees staff-only comments, comments for the tutor";
// docs/spec/07-journal.md, Comments-only journals; docs/spec/edge-cases/journal.md, Comments-only
// journals: "Keep stores them unchanged; while the subject is comments only they are not shown").
describe('the portal grades of a comments-only subject', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let parents: ParentsKit;
  let s: PublishedScene;
  let q1: string;
  let q2: string;
  let child: string;
  let classmate: string;
  let parent: { cookie: string; accountId: string };
  let teacher: { cookie: string; account: { id: string } };
  let vice: { cookie: string; account: { id: string } };
  /** The child's class's lessons of the subject by date. */
  const lesson: Record<string, string> = {};

  type Caller = { cookie: string; account: { id: string } };

  /** Calls as a staff account in the scene's branch at a moment, its session kept fresh. */
  async function as<T>(
    caller: Caller,
    moment: string,
    work: (calls: {
      get: (path: string) => Promise<Response>;
      post: (path: string, body?: object) => Promise<Response>;
      put: (path: string, body: object) => Promise<Response>;
    }) => Promise<T>,
    branch?: string,
  ): Promise<T> {
    t.clock.set(moment);
    try {
      await t.database.migrator
        .updateTable('sessions')
        .set({ created_at: new Date(moment), last_used_at: new Date(moment) })
        .where('account_id', '=', caller.account.id)
        .execute();
      const at = (method: 'get' | 'post' | 'put', path: string) =>
        request(t.kit.server)
          [method](path)
          .set('Cookie', caller.cookie)
          .set(BRANCH_HEADER, branch ?? s.branch);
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

  /** The teacher's note to a student for a lesson, written on the lesson's day. */
  const note = (
    date: string,
    studentId: string,
    body: string,
    visibility: 'staff' | 'parents' | 'tutor',
  ) =>
    as(teacher, `${date}T18:00:00+05:00`, async (calls) =>
      ok(
        await calls.put('/api/journal/comments', {
          on: { target: 'note', lessonId: lesson[date], studentId },
          body,
          visibility,
          version: null,
        }),
      ),
    );

  /** The parent's Grades page of the child. */
  async function gradesOf(
    studentId: string,
    quarter?: string,
    caller: { cookie: string; accountId: string } = parent,
  ): Promise<Response> {
    t.clock.set(MOMENT);
    try {
      await t.database.migrator
        .updateTable('sessions')
        .set({ created_at: new Date(MOMENT), last_used_at: new Date(MOMENT) })
        .where('account_id', '=', caller.accountId)
        .execute();
      return await request(t.kit.server)
        .get(
          `/api/portal/children/${studentId}/grades${quarter === undefined ? '' : `?quarter=${quarter}`}`,
        )
        .set('Cookie', caller.cookie);
    } finally {
      t.clock.set(START);
    }
  }

  const grades = async (quarter?: string): Promise<PortalGrades> =>
    portalGradesSchema.parse(ok(await gradesOf(child, quarter)));

  const rowsOf = (answer: PortalGrades, subjectId: string): PortalSubjectGrades[] =>
    answer.subjects.filter((one) => one.subject.id === subjectId);

  /** The subject as the subject edit route takes it, with the changes given. */
  async function editSubject(
    overrides: Record<string, unknown>,
    on: { caller: Caller; branch: string; subjectId: string } = {
      caller: vice,
      branch: s.branch,
      subjectId: s.subject,
    },
  ): Promise<Response> {
    return as(
      on.caller,
      '2026-11-10T10:00:00+05:00',
      async (calls) => {
        const listed = subjectListSchema.parse(ok(await calls.get('/api/setup/subjects')));
        const subject = listed.subjects.find((one) => one.id === on.subjectId) as Subject;
        return calls.put(`/api/setup/subjects/${on.subjectId}`, {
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
      },
      on.branch,
    );
  }

  /** A score of a new classwork of the lesson, typed by the teacher on its day. */
  const scoreOn = (date: string, title: string, score: number) =>
    as(teacher, `${date}T18:00:00+05:00`, async (calls) => {
      const added = workAddedSchema.parse(
        ok(
          await calls.post(`/api/journal/lessons/${lesson[date]}/works`, {
            kind: 'classwork',
            title,
          }),
        ),
      );
      const total = workSavedSchema.parse(
        ok(
          await calls.put(`/api/journal/lessons/${lesson[date]}/works/total`, {
            column: { planWorkId: added.planWorkId, sourceLessonId: lesson[date] },
            total: 10,
            version: null,
          }),
        ),
      );
      ok(
        await calls.post(`/api/journal/lessons/${lesson[date]}/scores`, {
          saves: [{ studentId: child, column: { workId: total.id }, score, version: null }],
        }),
      );
      return total.id;
    });

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
    parents = new ParentsKit(t.app, t.database.migrator, await load.classes.account());
    teacher = await t.kit.completeSession('Dilnoza', 'Karimova');
    s = await publishedScene(t, load, { graded: true, accounts: { teacher: teacher.account.id } });
    await t.kit.giveRole(teacher.account.id, {
      role: 'teacher',
      branchId: s.branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    vice = await t.kit.completeSession('Gulnora', 'Saidova');
    await t.kit.giveRole(vice.account.id, {
      role: 'academic_vice_principal',
      branchId: s.branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    const quarters = await t.database.migrator
      .selectFrom('quarters')
      .select('id')
      .where('academic_year_id', '=', s.year)
      .orderBy('number')
      .execute();
    q1 = quarters[0]?.id ?? '';
    q2 = quarters[1]?.id ?? '';
    const rows = await t.database.migrator
      .selectFrom('lessons')
      .select(['id', 'lesson_date'])
      .where('class_id', '=', s.classId)
      .where('subject_id', '=', s.subject)
      .where('lesson_date', '<=', '2026-12-28')
      .execute();
    for (const row of rows) lesson[row.lesson_date] = row.id;
    const first = await parents.student(s.branch);
    child = first.studentId;
    await parents.members.member({
      branch: s.branch,
      classId: s.classId,
      studentId: child,
      from: '2026-09-01',
    });
    classmate = (await parents.student(s.branch)).studentId;
    await parents.members.member({
      branch: s.branch,
      classId: s.classId,
      studentId: classmate,
      from: '2026-09-01',
    });
    const session = await parents.session(first.relativeId);
    parent = { cookie: session.cookie, accountId: session.account.id };

    // The first quarter stays graded: a classwork of 12 October.
    await scoreOn('2026-10-12', 'October dictation', 8);

    // The second quarter is graded at first: on 9 November a mark, a classwork with a comment
    // visible to parents, a comment visible to parents on the mark, and the general notes.
    await as(teacher, '2026-11-09T18:00:00+05:00', async (calls) =>
      ok(
        await calls.post(`/api/journal/lessons/${lesson['2026-11-09']}/attendance`, {
          saves: [{ studentId: child, mark: 1, version: null }],
        }),
      ),
    );
    const kept = await scoreOn('2026-11-09', 'KEPT-classwork', 6);
    await as(teacher, '2026-11-09T18:00:00+05:00', async (calls) => {
      ok(
        await calls.put('/api/journal/comments', {
          on: { target: 'work', lessonId: lesson['2026-11-09'], studentId: child, workId: kept },
          body: 'KEPT-work-comment',
          visibility: 'parents',
          version: null,
        }),
      );
      ok(
        await calls.put('/api/journal/comments', {
          on: { target: 'mark', lessonId: lesson['2026-11-09'], studentId: child },
          body: 'KEPT-mark-comment',
          visibility: 'parents',
          version: null,
        }),
      );
    });
    await note('2026-11-09', child, 'Read chapter two aloud, parents', 'parents');
    await note('2026-11-09', classmate, 'OTHER-child-note', 'parents');

    // A rating exam row of the second quarter with the child's entry and a comment visible to
    // parents, as the journal stores them.
    const writer = await load.classes.account();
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
    const journal = (
      await t.database.migrator
        .selectFrom('journals')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('subject_id', '=', s.subject)
        .executeTakeFirstOrThrow()
    ).id;
    t.clock.set('2026-11-09T18:00:00+05:00');
    await t.app.get(Transactions).run([s.branch], async (transaction) => {
      await t.app.get(Audit).record(transaction, {
        branchId: s.branch,
        actorId: writer,
        action: 'journal.rating_entry',
      });
      const exam = await transaction
        .insertInto('journal_rating_exams')
        .values({
          branch_id: s.branch,
          journal_id: journal,
          quarter_id: q2,
          exam_date: '2026-11-09',
          version: 1,
          changed_by: writer,
          changed_at: new Date('2026-11-09T18:00:00+05:00'),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await transaction
        .insertInto('journal_rating_entries')
        .values({
          branch_id: s.branch,
          rating_exam_id: exam.id,
          student_id: child,
          kind: 'score',
          score: 81,
          version: 1,
          changed_by: writer,
          changed_how: 'entry',
          changed_at: new Date('2026-11-09T18:00:00+05:00'),
        })
        .execute();
      await transaction
        .insertInto('journal_comments')
        .values({
          branch_id: s.branch,
          student_id: child,
          target: 'rating',
          rating_exam_id: exam.id,
          body: 'KEPT-rating-comment',
          visibility: 'parents',
          version: 1,
          changed_by: writer,
          changed_how: 'entry',
          changed_at: new Date('2026-11-09T18:00:00+05:00'),
        })
        .execute();
    });
    t.clock.set(START);

    // The Academic Vice Principal makes the subject comments only from the second quarter and
    // keeps the entries (`edge/journal`: "A subject with entries becomes comments only").
    const asked = await editSubject({
      journalType: 'comments_only',
      ratingExam: false,
      switchesFrom: 2,
    });
    const details =
      (asked.body as { error?: { code?: string; details?: { count?: number }[] } }).error ?? {};
    expect(details.code, JSON.stringify(asked.body).slice(0, 600)).toBe(
      'subject_comments_only_entries',
    );
    const seen = (details.details ?? []).reduce((sum, one) => sum + (one.count ?? 0), 0);
    ok(
      await editSubject({
        journalType: 'comments_only',
        ratingExam: false,
        switchesFrom: 2,
        entries: { choice: 'keep', seen },
      }),
    );

    // The notes of the comments-only lessons: one for staff, one for the tutor, one visible to
    // parents, one on a lesson the child is then exempt from, one on a lesson then cancelled.
    await note('2026-11-16', child, 'STAFF-note', 'staff');
    await note('2026-11-23', child, 'TUTOR-note', 'tutor');
    await note('2026-11-30', child, 'Asked a good question, parents', 'parents');
    await note('2026-12-07', child, 'EXEMPT-note', 'parents');
    await t.app.get(Transactions).run([s.branch], async (transaction) => {
      await t.app.get(Audit).record(transaction, {
        branchId: s.branch,
        actorId: writer,
        action: 'exemption.create',
      });
      await transaction
        .insertInto('exemptions')
        .values({
          branch_id: s.branch,
          student_id: child,
          year_id: s.year,
          batch_id: '019a0000-0000-7000-8000-0000000000c1',
          kind: 'temporary',
          all_subjects: true,
          start_date: '2026-12-07',
          end_date: '2026-12-07',
          start_time: null,
          end_time: null,
          category: 'illness',
          detail: 'A certificate from the clinic, staff only',
          granted_by: writer,
          granted_at: new Date(0),
          version: 0,
          changed_at: new Date(0),
        })
        .execute();
    });
    // The teacher is away on 30 November (an absence entered after the note): the note stays shown,
    // as in the digest; comments-only lessons have no status (decision 3).
    await t.database.migrator
      .insertInto('absences')
      .values({
        staff_id: s.teacher.staffId,
        starts_on: '2026-11-30',
        ends_on: '2026-11-30',
        applies_from: new Date('2026-11-30T00:00:00+05:00'),
        applies_until: new Date('2026-12-01T00:00:00+05:00'),
        reason: 'Ill',
        created_by: vice.account.id,
      })
      .execute();
    // A note on a lesson cancelled afterwards, its cancel stored as a one-day cancel stores it.
    await note('2026-12-14', child, 'CANCELLED-note', 'parents');
    await t.database.migrator
      .updateTable('lessons')
      .set({ cancel_cause: 'reason', cancel_reason: 'The class went to the museum' })
      .where('id', '=', lesson['2026-12-14'] ?? '')
      .execute();
  }, 600_000);

  afterAll(async () => {
    await t.close();
  });

  it('lists only the notes visible to parents, by lesson date, newest first, and nothing else', async () => {
    const answer = await grades(q2);
    const rows = rowsOf(answer, s.subject);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      subject: expect.objectContaining({ id: s.subject }) as unknown,
      final: false,
      attendanceOnly: false,
      figures: null,
      attendance: null,
      year: null,
      scores: [],
      rating: null,
      ratingComments: [],
      commentsOnly: true,
      lessonNotes: [
        { date: '2026-11-30', body: 'Asked a good question, parents' },
        { date: '2026-11-09', body: 'Read chapter two aloud, parents' },
      ],
    });
    // A staff-only note, a note for the tutor, a classmate's note, a note on an exempt or
    // cancelled lesson and every comment of a kept entry never leave the server.
    const text = JSON.stringify(answer);
    for (const hidden of [
      'STAFF-note',
      'TUTOR-note',
      'OTHER-child-note',
      'EXEMPT-note',
      'CANCELLED-note',
      'KEPT-work-comment',
      'KEPT-mark-comment',
      'KEPT-rating-comment',
      'KEPT-classwork',
    ]) {
      expect(text).not.toContain(hidden);
    }
  });

  it('answers the graded quarter before the switch as before, with no notes', async () => {
    const rows = rowsOf(await grades(q1), s.subject);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.commentsOnly).toBe(false);
    expect(rows[0]?.lessonNotes).toEqual([]);
    expect(rows[0]?.figures).not.toBeNull();
    expect(rows[0]?.scores.map((one) => [one.date, one.title, one.score])).toEqual([
      ['2026-10-12', 'October dictation', 8],
    ]);
  });

  it('lists a comments-only subject with no note visible to parents, with none', async () => {
    const other = await parents.student(s.branch);
    await parents.members.member({
      branch: s.branch,
      classId: s.classId,
      studentId: other.studentId,
      from: '2026-09-01',
    });
    await note('2026-11-16', other.studentId, 'STAFF-only for the other child', 'staff');
    const session = await parents.session(other.relativeId);
    const saved = parent;
    parent = { cookie: session.cookie, accountId: session.account.id };
    try {
      const answer = portalGradesSchema.parse(ok(await gradesOf(other.studentId, q2)));
      const rows = rowsOf(answer, s.subject);
      expect(rows.map((one) => [one.commentsOnly, one.lessonNotes, one.scores])).toEqual([
        [true, [], []],
      ]);
    } finally {
      parent = saved;
    }
  });

  it('lists the subject in a started quarter before any lesson of it was held', async () => {
    // The third quarter is comments only too (the switch holds from the second on); at 11
    // January, 07:00, before its first Monday's lesson has not started.
    t.clock.set('2027-01-11T07:00:00+05:00');
    try {
      await t.database.migrator
        .updateTable('sessions')
        .set({
          created_at: new Date('2027-01-11T07:00:00+05:00'),
          last_used_at: new Date('2027-01-11T07:00:00+05:00'),
        })
        .where('account_id', '=', parent.accountId)
        .execute();
      const response = await request(t.kit.server)
        .get(`/api/portal/children/${child}/grades`)
        .set('Cookie', parent.cookie);
      const answer = portalGradesSchema.parse(ok(response));
      const q3 = answer.quarters.find((one) => one.number === 3)?.id;
      expect(answer.quarterId).toBe(q3);
      expect(rowsOf(answer, s.subject).map((one) => [one.commentsOnly, one.lessonNotes])).toEqual([
        [true, []],
      ]);
    } finally {
      t.clock.set(START);
    }
  });

  it('refuses another family’s child with 404', async () => {
    const response = await gradesOf(classmate, q2);
    expect(response.status).toBe(404);
    expect(JSON.stringify(response.body)).not.toContain('OTHER-child-note');
  });

  it('shows no past score of a comments-only quarter and no second row for it', async () => {
    const creator = await load.classes.account();
    await t.database.migrator
      .updateTable('branches')
      .set({ go_live_date: '2026-11-16' })
      .where('id', '=', s.branch)
      .execute();
    const upload = await t.database.migrator
      .insertInto('past_mark_uploads')
      .values({
        branch_id: s.branch,
        file_name: 'past-marks.xlsx',
        file_sha256: 'ab'.repeat(32),
        rows: JSON.stringify([]),
        row_count: 1,
        uploaded_by: creator,
        uploaded_at: new Date(START),
        confirmed_by: creator,
        confirmed_at: new Date(START),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await t.database.migrator
      .insertInto('past_works')
      .values({
        branch_id: s.branch,
        upload_id: upload.id,
        academic_year_id: s.year,
        student_id: child,
        subject_id: s.subject,
        school_date: '2026-11-10',
        lesson_number: 1,
        kind: 'classwork',
        position: 1,
        title: 'PAST-classwork',
        score: 7,
        total: 10,
      })
      .execute();
    // The control: the same past score in the first quarter, graded, is listed, so the row is read.
    await t.database.migrator
      .insertInto('past_works')
      .values({
        branch_id: s.branch,
        upload_id: upload.id,
        academic_year_id: s.year,
        student_id: child,
        subject_id: s.subject,
        school_date: '2026-10-13',
        lesson_number: 1,
        kind: 'classwork',
        position: 1,
        title: 'PAST-control',
        score: 7,
        total: 10,
      })
      .execute();
    expect(
      rowsOf(await grades(q1), s.subject).flatMap((one) => one.scores.map((score) => score.title)),
    ).toContain('PAST-control');
    const answer = await grades(q2);
    expect(JSON.stringify(answer)).not.toContain('PAST-classwork');
    expect(rowsOf(answer, s.subject).map((one) => [one.commentsOnly, one.scores])).toEqual([
      [true, []],
    ]);
  });

  it('leaves a graded subject of the same quarter as it was beside a comments-only one', async () => {
    // Another branch: the other class has graded maths and an attendance-only subject of its own
    // teacher, which becomes comments only from the second quarter (no entries: a free change).
    const secondTeacher = await t.kit.completeSession('Sardor', 'Yusupov');
    const two = await publishedScene(t, load, {
      graded: true,
      secondSubject: true,
      accounts: { teacher: secondTeacher.account.id },
    });
    await t.kit.giveRole(secondTeacher.account.id, {
      role: 'teacher',
      branchId: two.branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    const secondVice = await t.kit.completeSession('Nodira', 'Xolmatova');
    await t.kit.giveRole(secondVice.account.id, {
      role: 'academic_vice_principal',
      branchId: two.branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    const second = two.secondSubject ?? '';
    const pupil = await parents.student(two.branch);
    await parents.members.member({
      branch: two.branch,
      classId: two.otherClass,
      studentId: pupil.studentId,
      from: '2026-09-01',
    });
    const session = await parents.session(pupil.relativeId);
    const family = { cookie: session.cookie, accountId: session.account.id };
    const read = async () =>
      portalGradesSchema.parse(ok(await gradesOf(pupil.studentId, undefined, family)));
    const before = await read();
    const mathsBefore = rowsOf(before, two.subject);
    expect(mathsBefore.map((one) => [one.commentsOnly, one.figures === null])).toEqual([
      [false, false],
    ]);
    expect(rowsOf(before, second).map((one) => one.attendanceOnly)).toEqual([true]);

    ok(
      await editSubject(
        { journalType: 'comments_only', ratingExam: false, switchesFrom: 2 },
        { caller: secondVice, branch: two.branch, subjectId: second },
      ),
    );
    const lessonOf = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', two.otherClass)
        .where('subject_id', '=', second)
        .where('lesson_date', '=', '2026-11-30')
        .executeTakeFirstOrThrow()
    ).id;
    await as(
      secondTeacher,
      '2026-11-30T18:00:00+05:00',
      async (calls) =>
        ok(
          await calls.put('/api/journal/comments', {
            on: { target: 'note', lessonId: lessonOf, studentId: pupil.studentId },
            body: 'Sang the anthem well, parents',
            visibility: 'parents',
            version: null,
          }),
        ),
      two.branch,
    );

    const after = await read();
    expect(after.quarterId).toBe(before.quarterId);
    // The graded subject's row is unchanged; the other subject is now comments only, notes only.
    expect(rowsOf(after, two.subject)).toEqual(mathsBefore);
    expect(
      rowsOf(after, second).map((one) => [one.commentsOnly, one.attendanceOnly, one.lessonNotes]),
    ).toEqual([[true, false, [{ date: '2026-11-30', body: 'Sang the anthem well, parents' }]]]);
  });
});
