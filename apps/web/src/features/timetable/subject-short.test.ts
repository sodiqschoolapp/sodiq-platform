import { describe, expect, it } from 'vitest';
import { shortNames } from './subject-short';

// Task 11.42, decision 5 (`06`, On a computer: "each cell a short subject name … with a legend of
// the short names"). All names are subjects, no person.
const named = (...names: string[]) =>
  names.map((name, index) => ({ id: `s${String(index)}`, name }));

describe('short subject names', () => {
  it('takes three letters of the first word', () => {
    const found = shortNames(named('Matematika', 'Ona tili', 'Ingliz tili'));
    expect([...found.values()].sort()).toEqual(['Ing', 'Mat', 'Ona']);
  });

  it('takes four letters where three are shared', () => {
    const found = shortNames(named('Fizika', 'Fizkultura'));
    expect(found.get('s0')).toBe('Fizi');
    expect(found.get('s1')).toBe('Fizk');
  });

  it('takes the next word’s letter, or a digit, where four letters are shared too', () => {
    const found = shortNames(named('Matematika', 'Matematika (chuqur)', 'Matematika'));
    expect(new Set(found.values()).size).toBe(3);
    expect([...found.values()].sort()).toEqual(['Mat', 'Mat2', 'MatC']);
  });

  it('counts oʻ and gʻ as one letter', () => {
    const found = shortNames(named('Oʻzbek tili', 'Ona tili'));
    expect(found.get('s0')).toBe('Oʻzb');
    expect(found.get('s1')).toBe('Ona');
  });

  it('is the same in any order of the subjects', () => {
    const subjects = named('Kimyo', 'Kimyo amaliyot', 'Biologiya', 'Bilim');
    const one = shortNames(subjects);
    const two = shortNames([...subjects].reverse());
    expect([...one.entries()].sort()).toEqual([...two.entries()].sort());
  });

  it('gives every subject a short name unique among them, of at most four letters and a digit', () => {
    // Many generated lists from a fixed seed (the web app has no fast-check; a new dependency is a
    // decision of its own): words from a few close stems, so that letters are shared often.
    let seed = 11_42;
    const next = (below: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % below;
    };
    const stems = ['Mat', 'Matem', 'Fiz', 'Oʻzb', 'Ona', 'Gʻa', 'Ki', 'A'];
    const word = () => `${stems[next(stems.length)] ?? ''}${'aeiou'.slice(0, next(4))}`;
    for (let run = 0; run < 300; run += 1) {
      const subjects = Array.from({ length: next(20) + 1 }, (_, index) => ({
        id: `s${String(index)}`,
        name: Array.from({ length: next(3) + 1 }, word).join(' '),
      }));
      const found = shortNames(subjects);
      const values = subjects.map((one) => found.get(one.id) ?? '');
      expect(new Set(values.map((one) => one.toLocaleLowerCase())).size).toBe(values.length);
      for (const value of values) expect(value).toMatch(/^[^\d]{0,5}\d*$/u);
    }
  });
});
