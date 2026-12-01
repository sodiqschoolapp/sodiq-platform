import type { NestExpressApplication } from '@nestjs/platform-express';
import { apiErrorSchema, PERMISSIONS, portalChildrenSchema } from '@sodiq/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { insertBranch } from '../../testing/branch-filter-sql.js';
import { createTestApp } from '../../testing/create-test-app.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ParentsKit } from '../../testing/parents-kit.js';
import { permissionRows } from '../../testing/permission-sample.controller.js';
import { signInKit } from '../../testing/sign-in-kit.js';
import { createTestDatabase, type TestDatabase } from '../../testing/test-database.js';

// Task 11.2 (decision 1 of pull request #294, Look first; permission review should-fix 1): the
// guard lets a parent session into a portal route only while the table gives the `parent`
// role `view` in `portal`. With that row taken out, the parent is refused. Names are invented.
describe('the portal guard', () => {
  let database: TestDatabase;
  let app: NestExpressApplication;

  beforeAll(async () => {
    database = await createTestDatabase();
    app = await createTestApp({
      database: database.app,
      clock: new FixedClock('2026-10-05T09:00:00+05:00'),
      permissionTable: { ...PERMISSIONS, portal: permissionRows({}) },
    });
  });

  afterAll(async () => {
    await app.close();
    await database.destroy();
  });

  it('refuses a parent when the table gives the parent no view of the portal', async () => {
    const branch = await insertBranch(database.migrator, 'North');
    const staff = await signInKit(app).fullSession('Bahodir', 'Qodirov');
    const parents = new ParentsKit(app, database.migrator, staff.account.id);
    const { relativeId } = await parents.student(branch);
    const parent = await parents.session(relativeId);
    const response = await request(app.getHttpServer())
      .get('/api/portal/children')
      .set('Cookie', parent.cookie);
    expect([response.status, apiErrorSchema.parse(response.body).error.code]).toEqual([
      403,
      'permission_denied',
    ]);
    // Its own account's routes still answer: only the portal row was taken out.
    const own = await request(app.getHttpServer())
      .get('/api/auth/session')
      .set('Cookie', parent.cookie);
    expect(own.status).toBe(200);
  });
});

// Task 11.34 (pull request #422): from the stored moment of the switch to family accounts, the
// guard lets a Parent session in only while its relative is the main contact (responsible
// relative) of an active child with portal access on, and the portal lists only those children.
describe('the portal guard after the switch to family accounts (task 11.34)', () => {
  const MOMENT = '2026-10-05T09:00:00+05:00';
  let database: TestDatabase;
  let app: NestExpressApplication;
  let parents: ParentsKit;
  let branch: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    app = await createTestApp({ database: database.app, clock: new FixedClock(MOMENT) });
    branch = await insertBranch(database.migrator, 'North');
    const staff = await signInKit(app).fullSession('Bahodir', 'Qodirov');
    parents = new ParentsKit(app, database.migrator, staff.account.id);
  });

  afterAll(async () => {
    await app.close();
    await database.destroy();
  });

  const children = (cookie: string) =>
    request(app.getHttpServer()).get('/api/portal/children').set('Cookie', cookie);

  const idsOf = async (cookie: string) => {
    const response = await children(cookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return portalChildrenSchema
      .parse(response.body)
      .children.map((one) => one.id)
      .sort();
  };

  it('leaves out a child the relative is not the main contact of; the main contact keeps it', async () => {
    // A second relative with portal access on, receives notices on, the child active: every
    // other value lets them in. They are the main contact of a child of their own too.
    const shared = await parents.student(branch);
    const second = await parents.relativeOf(branch, shared.studentId);
    const own = await parents.childOf(branch, second);
    const parent = await parents.session(second);
    const main = await parents.session(shared.relativeId);
    expect(await idsOf(parent.cookie)).toEqual([shared.studentId, own].sort());
    await parents.switched(new Date(MOMENT), async () => {
      expect(await idsOf(parent.cookie)).toEqual([own]);
      expect(await idsOf(main.cookie)).toEqual([shared.studentId]);
    });
  });

  it('refuses the session of a relative who is the main contact of no child (401)', async () => {
    const shared = await parents.student(branch);
    const second = await parents.relativeOf(branch, shared.studentId);
    const parent = await parents.session(second);
    expect(await idsOf(parent.cookie)).toEqual([shared.studentId]);
    await parents.switched(new Date(MOMENT), async () => {
      const refused = await children(parent.cookie);
      expect([refused.status, apiErrorSchema.parse(refused.body).error.code]).toEqual([
        401,
        'not_signed_in',
      ]);
    });
  });
});
