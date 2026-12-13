import { givenUid } from '../../testing/uids.js';
import {
  BRANCH_HEADER,
  studentDetailSchema,
  studentListSchema,
  studentSearchSchema,
} from '@sodiq/shared';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dayTemplatesKit, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';
import { jpegOf } from '../../testing/photos-kit.js';
import { binary, fileOf } from '../../testing/xlsx-kit.js';
import { MemoryPhotoStore } from './photo-store.js';

const refusedWith = (response: Response, status: number, code: string) => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  expect(errorCode(response)).toBe(code);
};

// All names are invented. Task 3.6a, the owner's answers of 15 October 2026
// on issue #42, L48: "A Teacher sees the students they teach (the members of
// their classes and groups in the teaching load in force), with the Basic
// fields only, and no other student. A Teacher with no classes sees no
// student." Decisions 4, 12, 13 and 14 of pull request #118 with corrections
// 1 and 3 of its review. Publishing comes with task 5.5, so the published
// versions are written as the migrator. The clock of the kit stands on
// Saturday 10 October 2026 in Tashkent.
describe('who sees what: the students a Teacher teaches', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let members: MembersKit;
  /** The Teacher of Mathematics in 7 Oxford and of English in group A of 7 Yale. */
  let teacher: string;
  /** In 7 Oxford. */
  let inClass: string;
  /** In 7 Yale and its English group A. */
  let inGroup: string;
  /** In 7 Yale and its English group B: a classmate of the other group. */
  let classmate: string;
  /** In 7 Yale and group B today, in group A from 19 October. */
  let movingIn: string;
  /** In 7 Harvard. */
  let elsewhere: string;
  /** In 7 Oxford of the planned year only. */
  let nextYear: string;
  let harvard: string;

  const get = (path: string, cookie: string) => t.get(path, t.north, cookie);
  const listed = async (cookie: string) => {
    const response = await get('/api/people/students', cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return studentListSchema.parse(response.body);
  };
  const listedIds = async (cookie: string) =>
    (await listed(cookie)).students.map((row) => row.id).sort();

  /** A signed-in Teacher of the branch with a staff record that teaches `subjects` in grade 7. */
  async function teacherOf(first: string, last: string, subjects: readonly string[]) {
    const browser = await t.kit.completeSession(first, last);
    const person = await load.teacher(t.north, {
      accountId: browser.account.id,
      subjects: subjects.map((subject) => ({ subject, grades: [7] })),
    });
    await t.kit.giveRole(browser.account.id, { role: 'teacher', branchId: t.north });
    return { cookie: browser.cookie, staffId: person.staffId, accountId: browser.account.id };
  }

  beforeAll(async () => {
    t = await dayTemplatesKit({ photoStore: new MemoryPhotoStore() });
    load = new LoadKit(t.database.migrator);
    members = new MembersKit(t.database.migrator, await load.classes.account());
    const year = await load.classes.year(t.north);
    const planned = await load.classes.year(t.north, 'planned', '2027-09-01', '2028-05-31');
    const oxford = await load.classes.schoolClass(t.north, year, { name: 'Oxford' });
    const yale = await load.classes.schoolClass(t.north, year, { name: 'Yale' });
    harvard = await load.classes.schoolClass(t.north, year, { name: 'Harvard' });
    yearId = year;
    oxfordId = oxford;
    yaleId = yale;
    const nextOxford = await load.classes.schoolClass(t.north, planned, { name: 'Oxford' });
    const maths = await load.classes.subject({ grades: [7] });
    const english = await load.classes.subject({ grades: [7] });
    const groupA = await load.classes.group(t.north, year, english, [yale], { name: 'English A' });
    const groupB = await load.classes.group(t.north, year, english, [yale], { name: 'English B' });

    const main = await teacherOf('Dilshod', 'Aminov', [maths, english]);
    teacher = main.cookie;

    /** A student of the class, and of its English groups as given, written together. */
    const student = async (
      classId: string,
      from = '2026-09-01',
      groups: readonly { groupId: string; from: string; ownUntil?: string }[] = [],
    ) => {
      const id = await members.student(t.north);
      await t.database.migrator.transaction().execute(async (transaction) => {
        // A class of the planned year runs to that year's end.
        const ownUntil = from >= '2027-09-01' ? { ownUntil: '2028-06-01' } : {};
        await members.member(
          { branch: t.north, classId, studentId: id, from, ...ownUntil },
          transaction,
        );
        for (const group of groups) {
          await members.groupMember(
            { branch: t.north, subjectId: english, studentId: id, ...group },
            transaction,
          );
        }
      });
      return id;
    };
    inClass = await student(oxford);
    inGroup = await student(yale, '2026-09-01', [{ groupId: groupA, from: '2026-09-01' }]);
    classmate = await student(yale, '2026-09-01', [{ groupId: groupB, from: '2026-09-01' }]);
    movingIn = await student(yale, '2026-09-01', [
      { groupId: groupB, from: '2026-09-01', ownUntil: '2026-10-19' },
      { groupId: groupA, from: '2026-10-19' },
    ]);
    elsewhere = await student(harvard);
    nextYear = await student(nextOxford, '2027-09-01');

    // The versions of the year: an older published one, the one in force
    // (the latest start on or before today), a later published one and a
    // draft. Each gives Mathematics in 7 Oxford to another teacher.
    const older = await teacherOf('Kamol', 'Rasulov', [maths]);
    const later = await teacherOf('Lola', 'Ismoilova', [maths]);
    const drafted = await teacherOf('Hamid', 'Yusupov', [maths]);
    const atNext = await teacherOf('Sevara', 'Qosimova', [maths]);
    // Rows are written into a draft (0055), which is then published.
    const versionOf = (startsOn: string, yearId = year) =>
      load.version(t.north, yearId, { startsOn });
    const row = (version: string, teacherId: string, unit: object, subject = maths) =>
      load.row({
        branch_id: t.north,
        version_id: version,
        subject_id: subject,
        teacher_id: teacherId,
        ...unit,
      });
    const v1 = await versionOf('2026-09-01');
    await row(v1, older.staffId, { class_id: oxford });
    const v2 = await versionOf('2026-10-05');
    await row(v2, main.staffId, { class_id: oxford });
    await row(v2, main.staffId, { group_id: groupA }, english);
    const v3 = await versionOf('2026-10-19');
    await row(v3, later.staffId, { class_id: oxford });
    // A draft that starts after v2 and before today: only its status keeps it
    // out (review of the build).
    const draft = await versionOf('2026-10-06');
    await row(draft, drafted.staffId, { class_id: oxford });
    // The planned year: its published version starts on its first day, and
    // counts already (decision 4 as confirmed by the review).
    // Two published versions start that day: the higher number is in force
    // ("ties by number").
    const atNextTie = await teacherOf('Umida', 'Sobirova', [maths]);
    const next = await versionOf('2027-09-01', planned);
    await row(next, atNext.staffId, { class_id: nextOxford });
    const nextTie = await versionOf('2027-09-01', planned);
    await row(nextTie, atNextTie.staffId, { class_id: nextOxford });
    tieTeacher = atNextTie.cookie;
    // Every row is in; the four versions are published.
    const publish = async () => {
      for (const id of [v1, v2, v3, next, nextTie]) {
        await load.setVersion(id, 'published');
      }
    };
    // A Tutor of 7 Harvard who teaches Mathematics in 7 Princeton.
    const princeton = await load.classes.schoolClass(t.north, year, { name: 'Princeton' });
    taughtByBoth = await student(princeton);
    const both = await teacherOf('Zilola', 'Karimova', [maths]);
    const tutorFrom = new Date('2026-09-01T00:00:00+05:00');
    const tutorRole = await t.kit.giveRole(both.accountId, {
      role: 'tutor',
      branchId: t.north,
      validFrom: tutorFrom,
    });
    await load.classes.tutorRow(t.north, harvard, tutorRole.id, { from: tutorFrom });
    await row(v2, both.staffId, { class_id: princeton });
    // And Mathematics in the own class 7 Harvard: read as its Tutor.
    await row(v2, both.staffId, { class_id: harvard });
    // Task 9.4e, decision 2 of pull request #275: Malika Karimova (invented), Class teacher of
    // 1 London, who also teaches English in 7 Princeton through her Teacher role.
    const london = await load.classes.schoolClass(t.north, year, { grade: 1, name: 'London' });
    inLondon = await members.student(t.north, { grade: 1 });
    await members.member({
      branch: t.north,
      classId: london,
      studentId: inLondon,
      from: '2026-09-01',
    });
    const malika = await teacherOf('Malika', 'Karimova', [english]);
    const classTeacherRole = await t.kit.giveRole(malika.accountId, {
      role: 'class_teacher',
      branchId: t.north,
      validFrom: tutorFrom,
    });
    await load.classes.tutorRow(t.north, london, classTeacherRole.id, { from: tutorFrom });
    await row(v2, malika.staffId, { class_id: princeton }, english);
    classTeacher = malika.cookie;
    // The main Teacher also holds the role in the south, with no load there.
    await t.kit.giveRole(main.accountId, { role: 'teacher', branchId: t.south });
    await publish();
    tutorTeacher = both.cookie;
    await t.database.migrator
      .updateTable('students')
      .set({ diagnostic_score: 55 })
      .where('id', 'in', [elsewhere, taughtByBoth, inLondon])
      .execute();
    olderTeacher = older.cookie;
    laterTeacher = later.cookie;
    draftTeacher = drafted.cookie;
    plannedTeacher = atNext.cookie;
  });

  let olderTeacher: string;
  let yearId: string;
  let oxfordId: string;
  let yaleId: string;
  let tieTeacher: string;
  let tutorTeacher: string;
  let classTeacher: string;
  let inLondon: string;
  let taughtByBoth: string;
  let laterTeacher: string;
  let draftTeacher: string;
  let plannedTeacher: string;

  afterAll(async () => {
    await t.close();
  });

  describe('the list, the record, the photo and Ctrl+K', () => {
    it('lists the taught students only: a taught class, a taught group, a planned move into it', async () => {
      expect(await listedIds(teacher)).toEqual([inClass, inGroup, movingIn].sort());
      const list = await listed(teacher);
      expect(list).toMatchObject({ exportGroups: [], readsFinancial: false, listScope: 'taught' });
    });

    it('reads the published version in force only: not an older, a later or a draft', async () => {
      for (const cookie of [olderTeacher, laterTeacher, draftTeacher]) {
        expect(await listedIds(cookie)).toEqual([]);
      }
    });

    it('reads the published version of the planned year from its first day, the higher number of a tie', async () => {
      expect(await listedIds(tieTeacher)).toEqual([nextYear]);
      expect(await listedIds(plannedTeacher)).toEqual([]);
    });

    it('answers the Basic group, the groups, the status and the start date, field by field', async () => {
      const row = (await listed(teacher)).students.find((one) => one.id === inGroup);
      expect(row).toMatchObject({
        mergedUids: [],
        consentMissing: null,
        status: 'active',
        startsOn: expect.any(String) as string,
        planned: null,
        plannedClass: null,
        tutor: null,
        actingTutor: null,
        opens: true,
      });
      expect(row?.groups.map((group) => group.name)).toEqual(['English A']);
      const response = await get(`/api/people/students/${inGroup}`, teacher);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const read = studentDetailSchema.parse(response.body);
      expect(read).toMatchObject({
        contact: null,
        identity: null,
        identityHidden: false,
        financial: null,
        diagnosticScore: null,
        readsDiagnostic: false,
        consentMissing: null,
        statuses: [],
        mergedUids: [],
        planned: null,
        plannedClass: null,
        tutor: null,
        actingTutor: null,
        mainRoom: null,
        scheduledMoves: [],
        lastClassMove: null,
        lastBranchMove: null,
        branchMove: null,
        status: 'active',
        canEdit: false,
        canArchive: false,
        readsHistory: false,
      });
      expect(read.class?.name).toBe('Yale');
      expect(read.groups.map((group) => group.name)).toEqual(['English A']);
    });

    it('refuses another student on the record, the photo and Ctrl+K', async () => {
      for (const id of [classmate, elsewhere, nextYear]) {
        refusedWith(await get(`/api/people/students/${id}`, teacher), 403, 'permission_denied');
        refusedWith(
          await get(`/api/people/students/${id}/photo`, teacher),
          403,
          'permission_denied',
        );
      }
      // A taught student without a photo: past the scope, 404.
      refusedWith(await get(`/api/people/students/${inClass}/photo`, teacher), 404, 'not_found');
      const search = await get('/api/search/students?q=Rahimova', teacher);
      expect(search.status, JSON.stringify(search.body)).toBe(200);
      expect(
        studentSearchSchema
          .parse(search.body)
          .items.map((item) => item.id)
          .sort(),
      ).toEqual([inClass, inGroup, movingIn].sort());
    });

    it('refuses the History and Relatives tabs, the export, the counter and the show', async () => {
      const before = await t.auditCount();
      for (const path of [
        `/api/people/students/${inClass}/history`,
        `/api/people/students/${inClass}/relatives`,
        '/api/people/students/no-class',
      ]) {
        refusedWith(await get(path, teacher), 403, 'permission_denied');
      }
      refusedWith(
        await t.post(`/api/people/students/${inClass}/identity`, t.north, {}, teacher),
        403,
        'permission_denied',
      );
      refusedWith(
        await t.post(
          '/api/people/students/export',
          t.north,
          { ids: [inClass], columns: ['uid'], selection: 'ticked', search: '', filters: {} },
          teacher,
        ),
        403,
        'permission_denied',
      );
      expect(await t.auditCount()).toBe(before);
    });

    it('reads nobody in a branch where the Teacher has no load, and no student of another branch', async () => {
      const south = await t.get('/api/people/students', t.south, teacher);
      expect(south.status, JSON.stringify(south.body)).toBe(200);
      expect(studentListSchema.parse(south.body).students).toEqual([]);
      refusedWith(
        await t.get(`/api/people/students/${inClass}`, t.south, teacher),
        404,
        'not_found',
      );
    });

    it('lists no student to a Teacher with no load', async () => {
      expect(await listedIds(t.teacher)).toEqual([]);
      refusedWith(
        await get(`/api/people/students/${inClass}`, t.teacher),
        403,
        'permission_denied',
      );
    });
  });

  // Decision 14 of pull request #118: a person who also holds a role that
  // opens the student gets what that role reads; a taught student of another
  // class is read as a Teacher only.
  describe('a Tutor who also teaches', () => {
    it('reads a taught student of another class Basic only, and own class with Contact and the score', async () => {
      const list = await listed(tutorTeacher);
      expect(list.listScope).toBe('own_classes');
      // Task 11.48 (spec change of 3 December 2026, 02 Tutor): own class 7 Harvard and the
      // student taught in 7 Princeton, no other student of the branch (was the whole branch).
      expect(list.students.map((one) => one.id).sort()).toEqual([elsewhere, taughtByBoth].sort());
      // The row of a taught student of another class: Basic only.
      expect(list.students.find((one) => one.id === taughtByBoth)).toMatchObject({
        tutor: null,
        actingTutor: null,
        plannedClass: null,
        planned: null,
        mergedUids: [],
        opens: true,
      });
      const taught = studentDetailSchema.parse(
        (await get(`/api/people/students/${taughtByBoth}`, tutorTeacher)).body,
      );
      expect(taught).toMatchObject({
        contact: null,
        diagnosticScore: null,
        readsDiagnostic: false,
        statuses: [],
        tutor: null,
      });
      const own = studentDetailSchema.parse(
        (await get(`/api/people/students/${elsewhere}`, tutorTeacher)).body,
      );
      // Taught and of the own class: the Tutor's view.
      expect(own.contact).not.toBeNull();
      expect(own.statuses).not.toEqual([]);
      expect(own).toMatchObject({ diagnosticScore: 55, readsDiagnostic: true, identity: null });
    });
  });

  // Task 9.4e, decision 2 of pull request #275 (approved by the owner): the Class teacher reads
  // own class as its Tutor would, and a class she only teaches as a Teacher, never its Contact.
  describe('a Class teacher who also teaches', () => {
    it('reads own class 1 London with Contact and the score, and a taught 7 Princeton student Basic only', async () => {
      const own = studentDetailSchema.parse(
        (await get(`/api/people/students/${inLondon}`, classTeacher).expect(200)).body,
      );
      expect(own.contact).not.toBeNull();
      expect(own).toMatchObject({ diagnosticScore: 55, readsDiagnostic: true, identity: null });
      const taught = studentDetailSchema.parse(
        (await get(`/api/people/students/${taughtByBoth}`, classTeacher).expect(200)).body,
      );
      expect(taught).toMatchObject({
        contact: null,
        diagnosticScore: null,
        readsDiagnostic: false,
      });
      // Neither taught nor of her class: refused.
      const refused = await get(`/api/people/students/${classmate}`, classTeacher);
      expect(refused.status, JSON.stringify(refused.body)).toBe(403);
      // Task 11.48: her list is own class and the students she teaches, nobody else.
      expect(await listedIds(classTeacher)).toEqual([inLondon, taughtByBoth].sort());
      expect((await listed(classTeacher)).listScope).toBe('own_classes');
    });
  });

  /** An export as the Export button sends it, the UIDs of its rows. */
  const exportedUids = async (cookie: string, body: object): Promise<string[]> => {
    const response = await request(t.kit.server)
      .post('/api/people/students/export')
      .set('Cookie', cookie)
      .set(BRANCH_HEADER, t.north)
      .send({ columns: ['uid'], search: '', filters: {}, ...body })
      .buffer(true)
      .parse(binary);
    expect(response.status).toBe(200);
    return (await fileOf(response)).sheet.rows.map((row) => String(row[0])).sort();
  };
  const uidsOf = async (ids: readonly string[]): Promise<string[]> =>
    (
      await t.database.migrator
        .selectFrom('students')
        .select('uid')
        .where('id', 'in', [...ids])
        .execute()
    )
      .map((row) => givenUid(row.uid))
      .sort();

  // Task 11.48, review corrections 2 and 4: a Tutor who also teaches exports own class only,
  // never the students taught; the photo (a Basic field) of a taught student is open.
  describe('a Tutor who also teaches: the export and the photo', () => {
    it('exports own class only, all rows or ticked, never a taught student', async () => {
      expect(
        await exportedUids(tutorTeacher, {
          ids: [inClass, inGroup, classmate, elsewhere, taughtByBoth],
          selection: 'matching',
        }),
      ).toEqual(await uidsOf([elsewhere]));
      expect(
        await exportedUids(tutorTeacher, {
          ids: [elsewhere, taughtByBoth, classmate],
          selection: 'ticked',
        }),
      ).toEqual(await uidsOf([elsewhere]));
    });

    it('opens the photo of own class and of a taught student, refuses any other', async () => {
      const jpeg = jpegOf(600, 800);
      for (const id of [elsewhere, taughtByBoth, classmate]) {
        const stored = await request(t.kit.server)
          .put(`/api/people/students/${id}/photo`)
          .set('Cookie', t.admin)
          .set(BRANCH_HEADER, t.north)
          .set('Content-Type', 'image/jpeg')
          .send(jpeg);
        expect(stored.status, JSON.stringify(stored.body)).toBe(204);
      }
      for (const id of [elsewhere, taughtByBoth]) {
        const photo = await get(`/api/people/students/${id}/photo`, tutorTeacher);
        expect(photo.status).toBe(200);
      }
      refusedWith(
        await get(`/api/people/students/${classmate}/photo`, tutorTeacher),
        403,
        'permission_denied',
      );
    });
  });

  // Task 11.48 (spec change of 3 December 2026; 02 Tutor: "Views the student list of own class
  // or classes (view only; an acting Tutor also the acting class for that period) ... no other
  // student of the branch"; Class teacher: "Own class"). Own classes are the Tutor and acting
  // rows in force at the request (decision 4); the clock stands on 10 October 2026.
  // Task 11.60 (edge/people-roles-accounts L49, L50): the school accommodation is Basic, so a
  // Teacher reads it on a student taught and a Tutor on own class and a student taught, in the
  // list and the record, and the Tutor writes it in the file of own class.
  describe('school accommodation', () => {
    beforeAll(async () => {
      await t.database.migrator
        .updateTable('students')
        .set({ school_accommodation: true })
        .where('id', 'in', [inGroup, elsewhere, taughtByBoth])
        .execute();
    });

    it('answers "yes" to a Teacher on a student taught and to a Tutor on own class and a student taught', async () => {
      for (const [cookie, id] of [
        [teacher, inGroup],
        [tutorTeacher, elsewhere],
        [tutorTeacher, taughtByBoth],
      ] as const) {
        const row = (await listed(cookie)).students.find((one) => one.id === id);
        expect(row?.schoolAccommodation, id).toBe(true);
        const response = await get(`/api/people/students/${id}`, cookie);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        expect(studentDetailSchema.parse(response.body).schoolAccommodation, id).toBe(true);
      }
    });

    it('writes it in the Tutor’s file of own class', async () => {
      const response = await request(t.kit.server)
        .post('/api/people/students/export')
        .set('Cookie', tutorTeacher)
        .set(BRANCH_HEADER, t.north)
        .send({
          columns: ['uid', 'schoolAccommodation'],
          search: '',
          filters: {},
          ids: [elsewhere],
          selection: 'ticked',
        })
        .buffer(true)
        .parse(binary);
      expect(response.status).toBe(200);
      const file = await fileOf(response);
      // The account's language: Uzbek by default (0012).
      expect(file.sheet.rows).toEqual([[...(await uidsOf([elsewhere])), 'Ha']]);
    });
  });

  describe('a Tutor and a Class teacher who teach nothing: own classes only', () => {
    let tutorAlone: string;
    let former: string;
    let actingNow: string;
    let actingEnded: string;
    let actingLater: string;
    let classTeacherAlone: string;
    let inParis: string;
    let inSouth: string;
    const from = new Date('2026-09-01T00:00:00+05:00');

    /** A signed-in account with a staff record and the role, from 1 September. */
    const holder = async (first: string, last: string, role: 'tutor' | 'class_teacher') => {
      const browser = await t.kit.completeSession(first, last);
      await load.teacher(t.north, { accountId: browser.account.id });
      const given = await t.kit.giveRole(browser.account.id, {
        role,
        branchId: t.north,
        validFrom: from,
      });
      return { cookie: browser.cookie, assignmentId: given.id, accountId: browser.account.id };
    };

    beforeAll(async () => {
      const own = await holder('Shoira', 'Nematova', 'tutor');
      await load.classes.tutorRow(t.north, oxfordId, own.assignmentId, { from });
      tutorAlone = own.cookie;
      // The same person is a Tutor in the south too, with no class there: the south list is
      // decided by the scope (own classes there: none), not only by the branch of the request.
      await t.kit.giveRole(own.accountId, { role: 'tutor', branchId: t.south, validFrom: from });
      // 7 Yale: a Tutor whose row ended on 5 October, then acting Tutors before, now and later.
      const ended = await holder('Bekzod', 'Hakimov', 'tutor');
      await load.classes.tutorRow(t.north, yaleId, ended.assignmentId, {
        from,
        until: new Date('2026-10-05T00:00:00+05:00'),
      });
      former = ended.cookie;
      const acting = async (first: string, last: string, start: string, until: string) => {
        const one = await holder(first, last, 'tutor');
        await load.classes.tutorRow(t.north, yaleId, one.assignmentId, {
          kind: 'acting',
          from: new Date(`${start}T00:00:00+05:00`),
          until: new Date(`${until}T00:00:00+05:00`),
        });
        return one.cookie;
      };
      actingEnded = await acting('Dildora', 'Qahhorova', '2026-09-01', '2026-10-05');
      actingNow = await acting('Javlon', 'Murodov', '2026-10-05', '2026-12-31');
      actingLater = await acting('Kumush', 'Olimova', '2027-01-04', '2027-02-01');
      // A Class teacher of 1 Paris who teaches nothing.
      const paris = await load.classes.schoolClass(t.north, yearId, { grade: 1, name: 'Paris' });
      inParis = await members.student(t.north, { grade: 1 });
      await members.member({
        branch: t.north,
        classId: paris,
        studentId: inParis,
        from: '2026-09-01',
      });
      const teacherOfParis = await holder('Mohira', 'Azizova', 'class_teacher');
      await load.classes.tutorRow(t.north, paris, teacherOfParis.assignmentId, { from });
      classTeacherAlone = teacherOfParis.cookie;
      inSouth = await members.student(t.south);
    });

    it('lists own class only: no other class of the branch, no other branch, nothing for an ended row', async () => {
      const list = await listed(tutorAlone);
      expect(list.listScope).toBe('own_classes');
      expect(list.students.map((one) => one.id)).toEqual([inClass]);
      expect(list.students[0]?.opens).toBe(true);
      const south = await t.get('/api/people/students', t.south, tutorAlone);
      expect(south.status, JSON.stringify(south.body)).toBe(200);
      expect(studentListSchema.parse(south.body).students.map((one) => one.id)).not.toContain(
        inSouth,
      );
      expect(studentListSchema.parse(south.body).students).toEqual([]);
      // The row ended on 5 October: 7 Yale is not own any more.
      expect(await listedIds(former)).toEqual([]);
    });

    it('lists the acting class only while acting', async () => {
      expect(await listedIds(actingNow)).toEqual([inGroup, classmate, movingIn].sort());
      expect(await listedIds(actingEnded)).toEqual([]);
      expect(await listedIds(actingLater)).toEqual([]);
    });

    it('lists a Class teacher own class only', async () => {
      const list = await listed(classTeacherAlone);
      expect(list.listScope).toBe('own_classes');
      expect(list.students.map((one) => one.id)).toEqual([inParis]);
    });

    it('refuses the counter of the branch and the photo of another class', async () => {
      for (const cookie of [tutorAlone, classTeacherAlone]) {
        refusedWith(await get('/api/people/students/no-class', cookie), 403, 'permission_denied');
      }
      refusedWith(await get(`/api/people/students/${inClass}/photo`, tutorAlone), 404, 'not_found');
      refusedWith(
        await get(`/api/people/students/${classmate}/photo`, tutorAlone),
        403,
        'permission_denied',
      );
    });

    it('exports own class only, all rows or ticked', async () => {
      expect(
        await exportedUids(tutorAlone, {
          ids: [inClass, inGroup, classmate, elsewhere, taughtByBoth],
          selection: 'matching',
        }),
      ).toEqual(await uidsOf([inClass]));
      expect(
        await exportedUids(tutorAlone, {
          ids: [inClass, classmate, elsewhere],
          selection: 'ticked',
        }),
      ).toEqual(await uidsOf([inClass]));
    });

    // Decision 8 (rights add up, edge/people-roles-accounts): a Tutor who is also a Head Teacher
    // lists the branch through the Head Teacher row, reads its counter and any photo.
    it('lists the branch to a Tutor who is also a Head Teacher', async () => {
      const both = await holder('Akmal', 'Yoqubov', 'tutor');
      await t.kit.giveRole(both.accountId, {
        role: 'head_teacher',
        branchId: t.north,
        validFrom: from,
      });
      const list = await listed(both.cookie);
      expect(list.listScope).toBe('branch');
      expect(list.students.map((one) => one.id)).toEqual(
        expect.arrayContaining([inClass, classmate, elsewhere, inParis]),
      );
      expect((await get('/api/people/students/no-class', both.cookie)).status).toBe(200);
      expect((await get(`/api/people/students/${classmate}/photo`, both.cookie)).status).toBe(200);
    });
  });
});
