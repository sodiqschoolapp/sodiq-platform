import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  languageSchema,
  type Clock,
  type Language,
  type PersonName,
  type SecondStepState,
  type SessionKind,
  type SessionResponse,
  type TelegramLinksList,
} from '@sodiq/shared';
import { sql, type RawBuilder } from 'kysely';
import { REAL_CLOCK } from '../../clock/clock.module.js';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import {
  branchChoices,
  currentAssignments,
  rolesOf,
  type CurrentAssignment,
} from '../access/current-assignments.js';
import { Audit } from '../audit/audit.service.js';
import { staffAccountBlocked } from '../people/staff-account.js';
import { idleLimitMs } from './idle-limit.js';
import { isLogin } from './login.js';
import { hashPassword, verifyPassword } from './password-hash.js';
import { closeOpenResetLinks } from './reset-links.js';
import { claimKeyHash } from './claim-key.js';
import { branchToday } from '../access/taught-scope.js';
import { isParentAccount, ownRelativeName, parentAccountBlocked } from './parent-account.js';
import { SecondStepRule } from './second-step-rule.js';
import { answerOf, owesAStep } from './session-answer.js';
import {
  endByTime,
  isTrusted,
  latestEndOf,
  SESSION_MAX_LIFE_MS,
  type EndByTime,
  type SessionMoments,
} from './session-life.js';
import { deviceTokenHash, SignInThrottle } from './sign-in-throttle.service.js';
import type { TelegramLaunch } from '../portal/telegram/init-data.js';
import { TelegramLinks } from './telegram-links.js';

/**
 * The token in the session cookie is this many random bytes from
 * `crypto.randomBytes`, written as base64url (43 characters). It is the only
 * secret of a session; 32 bytes cannot be guessed.
 */
export const SESSION_TOKEN_BYTES = 32;

/** What the database keeps of a token: its SHA-256, so a reader of the table cannot use a session. */
function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function randomToken(): string {
  return randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
}

/**
 * A first and last name answered by one of the name functions of
 * db/migrations/0027 (`own_person_name`, `reset_by_person_name`), each of
 * which answers a name only (task 2.3a, decision 9).
 */
async function personName(
  transaction: Transaction,
  call: RawBuilder<unknown>,
): Promise<PersonName | null> {
  const found = await sql<{ first_name: string | null; last_name: string | null }>`
    select first_name, last_name from ${call}
  `.execute(transaction);
  const row = found.rows[0];
  return row?.first_name == null || row.last_name == null
    ? null
    : { firstName: row.first_name, lastName: row.last_name };
}

/** The session of a request, read from the database on that request. */
export interface ActiveSession {
  sessionId: string;
  accountId: string;
  /**
   * A staff account or a relative's Parent account (task 11.1), read on every request. A
   * parent session has no assignment, and the permission guard lets it reach only the routes
   * marked `AnySignedIn({ parent: true })`.
   */
  kind: SessionKind;
  login: string;
  /**
   * Where the session stands with the second step. `pending`: nothing but the
   * second step is allowed; `set_up_required`: nothing but its set-up.
   */
  secondStep: SecondStepState;
  /** A first or reset password is in use: nothing but the password change is allowed. */
  mustChangePassword: boolean;
  /**
   * The login of the administrator who reset the password, while the reset
   * password is in use; the answer shows their name (`Sessions.answerOf`).
   */
  passwordResetBy: string | null;
  /**
   * On a trusted device: the moment the session ends, 7 days after its
   * sign-in. `null` while the session is not trusted.
   */
  trustedUntil: Date | null;
  /** The language of the account (`12`, Language). */
  language: Language;
  /**
   * Task 11.4: the Telegram link the session was opened through, or wrote (a parent in the
   * mini app); `null` otherwise. Ending that link ends the session (plan of #298, decision 7).
   */
  telegramLinkId: string | null;
  /**
   * The assignments of the account that are in force at this request (role and
   * branch). Read again on every request: a role that was given or ended
   * counts at the next one.
   */
  assignments: CurrentAssignment[];
}

/** A refusal of the guard for a session that still owes a step of its sign-in. */
export type OwedStep =
  'second_step_required' | 'password_change_required' | 'second_step_set_up_required';

/**
 * What a session owes, in the order of `SessionGuard`: the second step comes
 * before the forced password change, and the set-up after it.
 */
export function owedStepOf(
  secondStep: SecondStepState,
  mustChangePassword: boolean,
): OwedStep | null {
  if (secondStep === 'pending') {
    return 'second_step_required';
  }
  if (mustChangePassword) {
    return 'password_change_required';
  }
  if (secondStep === 'set_up_required') {
    return 'second_step_set_up_required';
  }
  return null;
}

/** A session as `peek` reads it: in force now, and whether it still owes a step. */
export interface PeekedSession {
  sessionId: string;
  accountId: string;
  /** Task 11.1: a parent session has no live connection (it gets no notification). */
  kind: SessionKind;
  owedStep: OwedStep | null;
}

/** The stored language. The check constraint of `accounts` allows no other value. */
function languageOf(stored: string): Language {
  return languageSchema.parse(stored);
}

export interface SignedIn {
  /** For the cookie. It is stored nowhere on the server. */
  token: string;
  /** For the device cookie: the one the browser sent, or a new one. */
  deviceToken: string;
  session: ActiveSession;
}

/** What a request that checks a password says about where it comes from. */
export interface PasswordCheckOrigin {
  /** The token of the device cookie, if the browser sent one. */
  deviceToken: string | undefined;
  requestId?: string;
}

export interface SignInOrigin extends PasswordCheckOrigin {
  /** The browser as it names itself; a label for the session list. */
  userAgent: string | undefined;
  /** The "Trust this device" switch of the sign-in page. */
  trustDevice: boolean;
  /**
   * Task 11.4: the checked launch data of the mini app the sign-in came from; a Parent account
   * links its chat once no step is owed. Left out in a browser.
   */
  telegram?: TelegramLaunch;
}

/** Task 11.4: what the mini app's opening from a linked chat says about where it comes from. */
export interface LaunchOrigin {
  deviceToken: string | undefined;
  userAgent: string | undefined;
  requestId?: string;
}

/** One open session of an account, as the profile lists it. */
export interface ListedSession {
  id: string;
  startedAt: Date;
  lastUsedAt: Date;
  userAgent: string | null;
  current: boolean;
  /** 7 days after the sign-in, for the session of a trusted device; otherwise `null`. */
  trustedUntil: Date | null;
}

/** The session whose trust may begin, as the request found it. */
export interface TrustCandidate {
  sessionId: string;
  accountId: string;
  mustChangePassword: boolean;
}

/**
 * Sign-in, sign-out and the password change (docs/spec/13-technology.md,
 * Security: cookie sessions kept in the database, ended after a period without
 * use, or kept for 7 days on a trusted device; every session ends 7 days after
 * sign-in at the latest; sign-in attempts limited). Every one writes its audit
 * entry in the same transaction; none of them holds a password or a token.
 */
@Injectable()
export class Sessions {
  /** Hashed once: an unknown login then takes as long as a wrong password. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    private readonly throttle: SignInThrottle,
    private readonly secondSteps: SecondStepRule,
    private readonly telegramLinks: TelegramLinks,
    // Task 10.5 (decision 1, Look first): the timing of sessions, trust and one-time passwords
    // follows real time, so that a jump of the demo clock signs nobody out. The roles and the
    // staff status in force follow the transaction's moment (`transactionMoment`), the demo
    // clock. Without the demo clock both are one clock.
    @Inject(REAL_CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Opens a session. For an account with a second step it is the first of two
   * steps: the session exists, and reaches nothing but the second step until a
   * code is given (`TwoStep.pass`).
   * An unknown login and a wrong password are refused alike
   * (`sign_in_failed`), and both are counted: after five failures each further
   * attempt waits (`too_many_attempts`). A first or reset password past the
   * moment stored with it (7 days for staff; 30 days for a parent's first
   * password, 7 for a parent's reset) is refused as `password_expired`, and
   * a locked account as `account_locked`, but only to somebody who typed the
   * password correctly.
   *
   * With "Trust this device" the session has no idle sign-out from the moment
   * it owes no step: here, when the account has no second step and needs none,
   * otherwise at the second step (`beginTrust`). A sign-in with a first or
   * reset password never becomes trusted.
   */
  async signIn(login: string, password: string, origin: SignInOrigin): Promise<SignedIn> {
    // Text that no login can be is an unknown login. It is not sent to the
    // database, which would refuse some of it (a zero byte) with a fault, and
    // it is not counted: no account can ever have it.
    const found = isLogin(login)
      ? await this.transactions.run([], async (transaction) => {
          const account = await transaction
            .selectFrom('accounts')
            .select([
              'id',
              'password_hash',
              'must_change_password',
              'password_expires_at',
              'password_reset_by',
              'locked_at',
              'language',
            ])
            .where('login', '=', login)
            .executeTakeFirst();
          const key = await this.throttle.keyOf(
            transaction,
            login,
            account?.id,
            origin.deviceToken,
          );
          return { account, key };
        })
      : undefined;
    if (found !== undefined) {
      await this.throttle.begin(found.key);
    }
    const account = found?.account;
    // Outside a transaction: the hash takes tens of milliseconds.
    const stored = account?.password_hash ?? (await this.unknownLoginHash());
    const matches = await verifyPassword(stored, password);
    if (found === undefined || account === undefined || !matches) {
      if (account !== undefined) {
        await this.recordFailedSignIn(account.id, origin.requestId);
      }
      throw new ApiException('sign_in_failed', 401);
    }
    await this.throttle.passed(found.key);
    if (account.locked_at !== null) {
      await this.recordLockedSignIn(account.id, origin.requestId);
      throw new ApiException('account_locked', 403);
    }
    const now = this.clock.now();
    // Task 2.2a: an inactive or left staff member is refused only after the
    // password matched, as a locked account is (correction 3 of the review of
    // pull request #53), and the attempt goes into the sign-in history.
    if (
      await this.transactions.run([], async (transaction) =>
        staffAccountBlocked(transaction, account.id, await transactionMoment(transaction)),
      )
    ) {
      await this.recordInactiveSignIn(account.id, origin.requestId);
      throw new ApiException('account_inactive', 403);
    }
    // Task 11.1 (decision 6): a Parent account that can no longer sign in is answered as a
    // wrong password, so the answer tells no account apart; the attempt is in the history.
    const parent = await this.transactions.run([], (transaction) =>
      isParentAccount(transaction, account.id),
    );
    if (
      parent &&
      (await this.transactions.run([], async (transaction) =>
        parentAccountBlocked(transaction, account.id, await transactionMoment(transaction)),
      ))
    ) {
      await this.recordFailedSignIn(account.id, origin.requestId);
      throw new ApiException('sign_in_failed', 401);
    }
    if (account.password_expires_at !== null && account.password_expires_at <= now) {
      throw new ApiException('password_expired', 401);
    }

    const token = randomToken();
    const deviceToken = origin.deviceToken ?? randomToken();
    const signedIn = await this.transactions.run([], async (transaction) => {
      // The row of the account is locked until the session is written: a lock
      // of the account at the same moment (`AccountLocks.lock` takes the same
      // row) comes either before this, and is seen here, or after it, and ends
      // the new session. The password may also have been changed since it was
      // checked above.
      const current = await transaction
        .selectFrom('accounts')
        .select(['password_hash', 'locked_at'])
        .where('id', '=', account.id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (current.password_hash !== account.password_hash) {
        throw new ApiException('sign_in_failed', 401);
      }
      if (current.locked_at !== null) {
        return 'locked' as const;
      }
      // Task 11.34 (spec review of the code of #422, must-fix 3): the switch to family accounts
      // locks the account rows it switches off; a switch at the same moment either committed
      // before this lock, and is read here, after it, or comes after this session and ends it.
      // The moment is the later of this transaction's and the switch's, so a switch read after
      // the wait counts even when this transaction began before it.
      if (parent) {
        let at = await transactionMoment(transaction);
        const switched = await transaction
          .selectFrom('family_accounts_switch')
          .select('switched_at')
          .executeTakeFirst();
        if (switched !== undefined && switched.switched_at > at) {
          at = switched.switched_at;
        }
        if (await parentAccountBlocked(transaction, account.id, at)) {
          throw new ApiException('sign_in_failed', 401);
        }
      }
      const assignments = await currentAssignments(
        transaction,
        account.id,
        await transactionMoment(transaction),
      );
      const secondStep = await this.secondSteps.stateOf(
        transaction,
        account.id,
        null,
        rolesOf(assignments),
      );
      // Task 11.1 (decision 2): "Trust this device" is not approved for a parent; the
      // sign-in of a Parent account is never trusted and asks for no trust.
      const trustDevice = origin.trustDevice && !parent;
      const trusted = trustDevice && secondStep === 'not_needed' && !account.must_change_password;
      const session = await transaction
        .insertInto('sessions')
        .values({
          account_id: account.id,
          token_hash: tokenHash(token),
          created_at: now,
          last_used_at: now,
          user_agent: origin.userAgent ?? null,
          trust_requested: trustDevice,
          trusted_from: trusted ? now : null,
        })
        .returning(['id', 'created_at'])
        .executeTakeFirstOrThrow();
      // From now on failures from this browser have a count of their own.
      await transaction
        .insertInto('known_devices')
        .values({
          token_hash: deviceTokenHash(deviceToken),
          account_id: account.id,
          first_signed_in_at: now,
        })
        .onConflict((conflict) => conflict.columns(['token_hash', 'account_id']).doNothing())
        .execute();
      await this.audit.record(transaction, {
        branchId: null,
        actorId: account.id,
        action: 'auth.sign_in',
        record: { type: 'session', id: session.id },
        // "A sign-in with trust is recorded in the sign-in history."
        details: trustDevice ? { secondStep, trustRequested: true } : { secondStep },
        ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
      });
      if (trusted) {
        await this.recordTrustBegun(transaction, account.id, session, origin.requestId);
      }
      // Task 11.4 (decision 5): the chat of the mini app is linked once the session owes no
      // step; with a first or reset password the change links it (`changePassword`). The row
      // of the account is held above, so this is the lock order of every link.
      let telegramLinkId: string | null = null;
      if (parent && origin.telegram !== undefined && !account.must_change_password) {
        telegramLinkId = await this.telegramLinks.link(transaction, {
          accountId: account.id,
          sessionId: session.id,
          telegramUserId: origin.telegram.telegramUserId,
          firstName: origin.telegram.firstName,
          ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
        });
      }
      return {
        token,
        deviceToken,
        session: {
          sessionId: session.id,
          accountId: account.id,
          kind: parent ? ('parent' as const) : ('staff' as const),
          login,
          secondStep,
          mustChangePassword: account.must_change_password,
          passwordResetBy: await this.loginOf(transaction, account.password_reset_by),
          trustedUntil: trusted ? latestEndOf(session) : null,
          language: languageOf(account.language),
          telegramLinkId,
          assignments,
        },
      };
    });
    if (signedIn === 'locked') {
      // After the transaction: the refusal must not undo its own audit entry.
      await this.recordLockedSignIn(account.id, origin.requestId);
      throw new ApiException('account_locked', 403);
    }
    return signedIn;
  }

  /**
   * Begins the trust of a session whose sign-in asked for it, once the session
   * owes no step: called in the transaction that passes the second step or
   * confirms its set-up. Nothing begins while a first or reset password is in
   * use, nor after the trust of the session was ended. Answers the moment the
   * session ends if it is trusted now, otherwise `null`.
   */
  async beginTrust(
    transaction: Transaction,
    session: TrustCandidate,
    requestId?: string,
  ): Promise<Date | null> {
    if (!session.mustChangePassword) {
      const begun = await transaction
        .updateTable('sessions')
        .set({ trusted_from: this.clock.now() })
        .where('id', '=', session.sessionId)
        .where('trust_requested', '=', true)
        .where('trusted_from', 'is', null)
        .where('trust_ended_at', 'is', null)
        .where('ended_at', 'is', null)
        .returning(['id', 'created_at'])
        .executeTakeFirst();
      if (begun !== undefined) {
        await this.recordTrustBegun(transaction, session.accountId, begun, requestId);
      }
    }
    const found = await transaction
      .selectFrom('sessions')
      .select(['created_at', 'trusted_from', 'trust_ended_at'])
      .where('id', '=', session.sessionId)
      .executeTakeFirst();
    return found !== undefined && isTrusted(found) ? latestEndOf(found) : null;
  }

  /**
   * The session a token stands for, while it has not ended. Every call is a
   * use: it moves the moment of the last use. A session that was not used for
   * the idle limit is over, unless its device is trusted, and every session is
   * over 7 days after its sign-in, whatever its row says; the first request
   * after that writes the end down. A locked account has no session.
   *
   * The roles of the account are read once, in the transaction of the use, and
   * that one reading decides everything of this request: the idle limit of the
   * use, the end that is written down if the session is over, the second step
   * and the assignments of the answer. A session is therefore never used under
   * one limit and ended under another; a role that is given or ended while the
   * request runs counts from the next request.
   */
  async resolve(token: string): Promise<ActiveSession | undefined> {
    const now = this.clock.now();
    return this.transactions.run([], async (transaction) => {
      const owner = await transaction
        .selectFrom('sessions')
        .select('account_id')
        .where('token_hash', '=', tokenHash(token))
        .where('ended_at', 'is', null)
        .executeTakeFirst();
      if (owner === undefined) {
        return undefined;
      }
      const assignments = await currentAssignments(
        transaction,
        owner.account_id,
        await transactionMoment(transaction),
      );
      const roles = rolesOf(assignments);
      const limit = idleLimitMs(roles);
      const use = () =>
        transaction
          .updateTable('sessions')
          // Never backwards: of two requests at the same moment the later clock stays.
          .set({ last_used_at: sql<Date>`greatest(last_used_at, ${now})` })
          .where('token_hash', '=', tokenHash(token))
          .where('ended_at', 'is', null)
          .where('created_at', '>', new Date(now.getTime() - SESSION_MAX_LIFE_MS))
          // The same rule as `endByTime`, in one statement with the use.
          .where((builder) =>
            builder.or([
              builder.and([
                builder('trusted_from', 'is not', null),
                builder('trust_ended_at', 'is', null),
              ]),
              builder('last_used_at', '>', new Date(now.getTime() - limit)),
            ]),
          )
          .returning([
            'id',
            'account_id',
            'second_step_passed_at',
            'created_at',
            'trusted_from',
            'trust_ended_at',
            'telegram_link_id',
          ])
          .executeTakeFirst();
      let used = await use();
      if (used === undefined && (await this.endIfOver(transaction, token, now, limit))) {
        // Another request used the session in between: it is in force.
        used = await use();
      }
      if (used === undefined) {
        return undefined;
      }
      const account = await transaction
        .selectFrom('accounts')
        .select(['login', 'must_change_password', 'password_reset_by', 'locked_at', 'language'])
        .where('id', '=', used.account_id)
        .executeTakeFirstOrThrow();
      if (account.locked_at !== null) {
        // A lock ends every session; this holds also if one were still open.
        return undefined;
      }
      // An inactive or left staff member is refused on every request from the
      // date of the status, read from the stored rows (task 2.2a).
      if (
        await staffAccountBlocked(
          transaction,
          used.account_id,
          await transactionMoment(transaction),
        )
      ) {
        return undefined;
      }
      // Task 11.1 (decision 6): a Parent account that can no longer sign in reaches nothing.
      // Task 11.34 (plan of #422, decision 7): and this request ends the session, written in
      // this transaction, which returns and so commits (`edge/close-relatives`: "its sessions
      // and chat links end"); a later return of the responsibility needs a new sign-in.
      const parent = await isParentAccount(transaction, used.account_id);
      if (parent) {
        const at = await transactionMoment(transaction);
        if (await parentAccountBlocked(transaction, used.account_id, at)) {
          await transaction
            .updateTable('sessions')
            .set({ ended_at: at, end_reason: 'blocked' })
            .where('id', '=', used.id)
            .where('ended_at', 'is', null)
            .execute();
          // And its chat links (permission review of the code of #422, should-fix 4), with no
          // message, as the launch from such a chat ends its link.
          await transaction
            .updateTable('telegram_links')
            .set({ ended_at: at, end_reason: 'blocked' })
            .where('account_id', '=', used.account_id)
            .where('ended_at', 'is', null)
            .execute();
          return undefined;
        }
      }
      return {
        sessionId: used.id,
        accountId: used.account_id,
        kind: parent ? 'parent' : 'staff',
        login: account.login,
        secondStep: await this.secondSteps.stateOf(
          transaction,
          used.account_id,
          used.second_step_passed_at,
          roles,
        ),
        mustChangePassword: account.must_change_password,
        passwordResetBy: await this.loginOf(transaction, account.password_reset_by),
        trustedUntil: isTrusted(used) ? latestEndOf(used) : null,
        language: languageOf(account.language),
        telegramLinkId: used.telegram_link_id,
        assignments,
      };
    });
  }

  /**
   * The sessions as they stand now, without counting this as use: nothing is
   * written, `last_used_at` stays, and a session that is over is left for the
   * next request to end. For the live connection of task 0.9: a connection or
   * a reconnection of a tab is not use of the session, so an idle session
   * still ends on time (`13`, Security).
   *
   * A session is given back only when `resolve` would give it: open, not over
   * by time, its account not locked. `owedStep` says what the session still
   * owes of its sign-in, as the guard refuses it, or `null` for a complete one.
   */
  async peek(by: { token: string } | { sessionIds: readonly string[] }): Promise<PeekedSession[]> {
    const now = this.clock.now();
    return this.transactions.run([], async (transaction) => {
      let query = transaction
        .selectFrom('sessions')
        .innerJoin('accounts', 'accounts.id', 'sessions.account_id')
        .select([
          'sessions.id',
          'sessions.account_id',
          'sessions.second_step_passed_at',
          'sessions.created_at',
          'sessions.last_used_at',
          'sessions.trusted_from',
          'sessions.trust_ended_at',
          'accounts.must_change_password',
          'accounts.locked_at',
        ])
        .where('sessions.ended_at', 'is', null);
      if ('token' in by) {
        query = query.where('sessions.token_hash', '=', tokenHash(by.token));
      } else {
        if (by.sessionIds.length === 0) {
          return [];
        }
        query = query.where('sessions.id', 'in', [...by.sessionIds]);
      }
      const peeked: PeekedSession[] = [];
      for (const row of await query.execute()) {
        if (
          row.locked_at !== null ||
          (await staffAccountBlocked(
            transaction,
            row.account_id,
            await transactionMoment(transaction),
          )) ||
          (await parentAccountBlocked(
            transaction,
            row.account_id,
            await transactionMoment(transaction),
          ))
        ) {
          continue;
        }
        const assignments = await currentAssignments(
          transaction,
          row.account_id,
          await transactionMoment(transaction),
        );
        const roles = rolesOf(assignments);
        if (endByTime(row, now, idleLimitMs(roles)) !== undefined) {
          continue;
        }
        const secondStep = await this.secondSteps.stateOf(
          transaction,
          row.account_id,
          row.second_step_passed_at,
          roles,
        );
        peeked.push({
          sessionId: row.id,
          accountId: row.account_id,
          kind: (await isParentAccount(transaction, row.account_id)) ? 'parent' : 'staff',
          owedStep: owedStepOf(secondStep, row.must_change_password),
        });
      }
      return peeked;
    });
  }

  /**
   * The answer of a route that says who is signed in. The branches to choose
   * from are read here, once per answer, and not with every request: they are
   * for the branch switcher only.
   */
  async answerOf(session: ActiveSession): Promise<SessionResponse> {
    return this.transactions.run([], async (transaction) => {
      // The own name only once no step is owed: before the second step the
      // password alone would read it (code round 1 of #62, finding 6). The
      // resetter is named while the change is owed, as the change page needs it.
      const owed = owesAStep(session);
      const names = {
        name: owed
          ? null
          : await personName(transaction, sql`own_person_name(${session.accountId}::uuid)`),
        resetBy:
          session.passwordResetBy === null
            ? null
            : await personName(transaction, sql`reset_by_person_name(${session.accountId}::uuid)`),
        fullName:
          owed || session.kind !== 'parent'
            ? null
            : await ownRelativeName(transaction, session.accountId),
      };
      // Task 11.35 (plan of #423, decision 4): the language of the chat this session runs
      // through, shown and chosen in the portal opened from it.
      const chatLanguage =
        owed || session.kind !== 'parent' || session.telegramLinkId === null
          ? null
          : await this.telegramLinks.languageOfLink(transaction, session.telegramLinkId);
      if (owed) {
        return answerOf(session, [], names);
      }
      return answerOf(
        session,
        await branchChoices(transaction, session.assignments),
        names,
        chatLanguage,
      );
    });
  }

  /**
   * Task 11.35: the chats linked to the parent's own account (`10`, Telegram: "The portal lists
   * the linked chats"), with the one of this session marked.
   */
  async ownTelegramLinks(session: ActiveSession): Promise<TelegramLinksList> {
    return this.transactions.run([], async (transaction) => {
      const links = await this.telegramLinks.openLinksOfAccount(transaction, session.accountId);
      return {
        chats: links.map((link) => ({
          id: link.id,
          firstName: link.firstName,
          language: link.language,
          linkedAt: link.linkedAt.toISOString(),
          phone: link.phone,
          current: link.id === session.telegramLinkId,
        })),
      };
    });
  }

  /**
   * Task 11.4, one chat of several since task 11.35: the parent ends a link of their own account
   * ("the parent can unlink any of them", `10`, Telegram), and the sessions opened through it,
   * this one included when it was. Another account's link or an unknown id is 404; one already
   * ended is `no_telegram_link`.
   */
  async unlinkOwnTelegram(
    session: ActiveSession,
    linkId: string,
    requestId?: string,
  ): Promise<void> {
    const outcome = await this.transactions.run([], async (transaction) => {
      // The account row first: the lock order of every link.
      await transaction
        .selectFrom('accounts')
        .select('id')
        .where('id', '=', session.accountId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      return this.telegramLinks.endOneOfAccount(transaction, session.accountId, linkId, {
        actorId: session.accountId,
        ...(requestId === undefined ? {} : { requestId }),
      });
    });
    if (outcome === 'not_found') {
      throw new ApiException('not_found', 404);
    }
    if (outcome === 'ended_before') {
      throw new ApiException('no_telegram_link', 409);
    }
  }

  /** Ends this session; other sessions of the account stay. */
  async signOut(session: ActiveSession, requestId?: string): Promise<void> {
    await this.transactions.run([], async (transaction) => {
      // Task 11.4: a session opened through a Telegram link takes the account row first, the
      // lock order of every write of a link (`TelegramLinks`): a move of the link at the same
      // moment ends this session and the link in that order too, and the two never deadlock.
      if (session.telegramLinkId !== null) {
        await transaction
          .selectFrom('accounts')
          .select('id')
          .where('id', '=', session.accountId)
          .forUpdate()
          .executeTakeFirstOrThrow();
      }
      const ended = await transaction
        .updateTable('sessions')
        .set({ ended_at: this.clock.now(), end_reason: 'sign_out' })
        .where('id', '=', session.sessionId)
        .where('ended_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      if (ended === undefined) {
        // Ended by another request in the meantime: nothing to do or to record.
        return;
      }
      await this.audit.record(transaction, {
        branchId: null,
        actorId: session.accountId,
        action: 'auth.sign_out',
        record: { type: 'session', id: session.sessionId },
        ...(requestId === undefined ? {} : { requestId }),
      });
      // Task 11.4: a sign-out in the mini app ends the link, and every session opened
      // through it (`10`, Telegram: "The link ends on sign-out in the mini app").
      if (session.telegramLinkId !== null) {
        await this.telegramLinks.endLinkById(transaction, session.telegramLinkId, 'sign_out', {
          actorId: session.accountId,
          ...(requestId === undefined ? {} : { requestId }),
        });
      }
    });
  }

  /**
   * Edge cases, "Accounts and sign-in": several sessions are allowed and the
   * profile lists them. Only sessions that are still in force, newest first.
   */
  async list(session: ActiveSession): Promise<ListedSession[]> {
    const now = this.clock.now();
    const found = await this.transactions.run([], (transaction) =>
      transaction
        .selectFrom('sessions')
        .select([
          'id',
          'created_at',
          'last_used_at',
          'user_agent',
          'trusted_from',
          'trust_ended_at',
        ])
        .where('account_id', '=', session.accountId)
        .where('ended_at', 'is', null)
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .execute(),
    );
    const limit = idleLimitMs(rolesOf(session.assignments));
    return found
      .filter((row) => endByTime(row, now, limit) === undefined)
      .map((row) => ({
        id: row.id,
        startedAt: row.created_at,
        lastUsedAt: row.last_used_at,
        userAgent: row.user_agent,
        current: row.id === session.sessionId,
        trustedUntil: isTrusted(row) ? latestEndOf(row) : null,
      }));
  }

  /**
   * Edge cases, "Accounts and sign-in": the profile lists trusted devices. A
   * trusted device is a session in force whose trust is in force.
   */
  async trustedDevices(
    session: ActiveSession,
  ): Promise<(ListedSession & { trustedUntil: Date })[]> {
    const sessions = await this.list(session);
    return sessions.flatMap((row) =>
      row.trustedUntil === null ? [] : [{ ...row, trustedUntil: row.trustedUntil }],
    );
  }

  /**
   * "Each can be removed; removing one ends its session at once." Only a
   * trusted device of the own account: the id of anything else, also of a
   * session of another account, is answered as not found. Says whether the
   * removed device is the one that asked.
   */
  async removeTrustedDevice(
    session: ActiveSession,
    deviceId: string,
    requestId?: string,
  ): Promise<{ current: boolean }> {
    return this.transactions.run([], async (transaction) => {
      await this.writeEndsByTime(transaction, session.accountId);
      const ended = await transaction
        .updateTable('sessions')
        .set({ ended_at: this.clock.now(), end_reason: 'trusted_device_removed' })
        .where('id', '=', deviceId)
        .where('account_id', '=', session.accountId)
        .where('ended_at', 'is', null)
        .where('trusted_from', 'is not', null)
        .where('trust_ended_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      if (ended === undefined) {
        throw new ApiException('not_found', 404);
      }
      const current = ended.id === session.sessionId;
      await this.audit.record(transaction, {
        branchId: null,
        actorId: session.accountId,
        action: 'auth.trusted_device_removed',
        record: { type: 'session', id: ended.id },
        details: { current },
        ...(requestId === undefined ? {} : { requestId }),
      });
      return { current };
    });
  }

  /**
   * "Sign out everywhere" (edge cases, "Accounts and sign-in"): ends every
   * other session of the account and keeps the asking one (decided by the
   * owner, task 0.8d). The trust of the asking session ends with it, as at a
   * password change ("trust ends at once on 'sign out everywhere'"): from now
   * on it has the idle sign-out. Answers whether a trust that had begun ended,
   * for the cookie.
   */
  async signOutEverywhere(
    session: ActiveSession,
    requestId?: string,
  ): Promise<{ trustEnded: boolean }> {
    return this.transactions.run([], async (transaction) => {
      const now = this.clock.now();
      await this.writeEndsByTime(transaction, session.accountId);
      // The session may have ended since the guard read it: an account lock
      // or the removal of this device at the same moment. Then nothing is
      // ended or recorded in its name. The open sessions of the account are
      // locked by now, so this holds until the commit.
      const own = await transaction
        .selectFrom('sessions')
        .select('id')
        .where('id', '=', session.sessionId)
        .where('ended_at', 'is', null)
        .executeTakeFirst();
      if (own === undefined) {
        throw new ApiException('not_signed_in', 401);
      }
      const ended = await transaction
        .updateTable('sessions')
        .set({ ended_at: now, end_reason: 'sign_out_everywhere' })
        .where('account_id', '=', session.accountId)
        .where('id', '<>', session.sessionId)
        .where('ended_at', 'is', null)
        .returning('id')
        .execute();
      // Written at every call, also when no other session was open: the
      // person asked for it, and the log records it (owner's decision 6).
      await this.audit.record(transaction, {
        branchId: null,
        actorId: session.accountId,
        action: 'auth.sign_out_everywhere',
        record: { type: 'account', id: session.accountId },
        details: { endedSessions: ended.length },
        ...(requestId === undefined ? {} : { requestId }),
      });
      const trustEnded = await this.endTrust(
        transaction,
        session,
        now,
        'sign_out_everywhere',
        requestId,
      );
      return { trustEnded };
    });
  }

  /**
   * `12`, Language: each person chooses a language and the choice is
   * remembered, on the account (task 0.8d). The same language again changes
   * nothing and leaves no entry. The row is locked, so two changes at the same
   * moment record the right old value each; a lock of the account or an end
   * of the session since the guard read it (the same hole as at the password
   * change, 0.6d) is answered as not signed in, and nothing is written.
   */
  async setLanguage(session: ActiveSession, language: Language, requestId?: string): Promise<void> {
    await this.transactions.run([], async (transaction) => {
      const account = await transaction
        .selectFrom('accounts')
        .select(['language', 'locked_at'])
        .where('id', '=', session.accountId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const own = await transaction
        .selectFrom('sessions')
        .select('id')
        .where('id', '=', session.sessionId)
        .where('ended_at', 'is', null)
        .executeTakeFirst();
      if (account.locked_at !== null || own === undefined) {
        throw new ApiException('not_signed_in', 401);
      }
      // Task 11.35 (review must-fix 1 of the plan of #423): the chat of this session takes the
      // language too, also when the account's is already the one chosen.
      if (session.telegramLinkId !== null) {
        await this.telegramLinks.setLanguage(transaction, session.telegramLinkId, language, {
          accountId: session.accountId,
          ...(requestId === undefined ? {} : { requestId }),
        });
      }
      if (account.language === language) {
        return;
      }
      await transaction
        .updateTable('accounts')
        .set({ language })
        .where('id', '=', session.accountId)
        .execute();
      await this.audit.record(transaction, {
        branchId: null,
        actorId: session.accountId,
        action: 'account.language_changed',
        record: { type: 'account', id: session.accountId },
        oldValue: { language: account.language },
        newValue: { language },
        ...(requestId === undefined ? {} : { requestId }),
      });
    });
  }

  /**
   * Edge cases, "Accounts and sign-in": staff change their own password with
   * the current one, also on a trusted device, and a password change ends all
   * other sessions. This session stays signed in and loses its trust ("trust
   * ends at once on a password change"): from now on it has the idle sign-out,
   * and if its trust had not begun yet, it never does. This also
   * lifts the forced change of a first or reset password. Such a password is
   * no longer valid here either once its time is over, in a session that was
   * opened in time. Wrong current passwords are counted like failed sign-ins.
   */
  async changePassword(
    session: ActiveSession,
    currentPassword: string,
    newPassword: string,
    origin: PasswordCheckOrigin & { telegram?: TelegramLaunch },
  ): Promise<{ trustEnded: boolean }> {
    const { account, key } = await this.transactions.run([], async (transaction) => ({
      account: await transaction
        .selectFrom('accounts')
        .select(['password_hash', 'password_expires_at'])
        .where('id', '=', session.accountId)
        .executeTakeFirstOrThrow(),
      key: await this.throttle.keyOf(
        transaction,
        session.login,
        session.accountId,
        origin.deviceToken,
      ),
    }));
    await this.throttle.begin(key);
    if (!(await verifyPassword(account.password_hash, currentPassword))) {
      await this.recordFailedPasswordCheck(session, origin.requestId);
      throw new ApiException('current_password_wrong', 403);
    }
    await this.throttle.passed(key);
    if (account.password_expires_at !== null && account.password_expires_at <= this.clock.now()) {
      throw new ApiException('password_expired', 401);
    }
    if (newPassword === currentPassword) {
      throw new ApiException('password_unchanged', 400);
    }
    const newHash = await hashPassword(newPassword);

    const result = await this.transactions.run([], async (transaction) => {
      const now = this.clock.now();
      // Task 11.1 (decision 11): the first password a parent chooses is the first sign-in.
      const before = await transaction
        .selectFrom('accounts')
        .select('password_changed_at')
        .where('id', '=', session.accountId)
        .executeTakeFirstOrThrow();
      const changed = await transaction
        .updateTable('accounts')
        .set({
          password_hash: newHash,
          must_change_password: false,
          password_expires_at: null,
          password_changed_at: now,
          password_reset_by: null,
          password_reset_at: null,
        })
        .where('id', '=', session.accountId)
        // Not if another request changed the password since it was checked above.
        .where('password_hash', '=', account.password_hash)
        .returning('id')
        .executeTakeFirst();
      if (changed === undefined) {
        throw new ApiException('current_password_wrong', 403);
      }
      // A link of the reset by email made before this never works (task 2.3c-2, decision 11).
      await closeOpenResetLinks(transaction, session.accountId, now);
      await this.writeEndsByTime(transaction, session.accountId);
      // The session may have ended since the guard read it: an account lock,
      // "sign out everywhere" or the removal of this device at the same moment.
      // Then nothing is changed (found by the review). The open sessions of
      // the account are locked by now, so this holds until the commit.
      const own = await transaction
        .selectFrom('sessions')
        .select('id')
        .where('id', '=', session.sessionId)
        .where('ended_at', 'is', null)
        .executeTakeFirst();
      if (own === undefined) {
        throw new ApiException('not_signed_in', 401);
      }
      const ended = await transaction
        .updateTable('sessions')
        .set({ ended_at: now, end_reason: 'password_change' })
        .where('account_id', '=', session.accountId)
        .where('id', '<>', session.sessionId)
        .where('ended_at', 'is', null)
        .returning('id')
        .execute();
      await this.audit.record(transaction, {
        branchId: null,
        actorId: session.accountId,
        action: 'auth.password_change',
        record: { type: 'account', id: session.accountId },
        details: { endedSessions: ended.length },
        ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
      });
      if (session.kind === 'parent' && before.password_changed_at === null) {
        await this.audit.record(transaction, {
          branchId: null,
          actorId: session.accountId,
          action: 'parent_account.first_sign_in',
          record: { type: 'account', id: session.accountId },
          ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
        });
      }
      // Task 11.35: a password change ends every other chat's link (`10`, Telegram: "that is
      // how a family takes back a password it shared"); the chat of this session stays, and from
      // a browser every link ends (plan of #423, decision 8). The change that completes the first
      // sign-in (a first or reset password) is not such a change (plan of #298, decision 5).
      if (!session.mustChangePassword) {
        await this.telegramLinks.endAllOfAccount(
          transaction,
          session.accountId,
          'password_change',
          {
            actorId: session.accountId,
            ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
          },
          session.telegramLinkId,
        );
      }
      const trustEnded = await this.endTrust(
        transaction,
        session,
        now,
        'password_change',
        origin.requestId,
      );
      return { trustEnded };
    });
    // Task 11.4 (decision 5): the forced change in the mini app links the chat, in a
    // transaction of its own: the password change stands when the chat was linked to another
    // account in the meantime (`telegram_chat_linked`).
    const launch = origin.telegram;
    if (session.kind === 'parent' && session.mustChangePassword && launch !== undefined) {
      await this.transactions.run([], async (transaction) => {
        const own = await transaction
          .selectFrom('sessions')
          .select('id')
          .where('id', '=', session.sessionId)
          .where('ended_at', 'is', null)
          .executeTakeFirst();
        // The account row first: the lock order of every link.
        const account = await transaction
          .selectFrom('accounts')
          .select(['locked_at', 'must_change_password'])
          .where('id', '=', session.accountId)
          .forUpdate()
          .executeTakeFirstOrThrow();
        if (own === undefined || account.locked_at !== null || account.must_change_password) {
          return;
        }
        await this.telegramLinks.link(transaction, {
          accountId: session.accountId,
          sessionId: session.sessionId,
          telegramUserId: launch.telegramUserId,
          firstName: launch.firstName,
          ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
        });
      });
    }
    return result;
  }

  /**
   * Task 11.4: opening the mini app from a linked chat signs in without the password (`10`,
   * Telegram), once the launch data was checked (`TelegramLinks.launchOf`). Refused alike
   * (`telegram_sign_in_needed`) when the chat has no open link, or its account can no longer
   * sign in; then the link is ended (`blocked`, decision 8) and the page asks for the password.
   * Never trusted, no attempt count (an HMAC cannot be guessed).
   */
  async signInByTelegram(launch: TelegramLaunch, origin: LaunchOrigin): Promise<SignedIn> {
    const token = randomToken();
    const deviceToken = origin.deviceToken ?? randomToken();
    const outcome = await this.transactions.run([], async (transaction) => {
      const peeked = await transaction
        .selectFrom('telegram_links')
        .select('account_id')
        .where('telegram_user_id', '=', launch.telegramUserId)
        .where('ended_at', 'is', null)
        .executeTakeFirst();
      if (peeked === undefined) {
        return 'none' as const;
      }
      // The account row first, then the link: the lock order of every link.
      const account = await transaction
        .selectFrom('accounts')
        .select(['id', 'login', 'locked_at', 'must_change_password', 'language'])
        .where('id', '=', peeked.account_id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const link = await this.telegramLinks.lockOpenLinkOfChat(transaction, launch.telegramUserId);
      if (link?.accountId !== account.id) {
        return 'none' as const;
      }
      if (!(await this.telegramLinks.canSignIn(transaction, account.id))) {
        await this.telegramLinks.end(transaction, link, 'blocked', {
          actorId: null,
          ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
        });
        return 'blocked' as const;
      }
      if (account.must_change_password || !(await isParentAccount(transaction, account.id))) {
        return 'none' as const;
      }
      // Task 11.5 (Release 2 plan, reading 8): a launch from the chat shows it opens the bot
      // again, so the digest is sent to it again.
      await transaction
        .updateTable('telegram_links')
        .set({ bot_blocked_at: null })
        .where('id', '=', link.id)
        .where('bot_blocked_at', 'is not', null)
        .execute();
      await this.telegramLinks.refreshFirstName(transaction, link.id, launch.firstName);
      const now = this.clock.now();
      const session = await transaction
        .insertInto('sessions')
        .values({
          account_id: account.id,
          token_hash: tokenHash(token),
          created_at: now,
          last_used_at: now,
          user_agent: origin.userAgent ?? null,
          trust_requested: false,
          trusted_from: null,
          telegram_link_id: link.id,
        })
        .returning(['id', 'created_at'])
        .executeTakeFirstOrThrow();
      await transaction
        .insertInto('known_devices')
        .values({
          token_hash: deviceTokenHash(deviceToken),
          account_id: account.id,
          first_signed_in_at: now,
        })
        .onConflict((conflict) => conflict.columns(['token_hash', 'account_id']).doNothing())
        .execute();
      await this.audit.record(transaction, {
        branchId: null,
        actorId: account.id,
        action: 'auth.sign_in',
        record: { type: 'session', id: session.id },
        details: { secondStep: 'not_needed', telegram: true },
        ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
      });
      return {
        token,
        deviceToken,
        session: {
          sessionId: session.id,
          accountId: account.id,
          kind: 'parent' as const,
          login: account.login,
          secondStep: 'not_needed' as const,
          mustChangePassword: false,
          passwordResetBy: null,
          trustedUntil: null,
          language: languageOf(account.language),
          telegramLinkId: link.id,
          assignments: [],
        },
      };
    });
    if (outcome === 'none' || outcome === 'blocked') {
      throw new ApiException('telegram_sign_in_needed', 401);
    }
    return outcome;
  }

  /**
   * Task 11.36: the claim of a family account from the mini app, with the bot's one-time key
   * (`10`, Signing up through the bot, step 7; `02`, build order: "the mini app's claim of a
   * family account, which checks Telegram's signature and a one-time key the bot gave that
   * chat"; plan of #424). The launch data was checked by the caller (`TelegramLinks.launchOf`).
   *
   * Refused alike (410 `claim_key_invalid`) for an unknown key, a used one, one at or past its 15
   * minutes, or one given to another Telegram user. Then the student's row (the lock of Change
   * responsible, unlinking and the portal-access switch), the relative's account row of
   * `relative_accounts` and the account row are locked, in that order, and checked again
   * (decision 10): an own password is 409 `account_has_password`; a locked account, a relative
   * no longer responsible, portal access off or a student no longer active is 409
   * `claim_not_allowed`. Saving is a password change of the parent (decision 8): every other
   * session and every chat link of the account end; then the key is used, a session opens and
   * the chat is linked with its shared phone and language (a chat linked to another account that
   * can still sign in refuses the whole claim, `telegram_chat_linked`).
   */
  async signInByClaim(
    launch: TelegramLaunch,
    key: string,
    password: string,
    origin: LaunchOrigin,
  ): Promise<SignedIn> {
    const hash = claimKeyHash(key);
    const branchId = await this.transactions.run([], async (transaction) => {
      const found = await sql<{ branch_id: string | null }>`
        select bot_claim_key_branch(${hash}) as branch_id
      `.execute(transaction);
      return found.rows[0]?.branch_id ?? null;
    });
    if (branchId === null) {
      throw new ApiException('claim_key_invalid', 410);
    }
    // Hashed before the locks are taken (task 9.4h, plan decision 5).
    const newHash = await hashPassword(password);
    const token = randomToken();
    const deviceToken = origin.deviceToken ?? randomToken();
    return this.transactions.run([branchId], async (transaction) => {
      const now = this.clock.now();
      const claim = await transaction
        .selectFrom('bot_claim_keys')
        .selectAll()
        .where('key_hash', '=', hash)
        .forUpdate()
        .executeTakeFirst();
      if (
        claim === undefined ||
        claim.used_at !== null ||
        claim.expires_at.getTime() <= now.getTime() ||
        claim.telegram_user_id !== launch.telegramUserId
      ) {
        throw new ApiException('claim_key_invalid', 410);
      }
      await transaction
        .selectFrom('students')
        .select('id')
        .where('id', '=', claim.student_id)
        .forUpdate()
        .executeTakeFirst();
      const held = await transaction
        .selectFrom('relative_accounts')
        .select('account_id')
        .where('relative_id', '=', claim.relative_id)
        .forUpdate()
        .executeTakeFirst();
      const account = await transaction
        .selectFrom('accounts')
        .select(['id', 'login', 'locked_at', 'must_change_password', 'language'])
        .where('id', '=', claim.account_id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (!account.must_change_password) {
        throw new ApiException('account_has_password', 409);
      }
      const today = await branchToday(transaction, branchId);
      const responsible = await sql<{ ok: boolean }>`
        select exists (
          select 1 from student_relatives l
          join relatives r on r.id = l.relative_id
          where l.student_id = ${claim.student_id}::uuid and l.relative_id = ${claim.relative_id}::uuid
            and l.unlinked_at is null and l.main_contact and l.portal_access
            and r.archived_at is null and r.merged_into is null
            and exists (
              select 1 from student_statuses st
              where st.student_id = l.student_id and st.status = 'active'
                and st.valid_from <= ${today}::date
                and (st.valid_until is null or st.valid_until > ${today}::date)
            )
        ) as ok
      `.execute(transaction);
      if (
        account.locked_at !== null ||
        held?.account_id !== account.id ||
        responsible.rows[0]?.ok !== true
      ) {
        throw new ApiException('claim_not_allowed', 409);
      }
      await transaction
        .updateTable('accounts')
        .set({
          password_hash: newHash,
          must_change_password: false,
          password_expires_at: null,
          password_changed_at: now,
          password_reset_by: null,
          password_reset_at: null,
        })
        .where('id', '=', account.id)
        .execute();
      await closeOpenResetLinks(transaction, account.id, now);
      await this.throttle.forget(transaction, account.login);
      await this.writeEndsByTime(transaction, account.id);
      await transaction
        .updateTable('sessions')
        .set({ ended_at: now, end_reason: 'password_change' })
        .where('account_id', '=', account.id)
        .where('ended_at', 'is', null)
        .execute();
      const actor = {
        actorId: account.id,
        ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
      };
      await this.telegramLinks.endAllOfAccount(transaction, account.id, 'password_change', actor);
      await transaction
        .updateTable('bot_claim_keys')
        .set({ used_at: now })
        .where('id', '=', claim.id)
        .execute();
      const session = await transaction
        .insertInto('sessions')
        .values({
          account_id: account.id,
          token_hash: tokenHash(token),
          created_at: now,
          last_used_at: now,
          user_agent: origin.userAgent ?? null,
          trust_requested: false,
          trusted_from: null,
        })
        .returning(['id', 'created_at'])
        .executeTakeFirstOrThrow();
      await transaction
        .insertInto('known_devices')
        .values({
          token_hash: deviceTokenHash(deviceToken),
          account_id: account.id,
          first_signed_in_at: now,
        })
        .onConflict((conflict) => conflict.columns(['token_hash', 'account_id']).doNothing())
        .execute();
      const linkId = await this.telegramLinks.link(transaction, {
        accountId: account.id,
        sessionId: session.id,
        telegramUserId: launch.telegramUserId,
        firstName: launch.firstName,
        ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
      });
      const chat = await transaction
        .selectFrom('bot_chats')
        .select('phone')
        .where('telegram_user_id', '=', launch.telegramUserId)
        .executeTakeFirst();
      // `10`, Audit: "A claim is logged with the chat and the phone".
      await this.audit.record(transaction, {
        branchId,
        actorId: account.id,
        action: 'telegram.claimed',
        record: { type: 'bot_claim_key', id: claim.id },
        details: {
          accountId: account.id,
          studentId: claim.student_id,
          telegramUserId: launch.telegramUserId,
          phone: chat?.phone ?? null,
          telegramLinkId: linkId,
        },
        ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
      });
      await this.audit.record(transaction, {
        branchId: null,
        actorId: account.id,
        action: 'auth.sign_in',
        record: { type: 'session', id: session.id },
        details: { secondStep: 'not_needed', telegram: true, claim: true },
        ...(origin.requestId === undefined ? {} : { requestId: origin.requestId }),
      });
      return {
        token,
        deviceToken,
        session: {
          sessionId: session.id,
          accountId: account.id,
          kind: 'parent' as const,
          login: account.login,
          secondStep: 'not_needed' as const,
          mustChangePassword: false,
          passwordResetBy: null,
          trustedUntil: null,
          language: languageOf(account.language),
          telegramLinkId: linkId,
          assignments: [],
        },
      };
    });
  }

  /**
   * Ends the trust of the asking session, which stays signed in: a password
   * change and "sign out everywhere" do this. A session that asked for trust
   * which had not begun yet never becomes trusted afterwards either. Answers
   * whether a trust that had begun was ended; only that has an end to record.
   */
  private async endTrust(
    transaction: Transaction,
    session: ActiveSession,
    now: Date,
    reason: 'password_change' | 'sign_out_everywhere',
    requestId?: string,
  ): Promise<boolean> {
    const untrusted = await transaction
      .updateTable('sessions')
      .set({ trust_ended_at: now })
      .where('id', '=', session.sessionId)
      .where('ended_at', 'is', null)
      .where('trust_requested', '=', true)
      .where('trust_ended_at', 'is', null)
      .returning('trusted_from')
      .executeTakeFirst();
    const trustEnded = untrusted !== undefined && untrusted.trusted_from !== null;
    if (trustEnded) {
      await this.audit.record(transaction, {
        branchId: null,
        actorId: session.accountId,
        action: 'auth.trust_ended',
        record: { type: 'session', id: session.sessionId },
        details: { reason },
        ...(requestId === undefined ? {} : { requestId }),
      });
    }
    return trustEnded;
  }

  /**
   * Writes down the end of every session of the account that is over by time
   * (not used for the idle limit, or 7 days old) and was not seen since, each
   * with the moment it was over and its own audit entry. Whatever ends "all
   * sessions" (sign out everywhere, a password change, a reset, an account
   * lock) calls this first, in its transaction, so that it ends and counts
   * only sessions that were still in force (found by the review). The open
   * sessions of the account stay locked, in one order, until that transaction
   * ends. The idle limit is that of the roles the account holds now, read in
   * the same transaction.
   */
  async writeEndsByTime(transaction: Transaction, accountId: string): Promise<void> {
    const now = this.clock.now();
    const limit = idleLimitMs(
      rolesOf(
        await currentAssignments(transaction, accountId, await transactionMoment(transaction)),
      ),
    );
    const open = await transaction
      .selectFrom('sessions')
      .select(['id', 'created_at', 'last_used_at', 'trusted_from', 'trust_ended_at'])
      .where('account_id', '=', accountId)
      .where('ended_at', 'is', null)
      .orderBy('id')
      .forUpdate()
      .execute();
    for (const session of open) {
      const over = endByTime(session, now, limit);
      if (over !== undefined) {
        await this.writeEndByTime(transaction, accountId, session.id, over);
      }
    }
  }

  /**
   * Writes down the end of a session that is over by time. Answers `true`
   * when the session turned out to be in force after all.
   */
  private async endIfOver(
    transaction: Transaction,
    token: string,
    now: Date,
    limit: number,
  ): Promise<boolean> {
    const found = await transaction
      .selectFrom('sessions')
      .select(['id', 'account_id', 'created_at', 'last_used_at', 'trusted_from', 'trust_ended_at'])
      .where('token_hash', '=', tokenHash(token))
      .where('ended_at', 'is', null)
      .executeTakeFirst();
    if (found === undefined) {
      return false;
    }
    const over = endByTime(found, now, limit);
    // Used by another request since the update of the caller found it over: still in force.
    if (over === undefined) {
      return true;
    }
    await this.writeEndByTime(transaction, found.account_id, found.id, over, found);
    return false;
  }

  /**
   * `seen`: the moments the end was worked out from, when the row is not
   * locked: nothing is written if another request used the session since.
   */
  private async writeEndByTime(
    transaction: Transaction,
    accountId: string,
    sessionId: string,
    over: EndByTime,
    seen?: SessionMoments,
  ): Promise<void> {
    let update = transaction
      .updateTable('sessions')
      .set({ ended_at: over.at, end_reason: over.reason })
      .where('id', '=', sessionId)
      .where('ended_at', 'is', null);
    if (seen !== undefined) {
      update = update.where('last_used_at', '=', seen.last_used_at);
    }
    const ended = await update.returning('id').executeTakeFirst();
    if (ended === undefined) {
      return;
    }
    await this.audit.record(transaction, {
      branchId: null,
      actorId: accountId,
      action: over.reason === 'idle' ? 'auth.session_idle' : 'auth.session_expired',
      record: { type: 'session', id: sessionId },
      details: { endedAt: over.at.toISOString() },
    });
  }

  private async recordTrustBegun(
    transaction: Transaction,
    accountId: string,
    session: { id: string; created_at: Date },
    requestId?: string,
  ): Promise<void> {
    await this.audit.record(transaction, {
      branchId: null,
      actorId: accountId,
      action: 'auth.device_trusted',
      record: { type: 'session', id: session.id },
      details: { trustedUntil: latestEndOf(session).toISOString() },
      ...(requestId === undefined ? {} : { requestId }),
    });
  }

  /** The right password for a locked account: refused, and written down. */
  private async recordLockedSignIn(accountId: string, requestId?: string): Promise<void> {
    await this.transactions.run([], (transaction) =>
      this.audit.record(transaction, {
        branchId: null,
        // Nobody is signed in.
        actorId: null,
        action: 'auth.sign_in_locked',
        record: { type: 'account', id: accountId },
        ...(requestId === undefined ? {} : { requestId }),
      }),
    );
  }

  /** A right password of an inactive or left staff member: in the sign-in history, as a locked sign-in. */
  private async recordInactiveSignIn(accountId: string, requestId?: string): Promise<void> {
    await this.transactions.run([], (transaction) =>
      this.audit.record(transaction, {
        branchId: null,
        // Nobody is signed in.
        actorId: null,
        action: 'auth.sign_in_inactive',
        record: { type: 'account', id: accountId },
        ...(requestId === undefined ? {} : { requestId }),
      }),
    );
  }

  /**
   * A wrong current password at the password change: a password event like a
   * failed sign-in (edge cases, "Personal data and the audit log").
   */
  private async recordFailedPasswordCheck(
    session: ActiveSession,
    requestId?: string,
  ): Promise<void> {
    await this.transactions.run([], (transaction) =>
      this.audit.record(transaction, {
        branchId: null,
        actorId: session.accountId,
        action: 'auth.password_change_failed',
        record: { type: 'account', id: session.accountId },
        ...(requestId === undefined ? {} : { requestId }),
      }),
    );
  }

  /** A wrong password for a login that exists. An unknown login leaves no entry: there is nobody to name. */
  private async recordFailedSignIn(accountId: string, requestId?: string): Promise<void> {
    await this.transactions.run([], (transaction) =>
      this.audit.record(transaction, {
        branchId: null,
        // Nobody is signed in: who typed it is not known.
        actorId: null,
        action: 'auth.sign_in_failed',
        record: { type: 'account', id: accountId },
        ...(requestId === undefined ? {} : { requestId }),
      }),
    );
  }

  private async loginOf(
    transaction: Transaction,
    accountId: string | null,
  ): Promise<string | null> {
    if (accountId === null) {
      return null;
    }
    const account = await transaction
      .selectFrom('accounts')
      .select('login')
      .where('id', '=', accountId)
      .executeTakeFirstOrThrow();
    return account.login;
  }

  private unknownLoginHash(): Promise<string> {
    this.dummyHash ??= hashPassword(randomBytes(16).toString('hex')).catch((error: unknown) => {
      // Not kept: the next unknown login tries again.
      this.dummyHash = undefined;
      throw error;
    });
    return this.dummyHash;
  }
}
