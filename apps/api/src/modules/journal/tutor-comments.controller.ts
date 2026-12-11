import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  tutorCommentParamsSchema,
  tutorCommentResolveSchema,
  tutorCommentSchema,
  tutorCommentsSchema,
  type TutorComment,
  type TutorCommentParams,
  type TutorComments,
} from '@sodiq/shared';
import type { z } from 'zod';
import { RequestId } from '../../http/request-id.js';
import { Returns, ValidBody, ValidParams } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { TutorCommentsService } from './tutor-comments.service.js';

/**
 * Comments for the tutor (task 11.59; `07`, Entering data, Comments; `08`, the Tutor row).
 * `tutor_comments` `view`: the open ones of the reader's own classes, on the Tutor's home; `edit`:
 * a resolution with its note, by the Tutor or Class teacher of the student's class today only
 * (decided in the route). 404 for an unknown or another branch's comment first, then the scope.
 */
@Controller('journal/tutor-comments')
export class TutorCommentsController {
  constructor(private readonly comments: TutorCommentsService) {}

  @Get()
  @Requires('tutor_comments', 'view')
  @Returns(tutorCommentsSchema)
  open(@CurrentAccess() access: Access): Promise<TutorComments> {
    return this.comments.open(access);
  }

  @Post(':id/resolve')
  @HttpCode(200)
  @Requires('tutor_comments', 'edit')
  @Returns(tutorCommentSchema)
  resolve(
    @CurrentAccess() access: Access,
    @ValidParams(tutorCommentParamsSchema) params: TutorCommentParams,
    @ValidBody(tutorCommentResolveSchema) body: z.output<typeof tutorCommentResolveSchema>,
    @RequestId() requestId: string,
  ): Promise<TutorComment> {
    return this.comments.resolve(access, params.id, body, requestId);
  }
}
