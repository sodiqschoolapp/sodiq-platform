import { schoolDateOf } from '@sodiq/shared';
import { sql } from 'kysely';
import { notCommentsOnly } from './comments-only.js';
import { transactionMoment, type Transaction } from '../../database/transactions.js';
import { journalKeysOf, ownerFactsOf, ownerOn } from '../timetable/journal-owners.js';
import { ownStaffOf } from './attendance-entry.js';
import { journalRows, type JournalRow } from './journal-grid.query.js';
import { subjectOf, unitOf } from './journal-grid.service.js';
import { preparedLessonStatuses, type Freshness } from '../results/prepared/read.js';
import { lessonsCounted } from './lesson-counted.js';
import { lessonStatuses, type LessonStatusRow } from './lesson-status.query.js';
import { ratingReminder, type RatingReminder } from './reminders.js';

/**
 * The held lessons that count for a person and their status facts, read once for the
 * reminders (`GET journal/reminders`, task 8.7) and for the teaching home's Unfinished
 * lessons (task 11.45): the same set, the same status reader, the same clock.
 */

/** A held candidate lesson of the branch, with what its line shows. */
export interface CandidateRow {
  readonly id: string;
  readonly subject_id: string;
  readonly lesson_date: string;
  readonly start_minutes: number;
  readonly teacher_id: string | null;
}

/** The clock of a request in a branch: the moment, the time zone and today. */
export async function clockOf(
  transaction: Transaction,
  branchId: string,
): Promise<{ now: Date; timeZone: string; today: string }> {
  const branch = await transaction
    .selectFrom('branches')
    .select('time_zone')
    .where('id', '=', branchId)
    .executeTakeFirstOrThrow();
  const now = await transactionMoment(transaction);
  return { now, timeZone: branch.time_zone, today: schoolDateOf(now, branch.time_zone) };
}

/** The academic year of the branch holding `day`, not closed; `null` when none. */
export async function openYearOn(
  transaction: Transaction,
  branchId: string,
  day: string,
  closedToo = false,
): Promise<{ id: string; startDate: string; endDate: string } | null> {
  const year = await transaction
    .selectFrom('academic_years')
    .select([
      'id',
      sql<string>`start_date::text`.as('start_date'),
      sql<string>`end_date::text`.as('end_date'),
      'status',
    ])
    .where('branch_id', '=', branchId)
    .where('start_date', '<=', day)
    .where('end_date', '>=', day)
    .executeTakeFirst();
  if (year === undefined || (year.status === 'closed' && !closedToo)) return null;
  return { id: year.id, startDate: year.start_date, endDate: year.end_date };
}

/** The lessons of the branch from `from` to `to` that have started and are not cancelled. */
export function startedLessons(
  transaction: Transaction,
  branchId: string,
  from: string,
  to: string,
  now: Date,
  timeZone: string,
) {
  return (
    transaction
      .selectFrom('lessons')
      .select([
        'lessons.id',
        'lessons.subject_id',
        sql<string>`lessons.lesson_date::text`.as('lesson_date'),
        sql<number>`(extract(epoch from (lessons.starts_at at time zone ${timeZone})::time) / 60)::int`.as(
          'start_minutes',
        ),
        'lessons.teacher_id',
      ])
      .where('lessons.branch_id', '=', branchId)
      .where('lessons.lesson_date', '>=', from)
      .where('lessons.lesson_date', '<=', to)
      .where('lessons.starts_at', '<=', now)
      .where('lessons.cancel_cause', 'is', null)
      // Task 11.61: a comments-only lesson has no status (`07`, Comments-only journals).
      .where(notCommentsOnly())
  );
}

/** The statuses, who each lesson counts for, and the journals of candidate lessons. */
export async function statusesOf(
  transaction: Transaction,
  branchId: string,
  rows: readonly CandidateRow[],
  now: Date,
  /** Task 9.3b-1: the reports read the prepared lesson facts and say how fresh they are. */
  freshness?: Freshness,
): Promise<{
  statuses: Map<string, LessonStatusRow>;
  counted: Map<string, string | null>;
  journals: Map<string, JournalRow>;
}> {
  const ids = rows.map((row) => row.id);
  const statuses =
    freshness === undefined
      ? await lessonStatuses(transaction, branchId, ids, now)
      : await preparedLessonStatuses({ transaction, branchId, now }, ids, freshness);
  const counted = await lessonsCounted(
    transaction,
    branchId,
    rows.map((row) => ({
      id: row.id,
      journalId: statuses.get(row.id)?.journalId ?? null,
      date: row.lesson_date,
      teacherId: row.teacher_id,
    })),
  );
  const journalIds = [
    ...new Set(
      [...statuses.values()].flatMap((one) => (one.journalId === null ? [] : [one.journalId])),
    ),
  ];
  const journals = new Map(
    (await journalRows(transaction, branchId, { journalIds })).map((one) => [one.id, one]),
  );
  return { statuses, counted, journals };
}

/** A lesson as a line names it (`statusLessonSchema`), with the subject of a lesson outside every journal. */
export async function describer(
  transaction: Transaction,
  rows: readonly CandidateRow[],
  statuses: ReadonlyMap<string, LessonStatusRow>,
  journals: ReadonlyMap<string, JournalRow>,
): Promise<(row: CandidateRow) => Record<string, unknown>> {
  const loose = rows.filter((row) => !journals.has(statuses.get(row.id)?.journalId ?? ''));
  const subjects =
    loose.length === 0
      ? []
      : await transaction
          .selectFrom('subjects')
          .select(['id', 'name_uz', 'name_ru', 'name_en', 'colour'])
          .where('id', 'in', [...new Set(loose.map((row) => row.subject_id))])
          .execute();
  const subjectById = new Map(subjects.map((one) => [one.id, one]));
  return (row) => {
    const journal = journals.get(statuses.get(row.id)?.journalId ?? '');
    const subject = subjectById.get(row.subject_id);
    return {
      id: row.id,
      journalId: journal?.id ?? null,
      date: row.lesson_date,
      start: row.start_minutes,
      unit: journal === undefined ? null : unitOf(journal),
      subject:
        journal !== undefined
          ? subjectOf(journal)
          : {
              id: row.subject_id,
              names: {
                uz: subject?.name_uz ?? '',
                ru: subject?.name_ru ?? '',
                en: subject?.name_en ?? '',
              },
              colour: subject?.colour ?? '',
            },
    };
  };
}

/** A lesson as a reminder line names it (`statusLessonSchema` less its status). */
export interface OwnLesson {
  readonly id: string;
  readonly journalId: string | null;
  readonly date: string;
  readonly start: number;
  readonly unit: ReturnType<typeof unitOf> | null;
  readonly subject: ReturnType<typeof subjectOf>;
}

/** What `ownUnfinished` reads in one branch. */
export interface OwnUnfinished {
  readonly today: string;
  readonly now: Date;
  readonly timeZone: string;
  /** The held lessons of the open year up to now that count for the person, with their facts. */
  readonly lessons: readonly { readonly lesson: OwnLesson; readonly row: LessonStatusRow }[];
  /** The rating exams of the journals the person owns today whose scores are missing. */
  readonly ratings: readonly RatingReminder<{
    id: string;
    unit: ReturnType<typeof unitOf>;
    subject: ReturnType<typeof subjectOf>;
  }>[];
}

/**
 * The person's own held lessons in one branch, read in that branch's transaction with its
 * clock and open year (`06`, Teachers who work in several branches: edit periods follow the
 * branch of the lesson): the lessons of the open year up to now that count for the person,
 * or that are assigned to the person as orphan lessons; and the rating exams of the journals
 * the person owns today. `null` when the account has no staff record here or no year is open.
 */
export async function ownUnfinished(
  transaction: Transaction,
  branchId: string,
  accountId: string,
): Promise<OwnUnfinished | null> {
  const { now, timeZone, today } = await clockOf(transaction, branchId);
  const staffId = await ownStaffOf(transaction, accountId);
  const year = await openYearOn(transaction, branchId, today);
  if (staffId === null || year === null) return null;
  const acting = await transaction
    .selectFrom('journal_acting_teachers')
    .innerJoin('journals', 'journals.id', 'journal_acting_teachers.journal_id')
    .select(['journals.subject_id', 'journals.class_id', 'journals.group_id'])
    .where('journal_acting_teachers.person_id', '=', staffId)
    .where('journals.academic_year_id', '=', year.id)
    .execute();
  const assigned = (
    await transaction
      .selectFrom('journal_orphan_assignments')
      .select('lesson_id')
      .where('staff_id', '=', staffId)
      .where('withdrawn_at', 'is', null)
      .where('assigned_at', '<=', now)
      .where('open_until', '>', now)
      .execute()
  ).map((row) => row.lesson_id);
  const rows: CandidateRow[] = await startedLessons(
    transaction,
    branchId,
    year.startDate,
    today,
    now,
    timeZone,
  )
    .where((eb) =>
      eb.or([
        eb('lessons.teacher_id', '=', staffId),
        ...(assigned.length === 0 ? [] : [eb('lessons.id', 'in', assigned)]),
        ...acting.map((one) =>
          eb.and([
            eb('lessons.subject_id', '=', one.subject_id),
            one.class_id === null
              ? eb('lessons.group_id', '=', one.group_id)
              : eb('lessons.class_id', '=', one.class_id),
          ]),
        ),
      ]),
    )
    .execute();
  const { statuses, counted, journals } = await statusesOf(transaction, branchId, rows, now);
  const assignedSet = new Set(assigned);
  const own = rows.filter((row) => counted.get(row.id) === staffId || assignedSet.has(row.id));
  const describe = await describer(transaction, own, statuses, journals);
  const lessons = own.flatMap((row) => {
    const status = statuses.get(row.id);
    return status === undefined
      ? []
      : [{ lesson: describe(row) as unknown as OwnLesson, row: status }];
  });
  // The rating exams of the journals the person owns today (`07`: the teacher enters them).
  const ownedJournals = [...new Set(own.flatMap((row) => statuses.get(row.id)?.journalId ?? []))];
  const facts = await ownerFactsOf(
    transaction,
    branchId,
    await journalKeysOf(transaction, branchId, ownedJournals),
  );
  const ratings: OwnUnfinished['ratings'][number][] = [];
  for (const journalId of ownedJournals) {
    const owner = ownerOn(
      facts.runs.get(journalId) ?? [],
      facts.periods.get(journalId) ?? [],
      facts.out,
      today,
    );
    const journal = journals.get(journalId);
    if (
      journal === undefined ||
      owner === null ||
      owner.kind === 'none' ||
      owner.staffId !== staffId
    ) {
      continue;
    }
    const rated = await ratingReminder(transaction, journal, today, (one) => ({
      id: one.id,
      unit: unitOf(one),
      subject: subjectOf(one),
    }));
    if (rated !== null) ratings.push(rated);
  }
  return { today, now, timeZone, lessons, ratings };
}
