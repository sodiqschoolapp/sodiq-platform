import {
  HEAD_TUTOR_MOVES_PER_YEAR,
  type ClassMoveRule,
  type ErrorDetail,
  type SchoolDate,
} from '@sodiq/shared';
import { isSchoolDay } from '@sodiq/timetable-rules';
import type { Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import type { CurrentAssignment } from '../access/current-assignments.js';
import type { Access } from '../access/permission.guard.js';
import { loadCalendarSettings } from '../setup/calendar-state.js';
import { pastMoverOf } from './student-moves.js';

/**
 * Class transfers by the Head Tutor (docs/spec/04-people.md, Movements; `03`, Transfer dates;
 * edge/students-classes-groups, the four Head Tutor rows; task 11.62, pull request #477). The
 * database guards the same rules (`student_moves_limit_head_tutor`, 0221); these checks come
 * first so that the refusals name the moves and the dates.
 */

/** The rule of a reader's class moves and the assignment that gives it (plan decision 3). */
export interface ClassMover {
  rule: ClassMoveRule;
  assignment: CurrentAssignment;
}

/**
 * The rule of the request, decided from every current assignment (`.claude/rules/api.md`): the
 * Super Admin or the Academic Vice Principal of the branch move under no limit (`04`: "the
 * moves of the Academic Vice Principal and the Super Admin neither count nor are limited");
 * otherwise the Head Tutor of the branch moves under the Head Tutor rules; otherwise nobody.
 */
export function classMoverOf(access: Access): ClassMover | undefined {
  const any = pastMoverOf(access);
  if (any !== undefined) {
    return { rule: 'any', assignment: any };
  }
  const branch = access.branchId?.toLowerCase() ?? null;
  const headTutor = access.assignments.find(
    (assignment) =>
      assignment.role === 'head_tutor' &&
      assignment.branchId !== null &&
      assignment.branchId.toLowerCase() === branch,
  );
  return headTutor === undefined ? undefined : { rule: 'head_tutor', assignment: headTutor };
}

/** The class mover of a route that moves a class; a reader with no rule is refused. */
export function requireClassMover(access: Access): ClassMover {
  const mover = classMoverOf(access);
  if (mover === undefined) {
    throw new ApiException('permission_denied', 403);
  }
  return mover;
}

/** A live Head Tutor move of a student (not cancelled nor undone) into a class of the year. */
export interface HeadTutorMove {
  id: string;
  from: SchoolDate;
}

/** The live Head Tutor moves of a student into classes of academic year `yearId`, by date. */
export async function headTutorMovesOf(
  transaction: Transaction,
  studentId: string,
  yearId: string,
): Promise<HeadTutorMove[]> {
  const rows = await transaction
    .selectFrom('student_moves')
    .innerJoin('classes', 'classes.id', 'student_moves.to_class_id')
    .select(['student_moves.id', 'student_moves.effective_on'])
    .where('student_moves.student_id', '=', studentId)
    .where('student_moves.head_tutor_assignment_id', 'is not', null)
    .where('student_moves.cancelled_at', 'is', null)
    .where('student_moves.undone_at', 'is', null)
    .where('classes.academic_year_id', '=', yearId)
    .orderBy('student_moves.effective_on')
    .orderBy('student_moves.id')
    .execute();
  return rows.map((row) => ({ id: row.id, from: row.effective_on }));
}

/**
 * The open transfer dates of the branch in year `yearId`: not removed, today or later, and
 * still school days of the calendar (plan decision 6), by date.
 */
export async function openTransferDates(
  transaction: Transaction,
  branchId: string,
  yearId: string,
  today: SchoolDate,
): Promise<SchoolDate[]> {
  const rows = await transaction
    .selectFrom('transfer_dates')
    .select('on_date')
    .where('branch_id', '=', branchId)
    .where('academic_year_id', '=', yearId)
    .where('removed_at', 'is', null)
    .where('on_date', '>=', today)
    .orderBy('on_date')
    .execute();
  if (rows.length === 0) {
    return [];
  }
  const settings = await schoolDaysOf(transaction, branchId);
  return rows.map((row) => row.on_date).filter((date) => settings(date));
}

/** Whether a date is a school day of the branch's calendar (`03`, Transfer dates). */
export async function schoolDaysOf(
  transaction: Transaction,
  branchId: string,
): Promise<(date: SchoolDate) => boolean> {
  const branch = await transaction
    .selectFrom('branches')
    .select('working_weekdays')
    .where('id', '=', branchId)
    .executeTakeFirstOrThrow();
  const settings = await loadCalendarSettings(transaction, branch.working_weekdays);
  return (date) => isSchoolDay(date, settings);
}

/**
 * The checks of a Head Tutor move, after the student is locked (so that the count holds until
 * the move is written): another class of the student's grade (`class_grade_differs`), a
 * transfer date of the branch open on `from` (`transfer_date_not_open`), and fewer than two live
 * Head Tutor moves of the student in the target class's year (`head_tutor_moves_used`, naming
 * both moves with their dates; edge: "Refused, naming the two earlier moves with their dates").
 * "Today or later" is the route's `move_in_past`, checked before.
 */
export async function refuseHeadTutorMove(
  transaction: Transaction,
  branchId: string,
  student: { id: string; grade: number },
  target: { grade: number; yearId: string },
  from: SchoolDate,
  today: SchoolDate,
): Promise<void> {
  if (student.grade !== target.grade) {
    throw new ApiException('class_grade_differs', 409);
  }
  const open = await openTransferDates(transaction, branchId, target.yearId, today);
  if (!open.includes(from)) {
    throw new ApiException('transfer_date_not_open', 409, undefined, [
      { path: 'from', code: 'transfer_date_not_open', message: 'Not an open transfer date.' },
    ]);
  }
  const moves = await headTutorMovesOf(transaction, student.id, target.yearId);
  if (moves.length >= HEAD_TUTOR_MOVES_PER_YEAR) {
    throw new ApiException(
      'head_tutor_moves_used',
      409,
      undefined,
      moves.map(
        (move): ErrorDetail => ({
          path: '',
          code: 'head_tutor_move',
          message: 'An earlier Head Tutor move of the year.',
          recordId: move.id,
          day: move.from,
        }),
      ),
    );
  }
}
