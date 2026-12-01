import assert from 'node:assert/strict';
import { test } from 'node:test';
import { API_LIST_TESTS, WEB_LIST_TESTS, testsOfTask } from './test-task.mjs';

const FILES = {
  'apps/api/src/modules/people': [
    'parent-accounts.service.ts',
    'parent-accounts.test.ts',
    'parent-accounts.database.test.ts',
    'parent-login.test.ts',
    'relatives.service.ts',
  ],
  'apps/api/src/modules/timetable': ['speed.database.test.ts', 'speed.ts'],
  'apps/web/src/features/people': ['student-relatives.tsx', 'student-relatives.test.tsx'],
};
const listDir = (folder) => FILES[folder] ?? [];
const exists = () => true;
const filesOf = (runs, dir) => runs.find((one) => one.dir === dir)?.files ?? [];

test('a changed source file runs the tests of its own name beside it, and the list tests', () => {
  const runs = testsOfTask(
    ['apps/api/src/modules/people/parent-accounts.service.ts'],
    listDir,
    exists,
  );
  const api = filesOf(runs, 'apps/api');
  assert.ok(api.includes('src/modules/people/parent-accounts.test.ts'));
  assert.ok(api.includes('src/modules/people/parent-accounts.database.test.ts'));
  assert.ok(!api.includes('src/modules/people/parent-login.test.ts'));
  for (const file of API_LIST_TESTS) assert.ok(api.includes(file), file);
  assert.equal(filesOf(runs, 'apps/web').length, 0);
});

test('a changed test file runs itself', () => {
  const runs = testsOfTask(
    ['apps/web/src/features/people/student-relatives.test.tsx'],
    listDir,
    exists,
  );
  const web = filesOf(runs, 'apps/web');
  assert.ok(web.includes('src/features/people/student-relatives.test.tsx'));
  for (const file of WEB_LIST_TESTS) assert.ok(web.includes(file), file);
});

test('a changed shared package runs whole, and the list tests of both apps', () => {
  const runs = testsOfTask(['packages/shared/src/relatives.ts'], listDir, exists);
  assert.ok(runs.find((one) => one.dir === 'packages/shared')?.whole);
  assert.equal(filesOf(runs, 'apps/api').length, API_LIST_TESTS.length);
  assert.equal(filesOf(runs, 'apps/web').length, WEB_LIST_TESTS.length);
});

test('a migration runs the API list tests only', () => {
  const runs = testsOfTask(['db/migrations/0203_example.sql'], listDir, exists);
  assert.deepEqual(
    runs.map((one) => one.dir),
    ['apps/api'],
  );
});

test('the timing run never runs locally', () => {
  const runs = testsOfTask(
    [
      'apps/api/src/modules/timetable/speed.ts',
      'apps/api/src/modules/timetable/speed.database.test.ts',
    ],
    listDir,
    exists,
  );
  assert.ok(!filesOf(runs, 'apps/api').some((file) => file.includes('speed.database')));
});

test('a deleted or missing test is not run, and docs alone run nothing', () => {
  assert.deepEqual(testsOfTask(['docs/progress.md'], listDir, exists), []);
  const runs = testsOfTask(
    ['apps/api/src/gone.test.ts'],
    listDir,
    (path) => !path.includes('gone'),
  );
  assert.ok(!filesOf(runs, 'apps/api').includes('src/gone.test.ts'));
});
