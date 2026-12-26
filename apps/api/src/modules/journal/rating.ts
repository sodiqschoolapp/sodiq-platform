import type { RatingExamEntry } from '@sodiq/calc';
import {
  RATING_TOTAL_DEFAULT,
  type RatingEntryValue,
  type RatingExam,
  type Role,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { transactionMoment, type Transaction } from '../../database/transactions.js';
import type { Access } from '../access/permission.guard.js';
import { ownerOn, type OwnerFacts } from '../timetable/journal-owners.js';
import { entersByRole } from './attendance-entry.js';
import { namedAccounts } from './cell-lines.query.js';
import { markersOf } from './cell-markers.js';
import { exemptOnDate } from './exemption-read.js';
import { editLockOf, lockOf, unlocksOfRating } from './edit-window.js';
import { switchesIn, type JournalRow } from './journal-grid.query.js';

/**
 * The rating exam of a journal in a quarter (task 8.2, pull request #218):
 * the stored row, the date in force (`journal_rating_date`, 0120: a standing
 * linked exam's, else the hand-set one) and who may do what. The grid and the
 * routes read it here, so they decide the same way.
 *
 * `edge/calculation`, "The rating exam": "an exam date set by the teacher or
 * the Academic Vice Principal ... The journal's teacher enters scores from
 * that date ... 'did not sit' (counts 0, set by the teacher) or 'exempt' (set
 * only by the Academic Vice Principal)"; "The exam is not held for one group":
 * "The Academic Vice Principal marks the exam 'not held'". The teacher is the
 * journal's teacher on the day of the entry (From 5.7a-3c, `ownerOn`).
 */

/** The roles that set "exempt" and "not held" in the branch (the Super Admin does what any role can, `02`). */
const VICE_PRINCIPAL_ROLES: readonly Role[] = ['super_admin', 'academic_vice_principal'];

/** The stored rating exam row, or `null` before the first write. */
export interface RatingRow {
  readonly id: string;
  readonly examDate: string | null;
  readonly notHeld: boolean;
  /** The exam's total (0227), 100 until changed. */
  readonly total: number;
  readonly version: number;
}

/** A stored entry with its author. */
export interface EntryRow {
  readonly id: string;
  readonly changedHow: string;
  readonly studentId: string;
  readonly entry: RatingEntryValue | null;
  readonly version: number;
  readonly changedBy: string;
  readonly changedAt: Date;
}

/** Who may do what on the rating exam, and the assignment each right is taken from. */
export interface RatingRights {
  /** The journal's teacher today: types scores and "did not sit", sets the hand date. */
  readonly teacher: boolean;
  /** The Academic Vice Principal or the Super Admin: "exempt", "not held", the hand date. */
  readonly vicePrincipal: string | null;
  /**
   * Who oversees the exam (the owner, 26 December 2026): the Academic Vice Principal or the Super
   * Admin, or the Head Teacher (own branch) or Senior Head Teacher of the journal's subject today.
   * Sets the date and the total at any time of an open quarter and corrects entries with a
   * reason; "exempt" and "not held" stay the Academic Vice Principal's.
   */
  readonly overseer: string | null;
}

/**
 * The Head Teacher (of the branch) or Senior Head Teacher assignment of the reader that holds the
 * journal's subject at the transaction's moment (`02`, Head Teachers: a subject passes from one to
 * the next at a moment), among the assignments that permit the route; `null` when none does, and in
 * a quarter that was ever closed (a reopened quarter stays a corrector's, as every entry's). The
 * database decides the same in `journal_rating_overseer` and the entry guard (0228).
 */
export async function subjectOverseerOf(
  transaction: Transaction,
  access: Access,
  branchId: string,
  subjectId: string,
  quarterId: string,
): Promise<string | null> {
  const branch = branchId.toLowerCase();
  const heads = access.permitting.filter(
    (one) =>
      (one.role === 'head_teacher' && one.branchId === branch) ||
      one.role === 'senior_head_teacher',
  );
  if (heads.length === 0) return null;
  const closed = await sql<{ ever: boolean }>`
    select quarter_ever_closed(${quarterId}::uuid) as ever
  `.execute(transaction);
  if (closed.rows[0]?.ever !== false) return null;
  const moment = await transactionMoment(transaction);
  const found = await transaction
    .selectFrom('assignment_subjects')
    .select('assignment_id')
    .where(
      'assignment_id',
      'in',
      heads.map((one) => one.id),
    )
    .where('subject_id', '=', subjectId)
    .where('valid_from', '<=', moment)
    .where((builder) =>
      builder.or([builder('valid_until', 'is', null), builder('valid_until', '>', moment)]),
    )
    .orderBy('assignment_id')
    .executeTakeFirst();
  return found?.assignment_id ?? null;
}

export const entryOf = (row: {
  readonly kind: string | null;
  readonly score: number | null;
}): RatingEntryValue | null => {
  if (row.kind === 'score' && row.score !== null) return { kind: 'score', score: row.score };
  if (row.kind === 'did_not_sit') return { kind: 'did_not_sit' };
  if (row.kind === 'exempt') return { kind: 'exempt' };
  return null;
};

/**
 * An entry as `packages/calc` takes it: a score out of the exam's total (the owner's spec change of
 * 25 December 2026); the other kinds as they are.
 */
export const calcEntryOf = (
  entry: RatingEntryValue | null,
  total: number,
): RatingExamEntry | null =>
  entry === null ? null : entry.kind === 'score' ? { ...entry, total } : entry;

/** The rights of the reader on a journal's rating exam today (`today` in branch time). */
export function ratingRightsOf(
  access: Access,
  branchId: string,
  input: {
    readonly journal: JournalRow;
    readonly facts: OwnerFacts;
    readonly staffId: string | null;
    readonly today: string;
    /** The reader's Head Teacher assignment of the journal's subject (`subjectOverseerOf`). */
    readonly headTeacher?: string | null;
  },
): RatingRights {
  const owner = ownerOn(
    input.facts.runs.get(input.journal.id) ?? [],
    input.facts.periods.get(input.journal.id) ?? [],
    input.facts.out,
    input.today,
  );
  // The journal's teacher today by the staff record alone, whatever the reader's roles.
  const owns =
    input.staffId !== null &&
    owner !== null &&
    owner.kind !== 'none' &&
    owner.staffId === input.staffId;
  const teacher = entersByRole(access, branchId) && owns;
  const vicePrincipal =
    access.permitting.find(
      (assignment) =>
        VICE_PRINCIPAL_ROLES.includes(assignment.role) &&
        (assignment.branchId === null || assignment.branchId === branchId.toLowerCase()),
    )?.id ?? null;
  // A Head Teacher who teaches the journal today is no overseer of it, with or without a Teacher
  // role: nobody passes their own lock (`02`, Own requests; review of #491, as `teachesOrOwns` of a
  // lesson's correction).
  return {
    teacher,
    vicePrincipal,
    overseer: vicePrincipal ?? (owns ? null : (input.headTeacher ?? null)),
  };
}

/** The stored row of the journal and quarter; `null` before its first write. */
export async function ratingRowOf(
  transaction: Transaction,
  journalId: string,
  quarterId: string,
  lock: 'none' | 'update' = 'none',
): Promise<RatingRow | null> {
  let query = transaction
    .selectFrom('journal_rating_exams')
    .select([
      'id',
      sql<string | null>`exam_date::text`.as('exam_date'),
      'not_held',
      'total',
      'version',
    ])
    .where('journal_id', '=', journalId)
    .where('quarter_id', '=', quarterId);
  if (lock === 'update') query = query.forUpdate();
  const row = await query.executeTakeFirst();
  return row === undefined
    ? null
    : {
        id: row.id,
        examDate: row.exam_date,
        notHeld: row.not_held,
        total: row.total,
        version: row.version,
      };
}

/** The date in force and whether a linked exam gives it (`journal_rating_date`, 0120). */
export async function ratingDateOf(
  transaction: Transaction,
  journalId: string,
  quarterId: string,
): Promise<{ readonly date: string | null; readonly fromExam: boolean }> {
  const { rows } = await sql<{ linked: string | null; in_force: string | null }>`
    select journal_rating_linked_date(${journalId}::uuid, ${quarterId}::uuid)::text as linked,
      journal_rating_date(${journalId}::uuid, ${quarterId}::uuid)::text as in_force
  `.execute(transaction);
  const found = rows[0];
  return { date: found?.in_force ?? null, fromExam: (found?.linked ?? null) !== null };
}

/** The entries of a rating exam row, of the students named, by student. */
export async function entriesOf(
  transaction: Transaction,
  ratingExamId: string,
  studentIds: readonly string[] | null,
): Promise<EntryRow[]> {
  let query = transaction
    .selectFrom('journal_rating_entries')
    .select([
      'id',
      'student_id',
      'kind',
      'score',
      'version',
      'changed_by',
      'changed_how',
      'changed_at',
    ])
    .where('rating_exam_id', '=', ratingExamId);
  if (studentIds !== null) {
    if (studentIds.length === 0) return [];
    query = query.where('student_id', 'in', studentIds);
  }
  const rows = await query.orderBy('student_id').execute();
  return rows.map((row) => ({
    id: row.id,
    changedHow: row.changed_how,
    studentId: row.student_id,
    entry: entryOf(row),
    version: row.version,
    changedBy: row.changed_by,
    changedAt: row.changed_at,
  }));
}

/**
 * The rating exam as the grid and the routes answer it: `null` when the
 * subject has none in the quarter. `studentIds` are the students the reader
 * sees (a Tutor's own rows).
 */
export async function ratingExamOf(
  transaction: Transaction,
  input: {
    readonly journal: JournalRow;
    readonly quarterId: string;
    readonly rights: RatingRights;
    readonly today: string;
    readonly studentIds: readonly string[] | null;
    /** Task 8.4: the reader's staff record, the transaction's moment and whether the reader may request unlocks. */
    readonly staffId: string | null;
    readonly now: Date;
    readonly requests: boolean;
  },
): Promise<RatingExam | null> {
  const { journal, quarterId, rights, today } = input;
  if (switchesIn(journal, quarterId)?.ratingExam !== true) return null;
  const row = await ratingRowOf(transaction, journal.id, quarterId);
  const { date, fromExam } = await ratingDateOf(transaction, journal.id, quarterId);
  const entries = row === null ? [] : await entriesOf(transaction, row.id, input.studentIds);
  const names = await namedAccounts(
    transaction,
    entries.map((one) => one.changedBy),
  );
  const markers = await markersOf(
    transaction,
    'journal_rating_history',
    entries.map((one) => ({ ...one, changedBy: one.changedBy })),
  );
  // Task 8.4: the edit period of the exam, from its date in force.
  const unlocks = await unlocksOfRating(transaction, journal.id, quarterId, input.staffId);
  const approvers = await namedAccounts(
    transaction,
    unlocks.approved.map((one) => one.decidedBy),
  );
  const lock = editLockOf({
    locksAt: await lockOf(transaction, { kind: 'rating', journalId: journal.id, quarterId }),
    unlocks,
    staffId: input.staffId,
    now: input.now,
    enters: rights.teacher && date !== null && today >= date && row?.notHeld !== true,
    requests: input.requests,
    // The journal's teacher corrects nothing of their own: the unlock path (decision 17).
    corrects: rights.overseer !== null && !rights.teacher && date !== null && today >= date,
    nameOf: (accountId) => {
      const found = accountId === null ? undefined : approvers.get(accountId);
      return found?.name ?? found?.login ?? null;
    },
  });
  const open = date !== null && today >= date && row?.notHeld !== true;
  const entered = new Set(entries.flatMap((one) => (one.entry === null ? [] : [one.studentId])));
  const pending =
    date === null || row?.notHeld === true
      ? []
      : [...(await exemptOnDate(transaction, input.studentIds, journal.subjectId, date))]
          .filter((studentId) => !entered.has(studentId))
          .sort();
  return {
    journalId: journal.id,
    quarterId,
    date,
    fromExam,
    notHeld: row?.notHeld ?? false,
    total: row?.total ?? RATING_TOTAL_DEFAULT,
    version: row?.version ?? null,
    // Task 8.4 (decision 6): the teacher's date waits for no unlock; it is refused once locked.
    canSetDate:
      ((rights.teacher && lock.window === 'open') || rights.overseer !== null) && !fromExam,
    // The owner's spec change of 25 December 2026: the total is set as the hand date is, also
    // while a linked exam gives the date (each journal has its own total).
    canSetTotal: (rights.teacher && lock.window === 'open') || rights.overseer !== null,
    canSetNotHeld: rights.vicePrincipal !== null,
    canEnter: rights.teacher && open && lock.window !== 'locked',
    canExempt: rights.vicePrincipal !== null && open,
    lock,
    entries: entries.map((one) => {
      const named = names.get(one.changedBy);
      return {
        studentId: one.studentId,
        entry: one.entry,
        version: one.version,
        changedBy: named?.name ?? named?.login ?? null,
        changedAt: one.changedAt.toISOString(),
        marker: markers.get(one.id) ?? null,
      };
    }),
    pending,
  };
}
