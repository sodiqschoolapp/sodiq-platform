import { randomUUID } from 'node:crypto';
import {
  BRANCH_HEADER,
  REQUEST_KEY_HEADER,
  tutorContactsSchema,
  type TutorContacts,
} from '@sodiq/shared';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { publishOf, publishedScene } from '../../testing/published-scene.js';

/** Monday 26 October 2026, noon in Tashkent: the Mondays 12, 19 and 26 October have lessons. */
const MONDAY = '2026-10-26T12:00:00+05:00';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ?? `status ${response.status}`;

const ok = (response: Response, status = 200): unknown => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return response.body;
};

const PERSON_KEYS = ['firstName', 'lastName', 'phone'];
const CLASS_KEYS = ['acting', 'classId', 'grade', 'name', 'person', 'role'];

/** Every allowed answer holds the schema's keys and nothing else of the staff record (Done when). */
function checked(body: unknown): TutorContacts {
  expect(Object.keys(body as object)).toEqual(['classes']);
  for (const one of (body as { classes: object[] }).classes) {
    expect(Object.keys(one).sort()).toEqual(CLASS_KEYS);
    const person = (one as { person: object | null }).person;
    if (person !== null) expect(Object.keys(person).sort()).toEqual(PERSON_KEYS);
  }
  return tutorContactsSchema.parse(body);
}

// All names and phones are invented. Task 11.47 (owner, 3 December 2026, approved in chat): the
// name and phone of the Tutor of the class (the Class teacher in grades 0–4, an acting one while
// acting) for the teachers of the class, the classes they teach on the year's day or substitute
// in today; the readers of staff records read every class of the branch.
describe('the Tutor and their phone for the teachers of the class', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let names = 0;
  let phones = 0;

  type Browser = { cookie: string; account: { id: string } };

  const account = async (): Promise<Browser> => {
    names += 1;
    return t.kit.completeSession('Sardor', `Rahimov${'a'.repeat(names % 7)}`);
  };

  const give = (
    browser: Browser,
    held: Omit<Parameters<DayTemplatesKit['kit']['giveRole']>[1], 'validFrom'>,
  ) =>
    t.kit.giveRole(browser.account.id, {
      ...held,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });

  /** The route as `cookie` in `branch` with the clock at `moment`. */
  const sessionsAt = (moment: string) =>
    t.database.migrator
      .updateTable('sessions')
      .set({ created_at: new Date(moment), last_used_at: new Date(moment) })
      .execute();

  async function read(
    cookie: string,
    branch: string,
    query: string,
    moment = MONDAY,
  ): Promise<Response> {
    t.clock.set(moment);
    try {
      // Every session of the test, the admin's included, was last used at that moment.
      await sessionsAt(moment);
      return await request(t.kit.server)
        .get(`/api/classes/tutor-contacts?${query}`)
        .set('Cookie', cookie)
        .set(BRANCH_HEADER, branch);
    } finally {
      t.clock.set(START);
      await sessionsAt(START);
    }
  }

  const readAs = (browser: Browser, branch: string, query: string, moment = MONDAY) =>
    read(browser.cookie, branch, query, moment);

  /** A Tutor (or Class teacher) of the class with a staff record, an account and a phone. */
  async function tutor(
    branch: string,
    classId: string,
    input: {
      first: string;
      last: string;
      phone?: string | null;
      kind?: 'tutor' | 'acting';
      from?: Date;
      until?: Date | null;
    },
  ) {
    const person = await load.teacher(branch);
    phones += 1;
    const phone = input.phone === null ? null : `+99890${String(phones).padStart(7, '0')}`;
    await t.database.migrator
      .updateTable('staff')
      .set({
        first_name: input.first,
        last_name: input.last,
        phone,
      })
      .where('id', '=', person.staffId)
      .execute();
    await load.tutorOf(branch, classId, person.accountId, {
      ...(input.kind === undefined ? {} : { kind: input.kind }),
      ...(input.from === undefined ? {} : { from: input.from }),
      ...(input.until === undefined ? {} : { until: input.until }),
    });
    return { ...person, phone };
  }

  const lessonOf = async (classId: string, date: string, subject?: string) =>
    (
      await t.database.migrator
        .selectFrom('lessons')
        .select(['id', 'teacher_id'])
        .where('class_id', '=', classId)
        .where('lesson_date', '=', date)
        .$if(subject !== undefined, (query) => query.where('subject_id', '=', subject ?? ''))
        .executeTakeFirstOrThrow()
    ).id;

  const journalOf = async (classId: string, subject: string) =>
    (
      await t.database.migrator
        .selectFrom('journals')
        .select('id')
        .where('class_id', '=', classId)
        .where('subject_id', '=', subject)
        .executeTakeFirstOrThrow()
    ).id;

  /**
   * The published scene of 5.8b with the teacher of 7th grade's first class signed in (a
   * Teacher of the branch unless `role` says otherwise), the first class's Tutor Aziza Karimova
   * and the other class's Tutor Malika Tursunova.
   */
  async function scene(
    options: {
      role?: 'teacher' | 'tutor' | 'class_teacher' | null;
      secondSubject?: boolean;
      grade?: number;
      startTime?: string;
      startsOn?: string;
      owner?: Browser;
      spare?: Browser;
    } = {},
  ) {
    const owner = options.owner ?? (await account());
    const spare = options.spare ?? (await account());
    const s = await publishedScene(t, load, {
      accounts: { teacher: owner.account.id, spare: spare.account.id },
      ...(options.secondSubject === true ? { secondSubject: true } : {}),
      ...(options.grade === undefined ? {} : { grade: options.grade }),
      ...(options.startTime === undefined ? {} : { startTime: options.startTime }),
      ...(options.startsOn === undefined ? {} : { startsOn: options.startsOn }),
    });
    if (options.role !== null)
      await give(owner, { role: options.role ?? 'teacher', branchId: s.branch });
    await give(spare, { role: 'teacher', branchId: s.branch });
    const own = await tutor(s.branch, s.classId, { first: 'Aziza', last: 'Karimova' });
    const other = await tutor(s.branch, s.otherClass, {
      first: 'Malika',
      last: 'Tursunova',
    });
    return {
      ...s,
      owner,
      spare,
      own,
      other,
      journal: await journalOf(s.classId, s.subject),
      otherJournal: await journalOf(s.otherClass, s.subject),
      lesson: await lessonOf(s.classId, '2026-10-26'),
      earlier: await lessonOf(s.classId, '2026-10-12'),
      otherLesson: await lessonOf(s.otherClass, '2026-10-26', s.subject),
    };
  }

  const only = (body: TutorContacts) => {
    expect(body.classes).toHaveLength(1);
    const [first] = body.classes;
    if (first === undefined) throw new Error('One class.');
    return first;
  };

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
  });

  afterAll(async () => {
    await t.close();
  });

  it('1. gives the teacher of the class its Tutor and phone, by the journal and by a lesson, and nothing else', async () => {
    const x = await scene({ secondSubject: true });
    for (const query of [`journalId=${x.journal}`, `lessonId=${x.lesson}`]) {
      const line = only(checked(ok(await readAs(x.owner, x.branch, query))));
      expect(line).toEqual({
        classId: x.classId,
        grade: 7,
        name: expect.any(String) as string,
        role: 'tutor',
        acting: false,
        person: { firstName: 'Aziza', lastName: 'Karimova', phone: x.own.phone },
      });
    }
    // The teacher teaches the other class a second subject: another teacher's maths lesson of
    // that class gives its Tutor too.
    const line = only(checked(ok(await readAs(x.owner, x.branch, `lessonId=${x.otherLesson}`))));
    expect(line.classId).toBe(x.otherClass);
    expect(line.person).toEqual({
      firstName: 'Malika',
      lastName: 'Tursunova',
      phone: x.other.phone,
    });
  });

  it('2. refuses a class the teacher does not teach, and answers 404 for another branch and an unknown id', async () => {
    const x = await scene();
    for (const query of [`journalId=${x.otherJournal}`, `lessonId=${x.otherLesson}`]) {
      const refused = await readAs(x.owner, x.branch, query);
      expect(refused.status).toBe(403);
      expect(codeOf(refused)).toBe('tutor_contacts_scope');
    }
    const elsewhere = await scene();
    for (const query of [
      `journalId=${elsewhere.journal}`,
      `lessonId=${elsewhere.lesson}`,
      'journalId=0199a000-0000-7000-8000-000000000099',
      'lessonId=0199a000-0000-7000-8000-000000000099',
    ]) {
      const missing = await readAs(x.owner, x.branch, query);
      expect(missing.status, query).toBe(404);
      expect(codeOf(missing)).toBe('not_found');
      // The Super Admin too: the request's branch decides, never every branch.
      const missingAdmin = await read(t.admin, x.branch, query);
      expect(missingAdmin.status, query).toBe(404);
      expect(codeOf(missingAdmin)).toBe('not_found');
    }
  });

  it('3. refuses a class taught before a change of the teaching load, its earlier lesson included', async () => {
    const x = await scene();
    // A version from 19 October gives the first class's maths to the spare teacher.
    const created = ok(
      await t.post('/api/timetable/versions', x.branch, {
        academicYearId: x.year,
        startsOn: '2026-10-19',
        copyFrom: x.version,
      }),
      201,
    );
    const draft = (created as { id: string }).id;
    await t.database.migrator
      .updateTable('teaching_load_rows')
      .set({ teacher_id: x.spareTeacher.staffId })
      .where('version_id', '=', draft)
      .where('class_id', '=', x.classId)
      .execute();
    ok(await t.post(`/api/timetable/versions/${draft}/templates/confirm`, x.branch));
    await load.freeEditLock(draft);
    ok(await publishOf(t)(x.branch, draft, '2026-10-19'));
    for (const query of [
      `journalId=${x.journal}`,
      `lessonId=${x.earlier}`,
      `lessonId=${x.lesson}`,
    ]) {
      const refused = await readAs(x.owner, x.branch, query);
      expect(refused.status, query).toBe(403);
      expect(codeOf(refused)).toBe('tutor_contacts_scope');
    }
    expect(
      only(checked(ok(await readAs(x.spare, x.branch, `journalId=${x.journal}`)))),
    ).toMatchObject({
      person: { firstName: 'Aziza' },
    });
  });

  it('4. lists each class of a group with its own Tutor', async () => {
    const x = await scene();
    const group = await load.classes.group(x.branch, x.year, x.subject, [x.classId, x.otherClass]);
    // The first class's own lesson at that time is cancelled, so the group's can claim the class;
    // the other class's lesson of 26 October becomes the group's, substituted by the spare teacher.
    ok(
      await request(t.kit.server)
        .post(`/api/timetable/lessons/${x.lesson}/cancel`)
        .set('Cookie', t.admin)
        .set(BRANCH_HEADER, x.branch)
        .set(REQUEST_KEY_HEADER, randomUUID())
        .send({ reason: 'Trip' }),
    );
    await t.database.migrator
      .updateTable('lessons')
      .set({ class_id: null, group_id: group, teacher_id: x.spareTeacher.staffId })
      .where('id', '=', x.otherLesson)
      .execute();
    const read1 = checked(ok(await read(t.admin, x.branch, `lessonId=${x.otherLesson}`)));
    expect(read1.classes.map((one) => [one.classId, one.person?.lastName]).sort()).toEqual(
      [
        [x.classId, 'Karimova'],
        [x.otherClass, 'Tursunova'],
      ].sort(),
    );
    const body = checked(ok(await readAs(x.spare, x.branch, `lessonId=${x.otherLesson}`)));
    expect(body.classes.map((one) => one.person?.lastName).sort()).toEqual([
      'Karimova',
      'Tursunova',
    ]);
  });

  it('5. lists each class of a group journal for the owner of the group journal; a teacher of one of its classes reads that class alone', async () => {
    const x = await scene();
    // A group subject the spare teacher teaches to a group of both classes, in a version from 19
    // October, Monday in the third slot.
    const groupSubject = await load.classes.subject({
      grades: [7],
      journalType: 'attendance_only',
    });
    await load.profile(x.spareTeacher.staffId, [{ subject: groupSubject, grades: [7] }]);
    const group = await load.classes.group(x.branch, x.year, groupSubject, [
      x.classId,
      x.otherClass,
    ]);
    const draft = (
      ok(
        await t.post('/api/timetable/versions', x.branch, {
          academicYearId: x.year,
          startsOn: '2026-10-19',
          copyFrom: x.version,
        }),
        201,
      ) as { id: string }
    ).id;
    const row = await load.row({
      branch_id: x.branch,
      version_id: draft,
      class_id: null,
      group_id: group,
      subject_id: groupSubject,
      teacher_id: x.spareTeacher.staffId,
      lessons_per_week: 1,
    });
    ok(
      await t.post(`/api/timetable/versions/${draft}/pattern`, x.branch, {
        loadRowId: row,
        weekday: 1,
        slotPosition: 3,
      }),
      201,
    );
    ok(await t.post(`/api/timetable/versions/${draft}/templates/confirm`, x.branch));
    await load.freeEditLock(draft);
    ok(await publishOf(t)(x.branch, draft, '2026-10-19'));
    const groupJournal = (
      await t.database.migrator
        .selectFrom('journals')
        .select('id')
        .where('group_id', '=', group)
        .executeTakeFirstOrThrow()
    ).id;
    const whole = checked(ok(await readAs(x.spare, x.branch, `journalId=${groupJournal}`)));
    expect(whole.classes.map((one) => [one.classId, one.person?.lastName]).sort()).toEqual(
      [
        [x.classId, 'Karimova'],
        [x.otherClass, 'Tursunova'],
      ].sort(),
    );
    // The teacher of the first class's maths owns no part of the group journal: the first class
    // alone, the class they teach.
    const part = checked(ok(await readAs(x.owner, x.branch, `journalId=${groupJournal}`)));
    expect(part.classes.map((one) => [one.classId, one.person?.lastName])).toEqual([
      [x.classId, 'Karimova'],
    ]);
  });

  it('6. gives a substitute the class of the substitution on its date only, and nothing once the lesson is cancelled', async () => {
    const x = await scene();
    // The substitution through its own route (5.7b-1).
    const substituted = await request(t.kit.server)
      .post(`/api/timetable/lessons/${x.lesson}/substitute`)
      .set('Cookie', t.admin)
      .set(BRANCH_HEADER, x.branch)
      .set(REQUEST_KEY_HEADER, randomUUID())
      .send({
        teacherId: x.spareTeacher.staffId,
        reason: 'The teacher is ill',
        confirm: true,
      });
    expect([200, 201], JSON.stringify(substituted.body)).toContain(substituted.status);
    for (const query of [`lessonId=${x.lesson}`, `journalId=${x.journal}`]) {
      expect(only(checked(ok(await readAs(x.spare, x.branch, query)))).person?.lastName).toBe(
        'Karimova',
      );
      for (const moment of ['2026-10-25T12:00:00+05:00', '2026-10-27T12:00:00+05:00']) {
        const refused = await readAs(x.spare, x.branch, query, moment);
        expect(refused.status, `${query} ${moment}`).toBe(403);
        expect(codeOf(refused)).toBe('tutor_contacts_scope');
      }
    }
    // The substituted lesson cancelled: on its date the substitute teaches the class nothing.
    ok(
      await request(t.kit.server)
        .post(`/api/timetable/lessons/${x.lesson}/cancel`)
        .set('Cookie', t.admin)
        .set(BRANCH_HEADER, x.branch)
        .set(REQUEST_KEY_HEADER, randomUUID())
        .send({ reason: 'Trip' }),
    );
    const cancelled = await readAs(x.spare, x.branch, `journalId=${x.journal}`);
    expect(cancelled.status).toBe(403);
    expect(codeOf(cancelled)).toBe('tutor_contacts_scope');
  });

  it("7. shows an acting Tutor in place of the Tutor while acting, and the Tutor of the lesson's date for a lesson", async () => {
    const x = await scene();
    await tutor(x.branch, x.classId, {
      first: 'Nodira',
      last: 'Saidova',
      kind: 'acting',
      from: new Date('2026-10-20T00:00:00+05:00'),
      until: new Date('2026-10-30T00:00:00+05:00'),
    });
    const now = only(checked(ok(await readAs(x.owner, x.branch, `journalId=${x.journal}`))));
    expect(now).toMatchObject({ acting: true, person: { lastName: 'Saidova' } });
    expect(
      only(checked(ok(await readAs(x.owner, x.branch, `lessonId=${x.lesson}`)))),
    ).toMatchObject({ acting: true, person: { lastName: 'Saidova' } });
    // The lesson of 12 October, before the acting period: the Tutor then.
    expect(
      only(checked(ok(await readAs(x.owner, x.branch, `lessonId=${x.earlier}`)))),
    ).toMatchObject({ acting: false, person: { lastName: 'Karimova' } });
    // After the acting end: the Tutor again.
    expect(
      only(
        checked(
          ok(
            await readAs(x.owner, x.branch, `journalId=${x.journal}`, '2026-11-02T12:00:00+05:00'),
          ),
        ),
      ),
    ).toMatchObject({ acting: false, person: { lastName: 'Karimova' } });
  });

  it('8. names the Class teacher in grades 0–4, no Tutor, and a Tutor with no phone', async () => {
    const x = await scene({ grade: 3 });
    expect(
      only(checked(ok(await readAs(x.owner, x.branch, `journalId=${x.journal}`)))),
    ).toMatchObject({
      grade: 3,
      role: 'class_teacher',
      person: { lastName: 'Karimova' },
    });
    const y = await scene();
    await t.database.migrator
      .deleteFrom('class_tutors')
      .where('class_id', '=', y.classId)
      .execute();
    expect(
      only(checked(ok(await readAs(y.owner, y.branch, `journalId=${y.journal}`)))),
    ).toMatchObject({
      role: 'tutor',
      person: null,
    });
    await t.database.migrator
      .updateTable('staff')
      .set({ phone: null })
      .where('id', '=', y.other.staffId)
      .execute();
    expect(
      only(checked(ok(await read(t.admin, y.branch, `journalId=${y.otherJournal}`)))),
    ).toMatchObject({
      person: { firstName: 'Malika', lastName: 'Tursunova', phone: null },
    });
  });

  it('9. reads every class for the readers of staff records, for the person whatever role is chosen, and refuses the others', async () => {
    const x = await scene();
    for (const role of ['principal', 'academic_vice_principal'] as const) {
      const reader = await account();
      await give(reader, { role, branchId: x.branch });
      expect(
        only(checked(ok(await readAs(reader, x.branch, `journalId=${x.otherJournal}`)))).classId,
      ).toBe(x.otherClass);
    }
    expect(
      only(checked(ok(await read(t.admin, x.branch, `lessonId=${x.otherLesson}`)))).classId,
    ).toBe(x.otherClass);
    // A Tutor of a third class, who teaches nothing: let in by the guard, refused by the route;
    // their own class gives them nothing here.
    const third = await load.classes.schoolClass(x.branch, x.year, { grade: 7 });
    const tutorOfThird = await account();
    await load.teacher(x.branch, { accountId: tutorOfThird.account.id });
    await load.tutorOf(x.branch, third, tutorOfThird.account.id);
    for (const query of [`journalId=${x.journal}`, `lessonId=${x.lesson}`]) {
      const refusedTutor = await readAs(tutorOfThird, x.branch, query);
      expect(refusedTutor.status, query).toBe(403);
      expect(codeOf(refusedTutor)).toBe('tutor_contacts_scope');
    }
    for (const role of ['head_tutor', 'spiritual_vice_principal'] as const) {
      const reader = await account();
      await give(reader, { role, branchId: x.branch });
      const refused = await readAs(reader, x.branch, `journalId=${x.journal}`);
      expect(refused.status, role).toBe(403);
      expect(codeOf(refused)).toBe('permission_denied');
    }
    // A Head Teacher and a Senior Head Teacher of the subject who teach nothing: let in by the
    // guard, refused by the route; their subjects give nothing.
    for (const role of ['head_teacher', 'senior_head_teacher'] as const) {
      const head = await account();
      await give(head, {
        role,
        ...(role === 'head_teacher' ? { branchId: x.branch } : {}),
        subjectIds: [x.subject],
      });
      const refused = await readAs(head, x.branch, `journalId=${x.journal}`);
      expect(refused.status, role).toBe(403);
      expect(codeOf(refused)).toBe('tutor_contacts_scope');
    }
    // The Class teacher of a class of grade 3, who teaches nothing: refused the same way.
    const small = await load.classes.schoolClass(x.branch, x.year, { grade: 3 });
    const classTeacher = await account();
    await load.teacher(x.branch, { accountId: classTeacher.account.id });
    await load.tutorOf(x.branch, small, classTeacher.account.id);
    const refusedClassTeacher = await readAs(classTeacher, x.branch, `lessonId=${x.lesson}`);
    expect(refusedClassTeacher.status).toBe(403);
    expect(codeOf(refusedClassTeacher)).toBe('tutor_contacts_scope');
  });

  it('10. gives a Tutor, a Class teacher, a Head Teacher or a Senior Head Teacher with no Teacher role who teaches the class, and a Class teacher who also teaches, the Tutor', async () => {
    for (const role of ['head_teacher', 'senior_head_teacher', 'class_teacher'] as const) {
      const alone = await scene({ role: null });
      await give(alone.owner, {
        role,
        ...(role === 'senior_head_teacher' ? {} : { branchId: alone.branch }),
        ...(role === 'class_teacher' ? {} : { subjectIds: [alone.subject] }),
      });
      expect(
        only(checked(ok(await readAs(alone.owner, alone.branch, `lessonId=${alone.lesson}`))))
          .person?.lastName,
        role,
      ).toBe('Karimova');
    }
    const tutorOnly = await scene({ role: 'tutor' });
    expect(
      only(
        checked(
          ok(await readAs(tutorOnly.owner, tutorOnly.branch, `journalId=${tutorOnly.journal}`)),
        ),
      ).person?.lastName,
    ).toBe('Karimova');
    const both = await scene();
    // The teacher is also the Class teacher of a class of grade 3 in the branch.
    const small = await load.classes.schoolClass(both.branch, both.year, { grade: 3 });
    await load.tutorOf(both.branch, small, both.owner.account.id);
    expect(
      only(checked(ok(await readAs(both.owner, both.branch, `lessonId=${both.lesson}`)))).person
        ?.lastName,
    ).toBe('Karimova');
  });

  it('11. reads the classes taught in each branch with that branch, never across', async () => {
    const x = await scene();
    // The same teacher takes the lessons of the first class of a second branch, in the afternoon
    // there: the lessons carry the teacher's one staff record, linked to that branch.
    const y = await scene({ startTime: '13:00' });
    await t.database.migrator
      .insertInto('staff_branches')
      .values({ staff_id: x.teacher.staffId, branch_id: y.branch, is_main: false })
      .execute();
    await t.database.migrator
      .updateTable('lessons')
      .set({ teacher_id: x.teacher.staffId })
      .where('class_id', '=', y.classId)
      .where('subject_id', '=', y.subject)
      .execute();
    await give(x.owner, { role: 'teacher', branchId: y.branch });
    expect(
      only(checked(ok(await readAs(x.owner, y.branch, `journalId=${y.journal}`)))).classId,
    ).toBe(y.classId);
    expect((await readAs(x.owner, x.branch, `journalId=${y.journal}`)).status).toBe(404);
    expect((await readAs(x.owner, y.branch, `journalId=${x.journal}`)).status).toBe(404);
  });

  it('12. reads the class of a journal before the year begins, on its first day (the load in force)', async () => {
    // The year (and its first quarter) begins on Monday 12 October with its first version; it
    // is Saturday 10 October, before the year: the year's first day decides.
    const before = '2026-10-10T12:00:00+05:00';
    const x = await scene();
    await t.database.migrator
      .updateTable('quarters')
      .set({ start_date: '2026-10-12' })
      .where('academic_year_id', '=', x.year)
      .where('number', '=', 1)
      .execute();
    await t.database.migrator
      .updateTable('academic_years')
      .set({ start_date: '2026-10-12' })
      .where('id', '=', x.year)
      .execute();
    expect(
      only(checked(ok(await readAs(x.owner, x.branch, `journalId=${x.journal}`, before)))).person
        ?.lastName,
    ).toBe('Karimova');
    const refused = await readAs(x.owner, x.branch, `journalId=${x.otherJournal}`, before);
    expect(refused.status).toBe(403);
  });

  it('13. refuses neither id, both ids, a bad id and an unknown field', async () => {
    const x = await scene();
    for (const query of [
      '',
      `journalId=${x.journal}&lessonId=${x.lesson}`,
      'journalId=nope',
      `journalId=${x.journal}&classId=${x.classId}`,
    ]) {
      const refused = await readAs(x.owner, x.branch, query);
      expect(refused.status, query).toBe(400);
      expect(codeOf(refused)).toBe('validation_failed');
    }
  });
});
