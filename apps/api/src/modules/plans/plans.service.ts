import { Injectable } from '@nestjs/common';
import {
  LESSON_WORKS_MAX,
  planItemSchema,
  planLessonItemSchema,
  planListSchema,
  planSchema,
  schoolDateOf,
  type ErrorDetail,
  type Plan,
  type PlanItem,
  type PlanItemCreate,
  type PlanItemSave,
  type PlanLessonItem,
  type PlanList,
  type PlanQueue,
  type PlanListQuery,
  type PlanQuery,
  type PlanFlag,
  type PlanState,
  type PlanWork,
  type PlanWorkInput,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import type { JsonValue } from '../../database/types.generated.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { branchOf } from '../classes/classes.service.js';
import {
  journalRows,
  plannedJournal,
  staffNames,
  type JournalRow,
} from '../journal/journal-grid.query.js';
import { removePlanWork } from '../journal/plan-work-remove.js';
import { deliveryMarksOf } from '../journal/journal-works.query.js';
import { takeOverUnplanned } from '../journal/works-takeover.js';
import { lockOpenQuarter } from '../setup/closed-quarters.js';
import { notFound, refusingConstraints } from '../setup/setup-refusals.js';
import { ownerFactsOf, ownerOn, ownersBetween } from '../timetable/journal-owners.js';
import { substitutionsInForce } from '../timetable/substitutions-read.js';
import {
  clockOf,
  datedQuarters,
  lockJournals,
  movePlaces,
  planIdOf,
  planItems,
  trayItems,
  planJournalIds,
  planRows,
  preparedRequestOf,
  quarterOfToday,
  planDateOf,
  planDatesOf,
  worksOf,
  type PlanQuarter,
  type PlanRowLesson,
} from './plan-read.js';
import { codeToWrite, newCode, shownCode } from './plan-codes.js';
import {
  ownerIdOn,
  vacancyOn,
  planReachOf,
  quarterOwnersOf,
  planReaderOf,
  seesRequests,
  type PlanReach,
  type PlanReader,
} from './plan-scope.js';
import { minimumMarkOf, minimumsOf, plannedWorkCounts } from './plan-minimums.js';
import {
  gateDetail,
  openPeriodsOf,
  ownerPeriodsOf,
  passGate,
  storedWindowOf,
  storedWindowsOf,
  type GatePass,
  type GateTarget,
} from './plan-gate.js';
import { planRequestsOf } from './plan-request-read.js';
import { carryClosedFrom, dropReachOf, ensurePlan, outcomesOf } from './plan-outcomes.js';
import { unitKeysOf } from './plan-separate.js';
import {
  periodCovers,
  planFlagOf,
  windowStateOf,
  type GateOp,
  type GateRow,
} from './plan-window.js';
import { placeNew } from './plan-share.js';
import { planMasterMark } from './plan-masters-read.js';

/**
 * Lesson plans and their items (task 7.1a, pull request #212; `09`, What a
 * plan contains; `edge/lesson-plans`). One plan per journal and quarter,
 * made on its first write (decision 5 of the plan as left out: 7.2 makes one
 * for every journal); its rows are the quarter's lessons not cancelled and
 * item p fills row p (`plan-read.ts`). Only the owner writes; every write is
 * refused in a closed year and audited with the old and new values of what
 * it changed, which is the plan's history.
 */

/** The audit field of a write let through by requests (task 7.2). */
export const gateAudit = (pass: GatePass): { details?: JsonValue } => {
  const detail = gateDetail(pass);
  return detail === null ? {} : { details: detail };
};

const scopeRefusal = () => new ApiException('plan_scope', 403);

/**
 * Takes the quarter `for key share` with no refusal (task 9.2b; `.claude/rules/database.md`):
 * a decider takes it before the first row lock and is refused `plan_quarter_closed` only after
 * the routing (`lockOpenQuarter` again), so the close, which locks the quarter `for update`
 * before the waiting requests, never waits on a decider that waits on it.
 */
export async function holdQuarter(transaction: Transaction, quarterId: string): Promise<void> {
  await transaction
    .selectFrom('quarters')
    .select('id')
    .where('id', '=', quarterId)
    .forKeyShare()
    .execute();
}

/**
 * The refusal the database answers for a plan write (`api.md`: with a route
 * test): two saves that each add works can pass 10 together. The row and the
 * attendance-only refusals are decided before the write, under the journal's
 * lock; their triggers and index guard the database.
 */
const PLAN_REFUSALS = { lesson_plan_works_limit: 'plan_works_full' } as const;

const unitOf = (journal: JournalRow) => ({
  kind: journal.classId === null ? ('group' as const) : ('class' as const),
  id: journal.classId ?? journal.groupId ?? '',
  name: journal.unitName,
});

const subjectOf = (journal: JournalRow) => ({
  id: journal.subjectId,
  names: journal.subject.names,
  colour: journal.subject.colour,
});

/** A journal and quarter as a request reads them. */
export interface Scene {
  readonly branchId: string;
  readonly journal: JournalRow;
  readonly closed: boolean;
  /**
   * Task 7.1b, decision 9: the journal has a run day on or after today; a
   * plan whose journal has none (a subject removed from the class) is closed
   * with the journal (`09`).
   */
  readonly open: boolean;
  readonly quarters: readonly PlanQuarter[];
  readonly quarter: PlanQuarter;
  readonly timeZone: string;
  readonly now: Date;
  readonly ownerId: string | null;
  readonly reach: PlanReach;
  /** The reader as the scope reads it (task 7.1c: the other journals of a shared plan). */
  readonly reader: PlanReader;
}

type Kind = 'classwork' | 'homework';

const KINDS: readonly { kind: Kind; list: 'classworks' | 'homeworks' }[] = [
  { kind: 'classwork', list: 'classworks' },
  { kind: 'homework', list: 'homeworks' },
];

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

const sameWork = (a: { title: string; description: string }, b: PlanWorkInput | PlanWork) =>
  a.title === b.title && a.description === b.description;

/**
 * Task 11.27: a work's code as sent against the code it was read as (`plan-codes.ts`): the
 * work changes when the code sent is not the base's (a base without one reads as the code shown).
 */
const codeChanged = (
  was: { code?: string | null | undefined },
  sent: { code?: string | null | undefined },
): boolean => sent.code !== undefined && sent.code !== (was.code ?? null);

/** A work as an audit entry keeps it (review correction 4: a removed work's id, kind, position and texts). */
const workEntry = (work: PlanWork, kind: Kind, position: number) => ({
  id: work.id,
  kind,
  position,
  title: work.title,
  // Task 11.27: the code shown (`09`, Codes: "the same rules and history").
  code: work.code,
  description: work.description,
});

@Injectable()
export class PlansService {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
  ) {}

  /** The plans the reader may read in a year, with the state of each quarter. */
  list(access: Access, query: PlanListQuery): Promise<PlanList> {
    return this.transactions.run(access.branchIds, (transaction) =>
      this.listIn(transaction, access, query),
    );
  }

  /**
   * The plans list read in a transaction of the caller (task 8.8: the
   * completeness report reads it with its owners and minimums in one moment).
   */
  async listIn(transaction: Transaction, access: Access, query: PlanListQuery): Promise<PlanList> {
    const branchId = branchOf(access);
    const { today } = await clockOf(transaction, branchId);
    const years = (
      await transaction
        .selectFrom('academic_years')
        .select([
          'id',
          sql<string>`start_date::text`.as('start_date'),
          sql<string>`end_date::text`.as('end_date'),
          'status',
        ])
        .where('branch_id', '=', branchId)
        .orderBy('start_date', 'desc')
        .execute()
    ).map((row) => ({
      id: row.id,
      startDate: row.start_date,
      endDate: row.end_date,
      closed: row.status === 'closed',
    }));
    let yearId: string | null;
    if (query.yearId !== undefined) {
      if (!years.some((year) => year.id === query.yearId)) throw notFound();
      yearId = query.yearId;
    } else {
      yearId =
        years.find((year) => year.startDate <= today && today <= year.endDate)?.id ??
        years[0]?.id ??
        null;
    }
    if (yearId === null) return planListSchema.parse({ years, yearId, quarters: [], plans: [] });
    // Task 5.19: each quarter with the date its plans' owners are read on.
    const quarters = await planDatesOf(
      transaction,
      branchId,
      await datedQuarters(transaction, yearId),
      today,
    );
    const journals = (await journalRows(transaction, branchId, { yearId })).filter((journal) =>
      plannedJournal(journal),
    );
    const reader = await planReaderOf(transaction, access);
    const facts = await ownerFactsOf(
      transaction,
      branchId,
      journals.map((journal) => ({
        id: journal.id,
        academic_year_id: journal.academicYearId,
        class_id: journal.classId,
        group_id: journal.groupId,
        subject_id: journal.subjectId,
      })),
    );
    // The owner, 5 December 2026: decided per journal and quarter, so a quarter the reader may
    // not read (another teacher's on every day of it) answers no state of its plan.
    const readQuarters = new Set<string>();
    const readable = journals.filter((journal) =>
      (quarters.length === 0 ? [null] : quarters)
        .map((quarter) => {
          const owner =
            quarter === null
              ? null
              : ownerOn(
                  facts.runs.get(journal.id) ?? [],
                  facts.periods.get(journal.id) ?? [],
                  facts.out,
                  quarter.planDate,
                );
          const ownerId = owner === null || owner.kind === 'none' ? null : owner.staffId;
          // The owner, 5 December 2026: a teacher reads the plans of own lessons in the quarter.
          const quarterOwners =
            quarter === null
              ? []
              : ownersBetween(
                  facts.runs.get(journal.id) ?? [],
                  facts.periods.get(journal.id) ?? [],
                  facts.out,
                  quarter.startDate,
                  quarter.endDate,
                );
          const read = planReachOf(reader, journal, ownerId, quarterOwners).read;
          if (read && quarter !== null) readQuarters.add(`${journal.id}|${quarter.id}`);
          return read;
        })
        .some(Boolean),
    );
    const counts = await this.rowCounts(transaction, readable, quarters);
    const filled = await this.filledCounts(transaction, readable, quarters, counts);
    // Task 7.2: the flag of each plan (overdue, window not opened, vacancy).
    const { now, timeZone } = await clockOf(transaction, branchId);
    const links =
      readable.length === 0
        ? []
        : await transaction
            .selectFrom('lesson_plan_journals')
            .select(['plan_id', 'journal_id', 'quarter_id'])
            .where(
              'journal_id',
              'in',
              readable.map((journal) => journal.id),
            )
            .execute();
    const planOf = new Map(
      links.map((link) => [`${link.journal_id}|${link.quarter_id}`, link.plan_id]),
    );
    const ownerPeriods = await ownerPeriodsOf(
      transaction,
      links.map((link) => link.plan_id),
      now,
    );
    const ownerOfQuarter = (journalId: string, quarter: (typeof quarters)[number]) => {
      const owner = ownerOn(
        facts.runs.get(journalId) ?? [],
        facts.periods.get(journalId) ?? [],
        facts.out,
        quarter.planDate,
      );
      return { owner, ownerId: owner === null || owner.kind === 'none' ? null : owner.staffId };
    };
    // Task 10.1b: every window and extension read at once, not three queries per plan.
    const windows = await storedWindowsOf(
      transaction,
      quarters,
      readable.flatMap((journal) =>
        quarters.map((quarter) => ownerOfQuarter(journal.id, quarter).ownerId),
      ),
      timeZone,
    );
    const stateOf = (quarter: PlanQuarter, ownerId: string | null) =>
      windowStateOf(windows.get(`${quarter.id}|${ownerId ?? ''}`) ?? null, now).state;
    const flags = new Map<string, PlanFlag | null>();
    // Task 8.8: whether the owner's window has ended, for the minimum's warning.
    const ended = new Set<string>();
    for (const journal of readable) {
      for (const quarter of quarters) {
        const key = `${journal.id}|${quarter.id}`;
        const { owner, ownerId } = ownerOfQuarter(journal.id, quarter);
        const rows = counts.get(key) ?? 0;
        const windowState = stateOf(quarter, ownerId);
        if (windowState === 'ended') ended.add(key);
        flags.set(
          key,
          planFlagOf({
            rows,
            complete: (filled.get(key)?.topics ?? 0) >= rows,
            vacancy: owner?.kind === 'none',
            window: windowState,
            ownerPeriod: ownerPeriods.has(`${planOf.get(key) ?? ''}|${journal.id}`),
          }),
        );
      }
    }
    // Task 7.3: "master updated" (decision 12), worked out only for a plan whose master moved on.
    const updated = new Set<string>();
    const linked =
      links.length === 0
        ? []
        : await transaction
            .selectFrom('lesson_plans')
            .innerJoin('lesson_plan_masters', 'lesson_plan_masters.id', 'lesson_plans.master_id')
            .select(['lesson_plans.id'])
            .where(
              'lesson_plans.id',
              'in',
              links.map((link) => link.plan_id),
            )
            .whereRef('lesson_plan_masters.revision', '>', 'lesson_plans.master_revision')
            .execute();
    const moved = new Set(linked.map((row) => row.id));
    for (const link of links) {
      if (!moved.has(link.plan_id)) continue;
      const quarter = quarters.find((one) => one.id === link.quarter_id);
      if (quarter === undefined) continue;
      const mark = await planMasterMark(
        transaction,
        { branchId, quarter, timeZone, now },
        link.plan_id,
      );
      if (mark?.updated === true) updated.add(`${link.journal_id}|${link.quarter_id}`);
    }
    const minimums = await minimumsOf(
      transaction,
      readable.map((journal) => journal.subjectId),
    );
    const workCounts = await plannedWorkCounts(
      transaction,
      links.map((link) => ({
        planId: link.plan_id,
        journalId: link.journal_id,
        quarterId: link.quarter_id,
      })),
      counts,
    );
    const sorted = [...readable].sort(
      (a, b) =>
        Number(a.classId === null) - Number(b.classId === null) ||
        (a.grades[0] ?? 0) - (b.grades[0] ?? 0) ||
        a.unitName.localeCompare(b.unitName, 'en') ||
        a.subject.names.en.localeCompare(b.subject.names.en, 'en'),
    );
    return planListSchema.parse({
      years,
      yearId,
      quarters,
      plans: sorted.map((journal) => ({
        journalId: journal.id,
        unit: unitOf(journal),
        subject: subjectOf(journal),
        quarters: quarters.map((quarter) => {
          const key = `${journal.id}|${quarter.id}`;
          if (!readQuarters.has(key)) return null;
          const rows = counts.get(key) ?? 0;
          const found = filled.get(key);
          const topics = found?.topics ?? 0;
          const state: PlanState =
            rows === 0
              ? 'no_lessons'
              : found === undefined || found.items === 0
                ? 'not_started'
                : topics >= rows
                  ? 'complete'
                  : 'incomplete';
          return {
            quarterId: quarter.id,
            state,
            rows,
            empty: Math.max(rows - topics, 0),
            flag: flags.get(key) ?? null,
            masterUpdated: updated.has(key),
            belowMinimum: minimumMarkOf(
              minimums.get(journal.subjectId),
              workCounts.get(key),
              ended.has(key),
            ),
          };
        }),
      })),
    });
  }

  /**
   * Task 9.2c (`09`, The plan window: "three days before it ends, and on the last day if the
   * plan is incomplete"; plan decision 17): every planned journal of the branch with lessons in
   * the quarter, its owner on the reference date, whether its plan is complete and the end of the
   * window in force for that owner (an extension included). For the daily reminders, which run
   * for no person: no reader's scope.
   */
  async remindersIn(
    transaction: Transaction,
    branchId: string,
    yearId: string,
    quarter: PlanQuarter,
  ): Promise<
    { journal: JournalRow; ownerId: string | null; complete: boolean; endsAt: Date | null }[]
  > {
    const { today, timeZone, now } = await clockOf(transaction, branchId);
    const journals = (await journalRows(transaction, branchId, { yearId })).filter((journal) =>
      plannedJournal(journal),
    );
    const facts = await ownerFactsOf(
      transaction,
      branchId,
      journals.map((journal) => ({
        id: journal.id,
        academic_year_id: journal.academicYearId,
        class_id: journal.classId,
        group_id: journal.groupId,
        subject_id: journal.subjectId,
      })),
    );
    const counts = await this.rowCounts(transaction, journals, [quarter]);
    const filled = await this.filledCounts(transaction, journals, [quarter], counts);
    const planDate = await planDateOf(transaction, branchId, quarter, today);
    const found = [];
    for (const journal of journals) {
      const key = `${journal.id}|${quarter.id}`;
      const rows = counts.get(key) ?? 0;
      if (rows === 0) continue;
      const owner = ownerOn(
        facts.runs.get(journal.id) ?? [],
        facts.periods.get(journal.id) ?? [],
        facts.out,
        planDate,
      );
      const ownerId = owner === null || owner.kind === 'none' ? null : owner.staffId;
      const window = await storedWindowOf(transaction, quarter, ownerId, timeZone);
      found.push({
        journal,
        ownerId,
        complete: (filled.get(key)?.topics ?? 0) >= rows,
        endsAt: windowStateOf(window, now).endsAt,
      });
    }
    return found;
  }

  /** The number of rows (lessons not cancelled) of each journal in each quarter. */
  private async rowCounts(
    transaction: Transaction,
    journals: readonly JournalRow[],
    quarters: readonly PlanQuarter[],
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    const first = quarters[0];
    const last = quarters.at(-1);
    if (journals.length === 0 || first === undefined || last === undefined) return counts;
    // Counted per quarter by the database (task 10.1c: per date, a year at three times the size
    // was 78,000 rows read and summed here, 84 ms of the closing checklist). A lesson counts in
    // the first quarter that holds its date, as before; the quarters of a year do not overlap.
    const rows = (
      await sql<{
        class_id: string | null;
        group_id: string | null;
        subject_id: string;
        quarter_id: string;
        count: number;
      }>`
        select l.class_id, l.group_id, l.subject_id, q.id as quarter_id, count(*)::int as count
        from lessons l
        join lateral (
          select q.id
          from unnest(
            ${quarters.map((one) => one.id)}::uuid[],
            ${quarters.map((one) => one.startDate)}::date[],
            ${quarters.map((one) => one.endDate)}::date[]
          ) with ordinality as q (id, start_date, end_date, position)
          where q.start_date <= l.lesson_date and l.lesson_date <= q.end_date
          order by q.position
          limit 1
        ) q on true
        where l.cancel_cause is null
          and l.lesson_date >= ${first.startDate}::date
          and l.lesson_date <= ${last.endDate}::date
          and l.subject_id = any (${[...new Set(journals.map((journal) => journal.subjectId))]}::uuid[])
        group by l.class_id, l.group_id, l.subject_id, q.id
      `.execute(transaction)
    ).rows;
    const byUnit = new Map(
      journals.map((journal) => [
        `${journal.classId ?? ''}|${journal.groupId ?? ''}|${journal.subjectId}`,
        journal.id,
      ]),
    );
    for (const row of rows) {
      const journalId = byUnit.get(`${row.class_id ?? ''}|${row.group_id ?? ''}|${row.subject_id}`);
      if (journalId === undefined) continue;
      const key = `${journalId}|${row.quarter_id}`;
      counts.set(key, (counts.get(key) ?? 0) + row.count);
    }
    return counts;
  }

  /** The items of each journal's plan in each quarter, and how many fill a row. */
  private async filledCounts(
    transaction: Transaction,
    journals: readonly JournalRow[],
    quarters: readonly PlanQuarter[],
    rows: ReadonlyMap<string, number>,
  ): Promise<Map<string, { items: number; topics: number }>> {
    const found = new Map<string, { items: number; topics: number }>();
    if (journals.length === 0 || quarters.length === 0) return found;
    // Task 7.1c: the places of the journal (a cleared item has none).
    const items = await transaction
      .selectFrom('lesson_plan_journals')
      .innerJoin('lesson_plan_places', (join) =>
        join
          .onRef('lesson_plan_places.plan_id', '=', 'lesson_plan_journals.plan_id')
          .onRef('lesson_plan_places.journal_id', '=', 'lesson_plan_journals.journal_id'),
      )
      .innerJoin('lesson_plan_items', 'lesson_plan_items.id', 'lesson_plan_places.item_id')
      .select([
        'lesson_plan_journals.journal_id',
        'lesson_plan_journals.quarter_id',
        'lesson_plan_places.position',
        'lesson_plan_items.topic',
      ])
      .where(
        'lesson_plan_journals.journal_id',
        'in',
        journals.map((journal) => journal.id),
      )
      .execute();
    for (const item of items) {
      const key = `${item.journal_id}|${item.quarter_id}`;
      const counted = found.get(key) ?? { items: 0, topics: 0 };
      counted.items += 1;
      // A row filled by an item with a topic. Task 10.8 (review correction 1): an item the
      // journal's add made has no topic until the owner writes it, and leaves its row empty.
      if (item.position <= (rows.get(key) ?? 0) && item.topic.trim() !== '') counted.topics += 1;
      found.set(key, counted);
    }
    return found;
  }

  /** The plan of a journal in a quarter. */
  plan(access: Access, journalId: string, query: PlanQuery): Promise<Plan> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.sceneOf(transaction, access, branchId, journalId, query.quarterId);
      if (!scene.reach.read) throw scopeRefusal();
      if (!plannedJournal(scene.journal)) {
        throw new ApiException('plan_attendance_only', 409);
      }
      return this.answer(transaction, scene);
    });
  }

  async answer(transaction: Transaction, scene: Scene): Promise<Plan> {
    const rows = await planRows(
      transaction,
      scene.branchId,
      scene.journal,
      scene.quarter,
      scene.timeZone,
      scene.now,
    );
    const planId = await planIdOf(transaction, scene.journal.id, scene.quarter.id);
    const items = planId === null ? [] : await planItems(transaction, planId, scene.journal.id);
    const byPosition = new Map(items.map((item) => [item.position, item]));
    const names = await staffNames(transaction, scene.ownerId === null ? [] : [scene.ownerId]);
    // Task 7.2: the window for the owner, what the reader may write on each row now, the flag.
    const window = await storedWindowOf(transaction, scene.quarter, scene.ownerId, scene.timeZone);
    const { state, endsAt } = windowStateOf(window, scene.now);
    const writes = scene.reach.edit && !scene.closed && scene.open;
    const periods =
      writes && state !== 'open' && planId !== null
        ? await openPeriodsOf(transaction, planId, scene.journal.id, scene.now)
        : [];
    const openOf = (row: PlanRowLesson): 'none' | 'text' | 'all' => {
      if (!writes) return 'none';
      if (state === 'open') return 'all';
      const gateRow = { lessonId: row.lessonId, date: row.date, started: row.started };
      if (periods.some((period) => periodCovers(period, gateRow, 'move'))) return 'all';
      if (periods.some((period) => periodCovers(period, gateRow, 'wording'))) return 'text';
      return 'none';
    };
    const complete = rows.every((row) => byPosition.has(row.number));
    const ownerPeriods =
      planId === null ? new Set<string>() : await ownerPeriodsOf(transaction, [planId], scene.now);
    const flag = planFlagOf({
      rows: rows.length,
      complete,
      vacancy: await vacancyOn(
        transaction,
        scene.branchId,
        scene.journal,
        await planDateOf(
          transaction,
          scene.branchId,
          scene.quarter,
          schoolDateOf(scene.now, scene.timeZone),
        ),
      ),
      window: state,
      ownerPeriod: ownerPeriods.has(`${planId ?? ''}|${scene.journal.id}`),
    });
    // Task 8.8: the marks of the journal on the held rows, and the minimum's warning.
    const marks = await deliveryMarksOf(
      transaction,
      rows.map((row) => row.lessonId),
    );
    const minimum = (await minimumsOf(transaction, [scene.journal.subjectId])).get(
      scene.journal.subjectId,
    );
    const workCount =
      planId === null
        ? undefined
        : (
            await plannedWorkCounts(
              transaction,
              [{ planId, journalId: scene.journal.id, quarterId: scene.quarter.id }],
              new Map([[`${scene.journal.id}|${scene.quarter.id}`, rows.length]]),
            )
          ).get(`${scene.journal.id}|${scene.quarter.id}`);
    const prepared =
      planId === null ? null : await preparedRequestOf(transaction, planId, scene.journal.id);
    let request: Plan['request'] = prepared;
    if (request === null && state === 'ended' && !complete && planId !== null) {
      // Review decision 14: the request of the window's end, worked out on read
      // while the plan has no prepared or waiting request and no open period.
      const waiting = await transaction
        .selectFrom('lesson_plan_requests')
        .select('id')
        .where('plan_id', '=', planId)
        .where('journal_id', '=', scene.journal.id)
        .where((builder) =>
          builder.or([
            builder('status', 'in', ['prepared', 'sent']),
            builder.and([
              builder('status', '=', 'approved'),
              builder('finished_at', 'is', null),
              builder('open_until', '>=', scene.now),
            ]),
          ]),
        )
        .executeTakeFirst();
      if (waiting === undefined) {
        const empty = rows.filter((row) => !byPosition.has(row.number));
        request = {
          id: null,
          fromDate: empty.find((row) => !row.started)?.date ?? null,
          lessons: empty
            .filter((row) => row.started)
            .map((row) => ({ lessonId: row.lessonId, date: row.date })),
          causes: [
            {
              kind: 'window_end',
              onDate:
                (empty.find((row) => !row.started) ?? empty[0])?.date ?? scene.quarter.endDate,
              items: 0,
            },
          ],
        };
      }
    }
    // Task 9.2d: the tray, the outcomes, who may drop and whether a carry is possible.
    const carriedIn = await trayItems(transaction, scene.journal.id, scene.quarter.id);
    const outcomes = await outcomesOf(transaction, scene.journal.id, scene.quarter.id);
    const carryClosed = await carryClosedFrom(transaction, scene.quarter.id);
    const canDrop =
      !scene.closed &&
      scene.open &&
      (
        await dropReachOf(
          transaction,
          scene.reader.access,
          scene.branchId,
          scene.journal,
          scene.ownerId,
          scene.now,
        )
      ).reach === 'decide';
    return planSchema.parse({
      journalId: scene.journal.id,
      unit: unitOf(scene.journal),
      subject: subjectOf(scene.journal),
      codesOn: scene.journal.subject.codesOn,
      quarters: scene.quarters,
      quarterId: scene.quarter.id,
      owner: scene.ownerId === null ? null : (names.get(scene.ownerId) ?? null),
      ownerStaffId: scene.ownerId,
      canEdit: scene.reach.edit && !scene.closed && scene.open,
      closed: scene.closed || !scene.open,
      rows: rows.map((row) => ({
        ...row,
        open: openOf(row),
        item: byPosition.get(row.number) ?? null,
        notDelivered: marks.notDelivered.has(row.lessonId),
        notGiven: (byPosition.get(row.number)?.homeworks ?? [])
          .filter((work) => marks.notGiven.has(`${row.lessonId}/${work.id}`))
          .map((work) => work.id),
      })),
      notCovered: items.filter((item) => item.position > rows.length),
      carriedIn,
      outcomes,
      canDrop,
      carryClosed,
      request,
      window: {
        state,
        startDate: window?.off === true ? null : (window?.startDate ?? null),
        endDate: endsAt === null ? null : schoolDateOf(endsAt, scene.timeZone),
        off: window?.off === true,
      },
      flag,
      belowMinimum: minimumMarkOf(minimum, workCount, state === 'ended'),
      requests:
        planId === null || !seesRequests(scene.reader, scene.journal, scene.ownerId)
          ? []
          : await planRequestsOf(transaction, scene, planId, false),
      sharedWith: planId === null ? [] : await this.sharedWith(transaction, scene, planId),
      shareCandidates:
        scene.reach.edit && !scene.closed && scene.open
          ? await this.shareCandidates(transaction, scene, planId)
          : [],
      // Task 7.3: the master the plan was copied from, and "master updated" (decision 12).
      master: await planMasterMark(transaction, scene, planId),
    });
  }

  /**
   * Task 7.1c: the other journals of a shared plan and where each stands
   * (`09`: "The plan screen shows where each class is").
   */
  private async sharedWith(
    transaction: Transaction,
    scene: Scene,
    planId: string,
  ): Promise<Plan['sharedWith']> {
    const found: Plan['sharedWith'] = [];
    for (const journalId of await planJournalIds(transaction, planId)) {
      if (journalId === scene.journal.id) continue;
      const [journal] = await journalRows(transaction, scene.branchId, { journalId });
      if (journal === undefined) continue;
      // Each journal told only to a reader of it (permission review, should-fix 4).
      const ownerId = await ownerIdOn(
        transaction,
        scene.branchId,
        journal,
        await planDateOf(
          transaction,
          scene.branchId,
          scene.quarter,
          schoolDateOf(scene.now, scene.timeZone),
        ),
      );
      const quarterOwners = await quarterOwnersOf(
        transaction,
        scene.branchId,
        journal,
        scene.quarter,
      );
      if (!planReachOf(scene.reader, journal, ownerId, quarterOwners).read) continue;
      const rows = await planRows(
        transaction,
        scene.branchId,
        journal,
        scene.quarter,
        scene.timeZone,
        scene.now,
      );
      const items = await planItems(transaction, planId, journalId);
      const next = rows.find((row) => !row.started);
      found.push({
        journalId,
        unit: unitOf(journal),
        next:
          next === undefined
            ? null
            : {
                number: next.number,
                date: next.date,
                // Task 10.8 (review correction 1): an item with no topic yet shows none.
                topic: items.find((item) => item.position === next.number)?.topic.trim() || null,
                topicCode: items.find((item) => item.position === next.number)?.topicCode ?? null,
              },
        notCovered:
          items.filter((item) => item.position > rows.length).length +
          (await trayItems(transaction, journalId, scene.quarter.id)).length,
      });
    }
    return found.sort((a, b) => a.unit.name.localeCompare(b.unit.name, 'en'));
  }

  /**
   * Task 7.1c: the reader's own journals that may join the plan (decision 3):
   * the same year, subject, kind, grades and language, owned by the plan's
   * owner on the reference date, not in the plan, with a plan of the quarter
   * holding no item (decision 4).
   */
  private async shareCandidates(
    transaction: Transaction,
    scene: Scene,
    planId: string | null,
  ): Promise<Plan['shareCandidates']> {
    const inPlan = new Set(
      planId === null ? [scene.journal.id] : await planJournalIds(transaction, planId),
    );
    const year = await journalRows(transaction, scene.branchId, {
      yearId: scene.journal.academicYearId,
    });
    const keys = await unitKeysOf(transaction, year);
    const own = keys.get(scene.journal.id);
    const alike = year.filter(
      (journal) =>
        !inPlan.has(journal.id) &&
        journal.subjectId === scene.journal.subjectId &&
        keys.get(journal.id) === own,
    );
    const { today } = await clockOf(transaction, scene.branchId);
    const found: Plan['shareCandidates'] = [];
    for (const journal of alike) {
      const owner = await ownerIdOn(
        transaction,
        scene.branchId,
        journal,
        await planDateOf(transaction, scene.branchId, scene.quarter, today),
      );
      if (owner === null || owner !== scene.ownerId) continue;
      const theirs = await planIdOf(transaction, journal.id, scene.quarter.id);
      if (theirs !== null && (await this.hasItems(transaction, theirs))) continue;
      found.push({ journalId: journal.id, unit: unitOf(journal) });
    }
    return found.sort((a, b) => a.unit.name.localeCompare(b.unit.name, 'en'));
  }

  /**
   * The plan of the scene's journal and quarter, made on the first write
   * under the journal's lock (review must-fix 3 of #212), with its link, the
   * mark that lays it before the commit (task 7.1b) and its audit entry.
   */
  async planFor(
    transaction: Transaction,
    access: Access,
    scene: Scene & { readonly assignmentId: string },
    requestId: string | undefined,
  ): Promise<string> {
    return ensurePlan(
      transaction,
      this.audit,
      {
        branchId: scene.branchId,
        accountId: access.accountId,
        assignmentId: scene.assignmentId,
        ...(requestId === undefined ? {} : { requestId }),
      },
      scene.journal,
      scene.quarter.id,
    );
  }

  /** The plan holds an item not cleared. */
  async hasItems(transaction: Transaction, planId: string): Promise<boolean> {
    const found = await transaction
      .selectFrom('lesson_plan_items')
      .select('id')
      .where('plan_id', '=', planId)
      .where('cleared_at', 'is', null)
      .executeTakeFirst();
    return found !== undefined;
  }

  /**
   * The item of one lesson (task 7.1b, decision 11): for a reader of its plan,
   * or for the substitute of that lesson while the substitution is in force
   * (`09`: "The substitute sees the item of that lesson and cannot edit it";
   * `edge/lesson-plans`: "a substitute, for that lesson's item").
   */
  lessonItem(access: Access, lessonId: string): Promise<PlanLessonItem> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const lesson = await transaction
        .selectFrom('lessons')
        .select([
          'id',
          'class_id',
          'group_id',
          'subject_id',
          'teacher_id',
          sql<string>`lesson_date::text`.as('lesson_date'),
        ])
        .where('id', '=', lessonId)
        .where('branch_id', '=', branchId)
        .executeTakeFirst();
      if (lesson === undefined) throw notFound();
      const found = await transaction
        .selectFrom('journals')
        .innerJoin('academic_years', 'academic_years.id', 'journals.academic_year_id')
        .innerJoin('quarters', 'quarters.academic_year_id', 'academic_years.id')
        .select(['journals.id as journal_id', 'quarters.id as quarter_id'])
        .where('journals.branch_id', '=', branchId)
        .where('journals.subject_id', '=', lesson.subject_id)
        .where((builder) =>
          lesson.class_id === null
            ? builder('journals.group_id', '=', lesson.group_id)
            : builder('journals.class_id', '=', lesson.class_id),
        )
        .where('quarters.start_date', '<=', lesson.lesson_date)
        .where('quarters.end_date', '>=', lesson.lesson_date)
        .executeTakeFirst();
      // No journal or quarter holds the lesson: no plan to read (404, before any scope:
      // a state is told only to a reader, permission review should-fix 3).
      if (found === undefined) throw notFound();
      const scene = await this.sceneOf(
        transaction,
        access,
        branchId,
        found.journal_id,
        found.quarter_id,
      );
      if (!scene.reach.read) {
        // The substitute of this lesson only: its teacher while a substitution is in force.
        const reader = await planReaderOf(transaction, access);
        const substitutes =
          reader.staffId !== null && lesson.teacher_id === reader.staffId
            ? await substitutionsInForce(transaction, [
                { id: lesson.id, teacherId: lesson.teacher_id },
              ])
            : new Map();
        if (!substitutes.has(lesson.id)) throw scopeRefusal();
      }
      if (!plannedJournal(scene.journal)) {
        throw new ApiException('plan_attendance_only', 409);
      }
      const rows = await planRows(
        transaction,
        branchId,
        scene.journal,
        scene.quarter,
        scene.timeZone,
        scene.now,
      );
      const row = rows.find((one) => one.lessonId === lesson.id);
      const planId = await planIdOf(transaction, scene.journal.id, scene.quarter.id);
      const items =
        planId === null || row === undefined
          ? []
          : await planItems(transaction, planId, scene.journal.id);
      return planLessonItemSchema.parse({
        lessonId: lesson.id,
        journalId: scene.journal.id,
        date: lesson.lesson_date,
        number: row?.number ?? null,
        subject: subjectOf(scene.journal),
        codesOn: scene.journal.subject.codesOn,
        unit: unitOf(scene.journal),
        item: items.find((item) => item.position === row?.number) ?? null,
      });
    });
  }

  /** Reads the journal, its year, the quarter and what the request may do. */
  async sceneOf(
    transaction: Transaction,
    access: Access,
    branchId: string,
    journalId: string,
    quarterId: string | undefined,
  ): Promise<Scene> {
    const [journal] = await journalRows(transaction, branchId, { journalId });
    if (journal === undefined) throw notFound();
    const year = await transaction
      .selectFrom('academic_years')
      .select('status')
      .where('id', '=', journal.academicYearId)
      .executeTakeFirstOrThrow();
    const { timeZone, today, now } = await clockOf(transaction, branchId);
    const quarters = await datedQuarters(transaction, journal.academicYearId);
    let quarter: PlanQuarter | undefined;
    if (quarterId !== undefined) {
      const known = await transaction
        .selectFrom('quarters')
        .select('id')
        .where('id', '=', quarterId)
        .where('academic_year_id', '=', journal.academicYearId)
        .executeTakeFirst();
      if (known === undefined) throw notFound();
      quarter = quarters.find((one) => one.id === quarterId);
    } else {
      quarter = quarterOfToday(quarters, today);
    }
    if (quarter === undefined) throw new ApiException('journal_no_quarter', 409);
    const ownerId = await ownerIdOn(
      transaction,
      branchId,
      journal,
      await planDateOf(transaction, branchId, quarter, today),
    );
    const reader: PlanReader = await planReaderOf(transaction, access);
    const open = await transaction
      .selectFrom('journals')
      .select('id')
      .where('id', '=', journal.id)
      // Decision 9: a run day from the later of today and the quarter's first day.
      .where(
        sql<boolean>`runs && datemultirange(daterange(greatest(${today}::date, ${quarter.startDate}::date), null))`,
      )
      .executeTakeFirst();
    return {
      branchId,
      journal,
      closed: year.status === 'closed',
      open: open !== undefined,
      quarters,
      quarter,
      timeZone,
      now,
      ownerId,
      reach: planReachOf(
        reader,
        journal,
        ownerId,
        await quarterOwnersOf(transaction, branchId, journal, quarter),
      ),
      reader,
    };
  }

  /**
   * The scene of a write: read and owned, the year and the quarter open. Task 9.2b (From 7.1a;
   * `edge/lesson-plans`, Plans and the journal: "Nothing is possible in a closed quarter"):
   * the quarter is taken `for key share` here, before the caller's first row lock, and a
   * closed one refuses `plan_quarter_closed`.
   */
  async writeSceneOf(
    transaction: Transaction,
    access: Access,
    branchId: string,
    journalId: string,
    quarterId: string,
  ): Promise<Scene & { readonly assignmentId: string }> {
    const scene = await this.sceneOf(transaction, access, branchId, journalId, quarterId);
    // A closed plan has no owner from its closing on: a reader of it is told
    // it is closed, anyone else is refused the scope.
    if (!scene.open && scene.reach.read && !scene.closed) {
      throw new ApiException('plan_closed', 409);
    }
    if (!scene.reach.edit || scene.reach.assignmentId === null) throw scopeRefusal();
    if (!plannedJournal(scene.journal)) {
      throw new ApiException('plan_attendance_only', 409);
    }
    if (scene.closed) throw new ApiException('plan_year_closed', 409);
    await lockOpenQuarter(transaction, scene.quarter.id, 'plan_quarter_closed');
    if (!scene.open) throw new ApiException('plan_closed', 409);
    return { ...scene, assignmentId: scene.reach.assignmentId };
  }

  /**
   * The item named by a path, not cleared, with the journals and quarter of
   * its plan (task 7.1c: several journals when the plan is shared).
   */
  async itemTarget(
    transaction: Transaction,
    itemId: string,
  ): Promise<{ planId: string; journalIds: readonly string[]; quarterId: string }> {
    const links = await transaction
      .selectFrom('lesson_plan_items')
      .innerJoin(
        'lesson_plan_journals',
        'lesson_plan_journals.plan_id',
        'lesson_plan_items.plan_id',
      )
      .select([
        'lesson_plan_items.plan_id',
        'lesson_plan_journals.journal_id',
        'lesson_plan_journals.quarter_id',
      ])
      .where('lesson_plan_items.id', '=', itemId)
      .where('lesson_plan_items.cleared_at', 'is', null)
      .orderBy('lesson_plan_journals.journal_id')
      .execute();
    const first = links[0];
    if (first === undefined) throw notFound();
    return {
      planId: first.plan_id,
      journalIds: links.map((link) => link.journal_id),
      quarterId: first.quarter_id,
    };
  }

  /** The place of an item in one journal of its plan. */
  private async placeOf(
    transaction: Transaction,
    itemId: string,
    journalId: string,
  ): Promise<{ position: number; moved_from: string | null }> {
    const place = await transaction
      .selectFrom('lesson_plan_places')
      .select(['position', sql<string | null>`moved_from::text`.as('moved_from')])
      .where('item_id', '=', itemId)
      .where('journal_id', '=', journalId)
      .executeTakeFirst();
    if (place === undefined) throw notFound();
    return place;
  }

  /**
   * The scene of a write to an item: the request may write its plan, and the
   * window or an open period lets the write through (task 7.2, `plan-gate.ts`).
   */
  async itemWriteScene(
    transaction: Transaction,
    access: Access,
    itemId: string,
    op: GateOp,
  ): Promise<
    Scene & {
      readonly assignmentId: string;
      readonly planId: string;
      readonly journalIds: readonly string[];
      /** The item's row in the scene's journal. */
      readonly position: number;
      readonly pass: GatePass;
      /** Task 7.2: the journals in which the item's row has started. */
      readonly startedIn: readonly string[];
    }
  > {
    const branchId = branchOf(access);
    const target = await this.itemTarget(transaction, itemId);
    // Decision 14: the writer owns every journal of a shared plan.
    const scenes = [];
    for (const journalId of target.journalIds) {
      scenes.push(
        await this.writeSceneOf(transaction, access, branchId, journalId, target.quarterId),
      );
    }
    const [scene] = scenes;
    if (scene === undefined) throw notFound();
    // The links read again after the lock (permission review, note 7): a
    // journal that joined meanwhile is owned too.
    const journalIds = await this.lockPlanOf(transaction, scene.journal.id, target.quarterId);
    for (const journalId of journalIds) {
      if (!target.journalIds.includes(journalId)) {
        await this.writeSceneOf(transaction, access, branchId, journalId, target.quarterId);
      }
    }
    const { position } = await this.placeOf(transaction, itemId, scene.journal.id);
    const targets: GateTarget[] = [];
    const startedIn: string[] = [];
    for (const journalId of journalIds) {
      const row = await this.gateRowOf(transaction, scene, journalId, itemId);
      if (row.started) startedIn.push(journalId);
      targets.push({ journalId, rows: [row], op });
    }
    const pass = await this.gate(transaction, scene, target.planId, targets);
    return { ...scene, planId: target.planId, journalIds, position, pass, startedIn };
  }

  /**
   * Task 7.2: `09`, "If the item of a lesson already held is changed, it
   * carries an \"edited after the lesson\" mark": a write let through by a
   * request (after the window) marks the item's place in each journal whose
   * row has started. A save, a file added or removed, and an item created on
   * a held row all change the item of that lesson (review of the code, round 1).
   */
  async markEditedAfterLesson(
    transaction: Transaction,
    pass: GatePass,
    itemId: string,
    startedIn: readonly string[],
  ): Promise<void> {
    if (pass.via !== 'request' || startedIn.length === 0) return;
    await transaction
      .updateTable('lesson_plan_places')
      .set({ edited_after_lesson: true })
      .where('item_id', '=', itemId)
      .where('journal_id', 'in', [...startedIn])
      .execute();
  }

  /**
   * Task 8.8 (decision 3, correction 2; `edge/lesson-plans`, Plans and the journal: "Adding a
   * work is allowed, and the approval also opens that journal column for the same days"): a
   * work added through an approved request to the item of a lesson already started opens its
   * journal column for that request's period, wherever the column is shown
   * (`lesson_plan_work_openings`, 0130). The period is the request's own, read on each write.
   */
  async openColumns(
    transaction: Transaction,
    branchId: string,
    pass: GatePass,
    planWorkIds: readonly string[],
    startedIn: readonly string[],
  ): Promise<void> {
    if (pass.via !== 'request' || startedIn.length === 0 || planWorkIds.length === 0) return;
    const rows = pass.periods.flatMap((period) =>
      planWorkIds.map((planWorkId) => ({
        branch_id: branchId,
        plan_work_id: planWorkId,
        request_id: period.requestId,
      })),
    );
    if (rows.length === 0) return;
    await transaction
      .insertInto('lesson_plan_work_openings')
      .values(rows)
      .onConflict((conflict) => conflict.doNothing())
      .execute();
  }

  /**
   * Task 8.1 (review correction 1): the works added by hand at the started
   * lessons of the item's rows are taken over by its works, in order
   * (`takeOverUnplanned`).
   */
  async takeOverWorks(
    transaction: Transaction,
    scene: Scene & { readonly assignmentId: string },
    access: Access,
    itemId: string,
    startedIn: readonly string[],
    requestId: string | undefined,
  ): Promise<void> {
    const lessonIds: string[] = [];
    for (const journalId of startedIn) {
      const row = await this.gateRowOf(transaction, scene, journalId, itemId);
      if (row.started && row.lessonId !== null) lessonIds.push(row.lessonId);
    }
    await takeOverUnplanned(
      transaction,
      this.audit,
      {
        branchId: scene.branchId,
        accountId: access.accountId,
        assignmentId: scene.assignmentId,
        ...(requestId === undefined ? {} : { requestId }),
      },
      itemId,
      lessonIds,
    );
  }

  /** The row of an item in one journal, as the gate reads it; an item past the last row has none. */
  private async gateRowOf(
    transaction: Transaction,
    scene: Scene,
    journalId: string,
    itemId: string,
  ): Promise<GateRow> {
    const rows = await this.rowsOfJournal(transaction, scene, journalId);
    const { position } = await this.placeOf(transaction, itemId, journalId);
    const row = rows[position - 1];
    return row === undefined
      ? { lessonId: null, date: null, started: false }
      : { lessonId: row.lessonId, date: row.date, started: row.started };
  }

  /** The rows of a journal of the scene's plan in the scene's quarter. */
  async rowsOfJournal(
    transaction: Transaction,
    scene: Scene,
    journalId: string,
  ): Promise<PlanRowLesson[]> {
    const journal =
      journalId === scene.journal.id
        ? scene.journal
        : (await journalRows(transaction, scene.branchId, { journalId }))[0];
    if (journal === undefined) throw notFound();
    return planRows(transaction, scene.branchId, journal, scene.quarter, scene.timeZone, scene.now);
  }

  /** Task 7.2: the window of the writer, else the open periods of every journal touched (`plan-gate.ts`). */
  gate(
    transaction: Transaction,
    scene: Scene,
    planId: string,
    targets: readonly GateTarget[],
    windowOnly = false,
  ): Promise<GatePass> {
    return passGate(transaction, {
      planId,
      quarter: scene.quarter,
      staffId: scene.reader.staffId,
      timeZone: scene.timeZone,
      now: scene.now,
      targets,
      windowOnly,
    });
  }

  /**
   * The scene of a read of an item's file: the request may read its plan, or
   * (task 8.8, plan review correction 1) its reader is the substitute in force
   * of a lesson whose row holds the item (`edge/lesson-plans`: "a substitute,
   * for that lesson's item"; the lesson card lists its files).
   */
  async itemReadScene(transaction: Transaction, access: Access, itemId: string): Promise<void> {
    const branchId = branchOf(access);
    const target = await this.itemTarget(transaction, itemId);
    const scenes: Scene[] = [];
    // A reader of any journal of a shared plan reads its items.
    for (const journalId of target.journalIds) {
      const scene = await this.sceneOf(transaction, access, branchId, journalId, target.quarterId);
      if (scene.reach.read) return;
      scenes.push(scene);
    }
    for (const scene of scenes) {
      const staffId = scene.reader.staffId;
      if (staffId === null) continue;
      const place = await transaction
        .selectFrom('lesson_plan_places')
        .select('position')
        .where('item_id', '=', itemId)
        .where('journal_id', '=', scene.journal.id)
        .executeTakeFirst();
      if (place === undefined) continue;
      const rows = await planRows(
        transaction,
        branchId,
        scene.journal,
        scene.quarter,
        scene.timeZone,
        scene.now,
      );
      const lessonId = rows[place.position - 1]?.lessonId;
      if (lessonId === undefined) continue;
      const lesson = await transaction
        .selectFrom('lessons')
        .select(['id', 'teacher_id'])
        .where('id', '=', lessonId)
        .executeTakeFirst();
      if (lesson?.teacher_id !== staffId) continue;
      const substitutes = await substitutionsInForce(transaction, [
        { id: lesson.id, teacherId: lesson.teacher_id },
      ]);
      if (substitutes.has(lesson.id)) return;
    }
    throw scopeRefusal();
  }

  /** Locks an item row for a write, whatever its state, then reads it (`database.md`). */
  async lockItem(transaction: Transaction, itemId: string) {
    await transaction
      .selectFrom('lesson_plan_items')
      .select('id')
      .where('id', '=', itemId)
      .forNoKeyUpdate()
      .execute();
    const item = await transaction
      .selectFrom('lesson_plan_items')
      .select(['id', 'plan_id', 'topic', 'topic_code', 'objectives', 'links', 'cleared_at'])
      .where('id', '=', itemId)
      .executeTakeFirst();
    if (item === undefined || item.cleared_at !== null) throw notFound();
    return item;
  }

  /** A new item at an empty row (decision 5: the row is a lesson not cancelled). */
  createItem(
    access: Access,
    journalId: string,
    input: PlanItemCreate,
    requestId: string | undefined,
  ): Promise<PlanItem> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          const scene = await this.writeSceneOf(
            transaction,
            access,
            branchId,
            journalId,
            input.quarterId,
          );
          // The journal first, so that two first writes make one plan (review must-fix 3);
          // `for no key update` lets an acting period's key share through (correction 1).
          // Task 7.1c: with every journal of a shared plan, in the order of the
          // id; a share committed in between is read after the lock.
          const others = (await this.lockPlanOf(transaction, journalId, scene.quarter.id)).filter(
            (id) => id !== journalId,
          );
          // Decision 14: the writer owns every journal of the plan.
          for (const other of others) {
            await this.writeSceneOf(transaction, access, branchId, other, input.quarterId);
          }
          const rows = await planRows(
            transaction,
            branchId,
            scene.journal,
            scene.quarter,
            scene.timeZone,
            scene.now,
          );
          // Task 7.1b (decision 12): the create names the lesson of its row;
          // another branch's or an unknown lesson is 404, checked first.
          const lesson = await transaction
            .selectFrom('lessons')
            .select('id')
            .where('id', '=', input.lessonId)
            .where('branch_id', '=', branchId)
            .executeTakeFirst();
          if (lesson === undefined) throw notFound();
          if (input.position > rows.length) throw new ApiException('plan_row_unknown', 409);
          if (rows[input.position - 1]?.lessonId !== input.lessonId) {
            throw new ApiException('plan_row_moved', 409);
          }
          const planId = await this.planFor(transaction, access, scene, requestId);
          const taken = await transaction
            .selectFrom('lesson_plan_places')
            .select('item_id')
            .where('plan_id', '=', planId)
            .where('journal_id', '=', journalId)
            .where('position', '=', input.position)
            .executeTakeFirst();
          if (taken !== undefined) {
            throw new ApiException('plan_row_taken', 409, undefined, [
              {
                path: 'position',
                code: 'plan_row_taken',
                message: 'The row already holds an item.',
                recordId: taken.item_id,
              },
            ]);
          }
          const page = await this.placesOf(transaction, planId, journalId);
          // Task 7.2: the window, else a period covering the row in every
          // journal (a new item moves the later ones of another journal).
          const own = rows[input.position - 1];
          // The journals whose row of the new item is held (the mark, below).
          const startedIn: string[] = own?.started === true ? [journalId] : [];
          const targets: GateTarget[] = [
            {
              journalId,
              rows: [
                own === undefined
                  ? { lessonId: null, date: null, started: false }
                  : { lessonId: own.lessonId, date: own.date, started: own.started },
              ],
              op: 'create',
            },
          ];
          for (const other of [...others].sort()) {
            const otherRows = await this.rowsOfJournal(transaction, scene, other);
            const placed = placeNew(page, input.position, {
              started: otherRows.filter((one) => one.started).length,
              places: await this.placesOf(transaction, planId, other),
            });
            const at = otherRows[placed.position - 1];
            if (at?.started === true) startedIn.push(other);
            targets.push({
              journalId: other,
              rows: [
                at === undefined
                  ? { lessonId: null, date: null, started: false }
                  : { lessonId: at.lessonId, date: at.date, started: at.started },
              ],
              op: placed.shifts.size > 0 ? 'move' : 'create',
            });
          }
          const pass = await this.gate(transaction, scene, planId, targets);
          const values = input.values;
          // Task 11.27: a code with a new item is set only while the subject's codes are on.
          const codesOn = scene.journal.subject.codesOn;
          const topicCode = newCode(values.topicCode, codesOn, 'values.topicCode');
          const item = await transaction
            .insertInto('lesson_plan_items')
            .values({
              branch_id: branchId,
              plan_id: planId,
              topic: values.topic,
              topic_code: topicCode,
              objectives: values.objectives,
              links: values.links,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          const addedWorks: string[] = [];
          for (const { kind, list } of KINDS) {
            for (const [index, work] of values[list].entries()) {
              const added = await transaction
                .insertInto('lesson_plan_works')
                .values({
                  branch_id: branchId,
                  item_id: item.id,
                  kind,
                  position: index + 1,
                  title: work.title,
                  work_code: newCode(work.code, codesOn, `values.${list}.${String(index)}.code`),
                  description: work.description,
                })
                .returning('id')
                .executeTakeFirstOrThrow();
              addedWorks.push(added.id);
            }
          }
          await transaction
            .insertInto('lesson_plan_places')
            .values({
              branch_id: branchId,
              plan_id: planId,
              journal_id: journalId,
              item_id: item.id,
              position: input.position,
            })
            .execute();
          // Decision 8: the other journals of a shared plan lay it after the item before it.
          for (const other of others.sort()) {
            const [otherJournal] = await journalRows(transaction, branchId, { journalId: other });
            if (otherJournal === undefined) continue;
            const otherRows = await planRows(
              transaction,
              branchId,
              otherJournal,
              scene.quarter,
              scene.timeZone,
              scene.now,
            );
            const placed = placeNew(page, input.position, {
              started: otherRows.filter((one) => one.started).length,
              places: await this.placesOf(transaction, planId, other),
            });
            await movePlaces(transaction, planId, other, placed.shifts);
            await transaction
              .insertInto('lesson_plan_places')
              .values({
                branch_id: branchId,
                plan_id: planId,
                journal_id: other,
                item_id: item.id,
                position: placed.position,
              })
              .execute();
          }
          // Decided without the owner (code round 1): an item created on a held
          // row through a request changes the item of a lesson already held.
          await this.markEditedAfterLesson(transaction, pass, item.id, startedIn);
          await this.openColumns(transaction, branchId, pass, addedWorks, startedIn);
          await this.takeOverWorks(transaction, scene, access, item.id, startedIn, requestId);
          const created = await this.itemOf(transaction, item.id, journalId);
          const row = rows[input.position - 1];
          await this.audit.record(transaction, {
            branchId,
            actorId: access.accountId,
            assignmentId: scene.assignmentId,
            action: 'plan.item_create',
            record: { type: 'lesson_plan', id: planId },
            newValue: {
              itemId: item.id,
              position: input.position,
              date: row?.date ?? null,
              topic: created.topic,
              topicCode: created.topicCode,
              objectives: created.objectives,
              links: created.links,
              classworks: created.classworks,
              homeworks: created.homeworks,
            },
            ...gateAudit(pass),
            ...(requestId === undefined ? {} : { requestId }),
          });
          return created;
        }),
      PLAN_REFUSALS,
    );
  }

  /**
   * Task 10.8: a classwork or "homework given" added in the journal at a held lesson whose plan
   * item is missing (`09`, In the journal: "Each is written into the lesson's plan item, created
   * for it (with the plan, when there is none), and marked in the plan's history as added in the
   * journal"). Called by the journal's add inside its transaction, after the journal's own checks
   * (edit period, entry scope, closed quarter); not a plan edit, so neither the plan's gate nor
   * "edited after the lesson" applies (plan decision 5). Locks: the journals of the plan
   * (`lockPlanOf`, as `createItem`), the item (`lockItem`), then the add's advisory lock
   * of the lesson, the order of an item save and its takeover (plan review 1 and 2). The topic is
   * read after the item's lock: an item the owner gave a topic meanwhile refuses the add.
   */
  async addFromJournal(
    transaction: Transaction,
    access: Access,
    input: {
      readonly branchId: string;
      readonly journalId: string;
      readonly lessonId: string;
      readonly assignmentId: string;
      readonly requestId?: string;
      readonly kind: Kind;
      readonly title: string;
      /** Task 11.27: the code typed with it (`edge/journal`, no plan item); refused while off. */
      readonly code?: string | null;
    },
  ): Promise<{ planId: string; itemId: string; planWorkId: string }> {
    const { branchId, journalId, lessonId } = input;
    const found = await sql<{ quarter: string | null }>`
      select lesson_quarter(${lessonId}::uuid)::text as quarter
    `.execute(transaction);
    const quarterId = found.rows[0]?.quarter ?? null;
    if (quarterId === null) throw new ApiException('journal_no_quarter', 409);
    const scene = await this.sceneOf(transaction, access, branchId, journalId, quarterId);
    const others = (await this.lockPlanOf(transaction, journalId, quarterId)).filter(
      (id) => id !== journalId,
    );
    const rows = await planRows(
      transaction,
      branchId,
      scene.journal,
      scene.quarter,
      scene.timeZone,
      scene.now,
    );
    const index = rows.findIndex((row) => row.lessonId === lessonId);
    if (index < 0) throw new ApiException('plan_row_unknown', 409);
    const position = index + 1;
    const actor = {
      branchId,
      accountId: access.accountId,
      assignmentId: input.assignmentId,
      ...(input.requestId === undefined ? {} : { requestId: input.requestId }),
    };
    const createdPlan = (await planIdOf(transaction, journalId, quarterId)) === null;
    const planId = await ensurePlan(transaction, this.audit, actor, scene.journal, quarterId);
    const place = await transaction
      .selectFrom('lesson_plan_places')
      .select('item_id')
      .where('plan_id', '=', planId)
      .where('journal_id', '=', journalId)
      .where('position', '=', position)
      .executeTakeFirst();
    let itemId: string;
    if (place !== undefined) {
      // The owner, 20 November 2026: a teacher adds works in the journal at any lesson they may
      // enter, an item with a topic too (task 10.8 took them only where the item had none).
      const item = await this.lockItem(transaction, place.item_id);
      itemId = item.id;
    } else {
      itemId = await this.placeJournalItem(transaction, scene, planId, journalId, others, position);
      await this.lockItem(transaction, itemId);
    }
    await sql`select pg_advisory_xact_lock(hashtextextended(${`journal_works_limit:${lessonId}`}, 0))`.execute(
      transaction,
    );
    // `edge/journal`: at most 10 of a kind at a lesson, "in the plan and to works added by hand in
    // the journal" (plan review 5): the item's works and the lesson's older hand-added ones.
    const planned = await transaction
      .selectFrom('lesson_plan_works')
      .select('position')
      .where('item_id', '=', itemId)
      .where('kind', '=', input.kind)
      .execute();
    const byHand = await transaction
      .selectFrom('journal_works')
      .select('id')
      .where('source_lesson_id', '=', lessonId)
      .where('kind', '=', input.kind)
      .where('plan_work_id', 'is', null)
      .execute();
    if (planned.length + byHand.length >= LESSON_WORKS_MAX) {
      throw new ApiException('journal_works_limit', 409);
    }
    const code = newCode(input.code, scene.journal.subject.codesOn, 'code');
    const added = await refusingConstraints(
      () =>
        transaction
          .insertInto('lesson_plan_works')
          .values({
            branch_id: branchId,
            item_id: itemId,
            kind: input.kind,
            position: Math.max(0, ...planned.map((one) => one.position)) + 1,
            title: input.title,
            work_code: code,
            description: '',
            added_in_journal_at: scene.now,
            added_in_journal_by: access.accountId,
          })
          .returning('id')
          .executeTakeFirstOrThrow(),
      { lesson_plan_works_limit: 'journal_works_limit' },
    );
    await this.audit.record(transaction, {
      ...actor,
      actorId: access.accountId,
      action: 'plan.work_journal_add',
      record: { type: 'lesson_plan', id: planId },
      newValue: {
        itemId,
        position,
        date: rows[index]?.date ?? null,
        lessonId,
        workId: added.id,
        kind: input.kind,
        title: input.title,
        code,
      },
      details: { createdPlan, createdItem: place === undefined },
    });
    return { planId, itemId, planWorkId: added.id };
  }

  /**
   * The owner, 20 November 2026: the topic of a lesson written in the journal ("let the teacher
   * delete and add as much topics ... whenever they want, inside the journal editing period").
   * The lesson's plan item takes it, created for it (with the plan) when there is none, in the
   * lock order of `addFromJournal`; the journal's route decided the edit period and the writer.
   * Refused `plan_item_stale` when the topic changed since it was read. Audited as a plan edit,
   * with the old and the new topic (`09`: "old text, new text").
   */
  async topicFromJournal(
    transaction: Transaction,
    access: Access,
    input: {
      readonly branchId: string;
      readonly journalId: string;
      readonly lessonId: string;
      readonly assignmentId: string;
      readonly requestId?: string;
      readonly topic: string;
      readonly baseTopic: string;
      /** Task 11.27: the topic code and the code read; left out, or as read, not touched. */
      readonly topicCode?: string | null;
      readonly baseTopicCode?: string | null;
    },
  ): Promise<{
    planId: string;
    itemId: string;
    topic: string;
    topicCode: string | null;
    changed: boolean;
  }> {
    const { branchId, journalId, lessonId } = input;
    const found = await sql<{ quarter: string | null }>`
      select lesson_quarter(${lessonId}::uuid)::text as quarter
    `.execute(transaction);
    const quarterId = found.rows[0]?.quarter ?? null;
    if (quarterId === null) throw new ApiException('journal_no_quarter', 409);
    const scene = await this.sceneOf(transaction, access, branchId, journalId, quarterId);
    const others = (await this.lockPlanOf(transaction, journalId, quarterId)).filter(
      (id) => id !== journalId,
    );
    const rows = await planRows(
      transaction,
      branchId,
      scene.journal,
      scene.quarter,
      scene.timeZone,
      scene.now,
    );
    const index = rows.findIndex((row) => row.lessonId === lessonId);
    if (index < 0) throw new ApiException('plan_row_unknown', 409);
    const position = index + 1;
    const topic = input.topic.trim();
    const planIdBefore = await planIdOf(transaction, journalId, quarterId);
    const placeOf = async (planId: string) =>
      transaction
        .selectFrom('lesson_plan_places')
        .select('item_id')
        .where('plan_id', '=', planId)
        .where('journal_id', '=', journalId)
        .where('position', '=', position)
        .executeTakeFirst();
    const placeBefore = planIdBefore === null ? undefined : await placeOf(planIdBefore);
    const stored =
      placeBefore === undefined ? null : await this.lockItem(transaction, placeBefore.item_id);
    const before = stored?.topic ?? '';
    if (input.baseTopic.trim() !== before.trim()) {
      throw new ApiException('plan_item_stale', 409, undefined, [
        {
          path: 'topic',
          code: 'plan_item_stale',
          message: 'The topic was changed since it was read.',
          ...(stored === null ? {} : { recordId: stored.id }),
        },
      ]);
    }
    // Task 11.27: the topic code, under the rules of the topic beside it (`plan-codes.ts`).
    const codesOn = scene.journal.subject.codesOn;
    const codeBefore = shownCode(codesOn, stored?.topic_code ?? null);
    const code = codeToWrite({
      sent: input.topicCode,
      base: input.baseTopicCode,
      shown: codeBefore,
      codesOn,
      path: 'topicCode',
    });
    if (
      code !== undefined &&
      input.baseTopicCode !== undefined &&
      input.baseTopicCode !== codeBefore
    ) {
      throw new ApiException('plan_item_stale', 409, undefined, [
        {
          path: 'topicCode',
          code: 'plan_item_stale',
          message: 'The topic code was changed since it was read.',
          ...(stored === null ? {} : { recordId: stored.id }),
        },
      ]);
    }
    const topicChanged = topic !== before.trim() || stored === null;
    if (!topicChanged && code === undefined && stored !== null) {
      return {
        planId: stored.plan_id,
        itemId: stored.id,
        topic: before,
        topicCode: codeBefore,
        changed: false,
      };
    }
    const actor = {
      branchId,
      accountId: access.accountId,
      assignmentId: input.assignmentId,
      ...(input.requestId === undefined ? {} : { requestId: input.requestId }),
    };
    const planId = await ensurePlan(transaction, this.audit, actor, scene.journal, quarterId);
    let itemId: string;
    if (stored !== null) {
      itemId = stored.id;
    } else {
      itemId = await this.placeJournalItem(transaction, scene, planId, journalId, others, position);
      await this.lockItem(transaction, itemId);
    }
    await transaction
      .updateTable('lesson_plan_items')
      .set(code === undefined ? { topic } : { topic, topic_code: code.value })
      .where('id', '=', itemId)
      .execute();
    await this.audit.record(transaction, {
      ...actor,
      actorId: access.accountId,
      action: 'plan.item_edit',
      record: { type: 'lesson_plan', id: planId },
      oldValue: code === undefined ? { topic: before } : { topic: before, topicCode: codeBefore },
      newValue: code === undefined ? { topic } : { topic, topicCode: code.value },
      details: {
        itemId,
        inJournal: true,
        lessonId,
        date: rows[index]?.date ?? null,
        createdPlan: planIdBefore === null,
        createdItem: stored === null,
      },
    });
    return {
      planId,
      itemId,
      topic,
      topicCode: code === undefined ? codeBefore : code.value,
      changed: true,
    };
  }

  /**
   * Task 10.8: an item with no topic at the lesson's row, laid in the other journals of a shared
   * plan as `createItem` lays it (`placeNew`: never on a started row, so no item of a lesson
   * already held moves; plan decision 16).
   */
  private async placeJournalItem(
    transaction: Transaction,
    scene: Scene,
    planId: string,
    journalId: string,
    others: readonly string[],
    position: number,
  ): Promise<string> {
    const page = await this.placesOf(transaction, planId, journalId);
    const item = await transaction
      .insertInto('lesson_plan_items')
      .values({ branch_id: scene.branchId, plan_id: planId, topic: '' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto('lesson_plan_places')
      .values({
        branch_id: scene.branchId,
        plan_id: planId,
        journal_id: journalId,
        item_id: item.id,
        position,
      })
      .execute();
    for (const other of [...others].sort()) {
      const otherRows = await this.rowsOfJournal(transaction, scene, other);
      const placed = placeNew(page, position, {
        started: otherRows.filter((one) => one.started).length,
        places: await this.placesOf(transaction, planId, other),
      });
      await movePlaces(transaction, planId, other, placed.shifts);
      await transaction
        .insertInto('lesson_plan_places')
        .values({
          branch_id: scene.branchId,
          plan_id: planId,
          journal_id: other,
          item_id: item.id,
          position: placed.position,
        })
        .execute();
    }
    return item.id;
  }

  /**
   * A save of an item (decision 9 with review correction 3; `edge/lesson-plans`:
   * "A save is addressed to the item, not to the row. A save made on an older
   * state of the same field is refused and both values are shown"). Only the
   * fields whose value differs from their base are compared and written.
   */
  saveItem(
    access: Access,
    itemId: string,
    input: PlanItemSave,
    requestId: string | undefined,
  ): Promise<PlanItem> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          const scene = await this.itemWriteScene(transaction, access, itemId, 'wording');
          const stored = await this.lockItem(transaction, itemId);
          const storedWorks = (await worksOf(transaction, [itemId])).get(itemId) ?? {
            classworks: [],
            homeworks: [],
          };
          const { base, values } = input;
          // A work sent with an id is one of the base's, of its kind.
          for (const { list } of KINDS) {
            values[list].forEach((work, index) => {
              if (work.id !== undefined && !base[list].some((one) => one.id === work.id)) {
                throw new ApiException('validation_failed', 400, undefined, [
                  {
                    path: `values.${list}.${index}.id`,
                    code: 'unknown_work',
                    message: 'The work is not one of the item as it was read.',
                  },
                ]);
              }
            });
          }
          const stale: ErrorDetail[] = [];
          const staleField = (path: string, value: ErrorDetail['storedPlanValue']) => {
            stale.push({
              path,
              code: 'plan_item_stale',
              message: 'The field was changed since it was read.',
              storedPlanValue: value,
            });
          };
          const changed = {
            topic: values.topic !== base.topic,
            objectives: values.objectives !== base.objectives,
            links: !sameList(values.links, base.links),
          };
          if (changed.topic && stored.topic !== base.topic)
            staleField('values.topic', stored.topic);
          // Task 11.27 (`09`, Codes: "edited under the same rules and history as the topic or
          // title it stands beside"): the codes as shown, compared with the codes read.
          const codesOn = scene.journal.subject.codesOn;
          const shownTopicCode = shownCode(codesOn, stored.topic_code);
          const topicCode = codeToWrite({
            sent: values.topicCode,
            base: base.topicCode,
            shown: shownTopicCode,
            codesOn,
            path: 'values.topicCode',
          });
          if (
            topicCode !== undefined &&
            base.topicCode !== undefined &&
            base.topicCode !== shownTopicCode
          ) {
            staleField('values.topicCode', shownTopicCode);
          }
          // A code sent with a work changes it only while on (refused otherwise).
          for (const { list } of KINDS) {
            values[list].forEach((work, index) => {
              const was = base[list].find((one) => one.id === work.id);
              const path = `values.${list}.${String(index)}.code`;
              if (work.id === undefined) newCode(work.code, codesOn, path);
              else if (was !== undefined && codeChanged(was, work) && !codesOn) {
                codeToWrite({ sent: work.code, base: was.code, shown: null, codesOn, path });
              }
            });
          }
          if (changed.objectives && stored.objectives !== base.objectives) {
            staleField('values.objectives', stored.objectives);
          }
          if (changed.links && !sameList(stored.links, base.links)) {
            staleField('values.links', stored.links);
          }
          // Works by identity: a work this save changes or removes must be as it was read.
          const workChanges = KINDS.map(({ kind, list }) => {
            const sent = values[list];
            const before = base[list];
            const now = storedWorks[list];
            const kept = sent.filter((work) => work.id !== undefined);
            // A work of the base that the item no longer holds (or never held) is nothing to remove.
            const removed = before.filter(
              (work) =>
                !kept.some((one) => one.id === work.id) && now.some((one) => one.id === work.id),
            );
            const edited = kept.filter((work) => {
              const was = before.find((one) => one.id === work.id);
              return was !== undefined && (!sameWork(was, work) || codeChanged(was, work));
            });
            const added = sent.filter((work) => work.id === undefined);
            const reordered = !sameList(
              kept.map((work) => work.id ?? ''),
              before
                .filter((work) => kept.some((one) => one.id === work.id))
                .map((work) => work.id),
            );
            for (const work of [...edited, ...removed]) {
              const was = before.find((one) => one.id === work.id);
              const current = now.find((one) => one.id === work.id);
              if (was === undefined) continue;
              if (current === undefined) {
                // Removed meanwhile: a removal agrees; an edit of it is stale.
                if (edited.includes(work)) {
                  staleField(`values.${list}.${work.id ?? ''}`, null);
                }
              } else if (
                !sameWork(current, was) ||
                // Task 11.27: a code changed since, as shown (never a hidden one).
                (was.code !== undefined && current.code !== was.code)
              ) {
                staleField(`values.${list}.${work.id ?? ''}`, {
                  title: current.title,
                  description: current.description,
                  code: current.code,
                });
              }
            }
            return { kind, list, sent, before, now, removed, edited, added, reordered };
          });
          if (stale.length > 0) throw new ApiException('plan_item_stale', 409, undefined, stale);

          const oldValue: Record<string, JsonValue> = {};
          const newValue: Record<string, JsonValue> = {};
          const fields: {
            topic?: string;
            topic_code?: string | null;
            objectives?: string;
            links?: string[];
          } = {};
          if (changed.topic) {
            fields.topic = values.topic;
            oldValue.topic = stored.topic;
            newValue.topic = values.topic;
          }
          if (topicCode !== undefined) {
            fields.topic_code = topicCode.value;
            oldValue.topicCode = shownTopicCode;
            newValue.topicCode = topicCode.value;
          }
          if (changed.objectives) {
            fields.objectives = values.objectives;
            oldValue.objectives = stored.objectives;
            newValue.objectives = values.objectives;
          }
          if (changed.links) {
            fields.links = values.links;
            oldValue.links = stored.links;
            newValue.links = values.links;
          }
          if (Object.keys(fields).length > 0) {
            await transaction
              .updateTable('lesson_plan_items')
              .set(fields)
              .where('id', '=', itemId)
              .execute();
          }
          const removedWorks: ReturnType<typeof workEntry>[] = [];
          // Task 10.8: the files of the works removed, removed with them (plan decision 14).
          const removedFiles: string[] = [];
          const addedWorks: string[] = [];
          for (const change of workChanges) {
            const touched =
              change.removed.length > 0 ||
              change.edited.length > 0 ||
              change.added.length > 0 ||
              change.reordered;
            if (!touched) continue;
            for (const work of change.removed) {
              const index = change.now.findIndex((one) => one.id === work.id);
              const current = change.now[index];
              if (current === undefined) continue;
              removedWorks.push(workEntry(current, change.kind, index + 1));
              removedFiles.push(...(await removePlanWork(transaction, work.id)));
            }
            for (const work of change.edited) {
              const was = change.before.find((one) => one.id === work.id);
              await transaction
                .updateTable('lesson_plan_works')
                .set(
                  // Task 11.27: the code only when it changed (a hidden code stays).
                  was !== undefined && codeChanged(was, work)
                    ? {
                        title: work.title,
                        description: work.description,
                        work_code: work.code ?? null,
                      }
                    : { title: work.title, description: work.description },
                )
                .where('id', '=', work.id ?? '')
                .execute();
            }
            // The order sent, then works another save added meanwhile.
            const sentIds = new Set(
              change.sent.flatMap((work) => (work.id === undefined ? [] : [work.id])),
            );
            const others = change.now.filter(
              (work) => !sentIds.has(work.id) && !change.removed.some((one) => one.id === work.id),
            );
            let position = 0;
            for (const work of change.sent) {
              position += 1;
              if (work.id === undefined) {
                const added = await transaction
                  .insertInto('lesson_plan_works')
                  .values({
                    branch_id: branchId,
                    item_id: itemId,
                    kind: change.kind,
                    position,
                    title: work.title,
                    work_code: newCode(work.code, codesOn, 'values.code'),
                    description: work.description,
                  })
                  .returning('id')
                  .executeTakeFirstOrThrow();
                addedWorks.push(added.id);
              } else if (change.now.some((one) => one.id === work.id)) {
                await transaction
                  .updateTable('lesson_plan_works')
                  .set({ position })
                  .where('id', '=', work.id)
                  .execute();
              } else {
                position -= 1;
              }
            }
            for (const work of others) {
              position += 1;
              await transaction
                .updateTable('lesson_plan_works')
                .set({ position })
                .where('id', '=', work.id)
                .execute();
            }
            oldValue[change.list] = change.now.map((work, index) =>
              workEntry(work, change.kind, index + 1),
            );
          }
          await this.markEditedAfterLesson(transaction, scene.pass, itemId, scene.startedIn);
          await this.openColumns(transaction, branchId, scene.pass, addedWorks, scene.startedIn);
          await this.takeOverWorks(transaction, scene, access, itemId, scene.startedIn, requestId);
          const saved = await this.itemOf(transaction, itemId, scene.journal.id);
          for (const change of workChanges) {
            if (change.list in oldValue) {
              newValue[change.list] = saved[change.list].map((work, index) =>
                workEntry(work, change.kind, index + 1),
              );
            }
          }
          if (Object.keys(newValue).length > 0) {
            await this.audit.record(transaction, {
              branchId,
              actorId: access.accountId,
              assignmentId: scene.assignmentId,
              action: 'plan.item_edit',
              record: { type: 'lesson_plan', id: scene.planId },
              oldValue,
              newValue,
              details: {
                itemId,
                position: scene.position,
                removedWorks,
                ...(removedFiles.length === 0 ? {} : { removedFiles }),
                ...(gateDetail(scene.pass) ?? {}),
              },
              ...(requestId === undefined ? {} : { requestId }),
            });
          }
          return saved;
        }),
      PLAN_REFUSALS,
    );
  }

  /** "Clear" (`edge/lesson-plans`: "'Clear' empties only rows of lessons not yet held"). */
  clearItem(access: Access, itemId: string, requestId: string | undefined): Promise<void> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.itemWriteScene(transaction, access, itemId, 'move');
      await this.lockItem(transaction, itemId);
      // Task 7.1c: a held row of any journal of a shared plan keeps its item.
      let row: PlanRowLesson | undefined;
      for (const journalId of scene.journalIds) {
        const [journal] = await journalRows(transaction, branchId, { journalId });
        if (journal === undefined) continue;
        const rows: readonly PlanRowLesson[] = await planRows(
          transaction,
          branchId,
          journal,
          scene.quarter,
          scene.timeZone,
          scene.now,
        );
        const { position } = await this.placeOf(transaction, itemId, journalId);
        // Task 9.2d (review correction 1): a not-covered item is dropped by the approver only.
        if (position > rows.length) throw new ApiException('plan_not_covered_drop', 409);
        const at = rows[position - 1];
        if (at?.held === true) throw new ApiException('plan_row_held', 409);
        if (journalId === scene.journal.id) row = at;
      }
      const before = await this.itemOf(transaction, itemId, scene.journal.id);
      await transaction.deleteFrom('lesson_plan_places').where('item_id', '=', itemId).execute();
      await transaction
        .updateTable('lesson_plan_items')
        .set({ cleared_at: await transactionMoment(transaction) })
        .where('id', '=', itemId)
        .execute();
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        assignmentId: scene.assignmentId,
        action: 'plan.item_clear',
        record: { type: 'lesson_plan', id: scene.planId },
        oldValue: {
          itemId,
          position: scene.position,
          date: row?.date ?? null,
          topic: before.topic,
          objectives: before.objectives,
          links: before.links,
          classworks: before.classworks,
          homeworks: before.homeworks,
          files: before.files.map((file) => file.id),
        },
        newValue: null,
        ...gateAudit(scene.pass),
        ...(requestId === undefined ? {} : { requestId }),
      });
    });
  }

  /**
   * The queue edit (task 7.2, review decision 6; `edge`: "'Re-plan' runs from
   * a chosen lesson not yet held to the end of the quarter and allows insert,
   * delete, merge and reorder"): the new order of the items from the first row
   * not started, `null` for an empty row; an item left out is cleared. In a
   * shared plan each journal lays the order from its own first row not
   * started; an item on a started row of any journal is not moved.
   */
  editQueue(
    access: Access,
    journalId: string,
    input: PlanQueue,
    requestId: string | undefined,
  ): Promise<Plan> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const scene = await this.writeSceneOf(
        transaction,
        access,
        branchId,
        journalId,
        input.quarterId,
      );
      const members = await this.lockPlanOf(transaction, journalId, scene.quarter.id);
      for (const other of members) {
        if (other !== journalId) {
          await this.writeSceneOf(transaction, access, branchId, other, input.quarterId);
        }
      }
      const planId = await planIdOf(transaction, journalId, scene.quarter.id);
      if (planId === null) throw notFound();
      // `.claude/rules/api.md`: an id in the body that is no item of the branch
      // is 404, read before the stale check (review of the code, round 1).
      const sent = [...new Set([...input.base, ...input.order])].filter(
        (one): one is string => one !== null,
      );
      if (sent.length > 0) {
        const known = await transaction
          .selectFrom('lesson_plan_items')
          .select('id')
          .where('id', 'in', sent)
          .where('branch_id', '=', branchId)
          .execute();
        if (known.length !== sent.length) throw notFound();
      }
      const trim = (list: readonly (string | null)[]) => {
        const copy = [...list];
        while (copy.length > 0 && copy.at(-1) === null) copy.pop();
        return copy;
      };
      const layout = new Map<
        string,
        { rows: PlanRowLesson[]; started: number; places: Map<string, number> }
      >();
      for (const id of members) {
        const rows = await this.rowsOfJournal(transaction, scene, id);
        layout.set(id, {
          rows,
          started: rows.filter((row) => row.started).length,
          places: await this.placesOf(transaction, planId, id),
        });
      }
      const own = layout.get(journalId);
      if (own === undefined) throw notFound();
      const current: (string | null)[] = [];
      for (const [itemId, position] of own.places) {
        if (position > own.started) current[position - own.started - 1] = itemId;
      }
      const now = trim(Array.from(current, (one) => one ?? null));
      const base = trim(input.base);
      if (now.length !== base.length || now.some((one, index) => one !== base[index])) {
        throw new ApiException('plan_queue_stale', 409);
      }
      const order = trim(input.order);
      const named = order.filter((one): one is string => one !== null);
      const inQueue = new Set(now.filter((one): one is string => one !== null));
      if (new Set(named).size !== named.length || named.some((one) => !inQueue.has(one))) {
        throw new ApiException('plan_queue_items', 409);
      }
      // An item on a started row of another journal stays where it is.
      for (const [id, one] of layout) {
        if (id === journalId) continue;
        for (const itemId of inQueue) {
          const at = one.places.get(itemId);
          if (at !== undefined && at <= one.started) throw new ApiException('plan_row_held', 409);
        }
      }
      const first = order.findIndex((one, index) => one !== (now[index] ?? null));
      const changed = first === -1 ? Math.max(order.length, now.length) : first;
      if (first === -1 && order.length === now.length) return this.answer(transaction, scene);
      const targets: GateTarget[] = [...layout].map(([id, one]) => {
        const row = one.rows[one.started + changed];
        return {
          journalId: id,
          rows: [
            row === undefined
              ? { lessonId: null, date: null, started: false }
              : { lessonId: row.lessonId, date: row.date, started: row.started },
          ],
          op: 'move' as const,
        };
      });
      const pass = await this.gate(transaction, scene, planId, targets);
      const cleared = [...inQueue].filter((itemId) => !named.includes(itemId)).sort();
      // Task 9.2d (review correction 1; `09`: "'Not covered' items are never dropped silently"):
      // an item past the last row of any journal of the plan is dropped by the approver only.
      for (const one of layout.values()) {
        for (const itemId of cleared) {
          const at = one.places.get(itemId);
          if (at !== undefined && at > one.rows.length) {
            throw new ApiException('plan_not_covered_drop', 409);
          }
        }
      }
      if (cleared.length > 0) {
        await transaction
          .deleteFrom('lesson_plan_places')
          .where('plan_id', '=', planId)
          .where('item_id', 'in', cleared)
          .execute();
        await transaction
          .updateTable('lesson_plan_items')
          .set({ cleared_at: scene.now })
          .where('id', 'in', cleared)
          .execute();
      }
      for (const [id, one] of layout) {
        const moves = new Map<string, number>();
        order.forEach((itemId, index) => {
          if (itemId !== null) moves.set(itemId, one.started + index + 1);
        });
        // Items of this journal's queue the order does not name (a started row elsewhere) follow.
        let next = one.started + order.length;
        for (const [itemId, position] of [...one.places].sort((a, b) => a[1] - b[1])) {
          if (position > one.started && !moves.has(itemId) && !cleared.includes(itemId)) {
            next += 1;
            moves.set(itemId, next);
          }
        }
        await movePlaces(transaction, planId, id, moves);
      }
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        assignmentId: scene.assignmentId,
        action: 'plan.queue_edit',
        record: { type: 'lesson_plan', id: planId },
        oldValue: { journalId, from: own.started + 1, order: now },
        newValue: { journalId, from: own.started + 1, order, cleared },
        ...gateAudit(pass),
        ...(requestId === undefined ? {} : { requestId }),
      });
      return this.answer(transaction, scene);
    });
  }

  /** One item as the answer sends it. */
  private async itemOf(
    transaction: Transaction,
    itemId: string,
    journalId: string,
  ): Promise<PlanItem> {
    const item = await transaction
      .selectFrom('lesson_plan_items')
      .select('plan_id')
      .where('id', '=', itemId)
      .executeTakeFirstOrThrow();
    const found = (await planItems(transaction, item.plan_id, journalId)).find(
      (one) => one.id === itemId,
    );
    if (found === undefined) throw notFound();
    return planItemSchema.parse(found);
  }

  /**
   * Locks a journal and every journal of its plan in the quarter, in the
   * order of the id (task 7.1c, "Locks"); the links are read again after each
   * lock until no journal is missing. Gives the journals of the plan now.
   */
  async lockPlanOf(
    transaction: Transaction,
    journalId: string,
    quarterId: string,
  ): Promise<string[]> {
    const locked = new Set<string>();
    for (;;) {
      const planId = await planIdOf(transaction, journalId, quarterId);
      const all = planId === null ? [journalId] : await planJournalIds(transaction, planId);
      const missing = all.filter((id) => !locked.has(id));
      if (missing.length === 0) return all;
      await lockJournals(transaction, missing);
      for (const id of missing) locked.add(id);
    }
  }

  /** The places of a plan's items in one journal. */
  async placesOf(
    transaction: Transaction,
    planId: string,
    journalId: string,
  ): Promise<Map<string, number>> {
    const rows = await transaction
      .selectFrom('lesson_plan_places')
      .select(['item_id', 'position'])
      .where('plan_id', '=', planId)
      .where('journal_id', '=', journalId)
      .execute();
    return new Map(rows.map((row) => [row.item_id, row.position]));
  }
}
