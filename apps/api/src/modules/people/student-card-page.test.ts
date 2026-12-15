import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { CARD_KEY_ALPHABET, studentCardSchema, type StudentCard } from '@sodiq/shared';
import { sql } from 'kysely';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { RequestMetrics } from '../../monitoring/request-metrics.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { CellsKit } from '../../testing/cells-kit.js';
import { createTestApp } from '../../testing/create-test-app.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { pngOf } from '../../testing/photos-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';
import { MemoryPhotoStore, studentPhotoKey } from './photo-store.js';
import { CARD_FREE_MISSES } from './student-card-throttle.service.js';
import { newCardKey } from './student-cards.js';

/** Thursday 15 October 2026, 10:00 in Tashkent. */
const NOW = '2026-10-15T10:00:00+05:00';
const TODAY = '2026-10-15';
const TOMORROW = '2026-10-16';

/** The fields `04`, Student cards, names, and the moment it was read; nothing else. */
const CARD_FIELDS = [
  'branch',
  'className',
  'exemptions',
  'firstName',
  'grade',
  'hasPhoto',
  'lastName',
  'next',
  'now',
  'readAt',
  'uid',
];

/** The fields of a lesson on the card (`04`: the subject, the room, the soat and its times); no teacher. */
const LESSON_FIELDS = ['end', 'room', 'soat', 'start', 'subject'];

// The student card page without sign-in (task 11.64, pull request #482): docs/spec/04-people.md,
// Student cards; `02`, the routes without sign-in; edge/people-roles-accounts (a lost card);
// edge/students-classes-groups (a student with a card link leaves, graduates or comes back).
// All names are invented.
describe('the student card page', () => {
  let database: TestDatabase;
  let cells: CellsKit;
  let app: INestApplication;
  let server: Server;
  const clock = new FixedClock(NOW);
  const store = new MemoryPhotoStore();
  let north: string;
  let south: string;
  let northYear: string;
  let southYear: string;
  let account: string;
  let physics: string;
  let chemistry: string;

  const open = (key: string) => request(server).get(`/api/student-cards/${key}`);
  const photo = (key: string) => request(server).get(`/api/student-cards/${key}/photo`);

  const card = async (key: string): Promise<StudentCard> => {
    const response = await open(key);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return studentCardSchema.parse(response.body);
  };

  /** A refusal of the card: one status, one code, one shape for every kind of miss. */
  const notValid = async (key: string) => {
    const response = await open(key);
    expect(response.status, JSON.stringify(response.body)).toBe(404);
    expect(errorCode(response)).toBe('card_not_valid');
    return Object.keys(response.body as object).sort();
  };

  /** The class 7 Oxford of each branch, made once. */
  const oxford = new Map<string, string>();

  /** A student of 7 Oxford, from 1 September. */
  async function pupil(branch = north, year = northYear) {
    const classId =
      oxford.get(branch) ??
      (await cells.lessons.load.classes.schoolClass(branch, year, { grade: 7, name: 'Oxford' }));
    oxford.set(branch, classId);
    const [student] = await cells.lessons.pupils(branch, classId, 1);
    return { classId, student: student ?? '' };
  }

  /** A live link of the student, as the make route writes one. */
  async function linkOf(student: string, branch = north): Promise<{ id: string; key: string }> {
    const key = newCardKey();
    const row = await database.migrator
      .insertInto('student_card_links')
      .values({
        branch_id: branch,
        student_id: student,
        card_key: key,
        made_at: new Date(NOW),
        made_by: account,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { id: row.id, key };
  }

  const end = (id: string, cause: 'switched_off' | 'replaced', replacedBy?: string) =>
    database.migrator
      .updateTable('student_card_links')
      .set({
        ended_at: new Date(NOW),
        ended_by: account,
        end_cause: cause,
        replaced_by: replacedBy ?? null,
      })
      .where('id', '=', id)
      .execute();

  /** The student's statuses replaced by these rows (as a leaving, a graduation or a restore write them). */
  async function statuses(
    student: string,
    rows: { status: 'active' | 'inactive' | 'graduated'; from: string; until?: string }[],
    branch = north,
  ) {
    await database.migrator.transaction().execute(async (transaction) => {
      await transaction.deleteFrom('student_statuses').where('student_id', '=', student).execute();
      // A student out of the school holds no class row then (`class_memberships_active`).
      if (rows.some((row) => row.status !== 'active')) {
        await transaction
          .deleteFrom('class_memberships')
          .where('student_id', '=', student)
          .execute();
      }
      for (const [index, row] of rows.entries()) {
        await transaction
          .insertInto('student_statuses')
          .values({
            student_id: student,
            branch_id: branch,
            status: row.status,
            valid_from: row.from,
            valid_until: row.until ?? null,
            ...(row.status === 'graduated'
              ? { cause: 'graduation' }
              : row.status === 'inactive'
                ? { reason: 'Moved to another city', cause: 'leaving' }
                : index === 0
                  ? { cause: 'start' }
                  : { reason: 'Came back to the school', cause: 'restore' }),
          })
          .execute();
      }
    });
  }

  /** An exemption written as the service writes one, with its audit entry. */
  async function exemption(
    student: string,
    input: {
      kind?: 'temporary' | 'full';
      from: string;
      until: string;
      times?: readonly [string, string];
      subjects?: readonly string[];
      voided?: boolean;
    },
  ): Promise<string> {
    return new Transactions(database.app, clock).run([north], async (transaction: Transaction) => {
      const row = await transaction
        .insertInto('exemptions')
        .values({
          branch_id: north,
          student_id: student,
          year_id: northYear,
          batch_id: '019a0000-0000-7000-8000-000000000011',
          kind: input.kind ?? 'temporary',
          all_subjects: input.subjects === undefined,
          start_date: input.from,
          end_date: input.until,
          start_time: input.times?.[0] ?? null,
          end_time: input.times?.[1] ?? null,
          category: 'illness',
          detail: 'A certificate from the clinic, never shown on the card',
          granted_by: account,
          granted_at: new Date(0),
          version: 0,
          changed_at: new Date(0),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      for (const subject of input.subjects ?? []) {
        await transaction
          .insertInto('exemption_subjects')
          .values({ branch_id: north, exemption_id: row.id, subject_id: subject })
          .execute();
      }
      if (input.voided === true) {
        await transaction
          .updateTable('exemptions')
          .set({
            voided_at: new Date(NOW),
            voided_by: account,
            void_cause: 'error',
            void_reason: 'Entered for the wrong student',
          })
          .where('id', '=', row.id)
          .execute();
      }
      await transaction
        .insertInto('audit_log')
        .values({ occurred_at: new Date(NOW), branch_id: north, action: 'test.card_exemption' })
        .execute();
      return row.id;
    });
  }

  /** A dated lesson of the class today, moved to the clock times given (Tashkent). */
  let lessonCount = 0;
  /**
   * The day a lesson is made on before it moves to today: 12 lessons a day from 20 October, so
   * the kit's times (12 a day, task 11.65) never meet on one day.
   */
  const nextLessonDay = () => {
    const day = 20 + (Math.floor(lessonCount / 12) % 12);
    lessonCount += 1;
    return `2026-10-${String(day)}`;
  };
  async function lessonAt(
    classId: string,
    start: string,
    finish: string,
    options: { keepTeacher?: boolean; date?: string } = {},
  ): Promise<string> {
    // Made on a day of its own, then moved to today: the kit's own time would meet the others.
    const lesson = await cells.lesson(north, northYear, classId, nextLessonDay());
    await moveToToday(lesson, start, finish, options);
    return lesson;
  }

  /** A group's dated lesson today at the clock times given (Tashkent). */
  async function groupLessonAt(groupId: string, start: string, finish: string): Promise<string> {
    const lesson = await cells.groupLesson(north, northYear, groupId, nextLessonDay());
    await moveToToday(lesson, start, finish);
    return lesson;
  }

  /** Moves a dated lesson and its block to today at the clock times given (Tashkent). */
  async function moveToToday(
    lesson: string,
    start: string,
    finish: string,
    options: { keepTeacher?: boolean; date?: string } = {},
  ) {
    const date = options.date ?? TODAY;
    // The kit gives every lesson one fixture teacher: lessons of other classes at one time would
    // meet on that teacher (the card shows no teacher), unless the test needs one.
    if (options.keepTeacher !== true) {
      await database.migrator
        .updateTable('lessons')
        .set({ teacher_id: null })
        .where('id', '=', lesson)
        .execute();
    }
    const startsAt = new Date(`${date}T${start}:00+05:00`);
    const endsAt = new Date(`${date}T${finish}:00+05:00`);
    const row = await database.migrator
      .selectFrom('lessons')
      .select('block_id')
      .where('id', '=', lesson)
      .executeTakeFirstOrThrow();
    await database.migrator
      .updateTable('lesson_blocks')
      .set({ lesson_date: date, starts_at: startsAt, ends_at: endsAt })
      .where('id', '=', row.block_id)
      .execute();
    await database.migrator
      .updateTable('lessons')
      .set({ lesson_date: date, starts_at: startsAt, ends_at: endsAt })
      .where('id', '=', lesson)
      .execute();
  }

  const linkRow = (id: string) =>
    database.migrator
      .selectFrom('student_card_links')
      .select(['opened_count', 'last_opened_at'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();

  beforeAll(async () => {
    database = await createTestDatabase();
    cells = await CellsKit.create(database.migrator);
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
    northYear = (await cells.lessons.year(north)).year;
    southYear = (await cells.lessons.year(south)).year;
    account = await cells.lessons.load.classes.account();
    physics = await cells.lessons.load.classes.subject({ grades: [7] });
    chemistry = await cells.lessons.load.classes.subject({ grades: [7] });
    // The bells of the branch: soats 1 to 6 of 45 minutes from 08:00 (`03`, Bell schedule).
    await database.migrator.transaction().execute(async (transaction) => {
      const version = await transaction
        .insertInto('bell_schedule_versions')
        .values({ branch_id: north, valid_from: '2026-09-01' })
        .returning('id')
        .executeTakeFirstOrThrow();
      for (let number = 1; number <= 6; number += 1) {
        const start = 8 * 60 + (number - 1) * 55;
        await transaction
          .insertInto('bell_schedule_soats')
          .values({
            version_id: version.id,
            branch_id: north,
            number,
            start_minutes: start,
            end_minutes: start + 45,
          })
          .execute();
      }
    });
    // Behind a proxy as on the server, so a test can send from another network address.
    app = await createTestApp({
      database: database.app,
      clock,
      photoStore: store,
      config: { trustProxy: true },
    });
    server = app.getHttpServer() as Server;
  });

  beforeEach(async () => {
    clock.set(NOW);
    // Every request of the tests comes from one address: each test starts with no misses.
    await database.migrator.deleteFrom('student_card_misses').execute();
  });

  afterAll(async () => {
    await app.close();
    await database.destroy();
  });

  describe('a valid card', () => {
    it('answers exactly the fields 04 names, counts the opening and is never listed or kept', async () => {
      const { student } = await pupil();
      const link = await linkOf(student);
      await exemption(student, { from: '2026-10-14', until: '2026-10-20' });
      const response = await open(link.key);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(Object.keys(response.body as object).sort()).toEqual(CARD_FIELDS);
      const body = studentCardSchema.parse(response.body);
      const stored = await database.migrator
        .selectFrom('students')
        .select(['first_name', 'last_name', 'uid'])
        .where('id', '=', student)
        .executeTakeFirstOrThrow();
      expect(body).toEqual({
        firstName: stored.first_name,
        lastName: stored.last_name,
        uid: stored.uid,
        branch: 'North',
        grade: 7,
        className: '7 Oxford',
        hasPhoto: false,
        exemptions: [
          { allSubjects: true, subjects: [], end: { kind: 'until', date: '2026-10-20' } },
        ],
        now: { kind: 'free', exempt: false },
        next: null,
        readAt: new Date(NOW).toISOString(),
      });
      // No reason, document or other field of the exemption or the record.
      expect(JSON.stringify(response.body)).not.toContain('clinic');
      expect(JSON.stringify(response.body)).not.toContain('illness');
      expect(response.headers['x-robots-tag']).toBe('noindex, nofollow');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['referrer-policy']).toBe('no-referrer');
      expect(await linkRow(link.id)).toEqual({ opened_count: 1, last_opened_at: new Date(NOW) });
      await card(link.key);
      expect((await linkRow(link.id)).opened_count).toBe(2);
    });

    it('follows the record: a change of class shows at the next opening', async () => {
      const { student, classId } = await pupil();
      const link = await linkOf(student);
      expect((await card(link.key)).className).toBe('7 Oxford');
      const other = await cells.lessons.load.classes.schoolClass(north, northYear, {
        grade: 7,
        name: 'Cambridge',
      });
      // The class row is written again in the other class (a fixture, as a move ends up).
      await database.migrator
        .deleteFrom('class_memberships')
        .where('student_id', '=', student)
        .where('class_id', '=', classId)
        .execute();
      await cells.lessons.members.member({
        branch: north,
        classId: other,
        studentId: student,
        from: '2026-09-01',
      });
      expect((await card(link.key)).className).toBe('7 Cambridge');
    });

    it('shows an active student with no class today without grade and class (decision 14)', async () => {
      const student = await cells.lessons.members.student(north, { startsOn: '2026-09-01' });
      const link = await linkOf(student);
      const body = await card(link.key);
      expect(body.grade).toBeNull();
      expect(body.className).toBeNull();
    });

    it('serves the photo only through a valid key, and moves no count', async () => {
      const { student } = await pupil();
      const link = await linkOf(student);
      const photoId = '019a0000-0000-7000-8000-0000000000aa';
      const bytes = pngOf(20, 20);
      await store.put(studentPhotoKey(student, photoId), bytes, 'image/png');
      await database.migrator
        .updateTable('students')
        .set({ photo_id: photoId, photo_type: 'image/png' })
        .where('id', '=', student)
        .execute();
      expect((await card(link.key)).hasPhoto).toBe(true);
      const shown = await photo(link.key).buffer(true);
      expect(shown.status).toBe(200);
      expect(shown.headers['content-type']).toBe('image/png');
      expect(shown.headers['x-robots-tag']).toBe('noindex, nofollow');
      expect((await linkRow(link.id)).opened_count).toBe(1);
      await end(link.id, 'switched_off');
      const refused = await photo(link.key);
      expect(refused.status).toBe(404);
      expect(errorCode(refused)).toBe('card_not_valid');
      const unknown = await photo(newCardKey());
      expect(unknown.status).toBe(404);
      expect(errorCode(unknown)).toBe('card_not_valid');
    });
  });

  describe('a key that does not work', () => {
    it('answers the photo route "not valid" for a valid card with no photo, counting no miss', async () => {
      const { student } = await pupil();
      const link = await linkOf(student);
      const response = await photo(link.key);
      expect(response.status).toBe(404);
      expect(errorCode(response)).toBe('card_not_valid');
      expect(
        await database.migrator.selectFrom('student_card_misses').select('misses').execute(),
      ).toEqual([]);
    });

    it('answers a key of any length as a miss, never 400', async () => {
      await notValid('a'.repeat(300));
      expect(
        await database.migrator.selectFrom('student_card_misses').select('misses').execute(),
      ).toEqual([{ misses: 1 }]);
    });

    it('gets the same answer whether unknown, malformed, switched off, replaced, inactive or graduated', async () => {
      const shapes: string[][] = [];
      shapes.push(await notValid(newCardKey()));
      shapes.push(await notValid('short'));
      shapes.push(await notValid(`${newCardKey()}!`));

      const off = await pupil();
      const offLink = await linkOf(off.student);
      await end(offLink.id, 'switched_off');
      shapes.push(await notValid(offLink.key));

      const replaced = await pupil();
      const old = await linkOf(replaced.student);
      await database.migrator.transaction().execute(async (transaction) => {
        const fresh = newCardKey();
        const id = '019a0000-0000-7000-8000-0000000000b1';
        await transaction
          .updateTable('student_card_links')
          .set({
            ended_at: new Date(NOW),
            ended_by: account,
            end_cause: 'replaced',
            replaced_by: id,
          })
          .where('id', '=', old.id)
          .execute();
        await transaction
          .insertInto('student_card_links')
          .values({
            id,
            branch_id: north,
            student_id: replaced.student,
            card_key: fresh,
            made_at: new Date(NOW),
            made_by: account,
          })
          .execute();
      });
      shapes.push(await notValid(old.key));

      const left = await pupil();
      const leftLink = await linkOf(left.student);
      await statuses(left.student, [
        { status: 'active', from: '2026-09-01', until: '2026-10-01' },
        { status: 'inactive', from: '2026-10-01' },
      ]);
      shapes.push(await notValid(leftLink.key));

      const done = await pupil();
      const doneLink = await linkOf(done.student);
      await statuses(done.student, [
        { status: 'active', from: '2026-09-01', until: '2026-10-01' },
        { status: 'graduated', from: '2026-10-01' },
      ]);
      shapes.push(await notValid(doneLink.key));

      expect(new Set(shapes.map((one) => one.join()))).toEqual(new Set([shapes[0]?.join()]));
      // A miss moves no count of the link.
      expect((await linkRow(offLink.id)).opened_count).toBe(0);
      expect((await linkRow(leftLink.id)).opened_count).toBe(0);
    });

    it('stops the day the student leaves or graduates, and works the day before', async () => {
      for (const status of ['inactive', 'graduated'] as const) {
        const today = await pupil();
        const todayLink = await linkOf(today.student);
        await statuses(today.student, [
          { status: 'active', from: '2026-09-01', until: TODAY },
          { status, from: TODAY },
        ]);
        await notValid(todayLink.key);

        const tomorrow = await pupil();
        const tomorrowLink = await linkOf(tomorrow.student);
        await statuses(tomorrow.student, [
          { status: 'active', from: '2026-09-01', until: TOMORROW },
          { status, from: TOMORROW },
        ]);
        await card(tomorrowLink.key);
      }
    });

    it('works again for a student restored to active, unless it was switched off or replaced meanwhile', async () => {
      const back = await pupil();
      const backLink = await linkOf(back.student);
      const gone = await pupil();
      const goneLink = await linkOf(gone.student);
      // Both leave; one link is switched off while its student is inactive (review correction 2).
      for (const one of [back, gone]) {
        await statuses(one.student, [
          { status: 'active', from: '2026-09-01', until: '2026-10-01' },
          { status: 'inactive', from: '2026-10-01' },
        ]);
      }
      await notValid(backLink.key);
      await end(goneLink.id, 'switched_off');
      // Both are restored to active.
      for (const one of [back, gone]) {
        await statuses(one.student, [
          { status: 'active', from: '2026-09-01', until: '2026-10-01' },
          { status: 'inactive', from: '2026-10-01', until: '2026-10-14' },
          { status: 'active', from: '2026-10-14' },
        ]);
      }
      await card(backLink.key);
      await notValid(goneLink.key);
      expect(
        await database.migrator
          .selectFrom('student_card_links')
          .select('id')
          .where('student_id', '=', gone.student)
          .where('ended_at', 'is', null)
          .execute(),
      ).toEqual([]);
    });

    it('answers "not valid" for a link switched off between the find and the read, and counts nothing', async () => {
      const { student } = await pupil();
      const link = await linkOf(student);
      // The switch-off holds the link and commits once the opening has found the key and waits.
      const held = database.migrator.transaction().execute(async (transaction) => {
        await transaction
          .selectFrom('student_card_links')
          .select('id')
          .where('id', '=', link.id)
          .forUpdate()
          .execute();
        const pid = (
          await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)
        ).rows[0]?.pid;
        const opening = new Promise<request.Response>((resolve, reject) => {
          open(link.key).then(resolve, reject);
        });
        let waited = false;
        for (let tries = 0; tries < 400 && !waited; tries += 1) {
          const waiting = await sql<{ waits: boolean }>`
            select exists (
              select 1 from pg_stat_activity a
              where a.datname = current_database() and ${pid}::int = any(pg_blocking_pids(a.pid))
            ) as waits
          `.execute(database.migrator);
          waited = waiting.rows[0]?.waits === true;
          if (!waited) await new Promise((resolve) => setTimeout(resolve, 25));
        }
        // The opening found the key and waits on this transaction's lock of the link.
        expect(waited).toBe(true);
        await transaction
          .updateTable('student_card_links')
          .set({ ended_at: new Date(NOW), ended_by: account, end_cause: 'switched_off' })
          .where('id', '=', link.id)
          .execute();
        // Not awaited here: the opening waits for this transaction's commit.
        return { opening };
      });
      const response = await (await held).opening;
      expect(response.status, JSON.stringify(response.body)).toBe(404);
      expect(errorCode(response)).toBe('card_not_valid');
      expect(await linkRow(link.id)).toEqual({ opened_count: 0, last_opened_at: null });
    });
  });

  describe('the exemptions of today', () => {
    it('shows each with its end, and none of tomorrow or voided', async () => {
      const { student } = await pupil();
      const link = await linkOf(student);
      await exemption(student, {
        from: '2026-10-12',
        until: '2026-10-22',
        subjects: [physics, chemistry],
      });
      await exemption(student, { from: TOMORROW, until: '2026-10-22' });
      await exemption(student, { from: TODAY, until: TODAY, voided: true });
      const body = await card(link.key);
      expect(body.exemptions).toHaveLength(1);
      expect(body.exemptions[0]?.allSubjects).toBe(false);
      expect(body.exemptions[0]?.subjects).toHaveLength(2);
      expect(body.exemptions[0]?.end).toEqual({ kind: 'until', date: '2026-10-22' });
    });

    it('says "until the end of the year" for a full exemption', async () => {
      const { student } = await pupil();
      const link = await linkOf(student);
      await exemption(student, {
        kind: 'full',
        from: '2026-10-01',
        until: '2027-05-31',
        subjects: [physics],
      });
      const body = await card(link.key);
      expect(body.exemptions).toEqual([
        {
          allSubjects: false,
          subjects: [expect.objectContaining({ en: expect.any(String) as unknown }) as unknown],
          end: { kind: 'year_end' },
        },
      ]);
    });

    it('names the lessons of today for chosen slots, and the clock times when no lesson is in them', async () => {
      const { student, classId } = await pupil();
      const link = await linkOf(student);
      // Soat 3 is 09:50 to 10:35 and soat 4 10:45 to 11:30.
      await lessonAt(classId, '09:50', '10:35');
      await lessonAt(classId, '10:45', '11:30');
      await lessonAt(classId, '12:40', '13:25');
      await exemption(student, { from: TODAY, until: TODAY, times: ['09:45', '11:30'] });
      expect((await card(link.key)).exemptions).toEqual([
        { allSubjects: true, subjects: [], end: { kind: 'lessons', lessons: [3, 4] } },
      ]);

      const other = await pupil();
      const otherLink = await linkOf(other.student);
      await exemption(other.student, { from: TODAY, until: TODAY, times: ['15:00', '16:00'] });
      expect((await card(otherLink.key)).exemptions).toEqual([
        { allSubjects: true, subjects: [], end: { kind: 'times', start: '15:00', end: '16:00' } },
      ]);
    });
  });

  // Task 11.65 (pull request #484): where the student should be at the moment of opening.
  // `04`, The card page; `edge/students-classes-groups`, a card scanned during a break.
  // The bells of North: soat 3 is 09:50 to 10:35, soat 4 10:45 to 11:30, soat 5 11:40 to 12:25.
  // The clock is Tashkent's (+05:00): 10:00 there is 05:00 UTC, before any lesson, so a reading
  // in UTC minutes fails every test of a lesson under way.
  describe('where the student should be now (task 11.65)', () => {
    /** A student of a class of their own, so no other test's lessons are theirs. */
    let classCount = 0;
    async function alone() {
      classCount += 1;
      const classId = await cells.lessons.load.classes.schoolClass(north, northYear, {
        grade: 7,
        name: `Now ${String(classCount)}`,
      });
      const [student] = await cells.lessons.pupils(north, classId, 1);
      const link = await linkOf(student ?? '');
      return { classId, student: student ?? '', key: link.key };
    }

    const at = (time: string) => {
      clock.set(`${TODAY}T${time}:00+05:00`);
    };

    let subjectNames: { uz: string; ru: string; en: string };
    beforeAll(async () => {
      const row = await database.migrator
        .selectFrom('subjects')
        .select(['name_uz', 'name_ru', 'name_en'])
        .where('id', '=', cells.subject)
        .executeTakeFirstOrThrow();
      subjectNames = { uz: row.name_uz, ru: row.name_ru, en: row.name_en };
    });

    const lessonOf = (
      start: string,
      end: string,
      soat: number | null,
      room: string | null = null,
    ) => ({
      subject: subjectNames,
      room,
      soat,
      start,
      end,
    });

    it('shows the lesson under way from its first minute to the minute before its end, and the next one', async () => {
      const { classId, key } = await alone();
      await lessonAt(classId, '09:50', '10:35');
      await lessonAt(classId, '10:45', '11:30');
      for (const time of ['09:50', '10:00', '10:34']) {
        at(time);
        const body = await card(key);
        expect(body.now, time).toEqual({ kind: 'lesson', lesson: lessonOf('09:50', '10:35', 3) });
        // The next lesson during a lesson: the one after it.
        expect(body.next, time).toEqual({ ...lessonOf('10:45', '11:30', 4), exempt: false });
      }
      // At its end minute the lesson is over: a break.
      at('10:35');
      const inBreak = await card(key);
      expect(inBreak.now).toEqual({ kind: 'free', exempt: false });
      expect(inBreak.next).toEqual({ ...lessonOf('10:45', '11:30', 4), exempt: false });
      // The next lesson starting at the minute of the moment is "now", not "next".
      at('10:45');
      const second = await card(key);
      expect(second.now).toEqual({ kind: 'lesson', lesson: lessonOf('10:45', '11:30', 4) });
      expect(second.next).toBeNull();
    });

    it('says free before school with the first lesson next, and nothing more after the last one', async () => {
      const { classId, key } = await alone();
      await lessonAt(classId, '09:50', '10:35');
      await lessonAt(classId, '11:40', '12:25');
      at('07:30');
      const before = await card(key);
      expect(before.now).toEqual({ kind: 'free', exempt: false });
      expect(before.next).toEqual({ ...lessonOf('09:50', '10:35', 3), exempt: false });
      at('12:25');
      const after = await card(key);
      expect(after.now).toEqual({ kind: 'free', exempt: false });
      expect(after.next).toBeNull();
      at('16:00');
      expect((await card(key)).next).toBeNull();
    });

    it('answers the keys of a lesson only: no teacher, no id, no class', async () => {
      const { classId, key } = await alone();
      await lessonAt(classId, '09:50', '10:35');
      await lessonAt(classId, '10:45', '11:30');
      at('10:00');
      const response = await open(key);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const body = response.body as { now: { lesson: object }; next: object };
      expect(Object.keys(body.now).sort()).toEqual(['kind', 'lesson']);
      expect(Object.keys(body.now.lesson).sort()).toEqual(LESSON_FIELDS);
      expect(Object.keys(body.next).sort()).toEqual([...LESSON_FIELDS, 'exempt'].sort());
    });

    it('says free and nothing next on a day off, whose lessons are cancelled', async () => {
      const { classId, key } = await alone();
      const first = await lessonAt(classId, '09:50', '10:35');
      const second = await lessonAt(classId, '10:45', '11:30');
      // A calendar day off writes the day's lessons cancelled with a cause of its own.
      await database.migrator
        .updateTable('lessons')
        .set({ cancel_cause: 'day_off' })
        .where('id', 'in', [first, second])
        .execute();
      at('10:00');
      const body = await card(key);
      expect(body.now).toEqual({ kind: 'free', exempt: false });
      expect(body.next).toBeNull();
    });

    it('says free in a cancelled lesson and skips a cancelled one as next', async () => {
      const { classId, key } = await alone();
      const under = await lessonAt(classId, '09:50', '10:35');
      const skipped = await lessonAt(classId, '10:45', '11:30');
      await lessonAt(classId, '11:40', '12:25');
      await database.migrator
        .updateTable('lessons')
        .set({ cancel_cause: 'reason', cancel_reason: 'School event' })
        .where('id', 'in', [under, skipped])
        .execute();
      at('10:00');
      const body = await card(key);
      expect(body.now).toEqual({ kind: 'free', exempt: false });
      expect(body.next).toEqual({ ...lessonOf('11:40', '12:25', 5), exempt: false });
    });

    it('says free and exempt in a lesson the student is exempt from for the whole day', async () => {
      const { classId, student, key } = await alone();
      await lessonAt(classId, '09:50', '10:35');
      await exemption(student, { from: TODAY, until: TODAY, subjects: [cells.subject] });
      at('10:00');
      const body = await card(key);
      expect(body.now).toEqual({ kind: 'free', exempt: true });
    });

    it('marks a lesson of chosen slots exempt, under way and as next', async () => {
      const { classId, student, key } = await alone();
      await lessonAt(classId, '09:50', '10:35');
      await lessonAt(classId, '10:45', '11:30');
      await exemption(student, { from: TODAY, until: TODAY, times: ['10:40', '11:35'] });
      at('10:00');
      const during = await card(key);
      // The lesson under way is outside the slots: shown, and the exempt next one marked.
      expect(during.now).toEqual({ kind: 'lesson', lesson: lessonOf('09:50', '10:35', 3) });
      expect(during.next).toEqual({ ...lessonOf('10:45', '11:30', 4), exempt: true });
      at('10:50');
      const inSlot = await card(key);
      expect(inSlot.now).toEqual({ kind: 'free', exempt: true });
      expect(inSlot.next).toBeNull();
    });

    it("shows a lesson of the student's group and not another group's lesson of the class", async () => {
      const { classId, student, key } = await alone();
      const own = await cells.lessons.load.classes.group(north, northYear, cells.subject, [
        classId,
      ]);
      const other = await cells.lessons.load.classes.group(north, northYear, cells.subject, [
        classId,
      ]);
      await cells.lessons.inGroup(north, own, cells.subject, student);
      await groupLessonAt(other, '09:50', '10:35');
      await groupLessonAt(own, '10:45', '11:30');
      at('10:00');
      const before = await card(key);
      expect(before.now).toEqual({ kind: 'free', exempt: false });
      expect(before.next).toEqual({ ...lessonOf('10:45', '11:30', 4), exempt: false });
      at('11:00');
      expect((await card(key)).now).toEqual({
        kind: 'lesson',
        lesson: lessonOf('10:45', '11:30', 4),
      });
    });

    it('shows the room as the day stands after a substitution and a room change, and no teacher', async () => {
      const { classId, key } = await alone();
      // Out of the times of every other lesson of the file, so its teacher meets none.
      const lesson = await lessonAt(classId, '14:00', '14:45', { keepTeacher: true });
      // The teacher of its load row teaches it; a substitution gives it to another teacher, as
      // the substitution route writes one (0101, 0103), and the room changes for the day.
      const own = await database.migrator
        .selectFrom('lessons')
        .innerJoin('teaching_load_rows as r', 'r.id', 'lessons.load_row_id')
        .select(['r.teacher_id', 'lessons.class_id', 'lessons.group_id', 'lessons.subject_id'])
        .select(['lessons.load_row_id', 'lessons.pattern_entry_id', 'lessons.starts_at'])
        .select(['lessons.ends_at'])
        .where('lessons.id', '=', lesson)
        .executeTakeFirstOrThrow();
      const substitute = await cells.lessons.load.teacher(north, {
        languages: ['uz', 'ru'],
        subjects: [{ subject: cells.subject, grades: [7] }],
      });
      await database.migrator.transaction().execute(async (transaction) => {
        const record = await transaction
          .insertInto('substitutions')
          .values({
            branch_id: north,
            source: 'lesson',
            replaced_id: own.teacher_id,
            substitute_id: substitute.staffId,
            relaxed: false,
            reason: 'The teacher was ill',
            made_at: new Date(NOW),
            made_by: account,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await transaction
          .insertInto('substitution_lessons')
          .values({
            substitution_id: record.id,
            branch_id: north,
            lesson_id: lesson,
            lesson_date: TODAY,
            relaxed: false,
            class_id: own.class_id,
            group_id: own.group_id,
            subject_id: own.subject_id,
            load_row_id: own.load_row_id,
            pattern_entry_id: own.pattern_entry_id,
            pattern_date: TODAY,
            starts_at: own.starts_at,
            ends_at: own.ends_at,
          })
          .execute();
        await transaction
          .updateTable('lessons')
          .set({ teacher_id: substitute.staffId })
          .where('id', '=', lesson)
          .execute();
      });
      const live = await database.migrator
        .selectFrom('substitution_lessons')
        .select('id')
        .where('lesson_id', '=', lesson)
        .where('ended_at', 'is', null)
        .execute();
      expect(live).toHaveLength(1);
      const room = await cells.lessons.room(north);
      await database.migrator
        .updateTable('lessons')
        .set({ room_id: room })
        .where('id', '=', lesson)
        .execute();
      const roomName = await database.migrator
        .selectFrom('rooms')
        .select('name')
        .where('id', '=', room)
        .executeTakeFirstOrThrow();
      at('14:10');
      const response = await open(key);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const body = studentCardSchema.parse(response.body);
      // 14:00 is in no soat of North's bells: the times only.
      expect(body.now).toEqual({
        kind: 'lesson',
        lesson: lessonOf('14:00', '14:45', null, roomName.name),
      });
      // Neither the substitute nor the teacher replaced is named.
      const people = await database.migrator
        .selectFrom('staff')
        .select(['first_name', 'last_name'])
        .where('id', 'in', [substitute.staffId, own.teacher_id])
        .execute();
      expect(people).toHaveLength(2);
      for (const person of people) {
        expect(JSON.stringify(response.body)).not.toContain(person.last_name);
      }
    });

    it('says free and nothing next on a calendar day off of the branch, whose lessons the timetable cancelled', async () => {
      const { classId, key } = await alone();
      // Friday 16 October: a working weekday made a day off; the lessons written for it are
      // cancelled with the day off's own cause, as the expansion writes them.
      await database.migrator
        .insertInto('calendar_entries')
        .values({
          branch_id: north,
          kind: 'day_off',
          name: 'School holiday',
          first_date: TOMORROW,
          last_date: TOMORROW,
        })
        .execute();
      const first = await lessonAt(classId, '09:50', '10:35', { date: TOMORROW });
      const second = await lessonAt(classId, '10:45', '11:30', { date: TOMORROW });
      await database.migrator
        .updateTable('lessons')
        .set({ cancel_cause: 'day_off' })
        .where('id', 'in', [first, second])
        .execute();
      clock.set(`${TOMORROW}T10:00:00+05:00`);
      const body = await card(key);
      expect(body.now).toEqual({ kind: 'free', exempt: false });
      expect(body.next).toBeNull();
    });

    it('says free on a day off of grade 7 while a grade 8 class has its lessons', async () => {
      const { classId, key } = await alone();
      const date = '2026-10-13';
      const grade8 = await cells.lessons.load.classes.schoolClass(north, northYear, {
        grade: 8,
        name: `Now ${String(classCount)} eight`,
      });
      await database.migrator
        .insertInto('calendar_entries')
        .values({
          branch_id: north,
          kind: 'day_off',
          name: 'Grade 7 trip day',
          first_date: date,
          last_date: date,
          grade_from: 7,
          grade_to: 7,
        })
        .execute();
      const off = await lessonAt(classId, '09:50', '10:35', { date });
      await database.migrator
        .updateTable('lessons')
        .set({ cancel_cause: 'day_off' })
        .where('id', '=', off)
        .execute();
      // The other grade's lesson at the same time is held, and never the student's.
      await lessonAt(grade8, '09:50', '10:35', { date });
      clock.set(`${date}T10:00:00+05:00`);
      const body = await card(key);
      expect(body.now).toEqual({ kind: 'free', exempt: false });
      expect(body.next).toBeNull();
    });

    it("shows the own group's lesson when another group of the class has one at the same time", async () => {
      const { classId, student, key } = await alone();
      const own = await cells.lessons.load.classes.group(north, northYear, cells.subject, [
        classId,
      ]);
      const other = await cells.lessons.load.classes.group(north, northYear, cells.subject, [
        classId,
      ]);
      await cells.lessons.inGroup(north, own, cells.subject, student);
      // A split class: both groups' lessons in one block at one time, as the timetable places them.
      const source = await cells.lessons.source(north, northYear, [
        { classId: null, groupId: own, subjectId: cells.subject },
        { classId: null, groupId: other, subjectId: cells.subject },
      ]);
      const quarter = await database.migrator
        .selectFrom('quarters')
        .select('id')
        .where('academic_year_id', '=', northYear)
        .where('number', '=', 1)
        .executeTakeFirstOrThrow();
      await database.migrator.transaction().execute(async (transaction) => {
        const block = await transaction
          .insertInto('lesson_blocks')
          .values({
            branch_id: north,
            academic_year_id: northYear,
            quarter_id: quarter.id,
            lesson_date: TODAY,
            starts_at: new Date(`${TODAY}T09:50:00+05:00`),
            ends_at: new Date(`${TODAY}T10:35:00+05:00`),
            version_id: source.versionId,
            pattern_block_id: source.patternBlockId,
          })
          .returning(['id', 'lesson_date', 'starts_at', 'ends_at'])
          .executeTakeFirstOrThrow();
        for (const [index, groupId] of [own, other].entries()) {
          const made = source.lessons[index];
          if (made === undefined) throw new Error('The source has a row for each group.');
          await transaction
            .insertInto('lessons')
            .values({
              branch_id: north,
              block_id: block.id,
              lesson_date: block.lesson_date,
              starts_at: block.starts_at,
              ends_at: block.ends_at,
              class_id: null,
              group_id: groupId,
              subject_id: cells.subject,
              teacher_id: null,
              load_row_id: made.loadRowId,
              pattern_entry_id: made.patternEntryId,
            })
            .execute();
        }
      });
      const room = await cells.lessons.room(north);
      const roomName = await database.migrator
        .selectFrom('rooms')
        .select('name')
        .where('id', '=', room)
        .executeTakeFirstOrThrow();
      // Only the other group's lesson has a room: a mix-up would show it.
      await database.migrator
        .updateTable('lessons')
        .set({ room_id: room })
        .where('group_id', '=', other)
        .execute();
      at('10:00');
      const body = await card(key);
      expect(body.now).toEqual({ kind: 'lesson', lesson: lessonOf('09:50', '10:35', 3, null) });
      expect(JSON.stringify(body)).not.toContain(roomName.name);
    });

    it('answers no room for a lesson that has none', async () => {
      const { classId, key } = await alone();
      await lessonAt(classId, '09:50', '10:35');
      at('10:00');
      const body = await card(key);
      expect(body.now).toEqual({ kind: 'lesson', lesson: lessonOf('09:50', '10:35', 3, null) });
    });

    it('marks exempt a lesson a standing exam keeps the class out of, as the journal does (decision 4)', async () => {
      const { classId, student, key } = await alone();
      const otherClass = await cells.lessons.load.classes.schoolClass(north, northYear, {
        grade: 7,
        name: `Now ${String(classCount)} B`,
      });
      const group = await cells.lessons.load.classes.group(north, northYear, cells.subject, [
        classId,
        otherClass,
      ]);
      await cells.lessons.inGroup(north, group, cells.subject, student);
      const lesson = await groupLessonAt(group, '10:45', '11:30');
      const row = await database.migrator
        .selectFrom('lessons')
        .select(['block_id', 'starts_at', 'ends_at', 'lesson_date'])
        .where('id', '=', lesson)
        .executeTakeFirstOrThrow();
      const room = await cells.lessons.room(north);
      const { staffId: staff } = await cells.lessons.load.classes.person(north, ['uz']);
      await database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${NOW}, true)`.execute(transaction);
        const exam = await transaction
          .insertInto('exams')
          .values({
            branch_id: north,
            academic_year_id: northYear,
            exam_date: row.lesson_date,
            starts_at: row.starts_at,
            ends_at: row.ends_at,
            first_slot: 4,
            last_slot: 4,
            title: 'Quarter exam',
            subject_id: null,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await transaction
          .insertInto('lesson_block_class_outs')
          .values({ branch_id: north, block_id: row.block_id, class_id: classId, exam_id: exam.id })
          .execute();
        const examRoom = await transaction
          .insertInto('exam_rooms')
          .values({ branch_id: north, exam_id: exam.id, room_id: room })
          .returning('id')
          .executeTakeFirstOrThrow();
        await transaction
          .insertInto('exam_room_classes')
          .values({
            branch_id: north,
            exam_id: exam.id,
            exam_room_id: examRoom.id,
            class_id: classId,
          })
          .execute();
        await transaction
          .insertInto('exam_invigilators')
          .values({
            branch_id: north,
            exam_id: exam.id,
            exam_room_id: examRoom.id,
            staff_id: staff,
          })
          .execute();
      });
      at('10:00');
      expect((await card(key)).next).toEqual({ ...lessonOf('10:45', '11:30', 4), exempt: true });
      at('11:00');
      expect((await card(key)).now).toEqual({ kind: 'free', exempt: true });
    });

    it('answers free for a student with no class today, whose group rows end with the class (decision 8)', async () => {
      classCount += 1;
      const classId = await cells.lessons.load.classes.schoolClass(north, northYear, {
        grade: 7,
        name: `Now ${String(classCount)}`,
      });
      const student = await cells.lessons.members.student(north, { startsOn: '2026-09-01' });
      // In the class until yesterday.
      await cells.lessons.members.member({
        branch: north,
        classId,
        studentId: student,
        from: '2026-09-01',
        until: TODAY,
        ownUntil: TODAY,
      });
      const group = await cells.lessons.load.classes.group(north, northYear, cells.subject, [
        classId,
      ]);
      // A group row past the class row is refused (0048, group_memberships_in_class): with no
      // class today a student has no group today, so no lesson of the day is theirs.
      await expect(
        cells.lessons.members.groupMember({
          branch: north,
          groupId: group,
          subjectId: cells.subject,
          studentId: student,
          from: '2026-09-01',
        }),
      ).rejects.toThrow('group_memberships_in_class');
      await cells.lessons.members.groupMember({
        branch: north,
        groupId: group,
        subjectId: cells.subject,
        studentId: student,
        from: '2026-09-01',
        until: TODAY,
        ownUntil: TODAY,
      });
      const key = (await linkOf(student)).key;
      await groupLessonAt(group, '10:45', '11:30');
      await lessonAt(classId, '09:50', '10:35');
      at('10:00');
      const body = await card(key);
      expect(body.className).toBeNull();
      expect(body.now).toEqual({ kind: 'free', exempt: false });
      expect(body.next).toBeNull();
    });

    it("never shows another branch's lesson at the same moment", async () => {
      const { key } = await alone();
      // A class of South with the same name and grade, its lesson under way at the moment read.
      const southClass = await cells.lessons.load.classes.schoolClass(south, southYear, {
        grade: 7,
        name: `Now ${String(classCount)}`,
      });
      const lesson = await cells.lesson(south, southYear, southClass, nextLessonDay());
      await moveToToday(lesson, '09:50', '10:35');
      at('10:00');
      const body = await card(key);
      expect(body.now).toEqual({ kind: 'free', exempt: false });
      expect(body.next).toBeNull();
    });

    it('still answers the card on a date outside every academic year', async () => {
      const { key } = await alone();
      clock.set('2027-07-15T10:00:00+05:00');
      const body = await card(key);
      expect(body.firstName.length).toBeGreaterThan(0);
      expect(body.now).toEqual({ kind: 'free', exempt: false });
      expect(body.next).toBeNull();
    });
  });

  describe('the slowing of misses (decision 7)', () => {
    it('lets 20 misses through, then refuses every request of the address until the wait is over', async () => {
      const { student } = await pupil();
      const link = await linkOf(student);
      for (let miss = 0; miss < CARD_FREE_MISSES - 1; miss += 1) {
        await notValid(newCardKey());
      }
      // A miss through the photo route counts the same.
      expect((await photo(newCardKey())).status).toBe(404);
      const waited = await open(newCardKey());
      expect(waited.status).toBe(429);
      expect(errorCode(waited)).toBe('too_many_attempts');
      expect(Number(waited.headers['retry-after'])).toBe(30);
      // A valid key too: otherwise the wait would not slow guessing.
      const valid = await open(link.key);
      expect(valid.status).toBe(429);
      expect((await photo(link.key)).status).toBe(429);
      expect((await linkRow(link.id)).opened_count).toBe(0);
      // Another address is still answered meanwhile.
      const elsewhere = await open(link.key).set('X-Forwarded-For', '203.0.113.9');
      expect(elsewhere.status, JSON.stringify(elsewhere.body)).toBe(200);
      clock.advance(31 * 1000);
      await card(link.key);
    });

    it('keeps the key out of the request log', async () => {
      const { student } = await pupil();
      const link = await linkOf(student);
      const lines: string[] = [];
      let listening = true;
      app.get(RequestMetrics).onLine((line) => {
        if (listening) lines.push(JSON.stringify(line));
      });
      const missed = newCardKey();
      await card(link.key);
      await notValid(missed);
      listening = false;
      expect(lines.join('\n')).not.toContain(missed);
      expect(lines.join('\n')).not.toContain(link.key);
      expect(lines.some((line) => line.includes('/api/student-cards/:key'))).toBe(true);
    });
  });

  it('makes keys of 22 letters and digits, each different', () => {
    const keys = new Set<string>();
    for (let index = 0; index < 1000; index += 1) {
      const key = newCardKey();
      expect(key).toHaveLength(22);
      for (const letter of key) expect(CARD_KEY_ALPHABET).toContain(letter);
      keys.add(key);
    }
    expect(keys.size).toBe(1000);
  });

  it('reads the card of a student of another branch through that branch only', async () => {
    const { student } = await pupil(south, southYear);
    const link = await linkOf(student, south);
    expect((await card(link.key)).branch).toBe('South');
  });
});
