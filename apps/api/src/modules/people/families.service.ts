import { Injectable } from '@nestjs/common';
import {
  type FamiliesConfirm,
  type FamilyCounted,
  type FamilyRelative,
  type FamilyStudent,
  type SplitFamilies,
  type SplitFamily,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { RequestKeys } from '../../database/request-keys.js';
import { transactionMoment, Transactions, type Transaction } from '../../database/transactions.js';
import type { JsonValue } from '../../database/types.generated.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { notFound } from '../setup/setup-refusals.js';
import { familiesOf, mainsDiffer, type Family, type FamilyLinkRow } from './families.js';

const VIA = 'family_fix';

function branchOf(access: Access): string {
  if (access.branchId === null) {
    throw new Error('The families route works for the branch of the request.');
  }
  return access.branchId;
}

/** The current Super Admin assignment of the account, which counts in every branch. */
const superAdminOf = (access: Access): string | undefined =>
  access.assignments.find((assignment) => assignment.role === 'super_admin')?.id;

const sortedEqual = (a: readonly string[], b: readonly string[]): boolean => {
  const x = [...a].sort();
  const y = [...b].sort();
  return x.length === y.length && x.every((id, index) => id === y[index]);
};

/**
 * Brothers and sisters under one responsible relative (task 11.33;
 * `edge/close-relatives`, "Brothers and sisters have different responsible
 * relatives"). The Super Admin (any current Super Admin assignment, never
 * `access.role`) reads every family of the school and confirms them all at
 * once, in a transaction that holds every branch; the Academic Vice Principal
 * reads the families with a child of the branch of the request and confirms
 * one family of the branch at a time (plan of #421, decisions 3 and 4). Every
 * changed link writes `relative.link_edit` entries in its child's branch with
 * `details.via = 'family_fix'` (decision 8); the previous main contact stays
 * linked as a record (decision 6).
 */
@Injectable()
export class Families {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    private readonly requestKeys: RequestKeys,
  ) {}

  /** The branches of the transaction: every branch for the Super Admin, the request's otherwise. */
  private async branchesOf(access: Access): Promise<readonly string[]> {
    if (superAdminOf(access) === undefined) {
      return access.branchIds;
    }
    return this.transactions.run([], async (transaction) =>
      (await transaction.selectFrom('branches').select('id').orderBy('id').execute()).map(
        (row) => row.id,
      ),
    );
  }

  /** The families of the school whose children share relatives, numbered by `family_links` (0200): no id of another branch. */
  private async families(transaction: Transaction): Promise<Family[]> {
    const moment = await transactionMoment(transaction);
    const found = await sql<FamilyLinkRow>`
      select family_no, child_no, student_id, branch_id, branch_name, relative_id, main_contact, first_name,
        last_name, grade, class_name, relative_name, relative_created_at, own_password,
        first_chat_at
      from family_links(${moment})
    `.execute(transaction);
    return familiesOf(found.rows);
  }

  /**
   * The number of families whose main contacts differ, in the whole school (task 11.34: the
   * switch to family accounts waits for none). The transaction must hold every branch, as the
   * Super Admin's list does: `family_links` names relatives only for the branches it holds.
   */
  async splitCount(transaction: Transaction): Promise<number> {
    return (await this.families(transaction)).filter((family) => mainsDiffer(family.students))
      .length;
  }

  /** Every branch of the school, for a transaction of the Super Admin's school-wide work. */
  async everyBranch(): Promise<readonly string[]> {
    return this.transactions.run([], async (transaction) =>
      (await transaction.selectFrom('branches').select('id').orderBy('id').execute()).map(
        (row) => row.id,
      ),
    );
  }

  /** The family as the reader may see it: other branches counted for a reader without the Super Admin. */
  private answerOf(family: Family, branchId: string, superAdmin: boolean): SplitFamily {
    const seen = family.students.filter((child) => superAdmin || child.branchId === branchId);
    const others = family.students.filter((child) => !superAdmin && child.branchId !== branchId);
    const counts = new Map<string, number>();
    for (const child of others) {
      counts.set(child.branchName, (counts.get(child.branchName) ?? 0) + 1);
    }
    const elsewhere: FamilyCounted[] = [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([branchName, count]) => ({ branchName, count }));
    const students: FamilyStudent[] = seen
      .map((child) => ({
        // A child of the reader's branches has its id (`family_links` gives it there).
        id: child.id ?? '',
        firstName: child.firstName ?? '',
        lastName: child.lastName ?? '',
        grade: child.grade,
        className: child.className,
        branchName: child.branchName,
        mainRelativeId: child.mainRelativeId ?? '',
      }))
      .sort(
        (a, b) =>
          a.branchName.localeCompare(b.branchName) ||
          (a.grade ?? -1) - (b.grade ?? -1) ||
          (a.className ?? '').localeCompare(b.className ?? '') ||
          a.lastName.localeCompare(b.lastName) ||
          a.firstName.localeCompare(b.firstName) ||
          (a.id < b.id ? -1 : 1),
      );
    const linkedToSeen = new Set(seen.flatMap((child) => child.relativeIds));
    const relatives: FamilyRelative[] = family.relatives
      .filter((relative) => linkedToSeen.has(relative.id) && relative.fullName !== null)
      .map((relative) => ({
        id: relative.id,
        fullName: relative.fullName ?? '',
        // Counted over the children shown: another branch's are counted by branch only.
        responsibleFor: seen.filter((child) => child.mainRelativeId === relative.id).length,
        ownPassword: relative.ownPassword,
        common: relative.common,
      }))
      .sort(
        (a, b) =>
          Number(b.common) - Number(a.common) ||
          a.fullName.localeCompare(b.fullName) ||
          (a.id < b.id ? -1 : 1),
      );
    const acrossBranches = family.students.some((child) => child.branchId !== branchId);
    return {
      students,
      elsewhere,
      relatives,
      proposedRelativeId: family.proposedRelativeId,
      acrossBranches,
      canConfirm: family.proposedRelativeId !== null && (superAdmin || !acrossBranches),
    };
  }

  private async read(
    transaction: Transaction,
    branchId: string,
    superAdmin: boolean,
  ): Promise<SplitFamilies> {
    const split = (await this.families(transaction)).filter(
      (family) =>
        mainsDiffer(family.students) &&
        (superAdmin || family.students.some((child) => child.branchId === branchId)),
    );
    const answers = split.map((family) => this.answerOf(family, branchId, superAdmin));
    return {
      families: answers.filter((family) => family.proposedRelativeId !== null),
      apart: answers.filter((family) => family.proposedRelativeId === null),
      allAtOnce: superAdmin,
    };
  }

  async list(access: Access): Promise<SplitFamilies> {
    const branchId = branchOf(access);
    const superAdmin = superAdminOf(access) !== undefined;
    const branches = await this.branchesOf(access);
    return this.transactions.run(branches, (transaction) =>
      this.read(transaction, branchId, superAdmin),
    );
  }

  /**
   * One confirm (`edge/close-relatives`: "one confirm makes the chosen relative
   * the main contact of every child of each family, each changed link
   * audited"). Every check of scope runs before `RequestKeys.runOnce`: the
   * students of the body in a branch the reader may change (404), each chosen
   * relative linked to a child of its family (404), one family at a time and
   * none across branches for a reader without the Super Admin (403). Under the
   * locks the families are read again: any difference is 409
   * `families_changed`, and nothing of any family is changed.
   */
  async confirm(
    access: Access,
    request: FamiliesConfirm,
    key: string,
    requestId: string,
  ): Promise<SplitFamilies> {
    const branchId = branchOf(access);
    const superAdminId = superAdminOf(access);
    const superAdmin = superAdminId !== undefined;
    const branches = await this.branchesOf(access);
    return this.transactions.run(branches, async (transaction) => {
      const ids = [...new Set(request.families.flatMap((family) => family.studentIds))];
      const found = await transaction
        .selectFrom('students')
        .select(['id', 'branch_id'])
        .where('id', 'in', ids)
        .execute();
      const branchOfStudent = new Map(found.map((row) => [row.id, row.branch_id]));
      for (const id of ids) {
        const branch = branchOfStudent.get(id);
        if (branch === undefined || (!superAdmin && branch !== branchId)) {
          throw notFound();
        }
      }
      for (const choice of request.families) {
        const linked = await transaction
          .selectFrom('student_relatives')
          .select('id')
          .where('relative_id', '=', choice.relativeId)
          .where('student_id', 'in', choice.studentIds)
          .where('unlinked_at', 'is', null)
          .executeTakeFirst();
        if (linked === undefined) {
          throw notFound();
        }
      }
      if (!superAdmin && request.families.length > 1) {
        throw new ApiException('families_one_at_a_time', 403);
      }
      const before = await this.families(transaction);
      const familyOf = (all: readonly Family[], studentId: string): Family | undefined =>
        all.find((family) => family.students.some((child) => child.id === studentId));
      if (!superAdmin) {
        for (const choice of request.families) {
          const family = familyOf(before, choice.studentIds[0] ?? '');
          if (family?.students.some((child) => child.branchId !== branchId) === true) {
            throw new ApiException('family_across_branches', 403);
          }
        }
      }
      const once = await this.requestKeys.runOnce(
        transaction,
        {
          key,
          scope: 'people.families_confirm',
          accountId: access.accountId,
          input: JSON.parse(JSON.stringify(request)) as JsonValue,
        },
        async () => {
          // The students of the families as read and of the body, in the order of their id;
          // the families are read again after the wait.
          const lockIds = [
            ...new Set([
              ...ids,
              ...request.families.flatMap(
                (choice) =>
                  familyOf(before, choice.studentIds[0] ?? '')?.students.flatMap((child) =>
                    child.id === null ? [] : [child.id],
                  ) ?? [],
              ),
            ]),
          ].sort();
          await transaction
            .selectFrom('students')
            .select('id')
            .where('id', 'in', lockIds)
            .orderBy('id')
            .forUpdate()
            .execute();
          const now = await this.families(transaction);
          const plans = request.families.map((choice) => {
            const family = familyOf(now, choice.studentIds[0] ?? '');
            const children = family?.students ?? [];
            const same =
              family !== undefined &&
              children.every((child) => child.id !== null) &&
              sortedEqual(
                children.flatMap((child) => (child.id === null ? [] : [child.id])),
                choice.studentIds,
              ) &&
              mainsDiffer(children) &&
              children.every((child) => child.relativeIds.includes(choice.relativeId));
            if (!same) {
              throw new ApiException('families_changed', 409);
            }
            return { children, relativeId: choice.relativeId };
          });
          // A confirm beyond what the Academic Vice Principal may do (several families, a child of
          // another branch) is allowed by the Super Admin assignment alone: every entry names it
          // (`.claude/rules/api.md`; permission review of the code, finding 2).
          const beyond =
            request.families.length > 1 ||
            plans.some(({ children }) => children.some((child) => child.branchId !== branchId));
          const allowedBy =
            beyond && superAdminId !== undefined ? superAdminId : access.assignmentId;
          for (const { children, relativeId } of plans) {
            for (const child of children) {
              if (child.mainRelativeId === relativeId) {
                continue;
              }
              await this.moveMain(transaction, access, allowedBy, child, relativeId, requestId);
            }
          }
          return await this.read(transaction, branchId, superAdmin);
        },
      );
      return once.result;
    });
  }

  /**
   * The main mark of one locked child from its current main contact to the
   * chosen relative's live link; the old mark is cleared first
   * (`student_relatives_main_idx`), the deferred `student_main_contact` holds at
   * the commit. Two entries, as Change responsible writes (11.32).
   */
  private async moveMain(
    transaction: Transaction,
    access: Access,
    assignmentId: string,
    child: Family['students'][number],
    relativeId: string,
    requestId: string,
  ): Promise<void> {
    if (child.id === null) {
      throw new Error('A child of the confirm is of a branch of the transaction.');
    }
    const studentId = child.id;
    const links = await transaction
      .selectFrom('student_relatives')
      .select(['id', 'relative_id', 'main_contact'])
      .where('student_id', '=', studentId)
      .where('unlinked_at', 'is', null)
      .execute();
    const previous = links.find((link) => link.main_contact);
    const next = links.find((link) => link.relative_id === relativeId);
    if (previous === undefined || next === undefined) {
      throw new ApiException('families_changed', 409);
    }
    await transaction
      .updateTable('student_relatives')
      .set({ main_contact: false })
      .where('id', '=', previous.id)
      .execute();
    await transaction
      .updateTable('student_relatives')
      .set({ main_contact: true })
      .where('id', '=', next.id)
      .execute();
    const entry = (id: string, from: boolean) =>
      this.audit.record(transaction, {
        branchId: child.branchId,
        actorId: access.accountId,
        assignmentId,
        action: 'relative.link_edit',
        record: { type: 'relative', id },
        oldValue: { mainContact: from, studentId },
        newValue: { mainContact: !from, studentId },
        details: { via: VIA },
        requestId,
      });
    await entry(next.relative_id, false);
    await entry(previous.relative_id, true);
  }
}
