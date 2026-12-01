import { Inject, Injectable, Optional } from '@nestjs/common';
import { isLanguage, type Clock, type Language } from '@sodiq/shared';
import { z } from 'zod';
import { REAL_CLOCK } from '../../clock/clock.module.js';
import { CONFIG } from '../../config/config.module.js';
import type { AppConfig } from '../../config/config.js';
import { transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { defineJob } from '../../jobs/job-definition.js';
import { Jobs } from '../../jobs/jobs.service.js';
import { Audit } from '../audit/audit.service.js';
import { checkLaunchData, type TelegramLaunch } from '../portal/telegram/init-data.js';
import { parentAccountBlocked } from './parent-account.js';

/**
 * Task 11.4: the notice to the earlier chat when a link moved to another chat (plan of #298,
 * decision 9). Since task 11.35 a link no longer moves (a further chat adds a link, plan of #423,
 * decision 9): the job stays for notices already queued. Enqueued in the transaction of the move with the ended link's id only and no
 * branch: links and accounts are school-wide. Sent at once, at any hour: a security notice, not
 * the digest (11.5 owns quiet hours).
 */
export const tellMovedJob = defineJob({
  name: 'telegram.tell_moved',
  data: z.strictObject({ linkId: z.uuid() }),
  options: { retryLimit: 5, retryDelay: 30, retryBackoff: true },
});

export type TellMoved = z.infer<typeof tellMovedJob.data>;

/** Why a link ended (`telegram_links.end_reason`, 0160). */
export type LinkEnd =
  'sign_out' | 'password_change' | 'password_reset' | 'unlinked' | 'moved' | 'blocked';

/** Who ended a link and for what request, for its audit entry. */
export interface LinkEndActor {
  /** The account that acted: the parent, an administrator, or `null` for the system. */
  actorId: string | null;
  /** The administrator's assignment and branch of "Unlink Telegram"; otherwise left out. */
  assignmentId?: string;
  branchId?: string;
  requestId?: string;
}

export interface OpenLink {
  id: string;
  accountId: string;
  linkedAt: Date;
}

/** Task 11.35: an open link as the chats lists show it (`10`, Telegram). */
export interface ListedLink extends OpenLink {
  firstName: string | null;
  /** The chat's own language, else the account's (a link from before 11.35, decision 3). */
  language: Language;
  /** Task 11.36: the phone the chat shared with the bot, or `null`. */
  phone: string | null;
}

/** The phone a new link keeps: the claim's when given, else the chat's (task 11.36). */
function phoneOfLink(given: string | null | undefined, chat: string | null): { phone?: string } {
  const phone = given === undefined ? chat : given;
  return phone === null ? {} : { phone };
}

/** The most open links of one account (`10`, Telegram; held by `telegram_links_five`, 0202). */
export const MAX_OPEN_LINKS = 5;

/**
 * Task 11.35 (plan of #423, decision 3): the language of a chat. A link from before 0202 has none
 * of its own and reads the account's; a new one is Uzbek until chosen.
 */
export function chatLanguage(chat: string | null, account: string | null): Language {
  if (chat !== null && isLanguage(chat)) return chat;
  if (account !== null && isLanguage(account)) return account;
  return 'uz';
}

/**
 * The Telegram chat links of a Parent account (`10`, Signing in: Telegram; plans of #298 and
 * #423). Up to five chats per account (the trigger `telegram_links_five`, 0202) and one chat to
 * one account (the unique index of 0160); every write takes the account row first, then the open
 * link of the chat, in that order.
 *
 * Moments are by `REAL_CLOCK` (decision 10): Telegram signs in real time, and sessions and
 * passwords follow it too (task 10.5, decision 1).
 */
@Injectable()
export class TelegramLinks {
  constructor(
    private readonly audit: Audit,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(REAL_CLOCK) private readonly clock: Clock,
    // The first-account command starts the auth module without the job queue; it never links.
    // `Inject` names the class: the type `Jobs | undefined` would be read as `Object`.
    @Optional() @Inject(Jobs) private readonly jobs: Jobs | undefined,
  ) {}

  /**
   * The launch data checked against the bot's token, or `undefined` when Telegram is not set
   * up or the data is not good (forged, older than 24 hours, malformed). Never logged.
   */
  launchOf(initData: string): TelegramLaunch | undefined {
    const telegram = this.config.telegram;
    if (telegram === undefined) {
      return undefined;
    }
    const checked = checkLaunchData(initData, telegram.botToken, this.clock.now());
    return checked.ok ? checked.launch : undefined;
  }

  /** Task 11.35 (decision 3): the language of a link, open or not. */
  async languageOfLink(transaction: Transaction, linkId: string): Promise<Language> {
    const row = await transaction
      .selectFrom('telegram_links')
      .innerJoin('accounts', 'accounts.id', 'telegram_links.account_id')
      .select(['telegram_links.language', 'accounts.language as account_language'])
      .where('telegram_links.id', '=', linkId)
      .executeTakeFirstOrThrow();
    return chatLanguage(row.language, row.account_language);
  }

  /**
   * Task 11.35 (plan of #423, decision 4): the language of an open link, chosen in the portal
   * opened from that chat; audited `telegram.language_changed`. Nothing when it is already so.
   */
  async setLanguage(
    transaction: Transaction,
    linkId: string,
    language: Language,
    actor: { accountId: string; requestId?: string },
  ): Promise<void> {
    const link = await transaction
      .selectFrom('telegram_links')
      .select(['language'])
      .where('id', '=', linkId)
      .where('account_id', '=', actor.accountId)
      .where('ended_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();
    if (link === undefined || link.language === language) return;
    await transaction
      .updateTable('telegram_links')
      .set({ language })
      .where('id', '=', linkId)
      .execute();
    await this.audit.record(transaction, {
      branchId: null,
      actorId: actor.accountId,
      action: 'telegram.language_changed',
      record: { type: 'telegram_link', id: linkId },
      oldValue: { language: link.language },
      newValue: { language },
      ...(actor.requestId === undefined ? {} : { requestId: actor.requestId }),
    });
  }

  /** Task 11.35: the open links of an account, the earliest first. */
  async openLinksOfAccount(transaction: Transaction, accountId: string): Promise<ListedLink[]> {
    const rows = await transaction
      .selectFrom('telegram_links')
      .innerJoin('accounts', 'accounts.id', 'telegram_links.account_id')
      .select([
        'telegram_links.id',
        'telegram_links.account_id',
        'telegram_links.linked_at',
        'telegram_links.first_name',
        'telegram_links.language',
        'telegram_links.phone',
        'accounts.language as account_language',
      ])
      .where('telegram_links.account_id', '=', accountId)
      .where('telegram_links.ended_at', 'is', null)
      .orderBy('telegram_links.linked_at')
      .orderBy('telegram_links.id')
      .execute();
    return rows.map((row) => ({
      id: row.id,
      accountId: row.account_id,
      linkedAt: row.linked_at,
      firstName: row.first_name,
      language: chatLanguage(row.language, row.account_language),
      phone: row.phone,
    }));
  }

  /** The open link of a chat, locked until the end of the transaction. */
  async lockOpenLinkOfChat(
    transaction: Transaction,
    telegramUserId: string,
  ): Promise<OpenLink | undefined> {
    const found = await transaction
      .selectFrom('telegram_links')
      .select(['id', 'account_id', 'linked_at'])
      .where('telegram_user_id', '=', telegramUserId)
      .where('ended_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();
    return found === undefined
      ? undefined
      : { id: found.id, accountId: found.account_id, linkedAt: found.linked_at };
  }

  /**
   * Whether the account of a link can still sign in: not locked, and (a Parent account) its
   * relative in service with a live link with portal access on to an active student.
   */
  async canSignIn(transaction: Transaction, accountId: string): Promise<boolean> {
    const account = await transaction
      .selectFrom('accounts')
      .select('locked_at')
      .where('id', '=', accountId)
      .executeTakeFirstOrThrow();
    if (account.locked_at !== null) {
      return false;
    }
    return !(await parentAccountBlocked(
      transaction,
      accountId,
      await transactionMoment(transaction),
    ));
  }

  /**
   * Links the chat of a launch to a Parent account, for the session that signed in with the
   * password (decision 5: only once the session owes no step). The caller holds the account
   * row (`for update`). A chat linked to another account that can still sign in is refused
   * (decision 6); one linked to an account that can no longer sign in is ended `blocked`
   * first (shared phone, `edge/close-relatives`). Task 11.35: a further chat adds a link, the
   * account's other chats stay; a sixth open link is refused `telegram_chats_full` by the
   * database (`telegram_links_five`, 0202), so the transaction of the sign-in rolls back.
   */
  async link(
    transaction: Transaction,
    request: {
      accountId: string;
      sessionId: string;
      telegramUserId: string;
      /** Telegram's first name of the user, from the signed launch data (decision 6). */
      firstName?: string | undefined;
      /**
       * Task 11.36: the phone of a claim, kept with its key (0204); left out, the phone the chat
       * shared with the bot, if any.
       */
      phone?: string | null;
      requestId?: string;
    },
  ): Promise<string> {
    const now = this.clock.now();
    const actor: LinkEndActor = {
      actorId: request.accountId,
      ...(request.requestId === undefined ? {} : { requestId: request.requestId }),
    };
    const ofChat = await this.lockOpenLinkOfChat(transaction, request.telegramUserId);
    if (ofChat !== undefined && ofChat.accountId === request.accountId) {
      // Task 11.5: a launch from the chat shows the bot is open again (Release 2 plan, reading 8).
      await transaction
        .updateTable('telegram_links')
        .set({ bot_blocked_at: null })
        .where('id', '=', ofChat.id)
        .where('bot_blocked_at', 'is not', null)
        .execute();
      await this.refreshFirstName(transaction, ofChat.id, request.firstName);
      await transaction
        .updateTable('sessions')
        .set({ telegram_link_id: ofChat.id })
        .where('id', '=', request.sessionId)
        .execute();
      return ofChat.id;
    }
    if (ofChat !== undefined) {
      if (await this.canSignIn(transaction, ofChat.accountId)) {
        throw new ApiException('telegram_chat_linked', 409);
      }
      await this.end(transaction, ofChat, 'blocked', { actorId: null, ...pick(actor) });
    }
    // Task 11.36 (plan of #424, decision 7): the phone the chat shared with the bot and the
    // language it chose there go with the link; never compared with a relative's phone.
    const botChat = await transaction
      .selectFrom('bot_chats')
      .select(['phone', 'language'])
      .where('telegram_user_id', '=', request.telegramUserId)
      .executeTakeFirst();
    // The account row is held, so another link of this account waits; a first link of the same
    // chat by another account at the same moment has no row to lock and meets the index
    // instead: that one is answered as a chat linked to another account. A sixth open link of
    // the account is refused by the trigger of 0202, the one count of the five.
    const created = await transaction
      .insertInto('telegram_links')
      .values({
        account_id: request.accountId,
        telegram_user_id: request.telegramUserId,
        linked_at: now,
        ...(request.firstName === undefined ? {} : { first_name: request.firstName }),
        ...phoneOfLink(request.phone, botChat?.phone ?? null),
        ...(botChat?.language === undefined || botChat.language === null
          ? {}
          : { language: botChat.language }),
      })
      .returning('id')
      .executeTakeFirstOrThrow()
      .catch((error: unknown) => {
        const failure = error as { code?: unknown; constraint?: unknown };
        if (failure.code === '23505' && failure.constraint === 'telegram_links_open_chat_key') {
          throw new ApiException('telegram_chat_linked', 409);
        }
        if (failure.code === '23514' && failure.constraint === 'telegram_links_five') {
          throw new ApiException('telegram_chats_full', 409);
        }
        throw error;
      });
    await transaction
      .updateTable('sessions')
      .set({ telegram_link_id: created.id })
      .where('id', '=', request.sessionId)
      .execute();
    await this.audit.record(transaction, {
      branchId: null,
      actorId: request.accountId,
      action: 'telegram.linked',
      record: { type: 'telegram_link', id: created.id },
      ...(request.requestId === undefined ? {} : { requestId: request.requestId }),
    });
    return created.id;
  }

  /** Ends a link named by a session, if it is still open. */
  async endLinkById(
    transaction: Transaction,
    linkId: string,
    reason: LinkEnd,
    actor: LinkEndActor,
  ): Promise<void> {
    const open = await transaction
      .selectFrom('telegram_links')
      .select(['id', 'account_id', 'linked_at'])
      .where('id', '=', linkId)
      .where('ended_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();
    if (open !== undefined) {
      await this.end(
        transaction,
        { id: open.id, accountId: open.account_id, linkedAt: open.linked_at },
        reason,
        actor,
      );
    }
  }

  /**
   * Task 11.35: ends every open link of an account but `keepLinkId` (the chat of the session
   * that changed the password: "ends every other chat's link", `10`, Telegram). The caller holds
   * the account row. Answers how many were ended.
   */
  async endAllOfAccount(
    transaction: Transaction,
    accountId: string,
    reason: LinkEnd,
    actor: LinkEndActor,
    keepLinkId?: string | null,
  ): Promise<number> {
    let query = transaction
      .selectFrom('telegram_links')
      .select(['id', 'account_id', 'linked_at'])
      .where('account_id', '=', accountId)
      .where('ended_at', 'is', null);
    if (keepLinkId !== undefined && keepLinkId !== null) {
      query = query.where('id', '<>', keepLinkId);
    }
    const open = await query.orderBy('id').forUpdate().execute();
    for (const one of open) {
      await this.end(
        transaction,
        { id: one.id, accountId: one.account_id, linkedAt: one.linked_at },
        reason,
        actor,
      );
    }
    return open.length;
  }

  /**
   * Task 11.35: ends one link of an account named by its id ("unlink" in the portal and on the
   * Parent page). The caller holds the account row. A link of another account, or unknown, is
   * `not_found`; one already ended is `ended_before`.
   */
  async endOneOfAccount(
    transaction: Transaction,
    accountId: string,
    linkId: string,
    actor: LinkEndActor,
  ): Promise<'ended' | 'ended_before' | 'not_found'> {
    const found = await transaction
      .selectFrom('telegram_links')
      .select(['id', 'account_id', 'linked_at', 'ended_at'])
      .where('id', '=', linkId)
      .where('account_id', '=', accountId)
      .forUpdate()
      .executeTakeFirst();
    if (found === undefined) return 'not_found';
    if (found.ended_at !== null) return 'ended_before';
    await this.end(
      transaction,
      { id: found.id, accountId: found.account_id, linkedAt: found.linked_at },
      'unlinked',
      actor,
    );
    return 'ended';
  }

  /** Task 11.35 (decision 6): Telegram's first name of a chat, as its latest launch gives it. */
  async refreshFirstName(
    transaction: Transaction,
    linkId: string,
    firstName: string | undefined,
  ): Promise<void> {
    if (firstName === undefined) return;
    await transaction
      .updateTable('telegram_links')
      .set({ first_name: firstName })
      .where('id', '=', linkId)
      .where((builder) =>
        builder.or([builder('first_name', 'is', null), builder('first_name', '<>', firstName)]),
      )
      .execute();
  }

  /**
   * Ends a link and every open session opened through it (decision 7: the next opening asks
   * for the password), with its audit entry; a move also enqueues the notice to its chat.
   */
  async end(
    transaction: Transaction,
    link: OpenLink,
    reason: LinkEnd,
    actor: LinkEndActor,
  ): Promise<void> {
    const now = this.clock.now();
    const ended = await transaction
      .updateTable('telegram_links')
      .set({
        ended_at: now,
        end_reason: reason,
        ended_by: reason === 'unlinked' && actor.assignmentId !== undefined ? actor.actorId : null,
      })
      .where('id', '=', link.id)
      .where('ended_at', 'is', null)
      .returning('id')
      .executeTakeFirst();
    if (ended === undefined) {
      return;
    }
    const sessions = await transaction
      .updateTable('sessions')
      .set({ ended_at: now, end_reason: 'telegram_unlinked' })
      .where('telegram_link_id', '=', link.id)
      .where('ended_at', 'is', null)
      .returning('id')
      .execute();
    await this.audit.record(transaction, {
      branchId: actor.branchId ?? null,
      actorId: actor.actorId,
      ...(actor.assignmentId === undefined ? {} : { assignmentId: actor.assignmentId }),
      action: reason === 'moved' ? 'telegram.moved' : 'telegram.unlinked',
      record: { type: 'telegram_link', id: link.id },
      // The account the link was of: "unlinked by X for Y" (`edge/close-relatives`).
      details: { reason, accountId: link.accountId, endedSessions: sessions.length },
      ...(actor.requestId === undefined ? {} : { requestId: actor.requestId }),
    });
    if (reason === 'moved') {
      if (this.jobs === undefined) {
        throw new Error('A Telegram link moved where the job queue is not started.');
      }
      await this.jobs.enqueue(transaction, tellMovedJob, {
        branchIds: [],
        data: { linkId: link.id },
      });
    }
  }
}

function pick(actor: LinkEndActor): Pick<LinkEndActor, 'requestId'> {
  return actor.requestId === undefined ? {} : { requestId: actor.requestId };
}
