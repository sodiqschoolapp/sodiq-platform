import type { ParentAccountState, RelativeListAccount, SchoolDate } from '@sodiq/shared';
import { sql } from 'kysely';
import type { Transaction } from '../../database/transactions.js';
import { statusOfStudentOn } from './students.service.js';

interface StateRow {
  relative_id: string;
  responsible: boolean;
  account_id: string | null;
  must_change_password: boolean | null;
  password_reset_at: Date | null;
  telegram: boolean;
}

/**
 * The family account's state of relatives in a branch (task 11.39; `04`, Family account: "The
 * Parent page shows the account's state: no account yet …; waiting for the parent to choose a
 * password (with the date of a reset after one); password chosen by the parent; or not the
 * responsible relative"), read in one place for the Parent page, the Parents list and its file:
 *
 * - not the responsible relative: the main contact of no active student of the branch today,
 *   whatever the link's portal access (decision 3 of #433, Look first: "The main contact is the
 *   responsible relative"; portal access is a switch on that link);
 * - no account yet: responsible, no account;
 * - waiting: responsible, an account that must still choose its password (a first slip, a
 *   reset); `resetAt` is the reset's moment while it waits, cleared by a later slip;
 * - password chosen: responsible, a password of the parent's own.
 *
 * `telegram` is an open chat link of the relative's account, whatever the state (decision 13
 * of the review of #433, as the Parent page lists the chats). Runs in the transaction of the
 * branch of the request: the links and students are read through the branch filter.
 */
export async function parentAccountStates(
  transaction: Transaction,
  branchId: string,
  today: SchoolDate,
  relativeIds: readonly string[],
): Promise<Map<string, RelativeListAccount>> {
  const states = new Map<string, RelativeListAccount>();
  if (relativeIds.length === 0) {
    return states;
  }
  const found = await sql<StateRow>`
    select
      r.id as relative_id,
      exists (
        select 1 from student_relatives l
        where l.relative_id = r.id
          and l.branch_id = ${branchId}::uuid
          and l.unlinked_at is null
          and l.main_contact
          and ${statusOfStudentOn(sql.ref('l.student_id'), today)} = 'active'
      ) as responsible,
      a.id as account_id,
      a.must_change_password,
      a.password_reset_at,
      exists (
        select 1 from telegram_links t
        where t.account_id = a.id and t.ended_at is null
      ) as telegram
    from relatives r
    left join relative_accounts ra on ra.relative_id = r.id
    left join accounts a on a.id = ra.account_id
    where r.id = any(${[...relativeIds]}::uuid[])
  `.execute(transaction);
  for (const row of found.rows) {
    states.set(row.relative_id, accountOf(row));
  }
  return states;
}

function accountOf(row: StateRow): RelativeListAccount {
  const telegram = row.account_id !== null && row.telegram;
  // The moment of a reset while the account waits for its password, also of an account kept by
  // a relative who is not responsible (the Parent page shows that account's state).
  const waiting = row.account_id !== null && row.must_change_password === true;
  const resetAt =
    waiting && row.password_reset_at !== null ? row.password_reset_at.toISOString() : null;
  if (!row.responsible) {
    return { state: 'not_responsible', resetAt, telegram };
  }
  if (row.account_id === null) {
    return { state: 'none', resetAt: null, telegram: false };
  }
  const state: ParentAccountState = waiting ? 'waiting' : 'chosen';
  return { state, resetAt, telegram };
}
