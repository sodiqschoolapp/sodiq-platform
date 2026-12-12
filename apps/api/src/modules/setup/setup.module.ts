import { NotificationsModule } from '../notifications/notifications.module.js';
import { Module } from '@nestjs/common';
import { TimetableModule } from '../timetable/timetable.module.js';
import { AcademicYearsController } from './academic-years.controller.js';
import { AcademicYears } from './academic-years.service.js';
import { BranchesController } from './branches.controller.js';
import { Branches } from './branches.service.js';
import { BuildingsController } from './buildings.controller.js';
import { CalendarController } from './calendar.controller.js';
import { Calendar } from './calendar.service.js';
import { DemoClockController } from './demo-clock.controller.js';
import { DemoClockService } from './demo-clock.service.js';
import { DayTemplatesController } from './day-templates.controller.js';
import { BellSchedulesController } from './bell-schedules.controller.js';
import { BellSchedules } from './bell-schedules.service.js';
import { TransferDatesController } from './transfer-dates.controller.js';
import { TransferDates } from './transfer-dates.service.js';
import { DayTemplates } from './day-templates.service.js';
import { Buildings } from './buildings.service.js';
import { DivisionsController } from './divisions.controller.js';
import { Divisions } from './divisions.service.js';
import { PlaceForcedDeletesController } from './place-forced-deletes.controller.js';
import { PlaceForcedDeletes } from './place-forced-deletes.service.js';
import { RoomsController } from './rooms.controller.js';
import { SettingsController } from './settings.controller.js';
import { Settings } from './settings.service.js';
import { TravelTimesController } from './travel-times.controller.js';
import { TravelTimes } from './travel-times.service.js';
import { Rooms } from './rooms.service.js';
import { SubjectsController } from './subjects.controller.js';
import { Subjects } from './subjects.service.js';
import { PastMarksController } from './past-marks.controller.js';
import { PastMarks } from './past-marks.service.js';
import { SubjectImports } from './subject-imports.service.js';
import { AccessModule } from '../access/access.module.js';
import { QuarterLessons } from './quarter-lessons.js';
import { TemplateLessons } from './template-lessons.js';
import { PlansModule } from '../plans/plans.module.js';

/**
 * School setup (docs/spec/03-school-setup.md): the branch record, buildings,
 * floors and rooms (task 1.1); divisions and departments (task 1.2); academic
 * years, quarters and the go-live date (task 1.3); slot types and day
 * templates (task 1.5); the calendar (task 1.4); the settings, travel time
 * and the setup checklist (task 1.6); subjects and their weights (task 2.1);
 * the forced delete of a building, floor or room (task 5.8c); the demo time of the test
 * environment (task 10.5); the import of past marks from before go-live (task 11.26).
 */
import { SubscriptionsController } from './subscriptions.controller.js';
import { Subscriptions } from './subscriptions.service.js';

@Module({
  imports: [AccessModule, TimetableModule, PlansModule, NotificationsModule],
  controllers: [
    BranchesController,
    BuildingsController,
    RoomsController,
    PlaceForcedDeletesController,
    DivisionsController,
    AcademicYearsController,
    DayTemplatesController,
    BellSchedulesController,
    TransferDatesController,
    CalendarController,
    SettingsController,
    DemoClockController,
    TravelTimesController,
    SubjectsController,
    PastMarksController,
    SubscriptionsController,
  ],
  providers: [
    Branches,
    Buildings,
    Rooms,
    PlaceForcedDeletes,
    Divisions,
    AcademicYears,
    QuarterLessons,
    DayTemplates,
    BellSchedules,
    TransferDates,
    TemplateLessons,
    Calendar,
    Settings,
    DemoClockService,
    TravelTimes,
    Subjects,
    SubjectImports,
    PastMarks,
    Subscriptions,
  ],
})
export class SetupModule {}
