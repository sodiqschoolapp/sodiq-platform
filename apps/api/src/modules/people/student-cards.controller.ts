import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  cardLinkChangeSchema,
  cardLinkSchema,
  cardLinksMadeSchema,
  cardQrCodesSchema,
  cardStudentsSchema,
  studentCardLinkSchema,
  studentParamsSchema,
  type CardLink,
  type CardLinkChange,
  type CardLinksMade,
  type CardQrCodes,
  type CardStudents,
  type StudentCardLink,
  type StudentParams,
} from '@sodiq/shared';
import { RequestId } from '../../http/request-id.js';
import {
  Returns,
  ReturnsFile,
  ReturnsNothing,
  ValidBody,
  ValidParams,
} from '../../http/schemas.js';
import type { XlsxFile } from '../../http/xlsx.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { StudentCards } from './student-cards.service.js';

/**
 * The card links of students (docs/spec/04-people.md, Student cards; task 11.64, pull request
 * #482): the area `student_cards` of the Super Admin and the Academic Vice Principal, for the
 * branch of the request.
 */
@Controller('people')
export class StudentCardsController {
  constructor(private readonly cards: StudentCards) {}

  /** "Card links" for the ticked students: made, kept, not active. */
  @Post('student-cards')
  @Requires('student_cards', 'create')
  @Returns(cardLinksMadeSchema, 201)
  make(
    @CurrentAccess() access: Access,
    @ValidBody(cardStudentsSchema) body: CardStudents,
    @RequestId() requestId: string,
  ): Promise<CardLinksMade> {
    return this.cards.make(access, body.studentIds, requestId);
  }

  /** The QR codes' rows of the ticked students; the browser draws and zips them. */
  @Post('student-cards/qr-codes')
  @Requires('student_cards', 'export')
  // A read of rows the browser draws: nothing is created.
  @HttpCode(200)
  @Returns(cardQrCodesSchema)
  qrCodes(
    @CurrentAccess() access: Access,
    @ValidBody(cardStudentsSchema) body: CardStudents,
    @RequestId() requestId: string,
  ): Promise<CardQrCodes> {
    return this.cards.qrCodes(access, body.studentIds, requestId);
  }

  /** The Excel list of the ticked students' links. */
  @Post('student-cards/list')
  @Requires('student_cards', 'export')
  @ReturnsFile()
  list(
    @CurrentAccess() access: Access,
    @ValidBody(cardStudentsSchema) body: CardStudents,
    @RequestId() requestId: string,
  ): Promise<XlsxFile> {
    return this.cards.list(access, body.studentIds, requestId);
  }

  /** The student's live link for the profile's Overview, or none. */
  @Get('students/:id/card-link')
  @Requires('student_cards', 'view')
  @Returns(studentCardLinkSchema)
  async read(
    @CurrentAccess() access: Access,
    @ValidParams(studentParamsSchema) params: StudentParams,
  ): Promise<StudentCardLink> {
    return { link: await this.cards.read(access, params.id) };
  }

  /** "Replace link": a new link, the old one switched off at once. */
  @Post('students/:id/card-link/replace')
  @Requires('student_cards', 'edit')
  @Returns(cardLinkSchema, 201)
  replace(
    @CurrentAccess() access: Access,
    @ValidParams(studentParamsSchema) params: StudentParams,
    @ValidBody(cardLinkChangeSchema) body: CardLinkChange,
    @RequestId() requestId: string,
  ): Promise<CardLink> {
    return this.cards.replace(access, params.id, body.linkId, requestId);
  }

  /** "Switch off": the link ends with no new one. */
  @Post('students/:id/card-link/switch-off')
  @Requires('student_cards', 'edit')
  @ReturnsNothing()
  switchOff(
    @CurrentAccess() access: Access,
    @ValidParams(studentParamsSchema) params: StudentParams,
    @ValidBody(cardLinkChangeSchema) body: CardLinkChange,
    @RequestId() requestId: string,
  ): Promise<void> {
    return this.cards.switchOff(access, params.id, body.linkId, requestId);
  }
}
