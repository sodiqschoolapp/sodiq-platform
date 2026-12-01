import { Injectable } from '@nestjs/common';
import {
  classDisplayName,
  type FamilySwitch as FamilySwitchAnswer,
  type FamilySwitchAccount,
  type FamilySwitchConfirm,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { RequestKeys } from '../../database/request-keys.js';
import { transactionMoment, Transactions, type Transaction } from '../../database/transactions.js';
import type { JsonValue } from '../../database/types.generated.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { Families } from './families.service.js';

/**
 * The lock every confirm of the switch takes first (spec review of the plan of #422, must-fix
 * 2): before the switch there is no row to lock, so two confirms meet on this key, and the
 * second reads the row the first wrote and is refused `family_switch_done`.
 */
export const FAMILY_SWITCH_LOCK = 'family_accounts_switch';

interface AccountRow {
  account_id: string;
  relative_name: string;
  login: string;
  own_password: boolean;
  open_chats: number;
  open_sessions: number;
}

/**
 * The switch to family accounts (task 11.34; `edge/close-relatives`, last row): the Super
 * Admin's preview and the one confirm. From the stored moment of the switch, only the links
 * where the relative is the main contact count (`portal_children`, `parent_account_blocked`,
 * 0201; plan of #422, decision 1). The confirm switches off the accounts of relatives
 * responsible for no active student: their sessions and chat links end `blocked`, with no
 * message, each audited. School-wide (`{ branch: 'none' }`); the transaction holds every branch,
 * so that the families still split are counted whole (`Families.splitCount`).
 */
@Injectable()
export class FamilySwitch {
  constructor(
    private readonly transactions: Transactions,
    private readonly families: Families,
    private readonly audit: Audit,
    private readonly requestKeys: RequestKeys,
  ) {}

  async preview(): Promise<FamilySwitchAnswer> {
    const branches = await this.families.everyBranch();
    return this.transactions.run(branches, (transaction) => this.read(transaction));
  }

  async confirm(
    access: Access,
    request: FamilySwitchConfirm,
    key: string,
    requestId: string,
  ): Promise<FamilySwitchAnswer> {
    const branches = await this.families.everyBranch();
    return this.transactions.run(branches, async (transaction) => {
      const once = await this.requestKeys.runOnce(
        transaction,
        {
          key,
          scope: 'people.family_accounts_switch',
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
      return once.result as unknown as FamilySwitchAnswer;
    });
  }

  private async confirmLocked(
    transaction: Transaction,
    access: Access,
    request: FamilySwitchConfirm,
    requestId: string,
  ): Promise<FamilySwitchAnswer> {
    await sql`select pg_advisory_xact_lock(hashtextextended(${FAMILY_SWITCH_LOCK}, 0))`.execute(
      transaction,
    );
    const done = await transaction
      .selectFrom('family_accounts_switch')
      .select('switched_at')
      .executeTakeFirst();
    if (done !== undefined) {
      throw new ApiException('family_switch_done', 409);
    }
    if ((await this.families.splitCount(transaction)) > 0) {
      throw new ApiException('families_split', 409);
    }
    const at = await transactionMoment(transaction);
    // The list read once; it is the list compared with `seen` and the list switched off (spec
    // review of the plan, should-fix 2: a write never reads again what its check used).
    const listed = await this.accountsAt(transaction, at);
    const seen = new Set(request.seen);
    if (listed.length !== seen.size || listed.some((row) => !seen.has(row.account_id))) {
      throw new ApiException('family_switch_changed', 409);
    }
    const ids = listed.map((row) => row.account_id).sort();
    // The account rows first, in the order of their ids, as a sign-in takes the account row
    // before its link and session: a sign-in at the same moment either made its session before
    // (ended below) or comes after the switch (refused).
    if (ids.length > 0) {
      await transaction
        .selectFrom('accounts')
        .select('id')
        .where('id', 'in', ids)
        .orderBy('id')
        .forUpdate()
        .execute();
    }
    await transaction
      .insertInto('family_accounts_switch')
      .values({ switched_at: at, switched_by: access.accountId })
      .execute();
    for (const row of listed) {
      const sessions = await transaction
        .updateTable('sessions')
        .set({ ended_at: at, end_reason: 'blocked' })
        .where('account_id', '=', row.account_id)
        .where('ended_at', 'is', null)
        .returning('id')
        .execute();
      const chats = await transaction
        .updateTable('telegram_links')
        .set({ ended_at: at, end_reason: 'blocked' })
        .where('account_id', '=', row.account_id)
        .where('ended_at', 'is', null)
        .returning('id')
        .execute();
      // The relative of the account (spec review of the code of #422, should-fix 2); the
      // transaction holds every branch, so the row filter of relatives shows it.
      const relative = await transaction
        .selectFrom('relative_accounts')
        .select('relative_id')
        .where('account_id', '=', row.account_id)
        .executeTakeFirst();
      await this.audit.record(transaction, {
        branchId: null,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        ...(relative === undefined ? {} : { personId: relative.relative_id }),
        action: 'parent_account.switched_off',
        record: { type: 'account', id: row.account_id },
        oldValue: { login: row.login },
        newValue: null,
        details: { sessionsEnded: sessions.length, chatsEnded: chats.length },
        requestId,
      });
    }
    await this.audit.record(transaction, {
      branchId: null,
      actorId: access.accountId,
      assignmentId: access.assignmentId,
      action: 'family_accounts.switch',
      oldValue: null,
      newValue: { switchedAt: at.toISOString() },
      details: { accountsSwitchedOff: listed.length },
      requestId,
    });
    return this.read(transaction);
  }

  private async read(transaction: Transaction): Promise<FamilySwitchAnswer> {
    const at = await transactionMoment(transaction);
    const switched = await transaction
      .selectFrom('family_accounts_switch as f')
      .leftJoin('accounts as a', 'a.id', 'f.switched_by')
      .select(['f.switched_at', 'a.login'])
      .executeTakeFirst();
    if (switched !== undefined) {
      return {
        switched: { at: switched.switched_at.toISOString(), byLogin: switched.login },
        splitFamilies: 0,
        accounts: [],
        noMainContact: [],
      };
    }
    const accounts: FamilySwitchAccount[] = (await this.accountsAt(transaction, at)).map((row) => ({
      accountId: row.account_id,
      relativeName: row.relative_name,
      login: row.login,
      ownPassword: row.own_password,
      openChats: row.open_chats,
      openSignIns: row.open_sessions,
    }));
    const noMain = await sql<{
      first_name: string;
      last_name: string;
      class_grade: number | null;
      class_name: string | null;
      branch_name: string;
    }>`
      select first_name, last_name, class_grade, class_name, branch_name
      from family_switch_no_main(${at})
    `.execute(transaction);
    return {
      switched: null,
      splitFamilies: await this.families.splitCount(transaction),
      accounts,
      noMainContact: noMain.rows
        .map((row) => ({
          firstName: row.first_name,
          lastName: row.last_name,
          className:
            row.class_grade === null || row.class_name === null
              ? null
              : classDisplayName(row.class_grade, row.class_name),
          branchName: row.branch_name,
        }))
        .sort(
          (a, b) =>
            a.branchName.localeCompare(b.branchName) ||
            (a.className ?? '').localeCompare(b.className ?? '') ||
            a.lastName.localeCompare(b.lastName) ||
            a.firstName.localeCompare(b.firstName),
        ),
    };
  }

  /** The accounts the switch blocks that can still sign in (`family_switch_accounts`, 0201). */
  private async accountsAt(transaction: Transaction, at: Date): Promise<AccountRow[]> {
    const found = await sql<AccountRow>`
      select account_id, relative_name, login, own_password, open_chats, open_sessions
      from family_switch_accounts(${at})
    `.execute(transaction);
    return found.rows;
  }
}
