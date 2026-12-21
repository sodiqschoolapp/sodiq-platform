// Run with `node --test scripts/loop/task-state.test.mjs` (CI: the step "Tests of the loop's scripts" of the job lint-types).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  builderGone,
  CAP_COMMENT_START,
  firesOnHead,
  heartbeatAlive,
  heartbeatBody,
  needsBuilder,
  newestVerdict,
  readHeartbeat,
  isLoopAccount,
  recentlyResumed,
} from './task-state.mjs';

const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const by = (body, created_at = '2026-11-25T09:00:00Z', login = 'abbosc', id = 1) => ({
  id,
  body,
  created_at,
  user: { login },
});
const pr = (comments, extra = {}) => ({
  draft: false,
  labels: [],
  headSha: HEAD,
  comments,
  headChecksFailed: false,
  ...extra,
});

test('the newest verdict is the last [review] by the loop account, with its kind and sha', () => {
  const verdict = newestVerdict([
    by(`[review] approved at ${OLD}`),
    by(`[review] changes needed at ${HEAD}: CI red (e2e)`),
    by('[review] ready to merge at x', '2026-11-25T10:00:00Z', 'someone-else'),
  ]);
  assert.deepEqual(
    { kind: verdict.kind, sha: verdict.sha, ciRed: verdict.ciRed },
    { kind: 'changes needed', sha: HEAD, ciRed: true },
  );
  assert.equal(newestVerdict([by('Acting on the review.')]), null);
});

test('a task needs its builder while its approved plan is built, and after changes needed or red CI at the head', () => {
  assert.equal(needsBuilder(pr([by(`[review] approved at ${OLD}`)], { draft: true })).needed, true);
  assert.equal(needsBuilder(pr([by(`[review] changes needed at ${HEAD}`)])).needed, true);
  assert.equal(
    needsBuilder(pr([by(`[review] changes needed at ${OLD}`)], { headChecksFailed: true })).needed,
    true,
  );
});

test('a task waiting for the reviewer, the owner or the merge does not need its builder', () => {
  // The plan waits for its review.
  assert.equal(needsBuilder(pr([], { draft: true })).needed, false);
  // A fix was pushed after changes needed: the new head waits for the reviewer.
  assert.equal(needsBuilder(pr([by(`[review] changes needed at ${OLD}`)])).needed, false);
  // Marked ready after an approved plan, CI green.
  assert.equal(needsBuilder(pr([by(`[review] approved at ${OLD}`)])).needed, false);
  assert.equal(needsBuilder(pr([by(`[review] ready to merge at ${HEAD}`)])).needed, false);
  assert.equal(
    needsBuilder(pr([by(`[review] owner decision needed at ${HEAD} @abbosc`)])).needed,
    false,
  );
  assert.equal(
    needsBuilder(pr([by(`[review] approved at ${OLD}`)], { draft: true, labels: ['needs-owner'] }))
      .needed,
    false,
  );
});

test('the heartbeat is read back from the body the hook writes', () => {
  const body = heartbeatBody({
    at: '2026-11-25T09:58:00.000Z',
    session: 'cse_one',
    state: 'working',
  });
  const beat = readHeartbeat([by('Progress: x'), { ...by(body), id: 7 }]);
  assert.deepEqual(beat, {
    id: 7,
    at: '2026-11-25T09:58:00.000Z',
    session: 'cse_one',
    state: 'working',
  });
  // Another author's copy of the marker is ignored.
  assert.equal(readHeartbeat([by(body, undefined, 'someone-else')]), null);
});

test('a heartbeat is alive for 15 minutes, and never once it says stopped', () => {
  const beat = { at: '2026-11-25T09:00:00Z', state: 'working' };
  assert.equal(heartbeatAlive(beat, new Date('2026-11-25T09:14:59Z')), true);
  assert.equal(heartbeatAlive(beat, new Date('2026-11-25T09:15:00Z')), false);
  assert.equal(
    heartbeatAlive({ ...beat, state: 'stopped' }, new Date('2026-11-25T09:01:00Z')),
    false,
  );
});

test('without a heartbeat, the builder is gone after 45 minutes with nothing by the loop account', () => {
  const comments = [by('Progress: x', '2026-11-25T09:00:00Z')];
  const at = (iso) =>
    builderGone({ comments, headCommitAt: '2026-11-25T08:00:00Z' }, new Date(iso)).gone;
  assert.equal(at('2026-11-25T09:44:00Z'), false);
  assert.equal(at('2026-11-25T09:45:00Z'), true);
});

test('a resume or a watchdog fire within ten minutes holds the next fire', () => {
  const now = new Date('2026-11-25T10:00:00Z');
  assert.equal(
    recentlyResumed([by('Resumed by the start routine.', '2026-11-25T09:55:00Z')], now),
    true,
  );
  assert.equal(
    recentlyResumed([by('Watchdog: fired', '2026-11-25T09:49:00Z', 'github-actions[bot]')], now),
    false,
  );
});

test('a CI red verdict whose head passed on a re-run waits for the reviewer, not the builder', () => {
  const red = [by(`[review] changes needed at ${HEAD}: CI red (e2e)`)];
  assert.equal(needsBuilder(pr(red, { headChecksFailed: true })).needed, true);
  assert.equal(needsBuilder(pr(red, { headChecksFailed: false })).needed, false);
});

test('only the loop account resumes and only the workflow fires: another author holds nothing', () => {
  const now = new Date('2026-11-25T10:00:00Z');
  const at = '2026-11-25T09:58:00Z';
  assert.equal(
    recentlyResumed([by('Watchdog: the builder is gone', at, 'github-actions[bot]')], now),
    true,
  );
  assert.equal(recentlyResumed([by('Watchdog: x', at, 'someone-else')], now), false);
  assert.equal(
    recentlyResumed([by('Resumed by the start routine.', at, 'someone-else')], now),
    false,
  );
  assert.equal(
    recentlyResumed([by('Resumed by the start routine.', at, 'github-actions[bot]')], now),
    false,
  );
});

test('the fires on one head count the workflow comments after the head commit only', () => {
  const comments = [
    by('Watchdog: the builder is gone (x)', '2026-11-25T08:00:00Z', 'github-actions[bot]'),
    by('Watchdog: the builder is gone (x)', '2026-11-25T09:10:00Z', 'github-actions[bot]'),
    by('Watchdog: the builder is gone (x)', '2026-11-25T09:20:00Z', 'someone-else'),
  ];
  assert.equal(firesOnHead(comments, '2026-11-25T09:00:00Z'), 1);
});

test('a call to the owner resets the count, so removing needs-owner gives three fires again', () => {
  const bot = (body, at) => by(body, at, 'github-actions[bot]');
  const comments = [
    bot('Watchdog: the builder is gone (x)', '2026-11-25T09:10:00Z'),
    bot('Watchdog: the builder is gone (x)', '2026-11-25T09:20:00Z'),
    bot('Watchdog: the builder is gone (x)', '2026-11-25T09:30:00Z'),
  ];
  assert.equal(firesOnHead(comments, '2026-11-25T09:00:00Z'), 3);
  comments.push(
    bot('@abbosc The watchdog resumed this task 3 times on abc1234', '2026-11-25T09:40:00Z'),
  );
  assert.equal(firesOnHead(comments, '2026-11-25T09:00:00Z'), 0);
  comments.push(bot('Watchdog: the builder is gone (x)', '2026-11-25T10:40:00Z'));
  assert.equal(firesOnHead(comments, '2026-11-25T09:00:00Z'), 1);
});

test('both loop accounts count, and nobody else does (owner, 21 December 2026)', () => {
  assert.equal(isLoopAccount('abbosc'), true);
  assert.equal(isLoopAccount('mexriddin1'), true);
  assert.equal(isLoopAccount('someone-else'), false);
  assert.equal(isLoopAccount(undefined), false);
  const verdict = newestVerdict([
    by(`[review] changes needed at ${OLD}`),
    by(`[review] approved at ${HEAD}`, '2026-11-25T09:10:00Z', 'mexriddin1'),
    by(`[review] changes needed at ${HEAD}`, '2026-11-25T09:20:00Z', 'someone-else'),
  ]);
  assert.equal(verdict.kind, 'approved');
  assert.equal(verdict.sha, HEAD);
});

test('a heartbeat by the second account is read, and the newest one counts', () => {
  const beat = (at, session, login, id) =>
    by(heartbeatBody({ at, session, state: 'working' }), at, login, id);
  const comments = [
    beat('2026-11-25T09:00:00Z', 'one', 'abbosc', 1),
    beat('2026-11-25T09:05:00Z', 'two', 'mexriddin1', 2),
    beat('2026-11-25T09:06:00Z', 'three', 'someone-else', 3),
  ];
  assert.deepEqual(readHeartbeat(comments), {
    id: 2,
    at: '2026-11-25T09:05:00Z',
    session: 'two',
    state: 'working',
  });
});

test('without a heartbeat, a comment by the second account keeps the builder alive', () => {
  const comments = [by('Acting on the review.', '2026-11-25T09:00:00Z', 'mexriddin1')];
  assert.equal(
    builderGone({ comments, headCommitAt: null }, new Date('2026-11-25T09:30:00Z')).gone,
    false,
  );
  assert.equal(
    builderGone({ comments, headCommitAt: null }, new Date('2026-11-25T09:50:00Z')).gone,
    true,
  );
});

test('a resume by the second account holds the next fire', () => {
  const comments = [by('Resumed by the start routine.', '2026-11-25T09:00:00Z', 'mexriddin1')];
  assert.equal(recentlyResumed(comments, new Date('2026-11-25T09:05:00Z')), true);
});

test('the call to the owner mentions both accounts, and an earlier call with one mention still resets the count', () => {
  assert.ok(CAP_COMMENT_START.startsWith('@abbosc @mexriddin1 The watchdog resumed this task'));
  const bot = (body, at) => by(body, at, 'github-actions[bot]');
  const fires = [
    bot('Watchdog: the builder is gone (x)', '2026-11-25T09:10:00Z'),
    bot('Watchdog: the builder is gone (x)', '2026-11-25T09:20:00Z'),
  ];
  for (const call of [
    `${CAP_COMMENT_START} 3 times on abc1234`,
    '@abbosc The watchdog resumed this task 3 times on abc1234',
  ]) {
    assert.equal(
      firesOnHead([...fires, bot(call, '2026-11-25T09:40:00Z')], '2026-11-25T09:00:00Z'),
      0,
    );
  }
  // The words alone, without a mention first, are not the workflow's call.
  assert.equal(
    firesOnHead(
      [...fires, bot('The watchdog resumed this task 3 times', '2026-11-25T09:40:00Z')],
      '2026-11-25T09:00:00Z',
    ),
    2,
  );
});
