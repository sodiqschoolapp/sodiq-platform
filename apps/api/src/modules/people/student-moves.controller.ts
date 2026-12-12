import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  classTransferCancelSchema,
  classTransferChangeSchema,
  classTransferSchema,
  classTransferUndoSchema,
  groupMemberMoveSchema,
  groupMemberParamsSchema,
  groupMoveParamsSchema,
  groupMoveResultSchema,
  groupTransferCancelSchema,
  groupTransferChangeSchema,
  groupTransferSchema,
  groupTransferUndoSchema,
  moveParamsSchema,
  studentDetailSchema,
  studentHistorySchema,
  studentParamsSchema,
  type ClassTransfer,
  type ClassTransferCancel,
  type ClassTransferChange,
  type ClassTransferUndo,
  type GroupMemberMove,
  type GroupMemberParams,
  type GroupMoveParams,
  type GroupMoveResult,
  type GroupTransfer,
  type GroupTransferCancel,
  type GroupTransferChange,
  type GroupTransferUndo,
  type MoveParams,
  type StudentDetail,
  type StudentHistory,
  type StudentParams,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { Returns, ValidBody, ValidParams } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { OpenToKeys } from '../access/key-routes.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { StudentHistories } from './student-history.service.js';
import { StudentMoves } from './student-moves.service.js';

/**
 * Class transfers (docs/spec/04-people.md, Movements: "class transfers are
 * done by the Academic Vice Principal, and by the Head Tutor under the rules
 * below"; task 3.3a, pull request #95; task 11.62, pull request #477): the
 * transfer, its change and its cancel are `class_transfers` `edit` (the Super
 * Admin, the Academic Vice Principal and the Head Tutor, whose rules the
 * service decides from every assignment); the undo stays `classes` `edit`
 * ("an undo after the date ... stay[s] with the Academic Vice Principal"). For
 * the branch of the request. Each answers the student as the record route does.
 */
@Controller('classes/transfers')
export class ClassTransfersController {
  constructor(private readonly moves: StudentMoves) {}

  @Post()
  @HttpCode(200)
  @Requires('class_transfers', 'edit')
  @Returns(studentDetailSchema)
  transfer(
    @CurrentAccess() access: Access,
    @ValidBody(classTransferSchema) input: ClassTransfer,
    @RequestId() requestId: string,
  ): Promise<StudentDetail> {
    return this.moves.transferClass(access, input, requestId);
  }

  @Post(':id/change')
  @HttpCode(200)
  @Requires('class_transfers', 'edit')
  @Returns(studentDetailSchema)
  change(
    @CurrentAccess() access: Access,
    @ValidParams(moveParamsSchema) params: MoveParams,
    @ValidBody(classTransferChangeSchema) input: ClassTransferChange,
    @RequestId() requestId: string,
  ): Promise<StudentDetail> {
    return this.moves.changeClass(access, params.id, input, requestId);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Requires('class_transfers', 'edit')
  @Returns(studentDetailSchema)
  cancel(
    @CurrentAccess() access: Access,
    @ValidParams(moveParamsSchema) params: MoveParams,
    @ValidBody(classTransferCancelSchema) input: ClassTransferCancel,
    @RequestId() requestId: string,
  ): Promise<StudentDetail> {
    return this.moves.cancelClass(access, params.id, input, requestId);
  }

  @Post(':id/undo')
  @HttpCode(200)
  @Requires('classes', 'edit')
  @Returns(studentDetailSchema)
  undo(
    @CurrentAccess() access: Access,
    @ValidParams(moveParamsSchema) params: MoveParams,
    @ValidBody(classTransferUndoSchema) input: ClassTransferUndo,
    @RequestId() requestId: string,
  ): Promise<StudentDetail> {
    return this.moves.undoClass(access, params.id, input, requestId);
  }
}

/**
 * Group transfers (`02`, Head Teacher: "Moves students between groups of
 * those subjects"; task 3.3a): `group_transfers` `edit`, the Super Admin, the
 * Academic Vice Principal and the Head Teachers, whose scope (own subjects)
 * the service checks on both groups of every request (decision 2).
 */
@Controller('groups/transfers')
export class GroupTransfersController {
  constructor(private readonly moves: StudentMoves) {}

  @Post()
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @Returns(studentDetailSchema)
  transfer(
    @CurrentAccess() access: Access,
    @ValidBody(groupTransferSchema) input: GroupTransfer,
    @RequestId() requestId: string,
  ): Promise<StudentDetail> {
    return this.moves.transferGroup(access, input, requestId);
  }

  @Post(':id/change')
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @Returns(studentDetailSchema)
  change(
    @CurrentAccess() access: Access,
    @ValidParams(moveParamsSchema) params: MoveParams,
    @ValidBody(groupTransferChangeSchema) input: GroupTransferChange,
    @RequestId() requestId: string,
  ): Promise<StudentDetail> {
    return this.moves.changeGroup(access, params.id, input, requestId);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @Returns(studentDetailSchema)
  cancel(
    @CurrentAccess() access: Access,
    @ValidParams(moveParamsSchema) params: MoveParams,
    @ValidBody(groupTransferCancelSchema) _input: GroupTransferCancel,
    @RequestId() requestId: string,
  ): Promise<StudentDetail> {
    return this.moves.cancelGroup(access, params.id, requestId);
  }

  @Post(':id/undo')
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @Returns(studentDetailSchema)
  undo(
    @CurrentAccess() access: Access,
    @ValidParams(moveParamsSchema) params: MoveParams,
    @ValidBody(groupTransferUndoSchema) input: GroupTransferUndo,
    @RequestId() requestId: string,
  ): Promise<StudentDetail> {
    return this.moves.undoGroup(access, params.id, input, requestId);
  }
}

/**
 * Group moves on a group set, answered by ids only (task 11.30; `02`, Integration keys: a Head
 * Teacher or Senior Head Teacher may, through a key, "move students between the groups of a
 * set … with the same dates, seats and checks as on the screen", and never read a student's
 * record). The same work as `GroupTransfersController` (decision 2), under `group_transfers`
 * `edit` in the scope of both groups; open to keys.
 */
@Controller('groups')
export class GroupMovesController {
  constructor(private readonly moves: StudentMoves) {}

  /** A move of the member's row `memberId` of group `id` to another group of the set. */
  @Post(':id/members/:memberId/move')
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @OpenToKeys()
  @Returns(groupMoveResultSchema)
  move(
    @CurrentAccess() access: Access,
    @ValidParams(groupMemberParamsSchema) params: GroupMemberParams,
    @ValidBody(groupMemberMoveSchema) input: GroupMemberMove,
    @RequestId() requestId: string,
  ): Promise<GroupMoveResult> {
    return this.moves.moveMember(access, params.id, params.memberId, input, requestId);
  }

  /** The change of a scheduled group move: its cancel and a new move, in one step. */
  @Post('moves/:moveId/change')
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @OpenToKeys()
  @Returns(groupMoveResultSchema)
  change(
    @CurrentAccess() access: Access,
    @ValidParams(groupMoveParamsSchema) params: GroupMoveParams,
    @ValidBody(groupTransferChangeSchema) input: GroupTransferChange,
    @RequestId() requestId: string,
  ): Promise<GroupMoveResult> {
    return this.moves.changeMove(access, params.moveId, input, requestId);
  }

  /** The cancel of a scheduled group move. */
  @Post('moves/:moveId/cancel')
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @OpenToKeys()
  @Returns(groupMoveResultSchema)
  cancel(
    @CurrentAccess() access: Access,
    @ValidParams(groupMoveParamsSchema) params: GroupMoveParams,
    @ValidBody(groupTransferCancelSchema) _input: GroupTransferCancel,
    @RequestId() requestId: string,
  ): Promise<GroupMoveResult> {
    return this.moves.cancelMove(access, params.moveId, requestId);
  }

  /** The undo of a group move that has begun, with a reason. */
  @Post('moves/:moveId/undo')
  @HttpCode(200)
  @Requires('group_transfers', 'edit')
  @OpenToKeys()
  @Returns(groupMoveResultSchema)
  undo(
    @CurrentAccess() access: Access,
    @ValidParams(groupMoveParamsSchema) params: GroupMoveParams,
    @ValidBody(groupTransferUndoSchema) input: GroupTransferUndo,
    @RequestId() requestId: string,
  ): Promise<GroupMoveResult> {
    return this.moves.undoMove(access, params.moveId, input, requestId);
  }
}

/**
 * The History tab of a student (`04`, Profile tabs; Movements: "The profile
 * History tab shows each move with dates"; task 3.3a): `student_history`
 * `view`, the Tutor for own classes (decision 9 as changed by correction 3).
 */
@Controller('people')
export class StudentHistoryController {
  constructor(private readonly histories: StudentHistories) {}

  @Get('students/:id/history')
  @Requires('student_history', 'view')
  @Returns(studentHistorySchema)
  history(
    @CurrentAccess() access: Access,
    @ValidParams(studentParamsSchema) params: StudentParams,
  ): Promise<StudentHistory> {
    return this.histories.history(access, params.id);
  }
}
