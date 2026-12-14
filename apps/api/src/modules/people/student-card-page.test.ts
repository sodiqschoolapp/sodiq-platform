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
  'readAt',
  'uid',
];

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
  let lessonDay = 19;
  async function lessonAt(classId: string, start: string, finish: string) {
    // Made on a day of its own, then moved to today: the kit's own time would meet the others.
    lessonDay += 1;
    const lesson = await cells.lesson(north, northYear, classId, `2026-10-${String(lessonDay)}`);
    const startsAt = new Date(`${TODAY}T${start}:00+05:00`);
    const endsAt = new Date(`${TODAY}T${finish}:00+05:00`);
    const row = await database.migrator
      .selectFrom('lessons')
      .select('block_id')
      .where('id', '=', lesson)
      .executeTakeFirstOrThrow();
    await database.migrator
      .updateTable('lesson_blocks')
      .set({ lesson_date: TODAY, starts_at: startsAt, ends_at: endsAt })
      .where('id', '=', row.block_id)
      .execute();
    await database.migrator
      .updateTable('lessons')
      .set({ lesson_date: TODAY, starts_at: startsAt, ends_at: endsAt })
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
