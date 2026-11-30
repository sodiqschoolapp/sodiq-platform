import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  familiesConfirmSchema,
  splitFamiliesSchema,
  type FamiliesConfirm,
  type SplitFamilies,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { RequestKey, Returns, ValidBody } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { Families } from './families.service.js';

/**
 * Task 11.33: brothers and sisters under one responsible relative
 * (`edge/close-relatives`; build plan 11.33, approved by the owner: the page for the Super
 * Admin and the Academic Vice Principal, own branch, only). Works for the branch of the
 * request; the Super Admin's transaction holds every branch.
 */
@Controller('people/families')
export class FamiliesController {
  constructor(private readonly families: Families) {}

  /** The families whose main contacts differ, each with the proposed responsible relative. */
  @Get()
  @Requires('families', 'view')
  @Returns(splitFamiliesSchema)
  list(@CurrentAccess() access: Access): Promise<SplitFamilies> {
    return this.families.list(access);
  }

  /** The confirm: the chosen relative becomes the main contact of every child of each family. */
  @Post('confirm')
  @HttpCode(200)
  @Requires('families', 'edit')
  @Returns(splitFamiliesSchema)
  confirm(
    @CurrentAccess() access: Access,
    @RequestKey() key: string,
    @ValidBody(familiesConfirmSchema) request: FamiliesConfirm,
    @RequestId() requestId: string,
  ): Promise<SplitFamilies> {
    return this.families.confirm(access, request, key, requestId);
  }
}
