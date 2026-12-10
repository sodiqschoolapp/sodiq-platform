import { randomUUID } from 'node:crypto';
import {
  BRANCH_HEADER,
  REQUEST_KEY_HEADER,
  listName,
  publishCheckSchema,
  type PublishCheck,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  dayTemplatesKit,
  MONDAY,
  TOMORROW,
  type DayTemplatesKit,
} from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';
import type { Access } from '../access/permission.guard.js';
import type { CurrentAssignment } from '../access/current-assignments.js';
import { Transactions } from '../../database/transactions.js';
import { readUnplacedDays } from './load-blocks.js';
import type { StoredLoadRow } from './load-facts.js';
import { withStudentNames, type UnplacedAnswer } from './unplaced-preview.js';

const checkOf = (response: Response): PublishCheck => {
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return publishCheckSchema.parse(response.body);
};

/** The codes of a `publish_blocked`, each with its path. */
const blockedBy = (response: Response): { code: string; path: string }[] => {
  expect(response.status, JSON.stringify(response.body)).toBe(409);
  expect(errorCode(response)).toBe('publish_blocked');
  const body = response.body as { error: { details: { code: string; path: string }[] } };
  return body.error.details.map((detail) => ({ code: detail.code, path: detail.path }));
};

/** The quarters of the year 2026-09-01 to 2027-05-31, dated. */
const QUARTERS = [
  ['2026-09-01', '2026-10-31'],
  ['2026-11-09', '2026-12-28'],
  ['2027-01-11', '2027-03-20'],
  ['2027-03-30', '2027-05-31'],
] as const;

const TUESDAY = '2026-10-13';

// All names are invented. Task 11.58 (the owner's spec change of 10 December
// 2026): `06`, Rules, the Warning row ("A student of a block's classes is in
// none of its groups and has no full exemption covering the subject ... It is
// listed on the teaching load step and in the impact preview, and never blocks
// generating, publishing or filling a vacancy"); How surprises are prevented,
// Impact preview ("by group set, the students of the version's blocks who are
// not placed in a group on a date of the version, with the dates; the person
// publishing acknowledges this warning before publishing"); `05`, Group sets.
// The clock stands at 23:55 on Saturday 10 October 2026 in Tashkent.
describe('publishing with students not placed (task 11.58)', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let members: MembersKit;

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
    members = new MembersKit(t.database.migrator, await load.classes.account());
  });

  afterAll(async () => {
    await t.close();
  });

  const get = (path: string, branch: string, cookie = t.admin) => t.get(path, branch, cookie);
  const post = (path: string, branch: string, body: object = {}, cookie = t.admin) =>
    t.post(path, branch, body, cookie);
  const check = (
    branch: string,
    version: string,
    cookie = t.admin,
    startsOn = MONDAY,
    chain?: string,
  ) =>
    get(
      `/api/timetable/versions/${version}/publish-check?startsOn=${startsOn}${chain === undefined ? '' : `&chain=${chain}`}`,
      branch,
      cookie,
    );
  const publish = (
    branch: string,
    version: string,
    extra: { unplacedKey?: string; startsOn?: string; chain?: string; laterKey?: string } = {},
  ) =>
    request(t.kit.server)
      .post(`/api/timetable/versions/${version}/publish`)
      .set('Cookie', t.admin)
      .set(BRANCH_HEADER, branch)
      .set(REQUEST_KEY_HEADER, randomUUID())
      .send({ startsOn: MONDAY, ...extra });

  /** A copy of a version, its class row placed on Monday and its group row on Tuesday, ready. */
  const placedCopy = async (s: { branch: string; year: string }, from: string) => {
    const created = await post('/api/timetable/versions', s.branch, {
      academicYearId: s.year,
      startsOn: MONDAY,
      copyFrom: from,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = (created.body as { id: string }).id;
    await t.database.migrator.deleteFrom('pattern_blocks').where('version_id', '=', id).execute();
    const rows = await t.database.migrator
      .selectFrom('teaching_load_rows')
      .select(['id', 'group_id'])
      .where('version_id', '=', id)
      .execute();
    for (const row of rows) await placeAt(s.branch, id, row.id, row.group_id === null ? 1 : 2);
    const confirmed = await post(`/api/timetable/versions/${id}/templates/confirm`, s.branch);
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    return { id, groupRow: rows.find((row) => row.group_id !== null)?.id ?? '' };
  };

  /** A check of a publish, then the publish with the key of the students not placed shown. */
  const acknowledged = async (
    branch: string,
    version: string,
    startsOn: string,
    chain?: string,
  ) => {
    const shown = checkOf(await check(branch, version, t.admin, startsOn, chain));
    expect(shown.refusals).toEqual([]);
    const answer = await publish(branch, version, {
      startsOn,
      ...(chain === undefined ? {} : { chain, laterKey: shown.chain?.key }),
      ...(shown.impact?.unplaced == null ? {} : { unplacedKey: shown.impact.unplaced.key }),
    });
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    return shown;
  };

  async function hours(branch: string, staffId: string) {
    const entry = await t.database.migrator
      .insertInto('staff_availability')
      .values({ branch_id: branch, staff_id: staffId, valid_from: '2026-09-01' })
      .returning(['id', 'valid_until'])
      .executeTakeFirstOrThrow();
    for (const weekday of [1, 2, 3, 4, 5]) {
      await t.database.migrator
        .insertInto('staff_availability_ranges')
        .values({
          entry_id: entry.id,
          branch_id: branch,
          staff_id: staffId,
          weekday,
          start_minutes: 0,
          end_minutes: 1440,
          valid_from: '2026-09-01',
          valid_until: entry.valid_until,
        })
        .execute();
    }
  }

  const placeAt = async (branch: string, version: string, loadRowId: string, weekday: number) => {
    const placed = await post(`/api/timetable/versions/${version}/pattern`, branch, {
      loadRowId,
      weekday,
      slotPosition: 1,
    });
    expect(placed.status, JSON.stringify(placed.body)).toBe(201);
  };

  /** A student of the class from 1 September. */
  const classStudent = async (branch: string, classId: string) => {
    const studentId = await members.student(branch);
    await members.member({ branch, classId, studentId, from: '2026-09-01' });
    return studentId;
  };

  /** A full exemption of every subject over the year (`07`, Exemptions). */
  const exempt = async (branch: string, year: string, studentId: string) => {
    const granter = await load.classes.account();
    const moment = '2026-10-10T10:00:00+05:00';
    await t.database.migrator.transaction().execute(async (transaction) => {
      // The exemption trigger reads the moment of the transaction (`class_tutors_moment`).
      await sql`select set_config('app.now', ${moment}, true)`.execute(transaction);
      await transaction
        .insertInto('audit_log')
        .values({ occurred_at: new Date(moment), branch_id: branch, action: 'test.exemptions' })
        .execute();
      await transaction
        .insertInto('exemptions')
        .values({
          branch_id: branch,
          student_id: studentId,
          year_id: year,
          batch_id: randomUUID(),
          kind: 'full',
          all_subjects: true,
          start_date: '2026-09-01',
          end_date: '2027-05-31',
          category: 'illness',
          detail: 'A certificate from the clinic',
          granted_by: granter,
          granted_at: new Date(0),
          version: 0,
          changed_at: new Date(0),
        })
        .execute();
    });
  };

  /**
   * A branch of its own with a year of four dated quarters, a day of lesson,
   * break, lesson on every weekday, a class of grade 7 with a class row
   * placed on Monday and a split of a second subject with one group placed on
   * Tuesday, its templates confirmed: a draft that can be published. The
   * class has a student placed in the group, one in no group (`missing`) and
   * one in no group with a full exemption (`exempted`).
   */
  async function scene() {
    const branch = await t.newBranch();
    const year = await load.classes.year(branch);
    for (const [index, [start, end]] of QUARTERS.entries()) {
      await t.database.migrator
        .updateTable('quarters')
        .set({ start_date: start, end_date: end })
        .where('academic_year_id', '=', year)
        .where('number', '=', index + 1)
        .execute();
    }
    const lesson = await t.createSlotType(branch, 'Lesson', 'lesson', 45);
    const pause = await t.createSlotType(branch, 'Break', 'break', 10);
    await t.assign(branch, await t.createTemplate(branch, 'Regular', [lesson, pause, lesson]));
    const subject = await load.classes.subject({ grades: [7], journalType: 'attendance_only' });
    const split = await load.classes.subject({ grades: [7], journalType: 'attendance_only' });
    const room = await load.classes.room(branch);
    const classId = await load.classes.schoolClass(branch, year, { grade: 7, room });
    const group = await load.classes.group(branch, year, split, [classId]);
    const teacher = (await load.teacher(branch, { subjects: [{ subject, grades: [7] }] })).staffId;
    const groupTeacher = (
      await load.teacher(branch, { subjects: [{ subject: split, grades: [7] }] })
    ).staffId;
    await hours(branch, teacher);
    await hours(branch, groupTeacher);
    const created = await post('/api/timetable/versions', branch, {
      academicYearId: year,
      startsOn: MONDAY,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const version = (created.body as { id: string }).id;
    const classRow = await load.row({
      branch_id: branch,
      version_id: version,
      class_id: classId,
      subject_id: subject,
      teacher_id: teacher,
      lessons_per_week: 1,
    });
    const groupRow = await load.row({
      branch_id: branch,
      version_id: version,
      group_id: group,
      subject_id: split,
      teacher_id: groupTeacher,
      lessons_per_week: 1,
    });
    await placeAt(branch, version, classRow, 1);
    await placeAt(branch, version, groupRow, 2);
    const placed = await classStudent(branch, classId);
    await members.groupMember({
      branch,
      groupId: group,
      subjectId: split,
      studentId: placed,
      from: '2026-09-01',
    });
    const missing = await classStudent(branch, classId);
    const exempted = await classStudent(branch, classId);
    await exempt(branch, year, exempted);
    const confirmed = await post(`/api/timetable/versions/${version}/templates/confirm`, branch);
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    return {
      branch,
      year,
      version,
      classId,
      group,
      split,
      groupRow,
      groupTeacher,
      placed,
      missing,
      exempted,
    };
  }

  const nameOf = async (studentId: string) => {
    const found = await t.database.migrator
      .selectFrom('students')
      .select(['first_name', 'last_name'])
      .where('id', '=', studentId)
      .executeTakeFirstOrThrow();
    return listName({ firstName: found.first_name, lastName: found.last_name });
  };

  const statusOf = async (version: string) =>
    (
      await t.database.migrator
        .selectFrom('timetable_versions')
        .select('status')
        .where('id', '=', version)
        .executeTakeFirstOrThrow()
    ).status;

  it('lists the student not placed by set with the dates, and leaves out the placed and the exempt', async () => {
    const s = await scene();
    const answer = checkOf(await check(s.branch, s.version));
    expect(answer.refusals).toEqual([]);
    expect(answer.canPublish).toBe(true);
    const unplaced = answer.impact?.unplaced;
    expect(unplaced?.key).toMatch(/^[0-9a-f]{64}$/);
    expect(unplaced?.sets).toEqual([
      {
        subjectId: s.split,
        classIds: [s.classId],
        students: [
          {
            id: s.missing,
            name: await nameOf(s.missing),
            classId: s.classId,
            ranges: [{ from: TUESDAY, to: expect.any(String) as string }],
          },
        ],
      },
    ]);
    // The last date is the last Tuesday of the run with a lesson: a Tuesday of the year.
    const to = unplaced?.sets[0]?.students[0]?.ranges[0]?.to ?? '';
    expect(new Date(`${to}T00:00:00Z`).getUTCDay()).toBe(2);
    expect(to > TUESDAY && to <= '2027-05-31').toBe(true);
    // The set and its class are named for the screen.
    expect(answer.impact?.names.subjects.map((one) => one.id)).toContain(s.split);
    expect(answer.impact?.names.units.map((one) => one.id)).toContain(s.classId);
  });

  it('refuses a publish that does not acknowledge the students not placed, and publishes one that does', async () => {
    const s = await scene();
    const shown = checkOf(await check(s.branch, s.version)).impact?.unplaced?.key ?? '';
    // Every earlier check passes: only the acknowledgement is missing.
    expect(blockedBy(await publish(s.branch, s.version))).toEqual([
      { code: 'unplaced_unacknowledged', path: 'unplaced' },
    ]);
    expect(await statusOf(s.version)).toBe('draft');
    const published = await publish(s.branch, s.version, { unplacedKey: shown });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    expect(await statusOf(s.version)).toBe('published');
    // The audit entry of the publish records what was acknowledged, ids only.
    const [entry] = await t.entries('timetable_version.publish', s.version);
    const recorded = z
      .object({
        unplaced: z.object({
          key: z.string(),
          acknowledged: z.array(
            z.object({
              subjectId: z.string(),
              classIds: z.array(z.string()),
              students: z.array(
                z.object({
                  id: z.string(),
                  classId: z.string(),
                  ranges: z.array(z.object({ from: z.string(), to: z.string() })),
                }),
              ),
            }),
          ),
        }),
      })
      .parse(entry?.new_value);
    expect(recorded.unplaced.key).toBe(shown);
    expect(recorded.unplaced.acknowledged).toEqual([
      {
        subjectId: s.split,
        classIds: [s.classId],
        students: [
          {
            id: s.missing,
            classId: s.classId,
            ranges: [{ from: TUESDAY, to: expect.any(String) as string }],
          },
        ],
      },
    ]);
    expect(JSON.stringify(entry?.new_value)).not.toContain(await nameOf(s.missing));
  });

  // Review correction 3 of the plan (decision 4): a key shown for another list.
  it('refuses the key of an earlier preview once the list changed', async () => {
    const s = await scene();
    const shown = checkOf(await check(s.branch, s.version)).impact?.unplaced?.key ?? '';
    // A student joins the class on Tuesday 20 October and is placed in no group.
    const late = await members.student(s.branch);
    await members.member({
      branch: s.branch,
      classId: s.classId,
      studentId: late,
      from: '2026-10-20',
    });
    expect(blockedBy(await publish(s.branch, s.version, { unplacedKey: shown }))).toEqual([
      { code: 'unplaced_unacknowledged', path: 'unplaced' },
    ]);
    expect(await statusOf(s.version)).toBe('draft');
    const again = checkOf(await check(s.branch, s.version)).impact?.unplaced;
    expect(again?.key).not.toBe(shown);
    expect(again?.sets[0]?.students.map((one) => one.id).sort()).toEqual([s.missing, late].sort());
    expect(again?.sets[0]?.students.find((one) => one.id === late)?.ranges[0]?.from).toBe(
      '2026-10-20',
    );
    const published = await publish(s.branch, s.version, { unplacedKey: again?.key ?? '' });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
  });

  it('asks nothing once every student is placed', async () => {
    const s = await scene();
    await members.groupMember({
      branch: s.branch,
      groupId: s.group,
      subjectId: s.split,
      studentId: s.missing,
      from: '2026-09-01',
    });
    const answer = checkOf(await check(s.branch, s.version));
    expect(answer.impact?.unplaced).toBeNull();
    const published = await publish(s.branch, s.version);
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const [entry] = await t.entries('timetable_version.publish', s.version);
    expect(entry?.new_value).not.toHaveProperty('unplaced');
  });

  // `06`, Rules (Warning: "never blocks ... filling a vacancy") and
  // edge/timetable, Versions and drafts ("carry the change into them": "as
  // for filling a vacancy"); review correction 5 of the plan: the carried
  // change is to the teacher of the group row whose block has the student in
  // no group, so the old refusal would be reached.
  it('carries a change of the group row into a later version with the student still not placed', async () => {
    const s = await scene();
    await acknowledged(s.branch, s.version, MONDAY);
    const later = await placedCopy(s, s.version);
    await acknowledged(s.branch, later.id, '2026-11-09');
    const second = (await load.teacher(s.branch, { subjects: [{ subject: s.split, grades: [7] }] }))
      .staffId;
    await hours(s.branch, second);
    const fix = await placedCopy(s, s.version);
    const edited = await t.patch(
      `/api/timetable/versions/${fix.id}/load/${fix.groupRow}`,
      s.branch,
      { teacherId: second, lessonsPerWeek: 1, roomId: null, roomType: null, doubleLessons: false },
      t.admin,
    );
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    const shown = await acknowledged(s.branch, fix.id, '2026-10-19', 'carry');
    expect(shown.chain).toMatchObject({ carryOffered: true });
    expect(shown.chain?.carried).toEqual([
      expect.objectContaining({ versionId: later.id, left: false, refusals: [] }),
    ]);
    const laterRows = await t.database.migrator
      .selectFrom('teaching_load_rows')
      .select('teacher_id')
      .where('id', '=', later.groupRow)
      .executeTakeFirstOrThrow();
    expect(laterRows.teacher_id).toBe(second);
  });

  it('shows the names to the Principal and refuses the preview to a Teacher', async () => {
    const s = await scene();
    const principal = await t.kit.fullSession('Dilnoza', 'Karimova');
    await t.kit.giveRole(principal.account.id, { role: 'principal', branchId: s.branch });
    const answer = checkOf(await check(s.branch, s.version, principal.cookie));
    expect(answer.impact?.unplaced?.sets[0]?.students[0]?.name).toBe(await nameOf(s.missing));
    const teacher = await t.kit.fullSession('Sardor', 'Yusupov');
    await t.kit.giveRole(teacher.account.id, { role: 'teacher', branchId: s.branch });
    const refused = await check(s.branch, s.version, teacher.cookie);
    expect(refused.status).toBe(403);
  });

  /**
   * Decision 6 with review correction 4 of the plan: a student outside the
   * reader's student scope is counted, never named. No role of the preview's
   * route reads students by class today (the Super Admin, the Principal and
   * the Academic Vice Principal read every class), so the scope is tested on
   * the function with a Teacher's assignment that also permits the route.
   */
  it('names a student only inside the student scope of an assignment that permits the route', async () => {
    const s = await scene();
    const otherClass = await load.classes.schoolClass(s.branch, s.year, {
      grade: 7,
      room: await load.classes.room(s.branch),
    });
    const outside = await classStudent(s.branch, otherClass);
    const assignment = {
      id: randomUUID(),
      role: 'teacher',
      branchId: s.branch,
      classIds: [s.classId.toLowerCase()],
      groupIds: [],
    } as unknown as CurrentAssignment;
    const access = {
      accountId: randomUUID(),
      branchId: s.branch,
      branchIds: [s.branch],
      assignments: [assignment],
      permitting: [assignment],
    } as unknown as Access;
    const listed: UnplacedAnswer = {
      key: 'a'.repeat(64),
      sets: [
        {
          subjectId: s.split,
          classIds: [s.classId, otherClass],
          students: [
            { id: s.missing, name: null, classId: s.classId, ranges: [] },
            { id: outside, name: null, classId: otherClass, ranges: [] },
          ],
        },
      ],
    };
    const named = await t.app
      .get(Transactions)
      .run([s.branch], (transaction) =>
        withStudentNames(transaction, access, '2026-10-12', listed),
      );
    expect(named?.key).toBe(listed.key);
    expect(named?.sets[0]?.students).toEqual([
      { id: s.missing, name: await nameOf(s.missing), classId: s.classId, ranges: [] },
      { id: outside, name: null, classId: otherClass, ranges: [] },
    ]);
    // Without the assignment among those permitting the route, nobody is named.
    const notPermitting = { ...access, permitting: [] } as unknown as Access;
    const none = await t.app
      .get(Transactions)
      .run([s.branch], (transaction) =>
        withStudentNames(transaction, notPermitting, '2026-10-12', listed),
      );
    expect(none?.sets[0]?.students.map((one) => one.name)).toEqual([null, null]);
  });

  // 05, Group sets, and 0171 ("a subject whose groups in a class are all for
  // one sex binds only the students of that sex"); the plan's test of a
  // student of the other sex.
  it('never lists a student to whom no group of the block is open', async () => {
    const s = await scene();
    await t.database.migrator
      .updateTable('groups')
      .set({ sex: 'female' })
      .where('id', '=', s.group)
      .execute();
    const boy = await members.student(s.branch, { sex: 'male' });
    await members.member({
      branch: s.branch,
      classId: s.classId,
      studentId: boy,
      from: '2026-09-01',
    });
    const answer = checkOf(await check(s.branch, s.version));
    const ids = answer.impact?.unplaced?.sets.flatMap((set) => set.students.map((one) => one.id));
    expect(ids).toEqual([s.missing]);
  });

  // Review correction 2 of the plan: a row with a real problem and the warning
  // is refused for the real problem only.
  it('refuses a row for its real problem only, never for its students not placed', async () => {
    const s = await scene();
    await load.status(s.groupTeacher, 'inactive', TOMORROW);
    const answer = checkOf(await check(s.branch, s.version));
    const problems = answer.refusals
      .filter((one) => one.code === 'load_problem')
      .map((one) => [one.loadRowId, one.problem]);
    expect(problems).toEqual([[s.groupRow, 'load_teacher_status']]);
    expect(blockedBy(await publish(s.branch, s.version))).toContainEqual({
      code: 'load_problem',
      path: `loadRows.${s.groupRow}`,
    });
  });

  // Permission review, should-fix 1: another branch's students are neither counted nor named.
  it("lists no student of another branch's classes", async () => {
    const other = await scene();
    const s = await scene();
    const answer = checkOf(await check(s.branch, s.version));
    const ids = answer.impact?.unplaced?.sets.flatMap((set) => set.students.map((one) => one.id));
    expect(ids).toEqual([s.missing]);
    expect(ids).not.toContain(other.missing);
    const otherAnswer = checkOf(await check(other.branch, other.version));
    expect(otherAnswer.impact?.unplaced?.key).not.toBe(answer.impact?.unplaced?.key);
  });

  // Permission review, should-fix 2: the read of the days refuses a class of
  // another branch before it reads a membership.
  it("refuses another branch's class in the read of the days not placed", async () => {
    const other = await scene();
    const s = await scene();
    const rows = (await t.database.migrator
      .selectFrom('teaching_load_rows')
      .selectAll()
      .where('version_id', '=', other.version)
      .execute()) as unknown as StoredLoadRow[];
    const groups = new Map([
      [
        other.group,
        {
          id: other.group,
          subjectId: other.split,
          sex: null,
          classIds: [other.classId],
          grades: [7],
        },
      ],
    ]);
    await expect(
      t.app
        .get(Transactions)
        .run([s.branch], (transaction) =>
          readUnplacedDays(transaction, s.branch, rows, groups, MONDAY, null),
        ),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});
