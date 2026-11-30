import {
  outcomeForYear,
  studentQuarterOutcome,
  yearResult,
  type StudentQuarterInput,
} from '@sodiq/calc';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { CellsKit } from '../../testing/cells-kit.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';
import { flaggedIn } from '../results/closing-results.js';
import { quarterOutcomes } from '../results/quarter-outcomes.js';
import { subjectQuarterLessons } from './subject-quarter-lessons.js';

const NOW = '2026-11-02T10:00:00+05:00';

// Task 11.29, pull request #415: docs/spec/07-journal.md, Exemptions ("A student in no group of a
// subject is in none of its journals"; "Exempt"; "Not placed, not exempt"); the owner's
// approval of calculation version 10 (29 November 2026). The stretches in no group the results
// read (`noGroup`), and the outcome `packages/calc` gives from them. All names are invented.
describe('a student in no group of a subject, in the results', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let cells: CellsKit;
  let north: string;
  let year: string;
  let quarter: { id: string; startDate: string; endDate: string };

  beforeAll(async () => {
    database = await createTestDatabase();
    transactions = new Transactions(database.app, new FixedClock(NOW));
    cells = await CellsKit.create(database.migrator);
    north = await insertBranch(database.migrator, 'North');
    year = (await cells.lessons.year(north)).year;
  });

  afterAll(async () => {
    await database.destroy();
  });

  /** A class with one student from 1 September, a group of the subject of it with a lesson. */
  async function scene() {
    const classId = await cells.lessons.load.classes.schoolClass(north, year, { grade: 7 });
    const [student = ''] = await cells.lessons.pupils(north, classId, 1);
    const groupId = await cells.lessons.load.classes.group(north, year, cells.subject, [classId]);
    const lesson = await cells.groupLesson(north, year, groupId, '2026-10-05');
    const row = await database.migrator
      .selectFrom('quarters')
      .select(['id', 'start_date', 'end_date'])
      .where('academic_year_id', '=', year)
      .where('number', '=', 1)
      .executeTakeFirstOrThrow();
    quarter = { id: row.id, startDate: String(row.start_date), endDate: String(row.end_date) };
    return { classId, student, groupId, lesson };
  }

  const read = (studentId: string) =>
    transactions.run([north], async (transaction) =>
      (
        await subjectQuarterLessons(transaction, {
          branchId: north,
          timeZone: 'Asia/Tashkent',
          now: new Date(NOW),
          academicYearId: year,
          subjectId: cells.subject,
          quarter,
          studentIds: [studentId],
        })
      ).get(studentId),
    );

  const outcomeOf = (found: Awaited<ReturnType<typeof read>>) => {
    if (found === undefined) throw new Error('Nothing read.');
    const input: StudentQuarterInput = {
      weights: { attendance: 20, classwork: 40, homework: 40, ratingExam: null },
      attendanceValues: { lateValue: 50, skippedValue: 0 },
      lessons: found.lessons.map((one) => one.lesson),
      ratingExam: null,
      quarterClosed: false,
      heldInJournals: found.heldInJournals,
      countsFrom: null,
      leftSubjectOn: found.leftSubjectOn,
      atLeaving: found.atLeaving,
      decision: null,
      noGroup: found.noGroup,
    };
    return studentQuarterOutcome(input);
  };

  it('reads the whole quarter in no group, not covered: "not placed, no lessons", never "Exempt", and no year number', async () => {
    const { student } = await scene();
    const found = await read(student);
    expect(found?.lessons).toEqual([]);
    expect(found?.noGroup.length).toBeGreaterThan(0);
    expect(found?.noGroup.every((span) => !span.coveredByFullExemption)).toBe(true);
    const outcome = outcomeOf(found);
    expect(outcome).toMatchObject({ kind: 'not_placed', undecided: true, flags: ['not_placed'] });
    expect(yearResult([outcomeForYear(outcome), 'no_result', 'no_result', 'no_result'])).toEqual({
      kind: 'decision_missing',
      quarters: [1],
    });
  });

  it('reads a full exemption of the subject over every day in no group: "Exempt", left out of the year', async () => {
    const { student } = await scene();
    const granter = await cells.lessons.load.classes.account();
    await transactions.run([north], async (transaction) => {
      await transaction
        .insertInto('audit_log')
        .values({ occurred_at: new Date(NOW), branch_id: north, action: 'test.exemptions' })
        .execute();
      const made = await transaction
        .insertInto('exemptions')
        .values({
          branch_id: north,
          student_id: student,
          year_id: year,
          batch_id: '019a0000-0000-7000-8000-000000000294',
          kind: 'full',
          all_subjects: true,
          start_date: '2026-09-01',
          end_date: '2027-05-31',
          category: 'illness',
          detail: 'A certificate from the clinic',
          granted_by: granter,
          granted_at: new Date(0),
          version: 0,
          changed_at: new Date(0),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      expect(made.id).toBeTruthy();
    });
    const found = await read(student);
    expect(found?.noGroup.length).toBeGreaterThan(0);
    expect(found?.noGroup.every((span) => span.coveredByFullExemption)).toBe(true);
    const outcome = outcomeOf(found);
    expect(outcome).toMatchObject({ kind: 'exempt', cause: 'exempt_in_no_group' });
    expect(outcomeForYear(outcome)).toBe('exempt');
  });

  it('reads a student taken out of the group for part of the quarter as "not placed from … to …", not "left the subject"', async () => {
    const { student, groupId } = await scene();
    const member = await cells.lessons.members.groupMember({
      branch: north,
      groupId,
      subjectId: cells.subject,
      studentId: student,
      from: '2026-09-01',
    });
    await transactions.run([north], async (transaction) => {
      await transaction
        .insertInto('audit_log')
        .values({ occurred_at: new Date(NOW), branch_id: north, action: 'test.take_out' })
        .execute();
      await transaction
        .updateTable('group_memberships')
        .set({ valid_until: '2026-10-12', ended_by: 'taken_out' })
        .where('id', '=', member)
        .execute();
    });
    const found = await read(student);
    expect(found?.leftSubjectOn).toBeNull();
    expect(found?.noGroup).toEqual([
      expect.objectContaining({ from: '2026-10-12', coveredByFullExemption: false }),
    ]);
  });

  // 07, Exemptions: "is listed on the closing checklist as "not placed, no lessons", and the
  // quarter cannot be closed until the Academic Vice Principal decides it … or "Not assessed""
  // (an undecided item of the checklist blocks the close).
  it("lists a student in no group all quarter on the checklist under the group's journal, undecided, taking only Not assessed", async () => {
    const { student, groupId } = await scene();
    const journal = await database.migrator
      .insertInto('journals')
      .values({
        branch_id: north,
        academic_year_id: year,
        group_id: groupId,
        subject_id: cells.subject,
        runs: sql`'{[2026-09-01,)}'::datemultirange`,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

    // The weights of the subject in the quarter: written once for the file (the spec review of
    // the code, should-fix 1: written, never "if it can be"; no other test of the file writes them).
    await database.migrator
      .insertInto('subject_quarter_weights')
      .values({
        subject_id: cells.subject,
        branch_id: north,
        quarter_id: quarter.id,
        attendance: 20,
        classwork: 40,
        homework: 40,
        rating_exam: null,
      })
      .execute();
    const flagged = await transactions.run([north], async (transaction) =>
      flaggedIn(
        (
          await quarterOutcomes(transaction, {
            branchId: north,
            timeZone: 'Asia/Tashkent',
            now: new Date(NOW),
            quarter: { ...quarter, number: 1, academicYearId: year },
            subjectIds: [cells.subject],
          })
        ).journals,
      ),
    );
    const row = flagged.find((one) => one.studentId === student);
    expect(row).toMatchObject({
      journalId: journal.id,
      row: { flags: ['not_placed'], decision: null, allowed: ['not_assessed'] },
    });
  });

  // The review of the code, round 1, finding 2: a student who moved in the quarter, in no group
  // of the subject in either class, is listed once, under the journal of the later class's first
  // group, as the Results tab reads it (setJournalSpan).
  it('lists a student in no group in two classes of the quarter once, under the later class', async () => {
    const yale = await cells.lessons.load.classes.schoolClass(north, year, { grade: 7 });
    const harvard = await cells.lessons.load.classes.schoolClass(north, year, { grade: 7 });
    const student = await cells.lessons.members.student(north, { startsOn: '2026-09-01' });
    await cells.lessons.members.member({
      branch: north,
      classId: yale,
      studentId: student,
      from: '2026-09-01',
      until: '2026-10-15',
      ownUntil: '2026-10-15',
    });
    await cells.lessons.members.member({
      branch: north,
      classId: harvard,
      studentId: student,
      from: '2026-10-15',
    });
    const journals: string[] = [];
    for (const [classId, date] of [
      [yale, '2026-10-05'],
      [harvard, '2026-10-19'],
    ] as const) {
      const groupId = await cells.lessons.load.classes.group(north, year, cells.subject, [classId]);
      await cells.groupLesson(north, year, groupId, date);
      const made = await database.migrator
        .insertInto('journals')
        .values({
          branch_id: north,
          academic_year_id: year,
          group_id: groupId,
          subject_id: cells.subject,
          runs: sql`'{[2026-09-01,)}'::datemultirange`,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      journals.push(made.id);
    }
    const row = await database.migrator
      .selectFrom('quarters')
      .select(['id', 'start_date', 'end_date'])
      .where('academic_year_id', '=', year)
      .where('number', '=', 1)
      .executeTakeFirstOrThrow();
    const flagged = await transactions.run([north], async (transaction) =>
      flaggedIn(
        (
          await quarterOutcomes(transaction, {
            branchId: north,
            timeZone: 'Asia/Tashkent',
            now: new Date(NOW),
            quarter: {
              id: row.id,
              number: 1,
              academicYearId: year,
              startDate: String(row.start_date),
              endDate: String(row.end_date),
            },
            subjectIds: [cells.subject],
          })
        ).journals,
      ),
    );
    expect(flagged.filter((one) => one.studentId === student).map((one) => one.journalId)).toEqual([
      journals[1],
    ]);
  });
});
