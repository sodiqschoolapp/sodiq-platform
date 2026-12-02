import { Inject, Injectable } from '@nestjs/common';
import {
  listName,
  nextDay,
  PERMISSIONS,
  phoneText,
  SCHOOL_WIDE_ROLES,
  schoolDateOf,
  STAFF_CATEGORY_ROLES,
  STAFF_CONTACT_EXPORT_COLUMNS,
  STAFF_CONTACT_FIELDS,
  staffListFiltersSchema,
  type Clock,
  type ContractType,
  type EducationLevel,
  type ErrorCode,
  type FirstPasswordSlip,
  type InstructionLanguage,
  type Role,
  type SchoolDate,
  type Sex,
  type StaffBranches,
  type StaffCheck,
  type StaffCheckResult,
  type StaffDetail,
  type ClassesTaught,
  type StaffDivisions,
  type StaffExport,
  type StaffExportColumn,
  type StaffIdentity,
  type StaffList,
  type StaffListItem,
  type StaffListQuery,
  type StaffRecord,
  type StaffRights,
  type StaffStatus,
  type StaffStatusAnswer,
  type StaffStatusChange,
  type StaffTeaching,
  primaryGradesOnly,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { CLOCK } from '../../clock/clock.module.js';
import { transactionMoment, Transactions, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import type { XlsxFile } from '../../http/xlsx.js';
import { currentAssignments } from '../access/current-assignments.js';
import { decide } from '../access/permission-check.js';
import { activeSuperAdmins, lockSuperAdmins } from '../access/super-admins.js';
import { branchToday, taughtRows } from '../access/taught-scope.js';
import {
  checkMoveStart,
  departmentChangeOf,
  departmentColumnsAfter,
  departmentInForce,
  lockDepartmentMoves,
  moveStartsOn,
  refuseMoveLoads,
  sameChange,
  todayOf,
  type DepartmentChange,
  type DepartmentColumns,
} from './department-moves.js';
import {
  changesBetween,
  lockPhones,
  marksOf,
  recordMarkChanges,
  relativesOfStaff,
  staffMarkDetail,
} from './same-person.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import {
  meetsStaffFilters,
  readsStaffAccounts,
  refuseStaffAccounts,
  staffAccounts,
} from './staff-account-state.js';
import { PasswordResets } from '../auth/password-resets.service.js';
import {
  exportList,
  gradesOf,
  joined,
  nameIn,
  oneCell,
  readSchoolNames,
  type ExportColumn,
  type SchoolNames,
} from '../audit/export-list.js';
import {
  changesOf,
  notFound,
  refusingConstraints,
  refusingDuplicates,
} from '../setup/setup-refusals.js';
import { markDraftsOutOfDate } from '../timetable/out-of-date.js';
import { closeOpenResetLinks } from '../auth/reset-links.js';
import {
  followTutorEnds,
  ROLE_END_TUTOR_REFUSALS,
  trackingTutorEnds,
} from '../classes/class-tutor-rows.js';
import { Notifications } from '../notifications/notifications.service.js';
import { sendTutorChanges, tutorChanges } from '../timetable/tutor-changes.js';
import { auditOf, followChanged, type TutorFollow } from '../timetable/tutor-lessons.js';
import { reachingAssignment } from './account-reach.js';
import { endAvailability } from './availability.service.js';
import { staffIdOf, takeStaffNumber } from './staff-numbers.js';
import {
  planStatusChange,
  rehires,
  roleEndFor,
  startOfDate,
  type StoredStatusRow,
} from './staff-status.js';

/** The refusals of the database for staff records (db/migrations/0024), by the name of the constraint. */
const STAFF_REFUSALS: Readonly<Record<string, ErrorCode>> = {
  staff_id_counters_last_number_check: 'staff_id_exhausted',
  staff_department_required: 'staff_department_required',
  staff_subject_department: 'subject_outside_department',
  staff_subject_grades: 'grade_not_in_subject',
  staff_languages_required: 'languages_required',
  // The shared schemas and the service keep these first; a fault answers the general refusal.
  staff_main_division: 'request_refused',
  staff_main_branch: 'request_refused',
  staff_statuses_no_overlap: 'request_refused',
  // A `left` taken back brings a Head Teacher or Senior Head Teacher
  // appointment back over a holder of a subject appointed meanwhile
  // (decision 10 of #63).
  assignment_subjects_one_head_teacher: 'head_teacher_taken',
  assignment_subjects_one_senior: 'head_teacher_taken',
  // A language removed from a person who tutors a class of it (task 3.1a,
  // decision 16), and a Tutor row a taken-back `left` brings back over a Tutor
  // given meanwhile or to a class of a language the person no longer teaches.
  ...ROLE_END_TUTOR_REFUSALS,
  staff_languages_tutor_held: 'tutor_language_held',
};

/** JSHSHIR is unique when filled (`edge/people-roles-accounts`, Staff over time). */
const STAFF_UNIQUE_FIELDS: Readonly<Record<string, string>> = { staff_jshshir_idx: 'jshshir' };

interface StaffRow {
  id: string;
  staff_id: string | null;
  account_id: string | null;
  first_name: string | null;
  last_name: string | null;
  father_name: string | null;
  sex: string | null;
  birth_date: string | null;
  education_level: string | null;
  phone: string | null;
  email: string | null;
  jshshir: string | null;
  admission_date: string | null;
  contract_type: string | null;
  contract_date: string | null;
  weekly_lessons: number | null;
  daily_lessons: number | null;
}

/** The fields of a record as the audit entries and the edit compare them. */
type StaffFields = Omit<StaffRecord, 'divisions' | 'departmentStartsOn'> & {
  divisions: StaffDivisions;
};

const text = (value: string | null): string => value ?? '';

function fieldsOf(row: StaffRow, divisions: StaffDivisions): StaffFields {
  return {
    firstName: text(row.first_name),
    lastName: text(row.last_name),
    fatherName: row.father_name,
    sex: row.sex as Sex,
    birthDate: row.birth_date,
    educationLevel: row.education_level as EducationLevel | null,
    phone: row.phone,
    email: row.email,
    jshshir: row.jshshir,
    admissionDate: row.admission_date,
    contractType: row.contract_type as ContractType | null,
    contractDate: row.contract_date,
    weeklyLessons: row.weekly_lessons,
    dailyLessons: row.daily_lessons,
    divisions,
  };
}

const columnsOf = (record: StaffRecord) => ({
  first_name: record.firstName,
  last_name: record.lastName,
  father_name: record.fatherName,
  sex: record.sex,
  birth_date: record.birthDate,
  education_level: record.educationLevel,
  phone: record.phone,
  email: record.email,
  jshshir: record.jshshir,
  admission_date: record.admissionDate,
  contract_type: record.contractType,
  contract_date: record.contractDate,
  weekly_lessons: record.weeklyLessons,
  daily_lessons: record.dailyLessons,
});

/**
 * The department of the Academic division of a list of divisions: `undefined`
 * without the division (task 3.4c, decision 5).
 */
const academicDepartmentOf = (
  divisions: StaffDivisions,
  academicId: string,
): string | null | undefined =>
  divisions.find((division) => division.divisionId === academicId)?.departmentId;

/**
 * What an edit asks of the Academic department (task 3.4c, decision 5; task
 * 3.6b-3): adding the division is not a move; a start date sent all the same
 * is `stray`.
 */
const academicChangeOf = (
  stored: DepartmentColumns | undefined,
  asked: string | null | undefined,
  startsOn: string | null | undefined,
  today: string,
): DepartmentChange =>
  stored === undefined
    ? { kind: 'none', stray: startsOn !== null && startsOn !== undefined }
    : departmentChangeOf(stored, asked, startsOn, today);

/** Divisions in one order, the main one first, so two equal lists compare equal. */
const sortDivisions = (divisions: StaffDivisions): StaffDivisions =>
  [...divisions].sort((a, b) =>
    a.main === b.main ? a.divisionId.localeCompare(b.divisionId) : a.main ? -1 : 1,
  );

/**
 * The current Super Admin assignment of the account, decided from every
 * current assignment (`.claude/rules/api.md`; edge cases, "Who can act").
 */
export const superAdminOf = (access: Access): string | undefined =>
  access.assignments.find((assignment) => assignment.role === 'super_admin')?.id;

/** A current Principal assignment of the account in the branch of the request. */
const principalOf = (access: Access): string | undefined =>
  access.assignments.find(
    (assignment) => assignment.role === 'principal' && assignment.branchId === access.branchId,
  )?.id;

/** A current Academic Vice Principal assignment of the account in the branch of the request. */
export const viceOf = (access: Access): string | undefined =>
  access.assignments.find(
    (assignment) =>
      assignment.role === 'academic_vice_principal' && assignment.branchId === access.branchId,
  )?.id;

function branchOf(access: Access): string {
  if (access.branchId === null) {
    throw new Error('A staff route works for the branch of the request.');
  }
  return access.branchId;
}

const refused = (code: ErrorCode): ApiException => new ApiException(code, 409);

/**
 * Staff records (docs/spec/04-people.md, Teacher and staff record; task 2.2a,
 * pull request #53). A record is one per person and visible only in the
 * branches the person is linked to (owner's answer 2): every route works in
 * the branch of the request, and a record not linked to it is 404. Only the
 * Super Admin, who "Sees all branches" (`02`), works with every branch: its
 * list and record reads (the other branches of a person), the branches route
 * (decision 18: the links of other branches) and the status route (the main
 * branch's date and the roles of every branch), each after a Super Admin
 * assignment was found and the record found linked to the branch of the
 * request. The edit and the teaching keep `access.branchIds`, also for a
 * Super Admin (the spec review of the build). Every change writes its audit entry in its
 * transaction. Lock order: the record, then divisions, departments and
 * subjects FOR SHARE, then the counter of staff IDs.
 */
@Injectable()
export class Staff {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly passwordResets: PasswordResets,
    private readonly notifications: Notifications,
  ) {}

  /** The branches a read of this account works with: every branch for a Super Admin, else the branch of the request. */
  private async readingBranches(access: Access): Promise<readonly string[]> {
    if (superAdminOf(access) === undefined) {
      return access.branchIds;
    }
    return this.transactions.run([], async (transaction) =>
      (await transaction.selectFrom('branches').select('id').orderBy('id').execute()).map(
        (row) => row.id,
      ),
    );
  }

  /** Today in the time zone of a branch. */
  async todayIn(transaction: Transaction, branchId: string): Promise<SchoolDate> {
    const branch = await transaction
      .selectFrom('branches')
      .select('time_zone')
      .where('id', '=', branchId)
      .executeTakeFirstOrThrow();
    return schoolDateOf(this.clock.now(), branch.time_zone);
  }

  /**
   * The people of the branch of the request, with the columns of the list. Task 11.40: with
   * `account`, those whose account is in that state, for a reader of `account_access` only
   * (403 `account_access_only` otherwise, never dropped; decision 4 of #434, Look first).
   */
  async list(access: Access, query: StaffListQuery = {}): Promise<StaffList> {
    const branchId = branchOf(access);
    if (query.account !== undefined) {
      refuseStaffAccounts(access);
    }
    const branches = await this.readingBranches(access);
    return this.transactions.run(branches, async (transaction) => ({
      staff: (await this.readList(transaction, access, branchId)).filter((row) =>
        meetsStaffFilters(row, { account: query.account }),
      ),
      today: await this.todayIn(transaction, branchId),
    }));
  }

  /**
   * The Excel file of the staff list (task 2.2c-1): the rows read as the list
   * reads them, in one transaction with the same branches, so the file never
   * shows more than the list. Vacancies are never in it (`04`, Vacancy:
   * "exports leave them out unless asked"; decision 6). The Principal's file
   * leaves out the phone (decision 4), decided from every current assignment
   * as the record's contact fields are.
   *
   * Task 11.40 (decision 6 of #434): the file applies every filter of the list again on the rows
   * it reads (`staffListFiltersSchema`); an id the filters leave out is 404, as another
   * branch's; a key the list does not have, or a value a filter does not offer, is 400. The
   * `account` filter and the `lastSlip` column are for a reader of `account_access` only
   * (403 `account_access_only`), and nothing is written.
   */
  async export(access: Access, request: StaffExport, requestId: string): Promise<XlsxFile> {
    const branchId = branchOf(access);
    const parsed = staffListFiltersSchema.safeParse(request.filters);
    if (!parsed.success) {
      throw new ApiException('validation_failed', 400);
    }
    const filters = parsed.data;
    if (filters.account !== undefined || request.columns.includes('lastSlip')) {
      refuseStaffAccounts(access);
    }
    const branches = await this.readingBranches(access);
    const contact = superAdminOf(access) !== undefined || viceOf(access) !== undefined;
    return this.transactions.run(branches, async (transaction) => {
      const items = (await this.readList(transaction, access, branchId)).filter((item) =>
        meetsStaffFilters(item, filters),
      );
      const names = await readSchoolNames(transaction);
      const branch = await transaction
        .selectFrom('branches')
        .select('time_zone')
        .where('id', '=', branchId)
        .executeTakeFirstOrThrow();
      return exportList(transaction, this.audit, this.clock, access, requestId, {
        list: 'staff',
        action: 'staff.export',
        request,
        rows: new Map(items.map((item) => [item.id, item])),
        allowed: (column) => contact || !STAFF_CONTACT_EXPORT_COLUMNS.includes(column),
        // A file with the phone names the assignment that allowed it.
        assignmentFor: (columns) =>
          columns.some((column) => STAFF_CONTACT_EXPORT_COLUMNS.includes(column))
            ? (superAdminOf(access) ?? viceOf(access))
            : undefined,
        columns: staffExportColumns(names, branch.time_zone),
      });
    });
  }

  /** The people of the branch, as the list shows them: by last name, then first name. */
  private async readList(
    transaction: Transaction,
    access: Access,
    branchId: string,
  ): Promise<StaffListItem[]> {
    const ids = (
      await transaction
        .selectFrom('staff')
        .innerJoin('staff_branches', 'staff_branches.staff_id', 'staff.id')
        .select('staff.id')
        .where('staff.kind', '=', 'person')
        .where('staff_branches.branch_id', '=', branchId)
        .execute()
    ).map((row) => row.id);
    const items = await this.items(transaction, access, ids);
    // Task 11.40: the account of each row, for a reader of `account_access` in the branch only.
    const accounts = readsStaffAccounts(access)
      ? await staffAccounts(transaction, branchId, ids)
      : new Map<string, StaffListItem['account']>();
    return items
      .map((item) => ({ ...item, account: accounts.get(item.id) ?? null }))
      .sort(
        (a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName),
      );
  }

  /** One person of the branch of the request, with the status history and the rights of the account. */
  async detail(access: Access, id: string): Promise<StaffDetail> {
    const branches = await this.readingBranches(access);
    return this.transactions.run(branches, (transaction) =>
      this.readDetail(transaction, access, id),
    );
  }

  /**
   * The duplicate warning (edge, Staff over time: "The system also warns on
   * the same name and date of birth, and on the same phone"): the matches of
   * the branch of the request by name, of other branches only whether one
   * exists (owner's answer 2).
   */
  check(access: Access, input: StaffCheck): Promise<StaffCheckResult> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      // The record being edited is one linked to the branch of the request, or
      // not found (.claude/rules/api.md, task 1.5; task 10.3b).
      if (input.staffRecordId !== null) {
        const linked = await transaction
          .selectFrom('staff_branches')
          .select('staff_id')
          .where('staff_id', '=', input.staffRecordId)
          .where('branch_id', '=', branchOf(access))
          .executeTakeFirst();
        if (linked === undefined) {
          throw notFound();
        }
      }
      const matches = (filter: 'name' | 'phone') => {
        let query = transaction
          .selectFrom('staff')
          .select(['id', 'staff_id', 'first_name', 'last_name']);
        query =
          filter === 'name'
            ? query
                .where('kind', '=', 'person')
                .where(sql<boolean>`lower(first_name) = lower(${input.firstName})`)
                .where(sql<boolean>`lower(last_name) = lower(${input.lastName})`)
                // No date of birth on either side: the name alone (owner, 7 November 2026).
                .where((where) =>
                  input.birthDate === null
                    ? where.lit(true)
                    : where.or([
                        where('birth_date', '=', input.birthDate),
                        where('birth_date', 'is', null),
                      ]),
                )
            : query.where('phone', '=', input.phone ?? NO_PHONE);
        if (input.staffRecordId !== null) {
          query = query.where('id', '<>', input.staffRecordId);
        }
        return query.orderBy('staff_id').execute();
      };
      const toMatch = (row: {
        id: string;
        staff_id: string | null;
        first_name: string | null;
        last_name: string | null;
      }) => ({
        id: row.id,
        staffId: text(row.staff_id),
        firstName: text(row.first_name),
        lastName: text(row.last_name),
      });
      const elsewhere = await sql<{ found: boolean }>`
        select staff_duplicate_elsewhere(
          ${input.firstName}, ${input.lastName}, ${input.birthDate}::date, ${input.phone}
        ) as found
      `.execute(transaction);
      // A phone of another staff record is refused on Save (task 3.6b-1):
      // named in the branch, told for another branch (as the UID refusal).
      // No phone typed: no phone is compared (owner, 7 November 2026).
      const phone = input.phone;
      const samePhone = phone === null ? undefined : (await matches('phone'))[0];
      const phoneElsewhere =
        phone !== null &&
        samePhone === undefined &&
        (await this.phoneElsewhere(transaction, phone));
      const relative =
        phone === null ? { exists: false } : await this.relativeOfPhone(transaction, access, phone);
      return {
        sameNameAndBirth: (await matches('name')).map(toMatch),
        elsewhere: elsewhere.rows[0]?.found === true,
        phoneTaken:
          samePhone !== undefined
            ? { match: toMatch(samePhone) }
            : phoneElsewhere
              ? { match: null }
              : null,
        relative: relative.here ?? null,
        relativeElsewhere: relative.here === undefined && relative.exists,
      };
    });
  }

  /** Whether a staff record not linked to a branch of the transaction holds the phone (0063). */
  private async phoneElsewhere(transaction: Transaction, phone: string): Promise<boolean> {
    const found = await sql<{ found: boolean }>`
      select staff_phone_elsewhere(${phone}) as found
    `.execute(transaction);
    return found.rows[0]?.found === true;
  }

  /**
   * The relative whose main phone this is (task 3.6b-1): named with its email
   * when it is linked live in the branch of the request; otherwise only
   * whether one exists, by `relative_by_phone` of 0036 (archived included).
   */
  async relativeOfPhone(
    transaction: Transaction,
    access: Access,
    phone: string,
  ): Promise<{ here?: { fullName: string; email: string | null }; exists: boolean }> {
    const here = await transaction
      .selectFrom('relatives')
      .select(['full_name', 'email'])
      .where('phone', '=', phone)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('student_relatives as l')
            .select('l.id')
            .whereRef('l.relative_id', '=', 'relatives.id')
            .where('l.branch_id', '=', branchOf(access))
            .where('l.unlinked_at', 'is', null),
        ),
      )
      .executeTakeFirst();
    if (here !== undefined) {
      return { here: { fullName: here.full_name, email: here.email }, exists: true };
    }
    const held = await sql<{ id: string }>`select id from relative_by_phone(${phone})`.execute(
      transaction,
    );
    return { exists: held.rows.length > 0 };
  }

  /**
   * A phone of another staff record, archived and left included, is refused
   * (`edge/people-roles-accounts`, re-hire row: "A phone that belongs to
   * another staff record is refused and that record is shown"; task 3.6b-1).
   * Read under the phone's lock, which every staff phone write takes;
   * `staff_phone_idx` stays the guard.
   */
  private async refusePhoneTaken(
    transaction: Transaction,
    phone: string | null,
    self: string | null,
  ): Promise<void> {
    if (phone === null) {
      return;
    }
    let query = transaction
      .selectFrom('staff')
      .select(['id', 'first_name', 'last_name'])
      .where('phone', '=', phone);
    if (self !== null) {
      query = query.where('id', '<>', self);
    }
    const here = await query.executeTakeFirst();
    if (here === undefined && !(await this.phoneElsewhere(transaction, phone))) {
      return;
    }
    throw new ApiException('staff_phone_taken', 409, undefined, [
      {
        path: 'phone',
        code: 'staff_phone_taken',
        message: 'The phone belongs to another staff record.',
        ...(here === undefined
          ? {}
          : {
              recordId: here.id,
              staffName: listName({
                firstName: here.first_name ?? '',
                lastName: here.last_name ?? '',
              }).trim(),
            }),
      },
    ]);
  }

  /**
   * A new person in the branch of the request, which is the main branch
   * (decision 19). The staff ID is taken from the counter of the year of the
   * admission date in the same transaction; the first status row is `active`
   * from the admission date (decision 4). The record is inserted before its
   * link and read back after it (owner's answer 2).
   */
  create(access: Access, typed: StaffRecord, requestId: string): Promise<StaffDetail> {
    return this.refusing(() =>
      this.transactions.run(access.branchIds, async (transaction) => {
        const id = await this.createIn(transaction, access, typed, requestId);
        return this.readDetail(transaction, access, id);
      }),
    );
  }

  /**
   * The body of `create` on a given transaction, without its refusal
   * wrapper (task 9.4h: the staff import runs it for each row in a savepoint,
   * with `refusing` around it, and names the import in the entry). Answers
   * the id of the new record.
   */
  async createIn(
    transaction: Transaction,
    access: Access,
    typed: StaffRecord,
    requestId: string,
    importId?: string,
  ): Promise<string> {
    const branchId = branchOf(access);
    let record = typed;
    moveStartsOn(false, record.departmentStartsOn);
    await this.checkDivisions(transaction, record.divisions);
    // The phone's lock before any read of it (task 3.6b-1): a refusal of
    // a taken phone, the relative's email, and the mark's entries.
    await lockPhones(transaction, [record.phone]);
    await this.refusePhoneTaken(transaction, record.phone, null);
    // A relative's main phone makes the new staff member the same person;
    // the relative's email is taken when none is typed, the names are
    // typed (decision 6, Look first).
    const relative =
      record.phone === null
        ? undefined
        : (await this.relativeOfPhone(transaction, access, record.phone)).here;
    if (record.email === null && relative !== undefined && relative.email !== null) {
      record = { ...record, email: relative.email };
    }
    // Without an admission date (owner, 7 November 2026) the staff ID takes the
    // year, and the first status row the date, of the day the record is created
    // in the branch's time zone (decided without the owner).
    const firstDay = record.admissionDate ?? (await this.todayIn(transaction, branchId));
    const year = Number(firstDay.slice(0, 4));
    const staffId = staffIdOf(year, await takeStaffNumber(transaction, year));
    const found = await sql<{ id: string }>`select uuidv7() as id`.execute(transaction);
    const id = found.rows[0]?.id;
    if (id === undefined) {
      throw new Error('No id for the new staff record.');
    }
    await transaction
      .insertInto('staff')
      .values({ id, kind: 'person', staff_id: staffId, ...columnsOf(record) })
      .execute();
    await transaction
      .insertInto('staff_branches')
      .values({ staff_id: id, branch_id: branchId, is_main: true })
      .execute();
    await this.writeDivisions(transaction, id, [], record.divisions);
    await transaction
      .insertInto('staff_statuses')
      .values({ staff_id: id, status: 'active', valid_from: firstDay })
      .execute();
    // A new record held no mark before its insert.
    const marks = changesBetween(
      { byRelative: new Map() },
      await marksOf(transaction, { staffIds: [id] }),
    );
    await this.audit.record(transaction, {
      branchId,
      actorId: access.accountId,
      assignmentId: access.assignmentId,
      personId: id,
      action: 'staff.create',
      record: { type: 'staff', id },
      newValue: {
        staffId,
        ...fieldsOf(this.rowOf(record), sortDivisions(record.divisions)),
        ...(importId === undefined ? {} : { importId }),
      },
      ...(marks.length === 0 ? {} : { details: staffMarkDetail(marks, id) }),
      requestId,
    });
    await recordMarkChanges(transaction, this.audit, access, marks, 'staff_created', requestId);
    return id;
  }

  /**
   * Changes the record. The Academic Vice Principal changes name, phone and
   * email only; every other field is the Super Admin's, decided from every
   * current assignment, and the audit entry names the assignment that allowed
   * it (decision 2). A correction of the admission date keeps the staff ID
   * and the status rows (decision 7).
   */
  edit(access: Access, id: string, record: StaffRecord, requestId: string): Promise<StaffDetail> {
    const branchId = branchOf(access);
    return this.refusing(() =>
      this.transactions.run(access.branchIds, async (transaction) => {
        // Task 3.4c, decision 6: a teacher move takes the lock of department
        // moves before any row lock, decided from the department read without
        // one; the locked read must agree on what the edit asks of the
        // department (decision 9; task 3.6b-3, a move, a change of a plan or a
        // cancel). Only a Super Admin moves, so nobody else takes the lock
        // (permission review, nit 5); the read sees no record of another
        // branch, which the lock answers 404.
        const mayMove = superAdminOf(access) !== undefined;
        const academicId = await this.academicDivisionId(transaction);
        const asked = academicDepartmentOf(record.divisions, academicId);
        const today = await todayOf(transaction, branchId);
        const unlockedRow = await this.academicColumnsOf(transaction, id, academicId);
        const unlocked = academicChangeOf(unlockedRow, asked, record.departmentStartsOn, today);
        const lockedForMove = mayMove && unlocked.kind !== 'none';
        if (lockedForMove) {
          await lockDepartmentMoves(transaction);
        }
        const row = await this.lockPerson(transaction, id);
        const divisions = await this.divisionsOf(transaction, id);
        const stored = await this.academicColumnsOf(transaction, id, academicId);
        const change = academicChangeOf(stored, asked, record.departmentStartsOn, today);
        if (
          mayMove &&
          !sameChange({ row: unlockedRow, change: unlocked }, { row: stored, change }, today)
        ) {
          throw new ApiException('staff_changed', 409);
        }
        const planned = stored === undefined ? null : departmentInForce(stored, today).move;
        const before = fieldsOf(row, sortDivisions(divisions));
        const { departmentStartsOn, ...fields } = record;
        const after: StaffFields = { ...fields, divisions: sortDivisions(record.divisions) };
        const changes = changesOf({ ...before }, { ...after });
        if (change.kind === 'none' && changes === null) {
          // A start date is sent with a move only (task 3.4c, decision 2); the
          // planned one may come back with an edit that keeps the plan.
          moveStartsOn(false, change.stray ? departmentStartsOn : null);
          return this.readDetail(transaction, access, id);
        }
        const contactOnly =
          change.kind === 'none' &&
          changes !== null &&
          Object.keys(changes.newValue).every((key) =>
            (STAFF_CONTACT_FIELDS as readonly string[]).includes(key),
          );
        const assignmentId = contactOnly ? access.assignmentId : superAdminOf(access);
        if (assignmentId === undefined) {
          throw new ApiException('permission_denied', 403);
        }
        // A start date is sent with a move only (task 3.4c, decision 2), after
        // the permission: a move is the Super Admin's. A cancel has none.
        const startsOn = moveStartsOn(
          change.kind === 'move',
          change.kind === 'none' && !change.stray ? null : departmentStartsOn,
        );
        const emailChanged = changes !== null && 'email' in changes.newValue;
        if (emailChanged && !(await this.mayChangeEmail(transaction, access, row.account_id))) {
          throw new ApiException('permission_denied', 403);
        }
        const added = record.divisions.filter(
          (division) =>
            !divisions.some(
              (old) =>
                old.divisionId === division.divisionId &&
                old.departmentId === division.departmentId,
            ),
        );
        await this.checkDivisions(transaction, added);
        // A changed phone (task 3.6b-1): its lock for the old and the new
        // phone, the refusal of a taken one, and the mark before the write.
        const phoneChanged = changes !== null && 'phone' in changes.newValue;
        if (phoneChanged) {
          await lockPhones(transaction, [row.phone, record.phone]);
          await this.refusePhoneTaken(transaction, record.phone, id);
        }
        const marksBefore = phoneChanged ? await marksOf(transaction, { staffIds: [id] }) : null;
        // `edge/people-roles-accounts`, row 15 (task 3.4c): a move carries a
        // start date and is refused while a load would have the teacher outside
        // the subject's department; the profile's own check comes at the commit.
        // A cancel (task 3.6b-3) is a move back from today.
        if (startsOn !== null) {
          await checkMoveStart(transaction, branchId, startsOn);
          await refuseMoveLoads(transaction, branchId, {
            teacherId: id,
            departmentId: asked ?? null,
            startsOn,
          });
        } else if (change.kind === 'cancel') {
          await refuseMoveLoads(transaction, branchId, {
            teacherId: id,
            departmentId: change.departmentId,
            startsOn: today,
          });
        }
        await transaction
          .updateTable('staff')
          .set(columnsOf(record))
          .where('id', '=', id)
          .execute();
        await this.writeDivisions(transaction, id, divisions, record.divisions);
        // An edit that makes the phone a relative's changes the mark only
        // (decision 7).
        const marks =
          marksBefore === null
            ? []
            : changesBetween(marksBefore, await marksOf(transaction, { staffIds: [id] }));
        // Task 3.6b-3: the department in force until the start date is kept
        // beside it, and a cancel gives it back.
        if (stored !== undefined && asked !== undefined && change.kind !== 'none') {
          await transaction
            .updateTable('staff_divisions')
            .set(departmentColumnsAfter(stored, change.departmentId, startsOn, today))
            .where('staff_id', '=', id)
            .where('division_id', '=', academicId)
            .execute();
        }
        if (emailChanged && row.account_id !== null) {
          // A link of the reset by email to the old address never works
          // (task 2.3c-2, decisions 6 and 11 of pull request #66).
          await closeOpenResetLinks(
            transaction,
            row.account_id,
            await transactionMoment(transaction),
          );
        }
        await this.audit.record(transaction, {
          branchId,
          actorId: access.accountId,
          assignmentId,
          personId: id,
          action: 'staff.edit',
          record: { type: 'staff', id },
          // A change or a cancel of a planned move names the start date it had.
          oldValue:
            planned === null || change.kind === 'none'
              ? (changes?.oldValue ?? {})
              : { ...changes?.oldValue, departmentStartsOn: planned.startsOn },
          newValue: {
            ...changes?.newValue,
            ...(startsOn === null ? {} : { departmentStartsOn: startsOn }),
            ...(change.kind === 'cancel' ? { departmentMoveCancelled: true } : {}),
          },
          ...(marks.length === 0 ? {} : { details: staffMarkDetail(marks, id) }),
          requestId,
        });
        await recordMarkChanges(
          transaction,
          this.audit,
          access,
          marks,
          'staff_phone',
          requestId,
          assignmentId,
        );
        return this.readDetail(transaction, access, id);
      }),
    );
  }

  /**
   * Whether the caller may change the email of a record (task 2.3c-2,
   * decision 4 of pull request #66, Look first): since the email opens the
   * account through the reset by email, nobody changes the email of their own
   * record, and the Academic Vice Principal changes it only on a record
   * whose account they may lock and reset (`reachingAssignment`, the rule of
   * 2.3c-1), or that has no account. The record is locked first, so a role
   * given at the same moment (which locks the record too) is seen or waits.
   * Only the yes or no leaves the server.
   */
  private async mayChangeEmail(
    transaction: Transaction,
    access: Access,
    accountId: string | null,
  ): Promise<boolean> {
    if (accountId === null) {
      return true;
    }
    if (accountId === access.accountId) {
      return false;
    }
    return (await reachingAssignment(transaction, access, accountId, branchOf(access))) !== null;
  }

  /** Subjects with the grades taught and the languages of instruction (`04`; edge, Who can act). */
  teaching(
    access: Access,
    id: string,
    teaching: StaffTeaching,
    requestId: string,
  ): Promise<StaffDetail> {
    return this.refusing(() =>
      this.transactions.run(access.branchIds, async (transaction) => {
        await this.teachingIn(transaction, access, id, teaching, requestId);
        return this.readDetail(transaction, access, id);
      }),
    );
  }

  /**
   * The body of `teaching` on a given transaction (task 9.4h: the staff
   * import sets the subjects and languages of each new record with it).
   */
  async teachingIn(
    transaction: Transaction,
    access: Access,
    id: string,
    teaching: StaffTeaching,
    requestId: string,
  ): Promise<void> {
    const branchId = branchOf(access);
    await this.lockPerson(transaction, id);
    const before = await this.teachingOf(transaction, id);
    const after = {
      subjects: [...teaching.subjects].sort((a, b) => a.subjectId.localeCompare(b.subjectId)),
      languages: [...teaching.languages].sort(),
    };
    const changes = changesOf({ ...before }, { ...after });
    if (changes === null) {
      return;
    }
    const added = after.subjects.filter(
      (subject) => !before.subjects.some((old) => old.subjectId === subject.subjectId),
    );
    // FOR SHARE: a subject edit at the same moment locks the subject FOR
    // UPDATE and then asks who teaches it (`refuseTeachersOutside`).
    for (const subject of after.subjects) {
      const found = await transaction
        .selectFrom('subjects')
        .select(['archived_at'])
        .where('id', '=', subject.subjectId)
        .forShare()
        .executeTakeFirst();
      if (found === undefined) {
        throw notFound();
      }
      if (found.archived_at !== null && added.includes(subject)) {
        throw refused('subject_archived');
      }
    }
    for (const old of before.subjects) {
      const kept = after.subjects.find((subject) => subject.subjectId === old.subjectId);
      if (kept === undefined) {
        await transaction
          .deleteFrom('staff_subjects')
          .where('staff_id', '=', id)
          .where('subject_id', '=', old.subjectId)
          .execute();
      } else if (JSON.stringify(kept.grades) !== JSON.stringify(old.grades)) {
        await transaction
          .updateTable('staff_subjects')
          .set({ grades: kept.grades })
          .where('staff_id', '=', id)
          .where('subject_id', '=', old.subjectId)
          .execute();
      }
    }
    for (const subject of added) {
      await transaction
        .insertInto('staff_subjects')
        .values({ staff_id: id, subject_id: subject.subjectId, grades: subject.grades })
        .execute();
    }
    for (const language of after.languages.filter((l) => !before.languages.includes(l))) {
      await transaction.insertInto('staff_languages').values({ staff_id: id, language }).execute();
    }
    for (const language of before.languages.filter((l) => !after.languages.includes(l))) {
      await transaction
        .deleteFrom('staff_languages')
        .where('staff_id', '=', id)
        .where('language', '=', language)
        .execute();
      await refuseTutorLanguageHeld(transaction, id, language);
    }
    await this.audit.record(transaction, {
      branchId,
      actorId: access.accountId,
      assignmentId: access.assignmentId,
      personId: id,
      action: 'staff.teaching',
      record: { type: 'staff', id },
      oldValue: changes.oldValue,
      newValue: changes.newValue,
      requestId,
    });
  }

  /**
   * The main and further branches of a person: the Super Admin only, decided
   * from every current assignment. The links of other branches are rows of
   * those branches, so this route runs with every branch (decision 18, as the
   * Super Admin "Sees all branches", `02`); the record must be linked to the
   * branch of the request, and every branch named must exist.
   */
  setBranches(
    access: Access,
    id: string,
    branches: StaffBranches,
    requestId: string,
  ): Promise<StaffDetail> {
    const branchId = branchOf(access);
    const superAdmin = superAdminOf(access);
    if (superAdmin === undefined) {
      throw new ApiException('permission_denied', 403);
    }
    return this.refusing(async () => {
      const every = await this.readingBranches(access);
      const named = [branches.mainBranchId, ...branches.furtherBranchIds];
      if (named.some((branch) => !every.includes(branch))) {
        throw notFound();
      }
      return this.transactions.run(every, async (transaction) => {
        await this.lockLinked(transaction, id, branchId);
        const links = await transaction
          .selectFrom('staff_branches')
          .select(['branch_id', 'is_main'])
          .where('staff_id', '=', id)
          .orderBy('branch_id')
          .forUpdate()
          .execute();
        const before = {
          mainBranchId: links.find((link) => link.is_main)?.branch_id ?? null,
          furtherBranchIds: links.filter((link) => !link.is_main).map((link) => link.branch_id),
        };
        const after = {
          mainBranchId: branches.mainBranchId,
          furtherBranchIds: [...branches.furtherBranchIds].sort(),
        };
        const changes = changesOf({ ...before }, { ...after });
        if (changes !== null) {
          // The old main one first, so that the index of one main branch holds after each statement.
          await transaction
            .updateTable('staff_branches')
            .set({ is_main: false })
            .where('staff_id', '=', id)
            .where('is_main', '=', true)
            .where('branch_id', '<>', after.mainBranchId)
            .execute();
          await transaction
            .deleteFrom('staff_branches')
            .where('staff_id', '=', id)
            .where('branch_id', 'not in', named)
            .execute();
          // A branch the person no longer works in keeps no hours from
          // tomorrow in its time zone: they would block the hours of the
          // others (task 2.2b, pull request #57, decision 11).
          for (const removed of links.filter((link) => !named.includes(link.branch_id))) {
            const from = nextDay(await this.todayIn(transaction, removed.branch_id));
            const ended = await endAvailability(transaction, id, removed.branch_id, from);
            if (ended.length > 0) {
              await this.audit.record(transaction, {
                branchId: removed.branch_id,
                actorId: access.accountId,
                assignmentId: superAdmin,
                personId: id,
                action: 'staff.availability_end',
                record: { type: 'staff', id },
                oldValue: ended.map((entry) => ({
                  id: entry.id,
                  from: entry.validFrom,
                  until: entry.validUntil,
                })),
                newValue: ended.map((entry) => ({ id: entry.id, until: entry.ends })),
                reason: 'branch_removed',
                requestId,
              });
              // Task 5.5a-3b-1 (spec review must-fix 3): the drafts of the
              // removed branch, in the years from the day the hours end.
              await markDraftsOutOfDate(transaction, this.audit, {
                branchId: removed.branch_id,
                action: 'staff.availability_end',
                recordId: id,
                dates: [{ from, until: null }],
                actorId: access.accountId,
                assignmentId: superAdmin,
                requestId,
              });
            }
          }
          for (const branch of named) {
            const main = branch === after.mainBranchId;
            const link = links.find((old) => old.branch_id === branch);
            if (link === undefined) {
              await transaction
                .insertInto('staff_branches')
                .values({ staff_id: id, branch_id: branch, is_main: main })
                .execute();
            } else if (main && !link.is_main) {
              await transaction
                .updateTable('staff_branches')
                .set({ is_main: true })
                .where('staff_id', '=', id)
                .where('branch_id', '=', branch)
                .execute();
            }
          }
          await this.audit.record(transaction, {
            branchId,
            actorId: access.accountId,
            assignmentId: superAdmin,
            personId: id,
            action: 'staff.branches',
            record: { type: 'staff', id },
            oldValue: changes.oldValue,
            newValue: changes.newValue,
            requestId,
          });
        }
        return this.readDetail(transaction, access, id, false);
      });
    });
  }

  /**
   * A status from a date, today or later in the main branch's time zone
   * (decision 4): the Super Admin only. A change planned after today is taken
   * back (its range made empty) and replaced; no row grows (correction 6).
   * `left` ends the roles of the linked account at 00:00 of its date, each at
   * its own start when that is later, and keeps the ends it replaced; taking
   * a planned `left` back puts them back (decision 15). Nobody sets their own
   * record to inactive or left (correction 5).
   */
  setStatus(
    access: Access,
    id: string,
    change: StaffStatusChange,
    requestId: string,
  ): Promise<StaffStatusAnswer> {
    const branchId = branchOf(access);
    const superAdmin = superAdminOf(access);
    if (superAdmin === undefined) {
      throw new ApiException('permission_denied', 403);
    }
    return this.refusing(async () => {
      const every = await this.readingBranches(access);
      return this.transactions.run(every, async (transaction) => {
        // The Super Admin count first, then the record (task 2.3a, finding 4
        // of the plan review): the role end of the account section takes them
        // in the same order.
        await lockSuperAdmins(transaction);
        const row = await this.lockLinked(transaction, id, branchId);
        if (row.account_id === access.accountId && change.status !== 'active') {
          throw refused('own_status');
        }
        const main = await transaction
          .selectFrom('staff_branches')
          .innerJoin('branches', 'branches.id', 'staff_branches.branch_id')
          .select('branches.time_zone')
          .where('staff_branches.staff_id', '=', id)
          .where('staff_branches.is_main', '=', true)
          .executeTakeFirstOrThrow();
        // One moment for the code and for `assignments_end_guard` (code round
        // 1 of #62, finding 5).
        const now = await transactionMoment(transaction);
        const today = schoolDateOf(now, main.time_zone);
        const rows: StoredStatusRow[] = (
          await transaction
            .selectFrom('staff_statuses')
            .select(['id', 'status', 'valid_from', 'valid_until'])
            .where('staff_id', '=', id)
            .orderBy('valid_from')
            .orderBy('id')
            .forUpdate()
            .execute()
        ).map((stored) => ({
          id: stored.id,
          status: stored.status as StaffStatus,
          validFrom: stored.valid_from,
          validUntil: stored.valid_until,
        }));
        const plan = planStatusChange(rows, change, today);
        if ('refusal' in plan) {
          throw refused(plan.refusal);
        }
        // A re-hire (task 2.3a, decision 7).
        const rehire = rehires(rows, change, today);
        const before = await activeSuperAdmins(transaction, now);
        // A person who stays or becomes employed keeps a profile that fits the
        // subjects as they are now: a subject's department or grades may have
        // changed while the person had left, which the subject edit does not
        // count (the spec review of pull request #53, must-fix 1). The same
        // holds for its divisions and departments, which an archive may have
        // closed while the person had left; they are read FOR SHARE against
        // an archive at the same moment (code round 1, finding 1).
        if (change.status !== 'left') {
          await this.checkSubjectsFit(transaction, id);
          await this.checkDivisions(transaction, await this.divisionsOf(transaction, id));
        }
        for (const cut of plan.cuts) {
          await transaction
            .updateTable('staff_statuses')
            .set({ valid_until: cut.validUntil })
            .where('id', '=', cut.id)
            .execute();
        }
        const inserted: { id: string; status: StaffStatus; validFrom: string }[] = [];
        for (const write of plan.writes) {
          const written = await transaction
            .insertInto('staff_statuses')
            .values({
              staff_id: id,
              status: write.status,
              valid_from: write.validFrom,
              valid_until: write.validUntil,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          inserted.push({ id: written.id, status: write.status, validFrom: write.validFrom });
        }
        // The follows of the whole status change, sent once after the last
        // (task 5.5c-3b, decision 1 and spec review must-fix 2).
        const follows: TutorFollow[] = [];
        // Taken-back `left` rows give their roles back.
        for (const withdrawn of plan.withdrawn.filter((taken) => taken.status === 'left')) {
          follows.push(
            ...(await this.restoreRoleEnds(transaction, access, superAdmin, {
              staffId: id,
              statusId: withdrawn.id,
              dateStart: await startOfDate(transaction, withdrawn.validFrom, main.time_zone),
              requestId,
            })),
          );
        }
        const left = inserted.find((written) => written.status === 'left');
        if (left !== undefined && row.account_id !== null) {
          follows.push(
            ...(await this.endRoles(transaction, access, superAdmin, {
              staffId: id,
              accountId: row.account_id,
              statusId: left.id,
              dateStart: await startOfDate(transaction, left.validFrom, main.time_zone),
              requestId,
            })),
          );
        }
        // "The system refuses to ... remove the last active Super Admin": a
        // status that leaves none is refused (task 2.3a, decision 5).
        if (before > 0 && (await activeSuperAdmins(transaction, now)) === 0) {
          throw refused('last_super_admin');
        }
        // Task 5.5c-3b: the notice and the mark of every Tutor lesson the
        // status change moved, once.
        const notices = await sendTutorChanges(
          transaction,
          this.notifications,
          tutorChanges(follows),
        );
        let slip: FirstPasswordSlip | null = null;
        if (rehire && row.account_id !== null) {
          const password = await this.passwordResets.forRehire(transaction, {
            accountId: row.account_id,
            by: access.accountId,
            validFrom: await startOfDate(transaction, change.from, main.time_zone),
            actingAssignmentId: superAdmin,
            personId: id,
            requestId,
          });
          const account = await transaction
            .selectFrom('accounts')
            .select('login')
            .where('id', '=', row.account_id)
            .executeTakeFirstOrThrow();
          slip = {
            firstName: text(row.first_name),
            lastName: text(row.last_name),
            login: account.login,
            password: password.password,
            validUntil: password.validUntil.toISOString(),
          };
        }
        await this.audit.record(transaction, {
          branchId,
          actorId: access.accountId,
          assignmentId: superAdmin,
          personId: id,
          action: 'staff.status',
          record: { type: 'staff', id },
          oldValue: { statuses: rows.map(statusValue) },
          newValue: { status: change.status, from: change.from },
          details: {
            cut: plan.cuts.map((cut) => cut.id),
            withdrawn: plan.withdrawn.map((taken) => taken.id),
            written: inserted.map((written) => written.id),
            ...(notices.marked > 0 ? { notices: { ...notices } } : {}),
          },
          requestId,
        });
        return { ...(await this.readDetail(transaction, access, id)), slip };
      });
    });
  }

  /**
   * The identity fields for a reader who sees them hidden, the Principal
   * (decision 9; edge, Personal data: "the Principal sees them hidden, with a
   * logged show"). Every show is an audit entry.
   */
  identity(access: Access, id: string, requestId: string): Promise<StaffIdentity> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const row = await this.readPerson(transaction, id);
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        assignmentId: access.assignmentId,
        personId: id,
        action: 'staff.identity_shown',
        record: { type: 'staff', id },
        requestId,
      });
      return { birthDate: row.birth_date, jshshir: row.jshshir };
    });
  }

  // ---------------------------------------------------------------------------

  /** The database's refusals of a staff change as coded ones (also used by the staff import, task 9.4h). */
  refusing<T>(work: () => Promise<T>): Promise<T> {
    return refusingDuplicates(() => refusingConstraints(work, STAFF_REFUSALS), STAFF_UNIQUE_FIELDS);
  }

  /** A record as `fieldsOf` reads it, for the audit entry of a create. */
  private rowOf(record: StaffRecord): StaffRow {
    return {
      id: '',
      staff_id: null,
      account_id: null,
      ...columnsOf(record),
    };
  }

  private async readPerson(transaction: Transaction, id: string): Promise<StaffRow> {
    const row = await transaction
      .selectFrom('staff')
      .select(STAFF_COLUMNS)
      .where('id', '=', id)
      .where('kind', '=', 'person')
      .executeTakeFirst();
    if (row === undefined) {
      throw notFound();
    }
    return row;
  }

  /** The record, locked; 404 when it is not visible in the branch of the request. */
  private async lockPerson(transaction: Transaction, id: string): Promise<StaffRow> {
    const row = await transaction
      .selectFrom('staff')
      .select(STAFF_COLUMNS)
      .where('id', '=', id)
      .where('kind', '=', 'person')
      .forUpdate()
      .executeTakeFirst();
    if (row === undefined) {
      throw notFound();
    }
    return row;
  }

  /**
   * The record, locked, for a route that reads with every branch: 404 unless
   * it is linked to the branch of the request, as for every other reader.
   */
  private async lockLinked(
    transaction: Transaction,
    id: string,
    branchId: string,
  ): Promise<StaffRow> {
    const linked = await transaction
      .selectFrom('staff_branches')
      .select('staff_id')
      .where('staff_id', '=', id)
      .where('branch_id', '=', branchId)
      .executeTakeFirst();
    if (linked === undefined) {
      throw notFound();
    }
    return this.lockPerson(transaction, id);
  }

  /**
   * Each named division and department, read FOR SHARE: an archive at the same
   * moment locks it FOR UPDATE and then asks who is in it, so one of the two
   * waits for the other (finding 4 of the spec review). An unknown id is 404,
   * an archived one refused.
   */
  private async checkDivisions(transaction: Transaction, divisions: StaffDivisions): Promise<void> {
    for (const division of divisions) {
      const found = await transaction
        .selectFrom('divisions')
        .select(['archived_at'])
        .where('id', '=', division.divisionId)
        .forShare()
        .executeTakeFirst();
      if (found === undefined) {
        throw notFound();
      }
      if (found.archived_at !== null) {
        throw refused('division_archived');
      }
      if (division.departmentId !== null) {
        const department = await transaction
          .selectFrom('departments')
          .select(['archived_at', 'division_id'])
          .where('id', '=', division.departmentId)
          .forShare()
          .executeTakeFirst();
        if (department === undefined || department.division_id !== division.divisionId) {
          throw notFound();
        }
        if (department.archived_at !== null) {
          throw refused('department_archived');
        }
      }
    }
  }

  /**
   * The subjects of a person still in the person's Academic department, with
   * grades the subject has (`04`). Each subject is read FOR SHARE: a subject
   * edit at the same moment locks it FOR UPDATE and then counts who has not
   * left, so one of the two waits for the other and sees its result.
   */
  private async checkSubjectsFit(transaction: Transaction, id: string): Promise<void> {
    const own = await transaction
      .selectFrom('staff_subjects')
      .select(['subject_id', 'grades'])
      .where('staff_id', '=', id)
      .orderBy('subject_id')
      .execute();
    if (own.length === 0) {
      return;
    }
    const academic = await transaction
      .selectFrom('staff_divisions')
      .innerJoin('divisions', 'divisions.id', 'staff_divisions.division_id')
      .select('staff_divisions.department_id')
      .where('staff_divisions.staff_id', '=', id)
      .where('divisions.built_in', '=', true)
      .executeTakeFirst();
    for (const row of own) {
      const subject = await transaction
        .selectFrom('subjects')
        .select(['department_id', 'grades'])
        .where('id', '=', row.subject_id)
        .forShare()
        .executeTakeFirstOrThrow();
      // Task 9.4e, decision 1: a subject taught only in grades 0–4 may come from any department.
      if (subject.department_id !== academic?.department_id && !primaryGradesOnly(row.grades)) {
        throw refused('subject_outside_department');
      }
      if (row.grades.some((grade) => !subject.grades.includes(grade))) {
        throw refused('grade_not_in_subject');
      }
    }
  }

  /** The built-in Academic division (`03`, Divisions: "Academic is built in"). */
  private async academicDivisionId(transaction: Transaction): Promise<string> {
    const found = await transaction
      .selectFrom('divisions')
      .select('id')
      .where('built_in', '=', true)
      .executeTakeFirstOrThrow();
    return found.id;
  }

  /** The department columns of the person's Academic division, `undefined` without it. */
  private async academicColumnsOf(
    transaction: Transaction,
    id: string,
    academicId: string,
  ): Promise<DepartmentColumns | undefined> {
    return transaction
      .selectFrom('staff_divisions')
      .select(['department_id', 'department_since', 'department_before', 'department_before_since'])
      .where('staff_id', '=', id)
      .where('division_id', '=', academicId)
      .executeTakeFirst();
  }

  private async divisionsOf(transaction: Transaction, id: string): Promise<StaffDivisions> {
    return (
      await transaction
        .selectFrom('staff_divisions')
        .select(['division_id', 'department_id', 'is_main'])
        .where('staff_id', '=', id)
        .execute()
    ).map((row) => ({
      divisionId: row.division_id,
      departmentId: row.department_id,
      main: row.is_main,
    }));
  }

  /** Writes the divisions of a record from what it had to what is asked; the main one moves last. */
  private async writeDivisions(
    transaction: Transaction,
    id: string,
    before: StaffDivisions,
    after: StaffDivisions,
  ): Promise<void> {
    for (const old of before) {
      const kept = after.find((division) => division.divisionId === old.divisionId);
      if (kept === undefined) {
        await transaction
          .deleteFrom('staff_divisions')
          .where('staff_id', '=', id)
          .where('division_id', '=', old.divisionId)
          .execute();
      } else if (old.main && !kept.main) {
        await transaction
          .updateTable('staff_divisions')
          .set({ is_main: false, department_id: kept.departmentId })
          .where('staff_id', '=', id)
          .where('division_id', '=', old.divisionId)
          .execute();
      }
    }
    for (const division of after) {
      const old = before.find((row) => row.divisionId === division.divisionId);
      if (old === undefined) {
        await transaction
          .insertInto('staff_divisions')
          .values({
            staff_id: id,
            division_id: division.divisionId,
            department_id: division.departmentId,
            is_main: division.main,
          })
          .execute();
      } else if (
        old.main === division.main ? old.departmentId !== division.departmentId : division.main
      ) {
        await transaction
          .updateTable('staff_divisions')
          .set({ is_main: division.main, department_id: division.departmentId })
          .where('staff_id', '=', id)
          .where('division_id', '=', division.divisionId)
          .execute();
      }
    }
  }

  private async teachingOf(
    transaction: Transaction,
    id: string,
  ): Promise<{
    subjects: { subjectId: string; grades: number[] }[];
    languages: InstructionLanguage[];
  }> {
    const subjects = await transaction
      .selectFrom('staff_subjects')
      .select(['subject_id', 'grades'])
      .where('staff_id', '=', id)
      .orderBy('subject_id')
      .execute();
    const languages = await transaction
      .selectFrom('staff_languages')
      .select('language')
      .where('staff_id', '=', id)
      .orderBy('language')
      .execute();
    return {
      subjects: subjects.map((row) => ({ subjectId: row.subject_id, grades: row.grades })),
      languages: languages.map((row) => row.language as InstructionLanguage),
    };
  }

  /**
   * Ends the roles of the account at `end`, each at its own start when that is
   * later; an assignment that already ends earlier keeps its end
   * (correction 4). The end each had is kept to put it back. The role give
   * of the account section calls it too, for a role given before a planned
   * `left` (code round 1 of #62, finding 1).
   */
  async endRoles(
    transaction: Transaction,
    access: Access,
    superAdmin: string,
    left: {
      staffId: string;
      accountId: string;
      statusId: string;
      dateStart: Date;
      requestId: string;
    },
  ): Promise<TutorFollow[]> {
    const follows: TutorFollow[] = [];
    // An end at or before now has passed and is final (0.7a;
    // `assignments_end_guard`, db/migrations/0027): such a role keeps it.
    const now = await transactionMoment(transaction);
    const after = left.dateStart > now ? left.dateStart : now;
    const assignments = await transaction
      .selectFrom('assignments')
      .select(['id', 'valid_from', 'valid_until', 'ended_by', 'branch_id'])
      .where('account_id', '=', left.accountId)
      .where((builder) =>
        builder.or([builder('valid_until', 'is', null), builder('valid_until', '>', after)]),
      )
      .orderBy('id')
      .forUpdate()
      .execute();
    for (const assignment of assignments) {
      const end = roleEndFor(assignment.valid_from, left.dateStart);
      if (assignment.valid_until !== null && assignment.valid_until <= end) {
        // It already ends at its own start or earlier: it keeps its end.
        continue;
      }
      await transaction
        .insertInto('staff_status_role_ends')
        .values({
          status_id: left.statusId,
          staff_id: left.staffId,
          assignment_id: assignment.id,
          previous_valid_until: assignment.valid_until,
          previous_ended_by: assignment.ended_by,
        })
        .execute();
      // The class rows of a Tutor role follow its end (db/migrations/0042) and
      // are named in the entry (task 3.1a, decision 20).
      const tutorRows = await trackingTutorEnds(transaction, assignment.id, async () => {
        await transaction
          .updateTable('assignments')
          .set({ valid_until: end, ended_by: access.accountId })
          .where('id', '=', assignment.id)
          .execute();
      });
      // Task 3.6c-2: the Tutor lessons of those classes follow.
      const follow = await followTutorEnds(transaction, tutorRows);
      follows.push(follow);
      const details = {
        ...(tutorRows.length === 0 ? {} : { tutorRows }),
        ...(followChanged(follow) ? { tutorLessons: auditOf(follow) } : {}),
      };
      await this.audit.record(transaction, {
        branchId: assignment.branch_id,
        actorId: access.accountId,
        assignmentId: superAdmin,
        personId: left.staffId,
        action: 'assignment.end',
        record: { type: 'assignment', id: assignment.id },
        oldValue: { validUntil: assignment.valid_until?.toISOString() ?? null },
        newValue: { validUntil: end.toISOString() },
        ...(Object.keys(details).length === 0 ? {} : { details }),
        reason: 'staff_left',
        requestId: left.requestId,
      });
    }
    return follows;
  }

  /**
   * Puts back the ends a taken-back `left` row wrote (decision 15), where the
   * assignment still has the end that row gave it.
   */
  private async restoreRoleEnds(
    transaction: Transaction,
    access: Access,
    superAdmin: string,
    taken: { staffId: string; statusId: string; dateStart: Date; requestId: string },
  ): Promise<TutorFollow[]> {
    const follows: TutorFollow[] = [];
    const { staffId, statusId, requestId } = taken;
    const ends = await transaction
      .selectFrom('staff_status_role_ends')
      .innerJoin('assignments', 'assignments.id', 'staff_status_role_ends.assignment_id')
      .select([
        'assignments.id',
        'assignments.branch_id',
        'assignments.valid_until',
        'assignments.ended_by',
        'assignments.valid_from',
        'staff_status_role_ends.previous_valid_until',
        'staff_status_role_ends.previous_ended_by',
      ])
      .where('staff_status_role_ends.status_id', '=', statusId)
      .orderBy('assignments.id')
      .forUpdate('assignments')
      .execute();
    for (const end of ends) {
      // Only an end this row wrote and nobody changed since, and only while
      // it is still ahead: an end that has passed is final (0.7a; task 2.3a).
      const written = roleEndFor(end.valid_from, taken.dateStart);
      if (
        end.valid_until?.getTime() !== written.getTime() ||
        written <= (await transactionMoment(transaction))
      ) {
        continue;
      }
      const tutorRows = await trackingTutorEnds(transaction, end.id, async () => {
        await transaction
          .updateTable('assignments')
          .set({ valid_until: end.previous_valid_until, ended_by: end.previous_ended_by })
          .where('id', '=', end.id)
          .execute();
      });
      // Task 3.6c-2: the lessons from the old end go back to the Tutor.
      const follow = await followTutorEnds(transaction, tutorRows);
      follows.push(follow);
      const details = {
        ...(tutorRows.length === 0 ? {} : { tutorRows }),
        ...(followChanged(follow) ? { tutorLessons: auditOf(follow) } : {}),
      };
      await this.audit.record(transaction, {
        branchId: end.branch_id,
        actorId: access.accountId,
        assignmentId: superAdmin,
        personId: staffId,
        action: 'assignment.end_withdrawn',
        record: { type: 'assignment', id: end.id },
        oldValue: { validUntil: end.valid_until?.toISOString() ?? null },
        newValue: { validUntil: end.previous_valid_until?.toISOString() ?? null },
        ...(Object.keys(details).length === 0 ? {} : { details }),
        reason: 'staff_left_withdrawn',
        requestId,
      });
    }
    return follows;
  }

  /**
   * The list rows of the given records, in one read per table. The categories
   * are the roles held in the branch of the request, for every reader (task
   * 2.7c-3, decision 5).
   */
  private async items(
    transaction: Transaction,
    access: Access,
    ids: readonly string[],
  ): Promise<Omit<StaffListItem, 'account'>[]> {
    if (ids.length === 0) {
      return [];
    }
    const list = [...ids];
    const rows = await transaction
      .selectFrom('staff')
      .select([...STAFF_COLUMNS, 'photo_id'])
      .where('id', 'in', list)
      .execute();
    const links = await transaction
      .selectFrom('staff_branches')
      .innerJoin('branches', 'branches.id', 'staff_branches.branch_id')
      .select([
        'staff_branches.staff_id',
        'staff_branches.branch_id',
        'staff_branches.is_main',
        'branches.name',
        'branches.time_zone',
      ])
      .where('staff_branches.staff_id', 'in', list)
      .orderBy('staff_branches.is_main', 'desc')
      .orderBy('branches.name')
      .execute();
    const divisions = await transaction
      .selectFrom('staff_divisions')
      .select([
        'staff_id',
        'division_id',
        'department_id',
        'is_main',
        'department_since',
        'department_before',
        'department_before_since',
      ])
      .where('staff_id', 'in', list)
      .orderBy('is_main', 'desc')
      .orderBy('division_id')
      .execute();
    const subjects = await transaction
      .selectFrom('staff_subjects')
      .select(['staff_id', 'subject_id', 'grades'])
      .where('staff_id', 'in', list)
      .orderBy('subject_id')
      .execute();
    const languages = await transaction
      .selectFrom('staff_languages')
      .select(['staff_id', 'language'])
      .where('staff_id', 'in', list)
      .orderBy('language')
      .execute();
    const statuses = await transaction
      .selectFrom('staff_statuses')
      .select(['staff_id', 'status', 'valid_from', 'valid_until'])
      .where('staff_id', 'in', list)
      .whereRef('valid_until', 'is distinct from', 'valid_from')
      .orderBy('valid_from')
      .execute();
    const now = this.clock.now();
    // The department each division shows: in force today in the branch time
    // of the request (task 3.6b-3, decision 5).
    const departmentDay = await todayOf(transaction, branchOf(access));
    const categories = new Map<string, Role[]>();
    // The person's current roles in the branch of the request, for every
    // reader (`04`, Personal): a role with a branch counts in that branch
    // only, a school-wide role without one in each branch; in the order of
    // STAFF_CATEGORY_ROLES (task 2.7c-3, decision 5).
    for (const row of rows) {
      if (row.account_id !== null) {
        const held = new Set(
          (await currentAssignments(transaction, row.account_id, now))
            .filter(
              (assignment) =>
                assignment.branchId === access.branchId ||
                (assignment.branchId === null && SCHOOL_WIDE_ROLES.includes(assignment.role)),
            )
            .map((assignment) => assignment.role),
        );
        categories.set(
          row.id,
          STAFF_CATEGORY_ROLES.filter((role) => held.has(role)),
        );
      }
    }
    return rows.map((row) => {
      const own = links.filter((link) => link.staff_id === row.id);
      // Today in the main branch's time zone; a reader who does not see the
      // main branch reads it in the zone of the branch it sees.
      const zone = (own.find((link) => link.is_main) ?? own[0])?.time_zone ?? 'Asia/Tashkent';
      const today = schoolDateOf(now, zone);
      const history = statuses.filter((status) => status.staff_id === row.id);
      const current = history.find(
        (status) =>
          status.valid_from <= today && (status.valid_until === null || status.valid_until > today),
      );
      const planned = history.find((status) => status.valid_from > today);
      return {
        id: row.id,
        staffId: text(row.staff_id),
        firstName: text(row.first_name),
        lastName: text(row.last_name),
        fatherName: row.father_name,
        categories: categories.get(row.id) ?? [],
        branches: own.map((link) => ({
          branchId: link.branch_id,
          name: link.name,
          main: link.is_main,
        })),
        divisions: divisions
          .filter((division) => division.staff_id === row.id)
          .map((division) => {
            const shown = departmentInForce(division, departmentDay);
            return {
              divisionId: division.division_id,
              departmentId: shown.departmentId,
              main: division.is_main,
              departmentSince: shown.since,
              departmentMove: shown.move,
            };
          }),
        subjects: subjects
          .filter((subject) => subject.staff_id === row.id)
          .map((subject) => ({ subjectId: subject.subject_id, grades: subject.grades })),
        languages: languages
          .filter((language) => language.staff_id === row.id)
          .map((language) => language.language as InstructionLanguage),
        phone: row.phone,
        status: (current?.status as StaffStatus | undefined) ?? null,
        planned:
          planned === undefined
            ? null
            : { status: planned.status as StaffStatus, from: planned.valid_from },
        photoId: row.photo_id,
      };
    });
  }

  /**
   * The record as the detail route answers it; 404 unless it is linked to the
   * branch of the request. The branches route of the Super Admin, who reads
   * every branch, answers also after it removed that link (`requireLink`).
   */
  private async readDetail(
    transaction: Transaction,
    access: Access,
    id: string,
    requireLink = true,
  ): Promise<StaffDetail> {
    const branchId = branchOf(access);
    const linked = await transaction
      .selectFrom('staff_branches')
      .select('staff_id')
      .where('staff_id', '=', id)
      .where('branch_id', '=', branchId)
      .executeTakeFirst();
    if (requireLink && linked === undefined) {
      throw notFound();
    }
    const row = await this.readPerson(transaction, id);
    const [item] = await this.items(transaction, access, [id]);
    if (item === undefined) {
      throw notFound();
    }
    const statuses = await transaction
      .selectFrom('staff_statuses')
      .select(['id', 'status', 'valid_from', 'valid_until'])
      .where('staff_id', '=', id)
      .whereRef('valid_until', 'is distinct from', 'valid_from')
      .orderBy('valid_from')
      .execute();
    const contact = superAdminOf(access) !== undefined || viceOf(access) !== undefined;
    const rights: StaffRights = {
      all: superAdminOf(access) !== undefined,
      contact,
      teaching: superAdminOf(access) !== undefined || viceOf(access) !== undefined,
      // The account section (task 2.3a, decision 4): the Super Admin, and the
      // Principal of the branch of the request.
      accounts: superAdminOf(access) !== undefined || principalOf(access) !== undefined,
      // The section "Sign-in access" (task 2.3c-1, decision 13): the three
      // readers of the area `account_access` in the branch of the request.
      accountAccess:
        superAdminOf(access) !== undefined ||
        principalOf(access) !== undefined ||
        viceOf(access) !== undefined,
      email: contact && (await this.mayChangeEmail(transaction, access, row.account_id)),
    };
    // Identity fields: the Super Admin and the Academic Vice Principal; hidden
    // for the Principal, who has a logged show (decision 9).
    const identityHidden = !rights.contact;
    return {
      ...item,
      sex: row.sex as Sex,
      birthDate: identityHidden ? null : row.birth_date,
      jshshir: identityHidden ? null : row.jshshir,
      identityHidden,
      educationLevel: row.education_level as EducationLevel | null,
      email: row.email,
      admissionDate: row.admission_date,
      contractType: row.contract_type as ContractType | null,
      contractDate: row.contract_date,
      weeklyLessons: row.weekly_lessons,
      dailyLessons: row.daily_lessons,
      statuses: statuses.map((status) => ({
        id: status.id,
        status: status.status as StaffStatus,
        from: status.valid_from,
        until: status.valid_until,
      })),
      rights,
      today: await this.todayIn(transaction, branchId),
      sameAsRelative: await this.sameAsRelative(transaction, access, id),
      classesTaught: await this.classesTaught(transaction, branchId, id),
    };
  }

  /**
   * "Classes taught, filled from the teaching load" (`04`, Teacher and staff
   * record, Academic; task 5.5c-2b, decisions 5 to 7): the rows of the
   * published version in force of each year not closed, read by
   * `taughtRows` as a Teacher's students are, in the branch of the request.
   */
  private async classesTaught(
    transaction: Transaction,
    branchId: string,
    id: string,
  ): Promise<ClassesTaught> {
    const today = await branchToday(transaction, branchId);
    const rows = await taughtRows(transaction, branchId, today, { staffId: id });
    if (rows.length === 0) {
      return [];
    }
    const yearIds = [...new Set(rows.map((row) => row.academic_year_id))];
    const classIds = [
      ...new Set(rows.flatMap((row) => (row.class_id === null ? [] : [row.class_id]))),
    ];
    const groupIds = [
      ...new Set(rows.flatMap((row) => (row.group_id === null ? [] : [row.group_id]))),
    ];
    const years = await transaction
      .selectFrom('academic_years')
      .select(['id', 'start_date', 'end_date'])
      .where('id', 'in', yearIds)
      .orderBy('start_date')
      .orderBy('id')
      .execute();
    const classes =
      classIds.length === 0
        ? []
        : await transaction
            .selectFrom('classes')
            .select(['id', 'grade', 'name'])
            .where('id', 'in', classIds)
            .execute();
    const groups =
      groupIds.length === 0
        ? []
        : await transaction
            .selectFrom('groups')
            .select(['id', 'name'])
            .where('id', 'in', groupIds)
            .execute();
    return years.map((year) => {
      const ofYear = rows.filter((row) => row.academic_year_id === year.id);
      const subjectsOf = (match: (row: (typeof rows)[number]) => boolean) =>
        [...new Set(ofYear.filter(match).map((row) => row.subject_id))].sort();
      const classEntries = classes
        .filter((one) => ofYear.some((row) => row.class_id === one.id))
        .sort(
          (a, b) => a.grade - b.grade || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        )
        .map((one) => ({
          kind: 'class' as const,
          id: one.id,
          grade: one.grade,
          name: one.name,
          subjectIds: subjectsOf((row) => row.class_id === one.id),
        }));
      const groupEntries = groups
        .filter((one) => ofYear.some((row) => row.group_id === one.id))
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
        .map((one) => ({
          kind: 'group' as const,
          id: one.id,
          grade: null,
          name: one.name,
          subjectIds: subjectsOf((row) => row.group_id === one.id),
        }));
      return {
        academicYearId: year.id,
        startDate: year.start_date,
        endDate: year.end_date,
        entries: [...classEntries, ...groupEntries],
      };
    });
  }

  /**
   * The relative that is the same person (`edge/close-relatives`, row 8),
   * read from the phones (task 3.6b-1, decision 3): for a reader holding
   * `relatives` view in the branch of the request, when that relative is
   * linked live in the branch (task 2.5b-2, decision 6).
   */
  private async sameAsRelative(
    transaction: Transaction,
    access: Access,
    id: string,
  ): Promise<StaffDetail['sameAsRelative']> {
    const reads =
      decide(
        { area: 'relatives', action: 'view', branch: 'request' },
        access.assignments,
        access.branchId,
        PERMISSIONS,
      ) !== undefined;
    if (!reads) {
      return null;
    }
    const branchId = branchOf(access);
    const relativeId = (await relativesOfStaff(transaction, [id])).get(id);
    if (relativeId === undefined) {
      return null;
    }
    const row = await transaction
      .selectFrom('relatives')
      .select(['id', 'full_name'])
      .where('id', '=', relativeId)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('student_relatives as l')
            .select('l.id')
            .whereRef('l.relative_id', '=', 'relatives.id')
            .where('l.branch_id', '=', branchId)
            .where('l.unlinked_at', 'is', null),
        ),
      )
      .executeTakeFirst();
    return row === undefined ? null : { id: row.id, fullName: row.full_name };
  }
}

/** A phone no record holds, for a query that is not run without a phone (the check). */
const NO_PHONE = '';

const STAFF_COLUMNS = [
  'id',
  'staff_id',
  'account_id',
  'first_name',
  'last_name',
  'father_name',
  'sex',
  'birth_date',
  'education_level',
  'phone',
  'email',
  'jshshir',
  'admission_date',
  'contract_type',
  'contract_date',
  'weekly_lessons',
  'daily_lessons',
] as const;

const statusValue = (row: StoredStatusRow) => ({
  status: row.status,
  from: row.validFrom,
  until: row.validUntil,
});

/**
 * The columns of the staff file, as the list shows them (`04`, "Teacher list
 * columns"): the department is the teaching one (in Academic), else that of
 * the main division; grades as numbers; the status with the planned status and
 * its first day as a date (edge cases, system behaviour: "Excel exports
 * contain real numbers and dates").
 */
function staffExportColumns(
  names: SchoolNames,
  timeZone: string,
): Record<StaffExportColumn, ExportColumn<StaffListItem>> {
  return {
    name: oneCell(
      (texts) => texts.staff.columns.name,
      // Surname first in every list and export (owner's answer to finding 27).
      (row) => listName(row),
    ),
    staffId: oneCell(
      (texts) => texts.staff.columns.staffId,
      (row) => row.staffId,
    ),
    category: oneCell(
      (texts) => texts.staff.columns.category,
      (row, texts) => joined(row.categories.map((role) => texts.roles[role])),
    ),
    branches: oneCell(
      (texts) => texts.staff.columns.branches,
      (row) => joined(row.branches.map((branch) => branch.name)),
    ),
    department: oneCell(
      (texts) => texts.staff.columns.department,
      (row, _texts, language) =>
        nameIn(
          names.departments,
          (
            row.divisions.find((division) => division.divisionId === names.academicId) ??
            row.divisions.find((division) => division.main)
          )?.departmentId,
          language,
        ),
    ),
    subjects: oneCell(
      (texts) => texts.staff.columns.subjects,
      (row, _texts, language) =>
        joined(row.subjects.map((subject) => nameIn(names.subjects, subject.subjectId, language))),
    ),
    grades: oneCell(
      (texts) => texts.staff.columns.grades,
      (row) => gradesOf(row.subjects),
    ),
    languages: oneCell(
      (texts) => texts.staff.columns.languages,
      (row, texts) => joined(row.languages.map((one) => texts.instructionLanguages[one])),
    ),
    phone: oneCell(
      (texts) => texts.staff.columns.phone,
      (row) => (row.phone === null ? null : phoneText(row.phone)),
    ),
    status: {
      headings: (texts) => [texts.staff.columns.status, texts.plannedStatus, texts.plannedFrom],
      cells: (row, texts) => [
        row.status === null ? texts.notStarted : texts.staffStatuses[row.status],
        row.planned === null ? null : texts.staffStatuses[row.planned.status],
        row.planned === null ? null : { date: row.planned.from },
      ],
    },
    // Task 11.40: the day of the last slip in the branch's time zone, as a date cell.
    lastSlip: oneCell(
      (texts) => texts.staff.columns.lastSlip,
      (row) => {
        const at = row.account?.lastSlipAt ?? null;
        return at === null ? null : { date: schoolDateOf(new Date(at), timeZone) };
      },
    ),
  };
}

/**
 * A language is removed from a person only while no class the person tutors,
 * now or planned, needs it (task 3.1a, decision 16; correction 5): checked
 * after the delete, under the record's lock, with
 * `tutor_classes_of_language` (db/migrations/0042), which sees every branch.
 * The refusal names the class when it is of the branch of the request; the
 * deferred trigger `staff_languages_tutor_held` holds the same at the commit.
 */
async function refuseTutorLanguageHeld(
  transaction: Transaction,
  staffId: string,
  language: string,
): Promise<void> {
  const found = await sql<{ class_ids: string[]; elsewhere: number }>`
    select class_ids, elsewhere from tutor_classes_of_language(${staffId}::uuid, ${language})
  `.execute(transaction);
  const held = found.rows[0];
  if (held === undefined || (held.class_ids.length === 0 && held.elsewhere === 0)) {
    return;
  }
  const classId = held.class_ids[0];
  throw new ApiException('tutor_language_held', 409, undefined, [
    {
      path: 'languages',
      code: 'tutor_language_held',
      message: 'The person tutors a class of this language.',
      ...(classId === undefined ? {} : { recordId: classId }),
    },
  ]);
}
