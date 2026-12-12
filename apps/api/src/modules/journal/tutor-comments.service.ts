import { commentShown } from './comments-only.js';
import { Inject, Injectable } from '@nestjs/common';
import {
  PERMISSIONS,
  classDisplayName,
  isOwnClassRole,
  schoolDateOf,
  tutorCommentSchema,
  tutorCommentsSchema,
  type TutorComment,
  type TutorCommentResolve,
  type TutorComments,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { tutorClassesAt } from '../access/class-scope.js';
import type { CurrentAssignment } from '../access/current-assignments.js';
import { permitting } from '../access/permission-check.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import {
  COMMENT_LINE_JOINS,
  COMMENT_LINE_SELECT,
  commentLines,
  type CommentLineRow,
} from '../people/student-comments.service.js';
import { notFound, refusingConstraints } from '../setup/setup-refusals.js';

/**
 * Comments for the tutor (task 11.59; `07`, Entering data, Comments; `08`, the Tutor row; owner,
 * 10 December 2026). A teacher's comment "for the tutor" is open until the Tutor or Class teacher
 * of the class the student is in today (an acting one while set) resolves it with a note. The
 * area `tutor_comments`: the open ones of the reader's own classes, and their resolution, by an
 * own-class assignment only (the Super Admin has the area by the table's rule and resolves none:
 * the readers of the Student comments page read them there). A resolution is not data on a lesson:
 * no edit period, lock or closed quarter is checked. Every resolution is audited in its transaction.
 */

interface TutorLineRow extends CommentLineRow {
  student_id: string;
  first_name: string;
  last_name: string;
  class_id: string;
  class_grade: number;
  class_name_now: string;
}

const lower = (id: string): string => id.toLowerCase();

function branchOf(access: Access): string {
  if (access.branchId === null) {
    throw new Error('A tutor comments route works for the branch of the request.');
  }
  return access.branchId;
}

/** The own-class assignments (Tutor, Class teacher) of the reader that the area allows. */
const ownClassAssignments = (access: Access, action: 'view' | 'edit'): CurrentAssignment[] =>
  permitting(
    { area: 'tutor_comments', action, branch: 'request' },
    access.assignments,
    access.branchId,
    PERMISSIONS,
  ).filter((one) => isOwnClassRole(one.role));

/** Today in the branch's time zone, from the transaction's moment. */
async function todayOf(transaction: Transaction, branchId: string): Promise<string> {
  const branch = await transaction
    .selectFrom('branches')
    .select('time_zone')
    .where('id', '=', branchId)
    .executeTakeFirstOrThrow();
  return schoolDateOf(await transactionMoment(transaction), branch.time_zone);
}

@Injectable()
export class TutorCommentsService {
  constructor(
    @Inject(Transactions) private readonly transactions: Transactions,
    @Inject(Audit) private readonly audit: Audit,
  ) {}

  /** The open comments for the tutor on the students of the reader's own classes, oldest first. */
  open(access: Access): Promise<TutorComments> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const own = [
        ...new Set(ownClassAssignments(access, 'view').flatMap((one) => one.classIds.map(lower))),
      ];
      if (own.length === 0) return tutorCommentsSchema.parse({ comments: [] });
      const today = await todayOf(transaction, branchId);
      const rows = await this.lines(transaction, branchId, today, { classIds: own });
      return tutorCommentsSchema.parse({ comments: await answer(transaction, rows) });
    });
  }

  /**
   * A comment for the tutor resolved: 404 for an unknown or another branch's comment, then 403
   * unless an own-class assignment of the reader holds the student's class today (its Tutor row
   * read again in this transaction), then 409 when the comment changed since the version read or
   * is resolved already.
   */
  resolve(
    access: Access,
    commentId: string,
    input: TutorCommentResolve,
    requestId: string,
  ): Promise<TutorComment> {
    const branchId = branchOf(access);
    return refusingConstraints(
      () =>
        this.transactions.run(access.branchIds, async (transaction) => {
          // The comment first, `for share`: a change of it by its writer waits for the
          // resolution, or the resolution for the change, and then reads the new version.
          const comment = await transaction
            .selectFrom('journal_comments')
            .select(['id', 'student_id', 'body', 'visibility', 'version'])
            .where('id', '=', commentId)
            // The Super Admin's transaction may see every branch (task 3.3c).
            .where('branch_id', '=', branchId)
            .forShare()
            .executeTakeFirst();
          if (comment === undefined) throw notFound();
          const today = await todayOf(transaction, branchId);
          const membership = await transaction
            .selectFrom('class_memberships')
            .select('class_id')
            .where('student_id', '=', comment.student_id)
            .whereRef('valid_from', '<', 'valid_until')
            .where('valid_from', '<=', today)
            .where('valid_until', '>', today)
            .forShare()
            .executeTakeFirst();
          const assignments = ownClassAssignments(access, 'edit');
          const tutorRows = await tutorClassesAt(
            transaction,
            assignments.map((one) => one.id),
          );
          const resolver =
            membership === undefined
              ? undefined
              : assignments.find((one) =>
                  (tutorRows.get(one.id) ?? []).includes(lower(membership.class_id)),
                );
          if (resolver === undefined) throw new ApiException('tutor_comment_scope', 403);
          if (
            comment.visibility !== 'tutor' ||
            comment.body === null ||
            comment.version !== input.version
          ) {
            throw new ApiException('tutor_comment_changed', 409);
          }
          const done = await transaction
            .selectFrom('journal_comment_resolutions')
            .select('id')
            .where('comment_id', '=', comment.id)
            .where('comment_version', '=', comment.version)
            .executeTakeFirst();
          if (done !== undefined) throw new ApiException('tutor_comment_resolved', 409);
          const row = await transaction
            .insertInto('journal_comment_resolutions')
            .values({
              branch_id: branchId,
              comment_id: comment.id,
              comment_version: comment.version,
              note: input.note,
              resolved_by: access.accountId,
              // Written by the trigger from `app.now`.
              resolved_at: new Date(0),
            })
            .returning(['id', 'resolved_at'])
            .executeTakeFirstOrThrow();
          await this.audit.record(transaction, {
            branchId,
            actorId: access.accountId,
            personId: comment.student_id,
            assignmentId: resolver.id,
            action: 'journal.comment_resolve',
            record: { type: 'journal_comment', id: comment.id },
            newValue: { note: input.note, version: comment.version },
            details: { studentId: comment.student_id, resolutionId: row.id },
            requestId,
          });
          const [line] = await this.lines(transaction, branchId, today, {
            commentId: comment.id,
            resolved: true,
          });
          if (line === undefined) throw new Error('The comment just resolved is read back.');
          return (await answer(transaction, [line]))[0] ?? notFoundOf();
        }),
      // Two resolutions at one moment both find none and meet on the key: the second is
      // resolved already. The comment's own check of the trigger cannot be met here: the comment
      // is held `for share` from before the checks above.
      { journal_comment_resolutions_key: 'tutor_comment_resolved' },
    );
  }

  /**
   * The comments for the tutor with a body, of the students in the classes named today (or the
   * one comment named, with its class today), open only unless `resolved`, oldest first.
   */
  private async lines(
    transaction: Transaction,
    branchId: string,
    today: string,
    which: { classIds: readonly string[] } | { commentId: string; resolved: true },
  ): Promise<TutorLineRow[]> {
    const narrow =
      'classIds' in which
        ? sql`and cm.class_id = any(${[...which.classIds]}::uuid[])
            and not exists (
              select 1 from journal_comment_resolutions r
              where r.comment_id = m.id and r.comment_version = m.version
            )
            and ${commentShown('m')}`
        : sql`and m.id = ${which.commentId}::uuid`;
    const rows = await sql<TutorLineRow>`
      select ${COMMENT_LINE_SELECT},
        st.id as student_id, st.first_name, st.last_name,
        cm.class_id, nc.grade as class_grade, nc.name as class_name_now
      from journal_comments m
      ${COMMENT_LINE_JOINS}
      join students st on st.id = m.student_id
      join class_memberships cm on cm.student_id = m.student_id
        and cm.valid_from < cm.valid_until
        and cm.valid_from <= ${today}::date and cm.valid_until > ${today}::date
      join classes nc on nc.id = cm.class_id
      where m.branch_id = ${branchId}::uuid
        and m.visibility = 'tutor'
        and m.body is not null
        ${narrow}
      order by m.changed_at, m.id
    `.execute(transaction);
    return rows.rows;
  }
}

function notFoundOf(): never {
  throw new Error('A comment line is read back.');
}

async function answer(
  transaction: Transaction,
  rows: readonly TutorLineRow[],
): Promise<TutorComment[]> {
  const lines = await commentLines(transaction, rows);
  return rows.map((row, index) => {
    const line = lines[index];
    if (line === undefined) throw new Error('Each row has its line.');
    return tutorCommentSchema.parse({
      ...line,
      version: row.version,
      student: { id: row.student_id, firstName: row.first_name, lastName: row.last_name },
      class: { id: row.class_id, name: classDisplayName(row.class_grade, row.class_name_now) },
    });
  });
}
