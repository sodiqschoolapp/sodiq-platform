import { Injectable } from '@nestjs/common';
import { dailyAttendance, type AttendanceCell, type DailyAttendance } from '@sodiq/calc';
import { notCommentsOnly } from './comments-only.js';
import {
  absenceCategorySchema,
  classAttendanceSchema,
  classTutorKindSchema,
  classDisplayName,
  compareStudentNames,
  isOwnClassRole,
  lessonStateOf,
  PERMISSIONS,
  permits,
  ROLES,
  schoolDateOf,
  subjectColourSchema,
  type ClassTutorKind,
  type AbsenceReason,
  type AttendanceFigure,
  type ClassAttendance,
  type ClassAttendanceCell,
  type ClassAttendanceColumn,
  type ClassAttendanceLessonState,
  type ClassAttendanceQuery,
  type ClassAttendanceWeek,
  type Role,
} from '@sodiq/shared';
import { addDays, mondayOf, tutorRowAt, type TutorRow } from '@sodiq/timetable-rules';
import { sql } from 'kysely';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import { branchOf } from '../classes/classes.service.js';
import { closingOf } from '../setup/closed-quarters.js';
import { notFound } from '../setup/setup-refusals.js';
import { awayLessons } from '../timetable/away-read.js';
import { versionTutorMoment } from '../timetable/load-facts.js';
import { namedAccounts } from './cell-lines.query.js';
import { exemptionMarksOf } from './exemption-read.js';
import { slotNumbers } from './journal-grid.query.js';

/**
 * The Class attendance page (task 11.50; the proposed `07` text, Class attendance). Who reads, from
 * the assignments that permit the route (`access.permitting`): the Super Admin, the Principal, the
 * Academic Vice Principal and the Head Tutor every class of the branch; a Tutor or Class teacher
 * the classes of their Tutor rows in force (`tutorClassesAt`, through `CLASS_SCOPED_AREAS`).
 *
 * A cell counts (opens the card, enters "covers", the day figure and the footer) only in a held
 * lesson where the student is expected (`edge/00-definitions`; as `lesson_student_expected` of the
 * Student absences list): member of the lesson's class or group on the date, and not exempt. An
 * exempt cell shows 4 or 5 over a stored mark too (plan decision 5). Every figure comes from
 * `packages/calc` (`dailyAttendance`).
 */

/**
 * The readers of every class of the branch: the roles of `class_attendance` that are not an
 * own-class role (the owner, 5 December 2026), read from the permission table so that the table
 * stays the one source (code review should-fix 10).
 */
const WHOLE_READERS: readonly Role[] = ROLES.filter(
  (role) => !isOwnClassRole(role) && permits(PERMISSIONS, role, 'class_attendance', 'view'),
);

/** The writers of the reasons of every class: `absence_reasons` edit, not an own-class role. */
const WHOLE_WRITERS: readonly Role[] = ROLES.filter(
  (role) => !isOwnClassRole(role) && permits(PERMISSIONS, role, 'absence_reasons', 'edit'),
);

const lower = (id: string) => id.toLowerCase();

const shown = (figure: DailyAttendance): AttendanceFigure => ({
  attended: figure.attended,
  marked: figure.marked,
  unmarked: figure.unmarked,
  exempt: figure.exempt,
  percent: figure.percent === null ? null : Number(figure.percent.roundHalfUp()),
});

type Mark = 0 | 1 | 2 | 3;

const markOf = (value: number | null): Mark | null =>
  value === 0 || value === 1 || value === 2 || value === 3 ? value : null;

interface LessonRow {
  readonly id: string;
  readonly class_id: string | null;
  readonly group_id: string | null;
  readonly group_name: string | null;
  readonly starts_at: Date;
  readonly ends_at: Date;
  readonly start_minutes: number;
  readonly end_minutes: number;
  readonly teacher_id: string | null;
  readonly teacher_kind: string | null;
  readonly teacher_first: string | null;
  readonly teacher_last: string | null;
  readonly name_uz: string;
  readonly name_ru: string;
  readonly name_en: string;
  readonly colour: string;
}

interface ColumnOf {
  readonly key: string;
  readonly soat: number | null;
  readonly lessons: (LessonRow & { readonly state: ClassAttendanceLessonState })[];
}

@Injectable()
export class ClassAttendanceService {
  constructor(private readonly transactions: Transactions) {}

  read(access: Access, query: ClassAttendanceQuery): Promise<ClassAttendance> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const branch = await transaction
        .selectFrom('branches')
        .select('time_zone')
        .where('id', '=', branchId)
        .executeTakeFirstOrThrow();
      const now = await transactionMoment(transaction);
      const today = schoolDateOf(now, branch.time_zone);
      const date = query.date ?? today;
      const ownOnly = query.own === 'true';
      const whole = !ownOnly && access.permitting.some((one) => WHOLE_READERS.includes(one.role));
      const own = new Set(
        access.permitting
          .filter((one) => isOwnClassRole(one.role))
          .flatMap((one) => one.classIds.map(lower)),
      );
      const classes = await classesOf(transaction, whole, own, date);

      // The class: named (404 for an unknown or another branch's, then 403 outside the scope),
      // else the first of the choice.
      let classId: string | null = null;
      if (query.classId !== undefined) {
        const found = await transaction
          .selectFrom('classes')
          .select('id')
          .where('id', '=', query.classId)
          .executeTakeFirst();
        if (found === undefined) throw notFound();
        const wholeReader = access.permitting.some((one) => WHOLE_READERS.includes(one.role));
        const inScope = ownOnly
          ? own.has(lower(found.id))
          : wholeReader || own.has(lower(found.id));
        if (!inScope) throw new ApiException('class_attendance_scope', 403);
        classId = found.id;
      } else {
        classId = classes[0]?.id ?? null;
      }
      const empty = (head: ClassHead | null): ClassAttendance =>
        classAttendanceSchema.parse({
          date,
          today,
          classes,
          classId,
          className: head?.className ?? null,
          grade: head?.grade ?? null,
          tutor: head?.tutor ?? null,
          readerIsTutor: head?.readerIsTutor ?? false,
          columns: [],
          students: [],
          dayFigure: null,
          editsReasons: false,
        });
      if (classId === null) return empty(null);

      const schoolClass = await transaction
        .selectFrom('classes')
        .select(['id', 'grade', 'name'])
        .where('id', '=', classId)
        .executeTakeFirstOrThrow();
      const className = classDisplayName(schoolClass.grade, schoolClass.name);
      // Task 11.51: the Tutor in force at the clock for today, else at the last moment of the date.
      const tutorMoment =
        date === today
          ? now
          : await versionTutorMoment(transaction, { statusOn: date, timeZone: branch.time_zone });
      const head: ClassHead = {
        className,
        grade: schoolClass.grade,
        ...(await tutorOf(transaction, access, classId, tutorMoment)),
      };

      const editsReasons = await editsOf(transaction, access, branchId, classId, own, date);
      const moment: DayMoment = { branchId, timeZone: branch.time_zone, now };
      // Task 11.52: the week of the date (`07`, Class attendance, Week).
      if (query.span === 'week') {
        return classAttendanceSchema.parse({
          ...empty(head),
          editsReasons,
          week: await weekOf(transaction, moment, schoolClass, date),
        });
      }
      const day = await dayOf(transaction, moment, schoolClass, date);
      if (day.rows.length === 0) {
        return classAttendanceSchema.parse({ ...empty(head), editsReasons });
      }
      const studentIds = day.rows.map((one) => one.id);
      const rows = day.rows;
      const answerColumns = day.columns;
      const classDayCells = day.counted;

      // The day's reason of each student (`edge/journal`: one record per student and date).
      const reasons = await transaction
        .selectFrom('student_absence_reasons')
        .select([
          'student_id',
          'category',
          'note',
          'file_name',
          'file_type',
          'changed_by',
          'changed_at',
        ])
        .where('student_id', 'in', studentIds)
        .where('absence_date', '=', date)
        .where('category', 'is not', null)
        .execute();
      const names = await namedAccounts(
        transaction,
        reasons.map((one) => one.changed_by),
      );
      const reasonOf = new Map<string, AbsenceReason>(
        reasons.map((one) => [
          one.student_id,
          {
            studentId: one.student_id,
            date,
            category: one.category === null ? null : absenceCategorySchema.parse(one.category),
            note: one.note,
            file:
              one.file_name === null || one.file_type === null
                ? null
                : { name: one.file_name, type: one.file_type },
            changedBy: names.get(one.changed_by) ?? {
              accountId: one.changed_by,
              login: null,
              name: null,
            },
            changedAt: new Date(one.changed_at).toISOString(),
          },
        ]),
      );

      const exemptions = await exemptionsBesideName(transaction, branchId, studentIds, date);

      return classAttendanceSchema.parse({
        ...empty(head),
        columns: answerColumns,
        dayFigure: shown(dailyAttendance(classDayCells)),
        students: rows.map((row) => ({
          id: row.id,
          number: row.number,
          firstName: row.firstName,
          lastName: row.lastName,
          paternalName: row.paternalName,
          cells: row.cells,
          day: row.day,
          covers: row.covers,
          exemption: exemptions.get(lower(row.id)) ?? null,
          reason: reasonOf.get(row.id) ?? null,
        })),
        editsReasons,
      });
    });
  }
}

/** The branch and the clock a day is read with. */
interface DayMoment {
  readonly branchId: string;
  readonly timeZone: string;
  readonly now: Date;
}

/** A student's row of a day, with the counted cells the week adds up. */
interface DayRow {
  readonly id: string;
  readonly number: number;
  readonly firstName: string;
  readonly lastName: string;
  readonly paternalName: string | null;
  readonly uid: string | null;
  readonly cells: ClassAttendanceCell[];
  readonly day: AttendanceFigure;
  readonly covers: number[];
  /** The held, expected cells of the day (`dailyAttendance`'s input). */
  readonly dayCells: AttendanceCell[];
}

interface Day {
  readonly columns: ClassAttendanceColumn[];
  /** The class's students on the date, in the list's order. */
  readonly rows: DayRow[];
  /** Every student's counted cells of the day: the class's day. */
  readonly counted: AttendanceCell[];
}

/**
 * A class's day (task 11.50; task 11.52 made it a function of its own, so that the week reads each
 * of its days by the same rules): the students on the date, the lessons by soat, each cell and the
 * counted cells.
 */
async function dayOf(
  transaction: Transaction,
  moment: DayMoment,
  schoolClass: { readonly id: string; readonly grade: number },
  date: string,
): Promise<Day> {
  const { branchId, now } = moment;
  const classId = schoolClass.id;
  const branch = { time_zone: moment.timeZone };
  // The class's students on the date (class rows in force on the date).
  const members = await transaction
    .selectFrom('class_memberships')
    .innerJoin('students', 'students.id', 'class_memberships.student_id')
    .select([
      'students.id',
      'students.first_name',
      'students.last_name',
      'students.paternal_name',
      'students.uid',
    ])
    .where('class_memberships.class_id', '=', classId)
    .whereRef('class_memberships.valid_from', '<', 'class_memberships.valid_until')
    .where('class_memberships.valid_from', '<=', date)
    .where('class_memberships.valid_until', '>', date)
    .execute();
  if (members.length === 0) return { columns: [], rows: [], counted: [] };
  const studentIds = members.map((one) => one.id);

  // The class's lessons of the date: its class lessons, and the group lessons with at least
  // one member of the class on the date (spec review of the plan, 4); cancelled ones left out.
  const lessons = await sql<LessonRow>`
    select l.id, l.class_id, l.group_id, g.name as group_name, l.starts_at, l.ends_at,
      (extract(epoch from (l.starts_at at time zone ${branch.time_zone})::time) / 60)::int
        as start_minutes,
      (extract(epoch from (l.ends_at at time zone ${branch.time_zone})::time) / 60)::int
        as end_minutes,
      l.teacher_id, st.kind as teacher_kind, st.first_name as teacher_first,
      st.last_name as teacher_last, s.name_uz, s.name_ru, s.name_en, s.colour
    from lessons l
    join subjects s on s.id = l.subject_id
    left join groups g on g.id = l.group_id
    left join staff st on st.id = l.teacher_id
    where l.branch_id = ${branchId}::uuid
      and l.lesson_date = ${date}::date
      and l.cancel_cause is null
      -- Task 11.61: a comments-only lesson is not a column of Class attendance.
      and ${notCommentsOnly('l')}
      and (
        l.class_id = ${classId}::uuid
        or l.group_id in (
          select m.group_id from group_memberships m
          where m.student_id = any(${studentIds}::uuid[])
            and m.valid_from < m.valid_until
            and m.valid_from <= ${date}::date and ${date}::date < m.valid_until
        )
      )
    order by l.starts_at, l.id
  `.execute(transaction);
  const lessonRows = lessons.rows;
  const lessonIds = lessonRows.map((one) => one.id);

  // Who is in each group lesson on the date (the class lessons hold every member).
  const groupIds = [
    ...new Set(lessonRows.flatMap((one) => (one.group_id === null ? [] : [one.group_id]))),
  ];
  const groupMembers =
    groupIds.length === 0
      ? []
      : await transaction
          .selectFrom('group_memberships')
          .select(['group_id', 'student_id'])
          .where('group_id', 'in', groupIds)
          .where('student_id', 'in', studentIds)
          .whereRef('valid_from', '<', 'valid_until')
          .where('valid_from', '<=', date)
          .where('valid_until', '>', date)
          .execute();
  const inGroup = new Set(groupMembers.map((one) => `${one.group_id}|${one.student_id}`));
  const memberOf = (lesson: LessonRow, studentId: string): boolean =>
    lesson.class_id !== null
      ? lower(lesson.class_id) === lower(classId)
      : lesson.group_id !== null && inGroup.has(`${lesson.group_id}|${studentId}`);

  const cells =
    lessonIds.length === 0
      ? []
      : await transaction
          .selectFrom('journal_cells')
          .select(['lesson_id', 'student_id', 'mark'])
          .where('lesson_id', 'in', lessonIds)
          .where('student_id', 'in', studentIds)
          .where('work_id', 'is', null)
          .execute();
  const markAt = new Map(cells.map((one) => [`${one.lesson_id}|${one.student_id}`, one.mark]));
  const exempt = await exemptionMarksOf(transaction, lessonIds, studentIds);

  // The state of each lesson (`edge/00-definitions`, Held lesson), as the Student absences list.
  const away = await awayLessons(
    transaction,
    lessonRows.map((one) => ({
      id: one.id,
      teacherId: one.teacher_id,
      startsAt: new Date(one.starts_at),
    })),
  );
  const stateOf = (lesson: LessonRow): ClassAttendanceLessonState => {
    const state = lessonStateOf(
      {
        startsAt: new Date(lesson.starts_at),
        cancelled: false,
        teacher:
          lesson.teacher_kind === null
            ? null
            : lesson.teacher_kind === 'vacancy'
              ? 'vacancy'
              : 'person',
        away: away.has(lesson.id),
      },
      now,
    );
    return state === 'held'
      ? 'held'
      : state === 'upcoming' || state === 'needs_teacher'
        ? 'not_started'
        : 'not_held';
  };

  // Columns by the soat of the bell schedule (as the journal's header), else by start.
  const soats = await slotNumbers(
    transaction,
    branchId,
    schoolClass.grade,
    lessonRows.map((one) => ({ id: one.id, date, start: one.start_minutes })),
  );
  const columns = new Map<string, ColumnOf>();
  for (const lesson of lessonRows) {
    const soat = soats.get(lesson.id) ?? null;
    const key = soat === null ? `t${lesson.start_minutes}` : `s${soat}`;
    const column = columns.get(key) ?? { key, soat, lessons: [] };
    column.lessons.push({ ...lesson, state: stateOf(lesson) });
    columns.set(key, column);
  }
  const ordered = [...columns.values()].sort(
    (a, b) =>
      (a.lessons[0]?.start_minutes ?? 0) - (b.lessons[0]?.start_minutes ?? 0) ||
      (a.soat ?? 0) - (b.soat ?? 0),
  );

  // Each student's cell per column; the counted cells feed the day, the footer and "covers".
  const sorted = [...members].sort((a, b) =>
    compareStudentNames(
      {
        lastName: a.last_name,
        firstName: a.first_name,
        paternalName: a.paternal_name,
        uid: a.uid,
      },
      {
        lastName: b.last_name,
        firstName: b.first_name,
        paternalName: b.paternal_name,
        uid: b.uid,
      },
    ),
  );
  const footerCells = ordered.map(() => [] as AttendanceCell[]);
  // Task 11.51: the class's day under Kun, over every student's counted cells of the day.
  const classDayCells: AttendanceCell[] = [];
  // The held lessons with an expected student and an attendance mark of one (per lesson,
  // never per column: parallel groups have their own teacher and their own marks).
  const expectedIn = new Set<string>();
  const markedIn = new Set<string>();
  const rows = sorted.map((student, index): DayRow => {
    const dayCells: AttendanceCell[] = [];
    const covers: number[] = [];
    const studentCells = ordered.map((column, place): ClassAttendanceCell => {
      const lesson = column.lessons.find((one) => memberOf(one, student.id));
      if (lesson === undefined) return { kind: 'none' };
      const kind = exempt.get(lesson.id)?.get(student.id);
      const stored = markOf(markAt.get(`${lesson.id}|${student.id}`) ?? null);
      const held = lesson.state === 'held';
      if (kind !== undefined) {
        if (held) {
          const cell = { mark: stored, exempt: true };
          dayCells.push(cell);
          footerCells[place]?.push(cell);
        }
        return { kind: 'exempt', lessonId: lesson.id, exemption: kind };
      }
      if (lesson.state === 'not_started') return { kind: 'not_started', lessonId: lesson.id };
      if (held) {
        const cell = { mark: stored, exempt: false };
        dayCells.push(cell);
        footerCells[place]?.push(cell);
        expectedIn.add(lesson.id);
        if (stored !== null) markedIn.add(lesson.id);
        if (stored === 0 || stored === 3) covers.push(place);
      }
      return stored === null
        ? { kind: 'not_entered', lessonId: lesson.id, counted: held }
        : { kind: 'mark', lessonId: lesson.id, mark: stored, counted: held };
    });
    classDayCells.push(...dayCells);
    return {
      id: student.id,
      number: index + 1,
      firstName: student.first_name,
      lastName: student.last_name,
      paternalName: student.paternal_name,
      uid: student.uid,
      cells: studentCells,
      day: shown(dailyAttendance(dayCells)),
      covers,
      dayCells,
    };
  });

  const answerColumns: ClassAttendanceColumn[] = ordered.map((column, place) => {
    // Held when one of its lessons is held; else not held once one has started (spec review of
    // the code, 3: never from the first lesson alone).
    const states = column.lessons.map((one) => one.state);
    const state: ClassAttendanceLessonState = states.includes('held')
      ? 'held'
      : states.includes('not_held')
        ? 'not_held'
        : 'not_started';
    const start = Math.min(...column.lessons.map((one) => one.start_minutes));
    const end = Math.max(...column.lessons.map((one) => one.end_minutes));
    const startsAt = Math.min(...column.lessons.map((one) => new Date(one.starts_at).getTime()));
    const endsAt = Math.max(...column.lessons.map((one) => new Date(one.ends_at).getTime()));
    const held = state === 'held';
    return {
      soat: column.soat,
      start,
      end,
      state,
      now: startsAt <= now.getTime() && now.getTime() < endsAt,
      lessons: column.lessons.map((one) => ({
        id: one.id,
        subject: { uz: one.name_uz, ru: one.name_ru, en: one.name_en },
        colour: subjectColourSchema.parse(one.colour),
        group: one.group_name,
        teacher:
          one.teacher_kind === 'vacancy' || one.teacher_last === null
            ? null
            : `${one.teacher_last}${one.teacher_first === null || one.teacher_first === '' ? '' : ` ${one.teacher_first.slice(0, 1)}.`}`,
        state: one.state,
      })),
      // `dailyAttendance` used per column here, over the column's held, expected cells: the
      // footer's attended of marked, not a day figure (review correction 2).
      figure: held ? shown(dailyAttendance(footerCells[place] ?? [])) : null,
      notEntered: column.lessons
        .filter((one) => expectedIn.has(one.id) && !markedIn.has(one.id))
        .map((one) => one.id),
    };
  });
  return { columns: answerColumns, counted: classDayCells, rows };
}

/**
 * The week of a date (task 11.52; `07`, Class attendance, Week): each of its school days read by
 * `dayOf`, the same rules as the day; the students of any of them, in the list's order, with
 * `none` cells on a day they are not in the class; each student's week and the class's week from
 * `dailyAttendance` over the days' counted cells. The school days: the branch's working weekdays,
 * and another day of the week only when the class has a lesson on it (a working Saturday).
 */
async function weekOf(
  transaction: Transaction,
  moment: DayMoment,
  schoolClass: { readonly id: string; readonly grade: number },
  date: string,
): Promise<ClassAttendanceWeek> {
  const from = mondayOf(date);
  const dates = Array.from({ length: 7 }, (_, index) => addDays(from, index));
  const branch = await transaction
    .selectFrom('branches')
    .select('working_weekdays')
    .where('id', '=', moment.branchId)
    .executeTakeFirstOrThrow();
  const working = new Set(branch.working_weekdays.map(Number));
  const others = dates.filter((_, index) => !working.has(index + 1));
  // The other days of the week that hold a lesson of the class or of a group of its students.
  const taught =
    others.length === 0
      ? []
      : (
          await sql<{ lesson_date: string }>`
            select distinct l.lesson_date::text as lesson_date
            from lessons l
            where l.branch_id = ${moment.branchId}::uuid
              and l.lesson_date = any(${others}::date[])
              and l.cancel_cause is null
              and ${notCommentsOnly('l')}
              and (
                l.class_id = ${schoolClass.id}::uuid
                or exists (
                  select 1 from group_memberships m
                  join class_memberships c on c.student_id = m.student_id
                    and c.class_id = ${schoolClass.id}::uuid
                    and c.valid_from < c.valid_until
                    and c.valid_from <= l.lesson_date and l.lesson_date < c.valid_until
                  where m.group_id = l.group_id
                    and m.valid_from < m.valid_until
                    and m.valid_from <= l.lesson_date and l.lesson_date < m.valid_until
                )
              )
          `.execute(transaction)
        ).rows.map((row) => row.lesson_date);
  const schoolDays = dates.filter((day, index) => working.has(index + 1) || taught.includes(day));
  const days: Day[] = [];
  for (const day of schoolDays) days.push(await dayOf(transaction, moment, schoolClass, day));

  // The students of the week, each once, in the list's order.
  const byId = new Map<string, DayRow>();
  for (const day of days) for (const row of day.rows) if (!byId.has(row.id)) byId.set(row.id, row);
  const students = [...byId.values()].sort((a, b) =>
    compareStudentNames(
      { lastName: a.lastName, firstName: a.firstName, paternalName: a.paternalName, uid: a.uid },
      { lastName: b.lastName, firstName: b.firstName, paternalName: b.paternalName, uid: b.uid },
    ),
  );
  const none: ClassAttendanceCell = { kind: 'none' };
  return {
    from,
    to: addDays(from, 6),
    days: days.map((day, index) => ({
      date: schoolDays[index] ?? from,
      columns: day.columns,
      dayFigure: day.rows.length === 0 ? null : shown(dailyAttendance(day.counted)),
    })),
    students: students.map((student, index) => {
      const rows = days.map((day) => day.rows.find((row) => row.id === student.id));
      return {
        id: student.id,
        number: index + 1,
        firstName: student.firstName,
        lastName: student.lastName,
        paternalName: student.paternalName,
        days: days.map((day, place) => rows[place]?.cells ?? day.columns.map(() => none)),
        week: shown(dailyAttendance(rows.flatMap((row) => row?.dayCells ?? []))),
      };
    }),
    weekFigure:
      students.length === 0 ? null : shown(dailyAttendance(days.flatMap((day) => day.counted))),
  };
}

interface ClassHead {
  readonly className: string;
  readonly grade: number;
  readonly tutor: { firstName: string; lastName: string; kind: ClassTutorKind } | null;
  readonly readerIsTutor: boolean;
}

/**
 * Task 11.51: the class's Tutor row in force at the moment (`tutorRowAt`, the acting one first;
 * 11.47), with the person's name, and whether the reader holds a row of the class (either kind) in
 * force at that moment, matched on the row's assignment, never on the role shown.
 */
async function tutorOf(
  transaction: Transaction,
  access: Access,
  classId: string,
  moment: Date,
): Promise<Pick<ClassHead, 'tutor' | 'readerIsTutor'>> {
  const rows = await transaction
    .selectFrom('class_tutors')
    .innerJoin('assignments', 'assignments.id', 'class_tutors.assignment_id')
    .innerJoin('staff', 'staff.account_id', 'assignments.account_id')
    .select([
      'class_tutors.id',
      'class_tutors.assignment_id',
      'class_tutors.kind',
      'class_tutors.valid_from',
      'class_tutors.valid_until',
      'staff.id as staff_id',
      'staff.first_name',
      'staff.last_name',
    ])
    .where('class_tutors.class_id', '=', classId)
    .orderBy('class_tutors.valid_from')
    .orderBy('class_tutors.id')
    .execute();
  const read = rows.map((row) => ({
    row,
    tutor: {
      staffId: row.staff_id,
      kind: classTutorKindSchema.parse(row.kind),
      validFrom: new Date(row.valid_from),
      validUntil: row.valid_until === null ? null : new Date(row.valid_until),
    } satisfies TutorRow,
  }));
  const chosen = tutorRowAt(
    read.map((one) => one.tutor),
    moment,
  );
  const found = read.find((one) => one.tutor === chosen);
  const mine = new Set(access.assignments.map((one) => lower(one.id)));
  const readerIsTutor = read.some(
    (one) => mine.has(lower(one.row.assignment_id)) && tutorRowAt([one.tutor], moment) !== null,
  );
  return {
    tutor:
      found === undefined
        ? null
        : {
            firstName: found.row.first_name ?? '',
            lastName: found.row.last_name ?? '',
            kind: found.tutor.kind,
          },
    readerIsTutor,
  };
}

/**
 * Task 11.51 (`07`, Class attendance, Cells; `edge/exemptions`): each student's mark beside the
 * name on the date, in one read: `exempt` when an exemption of the branch, not voided, covers the
 * date (any kind, any subjects, a slot exemption too); `back` when none does and one ended the
 * day before (the rule of `ExemptionsService.today`).
 */
async function exemptionsBesideName(
  transaction: Transaction,
  branchId: string,
  studentIds: readonly string[],
  date: string,
): Promise<Map<string, 'exempt' | 'back'>> {
  const { rows } = await sql<{ student_id: string; covers: boolean }>`
    select e.student_id, bool_or(e.start_date <= ${date}::date and ${date}::date <= e.end_date)
      as covers
    from exemptions e
    where e.branch_id = ${branchId}::uuid
      and e.voided_at is null
      and e.student_id = any(${studentIds}::uuid[])
      and e.start_date <= ${date}::date
      and e.end_date >= ${date}::date - 1
    group by e.student_id
  `.execute(transaction);
  return new Map(rows.map((row) => [lower(row.student_id), row.covers ? 'exempt' : 'back']));
}

/**
 * The classes to choose: a whole reader's every class of the year holding the date (else the
 * latest year that has classes), as the Student absences list (task 11.49); an own-class reader's
 * classes of their Tutor rows in force. Archived classes are left out.
 */
export async function classesOf(
  transaction: Transaction,
  whole: boolean,
  own: ReadonlySet<string>,
  date: string,
  // Task 11.53: the branch of the request, kept also in a transaction that sees more.
  branchId?: string,
): Promise<{ id: string; name: string }[]> {
  let query = transaction
    .selectFrom('classes')
    .innerJoin('academic_years', 'academic_years.id', 'classes.academic_year_id')
    .select([
      'classes.id',
      'classes.grade',
      'classes.name',
      sql<string>`academic_years.start_date::text`.as('start'),
      sql<string>`academic_years.end_date::text`.as('end'),
    ])
    .where('classes.archived_at', 'is', null);
  if (branchId !== undefined) query = query.where('classes.branch_id', '=', branchId);
  if (!whole) {
    if (own.size === 0) return [];
    query = query.where('classes.id', 'in', [...own]);
  }
  const rows = await query.execute();
  let chosen = rows;
  if (whole) {
    const current = rows.filter((row) => row.start <= date && date <= row.end);
    const latest = rows.reduce((max, row) => (row.start > max ? row.start : max), '');
    chosen = current.length > 0 ? current : rows.filter((row) => row.start === latest);
  }
  return chosen
    .sort(
      (one, other) =>
        one.grade - other.grade ||
        one.name.localeCompare(other.name) ||
        (one.id < other.id ? -1 : 1),
    )
    .map((row) => ({ id: row.id, name: classDisplayName(row.grade, row.name) }));
}

/**
 * Whether the reader may write the reasons of the class on the date, by the rights of the reason
 * route (`StudentAbsences.set`): the Super Admin and the Academic Vice Principal every class, the
 * Tutor of the class (rows in force) own classes; never in a closed quarter (`edge/journal`: "until
 * the quarter closes"; review should-fix 5).
 */
async function editsOf(
  transaction: Transaction,
  access: Access,
  branchId: string,
  classId: string,
  own: ReadonlySet<string>,
  date: string,
): Promise<boolean> {
  const inBranch = (one: { readonly branchId: string | null }) =>
    one.branchId === null || one.branchId === access.branchId;
  const wholeWriter = access.assignments.some(
    (one) => WHOLE_WRITERS.includes(one.role) && inBranch(one),
  );
  const ownWriter =
    own.has(lower(classId)) &&
    access.assignments.some((one) => isOwnClassRole(one.role) && inBranch(one));
  if (!wholeWriter && !ownWriter) return false;
  const quarters = await transaction
    .selectFrom('quarters')
    .select('id')
    .where('branch_id', '=', branchId)
    .where('start_date', 'is not', null)
    .where('start_date', '<=', date)
    .where('end_date', '>=', date)
    .execute();
  for (const quarter of quarters) {
    if ((await closingOf(transaction, quarter.id)) !== undefined) return false;
  }
  return true;
}
