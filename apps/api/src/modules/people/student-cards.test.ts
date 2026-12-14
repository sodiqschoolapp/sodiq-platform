import {
  BRANCH_HEADER,
  cardLinkSchema,
  cardLinksMadeSchema,
  cardQrCodesSchema,
  studentCardLinkSchema,
  studentDetailSchema,
  type StudentDetail,
} from '@sodiq/shared';
import ExcelJS from 'exceljs';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { relativesInput } from '../../testing/relatives-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';
import { binary } from '../../testing/xlsx-kit.js';
import { newCardKey } from './student-cards.js';

// The card links of students (task 11.64, pull request #482): docs/spec/04-people.md, Student
// cards (Making links, Downloads, Opened; "Every link made, replaced or switched off is
// audited"); `02`, Academic Vice Principal; edge/people-roles-accounts (exports are logged with
// their row count). The roles of every route are held by ROUTE_ACCESS (route-permissions.test.ts).
// All names are invented.
describe('student card links', () => {
  let t: DayTemplatesKit;
  let count = 0;

  const make = (studentIds: string[], cookie = t.admin, branch = t.north) =>
    t.post('/api/people/student-cards', branch, { studentIds }, cookie);
  const qrCodes = (studentIds: string[], cookie = t.admin, branch = t.north) =>
    t.post('/api/people/student-cards/qr-codes', branch, { studentIds }, cookie);
  const list = (studentIds: string[], cookie = t.admin, branch = t.north): Promise<Response> =>
    request(t.kit.server)
      .post('/api/people/student-cards/list')
      .set('Cookie', cookie)
      .set(BRANCH_HEADER, branch)
      .send({ studentIds })
      .buffer(true)
      .parse(binary);
  const linkOf = (id: string, cookie = t.admin, branch = t.north) =>
    t.get(`/api/people/students/${id}/card-link`, branch, cookie);
  const replace = (id: string, linkId: string, cookie = t.admin, branch = t.north) =>
    t.post(`/api/people/students/${id}/card-link/replace`, branch, { linkId }, cookie);
  const switchOff = (id: string, linkId: string, cookie = t.admin, branch = t.north) =>
    t.post(`/api/people/students/${id}/card-link/switch-off`, branch, { linkId }, cookie);
  const card = (key: string) => request(t.kit.server).get(`/api/student-cards/${key}`);

  const refusedWith = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response)).toBe(code);
  };

  const keyOf = (url: string): string => url.slice(url.lastIndexOf('/') + 1);

  /** A student of a branch, made through the route with a class and a contract. */
  async function student(branch = t.north, lastName?: string): Promise<StudentDetail> {
    count += 1;
    const response = await t.postStudent(branch, {
      firstName: 'Dilnoza',
      lastName: lastName ?? `Karimova${'a'.repeat(count % 9)}`,
      paternalName: '',
      sex: 'female',
      birthDate: `2014-03-${String((count % 28) + 1).padStart(2, '0')}`,
      grade: 7,
      startsOn: '2026-09-02',
      documentType: null,
      documentNumber: '',
      jshshir: '',
      phone: '',
      email: '',
      address: '',
      region: null,
      previousSchool: '',
      diagnosticScore: null,
      scholarship: { type: 'none', coverage: null, amount: null },
      consentSignedOn: null,
      contract: { number: `SC-2026/${String(count)}`, signedOn: '2026-08-22' },
      relatives: relativesInput(),
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return studentDetailSchema.parse(response.body);
  }

  /** A graduated student, as the year close writes one (migrator). */
  async function graduated(): Promise<StudentDetail> {
    const one = await student();
    await t.database.migrator
      .deleteFrom('class_memberships')
      .where('student_id', '=', one.id)
      .execute();
    await t.database.migrator
      .updateTable('student_statuses')
      .set({ valid_until: '2026-10-01' })
      .where('student_id', '=', one.id)
      .execute();
    await t.database.migrator
      .insertInto('student_statuses')
      .values({
        student_id: one.id,
        branch_id: t.north,
        status: 'graduated',
        valid_from: '2026-10-01',
        cause: 'graduation',
      })
      .execute();
    return one;
  }

  /** Every row of the links, in both branches, and the audit count: what a refusal leaves. */
  async function snapshot(): Promise<Record<string, unknown>> {
    return {
      audit: await t.auditCount(),
      links: (await sql`select * from student_card_links order by id`.execute(t.database.migrator))
        .rows,
    };
  }

  const liveLink = async (id: string, branch = t.north) => {
    const response = await linkOf(id, t.admin, branch);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return studentCardLinkSchema.parse(response.body).link;
  };

  async function madeFor(id: string, branch = t.north) {
    const response = await make([id], t.admin, branch);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const link = await liveLink(id, branch);
    if (link === null) throw new Error('No link was made.');
    return link;
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    for (const branch of [t.north, t.south]) {
      await t.database.migrator.transaction().execute(async (transaction) => {
        const year = await transaction
          .insertInto('academic_years')
          .values({ branch_id: branch, start_date: '2026-09-01', end_date: '2027-05-31' })
          .returning('id')
          .executeTakeFirstOrThrow();
        for (const number of [1, 2, 3, 4]) {
          await transaction
            .insertInto('quarters')
            .values({ branch_id: branch, academic_year_id: year.id, number })
            .execute();
        }
      });
    }
  });

  afterAll(async () => {
    await t.close();
  });

  describe('making links', () => {
    it('gives each active student without a link one, keeps a link, and makes none for a graduate', async () => {
      const had = await student();
      const first = await madeFor(had.id);
      const fresh = await student();
      const gone = await graduated();
      const response = await make([had.id, fresh.id, gone.id], t.vicePrincipal);
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      expect(cardLinksMadeSchema.parse(response.body)).toEqual({ made: 1, kept: 1, notActive: 1 });
      expect((await liveLink(had.id))?.url).toBe(first.url);
      const made = await liveLink(fresh.id);
      expect(made).toMatchObject({ openedCount: 0, lastOpenedAt: null });
      expect(keyOf(made?.url ?? '')).toMatch(/^[A-Za-z0-9]{22}$/);
      expect(made?.url.endsWith(`/card/${keyOf(made.url)}`)).toBe(true);
      expect(made?.madeBy).toEqual(expect.any(String));
      expect(await liveLink(gone.id)).toBeNull();
      const entries = await t.entries('student_card.make', fresh.id);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        branch_id: t.north,
        assignment_id: t.viceAssignment,
        new_value: { linkId: made?.id },
      });
      // An entry never holds a key.
      expect(JSON.stringify(entries)).not.toContain(keyOf(made?.url ?? ''));
      expect(await t.entries('student_card.make', gone.id)).toEqual([]);
    });

    it('keeps the first link when links are made twice', async () => {
      const one = await student();
      const first = await madeFor(one.id);
      const again = await make([one.id]);
      expect(cardLinksMadeSchema.parse(again.body)).toEqual({ made: 0, kept: 1, notActive: 0 });
      expect(await liveLink(one.id)).toEqual(first);
    });

    it('makes one link when two makes of a student run at the same moment', async () => {
      const one = await student();
      // A third transaction holds the branch row: both makes wait at their first insert, which
      // takes its key, and run once it is released.
      const held = t.database.migrator.transaction().execute(async (transaction) => {
        await transaction
          .selectFrom('branches')
          .select('id')
          .where('id', '=', t.north)
          .forUpdate()
          .execute();
        const pid = (
          await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)
        ).rows[0]?.pid;
        const first = new Promise<Response>((resolve, reject) => {
          make([one.id]).then(resolve, reject);
        });
        const second = new Promise<Response>((resolve, reject) => {
          make([one.id], t.vicePrincipal).then(resolve, reject);
        });
        let waiting = 0;
        for (let tries = 0; tries < 400 && waiting < 2; tries += 1) {
          const found = await sql<{ count: number }>`
            -- Each make waits on the held row, or behind the other make in the queue for it.
            select count(*)::int as count from pg_stat_activity a
            where a.datname = current_database()
              and cardinality(pg_blocking_pids(a.pid)) > 0
              and (${pid}::int = any(pg_blocking_pids(a.pid)) or exists (
                select 1 from pg_stat_activity b
                where b.pid = any(pg_blocking_pids(a.pid)) and ${pid}::int = any(pg_blocking_pids(b.pid))
              ))
          `.execute(t.database.migrator);
          waiting = found.rows[0]?.count ?? 0;
          if (waiting < 2) await new Promise((resolve) => setTimeout(resolve, 25));
        }
        // Both makes wait for the held branch row, before any link exists.
        expect(waiting).toBe(2);
        return { first, second };
      });
      const { first, second } = await held;
      const answers = [await first, await second].map((response) => {
        expect(response.status, JSON.stringify(response.body)).toBe(201);
        return cardLinksMadeSchema.parse(response.body);
      });
      expect(answers.map((one) => one.made).sort()).toEqual([0, 1]);
      expect(answers.map((one) => one.kept).sort()).toEqual([0, 1]);
      const links = await t.database.migrator
        .selectFrom('student_card_links')
        .select('id')
        .where('student_id', '=', one.id)
        .execute();
      expect(links).toHaveLength(1);
    });
  });

  describe('replace and switch off', () => {
    it('makes a new link that works at once and switches the old one off', async () => {
      const one = await student();
      const old = await madeFor(one.id);
      expect((await card(keyOf(old.url))).status).toBe(200);
      const response = await replace(one.id, old.id, t.vicePrincipal);
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      const fresh = cardLinkSchema.parse(response.body);
      expect(fresh.id).not.toBe(old.id);
      expect(fresh.url).not.toBe(old.url);
      expect((await card(keyOf(fresh.url))).status).toBe(200);
      refusedWith(await card(keyOf(old.url)), 404, 'card_not_valid');
      expect(await liveLink(one.id)).toMatchObject({
        id: fresh.id,
        url: fresh.url,
        openedCount: 1,
      });
      const stored = await t.database.migrator
        .selectFrom('student_card_links')
        .select(['end_cause', 'replaced_by'])
        .where('id', '=', old.id)
        .executeTakeFirstOrThrow();
      expect(stored).toEqual({ end_cause: 'replaced', replaced_by: fresh.id });
      const [entry] = await t.entries('student_card.replace', one.id);
      expect(entry).toMatchObject({
        assignment_id: t.viceAssignment,
        old_value: { linkId: old.id },
        new_value: { linkId: fresh.id },
      });

      // A second click with the old link changes nothing.
      const before = await snapshot();
      refusedWith(await replace(one.id, old.id), 409, 'card_link_changed');
      refusedWith(await switchOff(one.id, old.id), 409, 'card_link_changed');
      expect(await snapshot()).toEqual(before);
    });

    it('switches a link off with no new one', async () => {
      const one = await student();
      const link = await madeFor(one.id);
      const response = await switchOff(one.id, link.id);
      expect(response.status, JSON.stringify(response.body)).toBe(204);
      expect(await liveLink(one.id)).toBeNull();
      refusedWith(await card(keyOf(link.url)), 404, 'card_not_valid');
      const [entry] = await t.entries('student_card.switch_off', one.id);
      expect(entry).toMatchObject({ old_value: { linkId: link.id } });
      // A new link can be made afterwards.
      expect(cardLinksMadeSchema.parse((await make([one.id])).body).made).toBe(1);
    });

    // A held change of the link (as the other route writes it) commits while the route waits
    // on the link's row: the route then reads it ended and refuses; one live link or none.
    for (const [held, route] of [
      ['switch off', 'replace'],
      ['replace', 'replace'],
      ['replace', 'switch off'],
    ] as const) {
      it(`refuses a ${route} that waited for a ${held} of the same link`, async () => {
        const one = await student();
        const link = await madeFor(one.id);
        const outcome = await t.database.migrator.transaction().execute(async (transaction) => {
          await transaction
            .selectFrom('student_card_links')
            .select('id')
            .where('id', '=', link.id)
            .forUpdate()
            .execute();
          const pid = (
            await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction)
          ).rows[0]?.pid;
          const waiting = new Promise<Response>((resolve, reject) => {
            (route === 'replace' ? replace(one.id, link.id) : switchOff(one.id, link.id)).then(
              resolve,
              reject,
            );
          });
          let waited = false;
          for (let tries = 0; tries < 400 && !waited; tries += 1) {
            const found = await sql<{ waits: boolean }>`
              select exists (
                select 1 from pg_stat_activity a
                where a.datname = current_database() and ${pid}::int = any(pg_blocking_pids(a.pid))
              ) as waits
            `.execute(t.database.migrator);
            waited = found.rows[0]?.waits === true;
            if (!waited) await new Promise((resolve) => setTimeout(resolve, 25));
          }
          // The route waits on this transaction's lock of the link.
          expect(waited).toBe(true);
          const moment = new Date('2026-10-10T23:55:00+05:00');
          if (held === 'replace') {
            // As the replace route writes it: the old link ended naming the new one, then the new.
            const fresh = (await sql<{ id: string }>`select uuidv7() as id`.execute(transaction))
              .rows[0]?.id;
            await sql`
              update student_card_links
              set ended_at = ${moment}, ended_by = made_by, end_cause = 'replaced',
                replaced_by = ${fresh}::uuid
              where id = ${link.id}::uuid
            `.execute(transaction);
            await sql`
              insert into student_card_links (id, branch_id, student_id, card_key, made_at, made_by)
              select ${fresh}::uuid, branch_id, student_id, ${newCardKey()}, ${moment}, made_by
              from student_card_links where id = ${link.id}::uuid
            `.execute(transaction);
          } else {
            await sql`
              update student_card_links
              set ended_at = ${moment}, ended_by = made_by, end_cause = 'switched_off'
              where id = ${link.id}::uuid
            `.execute(transaction);
          }
          return { waiting };
        });
        refusedWith(await outcome.waiting, 409, 'card_link_changed');
        const live = await t.database.migrator
          .selectFrom('student_card_links')
          .select('id')
          .where('student_id', '=', one.id)
          .where('ended_at', 'is', null)
          .execute();
        expect(live).toHaveLength(held === 'replace' ? 1 : 0);
      });
    }
  });

  describe('downloads', () => {
    it('answers the QR rows of the ticked students with a link, in class order, and logs them', async () => {
      const a = await student(t.north, 'Aliyeva');
      const b = await student(t.north, 'Botirova');
      const none = await student(t.north, 'Comilova');
      await madeFor(b.id);
      await madeFor(a.id);
      const response = await qrCodes([b.id, none.id, a.id], t.vicePrincipal);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const answer = cardQrCodesSchema.parse(response.body);
      expect(answer.leftOut).toBe(1);
      expect(answer.rows.map((row) => row.lastName)).toEqual(['Aliyeva', 'Botirova']);
      expect(answer.rows[0]).toEqual({
        studentId: a.id,
        className: expect.stringMatching(/^7 /) as unknown,
        lastName: 'Aliyeva',
        firstName: 'Dilnoza',
        url: (await liveLink(a.id))?.url,
      });
      const entries = await t.database.migrator
        .selectFrom('audit_log')
        .select(['details', 'branch_id', 'assignment_id'])
        .where('action', '=', 'student_card.qr_download')
        .orderBy('id', 'desc')
        .limit(1)
        .execute();
      expect(entries[0]).toEqual({
        branch_id: t.north,
        assignment_id: t.viceAssignment,
        details: { studentIds: [a.id, b.id], rows: 2, leftOut: 1 },
      });
    });

    it('answers the Excel list of class, name, surname, UID and link, and logs it', async () => {
      const a = await student(t.north, 'Davronova');
      const none = await student(t.north, 'Ergasheva');
      const link = await madeFor(a.id);
      const response = await list([a.id, none.id]);
      expect(response.status).toBe(200);
      expect(String(response.headers['content-type'])).toContain('spreadsheetml');
      expect(response.headers['x-export-rows-left-out']).toBe('1');
      const workbook = new ExcelJS.Workbook();
      const bytes = response.body as Buffer;
      await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
      const lines: unknown[][] = [];
      workbook.worksheets[0]?.eachRow((row) => {
        lines.push((row.values as unknown[]).slice(1));
      });
      const heading = lines.findIndex((line) => line[0] === 'Sinf' || line[0] === 'Class');
      expect(heading).toBeGreaterThan(0);
      expect(lines[heading + 1]).toEqual([
        expect.stringMatching(/^7 /) as unknown,
        'Dilnoza',
        'Davronova',
        a.uid,
        link.url,
      ]);
      expect(lines).toHaveLength(heading + 2);
      const [entry] = await t.database.migrator
        .selectFrom('audit_log')
        .select(['details'])
        .where('action', '=', 'student_card.list_download')
        .orderBy('id', 'desc')
        .limit(1)
        .execute();
      expect(entry?.details).toEqual({ studentIds: [a.id], rows: 1, leftOut: 1 });
    });
  });

  describe('a student out of the school, and a record removed', () => {
    // Review correction 2 of the plan: a link replaced while the student is inactive does not
    // come back on a restore; only the new link works.
    it('keeps a link replaced while the student was inactive ended after the restore', async () => {
      const one = await student();
      const old = await madeFor(one.id);
      await t.database.migrator
        .deleteFrom('class_memberships')
        .where('student_id', '=', one.id)
        .execute();
      await t.database.migrator
        .updateTable('student_statuses')
        .set({ valid_until: '2026-10-01' })
        .where('student_id', '=', one.id)
        .execute();
      await t.database.migrator
        .insertInto('student_statuses')
        .values({
          student_id: one.id,
          branch_id: t.north,
          status: 'inactive',
          valid_from: '2026-10-01',
          valid_until: '2026-10-08',
          cause: 'leaving',
          reason: 'Moved to another city',
        })
        .execute();
      refusedWith(await card(keyOf(old.url)), 404, 'card_not_valid');
      const replaced = await replace(one.id, old.id);
      expect(replaced.status, JSON.stringify(replaced.body)).toBe(201);
      const fresh = cardLinkSchema.parse(replaced.body);
      // Restored to active.
      await t.database.migrator
        .insertInto('student_statuses')
        .values({
          student_id: one.id,
          branch_id: t.north,
          status: 'active',
          valid_from: '2026-10-08',
          cause: 'restore',
          reason: 'Came back',
        })
        .execute();
      refusedWith(await card(keyOf(old.url)), 404, 'card_not_valid');
      expect((await card(keyOf(fresh.url))).status).toBe(200);
    });

    it("keeps the links of a student created twice in the delete's entry, without their keys", async () => {
      const one = await student();
      const link = await madeFor(one.id);
      const detail = studentDetailSchema.parse(
        (await t.get(`/api/people/students/${one.id}`, t.north)).body,
      );
      const response = await t.post(`/api/people/students/${one.id}/delete`, t.north, {
        reason: 'Created twice by mistake',
        version: detail.version,
      });
      expect(response.status, JSON.stringify(response.body)).toBe(204);
      const [entry] = await t.entries('student.delete', one.id);
      const links = (entry?.old_value as { cardLinks?: { id: string }[] }).cardLinks;
      expect(links?.map((row) => row.id)).toEqual([link.id]);
      expect(JSON.stringify(entry)).not.toContain(keyOf(link.url));
      refusedWith(await card(keyOf(link.url)), 404, 'card_not_valid');
    });
  });

  describe('ids of another branch', () => {
    // .claude/rules/api.md: another branch's id and an unknown one are 404 and change nothing.
    it('answers 404 for a student of another branch and an unknown one on every route, with nothing written', async () => {
      const there = await student(t.south);
      const link = await madeFor(there.id, t.south);
      const before = await snapshot();
      for (const id of [there.id, UNKNOWN]) {
        for (const cookie of [t.admin, t.vicePrincipal]) {
          refusedWith(await linkOf(id, cookie), 404, 'not_found');
          refusedWith(await replace(id, link.id, cookie), 404, 'not_found');
          refusedWith(await switchOff(id, link.id, cookie), 404, 'not_found');
        }
      }
      expect(await snapshot()).toEqual(before);
    });

    it('answers 404 for a ticked student of another branch and an unknown one, with nothing written or logged', async () => {
      const here = await student();
      const there = await student(t.south);
      await madeFor(there.id, t.south);
      const before = await snapshot();
      for (const id of [there.id, UNKNOWN]) {
        for (const cookie of [t.admin, t.vicePrincipal]) {
          refusedWith(await make([here.id, id], cookie), 404, 'not_found');
          refusedWith(await qrCodes([here.id, id], cookie), 404, 'not_found');
          const file = await list([here.id, id], cookie);
          expect(file.status).toBe(404);
        }
      }
      expect(await snapshot()).toEqual(before);
    });

    it('answers 404 for a link of another branch, of another student and an unknown one, with nothing written', async () => {
      const here = await student();
      await madeFor(here.id);
      const neighbour = await student();
      const neighbourLink = await madeFor(neighbour.id);
      const there = await student(t.south);
      const thereLink = await madeFor(there.id, t.south);
      const before = await snapshot();
      for (const linkId of [thereLink.id, neighbourLink.id, UNKNOWN]) {
        refusedWith(await replace(here.id, linkId), 404, 'not_found');
        refusedWith(await switchOff(here.id, linkId), 404, 'not_found');
      }
      expect(await snapshot()).toEqual(before);
    });
  });

  it('is refused to roles outside the area, before anything is read', async () => {
    const one = await student();
    const link = await madeFor(one.id);
    const before = await snapshot();
    for (const cookie of [t.principal, t.teacher]) {
      refusedWith(await make([one.id], cookie), 403, 'permission_denied');
      refusedWith(await linkOf(one.id, cookie), 403, 'permission_denied');
      refusedWith(await replace(one.id, link.id, cookie), 403, 'permission_denied');
      refusedWith(await switchOff(one.id, link.id, cookie), 403, 'permission_denied');
      refusedWith(await qrCodes([one.id], cookie), 403, 'permission_denied');
      expect((await list([one.id], cookie)).status).toBe(403);
    }
    expect(await snapshot()).toEqual(before);
  });
});
