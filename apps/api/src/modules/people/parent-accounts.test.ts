import { Logger } from '@nestjs/common';
import {
  BRANCH_HEADER,
  EXPORT_TEXTS,
  parentAccountSchema,
  parentSlipListSchema,
  printedParentSlipsSchema,
  relativeListSchema,
  relativeReportSchema,
  sessionResponseSchema,
  type PrintedParentSlips,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ShippingLogger } from '../../monitoring/monitoring.service.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import {
  dayTemplatesKit,
  START,
  UNKNOWN,
  type DayTemplatesKit,
} from '../../testing/day-templates-kit.js';
import { ParentsKit } from '../../testing/parents-kit.js';
import { binary, fileOf } from '../../testing/xlsx-kit.js';
import { MOMENT_SETTING } from '../../database/transactions.js';
import { cookieOf, errorCode, NEW_PASSWORD, signInKit } from '../../testing/sign-in-kit.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A count in letters, for class names: a, b, ..., z, ba, bb, ... */
function lettersOf(value: number): string {
  let text = '';
  let rest = value;
  do {
    text = String.fromCharCode(97 + (rest % 26)) + text;
    rest = Math.floor(rest / 26);
  } while (rest > 0);
  return text;
}

/** The leaving of a student from a day, its class row cut as the service cuts it. */
async function leave(
  migrator: DayTemplatesKit['database']['migrator'],
  parents: ParentsKit,
  branch: string,
  studentId: string,
  day: string,
): Promise<void> {
  await migrator.transaction().execute(async (transaction) => {
    const leavingId = await parents.members.leaving(transaction, branch, studentId, day);
    await transaction
      .updateTable('class_memberships')
      .set({ valid_until: day, ended_by: 'leaving', leaving_id: leavingId })
      .where('student_id', '=', studentId)
      .execute();
  });
}

// Task 11.1 (pull request #292): the Parent accounts of relatives. `10`, Signing in;
// `edge/close-relatives`, the rows of first passwords and of the forgotten password. Every
// name is invented.
describe('the Parent accounts', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let parents: ParentsKit;
  let northYear: string;
  let southYear: string;
  /** An Academic Vice Principal of the south branch only. */
  let southVice: string;
  let tutor: string;
  let count = 0;

  const slipsOf = (classId: string, branch = t.north, cookie = t.vicePrincipal) =>
    t.get(`/api/people/classes/${classId}/parent-slips`, branch, cookie);

  const print = (
    classId: string,
    body: object = { language: 'uz', printAgain: [] },
    branch = t.north,
    cookie = t.vicePrincipal,
  ) => t.post(`/api/people/classes/${classId}/parent-slips`, branch, body, cookie);

  const reset = (relativeId: string, branch = t.north, cookie = t.vicePrincipal) =>
    t.post(`/api/people/parents/${relativeId}/password-reset`, branch, { language: 'ru' }, cookie);

  const accountOf = (relativeId: string, branch = t.north, cookie = t.vicePrincipal) =>
    t.get(`/api/people/parents/${relativeId}/account`, branch, cookie);

  async function printed(
    classId: string,
    body: object = { language: 'uz', printAgain: [] },
    branch = t.north,
    cookie = t.vicePrincipal,
  ): Promise<PrintedParentSlips> {
    const response = await print(classId, body, branch, cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return printedParentSlipsSchema.parse(response.body);
  }

  const refusedWith = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response)).toBe(code);
  };

  /** A class of the branch with one student and that student's relative, a member today. */
  async function classWithParent(branch = t.north) {
    count += 1;
    const classId = await classes.schoolClass(branch, branch === t.north ? northYear : southYear, {
      name: `Cambridge ${lettersOf(count)}`,
    });
    const { studentId, relativeId } = await parents.student(branch);
    await parents.members.member({ branch, classId, studentId, from: '2026-09-01' });
    return { classId, studentId, relativeId };
  }

  /** A student of the class whose main relative is `relativeId`. */
  async function childIn(branch: string, classId: string, relativeId: string) {
    const studentId = await parents.childOf(branch, relativeId);
    await parents.members.member({ branch, classId, studentId, from: '2026-09-01' });
    return studentId;
  }

  const signIn = (login: string, password: string) =>
    request(t.kit.server).post('/api/auth/sign-in').send({ login, password });

  /** Every row of the tables a print or reset writes, and the log: what a refused one leaves. */
  const rowsOf = () =>
    Promise.all(
      [
        'accounts',
        'relative_accounts',
        'parent_slips',
        'sessions',
        'sign_in_throttle',
        'password_reset_links',
        'audit_log',
        'audit_log_school',
        // Task 11.4: a reset ends the Telegram link (permission review of the code, must-fix 1).
        'telegram_links',
      ].map(
        async (table) =>
          (
            await sql`select * from ${sql.table(table)} as r order by r::text`.execute(
              t.database.migrator,
            )
          ).rows,
      ),
    );

  let nextChat = 7_300_000;
  /** Task 11.4: an open Telegram link of a Parent account, which a reset would end. */
  /** Links a chat to the account; answers the link's id (task 11.35: the unlink names it). */
  async function linkChat(accountId: string): Promise<string> {
    nextChat += 1;
    const link = await t.database.migrator
      .insertInto('telegram_links')
      .values({
        account_id: accountId,
        telegram_user_id: String(nextChat),
        linked_at: t.clock.now(),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return link.id;
  }

  const slipFor = (answer: PrintedParentSlips, relativeId: string) =>
    answer.slips.find((slip) => slip.relativeId === relativeId);

  beforeAll(async () => {
    t = await dayTemplatesKit();
    classes = new ClassesKit(t.database.migrator);
    northYear = await classes.year(t.north);
    southYear = await classes.year(t.south);
    parents = new ParentsKit(
      t.app,
      t.database.migrator,
      t.admin === '' ? '' : await classes.account(),
    );
    southVice = (
      await signInKit(t.app, {
        newAccountsHold: { role: 'academic_vice_principal', branchId: t.south },
      }).completeSession('Southvice', 'Nazarov')
    ).cookie;
    tutor = (
      await signInKit(t.app, { newAccountsHold: { role: 'tutor', branchId: t.north } }).fullSession(
        'Tutor',
        'Qosimov',
      )
    ).cookie;
  }, 120_000);

  afterAll(async () => {
    await t.close();
  });

  describe('the slips of a class', () => {
    it('lists each relative with portal access on, then prints one slip each', async () => {
      const { classId, studentId, relativeId } = await classWithParent();
      // Task 11.34: a slip only for the responsible relative (main contact) of each student, so
      // the father and the uncle are each the main contact of a student of their own.
      const second = await parents.student(t.north);
      await parents.members.member({
        branch: t.north,
        classId,
        studentId: second.studentId,
        from: '2026-09-01',
      });
      const father = await parents.responsibleOf(t.north, second.studentId, {
        fullName: 'Usmonov Botir',
      });
      const third = await parents.student(t.north);
      await parents.members.member({
        branch: t.north,
        classId,
        studentId: third.studentId,
        from: '2026-09-01',
      });
      const uncle = await parents.responsibleOf(t.north, third.studentId, {
        fullName: 'Usmonov Anvar',
        portalAccess: false,
      });
      const listed = parentSlipListSchema.parse((await slipsOf(classId)).body);
      expect(listed.relatives.map((one) => [one.relativeId, one.state]).sort()).toEqual(
        [
          [relativeId, 'to_print'],
          [father, 'to_print'],
        ].sort(),
      );
      expect(listed.relatives.some((one) => one.relativeId === uncle)).toBe(false);

      const answer = await printed(classId);
      expect(answer.slips.map((slip) => slip.relativeId).sort()).toEqual(
        [relativeId, father].sort(),
      );
      const slip = slipFor(answer, father);
      expect(slip?.login).toBe('b.usmonov');
      // Owner, 28 November 2026: eight lowercase letters and digits without look-alikes.
      expect(slip?.password).toMatch(/^[a-hjkmnp-z2-9]{8}$/);
      expect(slip?.children.map((child) => child.studentId)).toEqual([second.studentId]);
      expect(slipFor(answer, relativeId)?.children.map((child) => child.studentId)).toEqual([
        studentId,
      ]);
      // Valid for 30 days from now.
      expect(slip?.validUntil).toBe(new Date(t.clock.now().getTime() + 30 * DAY_MS).toISOString());

      // Printed once: listed with the class and date, and not printed again.
      const again = parentSlipListSchema.parse((await slipsOf(classId)).body);
      expect(again.relatives.find((one) => one.relativeId === father)).toMatchObject({
        state: 'valid_slip',
        login: 'b.usmonov',
        slip: { kind: 'first', otherBranch: false, valid: true },
      });
      expect((await printed(classId)).slips).toEqual([]);
    });

    it('gives a Cyrillic name its login in Latin letters', async () => {
      const { classId, studentId } = await classWithParent();
      // Task 11.34: made the main contact, the relative who gets the slip.
      const father = await parents.responsibleOf(t.north, studentId, {
        fullName: 'Каримов Шерзод',
      });
      const answer = await printed(classId);
      expect(slipFor(answer, father)?.login).toMatch(/^s\.karimov[0-9]*$/);
    });

    it('leaves out a student who left and the relatives only they link', async () => {
      const { classId, studentId, relativeId } = await classWithParent();
      await leave(t.database.migrator, parents, t.north, studentId, '2026-10-01');
      const listed = parentSlipListSchema.parse((await slipsOf(classId)).body);
      expect(listed.relatives.some((one) => one.relativeId === relativeId)).toBe(false);
    });

    it('keeps one account for a mother of two children in two classes and two branches', async () => {
      const first = await classWithParent(t.north);
      const second = await classWithParent(t.north);
      const south = await classWithParent(t.south);
      const mother = first.relativeId;
      await childIn(t.north, second.classId, mother);
      await childIn(t.south, south.classId, mother);

      const answer = await printed(first.classId);
      const slip = slipFor(answer, mother);
      expect(slip).toBeDefined();
      const accounts = await t.database.migrator
        .selectFrom('relative_accounts')
        .select('account_id')
        .where('relative_id', '=', mother)
        .execute();
      expect(accounts).toHaveLength(1);

      // Listed with the other class and date in the same branch, not printed there.
      const other = parentSlipListSchema.parse((await slipsOf(second.classId)).body);
      const named = other.relatives.find((one) => one.relativeId === mother);
      expect(named?.state).toBe('valid_slip');
      expect(named?.slip?.className).toMatch(/^7 Cambridge/);
      expect(named?.slip?.className).not.toBe(other.className);
      expect(slipFor(await printed(second.classId), mother)).toBeUndefined();

      // Must-fix 1 and decision 15: the branch of the other child sees the slip, without its class.
      const southList = parentSlipListSchema.parse(
        (await slipsOf(south.classId, t.south, southVice)).body,
      );
      expect(southList.relatives.find((one) => one.relativeId === mother)).toMatchObject({
        state: 'valid_slip',
        slip: { otherBranch: true, className: null },
      });
      expect(
        slipFor(await printed(south.classId, undefined, t.south, southVice), mother),
      ).toBeUndefined();
      // Her password still works: nothing replaced it.
      expect((await signIn(slip?.login ?? '', slip?.password ?? '')).status).toBe(200);
    });

    it('prints again on "print again", and the earlier password fails', async () => {
      const { classId, relativeId } = await classWithParent();
      const first = slipFor(await printed(classId), relativeId);
      const again = slipFor(
        await printed(classId, { language: 'en', printAgain: [relativeId] }),
        relativeId,
      );
      expect(again?.login).toBe(first?.login);
      refusedWith(await signIn(first?.login ?? '', first?.password ?? ''), 401, 'sign_in_failed');
      expect((await signIn(again?.login ?? '', again?.password ?? '')).status).toBe(200);
    });

    it('lists a parent who chose a password as signed in, and never prints them', async () => {
      const { classId, relativeId } = await classWithParent();
      await parents.session(relativeId);
      const listed = parentSlipListSchema.parse((await slipsOf(classId)).body);
      expect(listed.relatives.find((one) => one.relativeId === relativeId)?.state).toBe(
        'signed_in',
      );
      expect(slipFor(await printed(classId), relativeId)).toBeUndefined();
      const before = await rowsOf();
      refusedWith(
        await print(classId, { language: 'uz', printAgain: [relativeId] }),
        409,
        'parent_signed_in',
      );
      expect(await rowsOf()).toEqual(before);
    });

    it('refuses "print again" for a relative of the class with portal access off', async () => {
      const { classId, studentId } = await classWithParent();
      // Task 11.34: the main contact, so that `parent_not_responsible` does not refuse first.
      const uncle = await parents.responsibleOf(t.north, studentId, { portalAccess: false });
      const before = await rowsOf();
      refusedWith(
        await print(classId, { language: 'uz', printAgain: [uncle] }),
        409,
        'parent_portal_off',
      );
      expect(await rowsOf()).toEqual(before);
    });

    it('answers 404 for a "print again" relative of another branch or unknown', async () => {
      const { classId } = await classWithParent();
      const south = await classWithParent(t.south);
      for (const id of [south.relativeId, UNKNOWN]) {
        const before = await rowsOf();
        refusedWith(await print(classId, { language: 'uz', printAgain: [id] }), 404, 'not_found');
        expect(await rowsOf()).toEqual(before);
      }
    });

    it('answers 404 for a "print again" relative of another class of the branch', async () => {
      const { classId } = await classWithParent();
      const other = await classWithParent();
      await printed(other.classId);
      const before = await rowsOf();
      refusedWith(
        await print(classId, { language: 'uz', printAgain: [other.relativeId] }),
        404,
        'not_found',
      );
      expect(await rowsOf()).toEqual(before);
    });

    it('answers 404 for a class of another branch or unknown', async () => {
      const south = await classWithParent(t.south);
      for (const id of [south.classId, UNKNOWN]) {
        const before = await rowsOf();
        refusedWith(await slipsOf(id), 404, 'not_found');
        refusedWith(await print(id), 404, 'not_found');
        expect(await rowsOf()).toEqual(before);
      }
    });

    it('a first password older than 30 days is refused (the injected clock)', async () => {
      const { classId, relativeId } = await classWithParent();
      const slip = slipFor(await printed(classId), relativeId);
      try {
        t.clock.set(new Date(new Date(START).getTime() + 30 * DAY_MS - 1000));
        expect((await signIn(slip?.login ?? '', slip?.password ?? '')).status).toBe(200);
        t.clock.set(new Date(new Date(START).getTime() + 30 * DAY_MS));
        refusedWith(await signIn(slip?.login ?? '', slip?.password ?? ''), 401, 'password_expired');
      } finally {
        t.clock.set(START);
      }
    });

    it('writes an audit entry per slip, and no password in the log or the audit log', async () => {
      const { classId, relativeId } = await classWithParent();
      const lines: string[] = [];
      Logger.overrideLogger(new ShippingLogger());
      ShippingLogger.sink = (_level, text) => {
        lines.push(text);
      };
      let answer: PrintedParentSlips;
      try {
        answer = await printed(classId);
      } finally {
        ShippingLogger.sink = undefined;
      }
      const slip = slipFor(answer, relativeId);
      const entries = await t.entries('parent_account.slip', relativeId);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ branch_id: t.north });
      const audit = JSON.stringify(
        (await sql`select * from audit_log`.execute(t.database.migrator)).rows,
      );
      expect(slip?.password.length).toBeGreaterThan(0);
      expect(audit).not.toContain(slip?.password);
      expect(lines.join('\n')).not.toContain(slip?.password);
      const stored = JSON.stringify(
        (await sql`select * from parent_slips`.execute(t.database.migrator)).rows,
      );
      expect(stored).not.toContain(slip?.password);
    });
  });

  // Owner, 27 and 28 November 2026: a print of the rows ticked on the page prints those
  // relatives and no one else (`only`).
  describe('the slips of chosen relatives only', () => {
    /** The account of a relative as stored: none before the first print. */
    const accountRowOf = async (relativeId: string) => {
      const link = await t.database.migrator
        .selectFrom('relative_accounts')
        .select('account_id')
        .where('relative_id', '=', relativeId)
        .executeTakeFirst();
      if (link?.account_id === null || link === undefined) {
        return null;
      }
      return t.database.migrator
        .selectFrom('accounts')
        .selectAll()
        .where('id', '=', link.account_id)
        .executeTakeFirstOrThrow();
    };

    /**
     * A class with a relative whose slip is valid (`printedFirst`, with its first slip), and two
     * relatives to print: a father and a relative of two more students, each the main contact
     * (task 11.34: a slip only for the responsible relative).
     */
    async function classOfThree() {
      const { classId, relativeId } = await classWithParent();
      const first = slipFor(await printed(classId), relativeId);
      const third = await parents.student(t.north);
      await parents.members.member({
        branch: t.north,
        classId,
        studentId: third.studentId,
        from: '2026-09-01',
      });
      const father = await parents.responsibleOf(t.north, third.studentId, {
        fullName: 'Botir Hamidov',
      });
      const second = await parents.student(t.north);
      await parents.members.member({
        branch: t.north,
        classId,
        studentId: second.studentId,
        from: '2026-09-01',
      });
      return { classId, valid: relativeId, first, father, other: second.relativeId };
    }

    it('prints the one relative chosen, and leaves every other relative of the class as it was', async () => {
      const { classId, valid, first, father, other } = await classOfThree();
      const before = parentSlipListSchema.parse((await slipsOf(classId)).body);
      expect(
        before.relatives
          .filter((one) => [valid, father, other].includes(one.relativeId))
          .map((one) => [one.relativeId, one.state])
          .sort(),
      ).toEqual(
        [
          [valid, 'valid_slip'],
          [father, 'to_print'],
          [other, 'to_print'],
        ].sort(),
      );
      const validAccount = await accountRowOf(valid);

      const answer = await printed(classId, { language: 'ru', printAgain: [], only: [father] });
      expect(answer.slips.map((slip) => slip.relativeId)).toEqual([father]);
      expect(answer.language).toBe('ru');
      const slip = slipFor(answer, father);
      expect(slip?.kind).toBe('first');
      expect((await signIn(slip?.login ?? '', slip?.password ?? '')).status).toBe(200);

      // The other relative to print: no account made, no slip, still to print.
      expect(await accountRowOf(other)).toBeNull();
      expect(await t.entries('parent_account.slip', other)).toEqual([]);
      // The valid slip: the same account row, the earlier password still works.
      expect(await accountRowOf(valid)).toEqual(validAccount);
      expect((await signIn(first?.login ?? '', first?.password ?? '')).status).toBe(200);
      const after = parentSlipListSchema.parse((await slipsOf(classId)).body);
      expect(after.relatives.find((one) => one.relativeId === other)?.state).toBe('to_print');
      expect(after.relatives.find((one) => one.relativeId === father)?.state).toBe('valid_slip');
      expect(await t.entries('parent_account.slip', father)).toEqual([
        expect.objectContaining({
          details: expect.objectContaining({ again: false, classId, language: 'ru' }) as unknown,
        }),
      ]);
    });

    it('prints a chosen relative with a valid slip again, and only that one', async () => {
      const { classId, valid, first, father, other } = await classOfThree();
      const answer = await printed(classId, { language: 'uz', printAgain: [], only: [valid] });
      expect(answer.slips.map((slip) => slip.relativeId)).toEqual([valid]);
      const again = slipFor(answer, valid);
      expect(again?.login).toBe(first?.login);
      refusedWith(await signIn(first?.login ?? '', first?.password ?? ''), 401, 'sign_in_failed');
      expect((await signIn(again?.login ?? '', again?.password ?? '')).status).toBe(200);
      expect(await accountRowOf(father)).toBeNull();
      expect(await accountRowOf(other)).toBeNull();
      const entries = await t.entries('parent_account.slip', valid);
      expect(entries).toHaveLength(2);
      expect(entries.map((entry) => (entry.details as { again: boolean }).again).sort()).toEqual([
        false,
        true,
      ]);
    });

    it('refuses a chosen relative who signed in (409), after a slip of another was made', async () => {
      const { classId, studentId } = await classWithParent();
      // Read in the order of their names: the relative to print comes first, so the refusal
      // comes after the account and the slip of that relative were written. Task 11.34: each
      // the main contact of a student of the class.
      const first = await parents.responsibleOf(t.north, studentId, { fullName: 'Abbos Aliyev' });
      const other = await parents.student(t.north);
      await parents.members.member({
        branch: t.north,
        classId,
        studentId: other.studentId,
        from: '2026-09-01',
      });
      const signed = await parents.responsibleOf(t.north, other.studentId, {
        fullName: 'Zokir Yoqubov',
      });
      await parents.session(signed);
      const before = await rowsOf();
      refusedWith(
        await print(classId, { language: 'uz', printAgain: [], only: [first, signed] }),
        409,
        'parent_signed_in',
      );
      expect(await rowsOf()).toEqual(before);
      expect(await accountRowOf(first)).toBeNull();
    });

    it('refuses a chosen relative of the class with portal access off (409)', async () => {
      const { classId, relativeId } = await classWithParent();
      // Task 11.34: the main contact of a second student, so that `parent_not_responsible` does
      // not refuse first.
      const second = await parents.student(t.north);
      await parents.members.member({
        branch: t.north,
        classId,
        studentId: second.studentId,
        from: '2026-09-01',
      });
      const uncle = await parents.responsibleOf(t.north, second.studentId, { portalAccess: false });
      const before = await rowsOf();
      refusedWith(
        await print(classId, { language: 'uz', printAgain: [], only: [relativeId, uncle] }),
        409,
        'parent_portal_off',
      );
      expect(await rowsOf()).toEqual(before);
    });

    it('answers 404 for a chosen relative of another branch, of another class, or unknown', async () => {
      const { classId, relativeId } = await classWithParent();
      const south = await classWithParent(t.south);
      const other = await classWithParent();
      for (const id of [south.relativeId, other.relativeId, UNKNOWN]) {
        const before = await rowsOf();
        refusedWith(
          await print(classId, { language: 'uz', printAgain: [], only: [relativeId, id] }),
          404,
          'not_found',
        );
        expect(await rowsOf()).toEqual(before);
      }
      expect(await accountRowOf(relativeId)).toBeNull();
    });

    it('refuses "only" with "print again", empty or with an id twice (400)', async () => {
      const { classId, studentId, relativeId } = await classWithParent();
      // A valid slip for "print again" and a relative to print for "only": each alone is a print.
      expect(slipFor(await printed(classId), relativeId)).toBeDefined();
      const father = await parents.relativeOf(t.north, studentId, { fullName: 'Botir Hamidov' });
      const before = await rowsOf();
      for (const body of [
        { language: 'uz', printAgain: [relativeId], only: [father] },
        { language: 'uz', printAgain: [relativeId], only: [relativeId] },
        { language: 'uz', printAgain: [], only: [] },
        { language: 'uz', printAgain: [], only: [relativeId, relativeId] },
      ]) {
        refusedWith(await print(classId, body), 400, 'validation_failed');
      }
      expect(await rowsOf()).toEqual(before);
    });

    it('writes no password of a chosen print in the log or the audit log', async () => {
      const { classId, valid, father } = await classOfThree();
      const lines: string[] = [];
      Logger.overrideLogger(new ShippingLogger());
      ShippingLogger.sink = (_level, text) => {
        lines.push(text);
      };
      let answer: PrintedParentSlips;
      try {
        answer = await printed(classId, { language: 'en', printAgain: [], only: [valid, father] });
      } finally {
        ShippingLogger.sink = undefined;
      }
      expect(answer.slips.map((slip) => slip.relativeId).sort()).toEqual([valid, father].sort());
      const audit = JSON.stringify(
        (await sql`select * from audit_log`.execute(t.database.migrator)).rows,
      );
      const stored = JSON.stringify(
        (await sql`select * from parent_slips`.execute(t.database.migrator)).rows,
      );
      for (const slip of answer.slips) {
        expect(slip.password.length).toBeGreaterThan(0);
        expect(audit).not.toContain(slip.password);
        expect(lines.join('\n')).not.toContain(slip.password);
        expect(stored).not.toContain(slip.password);
      }
    });
  });

  describe('the reset', () => {
    it('gives a slip valid for 7 days and ends every session of the parent', async () => {
      const { relativeId } = await classWithParent();
      const { account, cookie } = await parents.session(relativeId);
      const response = await reset(relativeId);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const answer = printedParentSlipsSchema.parse(response.body);
      const [slip] = answer.slips;
      expect(slip).toMatchObject({ login: account.login, kind: 'reset' });
      expect(slip?.password).toMatch(/^[a-hjkmnp-z2-9]{8}$/);
      expect(slip?.validUntil).toBe(new Date(t.clock.now().getTime() + 7 * DAY_MS).toISOString());
      // Every session ends, and with it its trusted device.
      expect(
        (await request(t.kit.server).get('/api/auth/session').set('Cookie', cookie)).status,
      ).toBe(401);
      const open = await t.database.migrator
        .selectFrom('sessions')
        .select('id')
        .where('account_id', '=', account.id)
        .where('ended_at', 'is', null)
        .execute();
      expect(open).toEqual([]);
      // "reset by X for Y", in the branch of the request.
      const entries = await t.entries('account.password_reset', account.id);
      expect(entries.at(-1)).toMatchObject({ branch_id: t.north, person_id: relativeId });
      // The old password fails, the slip's works and asks for a change.
      refusedWith(await signIn(account.login, NEW_PASSWORD), 401, 'sign_in_failed');
      const signed = await signIn(account.login, slip?.password ?? '');
      expect(signed.status).toBe(200);
      const session = sessionResponseSchema.parse(signed.body);
      expect(session).toMatchObject({ kind: 'parent', mustChangePassword: true, fullName: null });
      expect(session.passwordResetBy).not.toBeNull();
    });

    it('a reset older than 7 days is refused (the injected clock)', async () => {
      const { relativeId } = await classWithParent();
      await parents.session(relativeId);
      const [slip] = printedParentSlipsSchema.parse((await reset(relativeId)).body).slips;
      try {
        t.clock.set(new Date(new Date(START).getTime() + 7 * DAY_MS));
        refusedWith(await signIn(slip?.login ?? '', slip?.password ?? ''), 401, 'password_expired');
      } finally {
        t.clock.set(START);
      }
    });

    it('writes no one-time password in the log or the audit log', async () => {
      const { relativeId } = await classWithParent();
      await parents.session(relativeId);
      const lines: string[] = [];
      Logger.overrideLogger(new ShippingLogger());
      ShippingLogger.sink = (_level, text) => {
        lines.push(text);
      };
      let response: Response;
      try {
        response = await reset(relativeId);
      } finally {
        ShippingLogger.sink = undefined;
      }
      const [slip] = printedParentSlipsSchema.parse(response.body).slips;
      const password = slip?.password ?? '';
      expect(password.length).toBeGreaterThan(0);
      const logs = JSON.stringify([
        (await sql`select * from audit_log`.execute(t.database.migrator)).rows,
        (await sql`select * from audit_log_school`.execute(t.database.migrator)).rows,
        (await sql`select * from parent_slips`.execute(t.database.migrator)).rows,
      ]);
      expect(logs).not.toContain(password);
      expect(lines.join('\n')).not.toContain(password);
    });

    it('names on the slip only the children of the branch of the request', async () => {
      const north = await classWithParent(t.north);
      const south = await classWithParent(t.south);
      await childIn(t.south, south.classId, north.relativeId);
      await parents.session(north.relativeId);
      const [slip] = printedParentSlipsSchema.parse((await reset(north.relativeId)).body).slips;
      expect(slip?.children.map((child) => child.studentId)).toEqual([north.studentId]);
    });

    it('lists a valid reset slip as "reset", printed again only on "print again"', async () => {
      const { classId, relativeId } = await classWithParent();
      await printed(classId);
      // The first password chosen, then forgotten: a reset slip is valid now.
      await t.database.migrator
        .updateTable('accounts')
        .set({ must_change_password: false, password_expires_at: null })
        .where(
          'id',
          '=',
          (
            await t.database.migrator
              .selectFrom('relative_accounts')
              .select('account_id')
              .where('relative_id', '=', relativeId)
              .executeTakeFirstOrThrow()
          ).account_id ?? '',
        )
        .execute();
      expect((await reset(relativeId)).status).toBe(200);
      const listed = parentSlipListSchema.parse((await slipsOf(classId)).body);
      expect(listed.relatives.find((one) => one.relativeId === relativeId)).toMatchObject({
        state: 'valid_slip',
        slip: { kind: 'reset', valid: true, className: null, otherBranch: false },
      });
      expect(slipFor(await printed(classId), relativeId)).toBeUndefined();
      expect(
        slipFor(await printed(classId, { language: 'uz', printAgain: [relativeId] }), relativeId),
      ).toMatchObject({ kind: 'first' });
    });

    it('answers 404 for a relative whose link in the branch was ended (unlinked)', async () => {
      const { studentId, relativeId } = await classWithParent();
      // Another relative stays the main contact; the link of this one ends.
      await parents.relativeOf(t.north, studentId);
      await parents.session(relativeId);
      await t.database.migrator.transaction().execute(async (transaction) => {
        await sql`select set_config(${MOMENT_SETTING}, ${'2026-10-01T05:00:00.000Z'}, true)`.execute(
          transaction,
        );
        await transaction
          .updateTable('student_relatives')
          .set({ main_contact: false })
          .where('student_id', '=', studentId)
          .execute();
        await transaction
          .updateTable('student_relatives')
          .set({ main_contact: true })
          .where('student_id', '=', studentId)
          .where('relative_id', '!=', relativeId)
          .execute();
        await transaction
          .updateTable('student_relatives')
          .set({ unlinked_at: new Date('2026-10-01T05:00:00.000Z') })
          .where('student_id', '=', studentId)
          .where('relative_id', '=', relativeId)
          .execute();
      });
      const before = await rowsOf();
      refusedWith(await reset(relativeId), 404, 'not_found');
      refusedWith(await accountOf(relativeId), 404, 'not_found');
      expect(await rowsOf()).toEqual(before);
    });

    it('is refused before the first print (409 parent_no_account)', async () => {
      const { relativeId } = await classWithParent();
      const before = await rowsOf();
      refusedWith(await reset(relativeId), 409, 'parent_no_account');
      expect(await rowsOf()).toEqual(before);
    });

    it('answers 404 for a relative whose only child of the branch has left (the route scope)', async () => {
      const { studentId, relativeId } = await classWithParent();
      await parents.session(relativeId);
      await leave(t.database.migrator, parents, t.north, studentId, '2026-10-01');
      const before = await rowsOf();
      refusedWith(await reset(relativeId), 404, 'not_found');
      refusedWith(await accountOf(relativeId), 404, 'not_found');
      expect(await rowsOf()).toEqual(before);
    });

    it('answers 404 for a relative of another branch or unknown', async () => {
      const south = await classWithParent(t.south);
      await linkChat((await parents.session(south.relativeId)).account.id);
      // A linked parent of the north too: what a reset would end stays.
      const north = await classWithParent();
      await linkChat((await parents.session(north.relativeId)).account.id);
      for (const id of [south.relativeId, UNKNOWN]) {
        const before = await rowsOf();
        refusedWith(await reset(id), 404, 'not_found');
        refusedWith(await accountOf(id), 404, 'not_found');
        expect(await rowsOf()).toEqual(before);
      }
    });
  });

  // Task 11.34 (pull request #422): a slip only for the responsible relative (the main contact
  // with portal access on); the reset refused from the switch for an account that can no
  // longer sign in.
  describe('the responsible relative (task 11.34)', () => {
    /** A class whose student has a main contact and a second relative, portal access on. */
    async function classWithTwo() {
      const { classId, studentId, relativeId } = await classWithParent();
      const second = await parents.relativeOf(t.north, studentId, { fullName: 'Ravshan Ergashev' });
      return { classId, studentId, main: relativeId, second };
    }

    it('prints one slip per responsible relative, and lists no other relative', async () => {
      const { classId, studentId, main, second } = await classWithTwo();
      const listed = parentSlipListSchema.parse((await slipsOf(classId)).body);
      expect(listed.relatives.map((one) => one.relativeId)).toEqual([main]);
      const answer = await printed(classId);
      expect(answer.slips.map((slip) => slip.relativeId)).toEqual([main]);
      expect(slipFor(answer, main)?.children.map((child) => child.studentId)).toEqual([studentId]);
      expect(slipFor(answer, second)).toBeUndefined();
      expect(await t.entries('parent_account.slip', second)).toEqual([]);
    });

    it('refuses "print again" and "only" naming a relative who is not the main contact (409)', async () => {
      const { classId, main, second } = await classWithTwo();
      // The main contact has a valid slip, so "print again" of it alone is a print.
      expect(slipFor(await printed(classId), main)).toBeDefined();
      for (const body of [
        { language: 'uz', printAgain: [second] },
        { language: 'uz', printAgain: [], only: [second] },
        { language: 'uz', printAgain: [], only: [main, second] },
      ]) {
        const before = await rowsOf();
        refusedWith(await print(classId, body), 409, 'parent_not_responsible');
        expect(await rowsOf()).toEqual(before);
      }
    });

    it('refuses "print again" and "only" naming a main contact with portal access off (409)', async () => {
      const { classId, studentId } = await classWithParent();
      // A main contact with portal access off; the relative before stays linked, portal on.
      const off = await parents.responsibleOf(t.north, studentId, { portalAccess: false });
      for (const body of [
        { language: 'uz', printAgain: [off] },
        { language: 'uz', printAgain: [], only: [off] },
      ]) {
        const before = await rowsOf();
        refusedWith(await print(classId, body), 409, 'parent_portal_off');
        expect(await rowsOf()).toEqual(before);
      }
    });

    it('resets a relative who is not the main contact before the switch, and refuses it after', async () => {
      const { second } = await classWithTwo();
      await parents.session(second);
      // Before the switch: as in 11.1.
      const allowed = await reset(second);
      expect(allowed.status, JSON.stringify(allowed.body)).toBe(200);
      expect(printedParentSlipsSchema.parse(allowed.body).slips).toHaveLength(1);
      // From the switch (at the request moment): the account can no longer sign in.
      await parents.switched(t.clock.now(), async () => {
        const before = await rowsOf();
        refusedWith(await reset(second), 409, 'parent_not_responsible');
        expect(await rowsOf()).toEqual(before);
      });
    });

    // Permission review of the code of #422, must-fix 2: after the switch the reset is the
    // branch's only for a relative responsible for an active student of that branch.
    it('refuses after the switch the reset of a relative responsible only in another branch', async () => {
      const { second } = await classWithTwo();
      await parents.childOf(t.south, second);
      await parents.session(second);
      await parents.switched(t.clock.now(), async () => {
        const before = await rowsOf();
        refusedWith(await reset(second), 409, 'parent_not_responsible');
        expect(await rowsOf()).toEqual(before);
        // The branch where the relative is responsible resets it (the Super Admin there).
        const allowed = await reset(second, t.south, t.admin);
        expect(allowed.status, JSON.stringify(allowed.body)).toBe(200);
      });
    });

    it('resets the main contact after the switch', async () => {
      const { main } = await classWithTwo();
      await parents.session(main);
      await parents.switched(t.clock.now(), async () => {
        const response = await reset(main);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
      });
    });

    it('answers the account part and the Telegram unlink for a relative who is not the main contact', async () => {
      const { second } = await classWithTwo();
      const { account } = await parents.session(second);
      let linkId = await linkChat(account.id);
      for (const switched of [false, true]) {
        const check = async () => {
          const answer = await accountOf(second);
          expect(answer.status, JSON.stringify(answer.body)).toBe(200);
          expect(parentAccountSchema.parse(answer.body).account?.login).toBe(account.login);
          const unlinked = await t.post(
            `/api/people/parents/${second}/telegram-unlink`,
            t.north,
            { linkId },
            t.vicePrincipal,
          );
          expect(unlinked.status, JSON.stringify(unlinked.body)).toBe(204);
        };
        if (switched) {
          linkId = await linkChat(account.id);
          await parents.switched(t.clock.now(), check);
        } else {
          await check();
        }
        const open = await t.database.migrator
          .selectFrom('telegram_links')
          .select('id')
          .where('account_id', '=', account.id)
          .where('ended_at', 'is', null)
          .execute();
        expect(open).toEqual([]);
      }
    });
  });

  describe('who may print and reset', () => {
    it('refuses the Principal, a Tutor, a Teacher and the Vice Principal of another branch', async () => {
      const { classId, relativeId } = await classWithParent();
      await linkChat((await parents.session(relativeId)).account.id);
      const south = await classWithParent(t.south);
      await linkChat((await parents.session(south.relativeId)).account.id);
      for (const cookie of [t.principal, tutor, t.teacher, southVice]) {
        const before = await rowsOf();
        refusedWith(await slipsOf(classId, t.north, cookie), 403, 'permission_denied');
        refusedWith(await print(classId, undefined, t.north, cookie), 403, 'permission_denied');
        refusedWith(await reset(relativeId, t.north, cookie), 403, 'permission_denied');
        expect(await rowsOf()).toEqual(before);
      }
      // In the own branch, the Vice Principal of the south reaches no relative of the north.
      refusedWith(await reset(relativeId, t.south, southVice), 404, 'not_found');
      refusedWith(await print(classId, undefined, t.south, southVice), 404, 'not_found');
    });

    it('allows the Super Admin', async () => {
      const { classId, relativeId } = await classWithParent();
      const answer = await printed(classId, undefined, t.north, t.admin);
      expect(slipFor(answer, relativeId)).toBeDefined();
      expect((await reset(relativeId, t.north, t.admin)).status).toBe(200);
    });
  });

  describe('the account of the Parent page', () => {
    it('is empty before the first print, then names the login, the slip and the sign-in', async () => {
      const { classId, relativeId } = await classWithParent();
      expect(parentAccountSchema.parse((await accountOf(relativeId)).body)).toEqual({
        responsible: true,
        account: null,
      });
      const slip = slipFor(await printed(classId), relativeId);
      expect(parentAccountSchema.parse((await accountOf(relativeId)).body)).toMatchObject({
        account: {
          login: slip?.login,
          state: 'waiting',
          resetAt: null,
          lastSignInAt: null,
          slip: { kind: 'first' },
        },
      });
    });
  });

  describe('the personal data report of a relative (correction 3 of the plan review)', () => {
    it('names the login, the state, the last sign-in and each slip, never a password', async () => {
      const { classId, relativeId } = await classWithParent();
      const slip = slipFor(await printed(classId), relativeId);
      const signed = await signIn(slip?.login ?? '', slip?.password ?? '');
      expect(signed.status).toBe(200);
      const response = await t.post(
        `/api/people/relatives/${relativeId}/report`,
        t.north,
        {},
        t.admin,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const report = relativeReportSchema.parse(response.body);
      expect(report.relative.account).toMatchObject({
        switchedOn: true,
        login: slip?.login,
        signedIn: false,
        slips: [
          {
            kind: 'first',
            branch: 'North',
            printedAt: slip?.printedAt,
            validUntil: slip?.validUntil,
          },
        ],
      });
      expect(report.relative.account?.lastSignInAt).not.toBeNull();
      expect(JSON.stringify(response.body)).not.toContain(slip?.password);
    });
  });

  describe('the first sign-in of a parent', () => {
    it('is audited once, at the first password the parent chooses', async () => {
      const { relativeId } = await classWithParent();
      const { account, cookie } = await parents.session(relativeId);
      // A second password chosen later is no first sign-in.
      const kit = signInKit(t.app);
      expect((await kit.changePassword(cookie, NEW_PASSWORD, 'another-password-91')).status).toBe(
        204,
      );
      // A school-wide entry (no branch), as every sign-in event.
      const entries = await t.database.migrator
        .selectFrom('audit_log_school')
        .select('id')
        .where('action', '=', 'parent_account.first_sign_in')
        .where('record_id', '=', account.id)
        .execute();
      expect(entries).toHaveLength(1);
    });

    it('changes its own language and signs out (the routes approved for the parent)', async () => {
      const { relativeId } = await classWithParent();
      const { account, cookie } = await parents.session(relativeId);
      const changed = await request(t.kit.server)
        .put('/api/auth/language')
        .set('Cookie', cookie)
        .send({ language: 'ru' });
      expect(changed.status, JSON.stringify(changed.body)).toBeLessThan(300);
      const stored = await t.database.migrator
        .selectFrom('accounts')
        .select('language')
        .where('id', '=', account.id)
        .executeTakeFirstOrThrow();
      expect(stored.language).toBe('ru');
      expect(
        (await request(t.kit.server).post('/api/auth/sign-out').set('Cookie', cookie)).status,
      ).toBeLessThan(300);
      expect(
        (await request(t.kit.server).get('/api/auth/session').set('Cookie', cookie)).status,
      ).toBe(401);
    });

    it('carries the parent kind and no staff right, never "Trust this device"', async () => {
      const { relativeId } = await classWithParent();
      const { cookie } = await parents.session(relativeId);
      const session = sessionResponseSchema.parse(
        (await request(t.kit.server).get('/api/auth/session').set('Cookie', cookie)).body,
      );
      expect(session).toMatchObject({ kind: 'parent', assignments: [], branches: [] });
      expect(session.fullName).not.toBeNull();
      refusedWith(
        await request(t.kit.server)
          .get('/api/people/staff')
          .set('Cookie', cookie)
          .set(BRANCH_HEADER, t.north),
        403,
        'permission_denied',
      );
      const account = await t.database.migrator
        .selectFrom('relative_accounts')
        .innerJoin('accounts', 'accounts.id', 'relative_accounts.account_id')
        .select('accounts.login')
        .where('relative_id', '=', relativeId)
        .executeTakeFirstOrThrow();
      const trusted = await request(t.kit.server)
        .post('/api/auth/sign-in')
        .send({ login: account.login, password: NEW_PASSWORD, trustDevice: true });
      expect(sessionResponseSchema.parse(trusted.body).trustedUntil).toBeNull();
    });

    // `10`: "A staff member who is also a parent has two accounts, each with its own login";
    // `edge/close-relatives`: the two records are marked the same person by the phone.
    async function viceWhoIsAParent() {
      const { classId, studentId } = await classWithParent();
      const staff = signInKit(t.app, {
        newAccountsHold: { role: 'academic_vice_principal', branchId: t.north },
      });
      const vice = await staff.completeSession('Dilnoza', 'Parentova');
      const { staffId } = await classes.person(t.north, ['uz'], { accountId: vice.account.id });
      const record = await t.database.migrator
        .selectFrom('staff')
        .select('phone')
        .where('id', '=', staffId)
        .executeTakeFirstOrThrow();
      // Task 11.34: the main contact, the relative a slip is printed for.
      const relativeId = await parents.responsibleOf(t.north, studentId, {
        fullName: 'Dilnoza Parentova',
        phone: record.phone,
      });
      const marked = await t.database.migrator
        .selectFrom('staff')
        .select('id')
        .where('phone', '=', record.phone)
        .execute();
      expect(marked).toHaveLength(1);
      return { classId, relativeId, vice };
    }

    it('a staff member who is also a parent gets no staff right with the parent login', async () => {
      const { classId, relativeId, vice } = await viceWhoIsAParent();
      const parent = await parents.session(relativeId);
      // The parent login: a parent, no staff right, not even those of the same person's staff account.
      const asParent = sessionResponseSchema.parse(
        (await request(t.kit.server).get('/api/auth/session').set('Cookie', parent.cookie)).body,
      );
      expect(asParent).toMatchObject({ kind: 'parent', assignments: [], branches: [] });
      refusedWith(await slipsOf(classId, t.north, parent.cookie), 403, 'permission_denied');
      // The staff login: staff, no parent view (no parent name, the staff assignments).
      const asStaff = sessionResponseSchema.parse(
        (await request(t.kit.server).get('/api/auth/session').set('Cookie', vice.cookie)).body,
      );
      expect(asStaff).toMatchObject({ kind: 'staff', fullName: null });
      expect(asStaff.assignments.map((one) => one.role)).toContain('academic_vice_principal');
    });

    it('refuses an administrator the reset and "print again" of their own Parent account', async () => {
      const { classId, relativeId, vice } = await viceWhoIsAParent();
      // The first print is allowed: it replaces nothing.
      const answer = await printed(classId, undefined, t.north, vice.cookie);
      expect(slipFor(answer, relativeId)).toBeDefined();
      const before = await rowsOf();
      refusedWith(await reset(relativeId, t.north, vice.cookie), 403, 'own_account');
      refusedWith(
        await print(classId, { language: 'uz', printAgain: [relativeId] }, t.north, vice.cookie),
        403,
        'own_account',
      );
      // Nor when the own relative is chosen alone (`only`, owner, 27 and 28 November 2026).
      refusedWith(
        await print(
          classId,
          { language: 'uz', printAgain: [], only: [relativeId] },
          t.north,
          vice.cookie,
        ),
        403,
        'own_account',
      );
      expect(await rowsOf()).toEqual(before);
    });

    it('is refused when the relative can no longer sign in, as a wrong password', async () => {
      const { studentId, relativeId } = await classWithParent();
      const { account, cookie } = await parents.session(relativeId);
      await t.database.migrator
        .updateTable('student_relatives')
        .set({ portal_access: false })
        .where('student_id', '=', studentId)
        .where('relative_id', '=', relativeId)
        .execute();
      // The open session reaches nothing from the next request.
      expect(
        (await request(t.kit.server).get('/api/auth/session').set('Cookie', cookie)).status,
      ).toBe(401);
      refusedWith(await signIn(account.login, NEW_PASSWORD), 401, 'sign_in_failed');
    });
  });

  describe('the family account on the Parents list (task 11.39)', () => {
    const listOf = async (query: string, cookie = t.vicePrincipal, branch = t.north) => {
      const response = await t.get(`/api/people/relatives${query}`, branch, cookie);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return relativeListSchema.parse(response.body);
    };
    const exportOf = (body: object, cookie = t.vicePrincipal, branch = t.north) =>
      request(t.kit.server)
        .post('/api/people/relatives/export')
        .set('Cookie', cookie)
        .set(BRANCH_HEADER, branch)
        .send({
          columns: ['name', 'account', 'telegram'],
          selection: 'matching',
          search: '',
          ...body,
        })
        .buffer(true)
        .parse(binary);

    /**
     * A relative of each state of `04`, Family account, in the north: no account; waiting from
     * a first slip; waiting after a reset; password chosen with a chat; not the responsible
     * relative with an account kept from before the switch and a chat; a main contact with
     * portal access off (still responsible, decision 3 of #433).
     */
    async function eachState() {
      const none = await classWithParent();
      const waiting = await classWithParent();
      await printed(waiting.classId);
      const reset = await classWithParent();
      await parents.session(reset.relativeId);
      const resetAnswer = await t.post(
        `/api/people/parents/${reset.relativeId}/password-reset`,
        t.north,
        { language: 'ru' },
        t.vicePrincipal,
      );
      expect(resetAnswer.status, JSON.stringify(resetAnswer.body)).toBe(200);
      const chosen = await classWithParent();
      await linkChat((await parents.session(chosen.relativeId)).account.id);
      const notResponsible = await parents.relativeOf(t.north, chosen.studentId, {
        fullName: 'Botir Ergashev',
      });
      await linkChat((await parents.session(notResponsible)).account.id);
      const portalOffStudent = await classWithParent();
      const portalOff = await parents.responsibleOf(t.north, portalOffStudent.studentId, {
        portalAccess: false,
      });
      return {
        none: none.relativeId,
        waiting: waiting.relativeId,
        reset: reset.relativeId,
        resetClass: reset.classId,
        chosen: chosen.relativeId,
        notResponsible,
        portalOff,
        // The relative who was main contact before the portal-off one: still linked, not responsible.
        before: portalOffStudent.relativeId,
      };
    }

    it('names each state and Telegram, and each filter returns exactly its relatives', async () => {
      const s = await eachState();
      const ours = [s.none, s.waiting, s.reset, s.chosen, s.notResponsible, s.portalOff, s.before];
      const idsOf = async (query: string) =>
        (await listOf(query)).relatives
          .map((row) => row.id)
          .filter((id) => ours.includes(id))
          .sort();
      const sorted = (ids: string[]) => [...ids].sort();
      const all = await listOf('');
      const stateOf = (id: string) => all.relatives.find((row) => row.id === id)?.account;
      expect(stateOf(s.none)).toEqual({ state: 'none', resetAt: null, telegram: false });
      expect(stateOf(s.waiting)).toEqual({ state: 'waiting', resetAt: null, telegram: false });
      expect(stateOf(s.reset)).toMatchObject({ state: 'waiting', telegram: false });
      expect(stateOf(s.reset)?.resetAt).not.toBeNull();
      expect(stateOf(s.chosen)).toEqual({ state: 'chosen', resetAt: null, telegram: true });
      // Decision 13 of the review: the chats of a kept account are named whatever the state.
      expect(stateOf(s.notResponsible)).toEqual({
        state: 'not_responsible',
        resetAt: null,
        telegram: true,
      });
      expect(stateOf(s.portalOff)).toEqual({ state: 'none', resetAt: null, telegram: false });
      expect(stateOf(s.before)?.state).toBe('not_responsible');

      expect(await idsOf('?account=none')).toEqual(sorted([s.none, s.portalOff]));
      expect(await idsOf('?account=waiting')).toEqual(sorted([s.waiting, s.reset]));
      expect(await idsOf('?account=chosen')).toEqual([s.chosen]);
      expect(await idsOf('?account=not_responsible')).toEqual(sorted([s.notResponsible, s.before]));
      expect(await idsOf('?telegram=linked')).toEqual(sorted([s.chosen, s.notResponsible]));
      expect(await idsOf('?telegram=not_linked')).toEqual(
        sorted([s.none, s.waiting, s.reset, s.portalOff, s.before]),
      );
      expect(await idsOf('?account=not_responsible&telegram=linked')).toEqual([s.notResponsible]);
      expect(await idsOf('?account=not_responsible&telegram=not_linked')).toEqual([s.before]);

      // The Parent page names the same state.
      const page = parentAccountSchema.parse((await accountOf(s.reset)).body);
      expect(page.responsible).toBe(true);
      expect(page.account).toMatchObject({ state: 'waiting', resetAt: stateOf(s.reset)?.resetAt });
      expect(parentAccountSchema.parse((await accountOf(s.chosen)).body).account).toMatchObject({
        state: 'chosen',
        resetAt: null,
      });
      expect(parentAccountSchema.parse((await accountOf(s.portalOff)).body).responsible).toBe(true);
      expect(parentAccountSchema.parse((await accountOf(s.notResponsible)).body).responsible).toBe(
        false,
      );
    });

    it('clears the date of a reset when a slip is printed after it', async () => {
      const { classId, relativeId } = await classWithParent();
      await parents.session(relativeId);
      expect((await reset(relativeId)).status).toBe(200);
      const before = parentAccountSchema.parse((await accountOf(relativeId)).body).account;
      expect(before?.resetAt).not.toBeNull();
      await printed(classId, { language: 'uz', printAgain: [relativeId] });
      const after = parentAccountSchema.parse((await accountOf(relativeId)).body).account;
      expect(after).toMatchObject({ state: 'waiting', resetAt: null });
      const row = (await listOf('?account=waiting')).relatives.find((one) => one.id === relativeId);
      expect(row?.account).toEqual({ state: 'waiting', resetAt: null, telegram: false });
    });

    it('gives the Principal no account and refuses the filters (403)', async () => {
      const { relativeId } = await classWithParent();
      const answer = await listOf('', t.principal);
      expect(answer.relatives.find((row) => row.id === relativeId)?.account).toBeNull();
      expect(answer.familyAccountsSwitched).toBeNull();
      for (const query of [
        '?account=none',
        '?telegram=linked',
        '?account=chosen&telegram=linked',
      ]) {
        refusedWith(
          await t.get(`/api/people/relatives${query}`, t.north, t.principal),
          403,
          'parent_accounts_only',
        );
      }
    });

    it('decides from the roles of the branch: a Principal here who is Vice Principal elsewhere', async () => {
      const { relativeId } = await classWithParent();
      const browser = await signInKit(t.app, {
        newAccountsHold: { role: 'principal', branchId: t.north },
      }).completeSession('Twobranch', 'Rahimov');
      await classes.role(browser.account.id, t.south, 'academic_vice_principal');
      const answer = await listOf('', browser.cookie);
      expect(answer.relatives.find((row) => row.id === relativeId)?.account).toBeNull();
      refusedWith(
        await t.get('/api/people/relatives?account=none', t.north, browser.cookie),
        403,
        'parent_accounts_only',
      );
      const file = await exportOf({ ids: [relativeId], filters: {} }, browser.cookie);
      expect(file.status).toBe(403);
      // In the south, where the account is Vice Principal, the filter is allowed.
      const south = await t.get('/api/people/relatives?account=none', t.south, browser.cookie);
      expect(south.status, JSON.stringify(south.body)).toBe(200);
    });

    it('answers whether the switch is made to the Super Admin only', async () => {
      expect((await listOf('', t.admin)).familyAccountsSwitched).toBe(false);
      expect((await listOf('', t.vicePrincipal)).familyAccountsSwitched).toBeNull();
      await parents.switched(t.clock.now(), async () => {
        expect((await listOf('', t.admin)).familyAccountsSwitched).toBe(true);
      });
    });

    it('exports the rows of the filters only, logged with the filters and the row count', async () => {
      const s = await eachState();
      const file = await exportOf({ ids: [s.waiting, s.reset], filters: { account: 'waiting' } });
      expect(file.status).toBe(200);
      const { sheet } = await fileOf(file);
      expect(sheet.rows).toHaveLength(2);
      const [entry] = (await t.entries('relative.export')).slice(-1);
      expect(entry).toMatchObject({
        branch_id: t.north,
        details: { rows: 2, filters: { account: 'waiting' } },
      });
      // A row the filters leave out is 404, as another branch's and an unknown one.
      const south = await classWithParent(t.south);
      for (const [ids, filters] of [
        [[s.waiting, s.chosen], { account: 'waiting' }],
        [[s.none], { telegram: 'linked' }],
        [[s.waiting], { phone: 'no_valid_phone' }],
        [[south.relativeId], {}],
        [[UNKNOWN], {}],
      ] as const) {
        const before = await rowsOf();
        const refused = await exportOf({ ids, filters });
        expect(refused.status).toBe(404);
        expect(await rowsOf()).toEqual(before);
      }
      // The other two filters return their rows too.
      await t.database.migrator
        .updateTable('relatives')
        .set({ phone_invalid_since: new Date('2026-10-01T07:00:00Z') })
        .where('id', '=', s.none)
        .execute();
      const invalid = await exportOf({ ids: [s.none], filters: { phone: 'no_valid_phone' } });
      expect(invalid.status).toBe(200);
      expect((await fileOf(invalid)).sheet.rows).toHaveLength(1);
      const linked = await exportOf({
        ids: [s.chosen, s.notResponsible],
        filters: { telegram: 'linked' },
      });
      expect(linked.status).toBe(200);
      expect((await fileOf(linked)).sheet.rows).toHaveLength(2);
      // A filter the list does not have is refused, never dropped (a misspelled key).
      for (const filters of [{ acount: 'waiting' }, { search: 'Kit' }]) {
        const before = await rowsOf();
        expect((await exportOf({ ids: [s.waiting], filters })).status).toBe(400);
        expect(await rowsOf()).toEqual(before);
      }
      // A filter value the list does not have is refused.
      expect((await exportOf({ ids: [s.none], filters: { account: 'signed_in' } })).status).toBe(
        400,
      );
    });

    it('gives the Super Admin the file with the account columns, and 404 for a south relative from the north', async () => {
      const s = await eachState();
      const file = await exportOf({ ids: [s.waiting, s.chosen], filters: {} }, t.admin);
      expect(file.status).toBe(200);
      const { sheet } = await fileOf(file);
      const states = Object.values(EXPORT_TEXTS).map((texts) => texts.parentAccountStates);
      expect(states.some((names) => String(sheet.rows[0]?.[1]) === names.waiting)).toBe(true);
      expect(states.some((names) => String(sheet.rows[1]?.[1]) === names.chosen)).toBe(true);
      const south = await classWithParent(t.south);
      const before = await rowsOf();
      expect((await exportOf({ ids: [south.relativeId], filters: {} }, t.admin)).status).toBe(404);
      expect(await rowsOf()).toEqual(before);
    });

    // The permission review of the code: a family account held for a child of another branch
    // tells this branch nothing; the relative is "not the responsible relative" here.
    it('reads a relative responsible only in the south as not responsible in the north', async () => {
      const north = await classWithParent();
      const relative = await parents.relativeOf(t.north, north.studentId, {
        fullName: 'Ulugʻbek Nazarov',
      });
      await parents.childOf(t.south, relative);
      await parents.account(relative);
      const row = (await listOf('')).relatives.find((one) => one.id === relative);
      expect(row?.account?.state).toBe('not_responsible');
      for (const state of ['waiting', 'chosen', 'none'] as const) {
        expect((await listOf(`?account=${state}`)).relatives.map((one) => one.id)).not.toContain(
          relative,
        );
      }
      expect((await listOf('?account=not_responsible')).relatives.map((one) => one.id)).toContain(
        relative,
      );
      const before = await rowsOf();
      expect((await exportOf({ ids: [relative], filters: { account: 'waiting' } })).status).toBe(
        404,
      );
      expect(await rowsOf()).toEqual(before);
      // In the south the same relative is responsible, waiting for a password.
      const south = (await listOf('', t.admin, t.south)).relatives.find(
        (one) => one.id === relative,
      );
      expect(south?.account?.state).toBe('waiting');
    });

    it('refuses the file to the Principal, a Tutor and a Teacher', async () => {
      const { relativeId } = await classWithParent();
      for (const cookie of [t.principal, tutor, t.teacher]) {
        const before = await rowsOf();
        const refused = await exportOf({ ids: [relativeId], filters: {} }, cookie);
        expect(refused.status).toBe(403);
        expect(await rowsOf()).toEqual(before);
      }
    });

    it('answers 404 for the removed report of Parent accounts never used', async () => {
      refusedWith(
        await t.get('/api/people/parent-accounts/never-used', t.north, t.admin),
        404,
        'not_found',
      );
      refusedWith(
        await t.post(
          '/api/people/parent-accounts/never-used/export',
          t.north,
          { ids: [UNKNOWN], columns: ['name'], selection: 'ticked', search: '', filters: {} },
          t.admin,
        ),
        404,
        'not_found',
      );
    });
  });

  // Must-fix 3 of the spec review: two prints of one relative at the same moment, and a print
  // against a reset. A third transaction holds the relative's account row; the first route
  // starts and waits on it, the second starts and waits behind, the hold ends.
  describe('at the same moment', () => {
    async function waiting(): Promise<number> {
      const found = await sql<{ waiting: number }>`
        select count(distinct l.pid)::int as waiting
        from pg_locks l join pg_stat_activity a on a.pid = l.pid
        where a.datname = current_database() and not l.granted
      `.execute(t.database.migrator);
      return found.rows[0]?.waiting ?? 0;
    }

    async function until(count: number): Promise<void> {
      for (let tries = 0; tries < 200; tries += 1) {
        if ((await waiting()) >= count) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error('The routes did not wait on the held row.');
    }

    const started = (send: () => request.Test) =>
      new Promise<Response>((resolve, reject) => {
        send().then(resolve, reject);
      });

    async function inOrder(
      relativeId: string,
      first: () => request.Test,
      second: () => request.Test,
    ): Promise<[Response, Response]> {
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let held: () => void = () => undefined;
      const isHeld = new Promise<void>((resolve) => {
        held = resolve;
      });
      const holding = t.database.migrator.transaction().execute(async (transaction) => {
        await transaction
          .selectFrom('relative_accounts')
          .select('relative_id')
          .where('relative_id', '=', relativeId)
          .forUpdate()
          .execute();
        held();
        await released;
      });
      await isHeld;
      const one = started(first);
      await until(1);
      const two = started(second);
      await until(2);
      release();
      await holding;
      return [await one, await two];
    }

    for (const order of ['north first', 'south first'] as const) {
      it(`two prints of a mother from two branches give one account (${order})`, async () => {
        const north = await classWithParent(t.north);
        const south = await classWithParent(t.south);
        const mother = north.relativeId;
        await childIn(t.south, south.classId, mother);
        const fromNorth = () =>
          request(t.kit.server)
            .post(`/api/people/classes/${north.classId}/parent-slips`)
            .set('Cookie', t.vicePrincipal)
            .set(BRANCH_HEADER, t.north)
            .send({ language: 'uz', printAgain: [] });
        const fromSouth = () =>
          request(t.kit.server)
            .post(`/api/people/classes/${south.classId}/parent-slips`)
            .set('Cookie', southVice)
            .set(BRANCH_HEADER, t.south)
            .send({ language: 'uz', printAgain: [] });
        const [a, b] =
          order === 'north first'
            ? await inOrder(mother, fromNorth, fromSouth)
            : await inOrder(mother, fromSouth, fromNorth);
        expect(a.status, JSON.stringify(a.body)).toBe(200);
        expect(b.status, JSON.stringify(b.body)).toBe(200);
        const firstSlip = slipFor(printedParentSlipsSchema.parse(a.body), mother);
        expect(firstSlip).toBeDefined();
        expect(slipFor(printedParentSlipsSchema.parse(b.body), mother)).toBeUndefined();
        const slips = await t.database.migrator
          .selectFrom('parent_slips')
          .select('id')
          .where('relative_id', '=', mother)
          .execute();
        expect(slips).toHaveLength(1);
        expect((await signIn(firstSlip?.login ?? '', firstSlip?.password ?? '')).status).toBe(200);
      });
    }

    for (const order of ['reset first', 'print again first'] as const) {
      it(`a reset and a print again: only the last password works (${order})`, async () => {
        const { classId, relativeId } = await classWithParent();
        await printed(classId);
        const doReset = () =>
          request(t.kit.server)
            .post(`/api/people/parents/${relativeId}/password-reset`)
            .set('Cookie', t.vicePrincipal)
            .set(BRANCH_HEADER, t.north)
            .send({ language: 'uz' });
        const doPrint = () =>
          request(t.kit.server)
            .post(`/api/people/classes/${classId}/parent-slips`)
            .set('Cookie', t.vicePrincipal)
            .set(BRANCH_HEADER, t.north)
            .send({ language: 'uz', printAgain: [relativeId] });
        const [a, b] =
          order === 'reset first'
            ? await inOrder(relativeId, doReset, doPrint)
            : await inOrder(relativeId, doPrint, doReset);
        expect(a.status, JSON.stringify(a.body)).toBe(200);
        expect(b.status, JSON.stringify(b.body)).toBe(200);
        const first = slipFor(printedParentSlipsSchema.parse(a.body), relativeId);
        const last = slipFor(printedParentSlipsSchema.parse(b.body), relativeId);
        refusedWith(await signIn(first?.login ?? '', first?.password ?? ''), 401, 'sign_in_failed');
        const signed = await signIn(last?.login ?? '', last?.password ?? '');
        expect(signed.status).toBe(200);
        expect(cookieOf(signed)).toBeDefined();
      });
    }
  });
});
