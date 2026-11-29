import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions, type Transaction } from '../../database/transactions.js';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { MembersKit, groupMemberValues, memberValues } from '../../testing/members-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

const CHECK_VIOLATION = '23514';

/** Wednesday 14 October 2026, 10:00 in Tashkent. */
const NOW = '2026-10-14T10:00:00+05:00';

/** The error a promise was refused with, or a failure when it was not refused. */
async function refusal(work: Promise<unknown>): Promise<{ code?: string; constraint?: string }> {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; constraint?: string };
  }
  throw new Error('The database did not refuse it.');
}

// The rules of groups on the class side that the database itself keeps
// (db/migrations/0049, task 3.2c, pull request #93): "A class membership
// cannot be saved without a group for every split or group subject of that
// class, from the same date" (edge/students-classes-groups, first row),
// checked at the commit of every insert of a class row over every day it
// holds (decision 1); `group_placement_gaps`, the check task 3.4 calls
// ("Every student of the classes involved must be in exactly one group for
// that subject", 05; decision 8); `class_group_subjects` (decision 5); the
// causes of a row given back and its review tag (decision 4). All names are
// invented.
describe('groups on the class side in the database', () => {
  let database: TestDatabase;
  let transactions: Transactions;
  let classes: ClassesKit;
  let members: MembersKit;
  let north: string;
  let south: string;
  let northYear: string;
  let southYear: string;
  let maths: string;
  let english: string;

  const inBranch = <T>(branch: string, work: (transaction: Transaction) => Promise<T>) =>
    transactions.run([branch], work);

  /** The gaps as the application reads them, in a transaction of the branch. */
  const gaps = (branch: string, classIds: readonly string[], subject: string, from: string) =>
    inBranch(branch, async (transaction) => {
      const found = await sql<{ student_id: string; class_id: string; first_day: string }>`
        select student_id, class_id, first_day::text as first_day
        from group_placement_gaps(${sql.val(classIds)}::uuid[], ${subject}::uuid, ${from}::date)
      `.execute(transaction);
      return found.rows;
    });

  const subjectsOf = (classId: string) =>
    inBranch(north, async (transaction) => {
      const found = await sql<{ subject: string }>`
        select class_group_subjects(${classId}::uuid) as subject
      `.execute(transaction);
      return found.rows.map((row) => row.subject).sort();
    });

  /** A student of the class from `from`, written before any group draws from it. */
  async function pupil(classId: string, from = '2026-09-01', until?: string) {
    const student = await members.student(north, { startsOn: '2026-09-01' });
    const row = await members.member({
      branch: north,
      classId,
      studentId: student,
      from,
      ...(until === undefined ? {} : { ownUntil: until }),
    });
    return { student, row };
  }

  /** A group row as the application writes it, in a transaction of the branch. */
  const groupRow = (
    groupId: string,
    subjectId: string,
    studentId: string,
    from: string,
    until = '2027-06-01',
  ) =>
    inBranch(north, (transaction) =>
      members.groupMember(
        { branch: north, groupId, subjectId, studentId, from, ownUntil: until },
        transaction,
      ),
    );

  /** A class row and the group rows given, in one transaction of the migrator. */
  const together = (
    classRow: Parameters<typeof memberValues>[0],
    groupRows: readonly Parameters<typeof groupMemberValues>[0][],
    later: (transaction: Transaction) => Promise<void> = () => Promise.resolve(),
  ) =>
    database.migrator.transaction().execute(async (transaction) => {
      await transaction.insertInto('class_memberships').values(memberValues(classRow)).execute();
      for (const row of groupRows) {
        await transaction.insertInto('group_memberships').values(groupMemberValues(row)).execute();
      }
      await later(transaction);
    });

  beforeAll(async () => {
    database = await createTestDatabase();
    transactions = new Transactions(database.app, new FixedClock(NOW));
    classes = new ClassesKit(database.migrator);
    north = await insertBranch(database.migrator, 'North');
    south = await insertBranch(database.migrator, 'South');
    northYear = await classes.year(north);
    southYear = await classes.year(south);
    maths = await classes.subject({ grades: [7, 8] });
    english = await classes.subject({ grades: [7, 8], languageRule: false });
    members = new MembersKit(database.migrator, await classes.account());
  });

  afterAll(async () => {
    await database.destroy();
  });

  describe('group_placement_gaps', () => {
    it('lists a student with no group row of the subject from the date, not a placed one', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      const unplaced = await pupil(oxford);
      const placed = await pupil(oxford);
      const group = await classes.group(north, northYear, maths, [oxford]);
      await groupRow(group, maths, placed.student, '2026-09-01');
      expect(await gaps(north, [oxford], maths, '2026-10-12')).toEqual([
        { student_id: unplaced.student, class_id: oxford, first_day: '2026-10-12' },
      ]);
      // Another subject: both are missing it.
      expect((await gaps(north, [oxford], english, '2026-10-12')).length).toBe(2);
    });

    it('finds the first day without a group: after a row that ends early, before one that starts late', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      const endsEarly = await pupil(oxford);
      const startsLate = await pupil(oxford);
      const group = await classes.group(north, northYear, maths, [oxford]);
      await groupRow(group, maths, endsEarly.student, '2026-09-01', '2026-11-02');
      await groupRow(group, maths, startsLate.student, '2026-11-02');
      expect(await gaps(north, [oxford], maths, '2026-10-12')).toEqual([
        { student_id: endsEarly.student, class_id: oxford, first_day: '2026-11-02' },
        { student_id: startsLate.student, class_id: oxford, first_day: '2026-10-12' },
      ]);
    });

    it('counts a withdrawn group row as none', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      const planned = await pupil(oxford, '2026-11-02');
      const group = await classes.group(north, northYear, maths, [oxford]);
      const row = await groupRow(group, maths, planned.student, '2026-11-02');
      await inBranch(north, (transaction) =>
        transaction
          .updateTable('group_memberships')
          .set({ valid_until: '2026-11-02', ended_by: 'withdrawn' })
          .where('id', '=', row)
          .execute(),
      );
      expect(await gaps(north, [oxford], maths, '2026-10-12')).toEqual([
        { student_id: planned.student, class_id: oxford, first_day: '2026-11-02' },
      ]);
    });

    it('reads only class rows with days after the date, of the classes named', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      const yale = await classes.schoolClass(north, northYear);
      const gone = await pupil(oxford, '2026-09-01', '2026-10-01');
      const later = await pupil(yale, '2026-11-02');
      await classes.group(north, northYear, maths, [oxford, yale]);
      expect(await gaps(north, [oxford], maths, '2026-10-12')).toEqual([]);
      expect(await gaps(north, [oxford, yale], maths, '2026-10-12')).toEqual([
        { student_id: later.student, class_id: yale, first_day: '2026-11-02' },
      ]);
      // The day before the first class row ended, it is a gap.
      expect(await gaps(north, [oxford], maths, '2026-09-30')).toEqual([
        { student_id: gone.student, class_id: oxford, first_day: '2026-09-30' },
      ]);
    });

    it('sees no class of another branch: the branch filter applies', async () => {
      const southClass = await classes.schoolClass(south, southYear);
      const student = await members.student(south, { startsOn: '2026-09-01' });
      await members.member({
        branch: south,
        classId: southClass,
        studentId: student,
        from: '2026-09-01',
      });
      expect(await gaps(north, [southClass], maths, '2026-10-12')).toEqual([]);
      expect(await gaps(south, [southClass], maths, '2026-10-12')).toHaveLength(1);
    });
  });

  describe('class_group_subjects', () => {
    it('names the subjects of the active groups that draw from the class, a split and a group across classes', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      const yale = await classes.schoolClass(north, northYear);
      expect(await subjectsOf(oxford)).toEqual([]);
      await classes.group(north, northYear, maths, [oxford]);
      await classes.group(north, northYear, maths, [oxford]);
      const across = await classes.group(north, northYear, english, [oxford, yale]);
      expect(await subjectsOf(oxford)).toEqual([maths, english].sort());
      expect(await subjectsOf(yale)).toEqual([english]);
      await database.migrator
        .updateTable('groups')
        .set({ archived_at: new Date('2026-10-01T00:00:00+05:00') })
        .where('id', '=', across)
        .execute();
      expect(await subjectsOf(yale)).toEqual([]);
    });

    it('does not mix the classes of another year', async () => {
      const nextYear = await classes.year(north, 'planned', '2027-09-01', '2028-05-31');
      const now = await classes.schoolClass(north, northYear);
      const next = await classes.schoolClass(north, nextYear);
      await classes.group(north, northYear, maths, [now]);
      expect(await subjectsOf(now)).toEqual([maths]);
      expect(await subjectsOf(next)).toEqual([]);
      await classes.group(north, nextYear, english, [next]);
      expect(await subjectsOf(now)).toEqual([maths]);
      expect(await subjectsOf(next)).toEqual([english]);
    });
  });

  // Task 11.29, decision 1 (Look first, the requirement changed): "When a class membership is
  // saved, every split or group subject of that class that binds the student is answered from
  // the same date: a group chosen, the smallest suitable one, or "Not placed yet"" and "A subject
  // that a full exemption in force covers needs no group" (edge/students-classes-groups, first
  // row, 29 November 2026). The commit check of 0049 went (0193); the paths answer each subject.
  describe('a class row with a binding subject in no group (task 11.29)', () => {
    it('saves a class row of a class split for a subject without a group row: "Not placed yet"', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      await classes.group(north, northYear, maths, [oxford]);
      const student = await members.student(north, { startsOn: '2026-09-01' });
      await members.member({
        branch: north,
        classId: oxford,
        studentId: student,
        from: '2026-10-12',
      });
      // Not placed: listed by the gaps from the class row's first day.
      expect(await gaps(north, [oxford], maths, '2026-10-12')).toEqual([
        { student_id: student, class_id: oxford, first_day: '2026-10-12' },
      ]);
    });

    it('saves a class row feeding two subjects with only one placed, and a return row with none', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      const mathsGroup = await classes.group(north, northYear, maths, [oxford]);
      await classes.group(north, northYear, english, [oxford]);
      const student = await members.student(north, { startsOn: '2026-09-01' });
      await together({ branch: north, classId: oxford, studentId: student, from: '2026-10-12' }, [
        {
          branch: north,
          groupId: mathsGroup,
          subjectId: maths,
          studentId: student,
          from: '2026-10-12',
        },
      ]);
      expect(await gaps(north, [oxford], maths, '2026-10-12')).toEqual([]);
      expect(await gaps(north, [oxford], english, '2026-10-12')).toEqual([
        { student_id: student, class_id: oxford, first_day: '2026-10-12' },
      ]);
      const back = await members.student(north, { startsOn: '2026-09-01' });
      await members.member({
        branch: north,
        classId: oxford,
        studentId: back,
        from: '2026-10-12',
        cause: 'return',
      });
    });
  });

  // Task 11.29, decision 2 (Look first): the days of a full exemption that covers the subject
  // are not gaps (proposal, section 4, Counters); a temporary one, a voided one or one of
  // another subject leaves them gaps.
  describe('group_placement_gaps with exemptions (task 11.29)', () => {
    const account = () => classes.account();
    async function exemption(input: {
      student: string;
      kind: 'full' | 'temporary';
      from: string;
      until: string;
      subjects?: readonly string[];
      voided?: boolean;
      /** A full exemption ended early ("End" from a date), as the service writes it. */
      endsOn?: string;
    }) {
      const granter = await account();
      await inBranch(north, async (transaction) => {
        await transaction
          .insertInto('audit_log')
          .values({ occurred_at: new Date(NOW), branch_id: north, action: 'test.exemptions' })
          .execute();
        const row = await transaction
          .insertInto('exemptions')
          .values({
            branch_id: north,
            student_id: input.student,
            year_id: northYear,
            batch_id: '019a0000-0000-7000-8000-000000000193',
            kind: input.kind,
            all_subjects: input.subjects === undefined,
            start_date: input.from,
            end_date: input.until,
            category: 'illness',
            detail: 'A certificate from the clinic',
            granted_by: granter,
            granted_at: new Date(0),
            version: 0,
            changed_at: new Date(0),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        for (const subject of input.subjects ?? []) {
          await transaction
            .insertInto('exemption_subjects')
            .values({ branch_id: north, exemption_id: row.id, subject_id: subject })
            .execute();
        }
        if (input.endsOn !== undefined) {
          await transaction
            .updateTable('exemptions')
            .set({ end_date: input.endsOn, end_cause: 'end' })
            .where('id', '=', row.id)
            .execute();
        }
        if (input.voided === true) {
          await transaction
            .updateTable('exemptions')
            .set({
              voided_at: new Date(0),
              voided_by: granter,
              void_cause: 'error',
              void_reason: 'Entered for the wrong student',
            })
            .where('id', '=', row.id)
            .execute();
        }
      });
    }

    it('leaves out the days of a full exemption of the subject, and of all subjects', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      await classes.group(north, northYear, english, [oxford]);
      const chosen = await pupil(oxford);
      const all = await pupil(oxford);
      const part = await pupil(oxford);
      await exemption({
        student: chosen.student,
        kind: 'full',
        from: '2026-09-01',
        until: '2027-05-31',
        subjects: [english],
      });
      await exemption({
        student: all.student,
        kind: 'full',
        from: '2026-09-01',
        until: '2027-05-31',
      });
      // Exempt to 9 February: not placed from 10 February.
      await exemption({
        student: part.student,
        kind: 'full',
        from: '2026-09-01',
        until: '2027-05-31',
        endsOn: '2027-02-09',
        subjects: [english],
      });
      expect(await gaps(north, [oxford], english, '2026-10-12')).toEqual([
        { student_id: part.student, class_id: oxford, first_day: '2027-02-10' },
      ]);
    });

    it("keeps the gaps of a temporary, a voided or another subject's full exemption", async () => {
      const oxford = await classes.schoolClass(north, northYear);
      await classes.group(north, northYear, english, [oxford]);
      const temporary = await pupil(oxford);
      const voided = await pupil(oxford);
      const other = await pupil(oxford);
      await exemption({
        student: temporary.student,
        kind: 'temporary',
        from: '2026-09-01',
        until: '2027-05-31',
      });
      await exemption({
        student: voided.student,
        kind: 'full',
        from: '2026-09-01',
        until: '2027-05-31',
        voided: true,
      });
      await exemption({
        student: other.student,
        kind: 'full',
        from: '2026-09-01',
        until: '2027-05-31',
        subjects: [maths],
      });
      expect(
        (await gaps(north, [oxford], english, '2026-10-12')).map((one) => one.student_id).sort(),
      ).toEqual([temporary.student, voided.student, other.student].sort());
    });
  });

  describe('class_group_subjects and a group that comes later', () => {
    it('refuses nothing when the group comes later: a group created, a class added, a group archived', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      const yale = await classes.schoolClass(north, northYear);
      const first = await pupil(oxford);
      // A group created in a later transaction.
      const group = await classes.group(north, northYear, maths, [oxford]);
      // A class added to a group that holds members.
      const second = await pupil(yale);
      const across = await classes.group(north, northYear, english, [yale]);
      await groupRow(across, english, second.student, '2026-09-01');
      await database.migrator
        .insertInto('group_classes')
        .values({ group_id: across, class_id: oxford, branch_id: north })
        .execute();
      // A class with no group lets its rows in.
      const harvard = await classes.schoolClass(north, northYear);
      await pupil(harvard);
      expect(
        (await gaps(north, [oxford], maths, '2026-10-12')).map((one) => one.student_id),
      ).toEqual([first.student]);
      // An archive of a group whose rows ended.
      await database.migrator
        .updateTable('groups')
        .set({ archived_at: new Date('2026-10-01T00:00:00+05:00') })
        .where('id', '=', group)
        .execute();
      expect(await subjectsOf(oxford)).toEqual([english]);
    });

    it('lets in a class row with no days, and a class row of a class with no group', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      await classes.group(north, northYear, maths, [oxford]);
      const student = await members.student(north, { startsOn: '2026-09-01' });
      const leaving = await members.leaving(database.migrator, north, student, '2026-11-02');
      // A planned row written already emptied by a scheduled leaving (3.1b).
      await members.member({
        branch: north,
        classId: oxford,
        studentId: student,
        from: '2026-11-02',
        until: '2026-11-02',
        endedBy: 'leaving',
        leavingId: leaving,
      });
    });
  });

  describe('the causes of a row given back', () => {
    it('lets a cancel or an undo give back a row with its review tag, not a placement by hand', async () => {
      const oxford = await classes.schoolClass(north, northYear);
      const group = await classes.group(north, northYear, maths, [oxford]);
      for (const cause of ['cancel', 'undo', 'automatic'] as const) {
        const student = await members.student(north, { startsOn: '2026-09-01' });
        await database.migrator.transaction().execute(async (transaction) => {
          await transaction
            .insertInto('class_memberships')
            .values(
              memberValues({
                branch: north,
                classId: oxford,
                studentId: student,
                from: '2026-10-12',
              }),
            )
            .execute();
          await transaction
            .insertInto('group_memberships')
            .values({
              ...groupMemberValues({
                branch: north,
                groupId: group,
                subjectId: maths,
                studentId: student,
                from: '2026-10-12',
              }),
              cause,
              review: true,
            })
            .execute();
        });
      }
      const student = await members.student(north, { startsOn: '2026-09-01' });
      const failure = await refusal(
        database.migrator.transaction().execute(async (transaction) => {
          await transaction
            .insertInto('class_memberships')
            .values(
              memberValues({
                branch: north,
                classId: oxford,
                studentId: student,
                from: '2026-10-12',
              }),
            )
            .execute();
          await transaction
            .insertInto('group_memberships')
            .values({
              ...groupMemberValues({
                branch: north,
                groupId: group,
                subjectId: maths,
                studentId: student,
                from: '2026-10-12',
              }),
              cause: 'placement',
              review: true,
            })
            .execute();
        }),
      );
      expect(failure).toMatchObject({ constraint: 'group_memberships_review' });
      expect(
        await refusal(
          database.migrator
            .insertInto('group_memberships')
            .values({
              ...groupMemberValues({
                branch: north,
                groupId: group,
                subjectId: maths,
                studentId: student,
                from: '2026-10-12',
              }),
              // Task 3.3a (decision 12 of pull request #95) made `transfer` a cause;
              // a cause no task names is still refused.
              cause: 'merge',
            })
            .execute(),
        ),
      ).toMatchObject({ constraint: 'group_memberships_cause_check' });
    });
  });
});
