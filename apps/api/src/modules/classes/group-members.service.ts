import { pastMoverOf, refuseScheduledMoveRow } from './student-moves.js';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import {
  nextDay,
  schoolDateOf,
  groupSetsOf,
  type AutomaticPlacementResult,
  type ErrorCode,
  type ErrorDetail,
  type GroupMembers as GroupMembersAnswer,
  type GroupPlacement,
  type GroupSetAutomatic,
  type GroupSetBoard,
  type GroupSetList,
  type GroupSetListQuery,
  type GroupSetQuery,
  type GroupTakeOut,
  type GroupTakeOutResult,
  type SchoolGroup,
  type UnplacedStudent,
  type SchoolDate,
  isOwnClassRole,
  sexSchema,
  type Sex,
} from '@sodiq/shared';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { inGroupScope } from '../access/group-scope.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { followJournal, lockStudentEntries, settle } from '../journal/journal-entries.js';
import { notFound, refusingConstraints } from '../setup/setup-refusals.js';
import { lockPlacementStudents, type PlacementStudent } from './class-placement.js';
import { branchOf, zoneOf } from './classes.service.js';
import {
  GROUP_MEMBERSHIP_REFUSALS,
  groupMembersPeak,
  groupRangesFrom,
  peakWith,
  lockGroups,
} from './group-membership-rows.js';
import { classesOfGroups, readGroupRow, readGroups, type GroupRow } from './group-rows.js';
import { readerOf } from './groups.service.js';
import { openTo, SeatBook, sexesOf, smallestGroup } from './class-groups.js';

/** A group as a placement reads it, after its lock. */
interface PlacementGroupRow {
  id: string;
  branchId: string;
  subjectId: string;
  name: string;
  nameKey: string;
  maxSize: number;
  archived: boolean;
  yearStatus: string;
  yearStart: SchoolDate;
  /** The day after the year's end. */
  yearUntil: SchoolDate;
  classIds: string[];
  /** 0171: for girls only, boys only, or everyone (`null`). */
  sex: Sex | null;
}

/** A group row a placement writes: inside the class row that holds its first day (decision 7). */
interface PlannedGroupRow {
  studentId: string;
  groupId: string;
  from: SchoolDate;
  until: SchoolDate;
  ownUntil: SchoolDate;
  leavingId: string | null;
  /**
   * The scheduled move that cut the class row holding the row (task 3.3a,
   * correction 1): the row is written already cut by it, naming it.
   */
  endedByMoveId: string | null;
  /**
   * The review tag of an automatic row (`edge/students-classes-groups`, first
   * row): set unless the group was the only one open to the student.
   */
  review?: boolean;
}

/** The refusal of one student, named in the details of the answer. */
const studentDetail = (index: number, studentId: string, code: ErrorCode): ErrorDetail => ({
  path: `students.${String(index)}`,
  code,
  message: `The student is refused: ${code}.`,
  recordId: studentId,
});

/** Whether the student has an entry in the group's journals on or after the day (0193). */
async function hasEntries(
  transaction: Transaction,
  studentId: string,
  groupId: string,
  from: SchoolDate,
): Promise<boolean> {
  const found = await sql<{ has: boolean }>`
    select group_member_has_entries(${studentId}::uuid, ${groupId}::uuid, ${from}::date) as has
  `.execute(transaction);
  return found.rows[0]?.has === true;
}

/** Whether the quarter of the year that holds the day is closed. */
async function quarterClosedOn(
  transaction: Transaction,
  yearId: string,
  day: SchoolDate,
): Promise<boolean> {
  const found = await sql<{ closed: boolean }>`
    select coalesce(bool_or(quarter_is_closed(q.id)), false) as closed
    from quarters q
    where q.academic_year_id = ${yearId}::uuid and q.start_date <= ${day}::date and q.end_date >= ${day}::date
  `.execute(transaction);
  return found.rows[0]?.closed === true;
}

/** Whether a full exemption of the subject (or of all subjects) is in force on the day (0193). */
async function fullyExemptOn(
  transaction: Transaction,
  studentId: string,
  subjectId: string,
  day: SchoolDate,
): Promise<boolean> {
  const found = await sql<{ exempt: boolean }>`
    select student_full_exemption_days(${studentId}::uuid, ${subjectId}::uuid) @> ${day}::date as exempt
  `.execute(transaction);
  return found.rows[0]?.exempt === true;
}

/** The classes of a set's groups, once each, by grade and name. */
function setClassesOf(groups: readonly SchoolGroup[]) {
  const byId = new Map(
    groups.flatMap((group) =>
      group.classes.map(
        (one) => [one.id, { id: one.id, grade: one.grade, name: one.name }] as const,
      ),
    ),
  );
  return [...byId.values()].sort(
    (a, b) => a.grade - b.grade || a.name.localeCompare(b.name, 'en') || (a.id < b.id ? -1 : 1),
  );
}

/** The class row of a student that holds `day` in one of `classIds`, rows with days only. */
function classRowOn(student: PlacementStudent, classIds: ReadonlySet<string>, day: SchoolDate) {
  return student.memberships.find(
    (row) =>
      row.validFrom < row.validUntil &&
      row.validFrom <= day &&
      day < row.validUntil &&
      classIds.has(row.classId.toLowerCase()),
  );
}

/**
 * Group membership (task 3.2b, pull request #92): the Students tab of a group,
 * "Put into a group", the withdraw of a planned placement, "Mark reviewed",
 * and the bulk placement screen with "Place automatically". The area
 * `groups` (decision 6): `view` reads the tab in the scope of 3.2a, `edit`
 * places, withdraws, marks reviewed and reads the screen.
 *
 * Lock order (spec review of the plan, must-fix 1): the students FOR UPDATE
 * in the order of their id, then the groups FOR UPDATE in the order of their
 * id, then the writes; the guard of the database (0048) re-takes the group.
 * A leaving and a class withdraw take the student, then its classes, then
 * its groups (`cutGroupRows`, `withdrawGroupRows`); a group edit takes its
 * classes, then the group. No two of them wait for each other in opposite
 * orders.
 */
@Injectable()
export class GroupMembers {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
  ) {}

  /**
   * The Students tab: 404 for an unknown or another branch's group, 403
   * outside the scope. A reader whose scope fits the group only as a Tutor
   * reads the members of own classes and a count of the others (decision 4).
   */
  members(access: Access, groupId: string): Promise<GroupMembersAnswer> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const row = await readGroupRow(transaction, groupId);
      const classIds = ((await classesOfGroups(transaction, [groupId])).get(groupId) ?? []).map(
        (one) => one.id.toLowerCase(),
      );
      const key = { subjectId: row.subject_id, classIds };
      if (inGroupScope(access.permitting, key) === undefined) {
        throw new ApiException('permission_denied', 403);
      }
      const wide =
        inGroupScope(
          access.permitting.filter((assignment) => !isOwnClassRole(assignment.role)),
          key,
        ) !== undefined;
      const own = new Set(
        access.permitting
          .filter((assignment) => isOwnClassRole(assignment.role))
          .flatMap((assignment) => assignment.classIds),
      );
      return this.readMembers(transaction, branchId, row, (classId) =>
        wide ? true : own.has(classId.toLowerCase()),
      );
    });
  }

  /** "Put into a group" from a date, all or none; refused students are named in `details`. */
  place(
    access: Access,
    groupId: string,
    input: GroupPlacement,
    requestId: string,
  ): Promise<GroupMembersAnswer> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          await this.refuseOutsideScope(transaction, access, groupId);
          const students = await lockPlacementStudents(
            transaction,
            input.students.map((student) => student.id),
          );
          const [group] = await this.lockPlacementGroups(transaction, [groupId]);
          if (group === undefined) {
            throw notFound();
          }
          this.checkGroup(group, input.from);
          const rows: PlannedGroupRow[] = [];
          const details: ErrorDetail[] = [];
          const classIds = new Set(group.classIds);
          input.students.forEach(({ id }, index) => {
            const student = students.get(id);
            if (student === undefined) {
              throw notFound();
            }
            const held = classRowOn(student, classIds, input.from);
            if (held === undefined) {
              details.push(studentDetail(index, id, 'student_not_in_group_class'));
              return;
            }
            rows.push({
              studentId: id,
              groupId,
              from: input.from,
              until: held.validUntil,
              ownUntil: held.ownUntil,
              leavingId: held.endedBy === 'leaving' ? held.leavingId : null,
              endedByMoveId: held.endedBy === 'transfer' ? held.endedByMoveId : null,
            });
          });
          await this.refuseHeldGroups(transaction, input, details, group.subjectId);
          const first = details[0];
          if (first !== undefined) {
            throw new ApiException(first.code as ErrorCode, 409, undefined, details);
          }
          // Date by date, as the guard counts (spec review of the build, should-fix 1).
          const existing = await groupRangesFrom(transaction, groupId, input.from);
          if (peakWith(existing, rows) > group.maxSize) {
            const until = rows.reduce(
              (latest, row) => (row.until > latest ? row.until : latest),
              input.from,
            );
            const free =
              group.maxSize - (await groupMembersPeak(transaction, groupId, input.from, until));
            throw new ApiException('group_full', 409, undefined, [
              {
                path: 'students',
                code: 'group_full',
                message: 'The group has fewer free seats than students.',
                freeSeats: Math.max(free, 0),
              },
            ]);
          }
          await this.write(transaction, access, group, rows, 'placement', requestId);
          return this.readMembers(
            transaction,
            branchId,
            await readGroupRow(transaction, groupId),
            () => true,
          );
        }),
      GROUP_MEMBERSHIP_REFUSALS,
    );
  }

  /**
   * The withdraw of a planned group placement ("It can be changed or
   * cancelled until the date"): its range becomes empty, for good. One in
   * force is moved by a transfer (3.3); one already withdrawn is answered as
   * it is.
   */
  withdraw(
    access: Access,
    groupId: string,
    memberId: string,
    requestId: string,
  ): Promise<GroupMembersAnswer> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          const studentId = await this.memberOf(transaction, groupId, memberId);
          await this.refuseOutsideScope(transaction, access, groupId);
          await lockPlacementStudents(transaction, [studentId]);
          // The student's journal entries before the first write of a group row, in the order of
          // a move (`.claude/rules/journal.md`).
          await lockStudentEntries(transaction, [studentId]);
          await lockGroups(transaction, [groupId]);
          const row = await transaction
            .selectFrom('group_memberships')
            .select([
              'valid_from',
              'valid_until',
              'ended_by',
              'cause',
              'written_by_move_id',
              'ended_by_move_id',
            ])
            .where('id', '=', memberId)
            .executeTakeFirstOrThrow();
          // A row with no day (withdrawn, or emptied by a leaving) is answered as it is:
          // an empty range keeps its cause (spec review of the build, should-fix 8).
          if (row.valid_from < row.valid_until) {
            const today = schoolDateOf(
              await transactionMoment(transaction),
              await zoneOf(transaction, branchId),
            );
            if (row.valid_from <= today) {
              throw new ApiException(
                row.valid_until > today
                  ? 'group_membership_in_force'
                  : 'group_membership_not_planned',
                409,
              );
            }
            // Task 3.3a: a row of a scheduled move goes with the move.
            await refuseScheduledMoveRow(transaction, row);
            await transaction
              .updateTable('group_memberships')
              .set({ valid_until: row.valid_from, ended_by: 'withdrawn', leaving_id: null })
              .where('id', '=', memberId)
              .execute();
            await this.audit.record(transaction, {
              branchId,
              actorId: access.accountId,
              assignmentId: access.assignmentId,
              action: 'student.group_withdrawn',
              record: { type: 'student', id: studentId },
              oldValue: {
                groupId,
                membershipId: memberId,
                from: row.valid_from,
                until: row.valid_until,
              },
              newValue: { until: row.valid_from, endedBy: 'withdrawn' },
              requestId,
            });
          }
          return this.readMembers(
            transaction,
            branchId,
            await readGroupRow(transaction, groupId),
            () => true,
          );
        }),
      GROUP_MEMBERSHIP_REFUSALS,
    );
  }

  /**
   * "Take out of the group" (`05`, Group sets; task 11.29): for a member in force or past, when
   * the placement was wrong and the right group is not decided yet.
   *
   * - With nothing entered for the student in the group's journals since the row began, and its
   *   first day in no closed quarter, the row is removed "as if it never was" (`removed`).
   * - Otherwise it ends on `from` (`taken_out`): tomorrow by default, from the injected clock
   *   in the branch's time zone; today only with nothing entered today; a past date only for the
   *   Super Admin and the Academic Vice Principal, in an open quarter. Entries on or after the
   *   date are refused, so the person moves the date past them (decision 19).
   * - A Head Teacher or a Senior Head Teacher may not take out a student under a full exemption
   *   of the subject in force on the date (correction 2 of the plan review; `07`, Exemptions:
   *   only "the Academic Vice Principal or the Super Admin takes them out").
   *
   * A planned row is withdrawn, never taken out; a row of a scheduled move goes with the move.
   */
  takeOut(
    access: Access,
    groupId: string,
    memberId: string,
    input: GroupTakeOut,
    requestId: string,
  ): Promise<GroupTakeOutResult> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          const studentId = await this.memberOf(transaction, groupId, memberId);
          await this.refuseOutsideScope(transaction, access, groupId);
          await lockPlacementStudents(transaction, [studentId]);
          // The student's journal entries before anything is read or written, on both paths
          // (`.claude/rules/journal.md`; the review of the code, round 1, finding 4): a cell saved
          // at the same moment commits first, so `hasEntries` sees it and the row is taken out
          // from a date instead of removed.
          await lockStudentEntries(transaction, [studentId]);
          await lockGroups(transaction, [groupId]);
          const row = await transaction
            .selectFrom('group_memberships')
            .innerJoin('groups', 'groups.id', 'group_memberships.group_id')
            .select([
              'group_memberships.valid_from',
              'group_memberships.valid_until',
              'group_memberships.ended_by',
              'group_memberships.cause',
              'group_memberships.written_by_move_id',
              'group_memberships.ended_by_move_id',
              'group_memberships.subject_id',
              'groups.academic_year_id',
            ])
            .where('group_memberships.id', '=', memberId)
            .executeTakeFirstOrThrow();
          const today = schoolDateOf(
            await transactionMoment(transaction),
            await zoneOf(transaction, branchId),
          );
          if (row.valid_from >= row.valid_until || row.valid_until <= today) {
            throw new ApiException('group_membership_not_in_force', 409);
          }
          if (row.valid_from > today) {
            throw new ApiException('group_membership_planned', 409);
          }
          await refuseScheduledMoveRow(transaction, row);
          const past = pastMoverOf(access);
          const from = input.from ?? nextDay(today);
          const removable =
            !(await hasEntries(transaction, studentId, groupId, row.valid_from)) &&
            !(await quarterClosedOn(transaction, row.academic_year_id, row.valid_from));
          // The exemption decides the part only the Academic Vice Principal and the Super Admin
          // may do; the audit entry then names that assignment (api rules, task 2.1).
          const exemptNow = await fullyExemptOn(
            transaction,
            studentId,
            row.subject_id,
            removable ? today : from,
          );
          if (past === undefined && exemptNow) {
            throw new ApiException('group_take_out_exempt', 409);
          }
          if (removable) {
            await transaction
              .updateTable('group_memberships')
              // 0193 sets its own end too: a give-back never grows it back.
              .set({ valid_until: row.valid_from, ended_by: 'removed', leaving_id: null })
              .where('id', '=', memberId)
              .execute();
            await this.audit.record(transaction, {
              branchId,
              actorId: access.accountId,
              assignmentId: past !== undefined && exemptNow ? past.id : access.assignmentId,
              action: 'student.group_removed',
              record: { type: 'student', id: studentId },
              oldValue: {
                groupId,
                membershipId: memberId,
                from: row.valid_from,
                until: row.valid_until,
              },
              newValue: { until: row.valid_from, endedBy: 'removed' },
              requestId,
            });
            return { result: 'removed' as const, from: row.valid_from };
          }
          if (from <= row.valid_from || from >= row.valid_until) {
            throw new ApiException('group_take_out_date', 409);
          }
          if (from < today && past === undefined) {
            throw new ApiException('group_take_out_past_date', 403);
          }
          if (from < today && (await quarterClosedOn(transaction, row.academic_year_id, from))) {
            throw new ApiException('group_quarter_closed', 409);
          }
          if (from === today && (await hasEntries(transaction, studentId, groupId, from))) {
            throw new ApiException('group_take_out_has_entries_today', 409);
          }
          // `05`, Group sets: "the entries on or after the date handled as for a backdated
          // transfer": listed, then voided with a reason, or the date moved past them.
          const follow = await followJournal(transaction, studentId, from);
          await transaction
            .updateTable('group_memberships')
            .set({
              valid_until: from,
              ended_by: 'taken_out',
              leaving_id: null,
              ended_by_move_id: null,
            })
            .where('id', '=', memberId)
            .execute();
          const journal = await settle(transaction, follow, {
            source: { groupMembershipId: memberId },
            actorId: access.accountId,
            choice: input.journalEntries,
            voidable: from < today,
            opensOptional: false,
          });
          await this.audit.record(transaction, {
            branchId,
            actorId: access.accountId,
            assignmentId:
              past !== undefined && (from < today || exemptNow) ? past.id : access.assignmentId,
            action: 'student.group_taken_out',
            record: { type: 'student', id: studentId },
            oldValue: {
              groupId,
              membershipId: memberId,
              from: row.valid_from,
              until: row.valid_until,
            },
            newValue: {
              until: from,
              endedBy: 'taken_out',
              ...(journal.journalVoids.length === 0 ? {} : { journalVoids: journal.journalVoids }),
            },
            requestId,
          });
          return { result: 'taken_out' as const, from };
        }),
      GROUP_MEMBERSHIP_REFUSALS,
    );
  }

  /** 403 unless the reader's scope fits the group (task 11.29: the Head Teachers place). */
  private async refuseOutsideScope(
    transaction: Transaction,
    access: Access,
    groupId: string,
  ): Promise<void> {
    const row = await readGroupRow(transaction, groupId);
    const classIds = ((await classesOfGroups(transaction, [groupId])).get(groupId) ?? []).map(
      (one) => one.id,
    );
    if (inGroupScope(access.permitting, { subjectId: row.subject_id, classIds }) === undefined) {
      throw new ApiException('permission_denied', 403);
    }
  }

  /** "Mark reviewed": the tag "placed automatically, review" goes, for good (decision 3). */
  reviewed(
    access: Access,
    groupId: string,
    memberId: string,
    requestId: string,
  ): Promise<GroupMembersAnswer> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          const studentId = await this.memberOf(transaction, groupId, memberId);
          await lockPlacementStudents(transaction, [studentId]);
          const row = await transaction
            .selectFrom('group_memberships')
            .select('review')
            .where('id', '=', memberId)
            .executeTakeFirstOrThrow();
          if (row.review) {
            await transaction
              .updateTable('group_memberships')
              .set({ review: false })
              .where('id', '=', memberId)
              .execute();
            await this.audit.record(transaction, {
              branchId,
              actorId: access.accountId,
              assignmentId: access.assignmentId,
              action: 'student.group_reviewed',
              record: { type: 'student', id: studentId },
              oldValue: { groupId, membershipId: memberId, review: true },
              newValue: { review: false },
              requestId,
            });
          }
          return this.readMembers(
            transaction,
            branchId,
            await readGroupRow(transaction, groupId),
            () => true,
          );
        }),
      GROUP_MEMBERSHIP_REFUSALS,
    );
  }

  /**
   * The Groups page by set (`05`, Group sets; task 11.29): one row per set of the groups the
   * reader sees, with the students of its classes placed, not placed and exempt in no group
   * today. A set is shown when the reader's scope fits one of its groups; a Tutor's counts are
   * the whole set's (decision 17). Archived groups only under the switch.
   */
  sets(access: Access, query: GroupSetListQuery): Promise<GroupSetList> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const today = schoolDateOf(
        await transactionMoment(transaction),
        await zoneOf(transaction, branchId),
      );
      const all = (await readGroups(transaction, readerOf(access))).filter(
        (group) => query.archived === 'true' || !group.archived,
      );
      const byId = new Map(all.map((group) => [group.id, group]));
      const sets = groupSetsOf(
        all.map((group) => ({
          id: group.id,
          subjectId: group.subject.id,
          academicYearId: group.academicYearId,
          classIds: group.classes.map((one) => one.id),
        })),
      );
      const rows: GroupSetList['sets'] = [];
      for (const ids of sets) {
        const groups = ids.flatMap((id) => byId.get(id) ?? []);
        const [first] = groups;
        if (first === undefined) continue;
        const inScope = groups.some(
          (group) =>
            inGroupScope(access.permitting, {
              subjectId: group.subject.id,
              classIds: group.classes.map((one) => one.id),
            }) !== undefined,
        );
        if (!inScope) continue;
        if (query.subjectId !== undefined && first.subject.id !== query.subjectId) continue;
        if (query.academicYearId !== undefined && first.academicYearId !== query.academicYearId)
          continue;
        if (
          query.grade !== undefined &&
          !groups.some((group) => group.classes.some((one) => one.grade === query.grade))
        )
          continue;
        if (
          query.teacherId !== undefined &&
          !groups.some((group) => group.teacher?.id === query.teacherId)
        )
          continue;
        const classes = setClassesOf(groups);
        const open = groups
          .filter((group) => !group.archived)
          .map((group) => ({
            id: group.id,
            classIds: group.classes.map((one) => one.id.toLowerCase()),
            sex: group.sex,
          }));
        const notPlaced = await this.unplacedOf(transaction, first.subject.id, open, today);
        const exempt = await this.exemptNoGroupOf(transaction, first.subject.id, open, today);
        let placed = 0;
        for (const group of open) placed += await this.membersOn(transaction, group.id, today);
        if (query.notPlaced === 'true' && notPlaced.length === 0) continue;
        rows.push({
          key: first.id,
          subject: first.subject,
          classes,
          groups,
          placed,
          notPlaced: notPlaced.length,
          exemptNoGroup: exempt.length,
        });
      }
      return { sets: rows, today };
    });
  }

  /**
   * The set's page (`05`, Group sets; task 11.29) on a date (today by default): the groups of
   * the set of the path's group side by side, the students not placed on the date and the exempt
   * students in no group. 404 for an unknown or another branch's group, 403 outside the scope;
   * a Tutor reads the students of own classes and a count of the others (decision 17).
   */
  board(access: Access, groupId: string, query: GroupSetQuery): Promise<GroupSetBoard> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const today = schoolDateOf(
        await transactionMoment(transaction),
        await zoneOf(transaction, branchId),
      );
      const on = query.on ?? today;
      const set = await this.setOf(transaction, access, groupId);
      const shows = this.showsOf(access, set);
      const open = set.groups.filter((group) => !group.archived);
      const notPlaced = await this.unplacedOf(transaction, set.subject.id, open, on);
      const exempt = await this.exemptNoGroupOf(transaction, set.subject.id, open, on);
      const groups: GroupSetBoard['groups'] = [];
      for (const group of set.groups) {
        groups.push({
          id: group.id,
          name: group.name,
          language: group.language,
          classes: group.classes,
          maxSize: group.maxSize,
          sex: group.sex,
          members: await this.membersOn(transaction, group.id, on),
          free: group.maxSize - (await groupMembersPeak(transaction, group.id, on, null)),
          teacher: group.teacher,
          archived: group.archived,
        });
      }
      const named = notPlaced.filter((one) => shows(one.class.id));
      const namedExempt = exempt.filter((one) => shows(one.class.id));
      return {
        key: set.key,
        subject: set.subject,
        classes: set.classes,
        groups,
        notPlaced: named.map(({ classFrom, ...one }) => ({ ...one, from: classFrom })),
        exemptNoGroup: namedExempt,
        othersCount: notPlaced.length - named.length + (exempt.length - namedExempt.length),
        on,
        today,
      };
    });
  }

  /**
   * "Place automatically" on a set's page (`05`, Group sets: "puts every student not placed
   * into the smallest suitable group … and skips exempt students"; `edge/students-classes-
   * groups`: "Bulk placement puts students into the smallest suitable group and tags them
   * \"placed automatically, review\""): every student the page lists as not placed on the date,
   * chosen again after the students are locked, into the set's groups only: the group that draws
   * from the student's class with a free seat on every date of the row and the fewest members on
   * the date, ties by name then id; the students in the order of surname, first name and UID,
   * each taking its seat before the next is decided. All or none.
   */
  automatic(
    access: Access,
    groupId: string,
    input: GroupSetAutomatic,
    requestId: string,
  ): Promise<AutomaticPlacementResult> {
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          const set = await this.setOf(transaction, access, groupId);
          const seen = set.groups.filter((group) => !group.archived);
          // A date of a closed year: its groups stay as they were.
          if (set.yearStatus === 'closed') {
            throw new ApiException('group_year_closed', 409);
          }
          const candidates = await this.unplacedOf(transaction, set.subject.id, seen, input.from);
          if (candidates.length === 0) {
            return { placed: [] };
          }
          const students = await lockPlacementStudents(
            transaction,
            candidates.map((student) => student.id),
          );
          const groups = (
            await this.lockPlacementGroups(
              transaction,
              seen.map((group) => group.id),
            )
          ).filter((group) => !group.archived);
          // Read again under the locks: a placement that came first is no longer a candidate.
          const screen = groups.map((group) => ({
            id: group.id,
            classIds: group.classIds,
            sex: group.sex,
          }));
          const still = new Set(
            (await this.unplacedOf(transaction, set.subject.id, screen, input.from)).map(
              (one) => one.id,
            ),
          );
          const order = candidates.filter((one) => still.has(one.id));
          const rows: PlannedGroupRow[] = [];
          const details: ErrorDetail[] = [];
          for (const group of groups) {
            this.checkGroup(group, input.from);
          }
          // One rule for the set's page and the class paths (task 3.2c, decision 7).
          const book = new SeatBook(transaction);
          const sexes = await sexesOf(
            transaction,
            order.map((one) => one.id),
          );
          for (const [index, candidate] of order.entries()) {
            const student = students.get(candidate.id);
            if (student === undefined) {
              throw notFound();
            }
            // 0171: only the groups open to the student by sex are offered.
            const offered = groups.filter(
              (group) =>
                classRowOn(student, new Set(group.classIds), input.from) !== undefined &&
                openTo(group, sexes.get(student.id.toLowerCase()) ?? null),
            );
            const held = classRowOn(
              student,
              new Set(offered.flatMap((group) => group.classIds)),
              input.from,
            );
            const best =
              held === undefined
                ? undefined
                : await smallestGroup(book, offered, { from: input.from, until: held.validUntil });
            if (best === undefined || held === undefined) {
              details.push({
                ...studentDetail(index, student.id, 'placement_no_seat'),
                path: 'students',
              });
              continue;
            }
            book.add(best.id, { from: input.from, until: held.validUntil });
            rows.push({
              studentId: student.id,
              groupId: best.id,
              from: input.from,
              until: held.validUntil,
              ownUntil: held.ownUntil,
              leavingId: held.endedBy === 'leaving' ? held.leavingId : null,
              endedByMoveId: held.endedBy === 'transfer' ? held.endedByMoveId : null,
              // "A student placed in the only group open to them is not tagged."
              review: offered.length > 1,
            });
          }
          const first = details[0];
          if (first !== undefined) {
            throw new ApiException('placement_no_seat', 409, undefined, details);
          }
          const byId = new Map(groups.map((group) => [group.id, group]));
          for (const row of rows) {
            const group = byId.get(row.groupId);
            if (group !== undefined) {
              await this.write(transaction, access, group, [row], 'automatic', requestId);
            }
          }
          return {
            placed: rows.map((row) => ({ studentId: row.studentId, groupId: row.groupId })),
          };
        }),
      GROUP_MEMBERSHIP_REFUSALS,
    );
  }

  /** The member row of the path, of the group of the path and the branch of the request; 404 otherwise. */
  private async memberOf(
    transaction: Transaction,
    groupId: string,
    memberId: string,
  ): Promise<string> {
    await readGroupRow(transaction, groupId);
    const found = await transaction
      .selectFrom('group_memberships')
      .select('student_id')
      .where('id', '=', memberId)
      .where('group_id', '=', groupId)
      .executeTakeFirst();
    if (found === undefined) {
      throw notFound();
    }
    return found.student_id;
  }

  /** The subject of the screen: unknown is 404. */
  private async requireSubject(transaction: Transaction, subjectId: string): Promise<void> {
    const found = await transaction
      .selectFrom('subjects')
      .select('id')
      .where('id', '=', subjectId)
      .executeTakeFirst();
    if (found === undefined) {
      throw notFound();
    }
  }

  /** The groups locked FOR UPDATE in the order of their id, then read. */
  private async lockPlacementGroups(
    transaction: Transaction,
    groupIds: readonly string[],
  ): Promise<PlacementGroupRow[]> {
    await lockGroups(transaction, groupIds);
    if (groupIds.length === 0) {
      return [];
    }
    const rows = await transaction
      .selectFrom('groups')
      .innerJoin('academic_years', 'academic_years.id', 'groups.academic_year_id')
      .select([
        'groups.id',
        'groups.branch_id',
        'groups.subject_id',
        'groups.name',
        'groups.name_key',
        'groups.max_size',
        'groups.sex',
        'groups.archived_at',
        'academic_years.status',
        'academic_years.start_date',
        'academic_years.end_date',
      ])
      .where('groups.id', 'in', [...groupIds])
      .orderBy('groups.id')
      .execute();
    const classes = await classesOfGroups(
      transaction,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      id: row.id,
      branchId: row.branch_id,
      subjectId: row.subject_id,
      name: row.name,
      nameKey: row.name_key ?? row.name,
      maxSize: row.max_size,
      archived: row.archived_at !== null,
      sex: row.sex === null ? null : sexSchema.parse(row.sex),
      yearStatus: row.status,
      yearStart: row.start_date,
      yearUntil: nextDay(row.end_date),
      classIds: (classes.get(row.id) ?? []).map((one) => one.id.toLowerCase()),
    }));
  }

  /** The group's own refusals: archived, a closed year, a date outside the year. */
  private checkGroup(group: PlacementGroupRow, from: SchoolDate): void {
    if (group.archived) {
      throw new ApiException('group_archived', 409);
    }
    if (group.yearStatus === 'closed') {
      throw new ApiException('group_year_closed', 409);
    }
    if (from < group.yearStart || from >= group.yearUntil) {
      throw new ApiException('group_membership_outside_year', 409, undefined, [
        {
          path: 'from',
          code: 'group_membership_outside_year',
          message: 'The date is outside the year.',
        },
      ]);
    }
  }

  /**
   * `student_has_group` (decision 10): a group of the subject on or after the
   * date. Read after the students are locked; named in `details`.
   */
  private async refuseHeldGroups(
    transaction: Transaction,
    input: GroupPlacement,
    details: ErrorDetail[],
    subjectId: string,
  ): Promise<void> {
    const held = new Set(
      (
        await transaction
          .selectFrom('group_memberships')
          .select('student_id')
          .where(
            'student_id',
            'in',
            input.students.map((student) => student.id),
          )
          .where('subject_id', '=', subjectId)
          .whereRef('valid_from', '<', 'valid_until')
          .where('valid_until', '>', input.from)
          .execute()
      ).map((row) => row.student_id.toLowerCase()),
    );
    input.students.forEach(({ id }, index) => {
      if (held.has(id.toLowerCase()) && !details.some((one) => one.recordId === id)) {
        details.push(studentDetail(index, id, 'student_has_group'));
      }
    });
    details.sort((a, b) => Number(a.path.split('.')[1]) - Number(b.path.split('.')[1]));
  }

  /** Writes the rows and one audit entry per student on the student record. */
  private async write(
    transaction: Transaction,
    access: Access,
    group: PlacementGroupRow,
    rows: readonly PlannedGroupRow[],
    cause: 'placement' | 'automatic',
    requestId: string,
  ): Promise<void> {
    for (const row of rows) {
      const review = cause === 'automatic' && row.review !== false;
      const written = await transaction
        .insertInto('group_memberships')
        .values({
          branch_id: group.branchId,
          student_id: row.studentId,
          group_id: group.id,
          subject_id: group.subjectId,
          valid_from: row.from,
          valid_until: row.until,
          own_until: row.ownUntil,
          cause,
          review,
          ended_by:
            row.leavingId !== null ? 'leaving' : row.endedByMoveId !== null ? 'transfer' : null,
          leaving_id: row.leavingId,
          ended_by_move_id: row.endedByMoveId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(transaction, {
        branchId: group.branchId,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'student.group_joined',
        record: { type: 'student', id: row.studentId },
        newValue: {
          groupId: group.id,
          membershipId: written.id,
          from: row.from,
          until: row.until,
          cause,
          review,
        },
        requestId,
      });
    }
  }

  /** The members of a group on a day: rows with days that hold it. */
  private async membersOn(
    transaction: Transaction,
    groupId: string,
    day: SchoolDate,
  ): Promise<number> {
    const found = await transaction
      .selectFrom('group_memberships')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('group_id', '=', groupId)
      .whereRef('valid_from', '<', 'valid_until')
      .where('valid_from', '<=', day)
      .where('valid_until', '>', day)
      .executeTakeFirstOrThrow();
    return Number(found.count);
  }

  /**
   * The set of the path's group (task 11.29, decision 9): the groups of its subject and year,
   * active ones and the path's own, linked by a shared class (`groupSetsOf`), by name; 404 for
   * an unknown or another branch's group, 403 when the reader's scope fits none of them.
   */
  private async setOf(transaction: Transaction, access: Access, groupId: string) {
    const row = await readGroupRow(transaction, groupId);
    const all = (await readGroups(transaction, readerOf(access))).filter(
      (group) =>
        group.subject.id === row.subject_id &&
        group.academicYearId === row.academic_year_id &&
        (!group.archived || group.id === row.id),
    );
    const sets = groupSetsOf(
      all.map((group) => ({
        id: group.id,
        subjectId: group.subject.id,
        academicYearId: group.academicYearId,
        classIds: group.classes.map((one) => one.id),
      })),
    );
    const ids = new Set(sets.find((one) => one.includes(row.id)) ?? [row.id]);
    const groups = all.filter((group) => ids.has(group.id));
    const [first] = groups;
    if (first === undefined) {
      throw notFound();
    }
    const scoped = groups.some(
      (group) =>
        inGroupScope(access.permitting, {
          subjectId: group.subject.id,
          classIds: group.classes.map((one) => one.id),
        }) !== undefined,
    );
    if (!scoped) {
      throw new ApiException('permission_denied', 403);
    }
    return {
      key: first.id,
      subject: first.subject,
      yearStatus: first.yearStatus,
      classes: setClassesOf(groups),
      groups: groups.map((group) => ({
        id: group.id,
        name: group.name,
        language: group.language,
        maxSize: group.maxSize,
        sex: group.sex,
        archived: group.archived,
        teacher: group.teacher,
        classes: group.classes.map((one) => ({ id: one.id, grade: one.grade, name: one.name })),
        classIds: group.classes.map((one) => one.id.toLowerCase()),
      })),
    };
  }

  /**
   * Which students of a set the reader names (decision 17, as `members`): every one for a
   * reader whose scope fits a group of the set other than as a Tutor; a Tutor those of own classes.
   */
  private showsOf(
    access: Access,
    set: {
      readonly subject: { readonly id: string };
      readonly groups: readonly { readonly classIds: readonly string[] }[];
    },
  ): (classId: string) => boolean {
    const wide = set.groups.some(
      (group) =>
        inGroupScope(
          access.permitting.filter((assignment) => !isOwnClassRole(assignment.role)),
          { subjectId: set.subject.id, classIds: group.classIds },
        ) !== undefined,
    );
    const own = new Set(
      access.permitting
        .filter((assignment) => isOwnClassRole(assignment.role))
        .flatMap((assignment) => assignment.classIds),
    );
    return (classId) => wide || own.has(classId.toLowerCase());
  }

  /**
   * The exempt students in no group on a day (`05`, Group sets; `07`, Exemptions): a class row
   * on the day in a class a group of the set open to them draws from, no group row of the subject
   * on the day, and a full exemption of the subject (or of all subjects) in force on the day, not
   * voided; with its kind and dates, never its reason. By surname, first name and UID.
   */
  private async exemptNoGroupOf(
    transaction: Transaction,
    subjectId: string,
    groups: readonly { id: string; classIds: readonly string[]; sex: Sex | null }[],
    day: SchoolDate,
  ): Promise<GroupSetBoard['exemptNoGroup']> {
    const classIds = [...new Set(groups.flatMap((group) => group.classIds))];
    if (classIds.length === 0) {
      return [];
    }
    const found = await sql<{
      id: string;
      uid: string;
      first_name: string;
      last_name: string;
      sex: string;
      class_id: string;
      grade: number;
      name: string;
      start_date: string;
      end_date: string;
    }>`
      select distinct on (s.last_name, s.first_name, s.uid, s.id)
        s.id, s.uid, s.first_name, s.last_name, s.sex, c.id as class_id, c.grade, c.name,
        e.start_date::text as start_date, e.end_date::text as end_date
      from class_memberships m
      join students s on s.id = m.student_id
      join classes c on c.id = m.class_id
      join exemptions e on e.student_id = s.id
        and e.kind = 'full' and e.voided_at is null
        and e.start_date <= ${day}::date and e.end_date >= ${day}::date
        and (e.all_subjects or exists (
          select 1 from exemption_subjects x where x.exemption_id = e.id and x.subject_id = ${subjectId}::uuid
        ))
      where m.class_id = any(${sql.val(classIds)}::uuid[])
        and m.valid_from < m.valid_until and m.valid_from <= ${day}::date and m.valid_until > ${day}::date
        and not exists (
          select 1 from group_memberships g
          where g.student_id = s.id and g.subject_id = ${subjectId}::uuid
            and g.valid_from < g.valid_until and g.valid_from <= ${day}::date and g.valid_until > ${day}::date
        )
      order by s.last_name, s.first_name, s.uid, s.id, e.start_date
    `.execute(transaction);
    const open = (row: { class_id: string; sex: string }) =>
      groups.some(
        (group) =>
          group.classIds.some((one) => one.toLowerCase() === row.class_id.toLowerCase()) &&
          (group.sex === null || group.sex === row.sex),
      );
    return found.rows.filter(open).map((row) => ({
      id: row.id,
      uid: row.uid,
      firstName: row.first_name,
      lastName: row.last_name,
      class: { id: row.class_id, grade: row.grade, name: row.name },
      exemption: { kind: 'full' as const, from: row.start_date, until: row.end_date },
    }));
  }

  /**
   * The students of the screen not yet placed (decision 14), by surname, first
   * name and UID: each of a class a screen group open to them draws from (0171:
   * a girl is never listed for a subject whose groups there are all the boys').
   */
  private async unplacedOf(
    transaction: Transaction,
    subjectId: string,
    groups: readonly { id: string; classIds: readonly string[]; sex: Sex | null }[],
    day: SchoolDate,
  ): Promise<UnplacedStudent[]> {
    const classIds = [...new Set(groups.flatMap((group) => group.classIds))];
    if (classIds.length === 0) {
      return [];
    }
    const rows = await transaction
      .selectFrom('class_memberships')
      .innerJoin('students', 'students.id', 'class_memberships.student_id')
      .innerJoin('classes', 'classes.id', 'class_memberships.class_id')
      .select([
        'students.id',
        'students.uid',
        'students.first_name',
        'students.last_name',
        'classes.id as class_id',
        'classes.grade',
        'classes.name',
        'class_memberships.valid_from',
        'students.sex',
      ])
      .where('class_memberships.class_id', 'in', classIds)
      .whereRef('class_memberships.valid_from', '<', 'class_memberships.valid_until')
      .where('class_memberships.valid_from', '<=', day)
      .where('class_memberships.valid_until', '>', day)
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('group_memberships')
              .select('group_memberships.id')
              .whereRef('group_memberships.student_id', '=', 'students.id')
              .where('group_memberships.subject_id', '=', subjectId)
              .whereRef('group_memberships.valid_from', '<', 'group_memberships.valid_until')
              .where('group_memberships.valid_until', '>', day),
          ),
        ),
      )
      // Task 11.29, decision 2: a student under a full exemption of the subject in force on the
      // day needs no group and is not counted as not placed (proposal, section 4, Counters).
      .where(
        sql<boolean>`not (student_full_exemption_days(students.id, ${subjectId}::uuid) @> ${day}::date)`,
      )
      .orderBy('students.last_name')
      .orderBy('students.first_name')
      .orderBy('students.uid')
      .execute();
    const open = (row: { class_id: string; sex: string }) =>
      groups.some(
        (group) =>
          group.classIds.some((one) => one.toLowerCase() === row.class_id.toLowerCase()) &&
          (group.sex === null || group.sex === row.sex),
      );
    return rows.filter(open).map((row) => ({
      id: row.id,
      uid: row.uid,
      firstName: row.first_name,
      lastName: row.last_name,
      class: { id: row.class_id, grade: row.grade, name: row.name },
      classFrom: row.valid_from,
    }));
  }

  /**
   * The Students tab: the members in force today and the planned ones, by
   * surname, first name and UID, with the class that holds the first day of
   * each row; the free seats today and the fewest from today on, counted over
   * every member. `shows` keeps the members of the classes the reader reads.
   */
  private async readMembers(
    transaction: Transaction,
    branchId: string,
    group: GroupRow,
    shows: (classId: string) => boolean,
  ): Promise<GroupMembersAnswer> {
    const today = schoolDateOf(
      await transactionMoment(transaction),
      await zoneOf(transaction, branchId),
    );
    const classIds = ((await classesOfGroups(transaction, [group.id])).get(group.id) ?? []).map(
      (one) => one.id,
    );
    const rows = await transaction
      .selectFrom('group_memberships')
      .innerJoin('students', 'students.id', 'group_memberships.student_id')
      .innerJoin('class_memberships', (join) =>
        join
          .onRef('class_memberships.student_id', '=', 'group_memberships.student_id')
          .onRef('class_memberships.valid_from', '<=', 'group_memberships.valid_from')
          .onRef('class_memberships.valid_until', '>', 'group_memberships.valid_from'),
      )
      .innerJoin('classes', 'classes.id', 'class_memberships.class_id')
      // Task 11.30, decision 6: the group move that wrote the row, which a change, cancel or
      // undo names; a placement's row and a class move's row have none.
      .leftJoin('student_moves', (join) =>
        join
          .onRef('student_moves.id', '=', 'group_memberships.written_by_move_id')
          .on('student_moves.kind', '=', 'group'),
      )
      .select([
        'group_memberships.id',
        'group_memberships.student_id',
        'student_moves.id as move_id',
        'group_memberships.valid_from',
        'group_memberships.valid_until',
        'group_memberships.review',
        'students.uid',
        'students.first_name',
        'students.last_name',
        'classes.id as class_id',
        'classes.grade',
        'classes.name as class_name',
      ])
      .where('group_memberships.group_id', '=', group.id)
      .where('class_memberships.class_id', 'in', classIds.length === 0 ? [group.id] : classIds)
      .whereRef('group_memberships.valid_from', '<', 'group_memberships.valid_until')
      .where('group_memberships.valid_until', '>', today)
      .orderBy('students.last_name')
      .orderBy('students.first_name')
      .orderBy('students.uid')
      .orderBy('group_memberships.valid_from')
      .execute();
    const all = rows.map((row) => ({
      id: row.id,
      studentId: row.student_id,
      uid: row.uid,
      firstName: row.first_name,
      lastName: row.last_name,
      class: { id: row.class_id, grade: row.grade, name: row.class_name },
      from: row.valid_from,
      until: row.valid_until,
      state: row.valid_from <= today ? ('current' as const) : ('planned' as const),
      review: row.review,
      moveId: row.move_id,
    }));
    const members = all.filter((member) => shows(member.class.id));
    const current = all.filter((member) => member.state === 'current').length;
    return {
      members,
      othersCount: all.length - members.length,
      freeToday: group.max_size - current,
      freeLeast: group.max_size - (await groupMembersPeak(transaction, group.id, today, null)),
      today,
    };
  }
}
