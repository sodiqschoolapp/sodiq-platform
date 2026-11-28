// What the CI log of an API part says about its test files, read by
// `scripts/test-durations.mjs` (the times of the parts) and `scripts/ci/api-parts-check.mjs`
// (every file in exactly one part). Vitest's default reporter writes one line per file:
//
//   ✓ src/modules/journal/attendance.test.ts (21 tests) 49697ms
//   ↓ src/modules/x.test.ts (3 tests | 3 skipped)
//
// with colours in CI, which are dropped first.

const COLOUR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const FILE_LINE = /(?:✓|×|❯|↓) (src\/\S+\.test\.ts) \([^)]*\)(?: (\d+)ms)?/;

/**
 * The test files a log reports, each with its milliseconds (`null` when the line gives none).
 * A file named twice in one log (a file line repeated by the reporter) is kept once.
 * @param {string} text
 * @returns {Map<string, number | null>}
 */
export function filesInLog(text) {
  const files = new Map();
  for (const row of text.replace(COLOUR, '').split('\n')) {
    const found = FILE_LINE.exec(row);
    if (found === null) continue;
    const [, file, ms] = found;
    const time = ms === undefined ? null : Number(ms);
    if (!files.has(file) || (files.get(file) === null && time !== null)) files.set(file, time);
  }
  return files;
}

/**
 * The seconds per file: the mean over the logs that give the file a time, whole, at least 1,
 * sorted by path.
 * @param {readonly string[]} texts
 * @returns {Record<string, number>}
 */
export function durationsOf(texts) {
  const runs = new Map();
  for (const text of texts) {
    for (const [file, ms] of filesInLog(text)) {
      if (ms === null) continue;
      const times = runs.get(file) ?? [];
      times.push(ms / 1000);
      runs.set(file, times);
    }
  }
  const seconds = [...runs].map(([file, times]) => [
    file,
    Math.max(1, Math.round(times.reduce((sum, time) => sum + time, 0) / times.length)),
  ]);
  return Object.fromEntries(seconds.sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * What is wrong with the parts of one run: a test file that no part ran, a file that two parts
 * ran, a file reported that does not exist, or a number of logs other than the parts.
 * @param {readonly string[]} expected the test files of the package (`src/...`)
 * @param {readonly string[]} texts the log of each part of the run
 * @param {number} parts
 * @returns {string[]} the problems, none when every file ran in exactly one part
 */
export function partProblems(expected, texts, parts) {
  const problems = [];
  if (texts.length !== parts) {
    problems.push(`${String(texts.length)} logs of parts, ${String(parts)} expected`);
  }
  const seen = new Map();
  texts.forEach((text, index) => {
    for (const file of filesInLog(text).keys()) {
      seen.set(file, [...(seen.get(file) ?? []), index + 1]);
    }
  });
  const known = new Set(expected);
  for (const file of [...expected].sort()) {
    const where = seen.get(file) ?? [];
    if (where.length === 0) problems.push(`${file}: in no part`);
    if (where.length > 1) problems.push(`${file}: in parts ${where.join(', ')}`);
  }
  for (const file of [...seen.keys()].sort()) {
    if (!known.has(file)) problems.push(`${file}: reported, but not a test file of the package`);
  }
  return problems;
}
