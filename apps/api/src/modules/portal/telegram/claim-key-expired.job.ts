import { Inject, Injectable } from '@nestjs/common';
import type { Clock } from '@sodiq/shared';
import { REAL_CLOCK } from '../../../clock/clock.module.js';
import type { Transaction } from '../../../database/transactions.js';
import { Audit } from '../../audit/audit.service.js';
import type { ClaimKeyExpired } from './bot-conversation.js';

/**
 * Task 11.36: the handler of `telegram.claim_key_expired` (`10`, Audit: "a one-time key that
 * expires unused is logged too"; plan of #424, decision 16). It decides from the stored moments,
 * never from the fact that it ran: a key used, already logged, or not yet at its expiry by the
 * clock makes nothing, so a late or repeated run writes one entry. The key row is locked, so a
 * claim at the same moment comes first or finds it logged; a logged key has passed its expiry and
 * a claim refuses it anyway. The job runs with the key's branch only.
 */
@Injectable()
export class ClaimKeyExpiry {
  constructor(
    private readonly audit: Audit,
    @Inject(REAL_CLOCK) private readonly clock: Clock,
  ) {}

  async log(transaction: Transaction, data: ClaimKeyExpired): Promise<void> {
    const now = this.clock.now();
    const key = await transaction
      .selectFrom('bot_claim_keys')
      .select([
        'id',
        'branch_id',
        'account_id',
        'student_id',
        'telegram_user_id',
        'expires_at',
        'used_at',
        'expired_logged_at',
      ])
      .where('id', '=', data.keyId)
      .forUpdate()
      .executeTakeFirst();
    if (key === undefined || key.used_at !== null || key.expired_logged_at !== null) {
      return;
    }
    if (key.expires_at.getTime() > now.getTime()) {
      // Taken before the expiry (the database's clock and the server's differ a little): fail, so
      // pg-boss tries again later and the expiry is still logged (review of the code, should-fix 5).
      throw new Error('The one-time key has not expired yet.');
    }
    await transaction
      .updateTable('bot_claim_keys')
      .set({ expired_logged_at: now })
      .where('id', '=', key.id)
      .execute();
    await this.audit.record(transaction, {
      branchId: key.branch_id,
      actorId: null,
      action: 'telegram.claim_key_expired',
      record: { type: 'bot_claim_key', id: key.id },
      details: {
        accountId: key.account_id,
        studentId: key.student_id,
        telegramUserId: key.telegram_user_id,
      },
    });
  }
}
