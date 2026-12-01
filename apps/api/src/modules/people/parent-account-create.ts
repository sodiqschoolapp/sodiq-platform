import { transactionMoment, type Transaction } from '../../database/transactions.js';
import { Accounts, type PreparedFirstPassword } from '../auth/accounts.service.js';
import { latinSpelling } from '@sodiq/shared';
import { loginBase } from '../auth/login.js';


/**
 * The login of a relative (reading 1 of the Release 2 plan; owner, 29 November 2026): the staff
 * form, the first letter of the name, a dot and the surname, from a full name written as the
 * relative form asks and documents write it, surname first ("Surname, name, patronymic"):
 * "Valiyev Botir Ali oʻgʻli" gives `b.valiyev`. Only the first two words are read; the father's
 * name and "oʻgʻli" or "qizi" after them are not. Before, the first and the last word were
 * read, and a full name with a patronymic gave `b.ogli`. A one-word name gives its first
 * letter and itself. A Cyrillic name is read in Latin letters (decision 18).
 */
export function parentLoginBase(fullName: string): string {
  const words = latinSpelling(fullName).trim().split(/\s+/);
  const surname = words[0] ?? '';
  const name = words[1] ?? surname;
  return loginBase(name, surname);
}

/**
 * The lock of the relatives' account rows (`relative_accounts`), in the order of the id: the
 * slips, the reset, the unlink and the bot's "Yes" (task 11.36, plan of #424, finding 3) take it
 * before they read or create a relative's family account, so two of them meet here.
 */
export async function lockRelativeAccounts(
  transaction: Transaction,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  await transaction
    .selectFrom('relative_accounts')
    .select('relative_id')
    .where('relative_id', 'in', [...ids])
    .orderBy('relative_id')
    .forUpdate()
    .execute();
}

/**
 * The family account of a relative (task 11.1; moved here in task 11.36 for the bot): the login
 * made from the full name as for slips (`parentLoginBase`), the first password given, and the
 * account written on the relative's `relative_accounts` row. The caller holds that row
 * (`lockRelativeAccounts`) and has read that it has no account.
 */
export async function createParentAccount(
  accounts: Accounts,
  transaction: Transaction,
  input: {
    relativeId: string;
    fullName: string;
    password: PreparedFirstPassword;
    validForMs: number;
    /** The administrator who prints the slip; `null` for the bot (decision 5 of #424). */
    actor: { accountId: string; assignmentId: string } | null;
    requestId?: string;
    branchId: string;
    via?: 'bot';
  },
): Promise<{ id: string; login: string }> {
  const base = parentLoginBase(input.fullName);
  const [first, last] = base.split('.');
  const created = await accounts.create(transaction, {
    firstName: first ?? '',
    lastName: last ?? '',
    login: undefined,
    createdBy: input.actor?.accountId ?? null,
    ...(input.requestId === undefined ? {} : { requestId: input.requestId }),
    ...(input.actor === null ? {} : { actingAssignmentId: input.actor.assignmentId }),
    personId: input.relativeId,
    firstPassword: input.password,
    validForMs: input.validForMs,
    branchId: input.branchId,
    details: input.via === undefined ? { parent: true } : { parent: true, via: input.via },
  });
  await transaction
    .updateTable('relative_accounts')
    .set({ account_id: created.id, switched_on_at: await transactionMoment(transaction) })
    .where('relative_id', '=', input.relativeId)
    .execute();
  return { id: created.id, login: created.login };
}
