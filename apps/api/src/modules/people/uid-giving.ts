import { Injectable } from '@nestjs/common';
import { UID_SET_LOW, uidSetWritten, type UidSetList, type UidWaiting } from '@sodiq/shared';
import { sql } from 'kysely';
import { transactionMoment, Transactions, type Transaction } from '../../database/transactions.js';
import { Audit } from '../audit/audit.service.js';
import type { Access } from '../access/permission.guard.js';
import { Notifications } from '../notifications/notifications.service.js';
import { notFound } from '../setup/setup-refusals.js';

/** SQLSTATE 42501: the refusal of `student_uid_give` for a student of another branch. */
const INSUFFICIENT_PRIVILEGE = '42501';

/** What `student_uid_give` (db/migrations/0222) answers for one student. */
interface GivenRow {
  given_student: string;
  given_state: 'given' | 'set_full' | 'has_uid' | 'not_active' | 'contract' | 'class';
  given_uid: string | null;
  given_grade: number | null;
  given_left: number | null;
  given_tell: boolean;
}

/** One student's UID given by a save, as its caller may use it. */
export interface GivenUid {
  studentId: string;
  uid: string;
}

/**
 * The UIDs given by the system (docs/spec/04-people.md, UID sets; task 11.10, pull request
 * #479): "A student gets a UID when the record holds both a class and a contract with its
 * number and date, in the same save that completes them." Every save that can complete the
 * class, the contract or the active status calls `give` in its own transaction, after its
 * writes (plan decision 5): the create, the edit, the status changes that leave the student
 * active, the putting into a class, the acceptance of a branch move and the import.
 *
 * Lock order (review correction 2): `student_uid_give` locks the students FOR UPDATE by id,
 * then the sets they need by grade, then writes. A caller that already holds its students
 * FOR UPDATE (every placement and the edit lock them before their writes) keeps that order.
 */
@Injectable()
export class UidGiving {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    private readonly notifications: Notifications,
  ) {}

  /**
   * Gives a UID to each student named who is ready for one, in the order named (the import's
   * order of contract date, then of the file), with an audit entry each; tells the Super
   * Admins once when a set falls under 50. Answers the UIDs given.
   */
  async give(
    transaction: Transaction,
    access: Access,
    studentIds: readonly string[],
    requestId: string,
    importId?: string,
  ): Promise<GivenUid[]> {
    const ids = [...new Set(studentIds)];
    if (ids.length === 0) {
      return [];
    }
    // A student outside the branches of the transaction is refused by the function; every caller
    // has read the student through the branch filter first, so it answers 404 as they would.
    const found = await sql<GivenRow>`
      select * from student_uid_give(${ids}::uuid[])
    `
      .execute(transaction)
      .catch((error: unknown) => {
        if ((error as { code?: unknown }).code === INSUFFICIENT_PRIVILEGE) {
          throw notFound();
        }
        throw error;
      });
    const given: GivenUid[] = [];
    for (const row of found.rows) {
      if (row.given_state !== 'given' || row.given_uid === null || row.given_grade === null) {
        continue;
      }
      given.push({ studentId: row.given_student, uid: row.given_uid });
      const branch = await transaction
        .selectFrom('students')
        .select('branch_id')
        .where('id', '=', row.given_student)
        .executeTakeFirstOrThrow();
      await this.audit.record(transaction, {
        branchId: branch.branch_id,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'student.uid_given',
        record: { type: 'student', id: row.given_student },
        oldValue: { uid: null },
        // The numbers left in the set are the Super Admin's (the table): not in a branch entry.
        newValue: {
          uid: row.given_uid,
          grade: row.given_grade,
          ...(importId === undefined ? {} : { importId }),
        },
        requestId,
      });
      if (row.given_tell) {
        await this.tellSuperAdmins(transaction, row.given_grade, row.given_left ?? 0);
      }
    }
    return given;
  }

  /**
   * What a student without a UID waits for (`student_uid_waiting`): `04`, "says so on the
   * record". `null` with a UID, or for a student outside the branches of the transaction.
   */
  async waitingOf(transaction: Transaction, studentId: string): Promise<UidWaiting | null> {
    const found = await sql<{ waiting: UidWaiting | null }>`
      select student_uid_waiting(${studentId}::uuid) as waiting
    `.execute(transaction);
    return found.rows[0]?.waiting ?? null;
  }

  /** The table of the sets for the Super Admin (`04`, UID sets, The table). */
  list(): Promise<UidSetList> {
    return this.transactions.run([], async (transaction) => {
      const found = await sql<{
        grade: number;
        prefix: string;
        separator: string;
        last_number: number;
        numbers_left: number;
        low_told_at: Date | null;
      }>`select * from uid_sets_left()`.execute(transaction);
      return {
        sets: found.rows.map((row) => ({
          grade: row.grade,
          set: uidSetWritten(row.prefix, row.separator),
          lastGiven:
            row.last_number === 0
              ? null
              : `${row.prefix}${row.separator}${String(row.last_number).padStart(3, '0')}`,
          left: row.numbers_left,
          low: row.numbers_left < UID_SET_LOW,
          full: row.numbers_left === 0,
          toldAt: row.low_told_at === null ? null : row.low_told_at.toISOString(),
        })),
      };
    });
  }

  /**
   * "When a set has fewer than 50 numbers left the Super Admins are told once" (`04`): every
   * active Super Admin, by the rule of `super_admin_active_count` (`super_admin_accounts`, 0223;
   * plan decision 7). The sets are school-wide: no branch.
   */
  private async tellSuperAdmins(transaction: Transaction, grade: number, left: number) {
    const moment = await transactionMoment(transaction);
    const set = await transaction
      .selectFrom('uid_sets')
      .select(['prefix', 'separator'])
      .where('grade', '=', grade)
      .executeTakeFirstOrThrow();
    // The rule of `super_admin_active_count` (0027): in force, not locked, not left.
    const found = await sql<{ account_id: string }>`
      select account_id from super_admin_accounts(${moment})
    `.execute(transaction);
    const holders = found.rows;
    if (holders.length === 0) {
      return;
    }
    await this.notifications.send(transaction, {
      kind: 'people.uid_set_low',
      data: {
        grade: String(grade),
        set: uidSetWritten(set.prefix, set.separator),
        left: String(left),
      },
      branchId: null,
      to: holders.map((holder) => ({ accountId: holder.account_id, for: ['super_admin'] })),
    });
  }
}
