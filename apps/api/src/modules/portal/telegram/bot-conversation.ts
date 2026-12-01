import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  BOT_CHOOSE_LANGUAGE,
  BOT_LANGUAGE_NAMES,
  BOT_SIGN_UP_TEXTS,
  branchIdSchema,
  closestStudents,
  fillBotText,
  isLanguage,
  LANGUAGES,
  MINI_APP_CLAIM_PATH,
  MINI_APP_PATH,
  schoolDateOf,
  TELEGRAM_TEXTS,
  type BotReplyMarkup,
  type BotSignUpTexts,
  type Clock,
  type InlineButton,
  type Language,
  type SchoolDate,
  type TelegramUpdate,
  type TelegramWebhookAnswer,
} from '@sodiq/shared';
import { sql, type RawBuilder } from 'kysely';
import { z } from 'zod';
import { REAL_CLOCK } from '../../../clock/clock.module.js';
import { CONFIG } from '../../../config/config.module.js';
import type { AppConfig } from '../../../config/config.js';
import {
  transactionMoment,
  Transactions,
  type Transaction,
} from '../../../database/transactions.js';
import { defineJob } from '../../../jobs/job-definition.js';
import { Jobs } from '../../../jobs/jobs.service.js';
import { branchToday } from '../../access/taught-scope.js';
import { Audit } from '../../audit/audit.service.js';
import { Accounts, prepareFirstPassword } from '../../auth/accounts.service.js';
import { claimKeyHash } from '../../auth/claim-key.js';
import { chatLanguage, TelegramLinks } from '../../auth/telegram-links.js';
import { Notifications, toEach } from '../../notifications/notifications.service.js';
import { createParentAccount, lockRelativeAccounts } from '../../people/parent-account-create.js';

/** `10`: "The bot keeps the state of each chat's conversation, which expires 30 minutes after the last answer". */
export const BOT_CHAT_VALID_MS = 30 * 60 * 1000;

/** `10`, Limits: "Each chat may make 5 name searches an hour". */
export const BOT_SEARCHES_PER_HOUR = 5;
export const BOT_SEARCH_WINDOW_MS = 60 * 60 * 1000;

/** `10`, Limits: "Each student may be claimed 3 times a day through the bot" (decision 3). */
export const BOT_CLAIMS_PER_DAY = 3;

/** `10`, step 7: "The button carries a one-time key, valid for 15 minutes". */
export const BOT_CLAIM_KEY_VALID_MS = 15 * 60 * 1000;

/**
 * Task 11.36 (plan of #424, decision 16): the audit entry of a one-time key that expired unused
 * (`10`, Audit). Enqueued with the key, to start after its expiry; the handler decides from the
 * stored moments, so a late or repeated run writes one entry, and none for a used key.
 */
export const claimKeyExpiredJob = defineJob({
  name: 'telegram.claim_key_expired',
  data: z.strictObject({ keyId: z.uuid() }),
  options: { retryLimit: 5, retryDelay: 60, retryBackoff: true },
});

export type ClaimKeyExpired = z.infer<typeof claimKeyExpiredJob.data>;

type Step = 'language' | 'phone' | 'notice' | 'branch' | 'grade' | 'name' | 'offer' | 'done';

interface ChatRow {
  step: Step;
  language: Language | null;
  phone: string | null;
  branchId: string | null;
  grade: number | null;
  candidates: string[];
  offered: string[];
  expiresAt: Date;
}

/** What one update says, read from the update; `undefined` for what the bot does not read. */
type Said =
  | { kind: 'start' }
  | { kind: 'text'; text: string }
  | { kind: 'contact'; own: boolean; phone: string }
  | { kind: 'button'; data: string; callbackId: string };

interface StudentFound {
  id: string;
  lastName: string;
  firstName: string;
  className: string;
}

/** A message the webhook answers. */
type SendMessage = Extract<TelegramWebhookAnswer, { method: 'sendMessage' }>;

/** The answer of the webhook and the callback to acknowledge after the commit, if any. */
export interface BotTurn {
  answer: TelegramWebhookAnswer;
  callbackId?: string;
  /**
   * A message that takes the phone button away, sent after the commit and before the answer:
   * the answer (the notice) carries its Confirm button, and a message holds one keyboard only,
   * so the phone keyboard would stay on the screen (the owner, 1 December 2026).
   */
  keyboardGone?: { chatId: string; text: string };
}

/** What a turn asks of the webhook beside its answer. */
interface TurnEffects {
  phoneSaved?: string;
}

const STEPS: readonly Step[] = [
  'language',
  'phone',
  'notice',
  'branch',
  'grade',
  'name',
  'offer',
  'done',
];
const stepOf = (value: string): Step => STEPS.find((step) => step === value) ?? 'language';

/** /start, also `/start@bot` and `/start <parameter>`. */
export const START = /^\/start(?:@[A-Za-z0-9_]+)?(?:\s|$)/;

/**
 * Task 11.36: the sign-up through the school's bot (`10`, Signing in: Signing up through the bot;
 * plan of #424). Each update of a chat that is not linked moves its conversation one step, from
 * the stored row (`bot_chats`) and the clock (`REAL_CLOCK`, as the links: Telegram runs in real
 * time); a chat already linked gets "Open the app" and "Change language".
 *
 * Every update takes its chat's row `for update` first, in a statement of its own, so two updates
 * of one chat run one after the other (finding 2 of the plan's review). A "Yes" then takes the
 * student's advisory lock (the count of keys), the student's row and the relative's account row,
 * in that order. Name searches and typed names are never logged or audited.
 */
@Injectable()
export class BotConversation {
  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(REAL_CLOCK) private readonly clock: Clock,
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    private readonly accounts: Accounts,
    private readonly links: TelegramLinks,
    private readonly jobs: Jobs,
    private readonly notifications: Notifications,
  ) {}

  /** The turn for one update, or `undefined` when the update is not one the bot reads. */
  async turn(update: TelegramUpdate): Promise<BotTurn | undefined> {
    const read = readUpdate(update);
    if (read === undefined) {
      return undefined;
    }
    const { chatId, said } = read;
    const callback = said.kind === 'button' ? { callbackId: said.callbackId } : {};
    const linked = await this.linkedChat(chatId);
    if (linked !== undefined) {
      const answer = await this.linkedTurn(chatId, linked, said);
      return answer === undefined ? undefined : { answer, ...callback };
    }
    // One transaction per update (review of the code, should-fix 2): it holds the branches the
    // turn may read, the chat's chosen one and a branch pressed now, so no second connection is
    // taken while the chat row is held, and a key commits with the chat's step.
    const branchIds = await this.branchesOfTurn(chatId, said);
    const effects: TurnEffects = {};
    const answer = await this.transactions.run(branchIds, (transaction) =>
      this.signUpTurn(transaction, chatId, said, branchIds, effects),
    );
    const gone =
      effects.phoneSaved === undefined
        ? {}
        : { keyboardGone: { chatId, text: effects.phoneSaved } };
    return { answer, ...callback, ...gone };
  }

  /** The chat's chosen branch and a branch pressed in this update, both visible branches only. */
  private async branchesOfTurn(chatId: string, said: Said): Promise<string[]> {
    const pressed =
      said.kind === 'button' && said.data.startsWith('b:') ? said.data.slice(2) : undefined;
    return this.transactions.run([], async (transaction) => {
      const chat = await transaction
        .selectFrom('bot_chats')
        .select('branch_id')
        .where('telegram_user_id', '=', chatId)
        .executeTakeFirst();
      const wanted = [chat?.branch_id ?? undefined, pressed].filter(
        (id): id is string => id !== undefined && branchIdSchema.safeParse(id).success,
      );
      if (wanted.length === 0) return [];
      const visible = await transaction
        .selectFrom('branches')
        .select('id')
        .where('id', 'in', wanted)
        .where('purpose', 'is', null)
        .orderBy('id')
        .execute();
      return visible.map((row) => row.id);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // A chat already linked (`10`: "/start shows "Open the app" and "Change language"").

  private async linkedChat(
    chatId: string,
  ): Promise<{ linkId: string; accountId: string; language: Language } | undefined> {
    return this.transactions.run([], async (transaction) => {
      const row = await transaction
        .selectFrom('telegram_links')
        .innerJoin('accounts', 'accounts.id', 'telegram_links.account_id')
        .select([
          'telegram_links.id',
          'telegram_links.account_id',
          'telegram_links.language',
          'accounts.language as account',
        ])
        .where('telegram_links.telegram_user_id', '=', chatId)
        .where('telegram_links.ended_at', 'is', null)
        .executeTakeFirst();
      return row === undefined
        ? undefined
        : {
            linkId: row.id,
            accountId: row.account_id,
            language: chatLanguage(row.language, row.account),
          };
    });
  }

  private async linkedTurn(
    chatId: string,
    linked: { linkId: string; accountId: string; language: Language },
    said: Said,
  ): Promise<TelegramWebhookAnswer | undefined> {
    if (said.kind === 'start') {
      return this.linkedMenu(chatId, linked.language, TELEGRAM_TEXTS[linked.language].start);
    }
    if (said.kind === 'button' && said.data === 'cl') {
      return this.message(chatId, BOT_CHOOSE_LANGUAGE, languageButtons('ll'));
    }
    if (said.kind === 'button' && said.data.startsWith('ll:')) {
      const chosen = said.data.slice(3);
      if (!isLanguage(chosen)) {
        return undefined;
      }
      await this.transactions.run([], (transaction) =>
        this.links.setLanguage(transaction, linked.linkId, chosen, { accountId: linked.accountId }),
      );
      return this.linkedMenu(chatId, chosen, BOT_SIGN_UP_TEXTS[chosen].languageChanged);
    }
    return undefined;
  }

  private linkedMenu(chatId: string, language: Language, text: string): TelegramWebhookAnswer {
    return this.message(chatId, text, {
      inline_keyboard: [
        [{ text: TELEGRAM_TEXTS[language].openPortal, web_app: { url: this.url(MINI_APP_PATH) } }],
        [{ text: BOT_SIGN_UP_TEXTS[language].changeLanguage, callback_data: 'cl' }],
      ],
    });
  }

  // ---------------------------------------------------------------------------------------------
  // The steps of a chat that is not linked.

  private async signUpTurn(
    transaction: Transaction,
    chatId: string,
    said: Said,
    branchIds: readonly string[],
    effects: TurnEffects,
  ): Promise<TelegramWebhookAnswer> {
    const now = this.clock.now();
    const chat = await this.lockChat(transaction, chatId, now);
    // `10`: the conversation expires 30 minutes after the last answer; /start begins again; an
    // update after the end of a conversation begins a new one (review of the code, should-fix 1).
    if (
      said.kind === 'start' ||
      chat === undefined ||
      chat.expiresAt.getTime() <= now.getTime() ||
      chat.step === 'done' ||
      // The chosen branch changed by another update meanwhile: not one this turn may read.
      (chat.branchId !== null && !branchIds.includes(chat.branchId))
    ) {
      await this.restart(transaction, chatId, now);
      return this.message(chatId, BOT_CHOOSE_LANGUAGE, languageButtons('l'));
    }
    const texts = BOT_SIGN_UP_TEXTS[chat.language ?? 'uz'];
    switch (chat.step) {
      case 'language':
        if (said.kind === 'button' && said.data.startsWith('l:')) {
          const chosen = said.data.slice(2);
          if (isLanguage(chosen)) {
            await this.save(transaction, chatId, now, { step: 'phone', language: chosen });
            return this.askPhone(chatId, BOT_SIGN_UP_TEXTS[chosen]);
          }
        }
        return this.message(chatId, BOT_CHOOSE_LANGUAGE, languageButtons('l'));
      case 'phone':
        if (said.kind === 'contact') {
          if (!said.own) {
            // `10`, step 2: "Only the sender's own contact is taken, not a forwarded one".
            return this.message(chatId, texts.phoneNotOwn, contactKeyboard(texts));
          }
          await this.save(transaction, chatId, now, {
            step: 'notice',
            phone: said.phone,
            phone_at: now,
          });
          effects.phoneSaved = texts.phoneSaved;
          return this.notice(chatId, texts);
        }
        return this.askPhone(chatId, texts);
      case 'notice':
        if (said.kind === 'button' && said.data === 'ok') {
          await this.save(transaction, chatId, now, { step: 'branch' });
          return this.askBranch(transaction, chatId, texts);
        }
        return this.notice(chatId, texts, said.kind === 'button');
      case 'branch':
        if (said.kind === 'button' && said.data.startsWith('b:')) {
          const branchId = said.data.slice(2);
          const branches = await this.branches(transaction);
          if (branches.some((branch) => branch.id === branchId)) {
            const grades = await this.grades(transaction, branchId);
            if (grades.length === 0) {
              return this.message(chatId, texts.noGrades, branchButtons(branches));
            }
            await this.save(transaction, chatId, now, { step: 'grade', branch_id: branchId });
            return this.message(chatId, texts.chooseGrade, gradeButtons(texts, grades));
          }
        }
        return this.askBranch(transaction, chatId, texts, said.kind === 'button');
      case 'grade':
        if (chat.branchId !== null && said.kind === 'button' && said.data.startsWith('g:')) {
          const grade = Number(said.data.slice(2));
          const grades = await this.grades(transaction, chat.branchId);
          if (grades.includes(grade)) {
            await this.save(transaction, chatId, now, { step: 'name', grade });
            return this.message(chatId, texts.askName);
          }
        }
        return this.askGrade(transaction, chatId, chat, texts, said.kind === 'button');
      case 'name':
        if (said.kind === 'text') {
          return this.search(transaction, chatId, chat, said.text, now, texts);
        }
        return this.message(chatId, texts.askName);
      case 'offer':
        return this.offerTurn(transaction, chatId, chat, said, now, texts);
    }
  }

  /** The chat's row, `for update`, in a statement of its own; `undefined` for a new chat. */
  private async lockChat(
    transaction: Transaction,
    chatId: string,
    now: Date,
  ): Promise<ChatRow | undefined> {
    // A first update writes the row, so two first updates of one chat meet on its key.
    await transaction
      .insertInto('bot_chats')
      .values({ telegram_user_id: chatId, step: 'language', expires_at: now, updated_at: now })
      .onConflict((conflict) => conflict.column('telegram_user_id').doNothing())
      .execute();
    const row = await transaction
      .selectFrom('bot_chats')
      .selectAll()
      .where('telegram_user_id', '=', chatId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (row.expires_at.getTime() === row.updated_at.getTime() && row.step === 'language') {
      // Written just now (or never answered): a new conversation.
      return undefined;
    }
    return {
      step: stepOf(row.step),
      language: row.language !== null && isLanguage(row.language) ? row.language : null,
      phone: row.phone,
      branchId: row.branch_id,
      grade: row.grade,
      candidates: row.candidates,
      offered: row.offered,
      expiresAt: row.expires_at,
    };
  }

  private async restart(transaction: Transaction, chatId: string, now: Date): Promise<ChatRow> {
    await transaction
      .updateTable('bot_chats')
      .set({
        step: 'language',
        language: null,
        phone: null,
        phone_at: null,
        branch_id: null,
        grade: null,
        candidates: [],
        offered: [],
        expires_at: new Date(now.getTime() + BOT_CHAT_VALID_MS),
        updated_at: now,
      })
      .where('telegram_user_id', '=', chatId)
      .execute();
    return {
      step: 'language',
      language: null,
      phone: null,
      branchId: null,
      grade: null,
      candidates: [],
      offered: [],
      expiresAt: new Date(now.getTime() + BOT_CHAT_VALID_MS),
    };
  }

  /** An answer taken: the step moves, and the conversation lasts 30 minutes from now. */
  private async save(
    transaction: Transaction,
    chatId: string,
    now: Date,
    values: {
      step: Step;
      language?: Language;
      phone?: string;
      phone_at?: Date;
      branch_id?: string;
      grade?: number;
      candidates?: string[];
      offered?: string[];
    },
  ): Promise<void> {
    await transaction
      .updateTable('bot_chats')
      .set({
        ...values,
        expires_at: new Date(now.getTime() + BOT_CHAT_VALID_MS),
        updated_at: now,
      })
      .where('telegram_user_id', '=', chatId)
      .execute();
  }

  private askPhone(chatId: string, texts: BotSignUpTexts): TelegramWebhookAnswer {
    return this.message(chatId, texts.askPhone, contactKeyboard(texts));
  }

  private notice(chatId: string, texts: BotSignUpTexts, stale = false): TelegramWebhookAnswer {
    return this.message(chatId, staleText(texts, stale, texts.notice), {
      inline_keyboard: [[{ text: texts.confirm, callback_data: 'ok' }]],
    });
  }

  private async askBranch(
    transaction: Transaction,
    chatId: string,
    texts: BotSignUpTexts,
    stale = false,
  ): Promise<TelegramWebhookAnswer> {
    const branches = await this.branches(transaction);
    if (branches.length === 0) {
      return this.message(chatId, texts.noBranches);
    }
    return this.message(
      chatId,
      staleText(texts, stale, texts.chooseBranch),
      branchButtons(branches),
    );
  }

  private async askGrade(
    transaction: Transaction,
    chatId: string,
    chat: ChatRow,
    texts: BotSignUpTexts,
    stale: boolean,
  ): Promise<TelegramWebhookAnswer> {
    const grades = chat.branchId === null ? [] : await this.grades(transaction, chat.branchId);
    return this.message(
      chatId,
      staleText(texts, stale, texts.chooseGrade),
      gradeButtons(texts, grades),
    );
  }

  /** `10`, step 4: the school's branches, never a hidden one (decision 15). */
  private async branches(transaction: Transaction): Promise<{ id: string; name: string }[]> {
    return transaction
      .selectFrom('branches')
      .select(['id', 'name'])
      .where('purpose', 'is', null)
      .orderBy('name')
      .orderBy('id')
      .execute();
  }

  /** `10`, step 4: "the grades with classes in that branch this year". */
  private async grades(transaction: Transaction, branchId: string): Promise<number[]> {
    const rows = await transaction
      .selectFrom('classes as c')
      .innerJoin('academic_years as y', 'y.id', 'c.academic_year_id')
      .select('c.grade')
      .distinct()
      .where('c.branch_id', '=', branchId)
      .where('y.status', '=', 'current')
      .where('c.archived_at', 'is', null)
      .orderBy('c.grade')
      .execute();
    return rows.map((row) => row.grade);
  }

  /** `10`, step 6: the active students of that branch and grade on the branch's date. */
  private async students(
    transaction: Transaction,
    branchId: string,
    grade: number,
  ): Promise<StudentFound[]> {
    {
      const today = await branchToday(transaction, branchId);
      const rows = await transaction
        .selectFrom('class_memberships as m')
        .innerJoin('classes as c', 'c.id', 'm.class_id')
        .innerJoin('academic_years as y', 'y.id', 'c.academic_year_id')
        .innerJoin('students as s', 's.id', 'm.student_id')
        .select(['s.id', 's.last_name', 's.first_name', 'c.grade', 'c.name'])
        .where('c.branch_id', '=', branchId)
        .where('y.status', '=', 'current')
        .where('c.archived_at', 'is', null)
        .where('c.grade', '=', grade)
        .where('m.valid_from', '<=', today)
        .where('m.valid_until', '>', today)
        .where(activeOn(today))
        .execute();
      return rows.map((row) => ({
        id: row.id,
        lastName: row.last_name,
        firstName: row.first_name,
        className: `${String(row.grade)} ${row.name}`,
      }));
    }
  }

  /** `10`, step 6, and Limits: 5 searches an hour; a refused one is not stored (finding 11). */
  private async search(
    transaction: Transaction,
    chatId: string,
    chat: ChatRow,
    typed: string,
    now: Date,
    texts: BotSignUpTexts,
  ): Promise<TelegramWebhookAnswer> {
    if (chat.branchId === null || chat.grade === null) {
      return this.message(chatId, BOT_CHOOSE_LANGUAGE, languageButtons('l'));
    }
    const since = new Date(now.getTime() - BOT_SEARCH_WINDOW_MS);
    const counted = await transaction
      .selectFrom('bot_name_searches')
      .select((builder) => builder.fn.countAll<string>().as('searches'))
      .where('telegram_user_id', '=', chatId)
      .where('searched_at', '>', since)
      .executeTakeFirstOrThrow();
    if (Number(counted.searches) >= BOT_SEARCHES_PER_HOUR) {
      // Not stored (finding 11 of the plan's review); still an answer, so the conversation lasts.
      await this.save(transaction, chatId, now, { step: chat.step });
      return this.message(chatId, texts.tooManySearches);
    }
    await transaction
      .insertInto('bot_name_searches')
      .values({ telegram_user_id: chatId, searched_at: now })
      .execute();
    const found = closestStudents(
      typed,
      await this.students(transaction, chat.branchId, chat.grade),
    );
    const candidates = found.ranked.map((one) => one.id);
    if (found.kind === 'none') {
      await this.save(transaction, chatId, now, { step: 'name', candidates: [], offered: [] });
      return this.message(chatId, `${texts.notFound}\n\n${texts.askName}`);
    }
    const offered = found.kind === 'one' ? [found.student] : [...found.students];
    await this.save(transaction, chatId, now, {
      step: 'offer',
      candidates,
      offered: offered.map((one) => one.id),
    });
    return this.offer(chatId, texts, offered);
  }

  private offer(
    chatId: string,
    texts: BotSignUpTexts,
    offered: readonly StudentFound[],
  ): SendMessage {
    const [only] = offered;
    if (offered.length === 1 && only !== undefined) {
      return this.message(
        chatId,
        fillBotText(texts.isThisYourChild, { name: nameOf(only), class: only.className }),
        {
          inline_keyboard: [
            [
              { text: texts.yes, callback_data: `y:${only.id}` },
              { text: texts.no, callback_data: 'n' },
            ],
          ],
        },
      );
    }
    return this.message(chatId, texts.chooseChild, {
      inline_keyboard: [
        ...offered.map((one): InlineButton[] => [
          {
            text: fillBotText(texts.childButton, { name: nameOf(one), class: one.className }),
            callback_data: `y:${one.id}`,
          },
        ]),
        [{ text: texts.noneOfThese, callback_data: 'x' }],
      ],
    });
  }

  private async offerTurn(
    transaction: Transaction,
    chatId: string,
    chat: ChatRow,
    said: Said,
    now: Date,
    texts: BotSignUpTexts,
  ): Promise<TelegramWebhookAnswer> {
    if (chat.branchId === null || chat.grade === null) {
      return this.message(chatId, BOT_CHOOSE_LANGUAGE, languageButtons('l'));
    }
    if (said.kind === 'text') {
      // A name typed again is a new search.
      return this.search(transaction, chatId, chat, said.text, now, texts);
    }
    if (said.kind === 'button' && said.data.startsWith('y:')) {
      const studentId = said.data.slice(2);
      if (chat.offered.includes(studentId)) {
        return this.yes(transaction, chatId, { ...chat, branchId: chat.branchId }, studentId, now);
      }
    }
    if (said.kind === 'button' && (said.data === 'n' || said.data === 'x')) {
      // `10`, step 6: "No" offers the next closest, or asks for the name again.
      const last = chat.offered.at(-1);
      const index = last === undefined ? -1 : chat.candidates.indexOf(last);
      const nextId = said.data === 'n' && index >= 0 ? chat.candidates[index + 1] : undefined;
      const next =
        nextId === undefined
          ? undefined
          : (await this.students(transaction, chat.branchId, chat.grade)).find(
              (one) => one.id === nextId,
            );
      if (next === undefined) {
        await this.save(transaction, chatId, now, { step: 'name', offered: [] });
        return this.message(chatId, texts.askName);
      }
      await this.save(transaction, chatId, now, { step: 'offer', offered: [next.id] });
      return this.offer(chatId, texts, [next]);
    }
    // A button of another step, or one not on the screen: the offer is shown again.
    const shown = (await this.students(transaction, chat.branchId, chat.grade)).filter((one) =>
      chat.offered.includes(one.id),
    );
    if (shown.length === 0) {
      await this.save(transaction, chatId, now, { step: 'name', offered: [] });
      return this.message(chatId, texts.askName);
    }
    const again = this.offer(chatId, texts, shown);
    return { ...again, text: `${texts.pressAgain}\n\n${again.text}` };
  }

  // ---------------------------------------------------------------------------------------------
  // "Yes" (`10`, step 7 and "Which accounts"; review correction 1 of #424 for the order).

  private async yes(
    transaction: Transaction,
    chatId: string,
    chat: ChatRow & { branchId: string },
    studentId: string,
    now: Date,
  ): Promise<TelegramWebhookAnswer> {
    const language = chat.language ?? 'uz';
    const texts = BOT_SIGN_UP_TEXTS[language];
    const outcome = await this.claimFor(
      transaction,
      chatId,
      chat.branchId,
      studentId,
      chat.phone,
      now,
    );
    await this.save(transaction, chatId, now, { step: 'done', offered: [] });
    switch (outcome.kind) {
      case 'contact_school':
        return this.message(chatId, texts.contactSchool);
      case 'too_many':
        return this.message(chatId, texts.tooManyClaims);
      case 'has_password': {
        // The usual sign-in with the login filled in (the spec change's proposal, §4.3).
        const signIn = new URL(this.url(MINI_APP_PATH));
        signIn.searchParams.set('login', outcome.login);
        return this.message(chatId, fillBotText(texts.hasPassword, { login: outcome.login }), {
          inline_keyboard: [
            [{ text: TELEGRAM_TEXTS[language].openPortal, web_app: { url: signIn.toString() } }],
          ],
        });
      }
      case 'key': {
        const address = new URL(this.url(MINI_APP_CLAIM_PATH));
        address.searchParams.set('key', outcome.key);
        address.searchParams.set('login', outcome.login);
        return this.message(chatId, fillBotText(texts.choosePassword, { login: outcome.login }), {
          inline_keyboard: [
            [{ text: texts.choosePasswordButton, web_app: { url: address.toString() } }],
          ],
        });
      }
    }
  }

  private async claimFor(
    transaction: Transaction,
    chatId: string,
    branchId: string,
    studentId: string,
    phone: string | null,
    now: Date,
  ): Promise<
    | { kind: 'contact_school' }
    | { kind: 'too_many' }
    | { kind: 'has_password'; login: string }
    | { kind: 'key'; key: string; login: string }
  > {
    // The student's row first: the lock of every "Yes" for the student (the count of its keys)
    // and of Change responsible, unlinking and the portal-access switch.
    await transaction
      .selectFrom('students')
      .select('id')
      .where('id', '=', studentId)
      .forUpdate()
      .executeTakeFirst();
    const today = await branchToday(transaction, branchId);
    const responsible = await transaction
      .selectFrom('students as s')
      .innerJoin('student_relatives as l', 'l.student_id', 's.id')
      .innerJoin('relatives as r', 'r.id', 'l.relative_id')
      .select(['r.id as relative_id', 'r.full_name', 'l.portal_access'])
      .where('s.id', '=', studentId)
      .where('l.unlinked_at', 'is', null)
      .where('l.main_contact', '=', true)
      .where('r.archived_at', 'is', null)
      .where('r.merged_into', 'is', null)
      .where(activeOn(today))
      .executeTakeFirst();
    if (responsible?.portal_access !== true) {
      return { kind: 'contact_school' };
    }
    await lockRelativeAccounts(transaction, [responsible.relative_id]);
    // Every relative has its row (0036).
    const held = await transaction
      .selectFrom('relative_accounts as ra')
      .leftJoin('accounts as a', 'a.id', 'ra.account_id')
      .select(['ra.account_id', 'a.login', 'a.must_change_password', 'a.locked_at'])
      .where('ra.relative_id', '=', responsible.relative_id)
      .executeTakeFirstOrThrow();
    if (held.account_id !== null) {
      if (held.locked_at !== null) {
        return { kind: 'contact_school' };
      }
      if (held.must_change_password === false && held.login !== null) {
        // `10`: "For an account that already has one, the bot shows the login"; not counted.
        return { kind: 'has_password', login: held.login };
      }
    }
    const day = await this.dayOf(transaction, branchId, now);
    const issued = await sql<{ keys: string }>`
      select count(*)::text as keys from bot_claim_keys k
      join branches b on b.id = k.branch_id
      where k.student_id = ${studentId}::uuid
        and (k.created_at at time zone b.time_zone)::date = ${day}::date
    `.execute(transaction);
    if (Number(issued.rows[0]?.keys ?? '0') >= BOT_CLAIMS_PER_DAY) {
      await this.tellVices(transaction, branchId, studentId, day, now);
      return { kind: 'too_many' };
    }
    let accountId = held.account_id;
    let login = held.login;
    if (accountId === null || login === null) {
      const created = await createParentAccount(this.accounts, transaction, {
        relativeId: responsible.relative_id,
        fullName: responsible.full_name,
        password: await prepareFirstPassword(),
        // An unusable password (decision 5): it is never shown and has ended when it is made.
        validForMs: 0,
        actor: null,
        branchId,
        via: 'bot',
      });
      accountId = created.id;
      login = created.login;
    }
    const key = randomBytes(32).toString('base64url');
    const saved = await transaction
      .insertInto('bot_claim_keys')
      .values({
        branch_id: branchId,
        key_hash: claimKeyHash(key),
        telegram_user_id: chatId,
        account_id: accountId,
        relative_id: responsible.relative_id,
        student_id: studentId,
        // The phone the chat shared, kept with the key for the claim's entry and link (0204).
        phone,
        created_at: now,
        expires_at: new Date(now.getTime() + BOT_CLAIM_KEY_VALID_MS),
      })
      .returning(['id', 'expires_at'])
      .executeTakeFirstOrThrow();
    await this.audit.record(transaction, {
      branchId,
      actorId: null,
      action: 'telegram.claim_key_issued',
      record: { type: 'bot_claim_key', id: saved.id },
      details: { accountId, studentId, telegramUserId: chatId },
    });
    await this.jobs.enqueue(transaction, claimKeyExpiredJob, {
      branchIds: [branchId],
      data: { keyId: saved.id },
      startAfter: saved.expires_at,
    });
    return { kind: 'key', key, login };
  }

  /** The calendar day of the branch's time zone at a moment (decision 3). */
  private async dayOf(transaction: Transaction, branchId: string, at: Date): Promise<SchoolDate> {
    const branch = await transaction
      .selectFrom('branches')
      .select('time_zone')
      .where('id', '=', branchId)
      .executeTakeFirstOrThrow();
    return schoolDateOf(at, branch.time_zone);
  }

  /**
   * `10`, Limits: "past the second, the Academic Vice Principal is told": once per student and
   * day (decision 4); the key of `bot_claim_notices` is the guard, under the student's lock.
   */
  private async tellVices(
    transaction: Transaction,
    branchId: string,
    studentId: string,
    day: SchoolDate,
    now: Date,
  ): Promise<void> {
    const written = await transaction
      .insertInto('bot_claim_notices')
      .values({ branch_id: branchId, student_id: studentId, day, told_at: now })
      .onConflict((conflict) => conflict.columns(['branch_id', 'student_id', 'day']).doNothing())
      .returning('student_id')
      .executeTakeFirst();
    if (written === undefined) {
      return;
    }
    const today = await branchToday(transaction, branchId);
    const student = await transaction
      .selectFrom('students as s')
      .innerJoin('class_memberships as m', 'm.student_id', 's.id')
      .innerJoin('classes as c', 'c.id', 'm.class_id')
      .select(['s.last_name', 's.first_name', 'c.grade', 'c.name'])
      .where('s.id', '=', studentId)
      .where('m.valid_from', '<=', today)
      .where('m.valid_until', '>', today)
      .executeTakeFirst();
    // A role in force as the database compares it (`.claude/rules/database.md`).
    const moment = await transactionMoment(transaction);
    const vices = await sql<{ account_id: string }>`
      select distinct account_id from assignments
      where role = 'academic_vice_principal' and branch_id = ${branchId}::uuid
        and valid_from <= ${moment} and (valid_until is null or valid_until > ${moment})
      order by account_id
    `.execute(transaction);
    if (student === undefined || vices.rows.length === 0) {
      return;
    }
    await this.notifications.send(transaction, {
      kind: 'portal.bot_claims_limit',
      data: {
        student: `${student.last_name} ${student.first_name}`,
        className: `${String(student.grade)} ${student.name}`,
        date: day,
      },
      branchId,
      to: toEach(
        vices.rows.map((vice) => vice.account_id),
        'academic_vice_principal',
      ),
    });
  }

  // ---------------------------------------------------------------------------------------------

  private url(path: string): string {
    return `${this.config.telegram?.webOrigin ?? ''}${path}`;
  }

  private message(chatId: string, text: string, markup?: BotReplyMarkup): SendMessage {
    return {
      method: 'sendMessage',
      chat_id: Number(chatId),
      text,
      ...(markup === undefined ? {} : { reply_markup: markup }),
    };
  }
}

/** The chat and what it said; `undefined` for an update the bot does not read. */
export function readUpdate(update: TelegramUpdate): { chatId: string; said: Said } | undefined {
  const callback = update.callback_query;
  if (callback !== undefined) {
    const chat = callback.message?.chat;
    if (chat?.type !== 'private' || chat.id !== callback.from.id || callback.data === undefined) {
      return undefined;
    }
    return {
      chatId: String(chat.id),
      said: { kind: 'button', data: callback.data, callbackId: callback.id },
    };
  }
  const message = update.message;
  if (message?.chat.type !== 'private' || message.chat.id <= 0) {
    return undefined;
  }
  const chatId = String(message.chat.id);
  if (message.contact !== undefined) {
    const forwarded =
      message.forward_origin !== undefined ||
      message.forward_from !== undefined ||
      message.forward_date !== undefined;
    const phone = phoneOf(message.contact.phone_number);
    const own =
      !forwarded &&
      // A number of fewer than 4 digits is no phone (the check of 0203).
      phone.length >= 5 &&
      message.from !== undefined &&
      message.contact.user_id !== undefined &&
      message.contact.user_id === message.from.id;
    return { chatId, said: { kind: 'contact', own, phone } };
  }
  if (message.text === undefined) {
    return undefined;
  }
  if (START.test(message.text)) {
    return { chatId, said: { kind: 'start' } };
  }
  if (message.text.startsWith('/')) {
    return undefined;
  }
  return { chatId, said: { kind: 'text', text: message.text.slice(0, 200) } };
}

/** Telegram's number in international form: digits with a leading +, at most 32 characters. */
function phoneOf(sent: string): string {
  const digits = sent.replace(/[^0-9]/g, '').slice(0, 31);
  return `+${digits}`;
}

const nameOf = (student: StudentFound): string => `${student.lastName} ${student.firstName}`;

function staleText(texts: BotSignUpTexts, stale: boolean, text: string): string {
  return stale ? `${texts.pressAgain}\n\n${text}` : text;
}

function languageButtons(prefix: 'l' | 'll'): BotReplyMarkup {
  return {
    inline_keyboard: [
      LANGUAGES.map((language) => ({
        text: BOT_LANGUAGE_NAMES[language],
        callback_data: `${prefix}:${language}`,
      })),
    ],
  };
}

function contactKeyboard(texts: BotSignUpTexts): BotReplyMarkup {
  return {
    keyboard: [[{ text: texts.sharePhone, request_contact: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  };
}

function branchButtons(branches: readonly { id: string; name: string }[]): BotReplyMarkup {
  return {
    inline_keyboard: branches.map((branch) => [
      { text: branch.name, callback_data: `b:${branch.id}` },
    ]),
  };
}

function gradeButtons(texts: BotSignUpTexts, grades: readonly number[]): BotReplyMarkup {
  const buttons = grades.map((grade) => ({
    text: fillBotText(texts.grade, { grade: String(grade) }),
    callback_data: `g:${String(grade)}`,
  }));
  const rows: InlineButton[][] = [];
  for (let index = 0; index < buttons.length; index += 3) {
    rows.push(buttons.slice(index, index + 3));
  }
  return { inline_keyboard: rows };
}

/** The student `s` active on a date (a `student_statuses` row). */
function activeOn(today: SchoolDate): RawBuilder<boolean> {
  return sql<boolean>`exists (
    select 1 from student_statuses st
    where st.student_id = s.id and st.status = 'active' and st.valid_from <= ${today}::date
      and (st.valid_until is null or st.valid_until > ${today}::date)
  )`;
}
