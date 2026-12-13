import type {
  Role,
  StudentComments,
  StudentCommentsClass,
  StudentDetail,
  StudentListItem,
  StudentNote,
} from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { uz } from '@/i18n/locales/uz';
import { momentText, schoolDateText } from '@/lib/dates';
import { fakeApi, json, NORTH, refusal, renderApp, sessionOf } from '@/testing/render-app';

// Task 11.53 (`04`, Comments tab and the Student comments page; Notes on a student): the page of a
// class's students with their comments, the side panel's list and note form, and the profile's
// Comments tab. All names are invented.
const uid = (n: number): string => `0199f530-0000-7000-8000-${String(n).padStart(12, '0')}`;
const PATH = '/people/student-comments';

const OXFORD = { id: uid(50), name: '7 Oxford' };
const YALE = { id: uid(51), name: '7 Yale' };
const GULNORA = { id: uid(1), uid: '2607001', firstName: 'Gulnora', lastName: 'Karimova' };
const BOBUR = { id: uid(2), uid: '2607002', firstName: 'Bobur', lastName: 'Aliyev' };

const AUTHOR = { accountId: uid(70), login: 'd.saidova', name: 'Saidova Dilnoza' };
const TEACHER = { accountId: uid(71), login: 'k.qodirov', name: 'Qodirov Kamol' };

const classAnswer = (fields: Partial<StudentCommentsClass> = {}): StudentCommentsClass => ({
  classes: [OXFORD, YALE],
  classId: OXFORD.id,
  students: [
    {
      ...BOBUR,
      journalComments: 0,
      notes: 0,
      openForTutor: 0,
      latestAt: null,
    },
    {
      ...GULNORA,
      journalComments: 2,
      notes: 1,
      openForTutor: 0,
      latestAt: '2026-12-04T06:30:00.000Z',
    },
  ],
  canWrite: true,
  ...fields,
});

const NOTE: StudentNote = {
  id: uid(10),
  body: 'Talked with the mother about the reading club.',
  visibility: 'staff',
  version: 3,
  writtenBy: AUTHOR,
  writtenAt: '2026-12-04T06:30:00.000Z',
  edited: true,
  changedAt: '2026-12-04T07:00:00.000Z',
  archivedAt: null,
  canEdit: true,
  canArchive: true,
};

const comments = (fields: Partial<StudentComments> = {}): StudentComments => ({
  studentId: GULNORA.id,
  canWrite: true,
  notes: [NOTE],
  journal: [
    {
      id: uid(20),
      target: 'work',
      body: 'Forgot the second page.',
      visibility: 'parents',
      resolution: null,
      date: '2026-12-02',
      subject: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
      taughtTo: '7 Oxford',
      work: { kind: 'homework', position: 2, title: 'Fractions' },
      quarter: null,
      changedBy: TEACHER,
      changedAt: '2026-12-02T09:00:00.000Z',
    },
    {
      id: uid(21),
      target: 'rating',
      body: 'Ready for the exam.',
      visibility: 'staff',
      resolution: null,
      date: null,
      subject: { uz: 'Ingliz tili', ru: 'Английский язык', en: 'English' },
      taughtTo: 'English 7 A',
      work: null,
      quarter: 2,
      changedBy: null,
      changedAt: '2026-11-20T09:00:00.000Z',
    },
  ],
  ...fields,
});

const sessionAs = (role: Role, language: 'en' | 'uz' = 'en') =>
  sessionOf({
    language,
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
  });

const STUDENT_COMMENTS = `GET /api/people/students/${GULNORA.id}/comments`;

function open(
  role: Role,
  extra: Record<string, (body: unknown) => Response> = {},
  language: 'en' | 'uz' = 'en',
) {
  return fakeApi({
    'GET /api/auth/session': () => json(sessionAs(role, language)),
    'GET /api/people/student-comments': () => json(classAnswer()),
    [STUDENT_COMMENTS]: () => json(comments()),
    ...extra,
  });
}

/** Opens a student's panel by the name cell, as a person does. */
async function openStudent(name: string, title: string): Promise<HTMLElement> {
  const cell = await screen.findByRole('button', { name });
  expect(cell.hasAttribute('data-open-row')).toBe(true);
  fireEvent.click(cell);
  return screen.findByRole('complementary', { name: title });
}

const noteItem = (panel: HTMLElement, id: string): HTMLElement => {
  const found = panel.querySelector<HTMLElement>(`[data-note="${id}"]`);
  if (found === null) throw new Error(`no note ${id}`);
  return found;
};

describe('the Student comments page', () => {
  it('lists the students of the first class with their counts, and a student’s comments and notes in the panel', async () => {
    const calls = open('academic_vice_principal');
    renderApp(PATH);
    await screen.findByRole('heading', { name: en.people.studentComments.title });
    const chooser = await screen.findByLabelText<HTMLSelectElement>(
      en.people.studentComments.class,
    );
    expect([...chooser.options].map((one) => one.textContent)).toEqual(['7 Oxford', '7 Yale']);
    expect(chooser.value).toBe(OXFORD.id);
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
    });
    const rows = [...document.querySelectorAll('tbody tr')];
    const gulnora = rows.find((row) => row.textContent.includes('Karimova Gulnora'));
    const cells = [...(gulnora?.querySelectorAll('td') ?? [])].map((cell) => cell.textContent);
    expect(cells).toEqual(
      expect.arrayContaining([
        'Karimova Gulnora',
        '2607001',
        '2',
        '1',
        momentText('en', '2026-12-04T06:30:00.000Z'),
      ]),
    );
    const bobur = rows.find((row) => row.textContent.includes('Aliyev Bobur'));
    expect([...(bobur?.querySelectorAll('td') ?? [])].map((cell) => cell.textContent)).toContain(
      en.people.report.empty,
    );
    const panel = await openStudent('Karimova Gulnora', 'Gulnora Karimova');
    const notes = await within(panel).findByRole('region', {
      name: en.people.studentComments.notes,
    });
    const note = noteItem(notes, NOTE.id);
    expect(note.textContent).toContain(NOTE.body);
    expect(note.textContent).toContain(
      [
        en.people.studentComments.by
          .replace('{{who}}', 'Saidova Dilnoza')
          .replace('{{when}}', momentText('en', NOTE.writtenAt)),
        en.people.studentComments.edited,
        en.journal.comments.visibilities.staff,
      ].join(' · '),
    );
    const journal = within(panel).getByRole('region', { name: en.people.studentComments.journal });
    const work = journal.querySelector(`[data-journal-comment="${uid(20)}"]`);
    expect(work?.textContent).toContain(
      `${schoolDateText('2026-12-02', 'en')} · Mathematics · 7 Oxford`,
    );
    expect(work?.textContent).toContain('Homework 2: Fractions');
    expect(work?.textContent).toContain('Forgot the second page.');
    expect(work?.textContent).toContain(
      `Qodirov Kamol, ${momentText('en', '2026-12-02T09:00:00.000Z')} · ${en.journal.comments.visibilities.parents}`,
    );
    // A rating exam with no date: its quarter, and no date in the heading line.
    const rating = journal.querySelector(`[data-journal-comment="${uid(21)}"]`);
    expect(rating?.querySelector('p')?.textContent).toBe('English · English 7 A');
    expect(rating?.textContent).toContain('Rating exam, quarter 2');
    expect(calls.filter((call) => call.route === STUDENT_COMMENTS)).toHaveLength(1);
  });

  // Task 11.59 (`04`, Comments tab; `07`, Entering data, Comments): a comment for the tutor, open
  // or with who resolved it, when and the note; the count of the open ones on the page.
  it('marks the comments for the tutor open or resolved, and counts the open ones', async () => {
    const tutorComment = (id: number, resolved: boolean) => ({
      id: uid(id),
      target: 'note' as const,
      body: `Warning ${String(id)}`,
      visibility: 'tutor' as const,
      resolution: resolved
        ? {
            note: 'Spoke to the mother.',
            resolvedBy: 'Yusupova Malika',
            resolvedAt: '2026-12-03T06:00:00.000Z',
          }
        : null,
      date: '2026-12-02',
      subject: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
      taughtTo: '7 Oxford',
      work: null,
      quarter: null,
      changedBy: TEACHER,
      changedAt: '2026-12-02T09:00:00.000Z',
    });
    const answer = classAnswer();
    const [bobur, gulnora] = answer.students;
    open('head_tutor', {
      'GET /api/people/student-comments': () =>
        json({
          ...answer,
          students: [
            ...(bobur === undefined ? [] : [bobur]),
            ...(gulnora === undefined ? [] : [{ ...gulnora, openForTutor: 1 }]),
          ],
        }),
      [STUDENT_COMMENTS]: () =>
        json(comments({ journal: [tutorComment(30, false), tutorComment(31, true)] })),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
    });
    expect([...document.querySelectorAll('thead th')].map((cell) => cell.textContent)).toContain(
      en.people.studentComments.openForTutor,
    );
    const panel = await openStudent('Karimova Gulnora', 'Gulnora Karimova');
    const journal = within(panel).getByRole('region', { name: en.people.studentComments.journal });
    const openOne = journal.querySelector(`[data-journal-comment="${uid(30)}"]`);
    expect(openOne?.textContent).toContain(en.journal.comments.visibilities.tutor);
    expect(openOne?.querySelector('[data-tutor-state="open"]')?.textContent).toBe(
      en.journal.comments.tutorOpen,
    );
    const done = journal.querySelector(`[data-journal-comment="${uid(31)}"]`);
    expect(done?.querySelector('[data-tutor-state="resolved"]')?.textContent).toBe(
      en.journal.comments.tutorResolved
        .replace('{{who}}', 'Yusupova Malika')
        .replace('{{when}}', momentText('en', '2026-12-03T06:00:00.000Z'))
        .replace('{{note}}', 'Spoke to the mother.'),
    );
  });

  it('reads another class when one is chosen', async () => {
    const calls = open('head_tutor');
    renderApp(PATH);
    const chooser = await screen.findByLabelText<HTMLSelectElement>(
      en.people.studentComments.class,
    );
    fireEvent.change(chooser, { target: { value: YALE.id } });
    await waitFor(() => {
      expect(calls.map((call) => call.query)).toContain(`?classId=${YALE.id}`);
    });
  });

  it('writes a note, for the staff unless chosen otherwise, and reads the list again', async () => {
    let written = false;
    const calls = open('principal', {
      [STUDENT_COMMENTS]: () => json(written ? comments() : comments({ notes: [] })),
      [`POST /api/people/students/${GULNORA.id}/notes`]: () => {
        written = true;
        return json(NOTE, 201);
      },
    });
    renderApp(PATH);
    const panel = await openStudent('Karimova Gulnora', 'Gulnora Karimova');
    await within(panel).findByText(en.people.studentComments.noNotes);
    fireEvent.click(within(panel).getByRole('button', { name: en.people.studentComments.newNote }));
    const form = await within(panel).findByRole('form', {
      name: en.people.studentComments.newNoteOf.replace('{{name}}', 'Gulnora Karimova'),
    });
    const visibility = within(form).getByLabelText<HTMLSelectElement>(
      en.journal.comments.visibility,
    );
    expect(visibility.value).toBe('staff');
    // An empty text is refused in the browser: nothing is sent.
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    expect(calls.some((call) => call.route.endsWith('/notes'))).toBe(false);
    fireEvent.change(within(form).getByLabelText(en.people.studentComments.body), {
      target: { value: '  Talked with the mother about the reading club. ' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(noteItem(panel, NOTE.id).textContent).toContain(NOTE.body);
    });
    expect(calls.filter((call) => call.route.endsWith('/notes')).map((call) => call.body)).toEqual([
      { body: 'Talked with the mother about the reading club.', visibility: 'staff' },
    ]);
    expect(within(panel).queryByRole('form')).toBeNull();
    expect(calls.filter((call) => call.route === STUDENT_COMMENTS)).toHaveLength(2);
  });

  it('edits the own note with the version read, and archives one after asking', async () => {
    const calls = open('super_admin', {
      [`POST /api/people/students/${GULNORA.id}/notes/${NOTE.id}`]: () =>
        json({ ...NOTE, version: 4, visibility: 'parents' }),
      [`POST /api/people/students/${GULNORA.id}/notes/${NOTE.id}/archive`]: () =>
        json({ ...NOTE, version: 4, archivedAt: '2026-12-06T07:00:00.000Z' }),
    });
    renderApp(PATH);
    const panel = await openStudent('Karimova Gulnora', 'Gulnora Karimova');
    await waitFor(() => {
      noteItem(panel, NOTE.id);
    });
    fireEvent.click(within(noteItem(panel, NOTE.id)).getByRole('button', { name: en.form.edit }));
    const form = await within(panel).findByRole('form', {
      name: en.people.studentComments.noteOf.replace('{{name}}', 'Gulnora Karimova'),
    });
    expect(
      within(form).getByLabelText<HTMLTextAreaElement>(en.people.studentComments.body).value,
    ).toBe(NOTE.body);
    fireEvent.change(within(form).getByLabelText(en.journal.comments.visibility), {
      target: { value: 'parents' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(within(panel).queryByRole('form')).toBeNull();
    });
    expect(
      calls.find((call) => call.route.endsWith(`/notes/${NOTE.id}`) && call.body !== undefined)
        ?.body,
    ).toEqual({ body: NOTE.body, visibility: 'parents', version: 3 });

    fireEvent.click(
      within(noteItem(panel, NOTE.id)).getByRole('button', {
        name: en.people.studentComments.archive,
      }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: en.people.studentComments.archiveTitle,
    });
    expect(dialog.textContent).toContain(NOTE.body);
    fireEvent.click(
      within(dialog).getByRole('button', { name: en.people.studentComments.archive }),
    );
    await waitFor(() => {
      expect(calls.some((call) => call.route.endsWith('/archive'))).toBe(true);
    });
    expect(calls.find((call) => call.route.endsWith('/archive'))?.body).toEqual({ version: 3 });
  });

  it('sends nothing when the archive is declined, and restores an archived note without asking', async () => {
    const archived: StudentNote = {
      ...NOTE,
      archivedAt: '2026-12-05T07:00:00.000Z',
      canEdit: false,
    };
    const calls = open('academic_vice_principal', {
      [STUDENT_COMMENTS]: () =>
        json(comments({ notes: [{ ...NOTE, id: uid(11), version: 1 }, archived] })),
      [`POST /api/people/students/${GULNORA.id}/notes/${NOTE.id}/restore`]: () =>
        json({ ...archived, archivedAt: null, version: 4 }),
    });
    renderApp(PATH);
    const panel = await openStudent('Karimova Gulnora', 'Gulnora Karimova');
    await waitFor(() => {
      noteItem(panel, uid(11));
    });
    fireEvent.click(
      within(noteItem(panel, uid(11))).getByRole('button', {
        name: en.people.studentComments.archive,
      }),
    );
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.form.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    const old = noteItem(panel, NOTE.id);
    expect(old.hasAttribute('data-archived')).toBe(true);
    expect(old.textContent).toContain(
      en.people.studentComments.archivedAt.replace(
        '{{when}}',
        momentText('en', '2026-12-05T07:00:00.000Z'),
      ),
    );
    // Not the author: no Edit.
    expect(within(old).queryByRole('button', { name: en.form.edit })).toBeNull();
    fireEvent.click(within(old).getByRole('button', { name: en.people.studentComments.restore }));
    await waitFor(() => {
      expect(calls.some((call) => call.route.endsWith('/restore'))).toBe(true);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(calls.find((call) => call.route.endsWith('/restore'))?.body).toEqual({ version: 3 });
    expect(calls.some((call) => call.route.endsWith('/archive'))).toBe(false);
  });

  it('says why an edit of a note changed meanwhile is refused, and reads the list again', async () => {
    const calls = open('head_tutor', {
      [`POST /api/people/students/${GULNORA.id}/notes/${NOTE.id}`]: () =>
        refusal('student_note_changed', 409),
    });
    renderApp(PATH);
    const panel = await openStudent('Karimova Gulnora', 'Gulnora Karimova');
    await waitFor(() => {
      noteItem(panel, NOTE.id);
    });
    fireEvent.click(within(noteItem(panel, NOTE.id)).getByRole('button', { name: en.form.edit }));
    const form = await within(panel).findByRole('form');
    fireEvent.change(within(form).getByLabelText(en.people.studentComments.body), {
      target: { value: 'Another text' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await within(form).findByText(en.errors.student_note_changed);
    await waitFor(() => {
      expect(calls.filter((call) => call.route === STUDENT_COMMENTS)).toHaveLength(2);
    });
  });

  it('gives a Tutor the list to read, with no note to write and nothing to change, in Uzbek', async () => {
    open(
      'tutor',
      {
        'GET /api/people/student-comments': () =>
          json(classAnswer({ classes: [OXFORD], canWrite: false })),
        [STUDENT_COMMENTS]: () =>
          json(
            comments({
              canWrite: false,
              notes: [{ ...NOTE, canEdit: false, canArchive: false }],
            }),
          ),
      },
      'uz',
    );
    renderApp(PATH, 'uz');
    await screen.findByRole('heading', { name: uz.people.studentComments.title });
    const panel = await openStudent('Karimova Gulnora', 'Gulnora Karimova');
    await waitFor(() => {
      noteItem(panel, NOTE.id);
    });
    expect(
      within(panel).queryByRole('button', { name: uz.people.studentComments.newNote }),
    ).toBeNull();
    expect(within(noteItem(panel, NOTE.id)).queryAllByRole('button')).toEqual([]);
  });

  it('says so when the reader has no class', async () => {
    open('tutor', {
      'GET /api/people/student-comments': () =>
        json(classAnswer({ classes: [], classId: null, students: [], canWrite: false })),
    });
    renderApp(PATH);
    await screen.findByText(en.people.studentComments.noClasses);
    expect(screen.queryByLabelText(en.people.studentComments.class)).toBeNull();
  });

  it('says a student outside the own class is not for the role, with no retry', async () => {
    const calls = open('tutor', {
      'GET /api/people/student-comments': () =>
        json(classAnswer({ classes: [OXFORD], canWrite: false })),
      [STUDENT_COMMENTS]: () => refusal('student_comments_scope', 403),
    });
    renderApp(PATH);
    const panel = await openStudent('Karimova Gulnora', 'Gulnora Karimova');
    const alert = await within(panel).findByRole('alert');
    expect(alert.textContent).toBe(en.problems.noAccessPart);
    expect(within(panel).queryByRole('button', { name: en.problems.retry })).toBeNull();
    expect(calls.filter((call) => call.route === STUDENT_COMMENTS)).toHaveLength(1);
  });

  it.each([
    ['not_found', 404],
    ['student_comments_scope', 403],
  ] as const)(
    'falls back to the default class when the address names one answered %s',
    async (code, status) => {
      // The first read names the class of the address; the next one names none.
      let first = true;
      const calls = open('tutor', {
        'GET /api/people/student-comments': () => {
          const refused = first;
          first = false;
          return refused
            ? refusal(code, status)
            : json(classAnswer({ classes: [OXFORD], canWrite: false }));
        },
      });
      const { router } = renderApp(`${PATH}?class=${YALE.id}&open=${GULNORA.id}`);
      await screen.findByRole('button', { name: 'Karimova Gulnora' });
      await waitFor(() => {
        expect(router.state.location.search).toEqual({});
      });
      expect(screen.queryByRole('button', { name: en.problems.retry })).toBeNull();
      // The class of the address first, then the default one, and the panel closed.
      expect(
        calls
          .filter((call) => call.route === 'GET /api/people/student-comments')
          .map((call) => call.query),
      ).toEqual([`?classId=${YALE.id}`, undefined]);
      expect(screen.queryByRole('complementary')).toBeNull();
    },
  );

  it('shows a failed read with a retry', async () => {
    let fails = true;
    const calls = open('academic_vice_principal', {
      'GET /api/people/student-comments': () =>
        fails ? refusal('internal_error', 500) : json(classAnswer()),
    });
    renderApp(PATH);
    const retry = await screen.findByRole('button', { name: en.problems.retry });
    fails = false;
    fireEvent.click(retry);
    await screen.findByRole('button', { name: 'Karimova Gulnora' });
    expect(
      calls.filter((call) => call.route === 'GET /api/people/student-comments').length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('is a section of People for its readers', async () => {
    open('head_tutor');
    renderApp(PATH);
    const tab = await screen.findByRole('link', { name: en.people.studentComments.title });
    expect(tab.getAttribute('aria-current')).toBe('page');
  });
});

// The profile's Comments tab, for the readers of comments only.
const STUDENT: StudentListItem = {
  ...GULNORA,
  mergedUids: [],
  paternalName: null,
  sex: 'female',
  grade: 7,
  startsOn: '2026-09-02',
  photoId: null,
  schoolAccommodation: false,
  consentMissing: null,
  status: 'active',
  planned: null,
  class: {
    id: OXFORD.id,
    grade: 7,
    name: 'Oxford',
    language: 'uz',
    from: '2026-09-02',
    until: '2027-06-01',
  },
  plannedClass: null,
  tutor: null,
  actingTutor: null,
  groups: [],
  version: 2,
  opens: true,
};

const DETAIL: StudentDetail = {
  ...STUDENT,
  uidWaiting: null,
  contact: null,
  identity: null,
  identityHidden: false,
  mainRoom: null,
  financial: null,
  diagnosticScore: null,
  readsDiagnostic: false,
  statuses: [{ status: 'active', from: '2026-09-02', until: null, cause: 'start', reason: null }],
  canEdit: false,
  canArchive: false,
  canRestoreGraduated: false,
  deletable: false,
  scheduledMoves: [],
  lastClassMove: null,
  canMoveClass: false,
  groupMoveSubjects: [],
  canMoveInPast: false,
  classMoveRule: null,
  headTutorMovesLeft: null,
  transferDates: [],
  readsHistory: false,
  branchMove: null,
  lastBranchMove: null,
  canMoveBranch: false,
  canMerge: false,
  today: '2026-12-06',
};

function openProfile(role: Role) {
  return fakeApi({
    'GET /api/auth/session': () => json(sessionAs(role)),
    'GET /api/people/students': () =>
      json({
        students: [STUDENT],
        canArchive: false,
        exportGroups: [],
        readsFinancial: false,
        today: '2026-12-06',
      }),
    [`GET /api/people/students/${GULNORA.id}`]: () => json(DETAIL),
    [STUDENT_COMMENTS]: () => json(comments({ canWrite: false })),
  });
}

describe('the Comments tab of a student', () => {
  it('lists the comments and notes in the profile of a reader', async () => {
    const calls = openProfile('head_tutor');
    renderApp(`/people/students?open=${GULNORA.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Gulnora Karimova' });
    fireEvent.click(
      await within(panel).findByRole('radio', { name: en.people.students.tabs.comments }),
    );
    await waitFor(() => {
      expect(noteItem(panel, NOTE.id).textContent).toContain(NOTE.body);
    });
    expect(panel.querySelector(`[data-journal-comment="${uid(20)}"]`)).not.toBeNull();
    expect(calls.some((call) => call.route === STUDENT_COMMENTS)).toBe(true);
  });

  it('has no Comments tab for a role that does not read comments, and reads none', async () => {
    const calls = openProfile('teacher');
    renderApp(`/people/students?open=${GULNORA.id}`);
    const panel = await screen.findByRole('complementary', { name: 'Gulnora Karimova' });
    await within(panel).findByText('2607001');
    expect(
      within(panel).queryByRole('radio', { name: en.people.students.tabs.comments }),
    ).toBeNull();
    expect(calls.some((call) => call.route === STUDENT_COMMENTS)).toBe(false);
  });
});
