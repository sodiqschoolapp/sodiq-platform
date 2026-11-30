import { printedParentSlipsSchema } from '@sodiq/shared';
import type { Database } from '../../database/database.js';
import { hashPassword } from '../../modules/auth/password-hash.js';
import type { DemoSchool } from './school.js';

/**
 * The Parent accounts of the demo school (task 11.1, decision 17 of pull request #292): the
 * Academic Vice Principal of each branch prints the slips of every class but the first, through
 * the real route, and each of those parents then holds the demo password as if they had signed
 * in and chosen it. The parents of the first class of each branch keep no account, so that its
 * slips can be printed by hand. The names are the demo's own, invented.
 */
export async function seedParents(input: {
  migrator: Database;
  school: DemoSchool;
  password: string;
  /** The seed's clock: the moment the parents chose the password. */
  now: Date;
  say: (line: string) => void;
}): Promise<void> {
  const { migrator, school, password, now, say } = input;
  const hash = await hashPassword(password);
  for (const branch of school.branches) {
    let accounts = 0;
    for (const [index, schoolClass] of branch.classes.entries()) {
      if (index === 0) {
        say(
          `${branch.name}: the parents of ${String(schoolClass.grade)} ${schoolClass.name} keep no account (their slips are printed by hand)`,
        );
        continue;
      }
      const printed = printedParentSlipsSchema.parse(
        await branch.vice.caller
          .in(branch.id)
          .post(`/api/people/classes/${schoolClass.id}/parent-slips`, {
            language: 'uz',
            printAgain: [],
          }),
      );
      const logins = printed.slips.map((slip) => slip.login);
      if (logins.length === 0) continue;
      await migrator
        .updateTable('accounts')
        .set({
          password_hash: hash,
          must_change_password: false,
          password_expires_at: null,
          password_changed_at: now,
        })
        .where('login', 'in', logins)
        .execute();
      accounts += logins.length;
    }
    say(`${branch.name}: ${String(accounts)} Parent accounts with the demo password`);
  }
  await seedSplitFamily({ migrator, school, now, say });
}

/**
 * Task 11.33: one family of brothers and sisters with different responsible relatives, so that
 * the page of families can be tried on the demo school (build plan 11.33, Done when): the parent
 * of a child of the second class of the first branch, who chose a password, and the parent of a
 * child of its first class, who has none, each linked to the other child as a record. The page
 * proposes the parent who signed in. The names are the demo's own, invented.
 */
async function seedSplitFamily(input: {
  migrator: Database;
  school: DemoSchool;
  now: Date;
  say: (line: string) => void;
}): Promise<void> {
  const { migrator, school, now, say } = input;
  const branch = school.branches[0];
  const signedIn = branch?.classes[1]?.students[0];
  const notSignedIn = branch?.classes[0]?.students[0];
  if (branch === undefined || signedIn === undefined || notSignedIn === undefined) return;
  await migrator.transaction().execute(async (transaction) => {
    const mainOf = async (studentId: string) =>
      (
        await transaction
          .selectFrom('student_relatives')
          .select('relative_id')
          .where('student_id', '=', studentId)
          .where('main_contact', '=', true)
          .where('unlinked_at', 'is', null)
          .executeTakeFirstOrThrow()
      ).relative_id;
    const first = await mainOf(signedIn.id);
    const second = await mainOf(notSignedIn.id);
    await transaction
      .insertInto('student_relatives')
      .values([
        {
          student_id: notSignedIn.id,
          branch_id: branch.id,
          relative_id: first,
          relationship: 'guardian',
          main_contact: false,
          linked_at: now,
        },
        {
          student_id: signedIn.id,
          branch_id: branch.id,
          relative_id: second,
          relationship: 'guardian',
          main_contact: false,
          linked_at: now,
        },
      ])
      .execute();
  });
  say(`${branch.name}: one family of brothers and sisters with two responsible relatives`);
}
