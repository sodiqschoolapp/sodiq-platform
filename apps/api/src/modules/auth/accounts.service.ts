import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_LANGUAGE, LOGIN_MAX_LENGTH, type Clock } from '@sodiq/shared';
import { sql } from 'kysely';
import { REAL_CLOCK } from '../../clock/clock.module.js';
import type { Transaction } from '../../database/transactions.js';
import type { JsonValue } from '../../database/types.generated.js';
import { Audit } from '../audit/audit.service.js';
import { randomSignInPassword } from './generated-passwords.js';
import { loginBase, loginForms, LoginNameError } from './login.js';
import { hashPassword } from './password-hash.js';

/** Edge cases, "Accounts and sign-in": first passwords are valid for 7 days. */
export const FIRST_PASSWORD_VALID_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The chosen login is given to another account, or was given once and retired since (task
 * 11.31); logins are never reused.
 */
export class LoginTakenError extends Error {
  constructor() {
    super('The login is given to another account.');
  }
}

/** A first password with the text to store for it. */
export interface PreparedFirstPassword {
  password: string;
  hash: string;
}

/** A random first password and its Argon2id hash. */
export async function prepareFirstPassword(): Promise<PreparedFirstPassword> {
  const password = randomSignInPassword();
  return { password, hash: await hashPassword(password) };
}

/**
 * The stored text of an account the staff import's preview makes and always
 * rolls back (task 9.4h, plan decision 5): it has the form the column checks
 * (`$argon2id$...`) and no password matches it, since it is not a PHC text.
 */
export const PREVIEW_PASSWORD_HASH = '$argon2id$preview-no-password';

export interface NewAccount {
  /** Used for the login only; an account stores no name. */
  firstName: string;
  lastName: string;
  /**
   * The login the Super Admin chose (task 2.3a): the suggestion or a typed
   * one, already checked against its form. Left out, the login is made from
   * the name (the first-account command).
   */
  login?: string;
  /** The account of the administrator who creates this one; `null` for the server command. */
  createdBy: string | null;
  /** For the audit entry, for example which command acted. */
  details?: JsonValue;
  requestId?: string;
  /** For the audit entry: the assignment that allowed the administrator to act (task 2.3a). */
  actingAssignmentId?: string;
  /**
   * The first password and its hash, made before the caller's transaction
   * (`prepareFirstPassword`; task 9.4h, plan decision 5, Look first): the
   * staff import makes up to 1000 accounts in one transaction and must not
   * hash while it holds its locks. Left out, the password is made here.
   */
  firstPassword?: PreparedFirstPassword;
  /** For the audit entry: the staff record of the person (task 2.3a), or the relative (11.1). */
  personId?: string;
  /**
   * How long the first password works: 7 days for staff (the default), 30 days for a parent
   * (`edge/close-relatives`, task 11.1).
   */
  validForMs?: number;
  /** For the audit entry: the branch of the request (task 11.1); left out, the school's log. */
  branchId?: string;
}

export interface CreatedAccount {
  id: string;
  login: string;
  /** Shown once to the administrator and stored nowhere. */
  firstPassword: string;
}

/**
 * docs/spec/02-roles-and-access.md, Rules: there is no open sign-up; every
 * account is created by an administrator. Until the screens of task 2.3 this
 * service has no route: the first-account command and tests call it.
 */
@Injectable()
export class Accounts {
  constructor(
    // Task 10.5 (decision 1): real time, never the demo clock; one clock without it.
    @Inject(REAL_CLOCK) private readonly clock: Clock,
    private readonly audit: Audit,
  ) {}

  /**
   * Creates an account with a generated login and a random first password,
   * which is valid for 7 days and must be changed at the first sign-in. Throws
   * `LoginNameError` for a name that cannot give a login.
   */
  async create(transaction: Transaction, account: NewAccount): Promise<CreatedAccount> {
    const base = account.login ?? loginBase(account.firstName, account.lastName);
    const { password: firstPassword, hash: passwordHash } =
      account.firstPassword ?? (await prepareFirstPassword());
    const now = this.clock.now();

    // The unique constraint is the guard. When somebody else takes the login
    // between the read and the insert, the insert adds nothing and the next
    // round reads again. A login given once and retired since is refused as one in use
    // (task 11.31, decision 10).
    if (account.login !== undefined && (await this.everGiven(transaction, account.login))) {
      throw new LoginTakenError();
    }
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const login = account.login ?? (await this.nextFreeLogin(transaction, base));
      const inserted = await givenOnce(() =>
        transaction
          .insertInto('accounts')
          .values({
            login,
            password_hash: passwordHash,
            must_change_password: true,
            password_expires_at: new Date(
              now.getTime() + (account.validForMs ?? FIRST_PASSWORD_VALID_MS),
            ),
            created_at: now,
            created_by: account.createdBy,
            // A new account is in Uzbek (decided by the owner, task 0.8d).
            language: DEFAULT_LANGUAGE,
          })
          .onConflict((conflict) => conflict.column('login').doNothing())
          .returning('id')
          .executeTakeFirst(),
      );
      if (inserted !== undefined) {
        await this.audit.record(transaction, {
          branchId: account.branchId ?? null,
          actorId: account.createdBy,
          action: 'account.create',
          record: { type: 'account', id: inserted.id },
          newValue: { login },
          ...(account.details === undefined ? {} : { details: account.details }),
          ...(account.requestId === undefined ? {} : { requestId: account.requestId }),
          ...(account.actingAssignmentId === undefined
            ? {}
            : { assignmentId: account.actingAssignmentId }),
          ...(account.personId === undefined ? {} : { personId: account.personId }),
        });
        return { id: inserted.id, login, firstPassword };
      }
      if (account.login !== undefined) {
        // A chosen login is not changed: somebody has it.
        throw new LoginTakenError();
      }
    }
    throw new Error('No free login was found for a new account.');
  }

  /**
   * The first free login of the owner's answer 14 for a person (task 2.3a):
   * `a.karimov`, `akmal.karimov`, `akmal.b.karimov` (without a father's
   * name, not this one), then `akmal.karimov2`, 3, ... A form longer than
   * `LOGIN_MAX_LENGTH` is skipped, a number too. `null` when no form fits
   * or the name gives no login: the Super Admin types one.
   */
  async suggest(
    transaction: Transaction,
    name: { firstName: string; lastName: string; fatherName: string | null },
  ): Promise<string | null> {
    let forms: string[];
    try {
      forms = loginForms(name.firstName, name.lastName, name.fatherName);
    } catch (error) {
      if (error instanceof LoginNameError) {
        return null;
      }
      throw error;
    }
    for (const form of forms) {
      if (form.length > LOGIN_MAX_LENGTH) {
        continue;
      }
      if (!(await this.everGiven(transaction, form))) {
        return form;
      }
    }
    // The whole first name and the surname, also when it is the first form
    // (a one-letter first name), never the form with the father's initial.
    const numbered = loginForms(name.firstName, name.lastName, null).at(-1);
    if (numbered === undefined) {
      return null;
    }
    const next = await this.nextFreeLogin(transaction, numbered);
    return next.length > LOGIN_MAX_LENGTH ? null : next;
  }

  /** Whether a login was ever given, in use or retired (`given_logins`, 0195). */
  async everGiven(transaction: Transaction, login: string): Promise<boolean> {
    const found = await transaction
      .selectFrom('given_logins')
      .select('login')
      .where('login', '=', login)
      .executeTakeFirst();
    return found !== undefined;
  }

  /**
   * `a.karimov` for the first holder, then `a.karimov2`, `a.karimov3`. Always one above the
   * highest number ever given: a login once given stays in `given_logins` (0195), retired or
   * not, so a login is never given twice. `alsoTaken` adds the logins a run is about to give
   * (task 11.31: the Parent logins made again are numbered by this same rule in the preview and
   * the confirm, review correction 1 of #419).
   */
  async nextFreeLogin(
    transaction: Transaction,
    base: string,
    alsoTaken: ReadonlySet<string> = new Set(),
  ): Promise<string> {
    // The base holds letters and dots only (`loginBase`, `loginForms`).
    const pattern = `^${base.replaceAll('.', '\\.')}[0-9]*$`;
    const matches = new RegExp(pattern);
    const found = await transaction
      .selectFrom('given_logins')
      .select('login')
      .where(sql<boolean>`login ~ ${pattern}`)
      .execute();
    const logins = [
      ...found.map((row) => row.login),
      ...[...alsoTaken].filter((login) => matches.test(login)),
    ];
    if (logins.length === 0) {
      return base;
    }
    const highest = Math.max(
      ...logins.map((login) => (login === base ? 1 : Number(login.slice(base.length)))),
    );
    return `${base}${String(highest + 1)}`;
  }
}

const UNIQUE_VIOLATION = '23505';

/**
 * The insert of an account, with a login retired at the same moment refused as taken: the
 * primary key of `given_logins` (0195) refuses it when a rename retired the login after the
 * read of `nextFreeLogin` or `everGiven` (task 11.31, decision 4).
 */
async function givenOnce<T>(insert: () => Promise<T>): Promise<T> {
  try {
    return await insert();
  } catch (error) {
    const failure = error as { code?: unknown; constraint?: unknown };
    if (failure.code === UNIQUE_VIOLATION && failure.constraint === 'given_logins_pkey') {
      throw new LoginTakenError();
    }
    throw error;
  }
}
