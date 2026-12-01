// The Telegram bot of the browser tests (task 11.4): an invented token, never a real bot's. The
// browser test signs launch data with the same token, as Telegram would (`portal.spec.ts`).

/** The token of the browser tests' bot; `apps/web/e2e/portal.spec.ts` names the same one. */
export const E2E_TELEGRAM_BOT_TOKEN = '111111111:AAinventedBrowserTestBotToken_000000';

/** Task 11.36: the webhook's secret of the browser tests; `bot-sign-up.spec.ts` names the same one. */
export const E2E_TELEGRAM_WEBHOOK_SECRET = 'invented-browser-test-webhook-secret';
