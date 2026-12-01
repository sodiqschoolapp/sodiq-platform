import { Module, type OnModuleInit } from '@nestjs/common';
import { JobRunner } from '../../jobs/job-runner.js';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { tellMovedJob } from '../auth/telegram-links.js';
import { nodeFetch, TELEGRAM_FETCH, TelegramBot } from './telegram/bot-api.js';
import { TelegramController } from './telegram/telegram.controller.js';
import { TellMovedSender } from './telegram/tell-moved.job.js';
import { TellLoginSender } from './telegram/tell-login.job.js';
import { BotConversation, claimKeyExpiredJob } from './telegram/bot-conversation.js';
import { ClaimKeyExpiry } from './telegram/claim-key-expired.job.js';
import { tellLoginJob } from '../people/parent-logins.service.js';
import { DigestAdmin } from './digest/digest-admin.service.js';
import { DigestController } from './digest/digest.controller.js';
import { DigestService, digestSendJob, digestTickJob } from './digest/digest.service.js';
import { type AppConfig } from '../../config/config.js';
import { CONFIG } from '../../config/config.module.js';
import { PHOTO_STORE, photoStoreOf } from '../people/photo-store.js';
import { ResultsModule } from '../results/results.module.js';
import { TimetableModule } from '../timetable/timetable.module.js';
import { PortalGradesService } from './portal-grades.service.js';
import { PortalHomeworkService } from './portal-homework.service.js';
import { PortalTimetable } from './portal-timetable.service.js';
import { PortalController } from './portal.controller.js';

/**
 * The parent portal (task 11.2, pull request #294; grades and attendance, task 11.3); the
 * Telegram bot's webhook and the notice of a moved link (task 11.4).
 */
@Module({
  // Task 11.36: the bot creates family accounts and tells the Academic Vice Principal.
  imports: [TimetableModule, ResultsModule, AuthModule, NotificationsModule],
  controllers: [PortalController, TelegramController, DigestController],
  providers: [
    PortalTimetable,
    PortalHomeworkService,
    PortalGradesService,
    TelegramBot,
    { provide: TELEGRAM_FETCH, useValue: nodeFetch },
    TellMovedSender,
    TellLoginSender,
    BotConversation,
    ClaimKeyExpiry,
    DigestService,
    DigestAdmin,
    // The plan files are read from the photos' store under `plans/` (as `plans.module.ts`).
    {
      provide: PHOTO_STORE,
      useFactory: (config: AppConfig) => photoStoreOf(config.photos),
      inject: [CONFIG],
    },
  ],
  // Task 11.7: the announcements send through the same bot.
  exports: [TelegramBot],
})
export class PortalModule implements OnModuleInit {
  constructor(
    private readonly runner: JobRunner,
    private readonly tellMoved: TellMovedSender,
    private readonly tellLogin: TellLoginSender,
    private readonly claimKeys: ClaimKeyExpiry,
    private readonly digest: DigestService,
  ) {}

  onModuleInit(): void {
    this.runner.handle(tellMovedJob, (transaction, data) => this.tellMoved.send(transaction, data));
    // Task 11.31: the new login told to each chat of a renamed account.
    this.runner.handle(tellLoginJob, (transaction, data) => this.tellLogin.send(transaction, data));
    // Task 11.36: a one-time key of the bot that expired unused is audited.
    this.runner.handle(claimKeyExpiredJob, (transaction, data) =>
      this.claimKeys.log(transaction, data),
    );
    // Task 11.5: the parents' digest.
    this.runner.handleWithoutTransaction(digestTickJob, () => this.digest.tick());
    this.runner.handleWithoutTransaction(digestSendJob, (data) => this.digest.send(data.digestId));
  }
}
