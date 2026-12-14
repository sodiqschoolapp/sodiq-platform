import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  CARD_LIST_ASCII_NAME,
  CARD_LIST_TEXTS,
  fillText,
  isLanguage,
  schoolDateOf,
  type CardLink,
  type CardLinksMade,
  type CardQrCodes,
  type CardQrRow,
  type Language,
  type SchoolDate,
} from '@sodiq/shared';
import { sql } from 'kysely';
import { CONFIG } from '../../config/config.module.js';
import type { AppConfig } from '../../config/config.js';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { writeSheets, XlsxFile, type Cell } from '../../http/xlsx.js';
import type { Access } from '../access/permission.guard.js';
import { Audit } from '../audit/audit.service.js';
import { studentClassesOn } from '../classes/class-membership-rows.js';
import { notFound } from '../setup/setup-refusals.js';
import { accountNames } from '../timetable/edit-lock.js';
import { momentText } from '../timetable/views-export.service.js';
import { cardUrl, newCardKey } from './student-cards.js';
import { statusOfStudentOn } from './students.service.js';

const changed = () => new ApiException('card_link_changed', 409);

function branchOf(access: Access): string {
  if (access.branchId === null) {
    throw new Error('A card route works for the branch of the request.');
  }
  return access.branchId;
}

const assignmentOf = (access: Access) =>
  access.assignmentId === undefined ? {} : { assignmentId: access.assignmentId };

/** A student of the branch, as the downloads name them. */
interface Named {
  id: string;
  firstName: string;
  lastName: string;
  uid: string | null;
}

/** "9 Oxford": the grade and the name of the class (`04`, The card page). */
export const classLabel = (grade: number, name: string): string => `${String(grade)} ${name}`;

/**
 * The card links of students for the Super Admin and the Academic Vice Principal (`04`, Student
 * cards: Making links, Downloads, Opened; area `student_cards`, task 11.64, pull request #482).
 * Every id of a request is checked against the branch of the request before anything is written
 * (404 for another branch's and an unknown student). Every change and download is audited in its
 * transaction; an entry never holds a key.
 */
@Injectable()
export class StudentCards {
  constructor(
    private readonly transactions: Transactions,
    private readonly audit: Audit,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  private url(key: string): string {
    return cardUrl(this.config.mail.webOrigin, key);
  }

  /** Today in the branch's time zone, at the transaction's moment (decision 9). */
  private async todayIn(transaction: Transaction, branchId: string): Promise<SchoolDate> {
    const branch = await transaction
      .selectFrom('branches')
      .select('time_zone')
      .where('id', '=', branchId)
      .executeTakeFirstOrThrow();
    return schoolDateOf(await transactionMoment(transaction), branch.time_zone);
  }

  /** The students named, all of the branch, or 404 for the whole request. */
  private async studentsOf(
    transaction: Transaction,
    branchId: string,
    ids: readonly string[],
  ): Promise<Named[]> {
    const wanted = [...new Set(ids.map((id) => id.toLowerCase()))];
    const rows = await transaction
      .selectFrom('students')
      .select(['id', 'first_name', 'last_name', 'uid'])
      .where('id', 'in', wanted)
      .where('branch_id', '=', branchId)
      .execute();
    if (rows.length !== wanted.length) {
      throw notFound();
    }
    return rows.map((row) => ({
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      uid: row.uid,
    }));
  }

  /**
   * "Card links" for the ticked students (`04`, Making links): each active student without a
   * live link gets one, a student who has one keeps it, an inactive or graduated student gets
   * none and is counted (decision 5). The insert does nothing on the live index, so two requests
   * at the same moment make one link per student and the second counts it kept.
   */
  make(access: Access, ids: readonly string[], requestId: string): Promise<CardLinksMade> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const students = await this.studentsOf(transaction, branchId, ids);
      const today = await this.todayIn(transaction, branchId);
      const moment = await transactionMoment(transaction);
      const statuses = await transaction
        .selectFrom('students')
        .select(['id', statusOfStudentOn(sql.ref('students.id'), today).as('status')])
        .where(
          'id',
          'in',
          students.map((one) => one.id),
        )
        .execute();
      const statusOf = new Map(statuses.map((row) => [row.id, row.status]));
      const answer: CardLinksMade = { made: 0, kept: 0, notActive: 0 };
      for (const student of [...students].sort((a, b) => a.id.localeCompare(b.id))) {
        if (statusOf.get(student.id) !== 'active') {
          answer.notActive += 1;
          continue;
        }
        const made = await transaction
          .insertInto('student_card_links')
          .values({
            branch_id: branchId,
            student_id: student.id,
            card_key: newCardKey(),
            made_at: moment,
            made_by: access.accountId,
            made_assignment_id: access.assignmentId,
          })
          .onConflict((conflict) =>
            conflict.columns(['branch_id', 'student_id']).where('ended_at', 'is', null).doNothing(),
          )
          .returning('id')
          .executeTakeFirst();
        if (made === undefined) {
          answer.kept += 1;
          continue;
        }
        answer.made += 1;
        await this.audit.record(transaction, {
          branchId,
          actorId: access.accountId,
          ...assignmentOf(access),
          action: 'student_card.make',
          record: { type: 'student', id: student.id },
          newValue: { linkId: made.id },
          requestId,
        });
      }
      return answer;
    });
  }

  /** The student's live link, or `null` (the profile's Overview). */
  read(access: Access, studentId: string): Promise<CardLink | null> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      await this.studentsOf(transaction, branchId, [studentId]);
      const link = await transaction
        .selectFrom('student_card_links')
        .select(['id', 'card_key', 'made_at', 'made_by', 'last_opened_at', 'opened_count'])
        .where('student_id', '=', studentId)
        .where('branch_id', '=', branchId)
        .where('ended_at', 'is', null)
        .executeTakeFirst();
      if (link === undefined) {
        return null;
      }
      const names = await accountNames(transaction, [link.made_by]);
      return {
        id: link.id,
        url: this.url(link.card_key),
        madeAt: link.made_at.toISOString(),
        madeBy: names.get(link.made_by) ?? null,
        lastOpenedAt: link.last_opened_at?.toISOString() ?? null,
        openedCount: link.opened_count,
      };
    });
  }

  /**
   * Locks the link named and answers it while it is the student's live link; an ended one
   * is `card_link_changed` (decision 11), any other id 404. The lock comes first, the state is read after it.
   */
  private async lockLive(
    transaction: Transaction,
    branchId: string,
    studentId: string,
    linkId: string,
  ): Promise<{ id: string }> {
    await this.studentsOf(transaction, branchId, [studentId]);
    const locked = await transaction
      .selectFrom('student_card_links')
      .select('id')
      .where('id', '=', linkId)
      .where('student_id', '=', studentId)
      .where('branch_id', '=', branchId)
      .forUpdate()
      .executeTakeFirst();
    // Another branch's link, another student's or an unknown one (`.claude/rules/api.md`).
    if (locked === undefined) {
      throw notFound();
    }
    const live = await transaction
      .selectFrom('student_card_links')
      .select('ended_at')
      .where('id', '=', linkId)
      .executeTakeFirstOrThrow();
    if (live.ended_at !== null) {
      throw changed();
    }
    return locked;
  }

  /** "Replace link": a new link, the old one switched off at once (`04`; a lost card). */
  replace(access: Access, studentId: string, linkId: string, requestId: string): Promise<CardLink> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const old = await this.lockLive(transaction, branchId, studentId, linkId);
      const moment = await transactionMoment(transaction);
      const newId = randomUUID();
      // The old one ends first, naming the new one (its key is checked at the commit, 0226).
      await transaction
        .updateTable('student_card_links')
        .set({
          ended_at: moment,
          ended_by: access.accountId,
          end_cause: 'replaced',
          replaced_by: newId,
        })
        .where('id', '=', old.id)
        .execute();
      const key = newCardKey();
      await transaction
        .insertInto('student_card_links')
        .values({
          id: newId,
          branch_id: branchId,
          student_id: studentId,
          card_key: key,
          made_at: moment,
          made_by: access.accountId,
          made_assignment_id: access.assignmentId,
        })
        .execute();
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        ...assignmentOf(access),
        action: 'student_card.replace',
        record: { type: 'student', id: studentId },
        oldValue: { linkId: old.id },
        newValue: { linkId: newId },
        requestId,
      });
      const names = await accountNames(transaction, [access.accountId]);
      return {
        id: newId,
        url: this.url(key),
        madeAt: moment.toISOString(),
        madeBy: names.get(access.accountId) ?? null,
        lastOpenedAt: null,
        openedCount: 0,
      };
    });
  }

  /** "Switch off": the link ends with no new one (`04`). */
  switchOff(access: Access, studentId: string, linkId: string, requestId: string): Promise<void> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const old = await this.lockLive(transaction, branchId, studentId, linkId);
      const moment = await transactionMoment(transaction);
      await transaction
        .updateTable('student_card_links')
        .set({ ended_at: moment, ended_by: access.accountId, end_cause: 'switched_off' })
        .where('id', '=', old.id)
        .execute();
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        ...assignmentOf(access),
        action: 'student_card.switch_off',
        record: { type: 'student', id: studentId },
        oldValue: { linkId: old.id },
        requestId,
      });
    });
  }

  /**
   * The rows of the ticked students with a live link, ordered by class, surname, name, and the
   * count of those with none (`04`, Downloads: "Students with no link are left out and counted").
   */
  private async rowsOf(
    transaction: Transaction,
    branchId: string,
    ids: readonly string[],
  ): Promise<{ rows: (CardQrRow & { uid: string | null })[]; leftOut: number }> {
    const students = await this.studentsOf(transaction, branchId, ids);
    const links = await transaction
      .selectFrom('student_card_links')
      .select(['student_id', 'card_key'])
      .where(
        'student_id',
        'in',
        students.map((one) => one.id),
      )
      .where('branch_id', '=', branchId)
      .where('ended_at', 'is', null)
      .execute();
    const keyOf = new Map(links.map((row) => [row.student_id, row.card_key]));
    const today = await this.todayIn(transaction, branchId);
    const classes = await studentClassesOn(transaction, today, null);
    const rows = students
      .filter((one) => keyOf.has(one.id))
      .map((one) => {
        const current = classes.get(one.id)?.current ?? null;
        return {
          studentId: one.id,
          className: current === null ? null : classLabel(current.grade, current.name),
          sortGrade: current?.grade ?? 99,
          sortName: current?.name ?? '',
          lastName: one.lastName,
          firstName: one.firstName,
          uid: one.uid,
          url: this.url(keyOf.get(one.id) ?? ''),
        };
      })
      .sort(
        (a, b) =>
          a.sortGrade - b.sortGrade ||
          a.sortName.localeCompare(b.sortName) ||
          a.lastName.localeCompare(b.lastName) ||
          a.firstName.localeCompare(b.firstName) ||
          a.studentId.localeCompare(b.studentId),
      )
      .map((row) => ({
        studentId: row.studentId,
        className: row.className,
        lastName: row.lastName,
        firstName: row.firstName,
        uid: row.uid,
        url: row.url,
      }));
    return { rows, leftOut: students.length - rows.length };
  }

  /**
   * The QR codes' rows: the browser draws one PNG per student and zips them (decision 6). The
   * download is logged here, when the server answers its data, with its rows' count.
   */
  qrCodes(access: Access, ids: readonly string[], requestId: string): Promise<CardQrCodes> {
    const branchId = branchOf(access);
    return this.transactions.run(access.branchIds, async (transaction) => {
      const { rows, leftOut } = await this.rowsOf(transaction, branchId, ids);
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        ...assignmentOf(access),
        action: 'student_card.qr_download',
        details: {
          studentIds: rows.map((row) => row.studentId),
          rows: rows.length,
          leftOut,
        },
        requestId,
      });
      return {
        rows: rows.map((row) => ({
          studentId: row.studentId,
          className: row.className,
          lastName: row.lastName,
          firstName: row.firstName,
          url: row.url,
        })),
        leftOut,
      };
    });
  }

  /** The Excel list: class, name, surname, UID and link (`04`, Downloads). */
  async list(access: Access, ids: readonly string[], requestId: string): Promise<XlsxFile> {
    const branchId = branchOf(access);
    const read = await this.transactions.run(access.branchIds, async (transaction) => {
      const found = await this.rowsOf(transaction, branchId, ids);
      await this.audit.record(transaction, {
        branchId,
        actorId: access.accountId,
        ...assignmentOf(access),
        action: 'student_card.list_download',
        details: {
          studentIds: found.rows.map((row) => row.studentId),
          rows: found.rows.length,
          leftOut: found.leftOut,
        },
        requestId,
      });
      const account = await transaction
        .selectFrom('accounts')
        .select('language')
        .where('id', '=', access.accountId)
        .executeTakeFirstOrThrow();
      const branch = await transaction
        .selectFrom('branches')
        .select('time_zone')
        .where('id', '=', branchId)
        .executeTakeFirstOrThrow();
      const language: Language = isLanguage(account.language) ? account.language : 'uz';
      return {
        ...found,
        language,
        moment: momentText(await transactionMoment(transaction), branch.time_zone),
      };
    });
    const texts = CARD_LIST_TEXTS[read.language];
    const c = texts.columns;
    const preamble = [fillText(texts.exportedAt, { moment: read.moment })];
    if (read.leftOut > 0) {
      preamble.push(fillText(texts.leftOut, { count: String(read.leftOut) }));
    }
    const content = await writeSheets([
      {
        name: texts.sheet,
        preamble,
        headings: [c.class, c.firstName, c.lastName, c.uid, c.link],
        rows: read.rows.map((row): Cell[] => [
          row.className,
          row.firstName,
          row.lastName,
          row.uid,
          row.url,
        ]),
      },
    ]);
    return new XlsxFile(
      `${texts.fileName}.xlsx`,
      CARD_LIST_ASCII_NAME,
      ['class', 'firstName', 'lastName', 'uid', 'link'],
      content,
      read.leftOut,
    );
  }
}
