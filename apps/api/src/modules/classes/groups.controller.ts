import { Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import {
  automaticPlacementResultSchema,
  groupMemberParamsSchema,
  groupMembersSchema,
  groupPlacementSchema,
  groupSetAutomaticSchema,
  groupSetBoardSchema,
  groupSetListQuerySchema,
  groupSetListSchema,
  groupSetQuerySchema,
  groupTakeOutResultSchema,
  groupTakeOutSchema,
  type AutomaticPlacementResult,
  type GroupMemberParams,
  type GroupMembers as GroupMembersAnswer,
  type GroupPlacement,
  type GroupSetAutomatic,
  type GroupSetBoard,
  type GroupSetList,
  type GroupSetListQuery,
  type GroupSetQuery,
  type GroupTakeOut,
  type GroupTakeOutResult,
  groupCreateSchema,
  groupDetailSchema,
  groupEditSchema,
  groupExportSchema,
  groupListSchema,
  groupParamsSchema,
  groupRestoreSchema,
  groupSlotCheckSchema,
  groupSlotQuerySchema,
  type GroupCreate,
  type GroupDetail,
  type GroupEdit,
  type GroupExport,
  type GroupList,
  type GroupParams,
  type GroupRestore,
  type GroupSlotCheck,
  type GroupSlotQuery,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { Returns, ReturnsFile, ValidBody, ValidParams, ValidQuery } from '../../http/schemas.js';
import type { XlsxFile } from '../../http/xlsx.js';
import { Requires } from '../access/access.decorators.js';
import { OpenToKeys } from '../access/key-routes.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { GroupMembers } from './group-members.service.js';
import { Groups } from './groups.service.js';

/**
 * Groups and splits (docs/spec/05-classes-groups-subjects.md, Group; task
 * 3.2a, pull request #91). The area `groups` (decision 2): the Super Admin and
 * the Academic Vice Principal change groups; the readers of `02` view, each in
 * the scope the route decides (`group-scope.ts`). Every route works for the
 * branch of the request.
 */
@Controller('groups')
export class GroupsController {
  constructor(
    private readonly groups: Groups,
    private readonly members: GroupMembers,
  ) {}

  @Get()
  @Requires('groups', 'view')
  @Returns(groupListSchema)
  list(@CurrentAccess() access: Access): Promise<GroupList> {
    return this.groups.list(access);
  }

  /**
   * The lesson slots two grades share, for the form before a save
   * (decision 9). Under `create`: the roles that create are the roles that
   * edit. Declared before `:id`, which would take it otherwise.
   */
  @Get('slot-check')
  @Requires('groups', 'create')
  @Returns(groupSlotCheckSchema)
  slotCheck(
    @CurrentAccess() access: Access,
    @ValidQuery(groupSlotQuerySchema) query: GroupSlotQuery,
  ): Promise<GroupSlotCheck> {
    return this.groups.slotCheck(access, query.classIds);
  }

  /**
   * The Groups page by set (task 11.29; `05`, Group sets): one row per set the reader's scope
   * fits, with its counts. Declared before `:id`, which would take it otherwise.
   */
  @Get('sets')
  @Requires('groups', 'view')
  @OpenToKeys()
  @Returns(groupSetListSchema)
  sets(
    @CurrentAccess() access: Access,
    @ValidQuery(groupSetListQuerySchema) query: GroupSetListQuery,
  ): Promise<GroupSetList> {
    return this.members.sets(access, query);
  }

  /** The Excel file of the list. */
  @Post('export')
  @Requires('groups', 'export')
  @ReturnsFile()
  export(
    @CurrentAccess() access: Access,
    @ValidBody(groupExportSchema) request: GroupExport,
    @RequestId() requestId: string,
  ): Promise<XlsxFile> {
    return this.groups.export(access, request, requestId);
  }

  @Post()
  @Requires('groups', 'create')
  @Returns(groupDetailSchema, 201)
  create(
    @CurrentAccess() access: Access,
    @ValidBody(groupCreateSchema) input: GroupCreate,
    @RequestId() requestId: string,
  ): Promise<GroupDetail> {
    return this.groups.create(access, input, requestId);
  }

  @Get(':id')
  @Requires('groups', 'view')
  @Returns(groupDetailSchema)
  detail(
    @CurrentAccess() access: Access,
    @ValidParams(groupParamsSchema) params: GroupParams,
  ): Promise<GroupDetail> {
    return this.groups.detail(access, params.id);
  }

  @Put(':id')
  @Requires('groups', 'edit')
  @Returns(groupDetailSchema)
  edit(
    @CurrentAccess() access: Access,
    @ValidParams(groupParamsSchema) params: GroupParams,
    @ValidBody(groupEditSchema) input: GroupEdit,
    @RequestId() requestId: string,
  ): Promise<GroupDetail> {
    return this.groups.edit(access, params.id, input, requestId);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @Requires('groups', 'archive')
  @Returns(groupDetailSchema)
  archive(
    @CurrentAccess() access: Access,
    @ValidParams(groupParamsSchema) params: GroupParams,
    @RequestId() requestId: string,
  ): Promise<GroupDetail> {
    return this.groups.archive(access, params.id, requestId);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @Requires('groups', 'archive')
  @Returns(groupDetailSchema)
  restore(
    @CurrentAccess() access: Access,
    @ValidParams(groupParamsSchema) params: GroupParams,
    @ValidBody(groupRestoreSchema) input: GroupRestore,
    @RequestId() requestId: string,
  ): Promise<GroupDetail> {
    return this.groups.restore(access, params.id, input, requestId);
  }

  /**
   * The set's page of the group's set on a date (task 11.29; `05`, Group sets): the groups side
   * by side, the students not placed and the exempt students in no group.
   */
  @Get(':id/set')
  @Requires('groups', 'view')
  @OpenToKeys()
  @Returns(groupSetBoardSchema)
  set(
    @CurrentAccess() access: Access,
    @ValidParams(groupParamsSchema) params: GroupParams,
    @ValidQuery(groupSetQuerySchema) query: GroupSetQuery,
  ): Promise<GroupSetBoard> {
    return this.members.board(access, params.id, query);
  }

  /**
   * "Place automatically" on the set's page (task 11.29): exempt students skipped. Under
   * `group_transfers` `edit`, the owner's list (place, move, take out, withdraw; decision 7), in
   * the scope of the set's subject.
   */
  @Post(':id/set/automatic')
  @Requires('group_transfers', 'edit')
  @OpenToKeys()
  @Returns(automaticPlacementResultSchema, 201)
  placeSetAutomatically(
    @CurrentAccess() access: Access,
    @ValidParams(groupParamsSchema) params: GroupParams,
    @ValidBody(groupSetAutomaticSchema) input: GroupSetAutomatic,
    @RequestId() requestId: string,
  ): Promise<AutomaticPlacementResult> {
    return this.members.automatic(access, params.id, input, requestId);
  }

  /** The Students tab of a group (task 3.2b); a Tutor reads the members of own classes (decision 4). */
  @Get(':id/members')
  @Requires('groups', 'view')
  @OpenToKeys()
  @Returns(groupMembersSchema)
  groupMembers(
    @CurrentAccess() access: Access,
    @ValidParams(groupParamsSchema) params: GroupParams,
  ): Promise<GroupMembersAnswer> {
    return this.members.members(access, params.id);
  }

  /**
   * "Put into a group" from a date, all or none (task 3.2b). Task 11.29, decision 7: under
   * `group_transfers` `edit` in the scope of the group, so the Head Teachers place too.
   */
  @Post(':id/members')
  @Requires('group_transfers', 'edit')
  @OpenToKeys()
  @Returns(groupMembersSchema, 201)
  place(
    @CurrentAccess() access: Access,
    @ValidParams(groupParamsSchema) params: GroupParams,
    @ValidBody(groupPlacementSchema) input: GroupPlacement,
    @RequestId() requestId: string,
  ): Promise<GroupMembersAnswer> {
    return this.members.place(access, params.id, input, requestId);
  }

  /** The withdraw of a planned group placement (task 3.2b; task 11.29, decision 7, as `place`). */
  @Post(':id/members/:memberId/withdraw')
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @OpenToKeys()
  @Returns(groupMembersSchema)
  withdraw(
    @CurrentAccess() access: Access,
    @ValidParams(groupMemberParamsSchema) params: GroupMemberParams,
    @RequestId() requestId: string,
  ): Promise<GroupMembersAnswer> {
    return this.members.withdraw(access, params.id, params.memberId, requestId);
  }

  /** "Take out of the group" (task 11.29; `05`, Group sets), in the scope of the group. */
  @Post(':id/members/:memberId/take-out')
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @OpenToKeys()
  @Returns(groupTakeOutResultSchema)
  takeOut(
    @CurrentAccess() access: Access,
    @ValidParams(groupMemberParamsSchema) params: GroupMemberParams,
    @ValidBody(groupTakeOutSchema) input: GroupTakeOut,
    @RequestId() requestId: string,
  ): Promise<GroupTakeOutResult> {
    return this.members.takeOut(access, params.id, params.memberId, input, requestId);
  }

  /** "Mark reviewed": the tag of an automatic placement goes (task 3.2b, decision 3). */
  @Post(':id/members/:memberId/reviewed')
  @HttpCode(200)
  @Requires('groups', 'edit')
  @Returns(groupMembersSchema)
  reviewed(
    @CurrentAccess() access: Access,
    @ValidParams(groupMemberParamsSchema) params: GroupMemberParams,
    @RequestId() requestId: string,
  ): Promise<GroupMembersAnswer> {
    return this.members.reviewed(access, params.id, params.memberId, requestId);
  }
}
