import { Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import {
  parentExportSchema,
  type ParentExport,
  relativeDetailSchema,
  relativeEditSchema,
  relativeFindQuerySchema,
  relativeMatchesSchema,
  responsibleChangeSchema,
  responsiblePreviewInputSchema,
  responsiblePreviewSchema,
  type RelativeFindQuery,
  type RelativeMatches,
  type ResponsibleChange,
  type ResponsiblePreview,
  type ResponsiblePreviewInput,
  relativeIdentitySchema,
  relativeLinkEditSchema,
  relativeLinkInputSchema,
  relativeListQuerySchema,
  relativeListSchema,
  relativeMergeSchema,
  relativeNoValidPhoneSchema,
  relativeParamsSchema,
  relativePhoneMatchResultSchema,
  relativePhoneMatchSchema,
  relativeUnlinkSchema,
  studentParamsSchema,
  studentRelativeParamsSchema,
  studentRelativesSchema,
  type RelativeDetail,
  type RelativeEdit,
  type RelativeIdentity,
  type RelativeLinkEdit,
  type RelativeLinkInput,
  type RelativeList,
  type RelativeListQuery,
  type RelativeMerge,
  type RelativeNoValidPhone,
  type RelativeParams,
  type RelativePhoneMatch,
  type RelativePhoneMatchResult,
  type RelativeUnlink,
  type StudentParams,
  type StudentRelativeParams,
  type StudentRelatives,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import { Returns, ReturnsFile, ValidBody, ValidParams, ValidQuery } from '../../http/schemas.js';
import type { XlsxFile } from '../../http/xlsx.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { RelativeFinder } from './relative-find.js';
import { Relatives } from './relatives.service.js';
import { ResponsibleChanges } from './responsible.service.js';

/**
 * Close relatives, the Parents (docs/spec/04-people.md, Close relatives;
 * edge/close-relatives; task 2.5a, pull request #72). The area `relatives`
 * (decision 4, Look first): the Super Admin and the Academic Vice Principal
 * view, create and edit, the Principal views. The links of a student are
 * written under `students` `edit` and read on the Relatives tab under
 * `student_contact` `view`. Every route works for the branch of the request.
 */
@Controller('people')
export class RelativesController {
  constructor(
    private readonly relatives: Relatives,
    private readonly finder: RelativeFinder,
    private readonly responsible: ResponsibleChanges,
  ) {}

  /** `search` by name; `phone` for the Super Admin and the Academic Vice Principal only. */
  @Get('relatives')
  @Requires('relatives', 'view')
  @Returns(relativeListSchema)
  list(
    @CurrentAccess() access: Access,
    @ValidQuery(relativeListQuerySchema) query: RelativeListQuery,
  ): Promise<RelativeList> {
    return this.relatives.list(access, query);
  }

  /**
   * The Parents list in Excel (task 11.39; `04`, Finding relatives: "its Excel export follows
   * the filters"), for the readers of family accounts: `parent_accounts` `export`, the Super
   * Admin and the Academic Vice Principal (decision 1 of #433, Look first).
   */
  @Post('relatives/export')
  @Requires('parent_accounts', 'export')
  @ReturnsFile()
  export(
    @CurrentAccess() access: Access,
    @ValidBody(parentExportSchema) request: ParentExport,
    @RequestId() requestId: string,
  ): Promise<XlsxFile> {
    return this.relatives.export(access, request, requestId);
  }

  /**
   * The number of relatives of the branch with "no valid phone" and an
   * active student, for the Academic Vice Principal's home (task 2.5b-1).
   * Declared before `relatives/:id`.
   */
  @Get('relatives/no-valid-phone')
  @Requires('relatives', 'view')
  @Returns(relativeNoValidPhoneSchema)
  noValidPhone(@CurrentAccess() access: Access): Promise<RelativeNoValidPhone> {
    return this.relatives.noValidPhone(access);
  }

  /**
   * The one search for relatives (task 11.32; `04`, Adding a relative): every
   * relative of the school by the words of the name or by 4 digits of the
   * phone, for the roles that add relatives. Declared before `relatives/:id`.
   */
  @Get('relatives/find')
  @Requires('relatives', 'create')
  @Returns(relativeMatchesSchema)
  find(
    @CurrentAccess() access: Access,
    @ValidQuery(relativeFindQuerySchema) query: RelativeFindQuery,
  ): Promise<RelativeMatches> {
    return this.finder.find(access, query.q);
  }

  /** The phone typed first: the holder of that exact phone, or none. */
  @Post('relatives/phone-match')
  @HttpCode(200)
  @Requires('relatives', 'create')
  @Returns(relativePhoneMatchResultSchema)
  phoneMatch(
    @CurrentAccess() access: Access,
    @ValidBody(relativePhoneMatchSchema) input: RelativePhoneMatch,
  ): Promise<RelativePhoneMatchResult> {
    return this.relatives.phoneMatch(access, input.phone);
  }

  @Get('relatives/:id')
  @Requires('relatives', 'view')
  @Returns(relativeDetailSchema)
  detail(
    @CurrentAccess() access: Access,
    @ValidParams(relativeParamsSchema) params: RelativeParams,
  ): Promise<RelativeDetail> {
    return this.relatives.detail(access, params.id);
  }

  @Patch('relatives/:id')
  @Requires('relatives', 'edit')
  @Returns(relativeDetailSchema)
  edit(
    @CurrentAccess() access: Access,
    @ValidParams(relativeParamsSchema) params: RelativeParams,
    @ValidBody(relativeEditSchema) record: RelativeEdit,
    @RequestId() requestId: string,
  ): Promise<RelativeDetail> {
    return this.relatives.edit(access, params.id, record, requestId);
  }

  /**
   * Merges the other record into one (`edge/close-relatives`, row 3; task
   * 2.5b-1): the Academic Vice Principal in the branch, the Super Admin
   * across branches.
   */
  @Post('relatives/:id/merge')
  @HttpCode(200)
  @Requires('relatives', 'edit')
  @Returns(relativeDetailSchema)
  merge(
    @CurrentAccess() access: Access,
    @ValidParams(relativeParamsSchema) params: RelativeParams,
    @ValidBody(relativeMergeSchema) input: RelativeMerge,
    @RequestId() requestId: string,
  ): Promise<RelativeDetail> {
    return this.relatives.merge(access, params.id, input, requestId);
  }

  /** The Principal's logged show of workplace and email (decision 5). */
  @Post('relatives/:id/show')
  @HttpCode(200)
  @Requires('relatives', 'view')
  @Returns(relativeIdentitySchema)
  show(
    @CurrentAccess() access: Access,
    @ValidParams(relativeParamsSchema) params: RelativeParams,
    @RequestId() requestId: string,
  ): Promise<RelativeIdentity> {
    return this.relatives.show(access, params.id, requestId);
  }

  /** The student's Relatives tab. */
  @Get('students/:id/relatives')
  @Requires('student_contact', 'view')
  @Returns(studentRelativesSchema)
  ofStudent(
    @CurrentAccess() access: Access,
    @ValidParams(studentParamsSchema) params: StudentParams,
  ): Promise<StudentRelatives> {
    return this.relatives.ofStudent(access, params.id);
  }

  @Post('students/:id/relatives')
  @Requires('students', 'edit')
  @Returns(studentRelativesSchema, 201)
  link(
    @CurrentAccess() access: Access,
    @ValidParams(studentParamsSchema) params: StudentParams,
    @ValidBody(relativeLinkInputSchema) input: RelativeLinkInput,
    @RequestId() requestId: string,
  ): Promise<StudentRelatives> {
    return this.relatives.link(access, params.id, input, requestId);
  }

  /**
   * The preview of a change of the main contact (task 11.32; `04`, Change
   * responsible): the brothers and sisters "for them too" moves, and the
   * warning of those left with another responsible relative.
   */
  @Post('students/:id/relatives/responsible/preview')
  @HttpCode(200)
  @Requires('students', 'edit')
  @Returns(responsiblePreviewSchema)
  responsiblePreview(
    @CurrentAccess() access: Access,
    @ValidParams(studentParamsSchema) params: StudentParams,
    @ValidBody(responsiblePreviewInputSchema) input: ResponsiblePreviewInput,
  ): Promise<ResponsiblePreview> {
    return this.responsible.preview(access, params.id, input.relativeId);
  }

  /** "Change responsible" (task 11.32; `04`, Change responsible). */
  @Post('students/:id/relatives/responsible')
  @HttpCode(200)
  @Requires('students', 'edit')
  @Returns(studentRelativesSchema)
  changeResponsible(
    @CurrentAccess() access: Access,
    @ValidParams(studentParamsSchema) params: StudentParams,
    @ValidBody(responsibleChangeSchema) input: ResponsibleChange,
    @RequestId() requestId: string,
  ): Promise<StudentRelatives> {
    return this.responsible.change(access, params.id, input, requestId);
  }

  @Patch('students/:id/relatives/:relativeId')
  @Requires('students', 'edit')
  @Returns(studentRelativesSchema)
  editLink(
    @CurrentAccess() access: Access,
    @ValidParams(studentRelativeParamsSchema) params: StudentRelativeParams,
    @ValidBody(relativeLinkEditSchema) input: RelativeLinkEdit,
    @RequestId() requestId: string,
  ): Promise<StudentRelatives> {
    return this.relatives.editLink(access, params.id, params.relativeId, input, requestId);
  }

  @Post('students/:id/relatives/:relativeId/unlink')
  @HttpCode(200)
  @Requires('students', 'edit')
  @Returns(studentRelativesSchema)
  unlink(
    @CurrentAccess() access: Access,
    @ValidParams(studentRelativeParamsSchema) params: StudentRelativeParams,
    @ValidBody(relativeUnlinkSchema) input: RelativeUnlink,
    @RequestId() requestId: string,
  ): Promise<StudentRelatives> {
    return this.relatives.unlink(access, params.id, params.relativeId, input, requestId);
  }
}
