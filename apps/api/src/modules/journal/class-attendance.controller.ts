import { Controller, Get } from '@nestjs/common';
import {
  classAttendanceQuerySchema,
  classAttendanceSchema,
  type ClassAttendance,
  type ClassAttendanceQuery,
} from '@sodiq/shared';
import { Returns, ValidQuery } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { ClassAttendanceService } from './class-attendance.service.js';

/**
 * The Class attendance page (task 11.50): a class's day, read only. The route decides the classes
 * for every request: every class of the branch for the Super Admin, the Principal, the Academic
 * Vice Principal and the Head Tutor; the classes of a Tutor's or Class teacher's rows in force
 * otherwise, 403 `class_attendance_scope`; an unknown or another branch's class 404 first. A reason
 * is written through the reason route of `absence_reasons`, never here. A read writes no audit entry.
 */
@Controller('journal')
export class ClassAttendanceController {
  constructor(private readonly attendance: ClassAttendanceService) {}

  @Get('class-attendance')
  @Requires('class_attendance', 'view')
  @Returns(classAttendanceSchema)
  read(
    @CurrentAccess() access: Access,
    @ValidQuery(classAttendanceQuerySchema) query: ClassAttendanceQuery,
  ): Promise<ClassAttendance> {
    return this.attendance.read(access, query);
  }
}
