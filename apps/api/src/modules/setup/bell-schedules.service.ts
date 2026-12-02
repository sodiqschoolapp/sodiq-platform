import { Inject, Injectable } from '@nestjs/common';
import {
  BELL_LESSON_PROBLEMS_SHOWN,
  bellScheduleAnswerSchema,
  classDisplayName,
  minutesOf,
  schoolDateOf,
  type BellLessonProblem,
  type BellScheduleAnswer,
  type BellScheduleQuery,
  type BellScheduleSave,
  type BellScheduleVersion,
  type BellTemplateProblem,
  type Clock,
  type Weekday,
} from '@sodiq/shared';
import { bellProblems, soatAt, type Bells, type Day } from '@sodiq/timetable-rules';
import { sql } from 'kysely';
import { CLOCK } from '../../clock/clock.module.js';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { Audit } from '../audit/audit.service.js';
import type { Access } from '../access/permission.guard.js';
import { bellVersionOn, loadBells, type BellVersion } from './bells-state.js';
import { loadEntries } from './calendar-state.js';
import { dayOf, loadStore, tableOn, type TemplateStore } from './day-template-state.js';
import { isWithdrawn, scheduleFrom } from './dated-rows.js';
import { notFound } from './setup-refusals.js';

/** The working weekdays as stored, each once, Monday first. The check of the table keeps them 1 to 7. */
const weekdaysOf = (stored: readonly number[]): Weekday[] =>
  [...new Set(stored)].sort((a, b) => a - b) as Weekday[];

const versionAnswer = (version: BellVersion): BellScheduleVersion => ({
  id: version.id,
  validFrom: version.validFrom,
  validUntil: version.validUntil,
  withdrawn: isWithdrawn(version),
  soats: version.bells.map((bell) => ({ ...bell })),
});

/**
 * The bell schedule of a branch (docs/spec/03-school-setup.md, Bell schedule;
 * task 11.41): its versions, a new version from a date, and the lists of the
 * templates and lessons that fall in no soat or start two in one soat, "so they
 * are fixed". A version only ever shrinks and its soats never change
 * (db/migrations/0205); a new version from a date cuts the one in force there
 * (a planned one starting that very date is withdrawn), as a day template's
 * versions (`scheduleFrom`).
 *
 * A save takes the branch row `for no key update` as its first statement,
 * before the version rows and the audit entry (decision 18;
 * `.claude/rules/database.md`, the branch row and an audit insert), so the
 * saves of a branch run one after another. No stored row is numbered by the
 * bells, so a save writes nothing else and moves no lesson.
 */
@Injectable()
export class BellSchedules {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  read(access: Access, branchId: string, query: BellScheduleQuery): Promise<BellScheduleAnswer> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const branch = await transaction
        .selectFrom('branches')
        .select(['time_zone', 'working_weekdays'])
        .where('id', '=', branchId)
        .executeTakeFirst();
      if (branch === undefined) throw notFound();
      const today = schoolDateOf(this.clock.now(), branch.time_zone);
      return answerOf(transaction, {
        branchId,
        timeZone: branch.time_zone,
        weekdays: weekdaysOf(branch.working_weekdays),
        today,
        date: query.date ?? today,
        lists: query.lists !== 'no',
      });
    });
  }

  save(
    access: Access,
    branchId: string,
    body: BellScheduleSave,
    requestId: string,
  ): Promise<BellScheduleAnswer> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const branch = await transaction
        .selectFrom('branches')
        .select(['time_zone', 'working_weekdays'])
        .where('id', '=', branchId)
        .forNoKeyUpdate()
        .executeTakeFirst();
      if (branch === undefined) throw notFound();
      const today = schoolDateOf(this.clock.now(), branch.time_zone);
      // `03`: applying from a date, as a day template: tomorrow at the earliest (decision 7).
      if (body.from <= today) {
        throw new ApiException('date_not_in_future', 409, undefined, [
          { path: 'from', code: 'date_not_in_future', message: 'date_not_in_future' },
        ]);
      }
      const store = (await loadBells(transaction)).filter((one) => one.branchId === branchId);
      const schedule = scheduleFrom(store, body.from);
      const cut = schedule.cut;
      const before = cut === null ? null : (store.find((one) => one.id === cut.id) ?? null);
      if (cut !== null) {
        await transaction
          .updateTable('bell_schedule_versions')
          .set({ valid_until: cut.validUntil })
          .where('id', '=', cut.id)
          .execute();
      }
      const version = await transaction
        .insertInto('bell_schedule_versions')
        .values({
          branch_id: branchId,
          valid_from: schedule.validFrom,
          valid_until: schedule.validUntil,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const soats = body.soats.map((soat, index) => ({
        number: index + 1,
        start: minutesOf(soat.start),
        end: minutesOf(soat.end),
      }));
      await transaction
        .insertInto('bell_schedule_soats')
        .values(
          soats.map((soat) => ({
            version_id: version.id,
            branch_id: branchId,
            number: soat.number,
            start_minutes: soat.start,
            end_minutes: soat.end,
          })),
        )
        .execute();
      // The deferred check of the soats runs before the audit entry is written.
      await sql`set constraints bell_schedule_version_soats_check immediate`.execute(transaction);
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'bell_schedule.save',
        record: { type: 'bell_schedule_version', id: version.id },
        oldValue:
          before === null
            ? null
            : {
                id: before.id,
                validFrom: before.validFrom,
                validUntil: before.validUntil,
                soats: before.bells.map((bell) => ({ ...bell })),
              },
        newValue: {
          validFrom: schedule.validFrom,
          validUntil: schedule.validUntil,
          cut: cut === null ? null : { id: cut.id, validUntil: cut.validUntil },
          soats: soats.map((soat) => ({ ...soat })),
        },
        requestId,
      });
      return answerOf(transaction, {
        branchId,
        timeZone: branch.time_zone,
        weekdays: weekdaysOf(branch.working_weekdays),
        today,
        date: body.from,
      });
    });
  }
}

interface AnswerInput {
  readonly branchId: string;
  readonly timeZone: string;
  readonly weekdays: readonly Weekday[];
  readonly today: string;
  readonly date: string;
  /** Whether the lists of templates and lessons are worked out (always after a save). */
  readonly lists?: boolean;
}

async function answerOf(transaction: Transaction, input: AnswerInput): Promise<BellScheduleAnswer> {
  const versions = (await loadBells(transaction)).filter((one) => one.branchId === input.branchId);
  const inForce = bellVersionOn(versions, input.branchId, input.date) ?? null;
  const templates =
    inForce === null || input.lists === false
      ? []
      : await templateProblems(transaction, input, inForce.bells, versions);
  const lessons =
    inForce === null || input.lists === false
      ? []
      : await lessonProblems(transaction, input, versions);
  return bellScheduleAnswerSchema.parse({
    today: input.today,
    date: input.date,
    inForce: inForce === null ? null : versionAnswer(inForce),
    versions: versions.map(versionAnswer),
    templates,
    lessons: lessons.slice(0, BELL_LESSON_PROBLEMS_SHOWN),
    lessonCount: lessons.length,
  });
}

/** The problems of one day, as the lines of the page. */
function problemsOf(
  day: Day,
  bells: Bells,
): { kind: 'outside' | 'shared'; soat: number | null; starts: number[] }[] {
  const found = bellProblems(day, bells);
  return [
    ...(found.outside.length === 0
      ? []
      : [{ kind: 'outside' as const, soat: null, starts: found.outside.map((one) => one.start) }]),
    ...found.shared.map((one) => ({
      kind: 'shared' as const,
      soat: one.soat,
      starts: [...one.starts],
    })),
  ];
}

/**
 * The templates of the table on the date (each working weekday and grade) and
 * the special days of the calendar from the date to the end of its year, each
 * template once with where it applies (decision 13).
 */
async function templateProblems(
  transaction: Transaction,
  input: AnswerInput,
  bells: Bells,
  versions: readonly BellVersion[],
): Promise<BellTemplateProblem[]> {
  const store: TemplateStore = await loadStore(transaction);
  const table = tableOn(store, input.date, input.weekdays);
  const byTemplate = new Map<
    string,
    { name: string; weekdays: Set<Weekday>; grades: Set<number> }
  >();
  for (const cell of table.cells) {
    if (cell.template === null) continue;
    const one = byTemplate.get(cell.template.id) ?? {
      name: cell.template.name,
      weekdays: new Set<Weekday>(),
      grades: new Set<number>(),
    };
    one.weekdays.add(cell.weekday);
    one.grades.add(cell.grade);
    byTemplate.set(cell.template.id, one);
  }
  const problems: BellTemplateProblem[] = [];
  for (const [id, where] of byTemplate) {
    const timed = dayOf(store, id, input.date);
    if (timed === null) continue;
    for (const found of problemsOf(timed.day, bells)) {
      problems.push({
        ...found,
        template: { id, name: where.name },
        weekdays: [...where.weekdays].sort((a, b) => a - b),
        grades: [...where.grades].sort((a, b) => a - b),
        dates: null,
      });
    }
  }
  const year = await transaction
    .selectFrom('academic_years')
    .select('end_date')
    .where('branch_id', '=', input.branchId)
    .where('start_date', '<=', input.date)
    .where('end_date', '>=', input.date)
    .executeTakeFirst();
  const until = year?.end_date ?? input.date;
  for (const entry of await loadEntries(transaction)) {
    if (entry.dayTemplateId === null || entry.lastDate < input.date || entry.firstDate > until)
      continue;
    const on = entry.firstDate < input.date ? input.date : entry.firstDate;
    const timed = dayOf(store, entry.dayTemplateId, on);
    const template = store.templates.get(entry.dayTemplateId);
    if (timed === null || template === undefined) continue;
    // The bells in force on the special day itself (decision 8; code review should-fix 3).
    const entryBells = bellVersionOn(versions, input.branchId, on)?.bells ?? null;
    if (entryBells === null) continue;
    for (const found of problemsOf(timed.day, entryBells)) {
      problems.push({
        ...found,
        template: { id: template.id, name: template.name },
        weekdays: [],
        grades: [],
        dates: { from: entry.firstDate, to: entry.lastDate },
      });
    }
  }
  return problems;
}

/**
 * The dated lessons from the date to the end of its year, not cancelled, whose
 * own start (in branch time) falls in no soat of the bells in force on their
 * date, or shares a soat with another lesson of their class or group.
 */
async function lessonProblems(
  transaction: Transaction,
  input: AnswerInput,
  versions: readonly BellVersion[],
): Promise<BellLessonProblem[]> {
  const year = await transaction
    .selectFrom('academic_years')
    .select('end_date')
    .where('branch_id', '=', input.branchId)
    .where('start_date', '<=', input.date)
    .where('end_date', '>=', input.date)
    .executeTakeFirst();
  if (year === undefined) return [];
  const rows = await transaction
    .selectFrom('lessons')
    .leftJoin('classes', 'classes.id', 'lessons.class_id')
    .leftJoin('groups', 'groups.id', 'lessons.group_id')
    .select([
      sql<string>`lessons.lesson_date::text`.as('date'),
      sql<number>`(extract(epoch from (lessons.starts_at at time zone ${input.timeZone})::time) / 60)::int`.as(
        'start',
      ),
      'lessons.class_id',
      'lessons.group_id',
      'classes.grade',
      'classes.name as class_name',
      'groups.name as group_name',
    ])
    .where('lessons.branch_id', '=', input.branchId)
    .where('lessons.cancel_cause', 'is', null)
    .where('lessons.lesson_date', '>=', input.date)
    .where('lessons.lesson_date', '<=', year.end_date)
    .orderBy('lessons.lesson_date')
    .orderBy('lessons.starts_at')
    .orderBy('lessons.id')
    .execute();
  const problems: BellLessonProblem[] = [];
  const byUnitDay = new Map<string, { date: string; unit: string; starts: number[] }>();
  for (const row of rows) {
    const unit =
      row.class_name !== null && row.grade !== null
        ? classDisplayName(row.grade, row.class_name)
        : (row.group_name ?? '');
    const key = `${row.date}|${row.class_id ?? row.group_id ?? ''}`;
    const one = byUnitDay.get(key) ?? { date: row.date, unit, starts: [] };
    // A block's parts of one unit at one time are one lesson.
    if (!one.starts.includes(row.start)) one.starts.push(row.start);
    byUnitDay.set(key, one);
  }
  for (const one of byUnitDay.values()) {
    const bells = bellVersionOn(versions, input.branchId, one.date)?.bells ?? null;
    if (bells === null) continue;
    const bySoat = new Map<number, number[]>();
    for (const start of one.starts) {
      const soat = soatAt(bells, start);
      if (soat === null) {
        problems.push({
          kind: 'outside',
          date: one.date,
          unit: one.unit,
          soat: null,
          starts: [start],
        });
      } else {
        bySoat.set(soat, [...(bySoat.get(soat) ?? []), start]);
      }
    }
    for (const [soat, starts] of [...bySoat].sort(([a], [b]) => a - b)) {
      if (starts.length > 1) {
        problems.push({ kind: 'shared', date: one.date, unit: one.unit, soat, starts });
      }
    }
  }
  return problems;
}
