import type {
  AcademicYear,
  Division,
  Subject,
  SubjectQuarter,
  SubjectQuarterWeights,
} from '@sodiq/shared';
import { EXPORT_TEXTS, SUBJECT_EXPORT_COLUMNS } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import {
  actionsInHeader,
  edit,
  moreActionNames,
  panelActionNames,
  panelActions,
  savedInPanel,
} from '@/testing/panel';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf } from '@/testing/render-app';
import { savedRecordPanel } from '@/testing/new-record';

const PATH = '/setup/subjects';
/**
 * The list with "All" chosen in its status filter: it opens on the active
 * subjects (owner, 28 November 2026), and these tests read the archived one too.
 */
const EVERY_STATUS = `${PATH}?f=${encodeURIComponent(JSON.stringify({ status: '*' }))}`;

const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const ARCHIVED_AT = '2026-10-09T04:00:00.000Z';

const STEAM = uid(11);
const TUTORS = uid(12);

const academic = (departments = [STEAM, TUTORS]): Division => ({
  id: uid(1),
  names: { uz: 'Oʻquv boʻlimi', ru: 'Учебный отдел', en: 'Academic' },
  builtIn: true,
  archivedAt: null,
  departments: [
    {
      id: STEAM,
      names: { uz: 'STEAM', ru: 'STEAM', en: 'STEAM' },
      archivedAt: departments.includes(STEAM) ? null : ARCHIVED_AT,
    },
    {
      id: TUTORS,
      names: { uz: 'Tyutorlar', ru: 'Тьюторы', en: 'Tutors' },
      archivedAt: departments.includes(TUTORS) ? null : ARCHIVED_AT,
    },
  ],
});

const MATHS: Subject = {
  codesOn: false,
  departmentSince: null,
  departmentMove: null,
  id: uid(21),
  names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
  departmentId: STEAM,
  grades: [5, 6, 7],
  colour: 'blue',
  journalType: 'graded',
  ratingExam: true,
  groupSubject: false,
  languageRule: true,
  demanding: true,
  archivedAt: null,
  quarterWeightsMissing: 3,
  quarterCount: 4,
};

const PHYSICS: Subject = {
  ...MATHS,
  id: uid(22),
  names: { uz: 'Fizika', ru: 'Физика', en: 'Physics' },
  colour: 'violet',
  ratingExam: false,
  demanding: false,
  quarterWeightsMissing: 4,
  quarterCount: 4,
};

const SPIRIT: Subject = {
  ...MATHS,
  id: uid(23),
  names: { uz: 'Maʼnaviyat soati', ru: 'Час духовности', en: 'Spiritual hour' },
  departmentId: TUTORS,
  departmentSince: null,
  departmentMove: null,
  grades: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  colour: 'green',
  journalType: 'attendance_only',
  ratingExam: false,
  demanding: false,
  quarterWeightsMissing: null,
  quarterCount: null,
};

const OLD: Subject = {
  ...PHYSICS,
  id: uid(24),
  names: { uz: 'Chizmachilik', ru: 'Черчение', en: 'Drawing' },
  archivedAt: ARCHIVED_AT,
  quarterWeightsMissing: 0,
};

const YEAR: AcademicYear = {
  id: uid(31),
  name: '2026–2027',
  startDate: '2026-09-01',
  endDate: '2027-06-30',
  status: 'current',
  quarters: [1, 2, 3, 4].map((number) => ({ number, startDate: null, endDate: null })),
};

const quarter = (number: number, weights: SubjectQuarter['weights'] = null): SubjectQuarter => ({
  quarterId: uid(40 + number),
  number,
  startDate: null,
  endDate: null,
  weights,
  fits: weights !== null,
  graded: true,
  ratingExam: weights?.ratingExam != null,
});

const RATED = { attendance: 10, classwork: 30, homework: 20, ratingExam: 40 };

const superAdmin = () =>
  sessionOf({ assignments: [{ role: 'super_admin', branchId: null }], branches: [NORTH] });

const principal = () =>
  sessionOf({ assignments: [{ role: 'principal', branchId: NORTH.id }], branches: [NORTH] });

const rowsDrawn = (): string[][] =>
  [...document.querySelectorAll('tbody tr')].map((row) =>
    [...row.querySelectorAll('td')].map((cell) => cell.textContent ?? ''),
  );

const rowButton = (name: string) => screen.getByText(name, { selector: 'button *, button' });

const type = (input: HTMLElement, value: string): void => {
  fireEvent.change(input, { target: { value } });
};

async function openList({
  session = superAdmin(),
  subjects = [MATHS, PHYSICS, SPIRIT, OLD],
  divisions = [academic()],
  years = [YEAR],
  quarters = [quarter(1), quarter(2), quarter(3), quarter(4)],
  extra = {},
  language = 'en',
  mayMoveDepartment = true,
  maySwitchCodes = true,
  path = PATH,
}: {
  session?: ReturnType<typeof superAdmin>;
  subjects?: Subject[];
  divisions?: Division[];
  years?: AcademicYear[];
  quarters?: SubjectQuarter[];
  extra?: Record<string, (body: unknown) => Response>;
  language?: 'en' | 'ru';
  mayMoveDepartment?: boolean;
  maySwitchCodes?: boolean;
  path?: string;
} = {}) {
  const account = { ...session, language };
  const answer = (rows: SubjectQuarter[]): SubjectQuarterWeights => ({
    yearId: YEAR.id,
    yearStatus: 'current',
    quarters: rows,
  });
  // The list read again after a new subject is saved holds it.
  const listed = [...subjects];
  const calls = fakeApi({
    'GET /api/auth/session': () => json(account),
    'GET /api/setup/subjects': () => json({ subjects: listed, mayMoveDepartment, maySwitchCodes }),
    // Task 11.27: the codes switch.
    [`PUT /api/setup/subjects/${MATHS.id}/codes`]: (body) =>
      json({ ...MATHS, ...(body as object) }),
    'GET /api/setup/divisions': () => json({ divisions, staffCounts: [] }),
    'GET /api/setup/academic-years': () => json({ years }),
    [`GET /api/setup/subjects/${MATHS.id}/quarter-weights`]: () => json(answer(quarters)),
    [`GET /api/setup/subjects/${PHYSICS.id}/quarter-weights`]: () => json(answer(quarters)),
    'POST /api/setup/subjects': (body) => {
      const added: Subject = {
        ...MATHS,
        ...(body as object),
        id: uid(25),
        quarterWeightsMissing: 4,
        quarterCount: 4,
      };
      listed.push(added);
      return json(added, 201);
    },
    [`GET /api/setup/subjects/${uid(25)}/quarter-weights`]: () => json(answer(quarters)),
    [`PUT /api/setup/subjects/${MATHS.id}`]: (body) => json({ ...MATHS, ...(body as object) }),
    [`PUT /api/setup/subjects/${PHYSICS.id}`]: (body) => json({ ...PHYSICS, ...(body as object) }),
    [`PUT /api/setup/subjects/${SPIRIT.id}`]: (body) => json({ ...SPIRIT, ...(body as object) }),
    [`PUT /api/setup/subjects/${MATHS.id}/quarter-weights/${uid(41)}`]: (body) =>
      json(answer([quarter(1, body as SubjectQuarter['weights']), ...quarters.slice(1)])),
    [`POST /api/setup/subjects/${MATHS.id}/quarter-weights/copy`]: () =>
      json(answer([1, 2, 3, 4].map((number) => quarter(number, RATED)))),
    [`POST /api/setup/subjects/${OLD.id}/restore`]: () =>
      refusal('subject_department_archived', 409),
    ...extra,
  });
  const shell = renderApp(path, language);
  const texts = language === 'ru' ? (await import('@/i18n/locales/ru')).ru : en;
  await screen.findByRole('heading', { name: texts.setup.subjects.title });
  if (subjects.length > 0) {
    await screen.findByRole('table', { name: texts.setup.subjects.caption });
  }
  return { ...shell, calls };
}

async function goOn(action: string): Promise<void> {
  const dialog = await screen.findByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name: action }));
  await waitFor(() => {
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
}

const subjectsText = en.setup.subjects;

// docs/spec/05-classes-groups-subjects.md, Subject and "Grading weights on a
/** A distribution's "Change distribution" pressed in its section: its form. */
async function changeWeights(panel: HTMLElement, name: string): Promise<HTMLElement> {
  fireEvent.click(
    await within(panel).findByRole('button', {
      name: en.setup.subjects.changeWeightsOf.replace('{{name}}', name),
    }),
  );
  return within(panel).findByRole('form', { name });
}

// subject"; the owner's answers 3 to 8; the plan approved on pull request #52.
describe('the subjects page', () => {
  it('lists the subjects with their department, grades, journal type and quarters, and no daily distribution (task 11.17)', async () => {
    await openList({ path: EVERY_STATUS });

    expect(rowsDrawn().map((row) => row.slice(1, 7))).toEqual([
      [
        'Mathematics',
        'STEAM',
        // Grades as ranges, quarters "n of N" (findings 19 and 20).
        '5–7',
        subjectsText.journalTypes.graded,
        subjectsText.yes,
        '3 of 4 not set',
      ],
      [
        'Physics',
        'STEAM',
        '5–7',
        subjectsText.journalTypes.graded,
        subjectsText.no,
        '4 of 4 not set',
      ],
      [
        'Spiritual hour',
        'Tutors',
        '1–11',
        subjectsText.journalTypes.attendance_only,
        subjectsText.no,
        subjectsText.none,
      ],
      [
        'Drawing',
        'STEAM',
        '5–7',
        subjectsText.journalTypes.graded,
        subjectsText.no,
        subjectsText.allSet,
      ],
    ]);
  });

  it('names the subjects in Russian when Russian is chosen', async () => {
    await openList({ subjects: [MATHS, PHYSICS], language: 'ru' });

    expect(rowsDrawn().map((row) => row[1])).toEqual(['Математика', 'Физика']);
  });

  // Task 11.17: a graded subject is saved with no daily distribution; the form asks for none.
  it('saves a new graded subject with no daily distribution', async () => {
    const { calls } = await openList();

    fireEvent.click(screen.getByRole('button', { name: subjectsText.add }));
    // In the side panel beside the list (task 2.7c-2a), not above it.
    const form = within(
      await screen.findByRole('complementary', { name: subjectsText.newTitle }),
    ).getByRole('form', { name: subjectsText.newTitle });
    type(within(form).getByLabelText(subjectsText.nameUz), 'Kimyo');
    type(within(form).getByLabelText(subjectsText.nameRu), 'Химия');
    type(within(form).getByLabelText(subjectsText.nameEn), 'Chemistry');
    fireEvent.change(within(form).getByLabelText(subjectsText.department), {
      target: { value: STEAM },
    });
    fireEvent.click(within(form).getByLabelText(subjectsText.grade.replace('{{grade}}', '8')));
    fireEvent.click(within(form).getByLabelText(subjectsText.grade.replace('{{grade}}', '9')));
    expect(within(form).queryByLabelText(subjectsText.parts.attendance)).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));

    await waitFor(() => {
      expect(calls.find((call) => call.route === 'POST /api/setup/subjects')?.body).toEqual({
        names: { uz: 'Kimyo', ru: 'Химия', en: 'Chemistry' },
        departmentId: STEAM,
        grades: [8, 9],
        colour: 'blue',
        journalType: 'graded',
        ratingExam: false,
        groupSubject: false,
        languageRule: true,
        demanding: false,
      });
    });
    // The panel shows the saved record (task 2.7c-2a).
    await savedRecordPanel(subjectsText.newTitle);
  });

  // Task 9.4d: a subject taught from grade 0 (05, Class: "Grade (0–11)").
  it('offers grade 0 to 11 and sends grades 0 and 1', async () => {
    const { calls } = await openList();
    fireEvent.click(screen.getByRole('button', { name: subjectsText.add }));
    const form = within(
      await screen.findByRole('complementary', { name: subjectsText.newTitle }),
    ).getByRole('form', { name: subjectsText.newTitle });
    for (const grade of [0, 11]) {
      expect(
        within(form).getByLabelText(subjectsText.grade.replace('{{grade}}', String(grade))),
      ).toBeDefined();
    }
    type(within(form).getByLabelText(subjectsText.nameUz), 'Oʻqish');
    type(within(form).getByLabelText(subjectsText.nameRu), 'Чтение');
    type(within(form).getByLabelText(subjectsText.nameEn), 'Reading');
    fireEvent.change(within(form).getByLabelText(subjectsText.department), {
      target: { value: STEAM },
    });
    fireEvent.click(within(form).getByLabelText(subjectsText.grade.replace('{{grade}}', '1')));
    fireEvent.click(within(form).getByLabelText(subjectsText.grade.replace('{{grade}}', '0')));
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(calls.find((call) => call.route === 'POST /api/setup/subjects')?.body).toMatchObject({
        grades: [0, 1],
      });
    });
  });

  it('sends an attendance-only subject without weights and without a rating exam', async () => {
    const { calls } = await openList();

    fireEvent.click(screen.getByRole('button', { name: subjectsText.add }));
    // In the side panel beside the list (task 2.7c-2a), not above it.
    const form = within(
      await screen.findByRole('complementary', { name: subjectsText.newTitle }),
    ).getByRole('form', { name: subjectsText.newTitle });
    type(within(form).getByLabelText(subjectsText.nameUz), 'Uy vazifasi soati');
    type(within(form).getByLabelText(subjectsText.nameRu), 'Час домашнего задания');
    type(within(form).getByLabelText(subjectsText.nameEn), 'Homework slot');
    fireEvent.change(within(form).getByLabelText(subjectsText.department), {
      target: { value: TUTORS },
    });
    fireEvent.click(within(form).getByLabelText(subjectsText.grade.replace('{{grade}}', '5')));
    fireEvent.change(within(form).getByLabelText(subjectsText.journalType), {
      target: { value: 'attendance_only' },
    });
    expect(within(form).queryByLabelText(subjectsText.parts.attendance)).toBeNull();
    expect(within(form).queryByLabelText(subjectsText.ratingExam)).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));

    await waitFor(() => {
      expect(calls.find((call) => call.route === 'POST /api/setup/subjects')?.body).toMatchObject({
        journalType: 'attendance_only',
        ratingExam: false,
      });
    });
  });

  // The owner's change of 7 November 2026 (#316): the import, beside "Add subject".
  it('links to the import from Excel for a role that creates subjects', async () => {
    await openList();

    expect(
      screen.getByRole('link', { name: en.setup.subjectImport.open }).getAttribute('href'),
    ).toBe('/setup/subjects/import');
  });

  // The review's correction 1: a switched-off action says what is missing.
  it('switches "Add subject" off and says why while Academic has no active department', async () => {
    await openList({ divisions: [academic([])] });

    expect(screen.getByRole('button', { name: subjectsText.add })).toHaveProperty('disabled', true);
    expect(screen.getByText(subjectsText.needsDepartment)).toBeDefined();
  });

  // Issue #39, hand test of 13 October 2026, finding 18 (task 2.7b-2, decision
  // 7): a save that changes what the form shows keeps the form and its sign.
  it('keeps "Saved." after an edit that changes what the panel shows', async () => {
    let subjects = [MATHS, PHYSICS, SPIRIT, OLD];
    const saveOne = (one: Subject) => (body: unknown) => {
      const saved = { ...one, ...(body as object) };
      subjects = subjects.map((item) => (item.id === one.id ? saved : item));
      return json(saved);
    };
    await openList({
      extra: {
        'GET /api/setup/subjects': () =>
          json({ subjects, mayMoveDepartment: true, maySwitchCodes: false }),
        [`PUT /api/setup/subjects/${PHYSICS.id}`]: saveOne(PHYSICS),
      },
    });
    fireEvent.click(rowButton('Physics'));
    const panel = await screen.findByRole('complementary', { name: 'Physics' });
    const form = await edit(panel, 'Physics');
    fireEvent.click(within(form).getByLabelText(subjectsText.demanding));
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    // Task 2.7c-2b-1: the form closes and the bottom row keeps "Saved." while
    // the record is read again with what the save changed.
    await savedInPanel(panel);
    await waitFor(() => {
      expect(subjects.find((one) => one.id === PHYSICS.id)?.demanding).toBe(true);
    });
    expect(panelActions(panel)?.textContent).toContain(en.form.saved);
  });

  // Task 11.17: an attendance-only subject made graded asks for no daily distribution.
  it('makes an attendance-only subject graded without asking for a daily distribution', async () => {
    const { calls } = await openList();
    fireEvent.click(rowButton('Spiritual hour'));
    const panel = await screen.findByRole('complementary', { name: 'Spiritual hour' });
    const form = await edit(panel, 'Spiritual hour');

    fireEvent.change(within(form).getByLabelText(subjectsText.journalType), {
      target: { value: 'graded' },
    });
    expect(within(form).queryByLabelText(subjectsText.parts.attendance)).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));

    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `PUT /api/setup/subjects/${SPIRIT.id}`)?.body,
      ).toMatchObject({ journalType: 'graded' });
    });
    expect(
      calls.find((call) => call.route === `PUT /api/setup/subjects/${SPIRIT.id}`)?.body,
    ).not.toHaveProperty('daily');
  });

  it('sets quarter 1 with four parts for a rating subject and copies it after asking when other quarters are set', async () => {
    const { calls } = await openList({
      quarters: [quarter(1, RATED), quarter(2), quarter(3, RATED), quarter(4)],
      extra: {
        // Task 9.1: quarter 1 holds a distribution, so its change asks for a reason; the
        // copy changes no stored grade here and asks as before.
        [`POST /api/setup/subjects/${MATHS.id}/quarter-weights/${uid(41)}/preview`]: () =>
          json({
            reasonRequired: true,
            quarters: [{ quarterId: uid(41), number: 1, journals: [] }],
          }),
        [`POST /api/setup/subjects/${MATHS.id}/quarter-weights/copy/preview`]: () =>
          json({ reasonRequired: false, quarters: [] }),
      },
    });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });

    const first = await changeWeights(panel, subjectsText.quarter.replace('{{n}}', '1'));
    expect(within(first).getByLabelText(subjectsText.parts.ratingExam)).toHaveProperty(
      'value',
      '40',
    );
    type(within(first).getByLabelText(subjectsText.parts.classwork), '40');
    type(within(first).getByLabelText(subjectsText.parts.ratingExam), '30');
    fireEvent.click(within(first).getByRole('button', { name: en.form.save }));
    const dialog = within(await screen.findByRole('dialog', { name: en.results.change.title }));
    expect(dialog.getByText(en.results.change.noGrades)).toBeDefined();
    fireEvent.change(dialog.getByLabelText(en.results.change.reason), {
      target: { value: 'Agreed by the department' },
    });
    fireEvent.click(dialog.getByRole('button', { name: en.results.change.save }));
    await waitFor(() => {
      expect(
        calls.find(
          (call) => call.route === `PUT /api/setup/subjects/${MATHS.id}/quarter-weights/${uid(41)}`,
        )?.body,
      ).toEqual({
        attendance: 10,
        classwork: 40,
        homework: 20,
        ratingExam: 30,
        reason: 'Agreed by the department',
      });
    });
    await savedInPanel(panel);

    fireEvent.click(within(panel).getByRole('button', { name: subjectsText.copy }));
    await goOn(subjectsText.copy);
    await waitFor(() => {
      expect(
        calls.find(
          (call) => call.route === `POST /api/setup/subjects/${MATHS.id}/quarter-weights/copy`,
        )?.body,
      ).toEqual({ yearId: YEAR.id });
    });
  });

  // The owner's spec change of 10 November 2026 (`05`, Grades 0 and 1): a rating subject of grades
  // 0 to 4 has its one quarterly distribution; the second row of task 9.4f is gone.
  it('shows a rating subject of grades 1 and 5 its one distribution per quarter', async () => {
    await openList({
      subjects: [{ ...MATHS, grades: [1, 5] }, PHYSICS],
      quarters: [quarter(1, RATED), quarter(2, RATED), quarter(3, RATED), quarter(4, RATED)],
    });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    await within(panel).findAllByText(subjectsText.quarterly);
    expect(panel.querySelector('[data-primary]')).toBeNull();
    expect(within(panel).queryByText(/0–4/)).toBeNull();
  });

  // Task 9.1: a copy that changes stored distributions asks its reason, not the overwrite.
  it('asks the reason of a copy that changes stored distributions and sends it', async () => {
    const { calls } = await openList({
      quarters: [
        quarter(1, RATED),
        quarter(2),
        quarter(3, { ...RATED, classwork: 30, ratingExam: 50 }),
        quarter(4),
      ],
      extra: {
        [`POST /api/setup/subjects/${MATHS.id}/quarter-weights/copy/preview`]: () =>
          json({ reasonRequired: true, quarters: [] }),
      },
    });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    fireEvent.click(await within(panel).findByRole('button', { name: subjectsText.copy }));
    const dialog = within(await screen.findByRole('dialog', { name: en.results.change.title }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.change(dialog.getByLabelText(en.results.change.reason), {
      target: { value: 'One distribution for the year' },
    });
    fireEvent.click(dialog.getByRole('button', { name: en.results.change.save }));
    await waitFor(() => {
      expect(
        calls.find(
          (call) => call.route === `POST /api/setup/subjects/${MATHS.id}/quarter-weights/copy`,
        )?.body,
      ).toEqual({ yearId: YEAR.id, reason: 'One distribution for the year' });
    });
  });

  it('switches the copy off and says why while quarter 1 is not set', async () => {
    await openList();
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });

    const copy = await within(panel).findByRole('button', { name: subjectsText.copy });
    expect(copy).toHaveProperty('disabled', true);
    expect(within(panel).getByText(subjectsText.copyOff)).toBeDefined();
  });

  // The review's correction 1: without a planned or current year the section says so.
  it('says the quarterly distributions need a planned or current year when the branch has none', async () => {
    await openList({ years: [{ ...YEAR, status: 'closed' }] });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });

    expect(await within(panel).findByText(subjectsText.noYear)).toBeDefined();
    expect(within(panel).queryByRole('button', { name: subjectsText.copy })).toBeNull();
  });

  // Decision 17: only the Super Admin moves a subject to another department.
  // Task 2.2a, decision 13 and correction 7 of the review of pull request #53:
  // the teachers of this branch by name, those of other branches as a number.
  // Task 11.61 (`edge/journal`, Comments-only journals): a change to comments only that reaches
  // entries shows their counts per quarter and kind and sends Keep, or the Super Admin's Delete
  // with a reason, with the number shown.
  describe('a change to comments only', () => {
    const entriesRefusal = (mayDelete: boolean) => () =>
      Response.json(
        {
          error: {
            code: 'subject_comments_only_entries',
            message: 'ENGLISH TEXT FOR THE DEVELOPER',
            requestId: 'test-request',
            details: [
              {
                path: 'entries',
                code: 'attendance',
                message: 'x',
                quarter: 2,
                count: 3,
                mayDelete,
              },
              { path: 'entries', code: 'classwork', message: 'x', quarter: 2, count: 2, mayDelete },
            ],
          },
        },
        { status: 409 },
      );
    const answers = (mayDelete: boolean) => {
      let asked = false;
      return (body: unknown) => {
        if (!asked) {
          asked = true;
          return entriesRefusal(mayDelete)();
        }
        return json({ ...MATHS, ...(body as object) });
      };
    };
    const entriesText = subjectsText.entries;

    async function change(mayDelete: boolean) {
      const opened = await openList({
        extra: { [`PUT /api/setup/subjects/${MATHS.id}`]: answers(mayDelete) },
      });
      fireEvent.click(rowButton('Mathematics'));
      const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
      const form = await edit(panel, 'Mathematics');
      fireEvent.change(within(form).getByLabelText(subjectsText.journalType), {
        target: { value: 'comments_only' },
      });
      fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
      const dialog = await screen.findByRole('form', { name: entriesText.title });
      const puts = () =>
        opened.calls.filter((call) => call.route === `PUT /api/setup/subjects/${MATHS.id}`);
      return { dialog, puts };
    }

    it('lists the counts and sends Keep with the number shown, offering no Delete when not allowed', async () => {
      const { dialog, puts } = await change(false);
      const lines = [...dialog.querySelectorAll('[data-entry-counts] li')].map(
        (li) => li.textContent,
      );
      expect(lines).toEqual([
        `${entriesText.quarter.replace('{{number}}', '2')} · ${entriesText.kinds.attendance}: ${entriesText.count_other.replace('{{count}}', '3')}`,
        `${entriesText.quarter.replace('{{number}}', '2')} · ${entriesText.kinds.classwork}: ${entriesText.count_other.replace('{{count}}', '2')}`,
      ]);
      expect(within(dialog).queryByRole('button', { name: entriesText.delete })).toBeNull();
      fireEvent.click(within(dialog).getByRole('button', { name: entriesText.keep }));
      await waitFor(() => {
        expect(puts()).toHaveLength(2);
      });
      expect(puts()[0]?.body).not.toHaveProperty('entries');
      expect(puts()[1]?.body).toMatchObject({
        journalType: 'comments_only',
        ratingExam: false,
        entries: { choice: 'keep', seen: 5 },
      });
    });

    it('asks the reason of a Delete and sends it', async () => {
      const { dialog, puts } = await change(true);
      fireEvent.click(within(dialog).getByRole('button', { name: entriesText.delete }));
      fireEvent.click(within(dialog).getByRole('button', { name: entriesText.deleteNow }));
      expect(await within(dialog).findByText(entriesText.reasonMissing)).toBeDefined();
      expect(puts()).toHaveLength(1);
      fireEvent.change(within(dialog).getByLabelText(entriesText.reason, { exact: false }), {
        target: { value: 'Assessed by comments now' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: entriesText.deleteNow }));
      await waitFor(() => {
        expect(puts()).toHaveLength(2);
      });
      expect(puts()[1]?.body).toMatchObject({
        entries: { choice: 'delete', seen: 5, reason: 'Assessed by comments now' },
      });
    });
  });

  it('names the teachers of the branch and counts the others when a grade cannot be removed', async () => {
    const teacher = uid(91);
    await openList({
      extra: {
        [`PUT /api/setup/subjects/${MATHS.id}`]: () =>
          Response.json(
            {
              error: {
                code: 'subject_has_teachers',
                message: 'ENGLISH TEXT FOR THE DEVELOPER',
                requestId: 'test-request',
                details: [
                  { path: `staff.${teacher}`, code: 'teaches', message: 'x' },
                  { path: 'elsewhere', code: '2', message: 'x' },
                ],
              },
            },
            { status: 409 },
          ),
        'GET /api/people/staff': () =>
          json({
            today: '2026-10-10',
            staff: [
              {
                id: teacher,
                staffId: 'S-260007',
                firstName: 'Zarina',
                lastName: 'Hamidova',
                fatherName: null,
                categories: [],
                branches: [{ branchId: NORTH.id, name: 'North', main: true }],
                divisions: [],
                subjects: [],
                languages: [],
                phone: '+998901112233',
                status: 'active',
                planned: null,
                photoId: null,
                account: null,
              },
            ],
          }),
      },
    });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    const form = await edit(panel, 'Mathematics');
    fireEvent.click(
      within(form).getByLabelText(subjectsText.grade.replace('{{grade}}', String(MATHS.grades[0]))),
    );
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));

    expect(
      await within(panel).findByText(
        subjectsText.teachersHere.replace('{{names}}', 'Hamidova Zarina'),
      ),
    ).toBeDefined();
    expect(
      within(panel).getByText(subjectsText.teachersElsewhere_other.replace('{{n}}', '2')),
    ).toBeDefined();
  });

  // Task 3.4c (edge/people-roles-accounts, row 15; correction 2 of pull
  // request #101): a move carries a start date, and a refusal lists the loads
  // of the branch, each a link to its version, and counts the others.
  describe('the department move', () => {
    const VERSION = uid(95);
    const refusedMove = () =>
      Response.json(
        {
          error: {
            code: 'department_move_loads',
            message: 'ENGLISH TEXT FOR THE DEVELOPER',
            requestId: 'test-request',
            details: [
              {
                path: `load.${uid(96)}`,
                code: 'teaches',
                message: 'x',
                load: {
                  versionId: VERSION,
                  versionNumber: 2,
                  versionStartsOn: '2026-10-19',
                  unit: { kind: 'class', id: uid(97), name: 'Oxford', grade: 7 },
                  subjectId: MATHS.id,
                  teacher: { id: uid(98), name: 'Hamidova Zarina', vacancy: false },
                },
              },
              { path: 'elsewhere', code: '3', message: 'x' },
            ],
          },
        },
        { status: 409 },
      );

    it('asks for the start date only once the department changes, and sends it', async () => {
      const { calls } = await openList({
        extra: { [`PUT /api/setup/subjects/${MATHS.id}`]: refusedMove },
      });
      fireEvent.click(rowButton('Mathematics'));
      const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
      const form = await edit(panel, 'Mathematics');
      expect(within(form).queryByLabelText(subjectsText.departmentStartsOn)).toBeNull();
      fireEvent.change(within(form).getByLabelText(subjectsText.department), {
        target: { value: TUTORS },
      });
      fireEvent.change(within(form).getByLabelText(subjectsText.departmentStartsOn), {
        target: { value: '2026-11-02' },
      });
      fireEvent.click(within(form).getByRole('button', { name: en.form.save }));

      await waitFor(() => {
        expect(
          calls.find((call) => call.route === `PUT /api/setup/subjects/${MATHS.id}`)?.body,
        ).toMatchObject({ departmentId: TUTORS, departmentStartsOn: '2026-11-02' });
      });
      const list = await within(panel).findByRole('status', {
        name: en.people.moveLoads.title,
      });
      const link = within(list).getByRole('link');
      expect(link.getAttribute('href')).toBe(`/timetable/load?version=${VERSION}`);
      expect(link.parentElement?.textContent).toContain('7 Oxford · Mathematics · Hamidova Zarina');
      expect(
        within(list).getByText(en.people.moveLoads.elsewhere_other.replace('{{n}}', '3')),
      ).toBeDefined();
    });

    it('lists the loads in Russian', async () => {
      await openList({
        language: 'ru',
        extra: { [`PUT /api/setup/subjects/${MATHS.id}`]: refusedMove },
      });
      fireEvent.click(rowButton('Математика'));
      const panel = await screen.findByRole('complementary', { name: 'Математика' });
      const form = await edit(panel, 'Математика', ru.form.edit);
      fireEvent.change(within(form).getByLabelText(ru.setup.subjects.department), {
        target: { value: TUTORS },
      });
      fireEvent.change(within(form).getByLabelText(ru.setup.subjects.departmentStartsOn), {
        target: { value: '2026-11-02' },
      });
      fireEvent.click(within(form).getByRole('button', { name: ru.form.save }));

      const list = await within(panel).findByRole('status', { name: ru.people.moveLoads.title });
      expect(list.textContent).toContain('7 Oxford · Математика · Hamidova Zarina');
      expect(
        within(list).getByText(ru.people.moveLoads.elsewhere_other.replace('{{n}}', '3')),
      ).toBeDefined();
    });

    it('shows the date the department has held since', async () => {
      await openList({ subjects: [{ ...MATHS, departmentSince: '2026-11-02' }] });
      fireEvent.click(rowButton('Mathematics'));
      const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
      const term = await within(panel).findByText(subjectsText.department, { selector: 'dt' });
      expect(term.nextElementSibling?.textContent).toMatch(/^STEAM, since /);
    });
  });

  // Task 3.2a, decision 16: the groups of the branch by name, those of other branches as a number.
  it('names the groups of the branch and counts the others when a grade cannot be removed', async () => {
    const groupId = uid(92);
    await openList({
      extra: {
        [`PUT /api/setup/subjects/${MATHS.id}`]: () =>
          Response.json(
            {
              error: {
                code: 'subject_grade_groups',
                message: 'ENGLISH TEXT FOR THE DEVELOPER',
                requestId: 'test-request',
                details: [
                  { path: `group.${groupId}`, code: 'needs', message: 'x' },
                  { path: 'elsewhere', code: '3', message: 'x' },
                ],
              },
            },
            { status: 409 },
          ),
        'GET /api/groups': () =>
          json({
            groups: [
              {
                id: groupId,
                academicYearId: YEAR.id,
                yearName: YEAR.name,
                yearStatus: 'current',
                subject: { id: MATHS.id, names: MATHS.names, languageRule: true },
                name: '5-M-1',
                language: 'uz',
                maxSize: 20,
                sex: null,
                grades: [5],
                classes: [
                  { id: uid(93), grade: 5, name: 'Oxford', language: 'uz', archived: false },
                ],
                kind: 'split',
                students: 0,
                teacher: null,
                archived: false,
                version: 0,
              },
            ],
          }),
      },
    });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    const form = await edit(panel, 'Mathematics');
    fireEvent.click(
      within(form).getByLabelText(subjectsText.grade.replace('{{grade}}', String(MATHS.grades[0]))),
    );
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    expect(await within(panel).findByText(en.errors.subject_grade_groups)).toBeDefined();
    expect(
      await within(panel).findByText(subjectsText.groupsHere.replace('{{names}}', '5-M-1')),
    ).toBeDefined();
    expect(
      within(panel).getByText(subjectsText.groupsElsewhere_other.replace('{{n}}', '3')),
    ).toBeDefined();
  });

  it('keeps the department of a subject fixed in the edit of the Academic Vice Principal, saying why', async () => {
    await openList({
      session: sessionOf({
        assignments: [{ role: 'academic_vice_principal', branchId: NORTH.id }],
        branches: [NORTH],
      }),
      mayMoveDepartment: false,
      maySwitchCodes: false,
    });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });

    const form = await edit(panel, 'Mathematics');
    expect(within(form).getByLabelText(subjectsText.department)).toHaveProperty('disabled', true);
    expect(within(form).getByText(subjectsText.departmentLocked)).toBeDefined();
  });

  // Task 11.27 (`09`, Codes; `02`, Academic Vice Principal: "subjects (except the codes switch)"):
  // the Super Admin ticks the switch and it is saved; every other reader sees it read only.
  it('lets the Super Admin switch codes on, and shows the switch read only to the Academic Vice Principal', async () => {
    const { calls } = await openList();
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    const codes = within(panel).getByRole('region', { name: subjectsText.codes.title });
    fireEvent.click(within(codes).getByRole('checkbox', { name: subjectsText.codes.switch }));
    await waitFor(() => {
      expect(
        calls.find((call) => call.route.startsWith('PUT') && call.route.endsWith('/codes'))?.body,
      ).toEqual({ codesOn: true });
    });
  });

  it('shows the codes switch read only when the server says the reader may not switch it', async () => {
    const { calls } = await openList({
      session: sessionOf({
        assignments: [{ role: 'academic_vice_principal', branchId: NORTH.id }],
        branches: [NORTH],
      }),
      maySwitchCodes: false,
    });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    const codes = within(panel).getByRole('region', { name: subjectsText.codes.title });
    expect(within(codes).queryByRole('checkbox')).toBeNull();
    expect(within(codes).getByText(subjectsText.codes.off)).toBeDefined();
    expect(calls.some((call) => call.route.endsWith('/codes'))).toBe(false);
  });

  // The review of #52: the server decides the move from every current
  // assignment, so the screen follows its answer, not the role shown.
  it('lets an account that also holds the Super Admin move a subject while the Academic Vice Principal is shown', async () => {
    await openList({
      session: sessionOf({
        assignments: [
          { role: 'academic_vice_principal', branchId: NORTH.id },
          { role: 'super_admin', branchId: null },
        ],
        branches: [NORTH],
      }),
      mayMoveDepartment: true,
      maySwitchCodes: false,
    });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });

    const form = await edit(panel, 'Mathematics');
    expect(within(form).getByLabelText(subjectsText.department)).toHaveProperty('disabled', false);
    expect(within(form).queryByText(subjectsText.departmentLocked)).toBeNull();
  });

  it('shows the Principal the list and the panel without add, forms or archive', async () => {
    await openList({ session: principal() });

    expect(screen.queryByRole('button', { name: subjectsText.add })).toBeNull();
    // Nor the import (#316), which creates subjects.
    expect(screen.queryByRole('link', { name: en.setup.subjectImport.open })).toBeNull();
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    expect(within(panel).queryByRole('form')).toBeNull();
    expect(within(panel).queryByRole('button', { name: subjectsText.archiveSubject })).toBeNull();
    expect(panelActions(panel)).toBeNull();
    expect(
      within(panel).queryByRole('button', {
        name: subjectsText.changeWeightsOf.replace(
          '{{name}}',
          subjectsText.quarter.replace('{{n}}', '1'),
        ),
      }),
    ).toBeNull();
  });

  it('shows an archived subject with Restore and no Edit', async () => {
    await openList({ path: EVERY_STATUS });
    fireEvent.click(rowButton('Drawing'));
    const panel = await screen.findByRole('complementary', { name: 'Drawing' });
    expect(panelActionNames(panel)).toEqual([subjectsText.restoreSubject]);
  });

  it('shows a subject to read with Edit and Archive in the header, and one of its forms at a time', async () => {
    await openList();
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    expect(within(panel).queryByRole('form')).toBeNull();
    expect(panelActionNames(panel)).toEqual([en.form.edit]);
    expect(await moreActionNames(panel)).toEqual([subjectsText.archiveSubject]);
    expect(actionsInHeader(panel)).toBe(true);

    const first = subjectsText.quarter.replace('{{n}}', '1');
    const open = await changeWeights(panel, first);
    expect(panelActions(panel)).toBeNull();
    type(within(open).getByLabelText(subjectsText.parts.attendance), '20');
    fireEvent.click(
      within(panel).getByRole('button', {
        name: subjectsText.changeWeightsOf.replace(
          '{{name}}',
          subjectsText.quarter.replace('{{n}}', '2'),
        ),
      }),
    );
    await goOn(en.unsent.stay);
    expect(within(panel).getByRole('form', { name: first })).toBe(open);
    fireEvent.click(within(open).getByRole('button', { name: en.form.cancel }));
    await goOn(en.unsent.leave);
    await waitFor(() => {
      expect(within(panel).queryByRole('form')).toBeNull();
    });
    expect(panelActionNames(panel)).toEqual([en.form.edit]);
    expect(await moreActionNames(panel)).toEqual([subjectsText.archiveSubject]);
  });

  it('names a subject that is not restored because its department is archived', async () => {
    await openList({ path: EVERY_STATUS });
    fireEvent.click(rowButton('Drawing'));
    const panel = await screen.findByRole('complementary', { name: 'Drawing' });

    fireEvent.click(within(panel).getByRole('button', { name: subjectsText.restoreSubject }));
    await goOn(subjectsText.restore);

    expect(await within(panel).findByText(en.errors.subject_department_archived)).toBeDefined();
  });
});

/** The headers of the table, without the column of checkboxes. */
const headingsDrawn = (): string[] =>
  [...document.querySelectorAll('thead th')]
    .filter((cell) => cell.querySelector('input') === null)
    .map((cell) => cell.textContent ?? '');

// Task 2.2c-1: the Export button of the list, for the Principal too (`02`:
// "Exports are allowed"), and the columns of the file are those of the screen,
// with the same headings (`EXPORT_TEXTS` of `packages/shared`).
describe('the export of the subjects list', () => {
  it('is offered, and the columns of the screen are those of the file, with its headings', async () => {
    await openList({ session: principal() });
    expect(screen.getByRole('button', { name: en.list.export })).toBeTruthy();
    expect(headingsDrawn()).toEqual(
      SUBJECT_EXPORT_COLUMNS.map((key) => EXPORT_TEXTS.en.subjects.columns[key]),
    );
  });
});

// Task 3.6b-3, the plan approved on pull request #123 with corrections 1 and
// 2. Owner's answer of 15 October 2026, L195: "the record shows the old
// department until then". The server answers the department in force and the
// planned move; the form starts on the planned move, as the rules read it.
describe('a planned department move (task 3.6b-3)', () => {
  const PLANNED: Subject = {
    ...MATHS,
    departmentSince: '2026-09-15',
    departmentMove: { departmentId: TUTORS, startsOn: '2026-11-02' },
  };

  it('shows the department in force with its date and the move with its start date', async () => {
    await openList({ subjects: [PLANNED] });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    const term = await within(panel).findByText(subjectsText.department, { selector: 'dt' });
    const lines = [...(term.nextElementSibling?.querySelectorAll('span > span') ?? [])].map(
      (line) => line.textContent,
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^STEAM, since /);
    expect(lines[1]).toMatch(/^Moves to Tutors on /);
  });

  it('filters the list by the department in force, as the server shows it (correction 2)', async () => {
    // Physics is in Tutors today; Mathematics moves there on 2 November.
    await openList({
      subjects: [PLANNED, { ...PHYSICS, departmentId: TUTORS }],
      path: `${PATH}?f=${encodeURIComponent(JSON.stringify({ department: STEAM }))}`,
    });
    await waitFor(() => {
      expect(
        [...document.querySelectorAll('tbody tr')].map(
          (row) => row.querySelector('button')?.textContent,
        ),
      ).toEqual(['Mathematics']);
    });
  });

  it('starts the form on the planned department and date; a save that keeps them sends no start date', async () => {
    const { calls } = await openList({ subjects: [PLANNED] });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    const form = await edit(panel, 'Mathematics');
    expect(within(form).getByLabelText<HTMLSelectElement>(subjectsText.department).value).toBe(
      TUTORS,
    );
    expect(
      within(form).getByLabelText<HTMLInputElement>(subjectsText.departmentStartsOn).value,
    ).toBe('2026-11-02');
    fireEvent.change(within(form).getByLabelText(subjectsText.nameEn), {
      target: { value: 'Mathematics A' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      const sent = calls.find((call) => call.route === `PUT /api/setup/subjects/${MATHS.id}`);
      expect(sent?.body).toMatchObject({ departmentId: TUTORS });
      expect(sent?.body).not.toHaveProperty('departmentStartsOn');
    });
  });

  it('sends another start date as a change of the plan', async () => {
    const { calls } = await openList({ subjects: [PLANNED] });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    const form = await edit(panel, 'Mathematics');
    fireEvent.change(within(form).getByLabelText(subjectsText.departmentStartsOn), {
      target: { value: '2026-11-09' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `PUT /api/setup/subjects/${MATHS.id}`)?.body,
      ).toMatchObject({ departmentId: TUTORS, departmentStartsOn: '2026-11-09' });
    });
  });

  it('says that the department in force cancels the move, and sends no start date', async () => {
    const { calls } = await openList({ subjects: [PLANNED] });
    fireEvent.click(rowButton('Mathematics'));
    const panel = await screen.findByRole('complementary', { name: 'Mathematics' });
    const form = await edit(panel, 'Mathematics');
    expect(within(form).queryByText(/^Cancels the move to /)).toBeNull();
    fireEvent.change(within(form).getByLabelText(subjectsText.department), {
      target: { value: STEAM },
    });
    expect(within(form).getByText(/^Cancels the move to Tutors on /)).toBeDefined();
    expect(within(form).queryByLabelText(subjectsText.departmentStartsOn)).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      const sent = calls.find((call) => call.route === `PUT /api/setup/subjects/${MATHS.id}`);
      expect(sent?.body).toMatchObject({ departmentId: STEAM });
      expect(sent?.body).not.toHaveProperty('departmentStartsOn');
    });
  });
});
