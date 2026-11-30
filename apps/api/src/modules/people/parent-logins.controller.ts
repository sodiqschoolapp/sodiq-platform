import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  parentLoginsConfirmSchema,
  parentLoginsPreviewSchema,
  parentLoginsRemadeSchema,
  type ParentLoginsConfirm,
  type ParentLoginsPreview,
  type ParentLoginsRemade,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { RequestKey, Returns, ValidBody } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { ParentLogins } from './parent-logins.service.js';

/**
 * Task 11.31: "Logins to make again" on the Parents list, for the Super Admin alone
 * (`parent_logins`; build plan 11.31, stop-list item 5). School-wide: accounts have no branch.
 */
@Controller('people/parent-accounts/logins-to-remake')
export class ParentLoginsController {
  constructor(private readonly logins: ParentLogins) {}

  /** The preview: old login, new login, own password set or not, chat linked or not. */
  @Get()
  @Requires('parent_logins', 'view', { branch: 'none' })
  @Returns(parentLoginsPreviewSchema)
  preview(@CurrentAccess() access: Access): Promise<ParentLoginsPreview> {
    return this.logins.preview(access);
  }

  /** The one confirm that renames the accounts of the preview, exactly as it showed them. */
  @Post()
  @HttpCode(200)
  @Requires('parent_logins', 'edit', { branch: 'none' })
  @Returns(parentLoginsRemadeSchema)
  confirm(
    @CurrentAccess() access: Access,
    @RequestKey() key: string,
    @ValidBody(parentLoginsConfirmSchema) request: ParentLoginsConfirm,
    @RequestId() requestId: string,
  ): Promise<ParentLoginsRemade> {
    return this.logins.confirm(access, request, key, requestId);
  }
}
