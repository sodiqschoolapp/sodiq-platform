import { withUid } from '../../testing/uids.js';
import { randomUUID } from 'node:crypto';
import {
  exemptionCreatedSchema,
  REQUEST_KEY_HEADER,
  studentDetailSchema,
  studentHistorySchema,
  studentMergePreviewSchema,
  studentMergeResultSchema,
  studentReportSchema,
  type StudentDetail,
  type StudentMergePreview,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { CellsKit, markInStore, workWithTotal } from '../../testing/cells-kit.js';
import { closeQuarter } from '../../testing/closing-kit.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { MembersKit, moveStudentBranch } from '../../testing/members-kit.js';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { relativesInput } from '../../testing/relatives-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';

const refusedWith = (response: Response, status: number, code: string) => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  expect(errorCode(response)).toBe(code);
};

// All names are invented. edge/students-classes-groups, "A student who left
// in 2025 is created again as new": "The Super Admin can merge two records;
// the older UID survives"; "A student is created twice by mistake ... 'leave'
// or the merge is used"; "Two people move the same student at the same
// moment. The second one gets 'student changed, reload'". Task 3.3d, pull
// request #98 with corrections 1 to 5 of its review. The clock stands at
// 23:55 on Saturday 10 October 2026 in Tashkent.
describe('the merge of two student records', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let northYear: string;
  let southYear: string;
  let members: MembersKit;
  let tutor: string;
  let headTeacher: string;
  let count = 0;

  /** A new student's body: grade 7, from the date given, in the class named. */
  function body(
    classId: string,
    startsOn: string,
    fields: Record<string, unknown> = {},
  ): Record<string, unknown> {
    count += 1;
    return {
      firstName: 'Nodira',
      lastName: `Saidova${'s'.repeat(count % 9)}${String.fromCharCode(97 + (count % 26))}`,
      paternalName: null,
      sex: 'female',
      birthDate: '2013-04-11',
      grade: 7,
      startsOn,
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
      contract: { number: `MG-2026/${String(count)}`, signedOn: '2026-08-20' },
      relatives: relativesInput(),
      classId,
      ...fields,
    };
  }

  /**
   * A student of a new 7th class of the branch from the date given; the
   * clock moves on a second after each, so that each UID is held later than
   * the one before (decision 3).
   */
  async function pupil(
    input: {
      branch?: string;
      from?: string;
      fields?: Record<string, unknown>;
      classId?: string;
    } = {},
  ): Promise<StudentDetail & { uid: string }> {
    const branch = input.branch ?? t.north;
    const year = branch === t.north ? northYear : southYear;
    const own = input.classId ?? (await classes.schoolClass(branch, year, { grade: 7 }));
    // Task 11.10: no UID is typed at the create; a UID asked for is typed by a correction.
    const { uid, ...fields } = input.fields ?? {};
    const response = await t.post(
      '/api/people/students',
      branch,
      body(own, input.from ?? '2026-09-02', fields),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    t.clock.advance(1000);
    const created = studentDetailSchema.parse(response.body);
    if (typeof uid !== 'string') {
      return withUid(created);
    }
    const typed = await t.put(`/api/people/students/${created.id}/uid`, branch, {
      uid,
      reason: 'Typed wrongly at enrolment.',
    });
    expect(typed.status, JSON.stringify(typed.body)).toBe(200);
    return withUid(studentDetailSchema.parse(typed.body));
  }

  const fresh = async (id: string, branch = t.north): Promise<StudentDetail & { uid: string }> => {
    const response = await t.get(`/api/people/students/${id}`, branch);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return withUid(studentDetailSchema.parse(response.body));
  };

  /** A student of a new 7th class of the north, whatever its UID (task 11.10: maybe none). */
  async function bare(from: string, fields: Record<string, unknown>): Promise<StudentDetail> {
    const own = await classes.schoolClass(t.north, northYear, { grade: 7 });
    const response = await t.post('/api/people/students', t.north, body(own, from, fields));
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    t.clock.advance(1000);
    return studentDetailSchema.parse(response.body);
  }

  /** A UID held before the platform (`04`: "Students who already have a UID keep it"). */
  async function holdUid(id: string, uid: string): Promise<void> {
    await t.database.migrator.transaction().execute(async (transaction) => {
      await transaction
        .insertInto('student_uids')
        .values({ uid, student_id: id, branch_id: t.north, held_from: new Date(t.clock.now()) })
        .execute();
      await transaction.updateTable('students').set({ uid }).where('id', '=', id).execute();
    });
  }

  /** A leaving by the Super Admin, the last day given. */
  async function leave(id: string, lastDay: string, branch = t.north): Promise<void> {
    const response = await t.post(`/api/people/students/${id}/leaving`, branch, {
      lastDay,
      reason: 'Moved to another city',
      version: (await fresh(id, branch)).version,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  }

  const preview = (id: string, uid: string, branch = t.north, cookie?: string) =>
    t.get(`/api/people/students/${id}/merge?uid=${uid}`, branch, cookie);

  const previewOf = async (id: string, uid: string, branch = t.north) => {
    const response = await preview(id, uid, branch);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return studentMergePreviewSchema.parse(response.body);
  };

  const post = (id: string, input: object, branch = t.north, cookie?: string) =>
    t.post(`/api/people/students/${id}/merge`, branch, input, cookie);

  /** A merge as the screen sends it: the preview first, then its digest. */
  async function merge(id: string, uid: string, branch = t.north) {
    const seen = await previewOf(id, uid, branch);
    return post(id, { uid, reason: 'Created twice by mistake', digest: seen.digest }, branch);
  }

  const merged = (response: Response) => {
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return studentMergeResultSchema.parse(response.body);
  };

  /** Every row of the tables a merge writes, in every branch, and the log. */
  const rowsOf = () =>
    Promise.all([
      t.database.migrator.selectFrom('students').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('student_merges').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('student_statuses').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('student_contracts').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('class_memberships').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('group_memberships').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('student_moves').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('student_branch_moves').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('student_relatives').selectAll().orderBy('id').execute(),
      t.database.migrator
        .selectFrom('student_accounts')
        .selectAll()
        .orderBy('student_id')
        .execute(),
      t.database.migrator.selectFrom('student_uids').selectAll().orderBy('uid').execute(),
      t.database.migrator.selectFrom('relatives').selectAll().orderBy('id').execute(),
      // Task 9.4a: the early-warning entries marked handled a merge carries.
      t.database.migrator.selectFrom('early_warning_handled').selectAll().orderBy('id').execute(),
      // Task 6.3: the reasons of absence a merge carries (permission review, must-fix 1).
      t.database.migrator.selectFrom('student_absence_reasons').selectAll().orderBy('id').execute(),
      // Task 11.64: the card links a merge ends and leaves behind.
      t.database.migrator.selectFrom('student_card_links').selectAll().orderBy('id').execute(),
      // Task 11.53: the notes on a student a merge carries.
      t.database.migrator.selectFrom('student_notes').selectAll().orderBy('id').execute(),
      // Task 11.56: the roster reports a merge carries.
      t.database.migrator.selectFrom('roster_reports').selectAll().orderBy('id').execute(),
      // Task 8.5: the exemptions and what names the student beside them (review finding 5).
      t.database.migrator.selectFrom('exemptions').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('exemption_clears').selectAll().orderBy('id').execute(),
      t.database.migrator
        .selectFrom('exemption_reopened_cells')
        .selectAll()
        .orderBy('exemption_id')
        .orderBy('lesson_id')
        .execute(),
      t.database.migrator.selectFrom('exemption_move_offers').selectAll().orderBy('id').execute(),
      // Task 8.6: the journal data a merge carries or voids.
      t.database.migrator.selectFrom('journal_cells').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('journal_comments').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('journal_rating_entries').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('journal_voids').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('journal_optional_cells').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('forced_deletes').selectAll().orderBy('id').execute(),
      // Task 9.2b: the final results of closed quarters a merge carries.
      t.database.migrator.selectFrom('quarter_final_results').selectAll().orderBy('id').execute(),
      // Task 11.26: the past marks from before go-live a merge carries.
      t.database.migrator.selectFrom('past_mark_uploads').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('past_attendance').selectAll().orderBy('id').execute(),
      t.database.migrator.selectFrom('past_works').selectAll().orderBy('id').execute(),
      t.auditCount(),
    ]);

  /** A reason of absence of the student, written as the migrator at the clock's moment (task 6.3). */
  const reasonOf = (branch: string, studentId: string, date: string, category: string) =>
    t.database.migrator.transaction().execute(async (transaction) => {
      await sql`select set_config('app.now', ${t.clock.now().toISOString()}, true)`.execute(
        transaction,
      );
      await transaction
        .insertInto('student_absence_reasons')
        .values({
          branch_id: branch,
          student_id: studentId,
          absence_date: date,
          category,
          note: 'Stayed at home',
          changed_by: await classes.account(),
          changed_at: t.clock.now(),
        })
        .execute();
    });

  /**
   * A roster report on the student (task 11.56), sent from a lesson of a class of the branch, as
   * the route writes it (the moments from the clock); answers the report.
   */
  async function rosterReportOf(branch: string, studentId: string): Promise<string> {
    // The year of the lesson's date (an earlier one of the branch may be closed).
    const year = await t.database.migrator
      .selectFrom('academic_years')
      .select('id')
      .where('branch_id', '=', branch)
      .where('start_date', '<=', '2026-10-12')
      .where('end_date', '>=', '2026-10-12')
      .executeTakeFirstOrThrow();
    const classId = await classes.schoolClass(branch, year.id, { grade: 7 });
    const cells = await CellsKit.create(t.database.migrator);
    const lesson = await cells.lesson(branch, year.id, classId, '2026-10-12');
    const journal = await t.database.migrator
      .insertInto('journals')
      .values({
        branch_id: branch,
        academic_year_id: year.id,
        class_id: classId,
        group_id: null,
        subject_id: cells.subject,
        runs: '{[2026-09-01,)}',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const sender = await classes.person(branch, ['uz']);
    return t.database.migrator.transaction().execute(async (transaction) => {
      await sql`select set_config('app.now', ${t.clock.now().toISOString()}, true)`.execute(
        transaction,
      );
      return (
        await transaction
          .insertInto('roster_reports')
          .values({
            branch_id: branch,
            student_id: studentId,
            journal_id: journal.id,
            lesson_id: lesson,
            // Copied by the trigger from the lesson.
            lesson_date: '2020-01-01',
            lesson_starts_at: new Date('2020-01-01T00:00:00Z'),
            sent_by: sender.accountId,
            sent_by_staff: sender.staffId,
            message: 'Studies in another class',
            sent_at: t.clock.now(),
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    });
  }

  let pastCount = 0;

  /**
   * A confirmed upload of past marks of the branch (task 11.26) holding one attendance mark and
   * one classwork of the student, written as the confirm writes them; answers the upload.
   */
  async function pastMarks(
    branch: string,
    studentId: string,
    input: { date?: string; subjectId?: string; withdrawn?: boolean } = {},
  ): Promise<string> {
    pastCount += 1;
    const by = await classes.account();
    const year = await t.database.migrator
      .selectFrom('academic_years')
      .select('id')
      .where('branch_id', '=', branch)
      .orderBy('start_date')
      .executeTakeFirstOrThrow();
    const subjectId = input.subjectId ?? (await classes.subject({ grades: [7] }));
    const moment = new Date('2026-10-10T12:00:00+05:00');
    const upload = await t.database.migrator
      .insertInto('past_mark_uploads')
      .values({
        branch_id: branch,
        file_name: `Past ${String(pastCount)}.xlsx`,
        file_sha256: pastCount.toString(16).padStart(64, '0'),
        rows: JSON.stringify([]),
        row_count: 1,
        uploaded_by: by,
        uploaded_at: moment,
        confirmed_by: by,
        confirmed_at: moment,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const base = {
      branch_id: branch,
      upload_id: upload.id,
      academic_year_id: year.id,
      student_id: studentId,
      subject_id: subjectId,
      school_date: input.date ?? '2026-09-07',
      lesson_number: 1,
    };
    await t.database.migrator
      .insertInto('past_attendance')
      .values({ ...base, mark: 1 })
      .execute();
    await t.database.migrator
      .insertInto('past_works')
      .values({
        ...base,
        kind: 'classwork',
        position: 1,
        title: 'Dictation',
        total: 10,
        score: 7.5,
      })
      .execute();
    if (input.withdrawn === true) {
      await t.database.migrator
        .updateTable('past_mark_uploads')
        .set({ withdrawn_by: by, withdrawn_at: moment, withdraw_reason: 'Wrong file' })
        .where('id', '=', upload.id)
        .execute();
      for (const table of ['past_attendance', 'past_works'] as const) {
        await t.database.migrator
          .updateTable(table)
          .set({ withdrawn_at: moment })
          .where('upload_id', '=', upload.id)
          .execute();
      }
    }
    return upload.id;
  }

  const pastOf = async (uploadId: string) =>
    Promise.all(
      (['past_attendance', 'past_works'] as const).map((table) =>
        t.database.migrator
          .selectFrom(table)
          .select(['student_id', 'branch_id', 'withdrawn_at'])
          .where('upload_id', '=', uploadId)
          .execute(),
      ),
    );

  const statusesOf = (id: string) =>
    t.database.migrator
      .selectFrom('student_statuses')
      .select(['status', 'valid_from', 'valid_until', 'branch_id'])
      .where('student_id', '=', id)
      .orderBy('valid_from')
      .orderBy('id')
      .execute();

  const classRowsOf = (id: string) =>
    t.database.migrator
      .selectFrom('class_memberships')
      .select(['id', 'class_id', 'valid_from', 'valid_until', 'ended_by', 'branch_id'])
      .where('student_id', '=', id)
      .orderBy('valid_from')
      .orderBy('id')
      .execute();

  const exists = async (id: string) =>
    (await t.database.migrator
      .selectFrom('students')
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst()) !== undefined;

  /** How many connections to the test database wait for a lock right now. */
  async function waitingForALock(): Promise<number> {
    const found = await sql<{ waiting: number }>`
      select count(distinct l.pid)::int as waiting
      from pg_locks l join pg_stat_activity a on a.pid = l.pid
      where a.datname = current_database() and not l.granted
    `.execute(t.database.migrator);
    return found.rows[0]?.waiting ?? 0;
  }

  /** Runs `work` in a transaction of the application that stays open until released. */
  async function holdOpen(branches: string[], work: (transaction: Transaction) => Promise<void>) {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let ready: () => void = () => undefined;
    const isReady = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const done = t.app
      .get(Transactions)
      .run(branches, async (transaction) => {
        await work(transaction);
        ready();
        await released;
      })
      .catch((error: unknown) => error);
    await Promise.race([isReady, done]);
    return { release, done };
  }

  /**
   * Two real routes in a fixed order (`inOrder` of `class-groups.test.ts`): a
   * third transaction holds a student both lock, the first route waits on
   * it, then the second; the first runs to its commit before the second reads.
   */
  async function inOrder(
    held: string,
    first: () => Promise<Response>,
    second: () => Promise<Response>,
  ): Promise<[Response, Response]> {
    const gate = await holdOpen([t.north], async (transaction) => {
      await transaction
        .selectFrom('students')
        .select('id')
        .where('id', '=', held)
        .forUpdate()
        .execute();
    });
    const one = first().then((response) => response);
    await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBeGreaterThan(0);
    const two = second().then((response) => response);
    await expect.poll(waitingForALock, { timeout: 20_000, interval: 50 }).toBeGreaterThan(1);
    gate.release();
    expect(await gate.done).toBeUndefined();
    return [await one, await two];
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    classes = new ClassesKit(t.database.migrator);
    // The closed year first: one year of a branch is current at a time.
    await classes.year(t.north, 'closed', '2025-09-01', '2026-05-31');
    northYear = await classes.year(t.north);
    southYear = await classes.year(t.south);
    members = new MembersKit(t.database.migrator, await classes.account());
    const tutorBrowser = await t.kit.completeSession('Sardor', 'Aliyev');
    await t.kit.giveRole(tutorBrowser.account.id, { role: 'tutor', branchId: t.north });
    tutor = tutorBrowser.cookie;
    const headBrowser = await t.kit.completeSession('Kamola', 'Rasulova');
    await t.kit.giveRole(headBrowser.account.id, { role: 'head_teacher', branchId: t.north });
    headTeacher = headBrowser.cookie;
  });

  afterAll(async () => {
    await t.close();
  });

  // The owner's spec change of 17 November 2026 (05, Group): a group for one sex takes only
  // students of that sex. A merge carries the merged record's rows to the record that stays
  // (\`group_memberships_sex\` on the carry, db/migrations/0171), answered \`student_merge_sex\`.
  describe('a group for one sex', () => {
    it('refuses to carry a row of a girls’ group to the record that stays, a boy, with nothing written', async () => {
      // The older record stays (its UID is kept): a boy. The newer record, a girl, is in the
      // girls' group of her class from her first day.
      const old = await pupil({ from: '2026-09-02', fields: { sex: 'male' } });
      await leave(old.id, '2026-09-19');
      const subject = await classes.subject({ grades: [7] });
      const own = await classes.schoolClass(t.north, northYear, { grade: 7 });
      const girls = await classes.group(t.north, northYear, subject, [own], { sex: 'female' });
      const again = await pupil({ classId: own, from: '2026-10-05', fields: { sex: 'female' } });
      expect(
        await t.database.migrator
          .selectFrom('group_memberships')
          .select('group_id')
          .where('student_id', '=', again.id)
          .execute(),
      ).toEqual([{ group_id: girls }]);
      const seen = await previewOf(again.id, old.uid);
      const before = await rowsOf();
      refusedWith(
        await post(again.id, { uid: old.uid, reason: 'Created twice', digest: seen.digest }),
        409,
        'student_merge_sex',
      );
      expect(await rowsOf()).toEqual(before);
    });
  });

  describe('a record created again after leaving (edge: "created again as new")', () => {
    it('keeps the older UID whichever record is in the path, and every row of the other', async () => {
      for (const pathIsOlder of [false, true]) {
        const old = await pupil({ from: '2026-09-02' });
        await leave(old.id, '2026-09-19');
        const again = await pupil({ from: '2026-10-05' });
        const ownRows = await rowsOf();
        const before = {
          statuses: await statusesOf(again.id),
          classRows: await classRowsOf(again.id),
          contracts: await t.database.migrator
            .selectFrom('student_contracts')
            .select('id')
            .where('student_id', '=', again.id)
            .execute(),
        };
        expect(ownRows[0].length).toBeGreaterThan(0);
        const result = merged(
          pathIsOlder ? await merge(old.id, again.uid) : await merge(again.id, old.uid),
        );
        expect(result.student).toMatchObject({
          id: old.id,
          uid: old.uid,
          status: 'active',
          mergedUids: [again.uid],
          startsOn: '2026-09-02',
        });
        expect(result.branch).toEqual({ id: t.north, name: 'North' });
        expect(result.student.class?.id).toBe(before.classRows[0]?.class_id);
        expect(await exists(again.id)).toBe(false);
        refusedWith(await t.get(`/api/people/students/${again.id}`, t.north), 404, 'not_found');
        // The inactive tail cut at the new life's first day; the new life carried.
        expect(await statusesOf(old.id)).toEqual([
          {
            status: 'active',
            valid_from: '2026-09-02',
            valid_until: '2026-09-20',
            branch_id: t.north,
          },
          {
            status: 'inactive',
            valid_from: '2026-09-20',
            valid_until: '2026-10-05',
            branch_id: t.north,
          },
          { status: 'active', valid_from: '2026-10-05', valid_until: null, branch_id: t.north },
        ]);
        // Every row of the merged record is on the kept record (Done when).
        const now = await t.database.migrator
          .selectFrom('student_contracts')
          .select('student_id')
          .where(
            'id',
            'in',
            before.contracts.map((one) => one.id),
          )
          .execute();
        expect(now.every((one) => one.student_id === old.id)).toBe(true);
        const rows = await classRowsOf(old.id);
        for (const row of before.classRows) {
          expect(rows.map((one) => one.id)).toContain(row.id);
        }
        const [entry] = await t.entries('student.merged', old.id);
        expect(entry).toMatchObject({
          branch_id: t.north,
          reason: 'Created twice by mistake',
          assignment_id: t.adminAssignment,
          new_value: { keptId: old.id, mergedId: again.id, keptUid: old.uid, mergedUid: again.uid },
        });
      }
    });

    it('cuts the graduated tail of a graduate created again', async () => {
      const graduate = await members.student(t.north, { startsOn: '2026-09-01' });
      await t.database.migrator
        .updateTable('student_statuses')
        .set({ valid_until: '2026-09-15' })
        .where('student_id', '=', graduate)
        .execute();
      await t.database.migrator
        .insertInto('student_statuses')
        .values({
          student_id: graduate,
          branch_id: t.north,
          status: 'graduated',
          valid_from: '2026-09-15',
          cause: 'graduation',
        })
        .execute();
      const again = await pupil({ from: '2026-10-05' });
      merged(await merge(again.id, (await fresh(graduate)).uid));
      expect((await statusesOf(graduate)).map((row) => [row.status, row.valid_until])).toEqual([
        ['active', '2026-09-15'],
        ['graduated', '2026-10-05'],
        ['active', null],
      ]);
    });
  });

  describe('a record created twice by mistake (edge: "\'leave\' or the merge is used")', () => {
    // The owner, 24 November 2026 (0182): every row is listed, a contract
    // without a number and the row of "no contract" too, since the newest row
    // is the student's contract after the merge.
    it('lists a contract without a number and the row of "no contract" in the preview', async () => {
      // Task 11.10: a contract without a number gives no UID; this one held a UID before the
      // platform, and the duplicate without a contract has none.
      const first = await bare('2026-09-02', { contract: { number: '', signedOn: '2026-08-20' } });
      await holdUid(first.id, `HL${String(7300000 + count)}`);
      const twice = await bare('2026-09-10', { contract: null });
      expect(twice.uid).toBeNull();
      const firstUid = (await fresh(first.id)).uid;
      // The record with no UID is named by the path, the other by its UID; the one with a UID
      // is kept: "the older UID survives" (plan decision 11).
      const seen = await previewOf(twice.id, firstUid);
      expect(seen.kept.id).toBe(first.id);
      expect(seen.values.contracts).toEqual([
        { side: 'kept', number: null, signedOn: '2026-08-20' },
        { side: 'merged', number: null, signedOn: null },
      ]);
      merged(await post(twice.id, { uid: firstUid, reason: 'Created twice', digest: seen.digest }));
      const stored = await t.database.migrator
        .selectFrom('student_merges')
        .select(['kept_uid', 'merged_uid', 'merged_uids'])
        .where('kept_id', '=', first.id)
        .executeTakeFirstOrThrow();
      expect(stored).toEqual({ kept_uid: firstUid, merged_uid: null, merged_uids: [] });
      expect((await fresh(first.id)).mergedUids).toEqual([]);
    });

    it('leaves behind the duplicate that started later, its class row with it', async () => {
      const first = await pupil({ from: '2026-09-02' });
      const twice = await pupil({ from: '2026-09-10' });
      const twiceRows = await classRowsOf(twice.id);
      const seen = await previewOf(first.id, twice.uid);
      expect(seen.kept.id).toBe(first.id);
      expect(seen.refusal).toBeNull();
      expect(
        seen.rows
          .filter((row) => row.action === 'left')
          .map((row) => row.kind)
          .sort(),
      ).toEqual(['class', 'status']);
      const result = merged(
        await post(first.id, { uid: twice.uid, reason: 'Created twice', digest: seen.digest }),
      );
      expect(result.student.class?.id).toBe((await classRowsOf(first.id))[0]?.class_id);
      expect(await classRowsOf(first.id)).toHaveLength(1);
      const stored = await t.database.migrator
        .selectFrom('student_merges')
        .select(['left_rows', 'merged_record', 'merged_uids'])
        .where('kept_id', '=', first.id)
        .executeTakeFirstOrThrow();
      const left = stored.left_rows as Record<string, { id: string }[]>;
      expect(left.class_memberships?.map((row) => row.id)).toEqual(twiceRows.map((row) => row.id));
      expect(left.student_statuses).toHaveLength(1);
      expect(left.student_accounts).toHaveLength(1);
      expect((stored.merged_record as { id: string }).id).toBe(twice.id);
      expect(stored.merged_uids).toEqual([twice.uid]);
    });

    // Task 11.64 (decision 13): the merged record's card link ends and stays on the merge row;
    // the kept record's link still works.
    it('ends the card link of the merged record and keeps it on the merge row', async () => {
      const first = await pupil({ from: '2026-09-02' });
      const twice = await pupil({ from: '2026-09-10' });
      const made = await t.post('/api/people/student-cards', t.north, {
        studentIds: [first.id, twice.id],
      });
      expect(made.status, JSON.stringify(made.body)).toBe(201);
      const keyOf = async (id: string) =>
        await t.database.migrator
          .selectFrom('student_card_links')
          .select(['id', 'card_key'])
          .where('student_id', '=', id)
          .executeTakeFirstOrThrow();
      const kept = await keyOf(first.id);
      const gone = await keyOf(twice.id);
      merged(await merge(first.id, twice.uid ?? ''));
      const stored = await t.database.migrator
        .selectFrom('student_merges')
        .select(['left_rows'])
        .where('kept_id', '=', first.id)
        .executeTakeFirstOrThrow();
      const left = stored.left_rows as Record<string, { id: string; end_cause: string }[]>;
      expect(left.student_card_links?.map((row) => [row.id, row.end_cause])).toEqual([
        [gone.id, 'merged'],
      ]);
      expect(
        await t.database.migrator
          .selectFrom('student_card_links')
          .select('id')
          .where('id', '=', gone.id)
          .execute(),
      ).toEqual([]);
      const old = await request(t.kit.server).get(`/api/student-cards/${gone.card_key}`);
      expect(old.status).toBe(404);
      const still = await request(t.kit.server).get(`/api/student-cards/${kept.card_key}`);
      expect(still.status).toBe(200);
    });

    it('cuts the duplicate that started first at the kept record’s first day', async () => {
      const kept = await pupil({ from: '2026-09-10' });
      const earlier = await pupil({ from: '2026-09-02' });
      const earlierRows = await classRowsOf(earlier.id);
      merged(await merge(earlier.id, kept.uid));
      expect((await statusesOf(kept.id)).map((row) => [row.valid_from, row.valid_until])).toEqual([
        ['2026-09-02', '2026-09-10'],
        ['2026-09-10', null],
      ]);
      const rows = await classRowsOf(kept.id);
      expect(rows.map((row) => [row.id, row.valid_from, row.valid_until, row.ended_by])).toEqual([
        [earlierRows[0]?.id, '2026-09-02', '2026-09-10', 'merge'],
        [expect.any(String) as unknown, '2026-09-10', '2027-06-01', null],
      ]);
    });

    it('refuses a row that would lose its start, naming the day, with nothing written', async () => {
      const kept = await pupil({ from: '2026-09-02' });
      await leave(kept.id, '2026-09-30');
      const other = await pupil({ from: '2026-09-15' });
      const seen = await previewOf(kept.id, other.uid);
      expect(seen.refusal).toEqual({ code: 'student_merge_overlap', day: '2026-09-15' });
      const before = await rowsOf();
      const response = await post(kept.id, {
        uid: other.uid,
        reason: 'Created twice',
        digest: seen.digest,
      });
      refusedWith(response, 409, 'student_merge_overlap');
      expect(
        (response.body as { error: { details: { day: string }[] } }).error.details[0]?.day,
      ).toBe('2026-09-15');
      expect(await rowsOf()).toEqual(before);
    });
  });

  // Task 8.6 (decision 8 with correction 1; From 3.3d): the journal data of the
  // merged record goes to the kept record. The test of 6.1a that refused a
  // record with a cell (`student_merge_has_cells`) is replaced: the
  // requirement changed (Look first in the report).
  describe('journal data (task 8.6, decision 8)', () => {
    /** A branch and a year of their own: the lessons date a quarter of their year. */
    async function eastWith(name: string) {
      const cells = await CellsKit.create(t.database.migrator);
      const east = await insertBranch(t.database.migrator, name);
      const eastYear = await classes.year(east);
      const classId = await classes.schoolClass(east, eastYear, { grade: 7 });
      return { cells, east, eastYear, classId };
    }

    it('carries a cell of the merged record to the kept record, with its history under the cell', async () => {
      const { cells, east, eastYear, classId } = await eastWith('East journal carry');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const lesson = await cells.lesson(east, eastYear, classId, '2026-10-12');
      const cellId = await cells.cell(east, {
        lessonId: lesson,
        studentId: twice.id,
        mark: 1,
        by: await classes.account(),
        at: t.clock.now().toISOString(),
      });
      const history = await t.database.migrator
        .selectFrom('journal_cell_history')
        .select(['student_id', 'mark_after'])
        .where('cell_id', '=', cellId)
        .execute();
      merged(await merge(first.id, twice.uid, east));
      const cell = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['student_id', 'mark', 'version', 'changed_how'])
        .where('id', '=', cellId)
        .executeTakeFirstOrThrow();
      expect(cell).toEqual({ student_id: first.id, mark: 1, version: 1, changed_how: 'entry' });
      // The carry writes no history line; the lines stay under the merged id.
      expect(
        await t.database.migrator
          .selectFrom('journal_cell_history')
          .select(['student_id', 'mark_after'])
          .where('cell_id', '=', cellId)
          .execute(),
      ).toEqual(history);
      const [entry] = await t.entries('student.merged', first.id);
      expect((entry?.new_value as { journal: { cells: string[] } }).journal.cells).toEqual([
        cellId,
      ]);
    });

    /** A decision of the closing checklist (task 9.2a, 0132), written at the kit's moment. */
    async function decision(branch: string, year: string, studentId: string, subject: string) {
      const quarter = await t.database.migrator
        .selectFrom('quarters')
        .select('id')
        .where('academic_year_id', '=', year)
        .where('number', '=', 1)
        .executeTakeFirstOrThrow();
      const by = await classes.account();
      return t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${t.clock.now().toISOString()}, true)`.execute(
          transaction,
        );
        return (
          await transaction
            .insertInto('quarter_result_decisions')
            .values({
              branch_id: branch,
              quarter_id: quarter.id,
              subject_id: subject,
              student_id: studentId,
              decision: 'keep',
              decided_by: by,
              decided_at: new Date(0),
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      });
    }

    it('carries a decision on a flagged result to the kept record (task 9.2a)', async () => {
      const { east, eastYear, classId } = await eastWith('East decision carry');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const subject = await classes.subject({ grades: [7] });
      const id = await decision(east, eastYear, twice.id, subject);
      merged(await merge(first.id, twice.uid, east));
      const row = await t.database.migrator
        .selectFrom('quarter_result_decisions')
        .select(['student_id', 'decision', 'version'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      expect(row).toEqual({ student_id: first.id, decision: 'keep', version: 1 });
    });

    it('carries an early-warning entry marked handled to the kept record (task 9.4a)', async () => {
      const { east, eastYear, classId } = await eastWith('East handled carry');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const subject = await classes.subject({ grades: [7] });
      const quarter = await t.database.migrator
        .selectFrom('quarters')
        .select('id')
        .where('academic_year_id', '=', eastYear)
        .where('number', '=', 1)
        .executeTakeFirstOrThrow();
      const by = await classes.account();
      const row = await t.database.migrator
        .insertInto('early_warning_handled')
        .values({
          branch_id: east,
          quarter_id: quarter.id,
          student_id: twice.id,
          subject_id: subject,
          reason: 'low_attendance',
          figure: 60,
          note: 'Spoke to the parents.',
          handled_by: by,
          assignment_id: '019a0000-0000-7000-8000-0000000000b2',
          handled_at: new Date('2026-10-20T09:00:00+05:00'),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      merged(await merge(first.id, twice.uid, east));
      expect(
        await t.database.migrator
          .selectFrom('early_warning_handled')
          .select(['student_id', 'figure', 'note'])
          .where('id', '=', row.id)
          .executeTakeFirstOrThrow(),
      ).toEqual({ student_id: first.id, figure: 60, note: 'Spoke to the parents.' });
    });

    it('refuses a decision of both records on one subject and quarter (student_merge_decision_overlap), and changes nothing', async () => {
      const { east, eastYear, classId } = await eastWith('East decision overlap');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const subject = await classes.subject({ grades: [7] });
      await decision(east, eastYear, first.id, subject);
      await decision(east, eastYear, twice.id, subject);
      // Task 9.4a (permission review, should-fix 3): the carry of the entries marked handled runs
      // before this refusal; the refused merge leaves them where they were.
      const quarter = await t.database.migrator
        .selectFrom('quarters')
        .select('id')
        .where('academic_year_id', '=', eastYear)
        .where('number', '=', 1)
        .executeTakeFirstOrThrow();
      const by = await classes.account();
      for (const studentId of [first.id, twice.id]) {
        await t.database.migrator
          .insertInto('early_warning_handled')
          .values({
            branch_id: east,
            quarter_id: quarter.id,
            student_id: studentId,
            subject_id: subject,
            reason: 'low_result',
            figure: 40,
            handled_by: by,
            assignment_id: '019a0000-0000-7000-8000-0000000000b3',
            handled_at: new Date('2026-10-20T09:00:00+05:00'),
          })
          .execute();
      }
      const before = await rowsOf();
      const response = await merge(first.id, twice.uid, east);
      refusedWith(response, 409, 'student_merge_decision_overlap');
      expect(await rowsOf()).toEqual(before);
    });

    /**
     * Task 9.2b: a final result of the student in a close of quarter 4 of the year (a close of
     * its own, so the merge's other writes meet no closed quarter), as the close stores one.
     */
    async function finalResult(
      branch: string,
      year: string,
      classId: string,
      studentId: string,
      subject: string,
    ) {
      const quarter = await t.database.migrator
        .selectFrom('quarters')
        .select('id')
        .where('academic_year_id', '=', year)
        .where('number', '=', 4)
        .executeTakeFirstOrThrow();
      const open = await t.database.migrator
        .selectFrom('quarter_closings')
        .select('id')
        .where('quarter_id', '=', quarter.id)
        .executeTakeFirst();
      const closing =
        open?.id ??
        (await closeQuarter(t.database, {
          branchId: branch,
          quarterId: quarter.id,
          accountId: await classes.account(),
        }));
      const journal =
        (
          await t.database.migrator
            .selectFrom('journals')
            .select('id')
            .where('class_id', '=', classId)
            .where('subject_id', '=', subject)
            .executeTakeFirst()
        )?.id ??
        (
          await t.database.migrator
            .insertInto('journals')
            .values({
              branch_id: branch,
              academic_year_id: year,
              class_id: classId,
              subject_id: subject,
              runs: sql`'{[2026-09-01,)}'::datemultirange`,
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      return (
        await t.database.migrator
          .insertInto('quarter_final_results')
          .values({
            branch_id: branch,
            closing_id: closing,
            quarter_id: quarter.id,
            subject_id: subject,
            student_id: studentId,
            journal_id: journal,
            kind: 'closing',
            record: JSON.stringify({ format: 1, kind: 'closing' }),
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    }

    it('carries the past marks of the merged record to the kept record, withdrawn ones too (task 11.26)', async () => {
      const { east, classId } = await eastWith('East past marks carry');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const subject = await classes.subject({ grades: [7] });
      // The same lesson on both records, but one upload is withdrawn: no overlap.
      await pastMarks(east, first.id, { subjectId: subject, withdrawn: true });
      const standing = await pastMarks(east, twice.id, { subjectId: subject });
      const withdrawn = await pastMarks(east, twice.id, { date: '2026-09-09', withdrawn: true });
      const seen = await previewOf(first.id, twice.uid, east);
      expect(seen.refusal).toBeNull();
      merged(await merge(first.id, twice.uid, east));
      for (const upload of [standing, withdrawn]) {
        for (const rows of await pastOf(upload)) {
          expect(rows.length).toBe(1);
          expect(rows.every((one) => one.student_id === first.id && one.branch_id === east)).toBe(
            true,
          );
        }
      }
      const [entry] = await t.entries('student.merged', first.id);
      const carried = (entry?.new_value as { rows?: { carried?: Record<string, string[]> } } | null)
        ?.rows?.carried;
      expect(carried?.past_attendance).toHaveLength(2);
      expect(carried?.past_works).toHaveLength(2);
    });

    it('refuses past marks of both records on one lesson (student_merge_past_marks_overlap), shown in the preview, and changes nothing (decision 3, Look first)', async () => {
      const { east, classId } = await eastWith('East past marks overlap');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const subject = await classes.subject({ grades: [7] });
      const a = await pastMarks(east, first.id, { subjectId: subject });
      const b = await pastMarks(east, twice.id, { subjectId: subject });
      const seen = await previewOf(first.id, twice.uid, east);
      expect(seen.refusal?.code).toBe('student_merge_past_marks_overlap');
      // The preview names the two uploads to withdraw first (review finding 2).
      expect(seen.refusal?.uploads).toHaveLength(2);
      expect(seen.refusal?.uploads?.every((name) => /^Past \d+\.xlsx$/.test(name))).toBe(true);
      const before = await rowsOf();
      const response = await post(
        first.id,
        { uid: twice.uid, reason: 'Created twice by mistake', digest: seen.digest },
        east,
      );
      refusedWith(response, 409, 'student_merge_past_marks_overlap');
      const named = (response.body as { error: { details: { recordId?: string }[] } }).error.details
        .map((one) => one.recordId)
        .sort();
      expect(named).toEqual([a, b].sort());
      expect(await rowsOf()).toEqual(before);
    });

    it('refuses a merge whose preview was read before an import of past marks (student_changed)', async () => {
      const { east, classId } = await eastWith('East past marks digest');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const seen = await previewOf(first.id, twice.uid, east);
      await pastMarks(east, twice.id);
      refusedWith(
        await post(first.id, { uid: twice.uid, reason: 'Twice', digest: seen.digest }, east),
        409,
        'student_changed',
      );
    });

    it('carries a final result of a closed quarter to the kept record (task 9.2b)', async () => {
      const { east, eastYear, classId } = await eastWith('East final result carry');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const subject = await classes.subject({ grades: [7] });
      const id = await finalResult(east, eastYear, classId, twice.id, subject);
      merged(await merge(first.id, twice.uid, east));
      const row = await t.database.migrator
        .selectFrom('quarter_final_results')
        .select('student_id')
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      expect(row.student_id).toBe(first.id);
    });

    it('refuses a final result of both records in one close and subject (student_merge_result_overlap), and changes nothing', async () => {
      const { east, eastYear, classId } = await eastWith('East final result overlap');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const subject = await classes.subject({ grades: [7] });
      await finalResult(east, eastYear, classId, first.id, subject);
      await finalResult(east, eastYear, classId, twice.id, subject);
      const before = await rowsOf();
      const response = await merge(first.id, twice.uid, east);
      refusedWith(response, 409, 'student_merge_result_overlap');
      expect(await rowsOf()).toEqual(before);
    });

    it('refuses data of both records on one lesson (student_merge_journal_overlap), and changes nothing', async () => {
      const { cells, east, eastYear, classId } = await eastWith('East journal overlap');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const lesson = await cells.lesson(east, eastYear, classId, '2026-10-12');
      const by = await classes.account();
      await cells.cell(east, {
        lessonId: lesson,
        studentId: first.id,
        mark: 1,
        by,
        at: t.clock.now().toISOString(),
      });
      await cells.cell(east, {
        lessonId: lesson,
        studentId: twice.id,
        mark: 0,
        by,
        at: t.clock.now().toISOString(),
      });
      const before = await rowsOf();
      const response = await merge(first.id, twice.uid, east);
      refusedWith(response, 409, 'student_merge_journal_overlap');
      expect(
        (response.body as { error: { details: { recordId: string }[] } }).error.details.map(
          (one) => one.recordId,
        ),
      ).toEqual([lesson]);
      expect(await rowsOf()).toEqual(before);
    });

    // Task 11.43 (0208): a mark of 0 or 3 of one record and a classwork number of the other in one
    // lesson would make a pair the database refuses: an overlap, refused with the lesson named.
    it('refuses a 0 of the merged record in a lesson where the kept one has a classwork number (student_merge_journal_overlap)', async () => {
      const { cells, east, eastYear, classId } = await eastWith('East classwork overlap');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const lesson = await cells.lesson(east, eastYear, classId, '2026-10-12');
      const by = await classes.account();
      const at = t.clock.now().toISOString();
      const work = await workWithTotal(t.database.migrator, { branchId: east, lessonId: lesson });
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${at}, true)`.execute(transaction);
        await transaction
          .insertInto('journal_cells')
          .values({
            branch_id: east,
            lesson_id: lesson,
            student_id: first.id,
            work_id: work,
            score: 7,
            version: 1,
            changed_by: by,
            changed_how: 'entry',
            changed_at: new Date(at),
          })
          .execute();
      });
      await cells.cell(east, { lessonId: lesson, studentId: twice.id, mark: 0, by, at });
      const before = await rowsOf();
      const response = await merge(first.id, twice.uid, east);
      refusedWith(response, 409, 'student_merge_journal_overlap');
      expect(
        (response.body as { error: { details: { recordId: string }[] } }).error.details.map(
          (one) => one.recordId,
        ),
      ).toEqual([lesson]);
      expect(await rowsOf()).toEqual(before);
    });

    /** Task 11.43: a cell of a work written as the migrator, past the guard when `stored` (a pair kept from before 0208). */
    const workCell = async (input: {
      branch: string;
      lesson: string;
      student: string;
      work: string;
      score: number | null;
      notGraded?: boolean;
      by: string;
      stored?: boolean;
    }) => {
      const at = t.clock.now().toISOString();
      await t.database.migrator.transaction().execute(async (transaction) => {
        if (input.stored === true) {
          await sql`alter table journal_cells disable trigger journal_cells_classwork_absent_insert`.execute(
            transaction,
          );
        }
        await sql`select set_config('app.now', ${at}, true)`.execute(transaction);
        await transaction
          .insertInto('journal_cells')
          .values({
            branch_id: input.branch,
            lesson_id: input.lesson,
            student_id: input.student,
            work_id: input.work,
            score: input.score,
            not_graded: input.notGraded ?? false,
            version: 1,
            changed_by: input.by,
            changed_how: 'entry',
            changed_at: new Date(at),
          })
          .execute();
        if (input.stored === true) {
          await sql`alter table journal_cells enable trigger journal_cells_classwork_absent_insert`.execute(
            transaction,
          );
        }
      });
    };

    it('refuses a classwork "-" of the merged record in a lesson where the kept one is marked 3 (the other direction)', async () => {
      const { cells, east, eastYear, classId } = await eastWith('East classwork overlap reverse');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const lesson = await cells.lesson(east, eastYear, classId, '2026-10-12');
      const by = await classes.account();
      const work = await workWithTotal(t.database.migrator, { branchId: east, lessonId: lesson });
      await cells.cell(east, {
        lessonId: lesson,
        studentId: first.id,
        mark: 3,
        by,
        at: t.clock.now().toISOString(),
      });
      await workCell({
        branch: east,
        lesson,
        student: twice.id,
        work,
        score: null,
        notGraded: true,
        by,
      });
      const before = await rowsOf();
      const response = await merge(first.id, twice.uid, east);
      refusedWith(response, 409, 'student_merge_journal_overlap');
      expect(await rowsOf()).toEqual(before);
    });

    it('merges a 0 of one record beside a homework number of the other, and carries a stored pair of the merged record as it is', async () => {
      const { cells, east, eastYear, classId } = await eastWith('East classwork pair carried');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const homeworkLesson = await cells.lesson(east, eastYear, classId, '2026-10-12');
      const pairLesson = await cells.lesson(east, eastYear, classId, '2026-10-13');
      const by = await classes.account();
      const at = t.clock.now().toISOString();
      const homework = (
        await t.database.migrator
          .insertInto('journal_works')
          .values({
            branch_id: east,
            lesson_id: homeworkLesson,
            source_lesson_id: homeworkLesson,
            position: 1,
            kind: 'homework',
            total: 10,
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
      await cells.cell(east, { lessonId: homeworkLesson, studentId: first.id, mark: 0, by, at });
      await workCell({
        branch: east,
        lesson: homeworkLesson,
        student: twice.id,
        work: homework,
        score: 7,
        by,
      });
      const classwork = await workWithTotal(t.database.migrator, {
        branchId: east,
        lessonId: pairLesson,
      });
      await cells.cell(east, { lessonId: pairLesson, studentId: twice.id, mark: 0, by, at });
      await workCell({
        branch: east,
        lesson: pairLesson,
        student: twice.id,
        work: classwork,
        score: 6,
        by,
        stored: true,
      });
      const response = await merge(first.id, twice.uid, east);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const carried = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['lesson_id', 'work_id', 'mark', 'score'])
        .where('student_id', '=', first.id)
        .where('lesson_id', 'in', [homeworkLesson, pairLesson])
        .execute();
      expect(carried).toEqual(
        expect.arrayContaining([
          { lesson_id: homeworkLesson, work_id: homework, mark: null, score: 7 },
          { lesson_id: pairLesson, work_id: classwork, mark: null, score: 6 },
          { lesson_id: pairLesson, work_id: null, mark: 0, score: null },
        ]),
      );
    });

    it("takes the kept record's empty cell away when the merged record holds the value", async () => {
      const { cells, east, eastYear, classId } = await eastWith('East journal empty');
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const lesson = await cells.lesson(east, eastYear, classId, '2026-10-12');
      const by = await classes.account();
      const at = t.clock.now().toISOString();
      const empty = await cells.cell(east, {
        lessonId: lesson,
        studentId: first.id,
        mark: 1,
        by,
        at,
      });
      await cells.clear(empty, by, at);
      const value = await cells.cell(east, {
        lessonId: lesson,
        studentId: twice.id,
        mark: 2,
        by,
        at,
      });
      merged(await merge(first.id, twice.uid, east));
      expect(
        await t.database.migrator
          .selectFrom('journal_cells')
          .select(['id', 'mark'])
          .where('lesson_id', '=', lesson)
          .where('student_id', '=', first.id)
          .execute(),
      ).toEqual([{ id: value, mark: 2 }]);
    });

    it('lists an entry of the merged record on a day the merge leaves behind, then voids it with a reason', async () => {
      const { cells, east, eastYear, classId } = await eastWith('East journal cut');
      const keptClass = await classes.schoolClass(east, eastYear, { grade: 7 });
      const kept = await pupil({ branch: east, classId: keptClass, from: '2026-09-02' });
      const later = await pupil({ branch: east, classId, from: '2026-09-12' });
      const lesson = await cells.lesson(east, eastYear, classId, '2026-09-14');
      const cellId = await cells.cell(east, {
        lessonId: lesson,
        studentId: later.id,
        mark: 1,
        by: await classes.account(),
        at: t.clock.now().toISOString(),
      });
      const seen = await previewOf(kept.id, later.uid, east);
      const before = await rowsOf();
      const refused = await post(
        kept.id,
        { uid: later.uid, reason: 'Created twice by mistake', digest: seen.digest },
        east,
      );
      refusedWith(refused, 409, 'student_merge_journal_cut');
      const details = (
        refused.body as {
          error: {
            details: { recordId: string; journalEntry: { version: number; voidable: boolean } }[];
          };
        }
      ).error.details;
      expect(details.map((one) => [one.recordId, one.journalEntry.voidable])).toEqual([
        [cellId, true],
      ]);
      expect(await rowsOf()).toEqual(before);
      merged(
        await post(
          kept.id,
          {
            uid: later.uid,
            reason: 'Created twice by mistake',
            digest: seen.digest,
            journalEntries: {
              reason: 'Entered on the record created twice',
              seen: [{ id: cellId, version: details[0]?.journalEntry.version ?? 0 }],
            },
          },
          east,
        ),
      );
      const cell = await t.database.migrator
        .selectFrom('journal_cells')
        .select(['student_id', 'mark', 'changed_how'])
        .where('id', '=', cellId)
        .executeTakeFirst();
      // Voided, and then taken away with the merged record as an empty cell.
      expect(cell).toBeUndefined();
      const line = await t.database.migrator
        .selectFrom('journal_cell_history')
        .select(['mark_before', 'mark_after', 'changed_how', 'reason'])
        .where('cell_id', '=', cellId)
        .orderBy('version', 'desc')
        .executeTakeFirstOrThrow();
      expect(line).toEqual({
        mark_before: 1,
        mark_after: null,
        changed_how: 'transfer',
        reason: 'Entered on the record created twice',
      });
    });
  });

  // Task 11.53 (`04`, Notes on a student): the notes of both records stay, on the kept one, as
  // they were written (no version, no moment, no author of a change).
  it('carries the notes on the merged record to the kept one, unchanged', async () => {
    const east = await insertBranch(t.database.migrator, 'East notes');
    const eastYear = await classes.year(east);
    const classId = await classes.schoolClass(east, eastYear, { grade: 7 });
    const kept = await pupil({ branch: east, classId, from: '2026-09-02' });
    const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
    const by = await classes.account();
    const note = (studentId: string, body: string) =>
      t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${t.clock.now().toISOString()}, true)`.execute(
          transaction,
        );
        return (
          await transaction
            .insertInto('student_notes')
            .values({
              branch_id: east,
              student_id: studentId,
              body,
              visibility: 'parents',
              version: 1,
              written_at: t.clock.now(),
              changed_at: t.clock.now(),
              written_by: by,
              changed_by: by,
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      });
    const own = await note(kept.id, 'On the kept record');
    const carried = await note(twice.id, 'On the record created twice');
    const before = await t.database.migrator
      .selectFrom('student_notes')
      .selectAll()
      .where('id', 'in', [own, carried])
      .orderBy('id')
      .execute();
    merged(await merge(kept.id, twice.uid, east));
    const after = await t.database.migrator
      .selectFrom('student_notes')
      .selectAll()
      .where('id', 'in', [own, carried])
      .orderBy('id')
      .execute();
    expect(after).toEqual(before.map((row) => ({ ...row, student_id: kept.id })));
  });

  // Task 11.56 (`05`, Roster reports): the reports go to the kept record; one report is open per
  // student and journal, so the merged record's open report on a journal where the kept record
  // has one open is marked handled by the person of the merge, with an entry of its own.
  it('carries the roster reports to the kept record, and marks handled an open one that the kept record also has open', async () => {
    const east = await insertBranch(t.database.migrator, 'East roster');
    const eastYear = await classes.year(east);
    const classId = await classes.schoolClass(east, eastYear, { grade: 7 });
    const kept = await pupil({ branch: east, classId, from: '2026-09-02' });
    const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
    const sender = await classes.person(east, ['uz']);
    // Two kits: two subjects, so two journals of the class.
    const journalOf = async (cells: CellsKit) => {
      const lesson = await cells.lesson(east, eastYear, classId, '2026-10-12');
      const subject = (
        await t.database.migrator
          .selectFrom('lessons')
          .select('subject_id')
          .where('id', '=', lesson)
          .executeTakeFirstOrThrow()
      ).subject_id;
      const journal =
        (
          await t.database.migrator
            .selectFrom('journals')
            .select('id')
            .where('class_id', '=', classId)
            .where('subject_id', '=', subject)
            .executeTakeFirst()
        )?.id ??
        (
          await t.database.migrator
            .insertInto('journals')
            .values({
              branch_id: east,
              academic_year_id: eastYear,
              class_id: classId,
              group_id: null,
              subject_id: subject,
              runs: '{[2026-09-01,)}',
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      return { lesson, journal };
    };
    const shared = await journalOf(await CellsKit.create(t.database.migrator));
    const own = await journalOf(await CellsKit.create(t.database.migrator));
    const report = (studentId: string, at: { lesson: string; journal: string }) =>
      t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${t.clock.now().toISOString()}, true)`.execute(
          transaction,
        );
        return (
          await transaction
            .insertInto('roster_reports')
            .values({
              branch_id: east,
              student_id: studentId,
              journal_id: at.journal,
              lesson_id: at.lesson,
              // Copied by the trigger from the lesson.
              lesson_date: '2020-01-01',
              lesson_starts_at: new Date('2020-01-01T00:00:00Z'),
              sent_by: sender.accountId,
              sent_by_staff: sender.staffId,
              message: null,
              sent_at: t.clock.now(),
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      });
    const keptOpen = await report(kept.id, shared);
    const clash = await report(twice.id, shared);
    const carried = await report(twice.id, own);
    merged(await merge(kept.id, twice.uid, east));
    const after = await t.database.migrator
      .selectFrom('roster_reports')
      .select(['id', 'student_id', 'handled_at', 'handled_by'])
      .where('id', 'in', [keptOpen, clash, carried])
      .execute();
    const byId = new Map(after.map((row) => [row.id, row]));
    expect(byId.get(keptOpen)).toMatchObject({ student_id: kept.id, handled_at: null });
    expect(byId.get(carried)).toMatchObject({ student_id: kept.id, handled_at: null });
    expect(byId.get(clash)).toMatchObject({ student_id: kept.id });
    expect(byId.get(clash)?.handled_at).not.toBeNull();
    expect(byId.get(clash)?.handled_by).not.toBeNull();
    const entries = await t.entries('roster_report.handled', clash);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      branch_id: east,
      new_value: { studentId: twice.id, handled: true, keptId: kept.id },
    });
  });

  describe('reasons of absence (task 6.3, correction 2)', () => {
    const reason = reasonOf;

    it('carries the reasons to the kept record, and refuses two of one date', async () => {
      const east = await insertBranch(t.database.migrator, 'East reasons');
      const eastYear = await classes.year(east);
      const classId = await classes.schoolClass(east, eastYear, { grade: 7 });
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      await reason(east, first.id, '2026-09-14', 'illness');
      await reason(east, twice.id, '2026-09-14', 'family');
      const before = await rowsOf();
      const response = await merge(first.id, twice.uid, east);
      expect(response.status, JSON.stringify(response.body)).toBe(409);
      expect(errorCode(response)).toBe('student_merge_absence_reasons');
      expect(await rowsOf()).toEqual(before);
      // Reasons of other dates: carried.
      const one = await pupil({ branch: east, classId, from: '2026-09-02' });
      const two = await pupil({ branch: east, classId, from: '2026-09-10' });
      await reason(east, one.id, '2026-09-14', 'illness');
      await reason(east, two.id, '2026-09-15', 'family');
      merged(await merge(one.id, two.uid, east));
      const rows = await t.database.migrator
        .selectFrom('student_absence_reasons')
        .select(['student_id', 'category'])
        .where('branch_id', '=', east)
        .where('student_id', 'in', [one.id, two.id])
        .orderBy('absence_date')
        .execute();
      expect(rows).toEqual([
        { student_id: one.id, category: 'illness' },
        { student_id: one.id, category: 'family' },
      ]);
    });
  });

  // Task 8.5 (From 3.3d; review of the code, finding 5): the exemptions go to the kept record with
  // what names the student beside them; two that overlap refuse the merge. A clear's carry is not
  // reached through the route: a clear names a cell of the student, and a record with a cell is
  // refused first (`student_merge_has_cells`, 'journal cells' above).
  describe('exemptions (task 8.5)', () => {
    /** An exemption of the student entered by the Super Admin through the route. */
    async function exempt(branch: string, studentId: string, startDate: string, endDate: string) {
      const response = await t
        .post('/api/exemptions', branch, {
          kind: 'temporary',
          subjectIds: null,
          studentIds: [studentId],
          startDate,
          endDate,
          slots: null,
          category: 'illness',
          detail: 'A certificate from the clinic',
          choices: [],
        })
        .set(REQUEST_KEY_HEADER, randomUUID());
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return exemptionCreatedSchema.parse(response.body).exemptions[0]?.id ?? '';
    }

    it('carries an exemption and its reopened cell to the kept record, and logs the carry', async () => {
      // A branch and a year of their own: the lesson dates a quarter of its year.
      const cells = await CellsKit.create(t.database.migrator);
      const east = await insertBranch(t.database.migrator, 'East exemptions');
      const eastYear = await classes.year(east);
      const classId = await classes.schoolClass(east, eastYear, { grade: 7 });
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const id = await exempt(east, twice.id, '2026-10-12', '2026-10-16');
      const lesson = await cells.lesson(east, eastYear, classId, '2026-10-13');
      // A cell reopened by the exemption's change (decision 5); it names the student and no cell.
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${t.clock.now().toISOString()}, true)`.execute(
          transaction,
        );
        await transaction
          .insertInto('exemption_reopened_cells')
          .values({
            branch_id: east,
            exemption_id: id,
            lesson_id: lesson,
            student_id: twice.id,
            reopened_at: t.clock.now(),
            open_until: new Date('2026-10-20T00:00:00+05:00'),
          })
          .execute();
      });
      merged(await merge(first.id, twice.uid, east));
      const exemption = await t.database.migrator
        .selectFrom('exemptions')
        .select(['student_id', 'branch_id'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      expect(exemption).toEqual({ student_id: first.id, branch_id: east });
      const reopened = await t.database.migrator
        .selectFrom('exemption_reopened_cells')
        .select('student_id')
        .where('exemption_id', '=', id)
        .execute();
      expect(reopened).toEqual([{ student_id: first.id }]);
      const [entry, ...more] = await t.entries('exemption.merge', first.id);
      expect(more).toEqual([]);
      expect(entry).toMatchObject({ branch_id: east });
      expect(entry?.new_value).toEqual({ mergedId: twice.id, exemptionIds: [id] });
    });

    it('refuses two exemptions of the records that overlap (409), and changes nothing', async () => {
      const east = await insertBranch(t.database.migrator, 'East exemption overlap');
      const eastYear = await classes.year(east);
      const classId = await classes.schoolClass(east, eastYear, { grade: 7 });
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      await exempt(east, first.id, '2026-10-12', '2026-10-16');
      await exempt(east, twice.id, '2026-10-14', '2026-10-20');
      const seen = await previewOf(first.id, twice.uid, east);
      const before = await rowsOf();
      const response = await post(
        first.id,
        { uid: twice.uid, reason: 'Created twice by mistake', digest: seen.digest },
        east,
      );
      refusedWith(response, 409, 'student_merge_exemption_overlap');
      expect(await rowsOf()).toEqual(before);
    });
  });

  describe('marks kept by a forced delete (task 6.1b-2, decision 7)', () => {
    it('carries a mark a forced delete keeps to the kept record (task 8.6)', async () => {
      const east = await insertBranch(t.database.migrator, 'East kept');
      const eastYear = await classes.year(east);
      const classId = await classes.schoolClass(east, eastYear, { grade: 7 });
      const first = await pupil({ branch: east, classId, from: '2026-09-02' });
      const twice = await pupil({ branch: east, classId, from: '2026-09-10' });
      const store = await markInStore(t.database.migrator, {
        branchId: east,
        studentId: twice.id,
        by: await classes.account(),
        at: t.clock.now().toISOString(),
      });
      // Task 8.6 (correction 1 of the plan review): the kept mark names the
      // kept record now, so a restore gives it back under it; the test of
      // 6.1b-2 that refused the merge is replaced (the requirement changed).
      merged(await merge(first.id, twice.uid, east));
      const kept = await t.database.migrator
        .selectFrom('forced_deletes')
        .select(sql<string>`rows -> 'cells' -> 0 ->> 'student_id'`.as('student'))
        .where('id', '=', store)
        .executeTakeFirstOrThrow();
      expect(kept.student).toBe(first.id);
    });
  });

  describe('where each row goes (decision 4; spec review of the build, must-fix 2)', () => {
    /** A class move begun on the date given (a past date: the Super Admin's). */
    async function transfer(student: StudentDetail, toClassId: string, from: string) {
      const response = await t.post('/api/classes/transfers', t.north, {
        studentId: student.id,
        version: (await fresh(student.id)).version,
        toClassId,
        from,
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
    }

    it('carries a begun move whose rows are carried, and cuts the group row with its class row', async () => {
      const subject = await classes.subject({ grades: [7] });
      const oxford = await classes.schoolClass(t.north, northYear, { grade: 7 });
      const yale = await classes.schoolClass(t.north, northYear, { grade: 7 });
      const harvard = await classes.schoolClass(t.north, northYear, { grade: 7 });
      await classes.group(t.north, northYear, subject, [oxford, yale, harvard]);
      const kept = await pupil({ from: '2026-09-10', classId: harvard });
      const earlier = await pupil({ from: '2026-09-02', classId: oxford });
      await transfer(earlier, yale, '2026-09-05');
      const moves = await t.database.migrator
        .selectFrom('student_moves')
        .select('id')
        .where('student_id', '=', earlier.id)
        .execute();
      expect(moves).toHaveLength(1);
      const groups = await t.database.migrator
        .selectFrom('group_memberships')
        .select(['id', 'valid_from', 'valid_until', 'ended_by'])
        .where('student_id', '=', earlier.id)
        .orderBy('valid_from')
        .execute();
      expect(groups.length).toBeGreaterThan(0);
      merged(await merge(earlier.id, kept.uid));
      const move = await t.database.migrator
        .selectFrom('student_moves')
        .select('student_id')
        .where('id', '=', moves[0]?.id ?? '')
        .executeTakeFirstOrThrow();
      expect(move.student_id).toBe(kept.id);
      const after = await t.database.migrator
        .selectFrom('group_memberships')
        .select(['id', 'student_id', 'valid_until', 'ended_by'])
        .where(
          'id',
          'in',
          groups.map((one) => one.id),
        )
        .orderBy('valid_from')
        .execute();
      // Every group row of the merged record is on the kept record; the one
      // in force on the kept record's first day ended there (`merge`), and
      // the kept record's row of the same group from that day continues it:
      // one stay, so the two are joined (task 3.5c, decision 2). The carried
      // row takes the kept row's end; the kept row is emptied into it.
      expect(after.every((one) => one.student_id === kept.id)).toBe(true);
      expect(after.at(-1)).toMatchObject({ valid_until: '2027-06-01', ended_by: null });
      const keptRows = await t.database.migrator
        .selectFrom('group_memberships')
        .select(['valid_from', 'valid_until', 'ended_by', 'joined_into_id'])
        .where('student_id', '=', kept.id)
        .where(
          'id',
          'not in',
          groups.map((one) => one.id),
        )
        .execute();
      expect(keptRows).toEqual([
        {
          valid_from: '2026-09-10',
          valid_until: '2026-09-10',
          ended_by: 'joined',
          joined_into_id: after.at(-1)?.id,
        },
      ]);
    });

    it('leaves behind a move whose every row is left behind, on the merge', async () => {
      const oxford = await classes.schoolClass(t.north, northYear, { grade: 7 });
      const yale = await classes.schoolClass(t.north, northYear, { grade: 7 });
      const kept = await pupil({ from: '2026-09-02' });
      const later = await pupil({ from: '2026-09-12', classId: oxford });
      await transfer(later, yale, '2026-09-15');
      const move = await t.database.migrator
        .selectFrom('student_moves')
        .select('id')
        .where('student_id', '=', later.id)
        .executeTakeFirstOrThrow();
      merged(await merge(kept.id, later.uid));
      expect(
        await t.database.migrator
          .selectFrom('student_moves')
          .select('id')
          .where('id', '=', move.id)
          .executeTakeFirst(),
      ).toBeUndefined();
      const stored = await t.database.migrator
        .selectFrom('student_merges')
        .select('left_rows')
        .where('kept_id', '=', kept.id)
        .executeTakeFirstOrThrow();
      const left = stored.left_rows as Record<string, { id: string }[]>;
      expect(left.student_moves?.map((one) => one.id)).toEqual([move.id]);
      expect(left.class_memberships).toHaveLength(2);
    });

    it('refuses an accepted branch move of the merged record dated on a day the kept record holds', async () => {
      const kept = await pupil({ from: '2026-09-02' });
      const twice = await pupil({ from: '2026-09-05' });
      await moveStudentBranch(
        t.database.migrator,
        twice.id,
        t.north,
        t.south,
        '2026-10-10T18:55:00Z',
      );
      const seen = await previewOf(kept.id, twice.uid);
      expect(seen.refusal).toEqual({ code: 'student_merge_overlap', day: '2026-10-10' });
    });

    it('refuses a carried row that names a row left behind (a leaving), with its day', async () => {
      const kept = await pupil({ from: '2026-10-01' });
      const earlier = await pupil({ from: '2026-09-02' });
      await leave(earlier.id, '2026-09-30');
      const seen = await previewOf(kept.id, earlier.uid);
      expect(seen.refusal).toEqual({ code: 'student_merge_overlap', day: '2026-10-01' });
      const before = await rowsOf();
      refusedWith(
        await post(kept.id, { uid: earlier.uid, reason: 'Twice', digest: seen.digest }),
        409,
        'student_merge_overlap',
      );
      expect(await rowsOf()).toEqual(before);
    });

    it('refuses a class row of another grade in force after today (`student_merge_grade`)', async () => {
      const eighth = await classes.schoolClass(t.north, northYear, { grade: 8 });
      const kept = await pupil({ from: '2026-09-10' });
      const response = await t.post('/api/people/students', t.north, {
        ...body(eighth, '2026-09-02'),
        grade: 8,
      });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      t.clock.advance(1000);
      const other = withUid(studentDetailSchema.parse(response.body));
      // The kept record started later and keeps the 7th grade; the other
      // record's 8th grade class row is cut at its first day and stays in
      // the past, so this pair merges.
      const seen = await previewOf(kept.id, other.uid);
      expect(seen.refusal).toBeNull();
      // A kept record that starts after today: the other record's 8th grade
      // row stays in force until then, in another grade than the 7th.
      const future = await pupil({ from: '2026-11-02' });
      const eighthAgain = await classes.schoolClass(t.north, northYear, { grade: 8 });
      const eighthPupil = await t.post('/api/people/students', t.north, {
        ...body(eighthAgain, '2026-09-02'),
        grade: 8,
      });
      expect(eighthPupil.status, JSON.stringify(eighthPupil.body)).toBe(201);
      t.clock.advance(1000);
      const record = withUid(studentDetailSchema.parse(eighthPupil.body));
      const refused = await previewOf(future.id, record.uid);
      const before = await rowsOf();
      refusedWith(
        await post(future.id, { uid: record.uid, reason: 'Twice', digest: refused.digest }),
        409,
        'student_merge_grade',
      );
      expect(await rowsOf()).toEqual(before);
      expect(refused.refusal?.code).toBe('student_merge_grade');
    });
  });

  describe('two branches (decision 5, correction 1)', () => {
    it('gives the kept record the later life’s branch, keeps the earlier branch’s rows readable there, and logs in both', async () => {
      const old = await pupil({ from: '2026-09-02', fields: { phone: '+998901110001' } });
      await leave(old.id, '2026-09-19');
      const again = await pupil({
        branch: t.south,
        from: '2026-10-05',
        fields: { phone: '+998902220002', address: 'Yunusobod 4' },
      });
      const oldRows = await classRowsOf(old.id);
      // Task 11.26 (review finding 8): a past mark of the merged record in the South, another
      // branch than the request's, is carried there and named by id in the South's entry.
      const southUpload = await pastMarks(t.south, again.id);
      const seen = await previewOf(old.id, again.uid);
      expect(seen.branch).toEqual({ id: t.south, name: 'South' });
      const result = merged(
        await post(old.id, { uid: again.uid, reason: 'Created again', digest: seen.digest }),
      );
      expect(result.branch).toEqual({ id: t.south, name: 'South' });
      expect(result.student).toMatchObject({ id: old.id, uid: old.uid, status: 'active' });
      // No longer of the North branch: 404 there, read in the South.
      refusedWith(await t.get(`/api/people/students/${old.id}`, t.north), 404, 'not_found');
      expect((await fresh(old.id, t.south)).mergedUids).toEqual([again.uid]);
      expect(new Set((await statusesOf(old.id)).map((row) => row.branch_id))).toEqual(
        new Set([t.south]),
      );
      expect((await classRowsOf(old.id)).find((row) => row.id === oldRows[0]?.id)?.branch_id).toBe(
        t.north,
      );
      const history = studentHistorySchema.parse(
        (await t.get(`/api/people/students/${old.id}/history`, t.south)).body,
      );
      const classLines = history.lines.filter((line) => line.kind === 'class');
      expect(classLines).toHaveLength(2);
      const mergedLine = history.lines.find((line) => line.kind === 'merged');
      expect(mergedLine).toEqual({
        kind: 'merged',
        on: '2026-10-10',
        uid: again.uid,
        reason: 'Created again',
      });
      const entries = await t.entries('student.merged', old.id);
      expect(entries.map((entry) => entry.branch_id).sort()).toEqual([t.north, t.south].sort());
      // The personal values only in the kept record's branch (decision 5;
      // permission review, must-fix 1): the North entry names no value of
      // either record.
      const north = entries.find((entry) => entry.branch_id === t.north);
      const south = entries.find((entry) => entry.branch_id === t.south);
      const northText = JSON.stringify(north?.new_value);
      for (const value of ['+998901110001', '+998902220002', 'Yunusobod 4']) {
        expect(northText).not.toContain(value);
      }
      for (const rows of await pastOf(southUpload)) {
        expect(rows.map((one) => [one.student_id, one.branch_id])).toEqual([[old.id, t.south]]);
      }
      const carried = (south?.new_value as { rows?: { carried?: Record<string, string[]> } } | null)
        ?.rows?.carried;
      expect(carried?.past_attendance).toHaveLength(1);
      expect(carried?.past_works).toHaveLength(1);
      expect(northText).not.toContain('Dictation');
      expect(north?.new_value).not.toHaveProperty('filled');
      expect(north?.new_value).not.toHaveProperty('leftValues');
      expect(south?.new_value).toMatchObject({
        filled: { address: 'Yunusobod 4' },
        leftValues: expect.arrayContaining([
          { field: 'phone', kept: '+998901110001', merged: '+998902220002' },
        ]) as unknown,
      });
    });
  });

  it('carries an accepted branch move of the later life after the cuts (the order of step 5)', async () => {
    const old = await pupil({ from: '2026-09-02' });
    await leave(old.id, '2026-09-19');
    const again = await pupil({ from: '2026-10-05' });
    await moveStudentBranch(
      t.database.migrator,
      again.id,
      t.north,
      t.south,
      '2026-10-10T18:55:00Z',
    );
    const move = await t.database.migrator
      .selectFrom('student_branch_moves')
      .select('id')
      .where('student_id', '=', again.id)
      .executeTakeFirstOrThrow();
    const result = merged(await merge(old.id, again.uid));
    expect(result.branch).toEqual({ id: t.south, name: 'South' });
    expect(result.student.lastBranchMove).toMatchObject({ id: move.id, state: 'accepted' });
    const stored = await t.database.migrator
      .selectFrom('student_branch_moves')
      .select(['student_id', 'branch_id'])
      .where('id', '=', move.id)
      .executeTakeFirstOrThrow();
    expect(stored).toEqual({ student_id: old.id, branch_id: t.south });
    expect((await statusesOf(old.id)).map((row) => [row.status, row.valid_until])).toEqual([
      ['active', '2026-09-20'],
      ['inactive', '2026-10-05'],
      ['active', null],
    ]);
  });

  it('refuses a cut in a closed year (`student_merge_year_closed`)', async () => {
    // The rows of the closed year are written as they stood before it was
    // closed: its guard is off for the fixture alone (this file's database).
    const guard = (state: 'enable' | 'disable') =>
      sql`alter table student_statuses ${sql.raw(state)} trigger student_statuses_closed_year_guard`.execute(
        t.database.migrator,
      );
    await guard('disable');
    const old = await members.student(t.north, { startsOn: '2025-09-01' });
    await t.database.migrator
      .transaction()
      .execute((transaction) => members.leaving(transaction, t.north, old, '2026-01-01'));
    const again = await members.student(t.north, { startsOn: '2026-02-01' });
    await guard('enable');
    const uid = (await fresh(again)).uid;
    const seen = await previewOf(old, uid);
    const before = await rowsOf();
    refusedWith(
      await post(old, { uid, reason: 'Created again', digest: seen.digest }),
      409,
      'student_merge_year_closed',
    );
    expect(await rowsOf()).toEqual(before);
  });

  describe('something pending (decision 11)', () => {
    it('refuses an open release on either record', async () => {
      const kept = await pupil();
      const other = await pupil();
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', '2026-10-10T18:55:00Z', true)`.execute(transaction);
        await transaction
          .insertInto('student_branch_moves')
          .values({
            branch_id: t.north,
            student_id: other.id,
            from_branch_id: t.north,
            to_branch_id: t.south,
            effective_on: '2026-10-20',
            released_at: new Date('2026-10-10T18:55:00Z'),
          })
          .execute();
      });
      const seen = await previewOf(kept.id, other.uid);
      expect(seen.refusal).toEqual({ code: 'student_merge_release_open', day: null });
      refusedWith(
        await post(kept.id, { uid: other.uid, reason: 'Twice', digest: seen.digest }),
        409,
        'student_merge_release_open',
      );
    });

    it('refuses a class move scheduled after today on either record', async () => {
      const kept = await pupil();
      const other = await pupil();
      const to = await classes.schoolClass(t.north, northYear, { grade: 7 });
      await members.move({
        branch: t.north,
        studentId: kept.id,
        from: '2026-10-20',
        fromClassId: (await classRowsOf(kept.id))[0]?.class_id ?? '',
        toClassId: to,
      });
      const seen = await previewOf(other.id, kept.uid);
      expect(seen.refusal?.code).toBe('student_merge_move_scheduled');
      refusedWith(
        await post(other.id, { uid: kept.uid, reason: 'Twice', digest: seen.digest }),
        409,
        'student_merge_move_scheduled',
      );
    });
  });

  describe('relatives and fields (decisions 7 to 9)', () => {
    it('keeps one link of a relative of both with the kept main mark and moves the others, archiving none', async () => {
      const kept = await pupil();
      const other = await pupil();
      const links = await t.database.migrator
        .selectFrom('student_relatives')
        .select(['relative_id', 'student_id', 'main_contact'])
        .where('student_id', 'in', [kept.id, other.id])
        .execute();
      const keptMain = links.find((one) => one.student_id === kept.id)?.relative_id ?? '';
      const otherMain = links.find((one) => one.student_id === other.id)?.relative_id ?? '';
      // The kept record's main contact is also the other record's relative.
      await t.database.migrator
        .insertInto('student_relatives')
        .values({
          student_id: other.id,
          branch_id: t.north,
          relative_id: keptMain,
          relationship: 'aunt',
          main_contact: false,
          linked_at: new Date('2026-10-01T08:00:00Z'),
        })
        .execute();
      merged(await merge(kept.id, other.uid));
      const live = await t.database.migrator
        .selectFrom('student_relatives')
        .select(['relative_id', 'main_contact', 'relationship'])
        .where('student_id', '=', kept.id)
        .where('unlinked_at', 'is', null)
        .orderBy('main_contact', 'desc')
        .execute();
      expect(live).toEqual([
        { relative_id: keptMain, main_contact: true, relationship: 'mother' },
        { relative_id: otherMain, main_contact: false, relationship: 'mother' },
      ]);
      const archived = await t.database.migrator
        .selectFrom('relatives')
        .select('archived_at')
        .where('id', 'in', [keptMain, otherMain])
        .execute();
      expect(archived.every((one) => one.archived_at === null)).toBe(true);
    });

    // Task 3.5b, H29 of issue #105: the values beside the personal fields.
    it('lists the start dates, grades, scholarships, contracts and relatives with what is kept', async () => {
      const kept = await pupil();
      const other = await pupil({
        fields: { scholarship: { type: 'merit', coverage: 'full', amount: null } },
      });
      const links = await t.database.migrator
        .selectFrom('student_relatives')
        .select(['relative_id', 'student_id'])
        .where('student_id', 'in', [kept.id, other.id])
        .execute();
      const keptMain = links.find((one) => one.student_id === kept.id)?.relative_id ?? '';
      await t.database.migrator
        .insertInto('student_relatives')
        .values({
          student_id: other.id,
          branch_id: t.north,
          relative_id: keptMain,
          relationship: 'aunt',
          main_contact: false,
          linked_at: new Date('2026-10-01T08:00:00Z'),
        })
        .execute();
      const seen = await previewOf(kept.id, other.uid);
      expect(seen.values.startsOn).toEqual({
        kept: '2026-09-02',
        merged: '2026-09-02',
        result: '2026-09-02',
      });
      expect(seen.values.grade).toEqual({ kept: 7, merged: 7 });
      expect(seen.values.scholarship).toEqual({
        kept: { type: 'none', coverage: null, amount: null },
        merged: { type: 'merit', coverage: 'full', amount: null },
      });
      const contracts = await t.database.migrator
        .selectFrom('student_contracts')
        .select(['student_id', 'number'])
        .where('student_id', 'in', [kept.id, other.id])
        .execute();
      expect(seen.values.contracts.map((one) => [one.side, one.number]).sort()).toEqual(
        contracts.map((one) => [one.student_id === kept.id ? 'kept' : 'merged', one.number]).sort(),
      );
      expect(
        seen.values.relatives.map((one) => [one.side, one.relationship, one.fate]).sort(),
      ).toEqual(
        [
          ['kept', 'mother', 'stays'],
          ['merged', 'aunt', 'already_linked'],
          ['merged', 'mother', 'added'],
        ].sort(),
      );
      expect(seen.values.relatives.every((one) => one.fullName !== '')).toBe(true);
      // The merge does what the preview said: the later life's scholarship.
      merged(await post(kept.id, { uid: other.uid, reason: 'Twice', digest: seen.digest }));
      const stored = await t.database.migrator
        .selectFrom('students')
        .select('scholarship_type')
        .where('id', '=', kept.id)
        .executeTakeFirstOrThrow();
      expect(stored.scholarship_type).toBe(seen.values.later === 'merged' ? 'merit' : 'none');
      expect(
        await t.database.migrator
          .selectFrom('student_contracts')
          .select('number')
          .where('student_id', '=', kept.id)
          .execute(),
      ).toHaveLength(2);
    });

    it('fills the kept record’s empty fields, the document with its type, and keeps differing values on the merge', async () => {
      const kept = await pupil({ fields: { phone: '+998901112233' } });
      const other = await pupil({
        fields: {
          phone: '+998907778899',
          jshshir: '31304110000017',
          documentType: 'birth_certificate',
          documentNumber: 'IAB1234567',
          address: 'Navoi street 5',
        },
      });
      const seen = await previewOf(kept.id, other.uid);
      expect(seen.filled.sort()).toEqual(['address', 'document', 'jshshir']);
      expect(seen.differing).toEqual([
        { field: 'lastName', kept: kept.lastName, merged: other.lastName },
        { field: 'phone', kept: '+998901112233', merged: '+998907778899' },
      ]);
      merged(await post(kept.id, { uid: other.uid, reason: 'Twice', digest: seen.digest }));
      const stored = await t.database.migrator
        .selectFrom('students')
        .select(['phone', 'jshshir', 'document_type', 'document_number', 'address'])
        .where('id', '=', kept.id)
        .executeTakeFirstOrThrow();
      expect(stored).toEqual({
        phone: '+998901112233',
        jshshir: '31304110000017',
        document_type: 'birth_certificate',
        document_number: 'IAB1234567',
        address: 'Navoi street 5',
      });
      const merge = await t.database.migrator
        .selectFrom('student_merges')
        .select('merged_record')
        .where('kept_id', '=', kept.id)
        .executeTakeFirstOrThrow();
      expect(merge.merged_record).toMatchObject({
        phone: '+998907778899',
        jshshir: '31304110000017',
      });
    });

    // Task 11.60, plan decision 6: a yes/no is never empty, so never filled; a
    // different value is listed as differing and the kept record's stays; the
    // personal data report names the merged record's value.
    it('keeps the kept record’s school accommodation, lists a different one, and the report names the merged value', async () => {
      const kept = await pupil();
      const other = await pupil({ fields: { schoolAccommodation: true } });
      const seen = await previewOf(kept.id, other.uid);
      expect(seen.filled).not.toContain('schoolAccommodation');
      expect(seen.differing).toContainEqual({
        field: 'schoolAccommodation',
        kept: 'false',
        merged: 'true',
      });
      merged(await post(kept.id, { uid: other.uid, reason: 'Twice', digest: seen.digest }));
      const stored = await t.database.migrator
        .selectFrom('students')
        .select('school_accommodation')
        .where('id', '=', kept.id)
        .executeTakeFirstOrThrow();
      expect(stored.school_accommodation).toBe(false);
      const response = await t.post(`/api/people/students/${kept.id}/report`, t.north, {});
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const report = studentReportSchema.parse(response.body);
      expect(report.student.schoolAccommodation).toBe(false);
      expect(report.student.merged[0]?.values).toContainEqual({
        field: 'schoolAccommodation',
        value: 'true',
      });
    });
  });

  it('follows a chain: both old UIDs lead to the latest kept record', async () => {
    const oldest = await pupil();
    const middle = await pupil();
    const newest = await pupil();
    merged(await merge(middle.id, newest.uid));
    merged(await merge(oldest.id, middle.uid));
    expect((await fresh(oldest.id)).mergedUids).toEqual([newest.uid, middle.uid]);
    const rows = await t.database.migrator
      .selectFrom('student_merges')
      .select('kept_id')
      .where('merged_uid', 'in', [newest.uid, middle.uid])
      .execute();
    expect(rows.map((row) => row.kept_id)).toEqual([oldest.id, oldest.id]);
  });

  describe('"student changed, reload" (edge) and the input', () => {
    it('gives one digest for an unchanged pair, and merges with it', async () => {
      const kept = await pupil();
      const other = await pupil();
      const one = await previewOf(kept.id, other.uid);
      const two = await previewOf(kept.id, other.uid);
      expect(two.digest).toBe(one.digest);
      merged(await post(kept.id, { uid: other.uid, reason: 'Twice', digest: one.digest }));
    });

    it('refuses with `student_changed` when a field, a link or a row changed after the preview', async () => {
      const changes: ((kept: string, other: string) => Promise<unknown>)[] = [
        (_kept, other) =>
          t.database.migrator
            .updateTable('students')
            .set({ address: 'Chilonzor 1' })
            .where('id', '=', other)
            .execute(),
        (kept) =>
          t.database.migrator
            .updateTable('student_relatives')
            .set({ receives_notices: false })
            .where('student_id', '=', kept)
            .execute(),
        (kept) =>
          t.database.migrator
            .updateTable('student_contracts')
            .set({ signed_on: '2026-08-21' })
            .where('student_id', '=', kept)
            .execute(),
      ];
      for (const change of changes) {
        const kept = await pupil();
        const other = await pupil();
        const seen = await previewOf(kept.id, other.uid);
        await change(kept.id, other.id);
        const before = await rowsOf();
        refusedWith(
          await post(kept.id, { uid: other.uid, reason: 'Twice', digest: seen.digest }),
          409,
          'student_changed',
        );
        expect(await rowsOf()).toEqual(before);
      }
    });

    it('refuses the record’s own UID, an unknown UID and a missing reason', async () => {
      const kept = await pupil();
      const before = await rowsOf();
      for (const [uid, code] of [
        [kept.uid, 'student_merge_same'],
        ['2699999', 'student_merge_not_found'],
      ] as const) {
        refusedWith(await preview(kept.id, uid), 422, code);
        refusedWith(
          await post(kept.id, { uid, reason: 'Twice', digest: '0'.repeat(64) }),
          422,
          code,
        );
      }
      const other = await pupil();
      const seen = await previewOf(kept.id, other.uid);
      const mid = await rowsOf();
      refusedWith(
        await post(kept.id, { uid: other.uid, reason: '  ', digest: seen.digest }),
        400,
        'validation_failed',
      );
      expect(await rowsOf()).toEqual(mid);
      expect(before[0].length).toBeLessThan(mid[0].length);
    });
  });

  describe('permissions (decision 10)', () => {
    it('refuses every role but the Super Admin on both routes, with nothing written', async () => {
      const kept = await pupil();
      const other = await pupil();
      const seen = await previewOf(kept.id, other.uid);
      const before = await rowsOf();
      for (const cookie of [t.vicePrincipal, t.principal, tutor, t.teacher, headTeacher]) {
        refusedWith(await preview(kept.id, other.uid, t.north, cookie), 403, 'permission_denied');
        refusedWith(
          await post(
            kept.id,
            { uid: other.uid, reason: 'Twice', digest: seen.digest },
            t.north,
            cookie,
          ),
          403,
          'permission_denied',
        );
      }
      expect(await rowsOf()).toEqual(before);
    });

    it("answers 404 for another branch's path record and an unknown one on both routes, as the Super Admin, with nothing written", async () => {
      const south = await pupil({ branch: t.south });
      const north = await pupil();
      // A reason on each record, which a merge would carry (task 6.3).
      await reasonOf(t.south, south.id, '2026-09-14', 'illness');
      await reasonOf(t.north, north.id, '2026-09-14', 'family');
      // Task 11.26: past marks on each record, which a merge would carry.
      await pastMarks(t.south, south.id);
      await pastMarks(t.north, north.id, { date: '2026-09-08' });
      // Task 11.56: a roster report on each record, which a merge would carry.
      await rosterReportOf(t.south, south.id);
      await rosterReportOf(t.north, north.id);
      // Task 11.64: a card link on each record, which a merge would end and leave behind.
      for (const [branch, id] of [
        [t.south, south.id],
        [t.north, north.id],
      ] as const) {
        const made = await t.post('/api/people/student-cards', branch, { studentIds: [id] });
        expect(made.status, JSON.stringify(made.body)).toBe(201);
      }
      const before = await rowsOf();
      for (const id of [south.id, UNKNOWN]) {
        refusedWith(await preview(id, north.uid), 404, 'not_found');
        refusedWith(
          await post(id, { uid: north.uid, reason: 'Twice', digest: '0'.repeat(64) }),
          404,
          'not_found',
        );
      }
      expect(await rowsOf()).toEqual(before);
    });
  });

  describe('two merges at the same moment (`inOrder`)', () => {
    it('gives the second `student_merge_not_found` when it names the record the first removed', async () => {
      const a = await pupil();
      const b = await pupil();
      const c = await pupil();
      const first = await previewOf(a.id, b.uid);
      const second = await previewOf(c.id, b.uid);
      const [one, two] = await inOrder(
        b.id,
        () => post(a.id, { uid: b.uid, reason: 'Twice', digest: first.digest }),
        () => post(c.id, { uid: b.uid, reason: 'Twice', digest: second.digest }),
      );
      merged(one);
      refusedWith(two, 422, 'student_merge_not_found');
    });

    it('gives the second `student_changed` when the record it keeps changed', async () => {
      const a = await pupil();
      const b = await pupil();
      const c = await pupil();
      const first = await previewOf(c.id, b.uid);
      const second = await previewOf(a.id, b.uid);
      const [one, two] = await inOrder(
        b.id,
        () => post(c.id, { uid: b.uid, reason: 'Twice', digest: first.digest }),
        () => post(a.id, { uid: b.uid, reason: 'Twice', digest: second.digest }),
      );
      expect(merged(one).student.id).toBe(b.id);
      refusedWith(two, 409, 'student_changed');
    });
  });

  describe('the merged UID leads to the kept record (decisions 6 and 15)', () => {
    it('is found by the search and the list, and refused on a new student naming the kept record', async () => {
      const kept = await pupil();
      const other = await pupil();
      merged(await merge(kept.id, other.uid));
      const search = await t.get(`/api/search/students?q=${other.uid}`, t.north);
      expect(search.status, JSON.stringify(search.body)).toBe(200);
      expect((search.body as { items: { id: string }[] }).items.map((item) => item.id)).toEqual([
        kept.id,
      ]);
      const list = await t.get('/api/people/students', t.north);
      const row = (list.body as { students: { id: string; mergedUids: string[] }[] }).students.find(
        (one) => one.id === kept.id,
      );
      expect(row?.mergedUids).toEqual([other.uid]);
      // Not from another branch, and not for a reader outside the record's
      // scope (a Tutor of no class of it; permission review, should-fix 2).
      const southSearch = await t.get(`/api/search/students?q=${other.uid}`, t.south);
      expect((southSearch.body as { items: unknown[] }).items).toEqual([]);
      const southList = await t.get('/api/people/students', t.south);
      expect(
        (southList.body as { students: { id: string }[] }).students.some(
          (one) => one.id === kept.id,
        ),
      ).toBe(false);
      const tutorSearch = await t.get(`/api/search/students?q=${other.uid}`, t.north, tutor);
      expect(tutorSearch.status, JSON.stringify(tutorSearch.body)).toBe(200);
      expect((tutorSearch.body as { items: unknown[] }).items).toEqual([]);
      const third = await pupil();
      const corrected = await t.put(`/api/people/students/${third.id}/uid`, t.north, {
        uid: other.uid,
        reason: 'Typed wrongly at enrolment.',
      });
      refusedWith(corrected, 409, 'student_value_taken');
      expect((corrected.body as { error: { details: unknown[] } }).error.details[0]).toMatchObject({
        code: 'uid_merged',
        recordId: kept.id,
      });
      // From another branch: "a student of another branch".
      const southern = await pupil({ branch: t.south });
      const elsewhere = await t.put(`/api/people/students/${southern.id}/uid`, t.south, {
        uid: other.uid,
        reason: 'Typed wrongly at enrolment.',
      });
      refusedWith(elsewhere, 409, 'student_value_taken');
      const detail = (elsewhere.body as { error: { details: Record<string, unknown>[] } }).error
        .details[0];
      expect(detail).toMatchObject({ path: 'uid', code: 'held_elsewhere' });
      expect(detail?.recordId).toBeUndefined();
    });

    it('finds the other record by its UID in any spelling and merges letter UIDs (task 9.4c)', async () => {
      const kept = await pupil({ fields: { uid: `KP${String(7100000 + count)}` } });
      const other = await pupil({ fields: { uid: `si${String(7200000 + count)}` } });
      // A correction of the case only (decision 3): the reservation keeps "si…".
      const upper = other.uid.toUpperCase();
      const corrected = await t.put(`/api/people/students/${other.id}/uid`, t.north, {
        uid: upper,
        reason: 'Typed in small letters.',
      });
      expect(corrected.status, JSON.stringify(corrected.body)).toBe(200);
      const typed = ` ${other.uid.slice(0, 2)} ${other.uid.slice(2)}`;
      const seen = await previewOf(kept.id, encodeURIComponent(typed));
      merged(
        await post(kept.id, {
          uid: typed,
          reason: 'Created twice by mistake',
          digest: seen.digest,
        }),
      );
      // The merged UID is listed once, in its current spelling.
      const stored = await t.database.migrator
        .selectFrom('student_merges')
        .select(['kept_uid', 'merged_uid', 'merged_uids'])
        .where('kept_id', '=', kept.id)
        .executeTakeFirstOrThrow();
      // Task 11.10: the record held the UID the system gave it before its corrections; the
      // "si…" spelling is listed once, in its current one.
      expect(stored).toMatchObject({ kept_uid: kept.uid, merged_uid: upper });
      expect(stored.merged_uids[0]).toBe(upper);
      expect(stored.merged_uids).toHaveLength(2);
      expect(stored.merged_uids.filter((one) => one.toUpperCase() === upper)).toEqual([upper]);
      expect((await fresh(kept.id)).mergedUids).toEqual(stored.merged_uids);
      // A UID merged away leads to the kept record in any spelling.
      const newcomer = await pupil();
      const created = await t.put(`/api/people/students/${newcomer.id}/uid`, t.north, {
        uid: other.uid,
        reason: 'Typed wrongly at enrolment.',
      });
      refusedWith(created, 409, 'student_value_taken');
      expect((created.body as { error: { details: unknown[] } }).error.details[0]).toMatchObject({
        path: 'uid',
        code: 'uid_merged',
        recordId: kept.id,
      });
      // From another branch, in another case: "a student of another branch".
      const southern = await pupil({ branch: t.south });
      const elsewhere = await t.put(`/api/people/students/${southern.id}/uid`, t.south, {
        uid: ` ${upper.toLowerCase()}`,
        reason: 'Typed wrongly at enrolment.',
      });
      refusedWith(elsewhere, 409, 'student_value_taken');
      const detail = (elsewhere.body as { error: { details: Record<string, unknown>[] } }).error
        .details[0];
      expect(detail).toMatchObject({ path: 'uid', code: 'held_elsewhere' });
      expect(detail?.recordId).toBeUndefined();
      const found = await t.get(`/api/search/students?q=${other.uid.toLowerCase()}`, t.north);
      expect((found.body as { items: { id: string }[] }).items.map((one) => one.id)).toEqual([
        kept.id,
      ]);
    });

    it('lists the merged record’s values on the kept record’s personal data report', async () => {
      const kept = await pupil();
      const other = await pupil({ fields: { address: 'Navoi street 9' } });
      merged(await merge(kept.id, other.uid));
      const report = await t.post(`/api/people/students/${kept.id}/report`, t.north, {});
      expect(report.status, JSON.stringify(report.body)).toBe(200);
      const student = (report.body as { student: { merged: unknown[] } }).student;
      expect(student.merged).toEqual([
        {
          uids: [other.uid],
          mergedAt: expect.any(String) as unknown,
          reason: 'Created twice by mistake',
          values: expect.arrayContaining([
            { field: 'address', value: 'Navoi street 9' },
            { field: 'lastName', value: other.lastName },
          ]) as unknown,
        },
      ]);
    });
  });

  // Kept for the reader of the preview (correction 1): the kept record's side.
  it('names both records and the branch in the preview', async () => {
    const kept = await pupil();
    const other = await pupil();
    const seen: StudentMergePreview = await previewOf(other.id, kept.uid);
    expect(seen.kept).toMatchObject({ id: kept.id, uid: kept.uid, status: 'active' });
    expect(seen.merged).toMatchObject({ id: other.id, uid: other.uid });
    expect(seen.branch.id).toBe(t.north);
  });

  // Issue #105, H13: each side carries its start date and today in its
  // branch, so a start still ahead reads "From <date>".
  it('gives each side of the preview its start date and today', async () => {
    const kept = await pupil({ from: '2026-09-02' });
    const later = await pupil({ from: '2026-10-19' });
    const seen: StudentMergePreview = await previewOf(later.id, kept.uid);
    expect(seen.kept).toMatchObject({ startsOn: '2026-09-02', today: '2026-10-10' });
    expect(seen.merged).toMatchObject({
      status: 'active',
      startsOn: '2026-10-19',
      today: '2026-10-10',
    });
  });
});
