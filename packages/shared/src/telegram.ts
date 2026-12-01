import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, telegramInitDataSchema } from './auth.js';
import type { Language } from './language.js';

/**
 * Task 11.4: the texts the school's Telegram bot sends (`10`, Language: "Messages come from
 * templates in the three languages"), in the parent's language, Uzbek until chosen. They hold
 * no name, phone or other personal data.
 */
export interface TelegramTexts {
  /** The answer to /start, above the button that opens the portal. */
  start: string;
  /** The button that opens the mini app. */
  openPortal: string;
  /** To the earlier chat when the link moved to another chat (plan of #298, decision 9). */
  moved: string;
  /**
   * Task 11.31: to each chat linked to an account whose login was made again; `{login}` is the
   * new login (`edge/people-roles-accounts`: "each chat linked to the account is told the new
   * login by the bot").
   */
  loginRemade: string;
}

/** The text of a new login made again, with the login in place of `{login}`. */
export function loginRemadeText(texts: TelegramTexts, login: string): string {
  return texts.loginRemade.replace('{login}', login);
}

const uz: TelegramTexts = {
  start:
    'Assalomu alaykum! Bu Sodiq maktabining ota-onalar uchun boti. Farzandingizning dars jadvali, uy vazifalari, baholari va davomatini koʻrish uchun portalni oching. Birinchi marta maktab bergan login va parol bilan kiring.',
  openPortal: 'Portalni ochish',
  moved:
    'Maktab akkauntingiz endi boshqa Telegram akkauntiga bogʻlandi va bu chatdan portal parolsiz ochilmaydi. Agar buni siz qilmagan boʻlsangiz, maktab maʼmuriyatiga murojaat qiling.',
  loginRemade: 'Portalga kirish uchun loginingiz endi: {login}. Parolingiz oʻzgarmadi.',
};

const ru: TelegramTexts = {
  start:
    'Здравствуйте! Это бот школы Sodiq для родителей. Откройте портал, чтобы видеть расписание, домашние задания, оценки и посещаемость ребёнка. В первый раз войдите с логином и паролем, которые выдала школа.',
  openPortal: 'Открыть портал',
  moved:
    'Ваш школьный аккаунт теперь привязан к другому аккаунту Telegram, и из этого чата портал больше не откроется без пароля. Если это сделали не вы, обратитесь в администрацию школы.',
  loginRemade: 'Ваш логин для входа в портал теперь: {login}. Пароль не изменился.',
};

const en: TelegramTexts = {
  start:
    "Hello! This is Sodiq School's bot for parents. Open the portal to see your child's timetable, homework, grades and attendance. The first time, sign in with the login and password the school gave you.",
  openPortal: 'Open the portal',
  moved:
    'Your school account is now linked to another Telegram account, and the portal no longer opens from this chat without the password. If this was not you, contact the school office.',
  loginRemade: 'Your login for the portal is now: {login}. Your password has not changed.',
};

export const TELEGRAM_TEXTS: Readonly<Record<Language, TelegramTexts>> = { uz, ru, en };

/** The page of the web app that the bot's button and menu open (plan of #298). */
export const MINI_APP_PATH = '/portal/telegram';

/**
 * Task 11.4: the part of a Telegram update (Bot API, `Update`) that the webhook reads. Telegram
 * sends many more fields, and new ones over time; they are let through and not read. Task 11.36
 * adds a shared contact, the marks of a forwarded message and the press of an inline button
 * (`callback_query`).
 */
export const telegramUpdateSchema = z.object({
  update_id: z.number().int(),
  message: z
    .object({
      chat: z.object({ id: z.number().int(), type: z.string().max(32) }),
      from: z
        .object({
          id: z.number().int(),
          language_code: z.string().max(35).optional(),
        })
        .optional(),
      text: z.string().max(4096).optional(),
      /** Telegram's contact; `user_id` only when the contact is a Telegram user. */
      contact: z
        .object({
          phone_number: z.string().max(64),
          user_id: z.number().int().optional(),
        })
        .optional(),
      /** Present on a forwarded message (Bot API 7: `forward_origin`; before: `forward_from`). */
      forward_origin: z.unknown().optional(),
      forward_from: z.unknown().optional(),
      forward_date: z.unknown().optional(),
    })
    .optional(),
  callback_query: z
    .object({
      id: z.string().max(128),
      from: z.object({ id: z.number().int(), language_code: z.string().max(35).optional() }),
      message: z
        .object({ chat: z.object({ id: z.number().int(), type: z.string().max(32) }) })
        .optional(),
      data: z.string().max(64).optional(),
    })
    .optional(),
});

export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;

/**
 * What the webhook takes before its secret is checked: any JSON object. The update is read with
 * `telegramUpdateSchema` only once the secret matched, so a caller without it learns nothing of
 * what the webhook reads.
 */
export const telegramWebhookBodySchema = z.record(z.string(), z.unknown());

/** A button under a message: one that sends data back to the bot, or one that opens the app. */
export const inlineButtonSchema = z.union([
  z.strictObject({ text: z.string(), callback_data: z.string().min(1).max(64) }),
  z.strictObject({ text: z.string(), web_app: z.strictObject({ url: z.string() }) }),
]);

export type InlineButton = z.infer<typeof inlineButtonSchema>;

/** The markup of a bot message (task 11.36): inline buttons, the contact button, or none. */
export const botReplyMarkupSchema = z.union([
  z.strictObject({ inline_keyboard: z.array(z.array(inlineButtonSchema)) }),
  z.strictObject({
    keyboard: z.array(
      z.array(z.strictObject({ text: z.string(), request_contact: z.literal(true) })),
    ),
    resize_keyboard: z.literal(true),
    one_time_keyboard: z.literal(true),
  }),
  z.strictObject({ remove_keyboard: z.literal(true) }),
]);

export type BotReplyMarkup = z.infer<typeof botReplyMarkupSchema>;

/**
 * What the webhook answers: nothing, or one Bot API call in the body of the reply, which
 * Telegram makes for the bot ("Making requests when getting updates").
 */
export const telegramWebhookAnswerSchema = z.union([
  z.strictObject({}),
  z.strictObject({
    method: z.literal('sendMessage'),
    chat_id: z.number().int(),
    text: z.string(),
    reply_markup: botReplyMarkupSchema.optional(),
  }),
]);

export type TelegramWebhookAnswer = z.infer<typeof telegramWebhookAnswerSchema>;

/**
 * Task 11.36: the bot's sign-up page in the mini app (`10`, Signing up through the bot, step 7);
 * the button adds `key` and `login` to it.
 */
export const MINI_APP_CLAIM_PATH = '/portal/telegram/claim';

/** The one-time key of the bot: 32 random bytes in base64url, 43 characters. */
export const BOT_CLAIM_KEY = /^[A-Za-z0-9_-]{43}$/;

/** The public claim of a family account from the mini app (`02`, build order). */
export const telegramClaimSchema = z.strictObject({
  telegramInitData: telegramInitDataSchema,
  key: z.string().regex(BOT_CLAIM_KEY),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

export type TelegramClaim = z.infer<typeof telegramClaimSchema>;

/** What the claim page reads from its address. */
export const telegramClaimSearchSchema = z.object({
  key: z.string().regex(BOT_CLAIM_KEY).optional().catch(undefined),
  login: z.string().max(64).optional().catch(undefined),
});

/**
 * Task 11.36: the texts of the bot's sign-up (`10`, Signing up through the bot), in the chat's
 * language; `{…}` are filled by `fillBotText`. No first password is ever in them.
 */
export interface BotSignUpTexts {
  /** The language step's buttons are the names of the languages (`BOT_LANGUAGE_NAMES`). */
  askPhone: string;
  sharePhone: string;
  phoneNotOwn: string;
  /** The notice of step 3, as `10` writes it in Uzbek. */
  notice: string;
  confirm: string;
  chooseBranch: string;
  noBranches: string;
  chooseGrade: string;
  /** `{grade}`. */
  grade: string;
  noGrades: string;
  askName: string;
  /** `{name}` and `{class}`. */
  isThisYourChild: string;
  yes: string;
  no: string;
  chooseChild: string;
  /** `{name}` and `{class}`, one button. */
  childButton: string;
  noneOfThese: string;
  notFound: string;
  tooManySearches: string;
  contactSchool: string;
  tooManyClaims: string;
  /** `{login}`. */
  hasPassword: string;
  /** `{login}`. */
  choosePassword: string;
  choosePasswordButton: string;
  changeLanguage: string;
  languageChanged: string;
  /** A button of a step that is over: the step is asked again. */
  pressAgain: string;
}

/** The names of the languages on the buttons of the language step, each in its own language. */
export const BOT_LANGUAGE_NAMES: Readonly<Record<Language, string>> = {
  uz: "O'zbekcha",
  ru: 'Русский',
  en: 'English',
};

/** The question of the language step, in the three languages at once. */
export const BOT_CHOOSE_LANGUAGE = 'Tilni tanlang / Выберите язык / Choose a language';

const signUpUz: BotSignUpTexts = {
  askPhone:
    'Telefon raqamingizni ulashing: pastdagi «Raqamni ulashish» tugmasini bosing. Raqam faqat yozuv uchun saqlanadi.',
  sharePhone: 'Raqamni ulashish',
  phoneNotOwn: 'Faqat oʻz raqamingizni tugma orqali ulashing.',
  notice:
    "Farzandlaringiz bir nechta filialda o'qisa, xohlagan bir farzandingizning filial, sinf va ism familiyasi bilan qidiring. Bittasini ulashingiz bilan boshqalari ham sizga ko'rinadi.",
  confirm: 'Tasdiqlash',
  chooseBranch: 'Filialni tanlang:',
  noBranches: 'Hozircha filial yoʻq. Maktabga murojaat qiling.',
  chooseGrade: 'Sinfni tanlang:',
  grade: '{grade}-sinf',
  noGrades:
    'Bu filialda bu yil sinflar yoʻq. Boshqa filialni tanlang yoki maktabga murojaat qiling.',
  askName: 'Familiya va ism:',
  isThisYourChild: 'Bu sizning farzandingizmi? {name}, {class}',
  yes: 'Ha',
  no: 'Yoʻq',
  chooseChild: 'Farzandingizni tanlang:',
  childButton: '{name}, {class}',
  noneOfThese: 'Hech biri emas',
  notFound: 'Oʻquvchi topilmadi. Yozilishini tekshiring.',
  tooManySearches:
    'Bir soatda qidiruvlar soni tugadi. Keyinroq urinib koʻring yoki maktabga murojaat qiling.',
  contactSchool: 'Bu farzandni bot orqali ulab boʻlmaydi. Maktabga murojaat qiling.',
  tooManyClaims: 'Bugun bu farzand uchun urinishlar soni tugadi. Maktabga murojaat qiling.',
  hasPassword:
    'Bu oilaning akkaunti allaqachon bor. Login: {login}. Parolni uni ulagan oila aʼzosidan soʻrang yoki maktabdan parolni tiklashni soʻrang.',
  choosePassword:
    'Login: {login}. Parol tanlash uchun tugmani bosing. Tugma 15 daqiqa ishlaydi va faqat siz uchun.',
  choosePasswordButton: 'Parol tanlash',
  changeLanguage: 'Tilni oʻzgartirish',
  languageChanged: 'Til oʻzgartirildi.',
  pressAgain: 'Bu tugma eskirgan. Iltimos, quyidagidan tanlang.',
};

const signUpRu: BotSignUpTexts = {
  askPhone:
    'Поделитесь номером телефона: нажмите кнопку «Поделиться номером» внизу. Номер сохраняется только для записи.',
  sharePhone: 'Поделиться номером',
  phoneNotOwn: 'Поделитесь только своим номером через кнопку.',
  notice:
    'Если ваши дети учатся в нескольких филиалах, ищите по филиалу, классу, фамилии и имени любого одного ребёнка. Как только вы подключите одного, остальные тоже станут вам видны.',
  confirm: 'Подтвердить',
  chooseBranch: 'Выберите филиал:',
  noBranches: 'Пока нет филиалов. Обратитесь в школу.',
  chooseGrade: 'Выберите класс:',
  grade: '{grade} класс',
  noGrades:
    'В этом филиале в этом году нет классов. Выберите другой филиал или обратитесь в школу.',
  askName: 'Фамилия и имя:',
  isThisYourChild: 'Это ваш ребёнок? {name}, {class}',
  yes: 'Да',
  no: 'Нет',
  chooseChild: 'Выберите вашего ребёнка:',
  childButton: '{name}, {class}',
  noneOfThese: 'Никто из них',
  notFound: 'Ученик не найден. Проверьте написание.',
  tooManySearches: 'Поиски на этот час закончились. Попробуйте позже или обратитесь в школу.',
  contactSchool: 'Этого ребёнка нельзя подключить через бота. Обратитесь в школу.',
  tooManyClaims: 'На сегодня попытки для этого ребёнка закончились. Обратитесь в школу.',
  hasPassword:
    'У этой семьи уже есть аккаунт. Логин: {login}. Спросите пароль у члена семьи, который его подключил, или попросите школу сбросить пароль.',
  choosePassword:
    'Логин: {login}. Нажмите кнопку, чтобы выбрать пароль. Кнопка действует 15 минут и только для вас.',
  choosePasswordButton: 'Выбрать пароль',
  changeLanguage: 'Сменить язык',
  languageChanged: 'Язык изменён.',
  pressAgain: 'Эта кнопка устарела. Пожалуйста, выберите из следующего.',
};

const signUpEn: BotSignUpTexts = {
  askPhone:
    'Share your phone number: press the "Share my number" button below. The number is kept as a record only.',
  sharePhone: 'Share my number',
  phoneNotOwn: 'Share only your own number, with the button.',
  notice:
    'If your children study in several branches, search with the branch, class and name of any one of them. Once you connect one, you will see the others too.',
  confirm: 'Confirm',
  chooseBranch: 'Choose the branch:',
  noBranches: 'There are no branches yet. Contact the school.',
  chooseGrade: 'Choose the grade:',
  grade: 'Grade {grade}',
  noGrades: 'This branch has no classes this year. Choose another branch or contact the school.',
  askName: 'Surname and first name:',
  isThisYourChild: 'Is this your child? {name}, {class}',
  yes: 'Yes',
  no: 'No',
  chooseChild: 'Choose your child:',
  childButton: '{name}, {class}',
  noneOfThese: 'None of these',
  notFound: 'No student found. Check the spelling.',
  tooManySearches:
    'You have used the searches of this hour. Try again later or contact the school.',
  contactSchool: 'This child cannot be connected through the bot. Contact the school.',
  tooManyClaims: 'The attempts for this child are used up for today. Contact the school.',
  hasPassword:
    'This family already has an account. Login: {login}. Ask the family member who connected it for the password, or ask the school for a reset.',
  choosePassword:
    'Login: {login}. Press the button to choose your password. The button works for 15 minutes and only for you.',
  choosePasswordButton: 'Choose a password',
  changeLanguage: 'Change language',
  languageChanged: 'The language is changed.',
  pressAgain: 'That button is out of date. Please choose from the following.',
};

export const BOT_SIGN_UP_TEXTS: Readonly<Record<Language, BotSignUpTexts>> = {
  uz: signUpUz,
  ru: signUpRu,
  en: signUpEn,
};

/** A bot text with its `{name}` places filled. */
export function fillBotText(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}
