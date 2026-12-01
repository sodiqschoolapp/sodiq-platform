import { rm } from 'node:fs/promises';
import { rebuildE2eDatabase } from './database.js';
import { E2E_MAIL_OUTBOX } from './mail.js';
import { E2E_TELEGRAM_BOT_TOKEN, E2E_TELEGRAM_WEBHOOK_SECRET } from './telegram.js';

// The API of the browser tests: Playwright starts it (apps/web/playwright.config.ts).
// It is the API as it runs (src/main.ts), on a port of its own and on the
// database `sodiq_e2e`, which is built again first. The jobs worker
// (src/worker.ts) runs in the same process, so a notification sent during a
// test is delivered and arrives live (task 0.9).
const { appUrl } = await rebuildE2eDatabase();
// Variables that are set win over the `.env` that main.ts loads.
process.env.DATABASE_URL = appUrl;
process.env.PORT = process.env.E2E_API_PORT ?? '3001';
// Photos in memory (task 2.2c-2, decision 9): the browser tests never reach R2.
process.env.PHOTOS_IN_MEMORY = '1';
// The mail of a reset is written to a fresh outbox, and its link names the web
// server of the tests (task 2.3c-2, decisions 14 and 15 of pull request #66).
await rm(E2E_MAIL_OUTBOX, { recursive: true, force: true });
process.env.MAIL_OUTBOX_DIR = E2E_MAIL_OUTBOX;
process.env.WEB_ORIGIN = process.env.E2E_WEB_ORIGIN ?? 'http://localhost:5174';
// No prepared totals every minute (task 9.3b-1): in this one process they took the API's
// connections for up to 20 s a minute on CI's small runners, and the browser tests stalled
// (30 October 2026). The reads calculate the totals from source instead.
// No daily tick every 15 minutes either (task 9.2c): on a fresh database every branch's hours
// have come by day, so the first tick sends the whole day's work of each of the seed's branches
// (the nightly check of every result among them) into this same process, and the page walk of
// pages.spec.ts stalled right after 09:30, 11:30 and 12:00 on 4 November 2026. No browser test
// waits for a daily job; a tick that a change enqueues itself still runs.
process.env.JOBS_UNSCHEDULED = 'results.prepare_totals,schedule.tick';
// The demo clock (task 10.5): with no jump it shows real time, so the other specs see no change;
// demo-clock.spec.ts, which runs last, jumps. An environment the clock may run in (correction 3
// of the plan review), whatever the shell says.
process.env.DEMO_CLOCK = '1';
process.env.SENTRY_ENVIRONMENT = 'test';
// Task 11.4: an invented bot token, so that portal.spec.ts can sign launch data as Telegram does.
process.env.TELEGRAM_BOT_TOKEN = E2E_TELEGRAM_BOT_TOKEN;
// Task 11.36: the webhook's secret, so that bot-sign-up.spec.ts can talk to the bot as Telegram.
process.env.TELEGRAM_WEBHOOK_SECRET = E2E_TELEGRAM_WEBHOOK_SECRET;
// Task 11.12: the scripted model of the assistant, which never leaves the server (the browser
// tests have no Google key, and no session sees one).
process.env.ASSISTANT_SCRIPTED_MODEL = '1';
// Task 11.16: the scripted model waits before its answer, so the browser test sees the question,
// the empty box and "Reading: …" while it works, a second question refused, and a page left.
process.env.ASSISTANT_SCRIPTED_DELAY_MS = '4000';
await import('../../main.js');
await import('../../worker.js');
