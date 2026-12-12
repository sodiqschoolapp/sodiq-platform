import { Inject, Injectable } from '@nestjs/common';
import { shownPercent } from '@sodiq/calc';
import {
  type ErrorDetail,
  type ScoresSave,
  type ScoresSaved,
  type WorkAdd,
  type LessonTopic,
  type LessonTopicSaved,
  lessonTopicSavedSchema,
  type WorkColumn,
  type PlanWorkRename,
  type WorkAdded,
  type WorkRename,
  type WorkSaved,
  workAddedSchema,
  type Correction,
  type NotGraded,
  type NotGradedAnswer,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { RequestKeys } from '../../database/request-keys.js';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { codeToWrite, shownCode } from '../plans/plan-codes.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { branchOf } from '../classes/classes.service.js';
import { notFound } from '../setup/setup-refusals.js';
import { holdSubjectSwitches } from '../setup/subject-switches.js';
import { ownerOn } from '../timetable/journal-owners.js';
import {
  enterableLesson,
  entryAssignment,
  journalFactsOf,
  type EntryLesson,
} from './attendance-entry.js';
import { CELL_REFUSALS, checkClassworkAbsent, saveCells, type SavedCell } from './cells.js';
import { Notifications } from '../notifications/notifications.service.js';
import { noticeCellCorrections, noticeLessonCorrection } from './corrections.js';
import { writeAssignment, writeDetails, type WriteHow } from './edit-window.js';
import {
  attendanceOnlyOn,
  commentsOnlyOn,
  journalRows,
  type JournalRow,
} from './journal-grid.query.js';
import { journalColumns, type JournalColumns } from './journal-works.query.js';
import { columnAt, type Column } from './lesson-columns.js';
import { cellsAsSaved, storedCells } from './saved-cells.js';
import { refuseOtherStudents } from './students-of-branch.js';
import { lessonStatuses } from './lesson-status.query.js';
import { inGridOrder } from './attendance.service.js';
import { PlansService } from '../plans/plans.service.js';
import { removePlanWork } from './plan-work-remove.js';

/**
 * Classwork and homework (task 8.1, pull request #217; `07`, Entering data,
 * The total; `edge/journal`, Entering): works added by hand, the total, "not
 * held" and the numbers. Every route decides the
 * lesson as attendance entry does (`enterableLesson`: 404, 403
 * `journal_entry_scope`, then the lesson's state), then refuses a lesson that
 * takes attendance only, then checks the column against the lesson's columns
 * (`lesson-columns.ts`). A column with no row gets one at its first write.
 * Task 11.24: a homework is a column of the lesson where it was given.
 */

const CHECK_VIOLATION = '23514';

/** The refusals of the work triggers (0119), as error codes. */
const WORK_REFUSALS = {
  journal_work_total_below: 'total_below_numbers',
  journal_works_limit: 'journal_works_limit',
  // Task 11.24 (0186): a work stays at the lesson where it was given. No route writes a work's
  // lesson (the application has no right to); mapped so that no path can answer 500.
  journal_work_fixed: 'work_not_in_lesson',
  journal_works_at_source: 'work_not_in_lesson',
  journal_cell_delete: 'work_holds_data',
  // Task 8.8 (decision 4): a planned homework marked "not given" takes no entry (0130).
  journal_work_not_given: 'journal_work_not_given',
  // Task 8.4 (0122): the guard of the edit period, which the routes decide first.
  journal_locked: 'journal_locked',
  journal_correction_role: 'journal_correction_role',
  // Task 11.61 (0218).
  journal_comments_only: 'journal_comments_only',
  // Task 10.6 (0157): a work added by hand is named; the schema refuses first.
  journal_work_title_required: 'journal_work_title_required',
  journal_works_title_check: 'journal_work_title_required',
} as const;

function mapWorkRefusal(error: unknown): never {
  const failure = error as { code?: unknown; constraint?: unknown };
  if (
    failure.code === CHECK_VIOLATION &&
    typeof failure.constraint === 'string' &&
    Object.hasOwn(WORK_REFUSALS, failure.constraint)
  ) {
    throw new ApiException(WORK_REFUSALS[failure.constraint as keyof typeof WORK_REFUSALS], 409);
  }
  throw error;
}

/** What every works route has decided before it writes. */
interface Scene {
  readonly access: Access;
  readonly branchId: string;
  readonly lesson: EntryLesson;
  readonly journal: JournalRow;
  readonly columns: JournalColumns;
  readonly requestId: string | undefined;
  /** Task 8.4: how the write is made, and the correction asked for. */
  readonly write: WriteHow;
  readonly correction: Correction | undefined;
}

interface WorkRow {
  id: string;
  lesson_id: string;
  kind: string;
  total: number | null;
  not_held: boolean;
  title: string | null;
  version: number;
}

const savedOf = (row: WorkRow): WorkSaved => ({
  id: row.id,
  kind: row.kind === 'homework' ? 'homework' : 'classwork',
  total: row.total,
  notHeld: row.not_held,
  title: row.title,
  version: row.version,
});

const WORK_COLUMNS = ['id', 'lesson_id', 'kind', 'total', 'not_held', 'title', 'version'] as const;

/**
 * Task 11.43 (0209): deletes a work made in the journal, its total and "not held" with it, after
 * the route's own checks: the guard of 0119 lets the delete through for the one work named here
 * (`app.journal_work_delete`), the name cleared after it.
 */
async function deleteNamedWork(transaction: Transaction, workId: string): Promise<void> {
  await sql`select set_config('app.journal_work_delete', ${workId}, true)`.execute(transaction);
  await transaction.deleteFrom('journal_works').where('id', '=', workId).execute();
  await sql`select set_config('app.journal_work_delete', '', true)`.execute(transaction);
}

/** The numbers typed for a work: student and number. */
async function numbersOf(
  transaction: Transaction,
  workId: string,
): Promise<{ studentId: string; score: number }[]> {
  const rows = await transaction
    .selectFrom('journal_cells')
    .select(['student_id', 'score'])
    .where('work_id', '=', workId)
    .where('score', 'is not', null)
    .orderBy('student_id')
    .execute();
  return rows.flatMap((row) =>
    row.score === null ? [] : [{ studentId: row.student_id, score: row.score }],
  );
}

/**
 * Task 11.43: whether a work holds an entry of a student: a number, a "not graded" or a comment on
 * one of its cells (`edge/00-definitions`, Data on a lesson). A work added in the journal is
 * deleted only without one; its total and "not held" go with it.
 */
async function holdsEntries(transaction: Transaction, workId: string): Promise<boolean> {
  const cell = await transaction
    .selectFrom('journal_cells')
    .select('id')
    .where('work_id', '=', workId)
    .where((where) => where.or([where('score', 'is not', null), where('not_graded', '=', true)]))
    .executeTakeFirst();
  if (cell !== undefined) return true;
  const comment = await transaction
    .selectFrom('journal_comments')
    .select('id')
    .where('work_id', '=', workId)
    .where('body', 'is not', null)
    .executeTakeFirst();
  return comment !== undefined;
}

const percentOf = (score: number, total: number | null): number | null =>
  total === null || score > total ? null : Number(shownPercent(score, total));

@Injectable()
export class WorksService {
  constructor(
    @Inject(Transactions) private readonly transactions: Transactions,
    @Inject(Audit) private readonly audit: Audit,
    @Inject(RequestKeys) private readonly requestKeys: RequestKeys,
    @Inject(Notifications) private readonly notifications: Notifications,
    // Task 10.8: a work added in the journal is written into the plan.
    @Inject(PlansService) private readonly plans: PlansService,
  ) {}

  /**
   * The lesson decided for a works write: entry as attendance (6.3), then a
   * graded subject with a journal teacher that day (From 5.7a-3c: "Without
   * an acting teacher the lessons are attendance-only"), then its columns.
   */
  private async sceneOf(
    transaction: Transaction,
    access: Access,
    lessonId: string,
    requestId: string | undefined,
    correction?: Correction,
    /** Task 8.7: the students a save of numbers names (optional cells of a locked lesson). */
    students?: readonly string[],
    /** Task 8.8: the columns the write names, for a column an approved plan request opened. */
    named: readonly WorkColumn[] = [],
  ): Promise<Scene> {
    const branchId = branchOf(access);
    const { lesson, now, timeZone, write } = await enterableLesson(
      transaction,
      access,
      branchId,
      lessonId,
      {
        correction,
        ...(students === undefined ? {} : { students }),
        planWorks: await this.planWorksOf(transaction, named),
      },
    );
    if (lesson.journalId === null) throw new ApiException('lesson_attendance_only', 409);
    const [unlocked] = await journalRows(transaction, branchId, { journalId: lesson.journalId });
    if (unlocked === undefined) throw new ApiException('lesson_attendance_only', 409);
    // Task 8.2 (item 8 of the plan): the subject row FOR SHARE before a write of
    // a score, then the switches of the lesson's quarter read after it.
    await holdSubjectSwitches(transaction, unlocked.subjectId);
    const [journal] = await journalRows(transaction, branchId, { journalId: lesson.journalId });
    if (journal === undefined) throw new ApiException('lesson_attendance_only', 409);
    // Task 11.61: a comments-only lesson takes no work (`07`, Comments-only journals).
    if (commentsOnlyOn(journal, lesson.date)) {
      throw new ApiException('journal_comments_only', 409);
    }
    if (attendanceOnlyOn(journal, lesson.date)) {
      throw new ApiException('lesson_attendance_only', 409);
    }
    const facts = await journalFactsOf(transaction, branchId, journal.id);
    const owner =
      facts === null
        ? null
        : ownerOn(
            facts.runs.get(journal.id) ?? [],
            facts.periods.get(journal.id) ?? [],
            facts.out,
            lesson.date,
          );
    if (owner?.kind === 'none') throw new ApiException('lesson_attendance_only', 409);
    const columns = await journalColumns(transaction, journal, timeZone, now);
    return { access, branchId, lesson, journal, columns, requestId, write, correction };
  }

  /** Task 8.8: the plan works of the columns named; `null` for a hand-added work stops the opening. */
  private async planWorksOf(
    transaction: Transaction,
    named: readonly WorkColumn[],
  ): Promise<string[]> {
    if (named.length === 0) return [];
    const direct = named.flatMap((key) => ('planWorkId' in key ? [key.planWorkId] : []));
    const workIds = named.flatMap((key) => ('workId' in key ? [key.workId] : []));
    const stored =
      workIds.length === 0
        ? []
        : await transaction
            .selectFrom('journal_works')
            .select('plan_work_id')
            .where('id', 'in', workIds)
            .execute();
    // A work with no plan work (added by hand) is opened by no request.
    if (stored.length !== workIds.length || stored.some((one) => one.plan_work_id === null)) {
      return [];
    }
    return [
      ...direct,
      ...stored.flatMap((one) => (one.plan_work_id === null ? [] : [one.plan_work_id])),
    ];
  }

  /**
   * The entry check of a works write alone, for a write of numbers that is
   * not a save (an undo, task 8.3a): the same refusals as `saveScores`.
   */
  async refuseWorksEntry(
    transaction: Transaction,
    access: Access,
    lessonId: string,
  ): Promise<void> {
    await this.sceneOf(transaction, access, lessonId, undefined);
  }

  /** Task 8.4 (decision 10): the notice of a correction of the scene's lesson, if it is one. */
  private async noticeCorrection(
    transaction: Transaction,
    scene: Scene,
    total?: { before: number | null; after: number | null },
  ): Promise<void> {
    if (scene.correction === undefined) return;
    await noticeLessonCorrection(transaction, this.notifications, {
      branchId: scene.branchId,
      lessonId: scene.lesson.id,
      correctorId: scene.access.accountId,
      reason: scene.correction.reason,
      ...(total === undefined ? {} : { total }),
    });
  }

  private actorOf(scene: Scene) {
    return {
      branchId: scene.branchId,
      actorId: scene.access.accountId,
      assignmentId: writeAssignment(scene.write, entryAssignment(scene.access)),
      details: writeDetails(scene.write, scene.correction),
      ...(scene.requestId === undefined ? {} : { requestId: scene.requestId }),
    };
  }

  /**
   * The ids a write names in its body, checked against the branch before any
   * other refusal (`.claude/rules/api.md`): a work, a plan work or a lesson
   * the branch does not hold, or one that does not exist, is 404.
   */
  private async refuseUnknownColumns(
    transaction: Transaction,
    keys: readonly WorkColumn[],
  ): Promise<void> {
    const works = new Set<string>();
    const planWorks = new Set<string>();
    const lessons = new Set<string>();
    for (const key of keys) {
      if ('workId' in key) works.add(key.workId.toLowerCase());
      else {
        planWorks.add(key.planWorkId.toLowerCase());
        lessons.add(key.sourceLessonId.toLowerCase());
      }
    }
    const count = async (
      table: 'journal_works' | 'lesson_plan_works' | 'lessons',
      ids: Set<string>,
    ): Promise<number> =>
      ids.size === 0
        ? 0
        : (
            await transaction
              .selectFrom(table)
              .select('id')
              .where('id', 'in', [...ids])
              .execute()
          ).length;
    if (
      (await count('journal_works', works)) !== works.size ||
      (await count('lesson_plan_works', planWorks)) !== planWorks.size ||
      (await count('lessons', lessons)) !== lessons.size
    ) {
      throw notFound();
    }
  }

  /** The column a write names at the scene's lesson, or 409 `work_not_in_lesson`. */
  private columnOf(scene: Scene, key: WorkColumn): Column {
    const column = columnAt(
      scene.columns.columns,
      scene.lesson.id,
      'workId' in key
        ? { workId: key.workId.toLowerCase() }
        : {
            planWorkId: key.planWorkId.toLowerCase(),
            sourceLessonId: key.sourceLessonId.toLowerCase(),
          },
    );
    if (column === null) throw new ApiException('work_not_in_lesson', 409);
    return column;
  }

  /**
   * The row of a column, locked FOR UPDATE: inserted empty for a column with
   * no row. A work is stored at the lesson where it was given (task 11.24,
   * 0186), so a row stored at another lesson is not this lesson's. `version` is the version the change was made on: a row changed
   * since, or one written meanwhile for a column that had none, is stale;
   * `undefined` (a save of numbers, whose cells carry their own versions)
   * takes the row as it is.
   */
  private async rowOf(
    transaction: Transaction,
    scene: Scene,
    column: Column,
    version: number | null | undefined,
  ): Promise<WorkRow> {
    let row: WorkRow | undefined;
    // Task 8.8 (decision 4): the plan work of a planned homework first, FOR NO KEY UPDATE, as
    // "homework not given" takes it: the mark and a first entry meet in one order.
    if (column.kind === 'homework' && column.planWorkId !== null) {
      await transaction
        .selectFrom('lesson_plan_works')
        .select('id')
        .where('id', '=', column.planWorkId)
        .forNoKeyUpdate()
        .execute();
    }
    if (column.workId === null) {
      if (column.planWorkId === null || column.sourceLessonId === null) {
        throw new ApiException('work_not_in_lesson', 409);
      }
      row = await transaction
        .insertInto('journal_works')
        .values({
          branch_id: scene.branchId,
          lesson_id: scene.lesson.id,
          source_lesson_id: column.sourceLessonId,
          plan_work_id: column.planWorkId,
          kind: column.kind,
          changed_by: scene.access.accountId,
          changed_how: 'entry',
        })
        .onConflict((conflict) =>
          conflict
            .columns(['branch_id', 'source_lesson_id', 'plan_work_id'])
            .where('plan_work_id', 'is not', null)
            .doNothing(),
        )
        .returning(WORK_COLUMNS)
        .executeTakeFirst()
        .catch((error: unknown) => {
          const failure = error as { code?: unknown; constraint?: unknown };
          if (failure.code === '23503' && failure.constraint === 'journal_works_plan_work_fkey') {
            throw new ApiException('work_not_in_lesson', 409);
          }
          throw error;
        });
      if (row === undefined) {
        const stored = await transaction
          .selectFrom('journal_works')
          .select(WORK_COLUMNS)
          .where('source_lesson_id', '=', column.sourceLessonId)
          .where('plan_work_id', '=', column.planWorkId)
          .forUpdate()
          .executeTakeFirst();
        if (version !== undefined || stored === undefined) throw this.stale(stored);
        row = stored;
      }
    } else {
      row = await transaction
        .selectFrom('journal_works')
        .select(WORK_COLUMNS)
        .where('id', '=', column.workId)
        .forUpdate()
        .executeTakeFirst();
      if (row === undefined) throw new ApiException('work_not_in_lesson', 409);
      if (row.lesson_id !== scene.lesson.id) throw new ApiException('work_not_in_lesson', 409);
      if (version !== undefined && version !== row.version) throw this.stale(row);
    }
    return row;
  }

  private stale(stored: WorkRow | undefined): ApiException {
    return new ApiException(
      'work_stale',
      409,
      undefined,
      stored === undefined
        ? []
        : [
            {
              path: 'column',
              code: 'work_stale',
              message: 'The work was changed since it was read.',
              recordId: stored.id,
              storedWork: {
                total: stored.total,
                notHeld: stored.not_held,
                version: stored.version,
              },
            },
          ],
    );
  }

  /**
   * Add a work at a held lesson with no plan item (`edge/journal`, "A lesson is held with no plan
   * item"). Task 10.8: the work is written into the lesson's plan item, created for it with the
   * plan when there is none, and marked as added in the journal (`PlansService.addFromJournal`,
   * which takes the plan's locks, refuses an item with a topic and counts the limit of 10).
   */
  add(access: Access, lessonId: string, input: WorkAdd, requestId?: string): Promise<WorkAdded> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      // The owner, 20 November 2026: at any lesson the reader may enter, with a plan item or not.
      const scene = await this.sceneOf(transaction, access, lessonId, requestId, input.correction);
      const actor = this.actorOf(scene);
      const added = await this.plans.addFromJournal(transaction, access, {
        branchId: scene.branchId,
        journalId: scene.journal.id,
        lessonId: scene.lesson.id,
        assignmentId: actor.assignmentId,
        ...(requestId === undefined ? {} : { requestId }),
        kind: input.kind,
        title: input.title,
        ...(input.code === undefined ? {} : { code: input.code }),
      });
      // Task 11.27: the code as stored (`addFromJournal` refused one while codes are off).
      const code = input.code ?? null;
      await this.audit.record(transaction, {
        ...actor,
        action: 'journal.work_add',
        record: { type: 'lesson', id: scene.lesson.id },
        newValue: {
          planWorkId: added.planWorkId,
          itemId: added.itemId,
          kind: input.kind,
          title: input.title,
          code,
        },
      });
      await this.noticeCorrection(transaction, scene);
      return workAddedSchema.parse({ ...added, kind: input.kind, title: input.title, code });
    });
  }

  /**
   * The owner, 20 November 2026 ("let the teacher delete and add as much topics, CW, or HW as they
   * want and whenever they want, inside the journal editing period"): the topic of a lesson the
   * reader may enter now (`sceneOf`: the lesson, the reader's scope, its start and edit period,
   * a graded journal), written into its plan item by `PlansService.topicFromJournal`.
   */
  saveTopic(
    access: Access,
    lessonId: string,
    input: LessonTopic,
    requestId?: string,
  ): Promise<LessonTopicSaved> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.sceneOf(transaction, access, lessonId, requestId, input.correction);
      const actor = this.actorOf(scene);
      const saved = await this.plans.topicFromJournal(transaction, access, {
        branchId: scene.branchId,
        journalId: scene.journal.id,
        lessonId: scene.lesson.id,
        assignmentId: actor.assignmentId,
        ...(requestId === undefined ? {} : { requestId }),
        topic: input.topic,
        baseTopic: input.baseTopic,
        ...(input.topicCode === undefined ? {} : { topicCode: input.topicCode }),
        ...(input.baseTopicCode === undefined ? {} : { baseTopicCode: input.baseTopicCode }),
      });
      if (saved.changed) {
        await this.audit.record(transaction, {
          ...actor,
          action: 'journal.topic',
          record: { type: 'lesson', id: scene.lesson.id },
          newValue: { itemId: saved.itemId, topic: saved.topic, topicCode: saved.topicCode },
        });
        await this.noticeCorrection(transaction, scene);
      }
      return lessonTopicSavedSchema.parse({
        itemId: saved.itemId,
        topic: saved.topic,
        topicCode: saved.topicCode,
      });
    });
  }

  /**
   * Task 10.8: the lesson a work added in the journal is given at (its source), and whether this
   * lesson shows it. Task 11.24: a work is a column of the lesson where it was given and of no
   * other, so the lesson that shows it is its source.
   */
  private planWorkAt(
    columns: JournalColumns,
    lessonId: string,
    planWorkId: string,
  ): { source: string | null; shown: boolean } {
    let source: string | null = null;
    for (const [at, lesson] of columns.columns) {
      const own = [...lesson.columns, ...lesson.notHeld].filter(
        (column) => column.planWorkId === planWorkId,
      );
      if (own.length > 0 || lesson.given.some((one) => one.planWorkId === planWorkId)) source = at;
    }
    return { source, shown: source === lessonId };
  }

  /**
   * Task 10.8 (plan decision 8): the scene of a change of a work added in the journal, in the
   * lock order of the add (the journal's checks, the plan's journals, the item, the lesson's
   * advisory lock). The owner, 20 November 2026: every work of the lesson's plan item, also one
   * of an item with a topic (task 10.8 took only works added in the journal to an item without).
   */
  private async journalPlanWork(
    transaction: Transaction,
    access: Access,
    lessonId: string,
    planWorkId: string,
    requestId: string | undefined,
  ) {
    const scene = await this.sceneOf(transaction, access, lessonId, requestId);
    const work = await transaction
      .selectFrom('lesson_plan_works')
      .select(['id', 'item_id', 'kind', 'title', 'added_in_journal_at'])
      .where('id', '=', planWorkId)
      .where('branch_id', '=', scene.branchId)
      .executeTakeFirst();
    if (work === undefined) throw notFound();
    const { source, shown } = this.planWorkAt(scene.columns, scene.lesson.id, planWorkId);
    if (!shown || source === null) throw new ApiException('work_not_in_lesson', 409);
    const quarter = await sql<{ quarter: string | null }>`
      select lesson_quarter(${source}::uuid)::text as quarter
    `.execute(transaction);
    const quarterId = quarter.rows[0]?.quarter ?? null;
    if (quarterId !== null) await this.plans.lockPlanOf(transaction, scene.journal.id, quarterId);
    // The owner, 20 November 2026: every work of the lesson, planned or added in the journal.
    const item = await this.plans.lockItem(transaction, work.item_id);
    await sql`select pg_advisory_xact_lock(hashtextextended(${`journal_works_limit:${source}`}, 0))`.execute(
      transaction,
    );
    const fresh = await transaction
      .selectFrom('lesson_plan_works')
      .select(['id', 'item_id', 'kind', 'title', 'work_code', 'added_in_journal_at'])
      .where('id', '=', planWorkId)
      .executeTakeFirst();
    if (fresh === undefined) throw notFound();
    // The lesson the work is given at and the lessons that show it, read again after the locks
    // (plan review 1 and 2: every decision on the read after them).
    const branch = await transaction
      .selectFrom('branches')
      .select('time_zone')
      .where('id', '=', scene.branchId)
      .executeTakeFirstOrThrow();
    const columns = await journalColumns(
      transaction,
      scene.journal,
      branch.time_zone,
      await transactionMoment(transaction),
    );
    const again = this.planWorkAt(columns, scene.lesson.id, planWorkId);
    if (!again.shown || again.source !== source) {
      throw new ApiException('work_not_in_lesson', 409);
    }
    return { scene, work: fresh, planId: item.plan_id, source };
  }

  /** Task 10.8: rename a work added in the journal while its item has no topic (plan decision 8). */
  renamePlanWork(
    access: Access,
    lessonId: string,
    planWorkId: string,
    input: PlanWorkRename,
    requestId?: string,
  ): Promise<WorkAdded> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const { scene, work, planId } = await this.journalPlanWork(
        transaction,
        access,
        lessonId,
        planWorkId,
        requestId,
      );
      const kind = work.kind === 'homework' ? 'homework' : 'classwork';
      // Task 11.27: the code under the rules of the title beside it (`plans/plan-codes.ts`).
      const codesOn = scene.journal.subject.codesOn;
      const shown = shownCode(codesOn, work.work_code);
      const code = codeToWrite({
        sent: input.code,
        base: input.baseCode,
        shown,
        codesOn,
        path: 'code',
      });
      const answer = workAddedSchema.parse({
        planWorkId: work.id,
        itemId: work.item_id,
        kind,
        title: input.title,
        code: code === undefined ? shown : code.value,
      });
      if (
        input.baseTitle !== work.title ||
        (code !== undefined && input.baseCode !== undefined && input.baseCode !== shown)
      ) {
        throw new ApiException('work_stale', 409, undefined, [
          {
            path: input.baseTitle !== work.title ? 'title' : 'code',
            code: 'work_stale',
            message: 'The work was changed since it was read.',
            recordId: work.id,
          },
        ]);
      }
      if (work.title === input.title && code === undefined) return answer;
      await transaction
        .updateTable('lesson_plan_works')
        .set(
          code === undefined
            ? { title: input.title }
            : { title: input.title, work_code: code.value },
        )
        .where('id', '=', work.id)
        .execute();
      const actor = this.actorOf(scene);
      await this.audit.record(transaction, {
        ...actor,
        action: 'journal.work_rename',
        record: { type: 'lesson', id: scene.lesson.id },
        oldValue: {
          planWorkId: work.id,
          kind,
          title: work.title,
          ...(code === undefined ? {} : { code: shown }),
        },
        newValue: {
          planWorkId: work.id,
          kind,
          title: input.title,
          ...(code === undefined ? {} : { code: code.value }),
        },
      });
      await this.audit.record(transaction, {
        branchId: actor.branchId,
        actorId: actor.actorId,
        assignmentId: actor.assignmentId,
        action: 'plan.item_edit',
        record: { type: 'lesson_plan', id: planId },
        oldValue: {
          workTitle: {
            id: work.id,
            kind,
            title: work.title,
            ...(code === undefined ? {} : { code: shown }),
          },
        },
        newValue: {
          workTitle: {
            id: work.id,
            kind,
            title: input.title,
            ...(code === undefined ? {} : { code: code.value }),
          },
        },
        details: { itemId: work.item_id, inJournal: true },
        ...(requestId === undefined ? {} : { requestId }),
      });
      return answer;
    });
  }

  /**
   * Task 10.8: remove an empty work added in the journal: its files first (plan review 7), its
   * journal rows, then the plan work. The item stays. Task 11.43 (the owner, 2 December 2026): a
   * work of the plan (`added_in_journal_at` null) is marked "not held", never deleted here
   * (`work_planned_delete`); a work added in the journal goes with its total and "not held"
   * while no student has a number, a "-" or a comment in it.
   */
  removePlanWork(
    access: Access,
    lessonId: string,
    planWorkId: string,
    requestId?: string,
  ): Promise<void> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const { scene, work, planId, source } = await this.journalPlanWork(
        transaction,
        access,
        lessonId,
        planWorkId,
        requestId,
      );
      const rows = await transaction
        .selectFrom('journal_works')
        .select(['id', 'lesson_id', 'total', 'not_held'])
        .where('plan_work_id', '=', work.id)
        .orderBy('id')
        .forUpdate()
        .execute();
      if (work.added_in_journal_at === null) throw new ApiException('work_planned_delete', 409);
      for (const row of rows) {
        if (await holdsEntries(transaction, row.id)) {
          throw new ApiException('work_holds_data', 409);
        }
        // The permission review of the code of task 11.43: a row of another journal of a shared
        // plan goes only while empty, as before 11.43; its total and "not held" are that
        // journal's, which the reader's scope on this lesson does not reach.
        if (row.lesson_id !== source && (row.total !== null || row.not_held)) {
          throw new ApiException('work_holds_data', 409);
        }
      }
      // The code review of task 10.8: a "not given" mark is data too. The owner, 20 November
      // 2026: the work's files go with it (removed, their rows and bytes kept), named in the entry.
      const marked = await transaction
        .selectFrom('journal_homework_not_given')
        .select('id')
        .where('plan_work_id', '=', work.id)
        .executeTakeFirst();
      if (marked !== undefined) {
        throw new ApiException('work_holds_data', 409);
      }
      for (const row of rows) {
        try {
          await transaction
            .updateTable('journal_works')
            .set({ changed_by: access.accountId, changed_how: 'deleted' })
            .where('id', '=', row.id)
            .execute();
          await deleteNamedWork(transaction, row.id);
        } catch (error) {
          mapWorkRefusal(error);
        }
      }
      const removedFiles = await removePlanWork(transaction, work.id);
      const kind = work.kind === 'homework' ? 'homework' : 'classwork';
      const actor = this.actorOf(scene);
      await this.audit.record(transaction, {
        ...actor,
        action: 'journal.work_delete',
        record: { type: 'lesson', id: scene.lesson.id },
        oldValue: {
          planWorkId: work.id,
          kind,
          title: work.title,
          // Task 11.43: the totals and "not held" that go with it.
          journalWorks: rows.map((row) => ({
            id: row.id,
            total: row.total,
            notHeld: row.not_held,
          })),
        },
        // Its journal rows, in every journal of a shared plan (permission review 3).
        details: { ...(actor.details ?? {}), journalWorks: rows.map((row) => row.id) },
      });
      await this.audit.record(transaction, {
        branchId: actor.branchId,
        actorId: actor.actorId,
        assignmentId: actor.assignmentId,
        action: 'plan.item_edit',
        record: { type: 'lesson_plan', id: planId },
        oldValue: { removedWork: { id: work.id, kind, title: work.title } },
        newValue: null,
        details: {
          itemId: work.item_id,
          inJournal: true,
          removedWorks: [{ id: work.id, kind, title: work.title }],
          ...(removedFiles.length === 0 ? {} : { removedFiles }),
        },
        ...(requestId === undefined ? {} : { requestId }),
      });
    });
  }

  /**
   * Task 10.6: rename a work added by hand (`edge/journal`, "A lesson is held
   * with no plan item": "The teacher may rename it while the lesson can still
   * be edited; each change is kept in history"). Taken at the lesson that
   * shows it, which is the lesson where it was given and is stored (task
   * 11.24). A planned work takes its title from the plan.
   */
  rename(
    access: Access,
    lessonId: string,
    workId: string,
    input: WorkRename,
    requestId?: string,
  ): Promise<WorkSaved> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.sceneOf(transaction, access, lessonId, requestId);
      const row = await transaction
        .selectFrom('journal_works')
        .select([...WORK_COLUMNS, 'plan_work_id', 'source_lesson_id'])
        .where('id', '=', workId)
        .where('branch_id', '=', scene.branchId)
        .forUpdate()
        .executeTakeFirst();
      if (row === undefined) throw notFound();
      if (row.lesson_id !== scene.lesson.id) throw new ApiException('work_not_in_lesson', 409);
      if (row.plan_work_id !== null) throw new ApiException('work_planned', 409);
      if (input.version !== row.version) throw this.stale(row);
      if (row.title === input.title) return savedOf(row);
      let saved: WorkRow;
      try {
        saved = await transaction
          .updateTable('journal_works')
          .set({ title: input.title, changed_by: access.accountId, changed_how: 'entry' })
          .where('id', '=', row.id)
          .returning(WORK_COLUMNS)
          .executeTakeFirstOrThrow();
      } catch (error) {
        mapWorkRefusal(error);
      }
      await this.audit.record(transaction, {
        ...this.actorOf(scene),
        action: 'journal.work_rename',
        record: { type: 'lesson', id: scene.lesson.id },
        oldValue: { workId: row.id, kind: row.kind, title: row.title },
        newValue: { workId: row.id, kind: row.kind, title: saved.title, version: saved.version },
      });
      return savedOf(saved);
    });
  }

  /**
   * Remove a work added by hand (From 6.1a: "the delete of an empty work"; decision 1). Task 11.43:
   * with its total and "not held", while no student has a number, a "-" or a comment in it; a work
   * of the plan is refused `work_planned_delete` (one added in the journal goes through
   * `removePlanWork`).
   */
  remove(access: Access, lessonId: string, workId: string, requestId?: string): Promise<void> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.sceneOf(transaction, access, lessonId, requestId);
      const row = await transaction
        .selectFrom('journal_works')
        .select([...WORK_COLUMNS, 'plan_work_id', 'source_lesson_id'])
        .where('id', '=', workId)
        .where('branch_id', '=', scene.branchId)
        .forUpdate()
        .executeTakeFirst();
      if (row === undefined) throw notFound();
      // A work is a column of the lesson where it was given and is stored there (task 11.24).
      if (row.lesson_id !== scene.lesson.id) throw new ApiException('work_not_in_lesson', 409);
      if (row.plan_work_id !== null) {
        // A work of the plan is marked "not held"; one added in the journal is deleted through its
        // plan work (`removePlanWork`), so this route refuses it as before 11.43 (the code review of
        // task 11.43: `work_planned_delete` tells to mark it not held, which it does not take).
        const planWork = await transaction
          .selectFrom('lesson_plan_works')
          .select('added_in_journal_at')
          .where('id', '=', row.plan_work_id)
          .executeTakeFirst();
        throw new ApiException(
          planWork !== undefined && planWork.added_in_journal_at === null
            ? 'work_planned_delete'
            : 'work_holds_data',
          409,
        );
      }
      if (await holdsEntries(transaction, row.id)) throw new ApiException('work_holds_data', 409);
      // The line of the delete names the person who removed it.
      try {
        await transaction
          .updateTable('journal_works')
          .set({ changed_by: access.accountId, changed_how: 'deleted' })
          .where('id', '=', row.id)
          .execute();
      } catch (error) {
        mapWorkRefusal(error);
      }
      try {
        await deleteNamedWork(transaction, row.id);
      } catch (error) {
        mapWorkRefusal(error);
      }
      await this.audit.record(transaction, {
        ...this.actorOf(scene),
        action: 'journal.work_delete',
        record: { type: 'lesson', id: scene.lesson.id },
        oldValue: { workId: row.id, kind: row.kind, total: row.total, notHeld: row.not_held },
      });
    });
  }

  /**
   * The total (`07`, The total): below a number typed it is refused with
   * those students listed; with numbers it needs `confirm`, the refusal
   * showing each percent before and after (`edge/journal`; decision 10).
   */
  setTotal(
    access: Access,
    lessonId: string,
    input: {
      column: WorkColumn;
      total: number;
      version: number | null;
      confirm: boolean;
      correction?: Correction | undefined;
    },
    requestId?: string,
  ): Promise<WorkSaved> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.sceneOf(
        transaction,
        access,
        lessonId,
        requestId,
        input.correction,
        undefined,
        [input.column],
      );
      await this.refuseUnknownColumns(transaction, [input.column]);
      const column = this.columnOf(scene, input.column);
      const row = await this.rowOf(transaction, scene, column, input.version);
      if (row.total === input.total) return savedOf(row);
      const numbers = await numbersOf(transaction, row.id);
      const scored = (one: { studentId: string; score: number }, index: number): ErrorDetail => ({
        path: `students.${String(index)}`,
        code: 'total',
        message: 'A number of the work.',
        recordId: one.studentId,
        workScore: {
          score: one.score,
          percentBefore: percentOf(one.score, row.total),
          percentAfter: percentOf(one.score, input.total),
        },
      });
      const above = numbers.filter((one) => one.score > input.total);
      if (above.length > 0) {
        throw new ApiException('total_below_numbers', 409, undefined, above.map(scored));
      }
      if (numbers.length > 0 && !input.confirm) {
        throw new ApiException('total_confirm', 409, undefined, numbers.map(scored));
      }
      let saved: WorkRow;
      try {
        saved = await transaction
          .updateTable('journal_works')
          .set({ total: input.total, changed_by: access.accountId, changed_how: 'entry' })
          .where('id', '=', row.id)
          .returning(WORK_COLUMNS)
          .executeTakeFirstOrThrow();
      } catch (error) {
        mapWorkRefusal(error);
      }
      await this.audit.record(transaction, {
        ...this.actorOf(scene),
        action: 'journal.work_total',
        record: { type: 'lesson', id: scene.lesson.id },
        oldValue: { workId: row.id, total: row.total, lessonId: row.lesson_id },
        newValue: { workId: row.id, total: saved.total, version: saved.version },
        details: { ...writeDetails(scene.write, scene.correction), numbers: numbers.length },
      });
      await this.noticeCorrection(transaction, scene, { before: row.total, after: saved.total });
      return savedOf(saved);
    });
  }

  /**
   * "Not held" and its undo (`09`, In the journal; `edge/journal`: "A
   * confirmation names the count. The numbers leave the averages and stay in
   * history. Undoing it ... restores the column, the total and the numbers").
   */
  setNotHeld(
    access: Access,
    lessonId: string,
    input: {
      column: WorkColumn;
      notHeld: boolean;
      version: number | null;
      confirm: boolean;
      correction?: Correction | undefined;
    },
    requestId?: string,
  ): Promise<WorkSaved> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.sceneOf(
        transaction,
        access,
        lessonId,
        requestId,
        input.correction,
        undefined,
        [input.column],
      );
      await this.refuseUnknownColumns(transaction, [input.column]);
      const column = this.columnOf(scene, input.column);
      const row = await this.rowOf(transaction, scene, column, input.version);
      if (row.not_held === input.notHeld) return savedOf(row);
      // Task 11.43 (the owner, 2 December 2026): a work added in the journal, by hand (unplanned)
      // or into the plan from the journal, is deleted while empty, never marked "not held". Taking
      // back a "not held" stored before stays allowed, so that no mark is stuck.
      if (input.notHeld) {
        const added =
          column.unplanned ||
          (column.planWorkId !== null &&
            (await transaction
              .selectFrom('lesson_plan_works')
              .select('id')
              .where('id', '=', column.planWorkId)
              .where('added_in_journal_at', 'is not', null)
              .executeTakeFirst()) !== undefined);
        if (added) throw new ApiException('work_added_in_journal', 409);
      }
      const numbers = await numbersOf(transaction, row.id);
      if (input.notHeld && numbers.length > 0 && !input.confirm) {
        throw new ApiException('not_held_confirm', 409, undefined, [
          {
            path: 'column',
            code: 'not_held_confirm',
            message: 'Numbers leave the averages.',
            recordId: row.id,
            count: numbers.length,
          },
        ]);
      }
      const saved = await transaction
        .updateTable('journal_works')
        .set({ not_held: input.notHeld, changed_by: access.accountId, changed_how: 'not_held' })
        .where('id', '=', row.id)
        .returning(WORK_COLUMNS)
        .executeTakeFirstOrThrow();
      await this.audit.record(transaction, {
        ...this.actorOf(scene),
        action: 'journal.work_not_held',
        record: { type: 'lesson', id: scene.lesson.id },
        oldValue: { workId: row.id, notHeld: row.not_held, lessonId: row.lesson_id },
        newValue: { workId: row.id, notHeld: saved.not_held, version: saved.version },
        details: { ...writeDetails(scene.write, scene.correction), numbers: numbers.length },
      });
      await this.noticeCorrection(transaction, scene);
      return savedOf(saved);
    });
  }

  /**
   * The numbers of works of one lesson, through `saveCells` (6.1a). Task
   * 8.3a: repeat-safe as the attendance save; every check runs before the key,
   * and a repeat answers the cells as saved and the works as they are now.
   */
  saveScores(
    access: Access,
    lessonId: string,
    input: ScoresSave,
    key: string,
    requestId?: string,
  ): Promise<ScoresSaved> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.sceneOf(
        transaction,
        access,
        lessonId,
        requestId,
        input.correction,
        input.saves.map((save) => save.studentId),
        input.saves.map((save) => save.column),
      );
      await refuseOtherStudents(
        transaction,
        input.saves.map((save) => save.studentId),
      );
      await this.refuseUnknownColumns(
        transaction,
        input.saves.map((save) => save.column),
      );
      const once = await this.requestKeys.runOnce(
        transaction,
        {
          key,
          scope: 'journal.scores',
          accountId: access.accountId,
          input: { lessonId: scene.lesson.id, ...input },
        },
        async () => {
          const written = await this.writeScores(transaction, access, scene, input, requestId);
          if (scene.correction !== undefined) {
            await noticeCellCorrections(transaction, this.notifications, {
              branchId: scene.branchId,
              lessonId: scene.lesson.id,
              correctorId: access.accountId,
              reason: scene.correction.reason,
            });
          }
          return { cells: storedCells(written.saved), works: written.works };
        },
      );
      const saved = await cellsAsSaved(transaction, once.result.cells);
      const rows =
        once.result.works.length === 0
          ? []
          : await transaction
              .selectFrom('journal_works')
              .select(WORK_COLUMNS)
              .where('id', 'in', once.result.works)
              .execute();
      // In the order the first request answered them.
      const works = once.result.works.flatMap((id) => rows.filter((row) => row.id === id));
      const totals = new Map(works.map((row) => [row.id, row.total]));
      for (const cell of saved) {
        if (cell.workId !== null && !totals.has(cell.workId)) {
          const row = await transaction
            .selectFrom('journal_works')
            .select(['id', 'total'])
            .where('id', '=', cell.workId)
            .executeTakeFirst();
          totals.set(cell.workId, row?.total ?? null);
        }
      }
      return {
        cells: saved.map((cell) => ({
          studentId: cell.studentId,
          workId: cell.workId ?? '',
          score: cell.value,
          percent:
            cell.value === null
              ? null
              : percentOf(cell.value, totals.get(cell.workId ?? '') ?? null),
          notGraded: cell.notGraded,
          version: cell.version,
        })),
        works: works.map(savedOf),
      };
    });
  }

  /**
   * "Not graded" (task 8.7, decision 3; `07`, Lesson status): the empty cells of the
   * students the lesson waits for (marked 1 or 2, expected, not optional) in the works
   * named, or in every counted work with a total. The cells are locked one by one in the
   * order `saveCells` writes them (student, then work); a cell typed between the read and
   * the write is skipped and reported (`edge/journal`: "fill only the cells that are empty
   * at that moment and report the ones they skipped"). One audit entry `journal.not_graded`.
   */
  notGraded(
    access: Access,
    lessonId: string,
    input: NotGraded,
    requestId?: string,
  ): Promise<NotGradedAnswer> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.sceneOf(
        transaction,
        access,
        lessonId,
        requestId,
        input.correction,
        undefined,
        (input.workIds ?? []).map((workId) => ({ workId })),
      );
      const named = input.workIds?.map((id) => id.toLowerCase());
      if (named !== undefined) {
        await this.refuseUnknownColumns(
          transaction,
          named.map((workId) => ({ workId })),
        );
      }
      const columns = scene.columns.columns.get(scene.lesson.id)?.columns ?? [];
      const chosen =
        named === undefined
          ? columns.filter((column) => column.workId !== null && column.total !== null)
          : named.map((workId) => this.columnOf(scene, { workId }));
      for (const column of chosen) {
        if (column.total === null) throw new ApiException('work_total_missing', 409);
      }
      // The works' rows before any cell, `for update` in the order of their id, as a save of
      // numbers takes them (`writeScores`): the cell trigger takes a work `for share`, so a
      // fill that wrote a cell first and a save that holds the work deadlocked (code round 1).
      const workIds = [
        ...new Set(chosen.flatMap((column) => (column.workId === null ? [] : [column.workId]))),
      ].sort((a, b) => a.localeCompare(b));
      for (const workId of workIds) {
        await transaction
          .selectFrom('journal_works')
          .select('id')
          .where('id', '=', workId)
          .forUpdate()
          .execute();
      }
      const now = await transactionMoment(transaction);
      const status = (
        await lessonStatuses(transaction, scene.branchId, [scene.lesson.id], now)
      ).get(scene.lesson.id);
      const wanted = chosen
        .flatMap((column) =>
          column.workId === null
            ? []
            : (status?.waiting.get(column.workId) ?? []).map((studentId) => ({
                studentId,
                workId: column.workId ?? '',
              })),
        )
        .sort(
          (one, other) =>
            one.studentId.localeCompare(other.studentId) || one.workId.localeCompare(other.workId),
        );
      const filled: { studentId: string; workId: string; version: number; cellId: string }[] = [];
      const skipped: { studentId: string; workId: string }[] = [];
      const kindOf = new Map(chosen.map((column) => [column.workId ?? '', column.kind]));
      try {
        for (const cell of wanted) {
          // The mark under the cell's lock order (the attendance cell comes first in `saveCells`):
          // of a classwork, a student no longer marked present or late is skipped and reported; a
          // homework is filled whatever the mark (task 11.43, `waitedForWork`), its mark locked
          // all the same so that the order of the locks stays the one of every writer.
          const attendance = await transaction
            .selectFrom('journal_cells')
            .select('mark')
            .where('lesson_id', '=', scene.lesson.id)
            .where('student_id', '=', cell.studentId)
            .where('work_id', 'is', null)
            .forShare()
            .executeTakeFirst();
          if (
            kindOf.get(cell.workId) === 'classwork' &&
            attendance?.mark !== 1 &&
            attendance?.mark !== 2
          ) {
            skipped.push(cell);
            continue;
          }
          const stored = await transaction
            .selectFrom('journal_cells')
            .select(['id', 'score', 'not_graded', 'version'])
            .where('lesson_id', '=', scene.lesson.id)
            .where('student_id', '=', cell.studentId)
            .where('work_id', '=', cell.workId)
            .forUpdate()
            .executeTakeFirst();
          let written: { id: string; version: number } | undefined;
          if (stored === undefined) {
            written = await transaction
              .insertInto('journal_cells')
              .values({
                branch_id: scene.branchId,
                lesson_id: scene.lesson.id,
                student_id: cell.studentId,
                work_id: cell.workId,
                not_graded: true,
                changed_by: access.accountId,
                changed_how: 'entry',
                // Overwritten by journal_cells_write.
                version: 1,
                changed_at: new Date(0),
              })
              .onConflict((conflict) =>
                conflict.columns(['branch_id', 'lesson_id', 'student_id', 'work_id']).doNothing(),
              )
              .returning(['id', 'version'])
              .executeTakeFirst();
          } else if (stored.score === null && !stored.not_graded) {
            written = await transaction
              .updateTable('journal_cells')
              .set({ not_graded: true, changed_by: access.accountId, changed_how: 'entry' })
              .where('id', '=', stored.id)
              .where('version', '=', stored.version)
              .returning(['id', 'version'])
              .executeTakeFirst();
          }
          if (written === undefined) skipped.push(cell);
          else filled.push({ ...cell, version: written.version, cellId: written.id });
        }
        // Task 11.43 (0208): a classwork "-" is written only on a mark of 1 or 2 held above, so this
        // check refuses nothing it wrote; it runs here so that the route answers any refusal.
        await checkClassworkAbsent(transaction);
      } catch (error) {
        const failure = error as { code?: unknown; constraint?: unknown };
        if (
          failure.code === CHECK_VIOLATION &&
          typeof failure.constraint === 'string' &&
          Object.hasOwn(CELL_REFUSALS, failure.constraint)
        ) {
          throw new ApiException(CELL_REFUSALS[failure.constraint] ?? 'cell_closed', 409);
        }
        throw error;
      }
      // Never in the order of the writes: the grid's (students), then the works' order.
      const order = new Map(chosen.map((column, index) => [column.workId ?? '', index]));
      const sorted = await inGridOrder(transaction, filled);
      const skippedSorted = await inGridOrder(transaction, skipped);
      const byWork = <T extends { workId: string }>(list: readonly T[]): T[] =>
        [...list].sort((a, b) => (order.get(a.workId) ?? 0) - (order.get(b.workId) ?? 0));
      await this.audit.record(transaction, {
        ...this.actorOf(scene),
        action: 'journal.not_graded',
        record: { type: 'lesson', id: scene.lesson.id },
        newValue: {
          cells: sorted.map((one) => ({ id: one.cellId, version: one.version })),
          skipped: skippedSorted.map((one) => ({ studentId: one.studentId, workId: one.workId })),
        },
        details: {
          filled: sorted.length,
          skipped: skippedSorted.length,
          ...writeDetails(scene.write, scene.correction),
        },
      });
      return {
        filled: byWork(sorted).map((one) => ({
          studentId: one.studentId,
          workId: one.workId,
          version: one.version,
        })),
        skipped: byWork(skippedSorted),
      };
    });
  }

  /** The write of `saveScores`: the rows of the columns, then the cells. */
  private async writeScores(
    transaction: Transaction,
    access: Access,
    scene: Awaited<ReturnType<WorksService['sceneOf']>>,
    input: ScoresSave,
    requestId: string | undefined,
  ): Promise<{ saved: SavedCell[]; works: string[] }> {
    const columns = input.saves.map((save) => this.columnOf(scene, save.column));
    // Each column's row once, in the order of its key, so that two saves lock alike.
    const keyOf = (column: Column) =>
      column.workId ?? `~${column.planWorkId ?? ''}/${column.sourceLessonId ?? ''}`;
    const distinct = [...new Map(columns.map((one) => [keyOf(one), one])).values()].sort((a, b) =>
      keyOf(a).localeCompare(keyOf(b)),
    );
    const rows = new Map<string, WorkRow>();
    // A first row of a planned column writes no history line and needs none.
    const firsts: WorkRow[] = [];
    for (const column of distinct) {
      const row = await this.rowOf(transaction, scene, column, undefined);
      rows.set(keyOf(column), row);
      if (column.workId === null) firsts.push(row);
    }
    const saved = await saveCells(
      transaction,
      this.audit,
      {
        accountId: access.accountId,
        assignmentId: writeAssignment(scene.write, entryAssignment(access)),
        details: writeDetails(scene.write, scene.correction),
        ...(requestId === undefined ? {} : { requestId }),
      },
      input.saves.map((save, index) => {
        const column = columns[index];
        const row = column === undefined ? undefined : rows.get(keyOf(column));
        return {
          lessonId: scene.lesson.id,
          studentId: save.studentId.toLowerCase(),
          workId: row?.id ?? '',
          value: save.score,
          version: save.version,
          ...(save.notGraded === true ? { notGraded: true } : {}),
        };
      }),
    );
    return { saved, works: firsts.map((row) => row.id) };
  }
}
