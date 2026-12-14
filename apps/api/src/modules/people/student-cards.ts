import { randomInt } from 'node:crypto';
import { CARD_KEY_ALPHABET, CARD_KEY_LENGTH, CARD_KEY_PATTERN, cardPath } from '@sodiq/shared';
import { sql } from 'kysely';
import type { Transaction } from '../../database/transactions.js';

/**
 * Student cards (docs/spec/04-people.md, Student cards; task 11.64, pull request #482): the key
 * of a card link and what a merge does with the links of the merged record.
 */

/** A new key: 22 letters and digits from a secure random source (decision 4, about 131 bits). */
export function newCardKey(): string {
  let key = '';
  for (let index = 0; index < CARD_KEY_LENGTH; index += 1) {
    key += CARD_KEY_ALPHABET[randomInt(CARD_KEY_ALPHABET.length)];
  }
  return key;
}

/** Whether a text has the shape of a key; any other text is answered as a miss. */
export const isCardKey = (text: string): boolean => CARD_KEY_PATTERN.test(text);

/** The card page's address: the platform's address and `/card/<key>`. */
export const cardUrl = (webOrigin: string, key: string): string => `${webOrigin}${cardPath(key)}`;

/**
 * A merge of two student records (decision 13): the merged record's live link is ended
 * (`merged`), and every link of the record is answered whole for the merge row's `left_rows`;
 * the rows go with the record when it is removed (`on delete cascade`, 0225). The key is kept
 * there as the record's other rows are; the link no longer works.
 */
export async function endMergedCardLinks(
  transaction: Transaction,
  mergedId: string,
  accountId: string,
  moment: Date,
): Promise<Record<string, unknown>[]> {
  await transaction
    .updateTable('student_card_links')
    .set({ ended_at: moment, ended_by: accountId, end_cause: 'merged' })
    .where('student_id', '=', mergedId)
    .where('ended_at', 'is', null)
    .execute();
  const rows = await sql<{ row: Record<string, unknown> }>`
    select to_jsonb(l) as row from student_card_links l
    where l.student_id = ${mergedId}::uuid
    order by l.id
  `.execute(transaction);
  return rows.rows.map((one) => one.row);
}
