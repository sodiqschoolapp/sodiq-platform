import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  classNameKey,
  classDisplayName,
  relativeNameKey,
  studentImportRowsSchema,
  studentNameKey,
  type ErrorDetail,
  type RelativeLinkInput,
  type StudentCreate,
  type StudentImportConfirmResult,
  type StudentImportDecisions,
  type StudentImportPreview,
  type StudentImportPreviewRow,
  type StudentImportColumn,
  type StudentImportProblem,
  type StudentImportRow,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { transactionMoment, Transactions, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import type { UploadedFile } from '../../http/file-routes.js';
import { XlsxFile } from '../../http/xlsx.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { UidGiving } from './uid-giving.js';
import { CLASS_GROUP_REFUSALS, groupSubjectRuns } from '../classes/class-groups.js';
import { MEMBERSHIP_REFUSALS } from '../classes/class-membership-rows.js';
import { notFound, refusingConstraints } from '../setup/setup-refusals.js';
import { refusingRelativeRaces, RelativeWrites } from './relative-writes.js';
import {
  columnOfPath,
  fileChecks,
  parseImportRow,
  readImportWorkbook,
  type ParsedRow,
} from './student-import-read.js';
import {
  TEMPLATE_ASCII_NAME,
  templateFileName,
  writeImportTemplate,
} from './student-import-template.js';
import { Students } from './students.service.js';

const DEADLOCK = '40P01';
const SERIALIZATION_FAILURE = '40001';

function branchOf(access: Access): string {
  if (access.branchId === null) {
    throw new Error('The student import works for the branch of the request.');
  }
  return access.branchId;
}

/** The column of a refusal of the create that names no field: the class for a full class or group. */
const CODE_COLUMNS: Partial<Record<string, StudentImportColumn>> = {
  class_full: 'className',
  group_full: 'className',
  student_needs_class: 'className',
  student_needs_group: 'className',
};

/** The refusals of the create about the groups a row names (owner's change of 7 November 2026). */
const GROUP_REFUSALS: ReadonlySet<string> = new Set([
  'class_group_required',
  'class_group_not_offered',
  'class_group_chosen_full',
  // 0171: a named group for the other sex (spec review of the code, must-fix 1).
  'group_member_sex',
]);

/** The groups a row names, by subject id in small letters, and the column that named each. */
interface NamedGroups {
  bySubject: Map<string, string>;
  columnOf: Map<string, StudentImportColumn>;
}

/** The result of a run that is rolled back: thrown out of the transaction, caught outside. */
class RolledBack extends Error {
  constructor(readonly preview: StudentImportPreview) {
    super('The run is rolled back.');
  }
}

interface ImportRecord {
  id: string;
  branchId: string;
  rows: StudentImportRow[];
  fileSha256: string;
  confirmedAt: string | null;
}

/** What a run found: the preview, and the ids of the students written. */
interface RunResult {
  preview: StudentImportPreview;
  studentIds: string[];
  /** Task 11.10: the new students, with the date of a contract that has its number. */
  toGive: { id: string; signedOn: string | null }[];
}

/**
 * The student import (task 9.4g; `04`, Student record: Excel import;
 * `edge/students-classes-groups`, the import rows). The preview and the
 * confirm run the hand-made create (`Students.createIn`) for each row, each
 * in a savepoint, so every check of the hand path is made on every row (plan
 * decision 3); the preview is always rolled back, the confirm commits only
 * when every row is clean ("saves all rows or none").
 */
@Injectable()
export class StudentImports {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    private readonly students: Students,
    private readonly relatives: RelativeWrites,
    private readonly uids: UidGiving,
  ) {}

  /** The system's template; it holds no data, so it is not logged (plan decision 9). */
  async template(language: 'uz' | 'ru' | 'en'): Promise<XlsxFile> {
    return new XlsxFile(
      templateFileName(language),
      TEMPLATE_ASCII_NAME,
      [],
      await writeImportTemplate(language),
    );
  }

  /** Reads an upload, keeps its rows, and answers the preview. */
  async upload(
    access: Access,
    file: UploadedFile | null,
    requestId: string,
  ): Promise<StudentImportPreview> {
    if (file === null) {
      throw new ApiException('import_not_template', 422);
    }
    const branchId = branchOf(access);
    const rows = await readImportWorkbook(file.bytes);
    const fileSha256 = createHash('sha256').update(file.bytes).digest('hex');
    const id = await this.transactions.run(access.branchIds, async (transaction) => {
      const moment = await transactionMoment(transaction);
      const inserted = await transaction
        .insertInto('student_imports')
        .values({
          branch_id: branchId,
          file_sha256: fileSha256,
          rows: JSON.stringify(rows),
          row_count: rows.length,
          uploaded_by: access.accountId,
          uploaded_at: moment,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        action: 'student_import.upload',
        record: { type: 'student_import', id: inserted.id },
        // No row data in the entry: the file's hash and its size only.
        details: { fileSha256, rowCount: rows.length },
        requestId,
      });
      return inserted.id;
    });
    return this.preview(access, id, { confirmedWarnings: [], relativeLinks: [] }, requestId);
  }

  /** The preview of a kept upload with the decisions so far; changes nothing. */
  async preview(
    access: Access,
    id: string,
    decisions: StudentImportDecisions,
    requestId: string,
  ): Promise<StudentImportPreview> {
    try {
      await this.transactions.run(access.branchIds, async (transaction) => {
        const record = await this.readImport(transaction, branchOf(access), id, false);
        const result = await this.run(transaction, access, record, decisions, requestId);
        throw new RolledBack(result.preview);
      });
    } catch (error) {
      if (error instanceof RolledBack) {
        return error.preview;
      }
      if (conflicted(error)) {
        throw new ApiException('import_changed', 409);
      }
      throw error;
    }
    throw new Error('A preview is always rolled back.');
  }

  /**
   * Saves every row in one transaction, or nothing: the import row is locked
   * first, a confirmed import and a file already confirmed in the branch are
   * refused, every row is checked again, and any problem rolls back the
   * whole confirm and answers the preview.
   */
  async confirm(
    access: Access,
    id: string,
    decisions: StudentImportDecisions,
    requestId: string,
  ): Promise<StudentImportConfirmResult> {
    const branchId = branchOf(access);
    try {
      return await this.transactions.run(access.branchIds, async (transaction) => {
        const record = await this.readImport(transaction, branchId, id, true);
        if (record.confirmedAt !== null) {
          throw new ApiException('import_already_confirmed', 409);
        }
        // Two imports of one file confirmed at the same moment: the second waits here for the
        // first to end and then finds it (the unique index of 0154 stays the last guard).
        await sql`select pg_advisory_xact_lock(hashtextextended(${`student_import:${branchId}:${record.fileSha256}`}, 0))`.execute(
          transaction,
        );
        if ((await this.importedOn(transaction, record)) !== null) {
          throw new ApiException('import_already_done', 409);
        }
        const result = await this.run(transaction, access, record, decisions, requestId);
        if (!result.preview.clean) {
          throw new RolledBack(result.preview);
        }
        // Task 11.10 (`04`, Excel import): "Each row with a contract number and date gets its UID
        // on confirming, as a student saved by hand, the rows taken in order of contract date and
        // then of the file"; every row saved first (the sort is stable: the file's order).
        const order = [...result.toGive].sort((a, b) =>
          a.signedOn === b.signedOn
            ? 0
            : a.signedOn === null
              ? 1
              : b.signedOn === null
                ? -1
                : a.signedOn < b.signedOn
                  ? -1
                  : 1,
        );
        await this.uids.give(
          transaction,
          access,
          order.map((one) => one.id),
          requestId,
          id,
        );
        const moment = await transactionMoment(transaction);
        await transaction
          .updateTable('student_imports')
          .set({ confirmed_by: access.accountId, confirmed_at: moment })
          .where('id', '=', id)
          .execute();
        await this.audit.record(transaction, {
          branchId,
          actorId: access.accountId,
          assignmentId: access.assignmentId,
          action: 'student_import.confirm',
          record: { type: 'student_import', id },
          details: {
            fileSha256: record.fileSha256,
            created: result.studentIds.length,
            studentIds: result.studentIds,
          },
          requestId,
        });
        return {
          outcome: 'saved' as const,
          created: result.studentIds.length,
          studentIds: result.studentIds,
        };
      });
    } catch (error) {
      if (error instanceof RolledBack) {
        return { outcome: 'not_clean', preview: error.preview };
      }
      if (conflicted(error)) {
        throw new ApiException('import_changed', 409);
      }
      throw error;
    }
  }

  /** The import of the branch of the request; another branch's or an unknown one is not found. */
  private async readImport(
    transaction: Transaction,
    branchId: string,
    id: string,
    lock: boolean,
  ): Promise<ImportRecord> {
    let query = transaction
      .selectFrom('student_imports')
      .select(['id', 'branch_id', 'rows', 'file_sha256', 'confirmed_at'])
      .where('id', '=', id)
      // The row filter holds the branch of the request already; said here too, so a later join of
      // another branch to the transaction never finds that branch's import (permission review, 3).
      .where('branch_id', '=', branchId);
    if (lock) {
      query = query.forUpdate();
    }
    const row = await query.executeTakeFirst();
    if (row === undefined) {
      throw notFound();
    }
    return {
      id: row.id,
      rows: studentImportRowsSchema.parse(row.rows),
      branchId: row.branch_id,
      fileSha256: row.file_sha256,
      confirmedAt: row.confirmed_at === null ? null : String(row.confirmed_at),
    };
  }

  /** The day the same file was confirmed in the branch, if it was. */
  private async importedOn(transaction: Transaction, record: ImportRecord): Promise<string | null> {
    const found = await transaction
      .selectFrom('student_imports')
      .innerJoin('branches', 'branches.id', 'student_imports.branch_id')
      // The day in the time zone of the branch (CLAUDE.md: "The branch time zone is a setting").
      .select(
        sql<string>`to_char(student_imports.confirmed_at at time zone branches.time_zone, 'YYYY-MM-DD')`.as(
          'day',
        ),
      )
      .where('student_imports.branch_id', '=', record.branchId)
      .where('student_imports.file_sha256', '=', record.fileSha256)
      .where('student_imports.confirmed_at', 'is not', null)
      .executeTakeFirst();
    return found?.day ?? null;
  }

  /**
   * Checks and writes every row on the transaction given; the caller commits
   * or rolls back.
   */
  private async run(
    transaction: Transaction,
    access: Access,
    record: ImportRecord,
    decisions: StudentImportDecisions,
    requestId: string,
  ): Promise<RunResult> {
    const branchId = branchOf(access);
    const parsed = record.rows.map(parseImportRow);
    const byNumber = new Map(parsed.map((row) => [row.rowNumber, row]));
    // A decision names a row and a relative position of the file that has a phone.
    for (const link of decisions.relativeLinks) {
      const relative = byNumber
        .get(link.rowNumber)
        ?.relatives.find((one) => one.position === link.position);
      if (relative?.phone === null || relative === undefined) {
        throw new ApiException('import_decision_unknown', 422);
      }
    }
    if (decisions.confirmedWarnings.some((number) => !byNumber.has(number))) {
      throw new ApiException('import_decision_unknown', 422);
    }
    const inFile = fileChecks(parsed);
    const classes = await this.classesOf(transaction, branchId);
    const groups = await this.groupsOf(transaction, branchId);
    const today = await this.students.todayIn(transaction, branchId);
    const deferred = await deferredConstraints(transaction);
    const previewRows: StudentImportPreviewRow[] = [];
    const studentIds: string[] = [];
    // Task 11.10: the new students with the date of a contract that has its number.
    const toGive: { id: string; signedOn: string | null }[] = [];
    const written = new Set<string>();
    let clean = true;
    for (const row of parsed) {
      const problems: StudentImportProblem[] = [
        ...row.problems,
        ...(inFile.problems.get(row.rowNumber) ?? []),
      ];
      const shownClass =
        row.grade !== null && row.className !== null
          ? classDisplayName(row.grade, row.className)
          : null;
      let classId: string | null = null;
      if (row.input !== null && row.className !== null) {
        const input = row.input;
        const found = classes.find(
          (one) =>
            one.grade === input.grade &&
            one.nameKey === classNameKey(row.className ?? '') &&
            one.startDate <= input.startsOn &&
            input.startsOn <= one.endDate,
        );
        if (found === undefined) {
          problems.push({ column: 'className', code: 'class_unknown' });
        } else {
          classId = found.id;
        }
      } else if (row.input !== null && row.input.startsOn <= today) {
        problems.push({ column: 'className', code: 'needs_class' });
      }
      // The groups the row names (owner's change of 7 November 2026): found in the branch and
      // the year of the class, one per subject, each of a subject the class is split for.
      const named = await this.namedGroups(transaction, row, classId, classes, groups, problems);
      const warning =
        row.input === null
          ? null
          : await this.warningOf(
              transaction,
              row.input,
              inFile.sameNameAndBirth.get(row.rowNumber) ?? [],
              decisions.confirmedWarnings.includes(row.rowNumber),
              branchId,
              studentIds,
            );
      const { links, held, linked } = await this.linksOf(transaction, row, decisions, written);
      // One phone under two names in the file is decided when this row's relative is linked to
      // the person the system holds: by the same name, or by the choice (`edge`, the relative
      // phone row: "until someone decides: link to the existing person").
      const decidedPositions = new Set([
        ...linked,
        ...held.filter((one) => one.linked).map((one) => one.position),
      ]);
      const kept = problems.filter(
        (problem) =>
          problem.code !== 'phone_two_names_in_file' ||
          !decidedPositions.has(Number(/^relative(\d)Phone$/.exec(problem.column ?? '')?.[1])),
      );
      problems.splice(0, problems.length, ...kept);
      // A phone held under another name waits for a decision: link, or a corrected file.
      for (const one of held.filter((entry) => !entry.linked)) {
        problems.push({
          column: `relative${String(one.position)}Phone` as StudentImportColumn,
          code: 'phone_held',
        });
      }
      if (problems.length === 0 && row.input !== null) {
        const input: StudentCreate = { ...row.input, classId, relatives: links };
        const saved = await this.saveRow(
          transaction,
          access,
          input,
          requestId,
          record.id,
          deferred,
          named,
        );
        if (typeof saved === 'string') {
          studentIds.push(saved);
          toGive.push({
            id: saved,
            signedOn:
              input.contract !== null && input.contract.number !== null
                ? input.contract.signedOn
                : null,
          });
          // The relatives this row created; one it linked was in the system already.
          for (const link of links) {
            if (link.kind === 'new' && link.relative.phone !== null) {
              written.add(link.relative.phone);
            }
          }
        } else {
          problems.push(...saved);
        }
      }
      const rowClean = problems.length === 0 && (warning === null || warning.confirmed);
      clean &&= rowClean;
      previewRows.push({
        rowNumber: row.rowNumber,
        lastName: row.shown.lastName,
        firstName: row.shown.firstName,
        className: shownClass,
        problems,
        warning,
        held,
        linked,
      });
    }
    // Rows with problems first, then the clean ones, each in the order of the file.
    const ordered = [
      ...previewRows.filter((row) => row.problems.length > 0),
      ...previewRows.filter((row) => row.problems.length === 0),
    ];
    return {
      preview: {
        importId: record.id,
        alreadyImportedOn: await this.importedOn(transaction, record),
        rows: ordered,
        clean,
      },
      studentIds,
      toGive,
    };
  }

  /** The classes of the branch with their year's dates, archived ones left out. */
  /**
   * The groups in service of the branch (not archived, of a year that is not closed), by their
   * folded name (`edge/students-classes-groups`, the import row: look-alike letters in group
   * names are the same). Another branch's group of the same name is not among them.
   */
  private async groupsOf(transaction: Transaction, branchId: string) {
    const rows = await transaction
      .selectFrom('groups')
      .innerJoin('academic_years', 'academic_years.id', 'groups.academic_year_id')
      .select(['groups.id', 'groups.name', 'groups.subject_id', 'groups.academic_year_id'])
      .where('groups.branch_id', '=', branchId)
      .where('groups.archived_at', 'is', null)
      .where('academic_years.status', '<>', 'closed')
      .execute();
    return rows.map((row) => ({
      id: row.id,
      nameKey: classNameKey(row.name),
      subjectId: row.subject_id,
      yearId: row.academic_year_id,
    }));
  }

  /**
   * The groups a row names, checked before the save (problems added to `problems`): each name
   * found among the groups in service of the class's year (`group_unknown`), one per subject
   * (`group_subject_twice`), of a subject the class is split for from the start date on
   * (`group_not_of_class`), and none on a row without a class (`group_without_class`). The
   * stretch rules (offered, seats) are the create's (`planClassGroups`, required).
   */
  private async namedGroups(
    transaction: Transaction,
    row: ParsedRow,
    classId: string | null,
    classes: readonly { id: string; yearId: string }[],
    groups: readonly { id: string; nameKey: string; subjectId: string; yearId: string }[],
    problems: StudentImportProblem[],
  ): Promise<NamedGroups> {
    const named: NamedGroups = { bySubject: new Map(), columnOf: new Map() };
    if (row.groups.length === 0) {
      return named;
    }
    const first = row.groups[0];
    if (classId === null) {
      if (first !== undefined && row.className === null) {
        problems.push({ column: first.column, code: 'group_without_class' });
      }
      return named;
    }
    const yearId = classes.find((one) => one.id === classId)?.yearId;
    const startsOn = row.input?.startsOn ?? '';
    const runs = (await groupSubjectRuns(transaction, [classId])).get(classId.toLowerCase()) ?? [];
    const splitFrom = new Set(
      runs
        .filter((run) => run.until === null || run.until > startsOn)
        .map((run) => run.subjectId.toLowerCase()),
    );
    for (const { column, name } of row.groups) {
      const key = classNameKey(name);
      const group = groups.find((one) => one.nameKey === key && one.yearId === yearId);
      if (group === undefined) {
        problems.push({ column, code: 'group_unknown' });
        continue;
      }
      const subjectId = group.subjectId.toLowerCase();
      if (named.bySubject.has(subjectId)) {
        problems.push({ column, code: 'group_subject_twice' });
        continue;
      }
      if (!splitFrom.has(subjectId)) {
        problems.push({ column, code: 'group_not_of_class' });
        continue;
      }
      named.bySubject.set(subjectId, group.id);
      named.columnOf.set(subjectId, column);
    }
    return named;
  }

  /** The problems of a refusal about the named groups: one per detail, on the group's column. */
  private async groupProblems(
    transaction: Transaction,
    details: readonly ErrorDetail[],
    named: NamedGroups,
  ): Promise<StudentImportProblem[]> {
    const subjectIds = [
      ...new Set(
        details.flatMap((detail) => (detail.subjectId === undefined ? [] : [detail.subjectId])),
      ),
    ];
    const subjects =
      subjectIds.length === 0
        ? []
        : await transaction
            .selectFrom('subjects')
            .select(['id', 'name_uz', 'name_ru', 'name_en'])
            .where('id', 'in', subjectIds)
            .execute();
    return details.map((detail) => {
      const subjectId = detail.subjectId?.toLowerCase();
      const subject = subjects.find((one) => one.id.toLowerCase() === subjectId);
      return {
        column: subjectId === undefined ? null : (named.columnOf.get(subjectId) ?? null),
        code: detail.code,
        ...(subject === undefined
          ? {}
          : { subject: { uz: subject.name_uz, ru: subject.name_ru, en: subject.name_en } }),
        ...(detail.day === undefined ? {} : { day: detail.day }),
      };
    });
  }

  private async classesOf(transaction: Transaction, branchId: string) {
    const rows = await transaction
      .selectFrom('classes')
      .innerJoin('academic_years', 'academic_years.id', 'classes.academic_year_id')
      .select([
        'classes.id',
        'classes.grade',
        'classes.name',
        'classes.academic_year_id',
        'academic_years.start_date',
        'academic_years.end_date',
      ])
      .where('classes.branch_id', '=', branchId)
      .where('classes.archived_at', 'is', null)
      .execute();
    return rows.map((row) => ({
      id: row.id,
      grade: row.grade,
      nameKey: classNameKey(row.name),
      yearId: row.academic_year_id,
      startDate: String(row.start_date),
      endDate: String(row.end_date),
    }));
  }

  /**
   * The duplicate warning of a row (edge, the duplicate check: "A matching
   * name and date of birth, or a matching name when either record has no date
   * of birth, ... gives a warning that must be confirmed"): the hand form's
   * check, run for the row, with the earlier rows of the file it matches.
   */
  private async warningOf(
    transaction: Transaction,
    input: StudentCreate,
    rows: number[],
    confirmed: boolean,
    branchId: string,
    /** The students this run wrote above: the rows of the file are named by row number instead. */
    written: readonly string[],
  ): Promise<StudentImportPreviewRow['warning']> {
    const nameKey = studentNameKey(input.lastName, input.firstName);
    let query = transaction
      .selectFrom('students')
      .select(['id', 'uid'])
      .where('branch_id', '=', branchId)
      .where('name_key', '=', nameKey)
      // No date of birth on either side: the name alone, as the hand form's check
      // (`Students.check`; owner, 7 November 2026).
      .where((where) =>
        input.birthDate === null
          ? where.lit(true)
          : where.or([where('birth_date', '=', input.birthDate), where('birth_date', 'is', null)]),
      )
      .orderBy('uid');
    if (written.length > 0) {
      query = query.where('id', 'not in', written);
    }
    const students = await query.execute();
    const elsewhere = await sql<{ found: boolean }>`
      select student_duplicate_elsewhere(${nameKey}, ${input.birthDate}::date) as found
    `.execute(transaction);
    const found = elsewhere.rows[0]?.found === true;
    if (students.length === 0 && !found && rows.length === 0) {
      return null;
    }
    return { students, elsewhere: found, rows, confirmed };
  }

  /**
   * The links of a row's relatives (`04`, Adding a relative; `edge`, the
   * relative phone row): a phone nobody holds makes a new relative; one held
   * under the same name links to that person; one held under another name is
   * a choice, linked when the decisions name it. The `existing` link always
   * carries the phone of the row as kept, never one the client sent; the
   * hand path refuses it when that person no longer holds the phone.
   */
  private async linksOf(
    transaction: Transaction,
    row: ParsedRow,
    decisions: StudentImportDecisions,
    /** The phones of relatives this run created above: siblings of the file, not people the system holds. */
    written: ReadonlySet<string>,
  ): Promise<{
    links: RelativeLinkInput[];
    held: StudentImportPreviewRow['held'];
    linked: number[];
  }> {
    const links: RelativeLinkInput[] = [];
    const held: StudentImportPreviewRow['held'] = [];
    const linked: number[] = [];
    for (const relative of row.relatives) {
      const { link } = relative;
      const decided = decisions.relativeLinks.find(
        (one) => one.rowNumber === row.rowNumber && one.position === relative.position,
      );
      if (relative.phone === null) {
        links.push(link);
        continue;
      }
      const holder = await this.relatives.holderOf(transaction, relative.phone);
      const sameName =
        holder !== null && relativeNameKey(holder.fullName) === relativeNameKey(relative.fullName);
      // A relative an earlier row of the file created: a sibling's, linked without a question when
      // the name is the same; another name is the in-file problem already. Never offered as a
      // person the system holds (spec review of the code, note 7).
      const ofThisFile = written.has(relative.phone);
      const offered = holder !== null && !sameName && !ofThisFile;
      if (decided !== undefined && !offered) {
        // Only a holder the preview offered for this row and position may be chosen (plan).
        throw new ApiException('import_decision_unknown', 422);
      }
      if (offered) {
        held.push({ position: relative.position, holder, linked: decided !== undefined });
      }
      if (holder !== null && sameName && holder.id !== null && !ofThisFile) {
        linked.push(relative.position);
      }
      const relativeId = decided?.relativeId ?? (sameName ? holder.id : null);
      links.push(
        relativeId === null || relativeId === undefined
          ? link
          : {
              kind: 'existing',
              relativeId,
              phone: relative.phone,
              relationship: link.relationship,
              mainContact: link.mainContact,
              portalAccess: link.portalAccess,
              receivesNotices: link.receivesNotices,
            },
      );
    }
    return { links, held, linked };
  }

  /**
   * One row through the hand create in a savepoint, with the hand route's
   * refusals: the new student's id, or the problem the create answered (its
   * code, the column of its path, the student it names when of the branch).
   * The deferred checks run at the end of the row (`set constraints all
   * immediate`), so a row that a commit would refuse is refused here, and the
   * deferred ones are deferred again for the next row.
   */
  private async saveRow(
    transaction: Transaction,
    access: Access,
    input: StudentCreate,
    requestId: string,
    importId: string,
    deferred: readonly string[],
    named: NamedGroups,
  ): Promise<string | StudentImportProblem[]> {
    try {
      return await this.students.refusingTaken(access, () =>
        this.relatives.refusingHeldPhone(access, () =>
          refusingRelativeRaces(() =>
            refusingConstraints(
              async () => {
                await sql`savepoint student_import_row`.execute(transaction);
                try {
                  const id = await this.students.createIn(
                    transaction,
                    access,
                    input,
                    requestId,
                    importId,
                    // A row with a class places the student only into the groups it names.
                    input.classId === null ? undefined : named.bySubject,
                    // Task 11.10: the UIDs are given once every row is saved, in contract-date order.
                    false,
                  );
                  await sql`set constraints all immediate`.execute(transaction);
                  if (deferred.length > 0) {
                    await sql`set constraints ${sql.join(deferred.map((name) => sql.id(name)))} deferred`.execute(
                      transaction,
                    );
                  }
                  await sql`release savepoint student_import_row`.execute(transaction);
                  return id;
                } catch (error) {
                  await sql`rollback to savepoint student_import_row`.execute(transaction);
                  throw error;
                }
              },
              { ...MEMBERSHIP_REFUSALS, ...CLASS_GROUP_REFUSALS },
            ),
          ),
        ),
      );
    } catch (error) {
      if (!(error instanceof ApiException)) {
        throw error;
      }
      // A refusal about the named groups names each group or subject (every detail, so a row
      // missing two groups shows both).
      if (error.details?.some((detail) => GROUP_REFUSALS.has(detail.code)) === true) {
        return await this.groupProblems(transaction, error.details ?? [], named);
      }
      const detail = error.details?.[0];
      const column =
        (detail === undefined ? null : columnOfPath(detail.path.split('.'))) ??
        CODE_COLUMNS[error.code] ??
        null;
      return [
        {
          column,
          code: error.code,
          ...(detail?.recordId === undefined ? {} : { recordId: detail.recordId }),
          ...(detail?.code === 'held_elsewhere' ? { elsewhere: true } : {}),
        },
      ];
    }
  }
}

/**
 * A deadlock or a serialization failure against a change made at the same moment, on the
 * preview or the confirm, is `import_changed`: nothing was saved, try again.
 */
function conflicted(error: unknown): boolean {
  const failure = error as { code?: unknown };
  return failure.code === DEADLOCK || failure.code === SERIALIZATION_FAILURE;
}

/** The constraints of the application's schema that are deferred until the commit unless set otherwise. */
async function deferredConstraints(transaction: Transaction): Promise<string[]> {
  const found = await sql<{ name: string }>`
    select distinct c.conname as name from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
    where n.nspname = 'public' and c.condeferrable and c.condeferred
    order by 1
  `.execute(transaction);
  return found.rows.map((row) => row.name);
}
