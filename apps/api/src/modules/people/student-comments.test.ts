import {
  classDisplayName,
  studentCommentsClassSchema,
  studentCommentsSchema,
  studentNoteSchema,
  type StudentComments,
  type StudentCommentsClass,
  type StudentNote,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { dayTemplatesKit, START, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { MembersKit } from '../../testing/members-kit.js';
import {
  OWN_CLASS_CASES,
  endTestSuperAdmins,
  gradeOf,
  ownRoleOf,
} from '../../testing/own-class-cases.js';
import { publishedScene } from '../../testing/published-scene.js';

/** Monday 26 October 2026, 10:00 in Tashkent. */
const MOMENT = '2026-10-26T10:00:00+05:00';
const PAGE = '/api/people/student-comments';

const codeOf = (response: Response): string =>
  (response.body as { error?: { code?: string } }).error?.code ??
  `status ${String(response.status)}`;

// All names are invented. Task 11.53: the comments on a student and the notes not tied to a
// lesson (`04`, Comments tab and the Student comments page, Notes on a student; the owner,
// 6 December 2026).
describe('the comments on a student', () => {
  let t: DayTemplatesKit;
  let load: LoadKit;
  let names = 0;

  const account = async () => {
    names += 1;
    return t.kit.completeSession('Malika', `Yusupova${'a'.repeat(names % 7)}`);
  };

  type Held = Parameters<DayTemplatesKit['kit']['giveRole']>[1];
  type Browser = { cookie: string; account: { id: string } };
  interface Calls {
    get: (path: string) => Promise<Response>;
    post: (path: string, body: object) => Promise<Response>;
    /** The assignment given for the first role, when one was. */
    assignment: string | undefined;
  }

  async function as<T>(
    branch: string,
    browser: Browser,
    roles: readonly Omit<Held, 'validFrom'>[],
    work: (calls: Calls) => Promise<T>,
    moment = MOMENT,
  ): Promise<T> {
    let assignment: string | undefined;
    for (const held of roles) {
      const given = await t.kit.giveRole(browser.account.id, {
        ...held,
        validFrom: new Date('2026-09-01T00:00:00+05:00'),
      });
      assignment ??= given.id;
    }
    t.clock.set(moment);
    try {
      await t.database.migrator
        .updateTable('sessions')
        .set({ created_at: new Date(moment), last_used_at: new Date(moment) })
        .where('account_id', '=', browser.account.id)
        .execute();
      return await work({
        get: (path) => t.get(path, branch, browser.cookie),
        post: (path, body) => t.post(path, branch, body, browser.cookie),
        assignment,
      });
    } finally {
      t.clock.set(START);
    }
  }

  const readTab = (response: Response): StudentComments => {
    expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(200);
    return studentCommentsSchema.parse(response.body);
  };
  const readPage = (response: Response): StudentCommentsClass => {
    expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(200);
    return studentCommentsClassSchema.parse(response.body);
  };
  const readNote = (response: Response, status = 200): StudentNote => {
    expect(response.status, JSON.stringify(response.body).slice(0, 600)).toBe(status);
    return studentNoteSchema.parse(response.body);
  };

  const student = async (branch: string, classId: string, last: string): Promise<string> => {
    const members = new MembersKit(t.database.migrator, await load.classes.account());
    const id = await members.student(branch, {
      startsOn: '2026-09-01',
      grade: await gradeOf(t.database.migrator, classId),
    });
    await t.database.migrator
      .updateTable('students')
      .set({ first_name: 'Olim', last_name: last })
      .where('id', '=', id)
      .execute();
    await members.member({ branch, classId, studentId: id, from: '2026-09-01' });
    return id;
  };

  /** The Tutor (or Class teacher) of the class from 1 September. */
  async function tutorOf(branch: string, classId: string): Promise<Browser> {
    const browser = await account();
    const assignment = await t.kit.giveRole(browser.account.id, {
      role: ownRoleOf(await gradeOf(t.database.migrator, classId)),
      branchId: branch,
      validFrom: new Date('2026-09-01T00:00:00+05:00'),
    });
    await load.classes.person(branch, ['uz'], { accountId: browser.account.id });
    await load.classes.tutorRow(branch, classId, assignment.id);
    return browser;
  }

  /**
   * A branch with a published timetable (maths of class A on Mondays), Anvar and Botir in class
   * A, Gulnora in class B; a teacher's comment on Anvar on Monday 12 October and one on Monday
   * 19 October, and a cleared one on 12 October that is never listed.
   */
  async function scene(input: { grade?: number } = {}) {
    const s = await publishedScene(t, load, { graded: true, grade: input.grade ?? 7 });
    const anvar = await student(s.branch, s.classId, 'Abdullayev');
    const botir = await student(s.branch, s.classId, 'Boboyev');
    const gulnora = await student(s.branch, s.otherClass, 'Gulomova');
    const lessons = await t.database.migrator
      .selectFrom('lessons')
      .select(['id', 'lesson_date'])
      .where('class_id', '=', s.classId)
      .where('lesson_date', 'in', ['2026-10-12', '2026-10-19'])
      .orderBy('lesson_date')
      .execute();
    const [first, second] = lessons;
    if (first === undefined || second === undefined) throw new Error('No lessons in the scene.');
    const teacher = await load.classes.account();
    const comment = async (
      lessonId: string,
      target: 'note' | 'mark',
      body: string | null,
      at: string,
      visibility: 'staff' | 'parents' = 'staff',
    ) =>
      // The journal's triggers take the moment of the transaction (`app.now`).
      t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config('app.now', ${at}, true)`.execute(transaction);
        const row = await transaction
          .insertInto('journal_comments')
          .values({
            branch_id: s.branch,
            student_id: anvar,
            target,
            lesson_id: lessonId,
            body,
            visibility,
            version: 1,
            changed_by: teacher,
            changed_how: 'entry',
            changed_at: new Date(at),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        return row.id;
      });
    const older = await comment(
      first.id,
      'note',
      'Helped a classmate',
      '2026-10-12T09:00:00+05:00',
    );
    await comment(first.id, 'mark', null, '2026-10-12T09:05:00+05:00');
    const newer = await comment(
      second.id,
      'mark',
      'Answered at the board',
      '2026-10-19T09:00:00+05:00',
      'parents',
    );
    return { ...s, anvar, botir, gulnora, older, newer };
  }

  /** Every note and every audit entry of the school, to compare before and after. */
  const written = async () => ({
    notes: await t.database.migrator
      .selectFrom('student_notes')
      .selectAll()
      .orderBy('id')
      .execute(),
    audit: await t.database.migrator.selectFrom('audit_log').select('id').orderBy('id').execute(),
  });

  const entriesOf = (noteId: string) =>
    t.database.migrator
      .selectFrom('audit_log')
      .select([
        'action',
        'branch_id',
        'actor_id',
        'assignment_id',
        'record_type',
        'old_value',
        'new_value',
        'request_id',
      ])
      .where('record_id', '=', noteId)
      .orderBy('occurred_at')
      .orderBy('id')
      .execute();

  /** A note archived past the routes, at `MOMENT` (the trigger takes `app.now`). */
  const archivedBy = (noteId: string, accountId: string) =>
    t.database.migrator.transaction().execute(async (transaction) => {
      await sql`select set_config('app.now', ${MOMENT}, true)`.execute(transaction);
      await transaction
        .updateTable('student_notes')
        .set({ archived_at: new Date(MOMENT), archived_by: accountId })
        .where('id', '=', noteId)
        .execute();
    });

  /**
   * The Academic Vice Principal of the branch and a Super Admin, their roles given first: a role
   * given writes an audit entry, which a test of "nothing written" must not count.
   */
  async function readersOf(branch: string) {
    const readers: ['academic_vice_principal' | 'super_admin', Browser][] = [];
    for (const role of ['academic_vice_principal', 'super_admin'] as const) {
      const browser = await account();
      const held = role === 'super_admin' ? { role } : { role, branchId: branch };
      await as(branch, browser, [held], () => Promise.resolve());
      readers.push([role, browser]);
    }
    return readers;
  }

  /** A note written by a new account holding the role, through the route. */
  async function noteBy(
    branch: string,
    studentId: string,
    role: 'super_admin' | 'principal' | 'academic_vice_principal' | 'head_tutor',
    body = 'Talked with the family about the move',
    visibility: 'staff' | 'parents' = 'staff',
  ) {
    const browser = await account();
    const held = role === 'super_admin' ? { role } : { role, branchId: branch };
    const note = await as(branch, browser, [held], async ({ post }) =>
      readNote(await post(`/api/people/students/${studentId}/notes`, { body, visibility }), 201),
    );
    return { browser, note };
  }

  beforeAll(async () => {
    t = await dayTemplatesKit({ jobs: true });
    load = new LoadKit(t.database.migrator);
  });

  afterEach(async () => {
    await endTestSuperAdmins(t.database.migrator, t.adminAssignment);
  });

  afterAll(async () => {
    await t.close();
  });

  it('lets the Super Admin, the Principal, the Academic Vice Principal and the Head Tutor read every student of the branch and write notes', async () => {
    const s = await scene();
    for (const role of [
      'super_admin',
      'principal',
      'academic_vice_principal',
      'head_tutor',
    ] as const) {
      const browser = await account();
      const held = role === 'super_admin' ? { role } : { role, branchId: s.branch };
      await as(s.branch, browser, [held], async ({ get, post, assignment }) => {
        const page = readPage(await get(PAGE));
        expect(page.classes.map((one) => one.id).sort(), role).toEqual(
          [s.classId, s.otherClass].sort(),
        );
        expect(page.canWrite, role).toBe(true);
        const other = readPage(await get(`${PAGE}?classId=${s.otherClass}`));
        expect(
          other.students.map((one) => one.id),
          role,
        ).toEqual([s.gulnora]);
        // A misspelled field is refused, never dropped (`.claude/rules/api.md`).
        expect((await get(`${PAGE}?class=${s.otherClass}`)).status, role).toBe(400);

        const tab = readTab(await get(`/api/people/students/${s.gulnora}/comments`));
        expect([tab.canWrite, tab.journal], role).toEqual([true, []]);
        const made = await post(`/api/people/students/${s.gulnora}/notes`, {
          body: `  A note of the ${role}  `,
          visibility: 'parents',
        });
        const note = readNote(made, 201);
        expect(note, role).toMatchObject({
          body: `A note of the ${role}`,
          visibility: 'parents',
          version: 1,
          edited: false,
          archivedAt: null,
          canEdit: true,
          canArchive: true,
        });
        expect(note.writtenBy.accountId).toBe(browser.account.id);
        expect(note.writtenAt).toBe(new Date(MOMENT).toISOString());
        expect(await entriesOf(note.id), role).toEqual([
          {
            action: 'student_note.create',
            branch_id: s.branch,
            actor_id: browser.account.id,
            assignment_id: assignment,
            record_type: 'student_note',
            old_value: null,
            new_value: {
              studentId: s.gulnora,
              body: `A note of the ${role}`,
              visibility: 'parents',
            },
            request_id: made.headers['x-request-id'],
          },
        ]);
        const after = readTab(await get(`/api/people/students/${s.gulnora}/comments`));
        expect(
          after.notes.map((one) => one.id),
          role,
        ).toContain(note.id);
      });
    }
  });

  it('refuses an empty note and one over 1000 characters, writing nothing', async () => {
    const s = await scene();
    const before = await written();
    await as(
      s.branch,
      await account(),
      [{ role: 'academic_vice_principal', branchId: s.branch }],
      async ({ post }) => {
        for (const body of [
          { body: '   ', visibility: 'staff' },
          { body: 'x'.repeat(1001), visibility: 'staff' },
          { body: 'Fine', visibility: 'everyone' },
          { body: 'Fine', visibility: 'staff', version: 1 },
        ]) {
          expect((await post(`/api/people/students/${s.anvar}/notes`, body)).status).toBe(400);
        }
        const longest = await post(`/api/people/students/${s.anvar}/notes`, {
          body: 'x'.repeat(1000),
          visibility: 'staff',
        });
        expect(longest.status).toBe(201);
      },
    );
    expect((await written()).notes).toHaveLength(before.notes.length + 1);
  });

  describe.each(OWN_CLASS_CASES)('with a %s', (_who, grade) => {
    it('gives a Tutor and a Class teacher the students of own class, read only, and refuses another class’s', async () => {
      const s = await scene({ grade });
      const { note } = await noteBy(s.branch, s.anvar, 'academic_vice_principal');
      const tutor = await tutorOf(s.branch, s.classId);
      const before = await written();
      await as(s.branch, tutor, [], async ({ get, post }) => {
        const page = readPage(await get(PAGE));
        expect(page.classes.map((one) => one.id)).toEqual([s.classId]);
        expect(page.classId).toBe(s.classId);
        expect(page.canWrite).toBe(false);
        expect(page.students.map((one) => one.id)).toEqual([s.anvar, s.botir]);
        const other = await get(`${PAGE}?classId=${s.otherClass}`);
        expect([other.status, codeOf(other)]).toEqual([403, 'student_comments_scope']);

        const tab = readTab(await get(`/api/people/students/${s.anvar}/comments`));
        expect(tab.canWrite).toBe(false);
        // Read only: the notes of others, with no edit and no archive; the staff-only comments too.
        expect(tab.notes.map((one) => [one.id, one.canEdit, one.canArchive])).toEqual([
          [note.id, false, false],
        ]);
        expect(tab.journal.map((one) => one.id)).toEqual([s.newer, s.older]);
        const refused = await get(`/api/people/students/${s.gulnora}/comments`);
        expect([refused.status, codeOf(refused)]).toEqual([403, 'student_comments_scope']);

        // No write: the guard refuses the Tutor every note route.
        expect(
          (
            await post(`/api/people/students/${s.anvar}/notes`, {
              body: 'From the Tutor',
              visibility: 'staff',
            })
          ).status,
        ).toBe(403);
        expect(
          (
            await post(`/api/people/students/${s.anvar}/notes/${note.id}`, {
              body: 'Changed',
              visibility: 'staff',
              version: 1,
            })
          ).status,
        ).toBe(403);
        for (const action of ['archive', 'restore']) {
          expect(
            (
              await post(`/api/people/students/${s.anvar}/notes/${note.id}/${action}`, {
                version: 1,
              })
            ).status,
          ).toBe(403);
        }
      });
      expect(await written()).toEqual(before);
    });
  });

  it('refuses another student to a Tutor who also teaches', async () => {
    const s = await scene();
    const tutor = await tutorOf(s.branch, s.classId);
    await as(s.branch, tutor, [{ role: 'teacher', branchId: s.branch }], async ({ get }) => {
      expect(codeOf(await get(`/api/people/students/${s.gulnora}/comments`))).toBe(
        'student_comments_scope',
      );
    });
  });

  it('refuses the Teacher, the Head Teachers and the Spiritual Vice Principal', async () => {
    const s = await scene();
    for (const role of [
      'teacher',
      'head_teacher',
      'senior_head_teacher',
      'spiritual_vice_principal',
    ] as const) {
      const held = role === 'senior_head_teacher' ? { role } : { role, branchId: s.branch };
      await as(s.branch, await account(), [held], async ({ get }) => {
        expect((await get(`/api/people/students/${s.anvar}/comments`)).status, role).toBe(403);
        expect((await get(`${PAGE}?classId=${s.classId}`)).status, role).toBe(403);
      });
    }
  });

  it('answers 404 for a student of another branch or an unknown one on every route, also as the Super Admin, with nothing written', async () => {
    const s = await scene();
    const elsewhere = await scene();
    const { note } = await noteBy(elsewhere.branch, elsewhere.anvar, 'academic_vice_principal');
    const readers = await readersOf(s.branch);
    const before = await written();
    for (const [role, reader] of readers) {
      await as(s.branch, reader, [], async ({ get, post }) => {
        for (const id of [elsewhere.anvar, randomUUID()]) {
          const paths = [
            await get(`/api/people/students/${id}/comments`),
            await post(`/api/people/students/${id}/notes`, { body: 'Hello', visibility: 'staff' }),
            await post(`/api/people/students/${id}/notes/${note.id}`, {
              body: 'Changed',
              visibility: 'staff',
              version: 1,
            }),
            await post(`/api/people/students/${id}/notes/${note.id}/archive`, { version: 1 }),
            await post(`/api/people/students/${id}/notes/${note.id}/restore`, { version: 1 }),
          ];
          expect(
            paths.map((one) => one.status),
            `${role} ${id}`,
          ).toEqual([404, 404, 404, 404, 404]);
        }
      });
    }
    expect(await written()).toEqual(before);
  });

  it('answers 404 for a note of another branch, of another student or unknown, also as the Super Admin, with nothing written', async () => {
    const s = await scene();
    const elsewhere = await scene();
    const away = await noteBy(elsewhere.branch, elsewhere.anvar, 'academic_vice_principal');
    const ofGulnora = await noteBy(s.branch, s.gulnora, 'academic_vice_principal');
    await archivedBy(ofGulnora.note.id, ofGulnora.browser.account.id);
    const readers = await readersOf(s.branch);
    const before = await written();
    for (const [role, reader] of readers) {
      await as(s.branch, reader, [], async ({ post }) => {
        for (const noteId of [away.note.id, ofGulnora.note.id, randomUUID()]) {
          const base = `/api/people/students/${s.anvar}/notes/${noteId}`;
          const paths = [
            await post(base, { body: 'Changed', visibility: 'staff', version: 1 }),
            await post(`${base}/archive`, { version: 1 }),
            await post(`${base}/restore`, { version: 2 }),
          ];
          expect(
            paths.map((one) => one.status),
            `${role} ${noteId}`,
          ).toEqual([404, 404, 404]);
        }
      });
    }
    expect(await written()).toEqual(before);
  });

  it('answers 404 for a class of another branch or an unknown one on the page, also as the Super Admin', async () => {
    const s = await scene();
    const elsewhere = await scene();
    for (const role of ['head_tutor', 'super_admin'] as const) {
      const held = role === 'super_admin' ? { role } : { role, branchId: s.branch };
      await as(s.branch, await account(), [held], async ({ get }) => {
        for (const id of [elsewhere.classId, randomUUID()]) {
          expect((await get(`${PAGE}?classId=${id}`)).status, `${role} ${id}`).toBe(404);
        }
      });
    }
  });

  it('lists the journal comments with their context, newest first, never a cleared one, and counts them on the page', async () => {
    const s = await scene();
    const archived = await noteBy(s.branch, s.anvar, 'head_tutor', 'An older note');
    const kept = await noteBy(s.branch, s.anvar, 'head_tutor', 'A note kept');
    await archivedBy(archived.note.id, archived.browser.account.id);
    const className = await t.database.migrator
      .selectFrom('classes')
      .select('name')
      .where('id', '=', s.classId)
      .executeTakeFirstOrThrow();
    await as(
      s.branch,
      await account(),
      [{ role: 'academic_vice_principal', branchId: s.branch }],
      async ({ get }) => {
        const tab = readTab(await get(`/api/people/students/${s.anvar}/comments`));
        expect(tab.journal).toEqual([
          expect.objectContaining({
            id: s.newer,
            target: 'mark',
            body: 'Answered at the board',
            visibility: 'parents',
            date: '2026-10-19',
            taughtTo: classDisplayName(7, className.name),
            work: null,
            quarter: null,
          }),
          expect.objectContaining({
            id: s.older,
            target: 'note',
            body: 'Helped a classmate',
            visibility: 'staff',
            date: '2026-10-12',
          }),
        ]);
        expect(tab.journal[0]?.subject.en).toEqual(expect.any(String));
        // The Academic Vice Principal sees the archived note too, to restore it.
        expect(tab.notes.map((one) => [one.id, one.archivedAt !== null])).toEqual([
          [kept.note.id, false],
          [archived.note.id, true],
        ]);
        const page = readPage(await get(`${PAGE}?classId=${s.classId}`));
        expect(
          page.students.map((one) => [one.id, one.journalComments, one.notes, one.latestAt]),
        ).toEqual([
          // Two comments with a body and one active note; the latest is the notes' moment.
          [s.anvar, 2, 1, new Date(MOMENT).toISOString()],
          [s.botir, 0, 0, null],
        ]);
      },
    );
  });

  it('lets only the author edit a note, refuses a stale version and an archived note, and marks it edited', async () => {
    const s = await scene();
    const { browser: author, note } = await noteBy(s.branch, s.anvar, 'academic_vice_principal');
    const path = `/api/people/students/${s.anvar}/notes/${note.id}`;
    // Another writer, the Super Admin included, never edits it.
    for (const role of ['principal', 'super_admin'] as const) {
      const held = role === 'super_admin' ? { role } : { role, branchId: s.branch };
      await as(s.branch, await account(), [held], async ({ get, post }) => {
        const tab = readTab(await get(`/api/people/students/${s.anvar}/comments`));
        expect(tab.notes.find((one) => one.id === note.id)?.canEdit, role).toBe(false);
        const refused = await post(path, { body: 'Changed', visibility: 'staff', version: 1 });
        expect([refused.status, codeOf(refused)], role).toEqual([403, 'student_note_not_author']);
      });
    }
    await as(s.branch, author, [], async ({ post }) => {
      const stale = await post(path, { body: 'Changed', visibility: 'staff', version: 2 });
      expect([stale.status, codeOf(stale)]).toEqual([409, 'student_note_changed']);
      // Nothing changed: the same version, no entry.
      const same = readNote(await post(path, { body: note.body, visibility: 'staff', version: 1 }));
      expect([same.version, same.edited]).toEqual([1, false]);
    });
    await as(
      s.branch,
      author,
      [],
      async ({ post }) => {
        const changed = await post(path, {
          body: 'Talked with the family again',
          visibility: 'parents',
          version: 1,
        });
        const edited = readNote(changed);
        expect(edited).toMatchObject({
          body: 'Talked with the family again',
          visibility: 'parents',
          version: 2,
          edited: true,
          writtenAt: new Date(MOMENT).toISOString(),
          changedAt: new Date('2026-10-27T11:00:00+05:00').toISOString(),
        });
        const entries = await entriesOf(note.id);
        expect(entries.map((one) => one.action)).toEqual([
          'student_note.create',
          'student_note.edit',
        ]);
        expect(entries[1]).toMatchObject({
          actor_id: author.account.id,
          old_value: { studentId: s.anvar, body: note.body, visibility: 'staff' },
          new_value: {
            studentId: s.anvar,
            body: 'Talked with the family again',
            visibility: 'parents',
          },
          request_id: changed.headers['x-request-id'],
        });
        expect(entries[1]?.assignment_id).toBe(entries[0]?.assignment_id);
        const archived = readNote(await post(`${path}/archive`, { version: 2 }));
        expect(archived.edited).toBe(true);
        const late = await post(path, { body: 'Again', visibility: 'staff', version: 3 });
        expect([late.status, codeOf(late)]).toEqual([409, 'student_note_archived']);
      },
      '2026-10-27T11:00:00+05:00',
    );
  });

  it('archives and restores: the author, the Academic Vice Principal and the Super Admin; the Principal and the Head Tutor only their own', async () => {
    const s = await scene();
    const { browser: author, note } = await noteBy(s.branch, s.anvar, 'head_tutor');
    const path = `/api/people/students/${s.anvar}/notes/${note.id}`;
    for (const role of ['principal', 'head_tutor'] as const) {
      await as(s.branch, await account(), [{ role, branchId: s.branch }], async ({ post }) => {
        const refused = await post(`${path}/archive`, { version: 1 });
        expect([refused.status, codeOf(refused)], role).toEqual([403, 'student_note_not_author']);
      });
    }
    const avp = await account();
    await as(
      s.branch,
      avp,
      [{ role: 'academic_vice_principal', branchId: s.branch }],
      async ({ post, assignment }) => {
        const archiving = await post(`${path}/archive`, { version: 1 });
        const archived = readNote(archiving);
        expect([archived.version, archived.archivedAt, archived.canArchive]).toEqual([
          2,
          new Date(MOMENT).toISOString(),
          true,
        ]);
        const again = await post(`${path}/archive`, { version: 2 });
        expect([again.status, codeOf(again)]).toEqual([409, 'student_note_archived']);
        const entries = await entriesOf(note.id);
        expect(entries[1]).toEqual({
          action: 'student_note.archive',
          branch_id: s.branch,
          actor_id: avp.account.id,
          assignment_id: assignment,
          record_type: 'student_note',
          old_value: { studentId: s.anvar, archived: false },
          new_value: { studentId: s.anvar, archived: true },
          request_id: archiving.headers['x-request-id'],
        });
      },
    );
    // The Principal no longer sees it; its author does, to restore it.
    await as(
      s.branch,
      await account(),
      [{ role: 'principal', branchId: s.branch }],
      async ({ get }) => {
        const tab = readTab(await get(`/api/people/students/${s.anvar}/comments`));
        expect(tab.notes).toEqual([]);
      },
    );
    await as(s.branch, author, [], async ({ get }) => {
      const tab = readTab(await get(`/api/people/students/${s.anvar}/comments`));
      expect(tab.notes.map((one) => [one.id, one.canEdit, one.canArchive])).toEqual([
        [note.id, false, true],
      ]);
    });
    await as(s.branch, await account(), [{ role: 'super_admin' }], async ({ post }) => {
      const stale = await post(`${path}/restore`, { version: 1 });
      expect([stale.status, codeOf(stale)]).toEqual([409, 'student_note_changed']);
      const restored = readNote(await post(`${path}/restore`, { version: 2 }));
      expect([restored.version, restored.archivedAt, restored.edited]).toEqual([3, null, false]);
      const active = await post(`${path}/restore`, { version: 3 });
      expect([active.status, codeOf(active)]).toEqual([409, 'student_note_changed']);
    });
    // The author archives own note again.
    await as(s.branch, author, [], async ({ post }) => {
      expect(readNote(await post(`${path}/archive`, { version: 3 })).version).toBe(4);
    });
    expect((await entriesOf(note.id)).map((one) => one.action)).toEqual([
      'student_note.create',
      'student_note.archive',
      'student_note.restore',
      'student_note.archive',
    ]);
  });
});
