import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import {
  PERMISSIONS,
  type AuditAction,
  type ClassNotRestored,
  type ErrorCode,
  type StudentCancelLeaving,
  type StudentCancelReturn,
  type StudentDelete,
  type StudentDetail,
  type JournalEntriesChoice,
  type StudentLeaving,
  type StudentRestore,
  type StudentReturn,
  type StudentUndoLeaving,
} from '@sodiq/shared';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import type { JsonValue } from '../../database/types.generated.js';
import { ApiException } from '../../http/api-exception.js';
import { studentCellCount } from '../journal/cells.js';
import { decide } from '../access/permission-check.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { UidGiving } from './uid-giving.js';
import {
  applyMembershipPlan,
  classesInService,
  membershipsOf,
  MEMBERSHIP_REFUSALS,
  studentVersion,
  versionCounts,
} from '../classes/class-membership-rows.js';
import {
  CLASS_PATH_GROUP_REFUSALS,
  cutGroupRows,
  groupMembershipsOf,
  withdrawGroupRows,
  type GroupRowEnded,
} from '../classes/group-membership-rows.js';
import { planMemberships, type StoredMembership } from '../classes/membership-plan.js';
import {
  CLASS_GROUP_REFUSALS,
  coverClassRows,
  groupAnswersOf,
  refuseForeignAnswerGroups,
  lockClassGroups,
  lockPlacementGroups,
  type GroupRowWritten,
} from '../classes/class-groups.js';
import {
  lockPlacementStudents,
  planPlacement,
  readPlacementClass,
  writePlacement,
  type PlacementClass,
} from '../classes/class-placement.js';
import { lockOpenQuarters } from '../setup/closed-quarters.js';
import { notFound } from '../setup/setup-refusals.js';
import { atClassFields, classLeft, groupsLeavingCut } from './return-class.js';
import {
  holdsData,
  planCancelLeaving,
  planCancelReturn,
  planLeaving,
  planRestore,
  planReturn,
  planUndoLeaving,
  returnCauseOf,
  type StoredStudentStatus,
  type StudentStatusOutcome,
  type StudentStatusPlan,
} from './student-status.js';
import { cancelledOf, MOVE_REFUSALS, movesOf } from '../classes/student-moves.js';
import { linkValueOf, RelativeWrites } from './relative-writes.js';
import { BRANCH_MOVE_REFUSALS, branchMovesOf } from './branch-moves.js';
import { Students } from './students.service.js';
import { exemptionsFollowLeaving } from '../journal/exemption-follow.js';
import { cardLinksForAudit } from './student-cards.query.js';
import {
  followJournal,
  giveBack,
  journalEntriesRefusal,
  lockStudentEntries,
  refuseForeignSeen,
  settle,
  voidedByLeaving,
  type JournalEffects,
  type JournalFollow,
  type JournalGiveBack,
} from '../journal/journal-entries.js';

const CHECK_VIOLATION = '23514';
const EXCLUSION_VIOLATION = '23P01';
const FOREIGN_KEY_VIOLATION = '23503';

/**
 * The keys to `students` of tables of student data (task 6.1a; 0108), and the
 * marks a forced delete keeps for their restore (task 6.1b-2, decision 7;
 * `student_forced_cells`, 0111).
 */
const DATA_KEYS: Readonly<Record<string, true>> = {
  journal_cells_student_fkey: true,
  student_forced_cells: true,
  // Task 6.3: the reasons of absence (0113).
  student_absence_reasons_student_fkey: true,
  // Task 8.2: rating entries and comments (0120).
  journal_rating_entries_student_fkey: true,
  journal_comments_student_fkey: true,
  // Task 8.5: exemptions and their branch-move offers (0123; edge/students-classes-groups,
  // "A student is created twice by mistake": no delete with an exemption).
  exemptions_student_fkey: true,
  exemption_move_offers_student_fkey: true,
  // Task 11.53: the notes on a student (0211).
  student_notes_student_fkey: true,
  // Task 11.56: the roster reports on a student (0213).
  roster_reports_student_fkey: true,
};

/** The database guards of 0033 and 0045 and the refusal each gives. */
const GUARDS: Readonly<Record<string, ErrorCode>> = {
  student_statuses_closed_year: 'date_in_closed_year',
  students_delete_guard: 'student_has_data',
  // Task 3.1b: a class row cut or written back by the change, a return's grade.
  ...MEMBERSHIP_REFUSALS,
  // Task 3.2b: the group rows follow the class rows; the containment answers a fault only.
  ...CLASS_PATH_GROUP_REFUSALS,
  // Task 3.2c: a class row written back needs its groups; a fault only.
  ...CLASS_GROUP_REFUSALS,
  // Task 3.3a: a leaving cancels the scheduled moves it comes before.
  ...MOVE_REFUSALS,
  // Task 3.3c: a leaving cancels an open release; no status of the new
  // branch is dated before the move (decision 12).
  ...BRANCH_MOVE_REFUSALS,
  // Task 8.5 (decision 14): a leaving taken back gives back the exemptions it cut; one entered
  // since over those days refuses it (spec review of the code, note 3).
  exemption_spans_no_overlap: 'student_status_exemption_overlap',
  // Task 9.2b (From 2.4b-1, pull request #68): a status row, or a class or group row the change
  // cuts or writes back, dated in a closed quarter (0133); after the maps above, so the class
  // and group rows of the change answer the change's own code.
  quarters_closed: 'date_in_closed_quarter',
};

/** Runs work; a guard of 0033 that refused becomes its 409. */
async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const failure = error as { code?: unknown; constraint?: unknown };
    // Task 6.1a (From 2.4b-1): the tables of student data reference the
    // student with no action, so their key refuses the delete of a student
    // with data, whatever the branch filter sees.
    if (
      failure.code === FOREIGN_KEY_VIOLATION &&
      typeof failure.constraint === 'string' &&
      Object.hasOwn(DATA_KEYS, failure.constraint)
    ) {
      throw new ApiException('student_has_data', 409);
    }
    const code =
      (failure.code === CHECK_VIOLATION || failure.code === EXCLUSION_VIOLATION) &&
      typeof failure.constraint === 'string' &&
      Object.hasOwn(GUARDS, failure.constraint)
        ? GUARDS[failure.constraint]
        : undefined;
    if (code === undefined) {
      throw error;
    }
    throw new ApiException(code, 409);
  }
}

/** Plain data for an audit entry: dates as text, no class instances. */
const asJson = (value: unknown): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;

function branchOf(access: Access): string {
  if (access.branchId === null) {
    throw new Error('A student route works for the branch of the request.');
  }
  return access.branchId;
}

/** The class read by `before`; `also` runs only after it. */
function placedBy(placement: PlacementClass | undefined): PlacementClass {
  if (placement === undefined) {
    throw new Error('The class of the change is read before the change.');
  }
  return placement;
}

/** The leaving a return ends: the inactive row it cuts and its first inactive day. */
function leavingEnded(context: {
  rows: readonly StoredStudentStatus[];
  outcome: StudentStatusPlan;
}): { id: string; from: string } | null {
  const cut = context.outcome.cuts[0];
  const row = cut === undefined ? undefined : context.rows.find((one) => one.id === cut.id);
  return row === undefined ? null : { id: row.id, from: row.validFrom };
}

/** What a status route adds to the plan: the audit entry, and any other write of the change. */
interface StatusChange {
  action: AuditAction;
  version: number;
  plan: (rows: readonly StoredStudentStatus[], today: string) => StudentStatusOutcome;
  newValue: Record<string, unknown>;
  reason: string | null;
  /** The assignment that allowed a part of the change, when it is not the first that permits the route. */
  allowedBy?: { id?: string };
  /** The entries voided with a reason when the change leaves journal entries behind (task 8.6). */
  journalEntries?: JournalEntriesChoice | undefined;
  /** Read before the student is locked and before any write (the class of a return, task 3.3b). */
  before?: (transaction: Transaction) => Promise<void>;
  /**
   * Refuses the change to a role that may not make this part of it, from the
   * status rows read under the student's lock, before the version check and
   * the plan's refusals (the cancel of a restore, task 3.6b-2).
   */
  allow?: (rows: readonly StoredStudentStatus[]) => void;
  /**
   * Writes of the change besides the status rows (the contract, grade and
   * class of a return), after them; what it answers joins the audit entry
   * and the answer.
   */
  also?: (
    transaction: Transaction,
    context: { rows: readonly StoredStudentStatus[]; outcome: StudentStatusPlan },
  ) => Promise<ChangeAlso | undefined>;
}

/** What the class of a return or a restore adds to the audit entry and to the answer. */
interface ChangeAlso {
  newValue: Record<string, unknown>;
  groupsPlaced: { studentId: string; groupId: string; subjectId: string }[];
}

/**
 * Leaving, return and delete of a student (docs/spec/04-people.md, Movements;
 * edge/students-classes-groups; task 2.4b-1, pull request #68). Every change
 * locks the student row first, reads the status rows after the lock, refuses
 * a change made on an older state (`student_changed`, edge: "The second one
 * gets \"student changed, reload\""), plans with the pure functions of
 * `student-status.ts` and writes its rows and its audit entry in one
 * transaction. "Today" is the transaction moment of the injected clock in the
 * branch's time zone. A date in a closed academic year is refused by the
 * database (0033).
 */
@Injectable()
export class StudentStatuses {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    private readonly students: Students,
    private readonly relatives: RelativeWrites,
    private readonly uids: UidGiving,
  ) {}

  /** Leaving the school: the last day and a reason; scheduled when the last day is today or later. */
  leave(
    access: Access,
    id: string,
    input: StudentLeaving,
    requestId: string,
  ): Promise<StudentDetail> {
    return this.change(access, id, requestId, {
      action: 'student.leave',
      version: input.version,
      plan: (rows, today) => planLeaving(rows, input.lastDay, input.reason, today),
      newValue: { lastDay: input.lastDay },
      reason: input.reason,
      journalEntries: input.journalEntries,
    });
  }

  /** The cancel of a scheduled leaving. */
  cancelLeaving(
    access: Access,
    id: string,
    input: StudentCancelLeaving,
    requestId: string,
  ): Promise<StudentDetail> {
    return this.change(access, id, requestId, {
      action: 'student.leave_cancelled',
      version: input.version,
      plan: (rows, today) => planCancelLeaving(rows, today),
      newValue: {},
      reason: null,
    });
  }

  /** "Undo leaving" of a leaving in force, with a reason. */
  undoLeaving(
    access: Access,
    id: string,
    input: StudentUndoLeaving,
    requestId: string,
  ): Promise<StudentDetail> {
    return this.change(access, id, requestId, {
      action: 'student.leave_undone',
      version: input.version,
      plan: (rows, today) => planUndoLeaving(rows, input.reason, today),
      newValue: {},
      reason: input.reason,
    });
  }

  /**
   * Coming back from the Inactive list with a new contract, into the grade
   * the student returns to (decision 7) and into a class from the return date
   * (task 3.3b: `04`, Movements, "is placed in a class from the return
   * date"); the UID and every earlier row and contract stay.
   */
  returnStudent(
    access: Access,
    id: string,
    input: StudentReturn,
    requestId: string,
  ): Promise<StudentDetail> {
    const branchId = branchOf(access);
    let placement: PlacementClass | undefined;
    let nextYear: string | null = null;
    return atClassFields(() =>
      this.students.refusingTaken(access, () =>
        this.change(access, id, requestId, {
          action: 'student.return',
          version: input.version,
          before: async (transaction) => {
            placement = await this.classOfBody(transaction, branchId, input.classId);
            await refuseForeignAnswerGroups(transaction, input.groups, input.notPlaced);
            nextYear = await this.nextYearStart(transaction, branchId);
          },
          plan: (rows, today) => planReturn(rows, input.from, input.reason, today, nextYear),
          newValue: {
            from: input.from,
            grade: input.grade,
            contract: input.contract,
            classId: input.classId,
          },
          reason: input.reason,
          journalEntries: input.journalEntries,
          also: async (transaction, context) => {
            // The grade of a return is part of the return (`04`, Movements), under
            // `archive`; the Super Admin and the Academic Vice Principal hold both
            // `archive` and `edit` of `students`, and a test pins it.
            await transaction
              .updateTable('students')
              .set({ grade: input.grade })
              .where('id', '=', id)
              .execute();
            // A return cancelled and made again names the same paper contract: when
            // the newest row (the student's current contract) is the one this
            // return names, nothing is added twice; otherwise the return adds its
            // contract, also the row of "no contract", so the newest row is
            // always what the last return named. A contract with a number is the
            // same by its number, ignoring case; one without, by its date
            // (owner, 24 November 2026; 0182).
            const number = input.contract?.number ?? null;
            const signedOn = input.contract?.signedOn ?? null;
            const newest = await transaction
              .selectFrom('student_contracts')
              .select(['number', 'signed_on'])
              .where('student_id', '=', id)
              .orderBy('id', 'desc')
              .limit(1)
              .executeTakeFirst();
            const same =
              newest !== undefined &&
              (number !== null
                ? newest.number?.toUpperCase() === number.toUpperCase()
                : newest.number === null && newest.signed_on === signedOn);
            if (!same) {
              await transaction
                .insertInto('student_contracts')
                .values({ student_id: id, branch_id: branchId, number, signed_on: signedOn })
                .execute();
            }
            return this.placeBack(transaction, access, requestId, id, placedBy(placement), {
              from: input.from,
              cause: 'return',
              leaving: leavingEnded(context),
              confirmLanguage: input.confirmLanguage === true,
              groups: input.groups,
              notPlaced: input.notPlaced,
            });
          },
        }),
      ),
    );
  }

  /**
   * The Super Admin's restore of a graduated student, with a reason, into a
   * class (edge: "restores the student to active with a class and a reason";
   * task 3.3b): the student takes the class's grade (decision 6). No
   * confirmation of the language is asked (correction to decision 2).
   */
  restore(
    access: Access,
    id: string,
    input: StudentRestore,
    requestId: string,
  ): Promise<StudentDetail> {
    const branchId = branchOf(access);
    let placement: PlacementClass | undefined;
    let nextYear: string | null = null;
    // Task 11.29: a chosen group of another branch or an unknown one is 404 before the state.
    return this.transactions
      .run(access.branchIds, (transaction) =>
        refuseForeignAnswerGroups(transaction, input.groups, input.notPlaced),
      )
      .then(() =>
        atClassFields(() =>
          this.change(access, id, requestId, {
            action: 'student.graduate_restored',
            version: input.version,
            before: async (transaction) => {
              placement = await this.classOfBody(transaction, branchId, input.classId);
              nextYear = await this.nextYearStart(transaction, branchId);
            },
            plan: (rows, today) => planRestore(rows, input.from, input.reason, today, nextYear),
            newValue: { from: input.from, classId: input.classId },
            reason: input.reason,
            also: async (transaction) => {
              const named = placedBy(placement);
              // The grade of the class (decision 6), under `student_graduates`
              // `edit`; the Super Admin also holds `students` `edit`, and a test
              // pins it. `students_grade_class` (0045) checks it.
              await transaction
                .updateTable('students')
                .set({ grade: named.grade })
                .where('id', '=', id)
                .execute();
              const placed = await this.placeBack(transaction, access, requestId, id, named, {
                from: input.from,
                cause: 'restore',
                leaving: null,
                confirmLanguage: false,
                groups: input.groups,
                notPlaced: input.notPlaced,
              });
              return { ...placed, newValue: { grade: named.grade, ...placed.newValue } };
            },
          }),
        ),
      );
  }

  /**
   * The first day of the branch's next planned academic year: the earliest
   * year with status `planned` that starts after today, today read from the
   * transaction moment (task 3.6b-2, decision 7; owner's answer L170). The one
   * future date a return or a restore may take; `null` when there is none.
   */
  private async nextYearStart(transaction: Transaction, branchId: string): Promise<string | null> {
    const today = await this.students.todayIn(transaction, branchId);
    const next = await transaction
      .selectFrom('academic_years')
      .select(sql<string>`start_date::text`.as('start_date'))
      .where('branch_id', '=', branchId)
      .where('status', '=', 'planned')
      .where('start_date', '>', today)
      .orderBy('start_date')
      .limit(1)
      .executeTakeFirst();
    return next?.start_date ?? null;
  }

  /**
   * The cancel of a scheduled return or restore, until its date (edge: "It
   * can be changed or cancelled until the date"; task 3.6b-2, decision 8):
   * the planned class and group rows of the return are withdrawn, the active
   * row is emptied and a row of the earlier status written from its date.
   * The cancel of a restore is for the holders of `student_graduates`
   * `edit`, decided from every current assignment (`decide`, as
   * `canRestoreGraduated` of the detail) once the row's cause is read under
   * the student's lock, before the version check and the plan's refusals:
   * any other role gets the guard's 403 (`.claude/rules/api.md`).
   */
  cancelReturn(
    access: Access,
    id: string,
    input: StudentCancelReturn,
    requestId: string,
  ): Promise<StudentDetail> {
    const branchId = branchOf(access);
    const allowedBy: { id?: string } = {};
    return this.change(access, id, requestId, {
      action: 'student.return_cancelled',
      allowedBy,
      version: input.version,
      allow: (rows) => {
        if (returnCauseOf(rows) !== 'restore') {
          return;
        }
        const holder = decide(
          { area: 'student_graduates', action: 'edit', branch: 'request' },
          access.assignments,
          access.branchId,
          PERMISSIONS,
        );
        if (holder === undefined) {
          throw new ApiException('permission_denied', 403);
        }
        // The entry names the assignment that allowed the restore's cancel.
        allowedBy.id = holder.id;
      },
      plan: (rows, today) => planCancelReturn(rows, today),
      newValue: {},
      reason: null,
      also: async (transaction, context) => {
        const cut = context.outcome.cuts[0];
        const day = context.outcome.writes[0]?.validFrom;
        if (cut === undefined || day === undefined) {
          return undefined;
        }
        const planned = await transaction
          .selectFrom('class_memberships')
          .select(['id', 'class_id', 'valid_from', 'valid_until'])
          .where('student_id', '=', id)
          .where('branch_id', '=', branchId)
          .where('cause', 'in', ['return', 'restore'])
          .where('valid_from', '=', day)
          .where('ended_by', 'is', null)
          .execute();
        const groupsWithdrawn: GroupRowEnded[] = [];
        for (const row of planned) {
          await transaction
            .updateTable('class_memberships')
            .set({ valid_until: row.valid_from, ended_by: 'withdrawn', leaving_id: null })
            .where('id', '=', row.id)
            .execute();
          groupsWithdrawn.push(
            ...(await withdrawGroupRows(
              transaction,
              id,
              row.class_id,
              row.valid_from,
              row.valid_until,
            )),
          );
        }
        // The grade the return or restore wrote is given back: the grade it
        // replaced is in its audit entry (the class rows are withdrawn first, so
        // `students_grade_class` has nothing to refuse).
        const written = await transaction
          .selectFrom('audit_log')
          .select('old_value')
          .where('record_id', '=', id)
          .where('action', 'in', ['student.return', 'student.graduate_restored'])
          .orderBy('occurred_at', 'desc')
          .orderBy('id', 'desc')
          .limit(1)
          .executeTakeFirst();
        const before: unknown = written?.old_value;
        const grade =
          typeof before === 'object' && before !== null && 'grade' in before
            ? before.grade
            : undefined;
        if (typeof grade === 'number') {
          await transaction.updateTable('students').set({ grade }).where('id', '=', id).execute();
        }
        return {
          newValue: {
            ...(typeof grade === 'number' ? { gradeRestored: grade } : {}),
            membershipsWithdrawn: planned.map((row) => row.id),
            ...(groupsWithdrawn.length === 0 ? {} : { groupMemberships: groupsWithdrawn }),
          },
          groupsPlaced: [],
        };
      },
    });
  }

  /**
   * The class named in the body of a return or a restore, read before the
   * student is locked and before any write: another branch's or an unknown
   * one is 404, also for the Super Admin (`.claude/rules/api.md`).
   */
  private async classOfBody(
    transaction: Transaction,
    branchId: string,
    classId: string,
  ): Promise<PlacementClass> {
    const found = await readPlacementClass(transaction, classId);
    if (found === undefined || found.branchId.toLowerCase() !== branchId.toLowerCase()) {
      throw notFound();
    }
    return found;
  }

  /**
   * The class row of a return or a restore and its groups (task 3.3b), after
   * the status rows, grade and contract are written: the class FOR UPDATE and
   * read again after the lock (decision 9), every class rule checked again
   * by the placement plan of "Put into a class" for the one student, the
   * language of the class left confirmed (a return, decision 2), the groups
   * FOR UPDATE, the class row written with its cause and every split or
   * group subject covered, the group the leaving cut first on a return into
   * the class left (decision 5 with correction 1), all or none. Lock order:
   * the student, the class, the groups.
   */
  private async placeBack(
    transaction: Transaction,
    access: Access,
    requestId: string,
    id: string,
    named: PlacementClass,
    input: {
      from: string;
      cause: 'return' | 'restore';
      /** The leaving the return ends: its row and first inactive day. */
      leaving: { id: string; from: string } | null;
      confirmLanguage: boolean;
      /** Task 11.29: the answers for the class's split and group subjects. */
      groups?: readonly { subjectId: string; groupId: string }[] | undefined;
      notPlaced?: readonly string[] | undefined;
    },
  ): Promise<ChangeAlso> {
    await classesInService(transaction, [named.id]);
    const placement = await readPlacementClass(transaction, named.id);
    if (placement === undefined) {
      throw notFound();
    }
    const student = (await lockPlacementStudents(transaction, [id])).get(id);
    if (student === undefined) {
      throw notFound();
    }
    const rows = await planPlacement(
      transaction,
      placement,
      [{ student, version: null }],
      input.from,
    );
    const left =
      input.leaving === null
        ? undefined
        : // The rows of this branch only (task 3.3c, permission review): the
          // Super Admin's transaction also sees a branch the student left.
          classLeft(
            await membershipsOf(transaction, id, branchOf(access)),
            input.leaving.from,
            cancelledOf(await movesOf(transaction, id, branchOf(access))),
          );
    let languageConfirmed = false;
    if (left !== undefined) {
      const languages = await transaction
        .selectFrom('classes')
        .select(['id', 'language'])
        .where('id', 'in', [left.classId, placement.id])
        .execute();
      const languageOf = (classId: string) =>
        languages.find((one) => one.id.toLowerCase() === classId.toLowerCase())?.language;
      if (languageOf(left.classId) !== languageOf(placement.id)) {
        if (!input.confirmLanguage) {
          throw new ApiException('return_language_differs', 409);
        }
        languageConfirmed = true;
      }
    }
    const groups = await lockPlacementGroups(transaction, [placement.id], [id]);
    const [membershipId] = await writePlacement(
      transaction,
      this.audit,
      access,
      placement,
      rows,
      input.cause,
      requestId,
    );
    const intoLeft =
      input.leaving !== null &&
      left !== undefined &&
      left.classId.toLowerCase() === placement.id.toLowerCase();
    const answers = await groupAnswersOf(transaction, input, [id]);
    const covered = await coverClassRows(
      transaction,
      this.audit,
      access,
      {
        ...(answers === undefined ? {} : { answers }),
        classRows: rows.map((row) => ({
          index: 0,
          row: {
            studentId: row.studentId,
            classId: placement.id,
            from: row.from,
            until: row.until,
            ownUntil: placement.ownUntil,
            leavingId: row.leavingId,
          },
        })),
        giveBack: null,
        groups,
        pathOf: () => 'classId',
        ...(intoLeft && input.leaving !== null
          ? {
              // Keyed by the stored id, as `planClassGroups` reads it (spec review, should-fix 6).
              preferred: new Map([
                [
                  student.id,
                  groupsLeavingCut(await groupMembershipsOf(transaction, id), input.leaving.id),
                ],
              ]),
            }
          : {}),
      },
      requestId,
    );
    return {
      newValue: {
        classMembershipId: membershipId ?? null,
        ...(input.cause === 'return' ? { languageConfirmed } : {}),
        groupsPlaced: covered.automatic.length,
      },
      groupsPlaced: covered.automatic.map((row) => ({
        studentId: row.studentId,
        groupId: row.groupId,
        subjectId: row.subjectId,
      })),
    };
  }

  /**
   * The delete of a student created twice (edge: "may delete a student only if
   * there is no ... data"; decisions 3, 4 and 14): refused for a student with
   * data, here and by `students_delete_guard`. The contracts, the status rows
   * and the account go with the student; the UIDs stay reserved for good. The
   * audit entry keeps everything removed.
   */
  delete(access: Access, id: string, input: StudentDelete, requestId: string): Promise<void> {
    const branchId = branchOf(access);
    return guarded(() =>
      this.transactions.run(access.branchIds, async (transaction) => {
        const row = await this.students.lockStudent(transaction, id);
        const rows = (await this.students.statusRowsOf(transaction, id)).get(id) ?? [];
        const memberships = await membershipsOf(transaction, id);
        if (
          studentVersion(rows.length, await versionCounts(transaction, id), id) !== input.version
        ) {
          throw new ApiException('student_changed', 409);
        }
        // Task 3.2b: the group rows go with the student too (the cascade).
        const groupMemberships = await groupMembershipsOf(transaction, id);
        // Task 3.3a: so do the moves (should-fix 4 of the plan review).
        const moves = await movesOf(transaction, id);
        // Task 3.3c: and the releases to another branch.
        const branchMoves = await branchMovesOf(transaction, id, branchId);
        const contracts = await transaction
          .selectFrom('student_contracts')
          .select(['id', 'number', 'signed_on'])
          .where('student_id', '=', id)
          .orderBy('id')
          .execute();
        if (
          holdsData(
            rows,
            row.scholarship_type,
            contracts.length,
            await studentCellCount(transaction, id),
          )
        ) {
          throw new ApiException('student_has_data', 409);
        }
        const uids = await transaction
          .selectFrom('student_uids')
          .select(['uid', 'held_from'])
          .where('student_id', '=', id)
          .orderBy('held_from')
          .execute();
        // The links go with the student (task 2.5a, decision 10): kept in the
        // entry, and each relative left with no live link anywhere is
        // archived by `relatives_follow_links`, decided here under its lock
        // in the order of its id.
        const links = (await this.relatives.linksOf(transaction, id)).sort((a, b) =>
          a.relative_id.localeCompare(b.relative_id),
        );
        const archived: string[] = [];
        for (const link of links) {
          await this.relatives.lockRelative(transaction, branchId, link.relative_id);
          // An archived relative keeps its phone, and with it its mark "same
          // person" (task 3.6b-1, correction 1).
          if ((await this.relatives.liveLinks(transaction, link.relative_id)) === 1) {
            archived.push(link.relative_id);
          }
        }
        // Task 11.64: the card links go with the student (the cascade of 0225), kept in the entry
        // without their keys.
        const cardLinks = await cardLinksForAudit(transaction, id);
        await this.audit.record(transaction, {
          branchId,
          actorId: access.accountId,
          assignmentId: access.assignmentId,
          action: 'student.delete',
          record: { type: 'student', id },
          oldValue: asJson({
            student: row,
            contracts,
            statuses: rows,
            // Task 3.1b, decision 12: the class rows go with the student (the cascade).
            memberships,
            groupMemberships,
            moves,
            branchMoves,
            uids: uids.map((uid) => uid.uid),
            cardLinks,
            relatives: links.map((link) => ({
              relativeId: link.relative_id,
              ...linkValueOf(id, link),
            })),
          }),
          reason: input.reason,
          requestId,
        });
        for (const relativeId of archived) {
          await this.audit.record(transaction, {
            branchId: null,
            actorId: access.accountId,
            assignmentId: access.assignmentId,
            action: 'relative.archive',
            record: { type: 'relative', id: relativeId },
            details: { branchId },
            requestId,
          });
        }
        await transaction.deleteFrom('students').where('id', '=', id).execute();
      }),
    );
  }

  private change(
    access: Access,
    id: string,
    requestId: string,
    change: StatusChange,
  ): Promise<StudentDetail> {
    const branchId = branchOf(access);
    return guarded(() =>
      this.transactions.run(access.branchIds, async (transaction) => {
        await change.before?.(transaction);
        await this.lockQuarters(transaction, branchId, id, change);
        const student = await this.students.lockStudent(transaction, id);
        const rows = (await this.students.statusRowsOf(transaction, id)).get(id) ?? [];
        const memberships = await membershipsOf(transaction, id);
        change.allow?.(rows);
        // The version counts the class rows too (task 3.1b, decision 17) and
        // the class moves taken back (task 3.5c, decision 7).
        if (
          studentVersion(rows.length, await versionCounts(transaction, id), id) !== change.version
        ) {
          throw new ApiException('student_changed', 409);
        }
        const today = await this.students.todayIn(transaction, branchId);
        const outcome = change.plan(rows, today);
        if ('refusal' in outcome) {
          throw new ApiException(outcome.refusal, 409);
        }
        // Task 8.6: the journal entries the change may leave are locked and read first.
        const journalFrom = outcome.writes.find(
          (write) => write.cause === 'leaving' || write.cause === 'return',
        )?.validFrom;
        const follow =
          journalFrom === undefined ? null : await followJournal(transaction, id, journalFrom);
        // A cancel or an undo of a leaving gives values back: its cells first, then
        // the rows, before any write (`.claude/rules/journal.md`).
        if (follow === null) await lockStudentEntries(transaction, [id]);
        const written = await this.apply(transaction, branchId, id, outcome);
        const classes = await this.followLeaving(
          transaction,
          access,
          requestId,
          id,
          rows,
          memberships,
          outcome,
          written,
          change.action === 'student.leave_undone' ? 'undo' : 'cancel',
        );
        const also = await change.also?.(transaction, { rows, outcome });
        const journal = await this.followJournalOf(transaction, access, {
          id,
          rows,
          outcome,
          written,
          follow,
          choice: change.journalEntries,
          today,
        });
        await this.audit.record(transaction, {
          branchId,
          actorId: access.accountId,
          assignmentId: change.allowedBy?.id ?? access.assignmentId,
          action: change.action,
          record: { type: 'student', id },
          // The grade too: a return writes it (permission review of the build).
          oldValue: asJson({ statuses: rows, grade: student.grade }),
          newValue: asJson({
            ...change.newValue,
            ...also?.newValue,
            cuts: outcome.cuts,
            writes: outcome.writes,
            ...journal,
            ...(classes === null
              ? {}
              : {
                  memberships: classes.memberships,
                  groupMemberships: classes.groupMemberships,
                  ...(classes.movesCancelled.length === 0
                    ? {}
                    : { movesCancelled: classes.movesCancelled }),
                  ...(classes.branchMoveCancelled === null
                    ? {}
                    : { branchMoveCancelled: classes.branchMoveCancelled }),
                }),
          }),
          reason: change.reason ?? undefined,
          requestId,
        });
        // Task 11.10 (plan decisions 4 and 5): a change that leaves the student active (a
        // return, a restore, the cancel or the undo of a leaving) gives the UID when the class
        // and the contract are there; the student is locked above, before any set.
        await this.uids.give(transaction, access, [id], requestId);
        const detail = await this.students.readDetail(transaction, access, id);
        if (also !== undefined) {
          return { ...detail, groupsPlaced: also.groupsPlaced };
        }
        return classes === null || classes.notRestored.length === 0
          ? detail
          : { ...detail, classesNotRestored: classes.notRestored };
      }),
    );
  }

  /**
   * Task 9.2b (From 2.4b-1, pull request #68; `edge/students-classes-groups`: "A date in a
   * closed quarter is refused"): a leaving, its cancel and undo, a return, a graduated restore
   * and the cancel of a return change the status, class and group rows from their first day on,
   * so the quarters of the branch from that day on are locked and a closed one refuses the
   * change; a date after the closed quarter is taken. The day is planned from the rows as read,
   * without a lock, so that the quarters are taken in a statement of their own before the
   * student (`.claude/rules/database.md`; review correction 3); the plan is made again under
   * the student's lock, and the guards of 0133 refuse what a change made meanwhile moves into a
   * closed quarter (`GUARDS`). A plan that refuses takes no lock: it is refused again
   * under the student's lock.
   */
  private async lockQuarters(
    transaction: Transaction,
    branchId: string,
    id: string,
    change: StatusChange,
  ): Promise<void> {
    // Another branch's or an unknown student is 404 before any refusal (`.claude/rules/api.md`).
    const seen = await transaction
      .selectFrom('students')
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst();
    if (seen === undefined) {
      throw notFound();
    }
    const today = await this.students.todayIn(transaction, branchId);
    const rows = (await this.students.statusRowsOf(transaction, id)).get(id) ?? [];
    const outcome = change.plan(rows, today);
    if ('refusal' in outcome) {
      return;
    }
    const [first] = [
      ...outcome.cuts.map((cut) => cut.validUntil),
      ...outcome.writes.map((write) => write.validFrom),
    ].sort();
    if (first !== undefined) {
      await lockOpenQuarters(transaction, branchId, first, null, 'date_in_closed_quarter');
    }
  }

  /**
   * The journal follows a change of status (task 8.6, pull request #224):
   * a leaving taken back (its cancel, its undo, a replace) gives back what it
   * voided; a leaving voids absences and zeros after its last day by itself
   * and the other entries there with the reason given ("blocks the save until
   * someone checks it", decision 6); a return into a class voids what it
   * leaves with the reason given and opens the held lessons of its class as
   * optional cells (decision 11).
   */
  private async followJournalOf(
    transaction: Transaction,
    access: Access,
    input: {
      id: string;
      rows: readonly StoredStudentStatus[];
      outcome: StudentStatusPlan;
      written: readonly string[];
      follow: JournalFollow | null;
      choice: JournalEntriesChoice | undefined;
      today: string;
    },
  ): Promise<Record<string, unknown>> {
    const givenBack: JournalGiveBack[] = [];
    for (const cut of input.outcome.cuts) {
      const row = input.rows.find((one) => one.id === cut.id);
      if (
        row !== undefined &&
        row.status === 'inactive' &&
        row.cause === 'leaving' &&
        cut.validUntil === row.validFrom
      ) {
        givenBack.push(
          await giveBack(transaction, {
            studentId: input.id,
            source: { leavingId: row.id },
            actorId: access.accountId,
          }),
        );
      }
    }
    const index = input.outcome.writes.findIndex(
      (write) => write.cause === 'leaving' || write.cause === 'return',
    );
    const write = input.outcome.writes[index];
    const statusId = input.written[index];
    let effects: JournalEffects | null = null;
    if (input.follow !== null && write !== undefined && statusId !== undefined) {
      effects =
        write.cause === 'leaving'
          ? await settle(transaction, input.follow, {
              source: { leavingId: statusId },
              actorId: access.accountId,
              choice: input.choice,
              voidable: true,
              voidsByItself: voidedByLeaving,
              opensOptional: false,
            })
          : await settle(transaction, input.follow, {
              source: { returnStatusId: statusId },
              actorId: access.accountId,
              choice: input.choice,
              voidable: true,
              opensOptional: write.validFrom <= input.today,
            });
    } else if (input.choice !== undefined) {
      // Nothing of the change can void: the choice names entries it never met.
      // An id the branch does not hold, or an unknown one, is 404 first.
      await refuseForeignSeen(transaction, input.choice.seen);
      throw journalEntriesRefusal([], true, true);
    }
    return {
      ...(effects === null ? {} : { journal: effects }),
      ...(givenBack.length === 0 ? {} : { journalGivenBack: givenBack }),
    };
  }

  /**
   * The class rows follow a change of a leaving (task 3.1b, decision 1 with
   * correction 1): a leaving cuts them at its first inactive day; a cancel,
   * an undo or the replace of a scheduled leaving gives back the rows the
   * leaving taken back had cut, through every check of the guard; a row of a
   * class out of service is named and not given back. The classes are locked
   * FOR UPDATE after the student (the lock order of every placement), then
   * the groups (task 3.2c, decision 9). `null`
   * when the change touches no leaving (a return, a restore).
   */
  private async followLeaving(
    transaction: Transaction,
    access: Access,
    requestId: string,
    id: string,
    rows: readonly StoredStudentStatus[],
    memberships: readonly StoredMembership[],
    outcome: StudentStatusPlan,
    written: readonly string[],
    cause: 'cancel' | 'undo',
  ): Promise<{
    memberships: Awaited<ReturnType<typeof applyMembershipPlan>> & { notRestored: string[] };
    groupMemberships: {
      cut: GroupRowEnded[];
      written: Omit<GroupRowWritten, 'studentId' | 'subjectId'>[];
    };
    notRestored: ClassNotRestored[];
    movesCancelled: string[];
    /** The open release to another branch the leaving cancelled (task 3.3c, decision 10). */
    branchMoveCancelled: string | null;
  } | null> {
    const takenBack = outcome.cuts
      .map((cut) => ({ cut, row: rows.find((row) => row.id === cut.id) }))
      .find(
        ({ cut, row }) =>
          row !== undefined &&
          row.status === 'inactive' &&
          row.cause === 'leaving' &&
          cut.validUntil === row.validFrom,
      )?.row;
    const leavingIndex = outcome.writes.findIndex((write) => write.cause === 'leaving');
    const leaving = outcome.writes[leavingIndex];
    const leavingId = written[leavingIndex] ?? null;
    if (takenBack === undefined && leaving === undefined) {
      return null;
    }
    // Task 8.5 (decision 14): the student's exemptions follow the leaving.
    await exemptionsFollowLeaving(
      transaction,
      this.audit,
      {
        branchId: branchOf(access),
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        requestId,
      },
      {
        studentId: id,
        takenBack: takenBack?.id ?? null,
        leaving:
          leaving === undefined || leavingId === null
            ? null
            : { id: leavingId, firstInactiveDay: leaving.validFrom },
      },
    );
    const inService = await classesInService(
      transaction,
      memberships.map((row) => row.classId),
    );
    // Task 3.3a, decision 8: a leaving whose first inactive day is on or
    // before the date of a scheduled move cancels it (edge: "scheduled moves
    // are cancelled"), and a row a cancelled move wrote is never given back.
    const today = await this.students.todayIn(transaction, branchOf(access));
    const moves = await movesOf(transaction, id);
    const movesCancelled =
      leaving === undefined || leavingId === null
        ? []
        : moves
            .filter(
              (move) =>
                move.cancelledAt === null &&
                move.undoneAt === null &&
                move.effectiveOn > today &&
                move.effectiveOn >= leaving.validFrom,
            )
            .map((move) => move.id);
    if (movesCancelled.length > 0 && leavingId !== null) {
      await transaction
        .updateTable('student_moves')
        .set({
          cancelled_at: await transactionMoment(transaction),
          cancelled_by_leaving_id: leavingId,
        })
        .where('id', 'in', movesCancelled)
        .execute();
    }
    // Task 3.3c, decision 10: a leaving cancels an open release of the
    // student to another branch, whatever its date, under the student's lock
    // taken first (the lock order of the branch moves).
    const openRelease =
      leaving === undefined || leavingId === null
        ? undefined
        : (await branchMovesOf(transaction, id, branchOf(access))).find(
            (move) =>
              move.cancelledAt === null && move.declinedAt === null && move.acceptedAt === null,
          );
    if (openRelease !== undefined && leavingId !== null) {
      await transaction
        .updateTable('student_branch_moves')
        .set({
          cancelled_at: await transactionMoment(transaction),
          cancelled_by_leaving_id: leavingId,
        })
        .where('id', '=', openRelease.id)
        .execute();
    }
    const cancelledMoves = new Set([...cancelledOf(moves), ...movesCancelled]);
    const plan = planMemberships(
      memberships,
      {
        takeBack:
          takenBack === undefined ? null : { leavingId: takenBack.id, from: takenBack.validFrom },
        leave: leaving === undefined ? null : { from: leaving.validFrom },
      },
      (classId) => inService.has(classId),
      cancelledMoves,
      new Set(movesCancelled),
    );
    // Task 3.2c, decision 9: every group the change may touch, locked FOR
    // UPDATE in the order of their id in one call, after the classes and
    // before the first write: the groups of the student's own rows (the
    // rows a leaving cuts or a taken-back one gives back) and the active
    // groups of the classes written back.
    const groups = await lockClassGroups(
      transaction,
      plan.grows.map((row) => row.classId),
      (await groupMembershipsOf(transaction, id)).map((row) => row.groupId),
    );
    const moved = await applyMembershipPlan(transaction, id, memberships, plan, leavingId);
    // Task 3.2b (decision 8 of pull request #92): the group rows of the dates
    // the class rows lose end with them; a cancel, an undo or a later date
    // gives none back (decision 9: task 3.2c).
    const groupsCut =
      leaving === undefined || leavingId === null
        ? []
        : await cutGroupRows(
            transaction,
            id,
            leaving.validFrom,
            leavingId,
            takenBack?.id ?? null,
            new Set(movesCancelled),
          );
    // Task 3.2c: the class rows written back need their groups, every day:
    // the rows the leaving taken back cut come back first (decision 6), then
    // every day still without a group of a split or group subject gets the
    // smallest suitable group (decision 7), all or none (decision 3).
    const covered = await coverClassRows(
      transaction,
      this.audit,
      access,
      {
        // Only the days a row gets back need groups (task 3.5c).
        classRows: plan.grows.map((row) => ({
          index: 0,
          row: {
            studentId: id,
            classId: row.classId,
            from: row.from,
            until: row.validUntil,
            ownUntil: row.ownUntil,
            leavingId: row.endedBy === 'leaving' ? leavingId : null,
          },
        })),
        giveBack:
          takenBack === undefined
            ? null
            : {
                studentId: id,
                takenBack: { leavingId: takenBack.id, from: takenBack.validFrom },
                leave:
                  leaving === undefined || leavingId === null
                    ? null
                    : { from: leaving.validFrom, leavingId },
                cause,
              },
        groups,
        pathOf: () => '',
        cancelledMoves,
      },
      requestId,
    );
    const notRestoredIds = [...new Set(plan.notRestored.map((row) => row.classId))];
    const named =
      notRestoredIds.length === 0
        ? []
        : await transaction
            .selectFrom('classes')
            .select(['id', 'grade', 'name'])
            .where('id', 'in', notRestoredIds)
            .orderBy('grade')
            .orderBy('name_key')
            .execute();
    return {
      memberships: { ...moved, notRestored: notRestoredIds },
      groupMemberships: {
        cut: groupsCut,
        written: covered.written.map((row) => ({
          id: row.id,
          groupId: row.groupId,
          from: row.from,
          until: row.until,
          cause: row.cause,
          review: row.review,
        })),
      },
      notRestored: named.map((one) => ({ classId: one.id, grade: one.grade, name: one.name })),
      movesCancelled,
      branchMoveCancelled: openRelease?.id ?? null,
    };
  }

  /**
   * The cuts first, then the new rows: a new row never overlaps a row not yet
   * cut. Answers the id of each new row, in the order of `plan.writes`.
   */
  private async apply(
    transaction: Transaction,
    branchId: string,
    id: string,
    plan: StudentStatusPlan,
  ): Promise<string[]> {
    for (const cut of plan.cuts) {
      await transaction
        .updateTable('student_statuses')
        .set({ valid_until: cut.validUntil })
        .where('id', '=', cut.id)
        .where('student_id', '=', id)
        .execute();
    }
    const ids: string[] = [];
    for (const write of plan.writes) {
      const row = await transaction
        .insertInto('student_statuses')
        .values({
          student_id: id,
          branch_id: branchId,
          status: write.status,
          valid_from: write.validFrom,
          valid_until: write.validUntil,
          cause: write.cause,
          reason: write.reason,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      ids.push(row.id);
    }
    return ids;
  }
}
