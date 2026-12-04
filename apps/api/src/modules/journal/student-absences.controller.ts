import { Controller, Delete, Get, Put } from '@nestjs/common';
import {
  EXEMPTION_FILE_TYPES,
  absenceReasonFileQuerySchema,
  absenceReasonParamsSchema,
  absenceReasonRecordSchema,
  absenceReasonSchema,
  studentAbsencesQuerySchema,
  studentAbsencesSchema,
  type AbsenceReason,
  type AbsenceReasonFileQuery,
  type AbsenceReasonParams,
  type AbsenceReasonRecord,
  type StudentAbsences as StudentAbsencesAnswer,
  type StudentAbsencesQuery,
} from '@sodiq/shared';
import { ABSENCE_REASON_FILE_ROUTE, type UploadedFile } from '../../http/file-routes.js';
import { RequestId } from '../../http/request-id.js';
import { Returns, ValidBody, ValidFile, ValidParams, ValidQuery } from '../../http/schemas.js';
import { ReturnsStoredFile, type StoredFile } from '../../http/stored-file.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { StudentAbsences } from './student-absences.service.js';

/**
 * The reasons of a student's absence (task 6.3, pull request #211, decision
 * 6, Look first): the area `absence_reasons`. The list reads one class, or without
 * `classId` every class the reader may read in one list (task 11.49, All classes). The
 * route decides the classes for every request: every class of the branch for the Super Admin, the
 * Principal, the Academic Vice Principal, the Vice Principal for Spiritual
 * and Moral Education and the Head Tutor (view) and the first two of those
 * who write; the Tutor's own classes (rows in force now) otherwise, 403
 * `absence_scope`.
 */
@Controller('journal/student-absences')
export class StudentAbsencesController {
  constructor(private readonly absences: StudentAbsences) {}

  @Get()
  @Requires('absence_reasons', 'view')
  @Returns(studentAbsencesSchema)
  list(
    @CurrentAccess() access: Access,
    @ValidQuery(studentAbsencesQuerySchema) query: StudentAbsencesQuery,
  ): Promise<StudentAbsencesAnswer> {
    return this.absences.list(access, query);
  }

  @Put(':studentId/:date')
  @Requires('absence_reasons', 'edit')
  @Returns(absenceReasonSchema)
  set(
    @CurrentAccess() access: Access,
    @ValidParams(absenceReasonParamsSchema) params: AbsenceReasonParams,
    @ValidBody(absenceReasonRecordSchema) input: AbsenceReasonRecord,
    @RequestId() requestId: string,
  ): Promise<AbsenceReason> {
    return this.absences.set(access, params.studentId, params.date, input, requestId);
  }

  /**
   * The file of a reason (task 8.5; From 6.3, decision 10, Look first): the
   * Tutor of the class and the Academic Vice Principal attach and remove it, the
   * readers of the class open it (a Teacher never does); every opening is logged.
   */
  @Put(':studentId/:date/file')
  @Requires('absence_reasons', 'edit')
  @Returns(absenceReasonSchema)
  putFile(
    @CurrentAccess() access: Access,
    @ValidParams(absenceReasonParamsSchema) params: AbsenceReasonParams,
    @ValidQuery(absenceReasonFileQuerySchema) query: AbsenceReasonFileQuery,
    @ValidFile(ABSENCE_REASON_FILE_ROUTE) file: UploadedFile | null,
    @RequestId() requestId: string,
  ): Promise<AbsenceReason> {
    return this.absences.putFile(
      access,
      params.studentId,
      params.date,
      query.name,
      file,
      requestId,
    );
  }

  @Delete(':studentId/:date/file')
  @Requires('absence_reasons', 'edit')
  @Returns(absenceReasonSchema)
  removeFile(
    @CurrentAccess() access: Access,
    @ValidParams(absenceReasonParamsSchema) params: AbsenceReasonParams,
    @RequestId() requestId: string,
  ): Promise<AbsenceReason> {
    return this.absences.removeFile(access, params.studentId, params.date, requestId);
  }

  @Get(':studentId/:date/file')
  @Requires('absence_reasons', 'view')
  @ReturnsStoredFile(EXEMPTION_FILE_TYPES)
  readFile(
    @CurrentAccess() access: Access,
    @ValidParams(absenceReasonParamsSchema) params: AbsenceReasonParams,
    @RequestId() requestId: string,
  ): Promise<StoredFile> {
    return this.absences.readFile(access, params.studentId, params.date, requestId);
  }
}
