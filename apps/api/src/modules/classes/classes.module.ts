import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UidGivingModule } from '../people/uid-giving.module.js';
import { ClassMembers } from './class-members.service.js';
import { ClassTutors } from './class-tutors.service.js';
import { ClassesController } from './classes.controller.js';
import { Classes } from './classes.service.js';
import { GroupMembers } from './group-members.service.js';
import { GroupsController } from './groups.controller.js';
import { Groups } from './groups.service.js';
import { RecordSearch } from './record-search.js';
import { ClassesSearchController } from './search.controller.js';
import { TutorContactsController } from './tutor-contacts.controller.js';
import { TutorContactsReader } from './tutor-contacts.service.js';

/**
 * Classes and their Tutors (docs/spec/05-classes-groups-subjects.md; task
 * 3.1a), their members (task 3.1b), groups and splits (task 3.2a) and their
 * members (task 3.2b), Ctrl+K over classes and groups (task 3.2d), and the
 * Tutor and their phone for the teachers of a class (task 11.47).
 */
@Module({
  imports: [NotificationsModule, UidGivingModule],
  controllers: [
    TutorContactsController,
    ClassesController,
    GroupsController,
    ClassesSearchController,
  ],
  providers: [
    Classes,
    ClassTutors,
    ClassMembers,
    Groups,
    GroupMembers,
    RecordSearch,
    TutorContactsReader,
  ],
})
export class ClassesModule {}
