import { randomUUID } from 'node:crypto';
import {
  BRANCH_HEADER,
  REQUEST_KEY_HEADER,
  bellScheduleAnswerSchema,
  bulkCancelCheckAnswerSchema,
  dayAnswerSchema,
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
import { hoursOf, publishOf, QUARTERS } from '../../testing/published-scene.js';
import { errorCode } from '../../testing/sign-in-kit.js';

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

// docs/spec/03-school-setup.md, Bell schedule; docs/spec/06-timetable.md, Model, Soat; task 11.41.
describe('the bell schedule', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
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
  async function aeroport(input: { bells?: boolean } = {}) {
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
      '09:00',
    );
    const friday = await t.createTemplate(
      branch,
      'Friday',
      [...[1, 2, 3, 4].flatMap(() => [lesson, pause]), juma, pause, lesson, pause, lesson],
      '09:00',
    );
    await t.assign(branch, week);
    await t.assign(branch, friday, { level: 'weekday', weekday: 5 });
    if (input.bells !== false) {
      const saved = await save(branch, TOMORROW);
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    }
    const subject = await load.classes.subject({ grades: [7], journalType: 'attendance_only' });
    const room = await load.classes.room(branch);
    const classId = await load.classes.schoolClass(branch, year, { grade: 7, room });
    const browser = await t.kit.completeSession('Dilnoza', 'Qodirova');
    await t.kit.giveRole(browser.account.id, {
      role: 'teacher',
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
      branchId: branch,
    });
    const teacher = await load.teacher(branch, {
      subjects: [{ subject, grades: [7] }],
      accountId: browser.account.id,
    });
    await hoursOf(t, branch, teacher.staffId);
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
      lessons_per_week: 2,
    });
    // Monday: the 13th slot (14:00); Friday: the 11th slot (14:00).
    for (const [weekday, slotPosition] of [
      [1, 13],
      [5, 11],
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
        expect(
          home.lessons.filter((one) => one.start === at(14, 0)).map((one) => one.lessonNumber),
        ).toEqual([7, 7]);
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
  });
});
