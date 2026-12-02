import { studentDetailSchema, studentRelativesSchema, type StudentDetail } from '@sodiq/shared';
import { sql } from 'kysely';
import { expect } from 'vitest';
import type { DayTemplatesKit } from './day-templates-kit.js';

/**
 * Students and relatives for the tests of task 11.32 (the search of relatives
 * and "Change responsible"). All names and phones are invented.
 */
export interface FamilyKit {
  phone(): string;
  newRelative(
    phone: string | null,
    values?: { fullName?: string; mainContact?: boolean; relationship?: string },
  ): Record<string, unknown>;
  existing(
    relativeId: string,
    phone: string | null,
    mainContact?: boolean,
    relationship?: string,
  ): Record<string, unknown>;
  student(
    relatives: unknown[],
    branch: string,
    values?: { firstName?: string; cookie?: string },
  ): Promise<StudentDetail>;
  /** The live links of a student, the main contact first. */
  links(
    studentId: string,
  ): Promise<{ relative_id: string; main_contact: boolean; relationship: string }[]>;
  /** The relatives tab, as the Super Admin reads it. */
  tab(studentId: string, branch: string): Promise<ReturnType<typeof studentRelativesSchema.parse>>;
  /** Every row of `student_relatives` and of the branch log of one branch. */
  rowsOfBranch(branch: string): Promise<Record<string, unknown[]>>;
  /** Years with four quarters in north and south. */
  years(): Promise<void>;
}

export function familyKit(t: DayTemplatesKit, base: number): FamilyKit {
  let count = 0;
  const kit: FamilyKit = {
    phone() {
      count += 1;
      return `+99893${String(base + count).padStart(7, '0')}`;
    },
    newRelative(phone, values = {}) {
      return {
        kind: 'new',
        relative: {
          fullName: values.fullName ?? 'Dilfuza Karimova',
          phone,
          workplace: '',
          email: '',
        },
        relationship: values.relationship ?? 'mother',
        mainContact: values.mainContact ?? true,
        portalAccess: true,
        receivesNotices: true,
      };
    },
    existing(relativeId, phone, mainContact = false, relationship = 'mother') {
      return {
        kind: 'existing',
        relativeId,
        phone,
        relationship,
        mainContact,
        portalAccess: true,
        receivesNotices: true,
      };
    },
    async student(relatives, branch, values = {}) {
      count += 1;
      const response = await t.postStudent(
        branch,
        {
          uid: String(base + 1000000 + count),
          firstName: values.firstName ?? 'Kamola',
          lastName: `Ergasheva${'a'.repeat(count % 7)}`,
          paternalName: '',
          sex: 'female',
          birthDate: '2014-04-02',
          grade: 7,
          startsOn: '2026-09-02',
          documentType: null,
          documentNumber: '',
          jshshir: '',
          phone: '',
          email: '',
          address: '',
          region: null,
          previousSchool: '',
          diagnosticScore: null,
          scholarship: { type: 'none', coverage: null, amount: null },
          consentSignedOn: null,
          contract: { number: `FM-${String(base)}/${String(count)}`, signedOn: '2026-08-20' },
          relatives,
        },
        values.cookie ?? t.admin,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      return studentDetailSchema.parse(response.body);
    },
    links(studentId) {
      return t.database.migrator
        .selectFrom('student_relatives')
        .select(['relative_id', 'main_contact', 'relationship'])
        .where('student_id', '=', studentId)
        .where('unlinked_at', 'is', null)
        .orderBy('main_contact', 'desc')
        .orderBy('relative_id')
        .execute();
    },
    async tab(studentId, branch) {
      const response = await t.get(`/api/people/students/${studentId}/relatives`, branch, t.admin);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return studentRelativesSchema.parse(response.body);
    },
    async rowsOfBranch(branch) {
      return {
        student_relatives: (
          await sql`select * from student_relatives where branch_id = ${branch} order by id`.execute(
            t.database.migrator,
          )
        ).rows,
        audit_log: (
          await sql`select * from audit_log where branch_id = ${branch} order by id`.execute(
            t.database.migrator,
          )
        ).rows,
      };
    },
    async years() {
      for (const branch of [t.north, t.south]) {
        await t.database.migrator.transaction().execute(async (transaction) => {
          const year = await transaction
            .insertInto('academic_years')
            .values({ branch_id: branch, start_date: '2026-09-01', end_date: '2027-05-31' })
            .returning('id')
            .executeTakeFirstOrThrow();
          for (const number of [1, 2, 3, 4]) {
            await transaction
              .insertInto('quarters')
              .values({ branch_id: branch, academic_year_id: year.id, number })
              .execute();
          }
        });
      }
    },
  };
  return kit;
}
