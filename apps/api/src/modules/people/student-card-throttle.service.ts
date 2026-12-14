import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Clock } from '@sodiq/shared';
import { REAL_CLOCK } from '../../clock/clock.module.js';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';

/** Misses of one address in 24 hours that are never slowed (decision 7). */
export const CARD_FREE_MISSES = 20;

/** The wait after the free misses; each further miss doubles it (the sign-in throttle's). */
export const CARD_FIRST_DELAY_MS = 30 * 1000;

/** The longest wait. */
export const CARD_LONGEST_DELAY_MS = 15 * 60 * 1000;

/** Misses are forgotten this long after the last one. */
export const CARD_FORGET_AFTER_MS = 24 * 60 * 60 * 1000;

/** How many forgotten rows one miss removes at most. */
const CLEANUP_BATCH = 50;

/** What the table keeps of an address: its SHA-256, never the address. */
export const addressHash = (address: string): string =>
  createHash('sha256').update(address).digest('hex');

/** The wait that follows the given number of misses in a row. */
export function cardDelayAfterMs(misses: number): number {
  if (misses < CARD_FREE_MISSES) {
    return 0;
  }
  const doublings = Math.min(misses - CARD_FREE_MISSES, 10);
  return Math.min(CARD_FIRST_DELAY_MS * 2 ** doublings, CARD_LONGEST_DELAY_MS);
}

/**
 * The slowing of failed openings of the student card page (`04`, Student cards; task 11.64,
 * decision 7, as the plan review confirmed it): per network address, 20 misses free in 24
 * hours, then a wait of 30 s doubling to 15 min. While an address waits, every request of it to
 * either card route is answered 429 before any key is looked at, a valid key too: otherwise a
 * guesser would still learn which keys work. Real time, never the demo clock (task 10.5,
 * decision 1), as `SignInThrottle`.
 */
@Injectable()
export class StudentCardThrottle {
  constructor(
    private readonly transactions: Transactions,
    @Inject(REAL_CLOCK) private readonly clock: Clock,
  ) {}

  /** Throws `too_many_attempts` while the address waits. */
  async check(address: string): Promise<void> {
    const now = this.clock.now();
    const row = await this.transactions.run([], (transaction) =>
      transaction
        .selectFrom('student_card_misses')
        .select('blocked_until')
        .where('address_hash', '=', addressHash(address))
        .executeTakeFirst(),
    );
    const until = row?.blocked_until ?? null;
    if (until !== null && until > now) {
      throw new ApiException(
        'too_many_attempts',
        429,
        Math.ceil((until.getTime() - now.getTime()) / 1000),
      );
    }
  }

  /** Counts one miss of the address, and starts its wait after the free ones. */
  async miss(address: string): Promise<void> {
    const now = this.clock.now();
    await this.transactions.run([], async (transaction) => {
      const hash = addressHash(address);
      // One statement makes the row or locks the one there: misses at the same moment line up.
      const row = await transaction
        .insertInto('student_card_misses')
        .values({ address_hash: hash, misses: 0, last_miss_at: now })
        .onConflict((conflict) =>
          conflict
            .column('address_hash')
            .doUpdateSet((builder) => ({ misses: builder.ref('student_card_misses.misses') })),
        )
        .returning(['misses', 'last_miss_at'])
        .executeTakeFirstOrThrow();
      const forgotten = row.last_miss_at.getTime() + CARD_FORGET_AFTER_MS <= now.getTime();
      const misses = (forgotten ? 0 : row.misses) + 1;
      const delay = cardDelayAfterMs(misses);
      await transaction
        .updateTable('student_card_misses')
        .set({
          misses,
          last_miss_at: now,
          blocked_until: delay === 0 ? null : new Date(now.getTime() + delay),
        })
        .where('address_hash', '=', hash)
        .execute();
      await this.removeForgotten(transaction, now);
    });
  }

  /** Each miss removes a small batch of rows forgotten for 24 hours, skipping held ones. */
  private async removeForgotten(transaction: Transaction, now: Date): Promise<void> {
    const before = new Date(now.getTime() - CARD_FORGET_AFTER_MS);
    const forgotten = await transaction
      .selectFrom('student_card_misses')
      .select('address_hash')
      .where('last_miss_at', '<=', before)
      .orderBy('last_miss_at')
      .limit(CLEANUP_BATCH)
      .forUpdate()
      .skipLocked()
      .execute();
    if (forgotten.length > 0) {
      await transaction
        .deleteFrom('student_card_misses')
        .where(
          'address_hash',
          'in',
          forgotten.map((row) => row.address_hash),
        )
        .execute();
    }
  }
}
