import assert from 'node:assert/strict';
import { test } from 'node:test';
import { durationsOf, filesInLog, partProblems } from './api-parts.mjs';

const ESC = String.fromCharCode(27);
const part1 = [
  `2026-11-28T14:45:46.8689627Z  ${ESC}[32m✓${ESC}[39m src/a.test.ts ${ESC}[2m(27 tests)${ESC}[22m ${ESC}[33m60001ms${ESC}[39m`,
  '   ✓ a test inside the file 1200ms',
  ' ✓ src/b/c.test.ts (3 tests) 12ms',
].join('\n');
const part2 = [
  ' ↓ src/skipped.test.ts (2 tests | 2 skipped)',
  ' ✓ src/d.test.ts (1 test) 2500ms',
].join('\n');

test('reads each file of a log with its time, colours dropped', () => {
  assert.deepEqual(
    [...filesInLog(part1)],
    [
      ['src/a.test.ts', 60001],
      ['src/b/c.test.ts', 12],
    ],
  );
  assert.deepEqual(
    [...filesInLog(part2)],
    [
      ['src/skipped.test.ts', null],
      ['src/d.test.ts', 2500],
    ],
  );
});

test('the mean of the runs in whole seconds, at least 1, sorted by path', () => {
  const again = ' ✓ src/a.test.ts (27 tests) 40001ms';
  assert.deepEqual(durationsOf([part1, part2, again]), {
    'src/a.test.ts': 50,
    'src/b/c.test.ts': 1,
    'src/d.test.ts': 3,
  });
});

test('no problem when every file ran in exactly one part', () => {
  const files = ['src/a.test.ts', 'src/b/c.test.ts', 'src/skipped.test.ts', 'src/d.test.ts'];
  assert.deepEqual(partProblems(files, [part1, part2], 2), []);
});

test('names a file in no part, a file in two, an unknown file and a missing log', () => {
  const files = ['src/a.test.ts', 'src/b/c.test.ts', 'src/d.test.ts', 'src/e.test.ts'];
  const twice = `${part2}\n ✓ src/a.test.ts (27 tests) 5ms`;
  assert.deepEqual(partProblems(files, [part1, twice], 3), [
    '2 logs of parts, 3 expected',
    'src/a.test.ts: in parts 1, 2',
    'src/e.test.ts: in no part',
    'src/skipped.test.ts: reported, but not a test file of the package',
  ]);
});
