import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  studentCommentsClassQuerySchema,
  studentCommentsClassSchema,
  studentCommentsParamsSchema,
  studentCommentsSchema,
  studentNoteEditSchema,
  studentNoteParamsSchema,
  studentNoteRecordSchema,
  studentNoteSchema,
  studentNoteVersionSchema,
  type StudentComments,
  type StudentCommentsClass,
  type StudentCommentsClassQuery,
  type StudentCommentsParams,
  type StudentNote,
  type StudentNoteEdit,
  type StudentNoteParams,
  type StudentNoteRecord,
  type StudentNoteVersion,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { Returns, ValidBody, ValidParams, ValidQuery } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { StudentCommentsService } from './student-comments.service.js';

/**
 * The Comments tab of a student and the Student comments page (task 11.53; `04`, Comments tab
 * and the Student comments page, Notes on a student). `student_comments`: `view` reads (a Tutor
 * the students of own class, decided in the route), `create` writes a note, `edit` changes one's
 * own note, `archive` archives and restores (another's note only for the Academic Vice Principal
 * and the Super Admin, decided in the route). 404 for an unknown or another branch's student or
 * note first, then the refusals of scope and author.
 */
@Controller('people')
export class StudentCommentsController {
  constructor(private readonly comments: StudentCommentsService) {}

  @Get('student-comments')
  @Requires('student_comments', 'view')
  @Returns(studentCommentsClassSchema)
  classStudents(
    @CurrentAccess() access: Access,
    @ValidQuery(studentCommentsClassQuerySchema) query: StudentCommentsClassQuery,
  ): Promise<StudentCommentsClass> {
    return this.comments.classStudents(access, query.classId);
  }

  @Get('students/:id/comments')
  @Requires('student_comments', 'view')
  @Returns(studentCommentsSchema)
  studentComments(
    @CurrentAccess() access: Access,
    @ValidParams(studentCommentsParamsSchema) params: StudentCommentsParams,
  ): Promise<StudentComments> {
    return this.comments.comments(access, params.id);
  }

  @Post('students/:id/notes')
  @Requires('student_comments', 'create')
  @Returns(studentNoteSchema)
  createNote(
    @CurrentAccess() access: Access,
    @ValidParams(studentCommentsParamsSchema) params: StudentCommentsParams,
    @ValidBody(studentNoteRecordSchema) body: StudentNoteRecord,
    @RequestId() requestId: string,
  ): Promise<StudentNote> {
    return this.comments.create(access, params.id, body, requestId);
  }

  @Post('students/:id/notes/:noteId')
  @HttpCode(200)
  @Requires('student_comments', 'edit')
  @Returns(studentNoteSchema)
  editNote(
    @CurrentAccess() access: Access,
    @ValidParams(studentNoteParamsSchema) params: StudentNoteParams,
    @ValidBody(studentNoteEditSchema) body: StudentNoteEdit,
    @RequestId() requestId: string,
  ): Promise<StudentNote> {
    return this.comments.edit(access, params.id, params.noteId, body, requestId);
  }

  @Post('students/:id/notes/:noteId/archive')
  @HttpCode(200)
  @Requires('student_comments', 'archive')
  @Returns(studentNoteSchema)
  archiveNote(
    @CurrentAccess() access: Access,
    @ValidParams(studentNoteParamsSchema) params: StudentNoteParams,
    @ValidBody(studentNoteVersionSchema) body: StudentNoteVersion,
    @RequestId() requestId: string,
  ): Promise<StudentNote> {
    return this.comments.archive(access, params.id, params.noteId, body.version, true, requestId);
  }

  @Post('students/:id/notes/:noteId/restore')
  @HttpCode(200)
  @Requires('student_comments', 'archive')
  @Returns(studentNoteSchema)
  restoreNote(
    @CurrentAccess() access: Access,
    @ValidParams(studentNoteParamsSchema) params: StudentNoteParams,
    @ValidBody(studentNoteVersionSchema) body: StudentNoteVersion,
    @RequestId() requestId: string,
  ): Promise<StudentNote> {
    return this.comments.archive(access, params.id, params.noteId, body.version, false, requestId);
  }
}
