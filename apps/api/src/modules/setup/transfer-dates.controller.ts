import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  transferDateCreateSchema,
  transferDateListSchema,
  transferDateParamsSchema,
  transferDateQuerySchema,
  transferDateRemoveSchema,
  transferDateSchema,
  type TransferDate,
  type TransferDateCreate,
  type TransferDateList,
  type TransferDateParams,
  type TransferDateQuery,
  type TransferDateRemove,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { Returns, ValidBody, ValidParams, ValidQuery } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { branchOf } from './branches.controller.js';
import { TransferDates } from './transfer-dates.service.js';

/**
 * The transfer dates of the branch of the request (docs/spec/03-school-setup.md, Transfer dates;
 * task 11.62, pull request #477): read by `transfer_dates` `view` (the Super Admin, the Academic
 * Vice Principal and the Head Tutor), added and removed by `transfer_dates` `edit` (the first
 * two); approved by the owner in chat on 12 December 2026 (build plan 11.62, point 2).
 */
@Controller('setup/transfer-dates')
export class TransferDatesController {
  constructor(private readonly dates: TransferDates) {}

  @Get()
  @Requires('transfer_dates', 'view')
  @Returns(transferDateListSchema)
  list(
    @CurrentAccess() access: Access,
    @ValidQuery(transferDateQuerySchema) query: TransferDateQuery,
  ): Promise<TransferDateList> {
    return this.dates.list(access, branchOf(access), query.academicYearId);
  }

  @Post()
  @Requires('transfer_dates', 'edit')
  @Returns(transferDateSchema)
  add(
    @CurrentAccess() access: Access,
    @ValidBody(transferDateCreateSchema) input: TransferDateCreate,
    @RequestId() requestId: string,
  ): Promise<TransferDate> {
    return this.dates.add(access, branchOf(access), input, requestId);
  }

  @Post(':id/remove')
  @HttpCode(200)
  @Requires('transfer_dates', 'edit')
  @Returns(transferDateListSchema)
  remove(
    @CurrentAccess() access: Access,
    @ValidParams(transferDateParamsSchema) params: TransferDateParams,
    @ValidBody(transferDateRemoveSchema) _input: TransferDateRemove,
    @RequestId() requestId: string,
  ): Promise<TransferDateList> {
    return this.dates.remove(access, branchOf(access), params.id, requestId);
  }
}
