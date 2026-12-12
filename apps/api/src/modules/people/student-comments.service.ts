import { commentShown } from '../journal/comments-only.js';
import { Injectable } from '@nestjs/common';
import {
  PERMISSIONS,
  classDisplayName,
  isOwnClassRole,
  schoolDateOf,
  studentCommentsClassSchema,
  studentCommentsSchema,
  studentNoteSchema,
  type Role,
  type StudentComments,
  type StudentCommentsClass,
  type StudentJournalComment,
  type StudentNote,
  type StudentNoteEdit,
  type StudentNoteRecord,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { Audit } from '../audit/audit.service.js';
import { NO_PLACES, studentPlaces, studentReaderOf } from '../access/class-scope.js';
import type { CurrentAssignment } from '../access/current-assignments.js';
import { permitting } from '../access/permission-check.js';
import type { Access } from '../access/permission.guard.js';
import { classesOf } from '../journal/class-attendance.service.js';
import { namedAccounts } from '../journal/cell-lines.query.js';
import { resolutionsOf, visibilityOf } from '../journal/comments.query.js';
import { notFound } from '../setup/setup-refusals.js';

/**
 * The comments on a student and the notes not tied to a lesson (task 11.53; `04`, Comments tab
 * and the Student comments page, Notes on a student; approved by the owner in chat on 6 December
 * 2026). The area `student_comments`: read by the Super Admin, the Principal, the Academic Vice
 * Principal and the Head Tutor for every student of the branch and by the Tutor (and the Class
 * teacher) for the students of own class; the first four write notes. Only the author edits a
 * note; the author, the Academic Vice Principal and the Super Admin archive and restore it.
 * Every read and write keeps to the branch of the request, also in the Super Admin's
 * transaction. A read writes no audit entry; every write writes one in its transaction.
 */

/** The roles that read every student of the branch (`04`). */
const WHOLE_READERS: readonly Role[] = [
  'super_admin',
  'principal',
  'academic_vice_principal',
  'head_tutor',
];

/** The roles that archive and restore any note of the branch, not only their own (`04`). */
const ARCHIVERS: readonly Role[] = ['super_admin', 'academic_vice_principal'];

function branchOf(access: Access): string {
  if (access.branchId === null) {
    throw new Error('A student comments route works for the branch of the request.');
  }
  return access.branchId;
}

const lower = (id: string): string => id.toLowerCase();

const allowing = (access: Access, action: 'create' | 'edit' | 'archive'): CurrentAssignment[] =>
  permitting(
    { area: 'student_comments', action, branch: 'request' },
    access.assignments,
    access.branchId,
    PERMISSIONS,
  );

interface NoteRow {
  id: string;
  student_id: string;
  body: string;
  visibility: string;
  version: number;
  written_by: string;
  written_at: Date;
  changed_at: Date;
  edited_at: Date | null;
  archived_at: Date | null;
}

const NOTE_COLUMNS = [
  'id',
  'student_id',
  'body',
  'visibility',
  'version',
  'written_by',
  'written_at',
  'changed_at',
  'edited_at',
  'archived_at',
] as const;

/** What the reader may do with a note: the assignment that allows it, or none. */
function editorOf(access: Access, note: NoteRow): CurrentAssignment | undefined {
  return note.written_by === access.accountId ? allowing(access, 'edit')[0] : undefined;
}

function archiverOf(access: Access, note: NoteRow): CurrentAssignment | undefined {
  const archivers = allowing(access, 'archive');
  // The author with any assignment that archives; another's note only through the Academic Vice
  // Principal's or the Super Admin's (the audit entry names that one).
  return note.written_by === access.accountId
    ? archivers[0]
    : archivers.find((one) => ARCHIVERS.includes(one.role));
}

@Injectable()
export class StudentCommentsService {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
  ) {}

  /** The Comments tab: 404 for an unknown or another branch's student, then 403 outside the scope. */
  comments(access: Access, studentId: string): Promise<StudentComments> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      await this.readableStudent(transaction, access, branchId, studentId);
      const noteRows = await transaction
        .selectFrom('student_notes')
        .select(NOTE_COLUMNS)
        .where('branch_id', '=', branchId)
        .where('student_id', '=', studentId)
        .orderBy('written_at', 'desc')
        .orderBy('id', 'desc')
        .execute();
      // An archived note only to those who may restore it (`04`).
      const shown = noteRows.filter(
        (row) => row.archived_at === null || archiverOf(access, row) !== undefined,
      );
      return studentCommentsSchema.parse({
        studentId,
        canWrite: allowing(access, 'create').length > 0,
        notes: await this.notesAnswer(transaction, access, shown),
        journal: await journalComments(transaction, branchId, studentId),
      });
    });
  }

  /** The Student comments page: the reader's classes and one class's students with their counts. */
  classStudents(access: Access, classId: string | undefined): Promise<StudentCommentsClass> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const branch = await transaction
        .selectFrom('branches')
        .select('time_zone')
        .where('id', '=', branchId)
        .executeTakeFirstOrThrow();
      const today = schoolDateOf(await transactionMoment(transaction), branch.time_zone);
      const whole = access.permitting.some((one) => WHOLE_READERS.includes(one.role));
      const own = new Set(
        access.permitting
          .filter((one) => isOwnClassRole(one.role))
          .flatMap((one) => one.classIds.map(lower)),
      );
      const classes = (await classesOf(transaction, whole, own, today, branchId)).map((one) => ({
        id: one.id,
        name: one.name,
      }));
      let chosen: string | null = classes[0]?.id ?? null;
      if (classId !== undefined) {
        const found = await transaction
          .selectFrom('classes')
          .select('id')
          .where('id', '=', classId)
          .where('branch_id', '=', branchId)
          .executeTakeFirst();
        if (found === undefined) throw notFound();
        if (!whole && !own.has(lower(found.id))) {
          throw new ApiException('student_comments_scope', 403);
        }
        chosen = found.id;
      }
      const canWrite = allowing(access, 'create').length > 0;
      if (chosen === null) {
        return studentCommentsClassSchema.parse({ classes, classId: null, students: [], canWrite });
      }
      const students = await transaction
        .selectFrom('class_memberships')
        .innerJoin('students', 'students.id', 'class_memberships.student_id')
        .select(['students.id', 'students.uid', 'students.first_name', 'students.last_name'])
        .where('class_memberships.class_id', '=', chosen)
        .whereRef('class_memberships.valid_from', '<', 'class_memberships.valid_until')
        .where('class_memberships.valid_from', '<=', today)
        .where('class_memberships.valid_until', '>', today)
        .where('students.branch_id', '=', branchId)
        .execute();
      const ids = [...new Set(students.map((one) => one.id))];
      const counts = await commentCounts(transaction, branchId, ids);
      const seen = new Set<string>();
      return studentCommentsClassSchema.parse({
        classes,
        classId: chosen,
        canWrite,
        students: students
          .filter((one) => (seen.has(one.id) ? false : (seen.add(one.id), true)))
          .sort(
            (one, other) =>
              one.last_name.localeCompare(other.last_name) ||
              one.first_name.localeCompare(other.first_name) ||
              (one.id < other.id ? -1 : 1),
          )
          .map((one) => {
            const count = counts.get(one.id);
            return {
              id: one.id,
              uid: one.uid,
              firstName: one.first_name,
              lastName: one.last_name,
              journalComments: count?.journal ?? 0,
              notes: count?.notes ?? 0,
              openForTutor: count?.open ?? 0,
              latestAt: count?.latestAt ?? null,
            };
          }),
      });
    });
  }

  /** A note written: `student_comments` `create`; 404 for an unknown or another branch's student. */
  create(
    access: Access,
    studentId: string,
    input: StudentNoteRecord,
    requestId: string,
  ): Promise<StudentNote> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      await this.branchStudent(transaction, branchId, studentId);
      // The trigger writes the version and the moments from the injected clock (0211).
      const moment = await transactionMoment(transaction);
      const row = await transaction
        .insertInto('student_notes')
        .values({
          version: 1,
          written_at: moment,
          changed_at: moment,
          branch_id: branchId,
          student_id: studentId,
          body: input.body,
          visibility: input.visibility,
          written_by: access.accountId,
          changed_by: access.accountId,
        })
        .returning(NOTE_COLUMNS)
        .executeTakeFirstOrThrow();
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'student_note.create',
        record: { type: 'student_note', id: row.id },
        newValue: { studentId, body: row.body, visibility: row.visibility },
        requestId,
      });
      return (await this.notesAnswer(transaction, access, [row]))[0] ?? noAnswer();
    });
  }

  /** A note changed by its author, naming the version read. */
  edit(
    access: Access,
    studentId: string,
    noteId: string,
    input: StudentNoteEdit,
    requestId: string,
  ): Promise<StudentNote> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const note = await this.lockedNote(transaction, branchId, studentId, noteId);
      const editor = editorOf(access, note);
      if (editor === undefined) throw new ApiException('student_note_not_author', 403);
      if (note.archived_at !== null) throw new ApiException('student_note_archived', 409);
      if (note.version !== input.version) throw new ApiException('student_note_changed', 409);
      if (note.body === input.body && note.visibility === input.visibility) {
        return (await this.notesAnswer(transaction, access, [note]))[0] ?? noAnswer();
      }
      const row = await transaction
        .updateTable('student_notes')
        .set({ body: input.body, visibility: input.visibility, changed_by: access.accountId })
        .where('id', '=', noteId)
        .returning(NOTE_COLUMNS)
        .executeTakeFirstOrThrow();
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        assignmentId: editor.id,
        action: 'student_note.edit',
        record: { type: 'student_note', id: noteId },
        oldValue: { studentId, body: note.body, visibility: note.visibility },
        newValue: { studentId, body: row.body, visibility: row.visibility },
        requestId,
      });
      return (await this.notesAnswer(transaction, access, [row]))[0] ?? noAnswer();
    });
  }

  /** A note archived (`archive: true`) or restored, by the author, the AVP or the Super Admin. */
  archive(
    access: Access,
    studentId: string,
    noteId: string,
    version: number,
    archive: boolean,
    requestId: string,
  ): Promise<StudentNote> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const note = await this.lockedNote(transaction, branchId, studentId, noteId);
      const archiver = archiverOf(access, note);
      if (archiver === undefined) throw new ApiException('student_note_not_author', 403);
      if (archive && note.archived_at !== null) {
        throw new ApiException('student_note_archived', 409);
      }
      if (note.version !== version || (!archive && note.archived_at === null)) {
        throw new ApiException('student_note_changed', 409);
      }
      const moment = await transactionMoment(transaction);
      const row = await transaction
        .updateTable('student_notes')
        .set(
          archive
            ? { archived_at: moment, archived_by: access.accountId, changed_by: access.accountId }
            : { archived_at: null, archived_by: null, changed_by: access.accountId },
        )
        .where('id', '=', noteId)
        .returning(NOTE_COLUMNS)
        .executeTakeFirstOrThrow();
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        assignmentId: archiver.id,
        action: archive ? 'student_note.archive' : 'student_note.restore',
        record: { type: 'student_note', id: noteId },
        oldValue: { studentId, archived: !archive },
        newValue: { studentId, archived: archive },
        requestId,
      });
      return (await this.notesAnswer(transaction, access, [row]))[0] ?? noAnswer();
    });
  }

  /** The student of the branch of the request, or 404. */
  private async branchStudent(
    transaction: Transaction,
    branchId: string,
    studentId: string,
  ): Promise<void> {
    const student = await transaction
      .selectFrom('students')
      .select('id')
      .where('id', '=', studentId)
      // The Super Admin's transaction may see every branch (task 3.3c).
      .where('branch_id', '=', branchId)
      .executeTakeFirst();
    if (student === undefined) throw notFound();
  }

  /** The student, 404 first, then 403 when no assignment of the reader reads them. */
  private async readableStudent(
    transaction: Transaction,
    access: Access,
    branchId: string,
    studentId: string,
  ): Promise<void> {
    await this.branchStudent(transaction, branchId, studentId);
    const branch = await transaction
      .selectFrom('branches')
      .select('time_zone')
      .where('id', '=', branchId)
      .executeTakeFirstOrThrow();
    const today = schoolDateOf(await transactionMoment(transaction), branch.time_zone);
    const places = (await studentPlaces(transaction, today, studentId)).get(studentId) ?? NO_PLACES;
    if (studentReaderOf(access, 'student_comments', places) === undefined) {
      throw new ApiException('student_comments_scope', 403);
    }
  }

  /** The note of the student and branch, locked for the change, or 404. */
  private async lockedNote(
    transaction: Transaction,
    branchId: string,
    studentId: string,
    noteId: string,
  ): Promise<NoteRow> {
    await this.branchStudent(transaction, branchId, studentId);
    const note = await transaction
      .selectFrom('student_notes')
      .select(NOTE_COLUMNS)
      .where('id', '=', noteId)
      .where('student_id', '=', studentId)
      .where('branch_id', '=', branchId)
      .forUpdate()
      .executeTakeFirst();
    if (note === undefined) throw notFound();
    return note;
  }

  private async notesAnswer(
    transaction: Transaction,
    access: Access,
    rows: readonly NoteRow[],
  ): Promise<StudentNote[]> {
    const names = await namedAccounts(
      transaction,
      rows.map((row) => row.written_by),
    );
    return rows.map((row) =>
      studentNoteSchema.parse({
        id: row.id,
        body: row.body,
        visibility: row.visibility === 'parents' ? 'parents' : 'staff',
        version: row.version,
        writtenBy: names.get(row.written_by) ?? {
          accountId: row.written_by,
          login: null,
          name: null,
        },
        writtenAt: row.written_at.toISOString(),
        edited: row.edited_at !== null,
        changedAt: row.changed_at.toISOString(),
        archivedAt: row.archived_at?.toISOString() ?? null,
        canEdit: row.archived_at === null && editorOf(access, row) !== undefined,
        canArchive: archiverOf(access, row) !== undefined,
      }),
    );
  }
}

function noAnswer(): never {
  throw new Error('A note written in this transaction is read back.');
}

/** A journal comment's row as the Comments tab and the Tutor's home read it. */
export interface CommentLineRow {
  id: string;
  target: string;
  body: string;
  visibility: string;
  version: number;
  changed_by: string;
  changed_at: Date;
  lesson_date: string | null;
  exam_date: string | null;
  quarter: number | null;
  name_uz: string;
  name_ru: string;
  name_en: string;
  grade: number | null;
  class_name: string | null;
  group_name: string | null;
  work_kind: string | null;
  position: number | null;
  title: string | null;
}

/**
 * The columns and joins of a journal comment's line, with the comment as `m` (`04`: its lesson's
 * date, subject and class or group, and what it is on).
 */
export const COMMENT_LINE_SELECT = sql`
  m.id, m.target, m.body, m.visibility, m.version, m.changed_by, m.changed_at,
  l.lesson_date::text as lesson_date, x.exam_date::text as exam_date, q.number as quarter,
  s.name_uz, s.name_ru, s.name_en,
  c.grade, c.name as class_name, g.name as group_name,
  w.kind as work_kind, w.position, coalesce(w.title, pw.title) as title
`;

export const COMMENT_LINE_JOINS = sql`
  left join lessons l on l.id = m.lesson_id
  left join journal_rating_exams x on x.id = m.rating_exam_id
  left join journals j on j.id = x.journal_id
  left join quarters q on q.id = x.quarter_id
  join subjects s on s.id = coalesce(l.subject_id, j.subject_id)
  left join classes c on c.id = coalesce(l.class_id, j.class_id)
  left join groups g on g.id = coalesce(l.group_id, j.group_id)
  left join journal_works w on w.id = m.work_id
  left join lesson_plan_works pw on pw.id = w.plan_work_id
`;

/** The lines of the comments read, with their authors' names and their resolutions (task 11.59). */
export async function commentLines(
  transaction: Transaction,
  rows: readonly CommentLineRow[],
): Promise<StudentJournalComment[]> {
  const names = await namedAccounts(
    transaction,
    rows.map((row) => row.changed_by),
  );
  const resolutions = await resolutionsOf(transaction, rows);
  return rows.map((row) => ({
    id: row.id,
    target:
      row.target === 'work' || row.target === 'note' || row.target === 'rating'
        ? row.target
        : 'mark',
    body: row.body,
    visibility: visibilityOf(row.visibility) ?? 'staff',
    resolution: resolutions.get(row.id) ?? null,
    date: row.target === 'rating' ? row.exam_date : row.lesson_date,
    subject: { uz: row.name_uz, ru: row.name_ru, en: row.name_en },
    taughtTo:
      row.class_name === null
        ? (row.group_name ?? '')
        : classDisplayName(row.grade ?? 0, row.class_name),
    work:
      row.target === 'work' && row.work_kind !== null
        ? {
            kind: row.work_kind === 'homework' ? 'homework' : 'classwork',
            position: row.position ?? 1,
            title: row.title,
          }
        : null,
    quarter: row.target === 'rating' ? row.quarter : null,
    changedBy: names.get(row.changed_by) ?? null,
    changedAt: row.changed_at.toISOString(),
  }));
}

/** The journals' comments on the student in the branch with a body, newest first (`04`). */
async function journalComments(
  transaction: Transaction,
  branchId: string,
  studentId: string,
): Promise<StudentJournalComment[]> {
  const rows = await sql<CommentLineRow>`
    select ${COMMENT_LINE_SELECT}
    from journal_comments m
    ${COMMENT_LINE_JOINS}
    where m.student_id = ${studentId}::uuid
      and m.branch_id = ${branchId}::uuid
      and m.body is not null
      -- Task 11.61: a comment beside a kept, hidden entry of a comments-only journal is hidden.
      and ${commentShown('m')}
    order by m.changed_at desc, m.id desc
  `.execute(transaction);
  return commentLines(transaction, rows.rows);
}

/**
 * The number of journal comments and active notes of each student, the comments for the tutor not
 * resolved at their version now (task 11.59), and the latest moment.
 */
async function commentCounts(
  transaction: Transaction,
  branchId: string,
  studentIds: readonly string[],
): Promise<Map<string, Counts>> {
  const found = new Map<string, Counts>();
  if (studentIds.length === 0) return found;
  const rows = await sql<{
    student_id: string;
    journal: number;
    notes: number;
    open: number;
    latest: Date | null;
  }>`
    select student_id, sum(journal)::int as journal, sum(notes)::int as notes,
      sum(open)::int as open, max(latest) as latest
    from (
      select m.student_id, count(*) as journal, 0 as notes,
        count(*) filter (
          where m.visibility = 'tutor' and not exists (
            select 1 from journal_comment_resolutions r
            where r.comment_id = m.id and r.comment_version = m.version
          )
        ) as open,
        max(m.changed_at) as latest
      from journal_comments m
      where m.branch_id = ${branchId}::uuid and m.student_id = any(${[...studentIds]}::uuid[])
        and m.body is not null
        and ${commentShown('m')}
      group by m.student_id
      union all
      select student_id, 0, count(*), 0, max(written_at)
      from student_notes
      where branch_id = ${branchId}::uuid and student_id = any(${[...studentIds]}::uuid[])
        and archived_at is null
      group by student_id
    ) counted
    group by student_id
  `.execute(transaction);
  for (const row of rows.rows) {
    found.set(row.student_id, {
      journal: row.journal,
      notes: row.notes,
      open: row.open,
      latestAt: row.latest === null ? null : new Date(row.latest).toISOString(),
    });
  }
  return found;
}

interface Counts {
  journal: number;
  notes: number;
  open: number;
  latestAt: string | null;
}
