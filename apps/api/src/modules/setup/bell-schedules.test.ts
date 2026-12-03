import { randomUUID } from 'node:crypto';
import {
  BRANCH_HEADER,
  REQUEST_KEY_HEADER,
  bellScheduleAnswerSchema,
  bulkCancelCheckAnswerSchema,
  dayAnswerSchema,
  examSaveAnswerSchema,
  examSchema,
  planSchema,
  portalWeekSchema,
  journalGridSchema,
  teachingHomeSchema,
  timetableViewSchema,
  type BellScheduleAnswer,
  type TimetableView,
} from '@sodiq/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  dayTemplatesKit,
  MONDAY,
  TODAY,
  TOMORROW,
  type DayTemplatesKit,
} from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { ParentsKit } from '../../testing/parents-kit.js';
import { SUPER_ADMIN_CHANGES } from '../access/assistant-change-routes.js';
import { OPEN_FILTER } from '../assistant/field-filter.js';
import { changeBodySchemaOf } from '../assistant/tools.js';
import { hoursOf, publishOf, QUARTERS } from '../../testing/published-scene.js';
import { errorCode } from '../../testing/sign-in-kit.js';
import { linesOf, RecordingPdf } from '../../testing/pdf-kit.js';
import { binary } from '../../testing/xlsx-kit.js';
import { filledPatternTemplate } from '../../testing/pattern-import-kit.js';
import { patternImportPreviewSchema, STUDENT_IMPORT_TYPES } from '@sodiq/shared';

/** "08:30" as minutes after midnight. */
const at = (hours: number, minutes: number): number => hours * 60 + minutes;
const hhmm = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Aeroport's bells (build plan 11.41, Done when): 8 soats of 40 minutes from 09:00 to 15:30. */
const AEROPORT = [0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({
  start: hhmm(at(9, 0) + index * 50),
  end: hhmm(at(9, 0) + index * 50 + 40),
}));

const FRIDAY = '2026-10-16';

/**
 * A second branch's bells: 9 soats of 40 minutes from 06:50, 50 minutes apart, so its lessons
 * at 13:00 (templates from 08:00) are in the 8th soat (12:40 to 13:20).
 */
const SECOND = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((index) => ({
  start: hhmm(at(6, 50) + index * 50),
  end: hhmm(at(6, 50) + index * 50 + 40),
}));

// docs/spec/03-school-setup.md, Bell schedule; docs/spec/06-timetable.md, Model, Soat; task 11.41.
describe('the bell schedule', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  const pdf = new RecordingPdf();

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true, pdfRenderer: pdf });
    load = new LoadKit(t.database.migrator);
  });

  afterAll(async () => {
    await t.close();
  });

  const read = async (branch: string, date?: string, cookie = t.admin) => {
    const response = await t.get(
      `/api/setup/bell-schedule${date === undefined ? '' : `?date=${date}`}`,
      branch,
      cookie,
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return bellScheduleAnswerSchema.parse(response.body);
  };
  /** A GET as a signed-in person at 08:00 on Monday 12 October (the session counts as used). */
  const getAsAt = async (cookie: string, accountId: string, path: string, branch?: string) => {
    const moment = new Date('2026-10-12T08:00:00+05:00');
    t.clock.set(moment);
    try {
      await t.database.migrator
        .updateTable('sessions')
        .set({ created_at: moment, last_used_at: moment })
        .where('account_id', '=', accountId)
        .execute();
      const call = request(t.kit.server).get(path).set('Cookie', cookie);
      const response = await (branch === undefined ? call : call.set(BRANCH_HEADER, branch));
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return response.body as unknown;
    } finally {
      t.clock.set(new Date('2026-10-10T23:55:00+05:00'));
    }
  };
  const save = (branch: string, from: string, soats = AEROPORT, cookie = t.admin) =>
    t.post('/api/setup/bell-schedule/versions', branch, { from, soats }, cookie);

  describe('versions', () => {
    it('a branch with none answers no version and no problems', async () => {
      const branch = await t.newBranch();
      const answer = await read(branch);
      expect(answer).toMatchObject({ today: TODAY, date: TODAY, inForce: null, versions: [] });
      expect(answer.templates).toEqual([]);
      expect(answer.lessons).toEqual([]);
    });

    it('saves a version from tomorrow at the earliest, with an entry, as the Academic Vice Principal', async () => {
      const refused = await save(t.north, TODAY, AEROPORT, t.vicePrincipal);
      expect(refused.status).toBe(409);
      expect(errorCode(refused)).toBe('date_not_in_future');
      const saved = await save(t.north, TOMORROW, AEROPORT, t.vicePrincipal);
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      const answer = bellScheduleAnswerSchema.parse(saved.body);
      expect(answer.inForce?.validFrom).toBe(TOMORROW);
      expect(answer.inForce?.soats.map((soat) => [soat.number, soat.start, soat.end])).toEqual(
        AEROPORT.map((soat, index) => [
          index + 1,
          at(Number(soat.start.slice(0, 2)), Number(soat.start.slice(3))),
          at(Number(soat.end.slice(0, 2)), Number(soat.end.slice(3))),
        ]),
      );
      // Today has none yet; the version applies from its date.
      expect((await read(t.north, TODAY, t.principal)).inForce).toBeNull();
      const [entry] = await t.entries('bell_schedule.save', answer.inForce?.id);
      expect(entry).toMatchObject({
        old_value: null,
        new_value: { validFrom: TOMORROW, validUntil: null, cut: null },
      });
    });

    it('a version from a later date cuts the one in force, and one from the same date withdraws it', async () => {
      const branch = await t.newBranch();
      const first = bellScheduleAnswerSchema.parse((await save(branch, TOMORROW)).body);
      const later = await save(branch, '2026-11-02', AEROPORT.slice(0, 7));
      expect(later.status, JSON.stringify(later.body)).toBe(200);
      const again = await save(branch, '2026-11-02', AEROPORT.slice(0, 6));
      expect(again.status, JSON.stringify(again.body)).toBe(200);
      const answer = await read(branch, '2026-11-02');
      expect(answer.versions.map((one) => [one.validFrom, one.validUntil, one.withdrawn])).toEqual([
        [TOMORROW, '2026-11-02', false],
        ['2026-11-02', '2026-11-02', true],
        ['2026-11-02', null, false],
      ]);
      expect(answer.inForce?.soats).toHaveLength(6);
      expect((await read(branch, '2026-11-01')).inForce?.id).toBe(first.inForce?.id);
      const entries = await t.entries('bell_schedule.save');
      expect(entries.at(-1)).toMatchObject({
        new_value: { cut: { validUntil: '2026-11-02' } },
      });
    });

    it('refuses soats that overlap, run backwards or are more than 20', async () => {
      const branch = await t.newBranch();
      for (const soats of [
        [
          { start: '09:00', end: '09:40' },
          { start: '09:30', end: '10:10' },
        ],
        [{ start: '09:40', end: '09:00' }],
        Array.from({ length: 21 }, (_, index) => ({
          start: hhmm(at(7, 0) + index * 30),
          end: hhmm(at(7, 0) + index * 30 + 20),
        })),
        [],
      ]) {
        const refused = await save(branch, TOMORROW, soats);
        expect(refused.status, JSON.stringify(soats)).toBe(400);
      }
      expect((await read(branch, TOMORROW)).versions).toEqual([]);
    });

    it('never shows another branch’s versions', async () => {
      const branch = await t.newBranch();
      await save(branch, TOMORROW);
      const other = await t.newBranch();
      expect((await read(other, TOMORROW)).versions).toEqual([]);
    });
  });

  /**
   * Aeroport: lessons of 40 minutes from 09:00 with breaks of 10; Monday to Thursday five
   * lessons, a 40-minute lunch at 13:10 and the lessons at 14:00 and 14:50; Friday four lessons,
   * a 90-minute "Juma tushligi" at 12:20 over soats 5 and 6, and the lessons at 14:00 and 14:50.
   * A class has maths at 14:00 on Monday and on Friday, published from Monday 12 October.
   */
  async function aeroport(
    input: {
      bells?: boolean;
      soats?: typeof AEROPORT;
      drift?: boolean;
      /** The teacher of another scene, who teaches here too (a teacher of two branches). */
      teacher?: { staffId: string; accountId: string; cookie: string; subject: string };
      /** The start of the week's templates; 09:00 by default. */
      from?: string;
      /** The teacher's hours in the branch, minutes of the day; the whole day by default. */
      hours?: readonly [number, number];
      /** A graded subject, which has a lesson plan; attendance only by default. */
      graded?: boolean;
    } = {},
  ) {
    const branch = await t.newBranch();
    const year = await load.classes.year(branch);
    for (const [index, [start, end]] of QUARTERS.entries()) {
      await t.database.migrator
        .updateTable('quarters')
        .set({ start_date: start, end_date: end })
        .where('academic_year_id', '=', year)
        .where('number', '=', index + 1)
        .execute();
    }
    const lesson = await t.createSlotType(branch, 'Lesson', 'lesson', 40);
    const pause = await t.createSlotType(branch, 'Break', 'break', 10);
    const lunch = await t.createSlotType(branch, 'Tushlik', 'break', 40);
    const juma = await t.createSlotType(branch, 'Juma tushligi', 'break', 90);
    const week = await t.createTemplate(
      branch,
      'Week',
      [...[1, 2, 3, 4, 5].flatMap(() => [lesson, pause]), lunch, pause, lesson, pause, lesson],
      input.from ?? '09:00',
    );
    const friday = await t.createTemplate(
      branch,
      'Friday',
      [...[1, 2, 3, 4].flatMap(() => [lesson, pause]), juma, pause, lesson, pause, lesson],
      input.from ?? '09:00',
    );
    await t.assign(branch, week);
    await t.assign(branch, friday, { level: 'weekday', weekday: 5 });
    // `drift`: on Wednesday four 35-minute lessons from 09:00 with no break, so 09:00 and 09:35
    // both start in the 1st soat; the class has its maths in both.
    if (input.drift === true) {
      const short = await t.createSlotType(branch, 'Short', 'lesson', 35);
      const drift = await t.createTemplate(branch, 'Drift', [short, short, short, short], '09:00');
      await t.assign(branch, drift, { level: 'weekday', weekday: 3 });
    }
    if (input.bells !== false) {
      const saved = await save(branch, TOMORROW, input.soats ?? AEROPORT);
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    }
    const subject =
      input.teacher?.subject ??
      (await load.classes.subject({
        grades: [7],
        journalType: input.graded === true ? 'graded' : 'attendance_only',
      }));
    if (input.graded === true) {
      const quarters = await t.database.migrator
        .selectFrom('quarters')
        .select('id')
        .where('academic_year_id', '=', year)
        .execute();
      await t.database.migrator
        .insertInto('subject_quarter_weights')
        .values(
          quarters.map((quarter) => ({
            branch_id: branch,
            subject_id: subject,
            quarter_id: quarter.id,
            attendance: 20,
            classwork: 40,
            homework: 40,
          })),
        )
        .execute();
    }
    const room = await load.classes.room(branch);
    const classId = await load.classes.schoolClass(branch, year, { grade: 7, room });
    const browser =
      input.teacher === undefined
        ? await t.kit.completeSession('Dilnoza', 'Qodirova')
        : { cookie: input.teacher.cookie, account: { id: input.teacher.accountId } };
    await t.kit.giveRole(browser.account.id, {
      role: 'teacher',
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
      branchId: branch,
    });
    let teacher: { staffId: string; accountId: string };
    if (input.teacher === undefined) {
      teacher = await load.teacher(branch, {
        subjects: [{ subject, grades: [7] }],
        accountId: browser.account.id,
      });
    } else {
      teacher = { staffId: input.teacher.staffId, accountId: input.teacher.accountId };
      await t.database.migrator
        .insertInto('staff_branches')
        .values({ staff_id: teacher.staffId, branch_id: branch, is_main: false })
        .execute();
      // 15 minutes of travel from the teacher's other branch (06, Teachers who work in two).
      const others = await t.database.migrator
        .selectFrom('staff_branches')
        .select('branch_id')
        .where('staff_id', '=', teacher.staffId)
        .where('branch_id', '<>', branch)
        .execute();
      for (const other of others) {
        const [low, high] =
          other.branch_id < branch ? [other.branch_id, branch] : [branch, other.branch_id];
        await t.database.migrator
          .insertInto('travel_times')
          .values({ branch_low: low, branch_high: high, minutes: 15 })
          .execute();
      }
    }
    if (input.hours === undefined) {
      await hoursOf(t, branch, teacher.staffId);
    } else {
      // A person's hours never overlap across branches: a teacher of two splits the day.
      const entry = await t.database.migrator
        .insertInto('staff_availability')
        .values({ branch_id: branch, staff_id: teacher.staffId, valid_from: '2026-09-01' })
        .returning(['id', 'valid_until'])
        .executeTakeFirstOrThrow();
      for (const weekday of [1, 2, 3, 4, 5]) {
        await t.database.migrator
          .insertInto('staff_availability_ranges')
          .values({
            entry_id: entry.id,
            branch_id: branch,
            staff_id: teacher.staffId,
            weekday,
            start_minutes: input.hours[0],
            end_minutes: input.hours[1],
            valid_from: '2026-09-01',
            valid_until: entry.valid_until,
          })
          .execute();
      }
    }
    const created = await t.post('/api/timetable/versions', branch, {
      academicYearId: year,
      startsOn: MONDAY,
      copyFrom: null,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const version = (created.body as { id: string }).id;
    const rowId = await load.row({
      branch_id: branch,
      version_id: version,
      class_id: classId,
      subject_id: subject,
      teacher_id: teacher.staffId,
      lessons_per_week: input.drift === true ? 4 : 2,
    });
    // Monday: the 13th slot (14:00); Friday: the 11th slot (14:00); with `drift`, Wednesday's
    // first and second slots too.
    for (const [weekday, slotPosition] of [
      [1, 13],
      [5, 11],
      ...(input.drift === true
        ? ([
            [3, 1],
            [3, 2],
          ] as const)
        : []),
    ] as const) {
      const placed = await t.post(`/api/timetable/versions/${version}/pattern`, branch, {
        loadRowId: rowId,
        weekday,
        slotPosition,
      });
      expect(placed.status, JSON.stringify(placed.body)).toBe(201);
    }
    const confirmed = await t.post(`/api/timetable/versions/${version}/templates/confirm`, branch);
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    await load.freeEditLock(version);
    const published = await publishOf(t)(branch, version, MONDAY);
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    return {
      branch,
      year,
      classId,
      room,
      subject,
      teacher,
      cookie: browser.cookie,
      accountId: browser.account.id,
      version,
    };
  }

  const classWeek = async (branch: string, classId: string, date = MONDAY) => {
    const response = await t.get(
      `/api/timetable/views/class?date=${date}&span=week&classId=${classId}`,
      branch,
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return timetableViewSchema.parse(response.body);
  };
  const numbersAt14 = (view: TimetableView) =>
    view.lessons
      .filter((one) => one.start === at(14, 0))
      .map((one) => [one.date, one.lessonNumber]);

  describe('the soat of a lesson (Aeroport)', () => {
    it('the lesson at 14:00 is the 7th soat on Monday and on Friday in the class, teacher and room views', async () => {
      const s = await aeroport();
      const view = await classWeek(s.branch, s.classId);
      expect(numbersAt14(view)).toEqual([
        [MONDAY, 7],
        [FRIDAY, 7],
      ]);
      // The week's rows are the soats; lunch is shown by name in its soats.
      const monday = view.days.find((day) => day.date === MONDAY);
      const friday = view.days.find((day) => day.date === FRIDAY);
      expect(monday?.soats).toBe(true);
      expect(monday?.slots.map((slot) => slot.lessonNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(monday?.breaks).toEqual([{ name: 'Tushlik', soats: [6] }]);
      expect(friday?.breaks).toEqual([{ name: 'Juma tushligi', soats: [5, 6] }]);
      for (const kind of ['teacher', 'room'] as const) {
        const query = kind === 'teacher' ? `staffId=${s.teacher.staffId}` : `roomId=${s.room}`;
        const response = await t.get(
          `/api/timetable/views/${kind}?date=${MONDAY}&span=week&${query}`,
          s.branch,
        );
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        const other = timetableViewSchema.parse(response.body);
        expect(numbersAt14(other), kind).toEqual([
          [MONDAY, 7],
          [FRIDAY, 7],
        ]);
        expect(other.days.every((day) => day.axis === 'slots')).toBe(true);
      }
    });

    it('the print and the Excel file of a class\u2019s week number the 14:00 lesson 7 on Monday and Friday', async () => {
      const s = await aeroport();
      const send = (format: 'pdf' | 'xlsx') =>
        request(t.kit.server)
          .post('/api/timetable/views/export')
          .set('Cookie', t.admin)
          .set(BRANCH_HEADER, s.branch)
          .buffer(true)
          .parse(binary)
          .send({ kind: 'class', classId: s.classId, date: MONDAY, span: 'week', format });
      const printed = await send('pdf');
      expect(printed.status).toBe(200);
      const html = pdf.last;
      // In the account's language (uz): the week's rows are the soats, lunch named in its soat.
      expect(html).toContain('>7-soat<');
      expect(html).toContain('Tushlik');
      expect(html).toContain('Juma tushligi');
      const file = await send('xlsx');
      expect(file.status).toBe(200);
      const { lines } = await linesOf(file.body as Buffer);
      const heading = lines.findIndex((one) => one.values[0] === 'Sana');
      const column = lines[heading]?.values.indexOf('Soat') ?? -1;
      expect(column).toBeGreaterThan(0);
      expect(lines.slice(heading + 1).map((one) => one.values[column])).toEqual([7, 7]);
    });

    it('the version file numbers the 14:00 lesson 7 on Monday and Friday by the bells of its start', async () => {
      const s = await aeroport();
      const file = await request(t.kit.server)
        .post(`/api/timetable/versions/${s.version}/export`)
        .set('Cookie', t.admin)
        .set(BRANCH_HEADER, s.branch)
        .buffer(true)
        .parse(binary)
        .send({ kind: 'class', classId: s.classId, format: 'xlsx' });
      expect(file.status).toBe(200);
      const { lines } = await linesOf(file.body as Buffer);
      // In the account's language (uz).
      const heading = lines.findIndex((one) => one.values[0] === 'Hafta kuni');
      const column = lines[heading]?.values.indexOf('Soat') ?? -1;
      expect(column).toBeGreaterThan(0);
      expect(lines.slice(heading + 1).map((one) => one.values[column])).toEqual([7, 7]);
    });

    it('a branch with no bell schedule keeps the place among the lesson slots', async () => {
      const s = await aeroport({ bells: false });
      const view = await classWeek(s.branch, s.classId);
      expect(numbersAt14(view)).toEqual([
        [MONDAY, 6],
        [FRIDAY, 5],
      ]);
      expect(view.days.every((day) => !day.soats && day.breaks.length === 0)).toBe(true);
    });

    it('the teacher home and the journal heading show the 7th soat', async () => {
      const s = await aeroport();
      const moment = new Date('2026-10-12T08:00:00+05:00');
      t.clock.set(moment);
      try {
        // The session counts as used now (the kit's sessions end after their idle minutes).
        await t.database.migrator
          .updateTable('sessions')
          .set({ created_at: moment, last_used_at: moment })
          .where('account_id', '=', s.accountId)
          .execute();
        const response = await request(t.kit.server)
          .get('/api/timetable/home')
          .set('Cookie', s.cookie)
          .set(BRANCH_HEADER, s.branch);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        const home = teachingHomeSchema.parse(response.body);
        // Task 11.45 (decision 11): the home reads today and tomorrow, so Monday's lesson alone.
        expect(
          home.lessons.filter((one) => one.start === at(14, 0)).map((one) => one.lessonNumber),
        ).toEqual([7]);
      } finally {
        t.clock.set(new Date('2026-10-10T23:55:00+05:00'));
      }
      const view = await classWeek(s.branch, s.classId);
      const journalId = view.lessons[0]?.journalId ?? '';
      const grid = await t.get(`/api/journal/journals/${journalId}`, s.branch);
      expect(grid.status, JSON.stringify(grid.body)).toBe(200);
      const lessons = journalGridSchema.parse(grid.body).lessons;
      const week = lessons.filter((one) => one.date === MONDAY || one.date === FRIDAY);
      expect(week.map((one) => one.slot)).toEqual([7, 7]);
    });

    it('the teacher home of a teacher of two branches numbers each lesson by its own branch\u2019s bells', async () => {
      const first = await aeroport({ hours: [at(13, 45), 24 * 60] });
      // The second branch's day starts at 08:00, so its lessons are at 13:00 and never meet the
      // first branch's at 14:00 (the same person teaches both).
      const second = await aeroport({
        teacher: {
          staffId: first.teacher.staffId,
          accountId: first.accountId,
          cookie: first.cookie,
          subject: first.subject,
        },
        from: '08:00',
        soats: SECOND,
        hours: [0, at(13, 45)],
      });
      const home = teachingHomeSchema.parse(
        await getAsAt(first.cookie, first.accountId, '/api/timetable/home', first.branch),
      );
      expect(
        home.lessons.map((one) => [one.branch.id, one.date, one.start, one.lessonNumber]),
      ).toEqual([
        // Task 11.45 (decision 11): today and tomorrow only; Friday is no longer read.
        [second.branch, MONDAY, at(13, 0), 8],
        [first.branch, MONDAY, at(14, 0), 7],
      ]);
    });

    it('the family portal numbers the child\u2019s 14:00 lesson 7 on Monday and Friday', async () => {
      const s = await aeroport();
      const parents = new ParentsKit(t.app, t.database.migrator, await load.classes.account());
      const family = await parents.student(s.branch);
      await parents.members.member({
        branch: s.branch,
        classId: s.classId,
        studentId: family.studentId,
        from: '2026-09-01',
      });
      const session = await parents.session(family.relativeId);
      const week = portalWeekSchema.parse(
        await getAsAt(
          session.cookie,
          session.account.id,
          `/api/portal/children/${family.studentId}/timetable?date=${MONDAY}`,
        ),
      );
      expect(week.lessons.map((one) => [one.date, one.start, one.lessonNumber])).toEqual([
        [MONDAY, at(14, 0), 7],
        [FRIDAY, at(14, 0), 7],
      ]);
    });

    it('the rows of the lesson plan name the 14:00 lessons by the 7th soat', async () => {
      const s = await aeroport({ graded: true });
      const view = await classWeek(s.branch, s.classId);
      const journalId = view.lessons[0]?.journalId ?? '';
      const response = await t.get(`/api/plans/journals/${journalId}`, s.branch);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const rows = planSchema.parse(response.body).rows;
      // Quarter 1 from Monday 12 October: three Mondays and three Fridays, all at 14:00.
      expect(rows.map((one) => [one.date, one.start, one.slot])).toEqual(
        ['2026-10-12', '2026-10-16', '2026-10-19', '2026-10-23', '2026-10-26', '2026-10-30'].map(
          (date) => [date, at(14, 0), 7],
        ),
      );
    });

    it('a one-day move to a soat takes the lesson there, refuses the lunch soat, and numbers the moved lesson by its own start', async () => {
      const s = await aeroport();
      const view = await classWeek(s.branch, s.classId);
      const monday = view.lessons.find((one) => one.date === MONDAY);
      const move = (lessonNumber: number) =>
        request(t.kit.server)
          .post(`/api/timetable/lessons/${monday?.id ?? ''}/move`)
          .set('Cookie', t.admin)
          .set(BRANCH_HEADER, s.branch)
          .set(REQUEST_KEY_HEADER, randomUUID())
          .send({ date: '2026-10-13', lessonNumber, reason: 'Sports day' });
      const lunch = await move(6);
      expect(lunch.status).toBe(409);
      expect(errorCode(lunch)).toBe('move_no_slot');
      const moved = await move(3);
      expect(moved.status, JSON.stringify(moved.body)).toBe(200);
      const after = await classWeek(s.branch, s.classId);
      expect(
        after.lessons
          .filter((one) => one.date === '2026-10-13')
          .map((one) => [one.start, one.lessonNumber]),
      ).toEqual([[at(10, 40), 3]]);
      // The journal heads the moved lesson by the soat of its own start.
      const moveGrid = await t.get(`/api/journal/journals/${monday?.journalId ?? ''}`, s.branch);
      expect(moveGrid.status, JSON.stringify(moveGrid.body)).toBe(200);
      expect(
        journalGridSchema
          .parse(moveGrid.body)
          .lessons.filter((one) => one.date === '2026-10-13')
          .map((one) => [one.start, one.slot]),
      ).toEqual([[at(10, 40), 3]]);
      // The day page offers each lesson slot by its soat.
      const day = await t.get(`/api/timetable/day?classId=${s.classId}&date=${FRIDAY}`, s.branch);
      expect(day.status, JSON.stringify(day.body)).toBe(200);
      expect(dayAnswerSchema.parse(day.body).slots.map((slot) => slot.lessonNumber)).toEqual([
        1, 2, 3, 4, 7, 8,
      ]);
    });

    it('a bulk cancel of the 7th soat covers the 14:00 lesson on Monday and Friday; the lunch soat alone is empty', async () => {
      const s = await aeroport();
      const check = (date: string, lessonNumbers: number[]) =>
        t.post('/api/timetable/bulk-cancels/check', s.branch, {
          date,
          classIds: [s.classId],
          lessonNumbers,
        });
      for (const date of [MONDAY, FRIDAY]) {
        const checked = await check(date, [7]);
        expect(checked.status, JSON.stringify(checked.body)).toBe(200);
        const answer = bulkCancelCheckAnswerSchema.parse(checked.body);
        expect(answer.cancel.map((one) => one.lesson.start)).toEqual([at(14, 0)]);
      }
      const lunch = await check(MONDAY, [6]);
      expect(lunch.status).toBe(409);
      expect(errorCode(lunch)).toBe('bulk_cancel_empty');
    });

    it('an exam takes its first and last soat, and refuses the lunch soat', async () => {
      const s = await aeroport();
      const exam = (firstLesson: number, lastLesson: number) =>
        t.post('/api/timetable/exams/check', s.branch, {
          date: FRIDAY,
          firstLesson,
          lastLesson,
          title: 'Mock exam',
          subjectId: null,
          rooms: [
            {
              roomId: s.room,
              classIds: [s.classId],
              groupIds: [],
              invigilatorIds: [s.teacher.staffId],
            },
          ],
        });
      const lunch = await exam(5, 6);
      expect(lunch.status).toBe(409);
      expect(errorCode(lunch)).toBe('exam_slots');
      const checked = await exam(7, 7);
      expect(checked.status, JSON.stringify(checked.body)).toBe(200);
      const cancels = (checked.body as { cancels: { start: number }[] }).cancels;
      expect(cancels.map((one) => one.start)).toEqual([at(14, 0)]);
    });

    it('a standing exam on Friday at soat 7, the 11th slot, is read back by its soat and changed by soats', async () => {
      const s = await aeroport();
      const body = (lastLesson: number) => ({
        date: FRIDAY,
        firstLesson: 7,
        lastLesson,
        title: 'Mock exam',
        subjectId: null,
        rooms: [
          {
            roomId: s.room,
            classIds: [s.classId],
            groupIds: [],
            invigilatorIds: [s.teacher.staffId],
          },
        ],
        confirm: true,
      });
      const created = await request(t.kit.server)
        .post('/api/timetable/exams')
        .set('Cookie', t.admin)
        .set(BRANCH_HEADER, s.branch)
        .set(REQUEST_KEY_HEADER, randomUUID())
        .send(body(7));
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const id = examSaveAnswerSchema.parse(created.body).exam.id;
      const readBack = async () => {
        const response = await t.get(`/api/timetable/exams/${id}`, s.branch);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        const exam = examSchema.parse(response.body);
        return [exam.firstLesson, exam.lastLesson, exam.start, exam.end, exam.lastLessonStart];
      };
      // Soat 7 is the 11th slot of Friday's template (after the long Friday break).
      expect(await readBack()).toEqual([7, 7, at(14, 0), at(14, 40), at(14, 0)]);
      const changed = await request(t.kit.server)
        .put(`/api/timetable/exams/${id}`)
        .set('Cookie', t.admin)
        .set(BRANCH_HEADER, s.branch)
        .set(REQUEST_KEY_HEADER, randomUUID())
        .send(body(8));
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
      // Soat 8 is the 13th slot: the exam now runs to 15:30.
      expect(await readBack()).toEqual([7, 8, at(14, 0), at(15, 30), at(14, 50)]);
    });

    it('the timetable import reads the Soat column: 7 on Friday is the 14:00 lesson, 6 on Monday is lunch', async () => {
      const s = await aeroport();
      const created = await t.post('/api/timetable/versions', s.branch, {
        academicYearId: s.year,
        startsOn: '2026-10-19',
        copyFrom: null,
      });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const draft = (created.body as { id: string }).id;
      await load.row({
        branch_id: s.branch,
        version_id: draft,
        class_id: s.classId,
        subject_id: s.subject,
        teacher_id: s.teacher.staffId,
        lessons_per_week: 2,
      });
      const [subject, schoolClass, staff] = await Promise.all([
        t.database.migrator
          .selectFrom('subjects')
          .select('name_en')
          .where('id', '=', s.subject)
          .executeTakeFirstOrThrow(),
        t.database.migrator
          .selectFrom('classes')
          .select(['grade', 'name'])
          .where('id', '=', s.classId)
          .executeTakeFirstOrThrow(),
        t.database.migrator
          .selectFrom('staff')
          .select(['first_name', 'last_name', 'staff_id'])
          .where('id', '=', s.teacher.staffId)
          .executeTakeFirstOrThrow(),
      ]);
      const teacher = `${staff.last_name ?? ''} ${staff.first_name ?? ''} (${staff.staff_id ?? ''})`;
      const unit = `${String(schoolClass.grade)} ${schoolClass.name}`;
      const template = await request(t.kit.server)
        .get(`/api/timetable/versions/${draft}/pattern/import-template?language=en`)
        .set('Cookie', t.admin)
        .set(BRANCH_HEADER, s.branch)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            callback(null, Buffer.concat(chunks));
          });
        });
      expect(template.status).toBe(200);
      const row = (weekday: string, soat: string) => ({
        weekday,
        lessonNumber: soat,
        unit,
        subject: subject.name_en,
        teacher,
      });
      const upload = async (rows: ReturnType<typeof row>[]) => {
        const response = await request(t.kit.server)
          .put(`/api/timetable/versions/${draft}/pattern/imports`)
          .set('Cookie', t.admin)
          .set(BRANCH_HEADER, s.branch)
          .set('Content-Type', STUDENT_IMPORT_TYPES[0] ?? '')
          .send(await filledPatternTemplate(template.body as Buffer, rows));
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        return patternImportPreviewSchema.parse(response.body);
      };
      const lunch = await upload([row('Monday', '6'), row('Friday', '7')]);
      expect(lunch.rows.map((one) => one.problems.map((problem) => problem.code))).toEqual([
        ['pattern_import_no_slot'],
        [],
      ]);
      const good = await upload([row('Monday', '7'), row('Friday', '7')]);
      expect(
        good.rows.every((one) => one.problems.length === 0),
        JSON.stringify(good.rows),
      ).toBe(true);
      const confirmed = await t.post(
        `/api/timetable/versions/${draft}/pattern/imports/${good.importId}/confirm`,
        s.branch,
        { removes: [] },
      );
      expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
      const blocks = await t.database.migrator
        .selectFrom('pattern_blocks')
        .select(['weekday', 'slot_position', 'start_minutes'])
        .where('version_id', '=', draft)
        .orderBy('weekday')
        .execute();
      expect(blocks).toEqual([
        { weekday: 1, slot_position: 13, start_minutes: at(14, 0) },
        { weekday: 5, slot_position: 11, start_minutes: at(14, 0) },
      ]);
    });

    it('a lesson whose start falls in no soat has no number, shows its time, and is listed on the page', async () => {
      // The 7th soat rings at 14:05: the 14:00 lesson starts in no soat.
      const s = await aeroport({
        soats: [
          ...AEROPORT.slice(0, 6),
          { start: '14:05', end: '14:45' },
          { start: '14:50', end: '15:30' },
        ],
      });
      const view = await classWeek(s.branch, s.classId);
      expect(
        view.lessons
          .filter((one) => one.date === MONDAY)
          .map((one) => [one.start, one.lessonNumber]),
      ).toEqual([[at(14, 0), null]]);
      const journalId = view.lessons[0]?.journalId ?? '';
      const grid = await t.get(`/api/journal/journals/${journalId}`, s.branch);
      expect(grid.status, JSON.stringify(grid.body)).toBe(200);
      const monday = journalGridSchema.parse(grid.body).lessons.find((one) => one.date === MONDAY);
      expect([monday?.slot, monday?.start]).toEqual([null, at(14, 0)]);
      const page = await read(s.branch, TOMORROW);
      expect(page.templates.map((one) => [one.kind, one.template.name, one.starts])).toEqual([
        ['outside', 'Week', [at(14, 0)]],
        ['outside', 'Friday', [at(14, 0)]],
      ]);
      expect(
        page.lessons.filter((one) => one.date === MONDAY).map((one) => [one.kind, one.starts]),
      ).toEqual([['outside', [at(14, 0)]]]);
    });

    it('a week whose days have other soats is on the clock axis, in the answer the files read too', async () => {
      const s = await aeroport();
      const later = await save(s.branch, '2026-10-14', AEROPORT.slice(0, 7));
      expect(later.status, JSON.stringify(later.body)).toBe(200);
      const view = await classWeek(s.branch, s.classId);
      expect(view.days.filter((day) => day.axis === 'slots' && day.slots.length > 0)).toEqual([]);
      expect(view.days.some((day) => day.axis === 'clock')).toBe(true);
      // The next week has one bell schedule: soat rows again.
      const next = await classWeek(s.branch, s.classId, '2026-10-19');
      expect(next.days.filter((day) => day.slots.length > 0).every((day) => day.soats)).toBe(true);
    });

    it('never lists another branch\u2019s templates or lessons', async () => {
      const s = await aeroport();
      const drift = await t.createSlotType(s.branch, 'Short', 'lesson', 35);
      const early = await t.createTemplate(s.branch, 'Early', [drift, drift], '08:00');
      await t.assign(s.branch, early, { level: 'weekday', weekday: 3 });
      expect((await read(s.branch, TOMORROW)).templates).not.toEqual([]);
      const other = await t.newBranch();
      await save(other, TOMORROW);
      const answer = await read(other, TOMORROW);
      expect([answer.templates, answer.lessons, answer.lessonCount]).toEqual([[], [], 0]);
    });

    it('lists a template slot and a dated lesson that fall in no soat, and a soat that holds two', async () => {
      const s = await aeroport();
      const drift = await t.createSlotType(s.branch, 'Short', 'lesson', 35);
      const early = await t.createTemplate(s.branch, 'Early', [drift, drift], '08:00');
      await t.assign(s.branch, early, { level: 'weekday', weekday: 3 });
      const answer: BellScheduleAnswer = await read(s.branch, TOMORROW);
      expect(answer.templates.map((one) => [one.kind, one.template.name, one.weekdays])).toEqual([
        ['outside', 'Early', [3]],
      ]);
      // A one-day move of Monday's lesson to 08:00 is not possible (no slot there); the
      // drifting template on a Thursday puts two lessons in one soat.
      const shifted = await t.createTemplate(s.branch, 'Drift', [drift, drift], '09:00');
      await t.assign(s.branch, shifted, { level: 'weekday', weekday: 4 });
      const again = await read(s.branch, TOMORROW);
      expect(
        again.templates.map((one) => [one.kind, one.template.name, one.soat, one.starts]),
      ).toContainEqual(['shared', 'Drift', 1, [at(9, 0), at(9, 35)]]);
    });
  });

  it('two lessons of one class in one soat: both shown in that soat, and a pick cancels one or both', async () => {
    const s = await aeroport({ drift: true });
    const WEDNESDAY = '2026-10-14';
    const view = await classWeek(s.branch, s.classId);
    expect(
      view.lessons
        .filter((one) => one.date === WEDNESDAY)
        .map((one) => [one.start, one.lessonNumber]),
    ).toEqual([
      [at(9, 0), 1],
      [at(9, 35), 1],
    ]);
    const check = (picks: object[]) =>
      t.post('/api/timetable/bulk-cancels/check', s.branch, {
        date: WEDNESDAY,
        classIds: [s.classId],
        lessonNumbers: [1],
        picks,
      });
    const asked = await check([]);
    expect(asked.status).toBe(409);
    expect(errorCode(asked)).toBe('soat_two_lessons');
    const one = await check([{ classId: s.classId, lessonNumber: 1, lessonStarts: ['09:35'] }]);
    expect(one.status, JSON.stringify(one.body)).toBe(200);
    expect(bulkCancelCheckAnswerSchema.parse(one.body).cancel.map((it) => it.lesson.start)).toEqual(
      [at(9, 35)],
    );
    const both = await check([
      { classId: s.classId, lessonNumber: 1, lessonStarts: ['09:00', '09:35'] },
    ]);
    expect(both.status, JSON.stringify(both.body)).toBe(200);
    expect(
      bulkCancelCheckAnswerSchema
        .parse(both.body)
        .cancel.map((it) => it.lesson.start)
        .sort((a, b) => a - b),
    ).toEqual([at(9, 0), at(9, 35)]);
  });

  it('refuses a soat that holds two lessons of the class until the start names one', async () => {
    const s = await aeroport();
    const short = await t.createSlotType(s.branch, 'Short', 'lesson', 35);
    const drift = await t.createTemplate(s.branch, 'Drift', [short, short, short], '09:00');
    await t.assign(s.branch, drift, { level: 'weekday', weekday: 2 }, '2026-10-13');
    const view = await classWeek(s.branch, s.classId);
    const monday = view.lessons.find((one) => one.date === MONDAY);
    const move = (body: object) =>
      request(t.kit.server)
        .post(`/api/timetable/lessons/${monday?.id ?? ''}/move`)
        .set('Cookie', t.admin)
        .set(BRANCH_HEADER, s.branch)
        .set(REQUEST_KEY_HEADER, randomUUID())
        .send({ date: '2026-10-13', reason: 'Sports day', ...body });
    const asked = await move({ lessonNumber: 1 });
    expect(asked.status, JSON.stringify(asked.body)).toBe(409);
    expect(errorCode(asked)).toBe('soat_two_lessons');
    expect(
      (asked.body as { error: { details: { lessonStarts: string[] }[] } }).error.details[0]
        ?.lessonStarts,
    ).toEqual(['09:00', '09:35']);
    const named = await move({ lessonNumber: 1, lessonStart: '09:35' });
    expect(named.status, JSON.stringify(named.body)).toBe(200);
    const bulk = await t.post('/api/timetable/bulk-cancels/check', s.branch, {
      date: '2026-10-20',
      classIds: [s.classId],
      lessonNumbers: [1],
    });
    expect(bulk.status).toBe(409);
    expect(errorCode(bulk)).toBe('soat_two_lessons');
    // The exam asks the same, and takes the lesson named by its start.
    const exam = (body: object) =>
      t.post('/api/timetable/exams/check', s.branch, {
        date: '2026-10-20',
        title: 'Mock exam',
        subjectId: null,
        rooms: [
          {
            roomId: s.room,
            classIds: [s.classId],
            groupIds: [],
            invigilatorIds: [s.teacher.staffId],
          },
        ],
        ...body,
      });
    const unnamed = await exam({ firstLesson: 1, lastLesson: 1 });
    expect(unnamed.status).toBe(409);
    expect(errorCode(unnamed)).toBe('soat_two_lessons');
    const startNamed = await exam({
      firstLesson: 1,
      lastLesson: 1,
      firstLessonStart: '09:35',
      lastLessonStart: '09:35',
    });
    expect(startNamed.status, JSON.stringify(startNamed.body)).toBe(200);
  });
  // Task 11.41, S8 (review round 1, finding 3): a move proposed by the assistant keeps the start of
  // its slot, so a Confirm after the bells changed is refused, never moves the lesson elsewhere.
  describe('the assistant’s one-day move', () => {
    it('requires the start of the slot in the tool, and counts a refusal at Confirm as outdated', () => {
      const line = SUPER_ADMIN_CHANGES['POST /api/timetable/lessons/:id/move'];
      if (line?.kind !== 'change') throw new Error('The move is a change of the assistant.');
      const schema = changeBodySchemaOf(
        'POST /api/timetable/lessons/:id/move',
        line,
        OPEN_FILTER,
      ) as {
        required?: string[];
      };
      expect(schema.required).toEqual(expect.arrayContaining(['lessonNumber', 'lessonStart']));
      expect(line.outdatedCodes).toContain('move_no_slot');
    });

    it('a move named by soat and start is refused once the bells put that start in another soat', async () => {
      const s = await aeroport();
      const view = await classWeek(s.branch, s.classId);
      const monday = view.lessons.find((one) => one.date === MONDAY);
      // A new bell schedule from Wednesday with an early soat first: 14:00 is now the 8th soat.
      const shifted = await save(s.branch, '2026-10-14', [
        { start: '08:10', end: '08:50' },
        ...AEROPORT.slice(0, 7),
      ]);
      expect(shifted.status, JSON.stringify(shifted.body)).toBe(200);
      const move = (body: object) =>
        request(t.kit.server)
          .post(`/api/timetable/lessons/${monday?.id ?? ''}/move`)
          .set('Cookie', t.admin)
          .set(BRANCH_HEADER, s.branch)
          .set(REQUEST_KEY_HEADER, randomUUID())
          .send({ date: '2026-10-15', reason: 'Concert', ...body });
      // As proposed before the change: the 7th soat at 14:00.
      const stale = await move({ lessonNumber: 7, lessonStart: '14:00' });
      expect(stale.status).toBe(409);
      expect(errorCode(stale)).toBe('move_no_slot');
      const fresh = await move({ lessonNumber: 8, lessonStart: '14:00' });
      expect(fresh.status, JSON.stringify(fresh.body)).toBe(200);
    });
  });
});
