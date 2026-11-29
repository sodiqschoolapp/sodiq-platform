import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { groupSetsOf, type SetGroup } from './group-sets.js';

const ENGLISH = '019a0000-0000-7000-8000-00000000e001';
const MATHS = '019a0000-0000-7000-8000-00000000e002';
const PE = '019a0000-0000-7000-8000-00000000e003';
const YEAR = '019a0000-0000-7000-8000-00000000a001';
const NEXT_YEAR = '019a0000-0000-7000-8000-00000000a002';

const group = (id: string, subjectId: string, classIds: string[], year = YEAR): SetGroup => ({
  id,
  subjectId,
  academicYearId: year,
  classIds,
});

// docs/spec/05-classes-groups-subjects.md, Group sets, "What a set is" (task 11.29).
describe('groupSetsOf', () => {
  it('makes one set of the three English groups of 7 Yale, 7 Oxford and 7 Princeton', () => {
    expect(
      groupSetsOf([
        group('e1', ENGLISH, ['yale', 'oxford']),
        group('e2', ENGLISH, ['oxford', 'princeton']),
        group('e3', ENGLISH, ['princeton']),
      ]),
    ).toEqual([['e1', 'e2', 'e3']]);
  });

  it('makes the two groups of 7 Harvard split for mathematics another set', () => {
    expect(
      groupSetsOf([
        group('e1', ENGLISH, ['yale', 'oxford', 'princeton']),
        group('m1', MATHS, ['harvard']),
        group('m2', MATHS, ['harvard']),
      ]),
    ).toEqual([['e1'], ['m1', 'm2']]);
  });

  it('joins physical education of 9 Edinburgh and 10 Brown into one set across two grades', () => {
    expect(
      groupSetsOf([group('p1', PE, ['edinburgh', 'brown']), group('p2', PE, ['brown'])]),
    ).toEqual([['p1', 'p2']]);
  });

  it('keeps apart groups of one subject that share no class, and groups of another year', () => {
    expect(
      groupSetsOf([
        group('a', ENGLISH, ['3-oxford', '3-princeton']),
        group('b', ENGLISH, ['3-cambridge', '3-durham']),
        group('c', ENGLISH, ['3-oxford'], NEXT_YEAR),
        group('d', MATHS, ['3-oxford']),
      ]),
    ).toEqual([['a'], ['b'], ['c'], ['d']]);
  });

  it('puts every group in exactly one set, linked groups together', () => {
    const classes = ['c1', 'c2', 'c3', 'c4', 'c5'];
    const arbitrary = fc.array(
      fc.record({
        subject: fc.constantFrom(ENGLISH, MATHS),
        classIds: fc.uniqueArray(fc.constantFrom(...classes), { minLength: 1, maxLength: 3 }),
      }),
      { maxLength: 12 },
    );
    fc.assert(
      fc.property(arbitrary, (rows) => {
        const groups = rows.map((row, index) => group(`g${index}`, row.subject, row.classIds));
        const sets = groupSetsOf(groups);
        const ids = sets.flat();
        expect(ids.sort()).toEqual(groups.map((one) => one.id).sort());
        const setOf = new Map(sets.flatMap((set, index) => set.map((id) => [id, index] as const)));
        for (const a of groups) {
          for (const b of groups) {
            const linked =
              a.subjectId === b.subjectId && a.classIds.some((id) => b.classIds.includes(id));
            if (linked) expect(setOf.get(a.id)).toBe(setOf.get(b.id));
          }
        }
        // A set never mixes subjects.
        for (const set of sets) {
          const subjects = new Set(set.map((id) => groups.find((one) => one.id === id)?.subjectId));
          expect(subjects.size).toBe(1);
        }
      }),
    );
  });
});
