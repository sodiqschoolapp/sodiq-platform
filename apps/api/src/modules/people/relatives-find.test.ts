import { relativeMatchesSchema } from '@sodiq/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions } from '../../database/transactions.js';
import { dayTemplatesKit, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { familyKit, type FamilyKit } from '../../testing/family-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';

// All names and phones are invented. Task 11.32; docs/spec/04-people.md,
// Close relatives, Adding a relative: "One search field finds an existing
// relative of the whole school, by any words of the name (in Latin or
// Cyrillic letters) or by the phone from 4 digits. Each result shows the
// name, the full phone, and each linked child's first name, class and
// branch"; edge/close-relatives, the branch row (the exception, approved by
// the owner with the spec change of 30 November 2026, item 5).
describe('the search of relatives (task 11.32)', () => {
  let t: DayTemplatesKit;
  let f: FamilyKit;
  let southName: string;

  const find = (q: string, cookie: string, branch = '') =>
    t.get(`/api/people/relatives/find?q=${encodeURIComponent(q)}`, branch || t.north, cookie);

  async function found(q: string, cookie = '') {
    const response = await find(q, cookie || t.vicePrincipal);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return relativeMatchesSchema.parse(response.body);
  }

  async function signedIn(first: string, last: string, role: string) {
    const browser = await t.kit.fullSession(first, last);
    await t.kit.giveRole(browser.account.id, { role: role as never, branchId: t.north });
    return browser.cookie;
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    f = familyKit(t, 3100000);
    await f.years();
    southName = (
      await t.database.migrator
        .selectFrom('branches')
        .select('name')
        .where('id', '=', t.south)
        .executeTakeFirstOrThrow()
    ).name;
  });

  afterAll(async () => {
    await t.close();
  });

  it('finds a relative of another branch by the words of the name, with each child', async () => {
    const number = f.phone();
    const created = await f.student(
      [f.newRelative(number, { fullName: 'Shahnoza Rahimova' })],
      t.south,
      { firstName: 'Zarina' },
    );
    const classId = created.class?.id;
    const klass = await t.database.migrator
      .selectFrom('classes')
      .select(['grade', 'name'])
      .where('id', '=', classId ?? '')
      .executeTakeFirstOrThrow();
    const answer = await found('rahimova shah');
    const item = answer.items.find((one) => one.fullName === 'Shahnoza Rahimova');
    expect(item).toEqual({
      id: expect.any(String) as string,
      fullName: 'Shahnoza Rahimova',
      phone: number,
      archived: false,
      // The first name, the class and the branch: no surname, no id, no UID (decision 2).
      children: [
        {
          firstName: 'Zarina',
          class: { grade: klass.grade, name: klass.name },
          branchName: southName,
          responsible: true,
        },
      ],
    });
    expect(JSON.stringify(answer)).not.toContain(created.id);
    expect(JSON.stringify(answer)).not.toContain(created.uid);
    expect(JSON.stringify(answer)).not.toContain(created.lastName);

    // Cyrillic typed for a Latin name, and the words in any order.
    const cyrillic = await found('Рахимова Шахноза');
    expect(cyrillic.items.map((one) => one.fullName)).toContain('Shahnoza Rahimova');
  });

  it('lists a child who left with no class, and tells which children have another responsible relative', async () => {
    const number = f.phone();
    const first = await f.student(
      [f.newRelative(number, { fullName: 'Robiya Nurmatova' })],
      t.north,
      {
        firstName: 'Lola',
      },
    );
    const relativeId = (await f.links(first.id))[0]?.relative_id ?? '';
    // A brother whose responsible relative is his father; this relative is linked as a record.
    await f.student(
      [
        f.newRelative(null, { fullName: 'Akmal Nurmatov', relationship: 'father' }),
        f.existing(relativeId, number, false),
      ],
      t.north,
      { firstName: 'Timur' },
    );
    const left = await t.post(
      `/api/people/students/${first.id}/leaving`,
      t.north,
      { lastDay: '2026-10-01', reason: 'The family moves.', version: first.version },
      t.vicePrincipal,
    );
    expect(left.status, JSON.stringify(left.body)).toBe(200);
    const item = (await found('nurmatova robiya')).items[0];
    expect(item?.children).toEqual([
      {
        firstName: 'Lola',
        class: null,
        branchName: expect.any(String) as string,
        responsible: true,
      },
      {
        firstName: 'Timur',
        class: expect.objectContaining({ grade: 7 }) as unknown,
        branchName: expect.any(String) as string,
        responsible: false,
      },
    ]);
  });

  it('finds by the phone from 4 digits, never by 3', async () => {
    const number = f.phone();
    await f.student([f.newRelative(number, { fullName: 'Nodira Saidova' })], t.south);
    const lastFour = number.slice(-4);
    expect((await found(lastFour)).items.map((one) => one.phone)).toContain(number);
    expect(
      (await found(`${number.slice(-7, -4)} ${lastFour}`)).items.map((one) => one.phone),
    ).toContain(number);
    const three = await found(number.slice(-3));
    expect(three.items.map((one) => one.phone)).not.toContain(number);
  });

  it('finds a relative with no phone by name', async () => {
    await f.student([f.newRelative(null, { fullName: 'Feruza Qodirova' })], t.north);
    expect((await found('qodirova feruza')).items).toMatchObject([
      { fullName: 'Feruza Qodirova', phone: null },
    ]);
  });

  it('finds an archived relative, and linking it restores it', async () => {
    const number = f.phone();
    const first = await f.student(
      [f.newRelative(number, { fullName: 'Gavhar Tursunova' })],
      t.south,
    );
    const [link] = await f.links(first.id);
    const relativeId = link?.relative_id ?? '';
    const unlinked = await t.post(
      `/api/people/students/${first.id}/relatives/${relativeId}/unlink`,
      t.south,
      { newMainContactId: null },
    );
    expect(unlinked.status, JSON.stringify(unlinked.body)).toBe(200);
    const answer = await found('tursunova gavhar');
    expect(answer.items).toEqual([
      { id: relativeId, fullName: 'Gavhar Tursunova', phone: number, archived: true, children: [] },
    ]);
    const linked = await f.student([f.existing(relativeId, number, true)], t.north, {
      cookie: t.vicePrincipal,
    });
    expect((await f.links(linked.id))[0]?.relative_id).toBe(relativeId);
    const row = await t.database.migrator
      .selectFrom('relatives')
      .select('archived_at')
      .where('id', '=', relativeId)
      .executeTakeFirstOrThrow();
    expect(row.archived_at).toBeNull();
    expect((await t.entries('relative.link', relativeId)).at(-1)).toMatchObject({
      branch_id: t.north,
    });
  });

  it('leaves a merged record out', async () => {
    const number = f.phone();
    const created = await f.student(
      [
        f.newRelative(number, { fullName: 'Lola Ahmedova' }),
        f.newRelative(null, { fullName: 'Lola Ahmedova', mainContact: false }),
      ],
      t.north,
    );
    const links = await f.links(created.id);
    const kept = links.find((one) => one.main_contact)?.relative_id ?? '';
    const gone = links.find((one) => !one.main_contact)?.relative_id ?? '';
    const merged = await t.post(`/api/people/relatives/${kept}/merge`, t.north, {
      otherId: gone,
      thisPhone: number,
      otherPhone: null,
      phoneOf: 'this',
      nameOf: 'this',
    });
    expect(merged.status, JSON.stringify(merged.body)).toBe(200);
    expect((await found('ahmedova lola')).items.map((one) => one.id)).toEqual([kept]);
  });

  it('answers at most eight with "more"', async () => {
    for (let index = 0; index < 9; index += 1) {
      await f.student([f.newRelative(null, { fullName: 'Oydin Xolmatova' })], t.north);
    }
    const answer = await found('xolmatova oydin');
    expect(answer.items).toHaveLength(8);
    expect(answer.more).toBe(true);
  });

  it('is for the Super Admin and the Academic Vice Principal, the roles that add relatives', async () => {
    expect((await find('rahimova', t.admin)).status).toBe(200);
    expect((await find('rahimova', t.vicePrincipal)).status).toBe(200);
    for (const cookie of [
      t.teacher,
      t.principal,
      await signedIn('Sardor', 'Aliyev', 'tutor'),
      await signedIn('Bekzod', 'Aliyev', 'head_tutor'),
    ]) {
      const refused = await find('rahimova', cookie);
      expect(refused.status).toBe(403);
      expect(errorCode(refused)).toBe('permission_denied');
    }
  });

  it('refuses a text shorter than two letters and an unknown field', async () => {
    expect((await find('r', t.admin)).status).toBe(400);
    const extra = await t.get('/api/people/relatives/find?q=rahimova&all=1', t.north, t.admin);
    expect(extra.status).toBe(400);
  });
});

// The readers of 0196 and 0197 themselves (task 11.32; review correction 1):
// who may call them, every column they answer, the class on each child's own
// branch date, and the brothers and sisters of another branch without an id.
describe('the readers of the search and of the brothers and sisters', () => {
  let t: DayTemplatesKit;
  let f: FamilyKit;
  let transactions: Transactions;

  beforeAll(async () => {
    t = await dayTemplatesKit();
    f = familyKit(t, 3300000);
    await f.years();
    transactions = t.app.get(Transactions);
  });

  afterAll(async () => {
    await t.close();
  });

  it('are executed by the application only', async () => {
    const found = await sql<{ routine_name: string; grantee: string }>`
      select routine_name, grantee from information_schema.routine_privileges
      where routine_name in ('relatives_found', 'relative_children', 'relative_for_link', 'relative_family')
        and privilege_type = 'EXECUTE'
      order by routine_name, grantee
    `.execute(t.database.migrator);
    const owner = await sql<{ owner: string }>`select current_user as owner`.execute(
      t.database.migrator,
    );
    const grantees = new Set(found.rows.map((row) => row.grantee));
    grantees.delete(owner.rows[0]?.owner ?? '');
    expect([...grantees]).toEqual(['sodiq_app']);
    expect(new Set(found.rows.map((row) => row.routine_name)).size).toBe(4);
  });

  it('answer the first name, the class on the branch date and the branch, and nothing else', async () => {
    const created = await f.student(
      [f.newRelative(null, { fullName: 'Sevara Olimova' })],
      t.south,
      {
        firstName: 'Sevara',
      },
    );
    const relativeId = (await f.links(created.id))[0]?.relative_id ?? '';
    const children = (at: string) =>
      transactions.run(
        [t.north],
        async (transaction) =>
          (
            await sql<Record<string, unknown>>`
            select * from relative_children(${[relativeId]}::uuid[], ${at}::timestamptz)
          `.execute(transaction)
          ).rows,
      );
    // 01:00 on 2 September in Tashkent, still 1 September in UTC: the class starts that day.
    const inClass = await children('2026-09-01T20:00:00Z');
    expect(inClass).toEqual([
      {
        relative_id: relativeId,
        first_name: 'Sevara',
        grade: 7,
        class_name: expect.any(String) as string,
        branch_name: expect.any(String) as string,
        responsible: true,
      },
    ]);
    // 23:00 on 1 September in Tashkent: no class yet.
    expect((await children('2026-09-01T18:00:00Z'))[0]).toMatchObject({
      grade: null,
      class_name: null,
    });

    const matched = await transactions.run(
      [t.north],
      async (transaction) =>
        (
          await sql<Record<string, unknown>>`
          select * from relatives_found(${['olimova']}::text[], '', 9)
        `.execute(transaction)
        ).rows,
    );
    expect(matched).toEqual([
      {
        id: relativeId,
        full_name: 'Sevara Olimova',
        name_key: expect.any(String) as string,
        phone: null,
        archived: false,
      },
    ]);
  });

  it('give a brother or sister of another branch without an id, and nothing for a student of another branch', async () => {
    const number = f.phone();
    const north = await f.student([f.newRelative(number, { fullName: 'Hilola Saidova' })], t.north);
    const mother = (await f.links(north.id))[0]?.relative_id ?? '';
    const south = await f.student([f.existing(mother, number, true)], t.south);
    const family = (studentId: string) =>
      transactions.run(
        [t.north],
        async (transaction) =>
          (
            await sql<Record<string, unknown>>`
            select * from relative_family(${studentId}::uuid, ${'2026-10-10T18:00:00Z'}::timestamptz)
          `.execute(transaction)
          ).rows,
      );
    expect(await family(north.id)).toEqual([
      {
        student_id: null,
        branch_id: t.south,
        branch_name: expect.any(String) as string,
        main_relative_id: mother,
        linked_relative_ids: [mother],
      },
    ]);
    expect(await family(south.id)).toEqual([]);
  });
});
