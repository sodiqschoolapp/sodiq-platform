import { Controller, Get } from '@nestjs/common';
import {
  tutorContactsQuerySchema,
  tutorContactsSchema,
  type TutorContacts,
  type TutorContactsQuery,
} from '@sodiq/shared';
import { Returns, ValidQuery } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { TutorContactsReader } from './tutor-contacts.service.js';

/**
 * The Tutor of the class and their phone, for the teachers of the class (task
 * 11.47): the line under a journal's title and in a lesson's details. The
 * guard lets in the roles of `tutor_contacts`; the reader decides the classes
 * for the person on every request. Not open to integration keys.
 */
@Controller('classes')
export class TutorContactsController {
  constructor(private readonly reader: TutorContactsReader) {}

  @Get('tutor-contacts')
  @Requires('tutor_contacts', 'view')
  @Returns(tutorContactsSchema)
  read(
    @CurrentAccess() access: Access,
    @ValidQuery(tutorContactsQuerySchema) query: TutorContactsQuery,
  ): Promise<TutorContacts> {
    return this.reader.read(access, query);
  }
}
