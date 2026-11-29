#!/usr/bin/env node
// Writes the seconds of each API test file from the logs of the API parts of CI runs, so the
// parts stay of the same time as files are added (apps/api/src/testing/duration-sequencer.ts).
// A file's time swings from run to run with what runs beside it, so the mean of a few runs
// splits better.
//
// CI does this itself since 28 November 2026: the job `api-split` reads the logs of the last
// runs on main and hands the times to every part (.github/workflows/ci.yml).
// apps/api/test-durations.json is what it falls back to when no log is found; refresh it by
// hand with the logs of the "tests (api n/6)" and "tests (api demo n/2)" jobs of a run:
//
//   node scripts/test-durations.mjs run1-part1.log … run2-part6.log
//   node scripts/test-durations.mjs --out <file> <logs>
//
// A file missing from the logs counts as the median.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { durationsOf } from './ci/api-parts.mjs';

const args = process.argv.slice(2);
let target = resolve(import.meta.dirname, '../apps/api/test-durations.json');
if (args[0] === '--out') {
  const out = args[1];
  if (out === undefined) {
    console.error('Give the file after --out.');
    process.exit(1);
  }
  target = resolve(out);
  args.splice(0, 2);
}
if (args.length === 0) {
  console.error('Give the log files of the API parts of one CI run or more.');
  process.exit(1);
}
const sorted = durationsOf(args.map((log) => readFileSync(log, 'utf8')));
if (Object.keys(sorted).length === 0) {
  console.error('No test file found in the logs; nothing written.');
  process.exit(1);
}
writeFileSync(target, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`${String(Object.keys(sorted).length)} files written to ${target}`);
