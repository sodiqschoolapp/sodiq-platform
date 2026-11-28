#!/usr/bin/env node
// CI, after the API parts: every test file of apps/api ran in exactly one part (owner,
// 28 November 2026: "make CIs as fast as possible without losing any quality"). The parts take
// their times from earlier runs (`scripts/test-durations.mjs`), so this proves that no file
// was left out or run twice, whatever the times were.
//
//   node scripts/ci/api-parts-check.mjs <parts> <log of part 1> … <log of part n>
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { partProblems } from './api-parts.mjs';

const [parts, ...logs] = process.argv.slice(2);
if (parts === undefined || !/^[1-9][0-9]*$/.test(parts)) {
  console.error('Give the number of parts, then the log of each part.');
  process.exit(1);
}
const root = resolve(import.meta.dirname, '../../apps/api');
// The `include` of apps/api/vitest.config.ts.
const expected = globSync('src/**/*.test.ts', { cwd: root }).map((file) =>
  file.split('\\').join('/'),
);
const problems = partProblems(
  expected,
  logs.map((log) => readFileSync(log, 'utf8')),
  Number(parts),
);
if (problems.length > 0) {
  console.error(`The API parts did not run every test file exactly once:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`${String(expected.length)} test files, each in exactly one of ${parts} parts.`);
