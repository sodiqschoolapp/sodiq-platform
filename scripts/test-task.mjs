#!/usr/bin/env node
// `pnpm test:task`: the tests of a task, run locally before the push (owner, 1 December 2026).
// CI runs the whole suite on the pull request and stays the gate (`finish-task` step 1). Since
// every task changes a migration or a shared package, `pnpm test:changed` reran the whole suite
// (the forceRerunTriggers of apps/api/vitest.config.ts), about 9,000 API tests on four
// processors, twice per task, while the reviewers ran it too. This runs instead, per package:
// - the test files the task added or changed;
// - the tests beside each changed source file (`foo.service.ts` runs `foo.test.ts`,
//   `foo.database.test.ts`, `foo.*.test.ts` of the same folder);
// - the whole suite of a changed `packages/*` (small, pure and fast: calc, rules, shared);
// - the tests that hold a list of every route, table, action or text, whenever the package
//   they cover changed: these are where most red CI runs came from;
// - never the timing run (`speed.database.test.ts`): it measures under load and only CI's
//   result counts.
//
//   pnpm test:task            run them
//   pnpm test:task --list     print them and run nothing
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The packages whose tests run with Vitest, by folder. */
export const PACKAGES = [
  { dir: 'apps/api', name: '@sodiq/api' },
  { dir: 'apps/web', name: '@sodiq/web' },
  { dir: 'packages/calc', name: '@sodiq/calc' },
  { dir: 'packages/shared', name: '@sodiq/shared' },
  { dir: 'packages/timetable-rules', name: '@sodiq/timetable-rules' },
];

/** Packages run whole when any of their files changes. */
const WHOLE = new Set(['packages/calc', 'packages/shared', 'packages/timetable-rules']);

/** The tests that hold every route, table, action or text of the API. */
export const API_LIST_TESTS = [
  'src/database/catalog.test.ts',
  'src/database/codegen.test.ts',
  'src/http/file-routes.test.ts',
  'src/modules/access/key-routes.test.ts',
  'src/modules/access/permission-checklist.test.ts',
  'src/modules/access/route-ids.test.ts',
  'src/modules/access/route-permissions.test.ts',
  'src/modules/access/route-scopes.test.ts',
  'src/modules/assistant/assistant-file-routes.test.ts',
  'src/modules/assistant/assistant-map.test.ts',
  // Task 11.38: its cases name controls of the map; a control moved to another file breaks them.
  'src/modules/assistant/eval/eval.test.ts',
  'src/modules/audit/audit-entries.test.ts',
  'src/modules/audit/exports-logged.test.ts',
  'src/modules/auth/public-routes.test.ts',
  'src/modules/modules.test.ts',
  'src/openapi/openapi.test.ts',
];

/** The tests that hold every text, page and generated file of the web app. */
export const WEB_LIST_TESTS = [
  'src/i18n/locales.test.ts',
  'tooling/hard-coded-text.test.ts',
  'tooling/platform-map.test.ts',
  // Task 11.38: it walks every component for its fields; a new field outside a form fails it.
  'tooling/required-marks.test.ts',
];

/** Never run locally: the timing run measures under load (`speed.database.test.ts`). */
const LOCAL_NEVER = /(^|\/)speed\.database\.test\.ts$/;

const TEST = /\.test\.tsx?$/;
const SOURCE = /\.tsx?$/;

/** Changes outside the packages that the API's list tests read. */
const API_INPUTS = [/^db\/migrations\//, /^packages\/shared\/src\//, /^docs\/security\//];

/** Changes outside the web app that its list tests read. */
const WEB_INPUTS = [/^packages\/shared\/src\//];

/**
 * The test files to run, per package folder, for the changed files (paths from the repository
 * root). `listDir(folder)` answers the file names of a folder of the repository; `exists(path)`
 * whether a file is there.
 */
export function testsOfTask(changed, listDir, exists) {
  const picked = new Map(PACKAGES.map((one) => [one.dir, new Set()]));
  const whole = new Set();
  const add = (dir, file) => {
    if (!LOCAL_NEVER.test(file) && exists(posix.join(dir, file))) {
      picked.get(dir).add(file);
    }
  };
  for (const path of changed) {
    const owner = PACKAGES.find((one) => path.startsWith(`${one.dir}/`));
    if (owner === undefined) {
      continue;
    }
    const inner = path.slice(owner.dir.length + 1);
    if (WHOLE.has(owner.dir)) {
      whole.add(owner.dir);
      continue;
    }
    if (TEST.test(inner)) {
      add(owner.dir, inner);
      continue;
    }
    if (!SOURCE.test(inner)) {
      continue;
    }
    const folder = posix.dirname(inner);
    const stem = posix.basename(inner).split('.')[0];
    for (const name of listDir(posix.join(owner.dir, folder))) {
      if (TEST.test(name) && name.split('.')[0] === stem) {
        add(owner.dir, posix.join(folder, name));
      }
    }
  }
  const touches = (dir, inputs) =>
    changed.some((path) => path.startsWith(`${dir}/`) || inputs.some((one) => one.test(path)));
  if (touches('apps/api', API_INPUTS)) {
    for (const file of API_LIST_TESTS) add('apps/api', file);
  }
  if (touches('apps/web', WEB_INPUTS)) {
    for (const file of WEB_LIST_TESTS) add('apps/web', file);
  }
  return PACKAGES.map((one) => ({
    ...one,
    whole: whole.has(one.dir),
    files: [...picked.get(one.dir)].sort(),
  })).filter((one) => one.whole || one.files.length > 0);
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean);
}

function main() {
  const root = git('rev-parse', '--show-toplevel')[0];
  process.chdir(root);
  const changed = [
    ...new Set([
      ...git('diff', '--name-only', '--diff-filter=d', 'origin/main...HEAD'),
      ...git('diff', '--name-only', '--diff-filter=d', 'HEAD'),
      ...git('ls-files', '--others', '--exclude-standard'),
    ]),
  ];
  const runs = testsOfTask(
    changed,
    (folder) => (existsSync(folder) ? readdirSync(folder) : []),
    (path) => existsSync(path),
  );
  for (const run of runs) {
    console.log(`${run.name}: ${run.whole ? 'every test' : run.files.join(' ')}`);
  }
  if (process.argv.includes('--list') || runs.length === 0) {
    if (runs.length === 0) console.log('No test of this task to run.');
    return;
  }
  const build = spawnSync('pnpm', ['turbo', 'run', 'build', '--filter=./packages/*'], {
    stdio: 'inherit',
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
  let failed = false;
  for (const run of runs) {
    const args = ['--filter', run.name, 'exec', 'vitest', 'run', ...(run.whole ? [] : run.files)];
    const result = spawnSync('pnpm', args, { stdio: 'inherit' });
    if (result.status !== 0) failed = true;
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
