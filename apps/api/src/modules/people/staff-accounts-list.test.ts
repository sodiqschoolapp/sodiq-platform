import {
  BRANCH_HEADER,
  PERMISSIONS,
  ROLES,
  firstPasswordSlipSchema,
  permits,
  staffDetailSchema,
  staffListSchema,
  type StaffListItem,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions } from '../../database/transactions.js';
import { DEVICE_COOKIE } from '../../http/device-cookie.js';
import { ApiException } from '../../http/api-exception.js';
import {
  dayTemplatesKit,
  START,
  UNKNOWN,
  type DayTemplatesKit,
} from '../../testing/day-templates-kit.js';
import { cookieOf, errorCode, NEW_PASSWORD } from '../../testing/sign-in-kit.js';
import { binary, dateOfCell, fileOf } from '../../testing/xlsx-kit.js';
import type { Access } from '../access/permission.guard.js';
import { Staff } from './staff.service.js';

// All names are invented. Task 11.40, the plan approved on pull request #434: the Account filter
// and the Last slip of the Staff list (docs/spec/04-people.md, Teacher and staff record: "For the
// readers of staff accounts (the Super Admin, the Principal, the Academic Vice Principal) the
// teacher list also filters by the account (no account, waiting for a first sign-in, password
// chosen, locked) and shows the date of the last slip; its export follows the filter";
// edge/people-roles-accounts, "400 first passwords"). The clock starts at 23:55 on 10 October
// 2026 in Tashkent.
describe('the account on the Staff list', () => {
  let t: DayTemplatesKit;
  let academic: string;
  let steam: string;
  let count = 0;
  /**
   * The clock only steps forward, a few minutes at a time: the sessions of the kit end after 15
   * minutes without use, and a step back would come before the roles began.
   */
  let moment = new Date(START).getTime();
  const step = async (minutes = 5): Promise<string> => {
    // The three readers use their sessions first, so none ends while the clock moves on.
    for (const cookie of [t.admin, t.principal, t.vicePrincipal]) {
      expect((await t.kit.get('/api/auth/session', cookie)).status).toBe(200);
    }
    moment += minutes * 60 * 1000;
    t.clock.set(new Date(moment));
    return new Date(moment).toISOString();
  };
  /** The day in Tashkent (UTC+5) at the clock's moment. */
  const tashkentDay = (): string =>
    new Date(moment + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const lettersOf = (n: number): string =>
    n < 26
      ? String.fromCharCode(97 + n)
      : lettersOf(Math.floor(n / 26) - 1) + String.fromCharCode(97 + (n % 26));

  /** A new person of the branch, with no account. */
  async function person(branch = t.north): Promise<{ id: string; lastName: string }> {
    count += 1;
    const lastName = `Rahimov${lettersOf(count)}`;
    const response = await t.post('/api/people/staff', branch, {
      firstName: 'Sardor',
      lastName,
      fatherName: '',
      sex: 'male',
      birthDate: '1990-04-05',
      educationLevel: 'master',
      phone: `+99894${String(3000000 + count)}`,
      email: '',
      jshshir: '',
      admissionDate: '2026-09-01',
      contractType: 'full_time',
      contractDate: '2026-09-01',
      weeklyLessons: 18,
      dailyLessons: 5,
      divisions: [{ divisionId: academic, departmentId: steam, main: true }],
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const created = staffDetailSchema.parse(response.body);
    return { id: created.id, lastName: created.lastName };
  }

  /** A person with an account, made by the Super Admin: the first slip. */
  async function withAccount(branch = t.north) {
    const made = await person(branch);
    const response = await t.post(`/api/people/staff/${made.id}/account`, branch, {
      login: `s.${made.lastName.toLowerCase()}`,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const slip = firstPasswordSlipSchema.parse(response.body);
    const account = await t.database.migrator
      .selectFrom('accounts')
      .select('id')
      .where('login', '=', slip.login)
      .executeTakeFirstOrThrow();
    await t.kit.giveRole(account.id, { role: 'teacher', branchId: t.north });
    return { ...made, slip, accountId: account.id };
  }

  /** Signs the person in and changes the first password. */
  async function choosePassword(made: { slip: { login: string; password: string } }) {
    const first = await t.kit.signIn(made.slip.login, made.slip.password);
    const cookie = cookieOf(first);
    const device = cookieOf(first, DEVICE_COOKIE);
    if (first.status !== 200 || cookie === undefined || device === undefined) {
      throw new Error(`The sign-in failed with ${String(first.status)}.`);
    }
    const changed = await t.kit.changePassword(
      `${cookie}; ${device}`,
      made.slip.password,
      NEW_PASSWORD,
    );
    expect(changed.status).toBe(204);
    return `${cookie}; ${device}`;
  }

  const resetPassword = async (id: string) => {
    const response = await t.post(`/api/people/staff/${id}/account/password-reset`, t.north, {});
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  };

  const lock = async (id: string) => {
    const response = await t.post(`/api/people/staff/${id}/account/lock`, t.north, {
      reason: 'Laptop lost',
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  };

  const refusedWith = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response)).toBe(code);
  };

  const listOf = async (query = '', cookie = t.admin): Promise<StaffListItem[]> => {
    const response = await t.get(`/api/people/staff${query}`, t.north, cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return staffListSchema.parse(response.body).staff;
  };

  const rowOf = async (id: string, cookie = t.admin) =>
    (await listOf('', cookie)).find((row) => row.id === id);

  /** The export as the Export button sends it; the answer's body as bytes. */
  const exportOf = (body: object, cookie = t.admin): Promise<Response> =>
    request(t.kit.server)
      .post('/api/people/staff/export')
      .set('Cookie', cookie)
      .set(BRANCH_HEADER, t.north)
      .send({
        columns: ['name', 'lastSlip'],
        selection: 'matching',
        search: '',
        filters: {},
        ...body,
      })
      .buffer(true)
      .parse(binary);

  const codeOf = (response: Response): string =>
    (JSON.parse((response.body as Buffer).toString('utf8')) as { error: { code: string } }).error
      .code;

  /** Every row of the audit logs: a refused export writes none. */
  const auditRows = async () => ({
    branch: await t.database.migrator.selectFrom('audit_log').select('id').orderBy('id').execute(),
    school: await t.database.migrator
      .selectFrom('audit_log_school')
      .select('id')
      .orderBy('id')
      .execute(),
  });

  beforeAll(async () => {
    t = await dayTemplatesKit();
    const id = async (table: 'divisions' | 'departments', en: string) =>
      (
        await t.database.migrator
          .selectFrom(table)
          .select('id')
          .where('name_en', '=', en)
          .executeTakeFirstOrThrow()
      ).id;
    academic = await id('divisions', 'Academic');
    steam = await id('departments', 'STEAM');
  });

  afterAll(async () => {
    await t.close();
  });

  describe('the states and the filter', () => {
    let s: Record<'none' | 'first' | 'reset' | 'chosen' | 'lockedChosen' | 'lockedWaiting', string>;
    let firstAt: string;
    let firstDay: string;

    beforeAll(async () => {
      firstAt = await step();
      firstDay = tashkentDay();
      const none = await person();
      const first = await withAccount();
      const reset = await withAccount();
      await choosePassword(reset);
      await resetPassword(reset.id);
      const chosen = await withAccount();
      await choosePassword(chosen);
      const lockedChosen = await withAccount();
      await choosePassword(lockedChosen);
      await lock(lockedChosen.id);
      const lockedWaiting = await withAccount();
      await lock(lockedWaiting.id);
      s = {
        none: none.id,
        first: first.id,
        reset: reset.id,
        chosen: chosen.id,
        lockedChosen: lockedChosen.id,
        lockedWaiting: lockedWaiting.id,
      };
    });

    const ours = (rows: readonly StaffListItem[]) =>
      rows
        .map((row) => row.id)
        .filter((id) => Object.values(s).includes(id))
        .sort();

    it('returns each state under its filter value, Locked whatever the password', async () => {
      expect(ours(await listOf('?account=none'))).toEqual([s.none]);
      expect(ours(await listOf('?account=waiting'))).toEqual([s.first, s.reset].sort());
      expect(ours(await listOf('?account=chosen'))).toEqual([s.chosen]);
      expect(ours(await listOf('?account=locked'))).toEqual(
        [s.lockedChosen, s.lockedWaiting].sort(),
      );
      expect(ours(await listOf())).toEqual(Object.values(s).sort());
    });

    it('keeps another branch’s waiting account out of the filter, for the Super Admin too', async () => {
      const south = await withAccount(t.south);
      for (const cookie of [t.admin, t.principal]) {
        const ids = (await listOf('?account=waiting', cookie)).map((row) => row.id);
        expect(ids).not.toContain(south.id);
        expect(ids).toContain(s.first);
      }
    });

    it('shows the state and the Last slip to the three readers of staff accounts', async () => {
      for (const cookie of [t.admin, t.principal, t.vicePrincipal]) {
        expect((await rowOf(s.none, cookie))?.account).toEqual({
          state: 'none',
          lastSlipAt: null,
          lastSlipOn: null,
        });
        expect((await rowOf(s.first, cookie))?.account).toEqual({
          state: 'waiting',
          lastSlipAt: firstAt,
          lastSlipOn: firstDay,
        });
        expect(ours(await listOf('?account=chosen', cookie))).toEqual([s.chosen]);
      }
    });

    it('refuses a Teacher the list, and a misspelled key or a value the filter does not offer', async () => {
      refusedWith(
        await t.get('/api/people/staff?account=waiting', t.north, t.teacher),
        403,
        'permission_denied',
      );
      refusedWith(
        await t.get('/api/people/staff?acount=waiting', t.north),
        400,
        'validation_failed',
      );
      refusedWith(
        await t.get('/api/people/staff?account=expired', t.north),
        400,
        'validation_failed',
      );
    });
  });

  // Decision 2 of #434 (Look first): the last slip is the newest password the platform
  // generated: the first password, a reset (also the one of a second-step reset) and a re-hire.
  describe('the Last slip', () => {
    const slipOf = async (id: string) => (await rowOf(id))?.account?.lastSlipAt ?? null;

    it('is the first password, then a later reset', async () => {
      const madeAt = await step();
      const made = await withAccount();
      expect(await slipOf(made.id)).toBe(madeAt);
      await step();
      await choosePassword(made);
      expect(await slipOf(made.id)).toBe(madeAt);
      const resetAt = await step();
      await resetPassword(made.id);
      expect(await slipOf(made.id)).toBe(resetAt);
    });

    it('is the re-hire password', async () => {
      await step();
      const made = await withAccount();
      await choosePassword(made);
      const left = await t.post(`/api/people/staff/${made.id}/status`, t.north, {
        status: 'left',
        from: tashkentDay(),
      });
      expect(left.status, JSON.stringify(left.body)).toBe(200);
      const rehireAt = await step();
      const rehire = await t.post(`/api/people/staff/${made.id}/status`, t.north, {
        status: 'active',
        from: '2026-10-20',
      });
      expect(rehire.status, JSON.stringify(rehire.body)).toBe(200);
      expect(await slipOf(made.id)).toBe(rehireAt);
      expect((await rowOf(made.id))?.account?.state).toBe('waiting');
    });

    it('is the reset that goes with a second-step reset', async () => {
      await step();
      const made = await withAccount();
      const cookie = await choosePassword(made);
      await t.kit.setUpSecondStep(cookie);
      const resetAt = await step();
      const reset = await t.post(
        `/api/people/staff/${made.id}/account/second-step-reset`,
        t.north,
        {},
      );
      expect(reset.status, JSON.stringify(reset.body)).toBe(200);
      expect(await slipOf(made.id)).toBe(resetAt);
      expect((await rowOf(made.id))?.account?.state).toBe('waiting');
    });

    it('counts an entry written in another branch’s log', async () => {
      await step();
      const made = await withAccount();
      // One account serves every branch: a reset made in another branch is a slip too
      // (decision 1, Look first).
      const later = new Date(moment + 60_000);
      await t.database.migrator
        .insertInto('audit_log')
        .values({
          branch_id: t.south,
          action: 'account.password_reset',
          record_type: 'account',
          record_id: made.accountId,
          occurred_at: later,
        })
        .execute();
      expect(await slipOf(made.id)).toBe(later.toISOString());
    });

    it('does not move with a reset by email, a link of an account or another account', async () => {
      const madeAt = await step();
      const made = await withAccount();
      const other = await withAccount();
      await t.database.migrator
        .insertInto('audit_log_school')
        .values([
          {
            action: 'auth.password_reset_by_email',
            record_type: 'account',
            record_id: made.accountId,
            occurred_at: new Date(moment + 60_000),
          },
          {
            action: 'account.linked',
            record_type: 'account',
            record_id: made.accountId,
            occurred_at: new Date(moment + 120_000),
          },
          {
            action: 'account.password_reset',
            record_type: 'account',
            record_id: other.accountId,
            occurred_at: new Date(moment + 180_000),
          },
        ])
        .execute();
      expect(await slipOf(made.id)).toBe(madeAt);
    });
  });

  // db/migrations/0207: the function answers the people of the branch asked for, and only when
  // that branch is a branch of the request (.claude/rules/database.md).
  describe('staff_last_slips', () => {
    const slipsOf = (branchIds: readonly string[], branch: string) =>
      t.app.get(Transactions).run(branchIds, async (transaction) =>
        (
          await sql<{ staff_id: string }>`
              select staff_id from staff_last_slips(${branch}::uuid)
            `.execute(transaction)
        ).rows.map((row) => row.staff_id),
      );

    it('answers the people of the branch, none of another branch, and nothing outside the request', async () => {
      await step();
      const north = await withAccount();
      const south = await withAccount(t.south);
      const bare = await person();
      // A vacancy has no account and is no person (`04`, Vacancy).
      const vacancy = await t.post('/api/people/vacancies', t.north, {
        name: `Physics vacancy ${lettersOf(count)}`,
        departmentId: steam,
        subjects: [],
        languages: [],
        weeklyLessons: 18,
        dailyLessons: 4,
      });
      expect(vacancy.status, JSON.stringify(vacancy.body)).toBe(201);
      const ofNorth = await slipsOf([t.north], t.north);
      expect(ofNorth).not.toContain((vacancy.body as { id: string }).id);
      expect(ofNorth).toContain(north.id);
      expect(ofNorth).not.toContain(south.id);
      expect(ofNorth).not.toContain(bare.id);
      expect(await slipsOf([t.south], t.south)).toContain(south.id);
      expect(await slipsOf([t.north], t.south)).toEqual([]);
    });
  });

  describe('the file', () => {
    let waiting: string;
    let chosen: string;
    let late: string;
    let waitingDay: string;
    let lateDay: string;

    beforeAll(async () => {
      await step();
      waitingDay = tashkentDay();
      waiting = (await withAccount()).id;
      const made = await withAccount();
      await choosePassword(made);
      chosen = made.id;
      // Past midnight in Tashkent and still the day before in UTC: the file writes the
      // branch's day, not UTC's.
      while (tashkentDay() === waitingDay) {
        await step(10);
        await listOf();
      }
      await step();
      expect(new Date(moment).toISOString().slice(0, 10)).toBe(waitingDay);
      lateDay = tashkentDay();
      late = (await withAccount()).id;
    });

    it('follows the Account filter and writes the Last slip as the branch’s date', async () => {
      const file = await fileOf(
        await exportOf({
          ids: [waiting, late],
          filters: { account: 'waiting', status: 'current' },
        }),
      );
      expect(file.columns).toBe('name,lastSlip');
      expect(file.sheet.rows.map((row) => dateOfCell(row[1]))).toEqual([waitingDay, lateDay]);
      expect(lateDay).not.toBe(waitingDay);
      const [entry] = (await t.entries('staff.export')).slice(-1);
      expect(entry).toMatchObject({
        details: expect.objectContaining({
          rows: 2,
          filters: { account: 'waiting', status: 'current' },
        }) as unknown,
      });
    });

    it('answers 404 for a row the filters leave out, and writes nothing', async () => {
      const before = await auditRows();
      const refused = await exportOf({ ids: [waiting, chosen], filters: { account: 'waiting' } });
      expect(refused.status).toBe(404);
      expect(codeOf(refused)).toBe('not_found');
      // A filter of the browser is applied again too: nobody here has left.
      const left = await exportOf({ ids: [waiting], filters: { status: 'left' } });
      expect(left.status).toBe(404);
      expect(await auditRows()).toEqual(before);
    });

    it('applies each filter of the browser again: an id it leaves out is 404', async () => {
      const before = await auditRows();
      // The person of `withAccount` is a Teacher of STEAM in Academic, with no subject and no
      // language.
      for (const filters of [
        { category: 'principal' },
        { division: UNKNOWN },
        { department: UNKNOWN },
        { subject: UNKNOWN },
        { grade: '7' },
        { language: 'ru' },
      ]) {
        const refused = await exportOf({ ids: [waiting], filters });
        expect(refused.status, JSON.stringify(filters)).toBe(404);
      }
      expect(await auditRows()).toEqual(before);
      const kept = await exportOf({
        ids: [waiting],
        filters: { category: 'teacher', division: academic, department: steam, status: 'active' },
      });
      expect(kept.status).toBe(200);
    });

    it('gives the Principal and the Academic Vice Principal the filter and the column', async () => {
      for (const cookie of [t.principal, t.vicePrincipal]) {
        const file = await fileOf(
          await exportOf({ ids: [waiting], filters: { account: 'waiting' } }, cookie),
        );
        expect(file.columns).toBe('name,lastSlip');
        expect(file.sheet.rows.map((row) => dateOfCell(row[1]))).toEqual([waitingDay]);
      }
    });

    it('refuses a key the list does not have, or a value a filter does not offer (400)', async () => {
      const before = await auditRows();
      for (const filters of [{ acount: 'waiting' }, { account: 'expired' }, { grade: '13' }]) {
        const refused = await exportOf({ ids: [waiting], filters });
        expect(refused.status, JSON.stringify(filters)).toBe(400);
        expect(codeOf(refused)).toBe('validation_failed');
      }
      expect(await auditRows()).toEqual(before);
    });

    it('answers 404 for an unknown id and another branch’s person', async () => {
      const south = await person(t.south);
      for (const id of [UNKNOWN, south.id]) {
        const refused = await exportOf({ ids: [id], filters: {} });
        expect(refused.status).toBe(404);
      }
    });
  });

  // Decision 4 of #434 (Look first): only a holder of `account_access` `view` in the branch sees
  // the account. No role of today's table reads the Staff list without it (pinned below), so the
  // route harness cannot reach the refusal: the service is called with an access the guard would
  // have let in through another role.
  describe('a reader without staff accounts', () => {
    it('is no role of the table today: every reader of the Staff list reads staff accounts', () => {
      for (const role of ROLES) {
        if (permits(PERMISSIONS, role, 'staff', 'view')) {
          expect(permits(PERMISSIONS, role, 'account_access', 'view'), role).toBe(true);
        }
      }
    });

    // No role of the table reads the Staff list without staff accounts, so the access is made from
    // a Teacher assignment: the service does not check `staff` again (the guard does), and only
    // `account_access` decides what it answers. The day a role holds `staff` view without
    // `account_access` view, a route test as that role replaces this one (`.claude/rules/api.md`).
    const readerAccess = async (): Promise<Access> => {
      const assignment = await t.database.migrator
        .selectFrom('assignments')
        .select(['id', 'account_id'])
        .where('role', '=', 'teacher')
        .where('branch_id', '=', t.north)
        .executeTakeFirstOrThrow();
      const held = {
        id: assignment.id,
        role: 'teacher' as const,
        branchId: t.north,
        subjectIds: [],
        classIds: [],
      };
      return {
        accountId: assignment.account_id,
        assignmentId: assignment.id,
        role: 'teacher',
        branchId: t.north,
        branchIds: [t.north],
        assignments: [held],
        permitting: [held],
      };
    };

    const refusal = async (work: Promise<unknown>) => {
      try {
        await work;
      } catch (error) {
        if (error instanceof ApiException) {
          return [error.getStatus(), error.code];
        }
        throw error;
      }
      return null;
    };

    it('reads every row with no account, and is refused the filter and the column', async () => {
      await step();
      const made = await withAccount();
      const staff = t.app.get(Staff);
      const access = await readerAccess();
      const list = await staff.list(access);
      expect(list.staff.length).toBeGreaterThan(0);
      expect(list.staff.every((row) => row.account === null)).toBe(true);
      expect(await refusal(staff.list(access, { account: 'waiting' }))).toEqual([
        403,
        'account_access_only',
      ]);
      const before = await auditRows();
      const sent = { ids: [made.id], selection: 'matching' as const, search: '' };
      expect(
        await refusal(
          staff.export(
            access,
            { ...sent, columns: ['name'], filters: { account: 'waiting' } },
            'r1',
          ),
        ),
      ).toEqual([403, 'account_access_only']);
      expect(
        await refusal(
          staff.export(access, { ...sent, columns: ['name', 'lastSlip'], filters: {} }, 'r2'),
        ),
      ).toEqual([403, 'account_access_only']);
      expect(await auditRows()).toEqual(before);
    });
  });
});
