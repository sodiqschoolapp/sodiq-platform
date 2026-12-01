import { Inject, Injectable, Logger } from '@nestjs/common';
import { loginRemadeText, TELEGRAM_TEXTS, type Clock } from '@sodiq/shared';
import { REAL_CLOCK } from '../../../clock/clock.module.js';
import type { Transaction } from '../../../database/transactions.js';
import type { TellLogin } from '../../people/parent-logins.service.js';
import { chatLanguage } from '../../auth/telegram-links.js';
import { TelegramBot } from './bot-api.js';

/**
 * Task 11.31: the handler of `telegram.tell_login` ("Your login is now …; your password has not
 * changed", `edge/people-roles-accounts`). It decides from the stored notice, never from the
 * fact that it ran: a notice already told, or whose link has ended since, makes nothing. The
 * notice is marked told in the transaction of the send, so a Telegram that fails rolls the mark
 * back and pg-boss tries again with back-off; a chat that blocked the bot is marked told and not
 * tried again. The new login is read from the account as it is now. The log names the notice id
 * only, never the chat, the login or the token.
 */
@Injectable()
export class TellLoginSender {
  private readonly log = new Logger('Telegram');

  constructor(
    private readonly bot: TelegramBot,
    @Inject(REAL_CLOCK) private readonly clock: Clock,
  ) {}

  async send(transaction: Transaction, data: TellLogin): Promise<void> {
    const notice = await transaction
      .selectFrom('login_notices')
      .innerJoin('telegram_links', 'telegram_links.id', 'login_notices.telegram_link_id')
      .innerJoin('accounts', 'accounts.id', 'telegram_links.account_id')
      .select([
        'login_notices.told_at',
        'telegram_links.telegram_user_id',
        'telegram_links.ended_at',
        'accounts.login',
        'accounts.language',
        'telegram_links.language as chat_language',
      ])
      .where('login_notices.id', '=', data.noticeId)
      .forUpdate(['login_notices'])
      .executeTakeFirst();
    if (notice === undefined || notice.told_at !== null || notice.ended_at !== null) {
      return;
    }
    if (!this.bot.configured) {
      this.log.warn(`Login notice ${data.noticeId}: not told, the Telegram bot is not set up.`);
      return;
    }
    await transaction
      .updateTable('login_notices')
      .set({ told_at: this.clock.now() })
      .where('id', '=', data.noticeId)
      .execute();
    // Task 11.35: the chat's language, the account's for a link from before (plan of #423).
    const language = chatLanguage(notice.chat_language, notice.language);
    const outcome = await this.bot.sendMessage(
      notice.telegram_user_id,
      loginRemadeText(TELEGRAM_TEXTS[language], notice.login),
    );
    if (outcome === 'blocked') {
      this.log.log(`Login notice ${data.noticeId}: not told, the chat blocked the bot.`);
    }
  }
}
