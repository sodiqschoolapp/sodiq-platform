import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { familiesOf, mainsDiffer, type FamilyLinkRow } from './families.js';

// Task 11.33; edge/close-relatives, "Brothers and sisters have different
// responsible relatives": "a relative linked to every child; among those, the
// one already responsible for most of the children; then the one whose
// account has a password of its own; then the one whose chat was linked
// first; then the record created first". Ids are invented.

const S = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const R = (n: number) => `00000000-0000-7000-9000-${String(n).padStart(12, '0')}`;

interface RelativeValues {
  family?: number;
  ownPassword?: boolean;
  firstChatAt?: Date | null;
  createdAt?: Date;
}

function link(
  student: number,
  relative: number,
  main: boolean,
  values: RelativeValues = {},
): FamilyLinkRow {
  return {
    family_no: values.family ?? 1,
    child_no: student,
    student_id: S(student),
    branch_id: 'b',
    branch_name: 'North',
    relative_id: R(relative),
    main_contact: main,
    first_name: `Child${String(student)}`,
    last_name: 'Karimov',
    grade: 7,
    class_name: '7A',
    relative_name: `Relative${String(relative)}`,
    relative_created_at: values.createdAt ?? new Date('2026-09-01T00:00:00Z'),
    own_password: values.ownPassword ?? false,
    first_chat_at: values.firstChatAt ?? null,
  };
}

describe('familiesOf (task 11.33)', () => {
  it('groups the rows by the family number of family_links and leaves out a family of one', () => {
    const families = familiesOf([
      link(1, 1, true),
      link(2, 2, true, { family: 1 }),
      link(3, 3, true, { family: 2 }),
    ]);
    expect(families).toHaveLength(1);
    expect(families[0]?.students.map((one) => one.id)).toEqual([S(1), S(2)]);
    // No relative is linked to every child: listed apart, no proposal.
    expect(families[0]?.proposedRelativeId).toBeNull();
    expect(mainsDiffer(families[0]?.students ?? [])).toBe(true);
  });

  it('counts a child of another branch, whose main contact it may not see, as differing', () => {
    const hidden: FamilyLinkRow = {
      ...link(2, 1, false),
      student_id: null,
      first_name: null,
      relative_id: null,
      main_contact: true,
    };
    const families = familiesOf([
      link(1, 1, true),
      hidden,
      { ...link(2, 1, false), student_id: null },
    ]);
    expect(families[0]?.students.map((one) => one.id)).toEqual([S(1), null]);
    expect(families[0]?.students[1]?.mainRelativeId).toBeNull();
    expect(mainsDiffer(families[0]?.students ?? [])).toBe(true);
    // The mother is linked to both children: common, proposed.
    expect(families[0]?.proposedRelativeId).toBe(R(1));
  });

  it('tells a family whose main contacts are one from one whose differ', () => {
    const same = familiesOf([link(1, 1, true), link(2, 1, true)]);
    expect(mainsDiffer(same[0]?.students ?? [])).toBe(false);
  });

  it('proposes only a relative linked to every child', () => {
    // The uncle 3 is main contact of both other children but is not linked to child 1.
    const families = familiesOf([
      link(1, 1, true),
      link(2, 1, false),
      link(2, 3, true),
      link(3, 1, false),
      link(3, 3, true),
    ]);
    expect(families[0]?.proposedRelativeId).toBe(R(1));
    expect(families[0]?.relatives.find((one) => one.id === R(3))?.common).toBe(false);
  });

  it('proposes the one responsible for most of the family’s children', () => {
    // The father 2 has a password and the first chat; the mother 1 is responsible for two.
    const families = familiesOf([
      link(1, 1, true),
      link(1, 2, false, { ownPassword: true, firstChatAt: new Date('2026-11-01T00:00:00Z') }),
      link(2, 1, true),
      link(2, 2, false, { ownPassword: true }),
      link(3, 2, true, { ownPassword: true }),
      link(3, 1, false),
    ]);
    expect(families[0]?.proposedRelativeId).toBe(R(1));
  });

  it('counts the children of the family only, not students outside it', () => {
    // Every student a relative is linked to joins the family, so "outside" is another family:
    // the aunt 4 is responsible for three children there, which counts nothing here.
    const families = familiesOf([
      link(1, 1, true),
      link(1, 2, false),
      link(2, 1, false),
      link(2, 2, true, { ownPassword: true }),
      link(3, 1, true),
      link(3, 2, false),
      // Another family: the father 2 is not in it; the aunt 4 responsible for many.
      link(7, 4, true, { family: 2 }),
      link(8, 4, true, { family: 2 }),
      link(9, 4, true, { family: 2 }),
    ]);
    const family = families.find((one) => one.students.some((child) => child.id === S(1)));
    expect(family?.relatives.find((one) => one.id === R(1))?.responsibleFor).toBe(2);
    expect(family?.relatives.find((one) => one.id === R(2))?.responsibleFor).toBe(1);
    expect(family?.proposedRelativeId).toBe(R(1));
  });

  it('then the one with a password of its own (the Done when)', () => {
    // The mother signed in (her own password), the father has not: one child each.
    const families = familiesOf([
      link(1, 1, true, { ownPassword: true }),
      link(1, 2, false),
      link(2, 1, false, { ownPassword: true }),
      link(2, 2, true),
    ]);
    expect(families[0]?.proposedRelativeId).toBe(R(1));
  });

  it('then the one whose chat was linked first', () => {
    const families = familiesOf([
      link(1, 1, true, { firstChatAt: new Date('2026-11-10T00:00:00Z') }),
      link(1, 2, false, { firstChatAt: new Date('2026-11-09T00:00:00Z') }),
      link(2, 1, false, { firstChatAt: new Date('2026-11-10T00:00:00Z') }),
      link(2, 2, true, { firstChatAt: new Date('2026-11-09T00:00:00Z') }),
    ]);
    expect(families[0]?.proposedRelativeId).toBe(R(2));
  });

  it('puts a chat linked before none', () => {
    const families = familiesOf([
      link(1, 1, true),
      link(1, 2, false, { firstChatAt: new Date('2026-11-09T00:00:00Z') }),
      link(2, 1, false),
      link(2, 2, true, { firstChatAt: new Date('2026-11-09T00:00:00Z') }),
    ]);
    expect(families[0]?.proposedRelativeId).toBe(R(2));
  });

  it('then the record created first', () => {
    const families = familiesOf([
      link(1, 1, true, { createdAt: new Date('2026-09-05T00:00:00Z') }),
      link(1, 2, false, { createdAt: new Date('2026-09-02T00:00:00Z') }),
      link(2, 1, false, { createdAt: new Date('2026-09-05T00:00:00Z') }),
      link(2, 2, true, { createdAt: new Date('2026-09-02T00:00:00Z') }),
    ]);
    expect(families[0]?.proposedRelativeId).toBe(R(2));
  });

  it('then the id, so that the order is total', () => {
    const families = familiesOf([
      link(1, 2, true),
      link(1, 1, false),
      link(2, 2, false),
      link(2, 1, true),
    ]);
    expect(families[0]?.proposedRelativeId).toBe(R(1));
  });

  it('does not depend on the order of the rows', () => {
    const rowArbitrary = fc.array(
      fc.record({
        student: fc.integer({ min: 1, max: 8 }),
        relative: fc.integer({ min: 1, max: 6 }),
        password: fc.boolean(),
      }),
      { maxLength: 30 },
    );
    fc.assert(
      fc.property(rowArbitrary, fc.integer(), (pairs, seed) => {
        const unique = [
          ...new Map(
            pairs.map((pair) => [`${String(pair.student)}-${String(pair.relative)}`, pair]),
          ).values(),
        ];
        // One main contact per student: its first relative; one password state per relative.
        const firstOf = new Map<number, number>();
        const passwordOf = new Map<number, boolean>();
        for (const pair of unique) {
          if (!firstOf.has(pair.student)) firstOf.set(pair.student, pair.relative);
          if (!passwordOf.has(pair.relative)) passwordOf.set(pair.relative, pair.password);
        }
        const rows = unique.map((pair) =>
          link(pair.student, pair.relative, firstOf.get(pair.student) === pair.relative, {
            ownPassword: passwordOf.get(pair.relative) ?? false,
          }),
        );
        const key = (row: FamilyLinkRow) =>
          (row.child_no * 31 + Number((row.relative_id ?? '0').slice(-2)) + seed) % 7;
        const shuffled = [...rows].sort((a, b) => key(a) - key(b));
        const one = familiesOf(rows);
        const two = familiesOf(shuffled);
        expect(two.map((family) => family.students.map((child) => child.id))).toEqual(
          one.map((family) => family.students.map((child) => child.id)),
        );
        expect(two.map((family) => family.proposedRelativeId)).toEqual(
          one.map((family) => family.proposedRelativeId),
        );
        expect(two.map((family) => family.relatives)).toEqual(
          one.map((family) => family.relatives),
        );
      }),
    );
  });
});
