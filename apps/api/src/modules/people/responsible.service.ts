import { Injectable } from '@nestjs/common';
import {
  type Relationship,
  type RelativeLinkInput,
  type ResponsibleChange,
  type ResponsibleCounted,
  type ResponsiblePreview,
  type ResponsibleSibling,
  type StudentRelatives,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { transactionMoment, Transactions, type Transaction } from '../../database/transactions.js';
import type { JsonValue } from '../../database/types.generated.js';
import { ApiException } from '../../http/api-exception.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { notFound } from '../setup/setup-refusals.js';
import {
  linkValueOf,
  refusingRelativeRaces,
  RelativeWrites,
  type LinkRow,
} from './relative-writes.js';
import { Relatives } from './relatives.service.js';

const VIA = 'change_responsible';

function branchOf(access: Access): string {
  if (access.branchId === null) {
    throw new Error('A relative route works for the branch of the request.');
  }
  return access.branchId;
}

/** The current Super Admin assignment of the account, which counts in every branch. */
const superAdminOf = (access: Access): string | undefined =>
  access.assignments.find((assignment) => assignment.role === 'super_admin')?.id;

/** A brother or sister as `relative_family` of 0197 answers it. */
interface FamilyRow {
  student_id: string | null;
  branch_id: string;
  branch_name: string;
  main_relative_id: string | null;
  linked_relative_ids: string[];
}

/** A student the reader may change, as the preview names it. */
interface NamedStudent {
  id: string;
  first_name: string;
  last_name: string;
  branch_name: string;
  grade: number | null;
  class_name: string | null;
}

/** The new main contact of a student. */
type Target =
  { kind: 'relative'; relativeId: string } | { kind: 'input'; input: RelativeLinkInput };

/**
 * "Change responsible" (task 11.32; `04`, Close relatives, Change
 * responsible; `edge/close-relatives`, brothers and sisters and the
 * responsible relative changes). The routes run under `students` `edit`, as
 * link and unlink. Brothers and sisters are the active students who share a
 * live linked relative with the student (`relative_family` of 0197). "For them
 * too" reaches those of the branch of the request; the Super Admin's
 * transaction holds every branch, so for the Super Admin it reaches every
 * branch (decision 1, Look first); the others are counted with their branch.
 * Every changed link writes its own entry in its student's branch with
 * `details.via = 'change_responsible'` (decision 11).
 */
@Injectable()
export class ResponsibleChanges {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    private readonly writes: RelativeWrites,
    private readonly relatives: Relatives,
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

  /** The student of the branch of the request, checked before any lock (404 otherwise). */
  private async studentOfBranch(
    transaction: Transaction,
    branchId: string,
    studentId: string,
  ): Promise<void> {
    const found = await transaction
      .selectFrom('students')
      .select('id')
      .where('id', '=', studentId)
      .where('branch_id', '=', branchId)
      .executeTakeFirst();
    if (found === undefined) {
      throw notFound();
    }
  }

  /** The current main contact; a student with no relative has none to change (review correction 2). */
  private previousOf(links: readonly LinkRow[]): LinkRow {
    const previous = links.find((link) => link.main_contact);
    if (previous === undefined) {
      throw new ApiException('responsible_none', 409);
    }
    return previous;
  }

  private async family(transaction: Transaction, studentId: string): Promise<FamilyRow[]> {
    const moment = await transactionMoment(transaction);
    const found = await sql<FamilyRow>`
      select student_id, branch_id, branch_name, main_relative_id, linked_relative_ids
      from relative_family(${studentId}::uuid, ${moment})
    `.execute(transaction);
    return found.rows;
  }

  private async named(transaction: Transaction, ids: readonly string[]): Promise<NamedStudent[]> {
    if (ids.length === 0) {
      return [];
    }
    const moment = await transactionMoment(transaction);
    const found = await sql<NamedStudent>`
      select s.id, s.first_name, s.last_name, br.name as branch_name, c.grade, c.class_name
      from students s
      join branches br on br.id = s.branch_id
      left join lateral (
        select cl.grade, cl.name as class_name
        from class_memberships m
        join classes cl on cl.id = m.class_id
        where m.student_id = s.id
          and m.valid_from < m.valid_until
          and m.valid_from <= (${moment}::timestamptz at time zone br.time_zone)::date
          and m.valid_until > (${moment}::timestamptz at time zone br.time_zone)::date
        order by m.valid_from desc
        limit 1
      ) c on true
      where s.id = any (${ids}::uuid[])
      order by s.last_name, s.first_name, s.id
    `.execute(transaction);
    return found.rows;
  }

  /** The siblings of whom `previousId` is the main contact: those the reader may change, and the others. */
  private siblingsOf(family: readonly FamilyRow[], previousId: string) {
    const ofPrevious = family.filter((row) => row.main_relative_id === previousId);
    return {
      changeable: ofPrevious.flatMap((row) => (row.student_id === null ? [] : [row.student_id])),
      elsewhere: ofPrevious.filter((row) => row.student_id === null),
    };
  }

  /**
   * The preview: the brothers and sisters "for them too" would move, and the
   * warning of those whose main contact would differ from the new one (`04`:
   * "a warning naming the others; it is not refused"). Also read before every
   * other save that moves the main contact (review correction 3).
   */
  async preview(
    access: Access,
    studentId: string,
    relativeId: string | null,
  ): Promise<ResponsiblePreview> {
    const branchId = branchOf(access);
    const branches = await this.branchesOf(access);
    return this.transactions.run(branches, async (transaction) => {
      await this.studentOfBranch(transaction, branchId, studentId);
      const links = await this.writes.linksOf(transaction, studentId);
      const previous = this.previousOf(links);
      if (relativeId === previous.relative_id) {
        throw new ApiException('responsible_same', 409);
      }
      if (
        relativeId !== null &&
        !links.some((link) => link.relative_id === relativeId) &&
        (await this.writes.forLink(transaction, relativeId)) === undefined
      ) {
        throw notFound();
      }
      const previousRow = (
        await transaction
          .selectFrom('relatives')
          .select('full_name')
          .where('id', '=', previous.relative_id)
          .executeTakeFirstOrThrow()
      ).full_name;
      const family = await this.family(transaction, studentId);
      const { changeable } = this.siblingsOf(family, previous.relative_id);
      const visible = family.flatMap((row) => (row.student_id === null ? [] : [row.student_id]));
      const names = new Map(
        (await this.named(transaction, visible)).map((row) => [row.id, row] as const),
      );
      const counted = (rows: readonly FamilyRow[]): ResponsibleCounted[] => {
        const byBranch = new Map<string, ResponsibleCounted>();
        for (const row of rows) {
          const one = byBranch.get(row.branch_id) ?? { branchName: row.branch_name, count: 0 };
          one.count += 1;
          byBranch.set(row.branch_id, one);
        }
        return [...byBranch.values()];
      };
      const student = (id: string): Omit<ResponsibleSibling, 'linksAnew'> => {
        const row = names.get(id);
        if (row === undefined) {
          throw new Error('A visible brother or sister has no name.');
        }
        return {
          id,
          firstName: row.first_name,
          lastName: row.last_name,
          class:
            row.grade === null || row.class_name === null
              ? null
              : { grade: Number(row.grade), name: row.class_name },
          branchName: row.branch_name,
        };
      };
      const byId = new Map(
        family.flatMap((row) => (row.student_id === null ? [] : [[row.student_id, row] as const])),
      );
      const siblings = changeable.map((id) => ({
        ...student(id),
        linksAnew:
          relativeId === null || !(byId.get(id)?.linked_relative_ids ?? []).includes(relativeId),
      }));
      const splitRows = family.filter(
        (row) => row.main_relative_id !== null && row.main_relative_id !== relativeId,
      );
      const moves = (row: FamilyRow): boolean =>
        row.student_id !== null && row.main_relative_id === previous.relative_id;
      const splitElsewhere = [false, true].flatMap((moving) =>
        counted(splitRows.filter((row) => row.student_id === null && moves(row) === moving)).map(
          (one) => ({ ...one, moves: moving }),
        ),
      );
      return {
        previous: { relativeId: previous.relative_id, fullName: previousRow },
        siblings,
        siblingsElsewhere: counted(this.siblingsOf(family, previous.relative_id).elsewhere),
        split: splitRows.flatMap((row) =>
          row.student_id === null ? [] : [{ ...student(row.student_id), moves: moves(row) }],
        ),
        splitElsewhere,
      };
    });
  }

  /** "Change responsible" (`04`). */
  async change(
    access: Access,
    studentId: string,
    input: ResponsibleChange,
    requestId: string,
  ): Promise<StudentRelatives> {
    const branchId = branchOf(access);
    const branches = await this.branchesOf(access);
    return this.writes.refusingHeldPhone(access, () =>
      refusingRelativeRaces(() =>
        this.transactions.run(branches, async (transaction) => {
          await this.studentOfBranch(transaction, branchId, studentId);
          // The brothers and sisters are read before the locks to know which
          // students to lock, in the order of their id with the student; read
          // again under the locks and compared with what the preview showed.
          const before = await this.family(transaction, studentId);
          const lockedIds = [
            ...new Set([
              studentId,
              ...before.flatMap((row) => (row.student_id === null ? [] : [row.student_id])),
            ]),
          ].sort();
          for (const id of lockedIds) {
            await transaction
              .selectFrom('students')
              .select('id')
              .where('id', '=', id)
              .forUpdate()
              .execute();
          }
          const links = await this.writes.linksOf(transaction, studentId);
          const previous = this.previousOf(links);
          const to = input.to;
          let target: Target;
          let relationship: Relationship;
          if (to.kind === 'linked') {
            const link = links.find((one) => one.relative_id === to.relativeId);
            if (link === undefined) {
              throw notFound();
            }
            target = { kind: 'relative', relativeId: to.relativeId };
            relationship = link.relationship as Relationship;
          } else {
            relationship = to.relationship;
            const switches = {
              relationship: to.relationship,
              mainContact: true,
              portalAccess: true,
              receivesNotices: true,
            };
            if (to.kind === 'existing') {
              if ((await this.writes.forLink(transaction, to.relativeId)) === undefined) {
                throw notFound();
              }
              target = {
                kind: 'input',
                input: {
                  kind: 'existing',
                  relativeId: to.relativeId,
                  phone: to.phone,
                  ...switches,
                },
              };
            } else if (to.kind === 'new') {
              target = {
                kind: 'input',
                input: { kind: 'new', relative: to.relative, ...switches },
              };
            } else {
              target = {
                kind: 'input',
                input: {
                  kind: 'new_owner',
                  relative: to.relative,
                  previousId: to.previousId,
                  previousPhone: to.previousPhone,
                  ...switches,
                },
              };
            }
          }
          const targetId =
            target.kind === 'relative'
              ? target.relativeId
              : target.input.kind === 'existing'
                ? target.input.relativeId
                : null;
          if (targetId === previous.relative_id) {
            throw new ApiException('responsible_same', 409);
          }
          const family = await this.family(transaction, studentId);
          const { changeable } = this.siblingsOf(family, previous.relative_id);
          if (input.forSiblings) {
            const seen = [...new Set(input.seen)].sort();
            const now = [...changeable].sort();
            if (seen.length !== now.length || seen.some((id, index) => id !== now[index])) {
              throw new ApiException('relatives_changed', 409);
            }
          }
          const newId = await this.moveMain(
            transaction,
            access,
            branchId,
            studentId,
            target,
            input.previous,
            requestId,
          );
          if (input.forSiblings) {
            const branchOfStudent = new Map(
              family.flatMap((row) =>
                row.student_id === null ? [] : [[row.student_id, row.branch_id] as const],
              ),
            );
            for (const id of [...changeable].sort()) {
              const siblingBranch = branchOfStudent.get(id);
              if (siblingBranch === undefined) {
                throw new Error('A brother or sister has no branch.');
              }
              const siblingLinks = await this.writes.linksOf(transaction, id);
              const linked = siblingLinks.some((link) => link.relative_id === newId);
              // A brother or sister of another branch is reached only through the
              // Super Admin assignment: its entries name it (`.claude/rules/api.md`,
              // the part one role allows; permission review of the code, finding 1).
              const superAdmin = superAdminOf(access);
              const allowedBy =
                siblingBranch === branchId || superAdmin === undefined
                  ? access
                  : { ...access, assignmentId: superAdmin };
              await this.moveMain(
                transaction,
                allowedBy,
                siblingBranch,
                id,
                linked
                  ? { kind: 'relative', relativeId: newId }
                  : {
                      kind: 'input',
                      input: {
                        kind: 'existing',
                        relativeId: newId,
                        phone: (await this.writes.forLink(transaction, newId))?.phone ?? null,
                        relationship,
                        mainContact: true,
                        portalAccess: true,
                        receivesNotices: true,
                      },
                    },
                input.previous,
                requestId,
              );
            }
          }
          return this.relatives.readStudentRelatives(transaction, access, studentId);
        }),
      ),
    );
  }

  /**
   * Makes the target the main contact of one locked student and keeps or
   * unlinks the previous one. The old mark is cleared before the new one is
   * set (`student_relatives_main_idx`); the deferred `student_main_contact`
   * holds at the commit. Answers the id of the new main contact.
   */
  private async moveMain(
    transaction: Transaction,
    access: Access,
    branchId: string,
    studentId: string,
    target: Target,
    previousChoice: 'keep' | 'unlink',
    requestId: string,
  ): Promise<string> {
    const links = await this.writes.linksOf(transaction, studentId);
    const previous = this.previousOf(links);
    const entry = (
      action: 'relative.link_edit' | 'relative.unlink' | 'relative.archive',
      relativeId: string,
      values: { oldValue?: JsonValue; newValue?: JsonValue },
      school = false,
    ) =>
      this.audit.record(transaction, {
        branchId: school ? null : branchId,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action,
        record: { type: 'relative', id: relativeId },
        ...values,
        details: school ? { branchId, via: VIA } : { via: VIA },
        requestId,
      });
    let newId: string;
    if (target.kind === 'relative') {
      const link = links.find((one) => one.relative_id === target.relativeId);
      if (link === undefined) {
        throw notFound();
      }
      await transaction
        .updateTable('student_relatives')
        .set({ main_contact: false })
        .where('id', '=', previous.id)
        .execute();
      await transaction
        .updateTable('student_relatives')
        .set({ main_contact: true })
        .where('id', '=', link.id)
        .execute();
      await entry('relative.link_edit', link.relative_id, {
        oldValue: { mainContact: false, studentId },
        newValue: { mainContact: true, studentId },
      });
      newId = link.relative_id;
    } else {
      // `link` clears the old mark first and writes its `relative.link` entry.
      newId = await this.writes.link(
        transaction,
        access,
        studentId,
        target.input,
        'to',
        requestId,
        branchId,
        VIA,
      );
    }
    if (previousChoice === 'keep') {
      await entry('relative.link_edit', previous.relative_id, {
        oldValue: { mainContact: true, studentId },
        newValue: { mainContact: false, studentId },
      });
      return newId;
    }
    // The relative's row, then its live links in every branch (the order of
    // `relatives_follow_links`), as the unlink route.
    await this.writes.lockRelative(transaction, branchId, previous.relative_id);
    const archives = (await this.writes.liveLinks(transaction, previous.relative_id)) === 1;
    await transaction
      .updateTable('student_relatives')
      .set({ main_contact: false, unlinked_at: await transactionMoment(transaction) })
      .where('id', '=', previous.id)
      .execute();
    await entry('relative.unlink', previous.relative_id, {
      oldValue: linkValueOf(studentId, previous),
      newValue: { studentId, newMainContactId: newId },
    });
    if (archives) {
      await entry('relative.archive', previous.relative_id, {}, true);
    }
    return newId;
  }
}
