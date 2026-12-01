import { createHmac } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { en } from '../src/i18n/locales/en';
import { languageChooser } from './steps';

// Task 11.36, pull request #424 (`10`, Signing in: Signing up through the bot): a mother finds
// her son through the school's bot and chooses her password in the mini app. The bot is talked
// to through its webhook, as Telegram would, with the invented secret and token of the browser
// tests' API (`apps/api/src/testing/e2e/telegram.ts`); the seed gives the branch "Bot sign-up
// browser test branch" one student of "7 Seeded", Salohiddinov Muhammad, whose mother has no
// account yet.
const E2E_TELEGRAM_BOT_TOKEN = '111111111:AAinventedBrowserTestBotToken_000000';
const E2E_TELEGRAM_WEBHOOK_SECRET = 'invented-browser-test-webhook-secret';
const CHAT = 7_300_001;

interface BotAnswer {
  text?: string;
  reply_markup?: {
    inline_keyboard?: { text: string; callback_data?: string; web_app?: { url: string } }[][];
  };
}

let update = 1;

async function send(request: APIRequestContext, body: object): Promise<BotAnswer> {
  update += 1;
  const response = await request.post('/api/telegram/webhook', {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': E2E_TELEGRAM_WEBHOOK_SECRET },
    data: { update_id: update, ...body },
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as BotAnswer;
}

const from = { id: CHAT, is_bot: false, first_name: 'Zarina' };
const chat = { id: CHAT, type: 'private' };

const say = (request: APIRequestContext, text: string) =>
  send(request, { message: { message_id: update, date: 1, chat, from, text } });

const press = (request: APIRequestContext, data: string) =>
  send(request, {
    callback_query: {
      id: `cb-${String(update)}`,
      from,
      message: { message_id: 1, date: 1, chat },
      data,
    },
  });

const buttonNamed = (answer: BotAnswer, text: string) =>
  (answer.reply_markup?.inline_keyboard ?? []).flat().find((button) => button.text === text);

function launchHash(): string {
  const fields: [string, string][] = [
    ['auth_date', String(Math.floor(Date.now() / 1000))],
    ['query_id', 'AAHinventedBotSignUp'],
    ['user', JSON.stringify({ id: CHAT, first_name: 'Zarina' })],
  ];
  const checkString = [...fields]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(E2E_TELEGRAM_BOT_TOKEN).digest();
  const params = new URLSearchParams(fields);
  params.set('hash', createHmac('sha256', secret).update(checkString).digest('hex'));
  return `#tgWebAppData=${encodeURIComponent(params.toString())}&tgWebAppVersion=8.0`;
}

test('a mother finds her son through the bot and chooses her password in the mini app', async ({
  page,
  request,
}) => {
  await say(request, '/start');
  await press(request, 'l:en');
  await send(request, {
    message: {
      message_id: update,
      date: 1,
      chat,
      from,
      contact: { phone_number: '998901110022', first_name: 'Zarina', user_id: CHAT },
    },
  });
  const branches = await press(request, 'ok');
  const branch = buttonNamed(branches, 'Bot sign-up browser test branch');
  expect(branch?.callback_data).toMatch(/^b:/);
  await press(request, branch?.callback_data ?? '');
  await press(request, 'g:7');
  // The name written together and longer than the record still finds him.
  const offer = await say(request, 'Salohiddinov MuhammadFotih');
  expect(offer.text).toBe('Is this your child? Salohiddinov Muhammad, 7 Seeded');
  const yes = buttonNamed(offer, 'Yes');
  const answer = await press(request, yes?.callback_data ?? '');
  const button = buttonNamed(answer, 'Choose a password');
  const address = new URL(button?.web_app?.url ?? 'http://invalid');
  const login = address.searchParams.get('login') ?? '';
  expect(login).not.toBe('');

  await page.goto(`${address.pathname}${address.search}${launchHash()}`);
  await languageChooser(page).selectOption('en');
  await expect(page.getByRole('heading', { name: en.portal.claim.title })).toBeVisible();
  await expect(page.getByLabel(en.signIn.login, { exact: true })).toHaveValue(login);
  await page.getByLabel(en.password.new, { exact: true }).fill('chosen-in-the-bot-1');
  await page.getByLabel(en.password.repeat, { exact: true }).fill('chosen-in-the-bot-1');
  await page.getByRole('button', { name: en.portal.claim.submit }).click();
  await expect(page).toHaveURL(/\/portal\/[0-9a-f-]+\/today$/);

  // The same button again is refused: the key works once.
  await page.context().clearCookies();
  await page.goto(`${address.pathname}${address.search}${launchHash()}`);
  await languageChooser(page).selectOption('en');
  await page.getByLabel(en.password.new, { exact: true }).fill('another-password-2');
  await page.getByLabel(en.password.repeat, { exact: true }).fill('another-password-2');
  await page.getByRole('button', { name: en.portal.claim.submit }).click();
  await expect(page.getByText(en.errors.claim_key_invalid)).toBeVisible();
});
