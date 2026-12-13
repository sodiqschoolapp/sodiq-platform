import { Injectable } from '@nestjs/common';
import type { AttendanceCell } from '@sodiq/calc';
import {
  portalAttendanceWeekSchema,
  portalGradesSchema,
  subjectColourSchema,
  type PortalAttendanceWeek,
  type PortalGrades,
  type PortalMark,
  type PortalScore,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { StudentResultsService } from '../results/student-results.service.js';
import { lessonNotes, lessonTimes } from './portal-grades.query.js';
import { journalRows, slotNumbers } from '../journal/journal-grid.query.js';
import { attendanceCellOf, attendanceCounts } from './family-attendance.js';
import {
  pastAttendanceOf,
  pastMarkBranches,
  pastWorksOf,
  type PastWorkRow,
} from './portal-past-marks.query.js';
import { portalOutcomeOf, portalYearOf } from './portal-outcomes.js';
import { childWeekScope, inSpan, portalChild } from './portal-scope.js';

/** A comment "visible to parents" with a body, by its target (decision 8). */
interface ParentsComment {
  readonly target: string;
  readonly lessonId: string | null;
  readonly workId: string | null;
  readonly body: string;
}

/**
 * Marks as a family reads them (`07`, Entering data; decision 7): 4 and 5, from an exemption in
 * force and worked out on read, are both `exempt`, never an absence (`07`, Effect on totals).
 */
const markOf = (mark: number | null): PortalMark => {
  switch (mark) {
    case null:
      return 'unmarked';
    case 1:
      return 'present';
    case 2:
      return 'late';
    case 0:
      return 'absent';
    case 3:
      return 'skipped';
    default:
      return 'exempt';
  }
};

/** A past score as the Grades page lists it: the same form as the platform's, no label. */
const pastScore = (work: PastWorkRow): PortalScore => ({
  date: work.date,
  kind: work.kind,
  title: work.title,
  position: work.position,
  score: work.score,
  total: work.total,
  percent: work.percent,
  comment: null,
  savedAt: null,
  past: true,
});

/** Past works by date, lesson number, kind (classwork first) and position. */
const pastOrder = (a: PastWorkRow, b: PastWorkRow): number =>
  a.date.localeCompare(b.date) ||
  a.lessonNumber - b.lessonNumber ||
  a.kind.localeCompare(b.kind) ||
  a.position - b.position;

/**
 * The comments "visible to parents" of the child on the lessons given, and on the rating exam
 * rows of the quarter and subjects given; filtered in SQL, so a staff-only comment, a cleared
 * one and another student's never leave the database (decision 8).
 */
async function parentsComments(
  transaction: Transaction,
  studentId: string,
  lessonIds: readonly string[],
): Promise<ParentsComment[]> {
  if (lessonIds.length === 0) return [];
  const rows = await transaction
    .selectFrom('journal_comments')
    .select(['target', 'lesson_id', 'work_id', 'body'])
    .where('student_id', '=', studentId)
    .where('visibility', '=', 'parents')
    .where('body', 'is not', null)
    .where('target', 'in', ['mark', 'work', 'note'])
    .where('lesson_id', 'in', [...lessonIds])
    .execute();
  return rows.flatMap((row) =>
    row.body === null
      ? []
      : [{ target: row.target, lessonId: row.lesson_id, workId: row.work_id, body: row.body }],
  );
}

/**
 * When each score of the child on the lessons given was last saved (review of pull request #356):
 * the cell's `changed_at`, keyed by lesson and work. Read in the child's present branch; a cell
 * the row filter does not show there is left out, and its score has no moment (`null`).
 */
async function scoresSaved(
  transaction: Transaction,
  studentId: string,
  lessonIds: readonly string[],
): Promise<Map<string, string>> {
  if (lessonIds.length === 0) return new Map();
  const rows = await transaction
    .selectFrom('journal_cells')
    .select(['lesson_id', 'work_id', 'changed_at'])
    .where('student_id', '=', studentId)
    .where('work_id', 'is not', null)
    .where('lesson_id', 'in', [...lessonIds])
    .execute();
  return new Map(
    rows.map((row) => [`${row.lesson_id}|${row.work_id ?? ''}`, row.changed_at.toISOString()]),
  );
}

/**
 * The Grades and Attendance pages of the parent portal (task 11.3, pull request #296; `10`,
 * What parents see). The child scope first, on every request (`portal-scope.ts`, 404 for any
 * refusal); then every figure, score and mark from the one staff reader
 * (`StudentResultsService`, `packages/calc` behind it), read as the family of the child reads
 * it (decision 1, Look first). Nothing is calculated here: this file only picks fields and joins
 * the comments visible to parents.
 */
/**
 * Task 11.53 (`10`, Grades; `04`, Notes on a student): the notes on the child "visible to
 * parents" and not archived, in the child's present branch, written from `from` to `until`
 * (both included, by the day in the branch's time zone), newest first. Filtered in SQL: a
 * staff-only or archived note never leaves the database.
 */
async function parentsNotes(
  transaction: Transaction,
  studentId: string,
  branchId: string,
  from: string,
  until: string,
): Promise<{ date: string; body: string }[]> {
  const rows = await sql<{ date: string; body: string }>`
    select (n.written_at at time zone b.time_zone)::date::text as date, n.body
    from student_notes n
    join branches b on b.id = n.branch_id
    where n.student_id = ${studentId}::uuid
      and n.branch_id = ${branchId}::uuid
      and n.visibility = 'parents'
      and n.archived_at is null
      and (n.written_at at time zone b.time_zone)::date between ${from}::date and ${until}::date
    order by n.written_at desc, n.id desc
  `.execute(transaction);
  return rows.rows;
}

@Injectable()
export class PortalGradesService {
  constructor(
    private readonly transactions: Transactions,
    private readonly results: StudentResultsService,
  ) {}

  async grades(
    accountId: string,
    studentId: string,
    quarterId: string | undefined,
  ): Promise<PortalGrades> {
    const { child, pastBranches } = await this.transactions.run([], async (transaction) => {
      const scoped = await portalChild(transaction, accountId, studentId);
      return {
        child: scoped,
        pastBranches: await pastMarkBranches(transaction, accountId, scoped.id),
      };
    });
    // Decision 3 (Look first): the results of the child's present branch.
    const found = await this.results.familyGrades(child.branchId, child.id, quarterId);
    const quarterShown = found.quarterId;
    const closedShown = found.results.quarters.some((one) => one.id === quarterShown && one.closed);
    const lessonIds = found.lessons.flatMap((one) => one.lessons.map((lesson) => lesson.lessonId));
    const comments = await this.transactions.run([child.branchId], async (transaction) => ({
      lessons: await parentsComments(transaction, child.id, lessonIds),
      saved: await scoresSaved(transaction, child.id, lessonIds),
      rating:
        quarterShown === null
          ? []
          : await transaction
              .selectFrom('journal_comments')
              .innerJoin(
                'journal_rating_exams',
                'journal_rating_exams.id',
                'journal_comments.rating_exam_id',
              )
              .innerJoin('journals', 'journals.id', 'journal_rating_exams.journal_id')
              .select(['journals.subject_id', 'journal_comments.body'])
              .where('journal_comments.student_id', '=', child.id)
              .where('journal_comments.target', '=', 'rating')
              .where('journal_comments.visibility', '=', 'parents')
              .where('journal_comments.body', 'is not', null)
              .where('journal_rating_exams.quarter_id', '=', quarterShown)
              .orderBy('journal_comments.changed_at')
              .execute(),
    }));
    const workComment = new Map(
      comments.lessons
        .filter((one) => one.target === 'work')
        .map((one) => [`${one.lessonId ?? ''}|${one.workId ?? ''}`, one.body]),
    );
    // Task 11.26 (`10`, Past marks from before go-live): the past scores of the quarter shown stand
    // in the same lists, first (they lie before go-live), with no label; in no figure.
    const quarter = found.results.quarters.find((one) => one.id === quarterShown);
    const pastWorks =
      quarter === undefined || pastBranches.length === 0
        ? []
        : await this.transactions.run(pastBranches, (transaction) =>
            pastWorksOf(transaction, child.id, quarter.startDate, quarter.endDate, [
              'classwork',
              'homework',
            ]),
          );
    pastWorks.sort(pastOrder);
    const pastBySubject = new Map<string, PastWorkRow[]>();
    for (const work of pastWorks) {
      pastBySubject.set(work.subject.id, [...(pastBySubject.get(work.subject.id) ?? []), work]);
    }
    const subjects = [];
    for (const subject of found.results.subjects) {
      const row = subject.quarters.find((one) => one.quarterId === quarterShown);
      if (row === undefined) continue;
      const lessons = found.lessons.find((one) => one.subject.id === subject.subject.id);
      const scores: PortalScore[] = (pastBySubject.get(subject.subject.id) ?? []).map(pastScore);
      pastBySubject.delete(subject.subject.id);
      for (const lesson of lessons?.lessons ?? []) {
        for (const [kind, works] of [
          ['classwork', lesson.classworks],
          ['homework', lesson.homeworks],
        ] as const) {
          for (const work of works) {
            // An empty or "not graded" cell is no score (decision 12).
            if (work.score === null || work.percent === null) continue;
            scores.push({
              date: lesson.date,
              kind,
              title: work.title,
              position: work.position,
              score: work.score,
              total: work.total,
              percent: work.percent,
              comment: workComment.get(`${lesson.lessonId}|${work.workId}`) ?? null,
              savedAt: comments.saved.get(`${lesson.lessonId}|${work.workId}`) ?? null,
              past: false,
            });
          }
        }
      }
      subjects.push({
        subject: {
          id: subject.subject.id,
          names: subject.subject.names,
          colour: subjectColourSchema.parse(subject.subject.colour),
        },
        final: closedShown && !found.readLive.has(subject.subject.id),
        attendanceOnly: false,
        figures: {
          attendance: row.attendance,
          classwork: row.classwork,
          homework: row.homework,
          ratingExam: row.ratingExam,
          ratingShown: row.ratingShown,
          outcome: portalOutcomeOf(row.outcome),
          basedOn: row.basedOn,
          countsFrom: row.countsFrom,
          leftSubjectOn: row.leftSubjectOn,
          atLeaving: row.atLeaving,
          notPlaced: row.notPlaced.map((span) => ({ from: span.from, until: span.until })),
        },
        attendance: null,
        year: subject.year === null ? null : portalYearOf(subject.year),
        scores,
        rating: lessons?.ratingExam ?? null,
        // Only beside a rating entry the answer shows (decision 8; spec review must-fix 3).
        ratingComments:
          (lessons?.ratingExam ?? null) === null
            ? []
            : comments.rating
                .filter((one) => one.subject_id === subject.subject.id)
                .flatMap((one) => (one.body === null ? [] : [one.body])),
        commentsOnly: false,
        lessonNotes: [],
      });
    }
    // Review correction 1: an attendance-only subject with its attendance figure, no result.
    for (const subject of found.attendance.subjects) {
      const row = subject.quarters.find((one) => one.quarterId === quarterShown);
      if (row === undefined || !row.attendanceOnly) continue;
      subjects.push({
        subject: {
          id: subject.subject.id,
          names: subject.subject.names,
          colour: subjectColourSchema.parse(subject.subject.colour),
        },
        final: closedShown,
        attendanceOnly: true,
        figures: null,
        attendance: row.average,
        year: null,
        scores: [],
        rating: null,
        ratingComments: [],
        commentsOnly: false,
        lessonNotes: [],
      });
    }
    // Task 11.63 (`07`, Comments-only journals; `10`, Grades): each comments-only subject of the
    // quarter shown with the notes for a lesson visible to parents, and nothing else; its past
    // scores are not shown (`edge/journal`: "not shown"), so it gets no row of them below.
    const notes =
      quarter === undefined || found.commentsOnly.length === 0
        ? new Map<string, { date: string; body: string }[]>()
        : await this.transactions.run([child.branchId], (transaction) =>
            lessonNotes(
              transaction,
              child.id,
              found.commentsOnly.map((one) => one.id),
              quarter,
            ),
          );
    for (const subject of found.commentsOnly) {
      pastBySubject.delete(subject.id);
      subjects.push({
        subject: {
          id: subject.id,
          names: subject.names,
          colour: subjectColourSchema.parse(subject.colour),
        },
        final: closedShown,
        attendanceOnly: false,
        figures: null,
        attendance: null,
        year: null,
        scores: [],
        rating: null,
        ratingComments: [],
        commentsOnly: true,
        lessonNotes: notes.get(subject.id) ?? [],
      });
    }
    // Plan decision 16: a subject with past scores and no row of the platform in that quarter (a
    // quarter "not in the system"): its scores only, no figure.
    for (const works of pastBySubject.values()) {
      const [first] = works;
      if (first === undefined) continue;
      subjects.push({
        subject: {
          id: first.subject.id,
          names: first.subject.names,
          colour: subjectColourSchema.parse(first.subject.colour),
        },
        final: closedShown,
        attendanceOnly: false,
        figures: null,
        attendance: null,
        year: null,
        scores: works.map(pastScore),
        rating: null,
        ratingComments: [],
        commentsOnly: false,
        lessonNotes: [],
      });
    }
    subjects.sort((a, b) => a.subject.names.en.localeCompare(b.subject.names.en, 'en'));
    return portalGradesSchema.parse({
      quarters: found.results.quarters.map((quarter) => ({
        id: quarter.id,
        number: quarter.number,
        startDate: quarter.startDate,
        endDate: quarter.endDate,
        closed: quarter.closed,
        notInSystem: quarter.notInSystem,
        notOfficial: quarter.notOfficial,
      })),
      quarterId: quarterShown,
      subjects,
      notes:
        quarter === undefined
          ? []
          : await this.transactions.run([child.branchId], (transaction) =>
              parentsNotes(
                transaction,
                child.id,
                child.branchId,
                quarter.startDate,
                quarter.endDate,
              ),
            ),
    });
  }

  async attendance(
    accountId: string,
    studentId: string,
    date: string | undefined,
  ): Promise<PortalAttendanceWeek> {
    const scope = await this.transactions.run([], (transaction) =>
      childWeekScope(transaction, accountId, studentId, date),
    );
    const first = scope.dates[0] ?? scope.today;
    const last = scope.dates[scope.dates.length - 1] ?? scope.today;
    const lessons = [];
    // Task 11.46: the cells of the week's held platform lessons, counted by `packages/calc` as the
    // digest counts its period; past marks from before go-live are never counted (`10`).
    const held: AttendanceCell[] = [];
    // Task 11.26: the past marks of the week, by date, subject and lesson number, with no time.
    const pastBranches = await this.transactions.run([], (transaction) =>
      pastMarkBranches(transaction, accountId, scope.child.id),
    );
    if (pastBranches.length > 0) {
      const past = await this.transactions.run(pastBranches, (transaction) =>
        pastAttendanceOf(transaction, scope.child.id, first, last),
      );
      for (const one of past) {
        lessons.push({
          date: one.date,
          start: null,
          end: null,
          lessonNumber: one.lessonNumber,
          soat: null,
          subject: {
            id: one.subject.id,
            names: one.subject.names,
            colour: subjectColourSchema.parse(one.subject.colour),
          },
          mark: markOf(one.mark),
          comment: null,
          note: null,
        });
      }
    }
    // Each date in the branch of the child's class membership on that date (11.2 decision 6).
    for (const span of scope.spans) {
      const found = (
        await this.results.familyLessons(span.branchId, scope.child.id, first, last)
      ).filter((one) => inSpan(span, one.date));
      if (found.length === 0) continue;
      const ids = found.map((one) => one.lessonId);
      const read = await this.transactions.run([span.branchId], async (transaction) => {
        const branch = await transaction
          .selectFrom('branches')
          .select('time_zone')
          .where('id', '=', span.branchId)
          .executeTakeFirstOrThrow();
        const times = await lessonTimes(transaction, ids, branch.time_zone);
        const timeOf = new Map(times.map((row) => [row.id, row]));
        // Task 11.46: the soat of each lesson as its journal gives it (`slotNumbers`, task 11.41).
        // The journal's own grades (`journalRows`), as the journal page gives `slotNumbers`.
        const grades = new Map(
          (
            await journalRows(transaction, span.branchId, {
              journalIds: [...new Set(found.map((one) => one.journalId))],
            })
          ).flatMap((journal) =>
            journal.grades.length === 0 ? [] : [[journal.id, Math.min(...journal.grades)] as const],
          ),
        );
        const soats = new Map<string, number>();
        for (const grade of new Set(grades.values())) {
          const ofGrade = found.flatMap((one) => {
            const time = timeOf.get(one.lessonId);
            return grades.get(one.journalId) === grade && time !== undefined
              ? [{ id: one.lessonId, date: one.date, start: time.start_minutes }]
              : [];
          });
          for (const [id, soat] of await slotNumbers(transaction, span.branchId, grade, ofGrade)) {
            soats.set(id, soat);
          }
        }
        return {
          times: timeOf,
          soats,
          comments: await parentsComments(transaction, scope.child.id, ids),
        };
      });
      const commentOf = (target: string, lessonId: string) =>
        read.comments.find((one) => one.target === target && one.lessonId === lessonId)?.body ??
        null;
      for (const one of found) {
        const time = read.times.get(one.lessonId);
        if (time === undefined) continue;
        // `familyLessons` reads the held lessons only (`10`: "the lessons held").
        held.push(attendanceCellOf(one.mark));
        lessons.push({
          date: one.date,
          start: time.start_minutes,
          end: time.end_minutes,
          lessonNumber: null,
          soat: read.soats.get(one.lessonId) ?? null,
          subject: {
            id: one.subject.id,
            names: one.subject.names,
            colour: subjectColourSchema.parse(one.subject.colour),
          },
          mark: markOf(one.mark),
          comment: commentOf('mark', one.lessonId),
          note: commentOf('note', one.lessonId),
        });
      }
    }
    // A day holds platform lessons or past marks, never both (past marks lie before go-live):
    // by time, or by subject and lesson number.
    lessons.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.start ?? 0) - (b.start ?? 0) ||
        a.subject.names.en.localeCompare(b.subject.names.en, 'en') ||
        (a.lessonNumber ?? 0) - (b.lessonNumber ?? 0),
    );
    return portalAttendanceWeekSchema.parse({
      today: scope.today,
      monday: first,
      lessons,
      summary: attendanceCounts(held),
    });
  }
}
