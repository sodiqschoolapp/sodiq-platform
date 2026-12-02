import { randomUUID } from 'node:crypto';
import {
  familySwitchSchema,
  REQUEST_KEY_HEADER,
  splitFamiliesSchema,
  type SplitFamilies,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions } from '../../database/transactions.js';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { familyKit, type FamilyKit } from '../../testing/family-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';

// All names and phones are invented. Task 11.33; edge/close-relatives,
// "Brothers and sisters have different responsible relatives": "The Super
// Admin sees every family whose main contacts differ and a proposed
// responsible relative for each ... one confirm makes the chosen relative the
// main contact of every child of each family, each changed link audited. The
// Academic Vice Principal fixes the families with a child in their branch one
// at a time. A family with no relative common to all children is listed apart
// until one is linked."
describe('brothers and sisters under one responsible relative (task 11.33)', () => {
  let t: DayTemplatesKit;
  let f: FamilyKit;
  let southName: string;
  let accounts = 0;

  const PATH = '/api/people/families';

  const list = (cookie = '', branch = '') => t.get(PATH, branch || t.north, cookie || t.admin);

  const confirm = (body: object, cookie = '', branch = '', key: string = randomUUID()) =>
    request(t.kit.server)
      .post(`${PATH}/confirm`)
      .set('Cookie', cookie || t.admin)
      .set('X-Branch-Id', branch || t.north)
      .set(REQUEST_KEY_HEADER, key)
      .send(body);

  async function listed(cookie = '', branch = ''): Promise<SplitFamilies> {
    const response = await list(cookie, branch);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return splitFamiliesSchema.parse(response.body);
  }

  const refused = (response: { status: number; body: unknown }, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response as never)).toBe(code);
  };

  /** The family of a student in an answer, among the families and those apart. */
  const familyOf = (answer: SplitFamilies, studentId: string) =>
    [...answer.families, ...answer.apart].find((family) =>
      family.students.some((child) => child.id === studentId),
    );

  async function mainOf(studentId: string): Promise<string> {
    const mains = (await f.links(studentId)).filter((link) => link.main_contact);
    expect(mains).toHaveLength(1);
    return mains[0]?.relative_id ?? '';
  }

  /** The entries of this task (`via: family_fix`) of one relative. */
  async function fixEntries(relativeId: string) {
    return (await t.entries('relative.link_edit', relativeId)).filter(
      (entry) => (entry.details as { via?: string } | null)?.via === 'family_fix',
    );
  }

  async function bothBranches() {
    return { north: await f.rowsOfBranch(t.north), south: await f.rowsOfBranch(t.south) };
  }

  /** A Parent account for a relative, with a password of its own or not, and an open chat or not. */
  async function parentAccount(
    relativeId: string,
    values: { ownPassword: boolean; chatAt?: Date },
  ): Promise<string> {
    accounts += 1;
    const at = new Date('2026-10-01T08:00:00Z');
    const letters = String(accounts)
      .padStart(3, '0')
      .replace(/\d/g, (digit) => 'abcdefghij'.charAt(Number(digit)));
    const account = await t.database.migrator
      .insertInto('accounts')
      .values({
        login: `f.family${letters}`,
        password_hash: '$argon2id$v=19$m=19456,t=2,p=1$invented$invented',
        must_change_password: !values.ownPassword,
        password_changed_at: values.ownPassword ? at : null,
        password_expires_at: values.ownPassword ? null : new Date('2026-10-31T08:00:00Z'),
        created_at: at,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await t.database.migrator
      .updateTable('relative_accounts')
      .set({ account_id: account.id, switched_on_at: at })
      .where('relative_id', '=', relativeId)
      .execute();
    if (values.chatAt !== undefined) {
      await t.database.migrator
        .insertInto('telegram_links')
        .values({
          account_id: account.id,
          telegram_user_id: String(7000000 + accounts),
          linked_at: values.chatAt,
        })
        .execute();
    }
    return account.id;
  }

  /**
   * The Done when: a mother responsible for one child and a father for the
   * other, both linked to both. Each child in the branch given.
   */
  async function twoParents(firstBranch = '', secondBranch = '') {
    const motherPhone = f.phone();
    const first = await f.student(
      [
        f.newRelative(motherPhone, { fullName: 'Malika Yusupova' }),
        f.newRelative(null, {
          fullName: 'Rustam Yusupov',
          mainContact: false,
          relationship: 'father',
        }),
      ],
      firstBranch || t.north,
      { firstName: 'Aziza' },
    );
    const links = await f.links(first.id);
    const mother = links.find((link) => link.main_contact)?.relative_id ?? '';
    const father = links.find((link) => !link.main_contact)?.relative_id ?? '';
    const second = await f.student(
      [f.existing(father, null, true), f.existing(mother, motherPhone, false)],
      secondBranch || t.north,
      { firstName: 'Bobur' },
    );
    return { first, second, mother, father, motherPhone };
  }

  /**
   * A chain with no relative common to all: A with the mother M, X with M and
   * the father F, B with F (plan review correction 1).
   */
  async function chain(middleBranch = '') {
    const motherPhone = f.phone();
    const a = await f.student(
      [f.newRelative(motherPhone, { fullName: 'Nodira Saidova' })],
      t.north,
      {
        firstName: 'Anvar',
      },
    );
    const mother = await mainOf(a.id);
    const x = await f.student(
      [
        f.existing(mother, motherPhone, true),
        f.newRelative(null, {
          fullName: 'Sardor Saidov',
          mainContact: false,
          relationship: 'father',
        }),
      ],
      middleBranch || t.north,
      { firstName: 'Xurshid' },
    );
    const father = (await f.links(x.id)).find((link) => !link.main_contact)?.relative_id ?? '';
    const b = await f.student([f.existing(father, null, true)], t.north, { firstName: 'Bekzod' });
    return { a, x, b, mother, father };
  }

  async function signedIn(
    first: string,
    last: string,
    roles: { role: string; branchId?: string }[],
  ) {
    const browser = await t.kit.completeSession(first, last);
    const ids: string[] = [];
    for (const held of roles) {
      ids.push(
        (
          await t.kit.giveRole(browser.account.id, {
            role: held.role as never,
            ...(held.branchId === undefined ? {} : { branchId: held.branchId }),
          })
        ).id,
      );
    }
    return { cookie: browser.cookie, assignmentIds: ids };
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    f = familyKit(t, 3300000);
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

  describe('the list', () => {
    it('proposes the mother who signed in over the father who has not, and the confirm makes her the main contact of both (the Done when)', async () => {
      const { first, second, mother, father } = await twoParents();
      await parentAccount(mother, { ownPassword: true });
      await parentAccount(father, { ownPassword: false });
      const family = familyOf(await listed(), first.id);
      expect(family?.proposedRelativeId).toBe(mother);
      expect(family?.students.map((child) => child.id).sort()).toEqual(
        [first.id, second.id].sort(),
      );
      expect(family?.relatives.map((one) => [one.id, one.common, one.responsibleFor])).toEqual(
        expect.arrayContaining([
          [mother, true, 1],
          [father, true, 1],
        ]),
      );
      expect(family?.canConfirm).toBe(true);

      const response = await confirm({
        families: [{ studentIds: [first.id, second.id], relativeId: mother }],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(familyOf(splitFamiliesSchema.parse(response.body), first.id)).toBeUndefined();
      expect(await mainOf(first.id)).toBe(mother);
      expect(await mainOf(second.id)).toBe(mother);
      // The father stays linked to both, as a record (decision 6).
      expect((await f.links(second.id)).map((link) => link.relative_id)).toContain(father);
      // Only the second child changed: one entry for the mother and one for the father.
      const motherEntries = await fixEntries(mother);
      expect(motherEntries).toHaveLength(1);
      expect(motherEntries[0]).toMatchObject({
        branch_id: t.north,
        old_value: { mainContact: false, studentId: second.id },
        new_value: { mainContact: true, studentId: second.id },
      });
      const fatherEntries = await fixEntries(father);
      expect(fatherEntries).toHaveLength(1);
      expect(fatherEntries[0]).toMatchObject({
        old_value: { mainContact: true, studentId: second.id },
        new_value: { mainContact: false, studentId: second.id },
      });
    });

    it('takes another relative linked to every child in place of the proposal', async () => {
      const { first, second, mother, father } = await twoParents();
      await parentAccount(mother, { ownPassword: true });
      expect(familyOf(await listed(), first.id)?.proposedRelativeId).toBe(mother);
      const response = await confirm({
        families: [{ studentIds: [first.id, second.id], relativeId: father }],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await mainOf(first.id)).toBe(father);
      expect(await mainOf(second.id)).toBe(father);
    });

    it('proposes the one whose chat was linked first when neither has a password of its own', async () => {
      const { first, mother, father } = await twoParents();
      await parentAccount(mother, { ownPassword: false, chatAt: new Date('2026-11-10T08:00:00Z') });
      await parentAccount(father, { ownPassword: false, chatAt: new Date('2026-11-05T08:00:00Z') });
      expect(familyOf(await listed(), first.id)?.proposedRelativeId).toBe(father);
    });

    it('lists a family with no common relative apart, and a confirm of it changes nothing', async () => {
      const { a, x, b, mother } = await chain();
      const answer = await listed();
      const family = familyOf(answer, a.id);
      expect(answer.apart).toContain(family);
      expect(family?.students.map((child) => child.id).sort()).toEqual([a.id, x.id, b.id].sort());
      expect(family?.proposedRelativeId).toBeNull();
      expect(family?.canConfirm).toBe(false);
      const before = await bothBranches();
      refused(
        await confirm({ families: [{ studentIds: [a.id, x.id, b.id], relativeId: mother }] }),
        409,
        'families_changed',
      );
      expect(await bothBranches()).toEqual(before);
    });

    it('does not list a family whose main contacts are one', async () => {
      const motherPhone = f.phone();
      const one = await f.student(
        [f.newRelative(motherPhone, { fullName: 'Zarina Olimova' })],
        t.north,
      );
      const mother = await mainOf(one.id);
      const two = await f.student([f.existing(mother, motherPhone, true)], t.north);
      const answer = await listed();
      expect(familyOf(answer, one.id)).toBeUndefined();
      expect(familyOf(answer, two.id)).toBeUndefined();
    });

    it('hides from the Academic Vice Principal of another branch a family with no child there', async () => {
      const { first } = await twoParents();
      const southVice = await signedIn('Feruza', 'Qodirova', [
        { role: 'academic_vice_principal', branchId: t.south },
      ]);
      expect(familyOf(await listed(southVice.cookie, t.south), first.id)).toBeUndefined();
      // The Academic Vice Principal of the family's branch sees it.
      expect(familyOf(await listed(t.vicePrincipal), first.id)?.canConfirm).toBe(true);
    });

    it('shows the Academic Vice Principal a family across branches with the other child counted, never named', async () => {
      const { a, x, b, mother } = await chain(t.south);
      const response = await list(t.vicePrincipal);
      expect(response.status).toBe(200);
      // No id of the south child anywhere in the answer.
      expect(JSON.stringify(response.body)).not.toContain(x.id);
      const family = familyOf(splitFamiliesSchema.parse(response.body), a.id);
      expect(family?.students.map((child) => child.id).sort()).toEqual([a.id, b.id].sort());
      expect(family?.elsewhere).toEqual([{ branchName: southName, count: 1 }]);
      expect(family?.acrossBranches).toBe(true);
      expect(family?.canConfirm).toBe(false);
      // The chain is one family, and its confirm with the north ids only is refused.
      const before = await bothBranches();
      refused(
        await confirm(
          { families: [{ studentIds: [a.id, b.id], relativeId: mother }] },
          t.vicePrincipal,
        ),
        403,
        'family_across_branches',
      );
      expect(await bothBranches()).toEqual(before);
      // The Super Admin reads it whole.
      const whole = familyOf(await listed(), a.id);
      expect(whole?.students.map((child) => child.id).sort()).toEqual([a.id, x.id, b.id].sort());
      expect(whole?.elsewhere).toEqual([]);
    });

    it('refuses the Academic Vice Principal a family across branches with a common relative', async () => {
      const { first, mother } = await twoParents(t.north, t.south);
      const family = familyOf(await listed(t.vicePrincipal), first.id);
      expect(family?.proposedRelativeId).not.toBeNull();
      expect(family?.canConfirm).toBe(false);
      refused(
        await confirm(
          { families: [{ studentIds: [first.id], relativeId: mother }] },
          t.vicePrincipal,
        ),
        403,
        'family_across_branches',
      );
      expect(await mainOf(first.id)).toBe(mother);
    });
  });

  describe('the confirm', () => {
    it('refuses the Academic Vice Principal two families at once', async () => {
      const one = await twoParents();
      const two = await twoParents();
      const before = await bothBranches();
      refused(
        await confirm(
          {
            families: [
              { studentIds: [one.first.id, one.second.id], relativeId: one.mother },
              { studentIds: [two.first.id, two.second.id], relativeId: two.mother },
            ],
          },
          t.vicePrincipal,
        ),
        403,
        'families_one_at_a_time',
      );
      expect(await bothBranches()).toEqual(before);
      // One at a time is allowed.
      const response = await confirm(
        { families: [{ studentIds: [one.first.id, one.second.id], relativeId: one.mother }] },
        t.vicePrincipal,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await mainOf(one.second.id)).toBe(one.mother);
    });

    it('lets an account with both roles confirm several families and one across branches through its Super Admin assignment', async () => {
      const both = await signedIn('Dilnoza', 'Rahimova', [
        { role: 'academic_vice_principal', branchId: t.north },
        { role: 'super_admin' },
      ]);
      const superAdminAssignment = both.assignmentIds[1] ?? '';
      const one = await twoParents();
      const across = await twoParents(t.north, t.south);
      // A family of three where the mother is already the main contact of two: one child changes.
      const three = await twoParents();
      const third = await f.student(
        [f.existing(three.mother, three.motherPhone, true), f.existing(three.father, null, false)],
        t.north,
        { firstName: 'Charos' },
      );
      const response = await confirm(
        {
          families: [
            { studentIds: [one.first.id, one.second.id], relativeId: one.mother },
            { studentIds: [across.first.id, across.second.id], relativeId: across.mother },
            {
              studentIds: [three.first.id, three.second.id, third.id],
              relativeId: three.mother,
            },
          ],
        },
        both.cookie,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      for (const id of [one.first.id, one.second.id]) {
        expect(await mainOf(id)).toBe(one.mother);
      }
      for (const id of [across.first.id, across.second.id]) {
        expect(await mainOf(id)).toBe(across.mother);
      }
      for (const id of [three.first.id, three.second.id, third.id]) {
        expect(await mainOf(id)).toBe(three.mother);
      }
      // Exactly one pair of entries per changed link, none for a child already under the mother.
      for (const family of [one, across, three]) {
        const entries = await fixEntries(family.mother);
        expect(
          entries.map((entry) => (entry.new_value as { studentId: string }).studentId),
        ).toEqual([family.second.id]);
        expect(await fixEntries(family.father)).toHaveLength(1);
      }
      // The south child's entries are in the south branch and name the Super Admin assignment.
      const southEntry = (await fixEntries(across.mother))[0];
      expect(southEntry).toMatchObject({ branch_id: t.south, assignment_id: superAdminAssignment });
      // A north entry of a confirm beyond the Academic Vice Principal's rights names it too.
      expect((await fixEntries(one.mother))[0]).toMatchObject({
        branch_id: t.north,
        assignment_id: superAdminAssignment,
      });
    });

    it('refuses a body that names a child in two families', async () => {
      const { first, second, mother, father } = await twoParents();
      const before = await bothBranches();
      const response = await confirm({
        families: [
          { studentIds: [first.id, second.id], relativeId: mother },
          { studentIds: [first.id, second.id], relativeId: father },
        ],
      });
      refused(response, 400, 'validation_failed');
      expect(await bothBranches()).toEqual(before);
    });

    it('changes nothing in any family when one of them changed since the read', async () => {
      const one = await twoParents();
      const stale = await twoParents(t.north, t.south);
      // The second family is fixed by hand meanwhile: its main contacts no longer differ.
      await t.database.migrator.transaction().execute(async (transaction) => {
        await transaction
          .updateTable('student_relatives')
          .set({ main_contact: false })
          .where('student_id', '=', stale.second.id)
          .where('relative_id', '=', stale.father)
          .execute();
        await transaction
          .updateTable('student_relatives')
          .set({ main_contact: true })
          .where('student_id', '=', stale.second.id)
          .where('relative_id', '=', stale.mother)
          .execute();
      });
      const before = await bothBranches();
      refused(
        await confirm({
          families: [
            { studentIds: [one.first.id, one.second.id], relativeId: one.mother },
            { studentIds: [stale.first.id, stale.second.id], relativeId: stale.mother },
          ],
        }),
        409,
        'families_changed',
      );
      expect(await bothBranches()).toEqual(before);
      expect(await mainOf(one.second.id)).toBe(one.father);
    });

    it('answers families_changed when a child joined the family since the read', async () => {
      const { first, second, mother, motherPhone } = await twoParents();
      await f.student([f.existing(mother, motherPhone, true)], t.north, { firstName: 'Dilshod' });
      refused(
        await confirm({ families: [{ studentIds: [first.id, second.id], relativeId: mother }] }),
        409,
        'families_changed',
      );
      expect(await mainOf(second.id)).not.toBe(mother);
    });

    it('answers 404 for a student of another branch, an unknown one and an unknown or unlinked relative, with both branches unchanged', async () => {
      const { first, second, mother } = await twoParents();
      const southChild = await twoParents(t.south, t.south);
      const stranger = await twoParents();
      const before = await bothBranches();
      const bodies = [
        // The Academic Vice Principal of north names a south student.
        { studentIds: [first.id, southChild.first.id], relativeId: mother },
        { studentIds: [first.id, UNKNOWN], relativeId: mother },
        { studentIds: [first.id, second.id], relativeId: UNKNOWN },
        // A relative of another family, linked to no child of this one.
        { studentIds: [first.id, second.id], relativeId: stranger.mother },
        // A relative linked to children of another branch only.
        { studentIds: [first.id, second.id], relativeId: southChild.mother },
      ];
      for (const body of bodies) {
        refused(await confirm({ families: [body] }, t.vicePrincipal), 404, 'not_found');
      }
      // The Super Admin, too, for an unknown student and relative.
      refused(
        await confirm({ families: [{ studentIds: [first.id, UNKNOWN], relativeId: mother }] }),
        404,
        'not_found',
      );
      refused(
        await confirm({ families: [{ studentIds: [first.id, second.id], relativeId: UNKNOWN }] }),
        404,
        'not_found',
      );
      expect(await bothBranches()).toEqual(before);
    });

    it('answers a repeat of the key with the stored list, refuses it from another account and checks every repeat again', async () => {
      const { first, second, mother } = await twoParents();
      const body = { families: [{ studentIds: [first.id, second.id], relativeId: mother }] };
      const key = randomUUID();
      const once = await confirm(body, t.vicePrincipal, '', key);
      expect(once.status, JSON.stringify(once.body)).toBe(200);
      const again = await confirm(body, t.vicePrincipal, '', key);
      expect(again.status).toBe(200);
      expect(again.body).toEqual(once.body);
      expect(await fixEntries(mother)).toHaveLength(1);
      refused(await confirm(body, t.admin, '', key), 409, 'request_key_reused');
      // A repeat with an id of another branch is 404, from a refused role 403.
      const south = await twoParents(t.south, t.south);
      refused(
        await confirm(
          {
            families: [{ studentIds: [south.first.id, south.second.id], relativeId: south.mother }],
          },
          t.vicePrincipal,
          '',
          key,
        ),
        404,
        'not_found',
      );
      // A repeat with an unknown student, an unknown relative and a relative of another branch.
      for (const repeat of [
        { studentIds: [first.id, UNKNOWN], relativeId: mother },
        { studentIds: [first.id, second.id], relativeId: UNKNOWN },
        { studentIds: [first.id, second.id], relativeId: south.mother },
      ]) {
        refused(await confirm({ families: [repeat] }, t.vicePrincipal, '', key), 404, 'not_found');
      }
      refused(await confirm(body, t.principal, '', key), 403, 'permission_denied');
      refused(await confirm(body, t.teacher, '', key), 403, 'permission_denied');
    });

    it('is refused to the Principal and the Teacher, and the list too', async () => {
      const { first, second, mother } = await twoParents();
      for (const cookie of [t.principal, t.teacher]) {
        refused(await list(cookie), 403, 'permission_denied');
        refused(
          await confirm(
            { families: [{ studentIds: [first.id, second.id], relativeId: mother }] },
            cookie,
          ),
          403,
          'permission_denied',
        );
      }
    });
  });

  describe('at the same moment as Change responsible', () => {
    /** Waits until the backend of a request is blocked by the held transaction's pid. */
    async function blockedBy(pid: number) {
      for (let tries = 0; tries < 200; tries += 1) {
        const found = await sql<{ n: number }>`
          select count(*)::int as n from pg_stat_activity a
          where a.datname = current_database() and ${pid} = any (pg_blocking_pids(a.pid))
        `.execute(t.database.migrator);
        if ((found.rows[0]?.n ?? 0) > 0) {
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error('The request never waited on the held transaction.');
    }

    /** Holds the two children's rows, does `write` and commits once `release` is called. */
    function hold(ids: string[], write: (transaction: never) => Promise<void>) {
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let pidOf: (pid: number) => void = () => undefined;
      const pid = new Promise<number>((resolve) => {
        pidOf = resolve;
      });
      const done = t.database.migrator.transaction().execute(async (transaction) => {
        const own = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(transaction);
        await transaction
          .selectFrom('students')
          .select('id')
          .where('id', 'in', [...ids].sort())
          .orderBy('id')
          .forUpdate()
          .execute();
        await write(transaction as never);
        pidOf(own.rows[0]?.pid ?? 0);
        await released;
      });
      return { pid, release, done };
    }

    const moveMark = async (
      transaction: { updateTable: DayTemplatesKit['database']['migrator']['updateTable'] },
      studentId: string,
      from: string,
      to: string,
    ) => {
      await transaction
        .updateTable('student_relatives')
        .set({ main_contact: false })
        .where('student_id', '=', studentId)
        .where('relative_id', '=', from)
        .execute();
      await transaction
        .updateTable('student_relatives')
        .set({ main_contact: true })
        .where('student_id', '=', studentId)
        .where('relative_id', '=', to)
        .execute();
    };

    it('Change responsible first: the confirm waits and answers families_changed', async () => {
      const { first, second, mother, father } = await twoParents();
      // Change responsible on the first child moves its mark from the mother to the father.
      const held = hold([first.id, second.id], (transaction) =>
        moveMark(transaction, first.id, mother, father),
      );
      const pid = await held.pid;
      const waiting = new Promise<{ status: number; body: unknown }>((resolve, reject) => {
        confirm({ families: [{ studentIds: [first.id, second.id], relativeId: mother }] }).then(
          resolve,
          reject,
        );
      });
      await blockedBy(pid);
      held.release();
      await held.done;
      refused(await waiting, 409, 'families_changed');
      expect(await mainOf(first.id)).toBe(father);
      expect(await mainOf(second.id)).toBe(father);
    });

    it('the confirm first: Change responsible waits and answers relatives_changed', async () => {
      const { first, second, mother, father } = await twoParents();
      // The preview of Change responsible on the first child to the father: the mother is
      // responsible for no brother or sister, so "for them too" lists none.
      const held = hold([first.id, second.id], (transaction) =>
        moveMark(transaction, second.id, father, mother),
      );
      const pid = await held.pid;
      const waiting = new Promise<{ status: number; body: unknown }>((resolve, reject) => {
        t.post(
          `/api/people/students/${first.id}/relatives/responsible`,
          t.north,
          {
            to: { kind: 'linked', relativeId: father },
            previous: 'keep',
            forSiblings: true,
            seen: [],
          },
          t.vicePrincipal,
        ).then(resolve, reject);
      });
      await blockedBy(pid);
      held.release();
      await held.done;
      refused(await waiting, 409, 'relatives_changed');
      expect(await mainOf(first.id)).toBe(mother);
      expect(await mainOf(second.id)).toBe(mother);
    });
  });

  describe('only a father, a mother or a guardian makes brothers and sisters (task 11.39)', () => {
    /**
     * Two children, each with a mother of their own as main contact, and one relative linked to
     * both, as `onA` of A and `onB` of B, neither main contact: every other value would make them
     * a family whose main contacts differ (live links, active students), so the relationship
     * alone decides (`edge/close-relatives`, brothers and sisters, owner 2 December 2026).
     */
    async function sharedBy(onA: string, onB: string) {
      const a = await f.student(
        [
          f.newRelative(f.phone(), { fullName: 'Gulnora Tursunova' }),
          f.newRelative(null, {
            fullName: 'Jamshid Tursunov',
            mainContact: false,
            relationship: onA,
          }),
        ],
        t.north,
        { firstName: 'Kamola' },
      );
      const shared = (await f.links(a.id)).find((link) => !link.main_contact)?.relative_id ?? '';
      const b = await f.student(
        [
          f.newRelative(f.phone(), { fullName: 'Shahnoza Olimova' }),
          f.existing(shared, null, false, onB),
        ],
        t.north,
        { firstName: 'Laziz' },
      );
      return { a, b, shared };
    }

    const familyNumbers = async (ids: string[]) => {
      const rows = await t.app.get(Transactions).run(
        [t.north, t.south],
        async (transaction) =>
          (
            await sql<{ student_id: string | null; family_no: number }>`
              select student_id, family_no from family_links(${new Date('2026-11-30T08:00:00Z')})
            `.execute(transaction)
          ).rows,
      );
      return ids.map((id) => rows.find((row) => row.student_id === id)?.family_no);
    };

    for (const [onA, onB] of [
      ['uncle', 'uncle'],
      ['grandmother', 'grandmother'],
      ['brother', 'brother'],
      ['father', 'uncle'],
      ['uncle', 'father'],
      ['guardian', 'other'],
    ]) {
      it(`a relative linked as ${onA} of one and ${onB} of the other joins nothing`, async () => {
        const { a, b } = await sharedBy(onA ?? '', onB ?? '');
        const answer = await listed();
        expect(familyOf(answer, a.id)).toBeUndefined();
        expect(familyOf(answer, b.id)).toBeUndefined();
        expect(await familyNumbers([a.id, b.id])).toEqual([undefined, undefined]);
      });
    }

    for (const [onA, onB] of [
      ['mother', 'mother'],
      ['guardian', 'guardian'],
      ['father', 'guardian'],
    ]) {
      it(`a relative linked as ${onA} of one and ${onB} of the other makes one family`, async () => {
        const { a, b } = await sharedBy(onA ?? '', onB ?? '');
        const family = familyOf(await listed(), a.id);
        expect(family?.students.map((child) => child.id).sort()).toEqual([a.id, b.id].sort());
        const [one, two] = await familyNumbers([a.id, b.id]);
        expect(one).toBeDefined();
        expect(two).toBe(one);
      });
    }

    it('counts in the switch preview only the families of a father, a mother or a guardian', async () => {
      const split = async () => {
        const response = await t.get('/api/people/parent-accounts/family-switch', t.north, t.admin);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        return familySwitchSchema.parse(response.body).splitFamilies;
      };
      const before = await split();
      await sharedBy('uncle', 'uncle');
      await sharedBy('father', 'uncle');
      expect(await split()).toBe(before);
      await sharedBy('mother', 'mother');
      expect(await split()).toBe(before + 1);
    });
  });

  describe('family_links (0200)', () => {
    const read = (branches: string[]) =>
      t.app.get(Transactions).run(
        branches,
        async (transaction) =>
          (
            await sql<Record<string, unknown>>`
            select * from family_links(${new Date('2026-11-30T08:00:00Z')})
          `.execute(transaction)
          ).rows,
      );

    it('answers no id of another branch, and the personal columns only for the branches of the transaction', async () => {
      const { first, second, mother, father } = await twoParents(t.north, t.south);
      await parentAccount(mother, { ownPassword: true, chatAt: new Date('2026-11-02T08:00:00Z') });
      const all = await read([t.north]);
      // No row anywhere names the south child.
      expect(JSON.stringify(all)).not.toContain(second.id);
      const ownRows = all.filter((row) => row.student_id === first.id);
      expect(ownRows).toHaveLength(2);
      const familyNo = ownRows[0]?.family_no;
      const rows = all.filter((row) => row.family_no === familyNo);
      expect(rows).toHaveLength(4);
      const south = rows.filter((row) => row.child_no !== ownRows[0]?.child_no);
      expect(south).toHaveLength(2);
      for (const row of south) {
        expect(row).toMatchObject({
          student_id: null,
          branch_id: t.south,
          first_name: null,
          last_name: null,
          grade: null,
          class_name: null,
        });
      }
      expect(ownRows.every((row) => row.first_name === 'Aziza')).toBe(true);
      // Both relatives are linked to the north child: their ids and columns are given.
      const ofMother = rows.find((row) => row.relative_id === mother);
      expect(ofMother).toMatchObject({ relative_name: 'Malika Yusupova', own_password: true });
      expect(ofMother?.first_chat_at).toEqual(new Date('2026-11-02T08:00:00Z'));
      expect(rows.find((row) => row.relative_id === father)).toMatchObject({
        own_password: false,
        first_chat_at: null,
      });
      // The Super Admin's transaction of every branch reads them all.
      const whole = (await read([t.north, t.south])).filter(
        (row) => row.student_id === first.id || row.student_id === second.id,
      );
      expect(whole).toHaveLength(4);
    });

    it('answers no id of a relative linked to other branches only, and joins a chain into one family', async () => {
      const { a, b, father } = await chain(t.south);
      const rows = await read([t.north]);
      const familyNo = rows.find((row) => row.student_id === a.id)?.family_no;
      expect(rows.find((row) => row.student_id === b.id)?.family_no).toBe(familyNo);
      expect(
        rows.filter((row) => row.family_no === familyNo && row.student_id === null),
      ).toHaveLength(2);
      // The father is linked to B of north, so he is seen.
      expect(rows.find((row) => row.relative_id === father)?.relative_name).toBe('Sardor Saidov');
      const onlySouth = await twoParents(t.south, t.south);
      const fromNorth = JSON.stringify(await read([t.north]));
      for (const id of [
        onlySouth.first.id,
        onlySouth.second.id,
        onlySouth.mother,
        onlySouth.father,
      ]) {
        expect(fromNorth).not.toContain(id);
      }
    });

    it('puts every student in exactly one family: two families and a chain', async () => {
      const one = await twoParents();
      const two = await twoParents();
      const { a, x, b } = await chain();
      const rows = await read([t.north, t.south]);
      const familiesOfStudent = new Map<string, Set<unknown>>();
      for (const row of rows) {
        if (typeof row.student_id !== 'string') continue;
        const set = familiesOfStudent.get(row.student_id) ?? new Set<unknown>();
        set.add(row.family_no);
        familiesOfStudent.set(row.student_id, set);
      }
      // Across every row of the answer, each student has one family number.
      for (const [id, numbers] of familiesOfStudent) {
        expect(numbers.size, id).toBe(1);
      }
      const familyOf = (id: string) => [...(familiesOfStudent.get(id) ?? [])][0];
      expect(familyOf(one.first.id)).toBe(familyOf(one.second.id));
      expect(familyOf(two.first.id)).toBe(familyOf(two.second.id));
      expect(familyOf(one.first.id)).not.toBe(familyOf(two.first.id));
      // The chain A–X–B is one family, apart from the other two.
      expect(familyOf(a.id)).toBe(familyOf(x.id));
      expect(familyOf(b.id)).toBe(familyOf(x.id));
      expect(familyOf(a.id)).not.toBe(familyOf(one.first.id));
      expect(familyOf(a.id)).not.toBe(familyOf(two.first.id));
    });

    it('takes the earliest open chat and leaves an ended one out', async () => {
      const { first, mother } = await twoParents();
      const account = await parentAccount(mother, {
        ownPassword: false,
        chatAt: new Date('2026-11-08T08:00:00Z'),
      });
      await t.database.migrator
        .insertInto('telegram_links')
        .values({
          account_id: account,
          telegram_user_id: String(8000000 + accounts),
          linked_at: new Date('2026-11-01T08:00:00Z'),
          ended_at: new Date('2026-11-03T08:00:00Z'),
          end_reason: 'sign_out',
        })
        .execute();
      const row = (await read([t.north])).find(
        (one) => one.student_id === first.id && one.relative_id === mother,
      );
      expect(row?.first_chat_at).toEqual(new Date('2026-11-08T08:00:00Z'));
    });

    it('is not open to other database roles', async () => {
      const refusedRead = await sql`
        select has_function_privilege('public', 'family_links(timestamptz)', 'execute') as yes
      `.execute(t.database.migrator);
      expect(refusedRead.rows[0]).toEqual({ yes: false });
    });
  });
});
