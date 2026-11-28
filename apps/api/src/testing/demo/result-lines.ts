import type { StudentResults } from '@sodiq/shared';
import type { Database } from '../../database/database.js';
import type { DemoSchool } from './school.js';

/**
 * Every quarter result of every student of the demo school, as
 * `branch | uid | subject | quarter | attendance classwork homework | outcome`, sorted (task
 * 11.24). Read through the student results route (`GET /api/results/students/:id`), which
 * calculates from the journal's rows with `packages/calc` on each read, never from prepared
 * totals (`.claude/rules/database.md`, the last rule), as the demo's Super Admin in the session
 * of the test.
 */
export async function studentResultLines(
  migrator: Database,
  school: DemoSchool,
): Promise<string[]> {
  const admin = school.superAdmin;
  const subjects = new Map(
    (await migrator.selectFrom('subjects').select(['id', 'name_en']).execute()).map((row) => [
      row.id,
      row.name_en,
    ]),
  );
  const branches = await migrator
    .selectFrom('branches')
    .select(['id', 'name'])
    .orderBy('name')
    .execute();
  const lines: string[] = [];
  for (const branch of branches) {
    const students = await migrator
      .selectFrom('students')
      .select(['id', 'uid'])
      .where('branch_id', '=', branch.id)
      .orderBy('uid')
      .execute();
    const caller = admin.caller.in(branch.id);
    await eachAtOnce(students, READS_AT_ONCE, async (student) => {
      const results = await caller.get<StudentResults>(`/api/results/students/${student.id}`);
      const numbers = new Map(results.quarters.map((one) => [one.id, one.number]));
      for (const subject of results.subjects) {
        for (const quarter of subject.quarters) {
          lines.push(
            [
              branch.name,
              student.uid ?? student.id,
              subjects.get(subject.subject.id) ?? subject.subject.id,
              `Q${String(numbers.get(quarter.quarterId) ?? '?')}`,
              `${String(quarter.attendance)} ${String(quarter.classwork)} ${String(quarter.homework)}`,
              JSON.stringify(quarter.outcome),
            ].join(' | '),
          );
        }
      }
    });
  }
  return lines.sort();
}

/**
 * Reads at once: the same route for every student, a few in flight, so the database works
 * while the application answers another. The lines are sorted at the end, so the order the
 * answers arrive in changes nothing (CI time, owner, 28 November 2026).
 */
export const READS_AT_ONCE = 6;

/**
 * `work` for every item, at most `limit` at a time. The first failure fails the whole, and no
 * item starts after it, so nothing is still asking the application when the test closes it.
 */
export async function eachAtOnce<T>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  let failed = false;
  const lane = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const item = items[next] as T; // `next` is below the length, so the item exists.
      next += 1;
      try {
        await work(item);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}
