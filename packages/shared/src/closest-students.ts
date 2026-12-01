import { spellingKey } from './names.js';

/**
 * Task 11.36: the closest students to a name a parent typed in the school's bot (`10`, Signing up
 * through the bot, step 6; `edge/close-relatives`, "The parent writes the name differently from
 * the record"). One pure function, so the rule is tested on a table of names apart from the bot.
 *
 * - Both sides are folded as the platform's search folds them (`spellingKey`: Cyrillic in Latin
 *   letters, case and every apostrophe ignored, x/h the same) and further, for the bot only
 *   (plan of #424, decision 1): yu/iu, ya/ia, a starting ye/e and a final iy/i the same, and
 *   doubled letters counted once.
 * - A word scores 1 when equal, 9/10 when one begins with the other and both have at least 4
 *   letters, otherwise 1 − (letters to change ÷ the longer word's length).
 * - A student's score is the mean of the surname's and the first name's scores, in the better of
 *   the two word orders; typed words after the second are ignored. The words written together are
 *   also compared without the space (review correction 4 of #424): that score is used when it is
 *   better, never to lower one. Without the space a word scores by the letters to change only, so
 *   a bare beginning of a name ("Salo") never scores 9/10 against the whole name.
 * - Scores are exact fractions (CLAUDE.md, Exact arithmetic): 3/4 and a gap of exactly 1/10
 *   decide exactly.
 */

/** A score as an exact fraction of whole numbers, `denominator` > 0. */
export interface Score {
  numerator: number;
  denominator: number;
}

/** At least this score to be offered (`edge/close-relatives`; tunable on the demo school). */
export const CLOSEST_THRESHOLD: Score = { numerator: 3, denominator: 4 };

/** Offered alone when this far above the next; listed with those within it of the best. */
export const CLOSEST_GAP: Score = { numerator: 1, denominator: 10 };

/** At most this many students are listed at once. */
export const CLOSEST_LISTED = 3;

/** At most this many ranked students are kept for "No" to offer the next one. */
export const CLOSEST_KEPT = 20;

/** The prefix score: one word begins with the other and both have at least 4 letters. */
const PREFIX_SCORE: Score = { numerator: 9, denominator: 10 };
const PREFIX_MIN_LETTERS = 4;

export interface StudentToMatch {
  id: string;
  lastName: string;
  firstName: string;
}

export interface ScoredStudent<T extends StudentToMatch> {
  student: T;
  score: Score;
}

export type ClosestStudents<T extends StudentToMatch> =
  | { kind: 'one'; student: T; ranked: readonly T[] }
  | { kind: 'several'; students: readonly T[]; ranked: readonly T[] }
  | { kind: 'none'; ranked: readonly T[] };

/** a − b compared with 0 (`< 0`, `0`, `> 0`). */
export function compareScores(a: Score, b: Score): number {
  return a.numerator * b.denominator - b.numerator * a.denominator;
}

function subtract(a: Score, b: Score): Score {
  return {
    numerator: a.numerator * b.denominator - b.numerator * a.denominator,
    denominator: a.denominator * b.denominator,
  };
}

function add(a: Score, b: Score): Score {
  return {
    numerator: a.numerator * b.denominator + b.numerator * a.denominator,
    denominator: a.denominator * b.denominator,
  };
}

const ONE: Score = { numerator: 1, denominator: 1 };
const ZERO: Score = { numerator: 0, denominator: 1 };

/** A word folded for the bot's comparison: `spellingKey` and the further folds of the row. */
export function botFold(word: string): string {
  return spellingKey(word)
    .replace(/[^a-z]/g, '')
    .replace(/^ye/, 'e')
    .replace(/iu/g, 'yu')
    .replace(/ia/g, 'ya')
    .replace(/iy$/, 'i')
    .replace(/(.)\1+/g, '$1');
}

/** The words of a typed or stored name, each folded; empty words dropped. */
export function botWords(text: string): string[] {
  return text
    .split(/[\s-]+/)
    .map(botFold)
    .filter((word) => word !== '');
}

/** The letters to change to make one word the other (Levenshtein distance). */
export function lettersToChange(a: string, b: string): number {
  const left = [...a];
  const right = [...b];
  let previous = right.map((_letter, index) => index + 1);
  previous.unshift(0);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      const same = left[i - 1] === right[j - 1] ? 0 : 1;
      current.push(
        Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + same),
      );
    }
    previous = current;
  }
  return previous[right.length] ?? 0;
}

function distanceScore(a: string, b: string): Score {
  const longer = Math.max([...a].length, [...b].length);
  if (longer === 0) {
    return ZERO;
  }
  return { numerator: longer - lettersToChange(a, b), denominator: longer };
}

/** The score of two folded words (`edge/close-relatives`). */
export function wordScore(a: string, b: string): Score {
  if (a === '' || b === '') {
    return ZERO;
  }
  if (a === b) {
    return ONE;
  }
  if (
    [...a].length >= PREFIX_MIN_LETTERS &&
    [...b].length >= PREFIX_MIN_LETTERS &&
    (a.startsWith(b) || b.startsWith(a))
  ) {
    return PREFIX_SCORE;
  }
  return distanceScore(a, b);
}

const better = (a: Score, b: Score): Score => (compareScores(a, b) >= 0 ? a : b);

const half = (score: Score): Score => ({
  numerator: score.numerator,
  denominator: score.denominator * 2,
});

/** The score of one student against the typed name, in [0, 1]. */
export function studentScore(typed: string, student: StudentToMatch): Score {
  const words = botWords(typed);
  const surname = botWords(student.lastName).join('');
  const name = botWords(student.firstName).join('');
  const first = words[0] ?? '';
  const second = words[1] ?? '';
  const inOrder = half(add(wordScore(first, surname), wordScore(second, name)));
  const swapped = half(add(wordScore(first, name), wordScore(second, surname)));
  // Both typed orders against both stored orders, so the order of the typed words never matters.
  const typedOrders = [words.join(''), [...words].reverse().join('')];
  const together = typedOrders
    .flatMap((joined) => [
      distanceScore(joined, surname + name),
      distanceScore(joined, name + surname),
    ])
    .reduce(better, ZERO);
  return better(better(inOrder, swapped), together);
}

function byName(a: StudentToMatch, b: StudentToMatch): number {
  const key = (one: StudentToMatch): string => `${one.lastName} ${one.firstName} ${one.id}`;
  return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
}

/** The students ranked by score, best first, ties by name and id; every score kept. */
export function rankStudents<T extends StudentToMatch>(
  typed: string,
  students: readonly T[],
): ScoredStudent<T>[] {
  return students
    .map((student) => ({ student, score: studentScore(typed, student) }))
    .sort((a, b) => compareScores(b.score, a.score) || byName(a.student, b.student));
}

/** The offer of `edge/close-relatives`: one student, up to three, or none. */
export function closestStudents<T extends StudentToMatch>(
  typed: string,
  students: readonly T[],
): ClosestStudents<T> {
  const scored = rankStudents(typed, students);
  const passing = scored.filter((one) => compareScores(one.score, CLOSEST_THRESHOLD) >= 0);
  const ranked = passing.slice(0, CLOSEST_KEPT).map((one) => one.student);
  const best = scored[0];
  if (best === undefined || passing.length === 0) {
    return { kind: 'none', ranked };
  }
  const next = scored[1];
  if (next === undefined || compareScores(subtract(best.score, next.score), CLOSEST_GAP) >= 0) {
    return { kind: 'one', student: best.student, ranked };
  }
  const floor = subtract(best.score, CLOSEST_GAP);
  const listed = passing
    .filter((one) => compareScores(one.score, floor) >= 0)
    .slice(0, CLOSEST_LISTED)
    .map((one) => one.student);
  return { kind: 'several', students: listed, ranked };
}
