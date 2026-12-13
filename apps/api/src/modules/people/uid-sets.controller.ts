import { Controller, Get } from '@nestjs/common';
import { uidSetListSchema, type UidSetList } from '@sodiq/shared';
import { Returns } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { UidGiving } from './uid-giving.js';

/**
 * The table of the UID sets (docs/spec/04-people.md, UID sets, The table: "The Super Admin sees
 * the table: each grade's set, the last number given and the numbers left"; task 11.10, pull
 * request #479): `uid_sets` `view`, the Super Admin alone, school-wide (no branch), approved by
 * the owner in chat on 13 December 2026. The sets change only by a change of the spec: no edit.
 */
@Controller('setup/uid-sets')
export class UidSetsController {
  constructor(private readonly giving: UidGiving) {}

  @Get()
  @Requires('uid_sets', 'view', { branch: 'none' })
  @Returns(uidSetListSchema)
  list(): Promise<UidSetList> {
    return this.giving.list();
  }
}
