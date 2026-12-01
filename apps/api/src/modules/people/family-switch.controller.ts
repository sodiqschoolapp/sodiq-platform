import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  familySwitchConfirmSchema,
  familySwitchSchema,
  type FamilySwitch as FamilySwitchAnswer,
  type FamilySwitchConfirm,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { RequestKey, Returns, ValidBody } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { FamilySwitch } from './family-switch.service.js';

/**
 * Task 11.34: the switch to family accounts, for the Super Admin alone (`family_accounts`;
 * build plan 11.34, item 5). School-wide: the switch is one moment for the whole school.
 */
@Controller('people/parent-accounts/family-switch')
export class FamilySwitchController {
  constructor(private readonly switches: FamilySwitch) {}

  /** The preview: families still split, accounts to be switched off, students with no main contact. */
  @Get()
  @Requires('family_accounts', 'view', { branch: 'none' })
  @Returns(familySwitchSchema)
  preview(): Promise<FamilySwitchAnswer> {
    return this.switches.preview();
  }

  /** The one confirm that switches the school to family accounts. */
  @Post()
  @HttpCode(200)
  @Requires('family_accounts', 'edit', { branch: 'none' })
  @Returns(familySwitchSchema)
  confirm(
    @CurrentAccess() access: Access,
    @RequestKey() key: string,
    @ValidBody(familySwitchConfirmSchema) request: FamilySwitchConfirm,
    @RequestId() requestId: string,
  ): Promise<FamilySwitchAnswer> {
    return this.switches.confirm(access, request, key, requestId);
  }
}
