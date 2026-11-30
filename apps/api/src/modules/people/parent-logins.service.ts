import { Injectable } from '@nestjs/common';
import {
  LOGIN_MAX_LENGTH,
  type ParentLoginRemake,
  type ParentLoginsConfirm,
  type ParentLoginsPreview,
  type ParentLoginsRemade,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { z } from 'zod';
import type { JsonValue } from '../../database/types.generated.js';
import { RequestKeys } from '../../database/request-keys.js';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { defineJob } from '../../jobs/job-definition.js';
import { Jobs } from '../../jobs/jobs.service.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { Accounts } from '../auth/accounts.service.js';
import { LoginNameError } from '../auth/login.js';
import { parentLoginBase } from './parent-accounts.service.js';

/**
 * Task 11.31: the bot's message of a new login to one chat (`login_notices`, 0195), enqueued in
 * the transaction of the rename with the notice's id only and no branch: links and accounts are
 * school-wide. Retried as the notice of a moved link (`telegram.tell_moved`).
 */
export const tellLoginJob = defineJob({
  name: 'telegram.tell_login',
  data: z.strictObject({ noticeId: z.uuid() }),
  options: { retryLimit: 5, retryDelay: 30, retryBackoff: true },
});

export type TellLogin = z.infer<typeof tellLoginJob.data>;

/** A Parent account as `parent_login_accounts()` (0195) reads it. */
export interface ParentLoginRow {
  account_id: string;
  relative_id: string;
  full_name: string;
  login: string;
  own_password: boolean;
  chat_linked: boolean;
}

/**
 * Whether a login is what today's rule makes from a base: the base itself or the base with a
 * number from 2 (`Accounts.nextFreeLogin`: "a.karimov, then a.karimov2, a.karimov3").
 */
export function fitsBase(login: string, base: string): boolean {
  if (login === base) {
    return true;
  }
  if (!login.startsWith(base)) {
    return false;
  }
  const number = login.slice(base.length);
  return /^[1-9][0-9]*$/.test(number) && Number(number) >= 2;
}

/**
 * The accounts whose login is not what today's rule makes from the relative's full name, each
 * with its base (plan of #419, decision 1), and the number of names that give no login
 * (decision 5). Pure: the numbering is `Accounts.nextFreeLogin`.
 */
export function loginsToRemake(rows: readonly ParentLoginRow[]): {
  listed: { row: ParentLoginRow; base: string }[];
  cannotMake: number;
} {
  const listed: { row: ParentLoginRow; base: string }[] = [];
  let cannotMake = 0;
  for (const row of rows) {
    let base: string;
    try {
      base = parentLoginBase(row.full_name);
    } catch (error) {
      if (error instanceof LoginNameError) {
        cannotMake += 1;
        continue;
      }
      throw error;
    }
    if (fitsBase(row.login, base)) {
      continue;
    }
    if (base.length > LOGIN_MAX_LENGTH) {
      cannotMake += 1;
      continue;
    }
    listed.push({ row, base });
  }
  return { listed, cannotMake };
}

/**
 * "Logins to make again" (task 11.31; `edge/people-roles-accounts`, the attempt limit; proposal
 * 4.5): the Super Admin's preview of old and new Parent logins and the one confirm that renames
 * them all in one transaction. School-wide: accounts and logins have no branch, and the Parent
 * accounts are read through `parent_login_accounts()`, past the row filter of relatives (plan of
 * #419, decision 3); the guard lets in the Super Admin alone (`parent_logins`).
 */
@Injectable()
export class ParentLogins {
  constructor(
    private readonly transactions: Transactions,
    private readonly accounts: Accounts,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly requestKeys: RequestKeys,
  ) {}

  async preview(access: Access): Promise<ParentLoginsPreview> {
    return this.transactions.run(access.branchIds, (transaction) => this.workOut(transaction));
  }

  /**
   * Renames exactly the accounts of the preview (decision 6): each row's account, old login and
   * new login as worked out again under the account locks, else 409 `parent_logins_changed`
   * with nothing written. A login taken at the same moment by another write is refused by the
   * database (`given_logins_pkey`, `accounts_login_key`) and answered the same.
   */
  async confirm(
    access: Access,
    request: ParentLoginsConfirm,
    key: string,
    requestId: string,
  ): Promise<ParentLoginsRemade> {
    try {
      return await this.transactions.run(access.branchIds, async (transaction) => {
        const once = await this.requestKeys.runOnce(
          transaction,
          {
            key,
            scope: 'people.parent_logins_remake',
            accountId: access.accountId,
            input: JSON.parse(JSON.stringify(request)) as JsonValue,
          },
          async () =>
            (await this.confirmLocked(
              transaction,
              access,
              request,
              requestId,
            )) as unknown as JsonValue,
        );
        return once.result as unknown as ParentLoginsRemade;
      });
    } catch (error) {
      const failure = error as { code?: unknown; constraint?: unknown };
      if (
        failure.code === '23505' &&
        (failure.constraint === 'given_logins_pkey' || failure.constraint === 'accounts_login_key')
      ) {
        throw new ApiException('parent_logins_changed', 409);
      }
      throw error;
    }
  }

  private async confirmLocked(
    transaction: Transaction,
    access: Access,
    request: ParentLoginsConfirm,
    requestId: string,
  ): Promise<ParentLoginsRemade> {
    // The accounts of the request, in the order of their ids, in a statement of their own; the
    // list is worked out again after the wait (a confirm at the same moment has renamed them).
    const ids = request.accounts.map((row) => row.accountId).sort();
    await transaction
      .selectFrom('accounts')
      .select('id')
      .where('id', 'in', ids)
      .orderBy('id')
      .forUpdate()
      .execute();
    const now = await this.workOut(transaction);
    const seen = new Map(request.accounts.map((row) => [row.accountId, row]));
    const same =
      now.accounts.length === request.accounts.length &&
      now.accounts.every((row) => {
        const shown = seen.get(row.accountId);
        return (
          shown !== undefined && shown.oldLogin === row.oldLogin && shown.newLogin === row.newLogin
        );
      });
    if (!same) {
      throw new ApiException('parent_logins_changed', 409);
    }
    for (const row of now.accounts) {
      await sql`select rename_parent_login(${row.accountId}::uuid, ${row.newLogin}, ${access.accountId}::uuid)`.execute(
        transaction,
      );
      await this.audit.record(transaction, {
        branchId: null,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        personId: row.relativeId,
        action: 'parent_account.login_remade',
        record: { type: 'account', id: row.accountId },
        oldValue: { login: row.oldLogin },
        newValue: { login: row.newLogin },
        requestId,
      });
      const links = await transaction
        .selectFrom('telegram_links')
        .select('id')
        .where('account_id', '=', row.accountId)
        .where('ended_at', 'is', null)
        .orderBy('id')
        .execute();
      for (const link of links) {
        const notice = await transaction
          .insertInto('login_notices')
          .values({ retired_login: row.oldLogin, telegram_link_id: link.id })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.jobs.enqueue(transaction, tellLoginJob, {
          branchIds: [],
          data: { noticeId: notice.id },
        });
      }
    }
    return { accounts: now.accounts };
  }

  /**
   * The list in the order of the old login, the new logins numbered by `Accounts.nextFreeLogin`
   * (review correction 1 of #419) past every login ever given and the new ones of this run.
   */
  private async workOut(transaction: Transaction): Promise<ParentLoginsPreview> {
    const found = await sql<ParentLoginRow>`
      select account_id, relative_id, full_name, login, own_password, chat_linked
      from parent_login_accounts()
      order by login
    `.execute(transaction);
    const { listed, cannotMake } = loginsToRemake(found.rows);
    const given = new Set<string>();
    const accounts: ParentLoginRemake[] = [];
    let tooLong = 0;
    for (const { row, base } of listed) {
      const newLogin = await this.accounts.nextFreeLogin(transaction, base, given);
      if (newLogin.length > LOGIN_MAX_LENGTH) {
        tooLong += 1;
        continue;
      }
      given.add(newLogin);
      accounts.push({
        accountId: row.account_id,
        relativeId: row.relative_id,
        fullName: row.full_name,
        oldLogin: row.login,
        newLogin,
        ownPassword: row.own_password,
        chatLinked: row.chat_linked,
      });
    }
    return { accounts, cannotMake: cannotMake + tooLong };
  }
}
