import { Injectable } from '@nestjs/common';
import {
  classDisplayName,
  PERMISSIONS,
  schoolDateOf,
  type ErrorDetail,
  type SchoolDate,
  type TransferDate,
  type TransferDateCreate,
  type TransferDateList,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { decide } from '../access/permission-check.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { schoolDaysOf } from '../classes/head-tutor-moves.js';
import { accountNames } from '../timetable/edit-lock.js';
import { notFound, refusingConstraints, refusingDuplicates } from './setup-refusals.js';

/** The refusals of the database for transfer dates (0221), by constraint. */
const TRANSFER_DATE_REFUSALS = {
  transfer_dates_past: 'transfer_date_past',
  transfer_dates_outside_year: 'transfer_date_outside_year',
  transfer_dates_has_moves: 'transfer_date_has_moves',
  // Faults of the service.
  transfer_dates_state: 'request_refused',
} as const;

interface DateRow {
  id: string;
  academicYearId: string;
  date: SchoolDate;
  addedBy: string;
  addedAt: Date;
}

/**
 * Transfer dates (docs/spec/03-school-setup.md, Transfer dates; task 11.62, pull request #477):
 * per branch and academic year, the only effective dates of a class move by the Head Tutor. Read
 * by `transfer_dates` `view` (the Super Admin, the Academic Vice Principal, the Head Tutor), added
 * and removed by `transfer_dates` `edit` (the first two). A date is a school day of the year's
 * calendar, today or later; a date on which a Head Tutor move is scheduled is not removed (the
 * guard of 0221 refuses again under the date's row lock). Every change is audited.
 */
@Injectable()
export class TransferDates {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
  ) {}

  list(access: Access, branchId: string, academicYearId?: string): Promise<TransferDateList> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const today = await todayOf(transaction, branchId);
      const yearId =
        academicYearId === undefined
          ? await currentYearOf(transaction, branchId)
          : (await yearOf(transaction, branchId, academicYearId)).id;
      const rows =
        yearId === null
          ? []
          : await transaction
              .selectFrom('transfer_dates')
              .select(['id', 'academic_year_id', 'on_date', 'added_by', 'added_at'])
              .where('branch_id', '=', branchId)
              .where('academic_year_id', '=', yearId)
              .where('removed_at', 'is', null)
              .orderBy('on_date')
              .execute();
      const dates = await answersOf(
        transaction,
        branchId,
        today,
        rows.map((row) => ({
          id: row.id,
          academicYearId: row.academic_year_id,
          date: row.on_date,
          addedBy: row.added_by,
          addedAt: row.added_at,
        })),
      );
      return {
        academicYearId: yearId,
        today,
        dates,
        canEdit:
          decide(
            { area: 'transfer_dates', action: 'edit', branch: 'request' },
            access.assignments,
            access.branchId,
            PERMISSIONS,
          ) !== undefined,
      };
    });
  }

  add(
    access: Access,
    branchId: string,
    input: TransferDateCreate,
    requestId: string,
  ): Promise<TransferDate> {
    return refusingConstraints(
      () =>
        refusingDuplicates(
          () =>
            this.transactions.run(access.branchIds, async (transaction) => {
              const year = await yearOf(transaction, branchId, input.academicYearId);
              if (input.date < year.startDate || input.date > year.endDate) {
                throw new ApiException('transfer_date_outside_year', 409);
              }
              const today = await todayOf(transaction, branchId);
              if (input.date < today) {
                throw new ApiException('transfer_date_past', 409);
              }
              if (!(await schoolDaysOf(transaction, branchId))(input.date)) {
                throw new ApiException('transfer_date_not_school_day', 409);
              }
              const moment = await transactionMoment(transaction);
              const row = await transaction
                .insertInto('transfer_dates')
                .values({
                  branch_id: branchId,
                  academic_year_id: year.id,
                  on_date: input.date,
                  added_by: access.accountId,
                  added_at: moment,
                })
                .returning('id')
                .executeTakeFirstOrThrow();
              await this.audit.record(transaction, {
                branchId,
                actorId: access.accountId,
                assignmentId: access.assignmentId,
                action: 'transfer_date.add',
                record: { type: 'transfer_date', id: row.id },
                newValue: { academicYearId: year.id, date: input.date },
                requestId,
              });
              const [answer] = await answersOf(transaction, branchId, today, [
                {
                  id: row.id,
                  academicYearId: year.id,
                  date: input.date,
                  addedBy: access.accountId,
                  addedAt: moment,
                },
              ]);
              if (answer === undefined) {
                throw new Error('The date just added has no answer.');
              }
              return answer;
            }),
          { transfer_dates_branch_date_key: 'date' },
        ),
      TRANSFER_DATE_REFUSALS,
    );
  }

  /** The removal; answers the list of the date's year after it. */
  async remove(
    access: Access,
    branchId: string,
    id: string,
    requestId: string,
  ): Promise<TransferDateList> {
    const yearId = await refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          // The date row first, `for no key update`: a Head Tutor move being inserted on it holds
          // it `for share` (0221), so the two meet here; then the moves are read after the lock.
          const row = await transaction
            .selectFrom('transfer_dates')
            .select(['id', 'academic_year_id', 'on_date', 'removed_at'])
            .where('id', '=', id)
            .where('branch_id', '=', branchId)
            .forNoKeyUpdate()
            .executeTakeFirst();
          if (row === undefined || row.removed_at !== null) {
            throw notFound();
          }
          const today = await todayOf(transaction, branchId);
          const scheduled = await scheduledMovesOn(transaction, branchId, row.on_date, today);
          if (scheduled.length > 0) {
            throw new ApiException('transfer_date_has_moves', 409, undefined, scheduled);
          }
          await transaction
            .updateTable('transfer_dates')
            .set({ removed_by: access.accountId, removed_at: await transactionMoment(transaction) })
            .where('id', '=', row.id)
            .execute();
          await this.audit.record(transaction, {
            branchId,
            actorId: access.accountId,
            assignmentId: access.assignmentId,
            action: 'transfer_date.remove',
            record: { type: 'transfer_date', id: row.id },
            oldValue: { academicYearId: row.academic_year_id, date: row.on_date },
            newValue: null,
            requestId,
          });
          return row.academic_year_id;
        }),
      TRANSFER_DATE_REFUSALS,
    );
    return this.list(access, branchId, yearId);
  }
}

/** Today in the branch's time zone at the moment of the transaction (plan decision 12). */
async function todayOf(transaction: Transaction, branchId: string): Promise<SchoolDate> {
  const branch = await transaction
    .selectFrom('branches')
    .select('time_zone')
    .where('id', '=', branchId)
    .executeTakeFirstOrThrow();
  return schoolDateOf(await transactionMoment(transaction), branch.time_zone);
}

async function currentYearOf(transaction: Transaction, branchId: string): Promise<string | null> {
  const row = await transaction
    .selectFrom('academic_years')
    .select('id')
    .where('branch_id', '=', branchId)
    .where('status', '=', 'current')
    .executeTakeFirst();
  return row?.id ?? null;
}

/** A year of the branch; another branch's or an unknown one is 404. */
async function yearOf(
  transaction: Transaction,
  branchId: string,
  id: string,
): Promise<{ id: string; startDate: SchoolDate; endDate: SchoolDate }> {
  const row = await transaction
    .selectFrom('academic_years')
    .select(['id', 'start_date', 'end_date'])
    .where('id', '=', id)
    .where('branch_id', '=', branchId)
    .executeTakeFirst();
  if (row === undefined) {
    throw notFound();
  }
  return { id: row.id, startDate: row.start_date, endDate: row.end_date };
}

/**
 * The Head Tutor moves scheduled on a date of the branch (not cancelled nor undone, dated after
 * today; correction 2 of the plan review), with the student and the class they go to, as the
 * refusal of a removal lists them.
 */
async function scheduledMovesOn(
  transaction: Transaction,
  branchId: string,
  date: SchoolDate,
  today: SchoolDate,
): Promise<ErrorDetail[]> {
  if (date <= today) {
    return [];
  }
  const rows = await transaction
    .selectFrom('student_moves')
    .innerJoin('students', 'students.id', 'student_moves.student_id')
    .innerJoin('classes', 'classes.id', 'student_moves.to_class_id')
    .select([
      'student_moves.id',
      'student_moves.student_id',
      'students.first_name',
      'students.last_name',
      'classes.grade',
      'classes.name',
    ])
    .where('student_moves.branch_id', '=', branchId)
    .where('student_moves.effective_on', '=', date)
    .where('student_moves.head_tutor_assignment_id', 'is not', null)
    .where('student_moves.cancelled_at', 'is', null)
    .where('student_moves.undone_at', 'is', null)
    .orderBy('students.last_name')
    .orderBy('students.first_name')
    .orderBy('student_moves.id')
    .execute();
  return rows.map((row) => ({
    path: '',
    code: 'transfer_date_has_moves',
    message: 'A Head Tutor move is scheduled on the date.',
    recordId: row.id,
    transferMove: {
      studentId: row.student_id,
      studentName: `${row.last_name} ${row.first_name}`,
      toClass: classDisplayName(row.grade, row.name),
    },
  }));
}

/** The dates as the list answers them: who added each, and its scheduled Head Tutor moves. */
async function answersOf(
  transaction: Transaction,
  branchId: string,
  today: SchoolDate,
  rows: readonly DateRow[],
): Promise<TransferDate[]> {
  if (rows.length === 0) {
    return [];
  }
  const names = await accountNames(transaction, [...new Set(rows.map((row) => row.addedBy))]);
  const counts = new Map(
    (
      await transaction
        .selectFrom('student_moves')
        .select(['effective_on', sql<number>`count(*)::int`.as('count')])
        .where('branch_id', '=', branchId)
        .where(
          'effective_on',
          'in',
          rows.map((row) => row.date),
        )
        .where('effective_on', '>', today)
        .where('head_tutor_assignment_id', 'is not', null)
        .where('cancelled_at', 'is', null)
        .where('undone_at', 'is', null)
        .groupBy('effective_on')
        .execute()
    ).map((row) => [row.effective_on, row.count]),
  );
  return rows.map((row) => ({
    id: row.id,
    academicYearId: row.academicYearId,
    date: row.date,
    scheduledMoves: counts.get(row.date) ?? 0,
    addedBy: names.has(row.addedBy) ? { name: names.get(row.addedBy) ?? '' } : null,
    addedAt: row.addedAt.toISOString(),
  }));
}
