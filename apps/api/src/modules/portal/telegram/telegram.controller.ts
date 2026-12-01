import { createHash, timingSafeEqual } from 'node:crypto';
import { Controller, HttpCode, Inject, Post } from '@nestjs/common';
import {
  sessionResponseSchema,
  telegramClaimSchema,
  telegramUpdateSchema,
  telegramWebhookAnswerSchema,
  telegramWebhookBodySchema,
  type SessionResponse,
  type TelegramClaim,
  type TelegramWebhookAnswer,
} from '@sodiq/shared';
import { CONFIG } from '../../../config/config.module.js';
import type { AppConfig } from '../../../config/config.js';
import { Transactions } from '../../../database/transactions.js';
import { ApiException } from '../../../http/api-exception.js';
import { Returns, ValidBody } from '../../../http/schemas.js';
import { TelegramSecret } from '../../../http/telegram-secret.js';
import { DeviceCookie, UserAgent, type DeviceCookieJar } from '../../../http/device-cookie.js';
import { RequestId } from '../../../http/request-id.js';
import { SessionCookie, type SessionCookieJar } from '../../../http/session-cookie.js';
import { Public } from '../../auth/session.guard.js';
import { Sessions } from '../../auth/sessions.service.js';
import { TelegramLinks } from '../../auth/telegram-links.js';
import { TelegramBot } from './bot-api.js';
import { BotConversation, START } from './bot-conversation.js';

/** Equal texts in constant time, whatever their lengths. */
function sameSecret(sent: string, expected: string): boolean {
  const digest = (text: string): Buffer => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(sent), digest(expected));
}

/**
 * Task 11.4: the webhook of the school's Telegram bot (`02`, Accounts and sign-in: "from
 * Release 2 the Telegram bot's webhook, which checks the secret Telegram sends with each
 * update"). Public; refused (401) without the configured secret, before the update is read.
 * Task 11.36: each update of a private chat goes to the bot's conversation (`BotConversation`),
 * whose next message is the body of the reply; an update the bot does not read gets an empty
 * answer. Updates are not audited (decision 12 of #298); name searches are never logged.
 */
@Controller('telegram')
export class TelegramController {
  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly transactions: Transactions,
    private readonly conversation: BotConversation,
    private readonly bot: TelegramBot,
    private readonly sessions: Sessions,
    private readonly telegramLinks: TelegramLinks,
  ) {}

  @Post('webhook')
  @Public()
  @HttpCode(200)
  @Returns(telegramWebhookAnswerSchema)
  async webhook(
    @TelegramSecret() secret: string | undefined,
    @ValidBody(telegramWebhookBodySchema) body: Record<string, unknown>,
  ): Promise<TelegramWebhookAnswer> {
    const telegram = this.config.telegram;
    const expected = telegram?.webhookSecret;
    if (telegram === undefined || expected === undefined || secret === undefined) {
      throw new ApiException('not_signed_in', 401);
    }
    if (!sameSecret(secret, expected)) {
      throw new ApiException('not_signed_in', 401);
    }
    const update = telegramUpdateSchema.safeParse(body);
    // An update of another shape is answered empty: Telegram would send it again on a refusal.
    if (!update.success) {
      return {};
    }
    const message = update.data.message;
    if (
      message?.chat.type === 'private' &&
      message.text !== undefined &&
      START.test(message.text)
    ) {
      // Task 11.5: /start shows the chat no longer blocks the bot (Release 2 plan, reading 8): the
      // digest is sent to it again.
      await this.transactions.run([], (transaction) =>
        transaction
          .updateTable('telegram_links')
          .set({ bot_blocked_at: null })
          .where('telegram_user_id', '=', String(message.chat.id))
          .where('ended_at', 'is', null)
          .where('bot_blocked_at', 'is not', null)
          .execute(),
      );
    }
    const turn = await this.conversation.turn(update.data);
    if (turn?.keyboardGone !== undefined) {
      // After the commit and awaited, so it reaches the chat before the answer of this reply.
      await this.bot.removeKeyboard(turn.keyboardGone.chatId, turn.keyboardGone.text);
    }
    if (turn?.callbackId !== undefined) {
      // After the commit; its failure changes nothing (plan of #424, decision 12).
      void this.bot.answerCallback(turn.callbackId);
    }
    return turn?.answer ?? {};
  }

  /**
   * Task 11.36: the claim of a family account from the mini app (`10`, Signing up through the bot,
   * step 7; `02`, Accounts and sign-in: build order, "the mini app's claim of a family account,
   * which checks Telegram's signature and a one-time key the bot gave that chat"). Public: the
   * launch data (Telegram's signature, at most 24 hours old) is checked first, 401
   * `telegram_sign_in_needed` otherwise; then the key (`Sessions.signInByClaim`). Neither the key
   * nor the password is ever logged.
   */
  @Post('claim')
  @Public()
  @HttpCode(200)
  @Returns(sessionResponseSchema)
  async claim(
    @ValidBody(telegramClaimSchema) body: TelegramClaim,
    @SessionCookie() cookie: SessionCookieJar,
    @DeviceCookie() device: DeviceCookieJar,
    @UserAgent() userAgent: string | undefined,
    @RequestId() requestId: string,
  ): Promise<SessionResponse> {
    const launch = this.telegramLinks.launchOf(body.telegramInitData);
    if (launch === undefined) {
      throw new ApiException('telegram_sign_in_needed', 401);
    }
    const opened = await this.sessions.signInByClaim(launch, body.key, body.password, {
      deviceToken: device.token,
      userAgent,
      requestId,
    });
    cookie.set(opened.token, null);
    device.set(opened.deviceToken);
    return this.sessions.answerOf(opened.session);
  }
}
