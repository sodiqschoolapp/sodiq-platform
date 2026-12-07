import { Inject, Injectable } from '@nestjs/common';
import {
  clockMinutesOf,
  schoolDateOf,
  type NoticeRole,
  type RosterReport,
  type RosterReports,
  type RosterReportsOpen,
  type RosterReportState,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import { postHolders } from '../access/request-posts.js';
import { inSubjectScope, subjectsInScope } from '../access/subject-scope.js';
import { Audit } from '../audit/audit.service.js';
import { branchOf } from '../classes/classes.service.js';
import {
  Notifications,
  type NotificationRecipient,
} from '../notifications/notifications.service.js';
import { notFound, refusingConstraints } from '../setup/setup-refusals.js';
import {
  entryAssignment,
  entryStateOf,
  journalFactsOf,
  lockedLesson,
  orphanAssignmentOf,
  ownStaffOf,
  refuseState,
  teachesOrOwns,
} from './attendance-entry.js';
import { namedAccounts } from './cell-lines.query.js';
import { outToday } from './edit-window.js';
import { JournalGridReader } from './journal-grid.service.js';
import { staffNames } from './journal-grid.query.js';

/**
 * Reports that a student is not in a group or class (task 11.56; `07`, Entering data: Not in this
 * group; `05`, Roster reports; owner, 7 December 2026). Whoever may enter the lesson sends one,
 * also after the edit period; the Super Admin and the Academic Vice Principal read and mark every
 * report of the branch, a Head Teacher and a Senior Head Teacher those of own subjects. A report
 * changes nothing by itself and is never deleted; one is open per student and journal.
 */

/** A report as it is read for the list, before names. */
interface ReportRow {
  readonly id: string;
  readonly student_id: string;
  /** Empty when the student is now in another branch (the row filter hides the record). */
  readonly first_name: string | null;
  readonly last_name: string | null;
  readonly uid: string | null;
  readonly journal_id: string;
  readonly subject_id: string;
  readonly name_uz: string;
  readonly name_ru: string;
  readonly name_en: string;
  readonly class_id: string | null;
  readonly group_id: string | null;
  /** Empty once a forced delete removed the lesson; the date and start stay on the report. */
  readonly lesson_id: string | null;
  readonly lesson_date: string;
  readonly lesson_starts_at: Date | string;
  readonly sent_by_staff: string;
  readonly sent_at: Date | string;
  readonly message: string | null;
  readonly handled_at: Date | string | null;
  readonly handled_by: string | null;
}

const iso = (moment: Date | string): string => new Date(moment).toISOString();

@Injectable()
export class RosterReportsService {
  constructor(
    @Inject(Transactions) private readonly transactions: Transactions,
    @Inject(Audit) private readonly audit: Audit,
    @Inject(JournalGridReader) private readonly grids: JournalGridReader,
    @Inject(Notifications) private readonly notifications: Notifications,
  ) {}

  /**
   * Sends a report on a student of a lesson (`07`: "Whoever may enter the lesson may send it, also
   * after the edit period"). 404 for an unknown or another branch's lesson or student, then 403
   * `roster_report_scope` when the person may not enter the lesson, the lesson's state, 409
   * `roster_report_not_member` for a student not in its class or group on its date, 409
   * `roster_report_open` while one is open on the student and journal.
   */
  send(
    access: Access,
    input: { lessonId: string; studentId: string; message: string | null },
    requestId: string,
  ): Promise<RosterReport> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          const lesson = await lockedLesson(transaction, branchId, input.lessonId);
          const now = await transactionMoment(transaction);
          const branch = await transaction
            .selectFrom('branches')
            .select('time_zone')
            .where('id', '=', branchId)
            .executeTakeFirstOrThrow();
          const today = schoolDateOf(now, branch.time_zone);
          // The lesson's scope of entry (`enterableLesson` without the edit period and without a
          // correction: a corrector reports only from a lesson of their own).
          const staffId = await ownStaffOf(transaction, access.accountId);
          const facts = await journalFactsOf(transaction, branchId, lesson.journalId);
          const orphan =
            staffId === null
              ? null
              : await orphanAssignmentOf(transaction, lesson.id, staffId, now);
          if (
            staffId === null ||
            lesson.journalId === null ||
            (!teachesOrOwns(lesson, facts, staffId, today) && orphan === null) ||
            (await outToday(transaction, branchId, staffId, today))
          ) {
            throw new ApiException('roster_report_scope', 403);
          }
          // The student after the scope: a person who may not enter the lesson learns nothing of
          // the student named (`.claude/rules/api.md`).
          const student = await transaction
            .selectFrom('students')
            .select('id')
            .where('id', '=', input.studentId)
            .executeTakeFirst();
          if (student === undefined) throw notFound();
          refuseState(await entryStateOf(transaction, lesson, now));
          const { rows: member } = await sql<{ member: boolean }>`
            select lesson_student_member(${lesson.id}, ${student.id}) as member
          `.execute(transaction);
          if (member[0]?.member !== true) throw new ApiException('roster_report_not_member', 409);
          const open = await transaction
            .selectFrom('roster_reports')
            .select('id')
            .where('student_id', '=', student.id)
            .where('journal_id', '=', lesson.journalId)
            .where('handled_at', 'is', null)
            .executeTakeFirst();
          if (open !== undefined) throw new ApiException('roster_report_open', 409);
          const row = await transaction
            .insertInto('roster_reports')
            .values({
              branch_id: branchId,
              student_id: student.id,
              journal_id: lesson.journalId,
              lesson_id: lesson.id,
              // The trigger copies the date and the start from the lesson.
              lesson_date: lesson.date,
              lesson_starts_at: lesson.startsAt,
              sent_by: access.accountId,
              sent_by_staff: staffId,
              message: input.message,
              // The trigger writes the moment from the injected clock.
              sent_at: now,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          await this.audit.record(transaction, {
            branchId,
            actorId: access.accountId,
            assignmentId: entryAssignment(access),
            action: 'roster_report.send',
            record: { type: 'roster_report', id: row.id },
            newValue: {
              studentId: student.id,
              journalId: lesson.journalId,
              lessonId: lesson.id,
              message: input.message,
            },
            requestId,
          });
          const [report] = await this.reportsOf(transaction, branchId, { id: row.id });
          if (report === undefined) throw notFound();
          await this.notify(transaction, branchId, access.accountId, report, now);
          return report;
        }),
      { roster_reports_open_key: 'roster_report_open' },
    );
  }

  /**
   * The students of a journal with an open report (`07`: "the row shows 'Reported'"), for a
   * reader who may open the journal. 404 for an unknown or another branch's journal, 403
   * `journal_scope` for one the reader may not open.
   */
  openOf(access: Access, journalId: string): Promise<RosterReportsOpen> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const journal = await transaction
        .selectFrom('journals')
        .select(['id', 'academic_year_id'])
        .where('id', '=', journalId)
        .where('branch_id', '=', branchId)
        .executeTakeFirst();
      if (journal === undefined) throw notFound();
      const readable = await this.grids.readableIn(
        transaction,
        access,
        branchId,
        journal.academic_year_id,
      );
      if (!readable.some((one) => one.id === journal.id)) {
        throw new ApiException('journal_scope', 403);
      }
      const rows = await transaction
        .selectFrom('roster_reports')
        .select('student_id')
        .where('journal_id', '=', journal.id)
        .where('handled_at', 'is', null)
        .orderBy('student_id')
        .execute();
      return { studentIds: rows.map((row) => row.student_id) };
    });
  }

  /** The reports of the branch in the reader's subjects, the open ones first, newest first. */
  list(access: Access, state: RosterReportState | undefined): Promise<RosterReports> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const subjects = subjectsInScope(access);
      if (subjects !== 'all' && subjects.size === 0) return { reports: [] };
      return {
        reports: await this.reportsOf(transaction, branchId, {
          state,
          subjects: subjects === 'all' ? undefined : [...subjects],
        }),
      };
    });
  }

  /** One report: 404 for an unknown or another branch's, 403 for another subject's. */
  one(access: Access, id: string): Promise<RosterReport> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const [report] = await this.reportsOf(transaction, branchId, { id });
      if (report === undefined) throw notFound();
      if (inSubjectScope(access, report.subject.id) === undefined) {
        throw new ApiException('roster_report_subject', 403);
      }
      return report;
    });
  }

  /**
   * "Mark handled" and "Mark new" (`05`, Roster reports), audited. 409 `roster_report_state` when
   * it is in that state already; a report marked new while another on the student and journal is
   * open is refused with `roster_report_open`.
   */
  mark(access: Access, id: string, handled: boolean, requestId: string): Promise<RosterReport> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          const stored = await transaction
            .selectFrom('roster_reports')
            .innerJoin('journals', 'journals.id', 'roster_reports.journal_id')
            .select([
              'roster_reports.id',
              'roster_reports.handled_at',
              'roster_reports.student_id',
              'roster_reports.journal_id',
              'journals.subject_id',
            ])
            .where('roster_reports.id', '=', id)
            .where('roster_reports.branch_id', '=', branchId)
            .forUpdate('roster_reports')
            .executeTakeFirst();
          if (stored === undefined) throw notFound();
          const allowed = inSubjectScope(access, stored.subject_id);
          if (allowed === undefined) throw new ApiException('roster_report_subject', 403);
          if ((stored.handled_at !== null) === handled) {
            throw new ApiException('roster_report_state', 409);
          }
          await transaction
            .updateTable('roster_reports')
            .set(
              handled
                ? // The trigger writes the moment from the injected clock.
                  { handled_at: await transactionMoment(transaction), handled_by: access.accountId }
                : { handled_at: null, handled_by: null },
            )
            .where('id', '=', stored.id)
            .execute();
          await this.audit.record(transaction, {
            branchId,
            actorId: access.accountId,
            assignmentId: allowed.id,
            action: handled ? 'roster_report.handled' : 'roster_report.reopened',
            record: { type: 'roster_report', id: stored.id },
            oldValue: { studentId: stored.student_id, handled: !handled },
            newValue: { studentId: stored.student_id, handled },
            requestId,
          });
          const [report] = await this.reportsOf(transaction, branchId, { id: stored.id });
          if (report === undefined) throw notFound();
          return report;
        }),
      { roster_reports_open_key: 'roster_report_open' },
    );
  }

  /** The reports read with their names, of the branch named (the row filter aside). */
  private async reportsOf(
    transaction: Transaction,
    branchId: string,
    filter: {
      id?: string;
      state?: RosterReportState | undefined;
      subjects?: readonly string[] | undefined;
    },
  ): Promise<RosterReport[]> {
    let query = transaction
      .selectFrom('roster_reports as r')
      .innerJoin('journals as j', 'j.id', 'r.journal_id')
      .innerJoin('subjects as s', 's.id', 'j.subject_id')
      // A student now in another branch is hidden by the row filter: the report stays listed and
      // can be marked, without the name.
      .leftJoin('students as st', 'st.id', 'r.student_id')
      .select([
        'r.id',
        'r.student_id',
        'st.first_name',
        'st.last_name',
        'st.uid',
        'r.journal_id',
        'j.subject_id',
        's.name_uz',
        's.name_ru',
        's.name_en',
        'j.class_id',
        'j.group_id',
        'r.lesson_id',
        'r.lesson_date',
        'r.lesson_starts_at',
        'r.sent_by_staff',
        'r.sent_at',
        'r.message',
        'r.handled_at',
        'r.handled_by',
      ])
      .where('r.branch_id', '=', branchId);
    if (filter.id !== undefined) query = query.where('r.id', '=', filter.id);
    if (filter.state === 'open') query = query.where('r.handled_at', 'is', null);
    if (filter.state === 'handled') query = query.where('r.handled_at', 'is not', null);
    if (filter.subjects !== undefined) {
      if (filter.subjects.length === 0) return [];
      query = query.where('j.subject_id', 'in', filter.subjects);
    }
    const rows: ReportRow[] = await query
      .orderBy(sql`r.handled_at is null`, 'desc')
      .orderBy('r.sent_at', 'desc')
      .orderBy('r.id')
      .execute();
    if (rows.length === 0) return [];
    const branch = await transaction
      .selectFrom('branches')
      .select('time_zone')
      .where('id', '=', branchId)
      .executeTakeFirstOrThrow();
    const classIds = rows.flatMap((row) => (row.class_id === null ? [] : [row.class_id]));
    const groupIds = rows.flatMap((row) => (row.group_id === null ? [] : [row.group_id]));
    const classes =
      classIds.length === 0
        ? []
        : await transaction
            .selectFrom('classes')
            .select(['id', 'grade', 'name'])
            .where('id', 'in', classIds)
            .execute();
    const groups =
      groupIds.length === 0
        ? []
        : await transaction
            .selectFrom('groups')
            .select(['id', 'name'])
            .where('id', 'in', groupIds)
            .execute();
    const unitName = new Map<string, string>([
      ...classes.map((one) => [one.id, `${String(one.grade)} ${one.name}`] as const),
      ...groups.map((one) => [one.id, one.name] as const),
    ]);
    const senders = await staffNames(
      transaction,
      rows.map((row) => row.sent_by_staff),
    );
    const handlers = await namedAccounts(
      transaction,
      rows.map((row) => row.handled_by),
    );
    return rows.map((row) => {
      const unitId = row.class_id ?? row.group_id ?? '';
      return {
        id: row.id,
        student: {
          id: row.student_id,
          name:
            row.last_name === null || row.first_name === null
              ? null
              : `${row.last_name} ${row.first_name}`.trim(),
          uid: row.uid,
        },
        unit: {
          kind: row.class_id === null ? ('group' as const) : ('class' as const),
          id: unitId,
          name: unitName.get(unitId) ?? '',
        },
        subject: {
          id: row.subject_id,
          names: { uz: row.name_uz, ru: row.name_ru, en: row.name_en },
        },
        journalId: row.journal_id,
        lesson: {
          id: row.lesson_id,
          date: row.lesson_date,
          start: clockMinutesOf(new Date(row.lesson_starts_at), branch.time_zone),
        },
        sentBy: { staffId: row.sent_by_staff, name: senders.get(row.sent_by_staff) ?? '' },
        sentAt: iso(row.sent_at),
        message: row.message,
        handledAt: row.handled_at === null ? null : iso(row.handled_at),
        handledBy: row.handled_by === null ? null : (handlers.get(row.handled_by) ?? null),
      };
    });
  }

  /**
   * `05`, Roster reports: "A new report notifies the Academic Vice Principal and the Head Teachers
   * of the subject", in force now; never the sender.
   */
  private async notify(
    transaction: Transaction,
    branchId: string,
    senderId: string,
    report: RosterReport,
    now: Date,
  ): Promise<void> {
    const holders = await postHolders(transaction, branchId, report.subject.id, now);
    const roles = new Map<string, NoticeRole[]>();
    for (const holder of holders) {
      if (holder.post === 'super_admin' || holder.accountId === senderId) continue;
      roles.set(holder.accountId, [...(roles.get(holder.accountId) ?? []), holder.post]);
    }
    if (roles.size === 0) return;
    const to: NotificationRecipient[] = [...roles].map(([accountId, posts]) => ({
      accountId,
      for: posts,
    }));
    await this.notifications.send(transaction, {
      kind: 'roster.reported',
      data: {
        sender: report.sentBy.name === '' ? '—' : report.sentBy.name,
        student: report.student.name ?? '—',
        unit: report.unit.name === '' ? '—' : report.unit.name,
        date: report.lesson.date,
      },
      branchId,
      to,
    });
  }
}
