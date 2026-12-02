import { randomUUID } from 'node:crypto';
import {
  BRANCH_HEADER,
  REQUEST_KEY_HEADER,
  assistantConversationSchema,
  type AssistantConversation,
} from '@sodiq/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  FakeModel,
  answer,
  calls,
  lastResults,
  type FakeTurn,
} from '../../testing/assistant-model.js';
import { dayTemplatesKit, MONDAY, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import { Transactions } from '../../database/transactions.js';
import { Audit } from '../audit/audit.service.js';
import { saveCells } from '../journal/cells.js';
import { GENERATED_TOOLS } from './tools.generated.js';
import { settle } from '../../testing/assistant-kit.js';

// Task 11.13 (pull request #376). `edge/people-roles-accounts`, The assistant: "'Cancel today,
// there is no electricity' at 11:05 after lesson 3 began. Today cannot become a day off
// (`edge/time-dates-calendar`). The assistant proposes a bulk cancel for the branch from the next
// slot that has not begun, asks about the lesson in progress …". Here the day has three lessons
// (08:00, 08:55, 09:50) and the person writes at 09:00, while lesson 2 is in progress: a day off
// for today is refused by the calendar's own preview and adds no step; the bulk cancel from
// lesson 3 is proposed with the platform's own check, and Confirm cancels lesson 3 alone. When
// lesson 3 has begun before Confirm, the check run again differs and nothing is cancelled
// (plan review, should fix 14). All names are invented.

const QUARTERS = [
  ['2026-09-01', '2026-10-31'],
  ['2026-11-09', '2026-12-28'],
  ['2027-01-11', '2027-03-20'],
  ['2027-03-30', '2027-05-31'],
] as const;

const at = (time: string): Date => new Date(`${MONDAY}T${time}:00+05:00`);

const tool = (route: string): string => GENERATED_TOOLS[route]?.name ?? '';
const CALENDAR_CREATE = `propose_${tool('POST /api/setup/calendar-entries')}`.slice(0, 64);
const BULK = `propose_${tool('POST /api/timetable/bulk-cancels')}`.slice(0, 64);
const BULK_CHECK = tool('POST /api/timetable/bulk-cancels/check');

describe('the assistant at a power cut: no day off today, a bulk cancel from the next slot', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  const model = new FakeModel();
  let branch: string;
  let oxford: string;
  let vice: { cookie: string };
  let shared: { other: string; oxford7: string; START: string };

  /** The branch of the shared-block test, set up while the admin's session of the kit is fresh. */
  async function sharedScene() {
    const other = await t.newBranch();
    const year = await load.classes.year(other);
    for (const [index, [start, end]] of QUARTERS.entries()) {
      await t.database.migrator
        .updateTable('quarters')
        .set({ start_date: start, end_date: end })
        .where('academic_year_id', '=', year)
        .where('number', '=', index + 1)
        .execute();
    }
    const lesson = await t.createSlotType(other, 'Lesson', 'lesson', 45);
    const template = await t.createTemplate(other, 'Regular', [lesson]);
    await t.assign(other, template);
    const english = await load.classes.subject({ grades: [7], journalType: 'attendance_only' });
    const oxford7 = await load.classes.schoolClass(other, year, { grade: 7, name: 'Oxford' });
    const princeton7 = await load.classes.schoolClass(other, year, { grade: 7, name: 'Princeton' });
    const START = '2026-10-19';
    const created = await t.post('/api/timetable/versions', other, {
      academicYearId: year,
      startsOn: START,
      copyFrom: null,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const version = (created.body as { id: string }).id;
    const rows: string[] = [];
    for (const [index, classIds] of [[oxford7, princeton7], [princeton7], [oxford7]].entries()) {
      const group = await load.classes.group(other, year, english, classIds, {
        name: `7-E-${String(index + 1)}`,
      });
      const teacher = await load.teacher(other, { subjects: [{ subject: english, grades: [7] }] });
      const entry = await t.database.migrator
        .insertInto('staff_availability')
        .values({ branch_id: other, staff_id: teacher.staffId, valid_from: '2026-09-01' })
        .returning(['id', 'valid_until'])
        .executeTakeFirstOrThrow();
      await t.database.migrator
        .insertInto('staff_availability_ranges')
        .values({
          entry_id: entry.id,
          branch_id: other,
          staff_id: teacher.staffId,
          weekday: 1,
          start_minutes: 0,
          end_minutes: 1440,
          valid_from: '2026-09-01',
          valid_until: entry.valid_until,
        })
        .execute();
      rows.push(
        await load.row({
          branch_id: other,
          version_id: version,
          group_id: group,
          subject_id: english,
          teacher_id: teacher.staffId,
          lessons_per_week: 1,
        }),
      );
    }
    const placed = await t.post(`/api/timetable/versions/${version}/pattern`, other, {
      loadRowId: rows[0],
      weekday: 1,
      slotPosition: 1,
    });
    expect(placed.status, JSON.stringify(placed.body)).toBe(201);
    const confirmedTemplates = await t.post(
      `/api/timetable/versions/${version}/templates/confirm`,
      other,
    );
    expect(confirmedTemplates.status, JSON.stringify(confirmedTemplates.body)).toBe(200);
    await load.freeEditLock(version);
    const published = await request(t.kit.server)
      .post(`/api/timetable/versions/${version}/publish`)
      .set('Cookie', t.admin)
      .set(BRANCH_HEADER, other)
      .set(REQUEST_KEY_HEADER, randomUUID())
      .send({ startsOn: START });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    return { other, oxford7, START };
  }

  beforeAll(async () => {
    t = await dayTemplatesKit({ assistantModel: model, listen: true, jobs: true });
    load = new LoadKit(t.database.migrator);
    branch = await t.newBranch();
    const year = await load.classes.year(branch);
    for (const [index, [start, end]] of QUARTERS.entries()) {
      await t.database.migrator
        .updateTable('quarters')
        .set({ start_date: start, end_date: end })
        .where('academic_year_id', '=', year)
        .where('number', '=', index + 1)
        .execute();
    }
    const lesson = await t.createSlotType(branch, 'Lesson', 'lesson', 45);
    const pause = await t.createSlotType(branch, 'Break', 'break', 10);
    const regular = await t.createTemplate(branch, 'Regular', [
      lesson,
      pause,
      lesson,
      pause,
      lesson,
    ]);
    await t.assign(branch, regular);
    oxford = await load.classes.schoolClass(branch, year, {
      grade: 7,
      name: 'Oxford',
      room: await load.classes.room(branch),
    });
    const created = await t.post('/api/timetable/versions', branch, {
      academicYearId: year,
      startsOn: MONDAY,
      copyFrom: null,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const version = (created.body as { id: string }).id;
    for (const position of [1, 3, 5]) {
      const subject = await load.classes.subject({ grades: [7], journalType: 'attendance_only' });
      const teacher = await load.teacher(branch, { subjects: [{ subject, grades: [7] }] });
      const entry = await t.database.migrator
        .insertInto('staff_availability')
        .values({ branch_id: branch, staff_id: teacher.staffId, valid_from: '2026-09-01' })
        .returning(['id', 'valid_until'])
        .executeTakeFirstOrThrow();
      await t.database.migrator
        .insertInto('staff_availability_ranges')
        .values({
          entry_id: entry.id,
          branch_id: branch,
          staff_id: teacher.staffId,
          weekday: 1,
          start_minutes: 0,
          end_minutes: 1440,
          valid_from: '2026-09-01',
          valid_until: entry.valid_until,
        })
        .execute();
      const row = await load.row({
        branch_id: branch,
        version_id: version,
        class_id: oxford,
        subject_id: subject,
        teacher_id: teacher.staffId,
        lessons_per_week: 1,
      });
      const placed = await t.post(`/api/timetable/versions/${version}/pattern`, branch, {
        loadRowId: row,
        weekday: 1,
        slotPosition: position,
      });
      expect(placed.status, JSON.stringify(placed.body)).toBe(201);
    }
    const confirmed = await t.post(`/api/timetable/versions/${version}/templates/confirm`, branch);
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    await load.freeEditLock(version);
    const published = await request(t.kit.server)
      .post(`/api/timetable/versions/${version}/publish`)
      .set('Cookie', t.admin)
      .set(BRANCH_HEADER, branch)
      .set(REQUEST_KEY_HEADER, randomUUID())
      .send({ startsOn: MONDAY });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    await t.database.migrator
      .updateTable('assistant_settings')
      .set({ school_on: true, roles_on: ['super_admin', 'academic_vice_principal'] })
      .execute();
    shared = await sharedScene();
    // Monday 09:00: lesson 2 (08:55) is in progress, lesson 3 (09:50) has not begun.
    t.clock.set(at('09:00'));
    const browser = await t.kit.completeSession('Gulnora', 'Askarova');
    await t.kit.giveRole(browser.account.id, { role: 'academic_vice_principal', branchId: branch });
    vice = { cookie: browser.cookie };
  });

  afterAll(async () => {
    await t.close();
  });

  const cancelledNumbers = async (): Promise<number[]> => {
    const rows = await t.database.migrator
      .selectFrom('lessons')
      .select(['starts_at', 'cancel_cause'])
      .where('branch_id', '=', branch)
      .where('lesson_date', '=', MONDAY)
      .orderBy('starts_at')
      .execute();
    return rows.flatMap((row, index) => (row.cancel_cause === null ? [] : [index + 1]));
  };

  /** The model: a day off for today first, then the check, then the bulk cancel it lists. */
  const powerCut = (): FakeTurn[] => [
    calls({
      name: CALENDAR_CREATE,
      args: {
        body: {
          kind: 'day_off',
          name: 'Power cut',
          firstDate: MONDAY,
          lastDate: MONDAY,
          gradeFrom: null,
          gradeTo: null,
          dayTemplateId: null,
          followsWeekday: null,
          examWeek: null,
        },
        summary: 'Make today a day off.',
      },
    }),
    calls({
      name: BULK_CHECK,
      args: { body: { date: MONDAY, classIds: [oxford], lessonNumbers: [3] } },
    }),
    (request) => {
      const check = lastResults(request).at(-1)?.result as {
        data?: { cancel?: { lesson: { id: string } }[] };
      };
      return calls({
        name: BULK,
        args: {
          body: {
            date: MONDAY,
            classIds: [oxford],
            lessonNumbers: [3],
            reason: 'No electricity',
            blocks: [],
            lessonIds: (check.data?.cancel ?? []).map((one) => one.lesson.id),
            dataChoices: [],
          },
          summary: 'Cancel lesson 3 of 7 Oxford today.',
        },
      })(request, 'region');
    },
    answer('Today cannot become a day off. I propose to cancel lesson 3; lesson 2 has begun.'),
  ];

  const askPowerCut = async (): Promise<AssistantConversation> => {
    model.script(...powerCut());
    const response = await request(t.kit.server)
      .post('/api/assistant/questions')
      .set('Cookie', vice.cookie)
      .set(BRANCH_HEADER, branch)
      .send({
        role: 'academic_vice_principal',
        text: 'We had a power cut, cancel the rest of today.',
      });
    expect(response.status, JSON.stringify(response.body).slice(0, 500)).toBe(202);
    await settle(t.app, response, vice.cookie, branch);
    return assistantConversationSchema.parse(
      (response.body as { conversation: unknown }).conversation,
    );
  };

  const confirm = (id: string) =>
    request(t.kit.server)
      .post(`/api/assistant/proposals/${id}/confirm`)
      .set('Cookie', vice.cookie)
      .set(BRANCH_HEADER, branch)
      .send({ role: 'academic_vice_principal' });

  // Task 11.21 (`02`, Reading and proposing: "A confirmed proposal can be undone"; review of the
  // code, must fix 4): two one-day cancels of the next Monday confirmed, then undone: the Undo
  // proposes the restore of each lesson, the last first, and its Confirm gives both lessons back.
  it('undoes two confirmed lesson cancels by proposing their restores, and Confirm gives the lessons back (task 11.21)', async () => {
    const nextMonday = '2026-10-19';
    const lessons = await t.database.migrator
      .selectFrom('lessons')
      .select(['id', 'cancel_cause'])
      .where('branch_id', '=', branch)
      .where('lesson_date', '=', nextMonday)
      .where('class_id', '=', oxford)
      .orderBy('starts_at')
      .execute();
    expect(lessons.length).toBeGreaterThanOrEqual(2);
    const [first, second] = lessons;
    const cancel = (id: string, reason: string) => ({
      name: `propose_${tool('POST /api/timetable/lessons/:id/cancel')}`.slice(0, 64),
      args: { id, body: { reason }, summary: `Cancel the lesson: ${reason}` },
    });
    model.script(
      calls(cancel(first?.id ?? '', 'Trip'), cancel(second?.id ?? '', 'Trip')),
      answer('I propose to cancel the two lessons.'),
    );
    const asked = await request(t.kit.server)
      .post('/api/assistant/questions')
      .set('Cookie', vice.cookie)
      .set(BRANCH_HEADER, branch)
      .send({ role: 'academic_vice_principal', text: 'Cancel lessons 1 and 2 of next Monday.' });
    expect(asked.status, JSON.stringify(asked.body).slice(0, 500)).toBe(202);
    await settle(t.app, asked, vice.cookie, branch);
    const proposed = assistantConversationSchema.parse(
      (asked.body as { conversation: unknown }).conversation,
    );
    const proposal = proposed.proposals.at(-1);
    expect(proposal?.steps).toHaveLength(2);
    const confirmed = await confirm(proposal?.id ?? '');
    expect(confirmed.status, JSON.stringify(confirmed.body).slice(0, 500)).toBe(200);
    const causes = async () =>
      (
        await t.database.migrator
          .selectFrom('lessons')
          .select(['id', 'cancel_cause'])
          .where('id', 'in', [first?.id ?? '', second?.id ?? ''])
          .orderBy('starts_at')
          .execute()
      ).map((row) => row.cancel_cause);
    expect((await causes()).every((cause) => cause !== null)).toBe(true);

    const undone = await request(t.kit.server)
      .post(`/api/assistant/proposals/${proposal?.id ?? ''}/undo`)
      .set('Cookie', vice.cookie)
      .set(BRANCH_HEADER, branch)
      .send({ role: 'academic_vice_principal' });
    expect(undone.status, JSON.stringify(undone.body).slice(0, 500)).toBe(200);
    const reverses = (
      undone.body as { conversation: AssistantConversation }
    ).conversation.proposals.at(-1);
    expect(reverses?.steps.map((step) => step.action)).toEqual([
      tool('POST /api/timetable/lessons/:id/restore'),
      tool('POST /api/timetable/lessons/:id/restore'),
    ]);
    const stored = await t.database.migrator
      .selectFrom('assistant_proposals')
      .select('steps')
      .where('id', '=', reverses?.id ?? '')
      .executeTakeFirstOrThrow();
    expect((stored.steps as { url: string }[]).map((step) => step.url)).toEqual([
      `/api/timetable/lessons/${second?.id ?? ''}/restore`,
      `/api/timetable/lessons/${first?.id ?? ''}/restore`,
    ]);
    const restored = await confirm(reverses?.id ?? '');
    expect(restored.status, JSON.stringify(restored.body).slice(0, 500)).toBe(200);
    expect(await causes()).toEqual([null, null]);
  });

  // Task 11.21 (plan decision 11; spec review of the code, should fix 1): one Undo of two kinds of
  // change, a lesson cancel and then a class archive: the restore of the class first, then the
  // lesson's, each through its own route, and Confirm gives both back.
  it('undoes a lesson cancel and a class archive of one proposal, the last change first (task 11.21)', async () => {
    const oxfordRow = await t.database.migrator
      .selectFrom('classes')
      .select('academic_year_id')
      .where('id', '=', oxford)
      .executeTakeFirstOrThrow();
    const harvard = await load.classes.schoolClass(branch, oxfordRow.academic_year_id, {
      grade: 9,
      name: 'Harvard',
    });
    const lesson = await t.database.migrator
      .selectFrom('lessons')
      .select('id')
      .where('branch_id', '=', branch)
      .where('lesson_date', '=', '2026-10-26')
      .where('cancel_cause', 'is', null)
      .orderBy('starts_at')
      .executeTakeFirstOrThrow();
    model.script(
      calls(
        {
          name: `propose_${tool('POST /api/timetable/lessons/:id/cancel')}`.slice(0, 64),
          args: { id: lesson.id, body: { reason: 'Trip' }, summary: 'Cancel the lesson: Trip' },
        },
        {
          name: `propose_${tool('POST /api/classes/:id/archive')}`.slice(0, 64),
          args: { id: harvard, summary: 'Archive the class Harvard.' },
        },
      ),
      answer('Proposed.'),
    );
    const asked = await request(t.kit.server)
      .post('/api/assistant/questions')
      .set('Cookie', vice.cookie)
      .set(BRANCH_HEADER, branch)
      .send({ role: 'academic_vice_principal', text: 'Cancel the lesson and archive Harvard.' });
    expect(asked.status, JSON.stringify(asked.body).slice(0, 500)).toBe(202);
    await settle(t.app, asked, vice.cookie, branch);
    const proposal = assistantConversationSchema
      .parse((asked.body as { conversation: unknown }).conversation)
      .proposals.at(-1);
    expect(proposal?.steps).toHaveLength(2);
    expect((await confirm(proposal?.id ?? '')).status).toBe(200);
    const state = async () => ({
      lesson: (
        await t.database.migrator
          .selectFrom('lessons')
          .select('cancel_cause')
          .where('id', '=', lesson.id)
          .executeTakeFirstOrThrow()
      ).cancel_cause,
      archived: (
        await t.database.migrator
          .selectFrom('classes')
          .select('archived_at')
          .where('id', '=', harvard)
          .executeTakeFirstOrThrow()
      ).archived_at,
    });
    const after = await state();
    expect(after.lesson).not.toBeNull();
    expect(after.archived).not.toBeNull();

    const undone = await request(t.kit.server)
      .post(`/api/assistant/proposals/${proposal?.id ?? ''}/undo`)
      .set('Cookie', vice.cookie)
      .set(BRANCH_HEADER, branch)
      .send({ role: 'academic_vice_principal' });
    expect(undone.status, JSON.stringify(undone.body).slice(0, 500)).toBe(200);
    const reverses = (
      undone.body as { conversation: AssistantConversation }
    ).conversation.proposals.at(-1);
    const stored = await t.database.migrator
      .selectFrom('assistant_proposals')
      .select('steps')
      .where('id', '=', reverses?.id ?? '')
      .executeTakeFirstOrThrow();
    expect((stored.steps as { url: string }[]).map((step) => step.url)).toEqual([
      `/api/classes/${harvard}/restore`,
      `/api/timetable/lessons/${lesson.id}/restore`,
    ]);
    expect((await confirm(reverses?.id ?? '')).status).toBe(200);
    expect(await state()).toEqual({ lesson: null, archived: null });
  });

  // Task 11.21, build plan "Done when": "a question of 60 cancels goes past 40 reads, offers
  // Continue and finishes in the next part with nothing proposed twice" (`edge/people-roles-
  // accounts`, "Cancel these 60 lessons"; spec review of the code, must fix 2). Lessons of the
  // second quarter, which no other test of this file touches; a cancel proposed again in the next
  // part with other words is the same target (`targetOf` leaves the reason out).
  it('proposes 40 of 60 lesson cancels, offers Continue, and the next part proposes the other 20 with nothing proposed twice (task 11.21)', async () => {
    await t.database.migrator
      .updateTable('assistant_settings')
      .set({ question_actions: 40, proposal_steps: 100, daily_limit: 0 })
      .execute();
    const lessons = (
      await t.database.migrator
        .selectFrom('lessons')
        .select('id')
        .where('branch_id', '=', branch)
        .where('lesson_date', '>=', '2026-11-09')
        .where('cancel_cause', 'is', null)
        .orderBy('starts_at')
        .orderBy('id')
        .limit(60)
        .execute()
    ).map((row) => row.id);
    expect(lessons).toHaveLength(60);
    const cancel = (id: string, reason: string) => ({
      name: `propose_${tool('POST /api/timetable/lessons/:id/cancel')}`.slice(0, 64),
      args: { id, body: { reason }, summary: `Cancel the lesson: ${reason}` },
    });
    const ask = async (body: Record<string, unknown>) => {
      const response = await request(t.kit.server)
        .post('/api/assistant/questions')
        .set('Cookie', vice.cookie)
        .set(BRANCH_HEADER, branch)
        .send({ role: 'academic_vice_principal', ...body });
      expect(response.status, JSON.stringify(response.body).slice(0, 500)).toBe(202);
      await settle(t.app, response, vice.cookie, branch);
      return assistantConversationSchema.parse(
        (response.body as { conversation: unknown }).conversation,
      );
    };
    const lessonsOf = async (proposalId: string) =>
      (
        (
          await t.database.migrator
            .selectFrom('assistant_proposals')
            .select('steps')
            .where('id', '=', proposalId)
            .executeTakeFirstOrThrow()
        ).steps as { url: string }[]
      ).map((step) => step.url.split('/').at(-2) ?? '');

    model.script(
      calls(...lessons.map((id) => cancel(id, 'School trip'))),
      answer('40 lessons proposed; 20 are left. Press Continue.'),
    );
    const first = await ask({ text: 'Cancel these 60 lessons for the school trip.' });
    expect(first.messages.at(-1)).toEqual(
      expect.objectContaining({ kind: 'answer', continues: true }),
    );
    const part1 = first.proposals.at(-1);
    expect(part1?.steps).toHaveLength(40);
    const confirmed = await confirm(part1?.id ?? '');
    expect(confirmed.status, JSON.stringify(confirmed.body).slice(0, 500)).toBe(200);

    // The next part: the 20 left, and a lesson of part 1 again in other words.
    model.script(
      calls(
        ...lessons.slice(40).map((id) => cancel(id, 'School trip')),
        cancel(lessons[0] ?? '', 'The whole school is away'),
      ),
      answer('Done.'),
    );
    const second = await ask({ text: 'Continue', conversationId: first.id, continue: true });
    const results = lastResults(model.requests.at(-1) ?? { system: '', turns: [], tools: [] });
    expect(results.at(-1)?.result).toEqual({ error: 'already_proposed' });
    const part2 = second.proposals.at(-1);
    expect(part2?.id).not.toBe(part1?.id);
    expect(part2?.steps).toHaveLength(20);
    expect(second.messages.at(-1)).toEqual(expect.objectContaining({ continues: false }));
    const together = [...(await lessonsOf(part1?.id ?? '')), ...(await lessonsOf(part2?.id ?? ''))];
    expect(new Set(together).size).toBe(60);
    expect([...together].sort()).toEqual([...lessons].sort());
  }, 300_000);

  // `edge/people-roles-accounts`, "Add an extra lesson": no listed route adds one, and the move
  // that exists stays inside the quarter (`edge/time-dates-calendar`): the route refuses a move
  // into another quarter at Confirm, and the lesson is as it was.
  it('runs a proposed move into another quarter through its route, which refuses it', async () => {
    const lesson3 = await t.database.migrator
      .selectFrom('lessons')
      .select(['id', 'lesson_date', 'starts_at', 'cancel_cause'])
      .where('branch_id', '=', branch)
      .where('lesson_date', '=', MONDAY)
      .orderBy('starts_at', 'desc')
      .executeTakeFirstOrThrow();
    model.script(
      calls({
        name: `propose_${tool('POST /api/timetable/lessons/:id/move')}`.slice(0, 64),
        args: {
          id: lesson3.id,
          // Task 11.41 (S8): the tool takes the slot's soat and its start.
          body: { date: '2026-11-10', lessonNumber: 1, lessonStart: '08:00', reason: 'Power cut' },
          summary: 'Move lesson 3 to 10 November.',
        },
      }),
      answer('I propose to move the lesson.'),
    );
    const asked = await request(t.kit.server)
      .post('/api/assistant/questions')
      .set('Cookie', vice.cookie)
      .set(BRANCH_HEADER, branch)
      .send({ role: 'academic_vice_principal', text: 'Hold lesson 3 another day instead.' });
    expect(asked.status, JSON.stringify(asked.body).slice(0, 400)).toBe(202);
    await settle(t.app, asked, vice.cookie, branch);
    const proposal = assistantConversationSchema.parse(
      (asked.body as { conversation: unknown }).conversation,
    ).proposals[0];
    // The lesson is named in the platform's words (class, date, slot), read from the day.
    expect(proposal?.steps[0]?.previewLessons.map((one) => [one.unitName, one.date])).toEqual([
      ['7 Oxford', MONDAY],
    ]);
    const confirmed = await confirm(proposal?.id ?? '');
    expect(confirmed.status).toBe(200);
    const state = assistantConversationSchema.parse(confirmed.body).proposals[0]?.steps[0];
    expect(state?.state).toBe('refused');
    expect(state?.code ?? '').toMatch(/^move_/);
    const after = await t.database.migrator
      .selectFrom('lessons')
      .select(['id', 'lesson_date', 'starts_at', 'cancel_cause'])
      .where('id', '=', lesson3.id)
      .executeTakeFirstOrThrow();
    expect(after).toEqual(lesson3);
  });

  it('refuses a day off today at the proposal, proposes the bulk cancel from lesson 3 with its lessons, and cancels lesson 3 alone at Confirm', async () => {
    const conversation = await askPowerCut();
    // Turn by turn the model was given: the calendar's refusal, the check, the step.
    const given = model.requests.flatMap((one) => lastResults(one));
    expect(given.find((one) => one.name === CALENDAR_CREATE)?.result).toMatchObject({
      error: 'calendar_date_not_in_future',
    });
    const [proposal] = conversation.proposals;
    expect(proposal?.steps.length).toBe(1);
    expect(proposal?.steps[0]?.action).toBe(tool('POST /api/timetable/bulk-cancels'));
    // The platform's own words: the lesson it cancels, by class, date and start.
    expect(
      proposal?.steps[0]?.previewLessons.map((one) => [
        one.list,
        one.unitName,
        one.date,
        one.start,
      ]),
    ).toEqual([['cancel', '7 Oxford', MONDAY, 9 * 60 + 50]]);
    expect(await cancelledNumbers()).toEqual([]);

    const confirmed = await confirm(proposal?.id ?? '');
    expect(confirmed.status, JSON.stringify(confirmed.body).slice(0, 500)).toBe(200);
    expect(
      assistantConversationSchema.parse(confirmed.body).proposals[0]?.steps.map((one) => one.state),
    ).toEqual(['done']);
    expect(await cancelledNumbers()).toEqual([3]);
    const marked = await t.database.migrator
      .selectFrom('audit_log')
      .select('assistant_step_id')
      .where('assistant_step_id', '=', proposal?.steps[0]?.id ?? '')
      .execute();
    expect(marked.length).toBeGreaterThan(0);
    // The lesson's own history names the change "via assistant" (plan, Web; review must fix 4).
    const cancelled = await t.database.migrator
      .selectFrom('lessons')
      .select('id')
      .where('branch_id', '=', branch)
      .where('lesson_date', '=', MONDAY)
      .where('cancel_cause', 'is not', null)
      .executeTakeFirstOrThrow();
    const history = await request(t.kit.server)
      .get(`/api/timetable/lessons/${cancelled.id}/history`)
      .set('Cookie', vice.cookie)
      .set(BRANCH_HEADER, branch);
    expect(history.status, JSON.stringify(history.body)).toBe(200);
    const lines = (history.body as { lines: { kind: string; viaAssistant: boolean }[] }).lines;
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((line) => line.viaAssistant)).toBe(true);
  });

  it('finds the step outdated when lesson 3 began while the proposal waited, and cancels nothing', async () => {
    // Lesson 3 back: restored as on the screen, so the day is whole again.
    const lesson3 = await t.database.migrator
      .selectFrom('lessons')
      .select('id')
      .where('branch_id', '=', branch)
      .where('lesson_date', '=', MONDAY)
      .where('cancel_cause', 'is not', null)
      .executeTakeFirstOrThrow();
    const restored = await request(t.kit.server)
      .post(`/api/timetable/lessons/${lesson3.id}/restore`)
      .set('Cookie', vice.cookie)
      .set(BRANCH_HEADER, branch)
      .set(REQUEST_KEY_HEADER, randomUUID())
      .send({});
    expect(restored.status, JSON.stringify(restored.body)).toBe(200);
    // In steps, with a request between, so the session stays in use.
    const stepTo = async (times: readonly string[]) => {
      for (const time of times) {
        t.clock.set(at(time));
        await request(t.kit.server)
          .get('/api/assistant/conversations')
          .set('Cookie', vice.cookie)
          .set(BRANCH_HEADER, branch);
      }
    };
    // Asked at 09:40, before lesson 3 (09:50); confirmed at 09:51, after it began.
    await stepTo(['09:05', '09:10', '09:15', '09:20', '09:25', '09:30', '09:35', '09:40']);
    const conversation = await askPowerCut();
    const id = conversation.proposals.at(-1)?.id ?? '';
    expect(conversation.proposals.at(-1)?.steps[0]?.previewLessons.length).toBe(1);
    await stepTo(['09:45', '09:51']);
    const confirmed = await confirm(id);
    expect(confirmed.status, JSON.stringify(confirmed.body).slice(0, 500)).toBe(200);
    expect(
      assistantConversationSchema
        .parse(confirmed.body)
        .proposals.at(-1)
        ?.steps.map((one) => [one.state, one.code]),
    ).toEqual([['outdated', 'assistant_step_outdated']]);
    expect(await cancelledNumbers()).toEqual([]);
  });

  // Review of the code, finding 1, and the plan's power-cut test: a lesson with data is named
  // with the choice the step sends ("keep as held" or "cancel"); without a choice the route
  // refuses the step, with it the lesson with data stays held and the other is cancelled.
  it('names each lesson with data with the choice it sends, refuses the cancel without one, and keeps it as held with one', async () => {
    const NEXT = '2026-10-19';
    const lessons = await t.database.migrator
      .selectFrom('lessons')
      .select(['id', 'starts_at'])
      .where('branch_id', '=', branch)
      .where('lesson_date', '=', NEXT)
      .orderBy('starts_at')
      .execute();
    expect(lessons.length).toBe(3);
    const marked = lessons[2]?.id ?? '';
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const studentId = await members.student(branch, { startsOn: '2026-09-01' });
    await t.database.migrator.transaction().execute(async (transaction) => {
      await members.member({ branch, classId: oxford, studentId, from: '2026-09-01' }, transaction);
    });
    const account = await load.classes.account();
    await t.app
      .get(Transactions)
      .run([branch], (transaction) =>
        saveCells(transaction, t.app.get(Audit), { accountId: account }, [
          { lessonId: marked, studentId, workId: null, value: 1, version: null },
        ]),
      );
    const askWith = async (dataChoices: { lessonId: string; choice: 'keep' | 'cancel' }[]) => {
      model.script(
        calls({
          name: BULK_CHECK,
          args: { body: { date: NEXT, classIds: [oxford], lessonNumbers: [2, 3] } },
        }),
        (request) => {
          const check = lastResults(request).at(-1)?.result as {
            data?: { cancel?: { lesson: { id: string } }[] };
          };
          const keep = new Set(
            dataChoices.filter((one) => one.choice === 'keep').map((one) => one.lessonId),
          );
          return calls({
            name: BULK,
            args: {
              body: {
                date: NEXT,
                classIds: [oxford],
                lessonNumbers: [2, 3],
                reason: 'No electricity',
                blocks: [],
                lessonIds: (check.data?.cancel ?? [])
                  .map((one) => one.lesson.id)
                  .filter((id) => !keep.has(id)),
                dataChoices,
              },
              summary: 'Cancel lessons 2 and 3 of 7 Oxford next Monday.',
            },
          })(request, 'region');
        },
        answer('Proposed.'),
      );
      const response = await request(t.kit.server)
        .post('/api/assistant/questions')
        .set('Cookie', vice.cookie)
        .set(BRANCH_HEADER, branch)
        .send({ role: 'academic_vice_principal', text: 'Cancel lessons 2 and 3 next Monday.' });
      expect(response.status, JSON.stringify(response.body).slice(0, 400)).toBe(202);
      await settle(t.app, response, vice.cookie, branch);
      return assistantConversationSchema.parse(
        (response.body as { conversation: unknown }).conversation,
      ).proposals[0];
    };
    const cancelledOn = async () =>
      (
        await t.database.migrator
          .selectFrom('lessons')
          .select(['id', 'cancel_cause'])
          .where('branch_id', '=', branch)
          .where('lesson_date', '=', NEXT)
          .orderBy('starts_at')
          .execute()
      ).map((one) => one.cancel_cause !== null);

    // Without a choice: the lesson with data is shown with its data and no choice; refused.
    const none = await askWith([]);
    const withData = none?.steps[0]?.previewLessons.find((one) => one.hasData);
    expect(withData?.choice).toBeNull();
    const refused = await confirm(none?.id ?? '');
    expect(
      assistantConversationSchema
        .parse(refused.body)
        .proposals[0]?.steps.map((one) => [one.state, one.code]),
    ).toEqual([['refused', 'bulk_data_choice_missing']]);
    expect(await cancelledOn()).toEqual([false, false, false]);

    // "Keep as held": named so on the lesson with data; Confirm cancels lesson 2 only.
    const kept = await askWith([{ lessonId: marked, choice: 'keep' }]);
    const lines = kept?.steps[0]?.previewLessons ?? [];
    expect(lines.filter((one) => one.hasData).map((one) => one.choice)).toEqual(['keep']);
    expect(lines.filter((one) => !one.hasData).map((one) => one.choice)).toEqual([null]);
    const done = await confirm(kept?.id ?? '');
    expect(
      assistantConversationSchema
        .parse(done.body)
        .proposals.at(-1)
        ?.steps.map((one) => one.state),
    ).toEqual(['done']);
    expect(await cancelledOn()).toEqual([false, true, false]);
  });

  // Review of the code, round 2: a lesson of a shared block is named with what Confirm does to
  // it. English in one block of three parallel groups: 7-E-1 of both classes, 7-E-2 of Princeton
  // alone, 7-E-3 of Oxford alone. A bulk cancel for Oxford: "keep" still cancels 7-E-3 (fed by
  // Oxford alone, `chosenOnly`) and holds the rest for Princeton; "cancel" cancels the block.
  it('names what a shared block’s keep or cancel does to each of its lessons', async () => {
    const { other, oxford7, START } = shared;
    const browser = await t.kit.completeSession('Sevara', 'Olimova');
    await t.kit.giveRole(browser.account.id, { role: 'academic_vice_principal', branchId: other });

    const propose = async (choice: 'keep' | 'cancel') => {
      model.script(
        calls({
          name: BULK_CHECK,
          args: { body: { date: START, classIds: [oxford7], lessonNumbers: [1] } },
        }),
        (request) => {
          const check = lastResults(request).at(-1)?.result as {
            data?: {
              cancel?: { lesson: { id: string } }[];
              shared?: { blockId: string; chosenOnly: string[]; lessons: { id: string }[] }[];
            };
          };
          const shared = check.data?.shared ?? [];
          return calls({
            name: BULK,
            args: {
              body: {
                date: START,
                classIds: [oxford7],
                lessonNumbers: [1],
                reason: 'Excursion',
                blocks: shared.map((one) => ({ blockId: one.blockId, choice })),
                lessonIds: [
                  ...(check.data?.cancel ?? []).map((one) => one.lesson.id),
                  ...shared.flatMap((one) =>
                    choice === 'cancel' ? one.lessons.map((each) => each.id) : one.chosenOnly,
                  ),
                ],
                dataChoices: [],
              },
              summary: 'Cancel English of 7 Oxford.',
            },
          })(request, 'region');
        },
        answer('Proposed.'),
      );
      const response = await request(t.kit.server)
        .post('/api/assistant/questions')
        .set('Cookie', browser.cookie)
        .set(BRANCH_HEADER, other)
        .send({ role: 'academic_vice_principal', text: 'Cancel English of 7 Oxford next Monday.' });
      expect(response.status, JSON.stringify(response.body).slice(0, 400)).toBe(202);
      await settle(t.app, response, browser.cookie, other);
      const step = assistantConversationSchema.parse(
        (response.body as { conversation: unknown }).conversation,
      ).proposals[0]?.steps[0];
      return Object.fromEntries(
        (step?.previewLessons ?? [])
          .filter((one) => one.list === 'shared')
          .map((one) => [one.unitName, one.choice]),
      );
    };
    // The groups' names are the units of their lessons.
    expect(await propose('keep')).toEqual({ '7-E-1': 'held', '7-E-2': 'held', '7-E-3': 'cancel' });
    expect(await propose('cancel')).toEqual({
      '7-E-1': 'cancel',
      '7-E-2': 'cancel',
      '7-E-3': 'cancel',
    });
  });
});
