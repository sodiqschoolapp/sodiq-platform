import type { Plan, PlanItem, PlanList, PlanRequest, PlanWindows } from '@sodiq/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

const uid = (n: number): string => `0199e000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const JOURNAL = uid(1);
const Q1 = uid(11);
const Q2 = uid(12);
const LESSONS = [uid(21), uid(22), uid(23)];

const subject = {
  id: uid(5),
  names: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
  colour: 'blue' as const,
};

const quarters = [
  { id: Q1, number: 1, startDate: '2026-09-01', endDate: '2026-10-31' },
  { id: Q2, number: 2, startDate: '2026-11-09', endDate: '2026-12-28' },
];

// All names are invented.
const LIST: PlanList = {
  years: [{ id: uid(3), startDate: '2026-09-01', endDate: '2027-05-31', closed: false }],
  yearId: uid(3),
  quarters,
  plans: [
    {
      journalId: JOURNAL,
      unit: { kind: 'class', id: uid(6), name: '7 Oxford' },
      subject,
      quarters: [
        {
          quarterId: Q1,
          state: 'incomplete',
          rows: 3,
          empty: 2,
          flag: null,
          masterUpdated: false,
          belowMinimum: null,
        },
        {
          quarterId: Q2,
          state: 'not_started',
          rows: 8,
          empty: 8,
          flag: null,
          masterUpdated: false,
          belowMinimum: null,
        },
      ],
    },
    {
      journalId: uid(2),
      unit: { kind: 'group', id: uid(7), name: 'English A' },
      subject,
      quarters: [
        {
          quarterId: Q1,
          state: 'complete',
          rows: 3,
          empty: 0,
          flag: null,
          masterUpdated: false,
          belowMinimum: null,
        },
        {
          quarterId: Q2,
          state: 'no_lessons',
          rows: 0,
          empty: 0,
          flag: null,
          masterUpdated: false,
          belowMinimum: null,
        },
      ],
    },
  ],
};

const ITEM: PlanItem = {
  movedFrom: null,
  copiedFrom: null,
  editedAfterLesson: false,
  notDeliveredFrom: null,
  id: uid(40),
  position: 1,
  topic: 'Fractions',
  topicCode: null,
  objectives: '',
  links: [],
  classworks: [{ code: null, id: uid(41), title: 'Exercise 1', description: '' }],
  homeworks: [],
  files: [],
  addedInJournal: [],
};

const planOf = (canEdit: boolean, item: PlanItem | null = ITEM): Plan => ({
  codesOn: false,
  journalId: JOURNAL,
  unit: { kind: 'class', id: uid(6), name: '7 Oxford' },
  subject,
  quarters,
  quarterId: Q1,
  owner: 'Karimova Nodira',
  ownerStaffId: uid(8),
  canEdit,
  closed: false,
  rows: [
    {
      number: 1,
      lessonId: LESSONS[0] ?? '',
      date: '2026-10-12',
      start: 480,
      end: 525,
      slot: 1,
      held: true,
      started: true,
      notDelivered: false,
      notGiven: [],
      open: canEdit ? 'all' : 'none',
      item,
    },
    {
      number: 2,
      lessonId: LESSONS[1] ?? '',
      date: '2026-10-19',
      start: 480,
      end: 525,
      slot: 1,
      held: false,
      started: false,
      notDelivered: false,
      notGiven: [],
      open: canEdit ? 'all' : 'none',
      item: null,
    },
    {
      number: 3,
      lessonId: LESSONS[2] ?? '',
      date: '2026-10-19',
      start: 540,
      end: 585,
      slot: 2,
      held: false,
      started: false,
      notDelivered: false,
      notGiven: [],
      open: canEdit ? 'all' : 'none',
      item: null,
    },
  ],
  notCovered: [],
  carriedIn: [],
  outcomes: [],
  canDrop: false,
  carryClosed: false,
  request: null,
  window: { state: 'open', startDate: '2026-09-01', endDate: '2026-10-31', off: false },
  flag: null,
  belowMinimum: null,
  requests: [],
  sharedWith: [],
  shareCandidates: [],
  master: null,
});

function open(
  input: {
    role?: 'teacher' | 'head_teacher' | 'academic_vice_principal';
    language?: 'en' | 'ru';
    plan?: Plan;
    path?: string;
    save?: () => Response;
    routes?: Record<string, () => Response | Promise<Response>>;
  } = {},
) {
  const language = input.language ?? 'en';
  const calls = fakeApi({
    'GET /api/auth/session': () =>
      json(
        sessionOf({
          language,
          assignments: [{ role: input.role ?? 'teacher', branchId: NORTH.id }],
        }),
      ),
    'GET /api/plans': () => json(LIST),
    [`GET /api/plans/journals/${JOURNAL}`]: () => json(input.plan ?? planOf(true)),
    [`POST /api/plans/journals/${JOURNAL}/items`]: () =>
      json({ ...ITEM, id: uid(50), position: 2, topic: 'Decimals', classworks: [] }, 201),
    [`PUT /api/plans/items/${ITEM.id}`]: input.save ?? (() => json(ITEM)),
    ...input.routes,
  });
  renderApp(input.path ?? '/plans', language);
  return calls;
}

const rows = () => [...document.querySelectorAll('tbody tr')];

// Task 7.1a, pull request #212: 09, What a plan contains; edge/lesson-plans.
describe('Lesson plans', () => {
  // Owner, 4 December 2026: classes and groups in one list, with no tabs.
  it('lists the plans of classes and groups together with the state of each quarter', async () => {
    open();
    await screen.findByRole('heading', { name: en.plans.page.title });
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    const [row, group] = rows();
    expect(row?.textContent).toContain('7 Oxford');
    expect(row?.textContent).toContain('2 rows without a topic');
    expect(row?.textContent).toContain(en.plans.state.not_started);
    expect(group?.textContent).toContain('English A');
    expect(
      screen.getByRole('columnheader', { name: new RegExp(en.plans.page.unit) }),
    ).toBeDefined();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  // The owner, 5 December 2026: a quarter the teacher may not read is `null` and shows no state.
  it('shows no state for a quarter the teacher may not read', async () => {
    const [first] = LIST.plans;
    if (first === undefined) throw new Error('A plan.');
    const list: PlanList = {
      ...LIST,
      plans: [{ ...first, quarters: [first.quarters[0] ?? null, null] }],
    };
    open({ routes: { 'GET /api/plans': () => json(list) } });
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
    const cells = [...(rows()[0]?.querySelectorAll('td') ?? [])].map((cell) => cell.textContent);
    expect(cells.some((text) => text?.includes('2 rows without a topic'))).toBe(true);
    expect(cells.some((text) => text?.includes(en.plans.state.not_started))).toBe(false);
  });

  // Owner, 4 December 2026: the plan windows and the masters are not offered to a teacher for
  // now ("it distracts them"); a Head Teacher keeps both links.
  it('offers the plan windows and the masters to a Head Teacher, not to a teacher', async () => {
    const related = () => screen.queryByRole('navigation', { name: en.layout.relatedPages });
    const links = () =>
      within(related() ?? document.createElement('nav'))
        .queryAllByRole('link')
        .map((link) => link.textContent);
    open({ role: 'head_teacher' });
    await waitFor(() => {
      expect(links()).toEqual(
        expect.arrayContaining([en.plans.windows.title, en.plans.masters.title]),
      );
    });
    cleanup();
    open();
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    expect(links()).not.toContain(en.plans.windows.title);
    expect(links()).not.toContain(en.plans.masters.title);
  });

  it('shows the states in Russian', async () => {
    open({ language: 'ru' });
    await screen.findByRole('heading', { name: ru.plans.page.title });
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    expect(rows()[0]?.textContent).toContain('2 строки без темы');
  });

  it('draws one row per lesson, with the items the server attached', async () => {
    open({ path: `/plans/${JOURNAL}` });
    await screen.findByRole('heading', { name: '7 Oxford · Mathematics' });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    const [first, second] = rows();
    expect(first?.textContent).toContain('Fractions');
    expect(first?.textContent).toContain('Exercise 1');
    expect(second?.textContent).toContain(en.plans.plan.emptyRow);
  });

  // Task 7.1b, pull request #213: 09, When something else changes.
  it('shows the items not covered, the moved-from mark and the prepared request', async () => {
    const plan = planOf(true);
    const first = plan.rows[0];
    open({
      path: `/plans/${JOURNAL}`,
      plan: {
        ...plan,
        rows: plan.rows.map((row) =>
          row === first && row.item !== null
            ? { ...row, item: { ...row.item, movedFrom: '2026-10-05' } }
            : row,
        ),
        notCovered: [{ ...ITEM, id: uid(60), position: 4, topic: 'Percentages' }],
        request: {
          id: uid(70),
          lessons: [],
          fromDate: '2026-10-19',
          causes: [
            { kind: 'not_covered', onDate: '2026-10-19', items: 1 },
            { kind: 'owner_changed', onDate: '2026-10-26', items: 0 },
          ],
        },
      },
    });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    expect(rows()[0]?.textContent).toContain('Moved from');
    const notCovered = await screen.findByRole('region', { name: en.plans.plan.notCovered });
    expect(within(notCovered).getByText('Percentages')).toBeTruthy();
    const request = screen.getByRole('region', { name: en.plans.requests.title });
    const causes = within(request)
      .getAllByRole('listitem')
      .map((one) => one.textContent);
    expect(causes).toHaveLength(2);
    expect(causes[0]).toContain('1 item no longer fits');
    expect(causes[1]).toContain('A new teacher takes over');
  });

  // The owner, 5 December 2026: "The plans page should also save while typing, like the journal: no
  // Saqlash button": the row's form opens at once and saves a moment after the last key.
  it('lets the owner fill an empty row, saved a moment after typing, sending its number and the works without ids', async () => {
    const calls = open({ path: `/plans/${JOURNAL}` });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    fireEvent.click(screen.getByRole('button', { name: /19 October · period 1/ }));
    const form = await screen.findByRole('form', { name: 'Row 2' });
    fireEvent.change(within(form).getByRole('textbox', { name: en.plans.plan.topic }), {
      target: { value: 'Decimals' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.plans.panel.addHomework }));
    fireEvent.change(within(form).getByRole('textbox', { name: 'Homework 1' }), {
      target: { value: 'Read 3.1' },
    });
    expect(within(form).queryByRole('button', { name: en.form.save })).toBeNull();
    expect(calls.filter((call) => call.route.startsWith('POST /api/plans/'))).toEqual([]);
    await waitFor(() => {
      expect(calls.find((call) => call.route.startsWith('POST /api/plans/'))?.body).toEqual({
        quarterId: Q1,
        position: 2,
        lessonId: LESSONS[1],
        values: {
          topic: 'Decimals',
          objectives: '',
          links: [],
          classworks: [],
          homeworks: [{ title: 'Read 3.1', description: '' }],
        },
      });
    });
  });

  it('creates a row once: what is typed while it is created is saved on the created item', async () => {
    const created: PlanItem = {
      ...ITEM,
      id: uid(50),
      position: 2,
      topic: 'Decimals',
      classworks: [],
      homeworks: [],
    };
    let answerCreate: () => void = () => undefined;
    let stored = false;
    const calls = open({
      path: `/plans/${JOURNAL}`,
      routes: {
        [`GET /api/plans/journals/${JOURNAL}`]: () => {
          const plan = planOf(true);
          const second = plan.rows[1];
          if (stored && second !== undefined) second.item = created;
          return json(plan);
        },
        [`POST /api/plans/journals/${JOURNAL}/items`]: () =>
          new Promise<Response>((resolve) => {
            answerCreate = () => {
              stored = true;
              resolve(json(created, 201));
            };
          }),
        [`PUT /api/plans/items/${uid(50)}`]: () =>
          json({ ...created, topic: 'Decimals and fractions' }),
      },
    });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    fireEvent.click(screen.getByRole('button', { name: /19 October · period 1/ }));
    const form = await screen.findByRole('form', { name: 'Row 2' });
    const topic = within(form).getByRole('textbox', { name: en.plans.plan.topic });
    fireEvent.change(topic, { target: { value: 'Decimals' } });
    fireEvent.blur(topic);
    await waitFor(() => {
      expect(calls.filter((call) => call.route.startsWith('POST /api/plans/'))).toHaveLength(1);
    });
    expect(within(form).getByRole('status').textContent).toBe(en.form.saving);
    fireEvent.change(topic, { target: { value: 'Decimals and fractions' } });
    fireEvent.blur(topic);
    answerCreate();
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `PUT /api/plans/items/${uid(50)}`)?.body,
      ).toMatchObject({
        base: { topic: 'Decimals' },
        values: { topic: 'Decimals and fractions' },
      });
    });
    expect(calls.filter((call) => call.route.startsWith('POST /api/plans/'))).toHaveLength(1);
    await waitFor(() => {
      expect(within(form).getByRole('status').textContent).toBe(en.form.saved);
    });
  });

  // The owner, 5 December 2026: "Each lesson plan should have Topic, CW and HW. No other thing is
  // needed for now" (Look first: the file tests of task 10.8 went with the files of the row). What
  // a row already holds besides them is not shown and is sent back as it is.
  it('shows and edits a row as its topic, classworks and homeworks only, keeping what else it holds', async () => {
    const full: PlanItem = {
      ...ITEM,
      objectives: 'Add fractions',
      links: ['https://example.org/fractions'],
      classworks: [{ code: null, id: uid(41), title: 'Exercise 1', description: 'Page 12' }],
      homeworks: [{ code: null, id: uid(42), title: 'Read 3.1', description: '' }],
      files: [{ id: uid(43), workId: null, name: 'slides.pdf', type: 'application/pdf', bytes: 4 }],
      addedInJournal: [uid(41)],
    };
    const calls = open({ path: `/plans/${JOURNAL}`, plan: planOf(true, full) });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    expect(document.querySelector('thead')?.textContent).not.toContain(en.plans.plan.files);
    expect(document.querySelector('thead')?.textContent).not.toContain(en.plans.plan.marks);
    fireEvent.click(screen.getByRole('button', { name: /12 October · period 1/ }));
    const form = await screen.findByRole('form', { name: 'Row 1' });
    expect(within(form).getByRole('textbox', { name: 'Classwork 1' })).toHaveProperty(
      'value',
      'Exercise 1',
    );
    expect(within(form).getByRole('textbox', { name: 'Homework 1' })).toHaveProperty(
      'value',
      'Read 3.1',
    );
    const panel = form.parentElement as HTMLElement;
    for (const gone of [
      'Add fractions',
      'https://example.org/fractions',
      'Page 12',
      'slides.pdf',
      en.plans.plan.addedInJournal,
      en.plans.panel.objectives,
      en.plans.files.materials,
    ]) {
      expect(panel.textContent).not.toContain(gone);
    }
    expect(within(form).queryByLabelText(en.plans.panel.objectives)).toBeNull();
    expect(within(form).queryByLabelText(en.plans.panel.links)).toBeNull();
    expect(within(form).queryAllByLabelText(en.plans.panel.description)).toEqual([]);
    expect(within(form).queryByLabelText(en.plans.files.attachMaterial)).toBeNull();
    fireEvent.change(within(form).getByRole('textbox', { name: en.plans.plan.topic }), {
      target: { value: 'Fractions again' },
    });
    fireEvent.blur(within(form).getByRole('textbox', { name: en.plans.plan.topic }));
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `PUT /api/plans/items/${ITEM.id}`)?.body,
      ).toMatchObject({
        values: {
          topic: 'Fractions again',
          objectives: 'Add fractions',
          links: ['https://example.org/fractions'],
          classworks: [{ id: uid(41), title: 'Exercise 1', description: 'Page 12' }],
          homeworks: [{ id: uid(42), title: 'Read 3.1', description: '' }],
        },
      });
    });
  });

  // Review of pull request #457: the row saves itself while typed, so a title emptied to be typed
  // again must never remove its work, with a description or files the form does not show; only
  // Remove does, after a confirmation. One work holds a description and a file, the other neither.
  it.each([
    {
      holds: 'a description and a file',
      work: { code: null, id: uid(41), title: 'Exercise 1', description: 'Page 12' },
      files: [
        {
          id: uid(43),
          workId: uid(41),
          name: 'sheet.pdf',
          type: 'application/pdf' as const,
          bytes: 4,
        },
      ],
    },
    {
      holds: 'neither',
      work: { code: null, id: uid(41), title: 'Exercise 1', description: '' },
      files: [],
    },
  ])(
    'keeps a work holding $holds when its title is emptied, and removes it only by Remove',
    async ({ work, files }) => {
      const full: PlanItem = {
        ...ITEM,
        classworks: [work, { code: null, id: uid(44), title: 'Exercise 2', description: '' }],
        files,
      };
      const calls = open({ path: `/plans/${JOURNAL}`, plan: planOf(true, full) });
      await waitFor(() => {
        expect(rows()).toHaveLength(3);
      });
      fireEvent.click(screen.getByRole('button', { name: /12 October · period 1/ }));
      const form = await screen.findByRole('form', { name: 'Row 1' });
      const title = within(form).getByRole('textbox', { name: 'Classwork 1' });
      fireEvent.change(title, { target: { value: '' } });
      fireEvent.blur(title);
      expect(await within(form).findByText(en.form.required)).toBeDefined();
      // The pause passes, and nothing is sent.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      expect(calls.filter((call) => call.route.startsWith('PUT /api/plans/items/'))).toEqual([]);

      // Typed again: a rename of the same work, with its description kept.
      fireEvent.change(title, { target: { value: 'Exercise 1b' } });
      fireEvent.blur(title);
      await waitFor(() => {
        expect(
          calls.find((call) => call.route === `PUT /api/plans/items/${ITEM.id}`)?.body,
        ).toMatchObject({
          values: {
            classworks: [
              { id: uid(41), title: 'Exercise 1b', description: work.description },
              { id: uid(44), title: 'Exercise 2' },
            ],
          },
        });
      });

      // Remove asks first; declined, the work stays.
      const before = calls.length;
      fireEvent.click(within(form).getByRole('button', { name: 'Remove Classwork 1' }));
      const declined = await screen.findByRole('alertdialog');
      expect(declined.textContent).toContain('Exercise 1');
      fireEvent.click(within(declined).getByRole('button', { name: en.form.cancel }));
      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).toBeNull();
      });
      expect(within(form).getByRole('textbox', { name: 'Classwork 1' })).toBeDefined();
      fireEvent.click(within(form).getByRole('button', { name: 'Remove Classwork 1' }));
      const dialog = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Remove Classwork 1' }));
      await waitFor(() => {
        const removal = calls
          .slice(before)
          .find((call) => call.route === `PUT /api/plans/items/${ITEM.id}`);
        expect(removal?.body).toMatchObject({
          values: { classworks: [{ id: uid(44), title: 'Exercise 2' }] },
        });
      });
    },
  );

  it('adds up to 10 classworks, and gives a homework of the first of two lessons no warning', async () => {
    open({ path: `/plans/${JOURNAL}` });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    fireEvent.click(screen.getByRole('button', { name: /19 October · period 1/ }));
    const form = await screen.findByRole('form', { name: 'Row 2' });
    // The next row is the same day, lesson 2 (edge/lesson-plans, "A double lesson": two rows; a
    // homework is graded at the lesson where it was given, task 11.24): no warning.
    expect(within(form).queryByText(/checked today/)).toBeNull();
    for (let added = 0; added < 10; added += 1) {
      fireEvent.click(within(form).getByRole('button', { name: en.plans.panel.addClasswork }));
    }
    expect(within(form).getByRole('textbox', { name: 'Classwork 10' })).toBeDefined();
    expect(within(form).queryByRole('button', { name: en.plans.panel.addClasswork })).toBeNull();
    expect(within(form).getByRole('button', { name: en.plans.panel.addHomework })).toBeDefined();
  });

  it('offers the topic of the previous lesson on the second of two lessons of a day', async () => {
    const plan = planOf(true);
    const second = plan.rows[1];
    if (second !== undefined) second.item = { ...ITEM, id: uid(60), position: 2, topic: 'Ratios' };
    open({ path: `/plans/${JOURNAL}`, plan });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    fireEvent.click(screen.getByRole('button', { name: /19 October · period 2/ }));
    const form = await screen.findByRole('form', { name: 'Row 3' });
    fireEvent.click(within(form).getByRole('button', { name: en.plans.panel.sameTopic }));
    expect(within(form).getByRole('textbox', { name: en.plans.plan.topic })).toHaveProperty(
      'value',
      'Ratios',
    );
  });

  // The owner, 5 December 2026: "Each input should have green tick when saved. When it is being
  // saved, it should have also being saved icon".
  it('shows the sign of each field inside it: turning while its save is on its way, then the tick', async () => {
    let answer: () => void = () => undefined;
    let refuse = false;
    open({
      path: `/plans/${JOURNAL}`,
      routes: {
        [`PUT /api/plans/items/${ITEM.id}`]: () =>
          refuse
            ? json({ error: { code: 'internal_error', message: 'x', requestId: uid(99) } }, 500)
            : new Promise<Response>((resolve) => {
                answer = () => {
                  resolve(json({ ...ITEM, topic: 'Fractions again' }));
                };
              }),
      },
    });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    fireEvent.click(screen.getByRole('button', { name: /12 October · period 1/ }));
    const form = await screen.findByRole('form', { name: 'Row 1' });
    const topic = within(form).getByRole('textbox', { name: en.plans.plan.topic });
    const classwork = within(form).getByRole('textbox', { name: 'Classwork 1' });
    const signOf = (field: HTMLElement) => field.parentElement?.querySelector('[role="img"]');
    expect(signOf(topic)).toBeNull();
    fireEvent.change(topic, { target: { value: 'Fractions again' } });
    fireEvent.blur(topic);
    await waitFor(() => {
      expect(signOf(topic)?.getAttribute('aria-label')).toBe(en.journal.saving.saving);
    });
    expect(topic.getAttribute('data-save-state')).toBe('saving');
    // A field not typed is not sent with the save, and has no sign.
    expect(signOf(classwork)).toBeNull();
    answer();
    await waitFor(() => {
      expect(signOf(topic)?.getAttribute('aria-label')).toBe(en.journal.entry.saved);
    });
    expect(signOf(classwork)).toBeNull();
    // A key typed takes the field's tick away until it is sent again; the topic keeps its own.
    refuse = true;
    fireEvent.change(classwork, { target: { value: 'Exercise 2' } });
    expect(signOf(classwork)).toBeNull();
    fireEvent.blur(classwork);
    await waitFor(() => {
      expect(signOf(classwork)?.getAttribute('aria-label')).toBe(en.journal.saving.notSaved);
    });
    expect(signOf(topic)?.getAttribute('aria-label')).toBe(en.journal.entry.saved);
  });

  it('shows the value saved meanwhile beside the typed one on a stale save', async () => {
    const calls = open({
      path: `/plans/${JOURNAL}`,
      save: () =>
        json(
          {
            error: {
              code: 'plan_item_stale',
              message: 'x',
              requestId: uid(99),
              details: [
                {
                  path: 'values.topic',
                  code: 'plan_item_stale',
                  message: 'x',
                  storedPlanValue: 'Fractions and decimals',
                },
              ],
            },
          },
          409,
        ),
    });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    fireEvent.click(screen.getByRole('button', { name: /12 October · period 1/ }));
    const form = await screen.findByRole('form', { name: 'Row 1' });
    fireEvent.change(within(form).getByRole('textbox', { name: en.plans.plan.topic }), {
      target: { value: 'Fractions again' },
    });
    fireEvent.blur(within(form).getByRole('textbox', { name: en.plans.plan.topic }));
    await within(form).findByText('Saved meanwhile: Fractions and decimals');
    expect(within(form).getByRole('textbox', { name: en.plans.plan.topic })).toHaveProperty(
      'value',
      'Fractions again',
    );
    const sent = calls.find((call) => call.route.startsWith('PUT /api/plans/items/'));
    expect(sent?.body).toMatchObject({
      base: { topic: 'Fractions', classworks: [{ id: uid(41), title: 'Exercise 1' }] },
      values: { topic: 'Fractions again', classworks: [{ id: uid(41), title: 'Exercise 1' }] },
    });
  });

  it('gives a reader who does not own the plan no way to change it', async () => {
    open({ role: 'head_teacher', path: `/plans/${JOURNAL}`, plan: planOf(false) });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    fireEvent.click(screen.getByRole('button', { name: /12 October · period 1/ }));
    await screen.findByText('Exercise 1', { selector: 'li' });
    expect(screen.queryByRole('button', { name: en.form.edit })).toBeNull();
    expect(screen.queryByRole('button', { name: en.plans.panel.clear })).toBeNull();
    // Task 10.8: no picker for the materials or for a work.
    expect(screen.queryByRole('button', { name: en.plans.files.attachMaterial })).toBeNull();
    expect(
      screen.queryByRole('button', {
        name: en.plans.files.attachTo.replace('{{name}}', 'Exercise 1'),
      }),
    ).toBeNull();
  });

  // Task 7.1c, pull request #214: 09, What a plan contains ("can share one plan
  // between them ... A shared plan can be separated later"; "A plan can be
  // copied"); When something else changes ("The plan screen shows where each
  // class is").
  describe('shared plans', () => {
    const OTHER = uid(2);
    const shared = (canEdit: boolean): Plan => ({
      ...planOf(canEdit),
      sharedWith: [
        {
          journalId: OTHER,
          unit: { kind: 'class', id: uid(8), name: '7 Princeton' },
          next: { topicCode: null, number: 2, date: '2026-10-19', topic: 'Ratios' },
          notCovered: 1,
        },
      ],
    });

    it('shows where each class of a shared plan stands, and separates after a confirm', async () => {
      const calls = open({
        path: `/plans/${JOURNAL}`,
        plan: shared(true),
        routes: { [`POST /api/plans/journals/${JOURNAL}/separate`]: () => json(planOf(true)) },
      });
      const section = await screen.findByRole('region', { name: en.plans.share.sharedTitle });
      const line = section.querySelector(`[data-shared-journal="${OTHER}"]`);
      expect(line?.textContent).toContain('7 Princeton');
      expect(line?.textContent).toContain('Lesson 2, 19 October: Ratios');
      expect(line?.textContent).toContain('1 item not covered');
      fireEvent.click(within(section).getByRole('button', { name: en.plans.share.separate }));
      const dialog = await screen.findByRole('alertdialog');
      expect(dialog.textContent).toContain('Separate 7 Oxford from the shared plan?');
      fireEvent.click(within(dialog).getByRole('button', { name: en.plans.share.separate }));
      await waitFor(() => {
        expect(calls.find((call) => call.route.endsWith('/separate'))?.body).toEqual({
          quarterId: Q1,
        });
      });
    });

    it('gives a reader who does not own the plan no share, separate or copy', async () => {
      open({ path: `/plans/${JOURNAL}`, role: 'head_teacher', plan: shared(false) });
      const section = await screen.findByRole('region', { name: en.plans.share.sharedTitle });
      expect(within(section).queryByRole('button')).toBeNull();
      expect(screen.queryByRole('button', { name: en.plans.share.copy })).toBeNull();
      expect(screen.queryByRole('button', { name: en.plans.share.share })).toBeNull();
    });

    it('shares with a class the server offers, and shows a refusal in the dialog', async () => {
      const calls = open({
        path: `/plans/${JOURNAL}`,
        plan: {
          ...planOf(true),
          shareCandidates: [
            { journalId: OTHER, unit: { kind: 'class', id: uid(8), name: '7 Princeton' } },
          ],
        },
        routes: {
          [`POST /api/plans/journals/${JOURNAL}/share`]: () =>
            json(
              {
                error: {
                  code: 'plan_share_language',
                  message: 'Their languages of instruction differ.',
                  requestId: uid(99),
                },
              },
              409,
            ),
        },
      });
      fireEvent.click(await screen.findByRole('button', { name: en.plans.share.share }));
      const form = await screen.findByRole('form', { name: en.plans.share.shareTitle });
      fireEvent.click(within(form).getByRole('button', { name: en.plans.share.shareSend }));
      expect(await within(form).findByText(en.plans.share.choose)).toBeDefined();
      expect(calls.some((call) => call.route.endsWith('/share'))).toBe(false);
      fireEvent.change(within(form).getByRole('combobox', { name: en.plans.share.shareWith }), {
        target: { value: OTHER },
      });
      fireEvent.click(within(form).getByRole('button', { name: en.plans.share.shareSend }));
      await waitFor(() => {
        expect(calls.find((call) => call.route.endsWith('/share'))?.body).toEqual({
          quarterId: Q1,
          journalId: OTHER,
        });
      });
      await waitFor(() => {
        expect(within(form).getByRole('alert').textContent).toContain(
          en.errors.plan_share_language,
        );
      });
    });

    it('copies the remaining items of a plan of the same subject from the year chosen', async () => {
      const calls = open({
        path: `/plans/${JOURNAL}`,
        routes: { [`POST /api/plans/journals/${JOURNAL}/copy`]: () => json(planOf(true)) },
      });
      fireEvent.click(await screen.findByRole('button', { name: en.plans.share.copy }));
      const form = await screen.findByRole('form', { name: en.plans.share.copyTitle });
      fireEvent.change(
        await within(form).findByRole('combobox', { name: en.plans.share.copyQuarter }),
        { target: { value: Q2 } },
      );
      const source = await within(form).findByRole('combobox', { name: en.plans.share.copySource });
      expect([...source.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
        en.plans.share.chooseOption,
        '7 Oxford',
        'English A',
      ]);
      fireEvent.change(source, { target: { value: uid(2) } });
      fireEvent.change(within(form).getByRole('combobox', { name: en.plans.share.copyPart }), {
        target: { value: 'remaining' },
      });
      fireEvent.click(within(form).getByRole('button', { name: en.plans.share.copySend }));
      await waitFor(() => {
        expect(calls.find((call) => call.route.endsWith('/copy'))?.body).toEqual({
          quarterId: Q1,
          source: { journalId: uid(2), quarterId: Q2 },
          part: 'remaining',
        });
      });
      await waitFor(() => {
        expect(screen.queryByRole('form', { name: en.plans.share.copyTitle })).toBeNull();
      });
    });

    // The owner, 5 December 2026: a teacher reads own plans only; a quarter the teacher may not
    // read is `null` in the list, and that source is not offered for it.
    it('offers a source only for the quarters the teacher may read, and says when there is none', async () => {
      const [first, second] = LIST.plans;
      if (first === undefined || second === undefined) throw new Error('Two plans.');
      const list: PlanList = {
        ...LIST,
        plans: [
          { ...first, quarters: [first.quarters[0] ?? null, null] },
          { ...second, quarters: [null, second.quarters[1] ?? null] },
        ],
      };
      open({ path: `/plans/${JOURNAL}`, routes: { 'GET /api/plans': () => json(list) } });
      fireEvent.click(await screen.findByRole('button', { name: en.plans.share.copy }));
      const form = await screen.findByRole('form', { name: en.plans.share.copyTitle });
      const quarter = await within(form).findByRole('combobox', {
        name: en.plans.share.copyQuarter,
      });
      const offered = () =>
        [
          ...within(form)
            .getByRole('combobox', { name: en.plans.share.copySource })
            .querySelectorAll('option'),
        ].map((option) => option.textContent);
      // The plan's own quarter (1) first: only 7 Oxford is read in it.
      expect(offered()).toEqual([en.plans.share.chooseOption, '7 Oxford']);
      fireEvent.change(quarter, { target: { value: Q2 } });
      await waitFor(() => {
        expect(offered()).toEqual([en.plans.share.chooseOption, 'English A']);
      });
      // A list with no plan the teacher reads in the quarter says so.
      const none: PlanList = { ...list, plans: [{ ...first, quarters: [null, null] }] };
      cleanup();
      open({ path: `/plans/${JOURNAL}`, routes: { 'GET /api/plans': () => json(none) } });
      fireEvent.click(await screen.findByRole('button', { name: en.plans.share.copy }));
      const empty = await screen.findByRole('form', { name: en.plans.share.copyTitle });
      expect(await within(empty).findByText(en.plans.share.copyNone)).toBeDefined();
      expect(within(empty).queryByRole('combobox', { name: en.plans.share.copySource })).toBeNull();
    });

    it('links the plan a copied item came from', async () => {
      const plan = planOf(true);
      const first = plan.rows[0];
      if (first?.item != null)
        first.item = { ...first.item, copiedFrom: { journalId: OTHER, quarterId: Q2 } };
      open({ path: `/plans/${JOURNAL}`, plan });
      await waitFor(() => {
        expect(rows()).toHaveLength(3);
      });
      fireEvent.click(screen.getByRole('button', { name: /12 October · period 1/ }));
      const link = await screen.findByRole('link', { name: en.plans.share.openSource });
      expect(link.getAttribute('href')).toBe(`/plans/${OTHER}?quarter=${Q2}`);
    });
  });
});

// Task 7.2, pull request #215: the plan window and edit requests.
// Task 9.2d, pull request #233: edge/lesson-plans, "Items are still 'not covered' at the end of the
// quarter": merged into a lesson, carried, or dropped with a reason by the approver; the tray.
describe('the outcomes of items not covered', () => {
  const PAST = { ...ITEM, id: uid(61), position: 4, topic: 'Percentages' };

  it('lets the owner carry after a confirm and merge into the lesson chosen', async () => {
    const plan = { ...planOf(true), notCovered: [PAST] };
    const calls = open({
      path: `/plans/${JOURNAL}`,
      plan,
      routes: {
        [`POST /api/plans/journals/${JOURNAL}/not-covered/${PAST.id}/carry`]: () => json(plan),
        [`POST /api/plans/journals/${JOURNAL}/not-covered/${PAST.id}/merge`]: () => json(plan),
      },
    });
    const section = await screen.findByRole('region', { name: en.plans.plan.notCovered });
    expect(within(section).queryByRole('button', { name: en.plans.outcomes.drop })).toBeNull();
    fireEvent.click(within(section).getByRole('button', { name: en.plans.outcomes.carry }));
    const confirm = await screen.findByRole('alertdialog');
    expect(confirm.textContent).toContain('Percentages');
    fireEvent.click(within(confirm).getByRole('button', { name: en.plans.outcomes.carry }));
    await waitFor(() => {
      expect(calls.find((call) => call.route.endsWith('/carry'))?.body).toEqual({ quarterId: Q1 });
    });
    fireEvent.click(within(section).getByRole('button', { name: en.plans.outcomes.merge }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('combobox', { name: en.plans.outcomes.row }), {
      target: { value: LESSONS[2] },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.plans.outcomes.merge }));
    await waitFor(() => {
      expect(calls.find((call) => call.route.endsWith('/merge'))?.body).toEqual({
        quarterId: Q1,
        position: 3,
        lessonId: LESSONS[2],
        base: null,
      });
    });
  });

  it('gives the approver Drop only, with a reason required', async () => {
    const plan = { ...planOf(false), notCovered: [PAST], canDrop: true };
    const calls = open({
      role: 'head_teacher',
      path: `/plans/${JOURNAL}`,
      plan,
      routes: {
        [`POST /api/plans/journals/${JOURNAL}/not-covered/${PAST.id}/drop`]: () => json(plan),
      },
    });
    const section = await screen.findByRole('region', { name: en.plans.plan.notCovered });
    expect(within(section).queryByRole('button', { name: en.plans.outcomes.carry })).toBeNull();
    expect(within(section).queryByRole('button', { name: en.plans.outcomes.merge })).toBeNull();
    fireEvent.click(within(section).getByRole('button', { name: en.plans.outcomes.drop }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.plans.outcomes.drop }));
    expect(await within(dialog).findByText(en.plans.outcomes.reasonNeeded)).toBeTruthy();
    expect(calls.some((call) => call.route.endsWith('/drop'))).toBe(false);
    fireEvent.change(within(dialog).getByRole('textbox', { name: en.plans.outcomes.reason }), {
      target: { value: 'Covered in the excursion' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: en.plans.outcomes.drop }));
    await waitFor(() => {
      expect(calls.find((call) => call.route.endsWith('/drop'))?.body).toEqual({
        quarterId: Q1,
        reason: 'Covered in the excursion',
      });
    });
  });

  it('shows the tray with Place, no carry where none is possible, and the outcomes', async () => {
    const tray = { ...PAST, id: uid(62), topic: 'Ratios' };
    const { position: _position, ...trayItem } = tray;
    void _position;
    const plan: Plan = {
      ...planOf(true),
      carriedIn: [trayItem],
      carryClosed: true,
      outcomes: [
        {
          topicCode: null,
          id: uid(80),
          itemId: uid(81),
          topic: 'Decimals',
          kind: 'carried',
          targetDate: null,
          reason: '',
          automatic: true,
          decidedBy: 'Saidova Nodira',
          decidedAt: '2026-10-31T13:00:00.000Z',
        },
        {
          topicCode: null,
          id: uid(82),
          itemId: uid(83),
          topic: 'Angles',
          kind: 'dropped',
          targetDate: null,
          reason: 'Repeated topic',
          automatic: false,
          decidedBy: null,
          decidedAt: '2026-10-30T13:00:00.000Z',
        },
      ],
    };
    open({ path: `/plans/${JOURNAL}`, plan });
    const section = await screen.findByRole('region', { name: en.plans.outcomes.carriedIn });
    expect(within(section).getByText('Ratios')).toBeTruthy();
    expect(within(section).getByRole('button', { name: en.plans.outcomes.place })).toBeTruthy();
    expect(within(section).queryByRole('button', { name: en.plans.outcomes.carry })).toBeNull();
    const outcomes = screen.getByRole('region', { name: en.plans.outcomes.title });
    const lines = [...outcomes.querySelectorAll('li')].map((one) => one.textContent);
    expect(lines[0]).toContain(en.plans.outcomes.kind.carriedAutomatic);
    expect(lines[1]).toContain('dropped: Repeated topic');
  });
});

describe('the plan window and edit requests', () => {
  const ended = (plan: Plan): Plan => ({
    ...plan,
    window: { state: 'ended', startDate: '2026-09-01', endDate: '2026-10-10', off: false },
    flag: 'overdue',
    rows: plan.rows.map((row) => ({ ...row, open: 'none' })),
  });

  it('shows the window and the overdue flag, keeps the rows closed, and lets the owner ask to edit', async () => {
    const calls = open({
      path: `/plans/${JOURNAL}`,
      plan: ended(planOf(true)),
      routes: {
        [`POST /api/plans/journals/${JOURNAL}/requests`]: () =>
          json({ ...REQUEST, status: 'sent' }, 201),
      },
    });
    const window = await screen.findByText(/ended/);
    expect(window.closest('[data-plan-window]')?.textContent).toContain(en.plans.flag.overdue);
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    fireEvent.click(rows()[1]?.querySelector('a, button') ?? document.body);
    // The panel first (review of the code, round 1): without it the check could not fail.
    await waitFor(() => {
      expect([...document.querySelectorAll('dl dt')].map((term) => term.textContent)).toContain(
        en.plans.plan.topic,
      );
    });
    expect(screen.queryByRole('button', { name: en.plans.panel.fill })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: en.plans.requests.ask }));
    const form = await screen.findByRole('form', { name: en.plans.requests.askTitle });
    fireEvent.change(within(form).getByRole('combobox', { name: en.plans.requests.lastLabel }), {
      target: { value: LESSONS[1] },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.plans.requests.send }));
    expect(await within(form).findByText(en.plans.requests.reasonNeeded)).toBeDefined();
    fireEvent.change(within(form).getByRole('textbox', { name: en.plans.requests.reasonLabel }), {
      target: { value: 'Typos' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.plans.requests.send }));
    await waitFor(() => {
      expect(calls.find((call) => call.route.endsWith('/requests'))?.body).toEqual({
        kind: 'text',
        quarterId: Q1,
        lessonIds: [LESSONS[0], LESSONS[1]],
        reason: 'Typos',
      });
    });
  });

  // The owner, 20 November 2026 (migration 0174): plan windows switched off in Settings.
  it('says the plan is open at any time with windows off, with no request or extension', async () => {
    open({
      path: `/plans/${JOURNAL}`,
      plan: {
        ...planOf(true),
        window: { state: 'open', startDate: null, endDate: null, off: true },
        flag: null,
      },
    });
    const line = await waitFor(() => {
      const found = document.querySelector('[data-plan-window]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(line.textContent).toContain(en.plans.window.off);
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    expect(screen.queryByRole('button', { name: en.plans.requests.ask })).toBeNull();
  });

  it('shows the windows page switched off, with the way to Settings', async () => {
    open({
      role: 'academic_vice_principal',
      path: '/plans/windows',
      routes: { 'GET /api/plans/windows': () => json({ ...WINDOWS, off: true }) },
    });
    const notice = await waitFor(() => {
      const found = document.querySelector('[data-plan-windows-off]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(notice.textContent).toContain(en.plans.windows.offTitle);
    expect(within(notice).getByRole('link', { name: en.setup.settings.title })).not.toBeNull();
    expect(
      screen.queryByRole('form', { name: en.plans.windows.formTitle.replace('{{number}}', '2') }),
    ).toBeNull();
  });

  it('shows the date the timetable covers a quarter from, only when it starts inside the quarter (task 5.19)', async () => {
    open({
      role: 'academic_vice_principal',
      path: '/plans/windows',
      routes: {
        'GET /api/plans/windows': () =>
          json({
            ...WINDOWS,
            quarters: WINDOWS.quarters.map((one) =>
              one.quarter.number === 2 ? { ...one, coveredFrom: '2026-11-23' } : one,
            ),
          }),
      },
    });
    await screen.findByRole('form', {
      name: en.plans.windows.formTitle.replace('{{number}}', '2'),
    });
    const sections = (number: number) =>
      document.querySelector(`section[data-quarter="${String(number)}"]`);
    const line = sections(2)?.querySelector('[data-covered-from]');
    expect(line?.getAttribute('data-covered-from')).toBe('2026-11-23');
    expect(line?.textContent).toMatch(/^Timetable from .*23/);
    expect(sections(1)?.querySelector('[data-covered-from]')).toBeNull();
  });

  it('asks to confirm the lessons held without a plan, then opens the window', async () => {
    let tries = 0;
    const calls = open({
      role: 'academic_vice_principal',
      path: '/plans/windows',
      routes: {
        'GET /api/plans/windows': () => json(WINDOWS),
        [`PUT /api/plans/windows/${Q2}`]: () => {
          tries += 1;
          return tries === 1
            ? json(
                {
                  error: {
                    code: 'plan_window_confirm',
                    message: 'Lessons will be held without a plan.',
                    requestId: uid(98),
                    details: [
                      {
                        path: 'endDate',
                        code: 'plan_window_confirm',
                        message: 'Lessons will be held without a plan.',
                        lessonsWithoutPlan: 4,
                      },
                    ],
                  },
                },
                409,
              )
            : json(WINDOWS);
        },
      },
    });
    const form = await screen.findByRole('form', {
      name: en.plans.windows.formTitle.replace('{{number}}', '2'),
    });
    // A record form (review of the code, round 1): Save, the shared button.
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain(
      '4 lessons will be held before the window ends without a plan.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: en.plans.windows.save }));
    await waitFor(() => {
      expect(
        calls
          .filter((call) => call.route === `PUT /api/plans/windows/${Q2}`)
          .map((call) => call.body),
      ).toEqual([
        { startDate: '2026-11-09', endDate: '2026-12-28' },
        { startDate: '2026-11-09', endDate: '2026-12-28', confirm: true },
      ]);
    });
  });

  it('keeps the typed dates and sends nothing more when the confirmation is declined', async () => {
    const calls = open({
      role: 'academic_vice_principal',
      path: '/plans/windows',
      routes: {
        'GET /api/plans/windows': () => json(WINDOWS),
        [`PUT /api/plans/windows/${Q2}`]: () =>
          json(
            {
              error: {
                code: 'plan_window_confirm',
                message: 'Lessons will be held without a plan.',
                requestId: uid(98),
                details: [
                  {
                    path: 'endDate',
                    code: 'plan_window_confirm',
                    message: 'Lessons will be held without a plan.',
                    lessonsWithoutPlan: 4,
                  },
                ],
              },
            },
            409,
          ),
      },
    });
    const form = await screen.findByRole('form', {
      name: en.plans.windows.formTitle.replace('{{number}}', '2'),
    });
    const end = within(form).getByLabelText(en.plans.windows.end);
    fireEvent.change(end, { target: { value: '2026-12-21' } });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.confirm.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(
      calls
        .filter((call) => call.route === `PUT /api/plans/windows/${Q2}`)
        .map((call) => call.body),
    ).toEqual([{ startDate: '2026-11-09', endDate: '2026-12-21' }]);
    expect(end).toHaveProperty('value', '2026-12-21');
  });

  it('keeps the typed text in the form when a save arrives after the window, and says to ask', async () => {
    open({
      path: `/plans/${JOURNAL}`,
      save: () =>
        json(
          {
            error: { code: 'plan_window_closed', message: 'x', requestId: uid(97) },
          },
          409,
        ),
    });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    fireEvent.click(screen.getByRole('button', { name: /12 October · period 1/ }));
    const form = await screen.findByRole('form', { name: 'Row 1' });
    fireEvent.change(within(form).getByRole('textbox', { name: en.plans.plan.topic }), {
      target: { value: 'Fractions late' },
    });
    fireEvent.blur(within(form).getByRole('textbox', { name: en.plans.plan.topic }));
    await waitFor(() => {
      expect(within(form).getByRole('alert').textContent).toContain(en.errors.plan_window_closed);
    });
    expect(within(form).getByRole('textbox', { name: en.plans.plan.topic })).toHaveProperty(
      'value',
      'Fractions late',
    );
  });

  // Review of the code, round 1: the states of the approved plan's tests.
  it.each([
    {
      flag: 'window_not_opened' as const,
      window: { state: 'not_opened' as const, startDate: null, endDate: null, off: false },
      text: 'not opened',
    },
    {
      flag: 'vacancy' as const,
      window: {
        state: 'open' as const,
        startDate: '2026-09-01',
        endDate: '2026-10-31',
        off: false,
      },
      text: 'open until',
    },
  ])('shows the window and the flag $flag on the plan page', async ({ flag, window, text }) => {
    open({ path: `/plans/${JOURNAL}`, plan: { ...planOf(false), window, flag } });
    const line = await waitFor(() => {
      const found = document.querySelector(`[data-plan-window="${window.state}"]`);
      if (found === null) throw new Error('no window line');
      return found;
    });
    expect(line.textContent).toContain(text);
    expect(line.querySelector('.font-semibold')?.textContent).toBe(en.plans.flag[flag]);
  });

  it('shows the flag of each quarter in the plans list', async () => {
    const [first] = LIST.plans;
    if (first === undefined) throw new Error('no plan');
    open({
      routes: {
        'GET /api/plans': () =>
          json({
            ...LIST,
            plans: [
              {
                ...first,
                quarters: [
                  {
                    quarterId: Q1,
                    state: 'incomplete',
                    rows: 3,
                    empty: 2,
                    flag: 'vacancy',
                    masterUpdated: false,
                    belowMinimum: null,
                  },
                  {
                    quarterId: Q2,
                    state: 'not_started',
                    rows: 8,
                    empty: 8,
                    flag: 'window_not_opened',
                    masterUpdated: false,
                    belowMinimum: null,
                  },
                ],
              },
            ],
          }),
      },
    });
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
    const cells = [...(rows()[0]?.querySelectorAll('td') ?? [])].map((cell) => cell.textContent);
    expect(cells).toContain(`2 rows without a topic · ${en.plans.flag.vacancy}`);
    expect(cells).toContain(`${en.plans.state.not_started} · ${en.plans.flag.window_not_opened}`);
  });

  it('falls back to the first lesson not yet held when the kind turns to Re-plan', async () => {
    const calls = open({
      path: `/plans/${JOURNAL}`,
      plan: ended(planOf(true)),
      routes: {
        [`POST /api/plans/journals/${JOURNAL}/requests`]: () =>
          json({ ...REQUEST, kind: 'replan', status: 'sent' }, 201),
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: en.plans.requests.ask }));
    const form = await screen.findByRole('form', { name: en.plans.requests.askTitle });
    // Text starts at the first row, a held lesson; Re-plan does not offer it.
    expect(
      within(form).getByRole<HTMLSelectElement>('combobox', {
        name: en.plans.requests.firstLabel,
      }).value,
    ).toBe(LESSONS[0]);
    fireEvent.change(within(form).getByRole('combobox', { name: en.plans.requests.kindLabel }), {
      target: { value: 'replan' },
    });
    expect(
      within(form).getByRole<HTMLSelectElement>('combobox', {
        name: en.plans.requests.fromLabel,
      }).value,
    ).toBe(LESSONS[1]);
    fireEvent.change(within(form).getByRole('textbox', { name: en.plans.requests.reasonLabel }), {
      target: { value: 'Merge two topics' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.plans.requests.send }));
    await waitFor(() => {
      expect(calls.find((call) => call.route.endsWith('/requests'))?.body).toEqual({
        kind: 'replan',
        quarterId: Q1,
        fromLessonId: LESSONS[1],
        reason: 'Merge two topics',
      });
    });
  });

  it('marks an item edited after its lesson', async () => {
    const plan = planOf(false, { ...ITEM, editedAfterLesson: true });
    open({ path: `/plans/${JOURNAL}`, plan });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    expect(rows()[0]?.textContent).toContain(en.plans.plan.editedAfterLesson);
  });

  // Review of the code, round 1: what cannot be undone asks first (`.claude/rules/web.md`).
  it('asks before Finished locks the opened lessons for good: a decline sends nothing', async () => {
    const calls = open({
      path: `/plans/${JOURNAL}`,
      plan: {
        ...ended(planOf(true)),
        requests: [
          {
            ...REQUEST,
            status: 'approved',
            open: true,
            openUntil: '2026-10-23T18:59:59.999Z',
            canDecide: false,
          },
        ],
      },
      routes: {
        [`POST /api/plans/requests/${REQUEST.id}/finish`]: () =>
          json({ ...REQUEST, status: 'approved', open: false, canDecide: false }),
      },
    });
    const finished = () =>
      calls.filter((call) => call.route === `POST /api/plans/requests/${REQUEST.id}/finish`);
    fireEvent.click(await screen.findByRole('button', { name: en.plans.requests.finish }));
    let dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain(
      en.plans.requests.finishTitle.replace('{{unit}}', '7 Oxford'),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: en.confirm.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(finished()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: en.plans.requests.finish }));
    dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.plans.requests.finish }));
    await waitFor(() => {
      expect(finished()).toHaveLength(1);
    });
  });

  it('asks before approving by event, naming the count or the subject: a decline sends nothing', async () => {
    const other = { ...subject, id: uid(9), names: { uz: 'Fizika', ru: 'Физика', en: 'Physics' } };
    const EVENT = uid(70);
    const calls = open({
      role: 'head_teacher',
      path: '/plans/requests',
      routes: {
        'GET /api/plans/requests': () =>
          json({
            requests: [REQUEST],
            events: [
              {
                eventId: EVENT,
                at: '2026-10-20T10:00:00.000Z',
                requests: 3,
                subjects: [subject, other],
              },
            ],
          }),
        'POST /api/plans/requests/decide-event': () =>
          json({ approved: [REQUEST.id], skipped: [], others: 2 }),
      },
    });
    const decided = () =>
      calls.filter((call) => call.route === 'POST /api/plans/requests/decide-event');
    fireEvent.click(await screen.findByRole('button', { name: en.plans.requests.approveAll }));
    let dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Approve 3 requests from the change on');
    expect(dialog.textContent).toContain('School days open: 1.');
    fireEvent.click(within(dialog).getByRole('button', { name: en.confirm.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    const physics = en.plans.requests.approveSubject.replace('{{subject}}', 'Physics');
    fireEvent.click(screen.getByRole('button', { name: physics }));
    dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Approve the requests of Physics from the change on');
    fireEvent.click(within(dialog).getByRole('button', { name: en.confirm.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(decided()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: physics }));
    dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: physics }));
    await waitFor(() => {
      expect(decided().map((call) => call.body)).toEqual([
        { eventId: EVENT, subjectId: other.id, days: 1 },
      ]);
    });
    // The requests of another subject are counted with the reader's own skipped ones.
    expect(await screen.findByText('Approved: 1. Not yours to decide: 2.')).toBeDefined();
  });

  it('lists the requests to decide, marks a late one, and approves with the days chosen, a lesson unticked', async () => {
    const calls = open({
      role: 'head_teacher',
      path: '/plans/requests',
      routes: {
        'GET /api/plans/requests': () => json({ requests: [REQUEST], events: [] }),
        [`POST /api/plans/requests/${REQUEST.id}/decide`]: () =>
          json({ ...REQUEST, status: 'approved', canDecide: false }),
      },
    });
    const row = await waitFor(() => {
      const found = document.querySelector('tbody tr');
      if (found === null || !(found.textContent ?? '').includes('7 Oxford'))
        throw new Error('no row');
      return found;
    });
    expect(row.textContent).toContain(en.plans.requests.late);
    fireEvent.click(within(row as HTMLElement).getByText('7 Oxford'));
    fireEvent.click(await screen.findByRole('button', { name: en.plans.requests.decide }));
    const form = await screen.findByRole('form', { name: en.plans.requests.decideTitle });
    fireEvent.change(within(form).getByRole('textbox', { name: en.plans.requests.daysLabel }), {
      target: { value: '3' },
    });
    fireEvent.click(within(form).getAllByRole('checkbox')[0] ?? form);
    fireEvent.change(within(form).getByRole('textbox', { name: en.plans.requests.untickReason }), {
      target: { value: 'Fine as it is' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.plans.requests.approve }));
    await waitFor(() => {
      expect(calls.find((call) => call.route.endsWith('/decide'))?.body).toEqual({
        decision: 'approve',
        days: 3,
        untick: [{ lessonId: LESSONS[0], reason: 'Fine as it is' }],
      });
    });
  });
});

const REQUEST: PlanRequest = {
  id: uid(80),
  journalId: JOURNAL,
  quarterId: Q1,
  quarter: 1,
  unit: { kind: 'class', id: uid(6), name: '7 Oxford' },
  subject,
  owner: 'Karimova Nodira',
  kind: 'text',
  status: 'sent',
  fromDate: null,
  lessons: [
    { lessonId: LESSONS[0] ?? '', date: '2026-10-12', approved: true, untickReason: '' },
    { lessonId: LESSONS[1] ?? '', date: '2026-10-19', approved: true, untickReason: '' },
  ],
  reason: 'Typos',
  causes: [],
  sentAt: '2026-10-20T10:00:00.000Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: '',
  days: null,
  openUntil: null,
  open: false,
  finishedAt: null,
  waitingDays: 3,
  late: true,
  canDecide: true,
};

const WINDOWS: PlanWindows = {
  yearId: uid(3),
  canEdit: true,
  off: false,
  quarters: [
    {
      quarter: quarters[0] ?? { id: Q1, number: 1, startDate: '', endDate: '' },
      published: true,
      coveredFrom: null,
      window: { startDate: '2026-09-01', endDate: '2026-10-10', state: 'ended', extensions: [] },
    },
    {
      quarter: quarters[1] ?? { id: Q2, number: 2, startDate: '', endDate: '' },
      published: true,
      coveredFrom: null,
      window: null,
    },
  ],
};
