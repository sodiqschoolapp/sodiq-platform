import { Module } from '@nestjs/common';
import { CONFIG } from '../../config/config.module.js';
import type { AppConfig } from '../../config/config.js';
import { AccessModule } from '../access/access.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { TimetableModule } from '../timetable/timetable.module.js';
import { AccountAccessController } from './account-access.controller.js';
import { AccountAccess } from './account-access.service.js';
import { ResetEntries } from './reset-entries.service.js';
import { AvailabilityController } from './availability.controller.js';
import { BranchMovesController } from './branch-moves.controller.js';
import { BranchMoves } from './branch-moves.service.js';
import { StaffAvailability } from './availability.service.js';
import { HeadTeachersController } from './head-teachers.controller.js';
import { HeadTeachers } from './head-teachers.service.js';
import { PersonalDataController } from './personal-data.controller.js';
import { PersonalData } from './personal-data.service.js';
import { PHOTO_STORE, photoStoreOf } from './photo-store.js';
import { RelativeWrites } from './relative-writes.js';
import { PeopleSearchController } from './search.controller.js';
import { RelativesController } from './relatives.controller.js';
import { Relatives } from './relatives.service.js';
import { StaffAccountsController } from './staff-accounts.controller.js';
import { StaffAccounts } from './staff-accounts.service.js';
import { OwnPhotoController } from './own-photo.controller.js';
import { StaffPhotosController } from './staff-photos.controller.js';
import { StaffPhotos } from './staff-photos.service.js';
import { StaffController } from './staff.controller.js';
import { StaffSearch } from './staff-search.js';
import { Staff } from './staff.service.js';
import { StudentExports } from './student-exports.service.js';
import { ParentAccountsController } from './parent-accounts.controller.js';
import { ParentAccounts } from './parent-accounts.service.js';
import { ParentLoginsController } from './parent-logins.controller.js';
import { ParentLogins } from './parent-logins.service.js';
import { StaffImports } from './staff-imports.service.js';
import { StudentImports } from './student-imports.service.js';
import { StudentCardPageController } from './student-card-page.controller.js';
import { StudentCardPage } from './student-card-page.service.js';
import { StudentCardThrottle } from './student-card-throttle.service.js';
import { StudentCardsController } from './student-cards.controller.js';
import { StudentCards } from './student-cards.service.js';
import { StudentPhotosController } from './student-photos.controller.js';
import { StudentPhotos } from './student-photos.service.js';
import { RelativeSearch } from './relative-search.js';
import { RelativeFinder } from './relative-find.js';
import { ResponsibleChanges } from './responsible.service.js';
import { FamiliesController } from './families.controller.js';
import { Families } from './families.service.js';
import { FamilySwitchController } from './family-switch.controller.js';
import { FamilySwitch } from './family-switch.service.js';
import { StudentSearch } from './student-search.js';
import { StudentStatusesController } from './student-statuses.controller.js';
import {
  ClassTransfersController,
  GroupMovesController,
  GroupTransfersController,
  StudentHistoryController,
} from './student-moves.controller.js';
import { StudentHistories } from './student-history.service.js';
import { StudentCommentsController } from './student-comments.controller.js';
import { StudentCommentsService } from './student-comments.service.js';
import { StudentMergesController } from './student-merges.controller.js';
import { StudentMerges } from './student-merges.service.js';
import { StudentMoves } from './student-moves.service.js';
import { StudentStatuses } from './student-statuses.service.js';
import { StudentsController } from './students.controller.js';
import { Students } from './students.service.js';
import { VacanciesController } from './vacancies.controller.js';
import { Vacancies } from './vacancies.service.js';
import { UidGivingModule } from './uid-giving.module.js';

/**
 * People (docs/spec/04-people.md): staff records and their status (task
 * 2.2a), availability and vacancies (task 2.2b), staff photos (task 2.2c-2),
 * the account section of a record (task 2.3a), the Head Teacher appointments
 * (task 2.3b-1), the sign-in access of an account (task 2.3c-1), student
 * records (task 2.4a), their leaving, return and delete (task 2.4b-1), their
 * export and photos (task 2.4b-2), their close relatives (task 2.5a), the personal data report (task 2.6b), Ctrl+K over students and staff (task 3.2d), class and group transfers and the History tab (task 3.3a), the move to another branch (task 3.3c), the merge of two student records (task 3.3d).
 */
@Module({
  // Task 11.65: the card reads the student's day through the timetable view builder.
  imports: [AccessModule, AuthModule, NotificationsModule, UidGivingModule, TimetableModule],
  controllers: [
    StaffController,
    StaffAccountsController,
    AccountAccessController,
    HeadTeachersController,
    StaffPhotosController,
    OwnPhotoController,
    AvailabilityController,
    VacanciesController,
    StudentsController,
    StudentStatusesController,
    ClassTransfersController,
    GroupMovesController,
    GroupTransfersController,
    StudentHistoryController,
    StudentCommentsController,
    BranchMovesController,
    StudentMergesController,
    StudentPhotosController,
    StudentCardsController,
    StudentCardPageController,
    RelativesController,
    PersonalDataController,
    PeopleSearchController,
    ParentAccountsController,
    ParentLoginsController,
    FamiliesController,
    FamilySwitchController,
  ],
  providers: [
    ParentAccounts,
    ParentLogins,
    BranchMoves,
    StudentMerges,
    PersonalData,
    Staff,
    StaffAccounts,
    AccountAccess,
    ResetEntries,
    HeadTeachers,
    StaffPhotos,
    StaffAvailability,
    Vacancies,
    Students,
    StudentStatuses,
    StudentMoves,
    StudentHistories,
    StudentCommentsService,
    StudentExports,
    StudentImports,
    StaffImports,
    StudentPhotos,
    StudentCards,
    StudentCardPage,
    StudentCardThrottle,
    RelativeWrites,
    Relatives,
    StudentSearch,
    RelativeSearch,
    RelativeFinder,
    ResponsibleChanges,
    Families,
    FamilySwitch,
    StaffSearch,
    {
      provide: PHOTO_STORE,
      useFactory: (config: AppConfig) => photoStoreOf(config.photos),
      inject: [CONFIG],
    },
  ],
})
export class PeopleModule {}
