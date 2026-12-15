import { Inject, Injectable } from '@nestjs/common';
import {
  photoTypeSchema,
  schoolDateOf,
  type CardExemption,
  type CardExemptionEnd,
  type CardLesson,
  type CardNext,
  type CardNow,
  type SchoolDate,
  type StudentCard,
} from '@sodiq/shared';
import { addDays, soatOfLesson } from '@sodiq/timetable-rules';
import { sql } from 'kysely';
import { Transactions, transactionMoment, type Transaction } from '../../database/transactions.js';
import { ApiException } from '../../http/api-exception.js';
import { PhotoFile } from '../../http/photo-file.js';
import { studentClassesOn } from '../classes/class-membership-rows.js';
import {
  exemptionMarksOf,
  studentExemptionsOf,
  type StudentExemption,
} from '../journal/exemption-read.js';
import { childUnits } from '../portal/child-units.js';
import { isChildLesson } from '../portal/portal-timetable.service.js';
import { TimetableViews } from '../timetable/views.service.js';
import { bellsOn, loadBells } from '../setup/bells-state.js';
import { PHOTO_STORE, studentPhotoKey, type PhotoStore } from './photo-store.js';
import { StudentCardThrottle } from './student-card-throttle.service.js';
import { classLabel } from './student-cards.service.js';
import { isCardKey } from './student-cards.js';
import { heldLessonsOfStudentOn, liveCardOf } from './student-cards.query.js';
import { statusOfStudentOn } from './students.service.js';

/** The one answer for every key that does not work (`04`: "the same answer as a key that never existed"). */
const notValid = () => new ApiException('card_not_valid', 404);

/** A miss inside a read: the transaction is rolled back, the miss counted outside it. */
class Miss extends Error {}

/** The student of a live link, read in the link's branch. */
interface CardStudent {
  linkId: string;
  branchId: string;
  studentId: string;
  photoId: string | null;
  photoType: string | null;
  /** The account that made the link: only fills the read state of a pattern day (decision 5). */
  madeBy: string;
}

/** `HH:MM` of minutes after midnight. */
const clockOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Nothing kept out by the portal's filter: a kept lesson stays and is marked exempt (decision 4). */
const NONE_KEPT_OUT: ReadonlySet<string> = new Set();

/** Minutes after midnight of a moment in a time zone. */
function minutesIn(moment: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(moment);
  const of = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? '0');
  return of('hour') * 60 + of('minute');
}

const minutesOf = (time: string): number => {
  const [hours = '0', minutes = '0'] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
};

/**
 * The student card page, without sign-in (`04`, Student cards; `02`, the routes without
 * sign-in; task 11.64, pull request #482). `student_card_find` names the link and its branch
 * only; every field is then read in a transaction of that one branch, under the row filter,
 * where the link is read again (a replace or a switch-off committed between the two answers
 * "not valid"). The answer holds exactly the fields `04` names. Every key that does not work
 * gets one answer, `card_not_valid`, and counts a miss for the address; an address that waits
 * is refused before any key is looked at.
 */
@Injectable()
export class StudentCardPage {
  constructor(
    private readonly transactions: Transactions,
    private readonly throttle: StudentCardThrottle,
    private readonly views: TimetableViews,
    @Inject(PHOTO_STORE) private readonly store: PhotoStore,
  ) {}

  /** The link and branch of a live key, or nothing. */
  private async find(key: string): Promise<{ linkId: string; branchId: string } | null> {
    if (!isCardKey(key)) return null;
    return this.transactions.run([], (transaction) => liveCardOf(transaction, key));
  }

  /** Today in the branch's time zone, at the transaction's moment (decision 9). */
  private async todayOf(
    transaction: Transaction,
    branchId: string,
  ): Promise<{ today: SchoolDate; timeZone: string; branch: string }> {
    const branch = await transaction
      .selectFrom('branches')
      .select(['name', 'time_zone'])
      .where('id', '=', branchId)
      .executeTakeFirstOrThrow();
    return {
      today: schoolDateOf(await transactionMoment(transaction), branch.time_zone),
      timeZone: branch.time_zone,
      branch: branch.name,
    };
  }

  /**
   * The link read again, live, and its student active today (`edge/students-classes-groups`:
   * "The link stops working the day the student becomes inactive or graduated"); otherwise a miss.
   */
  private async studentOf(
    transaction: Transaction,
    found: { linkId: string; branchId: string },
    today: SchoolDate,
  ): Promise<CardStudent> {
    const row = await transaction
      .selectFrom('student_card_links as l')
      .innerJoin('students as s', 's.id', 'l.student_id')
      .select([
        'l.id',
        'l.student_id',
        'l.made_by',
        's.photo_id',
        's.photo_type',
        statusOfStudentOn(sql.ref('s.id'), today).as('status'),
      ])
      .where('l.id', '=', found.linkId)
      .where('l.branch_id', '=', found.branchId)
      .where('l.ended_at', 'is', null)
      .executeTakeFirst();
    if (row === undefined || row.status !== 'active') {
      throw new Miss();
    }
    return {
      linkId: row.id,
      branchId: found.branchId,
      studentId: row.student_id,
      photoId: row.photo_id,
      photoType: row.photo_type,
      madeBy: row.made_by,
    };
  }

  /** Runs a read of a valid card, or counts a miss and answers "not valid". */
  private async valid<T>(
    key: string,
    address: string,
    read: (transaction: Transaction, found: { linkId: string; branchId: string }) => Promise<T>,
  ): Promise<T> {
    await this.throttle.check(address);
    try {
      const found = await this.find(key);
      if (found === null) throw new Miss();
      return await this.transactions.run([found.branchId], (transaction) =>
        read(transaction, found),
      );
    } catch (error) {
      if (error instanceof Miss) {
        await this.throttle.miss(address);
        throw notValid();
      }
      throw error;
    }
  }

  /** The card (`04`, The card page); a valid opening moves the link's count (`04`, Opened). */
  open(key: string, address: string): Promise<StudentCard> {
    return this.valid(key, address, async (transaction, found) => {
      const { today, timeZone, branch } = await this.todayOf(transaction, found.branchId);
      const student = await this.studentOf(transaction, found, today);
      const moment = await transactionMoment(transaction);
      // The count moves only while the link is still live (decision 10).
      const opened = await transaction
        .updateTable('student_card_links')
        .set((builder) => ({
          opened_count: sql<number>`${builder.ref('opened_count')} + 1`,
          last_opened_at: moment,
        }))
        .where('id', '=', student.linkId)
        .where('ended_at', 'is', null)
        .executeTakeFirst();
      if (opened.numUpdatedRows === 0n) {
        throw new Miss();
      }
      const record = await transaction
        .selectFrom('students')
        .select(['first_name', 'last_name', 'uid'])
        .where('id', '=', student.studentId)
        .executeTakeFirstOrThrow();
      const current =
        (await studentClassesOn(transaction, today, student.studentId)).get(student.studentId)
          ?.current ?? null;
      return {
        firstName: record.first_name,
        lastName: record.last_name,
        uid: record.uid,
        branch,
        grade: current?.grade ?? null,
        className: current === null ? null : classLabel(current.grade, current.name),
        hasPhoto: student.photoId !== null,
        exemptions: await this.exemptionsOf(transaction, student, today, timeZone),
        ...(await this.whereNow(transaction, student, today)),
        readAt: moment.toISOString(),
      };
    });
  }

  /**
   * Where the student should be at the moment of reading (`04`, The card page;
   * `edge/students-classes-groups`, a card scanned during a break; task 11.65): the student's
   * lessons of today as the timetable view shows them, substitutions, room changes and cancels
   * included, read by the one view builder at the transaction's moment in the branch's time
   * zone. A lesson holds its minutes `[start, end)` (decision 3); a cancelled one is skipped
   * (decision 6); "exempt" is the journal's own reading (`exemptionMarksOf`, `lesson_student_exemption` as 0124 left it; decision 7), a
   * kept block included (decision 4). No teacher is answered.
   */
  private async whereNow(
    transaction: Transaction,
    student: CardStudent,
    today: SchoolDate,
  ): Promise<{ now: CardNow; next: CardNext | null }> {
    const units = await childUnits(transaction, student.studentId, {
      branchId: student.branchId,
      from: today,
      until: addDays(today, 1),
    });
    const ownClass = units.classOn(today);
    const groups = units.groupsOn(today);
    const view = await this.views.childDayIn(transaction, student.madeBy, student.branchId, {
      date: today,
      classId: ownClass,
      lesson: (lesson) =>
        lesson.date === today &&
        lesson.cancelCause === null &&
        isChildLesson(lesson, ownClass, groups, NONE_KEPT_OUT),
    });
    const lessons = [...view.lessons].sort((a, b) => a.start - b.start);
    const marks = await exemptionMarksOf(
      transaction,
      lessons.map((one) => one.id),
      [student.studentId],
    );
    const exempt = (id: string) => marks.get(id)?.has(student.studentId) === true;
    const shown = (lesson: (typeof lessons)[number]): CardLesson => ({
      subject: {
        uz: lesson.subject.names.uz,
        ru: lesson.subject.names.ru,
        en: lesson.subject.names.en,
      },
      room: lesson.room?.name ?? null,
      soat: lesson.lessonNumber,
      start: clockOf(lesson.start),
      end: clockOf(lesson.end),
    });
    // The view's own minutes of the moment: the same moment and zone as its `today`.
    const minute = view.nowMinutes;
    const under = lessons.find((one) => one.start <= minute && minute < one.end);
    const coming = lessons.find((one) => one.start > minute);
    return {
      now:
        under === undefined
          ? { kind: 'free', exempt: false }
          : exempt(under.id)
            ? { kind: 'free', exempt: true }
            : { kind: 'lesson', lesson: shown(under) },
      next: coming === undefined ? null : { ...shown(coming), exempt: exempt(coming.id) },
    };
  }

  /**
   * The exemptions of today (`04`: each subject or "All subjects", with its end), from the
   * journal's own reader; no category, detail, document or who granted it.
   */
  private async exemptionsOf(
    transaction: Transaction,
    student: CardStudent,
    today: SchoolDate,
    timeZone: string,
  ): Promise<CardExemption[]> {
    const found = await studentExemptionsOf(transaction, [student.studentId], today, today);
    if (found.length === 0) return [];
    const subjectIds = [...new Set(found.flatMap((one) => one.subjectIds ?? []))];
    const subjects =
      subjectIds.length === 0
        ? []
        : await transaction
            .selectFrom('subjects')
            .select(['id', 'name_uz', 'name_ru', 'name_en'])
            .where('id', 'in', subjectIds)
            .orderBy('name_en')
            .execute();
    const nameOf = new Map(
      subjects.map((row) => [row.id, { uz: row.name_uz, ru: row.name_ru, en: row.name_en }]),
    );
    const answer: CardExemption[] = [];
    for (const one of found) {
      answer.push({
        allSubjects: one.subjectIds === null,
        subjects: (one.subjectIds ?? [])
          .map((id) => nameOf.get(id))
          .filter((name) => name !== undefined)
          .sort((a, b) => a.en.localeCompare(b.en)),
        end: await this.endOf(transaction, student, one, today, timeZone),
      });
    }
    return answer;
  }

  /**
   * How an exemption ends on the card: "until" its last date, "until the end of the year", or
   * for chosen slots the soats of the student's lessons of today in that time (decision 8),
   * the clock times when no lesson is there.
   */
  private async endOf(
    transaction: Transaction,
    student: CardStudent,
    exemption: StudentExemption,
    today: SchoolDate,
    timeZone: string,
  ): Promise<CardExemptionEnd> {
    if (exemption.slots === null) {
      return exemption.kind === 'full'
        ? { kind: 'year_end' }
        : { kind: 'until', date: exemption.endDate };
    }
    const from = minutesOf(exemption.slots.start);
    const until = minutesOf(exemption.slots.end);
    const lessons = await heldLessonsOfStudentOn(transaction, {
      branchId: student.branchId,
      studentId: student.studentId,
      date: today,
    });
    const bells = bellsOn(await loadBells(transaction), student.branchId, today);
    const soats = new Set<number>();
    for (const lesson of lessons) {
      const start = minutesIn(lesson.starts_at, timeZone);
      const end = minutesIn(lesson.ends_at, timeZone);
      if (start < until && from < end) {
        const soat = soatOfLesson(bells, start, null);
        if (soat !== null) soats.add(soat);
      }
    }
    return soats.size === 0
      ? { kind: 'times', start: exemption.slots.start, end: exemption.slots.end }
      : { kind: 'lessons', lessons: [...soats].sort((a, b) => a - b) };
  }

  /** The photo of a valid card's student (`04`: "the photo served only through the card's key"). */
  async photo(key: string, address: string): Promise<PhotoFile> {
    const student = await this.valid(key, address, async (transaction, found) => {
      const { today } = await this.todayOf(transaction, found.branchId);
      return this.studentOf(transaction, found, today);
    });
    if (student.photoId === null || student.photoType === null || !this.store.configured) {
      throw notValid();
    }
    const type = photoTypeSchema.parse(student.photoType);
    try {
      return new PhotoFile(
        type,
        await this.store.get(studentPhotoKey(student.studentId, student.photoId)),
      );
    } catch {
      throw new ApiException('photos_unavailable', 503);
    }
  }
}
