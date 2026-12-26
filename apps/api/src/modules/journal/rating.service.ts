import { Inject, Injectable } from '@nestjs/common';
import {
  RATING_TOTAL_DEFAULT,
  type ErrorDetail,
  type RatingDate,
  type RatingEntrySave,
  type RatingEntryValue,
  type RatingExam,
  type RatingHistory,
} from '@sodiq/shared';
import { shownPercent } from '@sodiq/calc';
import { sql } from 'kysely';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { branchOf } from '../classes/classes.service.js';
import { clockOf } from '../plans/plan-read.js';
import { lockOpenJournalQuarter } from '../setup/closed-quarters.js';
import { notFound, refusingConstraints } from '../setup/setup-refusals.js';
import { holdSubjectSwitches } from '../setup/subject-switches.js';
import { ownerFactsOf } from '../timetable/journal-owners.js';
import { entryAssignment, ownStaffOf } from './attendance-entry.js';
import { namedAccounts } from './cell-lines.query.js';
import { JournalGridReader } from './journal-grid.service.js';
import { journalRows, switchesIn, type JournalRow } from './journal-grid.query.js';
import {
  entryOf,
  ratingDateOf,
  ratingExamOf,
  ratingRightsOf,
  subjectOverseerOf,
  ratingRowOf,
  type RatingRights,
  type RatingRow,
} from './rating.js';
import { refuseOtherStudents } from './students-of-branch.js';
import { Notifications } from '../notifications/notifications.service.js';
import { noticeRatingCorrection } from './corrections.js';
import {
  LOCK_REFUSALS,
  correctorAssignment,
  decideWrite,
  lockOf,
  lockedRefusal,
  requestsUnlocks,
  writeDetails,
} from './edit-window.js';
import { integrationKeyNames, viaKeyIdColumn, viaKeyOf } from '../audit/integration-key-names.js';

/**
 * The rating exam routes (task 8.2, pull request #218): the hand-set date,
 * "not held" and a student's entry, each audited in its transaction, with the
 * history the triggers of 0120 write. The database refuses what it can
 * itself (the switch, the date, "not held", the member, the reason); the
 * route refuses first with the same codes, and maps the database's refusals
 * to them (`.claude/rules/api.md`).
 */
const RATING_REFUSALS = {
  journal_rating_switch_off: 'rating_exam_off',
  journal_rating_no_date: 'rating_exam_no_date',
  journal_rating_not_yet: 'rating_exam_not_yet',
  journal_rating_not_held: 'rating_exam_not_held',
  journal_rating_not_member: 'rating_exam_not_member',
  journal_rating_reason: 'rating_exam_reason',
  journal_rating_date_quarter: 'rating_exam_date_quarter',
  // The owner's spec change of 25 December 2026 (0227): the exam's total, as a work's.
  journal_rating_above_total: 'rating_exam_above_total',
  journal_rating_total_below: 'total_below_numbers',
  ...LOCK_REFUSALS,
} as const;

/** What the scope check of a write reads: the reader and their rights on the journal. */
interface Frame {
  readonly access: Access;
  readonly branchId: string;
  readonly rights: RatingRights;
}

interface Scene {
  readonly access: Access;
  readonly branchId: string;
  readonly journal: JournalRow;
  readonly quarterId: string;
  readonly today: string;
  readonly rights: RatingRights;
  readonly requestId: string;
  readonly staffId: string | null;
}

const scopeRefusal = () => new ApiException('rating_exam_scope', 403);

const sameEntry = (a: RatingEntryValue | null, b: RatingEntryValue | null): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

@Injectable()
export class RatingService {
  constructor(
    @Inject(Transactions) private readonly transactions: Transactions,
    @Inject(Audit) private readonly audit: Audit,
    @Inject(JournalGridReader) private readonly grids: JournalGridReader,
    @Inject(Notifications) private readonly notifications: Notifications,
  ) {}

  /**
   * The hand-set date: the journal's teacher today or the Academic Vice Principal (decision 5), or
   * the Head Teacher or Senior Head Teacher of the journal's subject (the owner, 26 December 2026).
   */
  setDate(
    access: Access,
    journalId: string,
    quarterId: string,
    input: RatingDate,
    requestId: string,
  ): Promise<RatingExam> {
    return this.write(
      access,
      journalId,
      quarterId,
      requestId,
      (_transaction, frame) => {
        if (!frame.rights.teacher && frame.rights.overseer === null) throw scopeRefusal();
        return Promise.resolve();
      },
      async (transaction, scene) => {
        const { fromExam } = await ratingDateOf(transaction, journalId, quarterId);
        if (fromExam) throw new ApiException('rating_exam_linked', 409);
        const row = await this.lockedRow(transaction, scene);
        if (row.version !== input.version && !(row.fresh && input.version === null)) {
          throw new ApiException('rating_exam_stale', 409);
        }
        if (row.examDate === input.date) return;
        // Task 8.4 (decision 6): the teacher's date is refused once the exam is locked; the
        // Academic Vice Principal's takes no unlock.
        if (scene.rights.overseer === null) {
          const locksAt = await lockOf(transaction, {
            kind: 'rating',
            journalId: scene.journal.id,
            quarterId,
          });
          if (locksAt !== null && (await transactionMoment(transaction)) >= locksAt) {
            throw lockedRefusal(locksAt);
          }
        }
        await transaction
          .updateTable('journal_rating_exams')
          .set({ exam_date: input.date, changed_by: scene.access.accountId })
          .where('id', '=', row.id)
          .execute();
        await this.audit.record(transaction, {
          branchId: scene.branchId,
          actorId: scene.access.accountId,
          assignmentId: scene.rights.teacher
            ? entryAssignment(scene.access)
            : (scene.rights.overseer ?? scene.access.assignmentId),
          action: 'journal.rating_date',
          record: { type: 'journal', id: journalId },
          oldValue: { date: row.examDate },
          newValue: { date: input.date },
          details: { quarterId },
          requestId,
        });
      },
    );
  }

  /**
   * The exam's total (the owner's spec change of 25 December 2026: `07`, Entering data, Rating
   * exam; edge/calculation, "The total of a rating exam is changed after scores were entered"). It
   * is set as the hand date is: the journal's teacher until the exam's lock, the Academic Vice
   * Principal or the Super Admin at any time of an open quarter; also while a linked exam gives the
   * date, since each journal has its own total. As a work's total (`07`, The total): below a score
   * it is refused with those students listed (`total_below_numbers`), and with scores it needs
   * `confirm` (`rating_exam_total_confirm`), the refusal
   * showing each percent before and after.
   */
  setTotal(
    access: Access,
    journalId: string,
    quarterId: string,
    input: { readonly total: number; readonly version: number | null; readonly confirm: boolean },
    requestId: string,
  ): Promise<RatingExam> {
    return this.write(
      access,
      journalId,
      quarterId,
      requestId,
      (_transaction, frame) => {
        if (!frame.rights.teacher && frame.rights.overseer === null) throw scopeRefusal();
        return Promise.resolve();
      },
      async (transaction, scene) => {
        const row = await this.lockedRow(transaction, scene);
        if (row.version !== input.version && !(row.fresh && input.version === null)) {
          throw new ApiException('rating_exam_stale', 409);
        }
        if (row.total === input.total) return;
        if (scene.rights.overseer === null) {
          const locksAt = await lockOf(transaction, {
            kind: 'rating',
            journalId: scene.journal.id,
            quarterId,
          });
          if (locksAt !== null && (await transactionMoment(transaction)) >= locksAt) {
            throw lockedRefusal(locksAt);
          }
        }
        // The scores, locked so that none is written between this read and the change.
        const scores = (
          await transaction
            .selectFrom('journal_rating_entries')
            .select(['student_id', 'score'])
            .where('rating_exam_id', '=', row.id)
            .where('kind', '=', 'score')
            .orderBy('student_id')
            .forShare()
            .execute()
        ).flatMap((one) =>
          one.score === null ? [] : [{ studentId: one.student_id, score: one.score }],
        );
        const scored = (one: { studentId: string; score: number }, index: number): ErrorDetail => ({
          path: `students.${String(index)}`,
          code: 'total',
          message: 'A score of the rating exam.',
          recordId: one.studentId,
          workScore: {
            score: one.score,
            percentBefore: Number(shownPercent(one.score, row.total)),
            percentAfter:
              one.score > input.total ? null : Number(shownPercent(one.score, input.total)),
          },
        });
        const above = scores.filter((one) => one.score > input.total);
        if (above.length > 0) {
          throw new ApiException('total_below_numbers', 409, undefined, above.map(scored));
        }
        if (scores.length > 0 && !input.confirm) {
          throw new ApiException('rating_exam_total_confirm', 409, undefined, scores.map(scored));
        }
        await transaction
          .updateTable('journal_rating_exams')
          .set({ total: input.total, changed_by: scene.access.accountId })
          .where('id', '=', row.id)
          .execute();
        await this.audit.record(transaction, {
          branchId: scene.branchId,
          actorId: scene.access.accountId,
          assignmentId: scene.rights.teacher
            ? entryAssignment(scene.access)
            : (scene.rights.overseer ?? scene.access.assignmentId),
          action: 'journal.rating_total',
          record: { type: 'journal', id: journalId },
          oldValue: { total: row.total },
          newValue: { total: input.total },
          details: { quarterId, scores: scores.length },
          requestId,
        });
      },
    );
  }

  /** "Not held" for the journal and quarter: the Academic Vice Principal (decision 7). */
  setNotHeld(
    access: Access,
    journalId: string,
    quarterId: string,
    input: {
      readonly notHeld: boolean;
      readonly version: number | null;
      readonly confirm: boolean;
    },
    requestId: string,
  ): Promise<RatingExam> {
    return this.write(
      access,
      journalId,
      quarterId,
      requestId,
      (_transaction, frame) => {
        const vicePrincipal = frame.rights.vicePrincipal;
        if (vicePrincipal === null) throw scopeRefusal();
        return Promise.resolve(vicePrincipal);
      },
      async (transaction, scene, vicePrincipal) => {
        const row = await this.lockedRow(transaction, scene);
        if (row.version !== input.version && !(row.fresh && input.version === null)) {
          throw new ApiException('rating_exam_stale', 409);
        }
        if (row.notHeld === input.notHeld) return;
        if (input.notHeld && !input.confirm) {
          const counted = await transaction
            .selectFrom('journal_rating_entries')
            .select(sql<number>`count(*)::int`.as('count'))
            .where('rating_exam_id', '=', row.id)
            .where('kind', 'is not', null)
            .executeTakeFirstOrThrow();
          if (counted.count > 0) {
            throw new ApiException('rating_exam_entries', 409, undefined, [
              { path: 'notHeld', code: 'entries', message: 'Entries exist.', count: counted.count },
            ]);
          }
        }
        await transaction
          .updateTable('journal_rating_exams')
          .set({ not_held: input.notHeld, changed_by: scene.access.accountId })
          .where('id', '=', row.id)
          .execute();
        await this.audit.record(transaction, {
          branchId: scene.branchId,
          actorId: scene.access.accountId,
          assignmentId: vicePrincipal,
          action: 'journal.rating_not_held',
          record: { type: 'journal', id: journalId },
          oldValue: { notHeld: row.notHeld },
          newValue: { notHeld: input.notHeld },
          details: { quarterId },
          requestId,
        });
      },
    );
  }

  /**
   * A student's entry (decisions 5, 8 and 9): a score or "did not sit" by the
   * journal's teacher today, "exempt" by the Academic Vice Principal; an entry
   * "exempt" is changed only by the Academic Vice Principal. From the date in
   * force; a write over an entry needs its reason.
   */
  saveEntry(
    access: Access,
    journalId: string,
    quarterId: string,
    input: RatingEntrySave,
    requestId: string,
  ): Promise<RatingExam> {
    return this.write(
      access,
      journalId,
      quarterId,
      requestId,
      async (transaction, frame) => {
        if (!frame.rights.teacher && frame.rights.overseer === null) throw scopeRefusal();
        const existing = await ratingRowOf(transaction, journalId, quarterId);
        const storedBefore =
          existing === null
            ? undefined
            : await transaction
                .selectFrom('journal_rating_entries')
                .select(['kind'])
                .where('rating_exam_id', '=', existing.id)
                .where('student_id', '=', input.studentId)
                .executeTakeFirst();
        // "Exempt" set or taken back to empty is the Academic Vice Principal's and takes no edit
        // period; "exempt" replaced by a mark is the Academic Vice Principal's too, but is a mark,
        // judged by the exam's lock: from it, only as a correction (code review 1, finding 1).
        const setsExempt =
          input.entry?.kind === 'exempt' ||
          (storedBefore?.kind === 'exempt' && input.entry === null);
        const touchesExempt = setsExempt || storedBefore?.kind === 'exempt';
        // "Exempt" is the Academic Vice Principal's on every path, a correction's too: the
        // subject's Head Teachers correct scores and "did not sit" only (the owner, 26 December
        // 2026).
        if (touchesExempt && frame.rights.vicePrincipal === null) throw scopeRefusal();
        // Task 8.4: a correction of the Academic Vice Principal or the Super Admin carries the
        // entry's own reason (review correction 2) and takes no unlock.
        const corrector = input.correction
          ? (correctorAssignment(frame.access, frame.branchId) ?? frame.rights.overseer)
          : null;
        if (input.correction && corrector === null) {
          throw new ApiException('journal_correction_role', 403);
        }
        // Nobody approves their own (`02`, Own requests; decision 17): the journal's teacher
        // takes the unlock path for their own entries (code review 2, finding 1).
        if (input.correction && frame.rights.teacher) {
          throw new ApiException('own_request', 403);
        }
        const assignmentId =
          corrector ??
          (touchesExempt
            ? frame.rights.vicePrincipal
            : frame.rights.teacher
              ? entryAssignment(frame.access)
              : null);
        if (assignmentId === null) throw scopeRefusal();
        return { existing, setsExempt, assignmentId };
      },
      async (transaction, scene, { existing, setsExempt, assignmentId }) => {
        if (input.correction && input.reason === null) {
          throw new ApiException('rating_exam_reason', 409);
        }
        if (input.entry === null && existing === null) {
          if (input.version !== null) throw new ApiException('rating_exam_stale', 409);
          return;
        }
        const row = await this.lockedRow(transaction, scene);
        const stored = await transaction
          .selectFrom('journal_rating_entries')
          .select(['id', 'kind', 'score', 'version'])
          .where('rating_exam_id', '=', row.id)
          .where('student_id', '=', input.studentId)
          .forUpdate()
          .executeTakeFirst();
        if ((stored?.version ?? null) !== input.version) {
          throw new ApiException('rating_exam_stale', 409, undefined, [
            {
              path: 'version',
              code: 'stale',
              message: 'The entry was changed.',
              recordId: input.studentId,
              ...(stored === undefined
                ? {}
                : { storedRating: { entry: entryOf(stored), version: stored.version } }),
            },
          ]);
        }
        const before = stored === undefined ? null : entryOf(stored);
        if (sameEntry(before, input.entry)) return;
        // The edit period (task 8.4): "exempt" of the Academic Vice Principal and a correction
        // take none; every mark (the teacher's, or the vice's over "exempt") is judged by the
        // exam's lock.
        const write = input.correction
          ? ({ how: 'correction', assignmentId } as const)
          : setsExempt
            ? ({ how: 'entry' } as const)
            : await decideWrite(transaction, {
                access: scene.access,
                branchId: scene.branchId,
                target: { kind: 'rating', journalId: scene.journal.id, quarterId },
                staffId: scene.staffId,
              });
        if (stored !== undefined && input.reason === null) {
          throw new ApiException('rating_exam_reason', 409);
        }
        if (input.entry !== null) {
          if (row.notHeld) throw new ApiException('rating_exam_not_held', 409);
          const { date } = await ratingDateOf(transaction, journalId, quarterId);
          if (date === null) throw new ApiException('rating_exam_no_date', 409);
          if (scene.today < date) throw new ApiException('rating_exam_not_yet', 409);
          // A score is from 0 up to the exam's total (0227; the owner's spec change of 25 December
          // 2026), as a work's number is ("A number above the total is refused").
          if (input.entry.kind === 'score' && input.entry.score > row.total) {
            throw new ApiException('rating_exam_above_total', 409);
          }
        }
        const values = {
          kind: input.entry?.kind ?? null,
          score: input.entry?.kind === 'score' ? input.entry.score : null,
          reason: input.reason,
          changed_by: scene.access.accountId,
          changed_how: input.correction ? 'correction' : 'entry',
        };
        if (stored === undefined) {
          const moment = await transactionMoment(transaction);
          await transaction
            .insertInto('journal_rating_entries')
            .values({
              ...values,
              branch_id: scene.branchId,
              rating_exam_id: row.id,
              student_id: input.studentId,
              version: 1,
              changed_at: moment,
            })
            .execute();
        } else {
          await transaction
            .updateTable('journal_rating_entries')
            .set(values)
            .where('id', '=', stored.id)
            .execute();
        }
        await this.audit.record(transaction, {
          branchId: scene.branchId,
          actorId: scene.access.accountId,
          personId: input.studentId,
          assignmentId,
          action: 'journal.rating_entry',
          record: { type: 'journal', id: journalId },
          oldValue: { entry: before },
          newValue: { entry: input.entry, reason: input.reason },
          details: {
            quarterId,
            studentId: input.studentId,
            ...writeDetails(write, input.reason === null ? undefined : { reason: input.reason }),
          },
          requestId,
        });
        if (input.correction && input.reason !== null) {
          const shown = (value: RatingEntryValue | null): number | null =>
            value === null || value.kind === 'exempt'
              ? null
              : value.kind === 'did_not_sit'
                ? 0
                : value.score;
          const { date } = await ratingDateOf(transaction, journalId, quarterId);
          if (date !== null) {
            await noticeRatingCorrection(transaction, this.notifications, {
              branchId: scene.branchId,
              journalId,
              unit: scene.journal.unitName,
              date,
              correctorId: scene.access.accountId,
              reason: input.reason,
              studentId: input.studentId,
              before: shown(before),
              after: shown(input.entry),
            });
          }
        }
      },
      [input.studentId],
    );
  }

  /** The history of a student's entry and of the exam's date, "not held" and total (`07`: "Every cell keeps its history"). */
  history(
    access: Access,
    journalId: string,
    quarterId: string,
    studentId: string,
  ): Promise<RatingHistory> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const [journal] = await journalRows(transaction, branchId, { journalId });
      if (journal === undefined || switchesIn(journal, quarterId) === undefined) throw notFound();
      await refuseOtherStudents(transaction, [studentId]);
      const shows = await this.grids.ratingShownIn(
        transaction,
        access,
        branchId,
        journalId,
        quarterId,
        studentId,
      );
      if (!shows) throw new ApiException('journal_scope', 403);
      const rows = await transaction
        .selectFrom('journal_rating_history')
        .select([
          'student_id',
          'version',
          'kind_before',
          'kind_after',
          'score_before',
          'score_after',
          sql<string | null>`date_before::text`.as('date_before'),
          sql<string | null>`date_after::text`.as('date_after'),
          'not_held_before',
          'not_held_after',
          'total_before',
          'total_after',
          'reason',
          'changed_by',
          'changed_at',
          viaKeyIdColumn('journal_rating_history'),
        ])
        .where('journal_id', '=', journalId)
        .where('quarter_id', '=', quarterId)
        .where((where) =>
          where.or([where('student_id', '=', studentId), where('student_id', 'is', null)]),
        )
        .orderBy('changed_at')
        .orderBy('student_id', (order) => order.nullsFirst())
        .orderBy('version')
        .execute();
      const names = await namedAccounts(
        transaction,
        rows.map((row) => row.changed_by),
      );
      const keyNames = await integrationKeyNames(
        transaction,
        rows.map((row) => row.via_key_id),
      );
      return {
        lines: rows.map((row) => {
          const named = names.get(row.changed_by);
          return {
            version: row.version,
            kind: row.student_id === null ? ('exam' as const) : ('entry' as const),
            before: entryOf({ kind: row.kind_before, score: row.score_before }),
            after: entryOf({ kind: row.kind_after, score: row.score_after }),
            dateBefore: row.date_before,
            dateAfter: row.date_after,
            notHeldBefore: row.not_held_before,
            notHeldAfter: row.not_held_after,
            totalBefore: row.total_before,
            totalAfter: row.total_after,
            reason: row.reason,
            changedBy: named?.name ?? named?.login ?? null,
            changedAt: row.changed_at.toISOString(),
            viaKey: viaKeyOf(keyNames, row.via_key_id),
          };
        }),
      };
    });
  }

  /**
   * The frame of every write: the journal and quarter of the branch (404),
   * the ids of the body (404), the reader's rights and the scope of the write
   * (403), the quarter locked open (task 9.2b), the subject row FOR SHARE before
   * the switch is read (item 8 of the plan), the quarter's switch, then the
   * work, and the rating exam as it stands after it.
   */
  private write<Scoped>(
    access: Access,
    journalId: string,
    quarterId: string,
    requestId: string,
    scope: (transaction: Transaction, frame: Frame) => Promise<Scoped>,
    work: (transaction: Transaction, scene: Scene, scoped: Scoped) => Promise<void>,
    studentIds: readonly string[] = [],
  ): Promise<RatingExam> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          const [unlocked] = await journalRows(transaction, branchId, { journalId });
          if (unlocked === undefined || switchesIn(unlocked, quarterId) === undefined) {
            throw notFound();
          }
          if (studentIds.length > 0) await refuseOtherStudents(transaction, studentIds);
          const { today } = await clockOf(transaction, branchId);
          const facts = await ownerFactsOf(transaction, branchId, [
            {
              id: unlocked.id,
              academic_year_id: unlocked.academicYearId,
              class_id: unlocked.classId,
              group_id: unlocked.groupId,
              subject_id: unlocked.subjectId,
            },
          ]);
          const staffId = await ownStaffOf(transaction, access.accountId);
          const rights = ratingRightsOf(access, branchId, {
            journal: unlocked,
            facts,
            staffId,
            today,
            headTeacher: await subjectOverseerOf(
              transaction,
              access,
              branchId,
              unlocked.subjectId,
              quarterId,
            ),
          });
          if (!rights.teacher && rights.overseer === null) throw scopeRefusal();
          const scoped = await scope(transaction, { access, branchId, rights });
          // Task 9.2b (From 8.4; `edge/journal`, Closing and reopening): every write of the
          // rating exam, the date, "not held" and "exempt" too (which take no edit period), is
          // refused in a closed quarter; the quarter is locked after the scope checks and before
          // the first row lock (`.claude/rules/database.md`; permission review, M4).
          await lockOpenJournalQuarter(transaction, quarterId, journalId);
          await holdSubjectSwitches(transaction, unlocked.subjectId);
          const [journal] = await journalRows(transaction, branchId, { journalId });
          if (journal === undefined) throw notFound();
          if (switchesIn(journal, quarterId)?.ratingExam !== true) {
            throw new ApiException('rating_exam_off', 409);
          }
          const scene: Scene = {
            access,
            branchId,
            journal,
            quarterId,
            today,
            rights,
            requestId,
            staffId,
          };
          await work(transaction, scene, scoped);
          const answer = await ratingExamOf(transaction, {
            journal,
            quarterId,
            rights,
            today,
            studentIds: null,
            staffId,
            now: await transactionMoment(transaction),
            requests: requestsUnlocks(access, branchId),
          });
          if (answer === null) throw new ApiException('rating_exam_off', 409);
          return answer;
        }),
      RATING_REFUSALS,
    );
  }

  /**
   * The rating exam row, locked FOR UPDATE; written at the first write (decision
   * 4). Two first writes at one moment meet on the unique key: the second
   * waits and then reads the row the first wrote.
   */
  private async lockedRow(
    transaction: Transaction,
    scene: Scene,
  ): Promise<RatingRow & { readonly fresh: boolean }> {
    const found = await ratingRowOf(transaction, scene.journal.id, scene.quarterId, 'update');
    if (found !== null) return { ...found, fresh: false };
    const moment = await transactionMoment(transaction);
    await transaction
      .insertInto('journal_rating_exams')
      .values({
        branch_id: scene.branchId,
        journal_id: scene.journal.id,
        quarter_id: scene.quarterId,
        version: 1,
        changed_by: scene.access.accountId,
        changed_at: moment,
      })
      .onConflict((conflict) =>
        conflict.columns(['branch_id', 'journal_id', 'quarter_id']).doNothing(),
      )
      .execute();
    const row = await ratingRowOf(transaction, scene.journal.id, scene.quarterId, 'update');
    if (row === null) throw new Error('The rating exam row was just written.');
    return {
      ...row,
      fresh:
        row.version === 1 &&
        row.examDate === null &&
        !row.notHeld &&
        row.total === RATING_TOTAL_DEFAULT,
    };
  }
}
