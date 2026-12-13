import {
  BRANCH_HEADER,
  STUDENT_IMPORT_TYPES,
  studentImportConfirmResultSchema,
  studentImportPreviewSchema,
  type StudentImportPreview,
  type StudentImportPreviewRow,
} from '@sodiq/shared';
import { sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Transactions } from '../../database/transactions.js';
import { ClassesKit } from '../../testing/classes-kit.js';
import { LoadKit } from '../../testing/load-kit.js';
import { dayTemplatesKit, UNKNOWN, type DayTemplatesKit } from '../../testing/day-templates-kit.js';
import { errorCode } from '../../testing/sign-in-kit.js';
import { filledTemplate, studentRow, type TemplateRow } from '../../testing/student-import-kit.js';
import { binary } from '../../testing/xlsx-kit.js';
import { staffIdOf } from './staff-numbers.js';

const XLSX = STUDENT_IMPORT_TYPES[0] ?? '';

// All names are invented. Task 9.4g (the owner's spec change of 3 November
// 2026); docs/spec/04-people.md, Student record: Excel import, Close
// relatives: Always connected; docs/spec/edge-cases/students-classes-groups.md
// (the bulk placement row, the two import rows, a class is full, the duplicate
// check); the plan approved on pull request #278 with its corrections. The
// clock stands at 23:55 on 10 October 2026 in Tashkent; north has the year
// 2026–2027.
describe('the student import', () => {
  let t: DayTemplatesKit;
  let classes: ClassesKit;
  let year: string;
  let southYear: string;
  let count = 0;

  const letters = (value: number): string =>
    value < 26
      ? String.fromCharCode(97 + value)
      : letters(Math.floor(value / 26)) + String.fromCharCode(97 + (value % 26));

  /** A grade 7 class of the north with a name of its own. */
  async function newClass(maxSize = 25, branch = '', inYear = '') {
    count += 1;
    const name = `Kembrij ${letters(count + 30)}`;
    const id = await classes.schoolClass(branch || t.north, inYear || year, {
      grade: 7,
      name,
      maxSize,
    });
    return { id, name };
  }

  const upload = (bytes: Buffer, cookie = t.vicePrincipal, branch = '') =>
    request(t.kit.server)
      .put('/api/people/students/imports')
      .set('Cookie', cookie)
      .set(BRANCH_HEADER, branch || t.north)
      .set('Content-Type', XLSX)
      .send(bytes);

  async function uploaded(rows: readonly TemplateRow[], cookie = t.vicePrincipal, branch = '') {
    const response = await upload(await filledTemplate(rows), cookie, branch);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return studentImportPreviewSchema.parse(response.body);
  }

  const preview = (id: string, decisions: object = {}, cookie = t.vicePrincipal, branch = '') =>
    t.post(`/api/people/students/imports/${id}/preview`, branch || t.north, decisions, cookie);

  const confirm = (id: string, decisions: object = {}, cookie = t.vicePrincipal, branch = '') =>
    t.post(`/api/people/students/imports/${id}/confirm`, branch || t.north, decisions, cookie);

  async function confirmed(id: string, decisions: object = {}) {
    const response = await confirm(id, decisions);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return studentImportConfirmResultSchema.parse(response.body);
  }

  const refusedWith = (response: Response, status: number, code: string) => {
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    expect(errorCode(response)).toBe(code);
  };

  const rowAt = (answer: StudentImportPreview, rowNumber: number): StudentImportPreviewRow => {
    const row = answer.rows.find((one) => one.rowNumber === rowNumber);
    if (row === undefined) {
      throw new Error(`Row ${String(rowNumber)} is in the preview.`);
    }
    return row;
  };

  const codesAt = (answer: StudentImportPreview, rowNumber: number) =>
    rowAt(answer, rowNumber).problems.map((one) => `${String(one.column)}:${one.code}`);

  /** Every row of the tables a confirm writes, in both branches, and the log: what a refused one leaves. */
  const rowsOf = () =>
    Promise.all(
      [
        'students',
        'student_uids',
        'student_contracts',
        'student_statuses',
        'student_accounts',
        'relatives',
        'relative_accounts',
        'student_relatives',
        'class_memberships',
        'group_memberships',
        'notifications',
        'student_imports',
        'audit_log',
      ].map(
        async (table) =>
          (
            await sql`select * from ${sql.table(table)} as r order by r::text`.execute(
              t.database.migrator,
            )
          ).rows,
      ),
    );

  const importRows = () =>
    t.database.migrator
      .selectFrom('student_imports')
      .select(['id', 'confirmed_at', 'confirmed_by'])
      .orderBy('id')
      .execute();

  /** A student of a row, by its surname: each row of the kit has one of its own (task 11.10: the file holds no UID). */
  const studentOf = (lastName: unknown) =>
    t.database.migrator
      .selectFrom('students')
      .select(['id', 'branch_id', 'uid'])
      .where('last_name', '=', String(lastName))
      .executeTakeFirst();

  beforeAll(async () => {
    t = await dayTemplatesKit();
    classes = new ClassesKit(t.database.migrator);
    year = await classes.year(t.north);
    southYear = await classes.year(t.south);
  });

  afterAll(async () => {
    await t.close();
  });

  describe('the template', () => {
    it('downloads the system template for the roles that create a student', async () => {
      const response = await t
        .get('/api/people/students/import-template?language=uz', t.north)
        .buffer(true)
        .parse(binary);
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain(XLSX);
      expect(String(response.headers['content-disposition'])).toContain('student-import.xlsx');
      // No data, so no export entry.
      expect(await t.entries('student.export')).toEqual([]);
      refusedWith(
        await t.get('/api/people/students/import-template?language=uz', t.north, t.principal),
        403,
        'permission_denied',
      );
      refusedWith(
        await t.get('/api/people/students/import-template?language=uz&x=1', t.north),
        400,
        'validation_failed',
      );
    });
  });

  describe('the Done-when cases', () => {
    it('saves 30 students in three classes, with two relatives shared by siblings, in one confirm, each in its class and in a group of a split subject', async () => {
      const english = await classes.subject({ grades: [7] });
      const made = [await newClass(), await newClass(), await newClass()];
      const groups = new Map<string, string[]>();
      for (const one of made) {
        groups.set(one.id, [
          await classes.group(t.north, year, english, [one.id], { size: 20 }),
          await classes.group(t.north, year, english, [one.id], { size: 20 }),
        ]);
      }
      const motherPhone = 998951110001;
      const fatherPhone = 998951110002;
      const nameOf = async (id: string) =>
        (
          await t.database.migrator
            .selectFrom('groups')
            .select('name')
            .where('id', '=', id)
            .executeTakeFirstOrThrow()
        ).name;
      // Each row names its group (owner's change of 7 November 2026: the import never places
      // automatically; this test placed students automatically before the requirement changed).
      const chosen: string[] = [];
      const rows: TemplateRow[] = [];
      for (let index = 0; index < 30; index += 1) {
        const target = made[index % 3];
        const group = groups.get(target?.id ?? '')?.[Math.floor(index / 3) % 2] ?? '';
        chosen.push(group);
        rows.push(studentRow(target?.name ?? '', { group1: await nameOf(group) }));
      }
      // A class name typed with a Cyrillic letter (edge: look-alike letters are the same).
      const first = made[0];
      if (first === undefined) {
        throw new Error('Three classes.');
      }
      rows[0] = { ...rows[0], className: first.name.replace('K', 'К') };
      // Siblings: rows 1 and 2 share the mother, rows 4 and 5 the father.
      rows[1] = {
        ...rows[1],
        relative1FullName: 'Malohat Ergasheva',
        relative1Phone: motherPhone,
      };
      rows[2] = {
        ...rows[2],
        relative1FullName: 'Malohat  ERGASHEVA',
        relative1Phone: motherPhone,
      };
      rows[4] = {
        ...rows[4],
        relative2FullName: 'Jasur Ergashev',
        relative2Relationship: 'Father',
        relative2Phone: fatherPhone,
      };
      rows[5] = {
        ...rows[5],
        relative2FullName: 'Jasur Ergashev',
        relative2Relationship: 'Otasi',
        relative2Phone: `+998 95 111 00 02`,
      };
      const answer = await uploaded(rows);
      expect(
        answer.rows
          .filter((row) => row.problems.length > 0)
          .map((row) => [row.rowNumber, row.problems]),
      ).toEqual([]);
      expect(answer.clean).toBe(true);
      expect(answer.alreadyImportedOn).toBeNull();
      // The preview saved nothing.
      expect(await studentOf(rows[0]?.lastName)).toBeUndefined();
      const result = await confirmed(answer.importId);
      if (result.outcome !== 'saved') {
        throw new Error(JSON.stringify(result));
      }
      expect(result.created).toBe(30);
      for (const [index, row] of rows.entries()) {
        const student = await studentOf(row.lastName);
        expect(student?.branch_id).toBe(t.north);
        const target = made[index % 3];
        const membership = await t.database.migrator
          .selectFrom('class_memberships')
          .select(['class_id', 'valid_from'])
          .where('student_id', '=', student?.id ?? '')
          .execute();
        expect(membership).toEqual([{ class_id: target?.id, valid_from: '2026-09-02' }]);
        const inGroups = await t.database.migrator
          .selectFrom('group_memberships')
          .select(['group_id', 'valid_from', 'cause', 'review'])
          .where('student_id', '=', student?.id ?? '')
          .execute();
        expect(inGroups).toHaveLength(1);
        // The group the row names, as the bulk screen places: no review tag.
        expect(inGroups[0]).toMatchObject({
          group_id: chosen[index],
          valid_from: '2026-09-02',
          cause: 'placement',
          review: false,
        });
      }
      const sharedOf = async (phone: string) => {
        const relatives = await t.database.migrator
          .selectFrom('relatives')
          .select('id')
          .where('phone', '=', phone)
          .execute();
        expect(relatives).toHaveLength(1);
        return t.database.migrator
          .selectFrom('student_relatives')
          .select(['student_id', 'relationship', 'main_contact'])
          .where('relative_id', '=', relatives[0]?.id ?? '')
          .execute();
      };
      const mother = await sharedOf('+998951110001');
      expect(mother).toHaveLength(2);
      expect(mother.every((link) => link.relationship === 'mother' && link.main_contact)).toBe(
        true,
      );
      const father = await sharedOf('+998951110002');
      expect(father).toHaveLength(2);
      expect(father.every((link) => link.relationship === 'father' && !link.main_contact)).toBe(
        true,
      );
      // One create entry per student with the import's id, and the confirm's own entry.
      const creates = await t.database.migrator
        .selectFrom('audit_log')
        .select(['record_id', 'new_value', 'assignment_id'])
        .where('action', '=', 'student.create')
        .where(sql<boolean>`new_value->>'importId' = ${answer.importId}`)
        .execute();
      expect(creates).toHaveLength(30);
      expect(new Set(creates.map((entry) => entry.record_id))).toEqual(new Set(result.studentIds));
      const [entry] = await t.entries('student_import.confirm', answer.importId);
      expect(entry?.assignment_id).toBe(t.viceAssignment);
      expect(entry?.details).toMatchObject({ created: 30 });
      // No row data in the import's entries.
      expect(JSON.stringify(entry)).not.toContain(String(rows[0]?.lastName));
    });

    it('a file with a duplicate UID, a phone held under another name and an unknown class saves nothing and lists the rows with their reasons; linking the phone clears that row', async () => {
      const target = await newClass();
      const holderPhone = 998951110010;
      // A relative already in the system under another name.
      const held = await uploaded([
        studentRow(target.name, {
          relative1FullName: 'Shoira Nazarova',
          relative1Phone: holderPhone,
        }),
      ]);
      expect((await confirmed(held.importId)).outcome).toBe('saved');
      const holder = await t.database.migrator
        .selectFrom('relatives')
        .select('id')
        .where('phone', '=', '+998951110010')
        .executeTakeFirstOrThrow();
      const clean = [studentRow(target.name), studentRow(target.name), studentRow(target.name)];
      const duplicate = studentRow(target.name, { jshshir: clean[0]?.jshshir });
      const phoneRow = studentRow(target.name, {
        relative1FullName: 'Nilufar Saidova',
        relative1Phone: holderPhone,
      });
      const unknownClass = studentRow('Nowhere');
      const before = await rowsOf();
      const answer = await uploaded([...clean, duplicate, phoneRow, unknownClass]);
      expect(answer.clean).toBe(false);
      expect(codesAt(answer, 3)).toEqual(['jshshir:duplicate_in_file']);
      expect(codesAt(answer, 6)).toEqual(['jshshir:duplicate_in_file']);
      expect(codesAt(answer, 7)).toEqual(['relative1Phone:phone_held']);
      expect(rowAt(answer, 7).held).toEqual([
        {
          position: 1,
          holder: { id: holder.id, fullName: 'Shoira Nazarova', students: 1 },
          linked: false,
        },
      ]);
      expect(codesAt(answer, 8)).toEqual(['className:class_unknown']);
      // The bad rows come after clean rows the run wrote: the confirm undoes rows really written.
      const refused = await confirmed(answer.importId);
      expect(refused.outcome).toBe('not_clean');
      if (refused.outcome === 'not_clean') {
        expect(codesAt(refused.preview, 8)).toEqual(['className:class_unknown']);
      }
      const after = await rowsOf();
      // The upload's row and its entry are the only changes.
      expect(after.slice(0, 11)).toEqual(before.slice(0, 11));
      expect((after[11] ?? []).length).toBe((before[11] ?? []).length + 1);
      expect((after[12] ?? []).length).toBe((before[12] ?? []).length + 1);
      // "Link to the existing person, whose stored name is kept" clears that row.
      const linked = studentImportPreviewSchema.parse(
        (
          await preview(answer.importId, {
            relativeLinks: [{ rowNumber: 7, position: 1, relativeId: holder.id }],
          })
        ).body,
      );
      expect(rowAt(linked, 7).held[0]?.linked).toBe(true);
      expect(codesAt(linked, 7)).toEqual([]);
    });

    it('the same clean file uploaded again creates nothing; a copy saved again fails every row on its UID', async () => {
      const target = await newClass();
      const rows = [studentRow(target.name), studentRow(target.name)];
      const bytes = await filledTemplate(rows);
      const first = studentImportPreviewSchema.parse((await upload(bytes)).body);
      expect((await confirmed(first.importId)).outcome).toBe('saved');
      const before = await rowsOf();
      const again = studentImportPreviewSchema.parse((await upload(bytes)).body);
      expect(again.alreadyImportedOn).toBe('2026-10-10');
      refusedWith(await confirm(again.importId), 409, 'import_already_done');
      // A copy with another hash (saved again in Excel): every row's UID is taken.
      const copyResponse = await upload(
        await filledTemplate(rows, (sheet) => {
          sheet.getRow(2).height = 30;
        }),
      );
      const copy = studentImportPreviewSchema.parse(copyResponse.body);
      expect(copy.alreadyImportedOn).toBeNull();
      // The first unique value the save meets refuses each row.
      for (const rowNumber of [3, 4]) {
        expect(rowAt(copy, rowNumber).problems.map((one) => one.code)).toEqual([
          'student_value_taken',
        ]);
      }
      const refused = await confirmed(copy.importId);
      expect(refused.outcome).toBe('not_clean');
      const after = await rowsOf();
      // Only the two uploads' entries were added.
      expect(after.slice(0, 11)).toEqual(before.slice(0, 11));
      expect((after[11] ?? []).length).toBe((before[11] ?? []).length + 2);
      expect((after[12] ?? []).length).toBe((before[12] ?? []).length + 2);
      refusedWith(await confirm(first.importId), 409, 'import_already_confirmed');
    });
  });

  // Owner's change of 7 November 2026 (`04`, Excel import; `edge/students-classes-groups`, the
  // split class row): each row names the student's groups; nothing is placed automatically.
  describe('the groups a row names', () => {
    const groupName = async (id: string) =>
      (
        await t.database.migrator
          .selectFrom('groups')
          .select('name')
          .where('id', '=', id)
          .executeTakeFirstOrThrow()
      ).name;

    /** The group rows of a saved student. */
    const groupRowsOf = async (lastName: unknown) =>
      t.database.migrator
        .selectFrom('group_memberships')
        .innerJoin('students', 'students.id', 'group_memberships.student_id')
        .select([
          'group_memberships.group_id',
          'group_memberships.valid_from',
          'group_memberships.valid_until',
          'group_memberships.cause',
          'group_memberships.review',
        ])
        .where('students.last_name', '=', String(lastName))
        .orderBy('group_memberships.valid_from')
        .execute();

    /** A grade 7 class split for a subject into groups of the given sizes. */
    async function splitClass(sizes: readonly number[]) {
      const subject = await classes.subject({ grades: [7] });
      const made = await newClass();
      const groups: string[] = [];
      for (const size of sizes) {
        count += 1;
        groups.push(
          await classes.group(t.north, year, subject, [made.id], {
            name: `7-G-${letters(count + 300)}`,
            size,
          }),
        );
      }
      return { subject, made, groups };
    }

    it('places each student into the groups the row names, with an entry naming the import', async () => {
      const { made, groups } = await splitClass([20, 20]);
      const [first, second] = groups;
      const rows = [
        studentRow(made.name, { group1: await groupName(second ?? '') }),
        // Look-alike letters and case in the group name are the same name.
        studentRow(made.name, { group3: (await groupName(first ?? '')).toLowerCase() }),
      ];
      const answer = await uploaded(rows);
      expect(answer.rows.flatMap((row) => row.problems)).toEqual([]);
      await confirmed(answer.importId);
      expect(await groupRowsOf(rows[0]?.lastName)).toEqual([
        {
          group_id: second,
          valid_from: '2026-09-02',
          valid_until: '2027-06-01',
          cause: 'placement',
          review: false,
        },
      ]);
      expect((await groupRowsOf(rows[1]?.lastName)).map((row) => row.group_id)).toEqual([first]);
      const student = await studentOf(rows[0]?.lastName);
      const entries = await t.entries('student.group_joined', student?.id);
      expect(entries).toHaveLength(1);
      expect(entries[0]?.new_value).toMatchObject({
        groupId: second,
        cause: 'placement',
        review: false,
        importId: answer.importId,
      });
    });

    // The owner's spec change of 17 November 2026 (05, Group; 04, Excel import): a group for one
    // sex takes only students of that sex, and "an unsuitable group is a problem of the row"
    // (spec review of the code, must-fix 1).
    it('refuses a girl named in the boys’ group, whether or not a girls’ group exists', async () => {
      const subject = await classes.subject({ grades: [7] });
      const made = await newClass();
      count += 1;
      const boys = `7-B-${letters(count + 300)}`;
      await classes.group(t.north, year, subject, [made.id], { name: boys, sex: 'male' });
      const alone = await uploaded([studentRow(made.name, { sex: 'Female', group1: boys })]);
      expect(rowAt(alone, 3).problems.map((one) => [one.column, one.code])).toEqual([
        ['group1', 'group_member_sex'],
      ]);
      count += 1;
      await classes.group(t.north, year, subject, [made.id], {
        name: `7-W-${letters(count + 300)}`,
        sex: 'female',
      });
      const both = await uploaded([studentRow(made.name, { sex: 'Female', group1: boys })]);
      expect(rowAt(both, 3).problems.map((one) => [one.column, one.code])).toEqual([
        ['group1', 'group_member_sex'],
      ]);
      // A boy named there is clean.
      const boy = await uploaded([studentRow(made.name, { group1: boys })]);
      expect(rowAt(boy, 3).problems).toEqual([]);
    });

    it('refuses a row that names no group for each subject the class is split for, naming the subjects', async () => {
      const { made, subject } = await splitClass([20]);
      const other = await classes.subject({ grades: [7] });
      count += 1;
      await classes.group(t.north, year, other, [made.id], { name: `7-H-${letters(count + 300)}` });
      const answer = await uploaded([studentRow(made.name)]);
      const problems = rowAt(answer, 3).problems;
      expect(problems.map((one) => [one.column, one.code]).sort()).toEqual([
        [null, 'class_group_required'],
        [null, 'class_group_required'],
      ]);
      const names = await t.database.migrator
        .selectFrom('subjects')
        .select('name_en')
        .where('id', 'in', [subject, other])
        .execute();
      expect(problems.map((one) => one.subject?.en).sort()).toEqual(
        names.map((one) => one.name_en).sort(),
      );
      expect(problems.every((one) => one.day === '2026-09-02')).toBe(true);
      expect(answer.clean).toBe(false);
      expect((await confirmed(answer.importId)).outcome).toBe('not_clean');
    });

    it("tells an unknown group: no such name, another branch's, an archived one, one of a closed year", async () => {
      const { made, subject } = await splitClass([20]);
      count += 1;
      const southName = `7-S-${letters(count + 300)}`;
      const southClass = await newClass(25, t.south, southYear);
      await classes.group(t.south, southYear, subject, [southClass.id], { name: southName });
      count += 1;
      const archivedName = `7-A-${letters(count + 300)}`;
      const archived = await classes.group(t.north, year, subject, [made.id], {
        name: archivedName,
      });
      await t.database.migrator
        .updateTable('groups')
        .set({ archived_at: new Date('2026-10-01T00:00:00Z') })
        .where('id', '=', archived)
        .execute();
      const answer = await uploaded([
        studentRow(made.name, { group1: 'No such group' }),
        studentRow(made.name, { group1: southName }),
        studentRow(made.name, { group1: archivedName }),
      ]);
      for (const number of [3, 4, 5]) {
        expect(codesAt(answer, number), String(number)).toContain('group1:group_unknown');
      }
      // A closed year's group of the name: a branch of its own, whose closed year comes first.
      const east = await t.newBranch();
      const closedYear = await classes.year(east, 'current', '2025-09-01', '2026-05-31');
      count += 1;
      const closedName = `7-C-${letters(count + 300)}`;
      const oldClass = await newClass(25, east, closedYear);
      await classes.group(east, closedYear, subject, [oldClass.id], { name: closedName });
      await t.database.migrator
        .updateTable('academic_years')
        .set({ status: 'closed' })
        .where('id', '=', closedYear)
        .execute();
      const eastYear = await classes.year(east);
      const eastClass = await newClass(25, east, eastYear);
      await classes.group(east, eastYear, subject, [eastClass.id]);
      const response = await upload(
        await filledTemplate([
          studentRow(eastClass.name, { group1: closedName }),
          // The class of the closed year itself: only the year's status keeps its group out.
          studentRow(oldClass.name, { startsOn: '01.10.2025', group1: closedName }),
        ]),
        t.admin,
        east,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const closedAnswer = studentImportPreviewSchema.parse(response.body);
      expect(codesAt(closedAnswer, 3)).toContain('group1:group_unknown');
      expect(codesAt(closedAnswer, 4)).toContain('group1:group_unknown');
    });

    it('refuses two groups of one subject, also the same group twice', async () => {
      const { made, groups } = await splitClass([20, 20]);
      const [first, second] = groups;
      const answer = await uploaded([
        studentRow(made.name, {
          group1: await groupName(first ?? ''),
          group2: await groupName(second ?? ''),
        }),
        studentRow(made.name, {
          group1: await groupName(first ?? ''),
          group4: await groupName(first ?? ''),
        }),
      ]);
      expect(codesAt(answer, 3)).toEqual(['group2:group_subject_twice']);
      expect(codesAt(answer, 4)).toEqual(['group4:group_subject_twice']);
    });

    it('refuses a group of a subject the class is not split for', async () => {
      const { made } = await splitClass([20]);
      const elsewhere = await splitClass([20]);
      const answer = await uploaded([
        studentRow(made.name, { group1: await groupName(elsewhere.groups[0] ?? '') }),
      ]);
      expect(codesAt(answer, 3)).toContain('group1:group_not_of_class');
    });

    it('refuses group cells on a row without a class', async () => {
      const { groups } = await splitClass([20]);
      // A start after today may come without a class.
      const answer = await uploaded([
        studentRow(null, { startsOn: '02.11.2026', group1: await groupName(groups[0] ?? '') }),
      ]);
      expect(codesAt(answer, 3)).toEqual(['group1:group_without_class']);
    });

    it('refuses a named group with no free seat, counting the rows above it, on its column', async () => {
      const { made, groups } = await splitClass([1, 20]);
      const full = await groupName(groups[0] ?? '');
      const answer = await uploaded([
        studentRow(made.name, { group1: full }),
        studentRow(made.name, { group2: full }),
      ]);
      expect(codesAt(answer, 3)).toEqual([]);
      expect(codesAt(answer, 4)).toEqual(['group2:class_group_chosen_full']);
      expect(rowAt(answer, 4).problems[0]?.day).toBe('2026-09-02');
    });

    it('refuses a named group that has a seat on the start date but none on a later day, naming that day', async () => {
      const { made, groups } = await splitClass([1, 20]);
      const full = await groupName(groups[0] ?? '');
      const answer = await uploaded([
        // The only seat is taken from 2 December.
        studentRow(made.name, { startsOn: '02.12.2026', group1: full }),
        // Free on 2 September, full from 2 December.
        studentRow(made.name, { group2: full }),
      ]);
      expect(codesAt(answer, 3)).toEqual([]);
      expect(codesAt(answer, 4)).toEqual(['group2:class_group_chosen_full']);
      expect(rowAt(answer, 4).problems[0]?.day).toBe('2026-12-02');
    });

    it('a preview and a refused confirm of rows that name groups leave every table and the log as they were', async () => {
      const { made, groups } = await splitClass([20]);
      const named = await groupName(groups[0] ?? '');
      const clean = await uploaded([
        studentRow(made.name, { group1: named }),
        studentRow(made.name, { group1: named }),
      ]);
      expect(clean.clean).toBe(true);
      const before = await rowsOf();
      expect((await preview(clean.importId)).status).toBe(200);
      expect(await rowsOf()).toEqual(before);
      // A file whose first row would write its group rows and entries, the second refused.
      const refused = await uploaded([
        studentRow(made.name, { group1: named }),
        studentRow(made.name, { group1: 'No such group' }),
      ]);
      expect(refused.clean).toBe(false);
      const ahead = await rowsOf();
      expect((await confirmed(refused.importId)).outcome).toBe('not_clean');
      expect(await rowsOf()).toEqual(ahead);
    });

    // The stretches of the published versions (task 5.5a-2c): a branch of its own, as in
    // class-groups.test.ts, so that its versions run over no other test's class rows.
    async function chain(
      groupNames: readonly string[],
      versions: readonly [string, 'class' | number][],
    ) {
      const kit = new LoadKit(t.database.migrator);
      const west = await t.newBranch();
      const westYear = await classes.year(west);
      const maths = await classes.subject({ grades: [7] });
      const oxford = await newClass(25, west, westYear);
      const made: string[] = [];
      for (const name of groupNames) {
        made.push(await classes.group(west, westYear, maths, [oxford.id], { name }));
      }
      const { staffId } = await kit.teacher(west, { subjects: [{ subject: maths, grades: [7] }] });
      for (const [startsOn, unit] of versions) {
        const version = await kit.version(west, westYear, { startsOn });
        await kit.row({
          branch_id: west,
          version_id: version,
          ...(unit === 'class' ? { class_id: oxford.id } : { group_id: made[unit] ?? '' }),
          subject_id: maths,
          teacher_id: staffId,
        });
        await kit.setVersion(version, 'published');
      }
      const run = async (rows: readonly TemplateRow[]) => {
        const response = await upload(await filledTemplate(rows), t.admin, west);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        return studentImportPreviewSchema.parse(response.body);
      };
      return { className: oxford.name, groups: made, run, west };
    }

    it('takes a group offered on every stretch as one row, and refuses one a later version leaves out', async () => {
      // Before 2 November the class draws on A and B; from 2 November version 1 teaches A only.
      count += 1;
      const tag = letters(count + 300);
      const { className, groups, run, west } = await chain(
        [`7-P-${tag}`, `7-Q-${tag}`],
        [['2026-11-02', 0]],
      );
      const [a, b] = groups;
      const kept = studentRow(className, { group1: `7-P-${tag}` });
      const answer = await run([kept, studentRow(className, { group1: `7-Q-${tag}` })]);
      expect(codesAt(answer, 3)).toEqual([]);
      expect(codesAt(answer, 4)).toEqual(['group1:class_group_not_offered']);
      expect(rowAt(answer, 4).problems[0]?.day).toBe('2026-11-02');
      expect(b).toBeDefined();
      // Only the clean row: confirm a file of it alone.
      const alone = await run([kept]);
      const saved = await t.post(
        `/api/people/students/imports/${alone.importId}/confirm`,
        west,
        {},
        t.admin,
      );
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      // One stay over both stretches (`group_memberships_one_stay`).
      expect(await groupRowsOf(kept.lastName)).toEqual([
        {
          group_id: a,
          valid_from: '2026-09-02',
          valid_until: '2027-06-01',
          cause: 'placement',
          review: false,
        },
      ]);
    });

    it('needs a group only from the version that splits the class, and places from there', async () => {
      count += 1;
      const tag = letters(count + 300);
      const { className, groups, run, west } = await chain(
        [`7-R-${tag}`],
        [
          ['2026-09-01', 'class'],
          ['2026-11-02', 0],
        ],
      );
      const without = await run([studentRow(className)]);
      expect(codesAt(without, 3)).toEqual(['null:class_group_required']);
      expect(rowAt(without, 3).problems[0]?.day).toBe('2026-11-02');
      const named = studentRow(className, { group1: `7-R-${tag}` });
      const answer = await run([named]);
      expect(codesAt(answer, 3)).toEqual([]);
      const saved = await t.post(
        `/api/people/students/imports/${answer.importId}/confirm`,
        west,
        {},
        t.admin,
      );
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      expect(await groupRowsOf(named.lastName)).toEqual([
        {
          group_id: groups[0],
          valid_from: '2026-11-02',
          valid_until: '2027-06-01',
          cause: 'placement',
          review: false,
        },
      ]);
    });
  });

  describe('every check of the hand-made create', () => {
    it('a class with room for 2 takes two rows and refuses the third (the rows above count)', async () => {
      const small = await newClass(2);
      const answer = await uploaded([
        studentRow(small.name),
        studentRow(small.name),
        studentRow(small.name),
      ]);
      expect(codesAt(answer, 3)).toEqual([]);
      expect(codesAt(answer, 4)).toEqual([]);
      expect(codesAt(answer, 5)).toEqual(['className:class_full']);
      expect((await confirmed(answer.importId)).outcome).toBe('not_clean');
    });

    // Task 11.60 (`04`, Excel import; docs/spec-changes.md, 12 December 2026): the school
    // accommodation column, yes or no in any language, empty means no; another word is a
    // problem of its row and nothing is saved.
    it('saves the school accommodation of each row: yes, no and empty (no); a wrong word saves nothing', async () => {
      const target = await newClass();
      const rows = [
        studentRow(target.name, { schoolAccommodation: 'Ha' }),
        studentRow(target.name, { schoolAccommodation: 'Нет' }),
        studentRow(target.name),
      ];
      const wrong = await uploaded([
        ...rows,
        studentRow(target.name, { schoolAccommodation: 'Maybe' }),
      ]);
      expect(codesAt(wrong, 6)).toEqual(['schoolAccommodation:value_unknown']);
      expect(wrong.clean).toBe(false);
      const before = await rowsOf();
      expect((await confirmed(wrong.importId)).outcome).toBe('not_clean');
      expect(await rowsOf()).toEqual(before);
      const answer = await uploaded(rows);
      expect(answer.clean).toBe(true);
      expect((await confirmed(answer.importId)).outcome).toBe('saved');
      const stored = await t.database.migrator
        .selectFrom('students')
        .select(['last_name', 'school_accommodation'])
        .where(
          'last_name',
          'in',
          rows.map((row) => String(row.lastName)),
        )
        .execute();
      expect(
        rows.map(
          (row) =>
            stored.find((one) => one.last_name === String(row.lastName))?.school_accommodation,
        ),
      ).toEqual([true, false, false]);
    });

    it('a row refused only at the save (a JSHSHIR taken meanwhile) rolls the whole confirm back', async () => {
      const target = await newClass();
      const rows = [studentRow(target.name), studentRow(target.name)];
      const answer = await uploaded(rows);
      expect(answer.clean).toBe(true);
      // Meanwhile a student is saved with the second row's JSHSHIR (a contract
      // number may repeat since 24 November 2026, so it no longer refuses).
      const meanwhile = await uploaded([studentRow(target.name, { jshshir: rows[1]?.jshshir })]);
      expect((await confirmed(meanwhile.importId)).outcome).toBe('saved');
      const before = await rowsOf();
      const refused = await confirmed(answer.importId);
      expect(refused.outcome).toBe('not_clean');
      if (refused.outcome === 'not_clean') {
        expect(codesAt(refused.preview, 4)).toEqual(['jshshir:student_value_taken']);
      }
      expect((await rowsOf()).slice(0, 11)).toEqual(before.slice(0, 11));
      expect(await studentOf(rows[0]?.lastName)).toBeUndefined();
    });

    it('the name and date of birth warning: a student of the branch is named, the row waits until confirmed', async () => {
      const target = await newClass();
      const stored = studentRow(target.name);
      expect((await confirmed((await uploaded([stored])).importId)).outcome).toBe('saved');
      const storedStudent = await studentOf(stored.lastName);
      const storedId = storedStudent?.id;
      const twin = studentRow(target.name, {
        lastName: stored.lastName,
        firstName: stored.firstName,
        birthDate: stored.birthDate,
      });
      const answer = await uploaded([twin]);
      expect(codesAt(answer, 3)).toEqual([]);
      expect(rowAt(answer, 3).warning).toEqual({
        students: [{ id: storedId, uid: storedStudent?.uid }],
        elsewhere: false,
        rows: [],
        confirmed: false,
      });
      expect(answer.clean).toBe(false);
      expect((await confirmed(answer.importId)).outcome).toBe('not_clean');
      const result = await confirmed(answer.importId, { confirmedWarnings: [3] });
      expect(result.outcome).toBe('saved');
    });

    // Owner, 7 November 2026 (edge, the duplicate check): a missing date of birth on either
    // side matches the name alone, as the hand form's check.
    it('the name warning with no date of birth: a row without one names the stored student, and a dated row names the stored one without', async () => {
      const target = await newClass();
      const dated = studentRow(target.name);
      const undated = studentRow(target.name, { birthDate: undefined });
      expect((await confirmed((await uploaded([dated, undated])).importId)).outcome).toBe('saved');
      const datedId = (await studentOf(dated.lastName))?.id;
      const undatedId = (await studentOf(undated.lastName))?.id;
      const answer = await uploaded([
        // No date: matches the stored student with a date.
        studentRow(target.name, {
          lastName: dated.lastName,
          firstName: dated.firstName,
          birthDate: undefined,
        }),
        // A date: matches the stored student with none.
        studentRow(target.name, {
          lastName: undated.lastName,
          firstName: undated.firstName,
          birthDate: new Date(Date.UTC(2012, 0, 5)),
        }),
      ]);
      expect(rowAt(answer, 3).warning).toMatchObject({ students: [{ id: datedId }] });
      expect(rowAt(answer, 4).warning).toMatchObject({ students: [{ id: undatedId }] });
    });

    it('a match of another branch only is said to exist, nothing named; a JSHSHIR and a document number of another branch block, named as another branch', async () => {
      const south = await newClass(25, t.south, southYear);
      const elsewhere = studentRow(south.name);
      const inSouth = await upload(await filledTemplate([elsewhere]), t.admin, t.south);
      expect(inSouth.status, JSON.stringify(inSouth.body)).toBe(200);
      const southId = studentImportPreviewSchema.parse(inSouth.body).importId;
      expect(
        studentImportConfirmResultSchema.parse((await confirm(southId, {}, t.admin, t.south)).body)
          .outcome,
      ).toBe('saved');
      const target = await newClass();
      const answer = await uploaded([
        studentRow(target.name, {
          lastName: elsewhere.lastName,
          firstName: elsewhere.firstName,
          birthDate: elsewhere.birthDate,
        }),
        studentRow(target.name, { jshshir: elsewhere.jshshir }),
        studentRow(target.name, { documentNumber: elsewhere.documentNumber }),
      ]);
      expect(rowAt(answer, 3).warning).toEqual({
        students: [],
        elsewhere: true,
        rows: [],
        confirmed: false,
      });
      for (const [rowNumber, column] of [
        [4, 'jshshir'],
        [5, 'documentNumber'],
      ] as const) {
        expect(rowAt(answer, rowNumber).problems).toEqual([
          { column, code: 'student_value_taken', elsewhere: true },
        ]);
      }
    });

    // Task 11.32 (`04`, Main phone: optional): two relatives of a row with no phone, side by side.
    it('saves two relatives of a row with no phone', async () => {
      const target = await newClass();
      const answer = await uploaded([
        studentRow(target.name, {
          relative1FullName: 'Zulfiya Tojiyeva',
          relative1Phone: '',
          relative2FullName: 'Botir Tojiyev',
          relative2Relationship: 'Father',
        }),
      ]);
      expect(answer.clean).toBe(true);
      expect((await confirmed(answer.importId)).outcome).toBe('saved');
      const saved = await t.database.migrator
        .selectFrom('relatives')
        .select(['full_name', 'phone'])
        .where('full_name', 'in', ['Zulfiya Tojiyeva', 'Botir Tojiyev'])
        .orderBy('full_name')
        .execute();
      expect(saved).toEqual([
        { full_name: 'Botir Tojiyev', phone: null },
        { full_name: 'Zulfiya Tojiyeva', phone: null },
      ]);
    });

    it('a relative phone of a staff member of the branch makes the relative the same person, as by hand', async () => {
      const academic = await t.database.migrator
        .selectFrom('divisions')
        .select('id')
        .where('name_en', '=', 'Academic')
        .executeTakeFirstOrThrow();
      const steam = await t.database.migrator
        .selectFrom('departments')
        .select('id')
        .where('name_en', '=', 'STEAM')
        .executeTakeFirstOrThrow();
      const staffPhone = '+998947000777';
      const staffId = await t.database.migrator.transaction().execute(async (transaction) => {
        const row = await transaction
          .insertInto('staff')
          .values({
            kind: 'person',
            staff_id: staffIdOf(2026, 9777),
            first_name: 'Rustam',
            last_name: 'Nazarov',
            father_name: 'Akmalovich',
            sex: 'male',
            birth_date: '1985-03-04',
            phone: staffPhone,
            email: 'r.nazarov@example.uz',
            admission_date: '2026-09-01',
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await transaction
          .insertInto('staff_branches')
          .values({ staff_id: row.id, branch_id: t.north, is_main: true })
          .execute();
        await transaction
          .insertInto('staff_divisions')
          .values({
            staff_id: row.id,
            division_id: academic.id,
            department_id: steam.id,
            is_main: true,
          })
          .execute();
        await transaction
          .insertInto('staff_statuses')
          .values({ staff_id: row.id, status: 'active', valid_from: '2026-09-01' })
          .execute();
        return row.id;
      });
      const target = await newClass();
      const answer = await uploaded([
        studentRow(target.name, {
          relative1FullName: 'Rustam Nazarov',
          relative1Phone: staffPhone,
        }),
      ]);
      expect(answer.clean).toBe(true);
      expect((await confirmed(answer.importId)).outcome).toBe('saved');
      const relative = await t.database.migrator
        .selectFrom('relatives')
        .select(['id', 'full_name'])
        .where('phone', '=', staffPhone)
        .executeTakeFirstOrThrow();
      const mark = await sql<{ staff_id: string }>`
        select staff_id from same_person_staff(${[relative.id]}::uuid[])
      `.execute(t.database.migrator);
      expect(mark.rows[0]?.staff_id).toBe(staffId);
    });
  });

  describe('decisions', () => {
    /** A relative the system holds under `fullName` with `phone`, saved through an import. */
    async function heldRelative(fullName: string, phone: number, branch = '', cookie = '') {
      const inBranch = branch || t.north;
      const target =
        inBranch === t.north ? await newClass() : await newClass(25, t.south, southYear);
      const sent = await upload(
        await filledTemplate([
          studentRow(target.name, { relative1FullName: fullName, relative1Phone: phone }),
        ]),
        cookie || t.vicePrincipal,
        inBranch,
      );
      const id = studentImportPreviewSchema.parse(sent.body).importId;
      expect(
        studentImportConfirmResultSchema.parse(
          (await confirm(id, {}, cookie || t.vicePrincipal, inBranch)).body,
        ).outcome,
      ).toBe('saved');
      return (
        await t.database.migrator
          .selectFrom('relatives')
          .select('id')
          .where('phone', '=', `+${String(phone)}`)
          .executeTakeFirstOrThrow()
      ).id;
    }

    it('refuses a link on a row or position not offered (422), and a link to an unknown person or one that does not hold the phone (the hand path), changing nothing', async () => {
      const holder = await heldRelative('Kamola Usmonova', 998951112001);
      const elsewhere = await heldRelative('Zilola Ortiqova', 998951112002);
      const target = await newClass();
      const answer = await uploaded([
        studentRow(target.name),
        studentRow(target.name, {
          relative1FullName: 'Kamola Yusupova',
          relative1Phone: 998951112001,
        }),
      ]);
      expect(rowAt(answer, 4).held.map((one) => one.holder.id)).toEqual([holder]);
      const before = [await rowsOf(), await importRows()];
      // Row 3's phone is held by nobody, row 4 has no relative 2, row 9 is not in the file.
      for (const link of [
        { rowNumber: 3, position: 1, relativeId: holder },
        { rowNumber: 4, position: 2, relativeId: holder },
        { rowNumber: 9, position: 1, relativeId: holder },
      ]) {
        refusedWith(
          await preview(answer.importId, { relativeLinks: [link] }),
          422,
          'import_decision_unknown',
        );
        refusedWith(
          await confirm(answer.importId, { relativeLinks: [link] }),
          422,
          'import_decision_unknown',
        );
      }
      // Row 4 offers its holder; another id is refused by the hand path's own check.
      for (const relativeId of [UNKNOWN, elsewhere]) {
        const result = await confirmed(answer.importId, {
          relativeLinks: [{ rowNumber: 4, position: 1, relativeId }],
        });
        expect(result.outcome).toBe('not_clean');
        if (result.outcome === 'not_clean') {
          expect(codesAt(result.preview, 4)).toEqual(['relative1Phone:relative_phone_changed']);
        }
      }
      refusedWith(
        await preview(answer.importId, { confirmedWarnings: [9] }),
        422,
        'import_decision_unknown',
      );
      refusedWith(await preview(answer.importId, { other: true }), 400, 'validation_failed');
      expect([await rowsOf(), await importRows()]).toEqual(before);
    });

    it('one phone held in the system and in the file under two names: linking both rows to the holder clears both, and saves one person with both links', async () => {
      const holder = await heldRelative('Munisa Xolmatova', 998951112003);
      const target = await newClass();
      const answer = await uploaded([
        studentRow(target.name, {
          relative1FullName: 'Munisa Xolmatova',
          relative1Phone: 998951112003,
        }),
        studentRow(target.name, {
          relative1FullName: 'Munisa Karimova',
          relative1Phone: 998951112003,
        }),
        studentRow(target.name, {
          relative1FullName: 'Munira Karimova',
          relative1Phone: 998951112003,
        }),
      ]);
      // The same name links without a question; the other two wait for the choice.
      expect(codesAt(answer, 3)).toEqual([]);
      expect(rowAt(answer, 3).linked).toEqual([1]);
      for (const rowNumber of [4, 5]) {
        expect(codesAt(answer, rowNumber).sort()).toEqual(
          ['relative1Phone:phone_held', 'relative1Phone:phone_two_names_in_file'].sort(),
        );
      }
      const decisions = {
        relativeLinks: [4, 5].map((rowNumber) => ({ rowNumber, position: 1, relativeId: holder })),
      };
      const decided = studentImportPreviewSchema.parse(
        (await preview(answer.importId, decisions)).body,
      );
      expect(decided.clean).toBe(true);
      expect((await confirmed(answer.importId, decisions)).outcome).toBe('saved');
      const links = await t.database.migrator
        .selectFrom('student_relatives')
        .select('student_id')
        .where('relative_id', '=', holder)
        .execute();
      expect(links).toHaveLength(4);
      const stored = await t.database.migrator
        .selectFrom('relatives')
        .select(['id', 'full_name'])
        .where('phone', '=', '+998951112003')
        .execute();
      // The stored name is kept.
      expect(stored).toEqual([{ id: holder, full_name: 'Munisa Xolmatova' }]);
    });

    it('siblings of the file with one new relative are not shown as linked to a person the system holds', async () => {
      const target = await newClass();
      const answer = await uploaded([
        studentRow(target.name, {
          relative1FullName: 'Sevinch Aliyeva',
          relative1Phone: 998951112004,
        }),
        studentRow(target.name, {
          relative1FullName: 'Sevinch Aliyeva',
          relative1Phone: 998951112004,
        }),
      ]);
      expect(answer.clean).toBe(true);
      expect(answer.rows.map((row) => [row.rowNumber, row.linked, row.held])).toEqual([
        [3, [], []],
        [4, [], []],
      ]);
    });
  });

  describe('a relative of another branch', () => {
    it('is refused like an unknown id when it does not hold the phone of the row, on the preview and the confirm, changing nothing; and linked, as by hand, when it holds it under another name', async () => {
      const southPhone = 998951119999;
      const southClass = await newClass(25, t.south, southYear);
      const inSouth = await upload(
        await filledTemplate([
          studentRow(southClass.name, {
            relative1FullName: 'Feruza Tursunova',
            relative1Phone: southPhone,
          }),
        ]),
        t.admin,
        t.south,
      );
      const southImport = studentImportPreviewSchema.parse(inSouth.body).importId;
      expect(
        studentImportConfirmResultSchema.parse(
          (await confirm(southImport, {}, t.admin, t.south)).body,
        ).outcome,
      ).toBe('saved');
      const southRelative = await t.database.migrator
        .selectFrom('relatives')
        .select('id')
        .where('phone', '=', '+998951119999')
        .executeTakeFirstOrThrow();
      // A phone of the north held under another name, whose row is offered its own holder.
      const northTarget = await newClass();
      const northHeld = await uploaded([
        studentRow(northTarget.name, {
          relative1FullName: 'Oydin Rasulova',
          relative1Phone: 998951112005,
        }),
      ]);
      expect((await confirmed(northHeld.importId)).outcome).toBe('saved');
      const target = await newClass();
      const answer = await uploaded([
        studentRow(target.name, {
          relative1FullName: 'Oydin Qosimova',
          relative1Phone: 998951112005,
        }),
        studentRow(target.name, {
          relative1FullName: 'Feruza Tursunboyeva',
          relative1Phone: southPhone,
        }),
      ]);
      const before = [await rowsOf(), await importRows()];
      const wrong = {
        relativeLinks: [{ rowNumber: 3, position: 1, relativeId: southRelative.id }],
      };
      const previewed = studentImportPreviewSchema.parse(
        (await preview(answer.importId, wrong)).body,
      );
      expect(codesAt(previewed, 3)).toEqual(['relative1Phone:relative_phone_changed']);
      const refused = await confirmed(answer.importId, wrong);
      expect(refused.outcome).toBe('not_clean');
      if (refused.outcome === 'not_clean') {
        expect(codesAt(refused.preview, 3)).toEqual(['relative1Phone:relative_phone_changed']);
      }
      expect([await rowsOf(), await importRows()]).toEqual(before);
      // The phone match shows the holder of another branch with its id, as by hand (decision 3 of 2.5a).
      expect(rowAt(answer, 4).held).toEqual([
        {
          position: 1,
          holder: { id: southRelative.id, fullName: 'Feruza Tursunova', students: 1 },
          linked: false,
        },
      ]);
      const northHolder = rowAt(answer, 3).held[0]?.holder.id ?? '';
      const saved = await confirmed(answer.importId, {
        relativeLinks: [
          { rowNumber: 3, position: 1, relativeId: northHolder },
          { rowNumber: 4, position: 1, relativeId: southRelative.id },
        ],
      });
      expect(saved.outcome).toBe('saved');
      const links = await t.database.migrator
        .selectFrom('student_relatives')
        .select('branch_id')
        .where('relative_id', '=', southRelative.id)
        .execute();
      expect(links.map((link) => link.branch_id).sort()).toEqual([t.north, t.south].sort());
    });
  });

  describe('nothing outside a confirm', () => {
    it('a preview of a clean file leaves every table of the confirm and the log as they were, in both branches', async () => {
      const target = await newClass();
      const answer = await uploaded([studentRow(target.name), studentRow(target.name)]);
      expect(answer.clean).toBe(true);
      const before = await rowsOf();
      const again = await preview(answer.importId);
      expect(again.status).toBe(200);
      expect(studentImportPreviewSchema.parse(again.body).clean).toBe(true);
      expect(await rowsOf()).toEqual(before);
    });

    it('refuses a file that is not the template and one over 5 MB, keeping nothing', async () => {
      const before = await importRows();
      const target = await newClass();
      refusedWith(
        await upload(
          await filledTemplate([studentRow(target.name)], (sheet) => {
            sheet.name = 'Pupils';
          }),
        ),
        422,
        'import_not_template',
      );
      refusedWith(await upload(Buffer.alloc(5 * 1024 * 1024 + 1, 1)), 413, 'import_file_too_large');
      refusedWith(
        await t.put('/api/people/students/imports', t.north, { rows: [] }),
        422,
        'import_not_template',
      );
      expect(await importRows()).toEqual(before);
    });

    it('answers 404 for an import of another branch and an unknown one on the preview and the confirm, changing nothing', async () => {
      // A clean row that would write its class and group rows, were the import found.
      const south = await newClass(25, t.south, southYear);
      count += 1;
      const southGroup = `7-N-${letters(count + 300)}`;
      await classes.group(t.south, southYear, await classes.subject({ grades: [7] }), [south.id], {
        name: southGroup,
      });
      const inSouth = await upload(
        await filledTemplate([studentRow(south.name, { group1: southGroup })]),
        t.admin,
        t.south,
      );
      expect(studentImportPreviewSchema.parse(inSouth.body).clean).toBe(true);
      const southId = studentImportPreviewSchema.parse(inSouth.body).importId;
      const before = [await rowsOf(), await importRows()];
      for (const id of [southId, UNKNOWN]) {
        refusedWith(await preview(id), 404, 'not_found');
        refusedWith(await confirm(id), 404, 'not_found');
        // Also to the Super Admin, in the north.
        refusedWith(await preview(id, {}, t.admin), 404, 'not_found');
        refusedWith(await confirm(id, {}, t.admin), 404, 'not_found');
      }
      expect([await rowsOf(), await importRows()]).toEqual(before);
    });
  });

  describe('two confirms at the same moment', () => {
    /** Runs a transaction of the application that holds `lock` until released. */
    async function holding(
      lock: (transaction: Parameters<Parameters<Transactions['run']>[1]>[0]) => Promise<void>,
    ) {
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let ready: () => void = () => undefined;
      const isReady = new Promise<void>((resolve) => {
        ready = resolve;
      });
      const done = t.app.get(Transactions).run([t.north], async (transaction) => {
        await lock(transaction);
        ready();
        await released;
      });
      await isReady;
      return { release, done };
    }

    async function waiting(count: number) {
      for (let attempt = 0; attempt < 200; attempt += 1) {
        const found = await sql<{ waiting: number }>`
          select count(distinct l.pid)::int as waiting
          from pg_locks l join pg_stat_activity a on a.pid = l.pid
          where a.datname = current_database() and not l.granted
        `.execute(t.database.migrator);
        if ((found.rows[0]?.waiting ?? 0) >= count) {
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error(`${String(count)} requests never waited.`);
    }

    const started = (work: () => PromiseLike<Response>) =>
      new Promise<Response>((resolve, reject) => {
        work().then(resolve, reject);
      });

    it('of one import: one saves, the other is refused as confirmed already', async () => {
      const target = await newClass();
      const answer = await uploaded([studentRow(target.name)]);
      const held = await holding(async (transaction) => {
        await transaction
          .selectFrom('student_imports')
          .select('id')
          .where('id', '=', answer.importId)
          .forUpdate()
          .execute();
      });
      const one = started(() => confirm(answer.importId));
      const two = started(() => confirm(answer.importId));
      await waiting(2);
      held.release();
      await held.done;
      const answers = await Promise.all([one, two]);
      const outcomes = answers.map((response) =>
        response.status === 200
          ? studentImportConfirmResultSchema.parse(response.body).outcome
          : errorCode(response),
      );
      expect(outcomes.sort()).toEqual(['import_already_confirmed', 'saved']);
    });

    it('of two uploads of one file: the second waits for the first and finds it imported', async () => {
      const target = await newClass();
      const bytes = await filledTemplate([studentRow(target.name)]);
      const first = studentImportPreviewSchema.parse((await upload(bytes)).body);
      const second = studentImportPreviewSchema.parse((await upload(bytes)).body);
      const hash = (
        await t.database.migrator
          .selectFrom('student_imports')
          .select('file_sha256')
          .where('id', '=', first.importId)
          .executeTakeFirstOrThrow()
      ).file_sha256;
      // The lock both confirms take before they look for an earlier import of the file.
      const held = await holding(async (transaction) => {
        await sql`select pg_advisory_xact_lock(hashtextextended(${`student_import:${t.north}:${hash}`}, 0))`.execute(
          transaction,
        );
      });
      const one = started(() => confirm(first.importId));
      const two = started(() => confirm(second.importId));
      await waiting(2);
      held.release();
      await held.done;
      const answers = await Promise.all([one, two]);
      const outcomes = answers.map((response) =>
        response.status === 200
          ? studentImportConfirmResultSchema.parse(response.body).outcome
          : errorCode(response),
      );
      expect(outcomes.sort()).toEqual(['import_already_done', 'saved']);
    });
  });

  // Task 11.10 (`04`, Excel import: "Each row with a contract number and date gets its UID on
  // confirming, as a student saved by hand, the rows taken in order of contract date and then of
  // the file"): rows of one grade, their contracts out of order in the file.
  describe('the UIDs given on confirming (task 11.10)', () => {
    it('gives the rows UIDs in order of contract date, then of the file, and none to a row without a contract', async () => {
      const target = await newClass(25);
      const rows = [
        studentRow(target.name, { contractSignedOn: '25.08.2026' }),
        studentRow(target.name, { contractSignedOn: '10.08.2026' }),
        studentRow(target.name, { contractNumber: undefined, contractSignedOn: undefined }),
        studentRow(target.name, { contractSignedOn: '25.08.2026' }),
        studentRow(target.name, { contractSignedOn: '01.08.2026' }),
      ];
      const before = await t.database.migrator
        .selectFrom('uid_sets')
        .select('last_number')
        .where('grade', '=', 7)
        .executeTakeFirstOrThrow();
      const answer = await uploaded(rows);
      expect(answer.clean, JSON.stringify(answer.rows)).toBe(true);
      // The preview gives nothing: it is rolled back.
      expect((await studentOf(rows[0]?.lastName))?.uid).toBeUndefined();
      expect((await confirmed(answer.importId)).outcome).toBe('saved');
      const uidOf = async (row: number) => (await studentOf(rows[row]?.lastName))?.uid;
      const number = (n: number) => `2607${String(before.last_number + n).padStart(3, '0')}`;
      // 1 August, 10 August, 25 August (the first in the file), 25 August (the later).
      expect(await Promise.all([4, 1, 0, 3].map(uidOf))).toEqual([
        number(1),
        number(2),
        number(3),
        number(4),
      ]);
      expect(await uidOf(2)).toBeNull();
      const given = await t.database.migrator
        .selectFrom('audit_log')
        .select('new_value')
        .where('action', '=', 'student.uid_given')
        .where('record_id', '=', String((await studentOf(rows[4]?.lastName))?.id))
        .execute();
      expect(given).toEqual([
        { new_value: { uid: number(1), grade: 7, importId: answer.importId } },
      ]);
    });
  });

  describe('the day of an earlier import', () => {
    it('is the day in the time zone of the branch: a confirm at 00:05 in Tashkent is of that day', async () => {
      // Last in the file: the clock moves forward for this test only.
      const before = t.clock.now();
      try {
        // 19:05 on 10 October in UTC, ten minutes after the clock of the file (sessions stay alive).
        t.clock.set('2026-10-11T00:05:00+05:00');
        const target = await newClass();
        const bytes = await filledTemplate([studentRow(target.name)]);
        const first = studentImportPreviewSchema.parse((await upload(bytes)).body);
        expect((await confirmed(first.importId)).outcome).toBe('saved');
        const again = studentImportPreviewSchema.parse((await upload(bytes)).body);
        expect(again.alreadyImportedOn).toBe('2026-10-11');
      } finally {
        t.clock.set(before);
      }
    });
  });
});
