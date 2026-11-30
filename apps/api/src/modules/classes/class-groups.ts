import {
  sexSchema,
  type ErrorCode,
  type ErrorDetail,
  type SchoolDate,
  type Sex,
} from '@sodiq/shared';
import { sql } from 'kysely';
import type { Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import type { Audit } from '../audit/audit.service.js';
import { notFound } from '../setup/setup-refusals.js';
import {
  groupMembershipsOf,
  lockGroups,
  peakWith,
  type HeldRange,
  type StoredGroupMembership,
} from './group-membership-rows.js';
import { classesOfGroups } from './group-rows.js';
import { continuesStay, writtenByCancelledMove } from './membership-plan.js';

/**
 * Groups on every class membership path (task 3.2c, pull request #93):
 * `edge/students-classes-groups`, first row, "A class membership cannot be
 * saved without a group for every split or group subject of that class, from
 * the same date. Bulk placement puts students into the smallest suitable
 * group and tags them \"placed automatically, review\"."
 *
 * Every path that writes a class row ("Put into a class", the create of a
 * student with a class, the cancel and the undo of a leaving, the replace of
 * a scheduled leaving) covers each day of the row with a group row of every
 * split or group subject of its class, in its transaction: a cancel or an
 * undo first gives back the group rows the leaving cut (decision 6), then
 * every day still without a group of a subject gets the smallest suitable
 * group (decision 7). The database checks the same at the commit
 * (`class_memberships_need_groups`, 0049).
 *
 * Lock order (decision 9): the students FOR UPDATE by id, the classes of the
 * rows FOR UPDATE by id, then every group the change may touch FOR UPDATE by
 * id in one call (`lockClassGroups`), then the writes.
 */

/** The refusal of the database from the class side, answered only as a fault (decision 1). */
export const CLASS_GROUP_REFUSALS: Readonly<Record<string, ErrorCode>> = {
  class_memberships_need_groups: 'class_group_missing',
  // 0171: a row written or given back in a group for the other sex; the paths choose
  // only groups open to the student, so a fault only.
  group_memberships_sex: 'group_member_sex',
};

/** Task 11.29: the answer for one subject on a class path. */
/**
 * The answer of a subject: "Not placed yet", a chosen group, or (`leave`, never sent by a person)
 * a subject the change does not touch: the exemption follow covers only the subjects it freed.
 */
export type GroupAnswer = 'not_placed' | 'leave' | { readonly groupId: string };

/** A subject left "Not placed yet" where the student had a day in no group of it (audited). */
export interface LeftNotPlaced {
  readonly studentId: string;
  readonly subjectId: string;
  readonly from: SchoolDate;
  /** The branch of the stretch's groups: the student's. */
  readonly branchId: string;
}

/** A group as a class path reads it, after its lock. */
export interface CoverGroup {
  id: string;
  branchId: string;
  subjectId: string;
  nameKey: string;
  maxSize: number;
  /** Not archived, in a year that is not closed. */
  inService: boolean;
  classIds: ReadonlySet<string>;
  /** "For girls only or boys only" (05, Group; 0171); `null` for everyone. */
  sex: Sex | null;
}

/**
 * Whether a group is open to a student of `sex` (05, Group, the owner's spec
 * change of 17 November 2026: "A group may be for girls only or for boys only;
 * it takes only students of that sex"). `null` for the student: not read, every
 * group open (the database still refuses).
 */
export const openTo = (group: { sex: Sex | null }, sex: Sex | null): boolean =>
  group.sex === null || sex === null || group.sex === sex;

/** The sex of each student, by id in small letters. */
export async function sexesOf(
  transaction: Transaction,
  studentIds: readonly string[],
): Promise<Map<string, Sex>> {
  if (studentIds.length === 0) {
    return new Map();
  }
  const rows = await transaction
    .selectFrom('students')
    .select(['id', 'sex'])
    .where('id', 'in', [...new Set(studentIds)])
    .execute();
  // The check of the table keeps it to the two values of the schema.
  return new Map(rows.map((row) => [row.id.toLowerCase(), sexSchema.parse(row.sex)]));
}

/** A class row the change writes, whose days need groups. */
export interface ClassRowToCover {
  studentId: string;
  classId: string;
  from: SchoolDate;
  /** The end in force: the own end, or the first inactive day of a scheduled leaving. */
  until: SchoolDate;
  ownUntil: SchoolDate;
  /** The leaving that cuts the row, if any. */
  leavingId: string | null;
  /** The move that cuts the row at `until`, if any (a row given back up to a later move, task 3.5c). */
  endedByMoveId?: string | null;
}

/** A group row a class path writes, or gives back by growing it (`growId`, task 3.5c). */
export interface CoverRow {
  studentId: string;
  groupId: string;
  subjectId: string;
  branchId: string;
  from: SchoolDate;
  until: SchoolDate;
  ownUntil: SchoolDate;
  leavingId: string | null;
  /**
   * `placement`: a group the person named for the student (the student import, owner's
   * change of 7 November 2026), as the bulk screen writes it.
   */
  cause: 'automatic' | 'cancel' | 'undo' | 'placement';
  review: boolean;
  /** The move whose action writes the row (task 3.3a, 0050), if any. */
  writtenByMoveId: string | null;
  /** The move that cuts the row at `until` (task 3.5c), if any. */
  endedByMoveId: string | null;
  /** The row a take-back grows again (task 3.5c, decision 1), instead of a new row. */
  growId?: string;
  /** Task 11.29: a row given back to the day of its take-out ends `taken_out` again (0193). */
  takenOut?: boolean;
}

/** A group row written, as the audit entry of the change names it (should-fix 9). */
export interface GroupRowWritten {
  id: string;
  studentId: string;
  groupId: string;
  subjectId: string;
  from: SchoolDate;
  until: SchoolDate;
  cause: CoverRow['cause'];
  review: boolean;
}

/** The ids of the active groups that draw from the classes, by id. */
async function groupsDrawingFrom(
  transaction: Transaction,
  classIds: readonly string[],
): Promise<string[]> {
  if (classIds.length === 0) {
    return [];
  }
  const rows = await transaction
    .selectFrom('group_classes')
    .innerJoin('groups', 'groups.id', 'group_classes.group_id')
    .select('groups.id')
    .where('group_classes.class_id', 'in', [...classIds])
    .where('groups.archived_at', 'is', null)
    .execute();
  return [...new Set(rows.map((row) => row.id.toLowerCase()))].sort();
}

/**
 * Every group a class path may touch, locked FOR UPDATE in the order of
 * their id in one call (spec review of the plan, should-fix 2): the active
 * groups that draw from the classes of the rows it writes, and the groups of
 * the student's own group rows (`others`: the rows a leaving cuts or a cancel
 * gives back). Called after the classes are locked FOR UPDATE, so a group
 * create or edit, which takes its classes FOR SHARE first, has either
 * committed and is read here, or waits for this change. Then read.
 */
export async function lockClassGroups(
  transaction: Transaction,
  classIds: readonly string[],
  others: readonly string[],
): Promise<Map<string, CoverGroup>> {
  const drawing = await groupsDrawingFrom(transaction, classIds);
  const ids = [...new Set([...drawing, ...others.map((id) => id.toLowerCase())])].sort();
  await lockGroups(transaction, ids);
  const found = new Map<string, CoverGroup>();
  if (ids.length === 0) {
    return found;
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
    ])
    .where('groups.id', 'in', ids)
    .execute();
  const classes = await classesOfGroups(
    transaction,
    rows.map((row) => row.id),
  );
  for (const row of rows) {
    found.set(row.id.toLowerCase(), {
      id: row.id,
      branchId: row.branch_id,
      subjectId: row.subject_id,
      // A generated column (0046), never empty for a stored name.
      nameKey: row.name_key ?? row.name,
      maxSize: row.max_size,
      inService: row.archived_at === null && row.status !== 'closed',
      classIds: new Set((classes.get(row.id) ?? []).map((one) => one.id.toLowerCase())),
      sex: row.sex === null ? null : sexSchema.parse(row.sex),
    });
  }
  return found;
}

/**
 * `lockClassGroups` for a placement into classes (decision 9), before its
 * first write: the active groups of the classes and the groups of the
 * students' own rows.
 */
export async function lockPlacementGroups(
  transaction: Transaction,
  classIds: readonly string[],
  studentIds: readonly string[],
): Promise<Map<string, CoverGroup>> {
  const own: string[] = [];
  for (const id of studentIds) {
    own.push(...(await groupMembershipsOf(transaction, id)).map((row) => row.groupId));
  }
  return lockClassGroups(transaction, classIds, own);
}

/**
 * The rows with days of each group, as the seats are counted: those stored
 * (read once, when a group is first asked) and those this change adds.
 */
export class SeatBook {
  private readonly stored = new Map<string, HeldRange[]>();
  private readonly added = new Map<string, HeldRange[]>();

  constructor(private readonly transaction: Transaction) {}

  /** The stored rows with days of the group. */
  async storedOf(groupId: string): Promise<HeldRange[]> {
    const key = groupId.toLowerCase();
    const known = this.stored.get(key);
    if (known !== undefined) {
      return known;
    }
    const rows = await this.transaction
      .selectFrom('group_memberships')
      .select(['valid_from', 'valid_until'])
      .where('group_id', '=', groupId)
      .whereRef('valid_from', '<', 'valid_until')
      .execute();
    const ranges = rows.map((row) => ({ from: row.valid_from, until: row.valid_until }));
    this.stored.set(key, ranges);
    return ranges;
  }

  addedTo(groupId: string): HeldRange[] {
    return this.added.get(groupId.toLowerCase()) ?? [];
  }

  /** Whether the group has a seat on every day of `range`, the rows added so far counted. */
  async fits(group: { id: string; maxSize: number }, range: HeldRange): Promise<boolean> {
    if (range.from >= range.until) {
      return true;
    }
    return (
      peakWith(await this.storedOf(group.id), [...this.addedTo(group.id), range]) <= group.maxSize
    );
  }

  /**
   * The first day of `range` on which the group has no free seat, the rows added so far
   * counted; `undefined` when it has one on every day. The count changes only where a row
   * begins, so those days and the range's first day are the ones looked at.
   */
  async firstFullDay(
    group: { id: string; maxSize: number },
    range: HeldRange,
  ): Promise<SchoolDate | undefined> {
    const held = [...(await this.storedOf(group.id)), ...this.addedTo(group.id)];
    const days = [
      ...new Set([
        range.from,
        ...held.map((one) => one.from).filter((day) => day > range.from && day < range.until),
      ]),
    ].sort();
    for (const day of days) {
      if ((await this.membersOn(group.id, day)) >= group.maxSize) {
        return day;
      }
    }
    return undefined;
  }

  /** The members of the group on `day`, the rows added so far counted. */
  async membersOn(groupId: string, day: SchoolDate): Promise<number> {
    return [...(await this.storedOf(groupId)), ...this.addedTo(groupId)].filter(
      (range) => range.from <= day && day < range.until,
    ).length;
  }

  add(groupId: string, range: HeldRange): void {
    if (range.from >= range.until) {
      return;
    }
    const key = groupId.toLowerCase();
    this.added.set(key, [...(this.added.get(key) ?? []), range]);
  }
}

/**
 * "The smallest suitable group" (`edge/students-classes-groups`; 3.2b,
 * decisions 12 and 13; this task, decision 7), one rule for the placement
 * screen and the class paths: among the groups offered, one with a free seat
 * on every day of `range` (the rows of this change counted), the fewest
 * members on its first day, ties by name then id. `undefined` when none has
 * a seat.
 */
export async function smallestGroup<G extends { id: string; maxSize: number; nameKey: string }>(
  book: SeatBook,
  groups: readonly G[],
  range: HeldRange,
): Promise<G | undefined> {
  const options: { group: G; members: number }[] = [];
  for (const group of groups) {
    if (await book.fits(group, range)) {
      options.push({ group, members: await book.membersOn(group.id, range.from) });
    }
  }
  options.sort(
    (a, b) =>
      a.members - b.members ||
      a.group.nameKey.localeCompare(b.group.nameKey) ||
      a.group.id.localeCompare(b.group.id),
  );
  return options[0]?.group;
}

const later = (a: SchoolDate, b: SchoolDate): SchoolDate => (a > b ? a : b);

/**
 * A change taken back: a leaving (a cancel, an undo, a replace), with its row
 * and first inactive day, or a move (its cancel or undo, task 3.3a), with its
 * date. The rows it cut come back from `from`.
 */
export interface TakenBackLeaving {
  leavingId: string | null;
  moveId?: string | null;
  from: SchoolDate;
}

/** Whether the change taken back cut the row. */
function cutBy(row: StoredGroupMembership, takenBack: TakenBackLeaving): boolean {
  return (
    (takenBack.leavingId !== null &&
      row.endedBy === 'leaving' &&
      row.leavingId === takenBack.leavingId) ||
    (takenBack.moveId !== undefined &&
      takenBack.moveId !== null &&
      row.endedBy === 'transfer' &&
      row.endedByMoveId === takenBack.moveId)
  );
}

/**
 * The group rows a change taken back gives back (decision 6 of 3.2c; task
 * 3.5c, decision 1: by growing each again), as `planMemberships` gives back
 * class rows: each row the change cut grows from its end (the later of the
 * first day taken back and the row's own start) up to its own end, but
 * inside the run of class rows given back of its group's classes that holds
 * that day, and never past the start of the next row of the subject given
 * back; cut by a new leaving as the class row is, or ended by the move that
 * ends that run or wrote that next row; its `review` kept. A row of a group
 * out of service, of a class not given back, of a group with no seat on
 * every day, or that would end before its own end with nothing to end it, is
 * not given back: its days go to the smallest suitable group
 * (`planClassGroups`). A row the new leaving takes over as it is (its date
 * on or before the row's) is renamed by `cutGroupRows`, not given back.
 */
export async function planGiveBack(
  book: SeatBook,
  groups: ReadonlyMap<string, CoverGroup>,
  studentId: string,
  rows: readonly StoredGroupMembership[],
  classRows: readonly ClassRowToCover[],
  takenBack: TakenBackLeaving,
  leave: { from: SchoolDate; leavingId: string } | null,
  cause: 'cancel' | 'undo',
  reviewOf: ReadonlyMap<string, boolean>,
  cancelledMoves: ReadonlySet<string> = new Set(),
  /** The student's sex (0171): a row of a group for the other sex is not given back. */
  sex: Sex | null = null,
): Promise<CoverRow[]> {
  const cut = rows
    // Task 3.3a, decision 8: a row a cancelled move wrote never comes back.
    .filter((row) => cutBy(row, takenBack) && !writtenByCancelledMove(row, cancelledMoves))
    .map((row) => ({ row, start: later(takenBack.from, row.validFrom) }))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  // A row of the same group a cancel or an undo wrote before 0062 continues
  // the row before it: it stays as it is, and that row grows over its days
  // (spec review of the build, must-fix 2).
  const continuing = new Set<string>();
  cut.forEach(({ row }, index) => {
    if (continuing.has(row.id)) {
      return;
    }
    for (const later of cut.slice(index + 1)) {
      if (continuesStay(row, later.row)) {
        continuing.add(later.row.id);
      } else if (later.row.groupId.toLowerCase() === row.groupId.toLowerCase()) {
        break;
      }
    }
  });
  const given: CoverRow[] = [];
  for (const [index, { row, start }] of cut.entries()) {
    if (continuing.has(row.id) || (leave !== null && leave.from <= start)) {
      continue;
    }
    const group = groups.get(row.groupId.toLowerCase());
    // A group set to the other sex while the row was cut (the row did not count
    // then): its days go to a group open to the student (`planClassGroups`).
    if (group === undefined || !group.inService || !openTo(group, sex)) {
      continue;
    }
    const inGroup = (one: ClassRowToCover): boolean =>
      one.studentId === studentId && group.classIds.has(one.classId.toLowerCase());
    const first = classRows.find((one) => inGroup(one) && one.from <= start && start < one.until);
    if (first === undefined) {
      continue;
    }
    // The class rows given back of the group's classes, back to back.
    let holder: ClassRowToCover = first;
    for (;;) {
      const runEnd: SchoolDate = holder.until;
      const after: ClassRowToCover | undefined = classRows.find(
        (one) => inGroup(one) && one.from === runEnd && one.from < one.until,
      );
      if (after === undefined) {
        break;
      }
      holder = after;
    }
    // Where the run of class rows ends before the group row's own end, the
    // group row ends as the run does: at a leaving or at a move.
    const capped = holder.until < row.ownUntil;
    let end = capped ? holder.until : row.ownUntil;
    let endMove = capped ? (holder.endedByMoveId ?? null) : null;
    let endLeaving = capped ? holder.leavingId : null;
    // Task 11.29 (the review of the code, round 1, finding 3): a row taken out before the cut
    // comes back to the day of its take-out, ended so again, never past it (0193).
    let takenOut = false;
    if (row.takenOutOn !== null && row.takenOutOn <= end) {
      end = row.takenOutOn;
      endMove = null;
      endLeaving = null;
      takenOut = true;
    }
    const next = cut
      .slice(index + 1)
      .find(
        (one) =>
          !continuing.has(one.row.id) &&
          groups.get(one.row.groupId.toLowerCase())?.subjectId === group.subjectId &&
          one.start > start,
      );
    if (next !== undefined && next.start < end) {
      end = next.start;
      endMove = next.row.writtenByMoveId;
      endLeaving = null;
    }
    if (start >= end) {
      continue;
    }
    const until = leave !== null && leave.from < end ? leave.from : end;
    const leavingId =
      until < end && leave !== null ? leave.leavingId : until < row.ownUntil ? endLeaving : null;
    const endedByMoveId = leavingId === null && until < row.ownUntil ? endMove : null;
    const backToTakeOut = takenOut && until === end && leavingId === null && endedByMoveId === null;
    if (until < row.ownUntil && leavingId === null && endedByMoveId === null && !backToTakeOut) {
      continue;
    }
    if (!(await book.fits(group, { from: start, until }))) {
      continue;
    }
    book.add(group.id, { from: start, until });
    given.push({
      studentId,
      groupId: group.id,
      subjectId: group.subjectId,
      branchId: group.branchId,
      from: start,
      until,
      ownUntil: row.ownUntil,
      leavingId,
      cause,
      review: reviewOf.get(row.id) ?? false,
      writtenByMoveId: takenBack.moveId ?? null,
      endedByMoveId,
      growId: row.id,
      ...(backToTakeOut ? { takenOut: true } : {}),
    });
  }
  return given;
}

/**
 * A stretch of days [from, until) on which a subject splits a class, with the
 * groups that teach it there (task 5.5a-2c, decisions 1 to 4); a null end is
 * open. Before the year's first published version, the active groups that
 * draw from the class; on the run of a published version, the groups of its
 * group rows that draw from the class.
 */
export interface SubjectRun {
  subjectId: string;
  from: SchoolDate | null;
  until: SchoolDate | null;
  groupIds: ReadonlySet<string>;
}

/**
 * The split or group subjects of each class by stretch of days, keyed by the
 * class id in small letters: `class_group_subject_runs` (0075), the reading
 * the commit checks of the class side use, so that a path and the database
 * agree on every day.
 */
export async function groupSubjectRuns(
  transaction: Transaction,
  classIds: readonly string[],
): Promise<Map<string, SubjectRun[]>> {
  const found = new Map<string, SubjectRun[]>();
  for (const classId of [...new Set(classIds.map((id) => id.toLowerCase()))].sort()) {
    const rows = await sql<{
      subject_id: string;
      from_day: string | null;
      until_day: string | null;
      group_ids: string[];
    }>`
      select subject_id, from_day::text as from_day, until_day::text as until_day, group_ids
      from class_group_subject_runs(${classId}::uuid)
    `.execute(transaction);
    found.set(
      classId,
      rows.rows.map((row) => ({
        subjectId: row.subject_id,
        from: row.from_day,
        until: row.until_day,
        groupIds: new Set(row.group_ids.map((id) => id.toLowerCase())),
      })),
    );
  }
  return found;
}

/** The runs of a subject that hold a day of [from, until), cut to it, in their order. */
export function runsWithin(
  runs: readonly SubjectRun[],
  range: { from: SchoolDate; until: SchoolDate },
): { subjectId: string; from: SchoolDate; until: SchoolDate; groupIds: ReadonlySet<string> }[] {
  return runs.flatMap((run) => {
    const from = run.from === null || run.from < range.from ? range.from : run.from;
    const until = run.until === null || run.until > range.until ? range.until : run.until;
    return from < until ? [{ subjectId: run.subjectId, from, until, groupIds: run.groupIds }] : [];
  });
}

/**
 * The automatic rows that cover the class rows (decision 7): for each class
 * row, in the order given (the students by surname, first name and UID), each
 * split or group subject of its class on each stretch of its days (`runs`,
 * task 5.5a-2c), each run of days held by no group row of the subject (the
 * student's rows and the rows of this change), the smallest suitable group of
 * the stretch. A row runs to the end of the class row, cut at the same
 * leaving, or stops where the next group row of the subject or the stretch
 * ends, its own end that day (spec review of the plan, must-fix 1). Refusals
 * are named per student and subject, once.
 *
 * A group named by `preferredOf` for the student and subject (task 3.3b,
 * decision 5 with correction 1: the group a leaving cut, on a return into the
 * class left) is tried first, among the same groups offered and with the same
 * seat count; when it is not offered (archived, of a closed year, no longer
 * drawing from the class) or has no seat on every day of the run, the
 * smallest suitable group is chosen. Either way the row is automatic and
 * tagged for review.
 */
export async function planClassGroups(
  book: SeatBook,
  groups: ReadonlyMap<string, CoverGroup>,
  runs: ReadonlyMap<string, readonly SubjectRun[]>,
  classRows: readonly { index: number; row: ClassRowToCover }[],
  heldOf: (
    studentId: string,
  ) => readonly { subjectId: string; from: SchoolDate; until: SchoolDate }[],
  pathOf: (index: number) => string = (index) => `students.${String(index)}`,
  moveId: string | null = null,
  preferredOf: (studentId: string, subjectId: string) => string | undefined = () => undefined,
  /**
   * The preferred group is the one the person named and the only one taken (the student
   * import, owner's change of 7 November 2026): a subject with no group named, a group not
   * offered on some stretch, or a named group with no seat on some day is refused, never
   * replaced by the smallest group; the rows are `placement` rows without the review tag, and
   * touching stretches of one group are one row (`group_memberships_one_stay`).
   */
  required = false,
  /**
   * The student's sex (0171, the owner's spec change of 17 November 2026): a
   * stretch binds the student only when one of its groups is open to them, as
   * `class_row_needs_groups` decides it; only those groups are offered; a row
   * in the only group open to the student is not tagged for review.
   */
  sexOf: (studentId: string) => Sex | null = () => null,
  /**
   * Task 11.29 (`04`, Movements; `edge/students-classes-groups`, first row): the person's answer
   * for a subject: "Not placed yet" leaves it with no group; a chosen group is the one taken, a
   * `placement` row checked as one; nothing given is the smallest suitable group (the default).
   */
  answerOf: (studentId: string, subjectId: string) => GroupAnswer | undefined = () => undefined,
  /**
   * Task 11.29 (`07`, Exemptions): the days a full exemption of the subject (or of all
   * subjects) covers, which need no group; the answer applies to the days after it.
   */
  exemptOf: (
    studentId: string,
    subjectId: string,
  ) => readonly { from: SchoolDate; until: SchoolDate }[] = () => [],
): Promise<{ rows: CoverRow[]; refused: ErrorDetail[]; notPlaced: LeftNotPlaced[] }> {
  const rows: CoverRow[] = [];
  const refused: ErrorDetail[] = [];
  const notPlaced: LeftNotPlaced[] = [];
  for (const { index, row } of classRows) {
    if (row.from >= row.until) {
      continue;
    }
    const refusedSubjects = new Set<string>();
    for (const stretch of runsWithin(runs.get(row.classId.toLowerCase()) ?? [], row)) {
      const subjectId = stretch.subjectId;
      if (refusedSubjects.has(subjectId)) {
        continue;
      }
      const answer = required ? undefined : answerOf(row.studentId, subjectId);
      if (answer === 'leave') {
        continue;
      }
      if (answer === 'not_placed') {
        // Audited when it leaves a day in no group: the first such day of the stretch, where the
        // subject binds the student (spec review of the code, must-fix 5).
        const binding = [...stretch.groupIds].some((id) => {
          const group = groups.get(id);
          return group === undefined || openTo(group, sexOf(row.studentId));
        });
        const covering = [
          ...heldOf(row.studentId).filter((one) => one.subjectId === subjectId),
          ...exemptOf(row.studentId, subjectId),
        ].filter((one) => one.from < one.until);
        let day = stretch.from;
        for (;;) {
          const holding = covering.find((one) => one.from <= day && day < one.until);
          if (holding === undefined) break;
          day = holding.until;
        }
        if (binding && day < stretch.until) {
          const branchId = [...stretch.groupIds]
            .map((id) => groups.get(id)?.branchId)
            .find((one) => one !== undefined);
          if (branchId !== undefined) {
            notPlaced.push({ studentId: row.studentId, subjectId, from: day, branchId });
          }
        }
        continue;
      }
      // A group the person chose is the one taken, as a named group of the import.
      const strict = required || answer !== undefined;
      const held = [
        ...heldOf(row.studentId).filter((one) => one.subjectId === subjectId),
        ...rows.filter((one) => one.studentId === row.studentId && one.subjectId === subjectId),
        ...(required ? [] : exemptOf(row.studentId, subjectId)),
      ]
        .filter((one) => one.from < one.until)
        .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
      const sex = sexOf(row.studentId);
      // Decided from every group of the stretch, as the database does (a group
      // not locked here counts as open), then offered from those in service.
      const binds = [...stretch.groupIds].some((id) => {
        const group = groups.get(id);
        return group === undefined || openTo(group, sex);
      });
      const named = (
        answer === undefined ? preferredOf(row.studentId, subjectId) : answer.groupId
      )?.toLowerCase();
      const namedGroup = named === undefined ? undefined : groups.get(named);
      // A group the person named for the student (the student import) that is
      // for the other sex is refused, also where the subject does not bind the
      // student (spec review of the code, must-fix 1): "an unsuitable group is a
      // problem of the row" (04, Excel import).
      if (strict && namedGroup !== undefined && !openTo(namedGroup, sex)) {
        refused.push({
          path: pathOf(index),
          code: 'group_member_sex',
          message: 'The named group is for students of the other sex.',
          recordId: namedGroup.id,
          subjectId,
          day: stretch.from,
        });
        refusedSubjects.add(subjectId);
        continue;
      }
      if (!binds) {
        continue;
      }
      const offered = [...groups.values()].filter(
        (group) =>
          group.inService &&
          group.subjectId === subjectId &&
          stretch.groupIds.has(group.id.toLowerCase()) &&
          openTo(group, sex),
      );
      // `edge/students-classes-groups`, first row: "a student placed in the only
      // group open to them is not tagged".
      const onlyOne = offered.length === 1;
      const preferredId = named;
      const preferred =
        preferredId === undefined
          ? undefined
          : offered.find((group) => group.id.toLowerCase() === preferredId);
      if (strict && preferred === undefined) {
        refused.push(
          preferredId === undefined
            ? {
                path: pathOf(index),
                code: 'class_group_required',
                message: 'No group is named for a split or group subject of the class.',
                recordId: row.studentId,
                subjectId,
                day: stretch.from,
              }
            : {
                path: pathOf(index),
                code: 'class_group_not_offered',
                message: 'The named group does not take students from the class on some day.',
                recordId: preferredId,
                subjectId,
                day: stretch.from,
              },
        );
        refusedSubjects.add(subjectId);
        continue;
      }
      let day = stretch.from;
      while (day < stretch.until) {
        const holding = held.find((one) => one.from <= day && day < one.until);
        if (holding !== undefined) {
          day = holding.until;
          continue;
        }
        const next = held.find((one) => one.from > day && one.from < stretch.until);
        const stop = next === undefined ? stretch.until : next.from;
        // The row reaches the end of the class row: it takes its own end and its cut.
        const atEnd = stop === row.until;
        const best =
          preferred !== undefined && (await book.fits(preferred, { from: day, until: stop }))
            ? preferred
            : strict
              ? undefined
              : await smallestGroup(book, offered, { from: day, until: stop });
        if (best === undefined && strict && preferred !== undefined) {
          refused.push({
            path: pathOf(index),
            code: 'class_group_chosen_full',
            message: 'The named group has no free seat on some day.',
            recordId: preferred.id,
            subjectId,
            day: (await book.firstFullDay(preferred, { from: day, until: stop })) ?? day,
          });
          refusedSubjects.add(subjectId);
          break;
        }
        if (best === undefined) {
          refused.push({
            path: pathOf(index),
            code: 'class_group_no_seat',
            message: 'No group of a subject of the class has a free seat for the student.',
            recordId: row.studentId,
            subjectId,
          });
          refusedSubjects.add(subjectId);
          break;
        }
        book.add(best.id, { from: day, until: stop });
        const ownEnd = atEnd ? row.ownUntil : stop;
        // One stay: a named group's row that ends where this one begins grows instead.
        const touching = strict
          ? rows.find(
              (one) =>
                one.studentId === row.studentId &&
                one.groupId === best.id &&
                one.until === day &&
                one.cause === 'placement',
            )
          : undefined;
        if (touching !== undefined) {
          touching.until = stop;
          touching.ownUntil = ownEnd;
          touching.leavingId = atEnd && row.until < row.ownUntil ? row.leavingId : null;
          touching.endedByMoveId =
            atEnd && row.until < row.ownUntil && row.leavingId === null
              ? (row.endedByMoveId ?? null)
              : null;
          day = stop;
          continue;
        }
        rows.push({
          studentId: row.studentId,
          groupId: best.id,
          subjectId,
          branchId: best.branchId,
          from: day,
          until: stop,
          ownUntil: ownEnd,
          leavingId: atEnd && row.until < row.ownUntil ? row.leavingId : null,
          cause: strict ? 'placement' : 'automatic',
          review: !strict && !onlyOne,
          writtenByMoveId: moveId,
          endedByMoveId:
            atEnd && row.until < row.ownUntil && row.leavingId === null
              ? (row.endedByMoveId ?? null)
              : null,
        });
        day = stop;
      }
    }
  }
  return { rows, refused, notPlaced };
}

/**
 * Task 11.29 (`.claude/rules/api.md`, one 404 per body id): a group chosen in the request's
 * answers that the branch does not hold, or an unknown one, is 404 before the path decides
 * anything else of the request.
 */
export async function refuseForeignAnswerGroups(
  transaction: Transaction,
  groups: readonly { groupId: string; subjectId?: string }[] | undefined,
  notPlaced?: readonly string[],
): Promise<void> {
  await refuseUnknownSubjects(transaction, [
    ...(groups ?? []).flatMap((one) => (one.subjectId === undefined ? [] : [one.subjectId])),
    ...(notPlaced ?? []),
  ]);
  if (groups === undefined || groups.length === 0) return;
  const ids = [...new Set(groups.map((one) => one.groupId.toLowerCase()))];
  const found = await transaction
    .selectFrom('groups')
    .select('id')
    .where('id', 'in', ids)
    .execute();
  if (found.length !== ids.length) throw notFound();
}

/**
 * Task 11.29 (permission review of the code, should-fix 2): a subject named by the answers that
 * the school does not have is 404, never accepted and dropped. Subjects are school-wide.
 */
export async function refuseUnknownSubjects(
  transaction: Transaction,
  subjectIds: readonly string[],
): Promise<void> {
  const ids = [...new Set(subjectIds.map((one) => one.toLowerCase()))];
  if (ids.length === 0) return;
  const found = await transaction
    .selectFrom('subjects')
    .select('id')
    .where('id', 'in', ids)
    .execute();
  if (found.length !== ids.length) throw notFound();
}

/**
 * Task 11.29: the answers of a class path's request for its students (`groupAnswersShape`): a
 * chosen group of another branch or an unknown one is 404 before anything is decided; a subject
 * both chosen and left "Not placed yet" is refused as invalid input.
 */
export async function groupAnswersOf(
  transaction: Transaction,
  input: {
    readonly groups?: readonly { subjectId: string; groupId: string }[] | undefined;
    readonly notPlaced?: readonly string[] | undefined;
  },
  studentIds: readonly string[],
): Promise<Map<string, Map<string, GroupAnswer>> | undefined> {
  const chosen = input.groups ?? [];
  const left = input.notPlaced ?? [];
  if (chosen.length === 0 && left.length === 0) return undefined;
  await refuseUnknownSubjects(transaction, [...chosen.map((one) => one.subjectId), ...left]);
  const twice = chosen.find((one) =>
    left.some((subject) => subject.toLowerCase() === one.subjectId.toLowerCase()),
  );
  if (twice !== undefined) {
    throw new ApiException('validation_failed', 400, undefined, [
      {
        path: 'notPlaced',
        code: 'validation_failed',
        message: 'A subject is either given a group or left not placed.',
        recordId: twice.subjectId,
      },
    ]);
  }
  if (chosen.length > 0) {
    const found = await transaction
      .selectFrom('groups')
      .select(['id', 'subject_id'])
      .where(
        'id',
        'in',
        chosen.map((one) => one.groupId),
      )
      .execute();
    for (const one of chosen) {
      const group = found.find((row) => row.id.toLowerCase() === one.groupId.toLowerCase());
      if (group === undefined) throw notFound();
      if (group.subject_id.toLowerCase() !== one.subjectId.toLowerCase()) {
        throw new ApiException('class_group_not_offered', 409, undefined, [
          {
            path: 'groups',
            code: 'class_group_not_offered',
            message: 'The chosen group is of another subject.',
            recordId: one.groupId,
            subjectId: one.subjectId,
          },
        ]);
      }
    }
  }
  const bySubject = new Map<string, GroupAnswer>([
    ...chosen.map((one) => [one.subjectId.toLowerCase(), { groupId: one.groupId }] as const),
    ...left.map((subject) => [subject.toLowerCase(), 'not_placed' as const] as const),
  ]);
  return new Map(studentIds.map((id) => [id.toLowerCase(), bySubject]));
}

/** The answer of a map by student and subject, ids compared folded. */
function answerIn(
  answers: ReadonlyMap<string, ReadonlyMap<string, GroupAnswer>> | undefined,
  studentId: string,
  subjectId: string,
): GroupAnswer | undefined {
  if (answers === undefined) return undefined;
  for (const [student, bySubject] of answers) {
    if (student.toLowerCase() !== studentId.toLowerCase()) continue;
    for (const [subject, answer] of bySubject) {
      if (subject.toLowerCase() === subjectId.toLowerCase()) return answer;
    }
  }
  return undefined;
}

/**
 * Task 11.29 (`07`, Exemptions): the full exemptions of the students, not voided, as day ranges
 * (`until` the day after the last), each with its subject, or `null` for all subjects.
 */
export async function fullExemptionsOf(
  transaction: Transaction,
  studentIds: readonly string[],
): Promise<Map<string, { subjectId: string | null; from: SchoolDate; until: SchoolDate }[]>> {
  const found = new Map<
    string,
    { subjectId: string | null; from: SchoolDate; until: SchoolDate }[]
  >();
  if (studentIds.length === 0) return found;
  const rows = await sql<{
    student_id: string;
    subject_id: string | null;
    start_date: string;
    until: string;
  }>`
    select e.student_id, s.subject_id, e.start_date::text as start_date,
      (e.end_date + 1)::text as until
    from exemptions e
    left join exemption_subjects s on s.exemption_id = e.id
    where e.student_id = any(${sql.val([...studentIds])}::uuid[])
      and e.kind = 'full' and e.voided_at is null and e.start_date <= e.end_date
      and (e.all_subjects or s.subject_id is not null)
    order by e.start_date
  `.execute(transaction);
  for (const row of rows.rows) {
    const key = row.student_id.toLowerCase();
    const list = found.get(key) ?? [];
    list.push({ subjectId: row.subject_id, from: row.start_date, until: row.until });
    found.set(key, list);
  }
  return found;
}

/** Throws the refusals of `planClassGroups`, all or none (decision 3); the code is the first one's. */
export function refuseNoSeat(refused: readonly ErrorDetail[]): void {
  if (refused.length > 0) {
    // A path that names its groups (the student import) is refused with its own code.
    const first = refused[0]?.code;
    const code: ErrorCode =
      first === 'class_group_required' ||
      first === 'class_group_not_offered' ||
      first === 'class_group_chosen_full' ||
      first === 'group_member_sex'
        ? first
        : 'class_group_no_seat';
    throw new ApiException(code, 409, undefined, [...refused]);
  }
}

/**
 * Writes the group rows of a class path, after its class rows. An automatic
 * row gets a `student.group_joined` entry of its own (3.2b, decision 5); the
 * rows given back are named in the entry of the cancel or the undo. Answers
 * what was written.
 */
export async function writeCoverRows(
  transaction: Transaction,
  audit: Audit,
  access: Access,
  rows: readonly CoverRow[],
  requestId: string,
  /** The import that names the groups, carried into each entry of a `placement` row. */
  importId?: string,
): Promise<GroupRowWritten[]> {
  const written: GroupRowWritten[] = [];
  for (const row of rows) {
    if (row.growId !== undefined) {
      // Task 3.5c, decision 1: a row given back grows again; the days it
      // gets back are checked at the commit (`group_memberships_regained`).
      await transaction
        .updateTable('group_memberships')
        .set({
          valid_until: row.until,
          ...endedAs(row),
        })
        .where('id', '=', row.growId)
        .where('student_id', '=', row.studentId)
        .execute();
      written.push({
        id: row.growId,
        studentId: row.studentId,
        groupId: row.groupId,
        subjectId: row.subjectId,
        from: row.from,
        until: row.until,
        cause: row.cause,
        review: row.review,
      });
      continue;
    }
    const inserted = await transaction
      .insertInto('group_memberships')
      .values({
        branch_id: row.branchId,
        student_id: row.studentId,
        group_id: row.groupId,
        subject_id: row.subjectId,
        valid_from: row.from,
        valid_until: row.until,
        own_until: row.ownUntil,
        cause: row.cause,
        review: row.review,
        ...endedAs(row),
        written_by_move_id: row.writtenByMoveId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    written.push({
      id: inserted.id,
      studentId: row.studentId,
      groupId: row.groupId,
      subjectId: row.subjectId,
      from: row.from,
      until: row.until,
      cause: row.cause,
      review: row.review,
    });
    // A row the person named (`placement`) has its entry as on the bulk screen.
    if (row.cause === 'automatic' || row.cause === 'placement') {
      await audit.record(transaction, {
        branchId: row.branchId,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'student.group_joined',
        record: { type: 'student', id: row.studentId },
        newValue: {
          groupId: row.groupId,
          membershipId: inserted.id,
          from: row.from,
          until: row.until,
          cause: row.cause,
          review: row.review,
          ...(row.writtenByMoveId === null ? {} : { moveId: row.writtenByMoveId }),
          ...(row.cause === 'placement' && importId !== undefined ? { importId } : {}),
        },
        requestId,
      });
    }
  }
  return written;
}

/**
 * One stay in a group is one row (task 3.5c, `group_memberships_one_stay`):
 * an automatic row that ends where a row given back of the same group begins
 * takes that row's days and end, and the row given back stays as the change
 * left it (a planned row a leaving emptied, filled from the first day taken
 * back); a row given back that ends where an automatic row of its group
 * begins takes the automatic row's days and end, when they lie inside its own
 * end.
 */
export function joinCoverRows(
  given: readonly CoverRow[],
  automatic: readonly CoverRow[],
): { given: CoverRow[]; automatic: CoverRow[] } {
  const keptGiven = [...given];
  const keptAutomatic: CoverRow[] = [];
  for (const row of automatic) {
    const sameGroup = (one: CoverRow) =>
      one.studentId === row.studentId && one.groupId.toLowerCase() === row.groupId.toLowerCase();
    const after = keptGiven.findIndex((one) => sameGroup(one) && one.from === row.until);
    const before = keptGiven.findIndex(
      (one) => sameGroup(one) && one.until === row.from && row.until <= one.ownUntil,
    );
    const following = keptGiven[after];
    const preceding = keptGiven[before];
    if (following !== undefined) {
      keptGiven.splice(after, 1);
      keptAutomatic.push({
        ...row,
        until: following.until,
        ownUntil: following.ownUntil,
        leavingId: following.leavingId,
        endedByMoveId: following.endedByMoveId,
      });
    } else if (preceding !== undefined) {
      keptGiven[before] = {
        ...preceding,
        until: row.until,
        leavingId: row.leavingId,
        endedByMoveId: row.endedByMoveId,
      };
    } else {
      keptAutomatic.push(row);
    }
  }
  return { given: keptGiven, automatic: keptAutomatic };
}

/** The end of a group row a class path writes: a leaving, a move, or none (its own end). */
function endedAs(row: CoverRow): {
  ended_by: 'leaving' | 'transfer' | 'taken_out' | null;
  leaving_id: string | null;
  ended_by_move_id: string | null;
} {
  if (row.takenOut === true) {
    return { ended_by: 'taken_out', leaving_id: null, ended_by_move_id: null };
  }
  if (row.leavingId !== null) {
    return { ended_by: 'leaving', leaving_id: row.leavingId, ended_by_move_id: null };
  }
  if (row.endedByMoveId !== null) {
    return { ended_by: 'transfer', leaving_id: null, ended_by_move_id: row.endedByMoveId };
  }
  return { ended_by: null, leaving_id: null, ended_by_move_id: null };
}

/** The group rows with days of a student, as `planClassGroups` reads them. */
export function heldRows(
  rows: readonly StoredGroupMembership[],
  groups: ReadonlyMap<string, CoverGroup>,
  subjectOf: ReadonlyMap<string, string>,
): { subjectId: string; from: SchoolDate; until: SchoolDate }[] {
  return rows
    .filter((row) => row.validFrom < row.validUntil)
    .map((row) => ({
      subjectId: groups.get(row.groupId.toLowerCase())?.subjectId ?? subjectOf.get(row.id) ?? '',
      from: row.validFrom,
      until: row.validUntil,
    }));
}

/** The subject and review tag of each group row of the students, by row id. */
export async function rowFacts(
  transaction: Transaction,
  studentIds: readonly string[],
): Promise<{ subjectOf: Map<string, string>; reviewOf: Map<string, boolean> }> {
  const subjectOf = new Map<string, string>();
  const reviewOf = new Map<string, boolean>();
  if (studentIds.length === 0) {
    return { subjectOf, reviewOf };
  }
  const rows = await transaction
    .selectFrom('group_memberships')
    .select(['id', 'subject_id', 'review'])
    .where('student_id', 'in', [...studentIds])
    .execute();
  for (const row of rows) {
    subjectOf.set(row.id, row.subject_id);
    reviewOf.set(row.id, row.review);
  }
  return { subjectOf, reviewOf };
}

/**
 * The students in the order an automatic placement decides them (3.2b,
 * decision 12): surname, first name and UID.
 */
export async function inNameOrder(
  transaction: Transaction,
  studentIds: readonly string[],
): Promise<string[]> {
  if (studentIds.length === 0) {
    return [];
  }
  const rows = await transaction
    .selectFrom('students')
    .select('id')
    .where('id', 'in', [...studentIds])
    .orderBy('last_name')
    .orderBy('first_name')
    .orderBy('uid')
    .execute();
  return rows.map((row) => row.id);
}

/**
 * The covering of one class path, planned and written: the groups locked,
 * the rows a leaving taken back cut given back, every day still without a
 * group filled, all or none. `classRows` are the class rows the change has
 * written or writes, each with the index of its student in the request.
 */
export async function coverClassRows(
  transaction: Transaction,
  audit: Audit,
  access: Access,
  input: {
    classRows: readonly { index: number; row: ClassRowToCover }[];
    giveBack: {
      studentId: string;
      takenBack: TakenBackLeaving;
      leave: { from: SchoolDate; leavingId: string } | null;
      cause: 'cancel' | 'undo';
    } | null;
    /** Groups already locked by the caller (a leaving's), or null to lock here. */
    groups: ReadonlyMap<string, CoverGroup> | null;
    /** The path of a refusal in `details`: `students.<n>` unless named (the create: `classId`). */
    pathOf?: (index: number) => string;
    /** The move whose action writes the automatic rows (task 3.3a), if any. */
    moveId?: string | null;
    /** The moves cancelled: their rows are never given back (task 3.3a, decision 8). */
    cancelledMoves?: ReadonlySet<string>;
    /**
     * The group to try first for a student and a subject, by student id then
     * subject id (task 3.3b, decision 5 with correction 1).
     */
    preferred?: ReadonlyMap<string, ReadonlyMap<string, string>>;
    /**
     * `preferred` names the only groups taken (the student import; owner's change of
     * 7 November 2026): see `planClassGroups`.
     */
    required?: boolean;
    /** The import whose rows these are, for the entries of the named rows. */
    importId?: string;
    /**
     * Task 11.29: the person's answer for a subject, by student id then subject id: a chosen
     * group or "Not placed yet"; a subject not named takes the smallest suitable group.
     */
    answers?: ReadonlyMap<string, ReadonlyMap<string, GroupAnswer>>;
  },
  requestId: string,
): Promise<{ written: GroupRowWritten[]; automatic: GroupRowWritten[] }> {
  const studentIds = [...new Set(input.classRows.map(({ row }) => row.studentId))];
  const own = new Map<string, StoredGroupMembership[]>();
  for (const id of studentIds) {
    own.set(id, await groupMembershipsOf(transaction, id));
  }
  const groups =
    input.groups ??
    (await lockClassGroups(
      transaction,
      input.classRows.map(({ row }) => row.classId),
      [...own.values()].flat().map((row) => row.groupId),
    ));
  const { subjectOf, reviewOf } = await rowFacts(transaction, studentIds);
  const sexes = await sexesOf(transaction, studentIds);
  const book = new SeatBook(transaction);
  const given =
    input.giveBack === null
      ? []
      : await planGiveBack(
          book,
          groups,
          input.giveBack.studentId,
          own.get(input.giveBack.studentId) ?? [],
          input.classRows.map(({ row }) => row),
          input.giveBack.takenBack,
          input.giveBack.leave,
          input.giveBack.cause,
          reviewOf,
          input.cancelledMoves,
          sexes.get(input.giveBack.studentId.toLowerCase()) ?? null,
        );
  const order = await inNameOrder(transaction, studentIds);
  const sorted = [...input.classRows].sort(
    (a, b) => order.indexOf(a.row.studentId) - order.indexOf(b.row.studentId) || a.index - b.index,
  );
  const runs = await groupSubjectRuns(
    transaction,
    input.classRows.map(({ row }) => row.classId),
  );
  const exempt = await fullExemptionsOf(transaction, studentIds);
  const planned = await planClassGroups(
    book,
    groups,
    runs,
    sorted,
    (studentId) => [
      ...heldRows(own.get(studentId) ?? [], groups, subjectOf),
      ...given
        .filter((row) => row.studentId === studentId)
        .map((row) => ({ subjectId: row.subjectId, from: row.from, until: row.until })),
    ],
    input.pathOf,
    input.moveId ?? null,
    (studentId, subjectId) => input.preferred?.get(studentId)?.get(subjectId),
    input.required ?? false,
    (studentId) => sexes.get(studentId.toLowerCase()) ?? null,
    (studentId, subjectId) =>
      answerIn(input.answers, studentId, subjectId) ??
      // Task 11.29 (the review of the code, round 1, finding 3): a give-back leaves a subject the
      // student was taken out of as the take-out left it: back under "not placed", never placed
      // again by default.
      (input.giveBack !== null &&
      (own.get(studentId) ?? []).some(
        (row) =>
          row.takenOutOn !== null &&
          (groups.get(row.groupId.toLowerCase())?.subjectId ?? subjectOf.get(row.id)) === subjectId,
      )
        ? 'leave'
        : undefined),
    (studentId, subjectId) =>
      (exempt.get(studentId.toLowerCase()) ?? []).filter(
        (one) => one.subjectId === null || one.subjectId.toLowerCase() === subjectId.toLowerCase(),
      ),
  );
  refuseNoSeat(
    [...planned.refused].sort(
      (a, b) =>
        Number(a.path.split('.')[1] ?? 0) - Number(b.path.split('.')[1] ?? 0) ||
        (a.subjectId ?? '').localeCompare(b.subjectId ?? ''),
    ),
  );
  const joined = joinCoverRows(given, planned.rows);
  const written = await writeCoverRows(transaction, audit, access, joined.given, requestId);
  const automatic = await writeCoverRows(
    transaction,
    audit,
    access,
    joined.automatic,
    requestId,
    input.importId,
  );
  await recordNotPlaced(transaction, audit, access, planned.notPlaced, requestId);
  return { written: [...written, ...automatic], automatic };
}

/**
 * Task 11.29 (CLAUDE.md, "Every change is audited"): a subject left "Not placed yet" by the
 * person's answer is an entry `student.group_not_placed` on the student, in the transaction of
 * the path, with each subject and its first day in no group.
 */
async function recordNotPlaced(
  transaction: Transaction,
  audit: Audit,
  access: Access,
  left: readonly LeftNotPlaced[],
  requestId: string,
): Promise<void> {
  const byStudent = new Map<string, LeftNotPlaced[]>();
  for (const one of left) {
    const key = one.studentId.toLowerCase();
    const seen = byStudent.get(key) ?? [];
    const same = seen.find((was) => was.subjectId.toLowerCase() === one.subjectId.toLowerCase());
    if (same === undefined) seen.push(one);
    else if (one.from < same.from) seen.splice(seen.indexOf(same), 1, one);
    byStudent.set(key, seen);
  }
  for (const subjects of byStudent.values()) {
    const [first] = subjects;
    if (first === undefined) continue;
    await audit.record(transaction, {
      branchId: first.branchId,
      actorId: access.accountId,
      assignmentId: access.assignmentId,
      action: 'student.group_not_placed',
      record: { type: 'student', id: first.studentId },
      newValue: {
        notPlaced: subjects.map((one) => ({ subjectId: one.subjectId, from: one.from })),
      },
      requestId,
    });
  }
}

/**
 * `group_placement_gaps` (0049, decision 8), the check task 3.4 calls before
 * a load row of a group or split is valid: the students of the classes whose
 * class rows hold a day from `from` on with no group row of the subject, with
 * the first such day. A class the transaction cannot see is refused first
 * (spec review of the plan, should-fix 7): "no gaps" never means "not seen";
 * so is a class of another branch than `branchId`, the branch of the request,
 * also in a transaction that holds every branch (a Super Admin's; permission
 * review of the build, should-fix 5).
 */
export async function groupPlacementGaps(
  transaction: Transaction,
  branchId: string,
  classIds: readonly string[],
  subjectId: string,
  from: SchoolDate,
): Promise<{ studentId: string; classId: string; membershipId: string; firstDay: SchoolDate }[]> {
  const ids = [...new Set(classIds.map((id) => id.toLowerCase()))];
  if (ids.length === 0) {
    return [];
  }
  const seen = await transaction
    .selectFrom('classes')
    .select('id')
    .where('id', 'in', ids)
    .where('branch_id', '=', branchId)
    .execute();
  if (seen.length !== ids.length) {
    throw notFound();
  }
  const found = await sql<{
    student_id: string;
    class_id: string;
    membership_id: string;
    first_day: SchoolDate;
  }>`
    select student_id, class_id, membership_id, first_day::text as first_day
    from group_placement_gaps(${sql.val(ids)}::uuid[], ${subjectId}::uuid, ${from}::date)
  `.execute(transaction);
  return found.rows.map((row) => ({
    studentId: row.student_id,
    classId: row.class_id,
    membershipId: row.membership_id,
    firstDay: row.first_day,
  }));
}
