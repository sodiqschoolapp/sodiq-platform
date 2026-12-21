// The state of a task pull request as the loop reads it, shared by the
// builder's heartbeat hook (scripts/hooks/builder-heartbeat.mjs) and the
// watchdog workflow (.github/workflows/watchdog.yml, scripts/loop/watchdog.mjs),
// so both decide "does this task need its builder now" and "is its builder
// alive" the same way (docs/cloud-loop.md, section 9).
//
// Pure functions over what the GitHub REST API answers; no I/O here.

/**
 * The accounts the sessions and routines of the loop act as: the owner's and the
 * second developer's (owner, 21 December 2026; docs/decisions.md). A comment
 * counts for the loop only when one of them wrote it: the repository is public.
 * The same list is in .github/workflows/routines.yml, merge-reviewed.yml,
 * apps/api/src/deploy/merge-reviewed.ts and the skills; change them together.
 */
export const LOOP_ACCOUNTS = Object.freeze(['abbosc', 'mexriddin1']);

/** Whether a GitHub login is one of the loop's accounts. */
export const isLoopAccount = (login) => LOOP_ACCOUNTS.includes(login);

/** The mentions that buzz the phones of the people behind the loop. */
export const OWNER_MENTIONS = LOOP_ACCOUNTS.map((one) => `@${one}`).join(' ');

/** The marker of the one heartbeat comment of a task pull request. */
export const HEARTBEAT_MARKER = '<!-- builder-heartbeat -->';

/** A working builder always ends a tool call within this time (a command times out at 10 minutes). */
export const HEARTBEAT_FRESH_MS = 15 * 60_000;

/** The hook writes the heartbeat at most this often. */
export const HEARTBEAT_EVERY_MS = 2 * 60_000;

/** A pull request without a heartbeat comment falls back to the silence rule of before. */
export const SILENCE_STALL_MS = 45 * 60_000;

/** The newest `[review]` by the loop's account: its kind and the sha it names. */
export function newestVerdict(comments) {
  const reviews = comments.filter(
    (one) =>
      isLoopAccount(one.user?.login) &&
      typeof one.body === 'string' &&
      one.body.startsWith('[review]'),
  );
  const last = reviews.at(-1);
  if (last === undefined) return null;
  const line = last.body.split('\n', 1)[0];
  const kind =
    /^\[review\] (approved|changes needed|ready to merge|owner decision needed|stuck after three rounds|after the merge)/.exec(
      line,
    )?.[1] ?? 'other';
  const sha = /\bat ([0-9a-f]{40})\b/.exec(line)?.[1] ?? null;
  return { kind, sha, at: last.created_at, ciRed: /: CI red\b/.test(line) };
}

/**
 * Whether the task needs its builder now, and why. A task that waits for the
 * reviewer, for the owner, or for a merge does not: nobody should build then.
 *
 * @param {{ draft: boolean, labels: string[], headSha: string, comments: object[], headChecksFailed: boolean }} pr
 */
export function needsBuilder(pr) {
  if (pr.labels.includes('needs-owner'))
    return { needed: false, why: 'waits for the owner (needs-owner)' };
  const verdict = newestVerdict(pr.comments);
  if (verdict === null) return { needed: false, why: 'the plan waits for its review' };
  if (verdict.kind === 'owner decision needed' || verdict.kind === 'stuck after three rounds') {
    return { needed: false, why: `waits for the owner (${verdict.kind})` };
  }
  if (pr.draft && verdict.kind === 'approved')
    return { needed: true, why: 'the approved plan is being built' };
  if (verdict.kind === 'changes needed' && verdict.sha === pr.headSha) {
    // A CI red verdict whose head has since passed on a re-run waits for the
    // reviewer (finish-task step 9; review-pr step 1), not for the builder.
    if (verdict.ciRed && !pr.headChecksFailed) {
      return {
        needed: false,
        why: 'a CI red verdict whose checks passed since: waits for the reviewer',
      };
    }
    return {
      needed: true,
      why: verdict.ciRed ? 'a CI red verdict at the head' : 'changes needed at the head',
    };
  }
  if (!pr.draft && pr.headChecksFailed && verdict.sha !== pr.headSha) {
    return { needed: true, why: 'CI failed at the head' };
  }
  return { needed: false, why: 'waits for the reviewer or the merge' };
}

/** The heartbeat comment: `{ id, at, session, state }`, or null. */
export function readHeartbeat(comments) {
  const found = [...comments]
    .reverse()
    .find(
      (one) =>
        isLoopAccount(one.user?.login) &&
        typeof one.body === 'string' &&
        one.body.includes(HEARTBEAT_MARKER),
    );
  if (found === undefined) return null;
  const at = /at (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)/.exec(found.body)?.[1] ?? null;
  const session = /session `([^`]+)`/.exec(found.body)?.[1] ?? null;
  const state = /\b(working|stopped)\b/.exec(found.body)?.[1] ?? 'working';
  return { id: found.id, at, session, state };
}

/** The body of the heartbeat comment. */
export function heartbeatBody({ at, session, state }) {
  return `${HEARTBEAT_MARKER}\nBuilder heartbeat: ${state} at ${at}, session \`${session}\`. Written by the builder's hook (docs/cloud-loop.md, section 9); the watchdog resumes the task when it says stopped or is older than 15 minutes while the task needs its builder.`;
}

/** Whether a heartbeat shows a live builder at `now` (a Date). */
export function heartbeatAlive(beat, now) {
  if (beat === null || beat.at === null || beat.state === 'stopped') return false;
  return now.getTime() - Date.parse(beat.at) < HEARTBEAT_FRESH_MS;
}

/**
 * Whether the builder of a task that needs it is gone: its heartbeat says
 * stopped or is stale; without a heartbeat, nothing by the loop's account
 * (comment or head commit) for 45 minutes, the rule before the heartbeat.
 */
export function builderGone({ comments, headCommitAt }, now) {
  const beat = readHeartbeat(comments);
  if (beat !== null) return { gone: !heartbeatAlive(beat, now), beat };
  const times = comments
    .filter((one) => isLoopAccount(one.user?.login))
    .map((one) => Date.parse(one.created_at))
    .concat(headCommitAt ? [Date.parse(headCommitAt)] : []);
  const last = Math.max(0, ...times);
  return { gone: now.getTime() - last >= SILENCE_STALL_MS, beat: null };
}

/** The author of the watchdog's comments: the workflow's `github.token`. */
export const WATCHDOG_ACCOUNT = 'github-actions[bot]';

/**
 * Whether the start routine resumed the task, or the watchdog fired for it,
 * within `withinMs` before `now`. Only the loop's own authors count: the
 * repository is public, and anyone's "Watchdog: " must not hold a dead task.
 */
export function recentlyResumed(comments, now, withinMs = 10 * 60_000) {
  return comments.some(
    (one) =>
      typeof one.body === 'string' &&
      ((isLoopAccount(one.user?.login) && one.body.startsWith('Resumed by the start routine.')) ||
        (one.user?.login === WATCHDOG_ACCOUNT && one.body.startsWith('Watchdog: '))) &&
      now.getTime() - Date.parse(one.created_at) < withinMs,
  );
}

/** After this many fires on one head with no new commit, the watchdog calls the owner instead. */
export const MAX_FIRES_PER_HEAD = 3;

/** The words that mark the watchdog's comment calling the owner instead of firing. */
export const CAP_COMMENT_WORDS = 'The watchdog resumed this task';

/** The first words of that comment: the mentions, then the marking words. */
export const CAP_COMMENT_START = `${OWNER_MENTIONS} ${CAP_COMMENT_WORDS}`;

/**
 * Whether a comment is such a call. By its words after the mentions, not by its
 * whole start: a call written before the second account was added begins with
 * one mention only, and must still count.
 */
const isCapComment = (body) =>
  /^(?:@\S+ )+/.test(body) && body.replace(/^(?:@\S+ )+/, '').startsWith(`${CAP_COMMENT_WORDS} `);

/**
 * The watchdog's fires that count toward the cap: its comments after the head
 * was committed and after its newest call to the owner, so that the owner who
 * removes `needs-owner` gives the task three fires again.
 */
export function firesOnHead(comments, headCommitAt) {
  const ours = comments.filter(
    (one) => one.user?.login === WATCHDOG_ACCOUNT && typeof one.body === 'string',
  );
  const lastCap = Math.max(
    0,
    ...ours.filter((one) => isCapComment(one.body)).map((one) => Date.parse(one.created_at)),
  );
  const since = Math.max(Date.parse(headCommitAt), lastCap);
  return ours.filter(
    (one) =>
      one.body.startsWith('Watchdog: the builder is gone') && Date.parse(one.created_at) > since,
  ).length;
}
