import { Injectable } from '@nestjs/common';
import {
  schoolDateOf,
  type SchoolDate,
  type TutorContact,
  type TutorContacts,
  type TutorContactsQuery,
} from '@sodiq/shared';
import { tutorRowAt } from '@sodiq/timetable-rules';
import { ApiException } from '../../http/api-exception.js';
import { transactionMoment, Transactions, type Transaction } from '../../database/transactions.js';
import type { Access } from '../access/permission.guard.js';
import { ownStaffOf } from '../journal/attendance-entry.js';
import { WHOLE_ROLES } from '../journal/journal-scope.js';
import { ownerFactsOf, ownerOn } from '../timetable/journal-owners.js';
import { readTutorRows } from '../timetable/load-facts.js';
import { notFound } from '../setup/setup-refusals.js';

const scopeRefusal = () => new ApiException('tutor_contacts_scope', 403);

const lower = (id: string) => id.toLowerCase();

/** The classes of a journal or lesson: its class, or the classes its group draws from. */
async function classesOf(
  transaction: Transaction,
  unit: { class_id: string | null; group_id: string | null },
): Promise<string[]> {
  if (unit.class_id !== null) return [lower(unit.class_id)];
  if (unit.group_id === null) return [];
  const rows = await transaction
    .selectFrom('group_classes')
    .select('class_id')
    .where('group_id', '=', unit.group_id)
    .execute();
  return rows.map((row) => lower(row.class_id));
}

/**
 * The classes among `wanted` that the person teaches (task 11.47, decision 2
 * as the plan review confirmed it): the classes of the journals they own on the
 * year's day (today in branch time, or the year's first day while the year has
 * not begun, as `taughtRows` reads the load in force; `ownerOn`, so the acting
 * teacher of a vacancy counts), a class journal of the class or a group journal
 * whose group draws from it; and the classes of the lessons recorded to them
 * today, not cancelled (a substitute is the lesson's teacher on its date). Never
 * the date shown: a class taught before a change of the load gives nothing.
 */
async function taughtAmong(
  transaction: Transaction,
  branchId: string,
  today: SchoolDate,
  staffId: string,
  wanted: readonly string[],
): Promise<Set<string>> {
  const found = new Set<string>();
  if (wanted.length === 0) return found;
  const groupRows = await transaction
    .selectFrom('group_classes')
    .select(['group_id', 'class_id'])
    .where('branch_id', '=', branchId)
    .where('class_id', 'in', wanted)
    .execute();
  const classesOfGroup = new Map<string, string[]>();
  for (const row of groupRows) {
    const list = classesOfGroup.get(lower(row.group_id)) ?? [];
    list.push(lower(row.class_id));
    classesOfGroup.set(lower(row.group_id), list);
  }
  const groupIds = [...classesOfGroup.keys()];
  const journals = await transaction
    .selectFrom('journals')
    .innerJoin('academic_years', 'academic_years.id', 'journals.academic_year_id')
    .select([
      'journals.id',
      'journals.academic_year_id',
      'journals.class_id',
      'journals.group_id',
      'journals.subject_id',
      'academic_years.start_date',
    ])
    .where('journals.branch_id', '=', branchId)
    .where('academic_years.status', '<>', 'closed')
    .where((where) =>
      where.or([
        where('journals.class_id', 'in', wanted),
        ...(groupIds.length === 0 ? [] : [where('journals.group_id', 'in', groupIds)]),
      ]),
    )
    .execute();
  const facts = await ownerFactsOf(transaction, branchId, journals);
  for (const journal of journals) {
    const start = String(journal.start_date).slice(0, 10);
    const day = today < start ? start : today;
    const owner = ownerOn(
      facts.runs.get(journal.id) ?? [],
      facts.periods.get(journal.id) ?? [],
      facts.out,
      day,
    );
    if (owner === null || owner.kind === 'none' || owner.staffId !== staffId) continue;
    if (journal.class_id !== null) found.add(lower(journal.class_id));
    if (journal.group_id !== null) {
      for (const one of classesOfGroup.get(lower(journal.group_id)) ?? []) found.add(one);
    }
  }
  const lessons = await transaction
    .selectFrom('lessons')
    .select(['class_id', 'group_id'])
    .where('branch_id', '=', branchId)
    .where('teacher_id', '=', staffId)
    .where('lesson_date', '=', today)
    .where('cancel_cause', 'is', null)
    .where((where) =>
      where.or([
        where('class_id', 'in', wanted),
        ...(groupIds.length === 0 ? [] : [where('group_id', 'in', groupIds)]),
      ]),
    )
    .execute();
  for (const lesson of lessons) {
    if (lesson.class_id !== null) found.add(lower(lesson.class_id));
    if (lesson.group_id !== null) {
      for (const one of classesOfGroup.get(lower(lesson.group_id)) ?? []) found.add(one);
    }
  }
  return found;
}

/**
 * The Tutor of the class and their phone, for the teachers of the class (task
 * 11.47; owner, 3 December 2026, approved in chat). The guard lets in the roles
 * of `tutor_contacts`; this decides the classes for the person on every request:
 * every class of the journal or lesson for the readers of staff records (Super
 * Admin, Principal, Academic Vice Principal), the classes the person teaches
 * (`taughtAmong`) for everyone else, whatever role is chosen. The Tutor is the
 * one in force (`tutorRowAt`, the reading of the Tutor lessons) now for a
 * journal and at the start of a lesson. A read: no audit entry.
 */
@Injectable()
export class TutorContactsReader {
  constructor(private readonly transactions: Transactions) {}

  read(access: Access, query: TutorContactsQuery): Promise<TutorContacts> {
    return this.transactions.run(access.branchIds, async (transaction) => {
      const branchId = access.branchIds[0];
      if (branchId === undefined) throw notFound();
      const now = await transactionMoment(transaction);
      const branch = await transaction
        .selectFrom('branches')
        .select('time_zone')
        .where('id', '=', branchId)
        .executeTakeFirstOrThrow();
      const today = schoolDateOf(now, branch.time_zone);

      let unit: { class_id: string | null; group_id: string | null };
      let moment: Date;
      if (query.journalId !== undefined) {
        const journal = await transaction
          .selectFrom('journals')
          .select(['class_id', 'group_id'])
          .where('id', '=', query.journalId)
          .where('branch_id', '=', branchId)
          .executeTakeFirst();
        if (journal === undefined) throw notFound();
        unit = journal;
        moment = now;
      } else {
        const lesson = await transaction
          .selectFrom('lessons')
          .select(['class_id', 'group_id', 'starts_at'])
          .where('id', '=', query.lessonId ?? '')
          .where('branch_id', '=', branchId)
          .executeTakeFirst();
        if (lesson === undefined) throw notFound();
        unit = lesson;
        moment = lesson.starts_at;
      }
      const classIds = await classesOf(transaction, unit);

      const wide = access.permitting.some((assignment) => WHOLE_ROLES.includes(assignment.role));
      let allowed: string[];
      if (wide) {
        allowed = classIds;
      } else {
        const staffId = await ownStaffOf(transaction, access.accountId);
        const taught =
          staffId === null
            ? new Set<string>()
            : await taughtAmong(transaction, branchId, today, staffId, classIds);
        allowed = classIds.filter((id) => taught.has(id));
      }
      if (allowed.length === 0) throw scopeRefusal();

      const classes = await transaction
        .selectFrom('classes')
        .select(['id', 'grade', 'name'])
        .where('id', 'in', allowed)
        .execute();
      const tutorRows = await readTutorRows(transaction, allowed);
      const inForce = new Map(
        allowed.map((id) => [id, tutorRowAt(tutorRows.get(id) ?? [], moment)]),
      );
      const personIds = [
        ...new Set([...inForce.values()].flatMap((row) => (row === null ? [] : [row.staffId]))),
      ];
      const people =
        personIds.length === 0
          ? []
          : await transaction
              .selectFrom('staff')
              .select(['id', 'first_name', 'last_name', 'phone'])
              .where('id', 'in', personIds)
              .execute();
      const personOf = new Map(people.map((one) => [lower(one.id), one]));
      const answer: TutorContact[] = classes
        .map((one) => {
          const row = inForce.get(lower(one.id)) ?? null;
          const person = row === null ? undefined : personOf.get(lower(row.staffId));
          return {
            classId: one.id,
            // The checks of `classes` keep the grade within the schema's (0–11).
            grade: one.grade as TutorContact['grade'],
            name: one.name,
            role: one.grade <= 4 ? ('class_teacher' as const) : ('tutor' as const),
            acting: row?.kind === 'acting',
            person:
              person === undefined || person.first_name === null || person.last_name === null
                ? null
                : { firstName: person.first_name, lastName: person.last_name, phone: person.phone },
          };
        })
        .sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name));
      return { classes: answer };
    });
  }
}
