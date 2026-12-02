import type { BellScheduleAnswer, Role } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, renderApp, sessionOf, SOUTH } from '@/testing/render-app';

// Task 11.41: School setup → Bell schedule (`03`, Bell schedule). All names are invented.

const sessionAs = (role: Role) =>
  sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
    branches: [NORTH, SOUTH],
  });

const at = (hours: number, minutes: number) => hours * 60 + minutes;

const SOATS = [0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({
  number: index + 1,
  start: at(9, 0) + index * 50,
  end: at(9, 0) + index * 50 + 40,
}));

const VERSION = {
  id: '0199b000-0000-7000-8000-000000000101',
  validFrom: '2026-10-11',
  validUntil: null,
  withdrawn: false,
  soats: SOATS,
};

const ANSWER: BellScheduleAnswer = {
  today: '2026-10-11',
  date: '2026-10-11',
  inForce: VERSION,
  versions: [VERSION],
  templates: [
    {
      kind: 'outside',
      template: { id: '0199b000-0000-7000-8000-000000000201', name: 'Early' },
      weekdays: [3],
      grades: [1, 2, 3, 4],
      dates: null,
      soat: null,
      starts: [at(8, 0)],
    },
  ],
  lessons: [
    {
      kind: 'shared',
      date: '2026-10-13',
      unit: '7-A',
      soat: 1,
      starts: [at(9, 0), at(9, 35)],
    },
  ],
  lessonCount: 1,
};

const NONE: BellScheduleAnswer = {
  ...ANSWER,
  inForce: null,
  versions: [],
  templates: [],
  lessons: [],
  lessonCount: 0,
};

describe('the Bell schedule page', () => {
  it('shows the soats in force and lists what does not match the bells', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('principal')),
      'GET /api/setup/bell-schedule': () => json(ANSWER),
    });
    renderApp('/setup/bell-schedule');

    const now = await screen.findByRole('region', { name: en.setup.bellSchedule.inForce });
    const rows = [...now.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent),
    );
    expect(rows[0]).toEqual(['Period 1', '09:00–09:40']);
    expect(rows[6]).toEqual(['Period 7', '14:00–14:40']);
    const problems = screen.getByRole('region', { name: en.setup.bellSchedule.problems });
    expect(problems.querySelector('[data-problem="template"]')?.textContent).toBe(
      'Early (Wednesday · grades 1, 2, 3, 4): starts in no period, 08:00',
    );
    expect(problems.querySelector('[data-problem="lesson"]')?.textContent).toContain(
      '7-A: two lessons start in period 1, 09:00, 09:35',
    );
    // The Principal reads the page and saves nothing.
    expect(screen.queryByRole('region', { name: en.setup.bellSchedule.newVersion })).toBeNull();
  });

  it('says there is none yet, and saves a new one from tomorrow as the Academic Vice Principal', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/setup/bell-schedule': () => json(NONE),
      'POST /api/setup/bell-schedule/versions': () =>
        json({ ...ANSWER, templates: [], lessons: [], lessonCount: 0 }),
    });
    renderApp('/setup/bell-schedule');

    expect(await screen.findByText(en.setup.bellSchedule.none)).not.toBeNull();
    const section = screen.getByRole('region', { name: en.setup.bellSchedule.newVersion });
    expect(within(section).getByLabelText<HTMLInputElement>(en.setup.bellSchedule.from).value).toBe(
      '2026-10-12',
    );
    fireEvent.change(within(section).getByLabelText(en.setup.bellSchedule.soats), {
      target: { value: '09:00–09:40\n09:50-10:30' },
    });
    fireEvent.click(within(section).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(
        calls.filter((call) => call.route === 'POST /api/setup/bell-schedule/versions'),
      ).toHaveLength(1);
    });
    expect(
      calls.find((call) => call.route === 'POST /api/setup/bell-schedule/versions')?.body,
    ).toEqual({
      from: '2026-10-12',
      soats: [
        { start: '09:00', end: '09:40' },
        { start: '09:50', end: '10:30' },
      ],
    });
    expect(await screen.findByText(en.setup.bellSchedule.allMatched)).not.toBeNull();
  });

  it('sends nothing while the soats overlap', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/setup/bell-schedule': () => json(NONE),
    });
    renderApp('/setup/bell-schedule');

    const section = await screen.findByRole('region', { name: en.setup.bellSchedule.newVersion });
    fireEvent.change(within(section).getByLabelText(en.setup.bellSchedule.soats), {
      target: { value: '09:00–09:40\n09:30-10:10' },
    });
    fireEvent.click(within(section).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(
        within(section).getByLabelText(en.setup.bellSchedule.soats).getAttribute('aria-invalid'),
      ).toBe('true');
    });
    expect(calls.filter((call) => call.route.startsWith('POST'))).toEqual([]);
  });
});
