import type { Role, UidSet, UidSetList } from '@sodiq/shared';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

// Task 11.10 (pull request #479): `04`, UID sets, The table: "The Super Admin sees the table:
// each grade's set, the last number given and the numbers left. When a set has fewer than 50
// numbers left ... the table marks it. When a set is full the system gives no UID".

const set = (grade: number, fields: Partial<UidSet> = {}): UidSet => ({
  grade,
  set: grade === 0 ? '26-XXX' : `26${String(grade).padStart(2, '0')}XXX`,
  lastGiven: grade === 0 ? '26-070' : `26${String(grade).padStart(2, '0')}131`,
  left: 868,
  low: false,
  full: false,
  toldAt: null,
  ...fields,
});

const LIST: UidSetList = {
  sets: [
    set(0, { left: 929 }),
    set(1),
    set(2, { lastGiven: '2602960', left: 39, low: true, toldAt: '2026-12-13T09:00:00.000Z' }),
    set(3, { lastGiven: '2603999', left: 0, low: true, full: true }),
    set(4, { lastGiven: null, left: 999 }),
  ],
};

const sessionAs = (role: Role, language: 'en' | 'ru' = 'en') => ({
  ...sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
    branches: [NORTH],
  }),
  language,
});

const rowOf = (grade: number): HTMLElement => {
  const row = document.querySelector<HTMLElement>(`tbody tr[data-grade="${String(grade)}"]`);
  if (row === null) {
    throw new Error(`No row of grade ${String(grade)}.`);
  }
  return row;
};

const cellsOf = (grade: number): string[] =>
  within(rowOf(grade))
    .getAllByRole('cell')
    .map((cell) => cell.textContent);

describe('the UID sets page', () => {
  it('lists each set with the last number given and the numbers left, marking a low and a full set', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('super_admin')),
      'GET /api/setup/uid-sets': () => json(LIST),
    });
    renderApp('/setup/uid-sets');
    await screen.findByRole('heading', { name: en.setup.uidSets.title });
    await screen.findAllByRole('row');
    expect(cellsOf(0)).toEqual(['0', '26-XXX', '26-070', '929']);
    expect(cellsOf(1)).toEqual(['1', '2601XXX', '2601131', '868']);
    expect(cellsOf(2)).toEqual(['2', '2602XXX', '2602960', `${en.setup.uidSets.low}39`]);
    expect(cellsOf(3)).toEqual(['3', '2603XXX', '2603999', `${en.setup.uidSets.full}0`]);
    expect(cellsOf(4)).toEqual(['4', '2604XXX', en.setup.uidSets.none, '999']);
    // The marks are words in the state colours (`docs/design-system.md`).
    expect(within(rowOf(2)).getByText(en.setup.uidSets.low).className).toContain('text-warning');
    expect(within(rowOf(3)).getByText(en.setup.uidSets.full).className).toContain(
      'text-destructive',
    );
    expect(within(rowOf(1)).queryByText(en.setup.uidSets.low)).toBeNull();
    // School-wide: no branch header.
    const read = calls.find((call) => call.route === 'GET /api/setup/uid-sets');
    expect(read).toBeDefined();
  });

  it('shows the table in Russian', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('super_admin', 'ru')),
      'GET /api/setup/uid-sets': () => json(LIST),
    });
    renderApp('/setup/uid-sets');
    await screen.findByRole('heading', { name: ru.setup.uidSets.title });
    await screen.findAllByRole('row');
    expect(within(rowOf(3)).getByText(ru.setup.uidSets.full)).toBeDefined();
  });

  it('shows a failure with a retry', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('super_admin')),
      'GET /api/setup/uid-sets': () =>
        json({ error: { code: 'internal_error', message: 'x' } }, 500),
    });
    renderApp('/setup/uid-sets');
    expect(await screen.findByRole('button', { name: en.problems.retry })).toBeDefined();
  });

  it('is not for the Academic Vice Principal', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
    });
    renderApp('/setup/uid-sets');
    expect(await screen.findByText(en.problems.noAccessTitle)).toBeDefined();
    expect(calls.some((call) => call.route === 'GET /api/setup/uid-sets')).toBe(false);
  });
});
