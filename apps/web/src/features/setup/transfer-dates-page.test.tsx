import type { Role, TransferDate, TransferDateList } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { schoolDateText } from '@/lib/dates';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

// Task 11.62 (pull request #477): `03`, Transfer dates: "The Academic Vice Principal and the
// Super Admin add and remove them ... A date on which a Head Tutor move is scheduled cannot be
// removed: the refusal lists those moves. The list is shown to the Head Tutor". All names are
// invented.

const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const YEAR = uid(10);

const date = (n: number, on: string, fields: Partial<TransferDate> = {}): TransferDate => ({
  id: uid(100 + n),
  academicYearId: YEAR,
  date: on,
  scheduledMoves: 0,
  addedBy: { name: 'Saidova Dilnoza' },
  addedAt: '2026-10-10T09:00:00.000Z',
  ...fields,
});

const listOf = (dates: TransferDate[], canEdit = true): TransferDateList => ({
  academicYearId: YEAR,
  today: '2026-10-10',
  dates,
  canEdit,
});

const sessionAs = (role: Role, language: 'en' | 'ru' = 'en') => ({
  ...sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
    branches: [NORTH],
  }),
  language,
});

describe('the Transfer dates page', () => {
  it('lists the dates with their Head Tutor moves and adds a date for the Academic Vice Principal', async () => {
    let added = false;
    const calls = fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/setup/transfer-dates': () =>
        json(
          listOf([
            date(1, '2026-10-12', { scheduledMoves: 2 }),
            ...(added ? [date(2, '2026-10-19')] : []),
          ]),
        ),
      'POST /api/setup/transfer-dates': () => {
        added = true;
        return json(date(2, '2026-10-19'), 201);
      },
    });
    renderApp('/setup/transfer-dates');
    await screen.findByRole('heading', { name: en.setup.transferDates.title });
    const first = await screen.findByRole('row', {
      name: new RegExp(schoolDateText('2026-10-12', 'en')),
    });
    expect(within(first).getAllByRole('cell')[1]?.textContent).toBe('2');
    const form = screen.getByRole('form', { name: en.setup.transferDates.addTitle });
    fireEvent.change(within(form).getByLabelText(en.setup.transferDates.date), {
      target: { value: '2026-10-19' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await screen.findByRole('row', { name: new RegExp(schoolDateText('2026-10-19', 'en')) });
    expect(calls.find((call) => call.route === 'POST /api/setup/transfer-dates')?.body).toEqual({
      academicYearId: YEAR,
      date: '2026-10-19',
    });
  });

  it('lists the moves a removal is refused for', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/setup/transfer-dates': () =>
        json(listOf([date(1, '2026-10-12', { scheduledMoves: 1 })])),
      [`POST /api/setup/transfer-dates/${uid(101)}/remove`]: () =>
        json(
          {
            error: {
              code: 'transfer_date_has_moves',
              message: 'A Head Tutor move is scheduled on the date.',
              requestId: 'r-1',
              details: [
                {
                  path: '',
                  code: 'transfer_date_has_moves',
                  message: 'A Head Tutor move is scheduled on the date.',
                  recordId: uid(300),
                  transferMove: {
                    studentId: uid(301),
                    studentName: 'Rahimov Oʻtkir',
                    toClass: '7 Yale',
                  },
                },
              ],
            },
          },
          409,
        ),
    });
    renderApp('/setup/transfer-dates');
    const row = await screen.findByRole('row', {
      name: new RegExp(schoolDateText('2026-10-12', 'en')),
    });
    fireEvent.click(within(row).getByRole('button', { name: en.setup.transferDates.remove }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.setup.transferDates.remove }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(en.setup.transferDates.hasMoves)).toBeDefined();
    expect(
      within(alert).getByText(
        en.setup.transferDates.moveLine
          .replace('{{student}}', 'Rahimov Oʻtkir')
          .replace('{{class}}', '7 Yale'),
      ),
    ).toBeDefined();
  });

  it('shows the dates read only to the Head Tutor, in Russian', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('head_tutor', 'ru')),
      'GET /api/setup/transfer-dates': () => json(listOf([date(1, '2026-10-12')], false)),
    });
    renderApp('/setup/transfer-dates');
    await screen.findByRole('heading', { name: ru.setup.transferDates.title });
    await screen.findByRole('row', { name: new RegExp(schoolDateText('2026-10-12', 'ru')) });
    expect(screen.queryByRole('form', { name: ru.setup.transferDates.addTitle })).toBeNull();
    expect(screen.queryByRole('button', { name: ru.setup.transferDates.remove })).toBeNull();
  });

  it('says so when the branch has no dates yet', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(sessionAs('academic_vice_principal')),
      'GET /api/setup/transfer-dates': () => json(listOf([])),
    });
    renderApp('/setup/transfer-dates');
    await waitFor(() => {
      expect(screen.getByText(en.setup.transferDates.empty)).toBeDefined();
    });
  });
});
