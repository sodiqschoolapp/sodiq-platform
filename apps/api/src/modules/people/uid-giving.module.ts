import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UidGiving } from './uid-giving.js';
import { UidSetsController } from './uid-sets.controller.js';

/**
 * The UIDs given by the system and the table of the sets (task 11.10): a module of its own, so
 * that the people and the classes modules both give UIDs in their saves.
 */
@Module({
  imports: [NotificationsModule],
  controllers: [UidSetsController],
  providers: [UidGiving],
  exports: [UidGiving],
})
export class UidGivingModule {}
