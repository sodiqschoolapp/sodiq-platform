import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  rosterReportHandledSchema,
  rosterReportJournalParamsSchema,
  rosterReportParamsSchema,
  rosterReportSchema,
  rosterReportSendSchema,
  rosterReportsOpenSchema,
  rosterReportsQuerySchema,
  rosterReportsSchema,
  type RosterReport,
  type RosterReportHandled,
  type RosterReportJournalParams,
  type RosterReportParams,
  type RosterReports,
  type RosterReportsOpen,
  type RosterReportsQuery,
} from '@sodiq/shared';
import type { z } from 'zod';
import { RequestId } from '../../http/request-id.js';
import { Returns, ValidBody, ValidParams, ValidQuery } from '../../http/schemas.js';
import { Requires } from '../access/access.decorators.js';
import { CurrentAccess, type Access } from '../access/permission.guard.js';
import { RosterReportsService } from './roster-reports.service.js';

/**
 * Reports that a student is not in a group or class (task 11.56; `07`, Entering data: Not in this
 * group; `05`, Roster reports). `roster_reports`: `create` sends one from a lesson the person may
 * enter and reads the open ones of a journal the person may open (the rows marked "Reported");
 * `view` reads the list and a report, `edit` marks one handled or new, each in the reader's
 * subjects (decided in the route). 404 for an unknown or another branch's lesson, student, journal
 * or report first, then the refusals of scope.
 */
@Controller('journal')
export class RosterReportsController {
  constructor(private readonly reports: RosterReportsService) {}

  @Post('roster-reports')
  @Requires('roster_reports', 'create')
  @Returns(rosterReportSchema)
  send(
    @CurrentAccess() access: Access,
    @ValidBody(rosterReportSendSchema) body: z.output<typeof rosterReportSendSchema>,
    @RequestId() requestId: string,
  ): Promise<RosterReport> {
    return this.reports.send(access, body, requestId);
  }

  // The readers of the journal see "Reported" in its rows (the journal's own scope).
  @Get('journals/:journalId/roster-reports')
  @Requires('journal', 'view')
  @Returns(rosterReportsOpenSchema)
  open(
    @CurrentAccess() access: Access,
    @ValidParams(rosterReportJournalParamsSchema) params: RosterReportJournalParams,
  ): Promise<RosterReportsOpen> {
    return this.reports.openOf(access, params.journalId);
  }

  @Get('roster-reports')
  @Requires('roster_reports', 'view')
  @Returns(rosterReportsSchema)
  list(
    @CurrentAccess() access: Access,
    @ValidQuery(rosterReportsQuerySchema) query: RosterReportsQuery,
  ): Promise<RosterReports> {
    return this.reports.list(access, query.state);
  }

  @Get('roster-reports/:id')
  @Requires('roster_reports', 'view')
  @Returns(rosterReportSchema)
  one(
    @CurrentAccess() access: Access,
    @ValidParams(rosterReportParamsSchema) params: RosterReportParams,
  ): Promise<RosterReport> {
    return this.reports.one(access, params.id);
  }

  @Post('roster-reports/:id/handled')
  @HttpCode(200)
  @Requires('roster_reports', 'edit')
  @Returns(rosterReportSchema)
  mark(
    @CurrentAccess() access: Access,
    @ValidParams(rosterReportParamsSchema) params: RosterReportParams,
    @ValidBody(rosterReportHandledSchema) body: RosterReportHandled,
    @RequestId() requestId: string,
  ): Promise<RosterReport> {
    return this.reports.mark(access, params.id, body.handled, requestId);
  }
}
