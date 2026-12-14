import { Controller, Get } from '@nestjs/common';
import {
  cardKeyParamsSchema,
  studentCardSchema,
  type CardKeyParams,
  type StudentCard,
} from '@sodiq/shared';
import { ClientAddress } from '../../http/client-address.js';
import type { PhotoFile } from '../../http/photo-file.js';
import { Returns, ReturnsPhoto, ValidParams } from '../../http/schemas.js';
import { Public } from '../auth/session.guard.js';
import { StudentCardPage } from './student-card-page.service.js';

/**
 * The student card page without sign-in (docs/spec/04-people.md, Student cards; `02`, the routes
 * without sign-in: "the student card page, which shows only what `04`, Student cards, names, for
 * a key that cannot be guessed"; task 11.64, pull request #482). Both routes are in
 * `PUBLIC_ROUTES`. Every key that does not work is answered `card_not_valid`.
 */
@Controller('student-cards')
export class StudentCardPageController {
  constructor(private readonly page: StudentCardPage) {}

  /** The card. */
  @Get(':key')
  @Public()
  @Returns(studentCardSchema)
  open(
    @ValidParams(cardKeyParamsSchema) params: CardKeyParams,
    @ClientAddress() address: string,
  ): Promise<StudentCard> {
    return this.page.open(params.key, address);
  }

  /** The photo of the card's student, only through the card's key. */
  @Get(':key/photo')
  @Public()
  @ReturnsPhoto()
  photo(
    @ValidParams(cardKeyParamsSchema) params: CardKeyParams,
    @ClientAddress() address: string,
  ): Promise<PhotoFile> {
    return this.page.photo(params.key, address);
  }
}
