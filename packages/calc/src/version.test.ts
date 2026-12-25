import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CALC_VERSION } from './version.js';

// edge/calculation, "A bug is found after results were closed and exported": "The calculation
// module has a version, stored with every final result … A release never changes closed results
// silently". `.claude/rules/calc.md`: "A change to a formula changes the module's version number".
//
// One hash per version, append only: entry i is the source of version i + 1. A change of the
// module's source outside tests (a refactor included, task 4.3, decision 11) changes the hash,
// so this test fails until a new entry is appended and `CALC_VERSION` raised with it. The test
// cannot stop someone from rewriting the last entry instead: it makes the change visible in the
// diff, and the review checks that the version was raised.
const SOURCE_HASHES: readonly string[] = [
  'aef6025c99d7b06899808e7d4e56849bfe4ab99e1ceef710e07871ed503b3303',
  // 2: task 3.6c-1, the year result from the published quarters, no extra lessons.
  '2bc9a1015c1f1bd837e905a04029dc40a5ecd58eb7f5c68d35b3219ac7d9d83e',
  // 3: task 6.2, the class or group average of the journal's bottom row (`groupAverage`); no
  // existing formula changes.
  'c68ce35f92e0abdfc99e441e58e971cc14c8b5607ac2ed513ac0f2d479f73160',
  // 4: task 9.2b, the readers of a stored final record (`storedQuarterOutcome`,
  // `storedQuarterInputs`); no existing formula changes.
  '5b067ddb39578b079fe3babe9fe21dfa871d5e1c94f77ef62d0391bf7bdeddf1',
  // 5: task 9.3a, the rating (`ratingPlaces`, `oneDecimal`, `subjectsFigure`, `classFigure`); no
  // existing formula changes.
  '8644c9d7282f0d84025109034a123f151de3595435dbf2c2b9e284efbe394edf',
  // 6: task 9.4a, the early-warning list (`currentWorkFigure`, `ownGradedWorks`,
  // `currentAbsenceRun`, `earlyWarningReasons`); no existing formula changes.
  '079763a8afc3703b84e6dd5997bd6d95e1f0a5f15adc9bbe9e6f336d48d5167b',
  // 7: task 9.4b, the attendance figures of the home pages (`dailyAttendance`, `attendanceBelow`, `absentNow`); no
  // existing formula changes.
  '0b9e0d932f80f48b31b768e40f281ee4147dda0dc0a94e9a1112a6a45069d9ae',
  // 8: task 11.17, the lesson score and its daily weights removed (`lessonScore`), the type `Work`
  // moved to `work.ts`; no other formula changes.
  '6276951e4455d0d9462fbd0b204a8c5aa804e9e4d7296a721e1e463594e7538f',
  // 9: task 11.25b, decimal scores and totals (`workAmount`: a score or a total read from its decimal
  // text as an exact fraction); a whole number gives the same fraction as version 8.
  'cacd89642d597a99c6edf3fa26cdef8d694db378ab8921f6f10903cc1767b515',
  // 10: task 11.29, a student in no group of a subject (`noGroup`): "Exempt" in no group, "not
  // placed, no lessons" and the flag `not_placed`, and the year's `decision_missing` (the owner,
  // 29 November 2026); every pinned row gives the same answer as version 9.
  'ce633a4b227bcabef8ec2a63ddd00722cf2009cb3acb487d613c98428e510642',
  // 11: task 11.57, the share of lessons filled of the journal discipline report
  // (`journalFilling`), approved by the owner on 7 December 2026; no existing formula changes.
  '1194b088f1ad69c5d84964bcaf1c88d14464c72cf02f21af0a20c515ef19c2ee',
  // 12: the rating exam's total (the owner's spec change of 25 December 2026, approved in chat):
  // the exam counts as score ÷ total × 100 (`workPercent`), a score and a total may have two
  // decimals, and a stored record with no total is read out of 100; every result of an exam out of
  // 100 is the same as in version 11.
  'f3ae56a277580913832e8a00e20c6f0f23a3b2fcb87d2e70fa6b8fc74bcda815',
];

const directory = new URL('./', import.meta.url);

function withoutCommentsAndSpace(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/\s+/g, '');
}

function sourceHash(): string {
  const hash = createHash('sha256');
  const names = readdirSync(directory)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .sort();
  for (const name of names) {
    hash.update(
      `${name}\n${withoutCommentsAndSpace(readFileSync(new URL(name, directory), 'utf8'))}\n`,
    );
  }
  return hash.digest('hex');
}

describe('CALC_VERSION', () => {
  it('is the number of source hashes', () => {
    expect(CALC_VERSION).toBe(SOURCE_HASHES.length);
  });

  it('matches the source: a change of the module raises the version', () => {
    expect(sourceHash(), 'append the new hash and raise CALC_VERSION').toBe(SOURCE_HASHES.at(-1));
  });

  it('has a different hash for every version', () => {
    expect(new Set(SOURCE_HASHES).size).toBe(SOURCE_HASHES.length);
  });
});
