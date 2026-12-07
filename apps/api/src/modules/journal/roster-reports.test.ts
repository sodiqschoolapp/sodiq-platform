import {
  REQUEST_KEY_HEADER,
  personalDataReportSchema,
  rosterReportSchema,
  rosterReportsOpenSchema,
  rosterReportsSchema,
  type RosterReport,
} from '@sodiq/shared';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CellsKit } from '../../testing/cells-kit.js';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import { gradeOf, ownRoleOf } from '../../testing/own-class-cases.js';
import { publishedScene } from '../../testing/published-scene.js';

/** Tuesday 27 October 2026, noon in Tashkent: the Mondays 12, 19 and 26 October are held. */
const MOMENT = '2026-10-27T12:00:00+05:00';
/** Monday 21 December 2026: the October lessons are past the edit period of 30 days. */
const LATE = '2026-12-21T12:00:00+05:00';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ?? `status ${response.status}`;

// All names are invented. Task 11.56 (owner, 7 December 2026, approved in chat): "Not in this
// group" (docs/spec/07-journal.md, Entering data: Not in this group; docs/spec/05-classes-groups-
// subjects.md, Roster reports).
describe('roster reports', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let names = 0;

  const account = async () => {
    names += 1;
    return t.kit.completeSession('Nodira', `Saidova${'a'.repeat(names % 7)}`);
  };

  type Held = Parameters<DayTemplatesKit['kit']['giveRole']>[1];
  type Browser = { cookie: string; account: { id: string } };
  interface Calls {
    get: (branch: string, path: string) => Promise<Response>;
    post: (branch: string, path: string, body?: object) => Promise<Response>;
  }

  /** Runs `work` with the clock at `moment` and the roles given from 1 September. */
  async function as<T>(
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
        get: (branch, path) => t.get(path, branch, browser.cookie),
        post: (branch, path, body) =>
          t.post(path, branch, body ?? {}, browser.cookie).set(REQUEST_KEY_HEADER, randomUUID()),
      });
    } finally {
      t.clock.set(START);
    }
  }

  /** A student of the class from 1 September, named as given. */
  const student = async (branch: string, classId: string, last: string): Promise<string> => {
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const id = await members.student(branch, {
      startsOn: '2026-09-01',
      grade: await gradeOf(t.database.migrator, classId),
    });
    await t.database.migrator
      .updateTable('students')
      .set({ first_name: 'Ali', last_name: last })
      .where('id', '=', id)
      .execute();
    await members.member({ branch, classId, studentId: id, from: '2026-09-01' });
    return id;
  };

  const lessonsOf = async (classId: string) =>
    (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', classId)
        .where('lesson_date', '<=', '2026-10-31')
        .orderBy('starts_at')
        .execute()
    ).map((row) => row.id);

  const journalOf = async (classId: string) =>
    (
      await t.database.migrator
        .selectFrom('journals')
        .select('id')
        .where('class_id', '=', classId)
        .executeTakeFirstOrThrow()
    ).id;

  /**
   * The scene of 6.2: maths of 7th grade on the Mondays 12, 19 and 26 October at 08:00, taught by
   * the scene's teacher; Ahmedov and Boboyev in the class, Karimov in the other class.
   */
  async function scene(accounts: { teacher?: string; spare?: string } = {}) {
    const s = await publishedScene(t, load, { accounts });
    const [first, second, third] = await lessonsOf(s.classId);
    if (first === undefined || second === undefined || third === undefined) {
      throw new Error('The scene has three lessons in October.');
    }
    return {
      ...s,
      first,
      second,
      third,
      journal: await journalOf(s.classId),
      ahmedov: await student(s.branch, s.classId, 'Ahmedov'),
      boboyev: await student(s.branch, s.classId, 'Boboyev'),
      karimov: await student(s.branch, s.otherClass, 'Karimov'),
    };
  }

  const send = (
    calls: Calls,
    branch: string,
    body: { lessonId: string; studentId: string; message?: string | null },
  ) => calls.post(branch, '/api/journal/roster-reports', body);

  const sent = (response: Response): RosterReport => {
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return rosterReportSchema.parse(response.body);
  };

  const openOf = async (calls: Calls, branch: string, journal: string) => {
    const response = await calls.get(branch, `/api/journal/journals/${journal}/roster-reports`);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return rosterReportsOpenSchema.parse(response.body).studentIds;
  };

  const listOf = async (calls: Calls, branch: string, query = '') => {
    const response = await calls.get(branch, `/api/journal/roster-reports${query}`);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return rosterReportsSchema.parse(response.body).reports;
  };

  /** Every report row and every roster report entry, to compare before and after a refusal. */
  const written = async () => [
    await t.database.migrator.selectFrom('roster_reports').selectAll().orderBy('id').execute(),
    await t.database.migrator
      .selectFrom('audit_log')
      .select(['id'])
      .where('action', 'like', 'roster_report.%')
      .orderBy('id')
      .execute(),
    await t.database.migrator
      .selectFrom('notifications')
      .select('id')
      .where('kind', '=', 'roster.reported')
      .orderBy('id')
      .execute(),
  ];

  const noticesOf = async (accountId: string) =>
    (
      await t.database.migrator
        .selectFrom('notifications')
        .select('data')
        .where('account_id', '=', accountId)
        .where('kind', '=', 'roster.reported')
        .orderBy('id')
        .execute()
    ).map((row) => row.data);

  /** A Tutor (or Class teacher) of the class: the role, a staff record and a Tutor row. */
  async function tutorOf(branch: string, classId: string): Promise<Browser> {
    const browser = await account();
    const assignment = await t.kit.giveRole(browser.account.id, {
      role: ownRoleOf(await gradeOf(t.database.migrator, classId)),
      branchId: branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    await load.classes.person(branch, ['uz'], { accountId: browser.account.id });
    await load.classes.tutorRow(branch, classId, assignment.id);
    return browser;
  }

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
  });

  afterAll(async () => {
    await t.close();
  });

  it('sends a report from a class lesson, audited and notified, marks the row "Reported" until it is handled, and lets a new one be sent then (the Done when)', async () => {
    const owner = await account();
    const s = await scene({ teacher: owner.account.id });
    const vice = await account();
    const head = await account();
    const otherHead = await account();
    await t.kit.giveRole(vice.account.id, {
      role: 'academic_vice_principal',
      branchId: s.branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    await t.kit.giveRole(head.account.id, {
      role: 'head_teacher',
      branchId: s.branch,
      subjectIds: [s.subject],
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    await t.kit.giveRole(otherHead.account.id, {
      role: 'head_teacher',
      branchId: s.branch,
      subjectIds: [await load.classes.subject()],
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    const report = await as(owner, [{ role: 'teacher', branchId: s.branch }], async (calls) => {
      expect(await openOf(calls, s.branch, s.journal)).toEqual([]);
      const report = sent(
        await send(calls, s.branch, {
          lessonId: s.second,
          studentId: s.ahmedov,
          message: '  Moved to the other class in October  ',
        }),
      );
      expect(report).toMatchObject({
        student: { id: s.ahmedov, name: 'Ahmedov Ali' },
        unit: { kind: 'class', id: s.classId },
        subject: { id: s.subject },
        journalId: s.journal,
        lesson: { id: s.second, date: '2026-10-19', start: 8 * 60 },
        sentBy: { staffId: s.teacher.staffId },
        sentAt: new Date(MOMENT).toISOString(),
        message: 'Moved to the other class in October',
        handledAt: null,
        handledBy: null,
      });
      expect(report.sentBy.name).not.toBe('');
      expect(report.unit.name).not.toBe('');
      expect(await openOf(calls, s.branch, s.journal)).toEqual([s.ahmedov]);
      // One open report per student and journal, from any lesson of the journal.
      const again = await send(calls, s.branch, { lessonId: s.third, studentId: s.ahmedov });
      expect([again.status, codeOf(again)]).toEqual([409, 'roster_report_open']);
      // Another student is reported apart; an empty message is none.
      const other = sent(
        await send(calls, s.branch, { lessonId: s.third, studentId: s.boboyev, message: '   ' }),
      );
      expect(other.message).toBeNull();
      expect(await openOf(calls, s.branch, s.journal)).toEqual(
        [s.ahmedov, s.boboyev].sort((a, b) => a.localeCompare(b)),
      );
      return report;
    });
    const entries = await t.entries('roster_report.send', report.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actor_id: owner.account.id,
      branch_id: s.branch,
      record_type: 'roster_report',
      new_value: {
        studentId: s.ahmedov,
        journalId: s.journal,
        lessonId: s.second,
        message: 'Moved to the other class in October',
      },
    });
    // `05`: the Academic Vice Principal and the Head Teachers of the subject; never the sender,
    // never a Head Teacher of another subject.
    for (const reader of [vice, head]) {
      expect(await noticesOf(reader.account.id)).toEqual([
        {
          sender: report.sentBy.name,
          student: 'Ahmedov Ali',
          unit: report.unit.name,
          date: '2026-10-19',
        },
        expect.objectContaining({ student: 'Boboyev Ali' }),
      ]);
    }
    expect(await noticesOf(otherHead.account.id)).toEqual([]);
    expect(await noticesOf(owner.account.id)).toEqual([]);
    // Handled: the row no longer shows "Reported", and a new report may be sent.
    await as(vice, [], async (calls) => {
      const handled = await calls.post(
        s.branch,
        `/api/journal/roster-reports/${report.id}/handled`,
        {
          handled: true,
        },
      );
      expect(handled.status, JSON.stringify(handled.body)).toBe(200);
      expect(rosterReportSchema.parse(handled.body)).toMatchObject({
        handledAt: new Date(MOMENT).toISOString(),
        handledBy: { accountId: vice.account.id },
      });
    });
    await as(owner, [], async (calls) => {
      expect(await openOf(calls, s.branch, s.journal)).toEqual([s.boboyev]);
      const renewed = sent(
        await send(calls, s.branch, { lessonId: s.third, studentId: s.ahmedov }),
      );
      expect(renewed.id).not.toBe(report.id);
      expect(await openOf(calls, s.branch, s.journal)).toEqual(
        [s.ahmedov, s.boboyev].sort((a, b) => a.localeCompare(b)),
      );
    });
  });

  it('sends a report from a group lesson, naming the group (a group journal)', async () => {
    const owner = await account();
    const s = await scene({ teacher: owner.account.id });
    const cells = await CellsKit.create(t.database.migrator);
    const group = await cells.lessons.load.classes.group(s.branch, s.year, cells.subject, [
      s.classId,
    ]);
    await cells.lessons.inGroup(s.branch, group, cells.subject, s.ahmedov);
    const lesson = await cells.groupLesson(s.branch, s.year, group, '2026-10-22');
    await t.database.migrator
      .updateTable('lessons')
      .set({ teacher_id: s.teacher.staffId })
      .where('id', '=', lesson)
      .execute();
    const journal =
      (
        await t.database.migrator
          .selectFrom('journals')
          .select('id')
          .where('group_id', '=', group)
          .executeTakeFirst()
      )?.id ??
      (
        await t.database.migrator
          .insertInto('journals')
          .values({
            branch_id: s.branch,
            academic_year_id: s.year,
            class_id: null,
            group_id: group,
            subject_id: cells.subject,
            runs: '{[2026-09-01,)}',
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    await as(owner, [{ role: 'teacher', branchId: s.branch }], async (calls) => {
      const report = sent(await send(calls, s.branch, { lessonId: lesson, studentId: s.ahmedov }));
      expect(report).toMatchObject({
        unit: { kind: 'group', id: group },
        journalId: journal,
        subject: { id: cells.subject },
        lesson: { id: lesson, date: '2026-10-22' },
      });
      expect(report.unit.name).not.toBe('');
      // Boboyev is in the class, not in the group.
      const outside = await send(calls, s.branch, { lessonId: lesson, studentId: s.boboyev });
      expect([outside.status, codeOf(outside)]).toEqual([409, 'roster_report_not_member']);
      expect(await openOf(calls, s.branch, journal)).toEqual([s.ahmedov]);
      // The class journal of the same subject keeps its own reports.
      expect(await openOf(calls, s.branch, s.journal)).toEqual([]);
    });
  });

  it('lets the substitute of the lesson send it, also after the edit period, and the Academic Vice Principal who teaches it', async () => {
    const owner = await account();
    const substitute = await account();
    const s = await scene({ teacher: owner.account.id, spare: substitute.account.id });
    await t.database.migrator
      .updateTable('lessons')
      .set({ teacher_id: s.spareTeacher.staffId })
      .where('id', '=', s.first)
      .execute();
    await as(
      substitute,
      [{ role: 'teacher', branchId: s.branch }],
      async (calls) => {
        const report = sent(
          await send(calls, s.branch, { lessonId: s.first, studentId: s.ahmedov }),
        );
        expect(report).toMatchObject({
          sentBy: { staffId: s.spareTeacher.staffId },
          sentAt: new Date(LATE).toISOString(),
        });
        // The substitute's lesson only.
        const other = await send(calls, s.branch, { lessonId: s.second, studentId: s.boboyev });
        expect([other.status, codeOf(other)]).toEqual([403, 'roster_report_scope']);
      },
      LATE,
    );
    // The owner of the journal also enters a lesson a substitute held: Boboyev.
    await as(
      owner,
      [{ role: 'academic_vice_principal', branchId: s.branch }],
      async (calls) => {
        const report = sent(
          await send(calls, s.branch, { lessonId: s.first, studentId: s.boboyev }),
        );
        expect(report.sentBy.staffId).toBe(s.teacher.staffId);
      },
      LATE,
    );
    const entry = (await t.entries('roster_report.send')).at(-1);
    expect(entry?.['actor_id']).toBe(owner.account.id);
  });

  it('refuses a teacher of another journal, the Tutor of the class and a Head Teacher of the subject who do not teach the lesson, a student not in it and a lesson not held, writing nothing', async () => {
    const owner = await account();
    const other = await account();
    const s = await scene({ teacher: owner.account.id, spare: other.account.id });
    const tutor = await tutorOf(s.branch, s.classId);
    const head = await account();
    const before = await written();
    await as(other, [{ role: 'teacher', branchId: s.branch }], async (calls) => {
      const refused = await send(calls, s.branch, { lessonId: s.second, studentId: s.ahmedov });
      expect([refused.status, codeOf(refused)]).toEqual([403, 'roster_report_scope']);
      const notOpened = await calls.get(
        s.branch,
        `/api/journal/journals/${s.journal}/roster-reports`,
      );
      expect([notOpened.status, codeOf(notOpened)]).toEqual([403, 'journal_scope']);
    });
    await as(tutor, [], async (calls) => {
      const refused = await send(calls, s.branch, { lessonId: s.second, studentId: s.ahmedov });
      expect([refused.status, codeOf(refused)]).toEqual([403, 'roster_report_scope']);
      // "Reported" in the journals of own class only.
      expect(await openOf(calls, s.branch, s.journal)).toEqual([]);
      const otherClass = await calls.get(
        s.branch,
        `/api/journal/journals/${await journalOf(s.otherClass)}/roster-reports`,
      );
      expect([otherClass.status, codeOf(otherClass)]).toEqual([403, 'journal_scope']);
    });
    await as(
      head,
      [
        { role: 'head_teacher', branchId: s.branch, subjectIds: [s.subject] },
        { role: 'academic_vice_principal', branchId: s.branch },
      ],
      async (calls) => {
        // Reads every report of the branch, sends from none of its lessons (no staff record).
        const refused = await send(calls, s.branch, { lessonId: s.second, studentId: s.ahmedov });
        expect([refused.status, codeOf(refused)]).toEqual([403, 'roster_report_scope']);
      },
    );
    await as(owner, [{ role: 'teacher', branchId: s.branch }], async (calls) => {
      const outside = await send(calls, s.branch, { lessonId: s.second, studentId: s.karimov });
      expect([outside.status, codeOf(outside)]).toEqual([409, 'roster_report_not_member']);
    });
    await as(
      owner,
      [],
      async (calls) => {
        const early = await send(calls, s.branch, { lessonId: s.second, studentId: s.ahmedov });
        expect([early.status, codeOf(early)]).toEqual([409, 'entry_not_started']);
      },
      '2026-10-19T07:59:00+05:00',
    );
    await t.database.migrator
      .updateTable('lessons')
      .set({ cancel_cause: 'reason', cancel_reason: 'School trip' })
      .where('id', '=', s.third)
      .execute();
    await as(owner, [], async (calls) => {
      const cancelled = await send(calls, s.branch, { lessonId: s.third, studentId: s.ahmedov });
      expect([cancelled.status, codeOf(cancelled)]).toEqual([409, 'lesson_cancelled_cell']);
      const long = await send(calls, s.branch, {
        lessonId: s.second,
        studentId: s.ahmedov,
        message: 'a'.repeat(501),
      });
      expect(long.status).toBe(400);
    });
    expect(await written()).toEqual(before);
  });

  it('answers 404 for another branch’s or an unknown lesson, student, journal and report, writing nothing', async () => {
    const owner = await account();
    const s = await scene({ teacher: owner.account.id });
    const theirTeacher = await account();
    const elsewhere = await scene({ teacher: theirTeacher.account.id });
    const theirs = await as(
      theirTeacher,
      [{ role: 'teacher', branchId: elsewhere.branch }],
      async (calls) =>
        sent(
          await send(calls, elsewhere.branch, {
            lessonId: elsewhere.second,
            studentId: elsewhere.ahmedov,
          }),
        ),
    );
    const before = await written();
    await as(owner, [{ role: 'teacher', branchId: s.branch }], async (calls) => {
      for (const lessonId of [elsewhere.second, randomUUID()]) {
        const missing = await send(calls, s.branch, { lessonId, studentId: s.ahmedov });
        expect([missing.status, codeOf(missing)], lessonId).toEqual([404, 'not_found']);
      }
      for (const studentId of [elsewhere.ahmedov, randomUUID()]) {
        const missing = await send(calls, s.branch, { lessonId: s.second, studentId });
        expect([missing.status, codeOf(missing)], studentId).toEqual([404, 'not_found']);
      }
      for (const journal of [elsewhere.journal, randomUUID()]) {
        const missing = await calls.get(
          s.branch,
          `/api/journal/journals/${journal}/roster-reports`,
        );
        expect([missing.status, codeOf(missing)], journal).toEqual([404, 'not_found']);
      }
    });
    const admin = await account();
    await as(admin, [{ role: 'super_admin' }], async (calls) => {
      for (const id of [theirs.id, randomUUID()]) {
        const one = await calls.get(s.branch, `/api/journal/roster-reports/${id}`);
        expect([one.status, codeOf(one)], id).toEqual([404, 'not_found']);
        for (const handled of [true, false]) {
          const marked = await calls.post(s.branch, `/api/journal/roster-reports/${id}/handled`, {
            handled,
          });
          expect([marked.status, codeOf(marked)], id).toEqual([404, 'not_found']);
        }
      }
      // The list of the branch never holds another branch's report.
      expect((await listOf(calls, s.branch)).map((one) => one.id)).not.toContain(theirs.id);
    });
    expect(await written()).toEqual(before);
  });

  it('lists the reports for the Academic Vice Principal and the Head Teachers of the subject, open first, with the state filter, and refuses another subject’s', async () => {
    const owner = await account();
    const s = await scene({ teacher: owner.account.id });
    const first = await as(owner, [{ role: 'teacher', branchId: s.branch }], async (calls) =>
      sent(await send(calls, s.branch, { lessonId: s.first, studentId: s.ahmedov })),
    );
    const second = await as(
      owner,
      [],
      async (calls) =>
        sent(await send(calls, s.branch, { lessonId: s.second, studentId: s.boboyev })),
      '2026-10-27T13:00:00+05:00',
    );
    const vice = await account();
    await as(vice, [{ role: 'academic_vice_principal', branchId: s.branch }], async (calls) => {
      expect((await listOf(calls, s.branch)).map((one) => one.id)).toEqual([second.id, first.id]);
      const handled = await calls.post(
        s.branch,
        `/api/journal/roster-reports/${second.id}/handled`,
        {
          handled: true,
        },
      );
      expect(handled.status, JSON.stringify(handled.body)).toBe(200);
      // The open ones first.
      expect((await listOf(calls, s.branch)).map((one) => one.id)).toEqual([first.id, second.id]);
      expect((await listOf(calls, s.branch, '?state=open')).map((one) => one.id)).toEqual([
        first.id,
      ]);
      expect((await listOf(calls, s.branch, '?state=handled')).map((one) => one.id)).toEqual([
        second.id,
      ]);
      const misspelled = await calls.get(s.branch, '/api/journal/roster-reports?stat=open');
      expect(misspelled.status).toBe(400);
    });
    const head = await account();
    await as(
      head,
      [{ role: 'head_teacher', branchId: s.branch, subjectIds: [s.subject] }],
      async (calls) => {
        expect((await listOf(calls, s.branch)).map((one) => one.id)).toEqual([first.id, second.id]);
        const one = await calls.get(s.branch, `/api/journal/roster-reports/${first.id}`);
        expect(one.status).toBe(200);
        expect(rosterReportSchema.parse(one.body).id).toBe(first.id);
      },
    );
    const senior = await account();
    await as(senior, [{ role: 'senior_head_teacher', subjectIds: [s.subject] }], async (calls) => {
      expect((await listOf(calls, s.branch)).map((one) => one.id)).toEqual([first.id, second.id]);
    });
    // A Head Teacher of another subject who also teaches this journal's subject elsewhere: the
    // Teacher's role reads no report, so the scope is the Head Teacher's subjects alone.
    const otherHead = await account();
    const before = await written();
    await as(
      otherHead,
      [
        { role: 'head_teacher', branchId: s.branch, subjectIds: [await load.classes.subject()] },
        { role: 'teacher', branchId: s.branch },
      ],
      async (calls) => {
        expect(await listOf(calls, s.branch)).toEqual([]);
        const one = await calls.get(s.branch, `/api/journal/roster-reports/${first.id}`);
        expect([one.status, codeOf(one)]).toEqual([403, 'roster_report_subject']);
        // Nor the "Reported" marks of a journal of another subject.
        const marks = await calls.get(s.branch, `/api/journal/journals/${s.journal}/roster-reports`);
        expect([marks.status, codeOf(marks)]).toEqual([403, 'journal_scope']);
        const marked = await calls.post(
          s.branch,
          `/api/journal/roster-reports/${first.id}/handled`,
          { handled: true },
        );
        expect([marked.status, codeOf(marked)]).toEqual([403, 'roster_report_subject']);
      },
    );
    const otherSenior = await account();
    await as(
      otherSenior,
      [{ role: 'senior_head_teacher', subjectIds: [await load.classes.subject()] }],
      async (calls) => {
        expect(await listOf(calls, s.branch)).toEqual([]);
        const marks = await calls.get(s.branch, `/api/journal/journals/${s.journal}/roster-reports`);
        expect([marks.status, codeOf(marks)]).toEqual([403, 'journal_scope']);
        const marked = await calls.post(
          s.branch,
          `/api/journal/roster-reports/${first.id}/handled`,
          { handled: true },
        );
        expect([marked.status, codeOf(marked)]).toEqual([403, 'roster_report_subject']);
      },
    );
    expect(await written()).toEqual(before);
  });

  it('marks a report handled and new again, audited, refuses the state it is in, and refuses "Mark new" while another is open', async () => {
    const owner = await account();
    const s = await scene({ teacher: owner.account.id });
    const head = await account();
    await t.kit.giveRole(head.account.id, {
      role: 'head_teacher',
      branchId: s.branch,
      subjectIds: [s.subject],
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    const report = await as(owner, [{ role: 'teacher', branchId: s.branch }], async (calls) =>
      sent(await send(calls, s.branch, { lessonId: s.first, studentId: s.ahmedov })),
    );
    const path = `/api/journal/roster-reports/${report.id}/handled`;
    await as(head, [], async (calls) => {
      const notYet = await calls.post(s.branch, path, { handled: false });
      expect([notYet.status, codeOf(notYet)]).toEqual([409, 'roster_report_state']);
      const handled = await calls.post(s.branch, path, { handled: true });
      expect(rosterReportSchema.parse(handled.body)).toMatchObject({
        handledAt: new Date(MOMENT).toISOString(),
        handledBy: { accountId: head.account.id },
      });
      const twice = await calls.post(s.branch, path, { handled: true });
      expect([twice.status, codeOf(twice)]).toEqual([409, 'roster_report_state']);
      const reopened = await calls.post(s.branch, path, { handled: false });
      expect(reopened.status, JSON.stringify(reopened.body)).toBe(200);
      expect(rosterReportSchema.parse(reopened.body)).toMatchObject({
        handledAt: null,
        handledBy: null,
      });
      expect((await calls.post(s.branch, path, { handled: true })).status).toBe(200);
    });
    expect(
      (await t.entries('roster_report.handled', report.id)).map((one) => [
        one['actor_id'],
        one['new_value'],
      ]),
    ).toEqual([
      [head.account.id, { studentId: s.ahmedov, handled: true }],
      [head.account.id, { studentId: s.ahmedov, handled: true }],
    ]);
    expect(
      (await t.entries('roster_report.reopened', report.id)).map((one) => one['new_value']),
    ).toEqual([{ studentId: s.ahmedov, handled: false }]);
    // A new report on the student and journal; the handled one cannot be opened beside it.
    await as(owner, [], async (calls) => {
      sent(await send(calls, s.branch, { lessonId: s.second, studentId: s.ahmedov }));
    });
    const before = await written();
    await as(head, [], async (calls) => {
      const clash = await calls.post(s.branch, path, { handled: false });
      expect([clash.status, codeOf(clash)]).toEqual([409, 'roster_report_open']);
    });
    expect(await written()).toEqual(before);
  });

  // `edge/people-roles-accounts`: "a copy of everything held about their child".
  it('gives the personal data report of the Super Admin every roster report on the student, handled ones marked, and counts them in its entry', async () => {
    const owner = await account();
    const s = await scene({ teacher: owner.account.id });
    const older = await as(owner, [{ role: 'teacher', branchId: s.branch }], async (calls) =>
      sent(
        await send(calls, s.branch, { lessonId: s.first, studentId: s.ahmedov, message: 'In 7 B' }),
      ),
    );
    const admin = await account();
    await as(admin, [{ role: 'super_admin' }], async (calls) => {
      expect(
        (
          await calls.post(s.branch, `/api/journal/roster-reports/${older.id}/handled`, {
            handled: true,
          })
        ).status,
      ).toBe(200);
    });
    const latest = await as(
      owner,
      [],
      async (calls) =>
        sent(await send(calls, s.branch, { lessonId: s.second, studentId: s.ahmedov })),
      '2026-10-27T13:00:00+05:00',
    );
    // Another student's report is never in it.
    await as(owner, [], async (calls) => {
      sent(await send(calls, s.branch, { lessonId: s.second, studentId: s.boboyev }));
    });
    const response = await as(admin, [], () =>
      t.post(`/api/people/students/${s.ahmedov}/report`, s.branch, undefined, admin.cookie),
    );
    expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(200);
    const report = personalDataReportSchema.parse(response.body);
    if (report.kind !== 'student') throw new Error('A student report was asked for.');
    const branch = await t.database.migrator
      .selectFrom('branches')
      .select('name')
      .where('id', '=', s.branch)
      .executeTakeFirstOrThrow();
    expect(report.rosterReports).toEqual([
      {
        id: latest.id,
        branch: branch.name,
        subject: latest.subject.names,
        unit: latest.unit.name,
        lessonDate: '2026-10-19',
        sentBy: latest.sentBy.name,
        sentAt: new Date('2026-10-27T13:00:00+05:00').toISOString(),
        message: null,
        handledAt: null,
      },
      {
        id: older.id,
        branch: branch.name,
        subject: older.subject.names,
        unit: older.unit.name,
        lessonDate: '2026-10-12',
        sentBy: older.sentBy.name,
        sentAt: new Date(MOMENT).toISOString(),
        message: 'In 7 B',
        handledAt: new Date(MOMENT).toISOString(),
      },
    ]);
    const entry = await t.database.migrator
      .selectFrom('audit_log')
      .select('details')
      .where('action', '=', 'student.personal_data_report')
      .where('record_id', '=', s.ahmedov)
      .executeTakeFirstOrThrow();
    expect(entry.details).toMatchObject({ rosterReports: 2 });
  });
});
