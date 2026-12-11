import { REQUEST_KEY_HEADER, absenceReasonSchema, studentAbsencesSchema } from '@sodiq/shared';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import { publishedScene } from '../../testing/published-scene.js';
import {
  OWN_CLASS_CASES,
  endTestSuperAdmins,
  gradeOf,
  ownRoleOf,
} from '../../testing/own-class-cases.js';

/** Tuesday 27 October 2026, noon in Tashkent: the Mondays 12, 19 and 26 October are held. */
const MOMENT = '2026-10-27T12:00:00+05:00';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ?? `status ${response.status}`;

// All names are invented. Task 6.3, pull request #211: the reasons of a student's absence
// and the Student absences page (docs/spec/edge-cases/journal.md, "A Tutor records why a
// student was absent", "Mark 0 ... is typed for a student who was present earlier that
// day"; decisions 6 to 9 and 13).
describe('the reasons of absence', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let names = 0;

  const account = async () => {
    names += 1;
    return t.kit.completeSession('Nodira', `Karimova${'a'.repeat(names % 7)}`);
  };

  type Held = Parameters<DayTemplatesKit['kit']['giveRole']>[1];
  type Browser = { cookie: string; account: { id: string } };
  interface Calls {
    get: (path: string) => Promise<Response>;
    put: (path: string, body: object) => Promise<Response>;
    post: (path: string, body?: object) => Promise<Response>;
  }

  async function as<T>(
    branch: string,
    browser: Browser,
    roles: readonly Omit<Held, 'validFrom'>[],
    work: (calls: Calls) => Promise<T>,
  ): Promise<T> {
    for (const held of roles) {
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
      return await work({
        get: (path) => t.get(path, branch, browser.cookie),
        put: (path, body) => t.put(path, branch, body, browser.cookie),
        post: (path, body) =>
          t.post(path, branch, body ?? {}, browser.cookie).set(REQUEST_KEY_HEADER, randomUUID()),
      });
    } finally {
      t.clock.set(START);
    }
  }

  const student = async (branch: string, classId: string, last: string): Promise<string> => {
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const id = await members.student(branch, {
      startsOn: '2026-09-01',
      grade: await gradeOf(t.database.migrator, classId),
    });
    await t.database.migrator
      .updateTable('students')
      .set({ first_name: 'Olim', last_name: last })
      .where('id', '=', id)
      .execute();
    await members.member({ branch, classId, studentId: id, from: '2026-09-01' });
    return id;
  };

  /** The Tutor of the class: an account with the Tutor role and a Tutor row from 1 September. */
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

  async function scene(grade = 7) {
    const owner = await account();
    const s = await publishedScene(t, load, {
      graded: true,
      accounts: { teacher: owner.account.id },
      grade,
    });
    const lessons = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('lesson_date', '<=', '2026-10-31')
        .orderBy('starts_at')
        .execute()
    ).map((row) => row.id);
    return {
      ...s,
      owner,
      lessons,
      ahmedov: await student(s.branch, s.classId, 'Ahmedov'),
      boboyev: await student(s.branch, s.classId, 'Boboyev'),
      other: await student(s.branch, s.otherClass, 'Sobirov'),
    };
  }

  const reasonsOf = (branch: string) =>
    t.database.migrator
      .selectFrom('student_absence_reasons')
      .selectAll()
      .where('branch_id', '=', branch)
      .orderBy('id')
      .execute();

  const reasonEntries = () => t.entries('absence_reason.set');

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

  it('lets the class Tutor set, change and clear a reason, with the old and new value in the audit log', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    await as(s.branch, tutor, [], async ({ put }) => {
      const path = `/api/journal/student-absences/${s.ahmedov}/2026-10-19`;
      const set = await put(path, { category: 'illness', note: 'Fever' });
      expect(set.status, JSON.stringify(set.body)).toBe(200);
      expect(absenceReasonSchema.parse(set.body)).toMatchObject({
        studentId: s.ahmedov,
        date: '2026-10-19',
        category: 'illness',
        note: 'Fever',
        changedBy: { accountId: tutor.account.id },
      });
      await put(path, { category: 'family', note: 'Stayed at home' });
      const cleared = absenceReasonSchema.parse(
        (await put(path, { category: null, note: '' })).body,
      );
      expect(cleared.category).toBeNull();
    });
    const entries = (await reasonEntries()).filter((one) => one.record_id === s.ahmedov);
    expect(entries.map((one) => [one.old_value, one.new_value])).toEqual([
      [null, { date: '2026-10-19', category: 'illness', note: 'Fever' }],
      [
        { date: '2026-10-19', category: 'illness', note: 'Fever' },
        { date: '2026-10-19', category: 'family', note: 'Stayed at home' },
      ],
      [
        { date: '2026-10-19', category: 'family', note: 'Stayed at home' },
        { date: '2026-10-19', category: null, note: '' },
      ],
    ]);
    // The row stays, cleared (archive, do not delete).
    expect((await reasonsOf(s.branch)).map((row) => row.category)).toEqual([null]);
  });

  // Task 11.59 (`edge/journal`; owner, 10 December 2026): the category "other", and a text
  // whatever the category.
  it('takes the category other, and refuses a set reason with no text, writing nothing', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    await as(s.branch, tutor, [], async ({ put }) => {
      const path = `/api/journal/student-absences/${s.ahmedov}/2026-10-19`;
      const before = await reasonEntries();
      for (const category of ['other', 'illness']) {
        for (const note of ['', '   ']) {
          const refused = await put(path, { category, note });
          expect([refused.status, codeOf(refused)], `${category} '${note}'`).toEqual([
            400,
            'validation_failed',
          ]);
        }
      }
      expect(await reasonsOf(s.branch)).toEqual([]);
      expect(await reasonEntries()).toEqual(before);
      const set = await put(path, { category: 'other', note: 'A sports competition' });
      expect(set.status, JSON.stringify(set.body)).toBe(200);
      expect(absenceReasonSchema.parse(set.body)).toMatchObject({
        category: 'other',
        note: 'A sports competition',
      });
    });
  });

  it.each(OWN_CLASS_CASES)(
    'lets the Academic Vice Principal and the Super Admin write any class, and refuses a %s of another class and every other role',
    async (_who, grade) => {
      const s = await scene(grade);
      const otherTutor = await tutorOf(s.branch, s.otherClass);
      const path = `/api/journal/student-absences/${s.ahmedov}/2026-10-12`;
      const before = await reasonsOf(s.branch);
      const entriesBefore = (await reasonEntries()).length;
      await as(s.branch, otherTutor, [], async ({ put }) => {
        const refused = await put(path, { category: 'unknown', note: 'Stayed at home' });
        expect(refused.status).toBe(403);
        expect(codeOf(refused)).toBe('absence_scope');
      });
      for (const role of [
        'principal',
        'head_tutor',
        'spiritual_vice_principal',
        'teacher',
      ] as const) {
        const browser = await account();
        await as(s.branch, browser, [{ role, branchId: s.branch }], async ({ put }) => {
          expect(
            (await put(path, { category: 'unknown', note: 'Stayed at home' })).status,
            role,
          ).toBe(403);
        });
      }
      expect(await reasonsOf(s.branch)).toEqual(before);
      expect(await reasonEntries()).toHaveLength(entriesBefore);
      const vice = await account();
      await as(
        s.branch,
        vice,
        [{ role: 'academic_vice_principal', branchId: s.branch }],
        async ({ put }) => {
          expect((await put(path, { category: 'school_permitted', note: 'Olympiad' })).status).toBe(
            200,
          );
        },
      );
      const admin = await account();
      await as(s.branch, admin, [{ role: 'super_admin' }], async ({ put }) => {
        expect(
          (
            await put(`/api/journal/student-absences/${s.other}/2026-10-12`, {
              category: 'unexcused',
              note: 'Stayed at home',
            })
          ).status,
        ).toBe(200);
      });
    },
  );

  it('refuses a date with no class membership, another branch’s student and an unknown one', async () => {
    const s = await scene();
    const elsewhere = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    const before = [await reasonsOf(s.branch), await reasonsOf(elsewhere.branch)];
    const entriesBefore = (await reasonEntries()).length;
    await as(s.branch, tutor, [], async ({ put }) => {
      const early = await put(`/api/journal/student-absences/${s.ahmedov}/2026-08-20`, {
        category: 'illness',
        note: 'Stayed at home',
      });
      expect(early.status).toBe(409);
      expect(codeOf(early)).toBe('absence_not_member');
      for (const id of [elsewhere.ahmedov, randomUUID()]) {
        const missing = await put(`/api/journal/student-absences/${id}/2026-10-12`, {
          category: 'illness',
          note: 'Stayed at home',
        });
        expect(missing.status).toBe(404);
      }
      expect(
        (
          await put(`/api/journal/student-absences/${s.ahmedov}/2026-10-12`, {
            category: null,
            note: 'x',
          })
        ).status,
      ).toBe(400);
    });
    expect([await reasonsOf(s.branch), await reasonsOf(elsewhere.branch)]).toEqual(before);
    expect(await reasonEntries()).toHaveLength(entriesBefore);
  });

  it.each(OWN_CLASS_CASES)(
    'lists the days with a 0 or 3 or a reason, marks a 0 after being at school, and limits a %s to own classes',
    async (_who, grade) => {
      const s = await scene(grade);
      const tutor = await tutorOf(s.branch, s.classId);
      const [first, second] = s.lessons;
      await as(s.branch, s.owner, [{ role: 'teacher', branchId: s.branch }], async ({ post }) => {
        expect(
          (
            await post(`/api/journal/lessons/${first ?? ''}/attendance`, {
              saves: [
                { studentId: s.ahmedov, mark: 0, version: null },
                { studentId: s.boboyev, mark: 1, version: null },
              ],
            })
          ).status,
        ).toBe(200);
        await post(`/api/journal/lessons/${second ?? ''}/attendance`, {
          saves: [{ studentId: s.ahmedov, mark: 1, version: null }],
        });
      });
      await as(s.branch, tutor, [], async ({ get, put }) => {
        await put(`/api/journal/student-absences/${s.boboyev}/2026-10-21`, {
          category: 'family',
          note: 'Wedding',
        });
        const answer = await get(
          `/api/journal/student-absences?classId=${s.classId}&from=2026-10-01&to=2026-10-31`,
        );
        expect(answer.status, JSON.stringify(answer.body)).toBe(200);
        const list = studentAbsencesSchema.parse(answer.body);
        expect(list.classes.map((one) => one.id)).toEqual([s.classId]);
        expect(
          list.days.map((day) => [
            day.student.id,
            day.date,
            day.lessons.length,
            day.reason?.category ?? null,
          ]),
        ).toEqual([
          [s.boboyev, '2026-10-21', 0, 'family'],
          [s.ahmedov, '2026-10-12', 1, null],
        ]);
        expect(list.days.every((day) => day.canEdit)).toBe(true);
        // A cleared reason leaves the list (decision 8; spec review of the code, must-fix 7).
        await put(`/api/journal/student-absences/${s.boboyev}/2026-10-21`, {
          category: null,
          note: '',
        });
        const cleared = studentAbsencesSchema.parse(
          (
            await get(
              `/api/journal/student-absences?classId=${s.classId}&from=2026-10-01&to=2026-10-31`,
            )
          ).body,
        );
        expect(cleared.days.map((day) => day.student.id)).toEqual([s.ahmedov]);
        await put(`/api/journal/student-absences/${s.boboyev}/2026-10-21`, {
          category: 'family',
          note: 'Wedding',
        });
        const refused = await get(`/api/journal/student-absences?classId=${s.otherClass}`);
        expect(refused.status).toBe(403);
        expect(codeOf(refused)).toBe('absence_scope');
        // At most 31 days.
        expect(
          (
            await get(
              `/api/journal/student-absences?classId=${s.classId}&from=2026-10-01&to=2026-11-01`,
            )
          ).status,
        ).toBe(400);
      });
      // The Head Tutor reads every class, writes none.
      const headTutor = await account();
      await as(
        s.branch,
        headTutor,
        [{ role: 'head_tutor', branchId: s.branch }],
        async ({ get }) => {
          const list = studentAbsencesSchema.parse(
            (
              await get(
                `/api/journal/student-absences?classId=${s.classId}&from=2026-10-01&to=2026-10-31`,
              )
            ).body,
          );
          expect(list.classes.map((one) => one.id).sort()).toEqual(
            [s.classId, s.otherClass].sort(),
          );
          expect(list.days.every((day) => !day.canEdit)).toBe(true);
        },
      );
      // The other readers (permission review of the code, should-fix 5): the Principal and the
      // Vice Principal for Spiritual and Moral Education read and write nothing, the Super Admin both.
      for (const [role, edits] of [
        ['principal', false],
        ['spiritual_vice_principal', false],
        ['super_admin', true],
      ] as const) {
        const browser = await account();
        await as(
          s.branch,
          browser,
          [role === 'super_admin' ? { role } : { role, branchId: s.branch }],
          async ({ get }) => {
            const answer = await get(
              `/api/journal/student-absences?classId=${s.classId}&from=2026-10-01&to=2026-10-31`,
            );
            expect(answer.status, role).toBe(200);
            const list = studentAbsencesSchema.parse(answer.body);
            expect(list.days).toHaveLength(2);
            expect(list.days.every((day) => day.canEdit === edits)).toBe(true);
          },
        );
      }
      for (const role of ['teacher', 'head_teacher', 'senior_head_teacher'] as const) {
        const browser = await account();
        await as(
          s.branch,
          browser,
          [
            role === 'senior_head_teacher'
              ? { role, subjectIds: [s.subject] }
              : {
                  role,
                  branchId: s.branch,
                  ...(role === 'head_teacher' ? { subjectIds: [s.subject] } : {}),
                },
          ],
          async ({ get }) => {
            expect((await get('/api/journal/student-absences')).status, role).toBe(403);
          },
        );
      }
      const elsewhere = await scene();
      await as(s.branch, headTutor, [], async ({ get }) => {
        for (const classId of [elsewhere.classId, randomUUID()]) {
          expect((await get(`/api/journal/student-absences?classId=${classId}`)).status).toBe(404);
        }
      });
    },
  );

  it('marks the day of a 0 typed after a 1 earlier that day (decision 9)', async () => {
    const owner = await account();
    const s = await publishedScene(t, load, {
      graded: true,
      double: true,
      accounts: { teacher: owner.account.id },
    });
    const [early, late] = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('class_id', '=', s.classId)
        .where('lesson_date', '=', '2026-10-12')
        .orderBy('starts_at')
        .execute()
    ).map((row) => row.id);
    const ahmedov = await student(s.branch, s.classId, 'Ahmedov');
    await as(s.branch, owner, [{ role: 'teacher', branchId: s.branch }], async ({ post }) => {
      await post(`/api/journal/lessons/${early ?? ''}/attendance`, {
        saves: [{ studentId: ahmedov, mark: 2, version: null }],
      });
      await post(`/api/journal/lessons/${late ?? ''}/attendance`, {
        saves: [{ studentId: ahmedov, mark: 0, version: null }],
      });
    });
    const vice = await account();
    await as(
      s.branch,
      vice,
      [{ role: 'academic_vice_principal', branchId: s.branch }],
      async ({ get }) => {
        const list = studentAbsencesSchema.parse(
          (
            await get(
              `/api/journal/student-absences?classId=${s.classId}&from=2026-10-12&to=2026-10-12`,
            )
          ).body,
        );
        expect(list.days).toHaveLength(1);
        expect(list.days[0]).toMatchObject({
          date: '2026-10-12',
          presentEarlier: true,
          canEdit: true,
        });
        expect(list.days[0]?.lessons.map((one) => one.mark)).toEqual([0]);
      },
    );
  });

  // Found on the test site (5 November 2026, the break between quarters): a week with class
  // members and no mark answered 500.
  it('lists a week with members and no mark, for the Academic Vice Principal', async () => {
    const s = await scene();
    const vice = await account();
    await as(
      s.branch,
      vice,
      [{ role: 'academic_vice_principal', branchId: s.branch }],
      async ({ get }) => {
        for (const path of [
          '/api/journal/student-absences',
          `/api/journal/student-absences?classId=${s.classId}&from=2026-11-02&to=2026-11-05`,
        ]) {
          const answer = await get(path);
          expect(answer.status, JSON.stringify(answer.body)).toBe(200);
          expect(studentAbsencesSchema.parse(answer.body).days).toEqual([]);
        }
      },
    );
  });
  // Task 11.52 (`07`, Class attendance, Sabablar): a quarter in place of the dates.
  describe('a quarter (task 11.52)', () => {
    const quartersOf = (branch: string) =>
      t.database.migrator
        .selectFrom('quarters')
        .select(['id', 'number'])
        .where('branch_id', '=', branch)
        .where('start_date', 'is not', null)
        .orderBy('number')
        .execute();

    /** A 0 of Ahmedov on the class's first lesson (12 October) and a reason of Sobirov (13 October). */
    async function absences(s: Awaited<ReturnType<typeof scene>>) {
      const [first] = s.lessons;
      await as(s.branch, s.owner, [{ role: 'teacher', branchId: s.branch }], async ({ post }) => {
        const saved = await post(`/api/journal/lessons/${first ?? ''}/attendance`, {
          saves: [{ studentId: s.ahmedov, mark: 0, version: null }],
        });
        expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      });
      const admin = await account();
      await as(s.branch, admin, [{ role: 'super_admin' }], async ({ put }) => {
        const set = await put(`/api/journal/student-absences/${s.other}/2026-10-13`, {
          category: 'illness',
          note: 'Stayed at home',
        });
        expect(set.status, JSON.stringify(set.body)).toBe(200);
      });
    }

    it('reads the quarter of today from its first day to today, past the 31 days, and names the quarters', async () => {
      const s = await scene();
      await absences(s);
      const quarters = await quartersOf(s.branch);
      const vice = await account();
      await as(
        s.branch,
        vice,
        [{ role: 'academic_vice_principal', branchId: s.branch }],
        async ({ get }) => {
          const answer = await get('/api/journal/student-absences?quarter=current');
          expect(answer.status, JSON.stringify(answer.body)).toBe(200);
          const list = studentAbsencesSchema.parse(answer.body);
          expect([list.quarterId, list.from, list.to, list.today]).toEqual([
            quarters[0]?.id,
            '2026-09-01',
            '2026-10-27',
            '2026-10-27',
          ]);
          expect(list.quarters.map((one) => [one.id, one.number])).toEqual(
            quarters.map((one) => [one.id, one.number]),
          );
          expect(list.days.map((day) => [day.student.id, day.date])).toEqual([
            [s.other, '2026-10-13'],
            [s.ahmedov, '2026-10-12'],
          ]);
          // Dates answer no quarter.
          const dated = studentAbsencesSchema.parse(
            (await get('/api/journal/student-absences?from=2026-10-12&to=2026-10-13')).body,
          );
          expect(dated.quarterId).toBeNull();
        },
      );
    });

    it('reads a quarter by id, a later one as nothing yet; another branch’s and an unknown one are 404', async () => {
      const s = await scene();
      const elsewhere = await scene();
      await absences(s);
      const [first, second] = await quartersOf(s.branch);
      const [foreign] = await quartersOf(elsewhere.branch);
      const vice = await account();
      await as(
        s.branch,
        vice,
        [{ role: 'academic_vice_principal', branchId: s.branch }],
        async ({ get }) => {
          const past = studentAbsencesSchema.parse(
            (await get(`/api/journal/student-absences?quarter=${first?.id ?? ''}`)).body,
          );
          expect(past.days).toHaveLength(2);
          const later = studentAbsencesSchema.parse(
            (await get(`/api/journal/student-absences?quarter=${second?.id ?? ''}`)).body,
          );
          expect([later.quarterId, later.days]).toEqual([second?.id, []]);
          for (const id of [foreign?.id ?? '', randomUUID()]) {
            const refused = await get(`/api/journal/student-absences?quarter=${id}`);
            expect([refused.status, codeOf(refused)]).toEqual([404, 'not_found']);
          }
          const both = await get(
            `/api/journal/student-absences?quarter=current&from=2026-10-12&to=2026-10-13`,
          );
          expect(both.status).toBe(400);
        },
      );
    });

    it('gives a Tutor the quarter of own classes only', async () => {
      const s = await scene();
      await absences(s);
      const tutor = await tutorOf(s.branch, s.classId);
      await as(s.branch, tutor, [], async ({ get }) => {
        const list = studentAbsencesSchema.parse(
          (await get('/api/journal/student-absences?quarter=current')).body,
        );
        expect(list.days.map((day) => [day.student.id, day.class.id])).toEqual([
          [s.ahmedov, s.classId],
        ]);
      });
    });
  });

  // Task 11.49 (owner, 4 December 2026): All classes. No `classId` reads every class the
  // reader may read, in one list with each day's class; nobody reads a class they could not.
  describe('All classes (task 11.49)', () => {
    const ALL = '/api/journal/student-absences?from=2026-10-01&to=2026-10-31';

    /**
     * The cases of several own classes: a Tutor only, as a Class teacher holds one class
     * (`class_tutors_one_class`, 0152); the Class teacher's All classes is the one-class case.
     */
    const SEVERAL_CLASSES_CASES = OWN_CLASS_CASES.filter(([who]) => who === 'Tutor');

    /**
     * A 0 of Ahmedov on the class's first lesson; a reason in the other class; a 0 and a reason in
     * another branch (code review, should-fix 6: the marks read never lists another branch's 0).
     */
    async function marked(
      s: Awaited<ReturnType<typeof scene>>,
      elsewhere: Awaited<ReturnType<typeof scene>>,
    ) {
      const [first] = s.lessons;
      await as(s.branch, s.owner, [{ role: 'teacher', branchId: s.branch }], async ({ post }) => {
        const saved = await post(`/api/journal/lessons/${first ?? ''}/attendance`, {
          saves: [{ studentId: s.ahmedov, mark: 0, version: null }],
        });
        expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      });
      const [elsewhereFirst] = elsewhere.lessons;
      await as(
        elsewhere.branch,
        elsewhere.owner,
        [{ role: 'teacher', branchId: elsewhere.branch }],
        async ({ post }) => {
          const saved = await post(`/api/journal/lessons/${elsewhereFirst ?? ''}/attendance`, {
            saves: [{ studentId: elsewhere.ahmedov, mark: 0, version: null }],
          });
          expect(saved.status, JSON.stringify(saved.body)).toBe(200);
        },
      );
      const admin = await account();
      for (const [branch, studentId] of [
        [s.branch, s.other],
        [elsewhere.branch, elsewhere.ahmedov],
      ] as const) {
        await as(
          branch,
          admin,
          branch === s.branch ? [{ role: 'super_admin' }] : [],
          async ({ put }) => {
            const set = await put(`/api/journal/student-absences/${studentId}/2026-10-13`, {
              category: 'illness',
              note: 'Stayed at home',
            });
            expect(set.status, JSON.stringify(set.body)).toBe(200);
          },
        );
      }
    }

    const rowsOf = (body: unknown) =>
      studentAbsencesSchema
        .parse(body)
        .days.map((day) => [day.student.id, day.class.id, day.date, day.canEdit]);

    it.each([
      ['super_admin', true],
      ['principal', false],
      ['academic_vice_principal', true],
      ['spiritual_vice_principal', false],
      ['head_tutor', false],
    ] as const)(
      'gives a %s every class of the branch in one list, by the same rights',
      async (role, edits) => {
        const s = await scene();
        const elsewhere = await scene();
        await marked(s, elsewhere);
        const reader = await account();
        await as(
          s.branch,
          reader,
          [role === 'super_admin' ? { role } : { role, branchId: s.branch }],
          async ({ get }) => {
            const answer = await get(ALL);
            expect(answer.status, JSON.stringify(answer.body)).toBe(200);
            const list = studentAbsencesSchema.parse(answer.body);
            expect(list.classId).toBeNull();
            expect(list.classes.map((one) => one.id).sort()).toEqual(
              [s.classId, s.otherClass].sort(),
            );
            // Newest date first; another branch's class is left out.
            expect(rowsOf(answer.body)).toEqual([
              [s.other, s.otherClass, '2026-10-13', edits],
              [s.ahmedov, s.classId, '2026-10-12', edits],
            ]);
          },
        );
      },
    );

    it('gives a whole reader All classes over the dates chosen, an earlier year and a field of one class included', async () => {
      // A branch of its own: a closed year with a class, then the current year with one class.
      const branch = await t.newBranch();
      const earlier = await load.classes.year(branch, 'current', '2025-09-01', '2026-05-31');
      const oldClass = await load.classes.schoolClass(branch, earlier, { grade: 6 });
      const members = new MembersKit(t.database.migrator, await load.classes.account());
      const pupil = await members.student(branch, { startsOn: '2025-09-01', grade: 6 });
      await members.member({
        branch,
        classId: oldClass,
        studentId: pupil,
        from: '2025-09-01',
        until: '2026-06-01',
        ownUntil: '2026-06-01',
      });
      await load.classes.setYear(earlier, 'closed');
      const current = await load.classes.year(branch);
      const newClass = await load.classes.schoolClass(branch, current, { grade: 7 });
      const vice = await account();
      await as(
        branch,
        vice,
        [{ role: 'academic_vice_principal', branchId: branch }],
        async ({ get, put }) => {
          const set = await put(`/api/journal/student-absences/${pupil}/2026-03-10`, {
            category: 'family',
            note: 'Stayed at home',
          });
          expect(set.status, JSON.stringify(set.body)).toBe(200);
          const answer = await get('/api/journal/student-absences?from=2026-03-01&to=2026-03-31');
          expect(answer.status, JSON.stringify(answer.body)).toBe(200);
          const list = studentAbsencesSchema.parse(answer.body);
          // The field keeps the year of today, one class here; a whole reader still gets All
          // classes (plan review, correction 1), and the list reads the dates chosen.
          expect(list.classes.map((one) => one.id)).toEqual([newClass]);
          expect(list.classId).toBeNull();
          expect(rowsOf(answer.body)).toEqual([[pupil, oldClass, '2026-03-10', true]]);
        },
      );
    });

    it.each(SEVERAL_CLASSES_CASES)(
      'gives a %s of two classes both, and never another class, another branch, an ended row or an archived class',
      async (_who, grade) => {
        const s = await scene(grade);
        const elsewhere = await scene();
        await marked(s, elsewhere);
        const tutor = await tutorOf(s.branch, s.classId);
        const held = await t.database.migrator
          .selectFrom('class_tutors')
          .select('assignment_id')
          .where('class_id', '=', s.classId)
          .executeTakeFirstOrThrow();
        // A second own class, with a reason in the range.
        const second = await load.classes.schoolClass(s.branch, s.year, { grade });
        await load.classes.tutorRow(s.branch, second, held.assignment_id);
        const secondPupil = await student(s.branch, second, 'Valiyev');
        // A class tutored until 5 October: members in force over the dates, and a reason in them;
        // only the row's end keeps it out (plan review, correction 2).
        const former = await load.classes.schoolClass(s.branch, s.year, { grade });
        await load.classes.tutorRow(s.branch, former, held.assignment_id, {
          until: new Date('2026-10-05T00:00:00+05:00'),
        });
        const formerPupil = await student(s.branch, former, 'Qodirov');
        // An own class archived after its reason: left out of the field and of the list alike
        // (permission review of the code, should-fix 2).
        const archived = await load.classes.schoolClass(s.branch, s.year, { grade });
        await load.classes.tutorRow(s.branch, archived, held.assignment_id);
        // Its member left on 16 October, so the class can be archived (`classes_has_members`).
        const members = new MembersKit(t.database.migrator, await load.classes.account());
        const archivedPupil = await members.student(s.branch, { startsOn: '2026-09-01', grade });
        await members.member({
          branch: s.branch,
          classId: archived,
          studentId: archivedPupil,
          from: '2026-09-01',
          until: '2026-10-16',
          ownUntil: '2026-10-16',
        });
        const admin = await account();
        await as(s.branch, admin, [{ role: 'super_admin' }], async ({ put }) => {
          for (const pupil of [secondPupil, formerPupil, archivedPupil]) {
            const set = await put(`/api/journal/student-absences/${pupil}/2026-10-14`, {
              category: 'unknown',
              note: 'Stayed at home',
            });
            expect(set.status, JSON.stringify(set.body)).toBe(200);
          }
        });
        await t.database.migrator
          .updateTable('classes')
          .set({ archived_at: new Date('2026-10-20T00:00:00+05:00') })
          .where('id', '=', archived)
          .execute();
        await as(s.branch, tutor, [], async ({ get }) => {
          const answer = await get(ALL);
          expect(answer.status, JSON.stringify(answer.body)).toBe(200);
          const list = studentAbsencesSchema.parse(answer.body);
          expect(list.classId).toBeNull();
          expect(list.classes.map((one) => one.id).sort()).toEqual([s.classId, second].sort());
          expect(rowsOf(answer.body)).toEqual([
            [secondPupil, second, '2026-10-14', true],
            [s.ahmedov, s.classId, '2026-10-12', true],
          ]);
          // A misspelled field is refused, never dropped (`strictObject`).
          expect((await get(`${ALL}&classid=${s.otherClass}`)).status).toBe(400);
          // 31 days at most under All classes too.
          expect(
            (await get('/api/journal/student-absences?from=2026-10-01&to=2026-11-01')).status,
          ).toBe(400);
          const refused = await get(`/api/journal/student-absences?classId=${former}`);
          expect(refused.status).toBe(403);
          expect(codeOf(refused)).toBe('absence_scope');
        });
      },
    );

    it.each(OWN_CLASS_CASES)(
      'gives a %s of one class that class, as before',
      async (_who, grade) => {
        const s = await scene(grade);
        const elsewhere = await scene();
        await marked(s, elsewhere);
        const tutor = await tutorOf(s.branch, s.classId);
        await as(s.branch, tutor, [], async ({ get }) => {
          const answer = await get(ALL);
          const list = studentAbsencesSchema.parse(answer.body);
          expect(list.classId).toBe(s.classId);
          expect(rowsOf(answer.body)).toEqual([[s.ahmedov, s.classId, '2026-10-12', true]]);
        });
      },
    );

    it.each(SEVERAL_CLASSES_CASES)(
      'puts each day under the class of that date, and leaves out a day in a class the %s does not tutor',
      async (_who, grade) => {
        const s = await scene(grade);
        const tutor = await tutorOf(s.branch, s.classId);
        const held = await t.database.migrator
          .selectFrom('class_tutors')
          .select('assignment_id')
          .where('class_id', '=', s.classId)
          .executeTakeFirstOrThrow();
        const second = await load.classes.schoolClass(s.branch, s.year, { grade: s.grade });
        await load.classes.tutorRow(s.branch, second, held.assignment_id);
        const members = new MembersKit(t.database.migrator, await load.classes.account());
        /** A student of `from` until 15 October, of `to` from that day. */
        const moved = async (last: string, from: string, to: string) => {
          const id = await members.student(s.branch, { startsOn: '2026-09-01', grade: s.grade });
          await t.database.migrator
            .updateTable('students')
            .set({ first_name: 'Olim', last_name: last })
            .where('id', '=', id)
            .execute();
          await members.member({
            branch: s.branch,
            classId: from,
            studentId: id,
            from: '2026-09-01',
            until: '2026-10-15',
            ownUntil: '2026-10-15',
          });
          await members.member({
            branch: s.branch,
            classId: to,
            studentId: id,
            from: '2026-10-15',
          });
          return id;
        };
        // Ahmedova moves into the second own class, Boboyeva into the other class (not tutored).
        const ahmedova = await moved('Ahmedova', s.classId, second);
        const boboyeva = await moved('Boboyeva', s.classId, s.otherClass);
        const admin = await account();
        await as(s.branch, admin, [{ role: 'super_admin' }], async ({ put }) => {
          for (const pupil of [ahmedova, boboyeva]) {
            for (const date of ['2026-10-14', '2026-10-16']) {
              const set = await put(`/api/journal/student-absences/${pupil}/${date}`, {
                category: 'family',
                note: 'Stayed at home',
              });
              expect(set.status, JSON.stringify(set.body)).toBe(200);
            }
          }
        });
        await as(s.branch, tutor, [], async ({ get }) => {
          // Boboyeva's day in the other class, and the reason set on it, are left out.
          expect(rowsOf((await get(ALL)).body)).toEqual([
            [ahmedova, second, '2026-10-16', true],
            [ahmedova, s.classId, '2026-10-14', true],
            [boboyeva, s.classId, '2026-10-14', true],
          ]);
        });
        await as(s.branch, tutor, [{ role: 'head_tutor', branchId: s.branch }], async ({ get }) => {
          // Also Head Tutor: every class read, own classes' days written only.
          const rows = rowsOf((await get(ALL)).body);
          expect(rows).toHaveLength(4);
          expect(rows.slice(2)).toEqual([
            [ahmedova, s.classId, '2026-10-14', true],
            [boboyeva, s.classId, '2026-10-14', true],
          ]);
          expect(rows.slice(0, 2)).toEqual(
            expect.arrayContaining([
              [ahmedova, second, '2026-10-16', true],
              [boboyeva, s.otherClass, '2026-10-16', false],
            ]),
          );
        });
      },
    );
  });
});
