import { sql } from 'kysely';
import type { Transaction } from '../../database/transactions.js';

/**
 * Task 11.46, item 4: the Audit log and the forced deletes list name an account with no staff
 * record (a Super Admin account made by `pnpm auth:first-account`) by its login, in place of
 * "No name". A Parent account keeps no name (`is_parent_account`, 0158). Only the ids that the
 * caller could not name (`named`) are looked at; their logins are added to `named`. The readers
 * are those who already read the entries naming these accounts (decision 1 of pull request #439,
 * Look first); the personal data report does not call this (decision 2).
 */
export async function nameStafflessByLogin(
  transaction: Transaction,
  ids: readonly string[],
  named: Map<string, string>,
): Promise<void> {
  const unnamed = [...new Set(ids)].filter((id) => !named.has(id));
  if (unnamed.length === 0) {
    return;
  }
  const found = await transaction
    .selectFrom('accounts')
    .select(['id', 'login'])
    .where('id', 'in', unnamed)
    .where(sql<boolean>`not is_parent_account(accounts.id)`)
    .execute();
  for (const row of found) {
    named.set(row.id, row.login);
  }
}
