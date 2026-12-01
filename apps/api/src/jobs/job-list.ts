import { passwordResetMailJob } from '../modules/auth/password-reset-mail.job.js';
import { tellMovedJob } from '../modules/auth/telegram-links.js';
import { tellLoginJob } from '../modules/people/parent-logins.service.js';
import { branchExportJob } from '../modules/journal/journal-exports.service.js';
import { claimKeyExpiredJob } from '../modules/portal/telegram/bot-conversation.js';
import { DIGEST_JOBS } from '../modules/portal/digest/digest.service.js';
import { ANNOUNCEMENT_JOBS } from '../modules/announcements/announcement-jobs.js';
import { deliverNotificationsJob } from '../modules/notifications/deliver.job.js';
import { DAILY_JOBS } from '../modules/results/daily/daily-jobs.js';
import { prepareTotalsJob } from '../modules/results/prepared/prepare.job.js';
import { countsJob } from '../monitoring/counts.job.js';
import type { JobDefinition } from './job-definition.js';

/**
 * Every kind of job of the application. The API and the worker create a queue
 * for each at start; a job can only be enqueued for a definition listed here,
 * and the worker refuses to start while one has no handler.
 */
export const JOB_DEFINITIONS: readonly JobDefinition<unknown>[] = [
  deliverNotificationsJob,
  passwordResetMailJob,
  branchExportJob,
  // Task 9.2c: the schedule's tick and the daily work of each branch.
  ...DAILY_JOBS,
  // Task 10.2a: the counts per branch for the alerts, every minute.
  countsJob,
  // Task 9.3b-1: the prepared report totals, every minute.
  prepareTotalsJob,
  // Task 11.4: the notice to the earlier chat of a Telegram link that moved.
  tellMovedJob,
  // Task 11.31: the new login told to each chat of a renamed Parent account.
  tellLoginJob,
  // Task 11.36: the audit entry of a one-time key of the bot that expired unused.
  claimKeyExpiredJob,
  // Task 11.5: the parents' digest, its tick every minute and its send.
  ...DIGEST_JOBS,
  ...ANNOUNCEMENT_JOBS,
];
