import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  bellScheduleAnswerSchema,
  bellScheduleQuerySchema,
  bellScheduleSaveSchema,
  type BellScheduleAnswer,
  type BellScheduleQuery,
  type BellScheduleSave,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { Returns, ValidBody, ValidQuery } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { BellSchedules } from './bell-schedules.service.js';
import { branchOf } from './branches.controller.js';

/**
 * The bell schedule of the branch of the request (docs/spec/03-school-setup.md,
 * Bell schedule; task 11.41), in the area `bell_schedules`: read by the readers
 * of day templates, a version saved by the Super Admin and the Academic Vice
 * Principal (approved by the owner with the spec change of 2 December 2026).
 */
@Controller('setup')
export class BellSchedulesController {
  constructor(private readonly bells: BellSchedules) {}

  @Get('bell-schedule')
  @Requires('bell_schedules', 'view')
  @Returns(bellScheduleAnswerSchema)
  read(
    @CurrentAccess() access: Access,
    @ValidQuery(bellScheduleQuerySchema) query: BellScheduleQuery,
  ): Promise<BellScheduleAnswer> {
    return this.bells.read(access, branchOf(access), query);
  }

  @Post('bell-schedule/versions')
  @HttpCode(200)
  @Requires('bell_schedules', 'create')
  @Returns(bellScheduleAnswerSchema)
  save(
    @CurrentAccess() access: Access,
    @ValidBody(bellScheduleSaveSchema) body: BellScheduleSave,
    @RequestId() requestId: string,
  ): Promise<BellScheduleAnswer> {
    return this.bells.save(access, branchOf(access), body, requestId);
  }
}
