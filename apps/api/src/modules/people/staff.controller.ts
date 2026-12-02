import { Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import {
  staffImportConfirmResultSchema,
  staffImportDecisionsSchema,
  staffImportParamsSchema,
  staffImportPreviewSchema,
  staffImportTemplateQuerySchema,
  type StaffImportConfirmResult,
  type StaffImportDecisions,
  type StaffImportParams,
  type StaffImportPreview,
  type StaffImportTemplateQuery,
  staffBranchesSchema,
  staffCheckResultSchema,
  staffCheckSchema,
  staffDetailSchema,
  staffExportSchema,
  staffIdentitySchema,
  staffListSchema,
  staffListQuerySchema,
  staffParamsSchema,
  staffRecordSchema,
  staffStatusAnswerSchema,
  staffStatusChangeSchema,
  staffTeachingSchema,
  type StaffBranches,
  type StaffCheck,
  type StaffCheckResult,
  type StaffDetail,
  type StaffExport,
  type StaffIdentity,
  type StaffList,
  type StaffListQuery,
  type StaffParams,
  type StaffRecord,
  type StaffStatusAnswer,
  type StaffStatusChange,
  type StaffTeaching,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { STAFF_IMPORT_ROUTE, type UploadedFile } from '../../http/file-routes.js';
import {
  Returns,
  ReturnsFile,
  ValidBody,
  ValidFile,
  ValidParams,
  ValidQuery,
} from '../../http/schemas.js';
import type { XlsxFile } from '../../http/xlsx.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { StaffImports } from './staff-imports.service.js';
import { Staff } from './staff.service.js';

/**
 * Staff records (docs/spec/04-people.md, Teacher and staff record; task 2.2a,
 * pull request #53). The areas `staff` and `staff_teaching` (decision 2):
 * the Super Admin creates and changes a record; the Academic Vice Principal
 * changes name, phone and email and the teaching profile; the Principal
 * views. Every route works for the branch of the request: a record is seen
 * only in the branches its person is linked to (owner's answer 2).
 */
@Controller('people')
export class StaffController {
  constructor(
    private readonly staff: Staff,
    private readonly imports: StaffImports,
  ) {}

  /**
   * Task 11.40: `account` filters by the state of the account, for the readers of
   * `account_access` only (403 `account_access_only`; `04`, Teacher and staff record).
   */
  @Get('staff')
  @Requires('staff', 'view')
  @Returns(staffListSchema)
  list(
    @CurrentAccess() access: Access,
    @ValidQuery(staffListQuerySchema) query: StaffListQuery,
  ): Promise<StaffList> {
    return this.staff.list(access, query);
  }

  /**
   * The Excel file of the list (task 2.2c-1): the ids of the ticked or matching
   * rows, the columns shown, the search and filters for the audit entry.
   */
  @Post('staff/export')
  @Requires('staff', 'export')
  @ReturnsFile()
  export(
    @CurrentAccess() access: Access,
    @ValidBody(staffExportSchema) request: StaffExport,
    @RequestId() requestId: string,
  ): Promise<XlsxFile> {
    return this.staff.export(access, request, requestId);
  }

  /**
   * The system's template of the staff import (task 9.4h; `04`, Teacher and
   * staff record: the import), for the Super Admin only: the route asks
   * `staff` create and the service the Super Admin assignment, which also
   * allows the accounts and roles (approved with the spec change). The import
   * routes come before `staff/:id`, which would take them otherwise.
   */
  @Get('staff/import-template')
  @Requires('staff', 'create')
  @ReturnsFile()
  importTemplate(
    @CurrentAccess() access: Access,
    @ValidQuery(staffImportTemplateQuerySchema) query: StaffImportTemplateQuery,
  ): Promise<XlsxFile> {
    return this.imports.template(access, query.language);
  }

  /** The upload of a filled template: the rows are kept and the preview answered (task 9.4h). */
  @Put('staff/imports')
  @Requires('staff', 'create')
  @Returns(staffImportPreviewSchema)
  importUpload(
    @CurrentAccess() access: Access,
    @ValidFile(STAFF_IMPORT_ROUTE) file: UploadedFile | null,
    @RequestId() requestId: string,
  ): Promise<StaffImportPreview> {
    return this.imports.upload(access, file, requestId);
  }

  /** The preview of a kept upload with the decisions so far; nothing is saved (task 9.4h). */
  @Post('staff/imports/:id/preview')
  @HttpCode(200)
  @Requires('staff', 'create')
  @Returns(staffImportPreviewSchema)
  importPreview(
    @CurrentAccess() access: Access,
    @ValidParams(staffImportParamsSchema) params: StaffImportParams,
    @ValidBody(staffImportDecisionsSchema) decisions: StaffImportDecisions,
    @RequestId() requestId: string,
  ): Promise<StaffImportPreview> {
    return this.imports.preview(access, params.id, decisions, requestId);
  }

  /** Saves every row of a kept upload, or nothing; answers the first-password slips once (task 9.4h). */
  @Post('staff/imports/:id/confirm')
  @HttpCode(200)
  @Requires('staff', 'create')
  @Returns(staffImportConfirmResultSchema)
  importConfirm(
    @CurrentAccess() access: Access,
    @ValidParams(staffImportParamsSchema) params: StaffImportParams,
    @ValidBody(staffImportDecisionsSchema) decisions: StaffImportDecisions,
    @RequestId() requestId: string,
  ): Promise<StaffImportConfirmResult> {
    return this.imports.confirm(access, params.id, decisions, requestId);
  }

  @Get('staff/:id')
  @Requires('staff', 'view')
  @Returns(staffDetailSchema)
  detail(
    @CurrentAccess() access: Access,
    @ValidParams(staffParamsSchema) params: StaffParams,
  ): Promise<StaffDetail> {
    return this.staff.detail(access, params.id);
  }

  @Post('staff/check')
  @HttpCode(200)
  @Requires('staff', 'create')
  @Returns(staffCheckResultSchema)
  check(
    @CurrentAccess() access: Access,
    @ValidBody(staffCheckSchema) input: StaffCheck,
  ): Promise<StaffCheckResult> {
    return this.staff.check(access, input);
  }

  @Post('staff')
  @Requires('staff', 'create')
  @Returns(staffDetailSchema, 201)
  create(
    @CurrentAccess() access: Access,
    @ValidBody(staffRecordSchema) record: StaffRecord,
    @RequestId() requestId: string,
  ): Promise<StaffDetail> {
    return this.staff.create(access, record, requestId);
  }

  @Put('staff/:id')
  @Requires('staff', 'edit')
  @Returns(staffDetailSchema)
  edit(
    @CurrentAccess() access: Access,
    @ValidParams(staffParamsSchema) params: StaffParams,
    @ValidBody(staffRecordSchema) record: StaffRecord,
    @RequestId() requestId: string,
  ): Promise<StaffDetail> {
    return this.staff.edit(access, params.id, record, requestId);
  }

  @Put('staff/:id/teaching')
  @Requires('staff_teaching', 'edit')
  @Returns(staffDetailSchema)
  teaching(
    @CurrentAccess() access: Access,
    @ValidParams(staffParamsSchema) params: StaffParams,
    @ValidBody(staffTeachingSchema) teaching: StaffTeaching,
    @RequestId() requestId: string,
  ): Promise<StaffDetail> {
    return this.staff.teaching(access, params.id, teaching, requestId);
  }

  @Put('staff/:id/branches')
  @Requires('staff', 'edit')
  @Returns(staffDetailSchema)
  branches(
    @CurrentAccess() access: Access,
    @ValidParams(staffParamsSchema) params: StaffParams,
    @ValidBody(staffBranchesSchema) branches: StaffBranches,
    @RequestId() requestId: string,
  ): Promise<StaffDetail> {
    return this.staff.setBranches(access, params.id, branches, requestId);
  }

  @Post('staff/:id/status')
  @HttpCode(200)
  @Requires('staff', 'edit')
  @Returns(staffStatusAnswerSchema)
  status(
    @CurrentAccess() access: Access,
    @ValidParams(staffParamsSchema) params: StaffParams,
    @ValidBody(staffStatusChangeSchema) change: StaffStatusChange,
    @RequestId() requestId: string,
  ): Promise<StaffStatusAnswer> {
    return this.staff.setStatus(access, params.id, change, requestId);
  }

  @Post('staff/:id/identity')
  @HttpCode(200)
  @Requires('staff', 'view')
  @Returns(staffIdentitySchema)
  identity(
    @CurrentAccess() access: Access,
    @ValidParams(staffParamsSchema) params: StaffParams,
    @RequestId() requestId: string,
  ): Promise<StaffIdentity> {
    return this.staff.identity(access, params.id, requestId);
  }
}
