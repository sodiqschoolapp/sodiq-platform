import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  botFold,
  closestStudents,
  compareScores,
  lettersToChange,
  studentScore,
  wordScore,
  type StudentToMatch,
} from './closest-students.js';

// Invented names only (CLAUDE.md).
const student = (id: string, lastName: string, firstName: string): StudentToMatch => ({
  id,
  lastName,
  firstName,
});

const muhammad = student('s1', 'Salohiddinov', 'Muhammad');
const grade = [
  muhammad,
  student('s2', 'Karimova', 'Dilnoza'),
  student('s3', 'Toshpoʻlatov', 'Jahongir'),
  student('s4', 'Yusupova', 'Mohira'),
  student('s5', 'Ergashev', 'Sardor'),
];

const offered = (typed: string, students: readonly StudentToMatch[] = grade): string[] => {
  const found = closestStudents(typed, students);
  if (found.kind === 'one') return [found.student.id];
  if (found.kind === 'several') return found.students.map((one) => one.id);
  return [];
};

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** A score in lowest terms, as text. */
const value = (score: { numerator: number; denominator: number }): string => {
  const divisor = gcd(score.numerator, score.denominator) || 1;
  return `${String(score.numerator / divisor)}/${String(score.denominator / divisor)}`;
};

describe('closestStudents (edge/close-relatives, "The parent writes the name differently")', () => {
  it('offers Salohiddinov Muhammad for "Salohiddinov MuhammadFotih" (the Done when)', () => {
    const found = closestStudents('Salohiddinov MuhammadFotih', grade);
    expect(found.kind).toBe('one');
    expect(found.kind === 'one' && found.student.id).toBe('s1');
  });

  it.each([
    ['Cyrillic', 'Салохиддинов Мухаммад'],
    ['swapped words', 'Muhammad Salohiddinov'],
    ['lower case', 'salohiddinov muhammad'],
    ['a dropped letter', 'Salohidinov Muhammad'],
    ['a doubled letter', 'Salohiddinov Muhhammad'],
    ['x for h', 'Saloxiddinov Muxammad'],
    ['the patronymic added', 'Salohiddinov Muhammad Anvar oʻgʻli'],
    ['written together', 'SalohiddinovMuhammad'],
    ['one wrong letter', 'Salohiddinov Muhammed'],
  ])('offers him alone for %s', (_case, typed) => {
    expect(offered(typed)).toEqual(['s1']);
  });

  it.each([
    ['Toshpoʻlatov Jahongir', "Toshpo'latov Jahongir", 's3'],
    ['the other apostrophe', 'Toshpo`latov Jahongir', 's3'],
    ['yu for iu', 'Iusupova Mohira', 's4'],
    ['a starting ye', 'Yergashev Sardor', 's5'],
  ])('folds %s', (_case, typed, id) => {
    expect(offered(typed)).toEqual([id]);
  });

  it.each([
    ['a one-letter name', 'A'],
    ['a surname alone', 'Salohiddinov'],
    ['a beginning of the name', 'Salo'],
    ['another name', 'Abdullayev Bekzod'],
    ['the surname and another first name', 'Salohiddinov Bekzod'],
    ['nothing typed', '   '],
  ])('offers nobody for %s', (_case, typed) => {
    expect(closestStudents(typed, grade).kind).toBe('none');
  });

  it('lists two students of one name with nobody offered alone ("Two students of one grade")', () => {
    const twins = [...grade, student('s6', 'Salohiddinov', 'Muhammad')];
    const found = closestStudents('Salohiddinov Muhammad', twins);
    expect(found.kind).toBe('several');
    expect(offered('Salohiddinov Muhammad', twins)).toEqual(['s1', 's6']);
  });

  it('lists at most three within 0.1 of the best, each at least 0.75', () => {
    const many = [
      student('a', 'Olimov', 'Bobur'),
      student('b', 'Olimov', 'Bobur'),
      student('c', 'Olimov', 'Bobur'),
      student('d', 'Olimov', 'Bobur'),
      student('e', 'Karimov', 'Aziz'),
    ];
    expect(offered('Olimov Bobur', many)).toEqual(['a', 'b', 'c']);
    const found = closestStudents('Olimov Bobur', many);
    expect(found.ranked.map((one) => one.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('offers alone at a gap of exactly 0.1 and lists below it (exact fractions)', () => {
    // "Abcdefghij": 1 − 1/10 = 9/10 against 1 (gap exactly 1/10) and 1 − 2/10 (gap 2/10).
    const exact = [
      student('x', 'Abcdefghij', 'Abcdefghij'),
      student('y', 'Abcdefghij', 'Abcdefghiz'),
    ];
    expect(value(studentScore('Abcdefghij Abcdefghij', exact[1] ?? muhammad))).toBe('19/20');
    // Mean of 1 and 9/10 is 19/20: the gap to 1 is 1/20, listed together.
    expect(offered('Abcdefghij Abcdefghij', exact)).toEqual(['x', 'y']);
    const farther = [
      student('x', 'Abcdefghij', 'Abcdefghij'),
      student('y', 'Abcdefghij', 'Abcdefghzz'),
    ];
    // Mean of 1 and 8/10 is 9/10: the gap is exactly 1/10, so x is offered alone.
    expect(value(studentScore('Abcdefghij Abcdefghij', farther[1] ?? muhammad))).toBe('9/10');
    expect(offered('Abcdefghij Abcdefghij', farther)).toEqual(['x']);
  });

  it('takes a score of exactly 0.75 and not one below it', () => {
    // Surname equal (1), first name 1 − 2/4 = 1/2: the mean is exactly 3/4.
    const atThreshold = [student('t', 'Abcd', 'Abcd')];
    expect(value(studentScore('Abcd Abzz', atThreshold[0] ?? muhammad))).toBe('3/4');
    expect(offered('Abcd Abzz', atThreshold)).toEqual(['t']);
    // 1 − 3/4: the mean is 5/8.
    expect(offered('Abcd Azzz', atThreshold)).toEqual([]);
  });

  it('scores a word 1, 9/10 for a beginning of 4 letters or more, else by letters to change', () => {
    expect(value(wordScore('muhamad', 'muhamad'))).toBe('1/1');
    expect(value(wordScore('muhamadfotix', 'muhamad'))).toBe('9/10');
    expect(value(wordScore('muh', 'muhamad'))).toBe('3/7');
    expect(lettersToChange('kitten', 'sitting')).toBe(3);
  });

  it('folds the further spellings of the row', () => {
    expect(botFold('Yergash')).toBe(botFold('Ergash'));
    expect(botFold('Iulduz')).toBe(botFold('Yulduz'));
    expect(botFold('Iakub')).toBe(botFold('Yakub'));
    expect(botFold('Sodiqiy')).toBe(botFold('Sodiqi'));
    expect(botFold('Muhammmad')).toBe(botFold('Muhamad'));
    expect(botFold('Xasan')).toBe(botFold('Hasan'));
  });

  describe('properties', () => {
    const latinWord = fc.stringMatching(/^[A-Za-z]{1,12}$/);

    it('folds a name the same whatever its case and apostrophes', () => {
      fc.assert(
        fc.property(latinWord, fc.constantFrom("'", '`', 'ʻ', 'ʼ', '’'), (word, mark) => {
          expect(botFold(word.toUpperCase())).toBe(botFold(word.toLowerCase()));
          expect(botFold(`${word}${mark}`)).toBe(botFold(word));
        }),
      );
    });

    it('scores the same whatever the order of the two typed words', () => {
      fc.assert(
        fc.property(latinWord, latinWord, latinWord, latinWord, (a, b, surname, name) => {
          const one = student('p', surname, name);
          expect(
            compareScores(studentScore(`${a} ${b}`, one), studentScore(`${b} ${a}`, one)),
          ).toBe(0);
        }),
      );
    });

    it('scores every student between 0 and 1, and the record itself 1', () => {
      fc.assert(
        fc.property(latinWord, latinWord, latinWord, latinWord, (a, b, surname, name) => {
          const one = student('p', surname, name);
          const score = studentScore(`${a} ${b}`, one);
          expect(score.numerator).toBeGreaterThanOrEqual(0);
          expect(score.numerator).toBeLessThanOrEqual(score.denominator);
          expect(value(studentScore(`${surname} ${name}`, one))).toBe('1/1');
        }),
      );
    });
  });
});
