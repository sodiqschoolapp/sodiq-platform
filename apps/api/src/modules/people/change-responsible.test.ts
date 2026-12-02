import { apiErrorSchema, responsiblePreviewSchema, studentRelativesSchema } from '@sodiq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { familyKit, type FamilyKit } from '../../testing/family-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';

// All names and phones are invented. Task 11.32; docs/spec/04-people.md,
// Close relatives, Change responsible: "One action on the student's Relatives
// tab makes another relative the main contact: one already linked, an
// existing relative found by the search above, or a new one. The previous
// responsible relative stays linked as a record (the default) or is unlinked.
// When the previous one is also responsible for the student's brothers and
// sisters, the action offers 'for them too', ticked by default ... A change of
// main contact that would leave brothers and sisters with different
// responsible relatives shows a warning naming the others; it is not refused."
describe('Change responsible (task 11.32)', () => {
  let t: DayTemplatesKit;
  let f: FamilyKit;
  let southName: string;

  const path = (studentId: string) => `/api/people/students/${studentId}/relatives/responsible`;

  const preview = (studentId: string, relativeId: string | null, cookie = '', branch = '') =>
    t.post(
      `${path(studentId)}/preview`,
      branch || t.north,
      { relativeId },
      cookie || t.vicePrincipal,
    );

  const change = (studentId: string, body: object, cookie = '', branch = '') =>
    t.post(path(studentId), branch || t.north, body, cookie || t.vicePrincipal);

  async function previewed(studentId: string, relativeId: string | null, cookie = '') {
    const response = await preview(studentId, relativeId, cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return responsiblePreviewSchema.parse(response.body);
  }

  const refused = (response: { status: number; body: unknown }, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response as never)).toBe(code);
  };

  /** A student's main contacts: exactly one when the student has relatives. */
  async function mainOf(studentId: string): Promise<string> {
    const mains = (await f.links(studentId)).filter((link) => link.main_contact);
    expect(mains).toHaveLength(1);
    return mains[0]?.relative_id ?? '';
  }

  /**
   * A family: the mother, main contact of Aziza (north), of her brother Bobur
   * (north) and of her sister Charos (south); the father linked to Aziza only.
   */
  async function family() {
    const motherPhone = f.phone();
    const aziza = await f.student(
      [
        f.newRelative(motherPhone, { fullName: 'Malika Karimova' }),
        f.newRelative(null, {
          fullName: 'Jasur Karimov',
          mainContact: false,
          relationship: 'father',
        }),
      ],
      t.north,
      { firstName: 'Aziza' },
    );
    const links = await f.links(aziza.id);
    const mother = links.find((link) => link.main_contact)?.relative_id ?? '';
    const father = links.find((link) => !link.main_contact)?.relative_id ?? '';
    const bobur = await f.student([f.existing(mother, motherPhone, true)], t.north, {
      firstName: 'Bobur',
    });
    const charos = await f.student([f.existing(mother, motherPhone, true)], t.south, {
      firstName: 'Charos',
    });
    return { aziza, bobur, charos, mother, father, motherPhone };
  }

  async function signedIn(first: string, last: string, role: string) {
    const browser = await t.kit.fullSession(first, last);
    await t.kit.giveRole(browser.account.id, { role: role as never, branchId: t.north });
    return browser.cookie;
  }

  beforeAll(async () => {
    t = await dayTemplatesKit();
    f = familyKit(t, 3200000);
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

  describe('the preview', () => {
    it('lists the brothers and sisters of the branch by name and counts the others', async () => {
      const { aziza, bobur, father } = await family();
      const answer = await previewed(aziza.id, father);
      expect(answer.previous.fullName).toBe('Malika Karimova');
      // The father is not linked to Bobur: "for them too" links him anew (correction 4).
      expect(answer.siblings).toEqual([
        expect.objectContaining({ id: bobur.id, firstName: 'Bobur', linksAnew: true }),
      ]);
      expect(answer.siblingsElsewhere).toEqual([{ branchName: southName, count: 1 }]);
      // The warning: Bobur moves with "for them too"; Charos is in another branch.
      expect(answer.split).toEqual([expect.objectContaining({ id: bobur.id, moves: true })]);
      expect(answer.splitElsewhere).toEqual([{ branchName: southName, count: 1, moves: false }]);
    });

    it('names every brother and sister to the Super Admin, in every branch', async () => {
      const { aziza, bobur, charos, father } = await family();
      const answer = await previewed(aziza.id, father, t.admin);
      expect(answer.siblings.map((one) => one.id).sort()).toEqual([bobur.id, charos.id].sort());
      expect(answer.siblings.find((one) => one.id === charos.id)?.branchName).toBe(southName);
      expect(answer.siblingsElsewhere).toEqual([]);
    });

    it('takes a new relative (null) and one found in another branch', async () => {
      const { aziza } = await family();
      expect((await previewed(aziza.id, null)).siblings[0]?.linksAnew).toBe(true);
      const other = await f.student(
        [f.newRelative(null, { fullName: 'Nilufar Saidova' })],
        t.south,
      );
      const otherRelative = (await f.links(other.id))[0]?.relative_id ?? '';
      expect((await previewed(aziza.id, otherRelative)).previous.fullName).toBe('Malika Karimova');
    });

    it('refuses the current main contact and a student with no relative', async () => {
      const { aziza, mother } = await family();
      refused(await preview(aziza.id, mother), 409, 'responsible_same');
      const alone = await f.student([], t.north);
      refused(await preview(alone.id, null), 409, 'responsible_none');
    });

    it('answers 404 for another branch’s and an unknown student, and an unknown relative', async () => {
      const { aziza, charos, father } = await family();
      refused(await preview(charos.id, father), 404, 'not_found');
      refused(await preview(UNKNOWN, father), 404, 'not_found');
      refused(await preview(aziza.id, UNKNOWN), 404, 'not_found');
      // Also for the Super Admin, whose transaction holds every branch.
      refused(await preview(charos.id, father, t.admin), 404, 'not_found');
    });

    it('is refused to the roles that do not edit students', async () => {
      const { aziza, father } = await family();
      for (const cookie of [
        t.teacher,
        t.principal,
        await signedIn('Sardor', 'Aliyev', 'tutor'),
        await signedIn('Bekzod', 'Aliyev', 'head_tutor'),
      ]) {
        refused(await preview(aziza.id, father, cookie), 403, 'permission_denied');
      }
    });
  });

  describe('the change', () => {
    it('makes a linked relative the main contact and keeps the previous one as a record', async () => {
      const { aziza, mother, father } = await family();
      const response = await change(aziza.id, {
        to: { kind: 'linked', relativeId: father },
        previous: 'keep',
        forSiblings: false,
        seen: [],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const tab = studentRelativesSchema.parse(response.body);
      expect(tab.relatives.map((one) => [one.relativeId, one.mainContact])).toEqual([
        [father, true],
        [mother, false],
      ]);
      expect(await mainOf(aziza.id)).toBe(father);
      const edits = await t.entries('relative.link_edit');
      const ofAziza = edits.filter(
        (entry) => (entry.new_value as { studentId?: string }).studentId === aziza.id,
      );
      expect(ofAziza).toEqual([
        expect.objectContaining({
          record_id: father,
          branch_id: t.north,
          new_value: { mainContact: true, studentId: aziza.id },
          details: { via: 'change_responsible' },
        }),
        expect.objectContaining({
          record_id: mother,
          new_value: { mainContact: false, studentId: aziza.id },
          details: { via: 'change_responsible' },
        }),
      ]);
    });

    it('moves the brothers and sisters of the branch with "for them too", linking the new one anew', async () => {
      const { aziza, bobur, charos, father } = await family();
      const seen = (await previewed(aziza.id, father)).siblings.map((one) => one.id);
      const south = await f.rowsOfBranch(t.south);
      const response = await change(aziza.id, {
        to: { kind: 'linked', relativeId: father },
        previous: 'keep',
        forSiblings: true,
        seen,
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await mainOf(bobur.id)).toBe(father);
      // Bobur is linked to his father with the relationship of Aziza's link.
      expect(
        (await f.links(bobur.id)).find((one) => one.relative_id === father)?.relationship,
      ).toBe('father');
      const linked = (await t.entries('relative.link', father)).filter(
        (entry) => (entry.new_value as { studentId?: string }).studentId === bobur.id,
      );
      expect(linked).toEqual([
        expect.objectContaining({ branch_id: t.north, details: { via: 'change_responsible' } }),
      ]);
      // The Academic Vice Principal changes nothing in another branch (decision 1, Look first).
      expect(await mainOf(charos.id)).not.toBe(father);
      expect(await f.rowsOfBranch(t.south)).toEqual(south);
    });

    it('moves a sister of another branch for the Super Admin, with an entry in her branch', async () => {
      const { aziza, bobur, charos, father } = await family();
      const seen = (await previewed(aziza.id, father, t.admin)).siblings.map((one) => one.id);
      const response = await change(
        aziza.id,
        { to: { kind: 'linked', relativeId: father }, previous: 'keep', forSiblings: true, seen },
        t.admin,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await mainOf(bobur.id)).toBe(father);
      expect(await mainOf(charos.id)).toBe(father);
      const linked = (await t.entries('relative.link', father)).filter(
        (entry) => (entry.new_value as { studentId?: string }).studentId === charos.id,
      );
      expect(linked).toEqual([
        expect.objectContaining({ branch_id: t.south, details: { via: 'change_responsible' } }),
      ]);
    });

    it('leaves the brothers and sisters without "for them too"', async () => {
      const { aziza, bobur, mother, father } = await family();
      const response = await change(aziza.id, {
        to: { kind: 'linked', relativeId: father },
        previous: 'keep',
        forSiblings: false,
        seen: [],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await mainOf(bobur.id)).toBe(mother);
    });

    it('refuses a set of brothers and sisters that changed since the preview, writing nothing', async () => {
      const { aziza, bobur, father } = await family();
      const north = await f.rowsOfBranch(t.north);
      refused(
        await change(aziza.id, {
          to: { kind: 'linked', relativeId: father },
          previous: 'keep',
          forSiblings: true,
          seen: [],
        }),
        409,
        'relatives_changed',
      );
      expect(await f.rowsOfBranch(t.north)).toEqual(north);
      expect(await mainOf(bobur.id)).not.toBe(father);
    });

    it('unlinks the previous one, archiving a relative left with no link', async () => {
      const lone = await f.student(
        [
          f.newRelative(null, { fullName: 'Dilnoza Rahimova' }),
          f.newRelative(null, {
            fullName: 'Aziz Rahimov',
            mainContact: false,
            relationship: 'father',
          }),
        ],
        t.north,
      );
      const links = await f.links(lone.id);
      const previous = links.find((one) => one.main_contact)?.relative_id ?? '';
      const next = links.find((one) => !one.main_contact)?.relative_id ?? '';
      const response = await change(lone.id, {
        to: { kind: 'linked', relativeId: next },
        previous: 'unlink',
        forSiblings: false,
        seen: [],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect((await f.links(lone.id)).map((one) => one.relative_id)).toEqual([next]);
      const stored = await t.database.migrator
        .selectFrom('relatives')
        .select('archived_at')
        .where('id', '=', previous)
        .executeTakeFirstOrThrow();
      expect(stored.archived_at).not.toBeNull();
      expect(await t.entries('relative.unlink', previous)).toEqual([
        expect.objectContaining({
          new_value: { studentId: lone.id, newMainContactId: next },
          details: { via: 'change_responsible' },
        }),
      ]);
      const archived = await t.database.migrator
        .selectFrom('audit_log_school')
        .selectAll()
        .where('action', '=', 'relative.archive')
        .where('record_id', '=', previous)
        .execute();
      expect(archived).toEqual([
        expect.objectContaining({ details: { branchId: t.north, via: 'change_responsible' } }),
      ]);
    });

    it('makes a new relative with no phone the main contact', async () => {
      const { aziza, mother } = await family();
      const response = await change(aziza.id, {
        to: {
          kind: 'new',
          relative: { fullName: 'Bahodir Qodirov', phone: null, workplace: '', email: '' },
          relationship: 'guardian',
        },
        previous: 'keep',
        forSiblings: false,
        seen: [],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const main = await mainOf(aziza.id);
      expect(main).not.toBe(mother);
      const tab = studentRelativesSchema.parse(response.body);
      expect(tab.relatives[0]).toMatchObject({
        fullName: 'Bahodir Qodirov',
        phone: null,
        relationship: 'guardian',
        mainContact: true,
        portalAccess: true,
        receivesNotices: true,
      });
    });

    it('makes a relative found in another branch the main contact', async () => {
      const { aziza } = await family();
      const number = f.phone();
      const other = await f.student(
        [f.newRelative(number, { fullName: 'Nilufar Saidova' })],
        t.south,
      );
      const found = (await f.links(other.id))[0]?.relative_id ?? '';
      const response = await change(aziza.id, {
        to: { kind: 'existing', relativeId: found, phone: number, relationship: 'aunt' },
        previous: 'keep',
        forSiblings: false,
        seen: [],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await mainOf(aziza.id)).toBe(found);
      // The phone the search showed has moved meanwhile: refused.
      const { aziza: second } = await family();
      refused(
        await change(second.id, {
          to: { kind: 'existing', relativeId: found, phone: f.phone(), relationship: 'aunt' },
          previous: 'keep',
          forSiblings: false,
          seen: [],
        }),
        409,
        'relative_phone_changed',
      );
    });

    it('refuses the current main contact and a student with no relative, writing nothing', async () => {
      const { aziza, mother } = await family();
      const before = await f.rowsOfBranch(t.north);
      refused(
        await change(aziza.id, {
          to: { kind: 'linked', relativeId: mother },
          previous: 'unlink',
          forSiblings: false,
          seen: [],
        }),
        409,
        'responsible_same',
      );
      expect(await f.rowsOfBranch(t.north)).toEqual(before);
      const alone = await f.student([], t.north);
      const afterAlone = await f.rowsOfBranch(t.north);
      refused(
        await change(alone.id, {
          to: {
            kind: 'new',
            relative: { fullName: 'Bahodir Qodirov', phone: null, workplace: '', email: '' },
            relationship: 'father',
          },
          previous: 'keep',
          forSiblings: false,
          seen: [],
        }),
        409,
        'responsible_none',
      );
      expect(await f.rowsOfBranch(t.north)).toEqual(afterAlone);
    });

    it('answers 404 for ids of another branch or unknown, with both branches unchanged', async () => {
      const { aziza, bobur, charos, father } = await family();
      const bodies = (relativeId: string) => ({
        to: { kind: 'linked', relativeId },
        previous: 'keep',
        forSiblings: false,
        seen: [],
      });
      const southOnly = await f.student(
        [f.newRelative(null, { fullName: 'Nilufar Saidova' })],
        t.south,
      );
      const southRelative = (await f.links(southOnly.id))[0]?.relative_id ?? '';
      const boburOnly = await f.student(
        [f.newRelative(null, { fullName: 'Ulugbek Rasulov' })],
        t.north,
      );
      const otherNorth = (await f.links(boburOnly.id))[0]?.relative_id ?? '';
      const north = await f.rowsOfBranch(t.north);
      const south = await f.rowsOfBranch(t.south);
      for (const [studentId, relativeId, cookie] of [
        [charos.id, father, t.vicePrincipal],
        [charos.id, father, t.admin],
        [UNKNOWN, father, t.vicePrincipal],
        [aziza.id, UNKNOWN, t.vicePrincipal],
        // Linked to another student, not to this one; and a relative of another branch.
        [aziza.id, otherNorth, t.vicePrincipal],
        [aziza.id, southRelative, t.admin],
      ] as const) {
        refused(await change(studentId, bodies(relativeId), cookie), 404, 'not_found');
      }
      refused(
        await change(aziza.id, {
          to: { kind: 'existing', relativeId: UNKNOWN, phone: null, relationship: 'aunt' },
          previous: 'keep',
          forSiblings: false,
          seen: [],
        }),
        404,
        'not_found',
      );
      expect(await f.rowsOfBranch(t.north)).toEqual(north);
      expect(await f.rowsOfBranch(t.south)).toEqual(south);
      expect(await mainOf(bobur.id)).not.toBe(father);
    });

    it('is refused to the roles that do not edit students', async () => {
      const { aziza, father } = await family();
      for (const cookie of [
        t.teacher,
        t.principal,
        await signedIn('Sardor', 'Rasulov', 'tutor'),
        await signedIn('Bekzod', 'Rasulov', 'head_tutor'),
      ]) {
        refused(
          await change(
            aziza.id,
            {
              to: { kind: 'linked', relativeId: father },
              previous: 'keep',
              forSiblings: false,
              seen: [],
            },
            cookie,
          ),
          403,
          'permission_denied',
        );
      }
      expect(await mainOf(aziza.id)).not.toBe(father);
    });
  });

  describe('only a father, a mother or a guardian makes brothers and sisters (task 11.39)', () => {
    /**
     * A relative who is the main contact of A (as `onA`) and of B (as `onB`), with A's mother
     * linked to A only: every other value would make B a brother of A whose main contact moves
     * with "for them too" (`edge/close-relatives`, brothers and sisters, owner 2 December 2026).
     */
    async function sharedBy(onA: string, onB: string) {
      const a = await f.student(
        [
          f.newRelative(null, { fullName: 'Jamshid Tursunov', relationship: onA }),
          f.newRelative(f.phone(), {
            fullName: 'Gulnora Tursunova',
            mainContact: false,
          }),
        ],
        t.north,
        { firstName: 'Kamola' },
      );
      const links = await f.links(a.id);
      const shared = links.find((link) => link.main_contact)?.relative_id ?? '';
      const mother = links.find((link) => !link.main_contact)?.relative_id ?? '';
      const b = await f.student([f.existing(shared, null, true, onB)], t.north, {
        firstName: 'Laziz',
      });
      return { a, b, shared, mother };
    }

    for (const [onA, onB] of [
      ['uncle', 'uncle'],
      ['father', 'uncle'],
      ['uncle', 'father'],
    ]) {
      it(`a main contact linked as ${onA} of one and ${onB} of the other: no "for them too", no warning`, async () => {
        const { a, b, shared, mother } = await sharedBy(onA ?? '', onB ?? '');
        // Change responsible to a linked relative, and a new main contact (a new link, null).
        for (const relativeId of [mother, null]) {
          const answer = await previewed(a.id, relativeId);
          expect(answer.siblings).toEqual([]);
          expect(answer.split).toEqual([]);
          expect(answer.siblingsElsewhere).toEqual([]);
          expect(answer.splitElsewhere).toEqual([]);
        }
        // "For them too" with no brother or sister seen moves A only.
        const response = await change(a.id, {
          to: { kind: 'linked', relativeId: mother },
          previous: 'keep',
          forSiblings: true,
          seen: [],
        });
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        expect(await mainOf(a.id)).toBe(mother);
        expect(await mainOf(b.id)).toBe(shared);
      });
    }

    // The spec review of the code: the save of a new main contact reads the brothers and sisters
    // again after its locks (`relative_family`), as Change responsible to a linked one does.
    const newMain = (seen: string[]) => ({
      to: {
        kind: 'new',
        relative: { fullName: 'Bahodir Qodirov', phone: null, workplace: '', email: '' },
        relationship: 'guardian',
      },
      previous: 'keep',
      forSiblings: true,
      seen,
    });

    for (const [onA, onB] of [
      ['uncle', 'uncle'],
      ['father', 'uncle'],
      ['uncle', 'father'],
    ]) {
      it(`a new main contact of a child whose main contact is ${onA} of it and ${onB} of another moves that child alone`, async () => {
        const { a, b, shared } = await sharedBy(onA ?? '', onB ?? '');
        // A brother or sister named as seen is refused: there is none.
        const refusedSave = await change(a.id, newMain([b.id]));
        expect(refusedSave.status, JSON.stringify(refusedSave.body)).toBe(409);
        expect(await mainOf(a.id)).toBe(shared);
        const response = await change(a.id, newMain([]));
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        expect(await mainOf(a.id)).not.toBe(shared);
        expect(await mainOf(b.id)).toBe(shared);
      });
    }

    it('a new main contact of a child whose main contact is father of both moves the brother too', async () => {
      const { a, b, shared } = await sharedBy('father', 'father');
      const response = await change(a.id, newMain([b.id]));
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const main = await mainOf(a.id);
      expect(main).not.toBe(shared);
      expect(await mainOf(b.id)).toBe(main);
    });

    it('a main contact linked as father of both: B is a brother, moved with "for them too"', async () => {
      const { a, b, mother } = await sharedBy('father', 'father');
      for (const relativeId of [mother, null]) {
        const answer = await previewed(a.id, relativeId);
        expect(answer.siblings.map((one) => one.id)).toEqual([b.id]);
      }
      const response = await change(a.id, {
        to: { kind: 'linked', relativeId: mother },
        previous: 'keep',
        forSiblings: true,
        seen: [b.id],
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(await mainOf(b.id)).toBe(mother);
    });

    it('warns of a guardian’s other child left with another main contact, not of an uncle’s', async () => {
      // B's main contact is the guardian; A's main contact moves away from the guardian.
      const { a, b, mother } = await sharedBy('guardian', 'guardian');
      const answer = await previewed(a.id, mother);
      expect(answer.siblings.map((one) => one.id)).toEqual([b.id]);
      expect(answer.split.map((one) => one.id)).toEqual([b.id]);
      const uncle = await sharedBy('guardian', 'uncle');
      const none = await previewed(uncle.a.id, uncle.mother);
      expect(none.split).toEqual([]);
    });
  });

  describe('relatives with no phone (04, Main phone: optional)', () => {
    it('saves two relatives with no phone side by side, and still refuses a phone held', async () => {
      const created = await f.student(
        [
          f.newRelative(null, { fullName: 'Shoira Nazarova' }),
          f.newRelative(null, {
            fullName: 'Rustam Nazarov',
            mainContact: false,
            relationship: 'father',
          }),
        ],
        t.north,
        { cookie: t.vicePrincipal },
      );
      expect((await f.tab(created.id, t.north)).relatives.map((one) => one.phone)).toEqual([
        null,
        null,
      ]);
      const number = f.phone();
      await f.student([f.newRelative(number, { fullName: 'Kamila Nazarova' })], t.south);
      const linked = await t.post(
        `/api/people/students/${created.id}/relatives`,
        t.north,
        f.newRelative(number, { fullName: 'Zebo Nazarova', mainContact: false }),
        t.vicePrincipal,
      );
      refused(linked, 409, 'relative_phone_exists');
      // The holder is named (`04`, Changing a phone; the plan: "refused 409 with the holder").
      expect(apiErrorSchema.parse(linked.body).error.details?.[0]?.holder).toEqual({
        fullName: 'Kamila Nazarova',
        students: 1,
      });
    });

    it('links a relative found with no phone, of another branch', async () => {
      const other = await f.student(
        [f.newRelative(null, { fullName: 'Mohira Yusupova' })],
        t.south,
      );
      const relativeId = (await f.links(other.id))[0]?.relative_id ?? '';
      const created = await f.student([f.existing(relativeId, null, true)], t.north, {
        cookie: t.vicePrincipal,
      });
      expect(await mainOf(created.id)).toBe(relativeId);
    });
  });

  // Permission review of the code (task 11.32).
  describe('the review of the code', () => {
    it('names the Super Admin assignment on the entries of another branch', async () => {
      const { aziza, charos, father } = await family();
      const browser = await t.kit.completeSession('Dilshod', 'Ergashev');
      await t.kit.giveRole(browser.account.id, {
        role: 'academic_vice_principal',
        branchId: t.north,
      });
      await t.kit.giveRole(browser.account.id, { role: 'super_admin' });
      const assignments = await t.database.migrator
        .selectFrom('assignments')
        .select(['id', 'role'])
        .where('account_id', '=', browser.account.id)
        .orderBy('id')
        .execute();
      const vice = assignments.find((one) => one.role === 'academic_vice_principal')?.id;
      const superAdmin = assignments.find((one) => one.role === 'super_admin')?.id;
      // The Academic Vice Principal assignment is the first by id: the one the guard names.
      expect(assignments[0]?.id).toBe(vice);
      const seen = (await previewed(aziza.id, father, browser.cookie)).siblings.map(
        (one) => one.id,
      );
      const response = await change(
        aziza.id,
        { to: { kind: 'linked', relativeId: father }, previous: 'keep', forSiblings: true, seen },
        browser.cookie,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const south = (await t.entries('relative.link', father)).filter(
        (entry) => (entry.new_value as { studentId?: string }).studentId === charos.id,
      );
      expect(south).toEqual([
        expect.objectContaining({ branch_id: t.south, assignment_id: superAdmin }),
      ]);
      const north = (await t.entries('relative.link_edit', father)).filter(
        (entry) => (entry.new_value as { studentId?: string }).studentId === aziza.id,
      );
      expect(north).toEqual([expect.objectContaining({ branch_id: t.north, assignment_id: vice })]);
    });

    it('refuses the brothers and sisters seen without "for them too"', async () => {
      const { aziza, bobur, father } = await family();
      const before = await f.rowsOfBranch(t.north);
      refused(
        await change(aziza.id, {
          to: { kind: 'linked', relativeId: father },
          previous: 'keep',
          forSiblings: false,
          seen: [bobur.id],
        }),
        400,
        'validation_failed',
      );
      expect(await f.rowsOfBranch(t.north)).toEqual(before);
    });

    it('answers relatives_changed for a seen id of another branch or unknown, writing nothing', async () => {
      const { aziza, bobur, charos, father } = await family();
      const north = await f.rowsOfBranch(t.north);
      const south = await f.rowsOfBranch(t.south);
      for (const seen of [[bobur.id, charos.id], [bobur.id, UNKNOWN], [charos.id]]) {
        refused(
          await change(aziza.id, {
            to: { kind: 'linked', relativeId: father },
            previous: 'keep',
            forSiblings: true,
            seen,
          }),
          409,
          'relatives_changed',
        );
      }
      expect(await f.rowsOfBranch(t.north)).toEqual(north);
      expect(await f.rowsOfBranch(t.south)).toEqual(south);
    });

    it('refuses a new owner whose earlier relative is unknown or of another branch, writing nothing', async () => {
      const { aziza, charos } = await family();
      const southRelative = (await f.links(charos.id))[0]?.relative_id ?? '';
      const north = await f.rowsOfBranch(t.north);
      const south = await f.rowsOfBranch(t.south);
      for (const previousId of [UNKNOWN, southRelative]) {
        refused(
          await change(aziza.id, {
            to: {
              kind: 'new_owner',
              relative: { fullName: 'Bahodir Qodirov', phone: f.phone(), workplace: '', email: '' },
              previousId,
              previousPhone: null,
              relationship: 'father',
            },
            previous: 'keep',
            forSiblings: false,
            seen: [],
          }),
          409,
          'relative_phone_changed',
        );
      }
      expect(await f.rowsOfBranch(t.north)).toEqual(north);
      expect(await f.rowsOfBranch(t.south)).toEqual(south);
    });

    it('refuses a link that sends no phone for a relative who has one', async () => {
      const { aziza, mother } = await family();
      const other = await f.student([], t.north);
      const before = await f.rowsOfBranch(t.north);
      refused(
        await t.post(
          `/api/people/students/${other.id}/relatives`,
          t.north,
          f.existing(mother, null, true),
          t.vicePrincipal,
        ),
        409,
        'relative_phone_changed',
      );
      expect(await f.rowsOfBranch(t.north)).toEqual(before);
      expect(await mainOf(aziza.id)).toBe(mother);
    });

    it('changes nothing on a refused preview', async () => {
      const { charos, father } = await family();
      const north = await f.rowsOfBranch(t.north);
      const south = await f.rowsOfBranch(t.south);
      refused(await preview(charos.id, father), 404, 'not_found');
      refused(await preview(UNKNOWN, father), 404, 'not_found');
      expect(await f.rowsOfBranch(t.north)).toEqual(north);
      expect(await f.rowsOfBranch(t.south)).toEqual(south);
    });
  });
});
